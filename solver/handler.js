import { Logger } from "@aws-lambda-powertools/logger";
import { Metrics, MetricUnit } from "@aws-lambda-powertools/metrics";
import { solve } from "./engine.js";
import { cloudRepository } from "./dynamo.js";
import { StorageError } from "./repository.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const logger = new Logger({ serviceName: "mandapos" });
const reply = (statusCode, data) => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(data),
});
function parseBody(event) {
  if (typeof event.body !== "string" || event.body.length > 350000)
    throw new StorageError(400);
  const bytes = Buffer.from(event.body, event.isBase64Encoded ? "base64" : "utf8");
  if (bytes.length > 262144) throw new StorageError(413);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new StorageError(400);
  }
}

// The Lambda context and event can never select local demo storage.
export const handler = event => route(event, cloudRepository);

export async function route(event, storage) {
  const http = event.requestContext?.http;
  const method = http?.method ?? "POST";
  const path = event.rawPath ?? http?.path ?? (method === "GET" ? "/" : "/optimize");
  const match = /^\/weddings\/([^/]+)$/.exec(path);
  if (match && (method === "GET" || method === "PUT")) {
    try {
      const repo = storage(event);
      const id = match[1];
      if (event.pathParameters?.id != null && event.pathParameters.id !== id)
        throw new StorageError(400);
      if (method === "GET") return reply(200, await repo.get(id));
      const data = parseBody(event);
      if (data?.id !== id) throw new StorageError(400);
      return reply(200, await repo.put(data));
    } catch (error) {
      const status = error instanceof StorageError ? error.status : 500;
      return reply(status, { error: status === 409 ? "Version conflict" : "Wedding unavailable" });
    }
  }
  if (method === "GET" && path === "/")
    return {
      statusCode: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
      body: readFileSync(join(__dirname, "index.html"), "utf8"),
    };
  if (method !== "POST" || path !== "/optimize")
    return reply(404, { error: "Unknown route" });
  try {
    const payload = parseBody(event);
    if (!Array.isArray(payload?.guests) || !Array.isArray(payload.tables))
      return reply(400, { warnings: ["Invalid seating request."] });
    const start = Date.now(),
      result = solve(payload);
    const metrics = new Metrics({
      namespace: "MandapOS",
      serviceName: "Seating",
    });
    const duration = Date.now() - start;
    metrics.addMetric("SolveTime", MetricUnit.Milliseconds, duration);
    metrics.addMetric(
      "GuestsMoved",
      MetricUnit.Count,
      result.movedGuestIds.length,
    );
    metrics.addMetric(
      "UnresolvedPlans",
      MetricUnit.Count,
      Number(!!result.warnings.length),
    );
    if (!result.warnings.length) {
      const matches = (a) =>
        payload.guests.filter((g) => {
          const mins = payload.sunMinutesByTable[a?.[g.id]];
          return g.sunPreference === "sun"
            ? mins >= 30
            : g.sunPreference === "shade" && mins < 30;
        }).length;
      metrics.addMetric(
        "MatchedBefore",
        MetricUnit.Count,
        matches(payload.previousAssignments),
      );
      metrics.addMetric(
        "MatchedAfter",
        MetricUnit.Count,
        matches(result.assignments),
      );
    }
    result.metrics = metrics.serializeMetrics();
    metrics.publishStoredMetrics();
    logger.info("Seating run", {
      guests: payload.guests.length,
      moved: result.movedGuestIds.length,
      feasible: !result.warnings.length,
      durationMs: duration,
    });
    return reply(result.warnings.length ? 422 : 200, result);
  } catch {
    return reply(400, { warnings: ["Invalid seating request."] });
  }
}

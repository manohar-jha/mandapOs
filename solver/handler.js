import { Logger } from "@aws-lambda-powertools/logger";
import { Metrics, MetricUnit } from "@aws-lambda-powertools/metrics";
import { solve } from "./engine.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const logger = new Logger({ serviceName: "mandapos" });
const reply = (statusCode, data) => ({
  statusCode,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(data),
});
export async function handler(event) {
  if (event.requestContext?.http?.method === "GET")
    return {
      statusCode: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
      body: readFileSync(join(__dirname, "index.html"), "utf8"),
    };
  try {
    if (!event.body || event.body.length > 64000)
      return reply(400, { warnings: ["Missing or oversized request."] });
    const payload = JSON.parse(event.body);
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

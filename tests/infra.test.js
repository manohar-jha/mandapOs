import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, copyFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { sample, tables, forecast } from "../shared/wedding.js";

test("repeated builds produce identical deployable files and checksum manifest", () => {
  const files = ["index.html", "handler.cjs", "manifest.json"];
  const before = files.map(f => readFileSync("dist/" + f));
  execFileSync(process.execPath, ["build.js"]);
  files.forEach((f, i) => assert.deepEqual(readFileSync("dist/" + f), before[i]));
  const manifest = JSON.parse(before[2]);
  for (const [file, hash] of Object.entries(manifest.files))
    assert.equal(createHash("sha256").update(readFileSync("dist/" + file)).digest("hex"), hash);
});

test("isolated Lambda bundle serves offline HTML and emits anonymous structured metrics", () => {
  const dir = mkdtempSync(join(tmpdir(), "mandapos-bundle-"));
  try {
    for (const f of ["handler.cjs", "index.html"]) copyFileSync("dist/" + f, join(dir, f));
    const payload = {guests: sample(), tables, sunMinutesByTable: forecast(660)};
    const program = `
      const assert = require('node:assert/strict');
      const {handler} = require('./handler.cjs');
      (async () => {
        const page = await handler({requestContext:{http:{method:'GET'}}, rawPath:'/'});
        assert.equal(page.statusCode, 200);
        assert.match(page.headers['content-type'], /text\\/html/);
        assert.match(page.body, /MandapOS/);
        const result = await handler({requestContext:{http:{method:'POST'}}, rawPath:'/optimize', body: ${JSON.stringify(JSON.stringify(payload))}});
        assert.equal(result.statusCode, 200);
        const data = JSON.parse(result.body);
        assert.equal(data.assignments.G001, 'T07');
        assert.equal(data.metrics.MatchedAfter, 64);
        assert.equal((await handler({body:'invalid'})).statusCode, 400);
      })().catch(e => {console.error(e); process.exitCode = 1;});`;
    const stdout = execFileSync(process.execPath, ["-e", program], {cwd: dir, encoding: "utf8", env: {...process.env, NODE_PATH: ""}});
    const records = stdout.trim().split("\n").map(line => JSON.parse(line));
    const emf = records.find(row => row._aws);
    assert.equal(emf._aws.CloudWatchMetrics[0].Namespace, "MandapOS");
    assert.deepEqual(emf._aws.CloudWatchMetrics[0].Dimensions, [["service"]]);
    assert.deepEqual(emf._aws.CloudWatchMetrics[0].Metrics.map(m => m.Name).sort(), ["SolveTime", "GuestsMoved", "UnresolvedPlans", "MatchedBefore", "MatchedAfter"].sort());
    assert.ok(records.some(row => row.message === "Seating run"));
    for (const g of payload.guests) {
      assert.ok(!stdout.includes(g.name));
      assert.ok(!stdout.includes(g.familyId));
      assert.ok(!stdout.includes(g.id));
    }
    const html = readFileSync(join(dir, "index.html"), "utf8");
    assert.doesNotMatch(html, /<script[^>]+src=/i);
    assert.doesNotMatch(html, /<link[^>]+(?:stylesheet|preload)/i);
    assert.doesNotMatch(html, /url\(\s*["']?https?:/i);
    assert.match(html, /data:font\/woff2;base64,/);
    assert.match(html, /<template id="credits">/);
    assert.doesNotMatch(html, /\/\*(CSS|JS)\*\//);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

// Parse CloudFormation intrinsics rather than searching YAML strings.
import { parse } from "yaml";
const tags = [
  ["!Ref", "scalar", "Ref"], ["!Sub", "scalar", "Fn::Sub"],
  ["!GetAtt", "scalar", "Fn::GetAtt"],
  ["!And", "seq", "Fn::And"], ["!Not", "seq", "Fn::Not"],
  ["!Equals", "seq", "Fn::Equals"],
].map(([tag, collection, key]) => ({
  tag,
  ...(collection === "seq" ? {collection: "seq"} : {}),
  resolve: value => ({[key]: collection === "seq" ? value.toJSON() : value}),
}));
const sam = parse(readFileSync("template.yaml", "utf8"), {customTags: tags});
function evaluate(value, params) {
  if (Array.isArray(value)) return value.map(v => evaluate(v, params));
  if (value && typeof value === "object") {
    if ("Ref" in value) return params[value.Ref];
    if ("Fn::Equals" in value) {const [a, b] = evaluate(value["Fn::Equals"], params); return a === b;}
    if ("Fn::Not" in value) return !evaluate(value["Fn::Not"][0], params);
    if ("Fn::And" in value) return evaluate(value["Fn::And"], params).every(Boolean);
    throw Error("Unknown condition expression");
  }
  return value;
}

test("storage resources stay off unless explicitly enabled with issuer and audience", () => {
  assert.equal(sam.Parameters.EnableWeddingStorage.Default, "false");
  for (const enabled of ["false", "true"]) for (const issuer of ["", "https://issuer.example"]) for (const audience of ["", "planner"]) {
    assert.equal(evaluate(sam.Conditions.StorageEnabled, {EnableWeddingStorage: enabled, JwtIssuer: issuer, JwtAudience: audience}), enabled === "true" && !!issuer && !!audience);
  }
  for (const resource of ["WeddingsTable", "StorageApi", "WeddingStorage", "StorageLogs"])
    assert.equal(sam.Resources[resource].Condition, "StorageEnabled");
  assert.equal(sam.Outputs.StorageUrl.Condition, "StorageEnabled");
});

test("SAM isolates JWT storage routes and table permissions from the public demo", () => {
  const r = sam.Resources;
  for (const name of ["Planner", "WeddingStorage"]) {
    const f = r[name].Properties;
    assert.equal(f.Runtime, "nodejs22.x");
    assert.equal(f.CodeUri, "dist/");
    assert.equal(f.Handler, "handler.handler");
    assert.equal(f.Timeout, 10);
  }
  const publicFunction = r.Planner.Properties;
  assert.equal(publicFunction.Environment, undefined);
  assert.equal(publicFunction.Policies, undefined);
  assert.deepEqual(Object.values(publicFunction.Events).map(e => [e.Properties.Method, e.Properties.Path]), [["GET", "/"], ["POST", "/optimize"]]);
  const storage = r.WeddingStorage.Properties;
  assert.deepEqual(storage.Environment.Variables.WEDDINGS_TABLE, {Ref: "WeddingsTable"});
  const policy = storage.Policies[0].Statement[0];
  assert.deepEqual(policy.Action, ["dynamodb:GetItem", "dynamodb:PutItem"]);
  assert.deepEqual(policy.Resource, {"Fn::GetAtt": "WeddingsTable.Arn"});
  assert.equal(policy.Effect, "Allow");
  assert.deepEqual(Object.values(storage.Events).map(e => [e.Properties.Method, e.Properties.Path]), [["GET", "/weddings/{id}"], ["PUT", "/weddings/{id}"]]);
  for (const event of Object.values(storage.Events)) {
    assert.deepEqual(event.Properties.ApiId, {Ref: "StorageApi"});
    assert.equal(event.Properties.Auth, undefined); // Cannot bypass default authorizer.
  }
  const auth = r.StorageApi.Properties.Auth;
  assert.equal(auth.DefaultAuthorizer, "WeddingJwt");
  assert.deepEqual(auth.Authorizers.WeddingJwt, {IdentitySource: "$request.header.Authorization", JwtConfiguration: {issuer: {Ref: "JwtIssuer"}, audience: [{Ref: "JwtAudience"}]}});
  const table = r.WeddingsTable.Properties;
  assert.equal(table.BillingMode, "PAY_PER_REQUEST");
  assert.deepEqual(table.KeySchema, [{AttributeName: "id", KeyType: "HASH"}]);
  assert.deepEqual(table.AttributeDefinitions, [{AttributeName: "id", AttributeType: "S"}]);
  assert.equal(table.SSESpecification.SSEEnabled, true);
  for (const name of ["PlannerLogs", "StorageLogs"]) assert.equal(r[name].Properties.RetentionInDays, 7);
});

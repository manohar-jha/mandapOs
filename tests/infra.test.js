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

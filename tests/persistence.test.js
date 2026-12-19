import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sample } from "../shared/wedding.js";
import { localRepository } from "../solver/local.js";

const doc = {
  id: "demo-1", coupleNames: "A & B", city: "Delhi", date: "2026-12-20",
  venueId: "courtyard", startMin: 660, version: 0,
  guests: sample(), assignments: { G001: "T07" },
};
function repository(t) {
  const dir = mkdtempSync(join(tmpdir(), "mandapos-"));
  t.after(() => rmSync(dir, { recursive: true }));
  return localRepository(join(dir, "test.sqlite"));
}

test("missing, create, reopen, update and reject stale versions", async t => {
  const repo = repository(t);
  await assert.rejects(repo.get(doc.id), { status: 404 });
  await assert.rejects(repo.put({ ...doc, version: 1 }), { status: 409 });
  assert.deepEqual(await repo.put(doc), { id: doc.id, version: 1 });
  const saved = await repo.get(doc.id);
  assert.deepEqual(saved, { ...doc, version: 1 });
  await assert.rejects(repo.put(doc), { status: 409 });
  const edit = { ...saved, startMin: 750 };
  assert.deepEqual(await repo.put(edit), { id: doc.id, version: 2 });
  await assert.rejects(repo.put(saved), { status: 409 });
  assert.deepEqual(await repo.get(doc.id), { ...edit, version: 2 });
});

test("invalid records cannot overwrite a wedding", async t => {
  const repo = repository(t);
  await repo.put(doc);
  for (const change of [
    { id: "../x" }, { version: -1 }, { version: 1.5 }, { city: "Other" },
    { date: "2026-02-30" }, { startMin: 1440 }, { venueId: "other" },
    { assignments: { G001: "T99" } }, { guests: [null] },
    { guests: [{ ...doc.guests[0], keepApartFrom: "G002" }] },
    { assignments: { G011: "T10", G021: "T10" } },
    { assignments: { G001: "T01" } }, { owner: "fake" },
  ]) await assert.rejects(repo.put({ ...doc, version: 1, ...change }), { status: 400 });
  await assert.rejects(repo.get("../x"), { status: 400 });
  assert.deepEqual(await repo.get(doc.id), { ...doc, version: 1 });
});

import { demoServer } from "../server.js";
import { route } from "../solver/handler.js";
import { cloudRepository } from "../solver/dynamo.js";
import { handler } from "../dist/handler.cjs";
import { once } from "node:events";

test("loopback HTTP, concurrent edits and isolated demo storage", async t => {
  const server = demoServer(repository(t)).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  const url = base + "/weddings/" + doc.id;
  const put = (data, headers) => fetch(url, { method: "PUT", body: JSON.stringify(data), headers });
  assert.match(await (await fetch(base)).text(), /MandapOS/);
  assert.equal((await fetch(base + "/missing")).status, 404);
  assert.equal((await fetch(url)).status, 404);
  assert.equal((await put(doc, { origin: "https://other.example" })).status, 403);
  assert.equal((await put({ ...doc, id: "different" })).status, 400);
  assert.deepEqual(await (await put(doc)).json(), { id: doc.id, version: 1 });
  const saved = await (await fetch(url)).json();
  assert.deepEqual(saved, { ...doc, version: 1 });
  const edits = [690, 750].map(startMin => ({ ...saved, startMin }));
  const replies = await Promise.all(edits.map(edit => put(edit)));
  assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
  const winner = edits[replies.findIndex(r => r.ok)];
  assert.deepEqual(await (await fetch(url)).json(), { ...winner, version: 2 });
});

test("HTTP API v2 requires verified issuer and subject, isolates owners and checks versions", async () => {
  let item;
  const db = {
    async getItem(query) {
      assert.equal(query.TableName, "weddings");
      assert.equal(query.Key.id.S, doc.id);
      assert.equal(query.ConsistentRead, true);
      return { Item: item };
    },
    async putItem(query) {
      assert.equal(query.TableName, "weddings");
      const values = query.ExpressionAttributeValues;
      assert.equal(query.ConditionExpression, values
        ? "#owner = :owner AND #version = :expected" : "attribute_not_exists(id)");
      if (values ? (item?.owner.S !== values[":owner"].S ||
                    item?.version.N !== values[":expected"].N) : !!item)
        throw Object.assign(new Error(), { name: "ConditionalCheckFailedException" });
      item = query.Item;
    },
  };
  const owner = { iss: "https://example.org", sub: "one" };
  const storage = event => cloudRepository(event, "weddings", db);
  const event = (claims, data) => ({
    rawPath: "/weddings/" + doc.id, pathParameters: { id: doc.id },
    requestContext: { http: { method: data ? "PUT" : "GET" }, authorizer: { jwt: { claims } } },
    headers: { owner: "one" }, isBase64Encoded: true,
    body: data && Buffer.from(JSON.stringify(data)).toString("base64"),
  });
  for (const claims of [undefined, { sub: "one" }, { ...owner, sub: " " }]) {
    assert.equal((await route(event(claims), storage)).statusCode, 401);
    assert.equal((await route(event(claims, doc), storage)).statusCode, 401);
  }
  assert.equal((await route(event(owner), storage)).statusCode, 404);
  assert.equal((await route({ ...event(owner, doc), pathParameters: { id: "other" } }, storage)).statusCode, 400);
  assert.equal((await route(event(owner, doc), storage)).statusCode, 200);
  assert.equal((await route(event(owner, doc), storage)).statusCode, 409);
  const saved = { ...doc, version: 1 };
  for (const other of [{ ...owner, sub: "two" }, { ...owner, iss: "https://other.example" }]) {
    assert.equal((await route(event(other), storage)).statusCode, 404);
    assert.equal((await route(event(other, saved), storage)).statusCode, 409);
  }
  assert.deepEqual(JSON.parse((await route(event(owner), storage)).body), saved);
  const edits = [690, 750].map((startMin, index) => ({
    ...saved, startMin, assignments: { G001: index ? "T02" : "T06" },
    guests: saved.guests.map((g, i) => i === 1
      ? { ...g, sunPreference: index ? "any" : "shade" } : g),
  }));
  const results = await Promise.all(edits.map(edit => route(event(owner, edit), storage)));
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 409]);
  const winner = edits[results.findIndex(r => r.statusCode === 200)];
  assert.deepEqual(JSON.parse((await route(event(owner), storage)).body), { ...winner, version: 2 });
});

test("bundled Lambda has no local fallback and ignores spoofed headers", async t => {
  const event = { rawPath: "/weddings/demo", requestContext: { http: { method: "GET" } },
    headers: { owner: "one" } };
  const previous = process.env.WEDDINGS_TABLE;
  t.after(() => {
    if (previous === undefined) delete process.env.WEDDINGS_TABLE;
    else process.env.WEDDINGS_TABLE = previous;
  });
  delete process.env.WEDDINGS_TABLE;
  assert.equal((await handler(event)).statusCode, 404);
  process.env.WEDDINGS_TABLE = "test";
  assert.equal((await handler(event)).statusCode, 401);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  preview,
  template,
  header,
  estimate,
  defaults,
} from "../app/planner.js";
test("CSV with twenty guests, quotes and BOM", () => {
  const rows = Array.from(
    { length: 20 },
    (_, i) =>
      "G" + String(i + 1).padStart(3, "0") + ',"A, ""B""",One,sun,false,',
  );
  const r = preview("\uFEFF" + header + "\r\n" + rows.join("\r\n"));
  assert.deepEqual(r.errors, []);
  assert.equal(r.list.length, 20);
  assert.equal(r.list[0].name, 'A, "B"');
});
test("invalid CSV never passes preview", () => {
  for (const s of ["G001", "G003", "G001|G002"])
    assert.ok(preview(template.replace("G002\r", s + "\r")).errors.length);
  for (const s of [
    template.replaceAll("G002", "G001"),
    template.replace("true", "yes"),
    template.replace("sun", "cloud"),
    template.replace('"', ""),
  ])
    assert.ok(preview(s).errors.length);
});
test("city and date vary the light estimates", () =>
  assert.notDeepEqual(
    estimate(660, defaults),
    estimate(660, { ...defaults, city: "Jaipur", date: "2026-06-21" }),
  ));

import { remote, validDoc } from "../app/planner.js";
test("remote save, reopen, failed save and stale update", async (t) => {
  const doc = {
    ...defaults,
    id: "test",
    startMin: 660,
    guests: [],
    assignments: {},
  };
  assert.ok(validDoc(doc));
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ id: "test", version: 1 }),
  );
  assert.equal((await remote("test", doc)).version, 1);
  mock.mock.mockImplementation(async () =>
    Response.json({ ...doc, version: 1 }),
  );
  assert.equal((await remote("test")).id, "test");
  for (const status of [409, 500]) {
    mock.mock.mockImplementation(async () => new Response("", { status }));
    await assert.rejects(
      remote("test", doc),
      status === 409 ? /newer/ : /unavailable/,
    );
    assert.equal(doc.version, 0);
  }
});
test("reject capacity overflow", () => {
  const rows = Array.from(
    { length: 121 },
    (_, i) => "G" + String(i + 1).padStart(3, "0") + ",A,One,sun,false,",
  );
  assert.match(preview(header + "\n" + rows.join("\n")).errors[0], /120/);
});

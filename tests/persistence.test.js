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

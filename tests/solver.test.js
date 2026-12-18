import test from "node:test";
import assert from "node:assert/strict";
import { forecast, tables, sample } from "../shared/wedding.js";
import { solve } from "../solver/engine.js";
import { handler } from "../dist/handler.cjs";

const input = { guests: sample(), tables, sunMinutesByTable: forecast(660) };

test("delay explains actual light changes and preserves the reviewed plan until applied", () => {
  const previousAssignments = Object.freeze(solve(input).assignments);
  const delayed = { ...input, previousAssignments, sunMinutesByTable: forecast(750) };
  const result = solve(delayed);
  assert.equal(previousAssignments.G001, "T07");
  assert.equal(result.assignments.G001, "T02");
  assert.match(result.reasonsByGuestId.G001, /0 to 60 min of sun \(\+60 min\).*Accessible/);
  assert.equal(Object.keys(result.reasonsByGuestId).length, 40);
  for (const id of result.movedGuestIds) {
    const light = delayed.sunMinutesByTable;
    const delta = light[result.assignments[id]] - light[previousAssignments[id]];
    assert.ok(result.reasonsByGuestId[id].includes(`(${delta > 0 ? "+" : ""}${delta} min)`));
  }
  const repeat = solve({ ...delayed, previousAssignments: result.assignments });
  assert.deepEqual(repeat.assignments, result.assignments);
  assert.deepEqual(repeat.reasonsByGuestId, {});
  assert.deepEqual(repeat.movedGuestIds, []);
});

test("addition respects one-way exclusions and does not count a new guest as moved", () => {
  const previousAssignments = solve(input).assignments;
  const guest = { ...input.guests[0], id: "G101", keepApartFrom: ["G001"] };
  const result = solve({ ...input, guests: [...input.guests, guest], previousAssignments });
  assert.deepEqual(result.warnings, []);
  assert.equal(Object.keys(result.assignments).length, 101);
  assert.notEqual(result.assignments.G101, result.assignments.G001);
  assert.match(result.reasonsByGuestId.G101, /New seat.*Accessible.*apart from G001/);
  assert.ok(!result.movedGuestIds.includes("G101"));
  assert.equal(previousAssignments.G101, undefined);
});

test("capacity, accessibility and separation failures return the original plan", () => {
  const guests = input.guests.slice(0, 2);
  const previousAssignments = Object.freeze({ G001: "T02", G002: "T02" });
  for (const [change, warning] of [
    [{ tables: [{ ...tables[1], capacity: 1, accessibleSeats: 1 }] }, /enough seats/],
    [{ tables: [{ ...tables[1], accessibleSeats: 0 }] }, /accessible/],
    [{ guests: [guests[0], { ...guests[1], keepApartFrom: ["G001"] }] }, /separation/],
  ]) {
    const result = solve({ ...input, guests, tables: [tables[1]], previousAssignments, ...change });
    assert.match(result.warnings[0], warning);
    assert.deepEqual(result.assignments, previousAssignments);
    assert.deepEqual(result.movedGuestIds, []);
  }
});

test("malformed data returns warnings without throwing or proposing seats", async () => {
  for (const value of [
    null, {}, { ...input, guests: [null] }, { ...input, tables: [null] },
    { ...input, previousAssignments: { G001: "T99" } },
    { ...input, sunMinutesByTable: null }, { ...input, previousAssignments: [] },
    ...[{ needsAccessibleSeat: "false" }, { keepApartFrom: ["G001"] },
      { keepApartFrom: ["G999"] }, { keepApartFrom: null }]
      .map(fields => ({ ...input, guests: [{ ...input.guests[0], ...fields }] })),
  ]) {
    const result = solve(value);
    assert.ok(result.warnings.length);
    assert.deepEqual(result.assignments, {});
    const out = await handler({ body: JSON.stringify(value) });
    assert.ok([400, 422].includes(out.statusCode));
    assert.ok(JSON.parse(out.body).warnings.length);
  }
});

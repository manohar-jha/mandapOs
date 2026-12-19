import test from "node:test";
import assert from "node:assert/strict";
import { sample, tables, forecast } from "../shared/wedding.js";
import { measure } from "../app/impact.js";
import { solve } from "../solver/engine.js";
import { handler } from "../dist/handler.cjs";

const guests = sample();
const previousAssignments = Object.freeze(solve({
  guests, tables, sunMinutesByTable: forecast(660),
}).assignments);
const light = forecast(750);
const delayed = { guests, tables, previousAssignments, sunMinutesByTable: light };
const modes = ["balanced", "minimumDisruption", "familyFirst", "maximumComfort"];

function check(input, result) {
  const { assignments, movedGuestIds, warnings, reasonsByGuestId } = result;
  assert.deepEqual(warnings, []);
  assert.equal(Object.keys(assignments).length, input.guests.length);
  const moved = [];
  for (const g of input.guests) {
    const seat = assignments[g.id], old = input.previousAssignments?.[g.id];
    assert.ok(input.tables.some(t => t.id === seat));
    for (const id of g.keepApartFrom) assert.notEqual(assignments[id], seat);
    if (seat !== old) {
      assert.ok(reasonsByGuestId[g.id]);
      if (old) moved.push(g.id);
    }
  }
  assert.deepEqual(movedGuestIds, moved);
  for (const t of input.tables) {
    const group = input.guests.filter(g => assignments[g.id] === t.id);
    assert.ok(group.length <= t.capacity);
    assert.ok(group.filter(g => g.needsAccessibleSeat).length <= t.accessibleSeats);
  }
}

test("mode trade-offs use the same delayed assignments and Impact definitions", () => {
  const results = {};
  for (const mode of [undefined, ...modes]) {
    const input = { ...delayed, mode };
    const result = solve(input);
    check(input, result);
    const { assignments, movedGuestIds, reasonsByGuestId } = result;
    const metrics = measure(guests, assignments, light);
    assert.equal(metrics.matched, 5);
    assert.equal(assignments.G001, "T02");
    assert.match(reasonsByGuestId.G001, /family members seated together/);
    results[mode] = { ...metrics, moves: movedGuestIds.length };
    const repeat = solve({ ...input, previousAssignments: assignments });
    assert.deepEqual(repeat.warnings, []);
    assert.deepEqual(repeat.assignments, assignments);
  }
  const { balanced, minimumDisruption, maximumComfort, familyFirst } = results;
  assert.equal(balanced.met, balanced.total);
  assert.ok(balanced.together > results[undefined].together);
  assert.ok(balanced.moves < results[undefined].moves);
  assert.equal(minimumDisruption.met, balanced.met);
  assert.equal(minimumDisruption.moves, balanced.total - measure(guests, previousAssignments, light).met);
  assert.equal(maximumComfort.met, balanced.met);
  assert.equal(familyFirst.together, familyFirst.groups);
});

test("full capacity with 20 additions and a family larger than a table", t => {
  const extra = Array.from({ length: 20 }, (_, i) => ({
    ...guests[1], id: "G" + (101 + i), familyId: "large", sunPreference: "any",
    keepApartFrom: i === 0 ? ["G102"] : [],
  }));
  for (const mode of modes) {
    const input = { ...delayed, guests: guests.concat(extra), mode };
    const start = performance.now();
    const result = solve(input);
    t.diagnostic(mode + " 120 seats in " + Math.round(performance.now() - start) + " ms");
    check(input, result);
    assert.ok(result.movedGuestIds.every(id => previousAssignments[id]));
  }
});

test("whole family exchanges preserve one-way separation and accessible limits", () => {
  const input = {
    mode: "familyFirst", tables: [tables[0], tables[1]].map(t => ({ ...t, capacity: 4 })),
    guests: guests.slice(0, 8).map((g,i) => ({
      ...g, familyId: i < 4 ? "A" : "B", needsAccessibleSeat: i === 0,
      keepApartFrom: i === 0 ? ["G008"] : [],
    })),
    sunMinutesByTable: light,
  };
  const result = solve(input);
  check(input, result);
  assert.equal(measure(input.guests, result.assignments, light).together, 2);
  assert.equal(result.assignments.G001, "T02");
});

test("bundled API handles mode, rejects invalid mode and retains prior seats", async () => {
  for (const mode of ["balanced", "toString", null, ["balanced"]]) {
    const response = await handler({
      rawPath: "/optimize", requestContext: { http: { method: "POST" } },
      body: JSON.stringify({ ...delayed, mode }),
    });
    const result = JSON.parse(response.body);
    if (mode === "balanced") {
      assert.equal(response.statusCode, 200);
      check(delayed, result);
      assert.equal(result.metrics.GuestsMoved, result.movedGuestIds.length);
      assert.deepEqual(result.assignments, solve({ ...delayed, mode }).assignments);
    } else {
      assert.equal(response.statusCode, 422);
      assert.match(result.warnings[0], /mode/);
      assert.deepEqual(result.assignments, previousAssignments);
    }
  }
});

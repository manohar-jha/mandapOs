import test from "node:test";
import assert from "node:assert/strict";
import { forecast, sample, tables, sun, lit } from "../shared/wedding.js";
import { solve } from "../solver/engine.js";
import { handler } from "../dist/handler.cjs";
function req(m, old = {}) {
  return {
    tables,
    guests: sample(),
    sunMinutesByTable: forecast(m),
    previousAssignments: old,
  };
}
function check(input) {
  const { assignments: a, warnings } = solve(input);
  assert.deepEqual(warnings, []);
  for (const g of input.guests) {
    assert.ok(tables.some((t) => t.id === a[g.id]));
    for (const id of g.keepApartFrom) assert.notEqual(a[g.id], a[id]);
  }
  for (const t of tables) {
    const group = input.guests.filter((g) => a[g.id] === t.id);
    assert.ok(group.length <= t.capacity);
    assert.ok(
      group.filter((g) => g.needsAccessibleSeat).length <= t.accessibleSeats,
    );
  }
  return a;
}
test("Sun and shade over a one-hour window", () => {
  assert.ok(sun(660)[0] > 0 && sun(840)[0] < 0);
  assert.equal(lit(tables[0], sun(0)), false);
  assert.equal(forecast(660).T07, 60);
  assert.equal(forecast(750).T07, 0);
});
test("Baraat delay changes Dadi’s table, with all hard constraints met", () => {
  const a = check(req(660)),
    b = check(req(750, a));
  assert.equal(a.G001, "T07");
  assert.equal(b.G001, "T02");
  assert.equal(forecast(750)[b.G001], 60);
  assert.deepEqual(check(req(750, b)), b);
});
test("Constraints throughout all selectable times", () => {
  let old = {};
  for (let min = 540; min <= 960; min += 15) old = check(req(min, old));
});
test("Reject insufficient accessible seats and return no partial plan", () => {
  const input = req(660);
  input.guests.forEach((g) => (g.needsAccessibleSeat = true));
  const result = solve(input);
  assert.match(result.warnings[0], /90 more accessible/);
  assert.deepEqual(result.assignments, {});
});
test("Reject overflow and impossible separation", () => {
  const input = req(660);
  input.tables = tables.map((t) => ({ ...t, capacity: 8 }));
  assert.match(solve(input).warnings[0], /enough seats/);
  input.guests = input.guests.slice(0, 2);
  input.tables = [tables[1]];
  input.guests[0].keepApartFrom = ["G002"];
  assert.match(solve(input).warnings[0], /separation/);
});
test("Bundled Lambda serves page and handles valid & invalid requests", async () => {
  assert.ok(
    (
      await handler({ requestContext: { http: { method: "GET" } } })
    ).body.includes("MandapOS"),
  );
  const result = await handler({ body: JSON.stringify(req(660)) });
  assert.equal(result.statusCode, 200);
  assert.equal(JSON.parse(result.body).assignments.G001, "T07");
  const delay = await handler({
    body: JSON.stringify(req(750, JSON.parse(result.body).assignments)),
  });
  const { metrics } = JSON.parse(delay.body);
  assert.equal(metrics.MatchedBefore, 31);
  assert.equal(metrics.MatchedAfter, 64);
  assert.equal(metrics.GuestsMoved, 40);
  assert.equal((await handler({ body: "invalid" })).statusCode, 400);
});

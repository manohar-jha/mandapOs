import assert from "node:assert/strict";
import { getVenue, forecast, grandSample, sample } from "../shared/wedding.js";
import { solve } from "./engine.js";
import { completePlan } from "../app/rsvp.js";

const { tables } = getVenue("grand");
const light = min => forecast(min, { venueId: "grand" });
const modes = ["balanced", "minimumDisruption", "maximumComfort", "familyFirst"];
const runs = 10;
console.log(process.version, process.platform, process.arch);
for (const count of [400, 500]) {
  const guests = grandSample();
  if (count === 500) {
    for (const g of sample()) {
      const shift = id => "G" + (400 + Number(id.slice(1)));
      guests.push({ ...g, id: shift(g.id), familyId: g.familyId + "-4",
        keepApartFrom: g.keepApartFrom.map(shift) });
    }
  }
  const input = { tables, guests, mode: "balanced", sunMinutesByTable: light(660) };
  const previousAssignments = solve(input).assignments;
  assert.ok(completePlan(guests, previousAssignments, tables));
  for (const mode of modes) {
    const delayed = { ...input, mode, previousAssignments, sunMinutesByTable: light(750) };
    const warm = solve(delayed);
    const times = [];
    for (let i = 0; i < runs; i++) {
      const start = performance.now();
      const result = solve(delayed);
      times.push(performance.now() - start);
      assert.deepEqual(result.warnings, []);
      assert.ok(completePlan(guests, result.assignments, tables));
      assert.deepEqual(result.assignments, warm.assignments);
    }
    times.sort((a,b) => a-b);
    console.log(count, mode, "median ms", ((times[4]+times[5])/2).toFixed(1),
      "max ms", times.at(-1).toFixed(1), "moves", warm.movedGuestIds.length);
  }
}

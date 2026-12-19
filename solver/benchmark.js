// Run from the checkout root. See docs/backend.md for baseline extraction.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { solve } from "./engine.js";
import { sample, tables, forecast } from "../shared/wedding.js";
import { measure } from "../app/impact.js";

const { solve: original } = await import(pathToFileURL(process.argv[2]));
const guests = sample();
const morning = { guests, tables, sunMinutesByTable: forecast(660) };
const previousAssignments = original(morning).assignments;
assert.deepEqual(solve(morning).assignments, previousAssignments);
const light = forecast(750);
const delayed = { guests, tables, previousAssignments, sunMinutesByTable: light };
const cases = [
  ["baseline", original], ["default", solve],
  ...["balanced", "minimumDisruption", "maximumComfort", "familyFirst"].map(mode =>
    [mode, input => solve({ ...input, mode })]),
];
const results = cases.map(([name, run]) => {
  const result = run(delayed);
  assert.deepEqual(result.warnings, []);
  const times = [];
  for (let i = 0; i < 11; i++) {
    const start = performance.now();
    const repeat = run(delayed);
    times.push(performance.now() - start);
    assert.deepEqual(repeat.assignments, result.assignments);
  }
  times.sort((a,b) => a - b);
  const a = result.assignments;
  const { met, matched, together, seated } = measure(guests, a, light);
  const moved = guests.filter(g => previousAssignments[g.id] !== a[g.id]).length;
  assert.equal(moved, result.movedGuestIds.length);
  const preferredMinutes = guests.reduce((n,g) => {
    const sun = light[a[g.id]];
    return n + (g.sunPreference === "sun" ? sun : g.sunPreference === "shade" ? 60 - sun : 0);
  }, 0);
  return { name, seated, met, matched, together, moved, preferredMinutes,
    medianMs: +times[5].toFixed(1), maxMs: +times[10].toFixed(1) };
});
console.log(process.version, process.platform, process.arch);
console.table(results);

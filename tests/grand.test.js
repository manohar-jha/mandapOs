import test from "node:test";
import assert from "node:assert/strict";
import { forecast, getVenue, grandSample, tables as rose } from "../shared/wedding.js";
import { defaults, preview, header, validDoc } from "../app/planner.js";
import { candidate } from "../app/comparison.js";
import { lateFamily, completePlan } from "../app/rsvp.js";
import { route } from "../solver/handler.js";
import { repository } from "../solver/repository.js";
import { solve } from "../solver/engine.js";

const { tables } = getVenue("grand");
const sunMinutesByTable = forecast(750, { venueId: "grand" });
const input = { tables, guests: grandSample(), mode: "balanced", sunMinutesByTable };
function fullList() {
  const guests = grandSample();
  while (guests.length < 500) {
    guests.push({ ...guests[0], id: "G" + (guests.length+1), familyId: "Late"+guests.length,
      needsAccessibleSeat: guests.length < 420 });
  }
  return guests;
}
test("Grand Courtyard compares 400 guests, handles five arrivals and preserves Rose", () => {
  assert.equal(Object.keys(sunMinutesByTable).length, 50);
  assert.equal(rose.length, 12);
  const option = candidate(input, "familyFirst");
  assert.equal(option.stats.seated, 400);
  assert.equal(option.stats.matched, 20);
  const { arrivals } = lateFamily(input.guests, tables);
  const guests = [...input.guests, ...arrivals];
  const result = solve({ ...input, guests, previousAssignments: option.result.assignments });
  assert.ok(completePlan(guests, result.assignments, tables));
  assert.ok(!completePlan(guests, result.assignments, rose));
});
test("500 guests and 40 accessible seats survive CSV, API, save and reopen", async () => {
  const guests = fullList();
  const csv = [header, ...guests.map(g => [g.id, g.name, g.familyId, g.sunPreference,
    g.needsAccessibleSeat, g.keepApartFrom.join("|")].join(","))].join("\n");
  assert.deepEqual(preview(csv,tables), { list: guests, errors: [] });
  assert.ok(preview(csv).errors.length);
  const request = { rawPath: "/optimize", body: JSON.stringify({ ...input, guests }) };
  assert.ok(Buffer.byteLength(request.body) > 64000);
  const response = await route(request);
  assert.equal(response.statusCode, 200);
  const { assignments } = JSON.parse(response.body);
  assert.ok(completePlan(guests, assignments, tables));
  assert.ok(lateFamily(guests,tables).error);
  const doc = { ...defaults, startMin: 750, venueId: "grand", id: "big", guests, assignments };
  assert.ok(validDoc(doc));
  assert.ok(!validDoc({ ...doc, venueId:"courtyard" }));
  let saved;
  const storage = () => repository({ write: data => { saved = data; }, read: () => saved });
  const call = method => route({ rawPath:"/weddings/big", body:JSON.stringify(doc),
    requestContext:{http:{method}} }, storage);
  assert.equal((await call("PUT")).statusCode, 200);
  assert.deepEqual(JSON.parse((await call("GET")).body), {...doc, version:1});
});
test("Grand rejects overflow and excessive accessibility demand", () => {
  const guests = fullList();
  guests[490].needsAccessibleSeat = true;
  assert.match(solve({...input, guests}).warnings[0], /accessible/);
  guests.push({...guests[0],id:"G501"});
  assert.ok(solve({ ...input, guests }).warnings.length);
  assert.ok(preview(header+"\n"+guests.map(g => g.id+",Name,Family,any,false,").join("\n"), tables)
    .errors.some(e=>e.includes("500")));
});

import test from "node:test";
import assert from "node:assert/strict";
import SunCalc from "suncalc";
import { getVenue, forecast, sun, lit, cities, solarDefaults, sample } from "../shared/wedding.js";
import { estimate } from "../app/planner.js";
import { solve } from "../solver/engine.js";
import { venue } from "../venue/scene.js";

test("courtyard preserves stable IDs, capacities and Delhi defaults", () => {
  const { tables, buildings } = getVenue();
  assert.equal(tables.length, 12);
  assert.equal(buildings.length, 5);
  assert.deepEqual(tables.map(t => t.id), Array.from({length: 12}, (_, i) => `T${String(i + 1).padStart(2, "0")}`));
  assert.equal(tables.reduce((n, t) => n + t.capacity, 0), 120);
  assert.equal(tables.reduce((n, t) => n + t.accessibleSeats, 0), 10);
  assert.deepEqual(forecast(660), forecast(660, solarDefaults));
  assert.equal(forecast(660).T07, 60);
  assert.equal(forecast(750).T07, 0);
});

test("all cities and dates agree with SunCalc, renderer rays and current app scoring", () => {
  for (const city of Object.keys(cities)) for (const date of ["2026-12-20", "2026-06-21", "2028-02-29"]) {
    const settings = { city, date, venueId: "courtyard" };
    for (const min of [0, 540, 660, 750, 960, 1439]) {
      const p = SunCalc.getPosition(new Date(Date.parse(date + "T00:00:00+05:30") + min * 60000), ...cities[city]);
      const expected = [-Math.sin(p.azimuth) * Math.cos(p.altitude), Math.sin(p.altitude), Math.cos(p.azimuth) * Math.cos(p.altitude)];
      assert.deepEqual(sun(min, settings), expected);
      const light = forecast(min, settings);
      assert.deepEqual(light, estimate(min, settings));
      for (const t of getVenue().tables) {
        assert.equal(light[t.id], Array.from({length: 60}, (_, i) => lit(t, sun(min + i + 0.5, settings))).filter(Boolean).length);
      }
    }
  }
  assert.notDeepEqual(forecast(660), forecast(660, {date: "2026-06-21"}));
  assert.notDeepEqual(sun(660), sun(660, {city: "Lucknow"}));
});

test("invalid settings fail explicitly, including rolled-over dates", () => {
  for (const settings of [{city: "Mumbai"}, {city: "toString"}, {date: "2026-02-30"}, {date: "2026-2-1"}, {date: "no"}, {venueId: "missing"}])
    assert.throws(() => forecast(660, settings), RangeError);
  for (const min of [-1, 1440, 660.5, NaN, "660"]) assert.throws(() => forecast(min), RangeError);
  assert.throws(() => getVenue("missing"), RangeError);
});

test("default delayed plan still moves Dadi to T02 with 64 matches and five accessible assignments", () => {
  const guests = sample(), {tables} = getVenue();
  const first = solve({guests, tables, sunMinutesByTable: forecast(660)});
  const light = forecast(750);
  const next = solve({guests, tables, sunMinutesByTable: light, previousAssignments: first.assignments});
  const matches = a => guests.filter(g => g.sunPreference === "sun" ? light[a[g.id]] >= 30 : g.sunPreference === "shade" && light[a[g.id]] < 30).length;
  assert.equal(first.assignments.G001, "T07");
  assert.equal(next.assignments.G001, "T02");
  assert.equal(matches(first.assignments), 31);
  assert.equal(matches(next.assignments), 64);
  assert.equal(next.movedGuestIds.length, 40);
  assert.equal(guests.filter(g => g.needsAccessibleSeat && tables.find(t => t.id === next.assignments[g.id]).accessibleSeats > 0).length, 5);
  assert.deepEqual(next.warnings, []);
});

test("actual 2D fallback updates shading, table selection and settings without WebGL", t => {
  const pins = [], fills = [];
  const ctx = { scale(){}, fillRect(){}, fillText(){}, beginPath(){}, arc(){}, stroke(){}, fill(){ fills.push(this.fillStyle); } };
  const canvas = { getContext: kind => kind === "webgl2" ? null : ctx };
  const element = () => ({style: {}, classList: {toggle(){}}, setAttribute(key, value){this[key] = value;}});
  t.mock.method(globalThis, "setTimeout", () => 0);
  const originalDocument = globalThis.document, originalObserver = globalThis.ResizeObserver;
  globalThis.document = {createElement: tag => tag === "canvas" ? canvas : element()};
  globalThis.ResizeObserver = class {observe(){}};
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument;
    if (originalObserver === undefined) delete globalThis.ResizeObserver; else globalThis.ResizeObserver = originalObserver;
  });
  let selected, flat = false;
  const host = {clientWidth: 500, clientHeight: 300, prepend(){}, appendChild(p){pins.push(p);}, querySelector: () => element(), classList: {add(c){flat = c === "flat";}}};
  const map = venue(host, id => selected = id);
  assert.equal(map.webgl, false);
  assert.equal(flat, true);
  assert.equal(pins.length, 12);
  for (const city of Object.keys(cities)) for (const date of ["2026-12-20", "2026-06-21"]) {
    const settings = {city, date};
    fills.length = 0;
    map.update(750, "T07", settings);
    getVenue().tables.forEach((table, i) => {
      const sunny = lit(table, sun(750, settings));
      assert.equal(pins[i].title.endsWith(sunny ? "In sun" : "In shade"), true);
      assert.equal(fills[i * 11], sunny ? "#fff7db" : "#c6bfc0");
    });
    assert.equal(pins[6]["aria-pressed"], "true");
  }
  pins[1].onclick();
  assert.equal(selected, "T02");
  map.update(660, "T07");
  assert.match(pins[6].title, /In sun$/);
  map.update(750, "T07");
  assert.match(pins[6].title, /In shade$/);
});

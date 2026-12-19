import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";
import { candidate, scorePlan } from "../app/comparison.js";
import { sample, tables, forecast } from "../shared/wedding.js";

test("preferred minutes exclude unseated guests and either preference, moves exclude new seats", () => {
  const input = {
    guests: sample().slice(0, 4).map((g, index) => ({
      ...g, sunPreference: ["sun", "shade", "any", "sun"][index],
    })),
    previousAssignments: { G001: "T02" },
    sunMinutesByTable: { T01: 50, T02: 20 },
  };
  const result = scorePlan(input, { G001: "T01", G002: "T02", G003: "T01" });
  assert.equal(result.average, 45);
  assert.equal(result.moved, 1);
  assert.equal(result.seated, 3);
  assert.equal(scorePlan(input, {}).average, null);
});

test("an impossible seating request has no reviewable plan", () => {
  const input = {
    guests: sample().map(g => ({ ...g, needsAccessibleSeat: true })),
    previousAssignments: {}, sunMinutesByTable: forecast(750), tables,
  };
  const option = candidate(input, "balanced");
  assert.ok(option.error);
  assert.equal(option.result, undefined);
});

test("compare delayed modes, preserve ties and apply only the reviewed choice", async t => {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", error => errors.push(error.message));
  const { window } = new JSDOM(readFileSync("dist/index.html", "utf8"), {
    runScripts: "outside-only", virtualConsole,
  });
  t.after(() => window.close());
  window.ResizeObserver = class { observe() {} };
  window.HTMLCanvasElement.prototype.getContext = () => null;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const el = selector => window.document.querySelector(selector);
  const click = selector => el(selector).click();
  window.eval(el("script").textContent);
  click("#delay");
  const open = () => el("#compareModes").onclick();
  const pending = open();
  click("#closeComparison");
  await pending;
  assert.equal(el("#modeDashboard").open, false);
  await open();
  assert.equal(el(".baseline [data-field=met] b").textContent, "31 / 64");
  for (const [mode, moves, matches, together, minutes] of [
    ["balanced", 37, 64, 7, "58.5"],
    ["minimumDisruption", 33, 64, 4, "57.9"],
    ["maximumComfort", 52, 64, 5, "59.8"],
    ["familyFirst", 65, 62, 20, "56.9"],
  ]) {
    const row = el(`[data-mode="${mode}"]`);
    const value = field => row.querySelector(`[data-field="${field}"] b`).textContent.replace("★", "");
    assert.equal(value("moved"), String(moves));
    assert.equal(value("met"), matches + " / 64");
    assert.equal(value("average"), minutes);
    assert.equal(value("together"), together + " / 20");
    assert.equal(value("matched"), "5 / 5");
    assert.equal(!!row.querySelector("[data-field=met].leading"), matches === 64);
  }
  click("[data-review=familyFirst]");
  assert.match(el("#content").textContent, /65 guests change tables/);
  click("#cancel");
  assert.equal(el("#modeDashboard").open, true);
  assert.equal(el("#priorities :checked").value, "balanced");
  assert.match(el("#info").textContent, /Table 07/);
  click("[data-review=minimumDisruption]");
  click("#apply");
  assert.equal(el("#priorities :checked").value, "minimumDisruption");
  assert.equal(el("#modeDashboard").open, false);
  assert.match(el("#scene + .moveBar").textContent, /33 moved/);
  await open();
  assert.equal(el(".baseline [data-field=met] b").textContent, "64 / 64");
  assert.deepEqual(errors, []);
});

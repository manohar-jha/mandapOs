import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";
import { sample } from "../shared/wedding.js";
import { lateFamily, completePlan } from "../app/rsvp.js";

test("RSVP previews preserve the guest list and reserve unique IDs across repeated parties", () => {
  const guests = sample();
  guests[0].id = "G101";
  guests[0].familyId = "IYER";
  for (let i = 0; i < 4; i++) {
    const before = structuredClone(guests);
    const { arrivals } = lateFamily(guests);
    assert.deepEqual(guests, before);
    assert.equal(arrivals.length, 5);
    assert.equal(arrivals.filter(g => g.needsAccessibleSeat).length, 1);
    assert.equal(arrivals[0].familyId, "Iyer " + (i + 2));
    guests.push(...arrivals);
    assert.equal(new Set(guests.map(g => g.id)).size, guests.length);
  }
  assert.match(lateFamily(guests).error, /five seats/);
  const fullAccess = sample().map((g, i) => ({ ...g, needsAccessibleSeat: i < 10 }));
  assert.match(lateFamily(fullAccess).error, /accessible seat/);
});

test("incomplete, inaccessible, separated-pair and over-capacity proposals are rejected", () => {
  const { arrivals } = lateFamily([]);
  const seats = Object.fromEntries(arrivals.map(g => [g.id, "T02"]));
  assert.ok(completePlan(arrivals, seats));
  assert.equal(completePlan(arrivals, {}), false);
  assert.equal(completePlan(arrivals, { ...seats, G001: "T01" }), false);
  arrivals[0].keepApartFrom = ["G002"];
  assert.equal(completePlan(arrivals, seats), false);
  const eleven = sample().slice(0, 11);
  assert.equal(completePlan(eleven, Object.fromEntries(eleven.map(g => [g.id, "T02"]))), false);
});

test("offline RSVP previews in all modes, cancels safely and separates new seats from moves", t => {
  const { window } = new JSDOM(readFileSync("dist/index.html", "utf8"), {
    runScripts: "outside-only", virtualConsole: new VirtualConsole(),
  });
  t.after(() => window.close());
  window.scrollTo = () => {};
  window.ResizeObserver = class { observe() {} };
  window.HTMLCanvasElement.prototype.getContext = () => null;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const doc = window.document;
  const el = selector => doc.querySelector(selector);
  window.eval(el("script").textContent);
  const initial = el("#stats").textContent;
  assert.equal(el("#vacancies").textContent, "20 free");
  el("#tablePeek").click();
  assert.ok(el("#modal").open);
  el("#close").click();
  const modes = doc.querySelectorAll("#priorities input");
  assert.equal(modes.length, 4);
  for (const mode of modes) {
    mode.click();
    el("#rsvp").click();
    assert.equal(doc.querySelectorAll(".arrival-seat").length, 5);
    assert.match(el(".arrival-seat").textContent, /Kavita Iyer.*Accessible/);
    assert.equal(el(".arrival-stats strong").textContent, "100 → 105");
    el("#cancel").click();
    assert.equal(el("#stats").textContent, initial);
  }
  modes[0].click();
  el("#rsvp").click();
  el("#apply").click();
  assert.match(el("#stats").textContent, /105/);
  assert.equal(el("#vacancies").textContent, "15 free");
  el("nav [data-page=guests]").click();
  el("#find").value = "Iyer";
  el("#find").oninput();
  assert.equal(el("#matches").textContent, "5 of 105");
  el("nav [data-page=impact]").click();
  assert.equal(el("nav [aria-current]").dataset.page, "impact");
  const impact = el("#impact").textContent.replace(/\s+/g, " ");
  assert.match(impact, /100 stay · 5 newly seated/);
  assert.match(impact, /6 \/ 6/);
});

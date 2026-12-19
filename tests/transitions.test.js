import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { seatingChanges, seatPlayback } from "../venue/transitions.js";
import { tables } from "../shared/wedding.js";

const guests = ["Dadi", "Dada", "Priya", "Raj", "Tara"].map(name => ({ id: name, name }));
const before = { Dadi: "T07", Dada: "T07", Priya: "T02", Raj: "T03" };
const after = { Dadi: "T02", Dada: "T02", Priya: "T07", Raj: "T03", Tara: "T02" };

test("group only identical trips, exclude unchanged seats and mark new arrivals", () => {
  const { routes, moved, seated } = seatingChanges(guests, before, after);
  assert.equal(moved, 3);
  assert.equal(seated, 1);
  assert.deepEqual(routes, [
    { from: "T07", to: "T02", name: "Dadi", count: 2 },
    { from: "T02", to: "T07", name: "Priya", count: 1 },
    { from: undefined, to: "T02", name: "Tara", count: 1 },
  ]);
  assert.deepEqual(seatingChanges(guests, after, after).routes, []);
});

test("playback tracks projected seats, completes, replays and stops for reduced motion", t => {
  const { window } = new JSDOM("<section></section>");
  t.after(() => window.close());
  const media = new window.EventTarget();
  window.matchMedia = () => media;
  let tick;
  window.requestAnimationFrame = callback => { tick = callback; return 1; };
  window.cancelAnimationFrame = () => { tick = null; };
  for (const key of ["window", "document", "requestAnimationFrame", "cancelAnimationFrame"]) {
    const previous = globalThis[key];
    globalThis[key] = key === "window" ? window : window[key];
    t.after(() => {
      if (previous === undefined) delete globalThis[key];
      else globalThis[key] = previous;
    });
  }
  const host = document.querySelector("section");
  Object.defineProperties(host, { clientWidth: { value: 500 }, clientHeight: { value: 300 } });
  host.innerHTML = tables.map((_, i) => `<button class="pin" style="left:${5 * i}%;top:50%"></button>`).join("");
  const player = seatPlayback(host);
  const control = document.querySelector(".moveBar button");
  player.show(guests, before, after);
  tick(0);
  tick(800);
  assert.equal(host.querySelector(".destination").getAttribute("cx"), "25");
  host.children[1].style.left = "80%";
  tick(850);
  assert.equal(host.querySelector(".destination").getAttribute("cx"), "400");
  tick(2450);
  assert.equal(host.querySelector(".arrivalMarker text").textContent, "+1");
  tick(6000);
  assert.equal(control.textContent, "Replay");
  assert.equal(host.querySelector(".traveller"), null);
  control.click();
  tick(6100);
  assert.ok(host.querySelector(".traveller"));
  control.click();
  assert.equal(tick, null);
  control.click();
  media.matches = true;
  media.dispatchEvent(new window.Event("change"));
  assert.equal(control.hidden, true);
  assert.equal(tick, null);
  assert.equal(document.querySelector(".moveBar span").textContent, "3 moved · 1 newly seated");
  player.clear();
  assert.equal(control.parentNode.hidden, true);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";

test("guided sample supports all modes and preserves unsaved planner edits", t => {
  const errors = [], requests = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", e => errors.push(e.message));
  const { window } = new JSDOM(readFileSync("dist/index.html", "utf8"), {
    runScripts: "outside-only", url: "https://example.org/", virtualConsole,
  });
  t.after(() => window.close());
  window.fetch = url => requests.push(url);
  window.ResizeObserver = class { observe() {} };
  window.HTMLCanvasElement.prototype.getContext = () => null;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const el = selector => window.document.querySelector(selector);
  const click = id => el("#" + id).click();
  const next = () => click("tourNext");
  window.eval(el("script").textContent);
  click("later");
  el("#priorities label:last-child input").click();
  const snapshot = () => [
    el("#range").value, el("#status").textContent, el("#stats").innerHTML,
    el("#priorities input:checked").value, el("#info").textContent,
  ];
  const original = snapshot();
  assert.equal(original[1], "Unsaved changes");
  click("tourStart");
  next();
  el("#tourScene .pin").click();
  assert.match(el("#tourCaption").textContent, /Table 01/);
  click("tourRestart");
  assert.equal(el("#tourProgress").value, 1);
  click("tourSkip");
  assert.deepEqual(snapshot(), original);
  click("tourStart");
  next(); next(); next();
  assert.match(el("#tourCaption").textContent, /0 min sun · previously 60 min/);
  next(); next();
  assert.equal(el("#tourProgress").value, 6);
  assert.equal(el(".tourModes tbody").rows.length, 4);
  assert.deepEqual(Array.from(el(".tourModes tbody").rows, row => row.cells[3].textContent),
    ["37", "33", "52", "65"]);
  assert.equal(window.document.querySelectorAll(".tourModes td:nth-child(2).tourBest").length, 3);
  next();
  for (let i = 1; i <= 4; i++) {
    const option = el("#tourFocus label:nth-child(" + i + ")");
    option.querySelector("input").click();
    next();
    assert.ok(el("#tourText").textContent.startsWith(option.querySelector("b").textContent));
    next();
    assert.equal(el(".tourFamily").children.length, 5);
    next();
    assert.equal(el("#tourProgress").value, 10);
    assert.match(el(".tourComparison").textContent, /Guests seated100105/);
    assert.match(el(".tourComparison").textContent, /Accessible seats5\/56\/6/);
    if (i < 4) {
      click("tourBack"); click("tourBack"); click("tourBack");
      assert.equal(el("#tourProgress").value, 7);
    }
  }
  next();
  assert.equal(el("#tour").open, false);
  assert.equal(window.document.querySelectorAll("#tourScene canvas").length, 1);
  assert.deepEqual(snapshot(), original);
  assert.equal(window.localStorage.length, 0);
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
});

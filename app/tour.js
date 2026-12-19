import { sample, tables, forecast } from "../shared/wedding.js";
import { solve } from "../solver/engine.js";
import { venue } from "../venue/scene.js";
import { seatPlayback } from "../venue/transitions.js";
import { measure } from "./impact.js";
import { scorePlan } from "./comparison.js";
import { lateFamily, completePlan } from "./rsvp.js";
import { defaults } from "./planner.js";

const $ = id => document.getElementById(id);
const tableName = id => "Table " + id.slice(1);

// The tour only ever solves a fresh sample. No planner, storage or account state.
function scenario() {
  const guests = sample();
  const morning = forecast(660, defaults);
  const noon = forecast(750, defaults);
  const start = solve({ guests, tables, sunMinutesByTable: morning }).assignments;
  const before = measure(guests, start, noon);
  const { arrivals } = lateFamily(guests);
  const everyone = [...guests, ...arrivals];
  const cache = new Map();
  function plan(mode, includeFamily) {
    const key = mode + (includeFamily ? "-family" : "");
    if (!cache.has(key)) {
      const previousAssignments = includeFamily ? plan(mode, false).seats : start;
      const people = includeFamily ? everyone : guests;
      const input = {
        guests: people, tables, mode, sunMinutesByTable: noon, previousAssignments,
      };
      const { assignments: seats } = solve(input);
      if (!completePlan(people, seats)) throw Error("Incomplete sample plan");
      const stats = scorePlan(input, seats);
      cache.set(key, { seats, moved: stats.moved, stats });
    }
    return cache.get(key);
  }
  return { guests, morning, noon, start, before, arrivals, plan, initial: measure(guests, start, morning) };
}

export function guidedTour() {
  const dialog = $("tour"), scene = $("tourScene"), focus = $("tourFocus");
  const modes = Array.from(document.querySelectorAll("#priorities input"), input => ({
    value: input.value,
    name: input.labels[0].querySelector("b").textContent,
    hint: input.labels[0].querySelector("small").textContent,
  }));
  let map, playback, demo, step, mode, picked;
  const steps = [
    ["A winter wedding in Delhi", "Seat 100 guests at Aarav and Meera’s wedding. This one-minute tour uses a separate sample plan.", "Explore venue"],
    ["Follow the sunlight", "Select any numbered table to see its estimated minutes of direct sun over the next hour. Guests who prefer sun need at least 30 minutes.", "Meet Dadi"],
    ["A sunny seat for Dadi", "Dadi and Dada both prefer sunlight. Dadi also needs a designated accessible seat. What happens if the baraat is late?", "Delay 90 min"],
    ["The shadows move", "It’s now 12:30 PM. The guests haven’t moved, but the sunlight has. Look at the change at Dadi’s table.", "Check impact"],
    ["Who lost their light?", "The same seats now meet fewer sunlight and shade preferences. This score only counts guests who chose a preference.", "Compare modes"],
    ["Compare four plans", "", "Choose mode"],
    ["What matters most?", "Choose a priority for the new plan. Every mode checks capacity, accessible seats and guest separation rules.", "Optimize"],
    ["Review the new plan", "", "Add 5 guests"],
    ["A last-minute RSVP", "", "See impact"],
    ["Before and after", "", "Finish tour"],
  ];
  $("tourProgress").max = steps.length;

  function highlight(id) {
    picked = id;
    const delayed = step >= 3;
    const minutes = (delayed ? demo.noon : demo.morning)[id];
    map.update(delayed ? 750 : 660, id, defaults);
    $("tourCaption").textContent = tableName(id) + " · " + minutes + " min sun" +
      (step === 3 && id === demo.start.G001 ? " · previously " + demo.morning[id] + " min" : "");
  }

  function comparison(rows) {
    focus.innerHTML = '<div class="tourComparison"><div><b>At 12:30 PM</b><b>Before</b><b>After</b></div>' +
      rows.map(([name, a, b]) => `<div><span>${name}</span><b>${a}</b><b>${b}</b></div>`).join("") + "</div>";
  }

  function compareModes() {
    const rows = modes.map(m => ({ name: m.name, ...demo.plan(m.value, false).stats }));
    const fields = ["met", "average", "moved", "together"];
    const best = fields.map(field => (field === "moved" ? Math.min : Math.max)(...rows.map(r => r[field])));
    const grid = document.createElement("table");
    grid.className = "tourModes";
    grid.innerHTML = '<thead><tr><th>Mode</th><th>Light</th><th>Avg min</th><th>Moved</th><th>Families</th></tr></thead>';
    const body = grid.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      const name = document.createElement("th");
      name.scope = "row";
      name.textContent = row.name;
      tr.append(name);
      fields.forEach((field, i) => {
        const cell = tr.insertCell();
        cell.textContent = field === "average" ? row.average.toFixed(1) : row[field];
        if (row[field] === best[i]) cell.className = "tourBest";
      });
    }
    focus.append(grid);
    const { total, groups, requests, matched } = rows[0];
    return {
      caption: `${total} light requests · ${groups} families · ${matched}/${requests} accessible seats`,
      text: `Move as few as ${best[2]} guests or seat all ${best[3]} families together. Green highlights the best values. Avg min measures time in preferred sun or shade.`,
    };
  }

  function show(index) {
    playback.clear();
    step = index;
    let [title, text, action] = steps[step];
    const { before, start, noon, initial } = demo;
    const modeName = modes.find(m => m.value === mode).name;
    let caption = "";
    $("tourTag").textContent = [
      "20 Dec · Rose Courtyard", "Pick a table", "Dadi & Dada · " + tableName(start.G001),
      "+90 min · Baraat delayed", "", "", "", modeName,
    ][step] || "";
    scene.hidden = [4, 5, 6, 8, 9].includes(step);
    focus.hidden = !scene.hidden;
    focus.replaceChildren();
    if (step === 4) {
      focus.innerHTML = '<div class="tourScores">' + [initial, before].map((s, i) =>
        `<div><b>${i ? "12:30 PM" : "11:00 AM"}</b><strong>${s.met} / ${s.total}</strong><div class="progress"><div style="width:${100 * s.met / s.total}%"></div></div></div>`
      ).join("") + "</div>";
      caption = "Light preferences met · original seating";
    } else if (step === 5) {
      ({ caption, text } = compareModes());
    } else if (step === 6) {
      const options = document.createElement("fieldset");
      options.setAttribute("aria-label", "Tour seating priority");
      for (const m of modes) {
        const label = document.createElement("label");
        label.innerHTML = '<input name="tourMode" type="radio"><span><b></b><small></small></span>';
        const radio = label.querySelector("input");
        radio.value = m.value;
        radio.checked = m.value === mode;
        radio.onchange = () => { mode = m.value; };
        label.querySelector("b").textContent = m.name;
        label.querySelector("small").textContent = m.hint;
        options.append(label);
      }
      focus.append(options);
      caption = "Choose a mode for the sample wedding";
    } else if (step === 8) {
      const { seats, moved } = demo.plan(mode, true);
      const count = new Set(demo.arrivals.map(g => seats[g.id])).size;
      focus.innerHTML = '<div class="tourFamily">' + demo.arrivals.map(g =>
        `<div class="row"><b>${g.name}</b>${g.needsAccessibleSeat ? "<small>Accessible</small>" : ""}<span>${tableName(seats[g.id])}</span></div>`
      ).join("") + "</div>";
      text = "The Iyers need five seats, including one accessible seat. " +
        (count === 1 ? "They sit together." : "They sit across " + count + " tables.") +
        (moved === 1 ? " One guest changes tables." : " " + moved + " existing guests change tables.");
      caption = "105 guests · " + modeName;
    } else if (step === 9) {
      const { stats, seats } = demo.plan(mode, true);
      const moved = Object.keys(start).filter(id => seats[id] !== start[id]).length;
      comparison([
        ["Guests seated", before.seated, stats.seated],
        ["Light matches", before.met + "/" + before.total, stats.met + "/" + stats.total],
        ["Accessible seats", before.matched + "/" + before.requests, stats.matched + "/" + stats.requests],
        ["Families together", before.together + "/" + before.groups, stats.together + "/" + stats.groups],
      ]);
      caption = modeName + " · delay and RSVP combined";
      text = `${before.seated - moved} guests kept their original tables and five joined. Both columns use the delayed start time. Finish to return to your plan.`;
    } else {
      let id = start.G001;
      if (step === 7) {
        const { seats, stats, moved } = demo.plan(mode, false);
        id = seats.G001;
        text = `${modeName} meets ${stats.met} of ${stats.total} light preferences. ${moved} guests change tables. Dadi gets ${noon[id]} minutes of sun at ${tableName(id)}. Now the Iyers call.`;
      }
      highlight(id);
      if (step === 7) playback.show(demo.guests, start, demo.plan(mode, false).seats);
    }
    if (caption) $("tourCaption").textContent = caption;
    $("tourClock").textContent = step < 3 ? "11:00 AM IST" : "12:30 PM IST";
    $("tourProgress").value = step + 1;
    $("tourStep").textContent = "Guided tour · " + (step + 1) + " / " + steps.length;
    $("tourTitle").textContent = title;
    $("tourText").textContent = text;
    $("tourBack").disabled = $("tourRestart").disabled = step === 0;
    $("tourNext").querySelector("span").textContent = action;
    if (dialog.open) {
      $("tourNext").focus({ preventScroll: true });
      dialog.scrollTop = 0;
      if (typeof matchMedia === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        dialog.querySelector(".tourGuide").animate?.([{ opacity: .65, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], 200);
    }
  }

  function restart() {
    mode = "balanced";
    if (map) map.control("reset");
    show(0);
  }
  $("tourStart").onclick = () => {
    demo = scenario();
    map ??= venue(scene, id => highlight(id));
    playback ??= seatPlayback(scene);
    restart();
    dialog.showModal();
    highlight(picked);
  };
  $("tourRestart").onclick = restart;
  dialog.addEventListener("close", () => playback?.clear());
  $("tourSkip").onclick = () => dialog.close();
  $("tourBack").onclick = () => show(step - 1);
  $("tourNext").onclick = () => step === steps.length - 1 ? dialog.close() : show(step + 1);
}

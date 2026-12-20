import { account, accessConfig, active } from "./access.js";
import { dashboard, measure } from "./impact.js";
import { lateFamily, completePlan } from "./rsvp.js";
import { guidedTour } from "./tour.js";
import { candidate, renderComparison } from "./comparison.js";
let lastImpact = null;
import { venue } from "../venue/scene.js";
import { seatPlayback } from "../venue/transitions.js";
import {
  defaults,
  estimate,
  preview,
  template,
  validDoc,
  remote,
} from "./planner.js";
let savedRev = 0,
  savedLabel = "Sample wedding";
let wedding = { ...defaults, id: crypto.randomUUID() };
const forecast = (n) => estimate(n, wedding);
import { sample, grandSample, getVenue } from "../shared/wedding.js";
let { tables } = getVenue();
import { solve } from "../solver/engine.js";
import {
  Sun,
  Moon,
  Accessibility,
  Users,
  Armchair,
  CheckCircle,
  ChevronRight,
  Info,
  UserRound,
  ArrowRight,
  Check,
  TriangleAlert,
} from "lucide";
const icons = {
  Sun,
  Moon,
  Accessibility,
  Users,
  Armchair,
  CheckCircle,
  ChevronRight,
  Info,
  UserRound,
  ArrowRight,
  Check,
  TriangleAlert,
};
const icon = (name, cls = "") =>
  '<svg aria-hidden="true" class="icon ' +
  cls +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">' +
  icons[name]
    .map(
      ([tag, attrs]) =>
        "<" +
        tag +
        " " +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(" ") +
        "/>",
    )
    .join("") +
  "</svg>";
const $ = (id) => document.getElementById(id);
const find = (id) => guests.find((g) => g.id === id);
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const time = (m) =>
  (Math.floor(m / 60) % 12 || 12) +
  ":" +
  String(m % 60).padStart(2, "0") +
  (m >= 720 ? " PM" : " AM");
const label = (id) => (id ? "Table " + id.slice(1) : "Unseated");
const api = location.protocol.startsWith("http") ? "/optimize" : "";
let guests = sample(),
  min = 660,
  light = forecast(min),
  assign = solve({ guests, tables, sunMinutesByTable: light }).assignments;
let chosen = assign.G001,
  base = min,
  dirty = false,
  report = "",
  page = "venue",
  timer,
  revision = 0;
const map = venue($("scene"), (id) => {
  chosen = id;
  render();
});
const playback = seatPlayback($("scene"));
let playedImpact = null;
$("tourStart").addEventListener("click", playback.stop);
$("mode").textContent =
  "Sample wedding · " +
  (api
    ? location.hostname.endsWith("amazonaws.com")
      ? "AWS Lambda"
      : "Server solver"
    : "Offline solver") +
  " · " +
  (map.webgl ? "Drag to orbit" : "2D floor plan");
if (!map.webgl) {
  $("plan").textContent = "2D view";
  $("plan").disabled = true;
}
const weddings = $("weddings");
document.addEventListener("click", e => {
  if (!weddings.contains(e.target) || e.target.closest(".file-list button")) weddings.open = false;
});
document.addEventListener("focusin", e => {
  if (!weddings.contains(e.target)) weddings.open = false;
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && weddings.open) {
    weddings.open = false;
    weddings.querySelector("summary").focus();
  }
});
function modal(title, body) {
  playback.stop();
  $("mt").textContent = title;
  $("content").innerHTML = body;
  if (!$("modal").open) $("modal").showModal();
  $("modal").scrollTop = 0;
}
$("close").onclick = () => $("modal").close();
function notice(s) {
  clearTimeout(timer);
  $("notice").textContent = s;
  $("notice").hidden = false;
  timer = setTimeout(() => ($("notice").hidden = true), 3500);
}
function navigate(to) {
  if (to !== "venue") playback.stop();
  page = to;
  for (const p of ["venue", "guests", "seating", "impact"])
    $(p).hidden = p !== to;
  document
    .querySelectorAll("nav button")
    .forEach((b) => {
      const current = b.dataset.page === to;
      b.classList.toggle("active", current);
      if (current) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
  render();
}
function summary(a, people = guests) {
  const prefer = people.filter((g) => g.sunPreference !== "any");
  const met = prefer.filter((g) =>
    g.sunPreference === "sun" ? light[a[g.id]] >= 30 : light[a[g.id]] < 30,
  ).length;
  const access = people.filter((g) => g.needsAccessibleSeat);
  const satisfied = tables.reduce(
    (s, t) =>
      s +
      Math.min(
        t.accessibleSeats,
        access.filter((g) => a[g.id] === t.id).length,
      ),
    0,
  );
  return {
    met,
    n: prefer.length,
    pct: prefer.length ? Math.round((met * 100) / prefer.length) : 100,
    access: access.length,
    satisfied,
  };
}
function overview() {
  const s = summary(assign);
  const free = tables.reduce((sum, t) => sum + t.capacity, 0) - guests.length;
  $("vacancies").textContent = free > 0 ? free + " free" : free === 0 ? "Full" : -free + " over";
  const stats = [
    ["Users", "Guests", guests.length],
    ["Armchair", "Tables", tables.length],
    ["UserRound", "Seated", guests.filter((g) => assign[g.id]).length],
  ];
  $("stats").innerHTML =
    '<div class="stats">' +
    stats
      .map(
        ([i, t, n]) =>
          '<div class="stat"><b>' +
          n +
          '</b><span class="small">' +
          icon(i) +
          t +
          "</span></div>",
      )
      .join("") +
    "</div>" +
    '<div class="row"><span>Light preferences met</span><b>' +
    (s.n ? s.pct + "%" : "—") +
    '</b></div><div class="progress"><div style="width:' +
    (s.n ? s.pct : 0) +
    '%"></div></div>' +
    '<div class="good">' +
    icon(s.satisfied === s.access ? "CheckCircle" : "TriangleAlert") +
    s.satisfied +
    " of " +
    s.access +
    ' accessible seats matched</div><button class="link insights" data-page="impact">Explore impact →</button>';
}
function person(g) {
  return (
    '<div class="person"><span class="avatar">' +
    esc(
      g.name
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .slice(0, 2),
    ) +
    "</span><span>" +
    esc(g.name) +
    "</span>" +
    (g.needsAccessibleSeat
      ? '<span title="Accessible seat">' +
        icon("Accessibility", "access") +
        "</span>"
      : "") +
    (g.sunPreference !== "any"
      ? '<span title="Prefers ' +
        g.sunPreference +
        '">' +
        icon(g.sunPreference === "sun" ? "Sun" : "Moon", g.sunPreference) +
        "</span>"
      : "") +
    "</div>"
  );
}
function card(t, all = false) {
  const group = guests.filter((g) => assign[g.id] === t.id),
    n = light[t.id];
  return (
    '<div class="row"><h2>' +
    label(t.id) +
    '</h2><span class="badge ' +
    (n < 30 ? "shade" : "") +
    '">' +
    icon(n < 30 ? "Moon" : "Sun") +
    n +
    " min sun</span></div>" +
    '<div class="muted">' +
    group.length +
    " / " +
    t.capacity +
    " seats filled &nbsp; · &nbsp; " +
    t.accessibleSeats +
    " accessible</div>" +
    '<div class="seats" aria-hidden="true">' +
    Array.from({ length: t.capacity }, (_, i) => i < group.length ? '<i class="taken"></i>' : '<i></i>').join("") +
    "</div>" +
    (group.length
      ? group
          .slice(0, all ? 10 : 3)
          .map(person)
          .join("")
      : '<p class="small">No guests assigned.</p>') +
    '<button class="link" data-' +
    (all ? "locate" : "details") +
    '="' +
    t.id +
    '">' +
    (all ? "Show on map" : "View table details") +
    icon("ChevronRight") +
    "</button>"
  );
}
function rows() {
  const list = guests.filter((g) =>
    (g.name + " " + g.familyId)
      .toLowerCase()
      .includes($("find").value.toLowerCase()),
  );
  $("matches").textContent = list.length === guests.length ? guests.length : list.length + " of " + guests.length;
  $("rows").innerHTML =
    list
      .map(
        (g) =>
          "<tr><td>" +
          esc(g.name) +
          "</td><td>" +
          esc(g.familyId) +
          "</td><td>" +
          { sun: "Sun", shade: "Shade", any: "Either" }[g.sunPreference] +
          "</td><td>" +
          (g.needsAccessibleSeat ? "Yes" : "—") +
          "</td><td>" +
          label(assign[g.id]) +
          '</td><td><button class="link" data-edit="' +
          g.id +
          '">Edit</button></td></tr>',
      )
      .join("") || '<tr><td colspan="6" class="empty">No guests found</td></tr>';
}
const priority = () => document.querySelector('#priorities input:checked');
const modeLabel = () => priority().labels[0].querySelector("b").textContent;
let optimizing = false, modeRevision = 0;
$("priorities").onchange = () => {
  modeRevision++;
  if (page === "impact") render();
};
function render() {
  if (!lastImpact && playedImpact) {
    playback.clear();
    playedImpact = null;
  }
  $("status").textContent =
    revision === savedRev ? savedLabel : "Unsaved changes";
  $("opt").disabled = optimizing || !guests.length;
  $("rsvp").disabled = optimizing;
  $("mode").textContent =
    (wedding.venueId === "grand" ? "Grand Courtyard · " : "Rose Courtyard · ") +
    wedding.city +
    " · " +
    wedding.date +
    (api ? " · Server solver" : " · Offline solver");
  const change = base !== min || dirty;
  $("alert").hidden = !change;
  const table = assign[guests[0]?.id],
    loss = !dirty && light[table] < forecast(base)[table];
  $("alert").innerHTML =
    icon("Info") +
    (dirty
      ? "Guest list changed. Review the seating for " + time(min) + "."
      : "Start shifted from " +
        time(base) +
        " to " +
        time(min) +
        ". " +
        (loss
          ? esc(guests[0].name) +
            " at " +
            label(table) +
            " now has " +
            light[table] +
            " min of sun instead of " +
            forecast(base)[table] +
            "."
          : "Check the new light preferences before optimizing.")) +
    (!dirty
      ? '<button class="link" data-minute="' +
        base +
        '">Undo time change</button>'
      : "");
  $("delay").disabled = min > 870;
  if (page === "venue") {
    $("range").value = min;
    $("range").style.setProperty("--p", ((min - 540) / 420) * 100 + "%");
    $("clock").textContent = time(min);
    map.update(min, chosen, wedding);
    if (lastImpact && lastImpact !== playedImpact) {
      playback.show(guests, lastImpact.before, assign);
      playedImpact = lastImpact;
    }
    overview();
    const selected = tables.find(t => t.id === chosen);
    $("info").innerHTML = card(selected);
    const count = guests.filter(g => assign[g.id] === selected.id).length;
    $("tablePeek").dataset.details = selected.id;
    $("tablePeek").querySelector("span").textContent =
      label(selected.id) + " · " + count + "/" + selected.capacity + " seated · View details";
  } else if (page === "impact") {
    $("impact").innerHTML = dashboard({
      tables, guests,
      assign,
      light,
      last: lastImpact?.mode === priority().value ? lastImpact : null,
      mode: priority().value,
      modeLabel: modeLabel(),
      clock: time(min),
      esc,
    });
    if ($("inspect")) $("inspect").onclick = compare;
    if ($("printImpact")) $("printImpact").onclick = () => window.print();
    if ($("seek"))
      $("seek").oninput = (e) =>
        document
          .querySelectorAll(".moveList .reason")
          .forEach(
            (row) =>
              (row.hidden = !row
                .querySelector("b")
                .textContent.toLowerCase()
                .includes(e.target.value.trim().toLowerCase())),
          );
  } else if (page === "guests") rows();
  else
    $("chart").innerHTML = tables
      .map((t) => '<div class="card info">' + card(t, true) + "</div>")
      .join("");
}
function setTime(n) {
  lastImpact = null;
  min = Math.max(540, Math.min(960, n));
  light = forecast(min);
  revision++;
  render();
}
$("range").oninput = (e) => setTime(+e.target.value);
$("delay").onclick = () => setTime(min + 90);
$("earlier").onclick = () => setTime(min - 15);
$("later").onclick = () => setTime(min + 15);
$("find").oninput = rows;
document.querySelector(".ticks").innerHTML = Array.from(
  { length: 8 },
  (_, i) =>
    '<button data-minute="' +
    (540 + i * 60) +
    '">' +
    time(540 + i * 60).replace(":00", "") +
    "</button>",
).join("");
function details(id) {
  const t = tables.find((t) => t.id === id);
  modal(
    label(id),
    " <p>" +
      light[id] +
      " estimated minutes of direct sunlight between " +
      time(min) +
      " and " +
      time(min + 60) +
      ". " +
      t.accessibleSeats +
      " designated accessible seats.</p>" +
      guests
        .filter((g) => assign[g.id] === id)
        .map(person)
        .join(""),
  );
}
function edit(g) {
  const capacity = tables.reduce((n,t) => n + t.capacity, 0);
  if (!g && guests.length >= capacity) return notice("All " + capacity + " seats are in use.");
  const id =
    g?.id ||
    Array.from(
      { length: capacity + 1 },
      (_, i) => "G" + String(i + 1).padStart(3, "0"),
    ).find((x) => !find(x));
  modal(
    g ? "Edit guest" : "Add guest",
    '<form id="edit"><label>Guest name<input id="name" required maxlength="55" value="' +
      esc(g?.name || "") +
      '"></label><label>Family group<input id="family" required maxlength="40" value="' +
      esc(g?.familyId || "") +
      '"></label><label>Light preference<select id="pref"><option value="any">Either</option><option value="sun">Sunlight</option><option value="shade">Shade</option></select></label><label><input type="checkbox" id="accessible" ' +
      (g?.needsAccessibleSeat ? "checked" : "") +
      '> Needs an accessible seat</label><label>Keep apart from<select id="apart" multiple size="4">' +
      guests
        .filter((x) => x.id !== id)
        .map((x) => '<option value="' + x.id + '">' + esc(x.name) + "</option>")
        .join("") +
      '</select></label><button class="primary">Save guest</button></form>',
  );
  $("pref").value = g?.sunPreference || "any";
  for (const o of $("apart").options)
    o.selected = g?.keepApartFrom.includes(o.value) ?? false;
  $("edit").onsubmit = (e) => {
    e.preventDefault();
    if (!$("name").value.trim() || !$("family").value.trim()) return;
    const guest = {
      id,
      name: $("name").value.trim(),
      familyId: $("family").value.trim(),
      sunPreference: $("pref").value,
      needsAccessibleSeat: $("accessible").checked,
      keepApartFrom: Array.from($("apart").selectedOptions, (o) => o.value),
    };
    if (guest.needsAccessibleSeat && !g?.needsAccessibleSeat &&
        guests.filter(x => x.needsAccessibleSeat).length >= tables.reduce((n,t) => n + t.accessibleSeats, 0))
      return notice("All accessible seats are in use.");
    if (guest.keepApartFrom.length > 120) return notice("Select up to 120 separation rules per guest.");
    if (g) Object.assign(g, guest);
    else guests.push(guest);
    lastImpact = null;
    report = "";
    dirty = true;
    revision++;
    $("modal").close();
    render();
  };
}
$("add").onclick = () => edit();
function compare() {
  modal(
    "Seating comparison",
    report ||
      "<p>Change the start time and optimize seating to compare the plans.</p>",
  );
}
$("compare").onclick = compare;
$("opt").onclick = () => optimize();
$("rsvp").onclick = () => {
  const { arrivals, error } = lateFamily(guests, tables);
  if (error) return modal("Last-minute RSVP", "<p>" + esc(error) + " Your plan is unchanged.</p>");
  optimize(arrivals);
};
function solverInput(people) {
  const families = new Map();
  return {
    guests: people.map(({ id, sunPreference, needsAccessibleSeat, keepApartFrom, familyId }) => {
      if (!families.has(familyId)) families.set(familyId, id);
      return { id, sunPreference, needsAccessibleSeat, keepApartFrom, familyId: families.get(familyId) };
    }),
    tables,
    sunMinutesByTable: light,
    previousAssignments: assign,
  };
}

const comparison = $("modeDashboard");
$("closeComparison").onclick = () => comparison.close();
$("compareModes").onclick = async () => {
  if (optimizing) return;
  if (!guests.length) return modal("Compare seating modes", "<p>Add guests or import a guest list to compare plans.</p>");
  playback.stop();
  const input = solverInput(guests);
  const rev = revision;
  const body = $("comparisonBody");
  $("comparisonContext").textContent = guests.length + " guests · " + time(min) + " IST · Same starting seats for every mode";
  body.innerHTML = '<p role="status">Comparing seating plans…</p>';
  const loading = body.firstElementChild;
  comparison.showModal();
  comparison.scrollTop = 0;
  const options = [];
  try {
    for (const radio of document.querySelectorAll("#priorities input")) {
      // Yield between the four local solves so the dialog can paint and close.
      await new Promise(resolve => setTimeout(resolve, 0));
      if (!comparison.open || !loading.isConnected) return;
      const label = radio.labels[0];
      loading.textContent = "Comparing seating plans · " + (options.length + 1) + " of 4";
      options.push({
        ...candidate(input, radio.value),
        radio, selected: radio.checked,
        label: label.querySelector("b").textContent,
        icon: label.querySelector("svg").outerHTML,
      });
    }
    body.innerHTML = renderComparison(input, options, esc);
    for (const button of body.querySelectorAll("[data-review]")) {
      button.onclick = () => {
        if (rev !== revision) {
          comparison.close();
          return notice("Inputs changed. Compare the plans again.");
        }
        optimize([], options.find(o => o.mode === button.dataset.review));
      };
    }
  } catch {
    body.innerHTML = '<p role="alert">Could not compare these plans. Your seating is unchanged.</p>';
  }
};
async function optimize(arrivals = [], choice = null) {
  if (optimizing) return;
  const rsvp = arrivals.length > 0;
  const people = rsvp ? [...guests, ...arrivals] : guests;
  let loading;
  if (rsvp || (choice && api)) {
    modal(rsvp ? "Last-minute RSVP" : "Review seating", '<p role="status" id="placing">' +
      (rsvp ? "Finding seats for five guests…" : "Checking this plan with the server…") + "</p>");
    loading = $("placing");
  }
  const dismissed = () => loading && (!$("modal").open || !loading.isConnected);
  const mode = choice?.mode ?? priority().value, requestedModeRevision = modeRevision;
  const payload = { mode, ...solverInput(people) };
  const rev = revision;
  optimizing = true;
  $("tourStart").disabled = true;
  $("compareModes").disabled = true;
  $("rsvp").disabled = true;
  $("opt").disabled = true;
  try {
    const result = api
      ? await (
          await fetch(api, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(15000),
          })
        ).json()
      : choice?.result ?? solve(payload);
    if (dismissed()) return;
    if (rev !== revision || requestedModeRevision !== modeRevision) {
      if (loading) $("modal").close();
      return notice("Inputs changed. Run the optimizer again.");
    }
    if (result.warnings?.length)
      return modal(
        "Review constraints",
        "<p>" + esc(result.warnings[0]) + "</p>",
      );
    const { assignments: next } = result;
    if (!completePlan(people, next, tables)) throw Error("Invalid seat proposal");
    if (choice && people.some(g => choice.result.assignments[g.id] !== next[g.id]))
      return modal("Plan changed", "<p>The server returned a different plan. Refresh the planner and compare again. Your seating is unchanged.</p>");
    const moves = guests.filter(g => assign[g.id] && next[g.id] !== assign[g.id]).map(g => g.id);
    const before = summary(assign),
      after = summary(next, people);
    const changes = guests.filter((g) => next[g.id] !== assign[g.id]);
    const families = measure(people, next, light, tables);
    const seated = guests.filter(g => assign[g.id]).length;
    const incomingTables = new Set(arrivals.map(g => next[g.id]));
    const arrivalSummary = rsvp ? `
      <section class="arrival">
        <div class="row"><b>${esc(arrivals[0].familyId)} family</b><span>+5 sample guests</span></div>
        <p>${incomingTables.size === 1 ? "All five together" : "Split across " + incomingTables.size + " tables"} · 1 accessible seat</p>
        <div class="arrival-stats">
          <span><strong>${guests.length} → ${people.length}</strong>Guests</span>
          <span><strong>${seated - moves.length}</strong>Stay put</span>
          <span><strong>${moves.length}</strong>Move tables</span>
        </div>
      </section>
      ${arrivals.map(g => `<div class="arrival-seat"><b>${esc(g.name)}</b><small>${g.needsAccessibleSeat ? "Accessible · " : ""}${g.sunPreference === "any" ? "Either" : g.sunPreference === "sun" ? "Sun" : "Shade"}</small><span>${label(next[g.id])}</span></div>`).join("")}
    ` : "";
    let proposal =
      '<b class="strategy">' + esc(choice?.label ?? modeLabel()) + '</b>' +
      arrivalSummary +
      "<p>At " +
      time(min) +
      ", " +
      after.met +
      " of " +
      after.n +
      " light preferences are met. " +
      moves.length +
      (moves.length === 1 ? " guest changes tables" : " guests change tables") +
      (rsvp && min !== base ? " compared with the " + time(base) + " plan, including the time change" : "") +
      '.</p><div class="row"><b>Light preferences</b><b>' +
      before.pct +
      "% → " +
      after.pct +
      '%</b></div><p class="good">' +
      icon("CheckCircle") +
      after.satisfied +
      " of " +
      after.access +
      " accessible seats matched</p>" +
      '<div class="row"><b>Families together</b><b>' +
      families.together + " / " + families.groups + "</b></div>";
    if (result.metrics)
      proposal +=
        '<details class="aws"><summary>AWS Lambda Powertools · Run metrics</summary><p>Solver time · ' +
        result.metrics.SolveTime +
        " ms<br>Light matches · " +
        result.metrics.MatchedBefore +
        " → " +
        result.metrics.MatchedAfter +
        " guests<br>Guests moved · " +
        result.metrics.GuestsMoved +
        "</p><pre>" +
        esc(JSON.stringify(result.metrics, null, 2)) +
        "</pre></details>";
    if (changes.length)
      proposal +=
        (rsvp ? "<h3>Existing guest changes</h3>" : "<h3>Table changes</h3>") +
        changes
          .map(
            ({ id, name }) =>
              `<div class="reason"><div class="row"><b>${esc(name)}</b><span>${label(assign[id])} → ${label(next[id])}</span></div><p>${esc(result.reasonsByGuestId?.[id] || "Assigned with the current constraints.")}</p></div>`,
          )
          .join("");
    else proposal += "<p>All current assignments can stay in place.</p>";
    modal(
      rsvp ? "Last-minute RSVP preview" : "Review seating",
      proposal +
        (rsvp ? '<p class="small">Preview only. Cancel to keep your guest list and seating unchanged.</p>' : "") +
        '<div class="apply actions"><button id="cancel">Cancel</button><button class="primary" id="apply">' +
        (rsvp ? "Add 5 &amp; apply" : "Apply plan") + '</button></div>',
    );
    $("cancel").onclick = () => $("modal").close();
    $("apply").onclick = () => {
      if (choice) {
        choice.radio.checked = true;
        modeRevision++;
        comparison.close();
      }
      lastImpact = { ...result, before: assign, beforeGuests: guests, mode };
      report = proposal;
      if (rsvp) {
        guests = people;
        chosen = next[arrivals[0].id];
        $("find").value = "";
      } else if (moves.includes(guests[0]?.id)) chosen = next[guests[0].id];
      assign = next;
      base = min;
      dirty = false;
      revision++;
      $("modal").close();
      if (choice) {
        navigate("venue");
        $("scene").scrollIntoView?.({ block: "center" });
      } else render();
      notice((rsvp ? "5 guests added" : "Plan applied") + " · " + moves.length + " guests moved");
    };
  } catch {
    if (dismissed()) return;
    modal(
      "Could not optimize",
      "<p>The solver endpoint did not respond correctly. Your previous seating is unchanged. Check the server or use the standalone offline file.</p>",
    );
  } finally {
    optimizing = false;
    $("tourStart").disabled = false;
    $("compareModes").disabled = false;
    $("rsvp").disabled = false;
    $("opt").disabled = !guests.length;
  }
}
$("help").onclick = () =>
  modal(
    "About MandapOS",
    "<p>The sample uses Delhi on 20 December 2026 and a fictional venue. Drag to orbit, or zoom in and drag to pan. Select a table to see its guests.</p><p>Sun minutes estimate direct light at each table centre during the following hour. Buildings are modelled. Clouds, trees and decorations are excluded from scoring. Sun preference means at least 30 minutes. Shade means less.</p><p>The solver checks capacity, designated accessible seats and separation rules. It rewards preferred light, sitting with family and fewer moves. It does not certify physical accessibility.</p><p>Use Save to keep a copy, then Open after reload.</p>",
  );
$("reset").onclick = () =>
  modal(
    "Reset the demo?",
    '<p>This clears guest edits and restores the 11 AM sample plan.</p><button class="primary" id="confirmReset">Reset wedding</button>',
  );
$("export").onclick = () => {
  const quote = (v) =>
    '"' +
    String(v)
      .replace(/^(\s*[=+@\-\t\r])/, "'$1")
      .replaceAll('"', '""') +
    '"';
  const csv = [
    [
      "Guest",
      "Family",
      "Preference",
      "Accessible seat needed",
      "Table",
      "Start IST",
      "Sun minutes",
      "Plan status",
    ],
    ...guests.map((g) => [
      g.name,
      g.familyId,
      g.sunPreference,
      g.needsAccessibleSeat,
      label(assign[g.id]),
      time(min),
      light[assign[g.id]] ?? "",
      dirty || base !== min ? "Needs review" : "Optimized",
    ]),
  ]
    .map((r) => r.map(quote).join(","))
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv" }),
  );
  a.download = "MandapOS-seating.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.page) {
    navigate(d.page);
    window.scrollTo(0, 0);
  }
  if (d.control) {
    const top = map.control(d.control);
    $("plan").childNodes[1].textContent = top ? " 2D view " : " 3D view ";
  }
  if (d.minute) setTime(+d.minute);
  if (d.edit) edit(find(d.edit));
  if (d.details) details(d.details);
  if (d.locate) {
    chosen = d.locate;
    navigate("venue");
    window.scrollTo(0, 0);
  }
  if (b.id === "confirmReset") location.reload();
});
render();

function activate(doc, source) {
  lastImpact = null;
  wedding = { ...doc };
  tables = getVenue(doc.venueId).tables;
  $("venueName").textContent = doc.venueId === "grand" ? "Grand Courtyard" : "Rose Courtyard";
  guests = doc.guests;
  assign = doc.assignments;
  min = base = doc.startMin;
  light = forecast(min);
  chosen = assign[guests[0]?.id] || tables[0].id;
  dirty = guests.some((g) => !assign[g.id]);
  report = "";
  revision++;
  $("find").value = "";
  document.querySelector("h1").textContent = doc.coupleNames;
  $("dateLabel").textContent = new Date(
    doc.date + "T12:00:00Z",
  ).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  $("cityLabel").textContent = doc.city;
  if (source) {
    savedRev = revision;
    savedLabel = source;
    dirty = dirty || !!doc.review;
  }
  $("modal").close();
  navigate(guests.length ? "venue" : "guests");
}
$("create").onclick = () => {
  modal(
    "Create wedding",
    '<form id="setup"><label>Couple names<input required maxlength="60" name="couple" placeholder="Riya & Dev"></label><label>Wedding date<input required name="day" type="date" min="2020-01-01" max="2100-12-31" value="2026-12-20"></label><label>City<select name="city"><option>Delhi</option><option>Jaipur</option><option>Lucknow</option></select></label><label>Start time · IST<input required type="time" name="start" min="09:00" max="16:00" step="900" value="11:00"></label><label>Venue<select name="venue"><option value="courtyard">Rose Courtyard · 120 seats</option><option value="grand">Grand Courtyard · 500 seats</option></select></label><p>Starts an empty list and replaces the current workspace. Save any changes first.</p><button class="primary">Create wedding</button></form><button type="button" class="link" id="grandSample">Try Grand Courtyard with 400 sample guests</button>',
  );
  $("grandSample").onclick = () => {
    const people = grandSample();
    const doc = { ...defaults, venueId: "grand", startMin: 660, id: crypto.randomUUID() };
    const result = solve({ guests: people, mode: "balanced", tables: getVenue("grand").tables,
      sunMinutesByTable: estimate(doc.startMin, doc) });
    if (result.warnings.length) return notice(result.warnings[0]);
    activate({ ...doc, guests: people, assignments: result.assignments });
  };
  $("setup").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      [h, m] = f.get("start").split(":").map(Number);
    if (!f.get("couple").trim()) return;
    activate({
      ...defaults,
      id: crypto.randomUUID(),
      coupleNames: f.get("couple").trim(),
      date: f.get("day"),
      city: f.get("city"),
      venueId: f.get("venue"),
      startMin: h * 60 + m,
      guests: [],
      assignments: {},
    });
  };
};
$("sample").onclick = () => $("reset").click();
$("import").onclick = () => {
  modal(
    "Import guest list",
    '<p>For 121–500 guests, create a wedding in Grand Courtyard first. Use fictional data. Import replaces all guests and clears seating after confirmation.</p><a download="guests.csv" href="data:text/csv;charset=utf-8,' +
      encodeURIComponent(template) +
      '">Download CSV template</a><label>CSV file<input type="file" id="csv" accept=".csv"></label><div id="preview"></div>',
  );
  $("csv").onchange = async (e) => {
    const file = e.target.files[0],
      out = $("preview");
    out.textContent = "";
    if (!file) return;
    if (file.size > 200000) return (out.textContent = "File exceeds 200 KB.");
    const result = preview(await file.text(), tables);
    if (e.target.files[0] !== file || !out.isConnected) return;
    const { list, errors } = result;
    if (errors.length)
      return (out.textContent = errors.slice(0, 12).join("\n"));
    out.innerHTML =
      "<p>" +
      list.length +
      " guests · " +
      list.filter((g) => g.needsAccessibleSeat).length +
      ' accessible seats</p><div class="scroll">' +
      list
        .map(
          (g) =>
            '<div class="person">' +
            esc(g.id) +
            " · " +
            esc(g.name) +
            " · " +
            g.sunPreference +
            "</div>",
        )
        .join("") +
      '</div><button class="primary" id="accept">Replace list with ' +
      list.length +
      " guests</button>";
    $("accept").onclick = () => {
      guests = list;
      assign = {};
      lastImpact = null;
      report = "";
      dirty = true;
      report = "";
      revision++;
      $("find").value = "";
      $("modal").close();
      render();
    };
  };
};

const key = "mandapOS.v1.";
function snapshot() {
  const { id, coupleNames, date, city, venueId, version } = wedding;
  return {
    id,
    coupleNames,
    date,
    city,
    venueId,
    version,
    startMin: min,
    guests,
    assignments: assign,
  };
}
account($("account"), notice, () => {
  if ($("modal").open && $("storageAccount")) storageDialog(!!$("local"));
});
function storageDialog(save) {
  const localServer = ["localhost", "127.0.0.1", "[::1]"].includes(
    location.hostname,
  );
  const allowStorage = api && (accessConfig ? active() : localServer);
  const doc = snapshot();
  let local = [];
  try {
    for (const k of Object.keys(localStorage).filter((x) =>
      x.startsWith(key),
    )) {
      try {
        const d = JSON.parse(localStorage.getItem(k));
        if (validDoc(d)) local.push(d);
      } catch {}
    }
  } catch {}
  modal(
    save ? "Save wedding" : "Open wedding",
    "<p>For fictional guest data only. Browser copies stay on this device. " +
      (save
        ? "Saving again updates this wedding’s copy."
        : "Opening replaces unsaved changes.") +
      "</p>" +
      (save
        ? '<button class="primary" id="local">Save in browser</button>'
        : local
            .map(
              (d, i) =>
                '<button class="saved" data-idx="' +
                i +
                '">' +
                esc(d.coupleNames) +
                " · " +
                d.date +
                " · " +
                d.guests.length +
                " guests</button>",
            )
            .join("") || "<p>No browser copies yet.</p>") +
      (allowStorage
        ? '<hr><label>Server wedding ID<input id="wid" value="' +
          esc(doc.id) +
          '" ' +
          (save ? "readonly" : "") +
          '></label><button id="network">' +
          (save ? "Save to server" : "Open from server") +
          "</button>"
        : "") +
      (api && !allowStorage
        ? accessConfig
          ? '<button id="storageAccount">' + (accessConfig.signupUrl ? "Sign in or create account" : "Sign in") + ' for cloud storage</button>'
          : "<p>Server storage is not configured. Use a browser copy.</p>"
        : "") +
      '<p id="feedback" role="alert"></p>',
  );
  const fail = $("feedback");
  if ($("storageAccount")) $("storageAccount").onclick = () => $("account").click();
  function saved(label) {
    savedRev = revision;
    savedLabel = label;
    $("modal").close();
    render();
    notice(label);
  }
  document
    .querySelectorAll(".saved")
    .forEach(
      (b) =>
        (b.onclick = () =>
          activate(local[b.dataset.idx], "Opened browser copy")),
    );
  if (save)
    $("local").onclick = () => {
      try {
        if (!validDoc(doc))
          throw Error("Check guest constraints and settings.");
        localStorage.setItem(
          key + doc.id,
          JSON.stringify({ ...doc, review: dirty || base !== min }),
        );
        saved("Saved in browser");
      } catch (e) {
        fail.textContent = e.message;
      }
    };
  if (allowStorage)
    $("network").onclick = async (e) => {
      const button = e.target,
        rev = revision;
      button.disabled = true;
      fail.textContent = save ? "Saving…" : "Loading…";
      try {
        const result = await remote($("wid").value.trim(), save ? doc : null);
        if (!button.isConnected || !$("modal").open || revision !== rev) return;
        if (save) {
          wedding.version = result.version;
          saved("Saved on server · v" + result.version);
        } else activate(result, "Opened server copy");
      } catch (err) {
        fail.textContent = err.message + " Current edits retained.";
      } finally {
        button.disabled = false;
      }
    };
}
$("store").onclick = () => storageDialog(true);
$("open").onclick = () => storageDialog(false);
guidedTour();

import { tables } from "../shared/wedding.js";

// Unseated guests have a destination, but no route from a previous table.
export function seatingChanges(guests, before, after) {
  const groups = new Map();
  let moved = 0, seated = 0;
  for (const guest of guests) {
    const from = before[guest.id], to = after[guest.id];
    if (!to || from === to) continue;
    const key = (from || "") + "/" + to;
    if (!groups.has(key)) groups.set(key, { from, to, name: guest.name, count: 0 });
    groups.get(key).count++;
    if (from) moved++;
    else seated++;
  }
  const routes = [...groups.values()].sort((a, b) => Number(!a.from) - Number(!b.from));
  return { routes, moved, seated };
}

function svg(tag, attributes) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

// Draw on top of the renderer, using its projected pin positions even while
// orbiting, zooming, resizing or switching to the flat floor plan.
function marker(route, featured) {
  const group = svg("g", { class: route.from ? "transfer" : "arrivalMarker" });
  const border = svg("path", { class: "routeBorder" });
  const path = svg("path", { class: "routeLine", pathLength: 1 });
  const ring = svg("circle", { class: "destination" });
  const token = svg("g", { class: "traveller" });
  const number = svg("text", { x: route.from ? 7 : 0, y: 4, "text-anchor": "middle" });
  number.textContent = (route.from ? "" : "+") + route.count;
  token.append(svg("rect", { x: -19, y: -12, width: 38, height: 24, rx: 12 }));
  if (route.from) {
    token.append(svg("circle", { cx: -7, cy: -3, r: 3 }),
      svg("path", { d: "M-12 6Q-12 1 -7 1T-2 6Z" }));
  }
  if (featured) token.classList.add("featured");
  token.append(number);
  group.append(border, path, ring, token);

  function draw(t, points) {
    const [x, y] = points.get(route.to);
    const p = t * t * (3 - 2 * t);
    let cx = x, cy = y - 29;
    if (route.from) {
      const [a, b] = points.get(route.from);
      const dx = x - a, dy = y - b;
      // Bend opposite directions on return trips between the same two tables.
      const bend = Math.min(.46, 108 / Math.max(1, Math.hypot(dx, dy)));
      const u = (x + a) / 2 + dy * bend, v = (y + b) / 2 - dx * bend;
      const d = `M${a} ${b} Q${u} ${v} ${x} ${y}`;
      border.setAttribute("d", d);
      path.setAttribute("d", d);
      path.setAttribute("stroke-dasharray", p + " 1");
      const q = 1 - p;
      cx = q * q * a + 2 * p * q * u + p * p * x;
      cy = q * q * b + 2 * p * q * v + p * p * y;
    }
    token.setAttribute("transform", `translate(${cx} ${cy})`);
    ring.setAttribute("cx", x);
    ring.setAttribute("cy", y);
    ring.setAttribute("r", 16 + 14 * p);
    group.style.opacity = String(Math.min(1, t * 12, (1 - t) * 7));
  }
  return { group, draw };
}

export function seatPlayback(host) {
  const layer = svg("svg", { class: "seatMotion", "aria-hidden": "true" });
  const bar = document.createElement("div");
  bar.className = "moveBar";
  bar.hidden = true;
  const caption = document.createElement("span");
  const control = document.createElement("button");
  control.type = "button";
  bar.append(caption, control);
  host.append(layer);
  host.after(bar);
  const buttons = host.querySelectorAll(".pin");
  const pins = new Map(tables.map((t, i) => [t.id, buttons[i]]));
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let frame = null, change, summary;

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    layer.replaceChildren();
    control.textContent = "Replay";
    control.hidden = !!reduce?.matches || !window.requestAnimationFrame;
    caption.textContent = summary || "";
  }

  function play() {
    stop();
    if (bar.hidden || control.hidden || !host.clientWidth) return;
    const first = change.routes[0];
    const lead = first.from ? 1650 : 0;
    const rest = change.routes.length - Number(!!lead);
    const gap = Math.min(420, 2800 / Math.max(1, rest - 1));
    const tracks = change.routes.map((route, i) => {
      const featured = !!lead && !i;
      const start = featured ? 0 : lead + (i - Number(!!lead)) * gap;
      return { ...marker(route, featured), start, duration: featured ? lead : 1000 };
    });
    control.textContent = "Stop";
    const intro = first.from && first.name + (first.count > 1 ? " +" + (first.count - 1) : "") +
      " · " + first.from.slice(1) + " → " + first.to.slice(1);
    let origin;
    function tick(now) {
      origin ??= now;
      const elapsed = now - origin;
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h || reduce?.matches) return stop();
      const text = elapsed < lead ? intro : summary;
      if (caption.textContent !== text) caption.textContent = text;
      const points = new Map();
      for (const [id, pin] of pins) {
        points.set(id, [parseFloat(pin.style.left) * w / 100, parseFloat(pin.style.top) * h / 100]);
      }
      let pending = false;
      for (const track of tracks) {
        const t = (elapsed - track.start) / track.duration;
        if (t >= 1) {
          track.group.remove();
          continue;
        }
        pending = true;
        if (t < 0) continue;
        if (!track.group.parentNode) layer.append(track.group);
        track.draw(t, points);
      }
      if (!pending) return stop();
      frame = requestAnimationFrame(tick);
    }
    if (intro) caption.textContent = intro;
    frame = requestAnimationFrame(tick);
  }
  control.onclick = () => frame === null ? play() : stop();
  reduce?.addEventListener?.("change", stop);
  return {
    show(guests, before, after) {
      change = seatingChanges(guests, before, after);
      summary = [
        change.moved && change.moved + " moved",
        change.seated && change.seated + " newly seated",
      ].filter(Boolean).join(" · ");
      bar.hidden = !change.routes.length;
      play();
    },
    clear() {
      stop();
      bar.hidden = true;
      change = null;
      summary = "";
      caption.textContent = "";
    },
    stop,
  };
}

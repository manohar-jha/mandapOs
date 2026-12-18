import SunCalc from "suncalc";
import { tables, lit, forecast } from "../shared/wedding.js";
export const cities = {
  Delhi: [28.6139, 77.209],
  Jaipur: [26.9124, 75.7873],
  Lucknow: [26.8467, 80.9462],
};
export const defaults = {
  coupleNames: "Aarav & Meera",
  city: "Delhi",
  date: "2026-12-20",
  venueId: "courtyard",
  version: 0,
};
export function estimate(min, w) {
  if (w.city === "Delhi" && w.date === defaults.date) return forecast(min, w);
  const rays = Array.from({ length: 60 }, (_, i) => {
    const { azimuth: a, altitude: h } = SunCalc.getPosition(
      new Date(
        Date.parse(w.date + "T00:00:00+05:30") + (min + i + 0.5) * 60000,
      ),
      ...cities[w.city],
    );
    return [-Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)];
  });
  return Object.fromEntries(
    tables.map((t) => [t.id, rays.filter((s) => lit(t, s)).length]),
  );
}
export const header =
  "id,name,familyId,sunPreference,needsAccessibleSeat,keepApartFrom";
export const template =
  header +
  '\r\nG001,"Sharma, Asha",Sharma,sun,true,G002\r\nG002,Raj Rao,Rao,shade,false,\r\n';
export function validate(list) {
  const errors = [],
    ids = new Set(list.map((g) => g.id)),
    seen = new Set();
  if (list.length > 120) errors.push("Maximum capacity is 120 guests.");
  if (list.filter((g) => g.needsAccessibleSeat === true).length > 10)
    errors.push("Only 10 accessible seats available.");
  list.forEach((g, i) => {
    const err = (m) => errors.push("Row " + (i + 2) + " — " + m);
    if (typeof g.id !== "string" || !/^G\d{3}$/.test(g.id) || seen.has(g.id))
      err("Use a unique ID such as G001.");
    seen.add(g.id);
    if (
      typeof g.name !== "string" ||
      !g.name.trim() ||
      g.name.length > 55 ||
      typeof g.familyId !== "string" ||
      !g.familyId.trim() ||
      g.familyId.length > 40
    )
      err("Check name and family.");
    if (!["sun", "shade", "any"].includes(g.sunPreference))
      err("Choose sun, shade or any.");
    if (typeof g.needsAccessibleSeat !== "boolean")
      err("Use true or false for accessibility.");
    if (
      !Array.isArray(g.keepApartFrom) ||
      g.keepApartFrom.some((id) => !ids.has(id) || id === g.id)
    )
      err("A separation ID is missing or refers to this guest.");
  });
  return errors;
}
export function preview(text) {
  const rows = [],
    errors = [],
    fail = (m) => ({ errors: [m], list: [] });
  let row = [],
    field = "",
    quoted = false,
    end = false;
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? "\n";
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        end = true;
      }
    } else if (c === "," || c === "\n") {
      row.push(field.trim());
      field = "";
      end = false;
      if (c === "\n") {
        if (row.length > 1 || row[0]) rows.push(row);
        row = [];
      }
    } else if (c === '"' && !field && !end) quoted = true;
    else if (end || c === '"')
      return fail("Invalid quotes in row " + (rows.length + 1));
    else field += c;
  }
  if (quoted) return fail("Unclosed quote in row " + (rows.length + 1));
  if (rows.shift()?.join(",") !== header)
    return fail("Use the six headers from the template in order.");
  if (!rows.length) return fail("Include at least one guest.");
  const list = rows.map(
    ([id, name, familyId, sunPreference, a, apart, ...extra], i) => {
      if (extra.length || apart === undefined)
        errors.push("Row " + (i + 2) + " — expected six columns.");
      return {
        id,
        name,
        familyId,
        sunPreference,
        needsAccessibleSeat: a === "true" ? true : a === "false" ? false : null,
        keepApartFrom: apart ? apart.split("|").map((x) => x.trim()) : [],
      };
    },
  );
  return { list, errors: errors.concat(validate(list)) };
}

export function validDoc(w) {
  return (
    !!w &&
    typeof w.id === "string" &&
    /^[a-zA-Z0-9_-]{1,80}$/.test(w.id) &&
    typeof w.coupleNames === "string" &&
    !!w.coupleNames.trim() &&
    w.coupleNames.length <= 60 &&
    Object.hasOwn(cities, w.city) &&
    w.venueId === "courtyard" &&
    Number.isInteger(w.version) &&
    w.version >= 0 &&
    /^\d{4}-\d\d-\d\d$/.test(w.date) &&
    Number.isFinite(Date.parse(w.date)) &&
    Number.isInteger(w.startMin) &&
    w.startMin >= 540 &&
    w.startMin <= 960 &&
    w.startMin % 15 === 0 &&
    Array.isArray(w.guests) &&
    !validate(w.guests).length &&
    w.assignments &&
    typeof w.assignments === "object" &&
    !Array.isArray(w.assignments) &&
    Object.entries(w.assignments).every(
      ([id, t]) =>
        w.guests.some((g) => g.id === id) && tables.some((x) => x.id === t),
    )
  );
}
export async function remote(id, data) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id))
    throw Error("Enter a valid wedding ID.");
  const res = await fetch("/weddings/" + id, {
    method: data ? "PUT" : "GET",
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 409)
    throw Error("A newer version exists. Save a local copy before opening it.");
  if (!res.ok)
    throw Error("Wedding unavailable or server storage not connected.");
  const result = await res.json();
  if (
    result.id !== id ||
    !(data
      ? Number.isInteger(result.version) && result.version > data.version
      : validDoc(result))
  )
    throw Error("Invalid server response.");
  return result;
}

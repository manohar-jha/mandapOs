import { storageRequest } from "./access.js";
import { getVenue, tables, cities, forecast } from "../shared/wedding.js";
export { cities, forecast as estimate };
export const defaults = {
  coupleNames: "Aarav & Meera",
  city: "Delhi",
  date: "2026-12-20",
  venueId: "courtyard",
  version: 0,
};
export const header =
  "id,name,familyId,sunPreference,needsAccessibleSeat,keepApartFrom";
export const template =
  header +
  '\r\nG001,"Sharma, Asha",Sharma,sun,true,G002\r\nG002,Raj Rao,Rao,shade,false,\r\n';
export function validate(list, seating = tables) {
  const errors = [],
    ids = new Set(list.map((g) => g.id)),
    seen = new Set();
  const capacity = seating.reduce((n,t) => n + t.capacity, 0);
  const accessible = seating.reduce((n,t) => n + t.accessibleSeats, 0);
  if (list.length > capacity) errors.push("Maximum capacity is " + capacity + " guests.");
  if (list.filter((g) => g.needsAccessibleSeat === true).length > accessible)
    errors.push("Only " + accessible + " accessible seats available.");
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
      !Array.isArray(g.keepApartFrom) || g.keepApartFrom.length > 120 ||
      g.keepApartFrom.some((id) => !ids.has(id) || id === g.id)
    )
      err("A separation ID is missing or refers to this guest.");
  });
  return errors;
}
export function preview(text, seating = tables) {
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
  return { list, errors: errors.concat(validate(list, seating)) };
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
    ["courtyard", "grand"].includes(w.venueId) &&
    Number.isInteger(w.version) &&
    w.version >= 0 &&
    /^\d{4}-\d\d-\d\d$/.test(w.date) &&
    Number.isFinite(Date.parse(w.date)) &&
    new Date(w.date).toISOString().slice(0, 10) === w.date &&
    Number.isInteger(w.startMin) &&
    w.startMin >= 540 &&
    w.startMin <= 960 &&
    w.startMin % 15 === 0 &&
    Array.isArray(w.guests) &&
    !validate(w.guests, getVenue(w.venueId).tables).length &&
    w.assignments &&
    typeof w.assignments === "object" &&
    !Array.isArray(w.assignments) &&
    Object.entries(w.assignments).every(
      ([id, t]) =>
        w.guests.some((g) => g.id === id) && getVenue(w.venueId).tables.some((x) => x.id === t),
    )
  );
}
export async function remote(id, data) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id))
    throw Error("Enter a valid wedding ID.");
  const target = storageRequest(id);
  const res = await fetch(target.url, {
    redirect: "error",
    method: data ? "PUT" : "GET",
    headers: { "Content-Type": "application/json", ...target.headers },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 401 || res.status === 403)
    throw Error("Storage access denied. Sign in again.");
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

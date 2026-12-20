import SunCalc from "suncalc";
export const tables = Array.from({ length: 12 }, (_, i) => ({
  id: "T" + String(i + 1).padStart(2, "0"),
  x: [-9, -4, 4, 9][i % 4],
  z: [-4.5, 0.5, 5.5][Math.floor(i / 4)],
  capacity: 10,
  accessibleSeats: [1, 5, 6, 9, 10].includes(i) ? 2 : 0,
}));
// Metres, east +X and south +Z. South buildings are out of frame.
export const buildings = [
  [-14, 0, 2, 22, 7],
  [14, 0, 2, 22, 9],
  [1.3, 11, 6.6, 4, 12],
  [-10.3, 11, 5.4, 4, 9],
  [10.4, 11, 5.2, 4, 6],
];
export const cities = Object.freeze({
  Delhi: Object.freeze([28.6139, 77.209]),
  Jaipur: Object.freeze([26.9124, 75.7873]),
  Lucknow: Object.freeze([26.8467, 80.9462]),
});
export const solarDefaults = Object.freeze({
  city: "Delhi", date: "2026-12-20", venueId: "courtyard",
});
// A wider courtyard with a clear central aisle and ten accessible tables.
const grand = {
  tables: Array.from({ length: 50 }, (_, i) => ({
    id: "T" + String(i + 1).padStart(2, "0"),
    x: ((i % 10) - 4.5) * 5 + (i % 10 < 5 ? -3 : 3),
    z: Math.floor(i / 10) * 4.5 - 8,
    capacity: 10,
    accessibleSeats: [4, 5].includes(i % 10) ? 4 : 0,
  })),
  buildings: buildings.map(([x,z,w,d,h]) => [x*2.4,z*1.8,w*2.4,d*1.8,h*1.8]),
};
export function getVenue(venueId = "courtyard") {
  if (venueId === "grand") return grand;
  if (venueId !== "courtyard") throw new RangeError("Unknown venue: " + venueId);
  return { tables, buildings };
}
export function solarSettings(settings = {}) {
  const result = { ...solarDefaults, ...settings };
  if (!Object.hasOwn(cities, result.city)) throw new RangeError("Unknown city");
  if (typeof result.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(result.date) ||
      !Number.isFinite(Date.parse(result.date + "T00:00:00Z")) ||
      new Date(result.date + "T00:00:00Z").toISOString().slice(0, 10) !== result.date)
    throw new RangeError("Invalid wedding date");
  getVenue(result.venueId);
  return result;
}
function solarRay(min, settings) {
  const date = new Date(Date.parse(settings.date + "T00:00:00+05:30") + min * 60000);
  const { azimuth: a, altitude: h } = SunCalc.getPosition(date, ...cities[settings.city]);
  return [-Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)];
}
export function sun(min, settings) {
  if (!Number.isFinite(min)) throw new RangeError("Invalid IST minutes");
  return solarRay(min, solarSettings(settings));
}
// Intersect a ray from the tabletop toward the sun with each building prism.
export function lit({ x, z }, [dx, dy, dz], obstacles = buildings) {
  if (dy <= 0) return false;
  return !obstacles.some(([cx, cz, w, d, h]) => {
    const a = (cx - w / 2 - x) / (dx || 1e-12),
      b = (cx + w / 2 - x) / (dx || 1e-12);
    const c = (cz - d / 2 - z) / (dz || 1e-12),
      e = (cz + d / 2 - z) / (dz || 1e-12);
    return (
      Math.max(0, Math.min(a, b), Math.min(c, e)) <=
      Math.min((h - 0.8) / dy, Math.max(a, b), Math.max(c, e))
    );
  });
}
export function forecast(min, settings) {
  if (!Number.isInteger(min) || min < 0 || min >= 1440)
    throw new RangeError("Start must be integer IST minutes after midnight");
  const config = solarSettings(settings);
  const { tables, buildings: obstacles } = getVenue(config.venueId);
  const rays = Array.from({ length: 60 }, (_, i) => solarRay(min + i + 0.5, config));
  return Object.fromEntries(
    tables.map((t) => [t.id, rays.filter((s) => lit(t, s, obstacles)).length]),
  );
}
export function sample() {
  const surnames =
    "Sharma Kapoor Malhotra Gupta Mehta Khanna Verma Singh Arora Joshi Jain Batra Shah Sinha Patel Kohli Kumar Sen Roy Rao".split(
      " ",
    );
  const first =
    "Aditi Rohan Kavya Ishaan Tara Nisha Dhruv Simran Arjun Neha Dev Rahul Ananya Kiran Riya Anuj Siya Kabir Zoya Yash Naina Raj Asha Vikram".split(
      " ",
    );
  return Array.from({ length: 100 }, (_, i) => ({
    id: "G" + String(i + 1).padStart(3, "0"),
    name:
      [
        "Dadi",
        "Dada",
        "Priya Sharma",
        "Nikhil Sharma",
        "Diya Sharma",
        "Nani Kapoor",
        "Nana Kapoor",
      ][i] || first[i % first.length] + " " + surnames[Math.floor(i / 5)],
    familyId: surnames[Math.floor(i / 5)],
    sunPreference: i < 7 || i % 10 < 3 ? "sun" : i % 10 > 6 ? "shade" : "any",
    needsAccessibleSeat: [0, 5, 20, 42, 68].includes(i),
    keepApartFrom: i === 10 ? ["G021"] : [],
  }));
}

// Four independent guest lists with distinct guest, family and separation IDs.
export function grandSample() {
  return Array.from({length: 4}, (_, block) => {
    const shift = id => "G" + String(Number(id.slice(1)) + block * 100).padStart(3,"0");
    return sample().map(g => ({
      ...g, id: shift(g.id), name: block ? g.name + " " + (block + 1) : g.name,
      familyId: g.familyId + "-" + block, keepApartFrom: g.keepApartFrom.map(shift),
    }));
  }).flat();
}

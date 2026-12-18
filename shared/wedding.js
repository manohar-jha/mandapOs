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
export function sun(min) {
  const date = new Date(Date.UTC(2026, 11, 20, 0, min - 330));
  const { azimuth: a, altitude: h } = SunCalc.getPosition(
    date,
    28.6139,
    77.209,
  );
  return [-Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)];
}
// Intersect a ray from the tabletop toward the sun with each building prism.
export function lit({ x, z }, [dx, dy, dz]) {
  if (dy <= 0) return false;
  return !buildings.some(([cx, cz, w, d, h]) => {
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
export function forecast(min) {
  const rays = Array.from({ length: 60 }, (_, i) => sun(min + i + 0.5));
  return Object.fromEntries(
    tables.map((t) => [t.id, rays.filter((s) => lit(t, s)).length]),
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
        "Dadi Sharma",
        "Dada Sharma",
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

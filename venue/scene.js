import * as T from "three";
import { getVenue, sun, lit, solarSettings } from "../shared/wedding.js";
export function venue(host, select) {
  const canvas = document.createElement("canvas");
  host.prepend(canvas);
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-15, 15, 10, -10, 0.1, 150);
  const light = new T.DirectionalLight(0xffefd7, 2.42);
  let renderer,
    angle = 0,
    pitch = 0.71,
    zoom = 1,
    minute = 660,
    settings = solarSettings(),
    chosen = "T07",
    drag,
    panX = 0,
    panY = 0;
  let { tables, buildings } = getVenue();
  const layouts = new Map();
  function addPin(t) {
    let b = document.createElement("button");
    b.className = "pin";
    b.setAttribute("aria-label", "Table " + Number(t.id.slice(1)));
    b.textContent = t.id.slice(1);
    b.onclick = () => select(t.id);
    host.appendChild(b);
    return b;
  }
  const marks = tables.map(addPin);
  function switchLayout(id) {
    ({ tables, buildings } = getVenue(id));
    const large = id === "grand";
    host.classList.toggle("grand", large);
    while (marks.length > tables.length) marks.pop().remove();
    while (marks.length < tables.length) marks.push(addPin(tables[marks.length]));
    reset();
    if (!gl) return;
    if (!layouts.has(id)) {
      const group = new T.Group();
      construct(group, tables, buildings, large);
      layouts.set(id, group);
      scene.add(group);
    }
    for (const [key, group] of layouts) group.visible = key === id;
    const radius = large ? 42 : 20;
    Object.assign(light.shadow.camera, { left:-radius, right:radius, top:radius, bottom:-radius });
    light.shadow.camera.updateProjectionMatrix();
  }
  if (gl) {
    renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    scene.background = new T.Color("#c6c28d");
    scene.add(new T.HemisphereLight(0xfff8ef, 0xffdece, 1.98), light);
    light.castShadow = true;
    Object.assign(light.shadow.camera, {
      left: -20,
      right: 20,
      bottom: -20,
      top: 20,
      near: 0.5,
      far: 90,
    });
    light.shadow.camera.updateProjectionMatrix();
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.normalBias = 0.025;
    light.shadow.bias = -0.00012;
    switchLayout("courtyard");
  }
  function render() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    const large = settings.venueId === "grand";
    const height = (large ? Math.max(36, (64 * h) / w) :
      Math.max(pitch > 1.3 ? 20.4 : 18.2, (28 * h) / w)) / zoom,
      width = (height * w) / h;
    host.querySelector(".compass svg").style.transform =
      "rotate(" + -angle + "rad)";
    camera.position.set(
      55 * Math.sin(angle) * Math.cos(pitch),
      55 * Math.sin(pitch),
      55 * Math.cos(angle) * Math.cos(pitch),
    );
    camera.lookAt(0, 0, 0);
    const y = 1.92 + panY;
    Object.assign(camera, {
      left: -width / 2 + panX,
      right: width / 2 + panX,
      top: height / 2 + y,
      bottom: -height / 2 + y,
    });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const s = sun(minute, settings);
    if (gl) {
      light.position.set(...s).multiplyScalar(45);
      if (
        renderer.domElement.clientWidth !==
          Math.round(renderer.domElement.width / renderer.getPixelRatio()) ||
        renderer.domElement.clientHeight !==
          Math.round(renderer.domElement.height / renderer.getPixelRatio())
      )
        renderer.setSize(w, h, false);
      renderer.render(scene, camera);
    } else drawPlan(canvas, w, h, s, tables, buildings, large);
    tables.forEach((t, i) => {
      const p = new T.Vector3(t.x, 1.05, t.z).project(camera);
      const b = marks[i];
      let l = gl ? (1 + p.x) * 50 : 50 + t.x * 3.55 / (large ? 2.4 : 1),
        top = gl ? (1 - p.y) * 50 : 53 + t.z * 5.4 / (large ? 1.8 : 1);
      b.style.left = l + "%";
      b.style.top = top + "%";
      b.classList.toggle("picked", chosen === t.id);
      b.setAttribute("aria-pressed", String(chosen === t.id));
      b.title =
        "Table " + (i + 1) + " · " + (lit(t, s, buildings) ? "In sun" : "In shade");
    });
  }
  function reset() {
    angle = 0;
    pitch = 0.71;
    zoom = 1;
    panX = panY = 0;
  }
  if (gl) {
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      drag = [e.clientX, e.clientY];
    };
    canvas.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag[0],
        dy = e.clientY - drag[1];
      if (zoom > 1) {
        panX -= (dx * 0.028) / zoom;
        panY += (dy * 0.028) / zoom;
      } else {
        angle = Math.max(-0.6, Math.min(0.6, angle + dx * 0.004));
        pitch = Math.max(0.52, Math.min(1.56, pitch + dy * 0.005));
      }
      drag = [e.clientX, e.clientY];
      render();
    };
    canvas.onlostpointercapture =
      canvas.onpointercancel =
      canvas.onpointerup =
        () => (drag = null);
  } else host.classList.add("flat");
  new ResizeObserver(render).observe(host);
  return {
    webgl: !!gl,
    update(min, id, nextSettings) {
      const next = solarSettings(nextSettings);
      if (next.venueId !== settings.venueId) switchLayout(next.venueId);
      settings = next;
      chosen = id;
      minute = min;
      render();
    },
    control(act) {
      if (act === "reset") reset();
      if (act === "plan") {
        const was = pitch > 1.55;
        reset();
        if (!was) pitch = 1.569;
      }
      if (act === "in" || act === "out") {
        zoom = Math.max(
          0.85,
          Math.min(2, zoom + (act === "in" ? 0.15 : -0.15)),
        );
        if (zoom <= 1) panX = panY = 0;
      }
      render();
      return pitch > 1.55;
    },
  };
}
function construct(scene, tables, buildings, large) {
  const gold = "#ce913e",
    cream = "#ffe9bf",
    rose = "#a62349",
    wine = "#821536";
  let seed = 15;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const geos = [
    new T.BoxGeometry(),
    new T.CylinderGeometry(1, 1, 1, 32),
    new T.DodecahedronGeometry(1),
    new T.SphereGeometry(1, 12, 8),
    new T.ConeGeometry(1, 1, 16),
  ];
  const groups = geos.map(() => []),
    tr = new T.Object3D();
  function shape(type, x, y, z, a, b, c, col, rot = 0) {
    tr.position.set(x, y, z);
    tr.scale.set(a, b, c);
    tr.rotation.set(0, rot, 0);
    tr.updateMatrix();
    groups[type].push([tr.matrix.clone(), new T.Color(col)]);
  }
  const box = (...a) => shape(0, ...a);
  const disc = (x, y, z, r, h, c) => shape(1, x, y, z, r, h, r, c);
  const ball = (x, y, z, r, c, h = r) =>
    shape(2, x, y, z, r, h, r, c, rand() * 5);
  function flowers(x, y, z, r, n) {
    for (let k = 0; k < n; k++)
      ball(
        x + (rand() - 0.5) * r,
        y + rand() * r * 0.42,
        z + (rand() - 0.5) * r,
        r * (0.13 + rand() * 0.18),
        pick([
          "#d63a58",
          "#ff9084",
          "#fff2d2",
          "#f9942e",
          "#be1644",
          "#547346",
        ]),
      );
  }
  // Sandstone paving, aisle, floral inlay and border
  box(0, -0.15, 0, 80, 0.24, 60, "#919756");
  for (let side of [-1, 1]) {
    for (let i = 0; i < 400; i++)
      ball(
        side * (13 + rand() * 10),
        rand() * 0.38,
        rand() * 23 - 11,
        0.5 + rand() * 0.55,
        pick(["#627b40", "#688444", "#84924b", "#819349", "#70844a"]),
      );
    for (let z = -10; z <= 11; z += 4) tree(17 * side, z, 1.34);
    for (let i = 0; i < 20; i++)
      ball(side * (i * 0.87), 1.4, -13, 2, "#7a8a46");
  }
  for (let i = -14; i < 14; i++)
    for (let j = -12; j <= 10; j++)
      box(
        i + 0.5,
        -0.05,
        j + 0.5,
        0.994,
        0.1,
        0.994,
        pick(["#ebd2b0", "#f0dbbd", "#edd6b5", "#efd9bb", "#ecd3b4"]),
      );
  box(0, 0.03, 1, 2.8, 0.06, 19, wine);
  for (let sign of [-1, 1])
    for (let x of [1.12, 1.22, 1.34])
      box(x * sign, 0.065, 1, 0.036, 0.015, 19, gold);
  for (let i = -7; i < 11; i++) {
    box(0, 0.074, i, 0.49, 0.012, 0.49, "#b64052", Math.PI / 4);
    box(0, 0.082, i, 0.28, 0.012, 0.28, "#d78953", Math.PI / 4);
    for (let s of [-1, 1])
      box(s * 0.85, 0.08, i, 0.16, 0.01, 0.16, "#e59a6c", Math.PI / 4);
  }
  // Occluders cast shadows even when the camera faces away from the south wall.
  for (const [x, z, w, d, h] of buildings) {
    const mesh = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshBasicMaterial(),
    );
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.material.colorWrite = false;
    mesh.material.depthWrite = false;
    scene.add(mesh);
  }
  // Rear arcade, balustrade and garden
  box(0, 1.65, -11.7, 42, 3.4, 0.55, "#dfac7d");
  for (let i = -9; i <= 9; i++) {
    const x = i * 2.25;
    box(x, 1, -11.38, 1.5, 2, 0.12, "#a36249");
    shape(3, x, 1.93, -11.38, 0.75, 0.87, 0.09, "#a36249");
    for (const s of [-1, 1]) disc(x + s * 0.9, 1.5, -11.22, 0.11, 3, cream);
    box(x, 3.2, -11.35, 2.24, 0.17, 0.62, cream);
    for (let j = 0; j < 4; j++)
      disc(x - 0.8 + j * 0.5, 3.48, -11.4, 0.1, 0.4, "#d49462");
  }
  function tree(x, z, k) {
    disc(x, 1.5 * k, z, 0.14 * k, 3 * k, "#664529");
    for (let j = 0; j < 42; j++) {
      const a = rand() * 6.28,
        rad = rand() * 1.35 * k;
      ball(
        x + Math.cos(a) * rad,
        3 * k + rand() * k - rad * 0.48,
        z + Math.sin(a) * rad,
        k * (0.38 + rand() * 0.52),
        pick(["#738344", "#4d6b3b", "#385b36", "#8c994a", "#708f4b"]),
      );
    }
  }
  for (const s of [-1, 1]) {
    for (let i = -11; i <= 11; i++) {
      box(12.65 * s, 0.32, i, 1.2, 0.7, 1, "#617039");
      flowers(12.4 * s, 0.75, i, 0.86, 14);
      if ((i + 10) % 5 === 0) tree(s * 13.8, i, 1.07);
    }
    for (let i = 4; i <= 12; i++) {
      ball(i * s, 0.65, -9.5, 0.98, "#668047");
      flowers(i * s, 1.2, -9, 0.9, 17);
    }
    tree(s * 8.6, -10, 1.38);
    tree(s * 5.6, -10, 0.92);
    for (let i = -7; i < 10; i += 2) {
      disc(s * 1.66, 0.33, i, 0.085, 0.65, gold);
      disc(s * 1.66, 0.62, i, 0.23, 0.13, gold);
      flowers(s * 1.66, 0.8, i, 0.5, 13);
    }
  }
  // Mandap: steps, canopy, silk swags, marigold strings, cushions
  for (let j = 0; j < 3; j++)
    box(
      0,
      0.11 + j * 0.21,
      -8.75,
      8 - j * 0.5,
      0.22,
      4.15 - j * 0.46,
      j === 1 ? gold : cream,
    );
  box(0, 2, -10.1, 6.7, 3, 0.17, "#eb9d80");
  for (let i = -15; i <= 15; i++) {
    disc(
      i * 0.21,
      2,
      -9.93,
      0.13,
      3.07,
      pick(["#ffc39c", "#ffd1a7", "#feb78f"]),
    );
    if (i % 2 === 0)
      for (let j = 0; j < 9; j++)
        ball(i * 0.21, 3.4 - j * 0.19, -9.7, 0.085, j % 3 ? "#ef9417" : rose);
  }
  box(0, 3.95, -8.94, 7.6, 0.22, 3.33, rose);
  box(0, 4.08, -8.94, 7.72, 0.09, 3.48, gold);
  box(0, 4.15, -8.94, 7.52, 0.05, 3.28, wine);
  for (let x = -3; x <= 3; x++) {
    box(x, 4.195, -8.94, 0.75, 0.04, 0.75, "#c14556", Math.PI / 4);
    box(x, 4.23, -8.94, 0.38, 0.035, 0.38, gold, Math.PI / 4);
    for (const s of [-1, 1]) {
      box(x, 4.2, -8.94 + s * 0.85, 0.19, 0.06, 0.19, cream, Math.PI / 4);
      box(x, 4.2, -8.94 + s * 1.22, 1, 0.06, 0.05, gold);
    }
  }
  for (let i = -12; i <= 12; i++) {
    const x = i * 0.3;
    flowers(x, 4.2, -7.31, 0.62, 16);
    ball(
      x,
      3.8 - Math.abs(Math.sin(x * 0.88)) * 0.52,
      -7.22,
      0.26,
      "#fa9e66",
      0.29,
    );
    if (i % 3 === 0) flowers(x, 4.37, -7.18, 0.62, 12);
  }
  for (let s of [-1, 1]) {
    disc(3.2 * s, 2.16, -7.55, 0.2, 3.62, gold);
    for (let j = 0; j < 12; j++)
      ball(
        s * (3.14 + 0.25 * Math.sin(j * 0.45)),
        0.75 + j * 0.24,
        -7.32,
        0.27,
        rose,
        0.49,
      );
    flowers(s * 3.2, 0.9, -7.35, 1.2, 40);
    box(s * 0.65, 1.22, -8.7, 1.08, 1, 0.24, wine);
    box(s * 0.65, 0.95, -8.34, 1.08, 0.32, 0.8, "#c55154");
    for (let a of [-1, 1])
      disc(s * 0.65 + a * 0.55, 1.22, -8.54, 0.065, 1.18, gold);
  }
  // Stretch the architecture, keeping furniture at its original physical size.
  if (large) {
    const scale = new T.Matrix4().makeScale(2.4, 1, 1.8);
    for (const group of groups) for (const [matrix] of group) matrix.premultiply(scale);
  }
  // Linen, chargers, chairs with sashes, and centrepieces
  for (const { x, z } of tables) {
    disc(x, 0.42, z, 1.15, 0.78, "#eac495");
    disc(x, 0.786, z, 1.18, 0.06, gold);
    disc(x, 0.84, z, 1.17, 0.07, "#fff6e3");
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5,
        dx = Math.sin(a),
        dz = Math.cos(a);
      const xx = x + dx * 1.55,
        zz = z + dz * 1.55;
      box(xx, 0.33, zz, 0.57, 0.56, 0.54, "#f9e4c5", a);
      box(x + dx * 1.79, 0.57, z + dz * 1.79, 0.57, 0.96, 0.105, cream, a);
      box(x + dx * 1.79, 0.79, z + dz * 1.79, 0.59, 0.18, 0.14, rose, a);
      ball(x + dx * 1.9, 0.76, z + dz * 1.9, 0.09, gold);
      disc(x + dx * 0.9, 0.9, z + dz * 0.9, 0.203, 0.035, gold);
      disc(x + dx * 0.9, 0.928, z + dz * 0.9, 0.167, 0.025, "#ffffee");
      box(x + dx * 0.93, 0.95, z + dz * 0.93, 0.097, 0.03, 0.24, rose, a);
    }
    disc(x, 1, z, 0.22, 0.28, gold);
    flowers(x, 1.22, z, 0.65, 23);
  }
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    if (!group.length) continue;
    const m = new T.InstancedMesh(
      geos[i],
      new T.MeshStandardMaterial({ roughness: 0.88 }),
      group.length,
    );
    group.forEach(([mat, col], idx) => {
      m.setMatrixAt(idx, mat);
      m.setColorAt(idx, col);
    });
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }
}
function drawPlan(c, w, h, s, tables, buildings, large) {
  c.width = w * 2;
  c.height = h * 2;
  const g = c.getContext("2d");
  g.scale(c.width / 500, c.height / 300);
  g.fillStyle = "#efe1c7";
  g.fillRect(0, 0, 500, 300);
  g.fillStyle = "#a2364f";
  g.fillRect(228, 35, 44, 275);
  g.fillRect(175, 2, 150, 36);
  g.fillStyle = "#fff";
  g.font = "13px Georgia";
  g.textAlign = "center";
  g.fillText("MANDAP", 250, 25);
  if (large) g.scale(1 / 2.4, 1 / 1.8);
  for (const t of tables) {
    const x = (large ? 600 : 250) + t.x * 17.75,
      y = (large ? 286.2 : 159) + t.z * 16.2;
    g.fillStyle = lit(t, s, buildings) ? "#fff7db" : "#c6bfc0";
    g.strokeStyle = "#b78950";
    for (let j = 0; j < 10; j++) {
      g.beginPath();
      g.arc(
        x + Math.sin(0.628 * j) * 29,
        y + Math.cos(0.628 * j) * 29,
        5,
        0,
        7,
      );
      g.fill();
      g.stroke();
    }
    g.beginPath();
    g.arc(x, y, 23, 0, 7);
    g.fill();
    g.stroke();
  }
}

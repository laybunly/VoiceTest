// Scroll-driven 3D journey, drawn as a blueprint: one island per place, joined by bridges,
// rendered as white line work on drawing-blue. As the visitor scrolls, the figure walks the
// route in red pencil, and each place "inks in" once reached. Modelled in code, no assets.
import * as THREE from "three";

const PLACES = [
  { name: "Aachen", years: "2010 – 2019", build: buildAachen },
  { name: "Seoul", years: "2015", build: buildSeoul },
  { name: "Bonn", years: "2019 – 2021", build: buildBonn },
  { name: "Cologne area", years: "2022 – today", build: buildCologne },
];

const S = 12;            // island size
const STEP = 19;         // distance between island centres
const TOP = 0.8;         // island surface height
const G = TOP + 0.06;    // ground level for objects
// Direction from each island to the next: a zig-zag that reads well in a tall sticky frame.
const DIRS = [[1, 0], [0, 1], [1, 0]];

const night = false; // one blueprint palette for light and dark
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- small modelling helpers ----------
const matCache = new Map();
function mat(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, flatShading: true, ...extra }));
  return matCache.get(key);
}
function add(parent, geo, material, x = 0, y = 0, z = 0, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, typeof material === "string" ? mat(material) : material);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = receive;
  parent.add(m);
  return m;
}
const box = (p, w, h, d, c, x, y, z, o) => add(p, new THREE.BoxGeometry(w, h, d), c, x, y, z, o);
const cyl = (p, rt, rb, h, seg, c, x, y, z, o) => add(p, new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y, z, o);
const cone = (p, r, h, seg, c, x, y, z, o) => add(p, new THREE.ConeGeometry(r, h, seg), c, x, y, z, o);
const ball = (p, r, c, x, y, z, detail = 0) => add(p, new THREE.IcosahedronGeometry(r, detail), c, x, y, z);

// Windows are collected and drawn as one instanced mesh for speed.
const windowMatrices = [];
const winMat = new THREE.MeshBasicMaterial({ color: "#f2f6ff", transparent: true, opacity: 0.32, depthWrite: false });
function windows(group, x, y0, z, w, h, d, { floorH = 0.62, colW = 0.55, skipBottom = 0 } = {}) {
  const rows = Math.floor(h / floorH);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
  const world = new THREE.Vector3();
  const place = (lx, ly, lz, rotY) => {
    if (night && Math.random() < 0.25) return; // some lights off at night
    world.set(lx, ly, lz);
    group.updateMatrixWorld(true);
    group.localToWorld(world);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    windowMatrices.push(m.clone().compose(world, q, s));
  };
  for (let r = skipBottom; r < rows; r++) {
    const ly = y0 + (r + 0.55) * floorH;
    const cz = Math.max(1, Math.floor(w / colW));
    for (let c = 0; c < cz; c++) place(x - w / 2 + (c + 0.5) * (w / cz), ly, z + d / 2 + 0.011, 0);
    const cx = Math.max(1, Math.floor(d / colW));
    for (let c = 0; c < cx; c++) place(x + w / 2 + 0.011, ly, z - d / 2 + (c + 0.5) * (d / cx), Math.PI / 2);
  }
}
function prism(p, w, h, d, c, x, y, z) {
  // A gable roof: triangle (w × h) extruded along d.
  const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  return add(p, geo, c, x, y, z);
}
function building(g, { x, z, w, d, h, color, roof = "flat", roofColor = "#8b5a44", win = true }) {
  box(g, w, h, d, color, x, G + h / 2, z);
  if (win) windows(g, x, G, z, w, h, d);
  if (roof === "flat") {
    box(g, w + 0.12, 0.14, d + 0.12, roofColor, x, G + h + 0.07, z);
    box(g, w * 0.3, 0.3, d * 0.3, "#c9c2b6", x - w * 0.15, G + h + 0.28, z - d * 0.1);
  } else {
    prism(g, w + 0.2, Math.min(w, d) * 0.45, d + 0.2, roofColor, x, G + h, z);
  }
}
function tree(g, x, z, { s = 1, color = "#6f9e58", pink = false } = {}) {
  cyl(g, 0.08 * s, 0.12 * s, 0.7 * s, 6, "#7a5a3c", x, G + 0.35 * s, z);
  const c = pink ? ["#f4b3c6", "#f7c8d6", "#eea0b8"] : [color, "#5f8d4b", "#7fae63"];
  ball(g, 0.55 * s, c[0], x, G + 1.0 * s, z);
  ball(g, 0.42 * s, c[1], x + 0.3 * s, G + 0.85 * s, z + 0.2 * s);
  ball(g, 0.38 * s, c[2], x - 0.25 * s, G + 1.25 * s, z - 0.15 * s);
}
function grass(g, x, z, w, d) { box(g, w, 0.08, d, "#93b878", x, G + 0.04, z, { cast: false }); }
function sign(g, text, x, y, z, w = 1.2, bg = "#2a2521", fg = "#f6f1ea", rotY = 0) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 96;
  const c = cv.getContext("2d");
  // Blueprint lettering: drawing-blue plate, white outline, mono capitals.
  c.fillStyle = "#0e3477"; c.fillRect(0, 0, 256, 96);
  c.strokeStyle = "#f2f6ff"; c.lineWidth = 6; c.strokeRect(5, 5, 246, 86);
  c.fillStyle = "#f2f6ff"; c.font = "600 50px 'IBM Plex Mono', monospace"; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(text, 128, 52);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = add(g, new THREE.PlaneGeometry(w, w * 0.375), new THREE.MeshBasicMaterial({ map: tex }), x, y, z, { cast: false, receive: false });
  m.rotation.y = rotY;
  return m;
}

// ---------- the islands ----------
const animators = [];   // per-frame callbacks (t, dt)

function buildAachen(g) {
  // Back corner: Aachen Cathedral (octagon with dome, gothic choir, west tower).
  const cx = -3.3, cz = -3.3, stone = "#ddd0b8";
  cyl(g, 1.05, 1.15, 1.7, 8, stone, cx, G + 0.85, cz);
  cyl(g, 0.85, 0.9, 0.5, 8, "#e6dbc6", cx, G + 1.95, cz);
  add(g, new THREE.SphereGeometry(0.9, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), "#6f8f86", cx, G + 2.2, cz);
  cyl(g, 0.14, 0.14, 0.35, 8, "#e6dbc6", cx, G + 3.25, cz);
  cone(g, 0.16, 0.45, 8, "#6f8f86", cx, G + 3.65, cz);
  box(g, 1.0, 2.6, 1.5, "#e2d6bf", cx + 1.25, G + 1.3, cz + 0.2);                   // choir
  for (let i = 0; i < 3; i++) box(g, 0.16, 1.7, 0.02, "#5f86a6", cx + 1.0 + i * 0.25, G + 1.4, cz + 0.96, { cast: false });
  prism(g, 1.1, 0.9, 1.6, "#59646e", cx + 1.25, G + 2.6, cz + 0.2);
  box(g, 0.8, 3.1, 0.8, stone, cx - 0.4, G + 1.55, cz - 1.15);                     // west tower
  cone(g, 0.6, 1.5, 4, "#59646e", cx - 0.4, G + 3.85, cz - 1.15).rotation.y = Math.PI / 4;

  // Right corner: RWTH main building with columns.
  const rx = 3.3, rz = -3.3;
  building(g, { x: rx, z: rz, w: 3.1, d: 1.9, h: 1.9, color: "#f1ebde", roof: "gable", roofColor: "#8b5a44", win: false });
  windows(g, rx, G + 0.55, rz, 3.1, 1.3, 1.9, { floorH: 0.65 });
  for (let i = 0; i < 6; i++) cyl(g, 0.07, 0.07, 1.1, 6, "#ffffff", rx - 1.25 + i * 0.5, G + 0.55, rz + 1.1);
  box(g, 3.1, 0.12, 0.5, "#e2dccf", rx, G + 1.15, rz + 1.1);
  sign(g, "RWTH", rx, G + 1.45, rz + 1.36, 1.0, "#00549f");

  // Left corner: e.GO startup garage with a little electric car driving laps.
  const lx = -3.3, lz = 3.3;
  building(g, { x: lx - 0.6, z: lz - 0.6, w: 2.2, d: 1.6, h: 1.1, color: "#e9e6e1", roofColor: "#9aa3ab", win: false });
  box(g, 1.2, 0.8, 0.02, "#3b434a", lx - 0.6, G + 0.42, lz + 0.21, { cast: false });
  sign(g, "e.GO", lx - 0.6, G + 0.95, lz + 0.22, 0.9, "#ffffff", "#2a2521");
  box(g, 0.18, 0.8, 0.18, "#ececec", lx + 1.2, G + 0.4, lz - 1.0);
  box(g, 0.1, 0.1, 0.02, "#3fbf7f", lx + 1.2, G + 0.65, lz - 0.9, { cast: false });
  const car = new THREE.Group();
  box(car, 1.0, 0.32, 0.56, "#f5f3ee", 0, 0.28, 0);
  box(car, 0.55, 0.28, 0.5, "#3a4750", -0.08, 0.56, 0);
  for (const [wx, wz] of [[0.32, 0.29], [-0.32, 0.29], [0.32, -0.29], [-0.32, -0.29]]) {
    const w = cyl(car, 0.13, 0.13, 0.1, 10, "#222222", wx, 0.13, wz);
    w.rotation.x = Math.PI / 2;
  }
  car.position.set(lx, G, lz);
  g.add(car);
  animators.push((t) => {
    // Drive a rounded loop in the corner.
    const a = t * 0.6;
    const px = lx + 0.2 + Math.cos(a) * 1.3, pz = lz + 0.9 + Math.sin(a) * 0.6;
    car.position.set(px, G, pz);
    car.rotation.y = -a - Math.PI / 2 + Math.PI;
  });

  // Front corner: a park.
  grass(g, 3.3, 3.3, 3.6, 3.6);
  tree(g, 2.5, 2.4); tree(g, 4.2, 3.0, { s: 1.2 }); tree(g, 2.9, 4.4, { s: 0.9 });
  return { pin: [rx, G + 3.2, rz] };
}

function buildSeoul(g) {
  // Back corner: a tower on a green hill.
  const hx = -3.3, hz = -3.3;
  cone(g, 2.0, 1.4, 9, "#86ad6d", hx, G + 0.7, hz);
  tree(g, hx + 1.1, hz + 0.9, { s: 0.6 }); tree(g, hx - 1.0, hz + 1.1, { s: 0.55 });
  cyl(g, 0.12, 0.2, 3.4, 8, "#f1f1ef", hx, G + 3.0, hz);
  cyl(g, 0.5, 0.36, 0.5, 12, "#ecebe7", hx, G + 4.6, hz);
  cyl(g, 0.52, 0.52, 0.1, 12, "#d4553f", hx, G + 4.75, hz);
  cyl(g, 0.04, 0.06, 1.3, 6, "#d4553f", hx, G + 5.5, hz);

  // Right corner: two glass towers.
  building(g, { x: 2.6, z: -3.9, w: 1.4, d: 1.4, h: 4.6, color: "#a9c2cf", roofColor: "#7f98a5" });
  building(g, { x: 4.2, z: -2.6, w: 1.2, d: 1.6, h: 3.2, color: "#cfd9de", roofColor: "#9fb0b8" });

  // Left corner: the university (red brick) with a lantern-lit courtyard.
  building(g, { x: -3.6, z: 3.0, w: 2.6, d: 1.6, h: 2.2, color: "#b4664f", roofColor: "#7a4535" });
  for (let i = 0; i < 3; i++) {
    cyl(g, 0.03, 0.03, 0.9, 6, "#4a3b30", -4.6 + i * 1.0, G + 0.45, 4.6);
    ball(g, 0.12, night ? mat("#ffb347", { emissive: "#ff9f3a", emissiveIntensity: 1 }) : "#e26b4f", -4.6 + i * 1.0, G + 0.95, 4.6);
  }

  // Front corner: cherry blossoms.
  grass(g, 3.3, 3.3, 3.6, 3.6);
  tree(g, 2.5, 2.6, { pink: true }); tree(g, 4.1, 2.8, { pink: true, s: 1.15 }); tree(g, 3.0, 4.3, { pink: true, s: 0.95 }); tree(g, 4.5, 4.4, { pink: true, s: 0.8 });
  return { pin: [-3.6, G + 3.3, 3.0] };
}

function buildBonn(g) {
  // Back corner: research lab with a radar dome and a turning dish.
  const bx = -3.3, bz = -3.3;
  building(g, { x: bx, z: bz, w: 3.0, d: 2.4, h: 1.3, color: "#efeeea", roofColor: "#b9bcbf" });
  add(g, new THREE.SphereGeometry(0.6, 10, 8), "#fbfbfb", bx - 0.6, G + 1.6, bz - 0.4);
  cyl(g, 0.05, 0.05, 0.7, 6, "#9a9a9a", bx + 0.9, G + 1.7, bz + 0.2);
  const dish = add(g, new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 3.2), mat("#f4f4f4", { side: THREE.DoubleSide }), bx + 0.9, G + 2.2, bz + 0.2);
  dish.rotation.x = -Math.PI / 2.6;
  const dishPivot = new THREE.Group();
  dishPivot.position.copy(dish.position); dish.position.set(0, 0, 0); dishPivot.add(dish); g.add(dishPivot);
  animators.push((t) => { dishPivot.rotation.y = t * 0.5; });
  sign(g, "FKIE", bx + 0.2, G + 0.95, bz + 1.21, 0.9, "#179c7d");

  // Right corner: a slim glass office tower.
  building(g, { x: 3.3, z: -3.3, w: 1.3, d: 2.2, h: 5.4, color: "#9fbccb", roofColor: "#7896a6" });

  // Left side: a dock with a ship on the river.
  box(g, 1.6, 0.12, 1.0, "#a88460", -5.9, G - 0.1, 3.2);
  const ship = new THREE.Group();
  box(ship, 3.0, 0.55, 1.0, "#33475c", 0, 0.2, 0);
  cone(ship, 0.5, 0.8, 4, "#33475c", 1.85, 0.2, 0).rotation.z = -Math.PI / 2;
  box(ship, 1.2, 0.5, 0.8, "#f2f2f2", -0.6, 0.72, 0);
  box(ship, 0.6, 0.35, 0.7, "#f2f2f2", -0.6, 1.15, 0);
  box(ship, 0.62, 0.12, 0.72, "#5d7f93", -0.6, 1.2, 0);
  cyl(ship, 0.04, 0.04, 0.6, 6, "#555", -0.6, 1.6, 0);
  ship.position.set(-8.4, 0, 3.0);
  ship.rotation.y = Math.PI / 2;
  g.add(ship);
  animators.push((t) => { ship.position.y = Math.sin(t * 1.3) * 0.05; ship.rotation.z = Math.sin(t * 0.9) * 0.03; });
  tree(g, -3.0, 4.2, { s: 0.9 }); tree(g, -4.4, 2.4, { s: 0.8 });

  // Front corner: park along the Rhine.
  grass(g, 3.3, 3.3, 3.6, 3.6);
  tree(g, 2.6, 2.6, { s: 1.1 }); tree(g, 4.3, 3.6); tree(g, 2.8, 4.5, { s: 0.85 });
  cyl(g, 0.05, 0.05, 0.6, 6, "#4a4a4a", 3.6, G + 0.3, 2.1);
  box(g, 1.0, 0.1, 0.35, "#a88460", 3.6, G + 0.32, 2.4);
  return { pin: [bx, G + 3.1, bz] };
}

function buildCologne(g) {
  // Back corner: twin-spired gothic cathedral.
  const cx = -3.3, cz = -3.0, dark = "#a49b8e";
  box(g, 1.5, 1.9, 3.0, dark, cx, G + 0.95, cz + 0.4);
  prism(g, 1.6, 1.0, 3.0, "#4f5862", cx, G + 1.9, cz + 0.4).rotation.y = 0;
  for (let i = 0; i < 4; i++) box(g, 0.14, 1.2, 0.02, "#5f86a6", cx - 0.5 + i * 0.33, G + 1.0, cz + 1.91, { cast: false });
  for (const dx of [-0.45, 0.45]) {
    box(g, 0.72, 4.3, 0.72, dark, cx + dx, G + 2.15, cz - 1.45);
    cone(g, 0.52, 2.3, 4, dark, cx + dx, G + 5.45, cz - 1.45).rotation.y = Math.PI / 4;
    for (const [px, pz] of [[0.36, 0.36], [-0.36, 0.36], [0.36, -0.36], [-0.36, -0.36]])
      cone(g, 0.07, 0.5, 4, dark, cx + dx + px, G + 4.55, cz - 1.45 + pz);
  }

  // Right corner: today's office, with a little cloud floating above it.
  building(g, { x: 3.3, z: -3.3, w: 1.9, d: 1.9, h: 4.4, color: "#e3e9ec", roofColor: "#b7c3c9" });
  const cloud = new THREE.Group();
  const white = mat("#ffffff", { emissive: "#ffffff", emissiveIntensity: night ? 0.25 : 0.05 });
  for (const [x, y, z, r] of [[0, 0, 0, 0.6], [0.6, -0.1, 0.1, 0.45], [-0.6, -0.12, 0, 0.42], [0.2, 0.3, -0.1, 0.45], [-0.25, 0.2, 0.25, 0.38]])
    add(cloud, new THREE.IcosahedronGeometry(r, 1), white, x, y, z);
  cloud.position.set(3.3, G + 6.0, -3.3);
  g.add(cloud);
  animators.push((t) => { cloud.position.y = G + 6.0 + Math.sin(t * 1.1) * 0.18; cloud.rotation.y = Math.sin(t * 0.3) * 0.3; });

  // Left corner: a stage with a microphone and spotlights (the talks).
  const sx = -3.3, sz = 3.4;
  box(g, 2.8, 0.3, 1.8, "#b98b5e", sx, G + 0.15, sz);
  box(g, 2.6, 0.02, 1.6, "#c99a6b", sx, G + 0.31, sz, { cast: false });
  box(g, 2.8, 1.7, 0.14, "#d4553f", sx, G + 1.15, sz - 0.85);
  sign(g, "TALKS", sx, G + 1.3, sz - 0.77, 1.4, "#d4553f", "#ffffff");
  cyl(g, 0.02, 0.03, 0.8, 6, "#222", sx + 0.2, G + 0.7, sz + 0.2);
  box(g, 0.5, 0.5, 0.3, "#2a2521", sx + 0.9, G + 0.55, sz + 0.5);
  ball(g, 0.07, "#333", sx + 0.2, G + 1.12, sz + 0.2);
  const beamMat = new THREE.MeshBasicMaterial({ color: "#fff3c9", transparent: true, opacity: night ? 0.22 : 0.1, depthWrite: false });
  for (const dx of [-1.0, 1.0]) {
    const beam = add(g, new THREE.ConeGeometry(0.6, 2.6, 16, 1, true), beamMat, sx + dx * 0.7, G + 1.6, sz + 0.5, { cast: false, receive: false });
    beam.rotation.z = dx * 0.35;
    animators.push((t) => { beam.rotation.z = dx * (0.3 + Math.sin(t * 0.8 + dx) * 0.12); });
  }

  // Front corner: a small yellow baroque palace (Brühl) with a formal garden.
  const px = 3.3, pz = 3.0;
  box(g, 3.0, 1.1, 1.3, "#f0d48c", px, G + 0.55, pz - 0.5);
  windows(g, px, G, pz - 0.5, 3.0, 1.1, 1.3, { floorH: 0.55, colW: 0.4 });
  const roof = new THREE.Shape([new THREE.Vector2(-1.6, 0), new THREE.Vector2(1.6, 0), new THREE.Vector2(1.2, 0.55), new THREE.Vector2(-1.2, 0.55)]);
  const rg = new THREE.ExtrudeGeometry(roof, { depth: 1.4, bevelEnabled: false }); rg.translate(0, 0, -0.7);
  add(g, rg, "#5b6470", px, G + 1.1, pz - 0.5);
  grass(g, px, pz + 1.15, 3.2, 1.6);
  for (const dx of [-1.1, -0.35, 0.35, 1.1]) box(g, 0.4, 0.3, 0.9, "#5f8d4b", px + dx, G + 0.2, pz + 1.15);
  return { pin: [3.3, G + 5.2, -3.3] };
}

// ---------- shared pieces ----------
function buildIsland(scene, idx, centre, sides) {
  const g = new THREE.Group();
  g.position.set(centre.x, 0, centre.z);
  scene.add(g);
  // Stone base and paving.
  box(g, S + 0.5, 2.6, S + 0.5, "#d7c6aa", 0, TOP - 1.3, 0);
  box(g, S, 0.06, S, "#efe5d3", 0, TOP + 0.03, 0, { cast: false });
  box(g, S - 0.6, 0.015, 2.2, "#f6efe3", 0, G + 0.005, 0, { cast: false });
  box(g, 2.2, 0.015, S - 0.6, "#f6efe3", 0, G + 0.005, 0, { cast: false });
  // Rim, with a gap wherever a bridge lands.
  const rimH = 0.3, rimT = 0.35, half = S / 2 + 0.07, gap = 2.7;
  const rim = (sx, sz, len, alongX) => box(g, alongX ? len : rimT, rimH, alongX ? rimT : len, "#e4d5bb", sx, G + rimH / 2, sz);
  for (const [side, alongX, fixed, sign] of [["-z", true, -half, -1], ["+z", true, half, 1], ["-x", false, -half, -1], ["+x", false, half, 1]]) {
    const full = S + 0.5;
    if (!sides.has(side)) {
      alongX ? rim(0, fixed, full, true) : rim(fixed, 0, full, false);
    } else {
      const seg = (full - gap) / 2, off = gap / 2 + seg / 2;
      for (const s of [-1, 1]) alongX ? rim(s * off, fixed, seg, true) : rim(fixed, s * off, seg, false);
    }
  }

  const info = PLACES[idx].build(g);

  // A floating red pin marks the work done here.
  const pin = new THREE.Group();
  const red = new THREE.MeshBasicMaterial({ color: "#ff6a4d" });
  add(pin, new THREE.SphereGeometry(0.32, 16, 12), red, 0, 0.55, 0);
  const tip = add(pin, new THREE.ConeGeometry(0.2, 0.55, 12), red, 0, 0.18, 0);
  tip.rotation.x = Math.PI;
  pin.traverse((o) => { o.userData.keep = true; });
  pin.position.set(...info.pin);
  g.add(pin);
  const glow = add(g, new THREE.RingGeometry(0.5, 0.75, 32), new THREE.MeshBasicMaterial({ color: "#ff6a4d", transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), info.pin[0], G + 0.03, info.pin[2], { cast: false, receive: false });
  glow.rotation.x = -Math.PI / 2;
  return { group: g, pin, glow, pinBase: info.pin[1] };
}

function buildBridge(scene, a, b, dir) {
  const g = new THREE.Group();
  scene.add(g);
  const start = new THREE.Vector3(a.x + dir[0] * (S / 2), G, a.z + dir[1] * (S / 2));
  const end = new THREE.Vector3(b.x - dir[0] * (S / 2), G, b.z - dir[1] * (S / 2));
  const mid = start.clone().add(end).multiplyScalar(0.5);
  const len = start.distanceTo(end) + 0.8;
  const alongX = dir[0] !== 0;
  const W = 2.2;
  box(g, alongX ? len : W, 0.25, alongX ? W : len, "#c9a77c", mid.x, G - 0.12, mid.z);
  // Plank lines
  for (let i = 0; i < Math.floor(len / 0.5); i++) {
    const o = -len / 2 + 0.25 + i * 0.5;
    box(g, alongX ? 0.04 : W - 0.1, 0.01, alongX ? W - 0.1 : 0.04, "#b08d63", mid.x + (alongX ? o : 0), G + 0.006, mid.z + (alongX ? 0 : o), { cast: false });
  }
  for (const s of [-1, 1]) {
    const off = s * (W / 2 - 0.08);
    box(g, alongX ? len : 0.1, 0.08, alongX ? 0.1 : len, "#e4d5bb", mid.x + (alongX ? 0 : off), G + 0.55, mid.z + (alongX ? off : 0));
    for (let i = 0; i <= 6; i++) {
      const o = -len / 2 + (i / 6) * len;
      box(g, 0.12, 0.55, 0.12, "#e4d5bb", mid.x + (alongX ? o : off), G + 0.27, mid.z + (alongX ? off : o));
    }
  }
  for (const f of [-0.25, 0.25]) cyl(g, 0.25, 0.3, 1.2, 8, "#d7c6aa", mid.x + (alongX ? f * len : 0), G - 0.7, mid.z + (alongX ? 0 : f * len));
  return { group: g, start, end };
}

function buildAvatar() {
  const g = new THREE.Group();
  const skin = "#e8bf98", shirt = "#2f5d73", pants = "#2b2f3a", hair = "#1d1714";
  const legL = new THREE.Group(), legR = new THREE.Group(), armL = new THREE.Group(), armR = new THREE.Group();
  box(legL, 0.16, 0.5, 0.18, pants, 0, -0.25, 0); box(legL, 0.18, 0.08, 0.26, "#f4f1ea", 0, -0.5, 0.04);
  box(legR, 0.16, 0.5, 0.18, pants, 0, -0.25, 0); box(legR, 0.18, 0.08, 0.26, "#f4f1ea", 0, -0.5, 0.04);
  legL.position.set(-0.11, 0.55, 0); legR.position.set(0.11, 0.55, 0);
  box(g, 0.44, 0.52, 0.26, shirt, 0, 0.82, 0);
  box(armL, 0.12, 0.46, 0.14, shirt, 0, -0.2, 0); box(armL, 0.11, 0.1, 0.12, skin, 0, -0.46, 0);
  box(armR, 0.12, 0.46, 0.14, shirt, 0, -0.2, 0); box(armR, 0.11, 0.1, 0.12, skin, 0, -0.46, 0);
  armL.position.set(-0.29, 1.04, 0); armR.position.set(0.29, 1.04, 0);
  box(g, 0.34, 0.34, 0.32, skin, 0, 1.28, 0);
  box(g, 0.36, 0.12, 0.34, hair, 0, 1.47, -0.01);
  box(g, 0.36, 0.2, 0.08, hair, 0, 1.36, -0.15);
  box(g, 0.05, 0.05, 0.02, "#222", -0.08, 1.3, 0.165, { cast: false });
  box(g, 0.05, 0.05, 0.02, "#222", 0.08, 1.3, 0.165, { cast: false });
  g.add(legL, legR, armL, armR);
  // A red-pencil ring marks where the figure stands.
  const ring = add(g, new THREE.RingGeometry(0.38, 0.46, 32), new THREE.MeshBasicMaterial({ color: "#ff6a4d", transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }), 0, 0.02, 0, { cast: false, receive: false });
  ring.rotation.x = -Math.PI / 2;
  g.scale.setScalar(1.6);
  return { g, legL, legR, armL, armR };
}

// ---------- main ----------
export function initJourney() {
  const canvas = document.getElementById("world");
  const labelsEl = document.getElementById("worldLabels");
  const bar = document.getElementById("journeyBar");
  const section = document.getElementById("journey");
  const steps = [...document.querySelectorAll(".step")];
  const intro = document.querySelector(".journey-intro");

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch {
    section.classList.add("no-webgl");
    steps.forEach((s) => s.classList.add("active"));
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#123f8c");

  // Drawing grid in place of the sea: a fine grid and a coarser one on top.
  const fine = new THREE.GridHelper(400, 400, "#f2f6ff", "#f2f6ff");
  fine.material.transparent = true; fine.material.opacity = 0.05; fine.material.depthWrite = false;
  const coarse = new THREE.GridHelper(400, 80, "#f2f6ff", "#f2f6ff");
  coarse.material.transparent = true; coarse.material.opacity = 0.11; coarse.material.depthWrite = false;
  fine.position.set(28, 0, 10); coarse.position.set(28, 0.001, 10);
  scene.add(fine, coarse);

  // Islands and bridges along the zig-zag.
  const centres = [new THREE.Vector3(0, 0, 0)];
  DIRS.forEach(([dx, dz], i) => centres.push(new THREE.Vector3(centres[i].x + dx * STEP, 0, centres[i].z + dz * STEP)));
  const sideName = (dx, dz) => (dx > 0 ? "+x" : dx < 0 ? "-x" : dz > 0 ? "+z" : "-z");
  const islands = centres.map((c, i) => {
    const sides = new Set();
    if (i > 0) sides.add(sideName(-DIRS[i - 1][0], -DIRS[i - 1][1]));
    if (i < DIRS.length) sides.add(sideName(...DIRS[i]));
    return buildIsland(scene, i, c, sides);
  });
  const bridges = DIRS.map((d, i) => buildBridge(scene, centres[i], centres[i + 1], d));

  // Turn the modelled solids into line drawings: a flat fill hides the hidden lines,
  // and the edges are drawn on top. Each island gets its own line material so it can ink in.
  const fill = new THREE.MeshBasicMaterial({ color: "#164a9f", polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const edgeCache = new Map();
  function draft(root, lines, fillMat = fill) {
    const meshes = [];
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.keep) return;
      if (o.material.map || o.material.transparent) return; // signs, light beams, rings
      meshes.push(o);
    });
    // Edges are merged per parent (one draw call each), so moving parts keep their lines.
    const byParent = new Map();
    for (const m of meshes) {
      m.material = fillMat;
      m.castShadow = m.receiveShadow = false;
      let edges = edgeCache.get(m.geometry);
      if (!edges) { edges = new THREE.EdgesGeometry(m.geometry, 30).attributes.position.array; edgeCache.set(m.geometry, edges); }
      m.updateMatrix();
      if (!byParent.has(m.parent)) byParent.set(m.parent, []);
      byParent.get(m.parent).push([edges, m.matrix]);
    }
    const v = new THREE.Vector3();
    for (const [parent, list] of byParent) {
      const out = new Float32Array(list.reduce((n, [e]) => n + e.length, 0));
      let o = 0;
      for (const [e, mx] of list) for (let i = 0; i < e.length; i += 3) {
        v.set(e[i], e[i + 1], e[i + 2]).applyMatrix4(mx);
        out[o++] = v.x; out[o++] = v.y; out[o++] = v.z;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(out, 3));
      parent.add(new THREE.LineSegments(geo, lines));
    }
  }
  const lineFor = () => new THREE.LineBasicMaterial({ color: "#f2f6ff", transparent: true, opacity: 0.3 });
  islands.forEach((isl) => { isl.lines = lineFor(); draft(isl.group, isl.lines); });
  bridges.forEach((b, i) => { b.lines = lineFor(); draft(b.group, b.lines); });

  // All windows as one instanced mesh.
  const winGeo = new THREE.PlaneGeometry(0.26, 0.34);
  const winMesh = new THREE.InstancedMesh(winGeo, winMat, windowMatrices.length);
  windowMatrices.forEach((m, i) => winMesh.setMatrixAt(i, m));
  scene.add(winMesh);

  // The walking path: centre → bridge start → bridge end → next centre.
  const legs = bridges.map((b, i) => {
    const pts = [centres[i].clone().setY(G), b.start, b.end, centres[i + 1].clone().setY(G)];
    const lens = pts.slice(1).map((p, j) => p.distanceTo(pts[j]));
    return { pts, lens, total: lens.reduce((a, b) => a + b, 0) };
  });
  const pathPoint = (u, out) => {
    const k = Math.min(Math.max(Math.floor(u), 0), legs.length - 1);
    const f = THREE.MathUtils.clamp(u - k, 0, 1);
    const leg = legs[k];
    let d = f * leg.total;
    for (let j = 0; j < leg.lens.length; j++) {
      if (d <= leg.lens[j] || j === leg.lens.length - 1) return out.lerpVectors(leg.pts[j], leg.pts[j + 1], Math.min(d / leg.lens[j], 1));
      d -= leg.lens[j];
    }
    return out;
  };

  const avatar = buildAvatar();
  draft(avatar.g, new THREE.LineBasicMaterial({ color: "#ff6a4d" }), new THREE.MeshBasicMaterial({ color: "#0e3477", polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  scene.add(avatar.g);

  // The route: a faint planned line for the whole way, and a red one drawn as the figure walks.
  const routePts = [];
  const RS = 80; // samples per leg
  for (let k = 0; k < legs.length; k++) for (let j = 0; j <= RS; j++) {
    if (k > 0 && j === 0) continue;
    routePts.push(pathPoint(k + j / RS, new THREE.Vector3()).setY(G + 0.04));
  }
  const routeGeo = new THREE.BufferGeometry().setFromPoints(routePts);
  const planned = new THREE.Line(routeGeo, new THREE.LineDashedMaterial({ color: "#f2f6ff", dashSize: 0.5, gapSize: 0.4, transparent: true, opacity: 0.35 }));
  planned.computeLineDistances();
  const walked = new THREE.Line(routeGeo.clone(), new THREE.LineDashedMaterial({ color: "#ff6a4d", dashSize: 0.9, gapSize: 0.25 }));
  walked.computeLineDistances();
  walked.position.y = 0.01;
  scene.add(planned, walked);
  avatar.g.position.copy(centres[0]).setY(G);

  // Labels
  const labels = PLACES.map((p) => {
    const el = document.createElement("div");
    el.className = "world-label";
    el.textContent = `${p.name} · ${p.years}`;
    labelsEl.append(el);
    return el;
  });
  const labelAnchors = centres.map((c) => new THREE.Vector3(c.x + S / 2 + 0.4, TOP - 0.6, c.z + S / 2 + 0.4));

  // Camera: orthographic, isometric-ish.
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const camDir = new THREE.Vector3(1, 1.25, 1).normalize();
  const overview = centres.reduce((a, c) => a.add(c), new THREE.Vector3()).multiplyScalar(1 / centres.length);
  const camTarget = overview.clone();
  let viewH = 70;

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.userData.aspect = w / h;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  let u = 0, walkPhase = 0, wave = 0, wasMoving = false, visible = false, raf = 0;
  const prev = new THREE.Vector3(), tmp = new THREE.Vector3(), proj = new THREE.Vector3();
  let last = performance.now(), elapsed = 0;

  // Scroll → progress p: -1 (intro) … 0..3 (each place).
  let p = -1;
  function readScroll() {
    const vh = innerHeight, mid = scrollY + vh * (innerWidth <= 900 ? 0.72 : 0.5);
    const anchors = [intro, ...steps].map((el) => {
      const r = el.getBoundingClientRect();
      return scrollY + r.top + r.height / 2;
    });
    let v = -1;
    if (mid >= anchors[anchors.length - 1]) v = steps.length - 1;
    else for (let i = 0; i < anchors.length - 1; i++) {
      if (mid < anchors[i + 1]) { v = i - 1 + THREE.MathUtils.clamp((mid - anchors[i]) / (anchors[i + 1] - anchors[i]), 0, 1); break; }
    }
    p = v;
    const active = p < -0.45 ? -1 : Math.round(p);
    steps.forEach((s, i) => s.classList.toggle("active", i === active));
    labels.forEach((l, i) => l.classList.toggle("active", i === active));
    islands.forEach((isl, i) => { isl.active = i === active; });
    bar.style.width = `${THREE.MathUtils.clamp(p / (steps.length - 1), 0, 1) * 100}%`;
    // Backup for the observer below, which can miss a long jump (e.g. a nav link).
    const r = canvas.getBoundingClientRect();
    const inView = r.bottom > -100 && r.top < innerHeight + 100;
    if (inView && !visible) { visible = true; if (!raf) { last = performance.now(); loop(); } }
  }
  addEventListener("scroll", readScroll, { passive: true });
  addEventListener("resize", readScroll);
  readScroll();

  // Animation state

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) { last = performance.now(); loop(); }
  }, { rootMargin: "100px" }).observe(canvas);

  function loop() {
    raf = 0;
    if (!visible || document.hidden) return;
    const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05);
    last = now; elapsed += dt;
    const t = reduced ? 0 : elapsed;

    // Where should the character be? Linger on each island, walk in between.
    let target = 0;
    if (p > 0) {
      const k = Math.floor(p), f = p - k;
      target = Math.min(k + THREE.MathUtils.smoothstep(f, 0.3, 0.8), legs.length);
    }
    const diff = target - u;
    const maxStep = dt * Math.max(0.28, Math.abs(diff) * 2.2);
    u += reduced ? diff : THREE.MathUtils.clamp(diff, -maxStep, maxStep);
    prev.copy(avatar.g.position);
    pathPoint(u, avatar.g.position);
    const moved = tmp.subVectors(avatar.g.position, prev);
    const speed = moved.length() / Math.max(dt, 1e-4);
    const moving = speed > 0.3;

    if (moving) {
      const ang = Math.atan2(moved.x, moved.z);
      avatar.g.rotation.y += Math.atan2(Math.sin(ang - avatar.g.rotation.y), Math.cos(ang - avatar.g.rotation.y)) * Math.min(1, dt * 12);
      walkPhase += dt * Math.min(speed, 9) * 2.4;
    } else {
      // Turn to face the viewer while standing still.
      const face = Math.PI / 4;
      avatar.g.rotation.y += Math.atan2(Math.sin(face - avatar.g.rotation.y), Math.cos(face - avatar.g.rotation.y)) * Math.min(1, dt * 5);
      walkPhase *= Math.pow(0.001, dt);
      if (wasMoving) wave = 1.8; // wave hello on arrival
    }
    wasMoving = moving;
    const swing = Math.sin(walkPhase) * (moving ? 0.7 : 0);
    avatar.legL.rotation.x = swing; avatar.legR.rotation.x = -swing;
    avatar.armL.rotation.x = -swing * 0.8; avatar.armR.rotation.x = swing * 0.8;
    avatar.g.children[0].position.y = 0.82 + Math.abs(Math.sin(walkPhase)) * (moving ? 0.04 : 0);
    if (wave > 0 && !reduced) {
      wave -= dt;
      avatar.armR.rotation.x = 0;
      avatar.armR.rotation.z = 2.6 + Math.sin(wave * 14) * 0.35;
    } else avatar.armR.rotation.z += (0 - avatar.armR.rotation.z) * Math.min(1, dt * 8);

    // Camera follows the character; zooms out to an overview before the first step.
    const intro = THREE.MathUtils.clamp(-p, 0, 1);
    const close = 24;
    const goal = tmp.copy(avatar.g.position).lerp(overview, THREE.MathUtils.smoothstep(intro, 0, 1));
    camTarget.lerp(goal, reduced ? 1 : Math.min(1, dt * 3));
    const aspect = camera.userData.aspect || 1;
    const wantH = THREE.MathUtils.lerp(close, 62, THREE.MathUtils.smoothstep(intro, 0, 1)) * (aspect < 1 ? Math.min(1.9, 0.8 / aspect) : 1);
    viewH += (wantH - viewH) * (reduced ? 1 : Math.min(1, dt * 3));
    camera.left = (-viewH * aspect) / 2; camera.right = (viewH * aspect) / 2;
    camera.top = viewH / 2; camera.bottom = -viewH / 2;
    camera.position.copy(camTarget).addScaledVector(camDir, 120);
    camera.lookAt(camTarget);
    camera.updateProjectionMatrix();

    // World animations
    for (const fn of animators) fn(t, dt);
    // Places ink in once the figure reaches them; the route draws behind the figure.
    const k = dt * 4;
    islands.forEach((isl, i) => {
      const want = i <= u + 0.5 ? (isl.active ? 1 : 0.8) : 0.28;
      isl.lines.opacity += (want - isl.lines.opacity) * Math.min(1, reduced ? 1 : k);
    });
    bridges.forEach((b, i) => {
      const want = i < u - 0.05 ? 0.8 : 0.28;
      b.lines.opacity += (want - b.lines.opacity) * Math.min(1, reduced ? 1 : k);
    });
    walked.visible = u > 0.001;
    walked.geometry.setDrawRange(0, Math.round((u / legs.length) * (routePts.length - 1)) + 1);
    islands.forEach((isl, i) => {
      isl.pin.position.y = isl.pinBase + Math.sin(t * 2 + i) * 0.15;
      isl.pin.rotation.y = t * 1.2;
      const s = isl.active ? 1.35 : 1;
      isl.pin.scale.setScalar(isl.pin.scale.x + (s - isl.pin.scale.x) * Math.min(1, dt * 6));
      isl.glow.material.opacity += ((isl.active ? 0.5 + 0.25 * Math.sin(t * 4) : 0) - isl.glow.material.opacity) * Math.min(1, dt * 6);
      isl.glow.scale.setScalar(1 + (isl.active ? 0.15 * Math.sin(t * 4) : 0));
    });

    renderer.render(scene, camera);

    // Labels follow their islands.
    const w = canvas.clientWidth, h = canvas.clientHeight;
    labels.forEach((el, i) => {
      proj.copy(labelAnchors[i]).project(camera);
      const x = (proj.x * 0.5 + 0.5) * w, y = (-proj.y * 0.5 + 0.5) * h + 14;
      const on = x > -60 && x < w + 60 && y > -20 && y < h + 20;
      el.style.opacity = on ? 1 : 0;
      el.style.left = `${x}px`; el.style.top = `${y}px`;
    });

    raf = requestAnimationFrame(loop);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && visible && !raf) { last = performance.now(); loop(); } });
}

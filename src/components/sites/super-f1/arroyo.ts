// Hotel El Arroyo, avenida Lecuna: fachada dibujada según sus fotos, sin copiarlas.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvasTexture, lambert, weathered } from "./landscape";
import { HOTEL } from "./places";

const { long: WIDE, deep: DEEP } = HOTEL;
const TALL = 18;
const PX = 72; // píxeles por metro de fachada
const BRICK_TILE = 2; // metros que cubre la textura de ladrillo
const [WING, CORNER] = [10.4, 12.7]; // donde acaba el ala baja y donde empieza la torre
const [GLASS_LEFT, GLASS_RIGHT, GLASS_FOOT, GLASS_TOP] = [1.3, 9.3, 5.2, 10.5];
const ROWS = [5.9, 7.2, 9.4, 10.8, 12.7, 14]; // altura de cada fila de ventanas
type Box = [left: number, right: number, foot: number, top: number];

function bricks(g: CanvasRenderingContext2D, wide: number, tall: number, px: number) {
  g.fillStyle = "#a5452c";
  g.fillRect(0, 0, wide * px, tall * px);
  const [long, high] = [0.25, 0.1];
  for (let row = 0; row < tall / high; row++) for (let n = -1; n < wide / long; n++) {
    const tone = (row * 7 + n * 13 + ((row * n) % 5)) % 6;
    g.fillStyle = ["#ad4a30", "#a24229", "#b35137", "#9b3e27", "#a94830", "#b04d32"][Math.abs(tone)];
    g.fillRect((n + (row % 2) / 2) * long * px + 1, row * high * px + 1, long * px - 1.5, high * px - 1.5);
  }
}

/** Toda la fachada; con `lit`, solo la luz que sale de dentro. */
const facade = (lit: boolean) => canvasTexture(WIDE * PX, TALL * PX, (g) => {
  const box = (x: number, up: number, w: number, h: number, colour: string) => { g.fillStyle = colour; g.fillRect(x * PX, (TALL - up - h) * PX, w * PX, h * PX); };
  const write = (text: string, x: number, up: number, size: number, style = "800", family = "Arial", most?: number) => {
    g.fillStyle = "#fff"; g.font = `${style} ${size * PX}px ${family}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, x * PX, (TALL - up) * PX, most && most * PX);
  };
  const arch = (x: number, up: number, radius: number, colour: string) => { g.fillStyle = colour; g.beginPath(); g.arc(x * PX, (TALL - up) * PX, radius * PX, Math.PI, 0); g.fill(); };
  const light = (x: number, up: number, w: number, h: number) => box(x, up, w, h, lit ? "#c98a3a" : "#f0c27c");
  if (lit) box(0, 0, WIDE, TALL, "#000");
  else {
    bricks(g, WIDE, TALL, PX);
    // Panel hundido de la torre, con su arco.
    box(13.55, 4.8, 0.06, 10.1, "#7d3220"); box(18.4, 4.8, 0.06, 10.1, "#7d3220");
    g.strokeStyle = "#7d3220"; g.lineWidth = 0.07 * PX; g.beginPath(); g.arc(16 * PX, (TALL - 14.9) * PX, 2.42 * PX, Math.PI, 0); g.stroke();
    arch(16, 15.1, 1.7, "#22333f");
    arch(16, 15.1, 1.6, "#3f8fb8");
    for (let n = -3; n <= 3; n++) box(16 + n * 0.45 - 0.02, 15.1, 0.04, Math.sqrt(1.6 ** 2 - (n * 0.45) ** 2), "#1c2a33");
    for (const up of [15.6, 16.1]) box(14.5, up, 3, 0.04, "#1c2a33");
    box(15.8, 14.5, 0.4, 0.55, "#3f8fb8");
  }
  ROWS.forEach((up, row) => [14.7, 16.9].forEach((x, column) => {
    const on = (row * 2 + column) % 5 === 1;
    if (lit) { if (on) box(x, up, 0.95, 0.6, "#b97c33"); return; }
    box(x - 0.06, up - 0.06, 1.07, 0.72, "#1b2228");
    box(x, up, 0.95, 0.6, on ? "#e8b567" : "#3b7f9f");
    box(x + 0.46, up, 0.04, 0.6, "#1b2228");
  }));
  // Planta baja: panadería, garaje y las tres puertas.
  if (!lit) { box(0, 0, WING, 3.5, "#5d5a56"); box(WING, 0, WIDE - WING, 3.5, "#cdbd9b"); box(6.1, 0, 3.6, 3, "#17171a"); }
  light(0.9, 0.5, 4.6, 2.4);
  light(10.8, 0, 1.25, 2.6);
  light(13.3, 0, 1.1, 2.6);
  light(17.7, 0, 1.1, 2.6);
  if (lit) return;
  for (let n = 0; n <= 4; n++) box(0.9 + n * 1.13, 0.5, 0.06, 2.4, "#2a2725");
  box(0.9, 1.15, 4.6, 0.05, "#6b4a35");
  for (const [x, w] of [[10.8, 1.25], [13.3, 1.1], [17.7, 1.1]]) { box(x, 0, 0.1, 2.6, "#4a2f22"); box(x + w - 0.1, 0, 0.1, 2.6, "#4a2f22"); box(x, 2.5, w, 0.12, "#4a2f22"); box(x + w / 2 - 0.03, 0, 0.06, 2.5, "#4a2f22"); }
  box(15, 1, 2.1, 1.6, "#20242a");
  for (let n = 0; n < 12; n++) box(15.05 + n * 0.18, 1, 0.04, 1.6, "#8d8577");
  // Letreros.
  write("BAKERY", 1.5, 4.4, 0.33, "800", "Arial", 2); write("PASTRIES", 1.5, 3.95, 0.33, "800", "Arial", 2);
  write("EL ARROYO", 5, 4.15, 0.75, "900", "Arial", 4.4); write("SWEETS", 8.4, 4.08, 0.42);
  write("RESTAURANT", 11.55, 4.42, 0.36, "italic 900", "Arial", 2.2); write("KARAOKE", 11.55, 3.95, 0.36, "italic 900", "Arial", 2.2);
  write("Hotel El Arroyo", 16.6, 4.15, 0.85, "italic 700", "'Brush Script MT', 'Segoe Script', cursive", 5.6);
  // Emblema.
  box(10.85, 5.1, 1.4, 2.6, "#2b1712"); arch(11.55, 7.7, 0.7, "#2b1712");
  write("★ ★ ★", 11.55, 7.75, 0.3); write("H", 11.25, 6.85, 1.25, "900"); write("A", 11.85, 5.75, 1.25, "900");
});

/** Cubo de ladrillo con la textura en metros. */
function brickBox([left, right, foot, top]: Box, back: number, front: number) {
  const size = [right - left, top - foot, front - back];
  const geometry = new THREE.BoxGeometry(...size as [number, number, number]).translate((left + right - WIDE) / 2, (foot + top) / 2, (front + back) / 2);
  const uv = geometry.getAttribute("uv");
  const [w, h, d] = size.map((metres) => metres / BRICK_TILE);
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const [u, v] = faces[Math.floor(i / 4)]; uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v); }
  return geometry;
}
/** El trozo de fachada que cubre ese cubo por delante. */
function front([left, right, foot, top]: Box, z: number) {
  const geometry = new THREE.PlaneGeometry(right - left, top - foot).translate((left + right - WIDE) / 2, (foot + top) / 2, z + 0.01);
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (left + uv.getX(i) * (right - left)) / WIDE, (foot + uv.getY(i) * (top - foot)) / TALL);
  return geometry;
}

/** El hotel, con la puerta hacia +z y el suelo en y = 0. */
export function buildArroyo() {
  const hotel = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    hotel.add(mesh);
  };
  const face = DEEP / 2;
  const blocks: { box: Box; back: number; out: number }[] = [
    { box: [0, WING, 0, 12], back: -face, out: 0 },
    { box: [WING, CORNER, 0, 11.1], back: -face, out: -0.3 },
    { box: [CORNER, WIDE, 0, TALL], back: -face, out: 0 },
    // Marco del ventanal, franja de los letreros y bordes de la torre: sobresalen y dan sombra.
    { box: [0, WIDE, 3.5, 4.8], back: face - 0.3, out: 0.55 },
    { box: [0, WING, GLASS_TOP, 12.15], back: face - 0.3, out: 0.55 },
    { box: [0, GLASS_LEFT, 4.8, GLASS_TOP], back: face - 0.3, out: 0.55 },
    { box: [GLASS_RIGHT, WING, 4.8, GLASS_TOP], back: face - 0.3, out: 0.55 },
    { box: [CORNER, 13.55, 4.8, TALL + 0.15], back: face - 0.3, out: 0.3 },
    { box: [18.45, WIDE, 4.8, TALL + 0.15], back: face - 0.3, out: 0.3 },
    { box: [13.55, 18.45, 17.35, TALL + 0.15], back: face - 0.3, out: 0.3 },
  ];
  const wall = canvasTexture(256, 256, (g) => bricks(g, BRICK_TILE, BRICK_TILE, 256 / BRICK_TILE), true);
  wall.wrapS = wall.wrapT = THREE.RepeatWrapping;
  add(mergeGeometries(blocks.map(({ box, back, out }) => brickBox(box, back, face + out))), weathered(new THREE.MeshLambertMaterial({ map: wall }), 0.3));
  add(mergeGeometries(blocks.map(({ box, out }) => front(box, face + out))), new THREE.MeshLambertMaterial({ map: facade(false), emissive: 0xffffff, emissiveMap: facade(true) }));

  // Ventanal azul: refleja el cielo.
  const [across, high] = [GLASS_RIGHT - GLASS_LEFT, GLASS_TOP - GLASS_FOOT];
  const [columns, lines] = [7, 4];
  const panes = canvasTexture(1024, 640, (g) => {
    for (let c = 0; c < columns; c++) for (let l = 0; l < lines; l++) { g.fillStyle = ["#4fa3b5", "#46909f", "#5cb0bf", "#3f8797"][(c * 3 + l * 5) % 4]; g.fillRect((c * 1024) / columns, (l * 640) / lines, 1024 / columns + 1, 640 / lines + 1); }
    g.fillStyle = "#1d343c";
    for (let c = 0; c <= columns; c++) g.fillRect((c * 1024) / columns - 5, 0, 10, 640);
    for (let l = 0; l <= lines; l++) g.fillRect(0, (l * 640) / lines - 5, 1024, 10);
  });
  add(new THREE.PlaneGeometry(across, high).translate((GLASS_LEFT + GLASS_RIGHT - WIDE) / 2, (GLASS_FOOT + GLASS_TOP) / 2, face + 0.04), new THREE.MeshStandardMaterial({ map: panes, metalness: 0.55, roughness: 0.12 }));

  const pots = [15.2, 17.3].map((x) => x - WIDE / 2);
  add(mergeGeometries(pots.map((x) => new THREE.CylinderGeometry(0.28, 0.2, 0.5, 14).translate(x, 0.25, face + 0.6))), lambert(0x2b2b2d));
  add(mergeGeometries(pots.map((x) => new THREE.IcosahedronGeometry(0.36, 1).translate(x, 0.75, face + 0.6))), lambert(0x4a7a34));
  add(new THREE.BoxGeometry(WIDE, 3, DEEP).translate(0, -1.5, 0), lambert(0x6f6a62)); // cimiento, por si el suelo baja
  return hotel;
}

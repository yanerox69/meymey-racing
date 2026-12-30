// Escena 3D de la pista. Metros reales: x = este, y = altura, z = sur.
import * as THREE from "three";
import { openingsOf } from "./circuit";
import { createSky, gradeShaders, SUN } from "./sky";
import { addLandscape, canvasTexture, heightAt, instances, lambert, randomFrom, weathered, type Item, TUNNEL_RADIUS } from "./landscape";
import type { TrackData, TrackLeg } from "./track";
import { STEP, widthOf } from "./sim";


const SHADOW_MAP = 2048;
const CLOSE_SHADE = 11; // m con sombra en las escenas de cerca
const [SKY, SUNLIGHT] = [0.72, 6.4];
const LAMP_SIGHT = 1500; // m; más lejos un poste no llega a un píxel
const LAMP_GAP = 6; // puntos de pista entre postes
export function headingAt(leg: TrackLeg, i: number) {
  const a = Math.max(0, i - 1);
  const b = Math.min(leg.x.length - 1, i + 1);
  const length = Math.hypot(leg.x[b] - leg.x[a], leg.y[b] - leg.y[a]) || 1;
  return { east: (leg.x[b] - leg.x[a]) / length, north: (leg.y[b] - leg.y[a]) / length };
}
/** Posición y rumbo a `s` metros del comienzo del tramo. */
export function placeAt(leg: TrackLeg, s: number) {
  const last = leg.x.length - 1;
  const at = Math.min(last - 1e-6, Math.max(0, s / STEP));
  const i = Math.floor(at);
  const t = at - i;
  const mix = (v: number[]) => v[i] + (v[i + 1] - v[i]) * t;
  const [h0, h1] = [headingAt(leg, i), headingAt(leg, i + 1)];
  return { x: mix(leg.x), y: mix(leg.y), z: mix(leg.z), east: h0.east + (h1.east - h0.east) * t, north: h0.north + (h1.north - h0.north) * t, i };
}
/** El mismo punto, `side` metros a la izquierda. */
const beside = (p: ReturnType<typeof placeAt>, side: number) => ({ ...p, x: p.x - p.north * side, y: p.y + p.east * side });

/** Tira que sigue la pista entre dos perfiles (metros a la izquierda, metros de alto). */
export function strip(leg: TrackLeg, from: number, to: number, profile: (i: number) => [side: number, up: number][], uvLength = 12) {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  let columns = 0;
  for (let i = from; i <= to; i++) {
    const { east, north } = headingAt(leg, i);
    const points = profile(i);
    columns = points.length;
    points.forEach(([side, up], c) => {
      position.push(leg.x[i] - north * side, leg.z[i] + up, -(leg.y[i] + east * side));
      uv.push(c / (columns - 1), (i * STEP) / uvLength);
    });
  }
  for (let r = 0; r < to - from; r++) {
    for (let c = 0; c < columns - 1; c++) {
      const a = r * columns + c;
      index.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function asphalt(lanes: number, city: boolean) {
  const texture = canvasTexture(512, 512, (g) => {
    const random = randomFrom(lanes * 7);
    g.fillStyle = city ? "#55565a" : "#46484c";
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = random() > 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.1)";
      g.fillRect(random() * 512, random() * 512, 2, 3);
    }
    const edge = 24;
    const lane = (512 - 2 * edge) / lanes;
    // Rodadas pulidas y goteo de aceite en el centro de cada carril.
    for (let l = 0; l < lanes; l++) for (const [at, wide, tone] of [[0.24, 0.2, "0,0,0,.13"], [0.76, 0.2, "0,0,0,.13"], [0.5, 0.12, "0,0,0,.2"]] as const) {
      const [x, w] = [edge + lane * (l + at), lane * wide];
      const track = g.createLinearGradient(x - w, 0, x + w, 0);
      track.addColorStop(0, "rgba(0,0,0,0)");
      track.addColorStop(0.5, `rgba(${tone})`);
      track.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = track;
      g.fillRect(x - w, 0, w * 2, 512);
    }
    // Grietas selladas con brea.
    g.strokeStyle = "rgba(18,18,20,.7)";
    g.lineWidth = 1.6;
    for (let k = 0; k < 7; k++) {
      let [x, y] = [edge + random() * (512 - 2 * edge), 40 + random() * 330];
      g.beginPath();
      g.moveTo(x, y);
      for (let n = 0; n < 9; n++) { x += (random() - 0.5) * 22; y += random() * 14; g.lineTo(x, y); }
      g.stroke();
    }
    g.fillStyle = "#dcd8ca";
    g.fillRect(edge, 0, 7, 512);
    g.fillRect(512 - edge - 7, 0, 7, 512);
    for (let l = 1; l < lanes; l++) g.fillRect(edge + lane * l - 3, 0, 6, 200);
    g.fillStyle = city ? "rgba(85,86,90,.55)" : "rgba(70,72,76,.55)"; // pintura saltada
    for (let i = 0; i < 1500; i++) g.fillRect(random() * 512, random() * 512, 1 + random() * 3, 1 + random() * 5);
  }, true);
  return texture;
}
/** Acera de losas: bordillo gastado, juntas cada 1,2 m y manchas. A lo ancho, media textura es el canto. */
const pavement = () =>
  canvasTexture(1024, 1024, (g) => {
    const random = randomFrom(83);
    g.fillStyle = "#c6c2b8";
    g.fillRect(0, 0, 1024, 1024);
    for (let row = 0; row < 10; row++) for (const x of [560, 792]) { // cada losa con su tono
      g.fillStyle = `rgba(${random() > 0.5 ? "255,250,240" : "40,36,30"},${random() * 0.16})`;
      g.fillRect(x, row * 102.4, 232, 102.4);
    }
    for (let i = 0; i < 26000; i++) {
      g.fillStyle = i % 2 ? "rgba(255,255,255,.1)" : "rgba(30,28,24,.13)";
      g.fillRect(random() * 1024, random() * 1024, 1 + random() * 2, 1 + random() * 2);
    }
    for (let i = 0; i < 46; i++) { // chicles y goteras
      g.fillStyle = `rgba(35,32,28,${0.1 + random() * 0.25})`;
      g.beginPath(); g.ellipse(560 + random() * 464, random() * 1024, 2 + random() * 6, 2 + random() * 5, 0, 0, 7); g.fill();
    }
    g.fillStyle = "rgba(62,57,50,.5)";
    for (let row = 0; row < 10; row++) g.fillRect(560, row * 102.4, 464, 2);
    g.fillRect(790, 0, 3, 1024);
    g.fillRect(556, 0, 4, 1024);
    for (let row = 0; row < 10; row++) g.fillRect(0, row * 102.4 + 50, 556, 2);
  }, true);
/** Muro de contención: paños de encofrado cada 3 m y chorretones desde arriba. A lo ancho, de la calzada (izquierda) al suelo. */
const retaining = () => canvasTexture(512, 1024, (g) => {
  const random = randomFrom(61);
  g.fillStyle = "#cfcbc0"; g.fillRect(0, 0, 512, 1024);
  for (let row = 0; row < 4; row++) for (let col = 0; col < 2; col++) {
    g.fillStyle = `rgba(${random() > 0.5 ? "255,250,240" : "30,28,24"},${random() * 0.13})`;
    g.fillRect(col * 256, row * 256, 256, 256);
  }
  for (let i = 0; i < 90; i++) { // el agua baja por el muro
    const [y, long] = [random() * 1024, 80 + random() * 400];
    const drip = g.createLinearGradient(0, 0, long, 0);
    drip.addColorStop(0, `rgba(28,25,20,${0.05 + random() * 0.15})`); drip.addColorStop(1, "rgba(28,25,20,0)");
    g.fillStyle = drip; g.fillRect(0, y, long, 6 + random() * 40);
  }
  g.fillStyle = "rgba(25,23,20,.55)";
  for (let row = 0; row < 4; row++) { g.fillRect(0, row * 256, 512, 4); for (const x of [64, 192, 320, 448]) for (const y of [64, 192]) g.fillRect(x, row * 256 + y, 6, 6); }
  g.fillRect(254, 0, 3, 1024);
}, true);

const TUBE_LIGHT = 10; // m entre lámparas del túnel: lo que mide a lo largo cada dibujo
/** Bóveda de hormigón de lado a lado, con la mancha de luz de cada lámpara y el hollín de los escapes. */
const vault = () => canvasTexture(1024, 512, (g) => {
  const random = randomFrom(19);
  g.fillStyle = "#4b4539"; g.fillRect(0, 0, 1024, 512);
  for (const x of [330, 694]) {
    const glow = g.createRadialGradient(x, 256, 0, x, 256, 330);
    glow.addColorStop(0, "rgba(255,214,140,.75)"); glow.addColorStop(0.35, "rgba(232,184,112,.38)"); glow.addColorStop(1, "rgba(200,150,90,0)");
    g.fillStyle = glow; g.fillRect(0, 0, 1024, 512);
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? "rgba(255,240,215,.05)" : "rgba(0,0,0,.09)"; g.fillRect(random() * 1024, random() * 512, 1 + random() * 3, 1 + random() * 3); }
  for (let i = 0; i < 34; i++) { // goteras: de la clave hacia los lados
    const [side, y, long] = [random() > 0.5 ? 1 : -1, random() * 512, 90 + random() * 330];
    const from = 512 + side * random() * 160;
    const leak = g.createLinearGradient(from, 0, from + side * long, 0);
    leak.addColorStop(0, `rgba(16,13,9,${0.15 + random() * 0.3})`); leak.addColorStop(1, "rgba(16,13,9,0)");
    g.fillStyle = leak; g.fillRect(side > 0 ? from : from - long, y, long, 2 + random() * 12);
  }
  g.fillStyle = "rgba(12,10,8,.7)"; // junta de cada anillo
  g.fillRect(0, 0, 1024, 5); g.fillRect(0, 256, 1024, 2);
  for (const x of [250, 512, 774]) g.fillRect(x, 0, 3, 512);
  g.fillStyle = "rgba(22,20,18,.9)"; g.fillRect(200, 0, 7, 512); g.fillRect(817, 0, 7, 512); // bandejas de cables
}, true);
/** Azulejo hasta la altura de un hombre, sucio por abajo; `u` sube desde el suelo. */
const glazed = () => canvasTexture(256, 1024, (g) => {
  const random = randomFrom(23);
  g.fillStyle = "#6b6555"; g.fillRect(0, 0, 256, 1024);
  for (let y = 0; y < 40; y++) for (let x = 0; x < 8; x++) {
    const near = Math.abs((y + 0.5) / 40 - 0.5) * 2; // de la lámpara a la junta
    const v = (188 - near * 84) * (0.9 + random() * 0.12) * (0.62 + x * 0.05);
    g.fillStyle = `rgb(${v},${v * 0.92},${v * 0.74})`;
    g.fillRect(x * 32 + 0.6, y * 25.6 + 0.4, 30.8, 24.8);
  }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(20,17,12,${random() * 0.3})`; g.fillRect(random() * 120, random() * 1024, 40 + random() * 130, 2 + random() * 12); }
}, true);
/** Hilera de lámparas: caja oscura con el tubo encendido en medio de cada tramo. */
const luminaire = () => canvasTexture(32, 256, (g) => {
  g.fillStyle = "#2b2822"; g.fillRect(0, 0, 32, 256);
  g.fillStyle = "#ffe9bd"; g.fillRect(5, 84, 22, 88);
}, true);

export const signTexture = (title: string, small: string, background: string) =>
  canvasTexture(1024, 256, (g) => {
    g.fillStyle = background;
    g.fillRect(0, 0, 1024, 256);
    g.strokeStyle = "#fff";
    g.lineWidth = 8;
    g.strokeRect(12, 12, 1000, 232);
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.font = "600 92px Arial";
    g.fillText(title, 512, small ? 125 : 160, 940);
    g.font = "52px Arial";
    g.fillText(small, 512, 205, 940);
  });

const inside = (spans: { desde: number; hasta: number }[], i: number) => spans.some((s) => i >= s.desde && i <= s.hasta);

/** ¿Hay una calle en ese punto? Ahí no cabe una columna. */
const onStreet = (data: TrackData, x: number, y: number) => data.vias.some(({ puntos, ancho }) => puntos.some(([bx, by], i) => {
  if (!i) return false;
  const [ax, ay] = puntos[i - 1];
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t) < ancho / 2 + 0.4;
}));

const RAIL_PIECE = 50; // puntos de pista por trozo de defensa: solo se dibujan los cercanos
const POST_GAP = 4; // m entre postes de la defensa
/** Perfil de la defensa: metros hacia la calzada y de alto. */
const RAIL_WAVE: [number, number][] = [[0.06, 0.46], [0.15, 0.53], [0.15, 0.6], [0.07, 0.67], [0.07, 0.71], [0.15, 0.78], [0.15, 0.85], [0.06, 0.92]];

function addRoad(scene: THREE.Scene, data: TrackData, leg: TrackLeg) {
  const last = leg.x.length - 1;
  const half = (i: number) => widthOf(leg.carriles[i]) / 2;
  const textures = new Map<number, THREE.MeshStandardMaterial>();
  // Un tramo de malla por cada cambio de carriles, porque cambia la pintura.
  for (let i = 0; i < last; ) {
    const lanes = Math.max(2, leg.carriles[i]);
    let end = i + 1;
    while (end < last && Math.max(2, leg.carriles[end]) === lanes) end++;
    if (!textures.has(lanes)) textures.set(lanes, weathered(new THREE.MeshStandardMaterial({ map: asphalt(lanes, leg.ciudad), roughness: 0.72, side: THREE.DoubleSide }), 0.4, "asfalto"));
    const surface = new THREE.Mesh(strip(leg, i, end, (k) => [[half(k), 0], [-half(k), 0]]), textures.get(lanes));
    surface.receiveShadow = true;
    scene.add(surface);
    i = end;
  }
  const solid = (geometry: THREE.BufferGeometry, material: THREE.Material, casts = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = casts; // una acera casi plana se rayaría con su propia sombra
    scene.add(mesh);
  };
  const concrete = weathered(lambert(0x9b988f, THREE.DoubleSide), 0.75);
  const wall = weathered(new THREE.MeshLambertMaterial({ map: retaining(), side: THREE.DoubleSide }), 0.6);
  const metal = weathered(new THREE.MeshStandardMaterial({ color: 0xc9960f, roughness: 0.5, metalness: 0.35, side: THREE.DoubleSide }), 0.9); // las defensas reales son amarillas
  const kerb = weathered(new THREE.MeshLambertMaterial({ color: 0xb4b0a8, map: pavement(), side: THREE.DoubleSide }), 0.55);
  const posts: Item[] = [];
  const openings = openingsOf(data, leg); // por los retornos del circuito no hay defensa
  const runs = [0, ...openings.map((o) => o[1])].map((from, k): [number, number] => [from, openings[k]?.[0] ?? last]);
  for (const side of [1, -1]) {
    solid(strip(leg, 0, last, (i) => [[side * half(i), 0], inside(leg.puentes, i) ? [side * (half(i) + 0.15), -2.1] : [side * (half(i) + 0.4), -5]]), wall); // bajo un puente, más abajo, taparía la calle que pasa
    if (leg.ciudad) solid(strip(leg, 0, last, (i) => [[side * half(i), 0], [side * half(i), 0.18], [side * (half(i) + 2.4), 0.2]]), kerb, false);
    else for (const [from, to] of side === 1 ? runs : [[0, last]]) {
      // Una sola chapa ondulada, como las de verdad, sobre postes.
      for (let i = from; i < to; i += RAIL_PIECE) {
        const rail = new THREE.Mesh(strip(leg, i, Math.min(to, i + RAIL_PIECE), (k) => RAIL_WAVE.map(([out, up]): [number, number] => [side * (half(k) - out), up])), metal);
        rail.receiveShadow = rail.castShadow = true;
        const middle = Math.min(last, i + RAIL_PIECE / 2);
        rail.userData = { far: LAMP_SIGHT, x: leg.x[middle], z: -leg.y[middle] };
        scene.add(rail);
      }
      for (let s = from * STEP; s <= to * STEP; s += POST_GAP) {
        const p = placeAt(leg, s);
        const edge = half(p.i) + (half(Math.min(last, p.i + 1)) - half(p.i)) * (s / STEP - p.i);
        const at = beside(p, side * (edge - 0.02));
        posts.push({ at: { x: at.x, y: at.z, z: -at.y }, turn: Math.atan2(p.north, p.east) });
      }
    }
  }

  const lamps: Item[] = [];
  const piers: Item[] = [];
  for (let i = 0; i <= last; i++) {
    const { east, north } = headingAt(leg, i);
    if (i % LAMP_GAP === 0 && !inside(leg.tuneles, i)) {
      const side = -(half(i) + 1);
      lamps.push({ at: { x: leg.x[i] - north * side, y: leg.z[i], z: -(leg.y[i] + east * side) }, turn: Math.atan2(north, east) });
    }
    if (i % 4 === 0 && inside(leg.puentes, i)) {
      const tall = leg.z[i] - heightAt(data, leg.x[i], leg.y[i]);
      // Los elevados de la ciudad van sobre columnas, para dejar sitio a la calle de debajo.
      const [thick, wide] = leg.ciudad ? [1.6, 1.6] : [2.2, half(i) * 1.3];
      if (tall > 5 && !onStreet(data, leg.x[i], leg.y[i])) piers.push({ at: { x: leg.x[i], y: leg.z[i] - tall / 2 - 1.5, z: -leg.y[i] }, scale: [thick, tall, wide], turn: Math.atan2(north, east) });
    }
  }
  const pole = new THREE.CylinderGeometry(0.09, 0.16, 14, 6).translate(0, 7, 0);
  const head = new THREE.BoxGeometry(1.8, 0.35, 0.7).translate(0, 14, 0);
  instances(scene, new THREE.BoxGeometry(0.14, 1.25, 0.1).translate(0, 0.27, 0), lambert(0x6f7375), posts, { far: 260, chunk: 200, shadow: false });
  instances(scene, pole, lambert(0x7d8286), lamps, { far: LAMP_SIGHT });
  instances(scene, head, lambert(0xe6e8e6), lamps, { far: LAMP_SIGHT });
  instances(scene, new THREE.BoxGeometry(1, 1, 1), concrete, piers);

  for (const bridge of leg.puentes) {
    solid(strip(leg, bridge.desde, bridge.hasta, (i) => [[half(i) + 0.4, -0.1], [half(i) + 0.4, -2.2], [-half(i) - 0.4, -2.2], [-half(i) - 0.4, -0.1]]), concrete);
  }
}

const PORTAL = 8.6; // m a cada lado: más ancho, tapa el letrero del túnel gemelo
function addTunnels(scene: THREE.Scene, leg: TrackLeg) {
  const wall = weathered(new THREE.MeshBasicMaterial({ map: vault(), side: THREE.BackSide }), 0.7);
  const shell = lambert(0x8c8a80);
  const front = weathered(lambert(0xaaa79c, THREE.DoubleSide), 0.9);
  const floor = weathered(new THREE.MeshBasicMaterial({ color: 0x35322c, side: THREE.DoubleSide }), 0.9);
  const tiles = weathered(new THREE.MeshBasicMaterial({ map: glazed(), side: THREE.DoubleSide }), 0.5);
  const light = new THREE.MeshBasicMaterial({ map: luminaire(), side: THREE.DoubleSide });
  const flag = canvasTexture(1024, 256, (g) => {
    g.fillStyle = "#d8cfb8";
    g.fillRect(0, 0, 1024, 256);
    // Portal con la bandera, como en la foto de 2012.
    g.fillStyle = "#f4c400"; g.fillRect(620, 0, 404, 86);
    g.fillStyle = "#1c3f94"; g.fillRect(620, 86, 404, 86);
    g.fillStyle = "#c8102e"; g.fillRect(620, 172, 404, 84);
    g.fillStyle = "#fff";
    for (let s = 0; s < 8; s++) {
      const angle = Math.PI * (1 - s / 7);
      g.beginPath();
      g.arc(822 + Math.cos(angle) * 84, 150 - Math.sin(angle) * 46, 7, 0, 7);
      g.fill();
    }
  });
  for (const tunnel of leg.tuneles) {
    const arch = Array.from({ length: 13 }, (_, k): [number, number] => {
      const angle = (Math.PI * k) / 12;
      return [Math.cos(angle) * TUNNEL_RADIUS, Math.sin(angle) * TUNNEL_RADIUS * 0.95];
    });
    const tube = strip(leg, tunnel.desde, tunnel.hasta, () => arch, TUBE_LIGHT);
    scene.add(new THREE.Mesh(tube, wall));
    scene.add(new THREE.Mesh(tube, shell));
    // Suelo de pared a pared: sin él se ve el exterior por la rendija.
    scene.add(new THREE.Mesh(strip(leg, tunnel.desde, tunnel.hasta, () => [[TUNNEL_RADIUS, -0.08], [-TUNNEL_RADIUS, -0.08]]), floor));
    for (const side of [1, -1]) scene.add(new THREE.Mesh(strip(leg, tunnel.desde, tunnel.hasta, () => [[side * 6.3, 0.2], [side * 6.0, 2.2]], TUBE_LIGHT), tiles));
    for (const side of [1, -1]) scene.add(new THREE.Mesh(strip(leg, tunnel.desde, tunnel.hasta, () => [[side * 3.3, 5.1], [side * 2.9, 5.28]], TUBE_LIGHT), light));
    for (const [i, facing] of [[tunnel.desde, -1], [tunnel.hasta, 1]] as const) {
      const { east, north } = headingAt(leg, i);
      const group = new THREE.Group();
      const shape = new THREE.Shape([[-PORTAL, -4], [PORTAL, -4], [PORTAL, 12], [-PORTAL, 12]].map(([a, b]) => new THREE.Vector2(a, b)));
      shape.holes.push(new THREE.Path(arch.map(([a, b]) => new THREE.Vector2(a, b))));
      group.add(new THREE.Mesh(new THREE.ShapeGeometry(shape), front));
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(PORTAL * 2, 2.9), new THREE.MeshBasicMaterial({ map: flag }));
      banner.position.set(0, 9.7, 0.15);
      const name = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: signTexture(tunnel.nombre, "Max. height 4.20 m", "#1f5d3a") }));
      name.position.set(-2.9, 9.7, 0.3);
      group.add(banner, name);
      group.position.set(leg.x[i], leg.z[i], -leg.y[i]);
      group.rotation.y = Math.atan2(facing * east, -facing * north);
      scene.add(group);
    }
  }
}

function addSigns(scene: THREE.Scene, leg: TrackLeg) {
  const put = (i: number, title: string, small: string, background: string) => {
    if (inside(leg.tuneles, i)) return;
    const { east, north } = headingAt(leg, i);
    const half = widthOf(leg.carriles[i]) / 2;
    const group = new THREE.Group();
    const board = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), new THREE.MeshBasicMaterial({ map: signTexture(title, small, background) }));
    board.position.set(half - 1.5, 6.6, 0);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 7.8, 6), lambert(0x6d7275));
    post.position.set(half + 1.6, 3.9, -0.2);
    group.add(board, post);
    group.position.set(leg.x[i], leg.z[i], -leg.y[i]);
    group.rotation.y = Math.atan2(-east, north);
    scene.add(group);
  };
  for (const exit of leg.salidas) put(Math.max(0, exit.en - 15), exit.nombre, exit.numero ? `Exit ${exit.numero}, 150 m` : "Exit, 150 m", "#1f5d3a");
  for (const bridge of leg.puentes) if (bridge.nombre !== "Puente") put(Math.max(0, bridge.desde - 5), bridge.nombre, "Caracas - La Guaira", "#24507a");
}

/** Torre del reloj de la autopista, según la foto de 2012. */
function addClock(scene: THREE.Scene, data: TrackData) {
  const leg = data.tramos[0];
  const i = leg.x.length - 70;
  const { east, north } = headingAt(leg, i);
  const side = -(widthOf(leg.carriles[i]) / 2 + 9);
  const [x, y] = [leg.x[i] - north * side, leg.y[i] + east * side];
  const group = new THREE.Group();
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.6, 17, 4), lambert(0xa63a2a));
  tower.position.y = 8.5;
  const face = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 1, 28).rotateX(Math.PI / 2), lambert(0x7c2018));
  face.position.y = 21.5;
  const dial = new THREE.Mesh(new THREE.CircleGeometry(2.9, 28), new THREE.MeshBasicMaterial({ map: canvasTexture(256, 256, (g) => {
    g.fillStyle = "#14181d";
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#fff";
    g.strokeStyle = "#fff";
    g.font = "600 30px Arial";
    g.textAlign = "center";
    for (let h = 1; h <= 12; h++) g.fillText(String(h), 128 + Math.sin((h * Math.PI) / 6) * 98, 139 - Math.cos((h * Math.PI) / 6) * 98);
    g.lineWidth = 9;
    g.beginPath(); g.moveTo(128, 128); g.lineTo(186, 142); g.stroke();
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(128, 128); g.lineTo(208, 112); g.stroke();
  }) }));
  dial.position.set(0, 21.5, 0.55);
  group.add(tower, face, dial);
  group.position.set(x, heightAt(data, x, y), -y);
  group.rotation.y = Math.atan2(-east, north);
  scene.add(group);
}

export function disposeScene(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Points || o instanceof THREE.Sprite)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat() as THREE.Material[]) {
      if ("map" in m && m.map instanceof THREE.Texture) m.map.dispose();
      if ("envMap" in m && m.envMap instanceof THREE.Texture) m.envMap.dispose();
      m.dispose();
    }
  });
  renderer.dispose();
}

/** Escenario común a la pista y al mundo abierto: mapa, sol, cámara y nitidez que se adapta al equipo. `shade`: metros con sombra alrededor. */
export function createStage(canvas: HTMLCanvasElement, data: TrackData, shade = 130) {
  gradeShaders();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const sharpest = Math.min(2, Math.max(devicePixelRatio, 1.5)); // en pantallas normales, dibujar de más afina los bordes
  const softest = 0.8;
  let ratio = Math.min(devicePixelRatio, 1); // empieza ligero y sube si el equipo va sobrado
  let slow = 0;
  let [steady, patience] = [0, 10]; // s fluidos ganados, y cuántos hacen falta para volver a subir la nitidez
  let raised = false;
  let [canvasWidth, canvasHeight] = [1, 1];
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 16_000);
  const sky = new THREE.HemisphereLight(0xb9c8dc, 0x8a6a4c, SKY);
  const sun = new THREE.DirectionalLight(0xffb978, SUNLIGHT);
  const across = new THREE.Vector3(0, 1, 0).cross(SUN).normalize();
  const along = SUN.clone().cross(across);
  let texel = 0;
  let near = false;
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  /** De cerca, toda la sombra se gasta en los pocos metros que se ven. */
  const shadeFor = (close: boolean) => {
    const reach = close ? CLOSE_SHADE : shade;
    texel = (2 * reach) / SHADOW_MAP;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 10, far: 900 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = close ? -0.00002 : -0.00012; // por los 890 m de fondo: 0,1 m
    sun.shadow.normalBias = close ? 0.015 : 0.12; // más alto despega la sombra y el coche parece flotar
  };
  shadeFor(false);
  scene.add(sky, sun, sun.target);
  const { update: updateLandscape, gather, umbrellas } = addLandscape(scene, data);
  const heaven = createSky(scene, renderer); // también se refleja en la chapa y los cristales
  for (const leg of data.tramos) {
    addRoad(scene, data, leg);
    addTunnels(scene, leg);
    addSigns(scene, leg);
  }
  addClock(scene, data);
  /** De cerca se dibuja a toda nitidez, aunque vaya más lento. */
  const sharpen = (close: boolean) => {
    if (near === close) return;
    near = close;
    shadeFor(near);
    renderer.setPixelRatio(near ? Math.max(sharpest, 1.5) : ratio);
    renderer.setSize(canvasWidth, canvasHeight, false);
  };
  return {
    scene,
    camera,
    renderer,
    umbrellas,
    /** Sala vacía con la misma luz que la calle, alrededor de `focus`. */
    studio(focus: THREE.Vector3) {
      const room = new THREE.Scene();
      room.background = new THREE.Color(0xa9c4e4);
      room.environment = scene.environment;
      const light = new THREE.DirectionalLight(0xffb978, SUNLIGHT);
      light.position.copy(focus).addScaledVector(SUN, 100);
      light.target.position.copy(focus);
      light.castShadow = true;
      light.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
      Object.assign(light.shadow.camera, { left: -CLOSE_SHADE, right: CLOSE_SHADE, top: CLOSE_SHADE, bottom: -CLOSE_SHADE, near: 10, far: 200 });
      light.shadow.bias = -0.0001;
      light.shadow.normalBias = 0.015;
      room.add(new THREE.HemisphereLight(0xb9c8dc, 0x8a6a4c, SKY), light, light.target);
      return room;
    },
    /** Varias cámaras a la vez; `box`: fracciones del lienzo desde abajo a la izquierda. */
    drawPanels(room: THREE.Scene, panels: { camera: THREE.Camera; box: { x: number; y: number; w: number; h: number }; ready: () => void }[]) {
      sharpen(true);
      renderer.setScissorTest(false);
      renderer.clear();
      renderer.setScissorTest(true);
      for (const { camera: eye, box, ready } of panels) {
        const cut = [box.x * canvasWidth, box.y * canvasHeight, box.w * canvasWidth, box.h * canvasHeight].map((v, i) => Math.round(v) + (i < 2 ? 1 : -2)) as [number, number, number, number];
        ready();
        renderer.setViewport(...cut);
        renderer.setScissor(...cut);
        renderer.render(room, eye);
      }
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, canvasWidth, canvasHeight);
    },
    /** `dark`: dentro del túnel no entra el sol. `close`: escena de cerca, a toda nitidez aunque vaya más lenta. */
    draw(seconds: number, focus: THREE.Vector3, dark: boolean, close = false) {
      sharpen(close);
      updateLandscape(camera.position, seconds);
      heaven.dome.position.copy(camera.position);
      sky.intensity = dark ? 1.1 : SKY;
      sun.intensity = dark ? 0 : SUNLIGHT;
      // La sombra avanza por píxeles enteros; si no, los bordes tiemblan al andar.
      const centre = sun.target.position.copy(focus);
      for (const axis of [across, along]) centre.addScaledVector(axis, -(focus.dot(axis) % texel));
      sun.position.copy(centre).addScaledVector(SUN, 450);
      // Si el equipo no llega a 24 imágenes por segundo, baja la nitidez poco a poco.
      if (close) slow = steady = 0;
      else if (seconds < 0.1) slow = Math.max(0, slow + seconds - 1 / 24); // s de retraso acumulado
      if (!close) steady = Math.max(0, steady + (seconds > 1 / 24 ? -3 * seconds : seconds)); // un tirón suelto resta, no reinicia
      const [blur, up] = [slow > 1 && ratio > softest, steady > patience && ratio < sharpest];
      if (blur || up) {
        // Un bajón pasajero no deja el juego borroso; si el equipo no puede, cada intento tarda el doble.
        if (blur && raised) patience = Math.min(320, patience * 2);
        raised = up;
        ratio = blur ? Math.max(softest, ratio * 0.8) : Math.min(sharpest, ratio / 0.8);
        slow = steady = 0;
        renderer.setPixelRatio(ratio);
        renderer.setSize(canvasWidth, canvasHeight, false);
      }
      renderer.render(scene, camera);
    },
    /** Otra escena con la misma cámara; la del mapa no se dibuja. */
    drawRoom: (room: THREE.Scene) => renderer.render(room, camera),
    resize(width: number, height: number) {
      [canvasWidth, canvasHeight] = [width, height];
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    dispose: () => { heaven.dispose(); gather(); disposeScene(scene, renderer); },
  };
}

/** Sombra de contacto: asienta el coche también en túneles, donde no llega el sol. */
export function contactShadow() {
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(6.2, 2.7).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(256, 128, (g) => {
        g.filter = "blur(9px)";
        g.fillStyle = "rgba(0,0,0,.75)";
        g.fillRect(24, 24, 208, 80);
      }),
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  contact.position.y = 0.01;
  return contact;
}

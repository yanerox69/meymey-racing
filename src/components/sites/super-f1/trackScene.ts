// Lo que se ve de una pista puesta sobre el mar: tablero, pianos, muros, pilares, gradas con público, carteles y salida.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { addStart } from "./circuitScene";
import { addCrowd } from "./folk";
import { canvasTexture, heightAt, instances, lambert, randomFrom, weathered, type Item } from "./landscape";
import { DECK, HALF } from "./tracks";
import { along, angleTo, type World } from "./world";

const ASPHALT = 6; // m del centro a la raya blanca
const CHUNK = 60; // puntos por malla: Three.js descarta las que no se ven
const [WALL, THICK] = [1.05, 1.3]; // m de alto del muro y de canto del tablero
const SEABED = -6;
const TIGHT = 1 / 170; // 1/m: desde esta curva hay pianos
const [STAND_LONG, ROWS, ROW_DEEP, ROW_HIGH] = [60, 9, 1, 0.62];
const SHIRTS = [0xc0392b, 0xf2f0ea, 0x1f8a4c, 0xf1c40f, 0x2980b9, 0x2c3e50, 0xe67e22, 0xc8202b];

type Side = [side: number, up: number];
type Lap = { x: number; y: number; z: number; heading: number; bend: number }[];

function lapPoints(world: World): Lap {
  const { path, marks } = world.circuit!;
  const count = path.at.findIndex((at) => at >= marks[0] - 0.01);
  return Array.from({ length: count }, (_, i) => {
    // Rumbo entre el punto de antes y el de después: así las tiras no se quiebran.
    const [a, b] = [(i + count - 1) % count, i + 1];
    const heading = Math.atan2(path.y[b] - path.y[a], path.x[b] - path.x[a]);
    const [before, after] = [along(world, path, path.at[i] + (i < 3 ? marks[0] : 0) - 12).heading, along(world, path, path.at[i] + 12).heading];
    return { x: path.x[i], y: path.y[i], z: path.z![i], heading, bend: angleTo(before, after) / 24 };
  });
}
const spot = (p: Lap[number], side: number, up: number, ahead = 0) =>
  new THREE.Vector3(p.x - Math.sin(p.heading) * side + Math.cos(p.heading) * ahead, p.z + up, -(p.y + Math.cos(p.heading) * side + Math.sin(p.heading) * ahead));

/** Tiras a lo largo de la vuelta donde `has` lo pide; `long`: metros que mide la textura. */
function ribbon(parent: THREE.Object3D, lap: Lap, profile: Side[], material: THREE.Material, long: number, has: (i: number) => boolean = () => true) {
  for (let from = 0; from < lap.length; from += CHUNK) {
    const [position, uv, index]: [number[], number[], number[]] = [[], [], []];
    const to = Math.min(lap.length, from + CHUNK);
    for (let i = from; i <= to; i++) {
      const p = lap[i % lap.length];
      profile.forEach(([side, up], c) => {
        position.push(...spot(p, side, up).toArray());
        uv.push(c / (profile.length - 1), (i * 5) / long);
      });
      if (i === to || !has(i)) continue;
      const row = (i - from) * profile.length;
      for (let c = 0; c < profile.length - 1; c++) {
        const [a, b] = [row + c, row + c + profile.length];
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    if (!index.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
}

/** Grava fina, grietas selladas y manchas: lo que tiene cualquier pista usada. */
function worn(g: CanvasRenderingContext2D, random: () => number, w: number, h: number) {
  for (let i = 0; i < (w * h) / 26; i++) {
    g.fillStyle = random() > 0.5 ? "rgba(255,250,240,.05)" : "rgba(0,0,0,.13)";
    g.fillRect(random() * w, random() * h, 1 + random() * 2, 1 + random() * 3);
  }
  for (let k = 0; k < 7; k++) {
    let [x, y] = [random() * w, random() * h * 0.8];
    g.strokeStyle = "rgba(12,11,11,.6)";
    g.lineWidth = 1.5 + random() * 2;
    g.beginPath(); g.moveTo(x, y);
    for (let i = 0; i < 14; i++) { x += (random() - 0.5) * 26; y += 6 + random() * 16; g.lineTo(x, y); }
    g.stroke();
  }
}
function asphaltTexture() {
  const random = randomFrom(77);
  return canvasTexture(1024, 2048, (g) => {
    g.fillStyle = "#59564f";
    g.fillRect(0, 0, 1024, 2048);
    // Dos paños de asfalto de distinta edad.
    g.fillStyle = "rgba(20,20,24,.16)"; g.fillRect(0, 0, 512, 2048);
    g.fillStyle = "rgba(12,12,14,.35)"; g.fillRect(510, 0, 4, 2048);
    worn(g, random, 1024, 2048);
    const rubber = (x: number, w: number, dark: number, top = 0, long = 2048) => {
      const stain = g.createLinearGradient(x - w, 0, x + w, 0);
      stain.addColorStop(0, "rgba(10,10,12,0)");
      stain.addColorStop(0.5, `rgba(10,10,12,${dark})`);
      stain.addColorStop(1, "rgba(10,10,12,0)");
      g.fillStyle = stain;
      g.fillRect(x - w, top, w * 2, long);
    };
    for (const [x, w, dark] of [[400, 130, 0.4], [624, 130, 0.4], [512, 300, 0.2]]) rubber(x, w, dark); // la trazada
    for (let k = 0; k < 9; k++) { const [x, top, long] = [250 + random() * 450, random() * 1700, 160 + random() * 340]; rubber(x, 11, 0.55, top, long); rubber(x + 135, 11, 0.5, top, long); } // frenazos
    for (const x of [8, 1000]) for (let y = 0; y < 2048; y += 8) { g.fillStyle = `rgba(236,232,222,${0.62 + random() * 0.36})`; g.fillRect(x, y, 16, 8); } // raya gastada
  }, true);
}
/** Escapatoria: asfalto con polvo y una banda de color despintada junto a la pista. */
const apronTexture = (colour: string) => canvasTexture(128, 1024, (g) => {
  const random = randomFrom(41);
  g.fillStyle = "#6b6863";
  g.fillRect(0, 0, 128, 1024);
  g.globalAlpha = 0.72;
  g.fillStyle = colour;
  g.fillRect(6, 0, 44, 1024);
  g.globalAlpha = 1;
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(92,88,82,${random() * 0.55})`; g.fillRect(random() * 56, random() * 1024, 1 + random() * 5, 2 + random() * 16); }
  const dust = g.createLinearGradient(60, 0, 128, 0);
  dust.addColorStop(0, "rgba(168,148,118,0)");
  dust.addColorStop(1, "rgba(168,148,118,.7)");
  g.fillStyle = dust;
  g.fillRect(60, 0, 68, 1024);
  worn(g, random, 128, 1024);
}, true);
/** Franjas de dos colores a lo largo. */
const stripes = (a: string, b: string) => canvasTexture(16, 128, (g) => {
  g.fillStyle = a;
  g.fillRect(0, 0, 16, 64);
  g.fillStyle = b;
  g.fillRect(0, 64, 16, 64);
}, true);
const SPONSORS: [name: string, ground: string, ink: string][] = [
  ["MEYMEY RACING", "#e8323f", "#ffffff"], ["LA GUAIRA", "#1499c4", "#ffffff"], ["MANGO JUICE", "#ffb629", "#6b3410"],
  ["LOVE THE SEA", "#22b8a7", "#ffffff"], ["MACAW AIR", "#3d6fe0", "#ffe25a"], ["SNOW CONES", "#ff7fb5", "#ffffff"],
];
const [PANEL, PANELS] = [8, 8]; // m por panel y paneles antes de repetir
/** Muro de hormigón con lonas de anunciantes inventados; `side`: para que se lean desde la pista. */
const wallTexture = (side: 1 | -1) => canvasTexture(128, 4096, (g) => {
  const random = randomFrom(5);
  g.fillStyle = "#a9a59b";
  g.fillRect(0, 0, 128, 4096);
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = `rgba(58,52,44,${random() * 0.13})`;
    g.fillRect(random() * 128, random() * 4096, 3 + random() * 40, 2 + random() * 5);
  }
  const long = 4096 / PANELS;
  for (let n = 0; n < PANELS; n++) {
    if (n % 4 === 3) continue; // hormigón a la vista
    const [name, ground, ink] = SPONSORS[(n - Math.floor(n / 4)) % SPONSORS.length];
    g.fillStyle = ground;
    g.fillRect(22, n * long + 6, 96, long - 12);
    g.save();
    // El alto del muro va en la x del dibujo, así que el texto se escribe tumbado.
    g.transform(0, -side, -1, 0, 70, (n + 0.5) * long);
    g.fillStyle = ink;
    g.font = "italic 800 62px Arial";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(name, 0, 0, long - 50);
    g.restore();
  }
  // Mugre que sube del suelo, chorreras y roces de goma.
  const dirt = g.createLinearGradient(0, 0, 60, 0);
  dirt.addColorStop(0, "rgba(28,24,20,.75)");
  dirt.addColorStop(1, "rgba(28,24,20,0)");
  g.fillStyle = dirt;
  g.fillRect(0, 0, 60, 4096);
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(14,13,13,${0.15 + random() * 0.4})`; g.fillRect(20 + random() * 55, random() * 4096, 2 + random() * 4, 40 + random() * 190); }
  g.fillStyle = "rgba(20,20,20,.7)";
  for (let y = 0; y < 4096; y += long / 2) g.fillRect(0, y, 128, 5);
}, true);
/** Malla que para los restos: cables, rombos y un poste por tramo. */
const fenceTexture = () => canvasTexture(512, 512, (g) => {
  g.strokeStyle = "rgba(74,78,82,.75)";
  g.lineWidth = 2;
  for (let i = -512; i < 1024; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 512, 512); g.moveTo(i + 512, 0); g.lineTo(i, 512); g.stroke(); }
  g.fillStyle = "rgba(52,55,58,.95)";
  for (let x = 40; x < 512; x += 112) g.fillRect(x, 0, 7, 512);
  g.fillStyle = "#3d4144";
  g.fillRect(0, 0, 512, 22);
}, true);
const FENCE = 2.7; // m de malla sobre el muro

/** Báculo de luz: el brazo va hacia +z. */
const lampPost = () => mergeGeometries([
  new THREE.CylinderGeometry(0.07, 0.13, 11, 8).translate(0, 5.5, 0),
  new THREE.BoxGeometry(0.09, 0.09, 2.6).translate(0, 10.95, 1.3),
  new THREE.BoxGeometry(0.34, 0.12, 0.8).translate(0, 10.9, 2.7),
]);
const boatGeometry = () => {
  const deck = new THREE.Shape([[-4, -1.2], [2, -1.3], [5, 0], [2, 1.3], [-4, 1.2]].map(([x, y]) => new THREE.Vector2(x, y)));
  return mergeGeometries([
    new THREE.ExtrudeGeometry(deck, { depth: 1.1, bevelEnabled: true, bevelSize: 0.18, bevelThickness: 0.2, bevelSegments: 2 }).rotateX(-Math.PI / 2),
    new THREE.BoxGeometry(2.6, 1.3, 1.7).translate(-0.8, 1.9, 0).toNonIndexed(),
    new THREE.BoxGeometry(3.4, 0.12, 2).translate(-0.8, 2.65, 0).toNonIndexed(),
    new THREE.CylinderGeometry(0.04, 0.05, 4, 6).translate(-1.6, 4, 0).toNonIndexed(),
  ]);
};
/** Lanchas ancladas alrededor de la pista: el mar deja de estar vacío. */
function addBoats(parent: THREE.Object3D, world: World, lap: Lap, random: () => number) {
  const boats: Item[] = [];
  for (let tries = 0; boats.length < 46 && tries < 500; tries++) {
    const p = lap[Math.floor(random() * lap.length)];
    const at = spot(p, (random() > 0.5 ? 1 : -1) * (28 + random() ** 2 * 260), 0);
    if (heightAt(world.data, at.x, -at.z) > -0.5 || lap.some((q) => Math.hypot(q.x - at.x, q.y + at.z) < 20)) continue;
    const size = 0.8 + random() * 0.9;
    boats.push({ at: { x: at.x, y: -0.45, z: at.z }, turn: random() * 6.28, scale: [size, size, size], colour: [0xf4f2ea, 0xe9e4d6, 0x2b5d83, 0xb9452f, 0xf4f2ea][Math.floor(random() * 5)] });
  }
  instances(parent, boatGeometry(), lambert(0xffffff), boats, { shadow: false });
}

function addStand(parent: THREE.Object3D, at: Lap[number], side: 1 | -1, people: Item[], random: () => number) {
  const stand = new THREE.Group();
  const near = HALF + 2.2; // del centro de la pista a la primera fila
  const deep = ROWS * ROW_DEEP;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  // En el grupo, x va con la pista y z se aleja de ella.
  const steps = Array.from({ length: ROWS }, (_, r) => box(STAND_LONG, 0.4, ROW_DEEP, 0, 1 + r * ROW_HIGH, r * ROW_DEEP));
  const posts = [-1, -0.5, 0, 0.5, 1].flatMap((t) => [
    box(0.35, 12, 0.35, t * (STAND_LONG / 2 - 1), 4.5, deep), box(0.7, 12, 0.7, t * (STAND_LONG / 2 - 1), -5, 1), box(0.7, 12, 0.7, t * (STAND_LONG / 2 - 1), -5, deep - 1),
  ]);
  const concrete = new THREE.Mesh(mergeGeometries([...steps, ...posts, box(STAND_LONG, 0.5, deep + 1, 0, 0.6, deep / 2 - 0.5)]), weathered(lambert(0x9c978b), 0.7));
  const roof = new THREE.Mesh(mergeGeometries([
    box(STAND_LONG + 2, 0.12, deep + 1.5, 0, 0.3, 0),
    ...Array.from({ length: 13 }, (_, k) => box(0.16, 0.4, deep + 1.3, (k / 12 - 0.5) * STAND_LONG, 0, 0)), // cerchas
    ...[-0.5, -0.17, 0.17, 0.5].map((t) => box(STAND_LONG + 2, 0.18, 0.14, 0, 0.02, t * (deep + 1.2))),
    box(STAND_LONG + 2, 0.7, 0.1, 0, 0.1, -deep / 2 - 0.75),
  ]).rotateX(0.07).translate(0, 10.4, deep / 2 - 0.4), weathered(lambert(0x6f757a), 0.6));
  concrete.castShadow = roof.castShadow = concrete.receiveShadow = true;
  stand.add(concrete, roof);
  stand.position.copy(spot(at, side * near, 0));
  stand.rotation.y = at.heading + (side > 0 ? Math.PI : 0);
  parent.add(stand);
  for (let r = 0; r < ROWS; r++) for (let x = -STAND_LONG / 2 + 0.6; x < STAND_LONG / 2; x += 0.72) {
    if (random() < 0.16) continue; // asientos vacíos
    people.push({ at: spot(at, side * (near + r * ROW_DEEP), 1.2 + r * ROW_HIGH, x), turn: at.heading - side * Math.PI / 2, colour: SHIRTS[Math.floor(random() * SHIRTS.length)], scale: [1, 0.9 + random() * 0.25, 1] });
  }
}

/** Puntos donde empieza cada frenada: curva cerrada después de una recta. */
function brakings(lap: Lap) {
  const tight = (i: number) => Math.abs(lap[(i + lap.length) % lap.length].bend) > 1 / 90;
  return lap.flatMap((_, i) => (tight(i) && !Array.from({ length: 36 }, (__, k) => tight(i - 1 - k)).some(Boolean) ? [i] : []));
}

export function buildTrack(world: World) {
  const { track, circuit } = world;
  if (!track || !circuit) return null;
  const group = new THREE.Group();
  const lap = lapPoints(world);
  const random = randomFrom(31);
  // Los pianos se alargan 3 puntos a cada lado de la curva.
  const bends = lap.map((_, i) => [-3, -2, -1, 0, 1, 2, 3].some((k) => Math.abs(lap[(i + k + lap.length) % lap.length].bend) > TIGHT));
  const road = weathered(new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.82 }), 0.35, "asfalto");
  const kerb = weathered(new THREE.MeshLambertMaterial({ map: stripes(track.colours[0], "#dedad0") }), 0.8);
  const apron = weathered(new THREE.MeshLambertMaterial({ map: apronTexture(track.colours[1]) }), 0.6, "asfalto");
  const flipped = weathered(new THREE.MeshLambertMaterial({ map: apron.map!.clone() }), 0.6, "asfalto"); // del otro lado la banda también va junto a la pista
  flipped.map!.repeat.x = -1;
  const wall = { [1]: weathered(new THREE.MeshLambertMaterial({ map: wallTexture(1), side: THREE.DoubleSide }), 0.35), [-1]: weathered(new THREE.MeshLambertMaterial({ map: wallTexture(-1), side: THREE.DoubleSide }), 0.35) };
  const fence = new THREE.MeshLambertMaterial({ map: fenceTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const under = weathered(lambert(0x8b877d, THREE.DoubleSide), 0.7);
  // Seis gradas en los tramos rectos más cercanos a la salida, sin pisar otra parte de la vuelta.
  const near = (from: number, by: number) => lap[(from + by + lap.length) % lap.length];
  const straight = Array.from({ length: 30 }, (_, k) => 8 + Math.ceil(k / 2) * (k % 2 ? 14 : -14)).filter((at) => (
    Array.from({ length: 15 }, (_, k) => near(at, k - 7).bend).every((bend) => Math.abs(bend) < 0.003)
    && lap.every((p, i) => { const steps = Math.abs(i - ((at + lap.length) % lap.length)); return Math.min(steps, lap.length - steps) < 16 || Math.hypot(p.x - near(at, 0).x, p.y - near(at, 0).y) > 50; })
  )).slice(0, 3);
  /** Sin malla ni postes delante del público. */
  const fenced = lap.map((_, i) => !straight.some((at) => { const steps = Math.abs(i - ((at + lap.length) % lap.length)); return Math.min(steps, lap.length - steps) <= STAND_LONG / 10; }));
  // De izquierda a derecha, para que la cara quede hacia arriba.
  ribbon(group, lap, [[ASPHALT, 0], [-ASPHALT, 0]], road, 24);
  for (const side of [1, -1] as const) {
    const across = (profile: Side[]) => profile.map(([out, up]): Side => [side * out, up]).sort((a, b) => b[0] - a[0]);
    ribbon(group, lap, across([[ASPHALT, 0], [ASPHALT + 0.6, 0.05], [HALF, 0.02]]), kerb, 3, (i) => bends[i]);
    ribbon(group, lap, across([[ASPHALT, 0], [HALF, 0]]), side > 0 ? flipped : apron, 20, (i) => !bends[i]);
    ribbon(group, lap, [[side * HALF, 0], [side * HALF, WALL]], wall[side], PANEL * PANELS);
    ribbon(group, lap, [[side * (HALF + 0.15), WALL], [side * (HALF + 0.15), WALL + FENCE], [side * (HALF - 0.45), WALL + FENCE + 0.6]], fence, 5, (i) => fenced[i]);
    ribbon(group, lap, [[side * HALF, WALL], [side * (HALF + 0.3), WALL], [side * (HALF + 0.3), -THICK]], under, 16);
  }
  ribbon(group, lap, [[HALF + 0.3, -THICK], [-HALF - 0.3, -THICK]], under, 16);

  const pillars = lap.flatMap((p, i) => (i % 8 ? [] : [4.5, -4.5].map((side): Item => ({ at: spot(p, side, 0) }))));
  const tall = DECK - SEABED - THICK;
  instances(group, new THREE.CylinderGeometry(0.65, 0.8, tall, 12).translate(0, -THICK - tall / 2, 0), under, pillars);

  const posts = lap.flatMap((p, i): Item[] => (i % 8 || !fenced[i] ? [] : [{ at: spot(p, (i % 16 ? 1 : -1) * (HALF + 0.75), -0.6), turn: p.heading + (i % 16 ? 0 : Math.PI) }]));
  instances(group, lampPost(), lambert(0x4a4e52), posts, { shadow: false });
  addBoats(group, world, lap, randomFrom(67));

  const people: Item[] = [];
  for (const place of straight) for (const side of [1, -1] as const) addStand(group, near(place, 0), side, people, random);
  const crowd = addCrowd(group, people.map(({ at, turn = 0 }) => ({ at: new THREE.Vector3(at.x, at.y, at.z), turn })), random);
  // Carteles de 150, 100 y 50 m antes de cada frenada, a los dos lados.
  const boards = [150, 100, 50].map((metres) => ({ metres, face: new THREE.MeshBasicMaterial({ map: canvasTexture(256, 128, (g) => {
    g.fillStyle = "#f3f1ea"; g.fillRect(0, 0, 256, 128);
    g.fillStyle = "#14161b"; g.font = "800 112px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(metres), 128, 70);
  }) }) }));
  const pole = lambert(0x2a2d33);
  for (const start of brakings(lap)) for (const { metres, face } of boards) for (const side of [1, -1]) {
    const p = lap[(start - metres / 5 + lap.length) % lap.length];
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.1), face);
    board.position.copy(spot(p, side * (HALF - 0.7), 2.7));
    board.rotation.y = p.heading - Math.PI / 2;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), pole);
    post.position.copy(spot(p, side * (HALF - 0.1), 1.5, 0.12));
    group.add(board, post);
  }
  addStart(group, world, track.title.toUpperCase(), HALF + 0.2);
  return {
    group,
    move: crowd.move,
    dispose() {
      crowd.dispose();
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as (THREE.Material & { map?: THREE.Texture | null })[]) { m.map?.dispose(); m.dispose(); }
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
    },
  };
}
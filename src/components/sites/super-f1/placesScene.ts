// Dibujo de los lugares de las misiones: el pueblo, los puestos, quienes atienden y lo que se come.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { snacking, type Act, type Game } from "./game";
import { canvasTexture, heightAt, instances, lambert, randomFrom } from "./landscape";
import { addLecuna } from "./hotel";
import type { CharacterId } from "./roster";
import { buildToon, PALM, type Person } from "./toon";
import { COTTAGES, COUNTER, HOTDOGS, STRAWBERRIES } from "./places";
import { groundAt, hitsHouse, type World } from "./world";

const NEAR = 260; // m: más lejos no se ve a quien atiende
export const VENDORS: CharacterId[] = ["honguito", "toby"];
const timber = () => canvasTexture(512, 256, (g) => {
  const random = randomFrom(6);
  g.fillStyle = "#efe8d8";
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 1200; i++) { g.fillStyle = `rgba(90,70,45,${random() * 0.07})`; g.fillRect(random() * 512, random() * 256, 4 + random() * 22, 2 + random() * 8); }
  g.fillStyle = "#8b8478"; g.fillRect(0, 226, 512, 30); // zócalo de piedra
  g.strokeStyle = "#2f2118";
  g.lineWidth = 11;
  const line = (...p: number[]) => { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[2], p[3]); g.stroke(); };
  for (const y of [5, 118, 222]) line(0, y, 512, y);
  for (const x of [5, 128, 256, 384, 507]) line(x, 0, x, 226);
  line(10, 112, 120, 12); line(502, 112, 392, 12); line(10, 218, 60, 124); line(502, 218, 452, 124);
  for (const [x, y] of [[164, 34], [292, 34], [164, 142], [420, 142], [40, 142]]) {
    g.fillStyle = "#4b2f1c"; g.fillRect(x - 6, y - 6, 68, 66);
    g.fillStyle = "#27333b"; g.fillRect(x, y, 56, 54);
    g.fillStyle = "#e9e4d6"; g.fillRect(x + 26, y, 4, 54); g.fillRect(x, y + 25, 56, 4);
    for (let i = 0; i < 26; i++) { g.fillStyle = ["#c9262c", "#e2577a", "#3f7a36", "#4f8f43"][i % 4]; g.fillRect(x - 6 + random() * 64, y + 56 + random() * 9, 6, 6); }
  }
  g.fillStyle = "#4b2f1c"; g.fillRect(292, 134, 62, 92);
});

/** Pino de ramas caídas: pisos de puntas desiguales, claras por fuera y oscuras junto al tronco. */
function pineGeometry() {
  const random = randomFrom(12);
  const [FLOORS, TIPS] = [9, 11];
  const [position, colour]: [number[], number[]] = [[], []];
  for (let n = 0; n < FLOORS; n++) {
    const reach = 2.35 * (1 - n / FLOORS) ** 0.85 + 0.12;
    const high = 1.5 + n * 0.92;
    const tips = Array.from({ length: TIPS * 2 }, (_, k) => {
      const angle = ((k + n * 0.7) / (TIPS * 2)) * Math.PI * 2;
      const out = reach * (k % 2 ? 0.52 : 0.84 + random() * 0.3);
      return [Math.cos(angle) * out, high - (k % 2 ? 0.05 : 0.38 + random() * 0.22), Math.sin(angle) * out, k % 2 ? 0.62 : 1.25];
    });
    tips.forEach((a, k) => {
      const b = tips[(k + 1) % tips.length];
      position.push(0, high + 1.25, 0, b[0], b[1], b[2], a[0], a[1], a[2]);
      for (const shade of [0.5, b[3], a[3]]) colour.push(shade, shade, shade);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colour, 3));
  geometry.computeVertexNormals();
  return geometry;
}
function addVillage(scene: THREE.Scene, world: World) {
  const { data } = world;
  const items = COTTAGES.map(({ x, y }, n) => ({ at: { x, y: Math.max(...[-5, 5].flatMap((a) => [-4, 4].map((b) => heightAt(data, x + a, y + b)))), z: -y }, turn: y > -5148 ? 0 : Math.PI, colour: [0xffffff, 0xf6efdf, 0xfaf3ea][n % 3] }));
  const [long, tall, deep, rise] = [11, 5.6, 9, 4.6];
  const gable = new THREE.BufferGeometry();
  gable.setAttribute("position", new THREE.Float32BufferAttribute([1, -1].flatMap((s) => [s * long / 2, tall, s * deep / 2, s * long / 2, tall, -s * deep / 2, s * long / 2, tall + rise, 0]), 3));
  gable.setAttribute("uv", new THREE.Float32BufferAttribute([0.02, 0.12, 0.98, 0.12, 0.5, 0.9, 0.02, 0.12, 0.98, 0.12, 0.5, 0.9], 2));
  gable.computeVertexNormals();
  instances(scene, mergeGeometries([new THREE.BoxGeometry(long, tall, deep).translate(0, tall / 2, 0).toNonIndexed(), gable]), new THREE.MeshLambertMaterial({ map: timber() }), items);
  instances(scene, new THREE.BoxGeometry(long, 4, deep).translate(0, -2, 0), lambert(0x7d776c), items);
  const pitch = Math.atan2(rise, deep / 2);
  const slab = Math.hypot(rise, deep / 2) + 1.1;
  const roof = mergeGeometries([1, -1].map((s) => new THREE.BoxGeometry(long + 1.6, 0.22, slab).rotateX(s * pitch).translate(0, tall + rise / 2 - 0.25, s * (deep / 4 + 0.25))));
  instances(scene, roof, lambert(0x7a3a26), items);
  instances(scene, new THREE.BoxGeometry(0.9, 3, 0.9).translate(3, tall + rise - 0.6, 1.4), lambert(0x8d8170), items);

  // Pinos en la ladera, lejos de casas y de la calle.
  const random = randomFrom(31);
  const pines = Array.from({ length: 420 }, () => {
    const [x, y] = [1440 + random() * 420, -5290 + random() * 330];
    const clear = !hitsHouse(world, x, y, 9999, 4) && [-5.5, 0, 5.5].every((a) => [-5.5, 0, 5.5].every((c) => groundAt(world, x + a, y + c, 9999, 0)?.surface === "tierra")) && Math.hypot(x - 1528, y + 5104) > 24;
    const size = 0.8 + random() * 0.9;
    return clear ? [{ at: { x, y: heightAt(data, x, y) - 0.3, z: -y }, scale: [size, size * (0.9 + random() * 0.4), size] as [number, number, number], turn: random() * 6, colour: [0x2f5230, 0x38603a, 0x27482c][Math.floor(random() * 3)] }] : [];
  }).flat();
  instances(scene, pineGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), pines, { far: 1400 });
  instances(scene, new THREE.CylinderGeometry(0.16, 0.26, 2.4, 7).translate(0, 1.2, 0), lambert(0x4d3826), pines.map(({ at, scale, turn }) => ({ at, scale, turn })), { far: 900 });
}

function bowl() {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.06, 18, 1), lambert(0xf4f1ea)));
  const cream = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 8).scale(1, 0.5, 1), lambert(0xfffaf0));
  cream.position.y = 0.03;
  group.add(cream);
  const red = new THREE.MeshPhongMaterial({ color: 0xc8161d, shininess: 70, specular: 0x884444 });
  for (let n = 0; n < 6; n++) {
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.02, 9, 7).scale(1, 1.25, 1), red);
    fruit.position.set(Math.cos(n * 1.05) * 0.03, 0.055, Math.sin(n * 1.05) * 0.03);
    group.add(fruit);
  }
  return group;
}
function hotdog() {
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, colour: number, y: number) => {
    const mesh = new THREE.Mesh(geometry.rotateX(Math.PI / 2), lambert(colour));
    mesh.position.y = y;
    group.add(mesh);
  };
  for (const side of [-1, 1]) add(new THREE.CapsuleGeometry(0.02, 0.13, 5, 12).translate(side * 0.017, 0, 0), 0xd9a45c, 0);
  add(new THREE.CapsuleGeometry(0.0145, 0.16, 5, 12), 0x9c3d24, 0.016);
  add(new THREE.CapsuleGeometry(0.004, 0.13, 3, 6), 0xf0c020, 0.032);
  return group;
}

function addStall(scene: THREE.Scene, world: World, [x, y]: [number, number], title: string, stripes: [string, string]) {
  const stall = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, px: number, py: number, pz: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(px, py, pz);
    mesh.castShadow = mesh.receiveShadow = true;
    stall.add(mesh);
    return mesh;
  };
  const wood = lambert(0x7b5636);
  add(new THREE.BoxGeometry(3.2, 1, 0.9), wood, 0, 0.5, 0);
  add(new THREE.BoxGeometry(3.4, 0.07, 1.1), lambert(0xa9794c), 0, 1.03, 0);
  for (const px of [-1.6, 1.6]) for (const pz of [-0.6, 0.6]) add(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 8), wood, px, 1.25, pz);
  const cloth = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, map: canvasTexture(256, 32, (g) => { for (let n = 0; n < 8; n++) { g.fillStyle = stripes[n % 2]; g.fillRect(n * 32, 0, 32, 32); } }) });
  add(new THREE.PlaneGeometry(3.8, 1.9), cloth, 0, 2.55, 0).rotation.x = -Math.PI / 2 + 0.22;
  add(new THREE.PlaneGeometry(2.6, 0.5), new THREE.MeshLambertMaterial({ map: canvasTexture(512, 98, (g) => { g.fillStyle = "#2f2118"; g.fillRect(0, 0, 512, 98); g.fillStyle = "#f7ecd2"; g.font = "600 58px Georgia"; g.textAlign = "center"; g.fillText(title, 256, 68, 490); }) }), 0, 0.55, 0.46);
  for (let n = 0; n < 5; n++) {
    const berries = title === "Strawberries & cream";
    const food = berries ? bowl() : hotdog();
    food.position.set(-1.2 + n * 0.6, berries ? 1.1 : 1.09, 0.2);
    stall.add(food);
  }
  const north = y + COUNTER;
  stall.position.set(x, groundAt(world, x, north, 9999, 0)?.z ?? 0, -north);
  scene.add(stall);
}

export function addPlaces(scene: THREE.Scene, world: World) {
  addVillage(scene, world);
  addLecuna(scene, world);
  addStall(scene, world, STRAWBERRIES, "Strawberries & cream", ["#c8202a", "#fbf6ec"]);
  addStall(scene, world, HOTDOGS, "Hot dogs", ["#e0a526", "#fbf6ec"]);

  const vendors = [STRAWBERRIES, HOTDOGS].map(([x, y], n) => {
    const vendor = buildToon(VENDORS[n]);
    vendor.figure.position.set(x, groundAt(world, x, y + COUNTER + 0.95, heightAt(world.data, x, y + COUNTER + 0.95) + 1, 2)?.z ?? 0, -(y + COUNTER + 0.95));
    vendor.figure.rotation.y = -Math.PI / 2;
    scene.add(vendor.figure);
    return vendor;
  });
  const food: Partial<Record<Act, THREE.Group[]>> = { fresas: Array.from({ length: 10 }, bowl), hotdog: Array.from({ length: 10 }, hotdog) }; // uno para cada personaje
  for (const plate of Object.values(food).flat()) { plate.visible = false; scene.add(plate); }
  const hand = new THREE.Vector3();

  return (game: Game, people: Person[], clock: number) => {
    const close = ([x, y]: [number, number]) => Math.hypot(game.me.x - x, game.me.y - y) < NEAR;
    vendors.forEach(({ figure, right }, n) => {
      const driving = game.friends.some((f) => f.who === VENDORS[n]) && !snacking(game); // si acompaña, atiende solo durante la merienda
      figure.visible = close(STRAWBERRIES) && !driving && ![game.who, game.pal].includes(VENDORS[n]);
      right.shoulder.rotation.z = 2.4 + Math.sin(clock * 5 + n) * 0.3; // saluda desde el mostrador
    });    for (const [act, plates] of Object.entries(food)) {
      const eating = game.ceremony > 0 && game.act === act;
      plates.forEach((plate, n) => {
        plate.visible = eating && n < people.length;
        if (!plate.visible) return;
        const bite = 0.5 + 0.5 * Math.sin(clock * 2.6 + n * 1.4); // 1: en la boca
        const { right, left, figure } = people[n];
        right.shoulder.rotation.set(-0.12 - 0.12 * bite, 0, 0.55 + 0.5 * bite);
        right.elbow.rotation.z = 1.5 + 0.65 * bite;
        left.shoulder.rotation.z = 0.35;
        left.elbow.rotation.z = 1.2;
        figure.updateMatrixWorld(true);
        const holder = act === "fresas" ? left : right; // el tazón se sostiene; el hotdog va a la boca
        holder.elbow.localToWorld(hand.set(PALM[0] + 0.05, PALM[1], PALM[2]));
        plate.position.copy(hand);
        plate.rotation.y = figure.rotation.y + Math.PI / 2;
      });
    }
  };
}

// La avenida Lecuna y el Hotel El Arroyo, donde acaba el día. Las fachadas de los vecinos son inventadas.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildArroyo } from "./arroyo";
import { canvasTexture, drape, drapedMesh, heightAt, lambert, weathered } from "./landscape";
import { HOTEL, LECUNA, onLecuna } from "./places";
import type { World } from "./world";

const [FLOORS, FLOOR, LOBBY, BAYS] = [4, 3.2, 4.2, 5];
const TALL = LOBBY + FLOORS * FLOOR + 0.5;
const PX = 48; // píxeles por metro de fachada
const PAINT = [0xffffff, 0xe6c8b0, 0xcfd8d2, 0xf2e2b8, 0xd8d3cc, 0xe3b9a0];
const HEIGHTS = [1, 0.82, 1.2, 0.95, 1.3, 0.88, 1.12];

/** Fachada; con `lit`, solo la luz que sale de dentro. */
const facade = (wide: number, lobby: boolean, lit: boolean) => canvasTexture(Math.round(wide * PX), Math.round(TALL * PX), (g) => {
  const box = (x: number, up: number, w: number, h: number, colour: string) => { g.fillStyle = colour; g.fillRect(x * PX, (TALL - up - h) * PX, w * PX, h * PX); };
  box(0, 0, wide, TALL, lit ? "#000" : "#d9c7a6");
  if (!lit) for (let n = 0; n <= FLOORS; n++) box(0, LOBBY + n * FLOOR - 0.12, wide, 0.24, "#f1e8d6");
  const bays = lobby ? BAYS : 3;
  const bay = wide / bays;
  for (let n = 0; n < FLOORS; n++) for (let b = 0; b < bays; b++) {
    const [x, up] = [(b + 0.5) * bay - 0.9, LOBBY + n * FLOOR + 0.25];
    const on = (n * 3 + b * 2) % 5 < 2;
    if (lit) { if (on) box(x, up, 1.8, 2.2, "#c98a3a"); continue; }
    box(x - 0.12, up - 0.1, 2.04, 2.42, "#f4eddf");
    box(x, up, 1.8, 2.2, on ? "#e8b567" : "#2b3a45");
    box(x + 0.87, up, 0.06, 2.2, "#54483c");
    box(x, up, 0.35, 2.2, on ? "#f0d3a0" : "#8f9a9c"); // cortina
  }
  if (!lobby) return;
  box(0, 0, wide, LOBBY - 0.4, lit ? "#000" : "#6b4a35");
  for (let b = 0; b < BAYS; b++) {
    box((b + 0.5) * bay - 1.6, 0.25, 3.2, 3.1, lit ? "#b97c33" : "#efc27a");
    if (!lit) for (const at of [-1.6, -0.03, 1.54]) box((b + 0.5) * bay + at, 0.25, 0.06, 3.1, "#2c2622");
  }
  box(wide / 2 - 1.1, 0, 2.2, 2.7, lit ? "#e0a04a" : "#ffe0a6");
  if (!lit) for (const at of [-1.1, -0.04, 1.02]) box(wide / 2 + at, 0, 0.08, 2.7, "#1f1a17");
});

const sign = (text: string, width: number, height: number, back: string, ink: string) => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: canvasTexture(width, height, (g) => {
  g.fillStyle = back; g.fillRect(0, 0, width, height);
  g.fillStyle = ink; g.font = `700 ${height * 0.62}px Arial`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, width / 2, height * 0.54, width * 0.9);
}) });

export function addLecuna(scene: THREE.Scene, { data }: World) {
  const { x, y, long, deep, turn } = HOTEL;
  const place = new THREE.Object3D();
  const neighbours = LECUNA.slice(1); // el primero es el hotel
  /** La misma pieza en todos los vecinos, cada uno con su altura y su color. */
  const row = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], painted = false) => {
    const mesh = new THREE.InstancedMesh(geometry, material, neighbours.length);
    neighbours.forEach(({ along, out, across }, n) => {
      const [px, py] = onLecuna(along, out);
      place.position.set(px, heightAt(data, px, py), -py);
      place.rotation.y = turn + across * Math.PI;
      place.scale.y = HEIGHTS[n % HEIGHTS.length];
      place.updateMatrix();
      mesh.setMatrixAt(n, place.matrix);
      if (painted) mesh.setColorAt(n, new THREE.Color(PAINT[n % PAINT.length]));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  for (const out of [9.1, 23.7]) { // aceras
    const pavement: number[] = [];
    drape((px, py) => heightAt(data, px, py), pavement, Array.from({ length: 36 }, (_, n) => onLecuna(-80 + n * 4, out)), 6, 0.05);
    drapedMesh(scene, pavement, 0xa9a59b);
  }
  const hotel = buildArroyo();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, px: number, py: number, pz: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(px, py, pz);
    mesh.castShadow = mesh.receiveShadow = true;
    hotel.add(mesh);
    return mesh;
  };
  const wall = (wide: number, lobby: boolean) => weathered(new THREE.MeshLambertMaterial({ map: facade(wide, lobby, false), emissive: 0xffffff, emissiveMap: facade(wide, lobby, true) }), 0.5);
  const [front, side, plain] = [wall(long, true), wall(deep, false), lambert(0xbfae90)];
  row(new THREE.BoxGeometry(long, TALL, deep).translate(0, TALL / 2, 0), [side, side, plain, plain, front, side], true);
  row(new THREE.BoxGeometry(long, 3, deep).translate(0, -1.5, 0), plain); // cimiento, por si el suelo baja
  row(new THREE.BoxGeometry(long + 0.6, 0.5, deep + 0.6).translate(0, TALL, 0), lambert(0xf1e8d6));
  // Balcones de verdad, para que den sombra.
  const slabs: THREE.BufferGeometry[] = [];
  const bars: THREE.BufferGeometry[] = [];
  for (let n = 0; n < FLOORS; n++) for (let b = 0; b < BAYS; b++) {
    const [px, py] = [((b + 0.5) / BAYS - 0.5) * long, LOBBY + n * FLOOR + 0.1];
    slabs.push(new THREE.BoxGeometry(2.8, 0.14, 1).translate(px, py, deep / 2 + 0.5));
    bars.push(new THREE.BoxGeometry(2.8, 0.05, 0.05).translate(px, py + 1, deep / 2 + 0.97));
    for (let k = 0; k <= 14; k++) bars.push(new THREE.BoxGeometry(0.025, 0.95, 0.025).translate(px - 1.38 + k * 0.197, py + 0.52, deep / 2 + 0.97));
  }
  row(mergeGeometries(slabs), lambert(0xf1e8d6));
  row(mergeGeometries(bars), lambert(0x2a2725));
  add(new THREE.CylinderGeometry(0.04, 0.05, 3, 8), lambert(0x5d6468), 8.6, 1.5, deep / 2 + 4.4);
  add(new THREE.PlaneGeometry(1.9, 0.42), sign("Av. Lecuna", 512, 113, "#1d4f8c", "#fff"), 8.6, 2.85, deep / 2 + 4.46);
  hotel.position.set(x, heightAt(data, x, y), -y);
  hotel.rotation.y = turn;
  scene.add(hotel);
}

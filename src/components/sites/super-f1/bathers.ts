// Gente en la playa: tumbada, sentada y de pie junto a las sombrillas, y paseando por la orilla.
import * as THREE from "three";
import { contains, sandHeight, shoreOf } from "./beach";
import { vendorsOf } from "./coast";
import { EARS, folkMaterial, FURS, restingShape, type Pose } from "./folk";
import { heightAt, randomFrom, ringOf, type Item } from "./landscape";
import type { TrackData } from "./track";

type Bather = { x: number; y: number; z: number; turn: number; colour: number; pose: Pose; ears: number };
const [MOST, SIGHT] = [40, 130]; // personas quietas de cada clase a la vez, y metros a los que aparecen
const POSES: Pose[] = ["de pie", "sentado", "tumbado"];

/** Sitios junto a las sombrillas: tumbonas, arena delante y corrillos. */
function placeBathers(umbrellas: Item[]): Bather[] {
  const random = randomFrom(83);
  return umbrellas.flatMap(({ at, turn = 0 }) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const put = (pose: Pose, x: number, z: number, facing = 0): Bather =>
      ({ x: at.x + x * c + z * s, y: at.y, z: at.z - x * s + z * c, turn: turn + facing, colour: FURS[Math.floor(random() * FURS.length)], pose, ears: Math.floor(random() * EARS.length) });
    const luck = random();
    if (luck < 0.3) return [];
    if (luck < 0.65) return [put("tumbado", -0.32, 1), ...(random() < 0.6 ? [put("tumbado", -0.32, -1)] : [])];
    if (luck < 0.85) return [put("sentado", 2, 0.4), put("sentado", 2, -0.4)];
    return [put("de pie", 2.1, 0.45, Math.PI / 2), put("de pie", 2.1, -0.45, -Math.PI / 2)];
  });
}

export type Stroller = { id: number; x: number; y: number; z: number; heading: number; s: number; way: 1 | -1 };
const [INLAND, EACH_WALKS, PACE] = [6, 35, 1.1]; // m desde el agua, m de orilla por paseante, m/s
/** Paseos rectos de ida y vuelta sobre la arena húmeda. */
function strollPaths(data: TrackData) {
  return data.superficies.filter((a) => a.tipo === "playa").flatMap(({ borde }) => {
    const [ring, shore] = [ringOf(borde), shoreOf(data, borde)];
    const paths: { ax: number; ay: number; east: number; north: number; length: number; height: (x: number, y: number) => number }[] = [];
    for (let i = 0; i < shore.length; i += 4) {
      const [ax, ay, bx, by] = shore.slice(i, i + 4);
      const length = Math.hypot(bx - ax, by - ay);
      const [east, north] = [(bx - ax) / length, (by - ay) / length];
      const on = (t: number) => new THREE.Vector2(ax + east * t - north * INLAND, ay + north * t + east * INLAND);
      let from: number | null = null;
      for (let t = 0; t <= length + 1; t++) {
        const inside = t <= length && contains(ring, on(t));
        if (inside) from ??= t;
        else if (from !== null) {
          const start = on(from);
          if (t - from > 10) paths.push({ ax: start.x, ay: start.y, east, north, length: t - from - 1, height: (x, y) => Math.max(sandHeight(shore, x, y), heightAt(data, x, y) + 0.12) });
          from = null;
        }
      }
    }
    return paths;
  });
}

export function addBathers(scene: THREE.Scene, data: TrackData, umbrellas: Item[]) {
  // Detrás del mostrador, mirando al mar.
  const vendors = vendorsOf(data).map(({ x, y, z, turn }, n): Bather => ({ x: x - Math.cos(turn) * 0.95, y: z, z: -(y - Math.sin(turn) * 0.95), turn, colour: FURS[n % FURS.length], pose: "de pie", ears: n % EARS.length }));
  const bathers = [...vendors, ...placeBathers(umbrellas)];
  const walks = strollPaths(data).flatMap((path) => Array.from({ length: Math.ceil(path.length / EACH_WALKS) }, (_, n) => ({ path, offset: n * EACH_WALKS * 1.37 })));
  const material = folkMaterial();
  const meshes = new Map(POSES.flatMap((pose) => EARS.map((ears, n) => {
    const mesh = new THREE.InstancedMesh(restingShape(pose, ears), material, MOST);
    mesh.setColorAt(0, new THREE.Color());
    mesh.count = 0;
    mesh.frustumCulled = false; // las copias cambian de sitio
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return [`${pose}${n}`, mesh] as const;
  })));

  const [helper, tint] = [new THREE.Object3D(), new THREE.Color()];
  /** Pone a las personas más cercanas y devuelve a quienes pasean cerca. */
  return (me: { x: number; y: number }, clock: number): Stroller[] => {
    for (const mesh of meshes.values()) mesh.count = 0;
    for (const b of bathers) {
      if (Math.hypot(b.x - me.x, b.z + me.y) > SIGHT) continue;
      const mesh = meshes.get(`${b.pose}${b.ears}`);
      if (!mesh || mesh.count >= MOST) continue;
      helper.position.set(b.x, b.y, b.z);
      helper.rotation.y = b.turn;
      helper.updateMatrix();
      mesh.setMatrixAt(mesh.count, helper.matrix);
      mesh.setColorAt(mesh.count++, tint.set(b.colour));
    }
    for (const mesh of meshes.values()) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return walks.flatMap(({ path, offset }, n) => {
      const s = clock * PACE + offset;
      const lap = s % (path.length * 2);
      const back = lap > path.length;
      const t = back ? path.length * 2 - lap : lap;
      const [x, y] = [path.ax + path.east * t, path.ay + path.north * t];
      if (Math.hypot(x - me.x, y - me.y) > SIGHT) return [];
      return [{ id: 1_000_000 + n, x, y, z: path.height(x, y), heading: Math.atan2(path.north, path.east) + (back ? Math.PI : 0), s, way: 1 as const }];
    });
  };
}
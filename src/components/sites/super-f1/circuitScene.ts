// Lo que se ve de la carrera: los dos retornos y la línea de meta con su arco.
import * as THREE from "three";
import { returnsOf, STRIP_HALF } from "./circuit";
import { lambert } from "./landscape";
import { signTexture } from "./scene";
import { along, groundAt, type World } from "./world";

const INNER_EDGE = 3.7; // m del centro de la calzada a su raya
/** Devuelve las barreras de los retornos: solo están durante la carrera. */
export function addCircuit(scene: THREE.Scene, world: World) {
  const barriers = new THREE.Group();
  scene.add(barriers);
  if (!world.circuit) return barriers;
  const position: number[] = [];
  for (const strips of returnsOf(world.data)) {
    // Un perfil por cada unión de franjas, para que no queden escalones entre ellas.
    const rows = [strips[0], ...strips, strips[strips.length - 1]].map(([a, b], i) => {
      const push = i === 0 ? -STRIP_HALF : i > strips.length ? STRIP_HALF : 0;
      const [next, before] = [strips[Math.min(strips.length - 1, 1)], strips[0]];
      const length = Math.hypot(next[0].x - before[0].x, next[0].y - before[0].y) || 1;
      const [ex, ey] = [(next[0].x - before[0].x) / length, (next[0].y - before[0].y) / length];
      // De borde a borde de las calzadas, tapando la raya blanca: el resto ya es vía.
      const inset = INNER_EDGE / Math.hypot(b.x - a.x, b.y - a.y);
      const between = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
      return [between(inset), between(1 - inset)].map((p) => [p.x + ex * push, p.z + 0.03, -(p.y + ey * push)]);
    });
    for (let i = 1; i < rows.length; i++) {
      const [[a, b], [c, d]] = [rows[i - 1], rows[i]];
      for (const p of [a, b, c, b, d, c]) position.push(...p);
    }
  }
  const plate = new THREE.BufferGeometry();
  plate.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  plate.computeVertexNormals();
  const asphalt = new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ color: 0x46484c, roughness: 0.72, side: THREE.DoubleSide }));
  asphalt.receiveShadow = true;
  scene.add(asphalt);

  addStart(scene, world, "START / FINISH", 5.2);

  const sign = new THREE.MeshBasicMaterial({ map: signTexture("\u25C0 U-TURN", "Road closed", "#b3121d") });
  const [red, white] = [lambert(0xc81e24), lambert(0xf2f0ea)];
  for (const wall of world.circuit.walls) {
    const group = new THREE.Group();
    for (let k = 0; k < 8; k++) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1, 0.6).translate(0, 0.5, 0), k % 2 ? red : white);
      block.position.x = -3.9 + k * 1.11;
      block.castShadow = true;
      group.add(block);
    }
    for (const side of [-3, 3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3.6, 0.15).translate(0, 1.8, 0), white);
      post.position.set(side, 0, -0.2);
      group.add(post);
    }
    const board = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), sign);
    board.position.set(0, 3, 0);
    group.add(board);
    group.position.set(wall.x, wall.z, -wall.y);
    group.rotation.y = wall.heading - Math.PI / 2; // mira a quien llega
    barriers.add(group);
  }
  return barriers;
}

/** Línea a cuadros y arco de salida; `half`: metros del centro a cada poste. */
export function addStart(parent: THREE.Object3D, world: World, title: string, half: number) {
  if (!world.circuit) return;
  const { path } = world.circuit;
  const p = along(world, path, 0);
  const at = (ahead: number, left: number, up: number) => {
    const [x, y] = [p.x + Math.cos(p.heading) * ahead - Math.sin(p.heading) * left, p.y + Math.sin(p.heading) * ahead + Math.cos(p.heading) * left];
    return [x, (groundAt(world, x, y, p.z, 1.6)?.z ?? p.z) + up, -y];
  };
  const columns = Math.floor((half - 1) / 0.7) * 2;
  const [squares, colours]: [number[], number[]] = [[], []];
  for (let row = 0; row < 3; row++) for (let column = 0; column < columns; column++) {
    const [a, l, size] = [2.6 + row * 0.7, (column - columns / 2) * 0.7, 0.7]; // delante del morro del coche que espera
    for (const [da, dl] of [[0, 0], [size, 0], [0, size], [size, 0], [size, size], [0, size]]) {
      squares.push(...at(a + da, l + dl, 0.04));
      colours.push(...Array<number>(3).fill((row + column) % 2 ? 0.95 : 0.03));
    }
  }
  const flag = new THREE.BufferGeometry();
  flag.setAttribute("position", new THREE.Float32BufferAttribute(squares, 3));
  flag.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  flag.computeVertexNormals();
  parent.add(new THREE.Mesh(flag, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));

  const arch = new THREE.Group();
  const steel = lambert(0x2a2d33);
  for (const side of [-half, half]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 0.4).translate(0, 3, 0), steel);
    post.position.x = side;
    post.castShadow = true;
    arch.add(post);
  }
  for (const turn of [0, Math.PI]) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, 2.2), new THREE.MeshBasicMaterial({ map: signTexture(title, "MeyMey Racing", "#b3121d") }));
    board.rotation.y = turn;
    board.position.set(0, 7, turn ? -0.22 : 0.22);
    arch.add(board);
  }
  const [x, y, z] = at(3.6, 0, 0);
  arch.position.set(x, y, z);
  arch.rotation.y = p.heading - Math.PI / 2;
  parent.add(arch);
}

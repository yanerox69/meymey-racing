// La gente de La Guaira, de peluche: ositos, gatitos y conejitos sencillos, de pocos triángulos para poner miles.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ball, cone, pill, plush, plushShader, sleek, tint as painted } from "./toonParts";

/** Color del pelaje; las formas van en blanco y cada copia lo multiplica. */
export const FURS = [0x8a5a34, 0x6b4226, 0xb07b4a, 0xd2b184, 0x958c82, 0xe6d9c2, 0x4f3726, 0xbf9365];
export const SHIRTS = [0xb3262e, 0x1f7a6d, 0xe0b02e, 0x24549c, 0xe4dfd3, 0x4d7d2c, 0xcf662a, 0x2f3542];
export const EARS = ["oso", "gato", "conejo"] as const;
type Ears = (typeof EARS)[number];
const [WHITE, NIGHT] = [0xffffff, 0x241a2b];

const both = (make: (side: 1 | -1) => THREE.BufferGeometry) => [make(1), make(-1)];
const earsOf = (ears: Ears, y: number, detail: number) => both((side) => {
  if (ears === "gato") return cone(0.085, 0.2, [0, y + 0.27, side * 0.15], WHITE, [side * 0.25, 0, 0]);
  return ears === "oso" ? ball(0.09, [0, y + 0.22, side * 0.2], WHITE, undefined, detail) : ball([0.05, 0.2, 0.065], [-0.02, y + 0.38, side * 0.1], WHITE, [side * 0.15, 0, 0], detail);
});
/** Hocico, barriga y plantas: el mismo pelo, más claro. */
const pale = (geometry: THREE.BufferGeometry) => {
  const colours = geometry.getAttribute("color") as THREE.BufferAttribute;
  colours.array.forEach((v, i) => { colours.array[i] = v * 1.6; });
  return geometry;
};
/** Cabeza con ojos y hocico, a la altura `y`. */
const face = (ears: Ears, y: number, detail: number) => [
  ball(0.28, [0, y, 0], WHITE, undefined, detail), ...earsOf(ears, y, Math.max(6, detail - 4)),
  pale(ball([0.12, 0.095, 0.13], [0.21, y - 0.08, 0], WHITE, undefined, Math.max(6, detail - 4))),
  ...both((side) => sleek(ball([0.03, 0.038, 0.034], [0.245, y + 0.045, side * 0.1], NIGHT, undefined, detail > 10 ? 7 : 5))),
  sleek(ball([0.035, 0.028, 0.045], [0.325, y - 0.045, 0], NIGHT, undefined, detail > 10 ? 7 : 5)),
];

/** Quien camina: camiseta, cuerpo (cabeza y brazos) y una pierna que gira en la cadera. */
export const shirtShape = () => ball([0.18, 0.25, 0.21], [0, 0.63, 0], WHITE, undefined, 12);
export const bodyShape = (ears: Ears) => mergeGeometries([...face(ears, 1.08, 14), ...both((side) => pill(0.055, 0.22, [0.02, 0.62, side * 0.24], WHITE, [side * -0.25, 0, 0]))]);
export const LEG_HIGH = 0.42;
export const legShape = () => mergeGeometries([pill(0.075, 0.22, [0, -0.17, 0], WHITE), ball([0.12, 0.06, 0.08], [0.04, -0.36, 0], WHITE, undefined, 8)]);

/** Quien está quieto en la playa, entero en una pieza. */
export type Pose = "de pie" | "sentado" | "tumbado";
export function restingShape(pose: Pose, ears: Ears) {
  const legs = pose === "de pie" ? both((side) => pill(0.075, 0.26, [0, 0.2, side * 0.1], WHITE)) : both((side) => pill(0.07, 0.3, [0.25, pose === "sentado" ? 0.1 : 0.32, side * 0.1], WHITE, [0, 0, Math.PI / 2]));
  const trunk = [ball([0.18, 0.25, 0.21], [0, 0.63, 0], WHITE, undefined, 10), ...face(ears, 1.08, 12), ...both((side) => pill(0.05, 0.2, [0.04, 0.62, side * 0.24], WHITE, [side * -0.3, 0, 0]))];
  if (pose === "sentado") for (const part of trunk) part.translate(0, -0.36, 0);
  if (pose === "tumbado") for (const part of trunk) part.rotateZ(1.25).translate(0.55, 0.12, 0);
  return mergeGeometries([...legs, ...trunk]);
}
export const folkMaterial = () => plush(0.9);

export type Fan = { at: THREE.Vector3; /** Hacia dónde mira. */ turn: number };
const [BLOCK, CLOSE, MIDWAY] = [26, 24, 60]; // m: tramo de grada que se descarta o se simplifica entero, y hasta dónde llega cada detalle
const cloth = (geometry: THREE.BufferGeometry, worn: number) => geometry.setAttribute("cloth", new THREE.BufferAttribute(new Float32Array(geometry.getAttribute("position").count).fill(worn), 1));
/** Osito, gatito o conejito de grada, con camiseta y los brazos en alto. */
const fanShape = (ears: Ears) => mergeGeometries([
  cloth(ball([0.2, 0.27, 0.23], [0, 0.4, 0], WHITE, undefined, 9), 1),
  ...[...face(ears, 0.86, 10), ...both((side) => ball([0.1, 0.1, 0.09], [0.14, 0.14, side * 0.12], WHITE, undefined, 5))].map((g) => cloth(g, 0)),
  ...both((side) => cloth(pill(0.062, 0.12, [0.02, 0.6, side * 0.27], WHITE, [side * 0.7, 0, 0], 5), 1)),
  ...both((side) => cloth(pill(0.055, 0.16, [0.03, 0.79, side * 0.38], WHITE, [side * 0.35, 0, 0], 5), 0)),
]);
/** El mismo muñeco visto de lejos: con esto basta y cuesta diez veces menos. */
const farShape = (ears: Ears) => mergeGeometries([
  cloth(ball([0.2, 0.27, 0.23], [0, 0.4, 0], WHITE, undefined, 5), 1), cloth(ball(0.28, [0, 0.86, 0], WHITE, undefined, 6), 0), cloth(pale(ball([0.12, 0.09, 0.13], [0.21, 0.78, 0], WHITE, undefined, 4)), 0),
  ...earsOf(ears, 0.86, 4).map((g) => cloth(g, 0)), cloth(ball([0.035, 0.03, 0.045], [0.32, 0.81, 0], NIGHT, undefined, 3), 0),
  ...both((side) => cloth(ball([0.04, 0.045, 0.04], [0.24, 0.91, side * 0.1], NIGHT, undefined, 4), 0)),
  ...both((side) => cloth(ball([0.055, 0.17, 0.055], [0.03, 0.74, side * 0.35], WHITE, [side * 0.4, 0, 0], 4), 0)),
]);
/** A más de media recta: una mancha con orejas. */
const tinyShape = (ears: Ears) => mergeGeometries([
  cloth(ball([0.21, 0.3, 0.27], [0, 0.42, 0], WHITE, undefined, 4), 1), cloth(ball(0.29, [0, 0.86, 0], WHITE, undefined, 5), 0),
  ...both((side) => cloth(painted(new THREE.TetrahedronGeometry(0.13).scale(0.6, ears === "conejo" ? 2.2 : 1, 0.8).translate(0, ears === "conejo" ? 1.24 : 1.12, side * 0.15), WHITE), 0)),
]);
/** Público de las gradas: salta cada uno a su ritmo, con los brazos en alto. */
export function addCrowd(parent: THREE.Object3D, fans: Fan[], random: () => number) {
  const clock = { value: 0 };
  const [material, plain] = [plush(0.9), new THREE.MeshLambertMaterial({ vertexColors: true })]; // de lejos el pelo no se distingue y es caro
  const dress = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.clock = clock;
    shader.vertexShader = `uniform float clock;\nattribute float mood;\nattribute float cloth;\nattribute vec3 shirt;\n${shader.vertexShader}`
      .replace("#include <color_vertex>", "#include <color_vertex>\n vColor.rgb = mix(vColor.rgb, color.rgb * shirt, cloth);")
      .replace("#include <project_vertex>", `float jump = max(0.0, sin(clock * (5.0 + fract(mood * 7.0) * 3.0) + mood * 40.0)) * step(0.0, sin(clock * 0.6 + mood * 25.0));
      transformed.y += jump * 0.2;
      transformed.x += sin(clock * 1.7 + mood * 30.0) * 0.05 * position.y; // se mece
      #include <project_vertex>`);
  };
  material.onBeforeCompile = (shader) => { plushShader(shader, 0.9); dress(shader); };
  plain.onBeforeCompile = dress;
  material.customProgramCacheKey = () => "publico";
  plain.customProgramCacheKey = () => "publico lejano";
  const bins = new Map<string, Fan[]>();
  for (const fan of fans) {
    const key = `${Math.round(fan.at.x / BLOCK)},${Math.round(fan.at.z / BLOCK)}`;
    bins.set(key, [...(bins.get(key) ?? []), fan]);
  }
  const blocks = [...bins.values()];
  const [far, tiny] = [EARS.map(farShape), EARS.map(tinyShape)];
  const shapes = EARS.map(fanShape);
  const [helper, tint] = [new THREE.Object3D(), new THREE.Color()];
  const pick = (palette: number[]) => tint.set(palette[Math.floor(random() * palette.length)]);
  const meshes = blocks.flatMap((block) => shapes.map((shape, kind) => {
    const group = block.filter((_, i) => i % EARS.length === kind);
    const mood = new THREE.InstancedBufferAttribute(Float32Array.from(group, () => random()), 1);
    const shirt = new THREE.InstancedBufferAttribute(new Float32Array(group.flatMap(() => pick(SHIRTS).toArray())), 3);
    const detail = [shape, far[kind], tiny[kind]].map((g) => g.clone().setAttribute("mood", mood).setAttribute("shirt", shirt));
    const mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material> = new THREE.InstancedMesh(detail[0], material, group.length);
    group.forEach(({ at, turn }, i) => {
      helper.position.copy(at);
      helper.rotation.y = turn + (random() - 0.5) * 0.5;
      helper.scale.setScalar(0.88 + random() * 0.26);
      helper.updateMatrix();
      mesh.setMatrixAt(i, helper.matrix);
      mesh.setColorAt(i, pick(FURS));
    });
    mesh.computeBoundingSphere();
    mesh.userData.detail = detail;
    parent.add(mesh);
    return mesh;
  }));
  for (const shape of [...shapes, ...far, ...tiny]) shape.dispose();
  return {
    /** `eye`: desde dónde se mira. */
    move: (seconds: number, eye: THREE.Vector3) => {
      clock.value += seconds;
      for (const mesh of meshes) {
        const away = mesh.boundingSphere!.center.distanceTo(eye);
        mesh.geometry = mesh.userData.detail[away < CLOSE ? 0 : away < MIDWAY ? 1 : 2];
        mesh.material = away < CLOSE ? material : plain;
      }
    },
    dispose: () => { for (const mesh of meshes) { for (const g of mesh.userData.detail) g.dispose(); mesh.dispose(); } material.dispose(); plain.dispose(); },
  };
}

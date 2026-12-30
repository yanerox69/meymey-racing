// Pelo de hebras: capas transparentes sobre la piel, cada una un poco más afuera y con menos hebras.
import * as THREE from "three";
import { finishes } from "./toonParts";

const LAYERS = 14;
let shared: THREE.Material | null = null;

function strands() {
  if (shared) return shared;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float fluff;\nvarying float vFluff;\nvarying float vLayer;\nvarying vec3 vRoot;\n${shader.vertexShader}`
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vFluff = fluff; vRoot = position; vLayer = float(gl_InstanceID + 1) / ${LAYERS.toFixed(1)};
        float longHair = 0.013 + 0.028 * max(0.0, fluff - 1.0);
        transformed += normal * longHair * vLayer;
        transformed += vec3(-0.25, -0.55, 0.0) * longHair * vLayer * vLayer; // cae por su peso`);
    shader.fragmentShader = `varying float vFluff;\nvarying float vLayer;\nvarying vec3 vRoot;
      float rootHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      ${shader.fragmentShader}`
      .replace("#include <color_fragment>", `#include <color_fragment>
        if (vFluff < 0.97) discard;
        vec3 plot = vRoot * 190.0 + 300.0;
        if (length(fwidth(plot)) > 2.4) discard; // de lejos basta la piel pintada
        vec3 cell = floor(plot);
        float tall = 0.35 + 0.65 * rootHash(cell);
        vec3 aside = fract(plot) - 0.5 - (vec3(rootHash(cell + 3.1), rootHash(cell + 7.7), rootHash(cell + 11.3)) - 0.5) * 0.4;
        if (vLayer > tall || length(aside) > 0.62 * (1.0 - 0.75 * vLayer / tall)) discard;
        diffuseColor.rgb *= (0.62 + 0.62 * vLayer) * (0.88 + 0.24 * rootHash(cell + 21.0));`);
  };
  shared = material;
  return shared;
}
/** Cubre de pelo las mallas de la figura que lo llevan. Solo para quien se ve de cerca. */
export function growFur(figure: THREE.Object3D) {
  const hairy: THREE.Mesh[] = [];
  figure.traverse((o) => {
    if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.material === finishes().figura && (o.geometry.getAttribute("fluff").array as Float32Array).some((f) => f >= 1)) hairy.push(o);
  });
  for (const mesh of hairy) {
    const coat = new THREE.InstancedMesh(mesh.geometry, strands(), LAYERS);
    const still = new THREE.Matrix4();
    for (let n = 0; n < LAYERS; n++) coat.setMatrixAt(n, still);
    coat.receiveShadow = true;
    mesh.add(coat);
  }
  return figure;
}

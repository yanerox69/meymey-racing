// El garaje: el coche elegido da vueltas sobre una tarima con su piloto al lado.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildMonoplaza } from "./monoplaza";
import { ROSTER, type Build, type CharacterId } from "./roster";
import { growFur } from "./fur";
import { buildToon, cheer } from "./toon";
import { tint, toonMesh } from "./toonParts";

/** Luz de estudio: un foco y una sala que se refleja en la laca. */
const light = (scene: THREE.Scene, renderer: THREE.WebGLRenderer) => {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const mirror = new THREE.PMREMGenerator(renderer);
  scene.environment = mirror.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.75;
  mirror.dispose();
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
  sun.position.set(4, 7, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
};
const free = (root: THREE.Object3D) => root.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  o.geometry.dispose();
  if (o.material instanceof THREE.MeshStandardMaterial && o.material.map) { o.material.map.dispose(); o.material.dispose(); } // el dorsal; lo demás es común
});

export function createGarage(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  light(scene, renderer);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  const table = new THREE.Group();
  const disc = (radius: number, tall: number, y: number, colour: number) => tint(new THREE.CylinderGeometry(radius, radius, tall, 64).translate(0, y, 0), colour);
  table.add(toonMesh([disc(3.5, 0.25, -0.125, 0xc9ced6), disc(3.35, 0.04, 0.005, 0x2a2d34)], "metal"));
  scene.add(table);
  let shown: { root: THREE.Group; person: ReturnType<typeof buildToon> } | null = null;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  table.rotation.y = -0.7;
  let request = 0;
  let before = performance.now();
  let clock = 0;
  const loop = (now: number) => {
    request = requestAnimationFrame(loop);
    const seconds = Math.min(0.1, (now - before) / 1000);
    before = now;
    clock += seconds;
    if (!calm) table.rotation.y += seconds * 0.45;
    if (shown && !calm) { shown.person.figure.position.y = 0; cheer(shown.person, clock * 0.5); }
    renderer.render(scene, camera);
  };
  request = requestAnimationFrame(loop);
  return {
    show(id: CharacterId, build: Build) {
      if (shown) { table.remove(shown.root); free(shown.root); }
      const root = new THREE.Group();
      const { car, driver } = buildMonoplaza(id, build);
      driver.figure.visible = false;
      car.position.z = -0.35;
      const person = buildToon(id);
      growFur(person.figure);
      person.figure.position.set(0.4, 0, 1.75);
      person.figure.rotation.y = -0.6;
      root.add(car, person.figure);
      table.add(root);
      shown = { root, person };
      canvas.setAttribute("aria-label", `${ROSTER[id].name} next to the car ${ROSTER[id].car}`);
    },
    resize(width: number, height: number) {
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      const away = Math.max(9, 13 / camera.aspect);
      camera.position.set(away, away * 0.42, 0);
      camera.lookAt(0, 0.2, 0); // la plataforma entera, también en pantallas anchas
      camera.updateProjectionMatrix();
    },
    dispose() {
      cancelAnimationFrame(request);
      if (shown) free(shown.root);
      renderer.dispose();
    },
  };
}

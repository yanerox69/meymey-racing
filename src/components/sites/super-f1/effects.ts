// Humo, polvo, chispas y marcas de neumáticos de los coches.
import * as THREE from "three";

const [REAR, HALF_TRACK] = [-1.85, 0.8]; // m del centro del coche a las ruedas de atrás
const [SLIDING, BRAKING] = [3.5, 26]; // m/s de lado y m/s² desde los que chilla la goma
const LAUNCH = 26; // m/s hasta los que patinan las ruedas al arrancar
const HIT = 5; // m/s perdidos de golpe
const SCRAPE_SPEED = 62; // m/s: a partir de ahí el fondo del F1 roza el asfalto
const [SKIDS, SKID_STEP, SKID_WIDTH, SKID_UP] = [3000, 0.5, 0.17, 0.075]; // tramos, m, m y m sobre la calle

const STREAK = 0.035; // s de recorrido que deja ver cada chispa

type Puff = { at: THREE.Vector3; go: THREE.Vector3; life: number; size: number; grow: number; alpha: number; tone: readonly [number, number, number] };

/** Nube de puntos suaves de tamaño real; al llenarse, los nuevos ocupan el sitio de los más viejos. */
function createCloud(scene: THREE.Scene, most: number, blending: THREE.Blending = THREE.NormalBlending) {
  const puffs: (Puff & { age: number })[] = [];
  let next = 0;
  const geometry = new THREE.BufferGeometry();
  const attribute = (name: string, size: number) => {
    const made = new THREE.BufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, made);
    return made;
  };
  const [position, tone, shape] = [attribute("position", 3), attribute("tone", 3), attribute("shape", 2)];
  const material = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 500 } }, transparent: true, depthWrite: false, blending,
    vertexShader: "attribute vec3 tone; attribute vec2 shape; uniform float scale; varying vec4 tint; void main() { tint = vec4(tone, shape.y); vec4 seen = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * seen; gl_PointSize = shape.x * scale / max(0.4, -seen.z); }",
    fragmentShader: "varying vec4 tint; void main() { float away = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(tint.rgb, tint.a * (1.0 - smoothstep(0.1, 1.0, away))); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }",
  });
  const points = new THREE.Points(geometry, material);
  const size = new THREE.Vector2();
  points.frustumCulled = false; // se mueven y la caja calculada quedaría vieja
  points.onBeforeRender = (renderer, _, camera) => { material.uniforms.scale.value = (renderer.getDrawingBufferSize(size).y / 2) * camera.projectionMatrix.elements[5]; };
  scene.add(points);
  return {
    add(puff: Puff) { puffs[next] = { ...puff, age: 0 }; next = (next + 1) % most; },
    update(seconds: number) {
      let n = 0;
      for (const puff of puffs) {
        puff.age += seconds;
        if (puff.age >= puff.life) continue;
        puff.at.addScaledVector(puff.go, seconds);
        const left = 1 - puff.age / puff.life;
        position.setXYZ(n, puff.at.x, puff.at.y, puff.at.z);
        tone.setXYZ(n, ...puff.tone);
        shape.setXY(n++, puff.size + puff.grow * puff.age, puff.alpha * left);
      }
      geometry.setDrawRange(0, n);
      points.visible = n > 0;
      for (const made of [position, tone, shape]) made.needsUpdate = true;
    },
  };
}

/** Chispas: trazos que se apagan hacia atrás y caen. */
function createSparks(scene: THREE.Scene, most: number) {
  const list: { at: THREE.Vector3; go: THREE.Vector3; age: number; life: number }[] = [];
  let next = 0;
  const geometry = new THREE.BufferGeometry();
  const [position, color] = ["position", "color"].map((name) => {
    const made = new THREE.BufferAttribute(new Float32Array(most * 6), 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, made);
    return made;
  });
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
  lines.frustumCulled = false;
  scene.add(lines);
  return {
    add(at: THREE.Vector3, go: THREE.Vector3) { list[next] = { at, go, age: 0, life: 0.25 + Math.random() * 0.5 }; next = (next + 1) % most; },
    update(seconds: number) {
      let n = 0;
      for (const { at, go, age, life } of list.filter((spark) => (spark.age += seconds) < spark.life)) {
        go.y -= 9.8 * seconds;
        at.addScaledVector(go, seconds);
        const heat = 1 - age / life;
        position.setXYZ(n, at.x, at.y, at.z);
        color.setXYZ(n++, heat, heat * 0.5, heat * 0.1);
        position.setXYZ(n, at.x - go.x * STREAK, at.y - go.y * STREAK, at.z - go.z * STREAK);
        color.setXYZ(n++, 0, 0, 0);
      }
      geometry.setDrawRange(0, n);
      lines.visible = n > 0;
      position.needsUpdate = color.needsUpdate = true;
    },
  };
}

/** Dos huellas por coche, en un solo dibujo; las más viejas se borran. */
function createSkids(scene: THREE.Scene) {
  const geometry = new THREE.BufferGeometry();
  const corners = new THREE.BufferAttribute(new Float32Array(SKIDS * 12), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", corners);
  geometry.setIndex(Array.from({ length: SKIDS }, (_, n) => [0, 1, 2, 2, 1, 3].map((k) => n * 4 + k)).flat());
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0x0b0b0c, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  mesh.frustumCulled = false;
  scene.add(mesh);
  let next = 0;
  return (from: THREE.Vector3, to: THREE.Vector3) => {
    const long = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    const [ox, oz] = [((to.z - from.z) / long) * SKID_WIDTH, (-(to.x - from.x) / long) * SKID_WIDTH];
    [[from, 1], [from, -1], [to, 1], [to, -1]].forEach(([p, side], k) => {
      const [point, out] = [p as THREE.Vector3, side as number];
      corners.setXYZ(next * 4 + k, point.x + ox * out, point.y + SKID_UP, point.z + oz * out);
    });
    corners.needsUpdate = true;
    next = (next + 1) % SKIDS;
  };
}

/** `slip`: m/s de lado. `scrape`: lado que roza la defensa, 1 izquierda y -1 derecha. */
export type Source = { id: number; x: number; y: number; z: number; heading: number; speed: number; slip: number; f1: boolean; paved: boolean; scrape: number; /** Cambia cuando el juego recoloca los coches: lo de antes no cuenta. */ placed: number };

export function createEffects(scene: THREE.Scene) {
  const smoke = createCloud(scene, 420);
  const flames = createCloud(scene, 160, THREE.AdditiveBlending);
  const sparks = createSparks(scene, 700);
  const mark = createSkids(scene);
  const seen = new Map<number, { speed: number; push: number; tyres: (THREE.Vector3 | null)[]; due: number; placed: number }>();
  let jolt = 0;
  const spread = (most: number) => (Math.random() - 0.5) * 2 * most;

  /** Llamarada corta en los dos escapes. */
  const flash = (car: Source, spot: (ahead: number, left: number, up: number) => THREE.Vector3) => {
    const [c, s] = [Math.cos(car.heading), Math.sin(car.heading)];
    for (const side of [0.1, -0.1]) for (let i = 0; i < 3; i++) {
      flames.add({ at: spot(-2.45 - i * 0.12, side, 0.5), go: new THREE.Vector3(c * (car.speed - 4 - i * 2), spread(0.3), -s * (car.speed - 4 - i * 2)), life: 0.07 + Math.random() * 0.08, size: 0.3 - i * 0.05, grow: 1.6, alpha: 0.9, tone: i ? [2.6, 0.9, 0.15] : [1.2, 1.6, 3.2] });
    }
  };
  return {
    /** Golpe reciente, de 0 a 1, para sacudir la cámara. */
    jolt: () => jolt,
    drive(car: Source, seconds: number) {
      if (seconds <= 0) return;
      const known = seen.get(car.id);
      const last = known?.placed === car.placed ? known : { speed: car.speed, push: 0, tyres: [null, null], due: 0 };
      const lost = Math.abs(last.speed) - Math.abs(car.speed);
      const push = last.push + ((car.speed - last.speed) / seconds - last.push) * Math.min(1, 12 * seconds);
      const [c, s] = [Math.cos(car.heading), Math.sin(car.heading)];
      const spot = (ahead: number, left: number, up: number) => new THREE.Vector3(car.x + c * ahead - s * left, car.z + up, -(car.y + s * ahead + c * left));
      const spark = (count: number, ahead: number, left: number, up: number) => {
        for (let i = 0; i < count; i++) {
          const keep = 0.35 + Math.random() * 0.4;
          sparks.add(spot(ahead, left + spread(0.3), up), new THREE.Vector3(c * car.speed * keep + spread(2.5), 1 + Math.random() * 3.5, -s * car.speed * keep + spread(2.5)));
        }
      };
      if (lost > HIT && lost < 80) {
        if (car.id > 0) jolt = Math.min(1, jolt + lost / 22);
        spark(Math.min(40, Math.round(lost * 2)), 1.6, 0, 0.45);
      }
      if (car.scrape && Math.abs(car.speed) > 8) {
        spark(1 + Math.floor(seconds * 90), 0.4 + spread(1.6), car.scrape, 0.4);
        if (car.id > 0) jolt = Math.max(jolt, 0.16);
      }
      if (car.f1 && car.paved && car.speed > SCRAPE_SPEED && Math.random() < seconds * 1.6) spark(12, -1.4, 0, 0.08);
      if (car.f1 && car.speed > 30 && last.push > 4 && push < -1) { spark(9, -2.5, 0, 0.5); flash(car, spot); } // al levantar el pie, el escape petardea

      const sliding = car.paved && Math.abs(car.speed) > 4 && (car.slip > SLIDING || push < -BRAKING);
      const launching = car.paved && car.f1 && car.speed > 0.3 && car.speed < LAUNCH && push > 5;
      if (launching) { // al arrancar saltan chispas de las ruedas y fuego de los escapes
        for (const side of [HALF_TRACK, -HALF_TRACK]) if (Math.random() < seconds * 26) spark(3, REAR - 0.3, side, 0.08);
        if (Math.random() < seconds * 9) flash(car, spot);
      }
      const dusty = !car.paved && Math.abs(car.speed) > 6;
      const due = last.due + (sliding || launching ? 48 : dusty ? 24 : 0) * seconds;
      for (let i = 0; i < Math.floor(due); i++) {
        const at = spot(REAR, (Math.random() < 0.5 ? -1 : 1) * HALF_TRACK, 0.15);
        smoke.add({ at, go: new THREE.Vector3(c * car.speed * 0.18 + spread(0.7), 0.5 + Math.random() * 0.7, -s * car.speed * 0.18 + spread(0.7)), life: 0.8 + Math.random() * 0.9, size: 0.5, grow: 2.3, alpha: dusty ? 0.36 : 0.3, tone: dusty ? [0.52, 0.4, 0.26] : [0.72, 0.7, 0.68] });
      }
      const tyres = last.tyres.map((from, n) => {
        if (!sliding && !launching) return null;
        const to = spot(REAR, n ? HALF_TRACK : -HALF_TRACK, 0);
        if (!from) return to;
        const gone = from.distanceTo(to);
        if (gone < SKID_STEP) return from;
        if (gone < 12) mark(from, to);
        return to;
      });
      seen.set(car.id, { speed: car.speed, push, tyres, due: due % 1, placed: car.placed });
    },
    update(seconds: number) {
      jolt *= Math.exp(-5 * seconds);
      smoke.update(seconds);
      flames.update(seconds);
      sparks.update(seconds);
    },
  };
}
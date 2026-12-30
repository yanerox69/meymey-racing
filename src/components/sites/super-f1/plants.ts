// Árboles y palmas. De cerca, tronco y ramas con volumen; de lejos, tarjetas pintadas con las mismas hojas.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvasTexture, instances, randomFrom, type Item } from "./landscape";

/** Metros desde la cámara a los que el árbol con volumen releva a la tarjeta. */
const NEAR = 120;
type Species = { middle: number; wide: number; tall: number; fork: number };
/** Copa redonda, como un mango, y copa abierta en sombrilla, como un samán, y copa alta y estrecha. En alturas de árbol. */
const SPECIES: Species[] = [{ middle: 0.62, wide: 0.4, tall: 0.33, fork: 0.3 }, { middle: 0.76, wide: 0.48, tall: 0.19, fork: 0.42 }, { middle: 0.58, wide: 0.27, tall: 0.39, fork: 0.2 }];
const MIX = [0, 2, 0, 1, 2]; // de cada cinco árboles, uno en sombrilla: más se notan repetidos en el cerro
const TONES = 4;
const [LIMBS, RING, PUFFS] = [6, 7, 30]; // tronco y ramas, vértices de cada aro, y matas de hojas

/** Ramita con hojas sueltas, en cuatro tonos de la sombra al sol. */
function sprigs() {
  return Array.from({ length: TONES }, (_, tone) => {
    const random = randomFrom(41);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const g = canvas.getContext("2d");
    if (!g) return canvas;
    const light = 0.6 + (tone / (TONES - 1)) * 0.5;
    g.strokeStyle = `rgb(${74 * light},${62 * light},${46 * light})`;
    for (let b = 0; b < 9; b++) {
      const angle = b * 0.7 + random() * 0.4;
      const long = 66 + random() * 46;
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(angle) * long, 128 + Math.sin(angle) * long); g.stroke();
      for (let k = 0; k < 30; k++) {
        const out = long * (0.2 + 0.85 * (k / 30));
        const [x, y] = [128 + Math.cos(angle) * out + (random() - 0.5) * 34, 128 + Math.sin(angle) * out + (random() - 0.5) * 34];
        const v = (105 + random() * 95) * light;
        g.save();
        g.translate(x, y);
        g.rotate(angle + (random() - 0.5) * 2.4);
        g.fillStyle = `rgb(${v * 0.8},${v},${v * 0.5})`;
        g.beginPath(); g.moveTo(-11, 0); g.quadraticCurveTo(0, -7, 12, 0); g.quadraticCurveTo(0, 7, -11, 0); g.fill();
        g.restore();
      }
    }
    return canvas;
  });
}

/** Media textura de hojas y media de corteza: así el árbol entero es una sola pieza. */
const leafAndBark = (sprig: HTMLCanvasElement) => canvasTexture(512, 256, (g) => {
  const random = randomFrom(5);
  g.drawImage(sprig, 0, 0);
  g.fillStyle = "#8d7f6c";
  g.fillRect(262, 0, 250, 256);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = random() > 0.5 ? "rgba(35,26,18,.3)" : "rgba(215,200,175,.2)";
    g.fillRect(264 + random() * 244, random() * 256, 2 + random() * 3, 14 + random() * 40);
  }
});

/** Dibujo de lejos: el mismo árbol con volumen visto de frente, hoja por hoja; así no cambia de forma al acercarse. */
const cardMap = (sprig: HTMLCanvasElement[], tree: THREE.BufferGeometry) => canvasTexture(512, 512, (g) => {
  const { position: p, color } = tree.attributes;
  const at = (i: number) => [256 + p.getX(i) * 512, 512 - p.getY(i) * 512];
  const ring = (from: number) => Array.from({ length: RING }, (_, k) => at(from + k)).reduce(([x, y], [a, b]) => [x + a / RING, y + b / RING], [0, 0]);
  g.strokeStyle = "#8a7658";
  g.lineCap = "round";
  for (let k = 0; k < LIMBS; k++) {
    const from = k * RING * 2; // aro de arriba y aro de abajo de cada rama
    g.lineWidth = k ? 8 : 24;
    g.beginPath();
    g.moveTo(...(ring(from) as [number, number]));
    g.lineTo(...(ring(from + RING) as [number, number]));
    g.stroke();
  }
  const leaves = Array.from({ length: PUFFS }, (_, k) => LIMBS * RING * 2 + k * 4).sort((a, b) => p.getZ(a) + p.getZ(a + 3) - p.getZ(b) - p.getZ(b + 3));
  for (const leaf of leaves) {
    const [[x, y], [right, rightY], [down, downY]] = [at(leaf), at(leaf + 1), at(leaf + 2)];
    const light = (color.getX(leaf) + color.getX(leaf + 3)) / 2; // de 0,5 a 1,1
    g.setTransform((right - x) / 256, (rightY - y) / 256, (down - x) / 256, (downY - y) / 256, x, y);
    g.drawImage(sprig[THREE.MathUtils.clamp(Math.floor((light - 0.45) * 1.7 * TONES), 0, TONES - 1)], 0, 0);
  }
});

const tone = (geometry: THREE.BufferGeometry, colour: (x: number, y: number, z: number) => [number, number, number]) => {
  const p = geometry.attributes.position;
  return geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => colour(p.getX(i), p.getY(i), p.getZ(i))).flat(), 3));
};
/** Luz como si la copa fuera un volumen redondo, no un montón de planos. */
function roundLight(geometry: THREE.BufferGeometry, middle: number) {
  const { position: p, normal } = geometry.attributes;
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    n.set(p.getX(i), (p.getY(i) - middle) * 0.9 + 0.32, p.getZ(i)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

function cardGeometry({ middle, wide }: Species) {
  const card = (turn: number) => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY(turn);
  const top = new THREE.PlaneGeometry(wide * 1.2, wide * 1.2).rotateX(-Math.PI / 2).translate(0, middle, 0);
  const uv = top.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * 0.7, middle + (uv.getY(i) - 0.5) * 0.36); // solo copa
  return roundLight(mergeGeometries([card(0), card(Math.PI / 3), card((2 * Math.PI) / 3), top]), middle);
}

function solidGeometry({ middle, wide, tall, fork }: Species) {
  const random = randomFrom(53);
  const limb = (from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number) => {
    const along = to.clone().sub(from);
    const wood = new THREE.CylinderGeometry(r1, r0, along.length(), 6, 1, true).translate(0, along.length() / 2, 0);
    wood.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize())).translate(from.x, from.y, from.z);
    const uv = wood.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 0.56 + uv.getX(i) * 0.4);
    return tone(wood, () => [1.5, 1.05, 1.25]); // compensa el verde que tiñe todo el árbol
  };
  const split = new THREE.Vector3(0.015, fork, 0.01);
  const limbs = [limb(new THREE.Vector3(), split, 0.034, 0.024), ...Array.from({ length: LIMBS - 1 }, (_, k) => {
    const angle = k * 1.26 + random() * 0.5;
    return limb(split, new THREE.Vector3(Math.cos(angle) * wide * 0.7, middle + tall * (random() * 0.5 - 0.1), Math.sin(angle) * wide * 0.7), 0.018, 0.005);
  })];
  const leaves = Array.from({ length: PUFFS }, (_, k) => {
    // Espiral pareja sobre la copa, con unas cuantas matas adentro para que no se vea hueca.
    const up = 1 - (2 * (k + 0.5)) / PUFFS;
    const [ring, angle, out] = [Math.sqrt(1 - up * up), k * 2.4, k % 5 ? 0.78 + random() * 0.14 : 0.35];
    const size = 0.31 + random() * 0.09;
    const leaf = new THREE.PlaneGeometry(size, size).rotateZ(random() * 6).rotateX((random() - 0.5) * 2.6).rotateY(random() * 6);
    const uv = leaf.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5);
    return leaf.translate(Math.cos(angle) * ring * wide * out, middle + up * tall * out, Math.sin(angle) * ring * wide * out);
  });
  const crown = tone(roundLight(mergeGeometries(leaves), middle), (x, y, z) => {
    const depth = Math.min(1, Math.hypot(x / wide, (y - middle) / tall, z / wide));
    const v = 0.5 + 0.3 * depth + 0.3 * Math.max(-0.6, (y - middle) / tall);
    return [v, v, v];
  });
  return mergeGeometries([...limbs, crown]);
}

/** Cada planta se dibuja una vez: `close` deja solo las que están a menos de `at` metros, y su contrario solo las demás. */
function relay(material: THREE.Material, close: boolean, at: number) {
  const [before, key] = [material.onBeforeCompile, material.customProgramCacheKey()];
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      if (distance(instanceMatrix[3].xyz, cameraPosition) ${close ? ">" : "<="} ${at.toFixed(1)}) transformed = vec3(0.0);`);
  };
  material.customProgramCacheKey = () => `${key} ${close ? "hasta" : "desde"} ${at}`;
  return material;
}

function foliage(map: THREE.Texture, close: boolean) {
  map.premultiplyAlpha = true; // con la división de abajo, el borde de la hoja no se ennegrece al reducirse
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: close });
  material.onBeforeCompile = (shader) => {
    // La cara trasera usa la misma luz que la delantera; si no, media copa sale negra.
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      // Hoja de monte seco: menos chillona que el verde puro de la textura.
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb /= max(diffuseColor.a, 0.2);\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.6) * vec3(0.82, 0.8, 0.74);");
  };
  material.customProgramCacheKey = () => "arbol";
  return relay(material, close, NEAR);
}

export function addTrees(scene: THREE.Scene, trees: Item[]) {
  const sprig = sprigs();
  const close = foliage(leafAndBark(sprig[TONES - 1]), true);
  const random = randomFrom(29);
  const leafy = new THREE.Color();
  // Cada uno con su altura, su anchura y su verde, del seco al oscuro.
  const varied = trees.map(({ scale = [1, 1, 1], ...tree }): Item => {
    const [wide, tall] = [0.8 + random() * 0.5, 0.75 + random() * 0.5];
    return { ...tree, scale: [scale[0] * wide, scale[1] * tall, scale[2] * wide], colour: leafy.setHSL(0.13 + random() * 0.17, 0.3, 0.62 + random() * 0.3).getHex() };
  });
  SPECIES.forEach((species, kind) => {
    const mine = varied.filter((_, i) => MIX[i % MIX.length] === kind);
    const solid = solidGeometry(species);
    instances(scene, cardGeometry(species), foliage(cardMap(sprig, solid), false), mine, { far: 1700 }); // también dan la sombra de los de cerca
    instances(scene, solid, close, mine, { far: NEAR * 1.3, chunk: 140, shadow: false }); // más allá de NEAR ya manda la tarjeta
  });
}

const [PALM, BEND] = [7.4, 0.95];
const PALM_NEAR = 150; // m: más allá, una palma con la mitad de hojas se ve igual
const lean = (y: number) => BEND * (y / PALM) ** 2;
function trunkGeometry(far = false) {
  const trunk = new THREE.CylinderGeometry(0.13, 0.2, PALM, far ? 4 : 7, far ? 5 : 18).translate(0, PALM / 2, 0);
  const p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const ring = 1 + 0.09 * (Math.round((y / PALM) * 18) % 2) + 0.5 * Math.max(0, 0.6 - y); // anillos y base ensanchada
    p.setXYZ(i, p.getX(i) * ring + lean(y), y, p.getZ(i) * ring);
  }
  trunk.computeVertexNormals();
  tone(trunk, (_, y) => (Math.round((y / PALM) * 18) % 2 ? [0.42, 0.36, 0.28] : [0.27, 0.22, 0.17]));
  if (far) return trunk;
  const nuts = [0, 2, 4].map((a) => tone(new THREE.SphereGeometry(0.15, 7, 5).translate(BEND + Math.cos(a) * 0.24, PALM - 0.28, Math.sin(a) * 0.24), () => [0.3, 0.32, 0.1]));
  return mergeGeometries([trunk, ...nuts]);
}
function palmGeometry(far = false) {
  const FRONDS = far ? 11 : 18;
  return mergeGeometries(Array.from({ length: FRONDS }, (_, i) => {
    const old = i / FRONDS; // las hojas viejas cuelgan
    const long = 3.5 - old * 0.5;
    const leaf = new THREE.PlaneGeometry(long, 1.5, far ? 3 : 6, 2).rotateX(-Math.PI / 2);
    const p = leaf.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const out = p.getX(k) + long / 2;
      const height = out * (1.15 - old * 1.35) - out * out * 0.23;
      p.setXYZ(k, out * (1 - 0.05 * out), PALM - 0.1 + height - Math.abs(p.getZ(k)) * 0.45, p.getZ(k)); // en V, con el nervio arriba
    }
    leaf.computeVertexNormals();
    return tone(leaf.rotateY(i * 2.4).translate(BEND, 0, 0), () => [1 + old * 0.35, 1, 1 - old * 0.35]);
  }));
}
/** Hoja de palma: nervio central y foliolos sueltos, con huecos entre ellos. */
function palmLeaf() {
  const random = randomFrom(31);
  const map = canvasTexture(512, 256, (g) => {
    for (let x = 14; x < 500; x += 5) for (const side of [-1, 1]) {
      const long = 118 * Math.sin(Math.PI * Math.min(1, 0.16 + (x / 512) * 0.8)) ** 0.7 * (0.82 + random() * 0.18);
      const v = 95 + random() * 85;
      const tip = Math.min(508, x + 34 + random() * 16);
      g.fillStyle = `rgb(${v * 0.7},${v},${v * 0.42})`;
      g.beginPath(); g.moveTo(x - 2, 128); g.lineTo((x + tip) / 2 + 2, 128 + side * long * 0.5); g.lineTo(tip, 128 + side * long); g.lineTo((x + tip) / 2 - 3, 128 + side * long * 0.5); g.lineTo(x + 4, 128); g.fill();
    }
    g.fillStyle = "#a59c5c";
    g.beginPath(); g.moveTo(0, 123); g.lineTo(505, 127); g.lineTo(505, 129); g.lineTo(0, 133); g.fill();
  });
  return new THREE.MeshLambertMaterial({ map, color: 0xb4cc90, vertexColors: true, alphaTest: 0.3, side: THREE.DoubleSide });
}
export function addPalms(scene: THREE.Scene, palms: Item[]) {
  for (const close of [true, false]) {
    const options = close ? { far: PALM_NEAR * 1.2, chunk: 200, shadow: false } : { far: 2000 }; // la sencilla da la sombra de todas
    instances(scene, trunkGeometry(!close), relay(new THREE.MeshLambertMaterial({ vertexColors: true }), close, PALM_NEAR), palms, options);
    instances(scene, palmGeometry(!close), relay(palmLeaf(), close, PALM_NEAR), palms, options);
  }
}

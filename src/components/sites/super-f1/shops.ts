// Negocios a pie de calle: vitrina iluminada y rótulo. Los nombres son inventados.
import * as THREE from "three";
import { canvasTexture, randomFrom } from "./landscape";

export const SHOPS: [name: string, background: string, colour: string][] = [
  ["Bakery El Trigo", "#7a4a14", "#ffe9bd"], ["La Guaira Market", "#b3261e", "#ffffff"], ["Pharmacy San José", "#0f7a4b", "#ffffff"], ["Arepas Doña Rosa", "#f2b81d", "#3a1a05"],
  ["Barber Shop Kike", "#1b2a44", "#f4f1e8"], ["Caribe Phones", "#0e5fa8", "#ffffff"], ["Fresh Fish Marina", "#14707c", "#ffffff"], ["Café Ávila", "#3a2418", "#f3d9a4"],
  ["Auto Parts Litoral", "#26282b", "#f6c414"], ["Beauty Salon Mary", "#a83a74", "#ffffff"], ["Toy Shop El Faro", "#5a1530", "#f2d27a"], ["Hardware El Tornillo", "#d4611c", "#ffffff"],
  ["Ice Cream Copito", "#e9f3f4", "#c02a6b"], ["Books & Paper", "#2f4f3f", "#f1ece0"], ["Sports Vargas", "#1f3f94", "#f6c414"], ["Pizza del Puerto", "#1f6b34", "#ffffff"],
];
const [COLUMNS, ROWS, WIDE, SIGN, FRONT] = [4, 4, 512, 96, 416]; // píxeles: en cada casilla, el rótulo arriba y la vitrina debajo
const TILE = SIGN + FRONT;
const [WIDTH, SIGN_TALL, FRONT_TALL] = [2.9, 0.55, 2.3]; // m

function atlas(lit: boolean) {
  const random = randomFrom(37);
  return canvasTexture(COLUMNS * WIDE, ROWS * TILE, (g) => {
    if (lit) { g.fillStyle = "#000"; g.fillRect(0, 0, COLUMNS * WIDE, ROWS * TILE); }
    SHOPS.forEach(([name, background, colour], n) => {
      g.save();
      g.translate((n % COLUMNS) * WIDE, Math.floor(n / COLUMNS) * TILE);
      g.beginPath(); g.rect(0, 0, WIDE, TILE); g.clip();
      if (!lit) { g.fillStyle = background; g.fillRect(0, 0, WIDE, SIGN); }
      g.fillStyle = lit ? "#6b6250" : colour;
      g.font = "700 50px Arial"; g.textAlign = "center";
      g.fillText(name, WIDE / 2, 66, WIDE - 30);
      g.translate(0, SIGN);
      const room = g.createLinearGradient(0, 0, 0, FRONT);
      room.addColorStop(0, lit ? "#8a6a3c" : "#f0d6a2"); room.addColorStop(1, lit ? "#2a1d10" : "#6d5236");
      g.fillStyle = room; g.fillRect(0, 0, WIDE, FRONT);
      for (let shelf = 0; shelf < 4; shelf++) { // estantes con mercancía
        const y = 96 + shelf * 72;
        g.fillStyle = lit ? "#1c1209" : "#5a3d22"; g.fillRect(16, y, 300, 7);
        for (let x = 20; x < 300;) {
          const [w, h] = [12 + random() * 20, 24 + random() * 30];
          const hue = Math.floor(random() * 360);
          g.fillStyle = `hsl(${hue} 55% ${lit ? 16 : 48}%)`; g.fillRect(x, y - h, w, h);
          x += w + 3;
        }
      }
      if (!lit) {
        g.fillStyle = "#20262b"; g.fillRect(338, 40, 158, FRONT); // puerta de vidrio
        g.fillStyle = "#c39a62"; g.fillRect(350, 54, 134, FRONT);
        g.fillStyle = "#d9dde0"; g.fillRect(358, 210, 8, 70);
        g.fillStyle = "#f7f4ea"; g.fillRect(384, 120, 66, 34); g.fillStyle = "#0f7a4b"; g.font = "700 22px Arial"; g.fillText("OPEN", 417, 145);
        g.strokeStyle = "#2b2f33"; g.lineWidth = 12; g.strokeRect(6, 6, WIDE - 12, FRONT + 10);
        g.fillStyle = "#2b2f33"; g.fillRect(168, 0, 7, FRONT); g.fillRect(328, 0, 10, FRONT);
        g.fillStyle = "rgba(214,233,244,.2)"; // reflejo del cielo
        g.beginPath(); g.moveTo(30, 0); g.lineTo(150, 0); g.lineTo(20, FRONT); g.lineTo(-90, FRONT); g.fill();
      }
      g.restore();
    });
  });
}

export type Shop = { x: number; y: number; z: number; /** Giro de la pared. */ turn: number; wide: number; shop: number };

export function addShops(scene: THREE.Scene, shops: Shop[], chunk: number, far: number) {
  const material = new THREE.MeshStandardMaterial({ map: atlas(false), emissive: 0xffffff, emissiveMap: atlas(true), roughness: 0.35 });
  const panel = (tall: number, wide: number, up: number, out: number, n: number, top: number, bottom: number) => {
    const geometry = new THREE.PlaneGeometry(wide, tall).translate(0, up + tall / 2, out);
    const uv = geometry.getAttribute("uv");
    const [column, row] = [n % COLUMNS, Math.floor(n / COLUMNS)];
    for (let i = 0; i < uv.count; i++) {
      const down = uv.getY(i) > 0.5 ? top : bottom;
      uv.setXY(i, (column + uv.getX(i)) / COLUMNS, 1 - (row * TILE + down) / (ROWS * TILE));
    }
    return geometry;
  };
  for (const [key, group] of Map.groupBy(shops, (s) => `${Math.floor(s.x / chunk)},${Math.floor(s.z / chunk)}`)) {
    const [position, normal, uvs]: number[][] = [[], [], []];
    for (const { x, y, z, turn, wide, shop } of group) {
      for (const flat of [panel(SIGN_TALL, WIDTH * wide, FRONT_TALL + 0.06, 0.24, shop, 0, SIGN), panel(FRONT_TALL, WIDTH * wide, 0.02, 0.12, shop, SIGN, TILE)]) {
        const geometry = flat.rotateY(turn).translate(x, y, z).toNonIndexed();
        position.push(...geometry.getAttribute("position").array);
        normal.push(...geometry.getAttribute("normal").array);
        uvs.push(...geometry.getAttribute("uv").array);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    const [cx, cz] = key.split(",").map((n) => (Number(n) + 0.5) * chunk);
    mesh.userData = { far, x: cx, z: cz };
    scene.add(mesh);
  }
}

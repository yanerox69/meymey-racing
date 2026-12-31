// Recorta los retratos de las casillas de las láminas de personajes y pone negros el cabello y la barba de Yanero.
// node scripts/super-f1/retratos.mjs <carpeta de las láminas>
import { join } from "node:path";
import sharp from "sharp";

const FROM = process.argv[2];
const TO = "public/sites/super-f1/retratos";
const SIZE = 320;
const WIDTH = 2000; // ancho de lámina en el que están medidos los recortes: [archivo, x, y, lado]
const SHEETS = {
  toby: ["109f3062", 90, 120, 395], coco: ["ee06d58e", 87, 235, 360], lucy: ["32a636c8", 107, 40, 290], yanero: ["895315ca", 168, 40, 290], robi: ["3e492275", 75, 140, 430],
  nina: ["e7370d5c", 67, 215, 470], mimi: ["150ef7dc", 87, 290, 400], meymey: ["99d30f1f", 47, 235, 480], honguito: ["c7715b26", 45, 275, 510], naranjito: ["a42e4bc0", 113, 178, 360], akan: ["d7080b02", 1052, 108, 396], puky: ["puky", 123, 200, 442],
};
const { readdirSync } = await import("node:fs");
const files = readdirSync(FROM);
const ramp = (from, to, v) => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };

/** Oscurece lo gris de la cabeza: ni la piel (tiene color), ni el fondo (más claro), ni los ojos, ni la camiseta. */
function blacken(data, wide) {
  const EYES = [[0.379, 0.527], [0.617, 0.527]];
  for (let i = 0; i < data.length; i += 3) {
    const [x, y] = [((i / 3) % wide) / wide, Math.floor(i / 3 / wide) / wide];
    if (y > 0.925 || EYES.some(([ex, ey]) => ((x - ex) / 0.092) ** 2 + ((y - ey) / 0.066) ** 2 < 1)) continue;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const light = (r + g + b) / 3;
    const grey = 1 - ramp(26, 58, Math.max(r, g, b) - Math.min(r, g, b));
    const inside = ((x - 0.5) / 0.29) ** 2 + ((y - 0.5) / 0.45) ** 2 < 1; // dentro de la cabeza no hay fondo: también las canas brillantes
    const cover = grey * (inside ? 1 : 1 - ramp(188, 206, light));
    const dark = 7 + (light / 190) ** 1.7 * 62;
    for (const [n, warm] of [[0, 1], [1, 0.97], [2, 1.03]]) data[i + n] = Math.round(data[i + n] * (1 - cover) + dark * warm * cover);
  }
}
for (const [id, [start, x, y, side]] of Object.entries(SHEETS)) {
  const sheet = sharp(join(FROM, files.find((f) => f.startsWith(`image-${start}`))));
  const scale = (await sheet.metadata()).width / WIDTH;
  const { data, info } = await sheet.extract({ left: Math.round(x * scale), top: Math.round(y * scale), width: Math.round(side * scale), height: Math.round(side * scale) }).resize(SIZE, SIZE, { kernel: "lanczos3" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (id === "yanero") blacken(data, info.width);
  await sharp(data, { raw: info }).webp({ quality: 88 }).toFile(join(TO, `${id}.webp`));
}
const ids = Object.keys(SHEETS);
if (process.argv[3]) await sharp({ create: { width: SIZE * 6, height: SIZE * 2, channels: 3, background: "white" } }).composite(ids.map((id, n) => ({ input: join(TO, `${id}.webp`), left: (n % 6) * SIZE, top: Math.floor(n / 6) * SIZE }))).png().toFile(process.argv[3]);

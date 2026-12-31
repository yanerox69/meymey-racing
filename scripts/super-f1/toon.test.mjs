// node --test scripts/super-f1/toon.test.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({ resolve: (name, context, next) => next(/^\.\/\w+$/.test(name) ? `${name}.ts` : name, context) });
const { buildFrom, CHARACTERS, PARTS, rivalsOf, ROSTER, SLOTS } = await import("../../src/components/sites/super-f1/roster.ts");
const { buildMonoplaza } = await import("../../src/components/sites/super-f1/monoplaza.ts");
const { buildToon, cheer, speak, stepToon } = await import("../../src/components/sites/super-f1/toon.ts");
const { bodyShape, EARS, legShape, restingShape, shirtShape } = await import("../../src/components/sites/super-f1/folk.ts");
const { driverGeometry } = await import("../../src/components/sites/super-f1/sedan.ts");
const { parseSaved } = await import("../../src/components/sites/super-f1/saved.ts");
const { Box3, Vector3 } = await import("three");

const sizeOf = (thing) => { thing.updateMatrixWorld(true); const box = new Box3().setFromObject(thing); return { box, size: box.getSize(new Vector3()) }; };
const finite = (geometry) => assert.ok(geometry.getAttribute("position").array.every(Number.isFinite) && geometry.getAttribute("color"));

test("son doce y cada uno tiene su número, su nombre y su coche", () => {
  assert.equal(CHARACTERS.length, 12);
  for (const key of ["name", "number", "car"]) assert.equal(new Set(CHARACTERS.map((id) => ROSTER[id][key])).size, 12, key);
  assert.equal(new Set(CHARACTERS.map((id) => JSON.stringify(ROSTER[id].build))).size, 12, "dos coches iguales");
  for (const id of CHARACTERS) assert.ok(!rivalsOf(id).includes(id) && new Set(rivalsOf(id)).size === 11);
});
for (const id of CHARACTERS) test(`${ROSTER[id].name} y su coche se arman con tamaño de verdad`, () => {
  const { car, wheels } = buildMonoplaza(id);
  const { box, size } = sizeOf(car);
  assert.ok(size.x > 3 && size.x < 7 && size.z > 1.4 && size.z < 3 && size.y < 3, `mide ${size.toArray().map((n) => n.toFixed(2))}`);
  assert.ok(Math.abs(box.min.y) < 0.12, `ruedas a ${box.min.y.toFixed(2)} m del suelo`);
  assert.equal(wheels.length, 4);
  const person = buildToon(id);
  stepToon(person, 2, 1, 1, false); speak(person, 1); cheer(person, 1, 0);
  const tall = sizeOf(person.figure).size.y;
  assert.ok(tall > 1.1 && tall < 2.4, `mide ${tall.toFixed(2)} m`);
});
test("cada piloto tiene su retrato para la casilla", () => {
  for (const id of CHARACTERS) assert.ok(existsSync(new URL(`../../public/sites/super-f1/retratos/${id}.webp`, import.meta.url)), id);
});
test("todas las piezas encajan en cualquier coche", () => {
  for (const slot of SLOTS) for (const pick of Object.keys(PARTS[slot])) assert.ok(sizeOf(buildMonoplaza("yanero", { ...ROSTER.yanero.build, [slot]: pick }).car).size.x > 3, pick);
});
test("los paseantes y conductores se arman", () => {
  for (const shape of [shirtShape(), legShape(), driverGeometry(), ...EARS.flatMap((ears) => [bodyShape(ears), ...["de pie", "sentado", "tumbado"].map((pose) => restingShape(pose, ears))])]) finite(shape);
});
test("un guardado roto o ajeno vuelve a los valores de fábrica, con Yanero de piloto", () => {
  for (const text of [null, "", "{", "[]", "5", '{"who":"otro","money":"x","done":[1,"nada"],"builds":{"meymey":{"morro":"raro"}}}']) {
    const saved = parseSaved(text);
    assert.deepEqual([saved.who, saved.money, saved.done, saved.muted], ["yanero", 0, [], false]);
    assert.deepEqual(saved.builds.meymey, ROSTER.meymey.build);
  }
  assert.equal(buildFrom("robi", { morro: "pico" }).morro, "pico");
});

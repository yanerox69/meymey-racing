// node --test scripts/super-f1/coast.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({ resolve: (name, context, next) => next(/^\.\/\w+$/.test(name) ? `${name}.ts` : name, context) });
const { alongShore, umbrellaRow, vendorsOf } = await import("../../src/components/sites/super-f1/coast.ts");
const { crossings, sample, streetSigns } = await import("../../src/components/sites/super-f1/streets.ts");
const { chat, LINES, SILENCE, stepSpeech } = await import("../../src/components/sites/super-f1/voices.ts");
const { createWorld } = await import("../../src/components/sites/super-f1/world.ts");
const { CALM, punch, stepBrawl } = await import("../../src/components/sites/super-f1/brawl.ts");
const { cuesBetween } = await import("../../src/components/sites/super-f1/sound.ts");
const { newGame } = await import("../../src/components/sites/super-f1/game.ts");

const world = createWorld(JSON.parse(readFileSync("public/sites/super-f1/pista.json", "utf8")));
const { data } = world;
const QUIET = 10; // s de silencio: ya se puede saludar

test("sombrillas y puestos van en la arena seca, sin pisarse", () => {
  const [umbrellas, vendors] = [umbrellaRow(data), vendorsOf(data)];
  assert.ok(umbrellas.length > 60 && vendors.length > 8, `${umbrellas.length} sombrillas, ${vendors.length} puestos`);
  for (const spot of [...umbrellas, ...vendors]) assert.ok(spot.z > 0.9 && spot.z < 5 && Number.isFinite(spot.turn));
  assert.deepEqual(alongShore({ ...data, superficies: [] }, 10, 5), []);
});
test("una parada en cada boca de calle, y ninguna señal sobre otra calzada", () => {
  const cross = { tramos: [], vias: [{ ancho: 8, puntos: [[-100, 0], [100, 0]] }, { ancho: 6, puntos: [[0, 0], [0, 100]] }] };
  const { signs, stops } = streetSigns(cross);
  assert.equal(stops.length, 1);
  const [stop] = signs.filter((s) => s.kind === "stop");
  assert.ok(stop.north === -1 && stop.x < 0 && stop.y > 4, "a la derecha de quien baja hacia el cruce");
  assert.ok(signs.every((s) => Math.abs(s.y) > 4 && (Math.abs(s.x) > 3 || s.y < 0)));
  const crosses = crossings(cross);
  assert.ok(crosses(0, 0, 50) && !crosses(1, 0, 50), "la propia calle no cuenta como cruce");
  assert.equal(sample([[0, 0], [0, 0.2]]).length, 0);
});
test("a pie saluda el vecino cercano y pregona el puesto; en coche o huyendo, nadie", () => {
  const free = { ...newGame(world, { money: 0, done: [] }), walkers: [], driving: null, wanted: 0 };
  const walker = (id, away) => ({ id, x: free.me.x + away, y: free.me.y });
  assert.equal(chat(free, QUIET, []), null);
  assert.match(chat({ ...free, walkers: [walker(3, 4)] }, QUIET, []), /^saludo-\d/);
  assert.match(chat({ ...free, walkers: [walker(4, 4)] }, QUIET, []), /^saludo-\d/);
  assert.equal(chat({ ...free, walkers: [walker(3, 20)] }, QUIET, []), null);
  assert.equal(chat(free, QUIET, [free.me]), "venta-1");
  assert.equal(chat(free, 1, [free.me]), null);
  for (const busy of [{ driving: 1 }, { wanted: 1 }, { act: "copa" }]) assert.equal(chat({ ...free, ...busy }, QUIET, [free.me]), null);
  const said = stepSpeech({ ...SILENCE, at: QUIET }, free, free, 0.1, [free.me]);
  assert.ok(LINES[said.id].text.includes("Empanadas"));
});

/** Golpea sin parar; `also` cambia el juego antes de cada paso. */
function brawl(game, seconds, punching = true) {
  let [state, struck, downs, mine] = [game, 0, 0, 0];
  for (let t = 0; t < seconds; t += 1 / 30) {
    const before = punching ? punch(state) : state;
    const step = stepBrawl(before, 1 / 30);
    struck += Number(step.struck);
    if (step.game.walkers[0]?.fight?.down && !before.walkers[0]?.fight?.down) downs++;
    if (step.game.fight.down && !before.fight.down) mine++;
    state = step.game;
  }
  return { state, struck, downs, mine };
}
test("tres puñetazos tumban; se levanta con miedo, y quien no tiene a nadie cerca golpea el aire", () => {
  const free = { ...newGame(world, { money: 0, done: [] }), driving: null, walkers: [] };
  const near = (id) => ({ ...free, walkers: [{ id, x: free.me.x + 1.1, y: free.me.y, z: free.me.z, heading: 0, s: 5, way: 1 }] });
  assert.equal(brawl(free, 2).struck, 0);
  const woman = brawl(near(4), 1.6);
  assert.ok(woman.struck === 3 && woman.downs === 1 && woman.mine === 0);
  assert.equal(woman.state.walkers[0].fight.mood, "afraid");
  // Un golpe basta para que un hombre conteste; si nadie se defiende, acaba tumbando a quien juega.
  const angry = brawl(near(3), 0.45).state;
  assert.equal(angry.walkers[0].fight.mood, "angry");
  assert.equal(brawl(angry, 9, false).mine, 1);
  const hit = brawl(near(3), 0.2).state;
  assert.ok(cuesBetween({ ...hit, walkers: near(3).walkers }, hit).includes("golpe"));
  for (const busy of [{ driving: 1 }, { act: "copa" }, { crouch: true }]) assert.equal(punch({ ...near(3), ...busy }).fight, CALM);
});

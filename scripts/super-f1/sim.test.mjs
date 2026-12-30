// node --test scripts/super-f1/sim.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { advance, PIT_LANE, speedLimits, start, TANK } from "../../src/components/sites/super-f1/sim.ts";

const track = JSON.parse(readFileSync("public/sites/super-f1/pista.json", "utf8"));
const legs = track.tramos.filter((l) => l.parada === undefined);
const airport = track.tramos.find((l) => l.parada !== undefined);
const [down, up] = ["bajada", "subida"].map((id) => legs.find((l) => l.id === id));
const base = { topSpeed: 91, wearFactor: 1, pitStop: 2.6, compound: "medio", laps: 1, autoPit: false };
const run = (over = {}, use = legs) => {
  const setup = { ...base, ...over };
  const limits = use.map((leg) => speedLimits(leg, setup.topSpeed));
  let state = start();
  for (let i = 0; i < 20_000 && !state.end; i++) state = advance(state, use, limits, setup, 1);
  return state;
};

test("una vuelta termina con tiempos y consumos creíbles", () => {
  const s = run();
  console.log(`vuelta ${s.time.toFixed(0)} s, media ${((s.distance / s.time) * 3.6).toFixed(0)} km/h, gasolina ${(TANK - s.fuel).toFixed(1)} kg, desgaste ${(s.wear * 100).toFixed(0)} %`);
  assert.equal(s.end, "meta");
  assert.ok(s.distance > 35_000 && s.wear > 0.1 && s.wear < 1 && s.fuel > 0 && s.fuel < TANK);
});
test("subir gasta más gasolina que bajar", () => {
  assert.ok(run({}, [up]).fuel < run({}, [down]).fuel);
});
test("la parada cambia cauchos y suma su tiempo", () => {
  const without = run({ laps: 4 });
  const withStop = run({ laps: 4, autoPit: true });
  const slowStop = run({ laps: 4, autoPit: true, pitStop: 4 });
  assert.equal(without.stops, 0);
  assert.ok(withStop.stops >= 1 && withStop.wear < without.wear);
  assert.ok(slowStop.time > withStop.time && PIT_LANE > 0);
});
test("peor trato de cauchos desgasta más y menos velocidad punta tarda más", () => {
  assert.ok(run({ wearFactor: 1.3 }).wear > run().wear);
  assert.ok(run({ topSpeed: 85 }).time > run().time);
});
test("la misión recoge a la pasajera una vez y termina en Caracas", () => {
  const trip = [down, airport, up];
  const without = run({}, trip);
  const mission = run({ boarding: 8 }, trip);
  assert.equal(mission.end, "meta");
  assert.ok(mission.aboard && !without.aboard);
  assert.ok(Math.abs(mission.time - without.time - 8) < 3 && mission.stops === 0);
});
test("sin gasolina el coche se para", () => {
  assert.equal(run({ laps: 60, autoPit: true }).end, "sin gasolina");
});
const drive = (controls, seconds, use = legs, from = start()) => {
  const limits = use.map((leg) => speedLimits(leg, base.topSpeed));
  let state = from;
  for (let i = 0; i < seconds * 20 && !state.end; i++) state = advance(state, use, limits, base, 0.05, typeof controls === "function" ? controls(state) : controls);
  return state;
};
const idle = { gas: false, brake: false, steer: 0 };
test("a mano: acelera, frena hasta parar y obedece al volante", () => {
  const flat = [{ z: Array(400).fill(0), curvatura: Array(400).fill(0), carriles: Array(400).fill(2) }];
  assert.equal(drive(idle, 3, flat).distance, 0);
  const fast = drive({ ...idle, gas: true }, 5, flat);
  assert.ok(fast.v > 40);
  assert.equal(drive({ ...idle, brake: true }, 4, flat, fast).v, 0);
  assert.ok(drive({ ...idle, gas: true, steer: 1 }, 1, flat, fast).side > fast.side);
  assert.ok(drive({ ...idle, gas: true, steer: -1 }, 1, flat, fast).side < fast.side);
});
test("a mano: a fondo sin girar roza la defensa pero no se sale de la vía", () => {
  let scraped = false;
  drive((s) => {
    scraped ||= s.scraping;
    assert.ok(Math.abs(s.side) <= 12 && Number.isFinite(s.v));
    return { ...idle, gas: true };
  }, 120);
  assert.ok(scraped);
});
test("a mano: corrigiendo con el volante se completa la vuelta", () => {
  const limits = legs.map((leg) => speedLimits(leg, base.topSpeed));
  const s = drive((c) => {
    const limit = limits[c.leg][Math.min(limits[c.leg].length - 1, Math.floor(c.s / 10) + 1)];
    return { gas: c.v < limit * 0.85, brake: c.v > limit * 0.95, steer: Math.max(-1, Math.min(1, -1 - c.side)) };
  }, 1500);
  assert.equal(s.end, "meta");
});
test("a mano: el coche se detiene solo donde espera la pasajera", () => {
  const limits = [speedLimits(airport, base.topSpeed)];
  const setup = { ...base, boarding: 8 };
  let state = { ...start(), s: airport.parada * 10 - 600, v: 60 };
  let before = state;
  for (let i = 0; i < 1200 && !state.aboard; i++) {
    before = state;
    state = advance(state, [airport], limits, setup, 0.05, { ...idle, gas: true });
  }
  assert.ok(state.aboard && state.pit > 0);
  assert.ok(before.v < 8, `llegó a ${before.v} m/s`);
});

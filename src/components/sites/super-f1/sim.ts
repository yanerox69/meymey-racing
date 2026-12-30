// Simulación del coche en la pista. Los coeficientes son estimaciones para entrenar, no telemetría real.

export type Leg = { z: number[]; curvatura: number[]; carriles: number[]; parada?: number };
/** Mandos de quien maneja; sin ellos conduce el piloto automático. `steer`: 1 izquierda, -1 derecha. */
export type Controls = { gas: boolean; brake: boolean; steer: number };
export type Compound = "blando" | "medio" | "duro";
export const COMPOUNDS: Record<Compound, { life: number; grip: number }> = {
  blando: { life: 90_000, grip: 1.04 },
  medio: { life: 130_000, grip: 1 },
  duro: { life: 180_000, grip: 0.96 },
};
/** Lo que aportan las piezas y habilidades elegidas. */
export type Setup = {
  topSpeed: number; // m/s
  wearFactor: number; // 1 = desgaste medio
  pitStop: number; // s parado
  compound: Compound;
  laps: number;
  autoPit: boolean;
  boarding?: number; // s parado para que suba la pasajera
};
export type SimState = {
  leg: number;
  s: number; // metros recorridos del tramo
  v: number; // m/s
  throttle: number; // 0-1
  braking: boolean;
  wear: number; // 0-1
  fuel: number; // kg
  time: number;
  lap: number;
  lapStart: number;
  lapTimes: number[];
  stops: number;
  pit: number; // s que faltan en boxes
  pitRequested: boolean;
  aboard: boolean; // la pasajera ya subió o está subiendo
  distance: number;
  side: number; // m a la izquierda del centro de la vía
  drift: number; // m/s hacia la izquierda
  yaw: number; // rad que el morro apunta a la izquierda de la vía
  scraping: boolean; // roza la defensa
  end: "meta" | "sin gasolina" | null;
};

export const STEP = 10; // m entre puntos de la pista
export const START_AT = 20; // m: antes de ahí el coche asomaría fuera del asfalto
export const TANK = 70; // kg, carga aproximada de 2026
export const PIT_LANE = 20; // s de entrar y salir de boxes
export const AUTO_PIT_WEAR = 0.6;
const GRAVITY = 9.81;
const LATERAL = 30; // m/s², unas 3 g
const BRAKING = 35;
const TRACTION = 13;
const POWER = 940; // W/kg
const FUEL_FLOW = 0.0195; // kg/s a fondo (unos 70 kg/h)
const END_SPEED = 22; // para enlazar un tramo con el siguiente
const TICK = 0.05;
const LANE = 3.5;
const CAR_HALF = 1;
const OUTWARD = 0.12; // parte de la fuerza de la curva que hay que corregir con el volante

export const widthOf = (lanes: number) => Math.max(2, lanes) * LANE + 1.5;
/** Centro del carril que toca la línea central por la derecha. */
const laneCentre = (lanes: number) => (Math.max(2, lanes) % 2 ? 0 : -LANE / 2);

/** Velocidad máxima en cada punto: la permite la curva y deja frenar para la siguiente. */
export function speedLimits(leg: Leg, topSpeed: number): number[] {
  const limits = leg.curvatura.map((k) => Math.min(topSpeed, Math.sqrt(LATERAL / Math.max(Math.abs(k), 1e-6))));
  limits[limits.length - 1] = Math.min(limits[limits.length - 1], END_SPEED);
  if (leg.parada !== undefined) limits[leg.parada] = 2;
  for (let i = limits.length - 2; i >= 0; i--) limits[i] = Math.min(limits[i], Math.sqrt(limits[i + 1] ** 2 + 2 * BRAKING * STEP));
  return limits;
}

export const start = (leg = 0): SimState => ({
  leg, s: START_AT, v: 0, throttle: 0, braking: false, wear: 0, fuel: TANK, time: 0, lap: 1, lapStart: 0, lapTimes: [], stops: 0,
  pit: 0, pitRequested: false, aboard: false, distance: 0, side: 0, drift: 0, yaw: 0, scraping: false, end: null,
});

export const gripOf = (wear: number, compound: Compound) => COMPOUNDS[compound].grip * (1 - 0.35 * Math.min(wear, 1.2) ** 2);

function nextLeg(state: SimState, legs: Leg[], setup: Setup): SimState {
  const lapDone = state.leg === legs.length - 1;
  const lapTimes = lapDone ? [...state.lapTimes, state.time - state.lapStart] : state.lapTimes;
  if (lapDone && state.lap >= setup.laps) return { ...state, lapTimes, v: 0, throttle: 0, braking: false, end: "meta" };
  // Los boxes están en Caracas, al cerrar la vuelta.
  const stop = lapDone && (state.pitRequested || (setup.autoPit && state.wear >= AUTO_PIT_WEAR));
  return {
    ...state,
    leg: lapDone ? 0 : state.leg + 1,
    s: START_AT,
    lap: state.lap + (lapDone ? 1 : 0),
    lapStart: lapDone ? state.time : state.lapStart,
    lapTimes,
    ...(stop && { pit: PIT_LANE + setup.pitStop, pitRequested: false, stops: state.stops + 1, wear: 0, v: 0, throttle: 0 }),
  };
}

/** Volante: el coche gira respecto a la vía, la curva lo empuja hacia fuera y la defensa lo frena. */
function steer(state: SimState, leg: Leg, i: number, controls: Controls, grip: number, dt: number) {
  const reach = Math.min(0.3, 9 / Math.max(state.v, 1)); // cuanto más rápido, menos gira
  const yaw = state.yaw + (controls.steer * reach - state.yaw) * Math.min(1, 7 * dt);
  const pull = state.v ** 2 * leg.curvatura[i];
  const slide = Math.max(0, Math.abs(pull) - LATERAL * grip) * 0.25; // sin agarre, se va recto
  const drift = state.v * Math.sin(yaw) - pull * OUTWARD - Math.sign(pull) * slide;
  const edge = widthOf(leg.carriles[i]) / 2 - CAR_HALF - 0.1;
  const wanted = state.side + drift * dt;
  const side = Math.max(-edge, Math.min(edge, wanted));
  const scraping = side !== wanted && state.v > 1;
  return { yaw, side, scraping, drift: side === wanted ? drift : 0 };
}

function tick(state: SimState, legs: Leg[], limits: number[][], setup: Setup, dt: number, controls?: Controls): SimState {
  if (state.end) return state;
  if (state.pit > 0) return { ...state, pit: Math.max(0, state.pit - dt), time: state.time + dt };
  const leg = legs[state.leg];
  const last = leg.z.length - 1;
  const i = Math.min(last - 1, Math.floor(state.s / STEP));
  const target = limits[state.leg][Math.min(last, i + 1)] * Math.sqrt(gripOf(state.wear, setup.compound));
  const slope = (leg.z[Math.min(last, i + 3)] - leg.z[Math.max(0, i - 3)]) / ((Math.min(last, i + 3) - Math.max(0, i - 3)) * STEP);
  const drag = (POWER / setup.topSpeed ** 3) * state.v ** 2 + GRAVITY * slope;
  const push = Math.min(TRACTION, POWER / Math.max(state.v, 1));
  // Manejando a mano solo se frena por ti para no pasarte de la pasajera.
  const toStop = setup.boarding && !state.aboard && leg.parada !== undefined ? leg.parada * STEP - state.s : Infinity;
  const mustStop = state.v ** 2 > 4 + 2 * BRAKING * 0.8 * Math.max(0, toStop - 5);
  const wanted = !controls ? (target - state.v) / dt + drag : controls.brake || mustStop ? -BRAKING : controls.gas ? push : -1; // aceleración que se pide
  const braking = wanted < -2;
  const throttle = Math.min(1, Math.max(0, wanted / push));
  const engine = braking || controls ? Math.max(wanted, -BRAKING) : throttle * push;
  const line = controls
    ? steer(state, leg, i, controls, gripOf(state.wear, setup.compound), dt)
    : { side: state.side + (laneCentre(leg.carriles[i]) - state.side) * Math.min(1, dt), yaw: 0, drift: 0, scraping: false };
  const free = state.v + (engine - drag) * dt;
  const v = controls ? Math.max(toStop < 30 ? 2 : 0, free * (line.scraping ? 1 - 1.2 * dt : 1)) : Math.max(1, Math.min(free, Math.max(target, state.v)));
  const moved = v * dt;
  const lateral = Math.min(1, (v ** 2 * Math.abs(leg.curvatura[i])) / LATERAL);
  const wear = state.wear + (moved / COMPOUNDS[setup.compound].life) * setup.wearFactor * (0.8 + 1.2 * lateral + (braking ? 1 : 0));
  const fuel = Math.max(0, state.fuel - FUEL_FLOW * throttle * dt);
  const next = { ...state, ...line, s: state.s + moved, v, throttle, braking, wear, fuel, time: state.time + dt, distance: state.distance + moved };
  if (fuel === 0) return { ...next, v: 0, throttle: 0, end: "sin gasolina" };
  if (setup.boarding && !next.aboard && leg.parada !== undefined && next.s >= leg.parada * STEP) return { ...next, v: 0, throttle: 0, aboard: true, pit: setup.boarding };
  return next.s >= last * STEP ? nextLeg(next, legs, setup) : next;
}

/** Avanza `seconds` en pasos cortos, para que ir a ×10 dé el mismo resultado que ir a ×1. */
export function advance(state: SimState, legs: Leg[], limits: number[][], setup: Setup, seconds: number, controls?: Controls): SimState {
  let next = state;
  for (let done = 0; done < seconds - 1e-9; done += TICK) next = tick(next, legs, limits, setup, TICK, controls);
  return next;
}

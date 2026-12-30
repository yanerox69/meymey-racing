// Pelea a puñetazos: quién golpea, quién se tambalea, quién cae y quién huye. Nadie muere: el que cae se levanta.
import type { Game } from "./game";

/** Tiempos en segundos que quedan de cada cosa; en cero, no pasa nada. */
export type Fighter = {
  swing: number; /** Brazo del puñetazo en curso: 1, el derecho. */ arm: 1 | -1; hurt: number; down: number;
  /** Golpes recibidos seguidos, y hace cuánto fue el último. */ hits: number; since: number;
  /** Hasta que pueda volver a golpear. */ ready: number; mood: "calm" | "angry" | "afraid";
};
export const CALM: Fighter = { swing: 0, arm: -1, hurt: 0, down: 0, hits: 0, since: 0, ready: 0, mood: "calm" };
export const SWING = 0.42;
const IMPACT = 0.24; // s que faltan del puñetazo cuando toca
export const HURT = 0.45;
export const DOWN = 3.2;
const [REACH, HELP, CLOSE] = [1.55, 2.6, 1.05]; // m: alcance del puño, desde dónde da un paso hacia el otro, y dónde se para
const [WALKER_HITS, MY_HITS] = [3, 5]; // golpes que tumban
const RECOVER = 6; // s sin recibir para olvidar los golpes
const [ANSWER, GIVE_UP, SAFE] = [1.15, 5, 30]; // s entre golpes del otro, y m a los que se rinde y a los que ya no huye

const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const tick = (f: Fighter, dt: number): Fighter => {
  const less = (value: number) => Math.max(0, value - dt);
  return { ...f, swing: less(f.swing), hurt: less(f.hurt), down: less(f.down), ready: less(f.ready), since: f.since + dt, hits: f.since > RECOVER ? 0 : f.hits };
};
const struck = (f: Fighter, most: number): Fighter => (f.hits + 1 >= most ? { ...f, swing: 0, hurt: 0, hits: 0, since: 0, down: DOWN } : { ...f, swing: 0, hurt: HURT, hits: f.hits + 1, since: 0 });
/** El puño toca en este paso. */
const lands = (before: Fighter, after: Fighter) => before.swing > IMPACT && after.swing <= IMPACT && after.swing > 0;

/** A quien alcanza: el más cercano que esté de pie. shortcut: bañistas y vendedores no pelean, hasta que sean peatones de verdad. */
export function rivalOf(game: Game, reach = HELP) {
  const near = game.walkers.filter((w) => !w.fight?.down && far(w, game.me) < reach && Math.abs(w.z - game.me.z) < 1.2);
  return near.length ? near.reduce((a, b) => (far(b, game.me) < far(a, game.me) ? b : a)) : null;
}
export function punch(game: Game): Game {
  const { swing, hurt, down, arm } = game.fight;
  if (game.driving !== null || game.act || game.race || game.crouch || swing || hurt || down) return game;
  return { ...game, fight: { ...game.fight, swing: SWING, arm: arm === 1 ? -1 : 1 } };
}
/** Mientras golpea, se tambalea o está en el suelo no camina; al golpear da un paso hacia el otro. */
export function footwork(game: Game): { dx: number; dy: number } | null {
  const { swing, hurt, down } = game.fight;
  if (!swing && !hurt && !down) return null;
  const rival = swing > IMPACT ? rivalOf(game) : null;
  const away = rival ? far(rival, game.me) : 0;
  return rival && away > CLOSE ? { dx: (rival.x - game.me.x) / away, dy: (rival.y - game.me.y) / away } : { dx: 0, dy: 0 };
}
/** Un paso de la pelea. `struck`: quien juega acaba de pegarle a alguien. */
export function stepBrawl(game: Game, dt: number): { game: Game; struck: boolean } {
  if (game.driving !== null || game.act) return { game: game.fight === CALM ? game : { ...game, fight: CALM }, struck: false };
  if (game.fight === CALM && !game.walkers.some((w) => w.fight)) return { game, struck: false };
  let mine = tick(game.fight, dt);
  const victim = lands(game.fight, mine) ? rivalOf(game, REACH) : null;
  let taken = false;
  const walkers = game.walkers.map((w) => {
    if (!w.fight && w !== victim) return w;
    const old = w.fight ?? CALM;
    let f = tick(old, dt);
    const away = far(w, game.me);
    // Los modelos de id impar son hombres: devuelven los golpes. Las mujeres huyen, y quien cae también.
    if (w === victim) { f = struck(f, WALKER_HITS); f = { ...f, ready: 0.7, mood: f.down || w.id % 2 === 0 ? "afraid" : "angry" }; }
    if (f.mood === "angry" && (away > GIVE_UP || mine.down)) f = { ...f, mood: "afraid" };
    if (f.mood === "afraid" && away > SAFE) return { ...w, fight: undefined };
    if (lands(old, f) && away < REACH && !mine.down) taken = true;
    if (f.mood === "angry" && !f.hurt && !f.swing && !f.ready && away < REACH) f = { ...f, swing: SWING, ready: ANSWER, arm: f.arm === 1 ? -1 : 1 };
    const faces = f.mood === "angry" || f.hurt > 0;
    return { ...w, fight: f, heading: faces ? Math.atan2(game.me.y - w.y, game.me.x - w.x) : w.heading };
  });
  if (taken) mine = struck(mine, MY_HITS);
  return { game: { ...game, fight: mine, walkers }, struck: victim !== null };
}

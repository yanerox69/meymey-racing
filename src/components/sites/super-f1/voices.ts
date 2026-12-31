// Qué dice cada personaje y cuándo. Se lee en pantalla y, si el equipo tiene voz en inglés, también se oye.
import texts from "./dialogue.json" with { type: "json" };
import { placeIn, PODIUM } from "./race";
import { ROSTER, type CharacterId } from "./roster";
import { FINE, MISSIONS, type Act, type Game } from "./game";

export type LineId = keyof typeof texts;
export type Speaker = "piloto" | "amigo" | "rival" | "locutor" | "locutora" | "policia" | "vecina" | "vendedora";
const PACE = [0.9, 0.068]; // s que dura cada frase: un respiro y lo que tarda cada letra
export const LINES = Object.fromEntries(Object.entries(texts).map(([id, line]) => [id, { ...line, seconds: PACE[0] + line.text.length * PACE[1] }])) as Record<LineId, { who: Speaker; text: string; seconds: number }>;
const NAMES = { locutor: "Announcer", locutora: "Commentator", policia: "Police", vecina: "A friend", vendedora: "Vendor" };
/** Qué personaje de los doce habla, si es uno de ellos. */
export function speakerOf(who: Speaker, game: Pick<Game, "who" | "pal" | "race">): CharacterId | null {
  if (who === "piloto") return game.who;
  if (who === "amigo") return game.pal;
  if (who !== "rival" || !game.race) return null;
  const { rivals, s } = game.race;
  return [...rivals].sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))[0]?.who ?? null; // el que va más cerca
}
export const nameOf = (who: Speaker, game: Pick<Game, "who" | "pal" | "race">) => {
  const id = speakerOf(who, game);
  return id ? ROSTER[id].name : who in NAMES ? NAMES[who as keyof typeof NAMES] : "Driver";
};
/** `at`: segundos que lleva la frase `id`; `turn` cambia con cada frase, aunque se repita. */
export type Speech = { id: LineId | null; at: number; turn: number; next: LineId[] };
export const SILENCE: Speech = { id: null, at: 0, turn: 0, next: [] };

const PAUSE = 0.35; // s entre frases
const CALM = 5; // s de silencio antes de que el narrador comente algo
const LULL = 13; // s de silencio que rellena la comentarista
const CLOSE = 60; // m de ventaja con los que la carrera sigue apretada
const TOP = 105; // m/s, 380 km/h
const WARNING = 320; // m antes de cada giro en U
const SCENES: Record<Act, LineId[]> = { copa: ["copa-1", "copa-2"], fresas: ["fresas-1"], hotdog: ["hotdog-1"], hotel: ["hotel-1"] };
const STARTS: Record<string, LineId[]> = { carrera: ["loc-carrera"], colonia: ["colonia-inicio"], hotel: ["caracas-inicio"] };
/** ¿Se acaba de perder la misión, por tiempo o porque ganó un rival? Dejarla no cuenta. */
export const justLost = (before: Game, after: Game) =>
  before.mission !== null && after.mission === null && after.done === before.done && Boolean((before.left ?? 1) < 0.2 || (before.race && after.race));

const FILLS: LineId[] = ["relleno-1", "rival-3", "relleno-2", "relleno-3", "rival-1", "relleno-4"];
/** Lo que comentan los locutores si nadie habla: adelantamientos, velocidad, metros que faltan y, tras `LULL` s, lo que sea. */
function comment(before: Game, after: Game, silence: number): LineId[] {
  const [was, now] = [before.race, after.race];
  if (!was || !now || after.mission === null || after.begun !== before.begun || now.s < 150 || silence < CALM) return [];
  const passed = (s: number) => was.s < s && now.s >= s;
  const lead = now.s - Math.max(...now.rivals.map((r) => r.s));
  const [from, to] = [placeIn(was), placeIn(now)];
  if (passed(now.finish - 450)) return ["final"];
  if (passed(now.finish / 2)) return ["mitad", Math.abs(lead) < CLOSE ? "cerca" : lead > 0 ? "lejos" : "detras"];
  if (before.me.speed < TOP && after.me.speed >= TOP && now.s < now.finish / 2) return ["rapido"];
  if (from > 1 && to === 1) return ["sube-1"];
  if (from > PODIUM && to <= PODIUM) return ["sube-2"];
  if (from === 1 && to > 1) return ["baja-1", "rival-2"];
  // Lejos de la mitad y del final, para no pisar esos avisos.
  const free = [now.finish / 2, now.finish - 450].every((s) => now.s > s || s - now.s > 500);
  return silence > LULL && free ? [FILLS[Math.floor(after.time / 7) % FILLS.length]] : [];
}

const [CHAT_GAP, EARSHOT, STALL_REACH] = [9, 6, 14]; // s de silencio entre saludos, y metros a los que se oye a un vecino y a un vendedor
const HELLOS: LineId[] = ["saludo-1", "saludo-2", "saludo-3"];
/** A pie y en calma, saluda el vecino más cercano o pregona el vendedor del puesto. */
export function chat(game: Game, silence: number, vendors: { x: number; y: number }[]): LineId | null {
  if (silence < CHAT_GAP || game.driving !== null || game.act || game.wanted || game.race || game.walkers.some((w) => w.fight)) return null;
  const near = (list: { x: number; y: number }[], reach: number) => list.findIndex((o) => Math.hypot(o.x - game.me.x, o.y - game.me.y) < reach);
  const stall = near(vendors, STALL_REACH);
  if (stall >= 0) return stall % 2 ? "venta-2" : "venta-1";
  return near(game.walkers, EARSHOT) < 0 ? null : HELLOS[Math.floor(game.time / CHAT_GAP) % HELLOS.length];
}
/** Frases que tocan entre dos momentos; `cut`: callan a quien estuviera hablando. */
export function linesBetween(before: Game, after: Game): { lines: LineId[]; cut: boolean } {
  // Antes que las escenas: el desafío siguiente empieza en el mismo paso en que acaba la del anterior.
  if (after.mission !== null && after.begun !== before.begun) {
    const { id, track } = MISSIONS[after.mission];
    return { lines: track === undefined ? STARTS[id] : [`loc-${id}` as LineId], cut: true };
  }
  if (after.mission !== null && MISSIONS[after.mission].goals[after.step].act === "hotel" && after.step > before.step) return { lines: ["hotel-inicio"], cut: true };
  if (after.act !== before.act) return { lines: after.act ? SCENES[after.act] : [], cut: true };
  if (before.wanted && !after.wanted && before.caught > 2) return { lines: before.money - after.money <= FINE ? ["policia-2"] : [], cut: true };
  if (justLost(before, after)) return { lines: [after.time % 2 < 1 ? "pierde-1" : "pierde-2"], cut: true };
  if (before.mission !== null && after.mission === null) return { lines: after.won ? (before.race ? ["gana-1", "gana-2"] : ["gana-2"]) : [], cut: true };
  const [was, now] = [before.race, after.race];
  if (was && now && was.wait > 0 && now.wait <= 0) return { lines: after.grand === null ? ["ya-1", ...(after.express ? [] : ["carrera-1" as const]), "carrera-2"] : after.grand % 2 ? ["ya-2", "rival-2"] : ["ya-1", "pista-inicio"], cut: false };
  if (was && now && now.marks.slice(0, -1).some((m) => was.s < m - WARNING && now.s >= m - WARNING)) return { lines: ["giro"], cut: true };
  return { lines: !before.wanted && after.wanted && after.driving !== null ? ["policia-1"] : [], cut: false };
}
export function stepSpeech(speech: Speech, before: Game, after: Game, seconds: number, vendors: { x: number; y: number }[] = []): Speech {
  const { lines: fresh, cut: scene } = linesBetween(before, after);
  const cut = scene || ((HELLOS.includes(speech.id as LineId) || Boolean(speech.id?.startsWith("venta-"))) && after.walkers.some((w) => w.fight)); // nadie saluda en plena pelea
  const waiting = cut ? fresh : [...speech.next, ...fresh];
  const at = speech.at + seconds;
  if (!cut && speech.id && at < LINES[speech.id].seconds + PAUSE) return { ...speech, at, next: waiting };
  if (!waiting.length) {
    if (speech.id) return { ...SILENCE, turn: speech.turn };
    const greeting = chat(after, speech.at, vendors);
    const [said, ...next] = greeting ? [greeting] : comment(before, after, speech.at);
    return said ? { id: said, at: 0, turn: speech.turn + 1, next } : { ...speech, at };
  }
  return { id: waiting[0], at: 0, turn: speech.turn + 1, next: waiting.slice(1) };
}
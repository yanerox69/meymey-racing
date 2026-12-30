// El karaoke del Hotel El Arroyo: «Row, Row, Row Your Boat», de dominio público, cantada a diez voces con `scripts/super-f1/musica.py`.
import type { Game } from "./game";
import type { CharacterId } from "./roster";
import { VOICES } from "./songVoices";

export const SONG = { file: "/sites/super-f1/karaoke.m4a", title: "Row, Row, Row Your Boat" };
export const SONG_SECONDS = 60;
const BEAT = 0.625; // s: 96 pulsos por minuto
/** Desde aquí cantan los diez a dos voces. */
export const CHORUS = 42.5;
const ROW = ["Row, row, row your boat,", "Gently down the stream.", "Merrily, merrily, merrily, merrily,", "Life is but a dream."];
const LINE = 2.5; // s que dura cada verso
/** Vuelta entera, sumándose verso a verso, en canon (la cola es del último grupo) y todos juntos. */
const PASSES: [from: number, lines: string[]][] = [[5, ROW], [15, ROW], [25, [...ROW, ...ROW.slice(1)]], [CHORUS, ROW]];
/** Cada verso y el segundo en que empieza. */
export const LYRICS: readonly [number, string][] = PASSES.flatMap(([from, lines]) => lines.map((text, n): [number, string] => [from + n * LINE, text]));
/** Verso que toca, un poco antes de cantarlo, o null en la entrada y el final. */
export const lyricAt = (time: number) => LYRICS.find(([at]) => time >= at - 0.3 && time < at + LINE - 0.3)?.[1] ?? null;
/** Segundos del fundido de «Fin del día». */
export const ENDING = 5;
/** Segundos de la escena que quedan al entrar a la sala. */
export const INSIDE = SONG_SECONDS + ENDING;

/** Segundo de la canción, o null si no están en la sala. */
export const songTime = (game: Pick<Game, "act" | "ceremony">) => (game.act === "hotel" && game.ceremony <= INSIDE ? INSIDE - game.ceremony : null);
/** Pulsos desde el primero de la canción; la parte entera cambia justo en el golpe. */
export const beatAt = (time: number) => time / BEAT;

const VOICE_RATE = 20; // medidas por segundo
/** Cuánto abre la boca `who` en el segundo `time`, de 0 a 1. */
export function voiceAt(time: number, who: CharacterId) {
  const at = time * VOICE_RATE - 0.5; // cada medida es el centro de su tramo
  const loud = (n: number) => Number(VOICES[who][n] ?? 0) / 9;
  const n = Math.floor(at);
  const level = loud(n) + (loud(n + 1) - loud(n)) * (at - n);
  return Math.max(0, level - 0.12) / 0.88; // por debajo es respiración o eco: boca cerrada
}

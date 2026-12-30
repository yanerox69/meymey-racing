// Lo que se guarda en el navegador: piloto, piezas de cada coche, monedas y carreras ganadas.
import { MISSIONS } from "./game";
import { buildFrom, CHARACTERS, isCharacter, type Build, type CharacterId } from "./roster";

const KEY = "meymey-racing";
export type Saved = { who: CharacterId; builds: Record<CharacterId, Build>; money: number; done: string[]; muted: boolean };

/** Lee datos guardados sin fiarse de ellos: lo que no valga vuelve a su valor de fábrica. */
export function parseSaved(text: string | null): Saved {
  let value: Record<string, unknown> = {};
  try {
    const read: unknown = JSON.parse(text ?? "{}");
    if (read && typeof read === "object") value = read as Record<string, unknown>;
  } catch {
    // Un guardado roto se descarta: se empieza de cero.
  }
  const builds = value.builds && typeof value.builds === "object" ? (value.builds as Record<string, unknown>) : {};
  return {
    who: isCharacter(value.who) ? value.who : "yanero",
    builds: Object.fromEntries(CHARACTERS.map((id) => [id, buildFrom(id, builds[id])])) as Saved["builds"],
    money: typeof value.money === "number" && Number.isFinite(value.money) ? Math.max(0, value.money) : 0,
    done: Array.isArray(value.done) ? value.done.filter((id): id is string => MISSIONS.some((m) => m.id === id)) : [],
    muted: value.muted === true,
  };
}
export function readSaved(): Saved {
  try {
    return parseSaved(localStorage.getItem(KEY));
  } catch {
    return parseSaved(null);
  }
}
export function save(saved: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Sin almacenamiento, vale hasta cerrar la página.
  }
}

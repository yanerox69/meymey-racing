// Los doce pilotos y las piezas de sus monoplazas. Todo es diseño propio: ni equipos, ni marcas, ni pinturas reales.

export const CHARACTERS = ["meymey", "mimi", "toby", "coco", "nina", "robi", "honguito", "naranjito", "lucy", "yanero", "akan", "puky"] as const;
export type CharacterId = (typeof CHARACTERS)[number];

/** Piezas intercambiables: cada hueco tiene varias formas y todas encajan entre sí. */
export const PARTS = {
  morro: { redondo: "Round", largo: "Long", pala: "Shovel", cohete: "Rocket", pico: "Beak" },
  aleron: { nube: "Cloud", hueso: "Bone", hoja: "Leaf", bigotes: "Whiskers", luna: "Moon" },
  costados: { burbuja: "Bubble", turbina: "Turbine", caja: "Box", petalo: "Petal", aleta: "Fin" },
  cola: { recta: "Straight", corazon: "Heart", alas: "Wings", arco: "Arch", doble: "Double" },
  adorno: {
    perro: "Puppy ears", gato: "Kitten ears", oso: "Bear ears", ardilla: "Squirrel tail", conejo: "Bunny ears",
    antena: "Robot antenna", seta: "Mushroom hat", dragon: "Dragon wings", trenza: "Braid and bow", placa: "Silver plate", gorro: "Pompom beanie", rizo: "Curly tail",
  },
} as const;
export type Slot = keyof typeof PARTS;
export type Build = { [S in Slot]: keyof (typeof PARTS)[S] };
export const SLOTS = Object.keys(PARTS) as Slot[];
export const SLOT_NAMES: Record<Slot, string> = { morro: "Nose", aleron: "Front wing", costados: "Sides", cola: "Rear wing", adorno: "Topper" };

export type Character = { id: CharacterId; name: string; about: string; number: number; car: string; /** Pintura: principal, secundaria y detalles. */ paint: [main: string, second: string, detail: string]; build: Build };

export const ROSTER: Record<CharacterId, Character> = {
  meymey: { id: "meymey", name: "MeyMey", about: "The aviator puppy", number: 1, car: "Speedy Paw", paint: ["#e8323f", "#fff6ea", "#27232b"], build: { morro: "redondo", aleron: "hueso", costados: "burbuja", cola: "corazon", adorno: "perro" } },
  mimi: { id: "mimi", name: "Mimi", about: "The kitten with the bow", number: 2, car: "Pink Whiskers", paint: ["#ff8fc0", "#ffffff", "#8d93a5"], build: { morro: "pico", aleron: "bigotes", costados: "petalo", cola: "arco", adorno: "gato" } },
  toby: { id: "toby", name: "Toby", about: "The teddy bear", number: 3, car: "Bearmobile", paint: ["#9a6238", "#a9c79a", "#f3dcb4"], build: { morro: "pala", aleron: "nube", costados: "caja", cola: "recta", adorno: "oso" } },
  coco: { id: "coco", name: "Coco", about: "The fastest squirrel", number: 4, car: "Turbo Acorn", paint: ["#ffc928", "#b5652b", "#5d3418"], build: { morro: "cohete", aleron: "hoja", costados: "turbina", cola: "doble", adorno: "ardilla" } },
  nina: { id: "nina", name: "Nina", about: "The daisy bunny", number: 5, car: "Daisy Express", paint: ["#b48af0", "#fff3dc", "#ffd84a"], build: { morro: "redondo", aleron: "nube", costados: "petalo", cola: "alas", adorno: "conejo" } },
  robi: { id: "robi", name: "Robi", about: "The friendly robot", number: 6, car: "Blue Spark", paint: ["#4cc3f5", "#ffffff", "#ff8a2a"], build: { morro: "cohete", aleron: "luna", costados: "caja", cola: "doble", adorno: "antena" } },
  honguito: { id: "honguito", name: "Honguito", about: "The forest mushroom", number: 7, car: "Hopping Mushroom", paint: ["#fff0d2", "#d9303a", "#5fae4e"], build: { morro: "pala", aleron: "hoja", costados: "burbuja", cola: "arco", adorno: "seta" } },
  naranjito: { id: "naranjito", name: "Naranjito", about: "The brave dragon", number: 8, car: "Blaze", paint: ["#ff7a1c", "#ffd66b", "#a83210"], build: { morro: "pico", aleron: "luna", costados: "aleta", cola: "alas", adorno: "dragon" } },
  lucy: { id: "lucy", name: "Lucy", about: "The explorer with the braid", number: 9, car: "Trailblazer", paint: ["#5fb35a", "#fff1d6", "#8a5630"], build: { morro: "largo", aleron: "hoja", costados: "aleta", cola: "corazon", adorno: "trenza" } },
  yanero: { id: "yanero", name: "Yanero", about: "The team captain", number: 10, car: "Blue Thunder", paint: ["#2d5fb8", "#3a3f49", "#dfe6ee"], build: { morro: "largo", aleron: "luna", costados: "turbina", cola: "recta", adorno: "placa" } },
  akan: { id: "akan", name: "Akan", about: "The little explorer", number: 11, car: "Pompom Express", paint: ["#8fa6c4", "#cf2530", "#e6ae4a"], build: { morro: "pala", aleron: "luna", costados: "burbuja", cola: "doble", adorno: "gorro" } },
  puky: { id: "puky", name: "Puky", about: "The fluffy Pomeranian", number: 12, car: "Fluffy Cloud", paint: ["#f0b56a", "#fffaf0", "#e2762f"], build: { morro: "redondo", aleron: "nube", costados: "turbina", cola: "arco", adorno: "rizo" } },
};

export const isCharacter = (value: unknown): value is CharacterId => CHARACTERS.some((id) => id === value);

/** Completa una combinación guardada; las piezas que no existan vuelven a las de fábrica. */
export function buildFrom(id: CharacterId, saved: unknown): Build {
  const picks = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  const pieces = SLOTS.map((slot) => {
    const pick = picks[slot];
    return [slot, typeof pick === "string" && Object.hasOwn(PARTS[slot], pick) ? pick : ROSTER[id].build[slot]];
  });
  return Object.fromEntries(pieces) as Build;
}

/** Los otros once, en el orden de la parrilla: empieza por quien sigue en la lista, para que cambie con cada piloto. */
export const rivalsOf = (id: CharacterId): CharacterId[] => {
  const n = CHARACTERS.indexOf(id);
  return [...CHARACTERS.slice(n + 1), ...CHARACTERS.slice(0, n)];
};
/** Quien acompaña a pie. */
export const friendOf = (id: CharacterId): CharacterId => (id === "meymey" ? "mimi" : "meymey");

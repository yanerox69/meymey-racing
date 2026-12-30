import { useEffect, useState } from "react";
import type { PlaceKind, TrackData } from "./track";

/** Negocios inventados: el mapa trae los de verdad, y el juego no usa marcas ajenas. */
const INVENTED: Partial<Record<PlaceKind, string[]>> = {
  farmacia: ["Pharmacy San José", "Pharmacy La Costa", "Pharmacy Mar Azul", "Pharmacy El Faro", "Pharmacy Brisa", "Pharmacy Buena Vida", "Pharmacy Doña Luz"],
  panaderia: ["Bakery El Trigo", "Bakery La Espiga", "Bakery Pan de Mar", "Bakery Doña Rosa", "Bakery El Horno", "Bakery La Guaira"],
  gasolinera: ["Caribe Gas station", "Litoral Gas station", "Guacamaya Gas station", "Ávila Gas station"],
  hotel: ["Hotel Brisa del Litoral", "Hotel Guacamaya", "Hotel Costa Dorada", "Posada Doña Inés", "Hotel Mirador del Mar", "Posada El Cocotero", "Hotel Ola Azul"],
};
export function withoutBrands(places: TrackData["lugares"]) {
  const used = new Map<PlaceKind, number>();
  return places.map((place) => {
    const names = INVENTED[place.tipo];
    if (!names) return place;
    const n = used.get(place.tipo) ?? 0;
    used.set(place.tipo, n + 1);
    return { ...place, nombre: names[n % names.length] };
  });
}

/** Mapa y pista, que se piden una sola vez por pantalla. */
export function useTrack() {
  const [data, setData] = useState<TrackData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    fetch("/sites/super-f1/pista.json", { signal: abort.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((track: TrackData) => setData({ ...track, lugares: withoutBrands(track.lugares) }))
      .catch((error) => {
        if (abort.signal.aborted) return;
        console.error("No se pudo cargar la pista", error);
        setFailed(true);
      });
    return () => abort.abort();
  }, []);
  return { data, failed };
}

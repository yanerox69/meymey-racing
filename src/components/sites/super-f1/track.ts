export type Span = { desde: number; hasta: number; nombre: string };
export type Curve = { desde: number; hasta: number; lado: "izquierda" | "derecha"; radio: number; grados: number };
/** Un tramo de un solo sentido, con un punto cada 10 m. */
export type TrackLeg = {
  id: string;
  nombre: string;
  ciudad: boolean;
  x: number[];
  y: number[];
  z: number[];
  curvatura: number[];
  carriles: number[];
  curvas: Curve[];
  /** Punto donde se recoge a la pasajera; solo en el tramo del aeropuerto. */
  parada?: number;
  tuneles: Span[];
  puentes: Span[];
  salidas: { en: number; nombre: string; numero: string }[];
  sectores: { en: number; nombre: string }[];
};
export type PlaceKind = "playa" | "iglesia" | "plaza" | "parque" | "aeropuerto" | "historico" | "hotel" | "farmacia" | "panaderia" | "gasolinera";
export type TrackData = {
  origen: { lat: number; lon: number; metrosLat: number; metrosLon: number };
  tramos: TrackLeg[];
  /** Planta real en x, y seguidos. Tipo: 0 corriente, 1 casco antiguo, 2 iglesia, 3 aeropuerto. Pisos 0 = sin dato. */
  casas: { tipo: number; pisos: number; planta: number[] }[];
  lugares: { x: number; y: number; nombre: string; tipo: PlaceKind }[];
  superficies: { tipo: "playa" | "plaza" | "parque" | "rampa"; borde: number[] }[];
  pistas: { pista: boolean; ancho: number; puntos: [number, number][] }[];
  /** x, y, rumbo */
  aviones: [number, number, number][];
  costa: number[];
  torres: [number, number][];
  cables: [number, number][][];
  vias: { ancho: number; puntos: [number, number][] }[];
  terreno: { x: number; y: number; celda: number; columnas: number; filas: number; alturas: number[] };
};

export const toLatLon = ({ origen: o }: TrackData, x: number, y: number) => ({ lat: o.lat + y / o.metrosLat, lon: o.lon + x / o.metrosLon });

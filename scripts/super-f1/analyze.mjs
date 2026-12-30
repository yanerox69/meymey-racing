// Calcula métricas de equipos y pilotos con los datos que descarga scripts/formula1dashboard-sync.mjs.
// Uso: node scripts/super-f1/analyze.mjs [año]  ->  src/components/sites/super-f1/metricas.json
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const year = Number(process.argv[2] ?? 2026);
const dir = `.local-data/formula1dashboard/raw/${year}`;
const MIN_RACES = 12; // por debajo, la muestra de un piloto no se clasifica
const SLOW_LAP = 1.07; // vueltas más lentas que esto: coche de seguridad, tráfico o avería
const PIT_WINDOW_MS = 90_000; // un cambio de posición cerca de una parada no es un adelantamiento

const read = async (name) => JSON.parse(await readFile(`${dir}/${name}.json`, "utf8")) ?? []; // null = sin filas
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const median = (v) => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Pendiente de mínimos cuadrados y desviación típica de los residuos. */
const fit = (xs, ys) => {
  const mx = mean(xs);
  const my = mean(ys);
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const sd = Math.sqrt(mean(xs.map((x, i) => (ys[i] - my - slope * (x - mx)) ** 2)));
  return { slope, sd };
};
assert.equal(median([3, 1, 2, 10]), 2.5);
assert.ok(Math.abs(fit([1, 2, 3], [2, 4, 6]).slope - 2) < 1e-9 && fit([1, 2, 3], [2, 4, 6]).sd < 1e-9);

const samples = {}; // samples[métrica][nombre] = [valores]
const add = (metric, name, value) => {
  if (Number.isFinite(value)) ((samples[metric] ??= {})[name] ??= []).push(value);
};
const groupBy = (rows, key) => Map.groupBy(rows, (r) => r[key]);

const sessions = (await read("openf1/sessions")).filter((s) => !s.is_cancelled);
const races = sessions.filter((s) => s.session_name === "Race");
const officialRaces = (await read("jolpica/results")).flatMap((page) => page.RaceTable.Races);
/** Parrilla oficial de una carrera. El 0 de Jolpica es salir desde boxes: va al final. */
const gridFor = (race) => new Map(officialRaces
  .filter((r) => Math.abs(Date.parse(r.date) - Date.parse(race.date_start.slice(0, 10))) <= 86_400_000)
  .flatMap((r) => r.Results.map((x) => [Number(x.number), Number(x.grid) || 99])));
const wetRaces = [];
const circuits = [];
const nameByCode = new Map();
const teamByOfficial = new Map();
const colours = {};
const driverStats = {};
const teamCircuits = {};

/** Añade la diferencia en % de cada piloto con su compañero. Negativo = más rápido. */
const versusTeammate = (metric, values, teamOf, nameOf) => {
  for (const [n, value] of values) {
    const mate = [...values].find(([m]) => m !== n && teamOf(m) === teamOf(n));
    if (mate) add(metric, nameOf(n), (value / mate[1] - 1) * 100);
  }
};

for (const [index, race] of races.entries()) {
  const key = race.session_key;
  const quali = sessions.find((s) => s.session_name === "Qualifying" && s.meeting_key === race.meeting_key);
  const [drivers, result, pits, overtakes, stints, laps] = await Promise.all(
    ["drivers", "session_result", "pit", "overtakes", "stints", "laps"].map((e) => read(`openf1/${key}/${e}`)),
  );
  const [qResult, qLaps] = await Promise.all(["session_result", "laps"].map((e) => read(`openf1/${quali.session_key}/${e}`)));
  const byNumber = new Map(drivers.map((d) => [d.driver_number, d]));
  // OpenF1 escribe algún nombre con y sin acento según la carrera: vale el primero que aparece.
  for (const d of drivers) if (!nameByCode.has(d.name_acronym)) nameByCode.set(d.name_acronym, `${d.first_name} ${d.last_name}`);
  const nameOf = (n) => nameByCode.get(byNumber.get(n)?.name_acronym) ?? `#${n}`;
  const teamOf = (n) => byNumber.get(n)?.team_name;
  for (const d of drivers) {
    const official = officialRaces.find((r) => r.raceName && r.round === String(index + 1))?.Results.find((x) => Number(x.number) === d.driver_number);
    if (official) teamByOfficial.set(official.Constructor.name, d.team_name);
    colours[d.team_name] = `#${d.team_colour}`;
  }
  const half = index < races.length / 2 ? "1" : "2";

  // --- Clasificación: mejor vuelta de cada piloto en la última ronda que disputan ambos compañeros ---
  const rounds = new Map(qResult.map((r) => [r.driver_number, [r.duration].flat()]));
  const best = (n) => Math.min(...(rounds.get(n) ?? []).filter(Boolean));
  const pole = Math.min(...[...rounds.keys()].map(best));
  for (const [team, members] of groupBy(drivers, "team_name")) {
    const gap = (Math.min(...members.map((d) => best(d.driver_number))) / pole - 1) * 100;
    add("equipo.clasificacion", team, gap);
    add(`equipo.clasificacion_mitad${half}`, team, gap);
  }
  for (const n of rounds.keys()) {
    const mate = [...rounds.keys()].find((m) => m !== n && teamOf(m) === teamOf(n) && teamOf(n));
    if (!mate) continue;
    const last = [2, 1, 0].find((i) => rounds.get(n)[i] && rounds.get(mate)[i]);
    if (last === undefined) continue;
    const gap = (rounds.get(n)[last] / rounds.get(mate)[last] - 1) * 100;
    add("piloto.clasificacion", nameOf(n), gap);
    add("piloto.clasificacion_gana", nameOf(n), gap < 0 ? 1 : 0);
  }

  // --- Velocidad punta y parciales en clasificación, por equipo ---
  const teamQuali = Map.groupBy(qLaps, (l) => teamOf(l.driver_number));
  teamQuali.delete(undefined);
  const speed = new Map([...teamQuali].map(([t, ls]) => {
    const top = ls.map((l) => l.st_speed).filter(Boolean).sort((a, b) => b - a).slice(0, 5);
    return [t, top.length ? median(top) : NaN];
  }));
  const fastest = Math.max(...[...speed.values()].filter(Number.isFinite));
  for (const [t, v] of speed) add("equipo.velocidad_punta", t, v - fastest);

  // --- Carrera ---
  const raceResult = new Map(result.map((r) => [r.driver_number, r]));
  const gridOf = gridFor(race);
  assert.ok(gridOf.size > 15, `Sin parrilla: ${race.circuit_short_name}`);
  const pitsOf = groupBy(pits, "driver_number");
  for (const p of pits) if (p.stop_duration > 0) add("equipo.parada", teamOf(p.driver_number), p.stop_duration);
  for (const [n, r] of raceResult) {
    if (r.dns || !teamOf(n)) continue;
    add("equipo.abandono", teamOf(n), r.dnf ? 100 : 0);
    add("piloto.abandono", nameOf(n), r.dnf ? 100 : 0);
    if (!r.dnf && !r.dsq && gridOf.has(n) && r.position) add("piloto.remontada", nameOf(n), gridOf.get(n) - r.position);
  }

  // Salida: puesto en parrilla frente a puesto al acabar la vuelta 1.
  const lapsOf = groupBy(laps, "driver_number");
  const endLap1 = [...lapsOf].flatMap(([n, ls]) => {
    const second = ls.find((l) => l.lap_number === 2)?.date_start;
    return second ? [[n, Date.parse(second)]] : [];
  }).sort((a, b) => a[1] - b[1]);
  // Solo cuentan los que completan la vuelta 1, para no sumar puestos por abandonos ajenos.
  const starters = endLap1.map(([n]) => n).filter((n) => gridOf.has(n));
  const gridRank = [...starters].sort((a, b) => gridOf.get(a) - gridOf.get(b));
  starters.forEach((n, i) => {
    add("piloto.salida", nameOf(n), gridRank.indexOf(n) - i);
    add("equipo.salida", teamOf(n), gridRank.indexOf(n) - i);
  });

  // Adelantamientos en pista: sin la vuelta 1 y lejos de las paradas de ambos.
  const start = endLap1[0]?.[1] ?? 0;
  const nearPit = (n, t) => (pitsOf.get(n) ?? []).some((p) => Math.abs(Date.parse(p.date) - t) < PIT_WINDOW_MS);
  const passes = overtakes.filter((o) => {
    const t = Date.parse(o.date);
    return t > start && !nearPit(o.overtaking_driver_number, t) && !nearPit(o.overtaken_driver_number, t);
  });
  for (const n of starters) {
    add("piloto.adelantamientos", nameOf(n), passes.filter((o) => o.overtaking_driver_number === n).length);
    add("piloto.adelantado", nameOf(n), passes.filter((o) => o.overtaken_driver_number === n).length);
  }

  // Ritmo, desgaste y regularidad con vueltas limpias.
  const compoundOf = (n, lap) => stints.find((s) => s.driver_number === n && lap >= s.lap_start && lap <= s.lap_end);
  const pitLaps = new Set(pits.flatMap((p) => [`${p.driver_number}-${p.lap_number}`, `${p.driver_number}-${p.lap_number + 1}`]));
  const timed = laps
    .filter((l) => l.lap_duration && l.lap_number > 1 && !l.is_pit_out_lap && !pitLaps.has(`${l.driver_number}-${l.lap_number}`))
    .map((l) => ({ ...l, stint: compoundOf(l.driver_number, l.lap_number) }))
    .filter((l) => l.stint);
  const isWet = (l) => ["INTERMEDIATE", "WET"].includes(l.stint.compound);
  const byLap = groupBy(timed, "lap_number");
  const field = new Map([...byLap].map(([lap, ls]) => [lap, median(ls.map((l) => l.lap_duration))]));
  const raceMedian = median(timed.filter((l) => !isWet(l)).map((l) => l.lap_duration).concat(timed.every(isWet) ? timed.map((l) => l.lap_duration) : []));
  const clean = timed.filter((l) => l.lap_duration < field.get(l.lap_number) * SLOW_LAP && field.get(l.lap_number) < raceMedian * SLOW_LAP);

  const paceOf = (rows) => new Map([...groupBy(rows, "driver_number")]
    .filter(([, ls]) => ls.length >= 8)
    .map(([n, ls]) => [n, 1 + mean(ls.map((l) => l.lap_duration / field.get(l.lap_number) - 1))]));
  const dry = clean.filter((l) => !isWet(l));
  const pace = paceOf(dry);
  versusTeammate("piloto.ritmo", pace, teamOf, nameOf);
  if (pace.size) {
    const quickest = Math.min(...pace.values());
    for (const [team, members] of Map.groupBy([...pace], ([n]) => teamOf(n))) {
      add("equipo.ritmo", team, (Math.min(...members.map((m) => m[1])) / quickest - 1) * 100);
    }
  }
  const wetTimed = timed.filter((l) => isWet(l) && l.lap_duration < field.get(l.lap_number) * SLOW_LAP);
  if (wetTimed.length > 100) {
    wetRaces.push(race.circuit_short_name);
    const wetPace = paceOf(wetTimed);
    versusTeammate("piloto.lluvia_vs_companero", wetPace, teamOf, nameOf);
    const top = Math.min(...wetPace.values());
    for (const [n, v] of wetPace) add("piloto.lluvia_vs_mejor", nameOf(n), (v / top - 1) * 100);
  }

  const slopes = [...groupBy(dry.map((l) => ({ ...l, id: `${l.driver_number}-${l.stint.stint_number}` })), "id").values()]
    .filter((ls) => ls.length >= 10)
    .map((ls) => ({ n: ls[0].driver_number, compound: ls[0].stint.compound, ...fit(ls.map((l) => l.lap_number), ls.map((l) => l.lap_duration)) }));
  for (const sameTyre of groupBy(slopes, "compound").values()) {
    if (sameTyre.length < 6) continue;
    const typical = median(sameTyre.map((s) => s.slope));
    for (const s of sameTyre) {
      add("piloto.desgaste", nameOf(s.n), s.slope - typical);
      add("equipo.desgaste", teamOf(s.n), s.slope - typical);
    }
  }
  for (const s of slopes) add("piloto.regularidad", nameOf(s.n), s.sd);

  // --- Ficha del circuito y estadísticas de cada piloto ---
  const qualiGap = [...groupBy(drivers, "team_name")]
    .map(([team, ds]) => ({ equipo: team, valor: (Math.min(...ds.map((d) => best(d.driver_number))) / pole - 1) * 100 }))
    .filter((t) => Number.isFinite(t.valor)).sort((a, b) => a.valor - b.valor);
  const leader = pace.size ? Math.min(...pace.values()) : NaN;
  const paceRank = [...Map.groupBy([...pace], ([n]) => teamOf(n))]
    .map(([team, ms]) => ({ equipo: team, valor: (Math.min(...ms.map((m) => m[1])) / leader - 1) * 100 }))
    .sort((a, b) => a.valor - b.valor);
  const at = (position) => result.find((r) => r.position === position);
  const poleman = [...rounds.keys()].find((n) => rounds.get(n)[2] && rounds.get(n)[2] === Math.min(...[...rounds.values()].map((r) => r[2]).filter(Boolean)));
  const fastLap = laps.filter((l) => l.lap_duration).sort((a, b) => a.lap_duration - b.lap_duration)[0];
  const topSpeed = [...speed].filter(([, v]) => Number.isFinite(v)).sort((a, b) => b[1] - a[1])[0];
  circuits.push({
    ronda: index + 1,
    circuito: race.circuit_short_name,
    pais: race.country_name,
    fecha: race.date_start.slice(0, 10),
    mojada: wetRaces.at(-1) === race.circuit_short_name,
    ganador: nameOf(at(1).driver_number),
    equipo_ganador: teamOf(at(1).driver_number),
    podio: [1, 2, 3].map((p) => nameOf(at(p).driver_number)),
    mejor_clasificacion: nameOf(poleman),
    equipo_mejor_clasificacion: teamOf(poleman),
    equipo_mejor_ritmo: paceRank[0]?.equipo ?? null,
    equipo_mas_veloz: topSpeed[0],
    velocidad_punta_kmh: topSpeed[1],
    vuelta_rapida: { piloto: nameOf(fastLap.driver_number), segundos: fastLap.lap_duration },
    adelantamientos_en_pista: passes.length,
    abandonos: result.filter((r) => r.dnf).length,
  });
  for (const [team, ds] of groupBy(drivers, "team_name")) {
    const points = ds.reduce((a, d) => a + (raceResult.get(d.driver_number)?.points ?? 0), 0);
    (teamCircuits[team] ??= []).push({
      circuito: race.circuit_short_name,
      puntos: points,
      mejor_puesto: Math.min(...ds.map((d) => raceResult.get(d.driver_number)?.position ?? 99)),
      clasificacion_pct: Number((qualiGap.find((t) => t.equipo === team)?.valor ?? NaN).toFixed(3)),
    });
  }
  for (const [n, r] of raceResult) {
    if (r.dns) continue;
    const st = (driverStats[nameOf(n)] ??= { equipos: [], carreras: 0, victorias: 0, podios: 0, mejores_clasificaciones: 0, vueltas_rapidas: 0, en_puntos: 0, abandonos: 0, puestos: [], resultados: [] });
    if (!st.equipos.includes(teamOf(n))) st.equipos.push(teamOf(n));
    const finished = !r.dnf && !r.dsq && r.position;
    st.carreras++;
    st.victorias += finished && r.position === 1 ? 1 : 0;
    st.podios += finished && r.position <= 3 ? 1 : 0;
    st.mejores_clasificaciones += n === poleman ? 1 : 0;
    st.vueltas_rapidas += n === fastLap.driver_number ? 1 : 0;
    st.en_puntos += r.points > 0 ? 1 : 0;
    st.abandonos += r.dnf ? 1 : 0;
    if (finished) st.puestos.push(r.position);
    st.resultados.push({ circuito: race.circuit_short_name, parrilla: gridOf.get(n) ?? null, meta: finished ? r.position : null, puntos: r.points });
  }
}

// [método de resumen, mejor = más alto, unidad]
const summary = {
  "equipo.clasificacion": [median, false, "% por detrás de la pole"],
  "equipo.clasificacion_mitad1": [median, false, "% por detrás de la pole, 1.ª mitad"],
  "equipo.clasificacion_mitad2": [median, false, "% por detrás de la pole, 2.ª mitad"],
  "equipo.ritmo": [median, false, "% por detrás del mejor ritmo de carrera"],
  "equipo.velocidad_punta": [mean, true, "km/h frente al más rápido en la trampa, clasificación"],
  "equipo.parada": [median, false, "s de coche parado"],
  "equipo.salida": [mean, true, "puestos ganados en la vuelta 1"],
  "equipo.abandono": [mean, false, "% de abandonos (averías y accidentes)"],
  "equipo.desgaste": [median, false, "s/vuelta de caída frente a la media con el mismo neumático"],
  "piloto.clasificacion": [median, false, "% frente al compañero"],
  "piloto.clasificacion_gana": [mean, true, "parte de clasificaciones ganadas al compañero"],
  "piloto.ritmo": [median, false, "% frente al compañero"],
  "piloto.salida": [mean, true, "puestos ganados en la vuelta 1"],
  "piloto.remontada": [mean, true, "puestos ganados de parrilla a meta"],
  "piloto.adelantamientos": [mean, true, "por carrera"],
  "piloto.adelantado": [mean, false, "veces adelantado por carrera"],
  "piloto.desgaste": [median, false, "s/vuelta de caída frente a la media con el mismo neumático"],
  "piloto.regularidad": [median, false, "s de variación entre vueltas"],
  "piloto.lluvia_vs_companero": [mean, false, "% frente al compañero"],
  "piloto.lluvia_vs_mejor": [mean, false, "% por detrás del mejor en mojado"],
  "piloto.abandono": [mean, false, "% de abandonos"],
};
const metrics = Object.fromEntries(Object.entries(summary).map(([metric, [reduce, higher, unit]]) => {
  const minimum = metric.startsWith("piloto.") ? (metric.includes("lluvia") ? 1 : MIN_RACES) : 1;
  const ranking = Object.entries(samples[metric] ?? {})
    .filter(([, v]) => v.length >= minimum)
    .map(([nombre, v]) => ({ nombre, valor: Number(reduce(v).toFixed(3)), muestras: v.length }))
    .sort((a, b) => (higher ? b.valor - a.valor : a.valor - b.valor));
  return [metric, { unidad: unit, ranking }];
}));

const standings = async (kind) => (await read(`jolpica/${kind}standings-${races.length}`))
  .flatMap((page) => page.StandingsTable.StandingsLists).flatMap((l) => l.DriverStandings ?? l.ConstructorStandings);
const output = {
  temporada: year,
  fuente: "OpenF1 y Jolpica F1, cálculo propio",
  carreras: races.map((r) => r.circuit_short_name),
  carreras_mojadas: wetRaces,
  campeonato_pilotos: (await standings("driver")).map((d) => ({ nombre: nameByCode.get(d.Driver.code) ?? `${d.Driver.givenName} ${d.Driver.familyName}`, puntos: Number(d.points) })),
  campeonato_equipos: (await standings("constructor")).map((t) => ({ nombre: teamByOfficial.get(t.Constructor.name) ?? t.Constructor.name, puntos: Number(t.points) })),
  colores: colours,
  circuitos: circuits,
  mejores_circuitos_por_equipo: Object.fromEntries(Object.entries(teamCircuits).map(([team, rows]) => [
    team,
    [...rows].sort((a, b) => b.puntos - a.puntos || a.mejor_puesto - b.mejor_puesto || a.clasificacion_pct - b.clasificacion_pct).slice(0, 5),
  ])),
  pilotos: Object.fromEntries(Object.entries(driverStats).map(([name, { puestos, resultados, ...st }]) => [
    name,
    {
      ...st,
      puesto_medio: puestos.length ? Number(mean(puestos).toFixed(2)) : null,
      mejores_circuitos: resultados.filter((r) => r.meta).sort((a, b) => a.meta - b.meta || b.parrilla - a.parrilla).slice(0, 3),
      resultados,
    },
  ])),
  metricas: metrics,
};
await mkdir("src/components/sites/super-f1", { recursive: true });
await writeFile("src/components/sites/super-f1/metricas.json", `${JSON.stringify(output, null, 2)}\n`);

assert.equal(circuits.length, races.length);
assert.equal(Object.values(driverStats).reduce((a, d) => a + d.victorias, 0), races.length);
console.log(`Carreras: ${races.length}. Mojadas: ${wetRaces.join(", ") || "ninguna"}`);
for (const [metric, { unidad, ranking }] of Object.entries(metrics)) {
  const top = metric.startsWith("equipo.") ? ranking : ranking.slice(0, 7);
  console.log(`${metric} (${unidad}): ${top.map((r) => `${r.nombre} ${r.valor} [${r.muestras}]`).join(" | ")}`);
}

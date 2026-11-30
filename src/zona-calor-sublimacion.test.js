import { esAreaZonaCalor, procesoDeTrabajador, PROCESOS_ZONA_CALOR } from "./zona-calor-procesos";
import { diaADia, personasDeProceso, sueldoDiaDe, verificarSalidas } from "./zona-calor-sublimacion";
import { diasDeTrabajoDelMes } from "./dias-habiles";

describe("proceso de cada persona", () => {
  test("reconoce el área aunque cambie el nombre", () => {
    expect(esAreaZonaCalor("ZONA CALOR")).toBe(true);
    expect(esAreaZonaCalor("Zona de calor")).toBe(true);
    expect(esAreaZonaCalor("TERMOFIJACIÓN")).toBe(true);
    expect(esAreaZonaCalor("CORTE")).toBe(false);
  });
  test("solo vale el proceso si la persona es de Zona Calor", () => {
    expect(procesoDeTrabajador({ area: "ZONA CALOR", procesoZonaCalor: "Sublimación" })).toBe("Sublimación");
    expect(procesoDeTrabajador({ area: "ZONA CALOR", procesoZonaCalor: "sublimacion" })).toBe("Sublimación");
    expect(procesoDeTrabajador({ area: "CORTE", procesoZonaCalor: "Sublimación" })).toBe("");
    expect(procesoDeTrabajador({ area: "ZONA CALOR", procesoZonaCalor: "otro" })).toBe("");
    expect(procesoDeTrabajador({ area: "ZONA CALOR" })).toBe("");
    expect(PROCESOS_ZONA_CALOR).toEqual(["Bajada de vinilo", "Sublimación", "DTF"]);
  });
});

describe("sueldo del día y personas de Sublimación", () => {
  test("noviembre de 2026 tiene 20 días de trabajo: $2.000.000 / 20 = $100.000", () => {
    expect(diasDeTrabajoDelMes(2026, 11)).toBe(20);
    expect(sueldoDiaDe({ sueldo: 1750905, auxilioTransporte: 249095 }, 2026, 11)).toBe(100000);
    expect(sueldoDiaDe({ sueldo: 0 }, 2026, 11)).toBe(0);
  });
  test("suma solo a los activos asignados a Sublimación", () => {
    const t = [
      { id: "a", nombre: "A", area: "ZONA CALOR", procesoZonaCalor: "Sublimación", sueldo: 1750905, auxilioTransporte: 249095 },
      { id: "b", nombre: "B", area: "ZONA CALOR", procesoZonaCalor: "Bajada de vinilo", sueldo: 1750905, auxilioTransporte: 249095 },
      { id: "c", nombre: "C", area: "ZONA CALOR", procesoZonaCalor: "Sublimación", sueldo: 1750905, auxilioTransporte: 249095, activo: false },
      { id: "d", nombre: "D", area: "ZONA CALOR", procesoZonaCalor: "Sublimación", sueldo: 2000000 },
    ];
    const r = personasDeProceso(t, 2026, 11);
    expect(r.personas.map((p) => p.id)).toEqual(["a", "d"]);
    expect(r.sueldoDia).toBe(200000);
  });
});

describe("día a día", () => {
  const metros = { "2026-11-03": 42, "2026-11-04": 55, "2026-11-08": 10 /* domingo: se produjo, no cuesta sueldo */ };
  test("producido todos los días, sueldo solo en días de trabajo, saldo acumulado", () => {
    const r = diaADia({ anio: 2026, mes: 11, hastaISO: "2026-11-05", metrosPorDia: metros, sueldoDia: 100000 });
    expect(r.filas.map((f) => f.iso)).toEqual(["2026-11-03", "2026-11-04", "2026-11-05"]);
    expect(r.filas[0]).toMatchObject({ metros: 42, producido: 147000, sueldo: 100000, saldoDia: 47000, saldoAcum: 47000 });
    expect(r.filas[2]).toMatchObject({ metros: 0, producido: 0, sueldo: 100000, saldoDia: -100000, saldoAcum: 39500 });
    expect(r.totales).toMatchObject({ metros: 97, producido: 339500, sueldo: 300000, saldo: 39500, diasDeTrabajo: 3 });
    expect(r.cubre).toBe(true);
  });
  test("un domingo con metros suma producido sin sueldo", () => {
    const r = diaADia({ anio: 2026, mes: 11, hastaISO: "2026-11-09", metrosPorDia: metros, sueldoDia: 100000 });
    const dom = r.filas.find((f) => f.iso === "2026-11-08");
    expect(dom).toMatchObject({ metros: 10, producido: 35000, sueldo: 0, diaDeTrabajo: false });
  });
  test("el festivo (2 de noviembre) no cuenta sueldo", () => {
    const r = diaADia({ anio: 2026, mes: 11, hastaISO: "2026-11-03", metrosPorDia: {}, sueldoDia: 100000 });
    expect(r.filas.map((f) => f.iso)).toEqual(["2026-11-03"]);
  });
  test("sin metros no cubre la nómina y la nómina por metro es 0", () => {
    const r = diaADia({ anio: 2026, mes: 11, hastaISO: "2026-11-06", metrosPorDia: {}, sueldoDia: 100000 });
    expect(r.cubre).toBe(false);
    expect(r.totales.nominaPorMetro).toBe(0);
  });
  test("mes completo con 20 días de trabajo", () => {
    const r = diaADia({ anio: 2026, mes: 11, metrosPorDia: {}, sueldoDia: 100000 });
    expect(r.totales.diasDeTrabajo).toBe(20);
    expect(r.totales.sueldo).toBe(2000000);
  });
});

describe("verificar salidas", () => {
  const hoy = "2026-11-30";
  test("completa, en proceso y sin regresar", () => {
    const r = verificarSalidas([
      { salida: "28959", fecha: "2026-09-08", metros: 560, regresados: 0 },
      { salida: "30102", fecha: "2026-11-03", metros: 120, regresados: 120 },
      { salida: "30245", fecha: "2026-11-12", metros: 90, regresados: 60 },
    ], hoy);
    const por = Object.fromEntries(r.filas.map((f) => [f.salida, f]));
    expect(por["28959"]).toMatchObject({ estado: "sin_regresar", pendiente: 560, dias: 83 });
    expect(por["30102"]).toMatchObject({ estado: "completa", pendiente: 0 });
    expect(por["30245"]).toMatchObject({ estado: "en_proceso", pendiente: 30 });
    expect(r.sinRegresar.map((f) => f.salida)).toEqual(["28959"]);
    expect(r.metrosPendientes).toBe(590);
    expect(r.filas[0].salida).toBe("30245"); // la más reciente primero
  });
  test("si regresó más de lo que salió, no es pendiente", () => {
    const r = verificarSalidas([{ salida: "1", fecha: "2026-11-01", metros: 10, regresados: 12 }], hoy);
    expect(r.filas[0]).toMatchObject({ estado: "completa", pendiente: 0, sobra: 2 });
  });
});

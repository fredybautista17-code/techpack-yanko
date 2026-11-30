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

// ─── Costo real y cuadre de insumos ───
import { preciosDeInsumos, costoRealMes, cuadreInsumos } from "./zona-calor-sublimacion";
const facturaESS = {
  id: "ESS_49049", fecha: "2026-10-29", proveedor: "GRUPO ESS", numeroFactura: "49049",
  lineas: [
    { referencia: "FASTDRY-200", descripcion: "papel", cantidad: 24, valorUnitario: 235300, descuentoPct: 0, tipo: "papel", medida: { unidad: "m", porUnidad: 200 } },
    { referencia: "INK", descripcion: "tinta", cantidad: 20, valorUnitario: 120000, descuentoPct: 0, tipo: "tinta", medida: { unidad: "L", porUnidad: 1 } },
  ],
};
describe("costo real del mes", () => {
  test("precio vigente: de la factura más reciente hasta la fecha, sin IVA", () => {
    const p = preciosDeInsumos([facturaESS], "2026-11-30");
    expect(p.papel.precio).toBeCloseTo(1176.5, 1);
    expect(p.tinta.precio).toBe(120000);
    expect(preciosDeInsumos([facturaESS], "2026-09-30")).toEqual({ papel: null, tinta: null });
  });
  test("papel + tinta (0,01 L por metro) + mano de obra, por metro y punto de equilibrio", () => {
    const precios = preciosDeInsumos([facturaESS], "2026-11-30");
    const c = costoRealMes({ metrosSublimados: 400.5, papelMetros: 400.5, precios, manoDeObra: 2000000 });
    expect(c.papel).toBe(471188);
    expect(c.litros).toBeCloseTo(4, 0);
    expect(c.tinta).toBe(480600);
    expect(c.total).toBe(2951788);
    expect(c.costoPorMetro).toBeCloseTo(7370, -1);
    expect(c.metrosEquilibrio).toBeGreaterThan(1700);
    expect(c.metrosEquilibrio).toBeLessThan(1850);
    expect(c.faltaFactura).toBe(false);
  });
  test("sin factura avisa que falta y no inventa precios", () => {
    const c = costoRealMes({ metrosSublimados: 100, papelMetros: 100, precios: preciosDeInsumos([], "2026-11-30"), manoDeObra: 1000 });
    expect(c.faltaFactura).toBe(true);
    expect(c.papel).toBe(0);
  });
});
describe("cuadre mensual de insumos (con inventario inicial)", () => {
  const ini = { fecha: "2026-12-01", papelMetros: 1200, tintaLitros: 8 };
  const facDic = { ...facturaESS, id: "ESS_50000", fecha: "2026-12-10", numeroFactura: "50000" }; // 4.800 m y 20 L
  test("sin inventario inicial no hay cuadre", () => {
    const q = cuadreInsumos({ facturas: [facturaESS], inicios: [], papelPorDia: {}, hastaMes: "2026-12" });
    expect(q.sinInicio).toBe(true);
    expect(q.filas).toEqual([]);
  });
  test("antes del inicio dice cuándo empieza", () => {
    const q = cuadreInsumos({ facturas: [facturaESS], inicios: [ini], papelPorDia: {}, hastaMes: "2026-11" });
    expect(q.filas).toEqual([]);
    expect(q.empiezaEl).toBe("2026-12-01");
  });
  test("existencia = inicio + compras desde el inicio − gasto desde el inicio (lo anterior no cuenta)", () => {
    const papel = { "2026-11-20": 999, "2026-12-01": 100, "2026-12-15": 300, "2027-01-05": 200 };
    const q = cuadreInsumos({ facturas: [facturaESS, facDic], inicios: [ini], papelPorDia: papel, hastaMes: "2027-01" });
    expect(q.filas.map((f) => f.mes)).toEqual(["2026-12", "2027-01"]);
    expect(q.filas[0]).toMatchObject({ iniPapel: 1200, compPapel: 4800, gastPapel: 400, exPapel: 5600, compTinta: 20 });
    expect(q.filas[0].gastTinta).toBeCloseTo(4, 1);
    expect(q.filas[0].exTinta).toBeCloseTo(8 + 20 - 4, 1);
    expect(q.filas[1]).toMatchObject({ iniPapel: 5600, compPapel: 0, gastPapel: 200, exPapel: 5400 });
    expect(q.avisos).toEqual([]);
    expect(q.mesesAlcanza).toBeGreaterThan(10);
  });
  test("la compra del día del inicio cuenta (el conteo es al empezar el día)", () => {
    const f = { ...facturaESS, fecha: "2026-12-01" };
    const q = cuadreInsumos({ facturas: [f], inicios: [ini], papelPorDia: {}, hastaMes: "2026-12" });
    expect(q.filas[0].compPapel).toBe(4800);
  });
  test("existencia negativa = falta factura o el conteo está bajo", () => {
    const q = cuadreInsumos({ facturas: [], inicios: [ini], papelPorDia: { "2026-12-10": 1500 }, hastaMes: "2026-12" });
    expect(q.avisos.some((a) => /papel/.test(a.texto) && a.nivel === "falta")).toBe(true);
  });
  test("usa el inicio más reciente hasta el mes elegido", () => {
    const nuevo = { fecha: "2027-01-01", papelMetros: 500, tintaLitros: 2 };
    const q = cuadreInsumos({ facturas: [], inicios: [ini, nuevo], papelPorDia: {}, hastaMes: "2027-01" });
    expect(q.inicio.fecha).toBe("2027-01-01");
    expect(q.filas.map((f) => f.mes)).toEqual(["2027-01"]);
    expect(q.filas[0].exPapel).toBe(500);
  });
});

describe("día a día con papel y tinta", () => {
  test("el saldo acumulado cierra igual que el del mes (insumos repartidos por metros)", () => {
    const r = diaADia({ anio: 2026, mes: 11, hastaISO: "2026-11-30", metrosPorDia: { "2026-11-13": 148, "2026-11-18": 10 }, sueldoDia: 100000, insumoMetro: 2376 });
    expect(r.totales.insumos).toBeCloseTo(158 * 2376, 0);
    expect(r.totales.saldo).toBeCloseTo(158 * 3500 - r.totales.sueldo - 158 * 2376, 0);
    expect(r.filas[r.filas.length - 1].saldoAcum).toBeCloseTo(r.totales.saldo, 0);
  });
});

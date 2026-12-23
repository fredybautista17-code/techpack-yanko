import { esAreaZonaCalor, procesoDeTrabajador, PROCESOS_ZONA_CALOR } from "./zona-calor-procesos";
import { cobroPorEntrada, diaADia, personasDeProceso, sueldoDiaDe, verificarSalidas } from "./zona-calor-sublimacion";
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
  test("retirado que sigue sublimando con sueldo fijo (caso Víctor)", () => {
    const base = { area: "ZONA CALOR", procesoZonaCalor: "Sublimación", sueldo: 1750905, auxilioTransporte: 249095 };
    const v = { id: "v", nombre: "Víctor", ...base, activo: false, fechaRetiro: "2026-11-30" };
    // mes de su retiro y anteriores: cuenta aunque no haya actividad (trabajaba)
    expect(personasDeProceso([v], 2026, 11).personas.map((p) => p.id)).toEqual(["v"]);
    expect(personasDeProceso([v], 2026, 10).personas.map((p) => p.id)).toEqual(["v"]);
    // después del retiro: solo si hay sublimación en el mes
    expect(personasDeProceso([v], 2026, 12).personas).toEqual([]);
    const r = personasDeProceso([v], 2026, 12, "Sublimación", { hayActividad: true });
    expect(r.personas.map((p) => [p.id, p.retirado])).toEqual([["v", true]]);
    expect(r.sueldoDia).toBeGreaterThan(0);
    // con una activa, la retirada de antes del mes no cuenta
    expect(personasDeProceso([v, { id: "a", nombre: "A", ...base }], 2026, 12, "Sublimación", { hayActividad: true }).personas.map((p) => p.id)).toEqual(["a"]);
    // varias retiradas: solo la más reciente; empate: ninguna
    const o = { id: "o", nombre: "Otra", ...base, activo: false, fechaRetiro: "2025-02-01" };
    expect(personasDeProceso([v, o], 2026, 12, "Sublimación", { hayActividad: true }).personas.map((p) => p.id)).toEqual(["v"]);
    expect(personasDeProceso([v, { ...o, fechaRetiro: "2026-11-30" }], 2026, 12, "Sublimación", { hayActividad: true }).personas).toEqual([]);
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
import { preciosDeInsumos, costoRealMes, cuadreInsumos, produccionDePersonas, repuestosDelMes } from "./zona-calor-sublimacion";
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

describe("costo real con las reglas editables (otros costos y mano de obra estándar)", () => {
  const precios = { papel: { precio: 1176.5 }, tinta: { precio: 120000 } };
  test("suma los otros costos por metro y mide la capacidad no usada contra la mano de obra estándar", () => {
    const c = costoRealMes({ metrosSublimados: 400, papelMetros: 400, precios, manoDeObra: 2000000, precioCobro: 3500, litrosPorMetro: 0.01, otrosPorMetro: 510, manoEstandarMetro: 700 });
    expect(c.papel).toBe(470600);
    expect(c.tinta).toBe(480000);
    expect(c.otros).toBe(204000);
    expect(c.total).toBe(470600 + 480000 + 204000 + 2000000);
    expect(c.manoEstandar).toBe(280000);
    expect(c.capacidadNoUsada).toBe(1720000);
    expect(c.costoPorMetro).toBeCloseTo(3154600 / 400, 2);
    expect(c.metrosEquilibrio).toBe(Math.ceil(2000000 / (3500 - 950600 / 400 - 510)));
  });
  test("si produce más de lo que paga su sueldo al estándar, la capacidad no usada es negativa", () => {
    const c = costoRealMes({ metrosSublimados: 4000, papelMetros: 4000, precios, manoDeObra: 2000000, manoEstandarMetro: 700 });
    expect(c.capacidadNoUsada).toBe(2000000 - 2800000);
  });
  test("los litros por metro editables cambian la tinta", () => {
    const c = costoRealMes({ metrosSublimados: 600, papelMetros: 600, precios, manoDeObra: 0, litrosPorMetro: 4 / 600 });
    expect(c.litros).toBeCloseTo(4, 3);
    expect(c.tinta).toBe(480000);
  });
  test("sin reglas nuevas se comporta como antes (otros = 0, 0,01 L por metro)", () => {
    const c = costoRealMes({ metrosSublimados: 400.5, papelMetros: 400.5, precios, manoDeObra: 2000000 });
    expect(c.otros).toBe(0);
    expect(c.litros).toBeCloseTo(4.005, 3);
  });
  test("el cuadre usa los litros por metro de las reglas", () => {
    const q = cuadreInsumos({ facturas: [], inicios: [{ fecha: "2026-12-01", papelMetros: 1200, tintaLitros: 8 }], papelPorDia: { "2026-12-10": 600 }, hastaMes: "2026-12", litrosPorMetro: 4 / 600 });
    expect(q.filas[0].gastTinta).toBeCloseTo(4, 2);
  });
});

describe("producción de cada persona (sublimación a mano de obra estándar + otros procesos de Nómina)", () => {
  const personas = [{ id: "v", nombre: "VICTOR MANUEL", sueldoDia: 100000 }];
  const base = { personas, mm: "2026-11", hastaISO: null, metrosBusint: 400.5, manoEstandarMetro: 700, diasMes: 20, diasPasados: 20 };
  test("sin registros usa los metros de Busint a la mano de obra estándar y los compara con el sueldo", () => {
    const [p] = produccionDePersonas({ ...base, produccion: [] });
    expect(p.fuenteSublimacion).toBe("busint");
    expect(p.sublimacion).toEqual({ metros: 400.5, valor: 280350 });
    expect(p.producido).toBe(280350);
    expect(p.sueldoPeriodo).toBe(2000000);
    expect(p.sinAprovechar).toBe(1719650);
    expect(p.cumple).toBe(false);
    expect(p.metrosPorDiaEstandar).toBeCloseTo(142.857, 2);
  });
  test("suma los otros procesos registrados en Nómina por proceso y los descuenta de la meta de sublimación", () => {
    const produccion = [
      { trabajadorId: "v", fecha: "2026-11-27", proceso: "BAJADA DE VINILO", cantidad: 28, precioReal: 615, total: 17220 },
      { trabajadorId: "v", fecha: "2026-11-10", proceso: "BAJADA DE VINILO", cantidad: 100, precioReal: 90, total: 9000 },
      { trabajadorId: "v", fecha: "2026-10-30", proceso: "BAJADA DE VINILO", cantidad: 50, precioReal: 90, total: 4500 }, // otro mes
      { trabajadorId: "otro", fecha: "2026-11-05", proceso: "TERMINACION", cantidad: 10, precioReal: 215, total: 2150 }, // otra persona
    ];
    const [p] = produccionDePersonas({ ...base, produccion });
    expect(p.otros).toEqual([{ proceso: "BAJADA DE VINILO", registros: 2, cantidad: 128, valor: 26220 }]);
    expect(p.otrosTotal).toBe(26220);
    expect(p.producido).toBe(280350 + 26220);
    expect(p.sinAprovechar).toBe(2000000 - 306570);
    expect(p.metrosNecesariosMes).toBeCloseTo((2000000 - 26220) / 700, 1);
    expect(p.faltanMetros).toBeCloseTo((2000000 - 26220) / 700 - 400.5, 1);
  });
  test("con registros de sublimación en Nómina se usan esos y no los de Busint", () => {
    const produccion = [
      { trabajadorId: "v", fecha: "2026-11-03", proceso: "SUBLIMACIÓN ROLLO", cantidad: 15, precioReal: 700, total: 10500 },
      { trabajadorId: "v", fecha: "2026-11-04", proceso: "SUBLIMACION ROLLO", cantidad: 20, precioReal: 700, total: 14000 },
    ];
    const [p] = produccionDePersonas({ ...base, produccion });
    expect(p.fuenteSublimacion).toBe("registros");
    expect(p.sublimacion).toEqual({ metros: 35, valor: 24500 });
    expect(p.metrosBusint).toBe(400.5);
    expect(p.otros).toEqual([]);
  });
  test("cumple cuando lo producido alcanza el sueldo del periodo y marca lo que queda por encima", () => {
    const [p] = produccionDePersonas({ ...base, metrosBusint: 3000, produccion: [] });
    expect(p.cumple).toBe(true);
    expect(p.sinAprovechar).toBe(0);
    expect(p.porEncima).toBe(100000);
    expect(p.faltanMetros).toBe(0);
  });
  test("a mitad de mes: sueldo hasta hoy, metros que faltan y por día restante", () => {
    const [p] = produccionDePersonas({ ...base, diasPasados: 10, metrosBusint: 200, produccion: [] });
    expect(p.sueldoPeriodo).toBe(1000000);
    expect(p.sueldoMes).toBe(2000000);
    expect(p.ritmoActual).toBe(20);
    expect(p.faltanMetros).toBeCloseTo(2000000 / 700 - 200, 1);
    expect(p.porDiaRestante).toBeCloseTo((2000000 / 700 - 200) / 10, 1);
  });
  test("la fecha tope deja fuera los registros posteriores", () => {
    const produccion = [{ trabajadorId: "v", fecha: "2026-11-27", proceso: "BAJADA DE VINILO", cantidad: 28, precioReal: 615, total: 17220 }];
    const [p] = produccionDePersonas({ ...base, hastaISO: "2026-11-20", produccion });
    expect(p.otros).toEqual([]);
  });
  test("sin mano de obra estándar no hay meta de metros; sin personas no hay filas", () => {
    expect(produccionDePersonas({ ...base, manoEstandarMetro: 0, produccion: [] })[0].faltanMetros).toBeNull();
    expect(produccionDePersonas({ ...base, personas: [], produccion: [] })).toEqual([]);
  });
  test("valora un registro sin total con cantidad × precio real", () => {
    const [p] = produccionDePersonas({ ...base, produccion: [{ trabajadorId: "v", fecha: "2026-11-02", proceso: "CORDON", cantidad: 10, precioReal: 100 }] });
    expect(p.otrosTotal).toBe(1000);
  });
  test("dos personas: los metros de Busint se reparten según su sueldo del día", () => {
    const ps = [{ id: "a", nombre: "A", sueldoDia: 100000 }, { id: "b", nombre: "B", sueldoDia: 50000 }];
    const r = produccionDePersonas({ ...base, personas: ps, metrosBusint: 300, produccion: [] });
    expect(r.map((x) => x.sublimacion.metros)).toEqual([200, 100]);
  });
});

describe("repuestos de Zona Calor (concepto REPCA de Busint)", () => {
  const facs = [
    { codigo: "800", proveedor: "REPUESTOS CALOR SAS", numeroFactura: "A-12", fecha: "2026-11-10", total: 595000, base: 500000 },
    { codigo: "801", proveedor: "MECANICOS DEL NORTE", numeroFactura: "77", fecha: "2026-11-25", total: 119000, base: null },
    { codigo: "800", proveedor: "REPUESTOS CALOR SAS", numeroFactura: "A-13", fecha: "2026-12-02", total: 238000, base: 200000 },
  ];
  test("solo cuenta el mes elegido y usa la base sin IVA que trae Busint", () => {
    const r = repuestosDelMes(facs, "2026-11", 19);
    expect(r.facturas.map((f) => f.numeroFactura)).toEqual(["77", "A-12"]);
    expect(r.facturas.find((f) => f.numeroFactura === "A-12")).toMatchObject({ valor: 500000, estimado: false });
  });
  test("si Busint no trae la base, al total se le quita el IVA de las reglas y se marca estimado", () => {
    const r = repuestosDelMes(facs, "2026-11", 19);
    expect(r.facturas.find((f) => f.numeroFactura === "77")).toMatchObject({ valor: 100000, estimado: true });
    expect(r.total).toBe(600000);
    expect(r.hayEstimados).toBe(true);
    expect(repuestosDelMes(facs, "2026-11", 0).facturas.find((f) => f.numeroFactura === "77").valor).toBe(119000);
  });
  test("en el mes en curso no cuenta lo facturado después de hoy", () => {
    expect(repuestosDelMes(facs, "2026-11", 19, "2026-11-15").total).toBe(500000);
  });
  test("sin lectura de Busint (null) no hay datos; sin facturas en el mes da 0", () => {
    expect(repuestosDelMes(null, "2026-11")).toMatchObject({ sinDatos: true, total: 0 });
    expect(repuestosDelMes(facs, "2026-10")).toMatchObject({ sinDatos: false, total: 0, hayEstimados: false });
  });
  test("el costo real suma los repuestos y los reparte entre los metros del mes", () => {
    const precios = { papel: { precio: 1176.5 }, tinta: { precio: 120000 } };
    const c = costoRealMes({ metrosSublimados: 400, papelMetros: 400, precios, manoDeObra: 2000000, precioCobro: 3500, litrosPorMetro: 0.01, otrosPorMetro: 510, manoEstandarMetro: 700, repuestos: 600000 });
    expect(c.repuestos).toBe(600000);
    expect(c.repuestosPorMetro).toBe(1500);
    expect(c.total).toBe(470600 + 480000 + 204000 + 600000 + 2000000);
    expect(c.metrosEquilibrio).toBeNull(); // con $1.500 de repuestos por metro el cobro ya no cubre los costos por metro
    const c2 = costoRealMes({ metrosSublimados: 400, papelMetros: 400, precios, manoDeObra: 2000000, precioCobro: 3500, litrosPorMetro: 0.01, otrosPorMetro: 510, manoEstandarMetro: 700, repuestos: 100000 });
    expect(c2.repuestosPorMetro).toBe(250);
    expect(c2.metrosEquilibrio).toBe(Math.ceil(2000000 / (3500 - 950600 / 400 - 510 - 250)));
  });
  test("sin repuestos el costo real queda como antes", () => {
    const precios = { papel: { precio: 1176.5 }, tinta: { precio: 120000 } };
    const a = costoRealMes({ metrosSublimados: 400, papelMetros: 400, precios, manoDeObra: 0 });
    expect(a.repuestos).toBe(0);
    expect(a.repuestosPorMetro).toBe(0);
  });
});

describe("detalle de precios por línea de factura (las 4 tintas y el papel)", () => {
  const factura = {
    id: "ESS", fecha: "2026-10-29", proveedor: "GRUPO ESS", numeroFactura: "49049",
    lineas: [
      { referencia: "FASTDRY-200", descripcion: "Sublimation paper", cantidad: 24, valorUnitario: 235300, descuentoPct: 0, tipo: "papel", medida: { unidad: "m", porUnidad: 200 } },
      { referencia: "INK-C", descripcion: "Tinta cyan", cantidad: 5, valorUnitario: 120000, descuentoPct: 0, tipo: "tinta", medida: { unidad: "L", porUnidad: 1 } },
      { referencia: "INK-K", descripcion: "Tinta negra", cantidad: 5, valorUnitario: 120000, descuentoPct: 0, tipo: "tinta", medida: { unidad: "L", porUnidad: 1 } },
      { referencia: "INK-Y", descripcion: "Tinta amarilla", cantidad: 5, valorUnitario: 120000, descuentoPct: 0, tipo: "tinta", medida: { unidad: "L", porUnidad: 1 } },
      { referencia: "INK-M", descripcion: "Tinta magenta", cantidad: 5, valorUnitario: 120000, descuentoPct: 0, tipo: "tinta", medida: { unidad: "L", porUnidad: 1 } },
    ],
  };
  test("cada color de tinta y el papel traen su precio por litro / metro", () => {
    const p = preciosDeInsumos([factura], "2026-11-30");
    expect(p.tinta.detalle.map((d) => d.nombre)).toEqual(["Tinta cyan", "Tinta negra", "Tinta amarilla", "Tinta magenta"]);
    p.tinta.detalle.forEach((d) => { expect(d.precio).toBe(120000); expect(d.cantidad).toBe(5); });
    expect(p.papel.detalle).toHaveLength(1);
    expect(p.papel.detalle[0].precio).toBeCloseTo(1176.5, 1);
    expect(p.tinta.precio).toBe(120000);
  });
});

describe("lo que se cobró, entrada por entrada", () => {
  const entradas = [
    { entrada: "30378", fecha: "2026-12-21", salida: "30949", metros: 44, cobro: 3500 },
    { entrada: "30240", fecha: "2026-12-12", salida: "30789", metros: 288, cobro: 3500 },
    { entrada: "30057", fecha: "2026-12-01", salida: "28959", metros: 308, cobro: null },
    { entrada: "29000", fecha: "2026-11-30", salida: "1", metros: 100, cobro: 3500 }, // otro mes
  ];
  test("suma metros × cobro de cada entrada del mes; la que no trae cobro usa la regla", () => {
    const r = cobroPorEntrada({ entradas, mm: "2026-12", precioRegla: 3500 });
    expect(r.filas.map((f) => [f.entrada, f.valor, f.deBusint])).toEqual([["30378", 154000, true], ["30240", 1008000, true], ["30057", 1078000, false]]);
    expect(r.metros).toBe(640);
    expect(r.valor).toBe(2240000);
    expect(r.hayDeRegla).toBe(true);
    expect(r.difiere).toBe(false);
  });
  test("si Busint cobró distinto a la regla, avisa la diferencia", () => {
    const r = cobroPorEntrada({ entradas: [{ entrada: "1", fecha: "2026-12-02", metros: 100, cobro: 4000 }], mm: "2026-12", precioRegla: 3500 });
    expect(r).toMatchObject({ valor: 400000, valorRegla: 350000, difiere: true });
  });
  test("respeta hastaISO y no falla sin entradas", () => {
    expect(cobroPorEntrada({ entradas, mm: "2026-12", hastaISO: "2026-12-15", precioRegla: 3500 }).filas.length).toBe(2);
    expect(cobroPorEntrada({ entradas: undefined, mm: "2026-12" })).toMatchObject({ filas: [], metros: 0, valor: 0 });
  });
});

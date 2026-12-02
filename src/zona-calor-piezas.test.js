// Sublimación pieza a pieza: piezas de Busint por lote (functions/sublimacion-busint.js) frente a lo registrado en Nómina como CALANDRAR (zona-calor-piezas.js).
import { piezasDelMes, papelPiezasPorDia } from "./zona-calor-piezas";
import { exclusionDeRegistroAutomatico } from "./zona-calor-rollo";

const sub = require("../functions/sublimacion-busint");

describe("piezasSublimacionPorLote (Busint)", () => {
  const fechas = new Map([["1", "2026-11-18"], ["2", "2026-11-20"], ["3", "2026-11-21"], ["4", "2026-10-02"], ["5", "2025-12-30"]]);
  const plantas = new Map([["1", 1018], ["2", 1018], ["3", 1015], ["4", 1018], ["5", 1018], ["99", 1018]]);
  const filas = [
    { Entrada: 1, NumLote: 7603, Proceso: "SUBLIMACION", Total: 1000, Costo: 850, Ref: "MANGA" },
    { Entrada: 2, NumLote: "7603", Proceso: "SUBLIMACION", Total: 1040, Costo: 850, Ref: "MANGA" },
    { Entrada: 1, NumLote: 7611, Proceso: "BAJADA DE VINILO", Total: 50, Costo: 390, Ref: "CAMICU" }, // otro proceso
    { Entrada: 3, NumLote: 7629, Proceso: "SUBLIMACION", Total: 500, Costo: 3350, Ref: "CAMICU" }, // planta externa
    { Entrada: 4, NumLote: 7551, Proceso: "SUBLIMACION", Total: 120, Costo: 3560, Ref: "UNI-01" },
    { Entrada: 5, NumLote: 7000, Proceso: "SUBLIMACION", Total: 9, Costo: 1, Ref: "X" }, // antes de 2026
    { Entrada: 1, NumLote: 0, Proceso: "SUBLIMACION", Total: 9, Costo: 1 }, // sin lote
    { Entrada: 99, NumLote: 7777, Proceso: "SUBLIMACION", Total: 9, Costo: 1 }, // sin fecha
  ];
  test("suma piezas y valor por lote, solo SUBLIMACION de plantas propias desde 2026, de la entrada más nueva a la más vieja", () => {
    const r = sub.piezasSublimacionPorLote({ filasRef: filas, fechasEntrada: fechas, codplantaPorEntrada: plantas, plantasPropias: new Set([1002, 1021, 1018]) });
    expect(r.lotes).toEqual([
      { numLote: "7603", ref: "MANGA", primera: "2026-11-18", fecha: "2026-11-20", piezas: 2040, valor: 1734000, cobro: 850, entradas: 2 },
      { numLote: "7551", ref: "UNI-01", primera: "2026-10-02", fecha: "2026-10-02", piezas: 120, valor: 427200, cobro: 3560, entradas: 1 },
    ]);
  });
  test("las entradas sin fecha válida salen aparte en vez de perderse", () => {
    const r = sub.piezasSublimacionPorLote({ filasRef: filas, fechasEntrada: fechas, codplantaPorEntrada: plantas, plantasPropias: new Set([1002, 1021, 1018]) });
    expect(r.sinFecha).toEqual([{ numLote: "7777", ref: "", piezas: 9 }]);
  });
  test("tolera vacío", () => { expect(sub.piezasSublimacionPorLote({ filasRef: null, fechasEntrada: new Map(), codplantaPorEntrada: new Map() })).toEqual({ lotes: [], sinFecha: [] }); });
});

describe("piezasDelMes (Busint vs Nómina CALANDRAR)", () => {
  const lotes = [
    { numLote: "7629", ref: "CAMICU", fecha: "2026-11-27", piezas: 500, valor: 1675000, cobro: 3350 },
    { numLote: "7630", ref: "CAMICU", fecha: "2026-11-27", piezas: 100, valor: 335000, cobro: 3350 },
    { numLote: "7603", ref: "MANGA", fecha: "2026-11-18", piezas: 2040, valor: 1734000, cobro: 850 },
    { numLote: "7550", ref: "UNI-01", fecha: "2026-10-30", piezas: 120, valor: 427200, cobro: 3560 }, // otro mes
  ];
  const reg = (numLote, cantidad, precio, quien, extra = {}) => ({ id: `${numLote}${cantidad}${quien}`, proceso: "CALANDRAR", numLote, cantidad, total: cantidad * precio, trabajadorNombre: quien, fecha: "2026-11-28", ...extra });
  const produccion = [reg("7629", 500, 600, "VICTOR MANUEL"), reg("7603", 1000, 150, "VICTOR MANUEL"), reg("7603", 500, 150, "SARA PEREZ"), { id: "x", proceso: "SUBLIMACION ROLLO", numLote: "7629", cantidad: 5, total: 5, fecha: "2026-11-28" }];

  test("solo cuenta los lotes del mes y calcula estado, faltan y valores", () => {
    const r = piezasDelMes({ lotes, produccion, mm: "2026-11" });
    expect(r.lista.map((x) => [x.numLote, x.estado, x.registradas, x.faltan])).toEqual([["7629", "completa", 500, 0], ["7630", "sin_registrar", 0, 100], ["7603", "parcial", 1500, 540]]);
    expect(r.lista.find((x) => x.numLote === "7603")).toMatchObject({ valorNomina: 225000, precioRegistrado: 150, quienes: ["VICTOR", "SARA"] });
    expect(r.totales).toMatchObject({ lotes: 3, piezas: 2640, registradas: 2000, valorNomina: 525000, faltan: 640 });
  });
  test("el valor pendiente se estima con el precio registrado de la referencia y avisa los lotes sin precio de referencia", () => {
    const r = piezasDelMes({ lotes, produccion, mm: "2026-11" });
    // 7603: 540 × 150 = 81.000; 7630 (CAMICU, ya tiene precio 600 de 7629): 100 × 600 = 60.000
    expect(r.totales.valorPendiente).toBe(141000);
    expect(r.totales.pendientesSinPrecio).toBe(0);
    const sinPrecio = piezasDelMes({ lotes, produccion: [reg("7603", 1000, 150, "A")], mm: "2026-11" });
    expect(sinPrecio.totales.pendientesSinPrecio).toBe(2); // 7629 y 7630: CAMICU sin precio registrado
  });
  test("por referencia: cobro de Busint, valor registrado en Nómina y parte de la persona", () => {
    const r = piezasDelMes({ lotes, produccion, mm: "2026-11" });
    const cam = r.porReferencia.find((x) => x.ref === "CAMICU");
    expect(cam).toMatchObject({ piezas: 600, cobro: 3350, precioRegistrado: 600 });
    expect(cam.parte).toBeCloseTo(600 / 3350, 5);
    expect(r.porReferencia.find((x) => x.ref === "MANGA").parte).toBeCloseTo(150 / 850, 5);
  });
  test("lo registrado de más sale como excedido", () => {
    const r = piezasDelMes({ lotes, produccion: [reg("7630", 120, 600, "A")], mm: "2026-11" });
    expect(r.excedidas.map((x) => [x.numLote, x.registradas, x.piezas])).toEqual([["7630", 120, 100]]);
  });
  test("un registro del mes con un lote que Busint no trae sale como huérfano; el proceso rollo no cuenta", () => {
    const r = piezasDelMes({ lotes, produccion: [reg("9999", 30, 600, "A"), reg("9998", 5, 600, "A", { fecha: "2026-10-01" })], mm: "2026-11" });
    expect(r.huerfanos).toEqual([{ numLote: "9999", registradas: 30 }]);
  });
  test("pasa los lotes sin fecha para avisarlos", () => {
    expect(piezasDelMes({ lotes, produccion, mm: "2026-11", sinFecha: [{ numLote: "7777", ref: "CAMICU", piezas: 50 }] }).sinFecha).toEqual([{ numLote: "7777", ref: "CAMICU", piezas: 50 }]);
  });
  test("hasta una fecha deja fuera los lotes posteriores, y tolera datos vacíos", () => {
    expect(piezasDelMes({ lotes, produccion, mm: "2026-11", hastaISO: "2026-11-20" }).lista.map((x) => x.numLote)).toEqual(["7603"]);
    expect(piezasDelMes({ mm: "2026-11" })).toMatchObject({ lista: [], totales: { lotes: 0, piezas: 0, faltan: 0 } });
  });
});

describe("papel y costo real de pieza a pieza (metros de la ficha de Busint)", () => {
  const lotes = [
    { numLote: "7630", ref: "CAMICU", fecha: "2026-12-02", piezas: 100, valor: 335000, cobro: 3350, metrosPorPieza: 0.7, metrosPapel: 70 },
    { numLote: "7603", ref: "MANGA", fecha: "2026-12-04", piezas: 200, valor: 170000, cobro: 850, metrosPorPieza: 0.18, metrosPapel: 36 },
    { numLote: "7700", ref: "ZZ99", fecha: "2026-12-04", piezas: 50, valor: 50000, cobro: 1000, metrosPorPieza: null, metrosPapel: null },
  ];
  const reglas = { manoObraMetroPieza: 1400 };
  test("mano de obra y costo real por pieza = metros × tarifa; el margen sale contra lo que cobra Busint", () => {
    const r = piezasDelMes({ lotes, produccion: [], mm: "2026-12", reglas, costoMetroPieza: 4786 });
    const camicu = r.lista.find((x) => x.numLote === "7630");
    expect(camicu).toMatchObject({ metrosPorPieza: 0.7, metrosPapel: 70, manoObraPieza: 980, costoRealPieza: 3350, costoReal: 335000, margen: 0 });
    expect(r.lista.find((x) => x.numLote === "7603")).toMatchObject({ manoObraPieza: 252, costoRealPieza: 861 });
    expect(r.totales.metrosPapel).toBe(106);
    expect(r.totales.manoObraFicha).toBe(980 * 100 + 252 * 200);
    expect(r.totales.lotesSinFicha).toBe(1);
  });
  test("sin facturas no hay costo real, pero sí papel y mano de obra", () => {
    const r = piezasDelMes({ lotes, produccion: [], mm: "2026-12", reglas, costoMetroPieza: null });
    expect(r.lista[0]).toMatchObject({ metrosPapel: expect.any(Number), costoRealPieza: null, costoReal: null, margen: null });
    expect(r.totales.lotesSinCosto).toBe(2);
    expect(r.totales.costoReal).toBe(0);
  });
  test("papelPiezasPorDia suma los metros por la fecha del lote y salta los lotes sin ficha", () => {
    expect(papelPiezasPorDia(lotes)).toEqual({ "2026-12-02": 70, "2026-12-04": 36 });
    expect(papelPiezasPorDia(null)).toEqual({});
  });
});

describe("exclusionDeRegistroAutomatico", () => {
  test("solo un registro automático deja exclusión, igual que en el servidor", () => {
    const auto = { id: "auto_rollo_5100_18050", origenAutomatico: "sublimacion_busint", claveAuto: "rollo_5100", cantidad: 180.5, proceso: "SUBLIMACION ROLLO", fecha: "2026-12-03" };
    expect(exclusionDeRegistroAutomatico(auto)).toEqual({ id: "auto_rollo_5100_18050", clave: "rollo_5100", cantidad: 180.5, proceso: "SUBLIMACION ROLLO", fecha: "2026-12-03" });
    expect(exclusionDeRegistroAutomatico({ id: "x", proceso: "CALANDRAR", cantidad: 3 })).toBeNull();
    expect(require("../functions/sublimacion-automatica").exclusionDeRegistro(auto)).toEqual(exclusionDeRegistroAutomatico(auto));
  });
});

describe("pieza a pieza por registrar (valor para la nómina de la persona)", () => {
  const lotes = [
    { numLote: "7629", ref: "CAMICU", fecha: "2026-11-27", piezas: 500, valor: 1675000, metrosPorPieza: 0.5 },
    { numLote: "7630", ref: "CAMICU", fecha: "2026-11-27", piezas: 100, valor: 335000, metrosPorPieza: 0.5 },
    { numLote: "7603", ref: "MANGA", fecha: "2026-11-18", piezas: 2040, valor: 1734000 }, // sin papel en la ficha
    { numLote: "7550", ref: "UNI-01", fecha: "2026-10-30", piezas: 120, valor: 427200, metrosPorPieza: 1 }, // otro mes
  ];
  const reglas = { manoObraMetroPieza: 1400 };
  const reg = (numLote, cantidad) => ({ id: `${numLote}${cantidad}`, proceso: "CALANDRAR", numLote, cantidad, total: cantidad * 700, trabajadorNombre: "VICTOR", fecha: "2026-11-28" });
  test("valora lo que falta por registrar a metros de papel × mano de obra por metro, solo del mes", () => {
    const r = piezasDelMes({ lotes, produccion: [reg("7629", 200)], mm: "2026-11", reglas });
    expect(r.porRegistrar.lotes.map((x) => [x.numLote, x.faltan, x.valorPieza, x.valor])).toEqual([["7629", 300, 700, 210000], ["7630", 100, 700, 70000]]);
    expect(r.porRegistrar).toMatchObject({ piezas: 400, metros: 200, valor: 280000 });
    expect(r.porRegistrar.sinFicha.map((x) => x.numLote)).toEqual(["7603"]);
  });
  test("lo ya registrado completo no aparece y sin reglas no se valora", () => {
    const r = piezasDelMes({ lotes, produccion: [reg("7629", 500), reg("7630", 100)], mm: "2026-11", reglas });
    expect(r.porRegistrar.lotes).toEqual([]);
    expect(r.porRegistrar.valor).toBe(0);
    const sin = piezasDelMes({ lotes, produccion: [], mm: "2026-11" });
    expect(sin.porRegistrar.lotes).toEqual([]);
    expect(sin.porRegistrar.sinFicha).toHaveLength(3);
  });
});

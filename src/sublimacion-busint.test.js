// Sublimación desde Busint (functions/sublimacion-busint.js): metros que regresan sublimados por día y salidas de tela de la planta 1018.
const s = require("../functions/sublimacion-busint");

const nombres = new Map([["6029", "INTERLOCK EYE SUBLIMADA ROJO"], ["454", "INTERLOCK EYE"], ["1383", "PACHOLIN"], ["2743", "SUBLIMATION PAPER FASTDRY 1.6M*200M"], ["565", "PAPEL SUBLIMACION"], ["77", "BOTON"]]);
const cabEntradas = [
  { Entrada: 500, Codplanta: 1018, Fecha: "2026-11-17T00:00:00" },
  { Entrada: 501, Codplanta: 1018, Fecha: "2026-11-18T00:00:00" },
  { Entrada: 502, Codplanta: 1002, Fecha: "2026-11-18T00:00:00" }, // otra planta
];
const detEntradas = [
  { Entrada: 500, Codcomp: 6029, Cant: 40 },
  { Entrada: 501, Codcomp: 6029, Cant: 25.5 },
  { Entrada: 501, Codcomp: 77, Cant: 9 },    // no es tela sublimada
  { Entrada: 502, Codcomp: 6029, Cant: 99 }, // planta 1002: no cuenta
];
const cabSalidas = [
  { Salida: 28959, Codplanta: 1018, Fecha: "2026-09-08T00:00:00" },
  { Salida: 30370, Codplanta: 1018, Fecha: "2026-11-18T00:00:00" },
  { Salida: 30000, Codplanta: 1002, Fecha: "2026-11-10T00:00:00" },
];
const detSalidas = [
  { Salida: 28959, Codcomp: 1383, Cant: 560 },
  { Salida: 28959, Codcomp: 565, Cant: 565 },   // papel: no son metros de tela
  { Salida: 30370, Codcomp: 454, Cant: 10 },
  { Salida: 30370, Codcomp: 2743, Cant: 15 },   // papel
  { Salida: 30000, Codcomp: 454, Cant: 70 },    // planta 1002
];

describe("calcularSublimacion", () => {
  const r = s.calcularSublimacion({ cabEntradas, detEntradas, cabSalidas, detSalidas, nombresComp: nombres });
  test("metros sublimados por día solo de la planta 1018 y solo tela sublimada", () => {
    expect(r.metrosPorDia).toEqual({ "2026-11-17": 40, "2026-11-18": 25.5 });
  });
  test("salidas de tela sin contar el papel", () => {
    expect(r.salidas.map((x) => [x.salida, x.fecha, x.metros])).toEqual([["28959", "2026-09-08", 560], ["30370", "2026-11-18", 10]]);
  });
  test("deja a la vista qué usó", () => {
    expect(r.mapeo).toMatchObject({ cabecerasEntrada: 3, cabecerasSalida: 3, lineasEntradaSublimada: 2, lineasSalidaTela: 2 });
    expect(r.avisos).toEqual([]);
  });
  test("papel gastado por día: líneas de papel de las salidas de la planta 1018 (no el protector ni otras plantas)", () => {
    const det = [
      ...detSalidas,
      { Salida: 30370, Codcomp: 2743, Cant: 200 },
      { Salida: 30000, Codcomp: 2743, Cant: 999 }, // otra planta
      { Salida: 30370, Codcomp: 9001, Cant: 50 },  // papel protector
    ];
    const n = new Map([...nombres, ["9001", "PAPEL PROTECTOR"]]);
    const v = s.calcularSublimacion({ cabEntradas, detEntradas, cabSalidas, detSalidas: det, nombresComp: n });
    expect(v.papelPorDia["2026-11-18"]).toBe(215);
    expect(v.mapeo.papelSalidaPorCodigo.map((x) => x.codcomp).sort()).toEqual(["2743", "565"]);
  });
  test("si faltan las cabeceras avisa en vez de inventar", () => {
    const v = s.calcularSublimacion({ cabEntradas: [], detEntradas, cabSalidas: [], detSalidas, nombresComp: nombres });
    expect(v.metrosPorDia).toEqual({});
    expect(v.avisos.length).toBe(2);
  });
  test("acepta la fecha como objeto year/month/day", () => {
    const v = s.calcularSublimacion({ cabEntradas: [{ Entrada: 1, Codplanta: 1018, Fecha: { year: 2026, month: 11, day: 5 } }], detEntradas: [{ Entrada: 1, Codcomp: 6029, Cant: 12 }], cabSalidas: [], detSalidas: [], nombresComp: nombres });
    expect(v.metrosPorDia).toEqual({ "2026-11-05": 12 });
  });
});

describe("asignarRegresados (por orden de llegada)", () => {
  test("lo regresado cubre primero la salida más antigua", () => {
    const out = s.asignarRegresados([{ salida: "B", fecha: "2026-11-18", metros: 10 }, { salida: "A", fecha: "2026-09-08", metros: 560 }], 565.5);
    expect(out.map((x) => [x.salida, x.regresados])).toEqual([["A", 560], ["B", 5.5]]);
  });
  test("sin entradas, nada regresa", () => {
    expect(s.asignarRegresados([{ salida: "A", fecha: "2026-09-08", metros: 560 }], 0)[0].regresados).toBe(0);
  });
});

describe("vínculo entrada → salida por NumOC (lo que se vio en Busint)", () => {
  const nom = new Map([["183", "AMORELA 001"], ["6033", "AMORELA SUBLIMADA 441"], ["2743", "SUBLIMATION PAPER 001"], ["1383", "PACHOLIN"]]);
  const cabE = [
    { Entrada: 29977, Codplanta: 1018, Fecha: { year: 2026, month: 11, day: 27 }, NumOC: 30318 },
    { Entrada: 29987, Codplanta: 1018, Fecha: { year: 2026, month: 11, day: 27 }, NumOC: 30318 },
    { Entrada: 100, Codplanta: 1002, Fecha: { year: 2026, month: 11, day: 27 }, NumOC: 30318 }, // otra planta
  ];
  const detE = [
    { Entrada: 29977, Codcomp: 183, Codcomp1: 6033, Cant: 36 },   // regresó sublimada
    { Entrada: 29977, Codcomp: 2743, Codcomp1: 2743, Cant: 150 }, // papel: no cuenta
    { Entrada: 29987, Codcomp: 183, Codcomp1: 183, Cant: 76 },    // tela que vuelve sin sublimar: cuenta como regresada, no como sublimada
    { Entrada: 100, Codcomp: 183, Codcomp1: 6033, Cant: 500 },
  ];
  const cabS = [{ salida: 30318, Codplanta: 1018, Fecha: { year: 2026, month: 11, day: 20 } }, { salida: 28959, Codplanta: 1018, Fecha: { year: 2026, month: 9, day: 8 } }];
  const detS = [{ Salida: 30318, Codcomp: 183, Cant: 150 }, { Salida: 30318, Codcomp: 2743, Cant: 150 }, { Salida: 28959, Codcomp: 1383, Cant: 560 }];
  const r = s.calcularSublimacion({ cabEntradas: cabE, detEntradas: detE, cabSalidas: cabS, detSalidas: detS, nombresComp: nom });
  test("solo la tela sublimada suma a los metros del día", () => {
    expect(r.metrosPorDia).toEqual({ "2026-11-27": 36 });
  });
  test("lo regresado de cada salida sale de las entradas que la citan en NumOC", () => {
    expect(r.salidas.map((x) => [x.salida, x.metros, x.regresados])).toEqual([["30318", 150, 112], ["28959", 560, 0]]);
  });
  test("la línea con cobro de sublimación (Costos > 0) cuenta como sublimada aunque conserve el código de la tela blanca", () => {
    const d2 = detE.map((x) => (x.Entrada === 29987 ? { ...x, Costos: 3500 } : x));
    const v = s.calcularSublimacion({ cabEntradas: cabE, detEntradas: d2, cabSalidas: cabS, detSalidas: detS, nombresComp: nom });
    expect(v.metrosPorDia).toEqual({ "2026-11-27": 112 });
    expect(v.salidas[0].regresados).toBe(112);
  });
  test("cuenta las entradas enlazadas", () => {
    expect(r.mapeo).toMatchObject({ entradasEnlazadasASalida: 2, entradasSinSalidaEncontrada: 0, lineasEntradaSublimada: 1, lineasEntradaTelaNoSublimada: 1 });
  });
});


describe("cobro de sublimación por entrada (columna Costos)", () => {
  const cab = [{ Entrada: 700, Codplanta: 1018, Fecha: "2026-12-02T00:00:00", NumOC: 800 }, { Entrada: 701, Codplanta: 1018, Fecha: "2026-12-03T00:00:00", NumOC: 801 }];
  const det = [
    { Entrada: 700, Codcomp: 6029, Cant: 100, Costos: 4000 },
    { Entrada: 700, Codcomp: 6029, Cant: 50, Costos: 3500 },
    { Entrada: 701, Codcomp: 6029, Cant: 30 }, // sin Costos
  ];
  const r = s.calcularSublimacion({ cabEntradas: cab, detEntradas: det, cabSalidas: [], detSalidas: [], nombresComp: nombres });
  test("cada línea de entrada trae su cobro", () => {
    expect(r.entradas.map((e) => [e.numero, e.metros, e.cobro])).toEqual([["700", 100, 4000], ["700", 50, 3500], ["701", 30, 0]]);
  });
  test("entradasParaRegistro da el cobro promedio por metro (null si Busint no lo trae)", () => {
    const e = s.entradasParaRegistro(r.entradas, "2026-12-01");
    expect(e.find((x) => x.entrada === "700")).toMatchObject({ metros: 150, cobro: 3833.33 });
    expect(e.find((x) => x.entrada === "701").cobro).toBeNull();
    expect(Object.keys(e[0])).not.toContain("valorCobro");
  });
});

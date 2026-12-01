// Diagnóstico de lote en las salidas de Sublimación (functions/sublimacion-lote-diagnostico.js).
const { analizarLoteEnSalidas, resumenCandidatas, compacta, lleno } = require("../functions/sublimacion-lote-diagnostico");

const nombres = new Map([["454", "INTERLOCK EYE"], ["2743", "PAPEL FASTDRY"]]);

describe("lleno", () => {
  test.each([["x", true], [" 7568 ", true], ["", false], ["0", false], [null, false], [undefined, false], ["null", false], [{ year: 2026, month: 11, day: 3 }, true]])("%p → %p", (v, e) => { expect(lleno(v)).toBe(e); });
});

describe("compacta", () => {
  test("fechas como texto y textos largos recortados", () => {
    const c = compacta({ Fecha: { year: 2026, month: 11, day: 3 }, Obs: "x".repeat(200), N: 5 });
    expect(c.Fecha).toBe("2026-11-03");
    expect(c.Obs).toHaveLength(80);
    expect(c.N).toBe(5);
  });
});

describe("resumenCandidatas", () => {
  test("cuenta cuántas filas traen cada columna candidata y da ejemplos distintos", () => {
    const r = resumenCandidatas([{ Lote: "7568", Cant: 5 }, { Lote: "7568" }, { Lote: "" }, { Lote: "7570" }]);
    expect(r).toEqual([{ columna: "Lote", conValor: 3, de: 4, valoresDistintos: 2, ejemplos: ["7568", "7570"] }]);
  });
  test("sin filas no hay candidatas", () => { expect(resumenCandidatas([])).toEqual([]); });
});

describe("analizarLoteEnSalidas", () => {
  const cabSalidas = [
    { salida: 30565, Fecha: "2026-11-20", Codplanta: 1018, Lote: "7568", Observaciones: "tela amorela" },
    { salida: 30700, Fecha: "2026-11-25", Codplanta: 1018, Lote: "", Observaciones: "" },
    { salida: 99, Fecha: "2026-11-26", Codplanta: 1015, Lote: "1", Observaciones: "" },
    { salida: 1, Fecha: "2025-05-01", Codplanta: 1018, Lote: "9", Observaciones: "" },
  ];
  const detSalidas = [
    { salida: 30565, Codcomp: 454, Cant: 400, NumOrden: "3869" },
    { salida: 30565, Codcomp: 2743, Cant: 400, NumOrden: "3869" },
    { salida: 30700, Codcomp: 454, Cant: 200, NumOrden: "" },
    { salida: 99, Codcomp: 454, Cant: 50, NumOrden: "5" },
  ];
  const r = analizarLoteEnSalidas({ cabSalidas, detSalidas, cabEntradas: [{ Entrada: 1, NumOC: 30565 }], nombresComp: nombres });

  test("solo toma las salidas de la planta 1018 del año", () => {
    expect(r.salidasDeLaPlantaDesde).toBe(2);
    expect(r.ultimasSalidas.map((s) => s.salida)).toEqual(["30700", "30565"]);
  });
  test("lista las líneas de cada salida con el nombre del componente", () => {
    const s = r.ultimasSalidas.find((x) => x.salida === "30565");
    expect(s.lineas).toHaveLength(2);
    expect(s.lineas[0]._componente).toBe("INTERLOCK EYE");
  });
  test("detecta cuántas salidas traen el lote (cabecera) y la orden (líneas)", () => {
    const lote = r.candidatasEnCabecera.find((c) => c.columna === "Lote");
    expect(lote).toMatchObject({ conValor: 1, de: 2, ejemplos: ["7568"] });
    const orden = r.candidatasEnLineas.find((c) => c.columna === "NumOrden");
    expect(orden).toMatchObject({ conValor: 2, de: 3 });
    expect(r.traeLote).toBe(true);
    expect(r.posiblesCamposDeLote.map((p) => `${p.donde}:${p.columna}`)).toEqual(expect.arrayContaining(["cabecera de la salida:Lote", "líneas de la salida:NumOrden"]));
  });
  test("nombres de columnas", () => {
    expect(r.columnasCabeceraSalida).toEqual(["salida", "Fecha", "Codplanta", "Lote", "Observaciones"]);
    expect(r.columnasCabeceraEntrada).toEqual(["Entrada", "NumOC"]);
  });
  test("sin ninguna columna de lote → traeLote es falso", () => {
    const x = analizarLoteEnSalidas({ cabSalidas: [{ salida: 1, Fecha: "2026-11-01", Codplanta: 1018 }], detSalidas: [{ salida: 1, Codcomp: 454, Cant: 10 }], cabEntradas: [], nombresComp: nombres });
    expect(x.traeLote).toBe(false);
    expect(x.salidasDeLaPlantaDesde).toBe(1);
  });
  test("sin salidas de la planta avisa", () => {
    const x = analizarLoteEnSalidas({ cabSalidas: [{ salida: 1, Fecha: "2026-11-01", Codplanta: 1015 }], detSalidas: [], cabEntradas: [], nombresComp: nombres });
    expect(x.avisos[0]).toMatch(/No hay salidas de la planta 1018/);
  });
  test("tolera tablas vacías", () => {
    const x = analizarLoteEnSalidas({});
    expect(x.salidasDeLaPlantaDesde).toBe(0);
    expect(x.ultimasSalidas).toEqual([]);
  });
});

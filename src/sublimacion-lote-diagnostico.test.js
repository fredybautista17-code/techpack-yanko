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

// ---- (2026-12-01) persona asignada y proceso/lote de las tablas «ref» ----
const { analizarReferenciaPlanta } = require("../functions/sublimacion-lote-diagnostico");

describe("analizarLoteEnSalidas — persona asignada", () => {
  test("detecta una columna de operario en la cabecera de la entrada de la planta 1018", () => {
    const r = analizarLoteEnSalidas({
      cabSalidas: [{ salida: 1, Fecha: "2026-11-01", Codplanta: 1018 }],
      detSalidas: [],
      cabEntradas: [
        { Entrada: 10, Fecha: "2026-11-02", Codplanta: 1018, Operario: "VICTOR PORRAS" },
        { Entrada: 11, Fecha: "2026-11-03", Codplanta: 1018, Operario: "" },
        { Entrada: 12, Fecha: "2026-11-03", Codplanta: 1002, Operario: "OTRO" },
      ],
      nombresComp: nombres,
    });
    expect(r.entradasDeLaPlantaDesde).toBe(2);
    expect(r.traePersona).toBe(true);
    expect(r.posiblesCamposDePersona[0]).toMatchObject({ donde: "cabecera de la entrada", columna: "Operario", conValor: 1, de: 2, ejemplos: ["VICTOR PORRAS"] });
  });
  test("sin columna de persona → traePersona falso", () => {
    const r = analizarLoteEnSalidas({ cabSalidas: [], detSalidas: [], cabEntradas: [{ Entrada: 10, Fecha: "2026-11-02", Codplanta: 1018, NumOC: 5 }], nombresComp: nombres });
    expect(r.traePersona).toBe(false);
  });
});

describe("analizarReferenciaPlanta", () => {
  const cabeceras = [
    { Entrada: 100, Fecha: "2026-11-20", Codplanta: 1018 },
    { Entrada: 101, Fecha: "2026-11-25", Codplanta: 1018 },
    { Entrada: 102, Fecha: "2026-11-26", Codplanta: 1002 },
    { Entrada: 90, Fecha: "2025-01-01", Codplanta: 1018 },
  ];
  const filasRef = [
    { Entrada: 100, NumLote: 7568, Proceso: "SUBLIMACION", Total: 15, Costo: 3500 },
    { Entrada: 101, NumLote: 7568, Proceso: "SUBLIMACION", Total: 20, Costo: 3500 },
    { Entrada: 101, NumLote: 7570, Proceso: "SUBLIMACION", Total: 5, Costo: 3500 },
    { Entrada: 102, NumLote: 1, Proceso: "TERMINACION", Total: 288, Costo: 215 },
    { Entrada: 90, NumLote: 2, Proceso: "SUBLIMACION", Total: 99, Costo: 1 },
  ];
  const r = analizarReferenciaPlanta({ filasRef, cabeceras, reNumero: /^entrada$/i });
  test("solo la planta 1018 y del año", () => { expect(r.filasDeLaPlantaDesde).toBe(3); });
  test("agrupa por el nombre exacto del proceso con metros, valor y lotes", () => {
    expect(r.procesos).toEqual([{ proceso: "SUBLIMACION", filas: 3, total: 40, valorTotal: 140000, lotes: 2, ejemplosDeLote: ["7568", "7570"], ultimaFecha: "2026-11-25" }]);
  });
  test("lista las últimas líneas con su fecha, de la más nueva a la más vieja", () => {
    expect(r.ultimas.map((x) => x.Entrada)).toEqual([101, 101, 100]);
    expect(r.columnas).toEqual(["Entrada", "NumLote", "Proceso", "Total", "Costo"]);
  });
  test("avisa si las tablas vienen vacías", () => {
    const x = analizarReferenciaPlanta({ filasRef: [], cabeceras: [], reNumero: /^entrada$/i });
    expect(x.avisos.length).toBe(2);
    expect(x.procesos).toEqual([]);
  });
});

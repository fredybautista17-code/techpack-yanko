import { filasPagoPorDias, quincenasDelRango, sinAreaCC } from "./pago-por-dias-cc";

const xio = { id: "x1", nombre: "XIOMARA VERA", area: "", activo: true, tipoNomina: "Por días", valorDia: 85000 };
describe("pago por días en Centro de Costo", () => {
  test("quincenas de diciembre", () => {
    expect(quincenasDelRango("2026-12-01", "2026-12-31").map((q) => q.periodoId)).toEqual(["2026-12-Q1", "2026-12-Q2"]);
    expect(quincenasDelRango("2026-12-16", "2027-01-10").map((q) => q.periodoId)).toEqual(["2026-12-Q2", "2027-01-Q1"]);
  });
  test("sin área", () => {
    expect(sinAreaCC({ area: "" })).toBe(true);
    expect(sinAreaCC({ area: "Sin asignar" })).toBe(true);
    expect(sinAreaCC({ area: "Diseño" })).toBe(false);
  });
  test("cerrada + cargada", () => {
    const r = filasPagoPorDias({
      trabajadores: [xio, { id: "d1", nombre: "CON AREA", area: "Diseño", tipoNomina: "Por días" }],
      liquidaciones: [{ trabajadorId: "x1", periodoId: "2026-12-Q1", diasPagados: 8, valorDia: 85000, pagoDias: 680000, totalHoras: 0, totalHorasExtra: 0, bonificacionPuntual: 0, netoAPagar: 680000 }],
      diasHuellero: ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23"].map((f) => ({ fecha: f, trabajadorId: "x1" })),
      inicio: "2026-12-01", fin: "2026-12-31", hoy: "2026-12-26",
    });
    const deXio = r.filas.filter((f) => f.trabajadorId === "x1");
    expect(deXio).toHaveLength(2);
    expect(deXio[0]).toMatchObject({ confirmada: true, total: 680000, dias: 8, sinArea: true });
    expect(deXio[1]).toMatchObject({ confirmada: false, dias: 6, total: 510000 });
    // la persona con área también entra (ficha Por días), pero NO sale de su área
    expect(r.filas.filter((f) => f.trabajadorId === "d1").every((f) => f.sinArea === false)).toBe(true);
    expect(r.idsSinArea.has("x1")).toBe(true);
    expect(r.idsSinArea.has("d1")).toBe(false);
    expect(r.ids.has("d1")).toBe(true);
    expect(deXio[0].total + deXio[1].total).toBe(1190000);
  });
  test("quincena que no ha empezado no suma", () => {
    const r = filasPagoPorDias({ trabajadores: [xio], inicio: "2026-12-01", fin: "2026-12-31", hoy: "2026-12-10" });
    expect(r.filas.map((f) => f.periodoId)).toEqual(["2026-12-Q1"]);
  });
  test("agregada a mano sin ficha Por días", () => {
    const t = { id: "a1", nombre: "AGREGADA", area: "", activo: true, tipoNomina: "Fiscal", sueldo: 3000000 };
    const r = filasPagoPorDias({
      trabajadores: [t], agregadas: [{ trabajadorId: "a1", periodoId: "2026-12-Q2" }],
      diasHuellero: [{ fecha: "2026-12-22", trabajadorId: "a1" }], inicio: "2026-12-01", fin: "2026-12-31", hoy: "2026-12-26",
    });
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0]).toMatchObject({ dias: 1, valorDia: 100000, total: 100000, confirmada: false });
  });
  test("agregada quitada y retirado: solo días después del retiro", () => {
    const t = { id: "r1", nombre: "RET", area: "", activo: false, fechaRetiro: "2026-12-20", tipoNomina: "Fiscal", valorDia: 50000 };
    const r = filasPagoPorDias({
      trabajadores: [t], agregadas: [{ trabajadorId: "r1", periodoId: "2026-12-Q2", quitada: true }, { trabajadorId: "r1", periodoId: "2026-12-Q1" }],
      diasHuellero: [{ fecha: "2026-12-19", trabajadorId: "r1" }, { fecha: "2026-12-22", trabajadorId: "r1" }], inicio: "2026-12-16", fin: "2026-12-31", hoy: "2026-12-26",
    });
    expect(r.filas).toHaveLength(0);
  });
  test("liquidación de Destajo retirado no cuenta aquí", () => {
    const r = filasPagoPorDias({ trabajadores: [{ ...xio, tipoNomina: "Fiscal" }], liquidaciones: [{ trabajadorId: "x1", periodoId: "2026-12-Q1", destajoRetirado: true, netoAPagar: 500000 }], inicio: "2026-12-01", fin: "2026-12-15", hoy: "2026-12-26" });
    expect(r.filas).toHaveLength(0);
  });
  test("días y valor corregidos a mano mandan sobre el huellero", () => {
    const t = { id: "j1", nombre: "JAIRO", area: "Corte", activo: false, fechaRetiro: "2026-11-30", tipoNomina: "Fiscal Destajo" };
    const r = filasPagoPorDias({
      trabajadores: [t], agregadas: [{ trabajadorId: "j1", periodoId: "2026-12-Q2", diasEditados: 4, valorDiaEditado: 66667 }],
      diasHuellero: [], inicio: "2026-12-16", fin: "2026-12-31", hoy: "2026-12-28",
    });
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0]).toMatchObject({ dias: 4, valorDia: 66667, total: 266668, confirmada: false, editada: true, retirado: true, tipo: "Fiscal Destajo" });
  });
  test("un Destajo agregado no se estima por días", () => {
    const t = { id: "d9", nombre: "DESTAJO RET", area: "", activo: false, fechaRetiro: "2026-11-30", tipoNomina: "Destajo" };
    const r = filasPagoPorDias({ trabajadores: [t], agregadas: [{ trabajadorId: "d9", periodoId: "2026-12-Q2", diasEditados: 5, valorDiaEditado: 50000 }], inicio: "2026-12-16", fin: "2026-12-31", hoy: "2026-12-28" });
    expect(r.filas).toHaveLength(0);
  });
});

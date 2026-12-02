import { nominaDePersona, estadoDeFila } from "./zona-calor-nomina-persona";
import { consumoPapelPorReferencia } from "./zona-calor-consumos";

const reglas = { manoObraMetro: 700, manoObraMetroPieza: 1400 };
const victor = (extra = {}) => ({
  id: "v", nombre: "VICTOR MANUEL", sueldoPeriodo: 2000000, fuenteSublimacion: "busint", sublimacion: { metros: 400.5, valor: 280350 },
  otros: [{ proceso: "BAJADA DE VINILO", registros: 21, cantidad: 2503.5, valor: 556254 }, { proceso: "ESPIGA VINILO", registros: 5, cantidad: 858, valor: 51480 }, { proceso: "DESCARTONADO", registros: 1, cantidad: 36, valor: 720 }],
  ...extra,
});
const piezas = { leidas: true, porRegistrar: { piezas: 1728, metros: 1209.6, valor: 1693440, lotes: Array.from({ length: 10 }, (_, i) => ({ numLote: String(i) })), sinFicha: [{ numLote: "7603", ref: "MANGA", faltan: 540 }] } };

describe("nominaDePersona (lo que suma Nómina vs lo que falta registrar)", () => {
  test("caso de Víctor en noviembre: sin sublimación registrada", () => {
    const m = nominaDePersona({ p: victor(), piezas, entradasRollo: null, reglas, unica: true });
    expect(m.enNomina).toBe(608454);
    expect(m.falta).toBe(1973790);
    expect(m.total).toBe(2582244);
    expect(m.diferencia).toBe(582244);
    expect(m.cubreSueldo).toBe(true);
    expect(m.cubreConLoRegistrado).toBe(false);
    expect(m.filas.map((f) => [f.id, f.estado])).toEqual([["rollo", "falta"], ["pieza", "falta"], ["otro_BAJADA DE VINILO", "ok"], ["otro_ESPIGA VINILO", "ok"], ["otro_DESCARTONADO", "ok"]]);
    expect(m.sinFicha).toHaveLength(1);
  });
  test("con registros: rollo parcial (entradas pendientes) y CALANDRAR ya registrado", () => {
    const p = victor({ fuenteSublimacion: "registros", sublimacion: { metros: 300, valor: 210000 }, otros: [{ proceso: "CALANDRAR", registros: 2, cantidad: 500, valor: 490000 }] });
    const entradas = { leidas: true, totales: { pendiente: 100.5 } };
    const m = nominaDePersona({ p, piezas: { leidas: true, porRegistrar: { piezas: 100, metros: 70, valor: 98000, lotes: [{ numLote: "7630" }], sinFicha: [] } }, entradasRollo: entradas, reglas, unica: true });
    const rollo = m.filas.find((f) => f.id === "rollo");
    expect(rollo).toMatchObject({ enNomina: 210000, falta: 70350, estado: "parcial", cantidad: 400.5 });
    expect(m.filas.find((f) => f.id === "pieza")).toMatchObject({ enNomina: 490000, falta: 98000, estado: "parcial", cantidad: 600 });
    expect(m.total).toBe(210000 + 70350 + 490000 + 98000);
  });
  test("con varias personas (unica=false) no se le acredita nada por registrar con registros, ni de piezas", () => {
    const p = victor({ fuenteSublimacion: "registros", sublimacion: { metros: 10, valor: 7000 } });
    const m = nominaDePersona({ p, piezas, entradasRollo: { leidas: true, totales: { pendiente: 50 } }, reglas, unica: false });
    expect(m.falta).toBe(0);
    expect(m.filas.some((f) => f.id === "pieza")).toBe(false);
  });
  test("estadoDeFila", () => {
    expect(estadoDeFila(0, 5)).toBe("falta");
    expect(estadoDeFila(3, 5)).toBe("parcial");
    expect(estadoDeFila(3, 0)).toBe("ok");
  });
});

describe("consumoPapelPorReferencia (revisión de fichas)", () => {
  const lista = [
    { ref: "CAMICU", piezas: 500, valorBusint: 1675000, metrosPorPieza: 0.7, manoObraPieza: 980 },
    { ref: "CAMICU", piezas: 100, valorBusint: 335000, metrosPorPieza: 0.7, manoObraPieza: 980 },
    { ref: "BASKET", piezas: 16, valorBusint: 86400, metrosPorPieza: 0.7, manoObraPieza: 980 },
    { ref: "UNI-01", piezas: 120, valorBusint: 427200, metrosPorPieza: 0.74, manoObraPieza: 1036 },
    { ref: "MANGA", piezas: 2040, valorBusint: 1734000, metrosPorPieza: null, manoObraPieza: null },
  ];
  test("marca sin papel, igual a otra y lejos del cobro", () => {
    const r = consumoPapelPorReferencia({ lista, costoMetro: 4776 });
    const f = (ref) => r.filas.find((x) => x.ref === ref);
    expect(f("MANGA").avisos).toEqual(["sin_papel"]);
    expect(f("BASKET").avisos).toEqual(expect.arrayContaining(["igual_a_otra", "lejos_del_cobro"]));
    expect(f("BASKET").iguales).toEqual(["CAMICU"]);
    expect(f("BASKET").sugerido).toBe(1.13);
    expect(f("CAMICU").avisos).toEqual([]); // 0,70 igual al de BASKET, pero su cobro lo respalda
    expect(f("UNI-01").avisos).toEqual([]); // 0,74 vs 0,75 sugerido
    expect(r.conAviso).toBe(2);
  });
  test("sin costo por metro no se compara con el cobro", () => {
    const r = consumoPapelPorReferencia({ lista, costoMetro: null });
    expect(r.filas.every((x) => !x.avisos.includes("lejos_del_cobro"))).toBe(true);
  });
});

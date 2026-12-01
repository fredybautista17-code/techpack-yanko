// Reglas y precios editables de Zona Calor (src/zona-calor-reglas.js) y su copia del servidor (functions/zona-calor-reglas.js).
import {
  CAMPOS_REGLAS, REGLAS_BASE, PERMISO_EDITAR_REGLAS, leerNumero, validarFormulario, reglasDeMes, otrosPorMetro, costoEstandarMetro, cambiosEntre, historialConCambios, formatoRegla, GRUPOS_PANTALLA, cuentaPieza, margenPorReferencia,
} from "./zona-calor-reglas";

const servidor = require("../functions/zona-calor-reglas");

describe("leerNumero", () => {
  test.each([
    ["3500", 3500], ["3.500", 3500], ["$ 700", 700], ["1.200,5", 1200.5], ["0,0067", 0.0067], ["0.01", 0.01], ["8,5", 8.5], [700, 700], ["  200 ", 200],
  ])("%s → %s", (txt, esperado) => { expect(leerNumero(txt)).toBeCloseTo(esperado, 6); });
  test.each([[""], ["abc"], ["1,2,3"], [null], [undefined], ["--5"]])("%p no es un número", (txt) => { expect(leerNumero(txt)).toBeNull(); });
});

describe("validarFormulario", () => {
  const completo = () => Object.fromEntries(CAMPOS_REGLAS.map((c) => [c.k, String(REGLAS_BASE[c.k]).replace(".", ",")]));
  test("los valores iniciales son válidos y no cambian nada", () => {
    const { reglas, errores } = validarFormulario(completo());
    expect(errores).toEqual({});
    expect(reglas).toEqual(REGLAS_BASE);
  });
  test("marca el campo con número vacío o fuera de rango", () => {
    const v = { ...completo(), manoObraMetro: "", litrosTintaPorMetro: "5", diasAlertaSinRegresar: "0" };
    const { errores } = validarFormulario(v);
    expect(Object.keys(errores).sort()).toEqual(["diasAlertaSinRegresar", "litrosTintaPorMetro", "manoObraMetro"]);
  });
  test("redondea a los decimales del campo", () => {
    const { reglas } = validarFormulario({ ...completo(), litrosTintaPorMetro: "0,0066667", precioCobro: "3.500,6" });
    expect(reglas.litrosTintaPorMetro).toBe(0.0067);
    expect(reglas.precioCobro).toBe(3501);
  });
});

describe("reglasDeMes (vigencia por mes)", () => {
  const hist = [
    { desde: "2027-02-01", reglas: { manoObraMetro: 900 }, guardadoPor: "Fredy" },
    { desde: "2026-12-01", reglas: { manoObraMetro: 800, precioCobro: 3600 } },
  ];
  test("sin cambios guardados rigen los valores iniciales", () => {
    const r = reglasDeMes([], "2026-11");
    expect(r.reglas).toEqual(REGLAS_BASE);
    expect(r.desde).toBeNull();
  });
  test("un mes anterior al primer cambio no se recalcula", () => {
    expect(reglasDeMes(hist, "2026-11").reglas.manoObraMetro).toBe(700);
  });
  test("cada mes usa el último cambio hasta ese mes", () => {
    expect(reglasDeMes(hist, "2026-12")).toMatchObject({ desde: "2026-12-01", reglas: { manoObraMetro: 800, precioCobro: 3600, luzImpresion: 200 } });
    expect(reglasDeMes(hist, "2027-01").reglas.manoObraMetro).toBe(800);
    expect(reglasDeMes(hist, "2027-02")).toMatchObject({ desde: "2027-02-01", guardadoPor: "Fredy" });
    expect(reglasDeMes(hist, "2027-02").reglas.manoObraMetro).toBe(900);
  });
  test("lo que falte en un cambio se completa con los valores iniciales; basura se ignora", () => {
    const r = reglasDeMes([{ desde: "2026-12-01", reglas: { manoObraMetro: "x", diseno: 120 } }, { desde: "malo", reglas: {} }, null], "2026-12");
    expect(r.reglas.manoObraMetro).toBe(700);
    expect(r.reglas.diseno).toBe(120);
  });
});

describe("costo estándar por metro (Excel de costos)", () => {
  test("otros = luz de impresión + papel marrón + diseño + luz de sublimación", () => {
    expect(otrosPorMetro(REGLAS_BASE)).toBe(510);
  });
  test("reproduce el Excel: 600 m, papel y tinta sin IVA → ≈ $3.140 por metro", () => {
    const r = { ...REGLAS_BASE, litrosTintaPorMetro: 4 / 600 };
    const e = costoEstandarMetro(r, { papel: { precio: 557983.2 / 600 }, tinta: { precio: 150000 } });
    expect(e.insumos).toBeCloseTo(1929.97, 1);
    expect(e.total).toBeCloseTo(3139.97, 1);
    expect(e.margen).toBeCloseTo(360.03, 1);
    expect(e.faltaFactura).toBe(false);
  });
  test("sin factura el papel y la tinta quedan en 0 y se avisa", () => {
    const e = costoEstandarMetro(REGLAS_BASE, { papel: null, tinta: null });
    expect(e.total).toBe(1210);
    expect(e.faltaFactura).toBe(true);
  });
});

describe("historial", () => {
  test("cambiosEntre lista solo lo que cambió", () => {
    const c = cambiosEntre(REGLAS_BASE, { ...REGLAS_BASE, manoObraMetro: 800, diseno: 100 });
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ k: "manoObraMetro", antes: 700, despues: 800 });
  });
  test("historialConCambios va de lo más nuevo a lo más viejo y compara con el cambio anterior", () => {
    const h = historialConCambios([
      { desde: "2027-02-01", reglas: { ...REGLAS_BASE, manoObraMetro: 900, precioCobro: 3600 } },
      { desde: "2026-12-01", reglas: { ...REGLAS_BASE, precioCobro: 3600 } },
    ]);
    expect(h.map((x) => x.desde)).toEqual(["2027-02-01", "2026-12-01"]);
    expect(h[0].cambios.map((c) => c.k)).toEqual(["manoObraMetro"]);
    expect(h[1].cambios.map((c) => c.k)).toEqual(["precioCobro"]);
  });
  test("formatoRegla", () => {
    const c = (k) => CAMPOS_REGLAS.find((x) => x.k === k);
    expect(formatoRegla(c("manoObraMetro"), 700)).toBe("$700");
    expect(formatoRegla(c("litrosTintaPorMetro"), 0.0067)).toBe("0,0067 L/m");
    expect(formatoRegla(c("diasAlertaSinRegresar"), 30)).toBe("30 días");
    expect(formatoRegla(c("ivaRepuestosPct"), 19)).toBe("19 %");
  });
  test("la llave del permiso del rol", () => { expect(PERMISO_EDITAR_REGLAS).toBe("zona_calor_editar_reglas"); });
});

describe("copia del servidor (functions/zona-calor-reglas.js)", () => {
  test("mismos campos, límites, decimales y valores iniciales que la pantalla", () => {
    expect(Object.keys(servidor.CAMPOS).sort()).toEqual(CAMPOS_REGLAS.map((c) => c.k).sort());
    CAMPOS_REGLAS.forEach((c) => {
      expect(servidor.CAMPOS[c.k]).toMatchObject({ min: c.min, max: c.max, decimales: c.decimales });
    });
    expect(servidor.REGLAS_BASE).toEqual(REGLAS_BASE);
  });
  test("validarReglas acepta un juego completo y lo redondea", () => {
    const v = servidor.validarReglas({ ...REGLAS_BASE, manoObraMetro: 800.4, litrosTintaPorMetro: 0.00666667 });
    expect(v.error).toBeUndefined();
    expect(v.reglas.manoObraMetro).toBe(800);
    expect(v.reglas.litrosTintaPorMetro).toBe(0.0067);
  });
  test("validarReglas rechaza faltantes, no numéricos y fuera de rango", () => {
    expect(servidor.validarReglas({}).error).toMatch(/Falta un número válido/);
    expect(servidor.validarReglas(null).error).toMatch(/Falta un número válido/);
    expect(servidor.validarReglas({ ...REGLAS_BASE, precioCobro: "abc" }).error).toMatch(/Precio que se cobra/);
    expect(servidor.validarReglas({ ...REGLAS_BASE, precioCobro: -1 }).error).toMatch(/entre/);
    expect(servidor.validarReglas({ ...REGLAS_BASE, diasAlertaSinRegresar: 400 }).error).toMatch(/entre/);
    expect(servidor.validarReglas({ ...REGLAS_BASE, luzSublimacion: "" }).error).toMatch(/Luz de sublimación/);
  });
  test("desdeDeMes", () => {
    expect(servidor.desdeDeMes("2026-12")).toBe("2026-12-01");
    expect(servidor.desdeDeMes("2025-12")).toBeNull();
    expect(servidor.desdeDeMes("2026-13")).toBeNull();
    expect(servidor.desdeDeMes("2026-12-01")).toBeNull();
    expect(servidor.desdeDeMes(undefined)).toBeNull();
  });
});

describe("reglas de pieza a pieza y reglasDeMes del servidor", () => {
  test("las dos reglas nuevas existen en cliente y servidor con su valor inicial del Excel", () => {
    expect(REGLAS_BASE.manoObraMetroPieza).toBe(1400);
    expect(REGLAS_BASE.otrosMetroPieza).toBe(1000);
    expect(servidor.REGLAS_BASE.manoObraMetroPieza).toBe(1400);
  });
  test("reglasDeMes del servidor da lo mismo que la de la pantalla", () => {
    const hist = [{ desde: "2026-12-01", reglas: { manoObraMetroPieza: 1500, precioCobro: 3600 } }, { desde: "2027-02-01", reglas: { manoObraMetro: 900 } }];
    ["2026-11", "2026-12", "2027-01", "2027-02", "2026-12-15"].forEach((mm) => {
      expect(servidor.reglasDeMes(hist, mm)).toEqual(reglasDeMes(hist, mm).reglas);
    });
  });
});

describe("rediseño de Reglas y precios", () => {
  test("los grupos de la pantalla cubren cada regla exactamente una vez", () => {
    const todos = GRUPOS_PANTALLA.flatMap((g) => g.campos);
    expect([...todos].sort()).toEqual(CAMPOS_REGLAS.map((c) => c.k).sort());
  });
  test("cuentaPieza suma papel + tinta + otros + operador y avisa si falta factura", () => {
    const c = cuentaPieza(REGLAS_BASE, { papel: { precio: 1176.5 }, tinta: { precio: 120000 } });
    expect(c.total).toBeCloseTo(1176.5 + 1200 + 1000 + 1400, 5);
    expect(c.faltaFactura).toBe(false);
    expect(cuentaPieza(REGLAS_BASE, { papel: null, tinta: null }).faltaFactura).toBe(true);
    expect(cuentaPieza(REGLAS_BASE, { papel: null, tinta: null }).total).toBe(2400);
  });
  test("margenPorReferencia usa el lote más reciente de cada referencia y calcula margen", () => {
    const cuenta = { total: 4776.5, mano: 1400 };
    const lotes = [
      { ref: "CAMICU", fecha: "2026-11-20", metrosPorPieza: 0.5, cobro: 3000 },
      { ref: "CAMICU", fecha: "2026-11-27", metrosPorPieza: 0.7, cobro: 3350 },
      { ref: "SINFICHA", fecha: "2026-11-28", metrosPorPieza: null, cobro: 1000 },
      { ref: "BASKET", fecha: "2026-11-23", metrosPorPieza: 1.13, cobro: 5400 },
    ];
    const r = margenPorReferencia(lotes, cuenta);
    expect(r.map((x) => x.ref)).toEqual(["CAMICU", "BASKET"]);
    expect(r[0]).toEqual({ ref: "CAMICU", metrosPorPieza: 0.7, mano: 980, costo: 3344, cobro: 3350, margen: 6 });
    expect(r[1].margen).toBe(5400 - Math.round(1.13 * 4776.5));
    expect(margenPorReferencia(null, cuenta)).toEqual([]);
  });
});

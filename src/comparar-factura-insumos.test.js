// Comparación de la factura de insumos (PDF) contra TNS y Busint — funciones puras de functions/comparar-factura-insumos.js.
const c = require("../functions/comparar-factura-insumos");

const factura = {
  proveedor: "GRUPO ESS S.A.S.", nit: "900.789.248-0", numeroFactura: "CUC 49049", fecha: "2026-10-29",
  totales: { subtotal: 8829729, iva: 1677649, retefuente: 220743.22, total: 10286635 },
  lineas: [
    { referencia: "QFD063G160-00200", tipo: "papel", cantidad: 24, medida: { unidad: "m", porUnidad: 200 } },
    { referencia: "ESS-EPP22165-", tipo: "protector", cantidad: 1 },
    { referencia: "Q4SPP1.00L-BK", tipo: "tinta", cantidad: 6, medida: { unidad: "L", porUnidad: 1 } },
    { referencia: "QDPF061-100DS-1", tipo: "film", cantidad: 2, medida: { unidad: "m", porUnidad: 100 } },
  ],
};
const filaTns = {
  codtercero: "900789248-0", nomtercero: "GRUPO ESS SAS", numfactura: "FC10CUC-49049", fechafactu: "2026-10-29T00:00:00", codarticulo: "519595.02",
  descriparticulo: "INSUMOS PARA SUBLIMACION Y DTF", cantidad: "1.00000", valorbase: "8829729", valoriva: "1677648.51", retencion: "220743.22", centrocostos: "00-ADMINISTRATIVO-GENERAL",
};
const otraTns = { codtercero: "900943704-8", nomtercero: "VELOENVIOS", numfactura: "FC10ECON-291006", valorbase: "67400", valoriva: "0", retencion: "0" };

describe("coincideFactura / nitBase", () => {
  test("el prefijo del sistema no impide coincidir", () => {
    expect(c.coincideFactura("FC10CUC-49049", "CUC 49049")).toBe(true);
    expect(c.coincideFactura("CUC-49049", "cuc49049")).toBe(true);
    expect(c.coincideFactura("FC10CUC-49050", "CUC 49049")).toBe(false);
  });
  test("números demasiado cortos no se toman como coincidencia", () => {
    expect(c.coincideFactura("FC10-9", "9")).toBe(false);
  });
  test("NIT sin dígito de verificación", () => {
    expect(c.nitBase("900.789.248-0")).toBe("900789248");
    expect(c.nitBase("900789248")).toBe("900789248");
  });
});

describe("compararConTns", () => {
  test("la factura de ESS cuadra (IVA con centavos, retención exacta) y avisa que TNS la tiene en una sola línea", () => {
    const r = c.compararConTns(factura, [otraTns, filaTns]);
    expect(r.estado).toBe("ok");
    expect(r.items.map((i) => i.ok)).toEqual([true, true, true]);
    expect(r.centroCostos).toBe("00-ADMINISTRATIVO-GENERAL");
    expect(r.soloUnaLineaGenerica).toBe(true);
  });
  test("si el subtotal difiere marca diferencia", () => {
    const r = c.compararConTns(factura, [{ ...filaTns, valorbase: "8700000" }]);
    expect(r.estado).toBe("diferencia");
    expect(r.items[0].ok).toBe(false);
    expect(r.items[0].diferencia).toBe(-129729);
  });
  test("no la encuentra si el número o el NIT no son los suyos", () => {
    expect(c.compararConTns(factura, [otraTns]).estado).toBe("noEncontrada");
    expect(c.compararConTns(factura, [{ ...filaTns, codtercero: "800000001-1" }]).estado).toBe("noEncontrada");
    expect(c.compararConTns(factura, []).estado).toBe("noEncontrada");
  });
});

describe("metrosEsperados", () => {
  test("24 rollos de 200 m y 2 de 100 m", () => {
    expect(c.metrosEsperados(factura)).toEqual({ papel: 4800, film: 200 });
  });
  test("las tintas en litros no cuentan como metros", () => {
    expect(c.metrosEsperados({ lineas: [{ tipo: "tinta", cantidad: 6, medida: { unidad: "L", porUnidad: 1 } }] })).toEqual({ papel: 0, film: 0 });
  });
});

describe("compararMetrosBusint", () => {
  const cab = [{ Entrada: 20012, Factura: "OTRA-1", Fecha: "2026-10-30" }, { Entrada: 20013, Factura: "CUC-49049", Fecha: "2026-10-30" }];
  const comp = [
    { Entrada: 20013, NumOC: 3869, Codcomp: 2743, Cant: 4800 },
    { Entrada: 20013, NumOC: 3869, Codcomp: 2708, Cant: 200 },
    { Entrada: 20012, NumOC: 1, Codcomp: 2743, Cant: 999 },
  ];
  test("4.800 m de papel y 200 m de film de la entrada 20013 cuadran", () => {
    const r = c.compararMetrosBusint(factura, cab, comp);
    expect(r.estado).toBe("ok");
    expect(r.entradas).toEqual(["20013"]);
    expect(r.items.map((i) => i.otro)).toEqual([4800, 200]);
  });
  test("si llegó menos papel marca diferencia", () => {
    const r = c.compararMetrosBusint(factura, cab, [{ Entrada: 20013, Codcomp: 2743, Cant: 4600 }, { Entrada: 20013, Codcomp: 2708, Cant: 200 }]);
    expect(r.estado).toBe("diferencia");
    expect(r.items[0].diferencia).toBe(-200);
  });
  test("sin cabecera con esa factura no la encuentra", () => {
    expect(c.compararMetrosBusint(factura, [cab[0]], comp).estado).toBe("noEncontrada");
  });
  test("factura sin papel ni film en metros: nada que comparar", () => {
    expect(c.compararMetrosBusint({ numeroFactura: "X-1234", lineas: [] }, cab, comp).estado).toBe("sinDatos");
  });
});

describe("compararValorBusint", () => {
  const cxp = [{ CODIGO: "900789248", NFACT: "CUC-49049", FACTOTAL: 10286635, FCBI: "CINSD" }];
  const esp = [{ tabla: "bmp - entrada prov esp", filas: [{ Entrada: 19999, Factura: "CUC-49049", Costo: 8829729, Total: 10286635 }, { Entrada: 1, Factura: "Z-9999", Costo: 5 }] }];
  test("CxP (total) y entrada especial (base) cuadran", () => {
    const r = c.compararValorBusint(factura, cxp, esp);
    expect(r.estado).toBe("ok");
    expect(r.cxp.concepto).toBe("CINSD");
    expect(r.cxp.cuadraCon).toBe("total con IVA");
    expect(r.entradaEspecial.campo).toBe("Costo");
  });
  test("si el valor de la entrada especial no iguala el subtotal, diferencia", () => {
    const r = c.compararValorBusint(factura, cxp, [{ tabla: "t", filas: [{ Factura: "CUC-49049", Costo: 8000000 }] }]);
    expect(r.estado).toBe("diferencia");
    expect(r.entradaEspecial.ok).toBe(false);
  });
  test("sin rastro de la factura: noEncontrada", () => {
    expect(c.compararValorBusint(factura, [], []).estado).toBe("noEncontrada");
  });
});

describe("resumenGeneral", () => {
  test("todo ok → ok; algo mal → diferencia; algo ok y algo sin encontrar → parcial; nada → sinDatos", () => {
    expect(c.resumenGeneral({ a: { estado: "ok" }, b: { estado: "ok" } })).toBe("ok");
    expect(c.resumenGeneral({ a: { estado: "ok" }, b: { estado: "diferencia" } })).toBe("diferencia");
    expect(c.resumenGeneral({ a: { estado: "ok" }, b: { estado: "noEncontrada" } })).toBe("parcial");
    expect(c.resumenGeneral({ a: { estado: "noEncontrada" } })).toBe("sinDatos");
  });
});

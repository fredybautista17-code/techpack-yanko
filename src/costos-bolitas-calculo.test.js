import { sugerirDestino, destinoDe, llaveGuardada, resumenBolitas, coberturaEnOrden, mesesCerradosAntes, transporteEnLotes } from "./costos-bolitas-calculo";

const bus = (concepto, proveedor, valor, extra = {}) => ({ empresa: "YANKO", concepto: `${proveedor} · ${concepto}`, conceptoBusint: concepto, proveedor, valor, origen: "busint", codConcep: `C${concepto.length}`, incluir: true, motivo: "", ...extra });

describe("sugerirDestino", () => {
  test("ICA y retención son impuestos; predial y vehículos quedan fuera con motivo", () => {
    expect(sugerirDestino(bus("IMPUESTO DE INDUSTRIA Y COMERCIO", "X", 1)).destino).toBe("impuestos");
    expect(sugerirDestino(bus("RETENCION EN LA FUENTE", "DIAN", 1)).destino).toBe("impuestos");
    const p = sugerirDestino(bus("IMPUESTO PREDIAL", "X", 1));
    expect(p.destino).toBe("fuera");
    expect(p.grupo).toBe("impuestos");
    expect(p.motivo).toMatch(/ICA y retención/);
  });
  test("el código CPAPE (útiles de papelería y fotocopias) va a Papelería aunque el nombre no lo diga", () => {
    expect(sugerirDestino({ codConcep: "*CPAPE", conceptoBusint: "COMPRAS VARIAS", proveedor: "X", valor: 1 }).destino).toBe("papeleria");
    expect(sugerirDestino({ codConcep: "CPAPE", concepto: "UTILES DE PAPELERIA Y FOTOCOPIAS", valor: 1 }).destino).toBe("papeleria");
  });
  test("los códigos de transporte que dio Fredy: STR y *STR a nacional, *TRTI al lote; TMUES queda sin bolita hasta que decida", () => {
    expect(sugerirDestino({ codConcep: "STR", conceptoBusint: "SERVICIO DE TRANS MERCANCIA", valor: 1 }).destino).toBe("transporte_nacional");
    expect(sugerirDestino({ codConcep: "*STR", conceptoBusint: "*SERVICIO DE TRANSP. MERCANCIA CIF SIN FACTURA", valor: 1 }).destino).toBe("transporte_nacional");
    const l = sugerirDestino({ codConcep: "*TRTI", conceptoBusint: "COMPRA", valor: 1 });
    expect(l.destino).toBe("lote");
    expect(l.grupo).toBe("transporte_urbano");
    expect(sugerirDestino({ codConcep: "TMUES", conceptoBusint: "SERVICIO TRANSPORTE MUESTRAS CIF", valor: 1 }).destino).toBe("otros");
  });
  test("los dos conceptos de transporte tal como salen en Busint", () => {
    expect(sugerirDestino({ codConcep: "*CTRAN", conceptoBusint: "*SERVICIO TRANSP. MERCANCÍA CIF", valor: 1 }).destino).toBe("transporte_nacional");
    expect(sugerirDestino({ codConcep: "*CTRNS", conceptoBusint: "*SERVICIO TRNSP. TELA E INSUMOS CIF", valor: 1 }).destino).toBe("lote");
  });
  test("papelería y transportes", () => {
    expect(sugerirDestino(bus("PAPELERIA Y UTILES", "X", 1)).destino).toBe("papeleria");
    expect(sugerirDestino(bus("*SERVICIO DE TRANS MERCANCIA CIF", "Servientrega", 1)).destino).toBe("transporte_nacional");
    expect(sugerirDestino(bus("MENSAJERIA Y DOMICILIOS", "Moto", 1)).destino).toBe("transporte_urbano");
    expect(sugerirDestino(bus("SERVICIOS PUBLICOS", "EPM", 1)).destino).toBe("otros");
  });
  test("transporte de tela e insumos va en el lote (se compara)", () => {
    const d = sugerirDestino(bus("*SERVICIO TRNSP. TELA E INSUMOS CIF", "Transcarga", 1));
    expect(d.destino).toBe("lote");
    expect(d.grupo).toBe("transporte_urbano");
  });
});

describe("destinoDe", () => {
  test("la elección guardada manda sobre la propuesta", () => {
    const l = bus("SERVICIOS PUBLICOS", "EPM", 1);
    expect(destinoDe(l, {}).destino).toBe("otros");
    expect(destinoDe(l, { [llaveGuardada(l)]: "papeleria" }).destino).toBe("papeleria");
    expect(destinoDe(l, { [llaveGuardada(l)]: "fuera@impuestos" }).grupo).toBe("impuestos");
  });
});

describe("resumenBolitas", () => {
  const hist = [
    { id: "2026-09", lineas: [bus("PAPELERIA Y UTILES", "P", 300000), bus("RETENCION EN LA FUENTE", "DIAN", 1000000)] },
    { id: "2026-10", lineas: [bus("PAPELERIA Y UTILES", "P", 330000), bus("RETENCION EN LA FUENTE", "DIAN", 1100000)] },
    { id: "2026-11", lineas: [bus("PAPELERIA Y UTILES", "P", 270000), bus("RETENCION EN LA FUENTE", "DIAN", 1200000), bus("IMPUESTO PREDIAL", "M", 2000000)] },
  ];
  const actual = [bus("PAPELERIA Y UTILES", "P", 300000), bus("RETENCION EN LA FUENTE", "DIAN", 1100000), bus("IMPUESTO PREDIAL", "M", 2300000), bus("SERVICIOS PUBLICOS", "EPM", 900000),
    bus("*SERVICIO TRNSP. TELA E INSUMOS CIF", "Transcarga", 1800000, { incluir: false, motivo: "x" })];
  const r = resumenBolitas({ lineasActual: actual, historico: hist, mesesCerrados: ["2026-09", "2026-10", "2026-11"], despachadasMes: { "2026-09": 30000, "2026-10": 40000, "2026-11": 50000 }, despachadasActual: 20000, transporteLotes: { valor: 1450000, conDato: 3, lotes: 5 } });
  const imp = r.bolitas.find((b) => b.id === "impuestos");
  const pap = r.bolitas.find((b) => b.id === "papeleria");
  const tu = r.bolitas.find((b) => b.id === "transporte_urbano");
  test("promedio de 3 meses y tarifa por prenda sobre el promedio de prendas", () => {
    expect(pap.promedio).toBeCloseTo(300000);
    expect(imp.promedio).toBeCloseTo(1100000);
    expect(r.prendasBase).toBeCloseTo(40000);
    expect(pap.porPrenda).toBeCloseTo(7.5);
    expect(imp.actual).toBe(1100000);
  });
  test("el predial no suma a Impuestos pero se ve en su lista", () => {
    expect(imp.filas.some((f) => /PREDIAL/.test(f.concepto) && f.destino === "fuera")).toBe(true);
    expect(imp.cuentan.length).toBe(1);
  });
  test("lo que no encaja (y lo que dejaste fuera de una bolita) queda en el resto y las tarjetas suman el total", () => {
    expect(r.restoActual).toBe(900000 + 2300000);
    const total = actual.filter((l) => l.incluir).reduce((s, l) => s + l.valor, 0);
    expect(r.sumaBolitasActual + r.restoActual).toBe(total);
  });
  test("el transporte de tela se compara con el lote y no suma", () => {
    expect(tu.actual).toBe(0);
    expect(tu.lote.gasto).toBe(1800000);
    expect(tu.lote.enLotes).toBe(1450000);
    expect(tu.lote.diferencia).toBe(350000);
    const r2 = resumenBolitas({ lineasActual: actual, historico: hist, mesesCerrados: ["2026-09", "2026-10", "2026-11"], despachadasMes: {}, despachadasActual: 20000, transporteLotes: { valor: 1450000, conDato: 3, lotes: 5 }, sumarDiferencia: true });
    expect(r2.bolitas.find((b) => b.id === "transporte_urbano").actual).toBe(350000);
  });
  test("sin cifra de lote no se inventa", () => {
    const r3 = resumenBolitas({ lineasActual: actual, historico: [], mesesCerrados: [], transporteLotes: { valor: 0, conDato: 0, lotes: 4 } });
    const l = r3.bolitas.find((b) => b.id === "transporte_urbano").lote;
    expect(l.enLotes).toBe(null);
    expect(l.diferencia).toBe(null);
  });
  test("una línea apagada en Gastos del mes no cuenta y el cruce la avisa", () => {
    const r4 = resumenBolitas({ lineasActual: [bus("PAPELERIA Y UTILES", "P", 300000, { incluir: false, motivo: "Ya está en el Excel" })], historico: [], mesesCerrados: [] });
    const p = r4.bolitas.find((b) => b.id === "papeleria");
    expect(p.actual).toBe(0);
    expect(p.cruce.asignado).toBe(300000);
    expect(p.cruce.cuenta).toBe(0);
    expect(p.cruce.apagadas[0].motivo).toBe("Ya está en el Excel");
  });
});

describe("coberturaEnOrden y meses", () => {
  test("lo recogido llena primero el resto y luego cada bolita", () => {
    const c = coberturaEnOrden({ recogido: 1500, restoActual: 1000, bolitas: [{ id: "a", actual: 400 }, { id: "b", actual: 400 }] });
    expect(c[0].cubierto).toBe(true);
    expect(c[1].pct).toBeCloseTo(25);
    expect(c[1].falta).toBeCloseTo(300);
  });
  test("tres meses cerrados antes de enero cruzan el año", () => {
    expect(mesesCerradosAntes(2027, 1)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(mesesCerradosAntes(2026, 12)).toEqual(["2026-09", "2026-10", "2026-11"]);
  });
  test("transporte en lotes = transporte por prenda × despachadas", () => {
    const t = transporteEnLotes([{ transporte: 220, d: 100 }, { transporte: 0, d: 50 }], (l) => l.d);
    expect(t.valor).toBe(22000);
    expect(t.conDato).toBe(1);
  });
});

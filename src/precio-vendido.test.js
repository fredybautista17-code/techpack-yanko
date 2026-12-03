import { calcularCotizacion } from "./cotizador-calculo";
import { precioSinIva, ivaDeCostos, revisarPrecioFacturado, planCorregirPreciosAplicados, IVA_POR_DEFECTO } from "./precio-vendido";

describe("precio sin IVA", () => {
  test("14.280 con IVA 19 % son 12.000 sin IVA", () => {
    expect(precioSinIva(14280, 0.19)).toBe(12000);
    expect(precioSinIva(14280)).toBe(12000);
  });
  test("cliente sin IVA (0 %): el precio no cambia", () => {
    expect(precioSinIva(14280, 0)).toBe(14280);
  });
  test("tasa ausente o inválida usa 19 %", () => {
    expect(IVA_POR_DEFECTO).toBe(0.19);
    expect(precioSinIva(14280, undefined)).toBe(12000);
    expect(precioSinIva(14280, "")).toBe(12000);
    expect(precioSinIva(14280, -1)).toBe(12000);
    expect(ivaDeCostos(undefined)).toBe(0.19);
    expect(ivaDeCostos({ tasas: {} })).toBe(0.19);
    expect(ivaDeCostos({ tasas: { iva: 0 } })).toBe(0);
    expect(ivaDeCostos({ tasas: { iva: 0.05 } })).toBe(0.05);
  });
  test("redondea al peso", () => {
    expect(precioSinIva(10000, 0.19)).toBe(8403);
  });
});

describe("revisarPrecioFacturado", () => {
  test("factura al precio sin IVA: ok", () => {
    expect(revisarPrecioFacturado({ vendidoConIva: 14280, iva: 0.19, facturado: 12000 }).estado).toBe("ok");
    expect(revisarPrecioFacturado({ vendidoConIva: 14280, iva: 0.19, facturado: 12000.4 }).estado).toBe("ok");
  });
  test("caso CAMICU: se facturó el precio con IVA como si fuera sin IVA", () => {
    const r = revisarPrecioFacturado({ vendidoConIva: 14280, iva: 0.19, facturado: 14280 });
    expect(r.estado).toBe("con_iva_como_sin_iva");
    expect(r.esperadoSinIva).toBe(12000);
  });
  test("cliente con IVA 0 %: facturar 14.280 es correcto y no avisa", () => {
    expect(revisarPrecioFacturado({ vendidoConIva: 14280, iva: 0, facturado: 14280 }).estado).toBe("ok");
  });
  test("cliente con IVA 0 %: otro precio es «distinto», no «con IVA como sin IVA»", () => {
    expect(revisarPrecioFacturado({ vendidoConIva: 14280, iva: 0, facturado: 12000 }).estado).toBe("distinto");
  });
  test("otro precio cualquiera: distinto", () => {
    const r = revisarPrecioFacturado({ vendidoConIva: 14280, iva: 0.19, facturado: 13000 });
    expect(r.estado).toBe("distinto");
    expect(r.esperadoSinIva).toBe(12000);
  });
  test("sin precios devuelve null", () => {
    expect(revisarPrecioFacturado({ vendidoConIva: 0, iva: 0.19, facturado: 12000 })).toBeNull();
    expect(revisarPrecioFacturado({ vendidoConIva: 14280, iva: 0.19, facturado: 0 })).toBeNull();
  });
});

describe("planCorregirPreciosAplicados", () => {
  const cot = (id, ref, valor, iva, extra = {}) => ({
    id, referencia: ref, vinculo: { kind: "ref", id: `r-${id}`, capsulaId: "c1", label: ref },
    precioAplicado: { valor, version: 1, destino: ref, ...extra },
    versiones: [{ numero: 1, estado: "aprobada", v: { tasas: { iva } } }],
  });
  const hoy = { "r-a": 14280, "r-b": 12000, "r-c": 13000, "r-d": 14280 };
  const actual = (d) => (d.id in hoy ? hoy[d.id] : null);
  test("clasifica cada referencia", () => {
    const f = planCorregirPreciosAplicados([
      cot("a", "CAMICU", 14280, 0.19), cot("b", "YA", 14280, 0.19), cot("c", "MANUAL", 14280, 0.19), cot("d", "SINIVA", 14280, 0), cot("e", "PERDIDA", 14280, 0.19),
    ], actual);
    const por = Object.fromEntries(f.map((x) => [x.cot.referencia, x]));
    expect(por.CAMICU).toMatchObject({ estado: "corregir", conIva: 14280, sinIva: 12000 });
    expect(por.YA.estado).toBe("ya_sin_iva");
    expect(por.MANUAL.estado).toBe("otro_precio");
    expect(por.SINIVA.estado).toBe("sin_cambio");
    expect(por.PERDIDA.estado).toBe("no_encontrada");
  });
  test("omite las que ya se aplicaron sin IVA, las eliminadas y las sin vínculo", () => {
    const f = planCorregirPreciosAplicados([
      cot("a", "X", 14280, 0.19, { valorSinIva: 12000 }), { ...cot("a", "Y", 14280, 0.19), eliminado: true }, { ...cot("a", "Z", 14280, 0.19), vinculo: null }, cot("a", "W", 14280, 0.19, { sinIvaCorregido: true }),
    ], actual);
    expect(f).toHaveLength(0);
  });
});

describe("casilla «Esta venta lleva IVA» (v.llevaIva)", () => {
  test("desmarcada, el IVA de la versión es 0 % aunque la tasa guardada sea 19 %", () => {
    expect(ivaDeCostos({ tasas: { iva: 0.19 } })).toBe(0.19);
    expect(ivaDeCostos({ tasas: { iva: 0.19 }, llevaIva: true })).toBe(0.19);
    expect(ivaDeCostos({ tasas: { iva: 0.19 }, llevaIva: false })).toBe(0);
  });
  test("el precio de venta sin IVA es el mismo y con la casilla desmarcada no se suma IVA", () => {
    const base = { telas: [{ material: "T", precioKg: 3198, rendimiento: 1, ancho: 1.53, consumo: 0.85 }], insumos: [], procesos: [{ nombre: "SUBLIMACION", valor: 3350, imp: true }], margen: 0.05, precioClienteIva: "", utilidadFija: 1000 };
    const con = calcularCotizacion({ ...base });
    const sin = calcularCotizacion({ ...base, llevaIva: false });
    expect(con.escMargen.precioConIva / con.escMargen.precioSinIva).toBeCloseTo(1.19, 5);
    expect(sin.escMargen.precioSinIva).toBeCloseTo(con.escMargen.precioSinIva, 5);
    expect(sin.escMargen.precioConIva).toBeCloseTo(sin.escMargen.precioSinIva, 5);
    expect(sin.precioAplicar).toBeLessThan(con.precioAplicar);
  });
  test("con la casilla desmarcada el precio aplicado a la referencia es el mismo que se cobra", () => {
    const v = { llevaIva: false, tasas: { iva: 0.19 } };
    expect(precioSinIva(12000, ivaDeCostos(v))).toBe(12000);
  });
});


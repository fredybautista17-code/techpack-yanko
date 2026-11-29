import { clasificarLinea, medidaPorUnidad, netoLinea, prepararLineas, cuadre, resumenPorTipo } from "./insumos-factura";

// Factura real GRUPO ESS CUC-49049 (29/10/2026): subtotal 8.829.729, IVA 1.677.649, retención 220.743, total 10.286.635.
const ESS = [
  { referencia: "QFD063G160-00200", descripcion: "QUALITEXPAPER FASTDRY SUBLIMATION (63IN (QFD063G160-00200)", cantidad: 24, valorUnitario: 251260.5, descuentoPct: 6.35, ivaPct: 19 },
  { referencia: "ESS-EPP22165-", descripcion: "PROTECTION PAPER 22GR 1020*1.65 (ESS-EPP22165-EXTRA)", cantidad: 1, valorUnitario: 695798.32, descuentoPct: 26.93, ivaPct: 19 },
  { referencia: "Q4SPP1.00L-BK", descripcion: "Q4 SUBLIMATION PREMIUM PLATINUM INK BLAC (Q4SPP1.00L-BK)", cantidad: 6, valorUnitario: 150000, descuentoPct: 20, ivaPct: 19 },
  { referencia: "Q4SPP1.00L-CY", descripcion: "Q4 SUBLIMATION PREMIUM PLATINUM INK CYA (Q4SPP1.00L-CY)", cantidad: 4, valorUnitario: 150000, descuentoPct: 20, ivaPct: 19 },
  { referencia: "Q4SPP1.00L-MG", descripcion: "Q4 SUBLIMATION PREMIUM PLATINUM INK MAGE (Q4SPP1.00L-MG)", cantidad: 6, valorUnitario: 150000, descuentoPct: 20, ivaPct: 19 },
  { referencia: "Q4SPP1.00L-YL", descripcion: "Q4 SUBLIMATION PREMIUM PLATINUM INK YELL (Q4SPP1.00L-YL)", cantidad: 4, valorUnitario: 150000, descuentoPct: 20, ivaPct: 19 },
  { referencia: "QDPF061-100DS-1", descripcion: "QUALITEXPAPER PET FILM DOUBLE SIDE DTF ( (QDPF061-100DS-1)", cantidad: 2, valorUnitario: 186000, descuentoPct: 26.35, ivaPct: 19 },
];

describe("clasificarLinea", () => {
  test("papel, protector, tintas y film de la factura ESS", () => {
    expect(ESS.map(clasificarLinea)).toEqual(["papel", "protector", "tinta", "tinta", "tinta", "tinta", "film"]);
  });
  test("lo desconocido queda sin clasificar", () => {
    expect(clasificarLinea({ referencia: "X1", descripcion: "FLETE" })).toBe("otro");
  });
});

describe("medidaPorUnidad", () => {
  test("rollo de papel de 200 m, film de 100 m y tinta de 1 L", () => {
    expect(medidaPorUnidad(ESS[0], "papel")).toEqual({ unidad: "m", porUnidad: 200 });
    expect(medidaPorUnidad(ESS[6], "film")).toEqual({ unidad: "m", porUnidad: 100 });
    expect(medidaPorUnidad(ESS[2], "tinta")).toEqual({ unidad: "L", porUnidad: 1 });
    expect(medidaPorUnidad(ESS[1], "protector")).toBeNull();
  });
});

describe("netoLinea y cuadre", () => {
  test("papel: 24 rollos con 6,35 % de descuento", () => {
    expect(netoLinea(ESS[0])).toBeCloseTo(5647331.07, 0);
  });
  test("las líneas cuadran con el subtotal de la factura (8.829.729) con tolerancia de unos pesos", () => {
    const c = cuadre(prepararLineas(ESS), 8829729);
    expect(c.cuadra).toBe(true);
    expect(Math.abs(c.diferencia)).toBeLessThan(10);
  });
  test("no cuadra si falta una línea", () => {
    expect(cuadre(prepararLineas(ESS.slice(0, 5)), 8829729).cuadra).toBe(false);
  });
});

describe("prepararLineas y resumenPorTipo", () => {
  const lineas = prepararLineas(ESS);
  test("papel: 4.800 m y ≈ $1.176,5 por metro", () => {
    const papel = lineas[0];
    expect(papel.totalMedida).toBe(4800);
    expect(papel.costoPorMedida).toBeCloseTo(1176.5, 0);
  });
  test("tintas: 20 L a $120.000 por litro (150.000 − 20 %)", () => {
    const r = resumenPorTipo(lineas);
    expect(r.porTipo.tinta.totalMedida).toBe(20);
    expect(r.porTipo.tinta.costoPorMedida).toBe(120000);
    expect(r.porTipo.tinta.neto).toBe(2400000);
  });
  test("film: 200 m; sublimación vs DTF", () => {
    const r = resumenPorTipo(lineas);
    expect(r.porTipo.film.totalMedida).toBe(200);
    expect(r.porProceso.DTF).toBeCloseTo(273978, 0);
    expect(r.porProceso.SUBLIMACION).toBeCloseTo(8829729 - 273978, -1);
  });
  test("una corrección manual del tipo se respeta", () => {
    const l = prepararLineas([{ ...ESS[1], tipo: "papel", medida: { unidad: "m", porUnidad: 100 } }]);
    expect(l[0].tipo).toBe("papel");
    expect(l[0].totalMedida).toBe(100);
  });
});

import { TIPO_POR_DIAS, valorDiaSugerido, calcularLiquidacionPorDias } from "./nomina-por-dias";

describe("Nómina por días", () => {
  test("el tipo se llama «Por días»", () => expect(TIPO_POR_DIAS).toBe("Por días"));
  test("valor del día sugerido = sueldo ÷ 30 redondeado; sin sueldo es 0", () => {
    expect(valorDiaSugerido(1750905)).toBe(58364);
    expect(valorDiaSugerido("")).toBe(0);
    expect(valorDiaSugerido(null)).toBe(0);
  });
  test("pago = días × valor del día + horas sueltas + extras + bonificación − descuentos", () => {
    const r = calcularLiquidacionPorDias({ valorDia: 58364, diasPagados: 6, diasHuellero: 6, totalHoras: 24000, descuentoCobros: 20000 });
    expect(r.pagoDias).toBe(350184);
    expect(r.netoAPagar).toBe(354184);
    expect(r.diasEditados).toBe(false);
    expect(r.cesantiasPeriodo + r.interesesPeriodo + r.primaPeriodo + r.vacacionesPeriodo).toBe(0);
  });
  test("días corregidos a mano quedan marcados como editados", () => {
    const r = calcularLiquidacionPorDias({ valorDia: 55000, diasPagados: 4, diasHuellero: 3, totalHorasExtra: 18000 });
    expect(r.diasEditados).toBe(true);
    expect(r.netoAPagar).toBe(238000);
  });
  test("sin valor del día no se puede liquidar y los días negativos cuentan 0", () => {
    expect(calcularLiquidacionPorDias({ valorDia: 0, diasPagados: 5 }).sinValorDia).toBe(true);
    expect(calcularLiquidacionPorDias({ valorDia: 50000, diasPagados: -2 }).pagoDias).toBe(0);
  });
  test("sin huellero (null) no se marca como editado", () => {
    const r = calcularLiquidacionPorDias({ valorDia: 50000, diasPagados: 3 });
    expect(r.diasHuellero).toBeNull();
    expect(r.diasEditados).toBe(false);
  });
});

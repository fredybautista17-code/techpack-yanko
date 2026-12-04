import { vacacionesAparteDeNeto, totalAPagarConVacaciones } from "./nomina-total-con-vacaciones";

describe("total a pagar con vacaciones", () => {
  // María Esperanza: 2 días × (sueldo ÷ 30) = $116.727
  const vac = { dias: 2, valorDia: 58363.5, valor: 116727 };

  it("suma las vacaciones al neto sin tocarlo", () => {
    expect(vacacionesAparteDeNeto(vac)).toEqual({ dias: 2, valor: 116727 });
    expect(totalAPagarConVacaciones(674500, vac)).toBe(791227);
  });

  it("redondea el valor de las vacaciones al peso", () => {
    expect(vacacionesAparteDeNeto({ dias: 1, valorDia: 58363.5, valor: 58363.5 }).valor).toBe(58364);
  });

  it("sin vacaciones, el total es el neto", () => {
    const sin = { dias: 0, rangos: [], valorDia: 0, valor: 0 };
    expect(vacacionesAparteDeNeto(sin)).toEqual({ dias: 0, valor: 0 });
    expect(totalAPagarConVacaciones(674500, sin)).toBe(674500);
    expect(totalAPagarConVacaciones(674500, null)).toBe(674500);
  });

  it("sin sueldo (valor por día 0) no suma nada", () => {
    expect(totalAPagarConVacaciones(100, { dias: 3, valorDia: 0, valor: 0 })).toBe(100);
  });

  it("neto inválido cuenta como 0", () => {
    expect(totalAPagarConVacaciones(undefined, vac)).toBe(116727);
  });
});

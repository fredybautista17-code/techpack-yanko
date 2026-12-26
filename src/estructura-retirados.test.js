import { fraccionEstructuraPeriodo } from "./estructura-retirados";

const nov = ["2026-11-01", "2026-11-30"];
describe("fraccionEstructuraPeriodo", () => {
  test("activo cuenta completo", () => {
    expect(fraccionEstructuraPeriodo({ activo: true }, ...nov)).toEqual({ cuenta: true, fraccion: 1, retiro: "", sinFechaRetiro: false });
  });
  test("retirado el 10 de noviembre cuenta 10 de 30 días en noviembre", () => {
    const r = fraccionEstructuraPeriodo({ activo: false, fechaRetiro: "2026-11-10" }, ...nov);
    expect(r.cuenta).toBe(true);
    expect(r.fraccion).toBeCloseTo(10 / 30, 6);
    expect(r.retiro).toBe("2026-11-10");
  });
  test("retirado después del período cuenta completo", () => {
    expect(fraccionEstructuraPeriodo({ activo: false, fechaRetiro: "2026-12-15" }, ...nov).fraccion).toBe(1);
  });
  test("retirado antes del período no cuenta", () => {
    expect(fraccionEstructuraPeriodo({ activo: false, fechaRetiro: "2026-10-31" }, ...nov).cuenta).toBe(false);
  });
  test("retirado sin fecha no cuenta y avisa", () => {
    const r = fraccionEstructuraPeriodo({ activo: false }, ...nov);
    expect(r.cuenta).toBe(false);
    expect(r.sinFechaRetiro).toBe(true);
  });
  test("ingreso dentro del período recorta el inicio", () => {
    const r = fraccionEstructuraPeriodo({ activo: false, fechaIngreso: "2026-11-11", fechaRetiro: "2026-11-20" }, ...nov);
    expect(r.fraccion).toBeCloseTo(10 / 30, 6);
  });
  test("ingreso posterior al período no cuenta", () => {
    expect(fraccionEstructuraPeriodo({ activo: false, fechaIngreso: "2026-12-01", fechaRetiro: "2026-12-20" }, ...nov).cuenta).toBe(false);
  });
  test("período año", () => {
    const r = fraccionEstructuraPeriodo({ activo: false, fechaRetiro: "2026-06-30" }, "2026-01-01", "2026-12-31");
    expect(r.fraccion).toBeCloseTo(181 / 365, 6);
  });
});

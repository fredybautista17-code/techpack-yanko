import { TIPOS_NOMINA, rubrosDelMes, estimadoDelMes } from "./financiera-cuanto-pagar-calculo";
import { TIPO_POR_DIAS } from "./nomina-por-dias";

const liq = (tipo, periodoId, trabajadorId, neto, extra = {}) => ({ id: `${trabajadorId}__${periodoId}`, periodoId, trabajadorId, nombre: trabajadorId, netoAPagar: neto, ...extra });
const base = (por) => ({
  "Fiscal": [liq("F", "2026-11-Q1", "a", 1000000, { epsTrabajador: 40000, pensionTrabajador: 40000 }), liq("F", "2026-11-Q2", "a", 1000000)],
  "Fiscal Destajo": [], "Destajo": [], "Prestación de Servicios": [],
  [TIPO_POR_DIAS]: por,
});

describe("Cuánto pagar al mes con nómina «Por días»", () => {
  test("«Por días» es el quinto tipo", () => expect(TIPOS_NOMINA).toEqual(["Fiscal", "Fiscal Destajo", "Destajo", "Prestación de Servicios", "Por días"]));
  test("suma su neto al mes sin prestaciones ni seguridad social", () => {
    const r = rubrosDelMes({ ym: "2026-11", liquidaciones: base([liq("P", "2026-11-Q2", "p", 354184)]), gastosDocs: [], gastosPlanta: [], cuotas: [] });
    expect(r.porTipo[TIPO_POR_DIAS].neto).toBe(354184);
    expect(r.porTipo[TIPO_POR_DIAS].prestaciones).toBe(0);
    expect(r.porTipo[TIPO_POR_DIAS].seguridad).toBe(0);
    expect(r.nomina).toBe(2354184);
  });
  test("una sola quincena de «Por días» no deja el mes incompleto", () => {
    const r = rubrosDelMes({ ym: "2026-11", liquidaciones: base([liq("P", "2026-11-Q2", "p", 354184)]), gastosDocs: [], gastosPlanta: [], cuotas: [] });
    expect(r.completo).toBe(true);
    expect(r.faltan).toEqual([]);
  });
  test("solo «Por días» no cuenta como mes con datos de nómina", () => {
    const sol = { "Fiscal": [], "Fiscal Destajo": [], "Destajo": [], "Prestación de Servicios": [], [TIPO_POR_DIAS]: [liq("P", "2026-11-Q1", "p", 100000)] };
    expect(rubrosDelMes({ ym: "2026-11", liquidaciones: sol, gastosDocs: [], gastosPlanta: [], cuotas: [] }).hayDatos).toBe(false);
  });
  test("el estimado no proyecta «Por días»: solo lo confirmado", () => {
    const act = rubrosDelMes({ ym: "2026-12", liquidaciones: { ...base([]), "Fiscal": [liq("F", "2026-12-Q1", "a", 1000000)], [TIPO_POR_DIAS]: [liq("P", "2026-12-Q1", "p", 200000)] }, gastosDocs: [], gastosPlanta: [], cuotas: [] });
    const ant = rubrosDelMes({ ym: "2026-11", liquidaciones: base([liq("P", "2026-11-Q1", "p", 900000), liq("P", "2026-11-Q2", "p", 900000)]), gastosDocs: [], gastosPlanta: [], cuotas: [] });
    const est = estimadoDelMes(act, ant);
    // Fiscal: 1 quincena confirmada + una del mes anterior (1.000.000) = 2.000.000; Por días: solo 200.000 (no suma las 900.000 del mes anterior).
    expect(est.nomina).toBe(2200000);
  });
});

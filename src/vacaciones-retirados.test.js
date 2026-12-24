import { retiradosConVacaciones, estadoPeriodoVacaciones } from "./vacaciones-retirados";

const hoy = "2026-12-24";
const vac = (trabajadorId, motivo = "Vacaciones") => ({ trabajadorId, motivo, fechaInicio: "2026-01-01", fechaFin: "2026-01-02" });
const trabajadores = [
  { id: "a", nombre: "ANA", area: "Corte", tipoNomina: "Fiscal", activo: false, fechaRetiro: "2026-12-15" },
  { id: "b", nombre: "BETO", area: "Costura", tipoNomina: "Destajo", activo: false, fechaRetiro: "2026-06-30" },
  { id: "c", nombre: "CARLA", area: "Corte", tipoNomina: "Fiscal", activo: true },
  { id: "d", nombre: "DIEGO", area: "Corte", tipoNomina: "Fiscal", activo: false, fechaRetiro: "2026-05-01" },
  { id: "e", nombre: "ELSA", area: "Corte", tipoNomina: "Fiscal", activo: false },
];
const ausencias = [vac("a"), vac("a"), vac("b"), vac("c"), vac("d", "Permiso"), vac("e")];
const periodos = {
  a: [{ desde: "2026-12-10", hasta: "2026-12-18", dias: 7 }, { desde: "2026-12-28", hasta: "2027-01-05", dias: 6 }],
  b: [{ desde: "2026-03-02", hasta: "2026-03-06", dias: 5 }],
  c: [{ desde: "2026-12-01", hasta: "2026-12-05", dias: 5 }],
  e: [{ desde: "2026-12-20", hasta: "2026-12-30", dias: 7 }],
};
const periodosDe = (t) => periodos[t.id] || [];
const r = retiradosConVacaciones({ trabajadores, ausencias, hoy, periodosDe });

describe("retirados con vacaciones", () => {
  test("solo retirados (activo === false) con ausencias de Vacaciones: no salen los activos ni los que solo tienen otros motivos", () => {
    expect(r.map((f) => f.id).sort()).toEqual(["a", "b", "e"]);
  });
  test("cuenta los registros y suma los días de los períodos", () => {
    const a = r.find((f) => f.id === "a");
    expect(a.registros).toBe(2);
    expect(a.totalDias).toBe(13);
    expect(a.periodos).toHaveLength(2);
  });
  test("marca cada período: tomadas / en curso / programadas y si es después del retiro", () => {
    const a = r.find((f) => f.id === "a");
    expect(a.periodos.map((p) => [p.estado, p.despuesRetiro])).toEqual([["tomadas", true], ["programadas", true]]);
    const b = r.find((f) => f.id === "b");
    expect(b.periodos[0]).toMatchObject({ estado: "tomadas", despuesRetiro: false });
    expect(b.hayDespuesRetiro).toBe(false);
  });
  test("sin fecha de retiro no se marca «después del retiro»", () => {
    const e = r.find((f) => f.id === "e");
    expect(e.periodos[0]).toMatchObject({ estado: "en_curso", despuesRetiro: false });
    expect(e.fechaRetiro).toBe("");
  });
  test("primero los de «después del retiro», luego las vacaciones más recientes", () => {
    expect(r.map((f) => f.id)).toEqual(["a", "e", "b"]);
  });
  test("estadoPeriodoVacaciones y datos vacíos", () => {
    expect(estadoPeriodoVacaciones({ desde: "2026-12-24", hasta: "2026-12-24" }, hoy)).toBe("en_curso");
    expect(retiradosConVacaciones({ trabajadores: null, ausencias: null, hoy, periodosDe })).toEqual([]);
  });
});

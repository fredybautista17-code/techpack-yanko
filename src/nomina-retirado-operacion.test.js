import { esRetiradoFiscalPorOperacion, produccionPosteriorAlRetiro, idsFiscalPorOperacionQuincena } from "./nomina-retirado-operacion";

const erika = { id: "E", nombre: "Erika Meza", activo: false, tipoNomina: "Fiscal Destajo", fechaRetiro: "2026-12-15" };
const marca = { trabajadorId: "E", hasta: "2027-01-14" };
const prod = [
  { trabajadorId: "E", fecha: "2026-12-12", total: 100 },
  { trabajadorId: "E", fecha: "2026-12-15", total: 100 },
  { trabajadorId: "E", fecha: "2026-12-17", total: 200 },
  { trabajadorId: "X", fecha: "2026-12-17", total: 300 },
];
const base = { trabajadores: [erika], marcas: [marca], produccion: prod, inicio: "2026-12-16", fin: "2026-12-31", liquidaciones: [], periodoId: "2026-12-Q2" };

describe("retirados de Fiscal que siguen por operación", () => {
  test("solo con marca vigente y de tipo Fiscal o Fiscal Destajo", () => {
    expect(esRetiradoFiscalPorOperacion(erika, [marca], "2026-12-16")).toBe(true);
    expect(esRetiradoFiscalPorOperacion(erika, [], "2026-12-16")).toBe(false);
    expect(esRetiradoFiscalPorOperacion(erika, [{ trabajadorId: "E", hasta: "2026-12-01" }], "2026-12-16")).toBe(false);
    expect(esRetiradoFiscalPorOperacion({ ...erika, tipoNomina: "Destajo" }, [marca], "2026-12-16")).toBe(false);
    expect(esRetiradoFiscalPorOperacion({ ...erika, activo: true }, [marca], "2026-12-16")).toBe(false);
  });
  test("la producción cuenta solo después del retiro (el día del retiro no)", () => {
    expect(produccionPosteriorAlRetiro(prod, erika, "2026-12-01", "2026-12-31").map((p) => p.total)).toEqual([200]);
  });
  test("entra a la quincena con producción posterior al retiro", () => {
    expect([...idsFiscalPorOperacionQuincena(base)]).toEqual(["E"]);
  });
  test("sin producción posterior no entra (en la quincena del retiro solo hay producción anterior)", () => {
    expect([...idsFiscalPorOperacionQuincena({ ...base, inicio: "2026-12-01", fin: "2026-12-15", marcas: [marca] })]).toEqual([]);
  });
  test("sin marca no entra", () => {
    expect([...idsFiscalPorOperacionQuincena({ ...base, marcas: [] })]).toEqual([]);
  });
  test("con pago guardado como retirado por operación sigue saliendo aunque la marca venza", () => {
    const liq = [{ periodoId: "2026-12-Q2", trabajadorId: "E", retiradoPorOperacion: true }];
    expect([...idsFiscalPorOperacionQuincena({ ...base, marcas: [], liquidaciones: liq })]).toEqual(["E"]);
  });
  test("se puede dejar afuera a quien ya se paga en otra nómina", () => {
    expect([...idsFiscalPorOperacionQuincena({ ...base, excluir: (t) => t.id === "E" })]).toEqual([]);
  });
});

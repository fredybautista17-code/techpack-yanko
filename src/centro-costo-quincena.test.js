import { quincenaCuentaDePersonaCC } from "./centro-costo-quincena";

describe("qué quincenas cuentan para cada persona (Centro de Costo, destajo)", () => {
  const liqs = [{ trabajadorId: "ana", periodoId: "2026-11-Q2" }];
  const excel = new Map([["luis__2026-10-Q1", {}]]);
  const areas = new Set(["CONTROL DE CALIDAD__2026-11-Q2", "ZONA CALOR__2026-10-Q1"]);

  test("cuenta si la persona tiene su liquidación o su fila del Excel", () => {
    expect(quincenaCuentaDePersonaCC(false, liqs, excel, "ana", "2026-11-Q2", "CONTROL DE CALIDAD", areas)).toBe(true);
    expect(quincenaCuentaDePersonaCC(false, [], excel, "luis", "2026-10-Q1", "ZONA CALOR", areas)).toBe(true);
  });
  test("si nadie de su área tiene registro real en esa quincena, cuenta (estimada): Zona Calor en la Q2 de noviembre", () => {
    expect(quincenaCuentaDePersonaCC(false, liqs, excel, "victor", "2026-11-Q2", "ZONA CALOR", areas)).toBe(true);
  });
  test("si su área sí tiene registros reales y la persona no (nombre del Excel sin ficha), no suma", () => {
    expect(quincenaCuentaDePersonaCC(false, liqs, excel, "yorleny", "2026-10-Q1", "ZONA CALOR", areas)).toBe(false);
  });
  test("sin lista de áreas se comporta como antes", () => {
    expect(quincenaCuentaDePersonaCC(false, liqs, excel, "victor", "2026-11-Q2", "ZONA CALOR")).toBe(false);
    expect(quincenaCuentaDePersonaCC(true, [], new Map(), "victor", "2026-11-Q2", "ZONA CALOR", areas)).toBe(true);
  });
});

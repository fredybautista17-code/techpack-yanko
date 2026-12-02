import { conSalidaDeNomina, retiradosPorNomina } from "./corte-retiros";
import { calcularEquiposCorte } from "./corte-equipos";

const fichas = [
  { id: "f1", nombre: "JOSE ALEXANDER SERRANO MEJIA", fechaRetiro: "2026-11-20" },
  { id: "f2", nombre: "JAIRO RUBEN CAPACHO PEREZ", fechaRetiro: "2026-11-20T00:00:00" },
  { id: "f3", nombre: "ANDRES ESTEBAN VEGA GONZALEZ", fechaRetiro: "" },
  { id: "f4", nombre: "LUIS GOMEZ A", fechaRetiro: "2026-10-01" },
  { id: "f5", nombre: "LUIS GOMEZ B", fechaRetiro: "" },
];
const corte = [
  { id: "t1", nombre: "Jose Alexander", sueldo: 1000 },
  { id: "t2", nombre: "Jairo Ruben", sueldo: 800 },
  { id: "t3", nombre: "Andres Vega", sueldo: 1000 },
  { id: "t4", nombre: "Luis Gomez", sueldo: 900 }, // dos fichas posibles: no se adivina
  { id: "t5", nombre: "Berta Contreras", sueldo: 900 }, // sin ficha
];

describe("conSalidaDeNomina", () => {
  test("pone la salida de quien Nómina tiene retirado y deja igual a los demás", () => {
    const r = conSalidaDeNomina(corte, fichas);
    expect(r.find((t) => t.id === "t1")).toMatchObject({ fechaSalida: "2026-11-20", salidaDeNomina: true });
    expect(r.find((t) => t.id === "t2")).toMatchObject({ fechaSalida: "2026-11-20", salidaDeNomina: true });
    expect(r.find((t) => t.id === "t3").fechaSalida).toBeUndefined();
    expect(r.find((t) => t.id === "t4").fechaSalida).toBeUndefined();
    expect(r.find((t) => t.id === "t5").fechaSalida).toBeUndefined();
    expect(retiradosPorNomina(r)).toEqual([{ nombre: "Jose Alexander", fechaSalida: "2026-11-20" }, { nombre: "Jairo Ruben", fechaSalida: "2026-11-20" }]);
  });
  test("si Corte ya tenía una salida igual o anterior se respeta; si era posterior gana el retiro de Nómina", () => {
    const antes = conSalidaDeNomina([{ id: "t1", nombre: "Jose Alexander", sueldo: 1, fechaSalida: "2026-11-10" }], fichas);
    expect(antes[0]).toMatchObject({ fechaSalida: "2026-11-10" });
    expect(antes[0].salidaDeNomina).toBeUndefined();
    const despues = conSalidaDeNomina([{ id: "t1", nombre: "Jose Alexander", sueldo: 1, fechaSalida: "2026-12-15" }], fichas);
    expect(despues[0]).toMatchObject({ fechaSalida: "2026-11-20", salidaDeNomina: true, salidaManual: "2026-12-15" });
  });
  test("sin fichas o sin retirados devuelve la misma lista y no modifica la original", () => {
    expect(conSalidaDeNomina(corte, [])).toBe(corte);
    expect(conSalidaDeNomina(corte, [fichas[2]])).toBe(corte);
    expect(corte[0].fechaSalida).toBeUndefined();
  });
  test("el retirado ya no aporta costo al equipo: el ayudante queda solo, medido como equipo de una persona", () => {
    const activos = conSalidaDeNomina(corte, fichas).filter((t) => !t.fechaSalida || "2026-12-01" <= t.fechaSalida);
    expect(activos.map((t) => t.id)).toEqual(["t3", "t4", "t5"]);
    const filas = activos.map((t) => ({ nombre: t.nombre, unidades: 0, ingreso: 0, costo: t.sueldo }));
    const r = calcularEquiposCorte(filas, [{ nombre: "Andres Vega", rol: "cortador" }, { nombre: "Berta Contreras", rol: "apoyo" }]);
    expect(r.costoTotal).toBe(2800); // sin los 1.800 de los dos retirados
  });
});

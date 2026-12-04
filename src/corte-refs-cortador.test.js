import { lineasRefsDeCortes, textoRefsCortador } from "./corte-refs-cortador";

describe("referencias por cortador", () => {
  const cortes = [
    { refs: [{ ref: "98-438", total: 422, precio: 350 }] },
    { refs: [{ ref: "981182", total: 400, precio: 200 }, { ref: "981182", total: 244, precio: 200 }] },
    { refs: [{ ref: "98-438", total: 78, precio: 350 }, { ref: "", total: 5, precio: 1 }, { ref: "X", total: 0, precio: 9 }] },
  ];
  test("agrupa por referencia con unidades y precio promedio, mayor primero", () => {
    const l = lineasRefsDeCortes(cortes);
    expect(l).toEqual([
      { ref: "981182", unidades: 644, precio: 200 },
      { ref: "98-438", unidades: 500, precio: 350 },
    ]);
  });
  test("precio promedio ponderado cuando una referencia tiene dos precios", () => {
    const l = lineasRefsDeCortes([{ refs: [{ ref: "A", total: 100, precio: 197 }] }, { refs: [{ ref: "A", total: 100, precio: 200 }] }]);
    expect(l[0].precio).toBe(198.5);
  });
  test("sin cortes devuelve lista vacía y texto vacío", () => {
    expect(lineasRefsDeCortes(undefined)).toEqual([]);
    expect(textoRefsCortador([])).toBe("");
  });
  test("texto para Excel", () => {
    expect(textoRefsCortador([{ ref: "98-438", unidades: 422, precio: 350 }])).toBe(`98-438 (${(422).toLocaleString("es-CO")} uds · $350)`);
  });
});

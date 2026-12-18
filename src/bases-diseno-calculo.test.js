import { idBase, existeBase, numeroMedida, limpiarTallas, agregarSilueta, nuevaBase, validarBase, prepararParaGuardar, hayCambios, resumenBase, agruparPorCategoria } from "./bases-diseno-calculo";

test("id por categoría y silueta, sin tildes ni mayúsculas", () => {
  expect(idBase("Camiseta", "Regularfit")).toBe("camiseta__regularfit");
  expect(idBase("Traje de Baño", "Silueta Amplia")).toBe("traje_de_bano__silueta_amplia");
});
test("existeBase encuentra la misma base aunque cambie la escritura", () => {
  const b = nuevaBase({ categoria: "Camiseta", silueta: "Slimfit", usuario: "ANA" });
  expect(existeBase([b], "camiseta", "SLIMFIT")).toBe(b);
  expect(existeBase([b], "Camiseta", "Oversize")).toBeNull();
});
test("numeroMedida acepta coma y rechaza texto", () => {
  expect(numeroMedida("52,5")).toBe(52.5);
  expect(numeroMedida("")).toBe("");
  expect(numeroMedida("abc")).toBeNull();
});
test("limpiarTallas separa y quita repetidas", () => {
  expect(limpiarTallas("s, m  l/xl, M")).toEqual(["S", "M", "L", "XL"]);
});
test("agregarSilueta no repite sin importar tildes o mayúsculas", () => {
  expect(agregarSilueta(["Slimfit"], "slimfit").error).toBeTruthy();
  expect(agregarSilueta(["Slimfit"], "Boxy").lista).toEqual(["Slimfit", "Boxy"]);
  expect(agregarSilueta([], "  ").error).toBeTruthy();
});
test("copiar de otra base trae medidas con ids nuevos y sin fotos", () => {
  const origen = { ...nuevaBase({ categoria: "Camiseta", silueta: "Regularfit", usuario: "ANA" }), puntos: [{ id: "x", nombre: "Pecho", tol: 1, valores: { S: 50 } }], fotosSilueta: ["u"] };
  const copia = nuevaBase({ categoria: "Camiseta", silueta: "Slimfit", usuario: "ANA", copiarDe: origen });
  expect(copia.puntos[0].nombre).toBe("Pecho");
  expect(copia.puntos[0].id).not.toBe("x");
  expect(copia.puntos[0].valores.S).toBe(50);
  expect(copia.fotosSilueta).toEqual([]);
});
test("validarBase avisa nombres vacíos, repetidos y medidas no numéricas", () => {
  const b = { tallas: ["S"], puntos: [{ nombre: "", valores: {} }, { nombre: "Pecho", valores: { S: "x" } }, { nombre: "pecho", valores: {} }] };
  const e = validarBase(b);
  expect(e.some((m) => m.includes("no tiene nombre"))).toBe(true);
  expect(e.some((m) => m.includes("repetido"))).toBe(true);
  expect(e.some((m) => m.includes("no es un número"))).toBe(true);
  expect(validarBase({ tallas: [], puntos: [] })[0]).toMatch(/talla/);
});
test("prepararParaGuardar convierte a números y hayCambios detecta ediciones", () => {
  const base = { tallas: ["S", "M"], puntos: [{ id: "a", nombre: "Pecho", tol: 1, valores: { S: 50, M: 52 } }], notas: "" };
  const draft = { ...base, puntos: [{ id: "a", nombre: "Pecho ", tol: "1,5", valores: { S: "50", M: "52,5" } }] };
  expect(hayCambios(draft, base)).toBe(true);
  expect(hayCambios(base, { ...base })).toBe(false);
  const g = prepararParaGuardar(draft);
  expect(g.puntos[0]).toEqual({ id: "a", nombre: "Pecho", tol: 1.5, valores: { S: 50, M: 52.5 } });
});
test("resumen y agrupación", () => {
  const a = { ...nuevaBase({ categoria: "Buso", silueta: "Oversize", usuario: "A" }), puntos: [{ id: "1", nombre: "P", valores: { S: 1, M: "" } }] };
  const b = nuevaBase({ categoria: "Camiseta", silueta: "Slimfit", usuario: "A" });
  expect(resumenBase(a)).toEqual({ puntos: 1, tallas: 4, llenas: 1, total: 4 });
  expect(agruparPorCategoria([b, a]).map(([c]) => c)).toEqual(["Buso", "Camiseta"]);
});
test("nuevaBase guarda las imágenes de medidas y lo anota en el historial", () => {
  const b = nuevaBase({ categoria: "Camiseta", silueta: "Regularfit", usuario: "Fredy", fotosMedidas: ["u1", "u2"] });
  expect(b.fotosMedidas).toEqual(["u1", "u2"]);
  expect(b.historial[0].accion).toBe("Creada con 2 imágenes de medidas");
  const sin = nuevaBase({ categoria: "Camiseta", silueta: "Slimfit", usuario: "Fredy" });
  expect(sin.fotosMedidas).toEqual([]);
  expect(sin.historial[0].accion).toBe("Creada");
});

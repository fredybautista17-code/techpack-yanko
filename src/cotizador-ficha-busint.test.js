import { proponerFicha, aplicarFicha, tipoUnidadTela, filaTelaVacia, textoAplicado } from "./cotizador-ficha-busint";
import { versionVacia } from "./cotizador-calculo";

const ficha = {
  refLiteral: "DG-1022", tieneTelas: true, tieneInsumos: true,
  telas: [
    { slot: 1, nombre: "JERSEY", unidad: "Mt", consumo: 0.5, color: "NEGRO", codcomp: "26", ancho: 1.6, promedio: 30000, motivo: "ok" },
    { slot: 2, nombre: "RIB", unidad: "m2", consumo: 0.2, color: "NEGRO", codcomp: "183", ancho: 0.5, promedio: 0, motivo: "ok" },
    { slot: 3, nombre: "FORRO", unidad: "kg", consumo: 0.1, color: null, codcomp: null, ancho: null, promedio: 0, motivo: "slot_sin_color" },
  ],
  insumos: [
    { insumo: "ETIQ.GM-CAB4X8cm", cant: 1, material: true, inventario: { unidad: "und", promedio: 95, detalle: [{ cod: "4446", cantidad: 10, promedio: 95 }] } },
    { insumo: "BOLSA DOCENA 18X24", cant: 0.08, material: true, inventario: { unidad: "und", promedio: 280, detalle: [{ cod: "345", cantidad: 50, promedio: 295 }, { cod: "346", cantidad: 900, promedio: 270 }] } },
    { insumo: "CORTE", cant: 350, material: false, inventario: null },
  ],
};
const catalogo = [
  { codcomp: "26", costo: 31000, icProm: 30000, ancho: 1.6 },
  { codcomp: "183", costo: 0, icProm: 18000, ancho: 0.5 },
];

test("unidades de tela", () => {
  expect(tipoUnidadTela("Mt")).toBe("m");
  expect(tipoUnidadTela("M2")).toBe("m2");
  expect(tipoUnidadTela("Kgs")).toBe("kg");
});

test("propone telas con el precio del catálogo y pasa m² a metros", () => {
  const p = proponerFicha(ficha, versionVacia(), catalogo);
  const [jersey, rib, forro] = p.telas;
  expect(jersey).toMatchObject({ material: "JERSEY NEGRO", precioKg: 31000, precioDe: "costo", consumo: 0.5, yaEsta: false });
  expect(rib.precioKg).toBe(18000);
  expect(rib.precioDe).toBe("promedio");
  expect(rib.consumo).toBe(0.4); // 0,2 m² / 0,5 m de ancho
  expect(rib.avisos.join(" ")).toMatch(/m²/);
  expect(forro.precioKg).toBeNull();
  expect(forro.avisos.join(" ")).toMatch(/kilos/);
  expect(forro.avisos.join(" ")).toMatch(/Sin precio/);
});

test("insumos: material con código y precio; varios códigos toma el de más existencia; procesos aparte", () => {
  const p = proponerFicha(ficha, versionVacia(), catalogo);
  expect(p.insumos[0]).toMatchObject({ codigo: "4446", precio: 95, consumo: 1, material: true });
  expect(p.insumos[1]).toMatchObject({ codigo: "346", precio: 270, consumo: 0.08 });
  expect(p.insumos[1].avisos.join(" ")).toMatch(/2 códigos/);
  expect(p.insumos[2].material).toBe(false);
  expect(p.marcadas).not.toContain("i:2");
  expect(p.marcadas).toEqual(expect.arrayContaining(["t:1", "t:2", "t:3", "i:0", "i:1"]));
});

test("no repite lo que ya está en la versión", () => {
  const v = versionVacia();
  v.telas = [{ material: "Jersey negro", precioKg: 30000, rendimiento: 3, ancho: "", consumo: 0.4 }];
  v.insumos = [{ nombre: "otro nombre", codigo: "4446", precio: 90, consumo: 1 }];
  const p = proponerFicha(ficha, v, catalogo);
  expect(p.telas[0].yaEsta).toBe(true);
  expect(p.insumos[0].yaEsta).toBe(true); // mismo código
  expect(p.marcadas).not.toContain("t:1");
  expect(p.marcadas).not.toContain("i:0");
});

test("aplicar llena la fila en blanco y agrega las demás sin tocar lo escrito", () => {
  const v = versionVacia();
  expect(filaTelaVacia(v.telas[0])).toBe(true);
  v.insumos = [{ nombre: "MLLANYLG.A.65%AG35%PL", codigo: "4395", precio: 30, consumo: 1 }];
  const p = proponerFicha(ficha, v, catalogo);
  const r = aplicarFicha(v, p, new Set(p.marcadas), "2026-12-10");
  expect(r).toEqual({ telas: 3, insumos: 2 });
  expect(v.telas).toHaveLength(3);
  expect(v.telas[0]).toMatchObject({ material: "JERSEY NEGRO", precioKg: 31000, rendimiento: 1, consumo: 0.5 });
  expect(v.telas[0].fuente).toMatchObject({ origen: "busint-ficha", codcomp: "26", fecha: "2026-12-10" });
  expect(v.insumos[0].nombre).toBe("MLLANYLG.A.65%AG35%PL");
  expect(v.insumos).toHaveLength(3);
  expect(v.insumos[1]).toMatchObject({ nombre: "ETIQ.GM-CAB4X8cm", codigo: "4446", precio: 95, termo: false });
  expect(textoAplicado(r)).toBe("3 telas y 2 insumos");
});

test("solo aplica lo elegido y nunca un proceso", () => {
  const v = versionVacia();
  const p = proponerFicha(ficha, v, catalogo);
  const r = aplicarFicha(v, p, ["t:1", "i:2"], "2026-12-10");
  expect(r).toEqual({ telas: 1, insumos: 0 });
  expect(v.insumos).toHaveLength(0);
});

test("referencia sin ficha en Busint", () => {
  const p = proponerFicha({ tieneTelas: false, tieneInsumos: false, telas: [], insumos: [] }, versionVacia(), []);
  expect(p.sinFicha).toBe(true);
  expect(p.marcadas).toEqual([]);
});

test("insumo de vinilo se marca como termofijado", () => {
  const f = { tieneInsumos: true, telas: [], insumos: [{ insumo: "VINILO REFLECTIVO", cant: 0.05, inventario: { detalle: [{ cod: "17", cantidad: 5, promedio: 38000 }] } }] };
  const v = versionVacia();
  const p = proponerFicha(f, v, []);
  aplicarFicha(v, p, p.marcadas, "2026-12-10");
  expect(v.insumos[0].termo).toBe(true);
});

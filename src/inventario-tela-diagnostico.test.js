const { armarDiagnosticoInventarioTela, filasDeLaTela } = require("../functions/inventario-tela-diagnostico");

const inv = [
  { Codcomp: 26, Componente: "AMORELA", Color: "NEGRO", Telas: "T", ICant: 910.63, Itotal: 0, Unidad: "1,6", Ufecha: "2026-11-10", Activo: true },
  { Codcomp: 27, Componente: "AMORELA", Color: "BLANCO", Telas: "T", ICant: 100, Unidad: "1,6", Ufecha: "2026-11-10" },
  { Codcomp: 99, Componente: "BROCHE NEGRO", Color: "NEGRO", Telas: "I", ICant: 5 },
];
const cortes = [
  { NumLote: 7600, Codcomp: 26, Largo: 10, Ncapas: 10, Ajuste: 0 },    // 100 m, antes de la fecha base
  { NumLote: 7645, Codcomp: 26, Largo: 50, Ncapas: 20, Ajuste: 7.1 },  // 1007,1 m, después
  { NumLote: 7646, Codcomp: 26, Largo: 20, Ncapas: 33, Ajuste: -1 },   // 659 m, después
  { NumLote: 7650, Codcomp: 26, Largo: 5, Ncapas: 5, Ajuste: 0 },      // 25 m, sin fecha en ninguna parte
  { NumLote: 7645, Codcomp: 27, Largo: 5, Ncapas: 2, Ajuste: 0 },      // otra tela
];
const orden = [
  { NumLote: 7600, FechaCorte: "2026-11-01" }, { NumLote: 7645, FechaCorte: "2026-11-24" }, { NumLote: 7646, FechaCorte: "2026-11-27" },
];

test("encuentra la tela por nombre y color, o por código, e ignora insumos", () => {
  expect(filasDeLaTela(inv, { texto: "morela", color: "negro" }).map((f) => f.Codcomp)).toEqual([26]);
  expect(filasDeLaTela(inv, { texto: "amorela" }).map((f) => f.Codcomp)).toEqual([26, 27]);
  expect(filasDeLaTela(inv, { codcomp: "27" }).map((f) => f.Codcomp)).toEqual([27]);
  expect(filasDeLaTela(inv, { color: "negro" }).map((f) => f.Codcomp)).toEqual([26]); // el broche es insumo
  expect(filasDeLaTela(inv, {})).toEqual([]);
});

test("resta los cortes posteriores a la última fecha y avisa de los que no tienen fecha", () => {
  const r = armarDiagnosticoInventarioTela({ filasInventario: inv, filasCortes: cortes, filasOrden: orden, buscar: { texto: "amorela", color: "negro", saldoKardex: "73,78" } });
  expect(r.telas).toHaveLength(1);
  const t = r.telas[0];
  expect(t).toMatchObject({ codcomp: "26", ml: 1821.26, ancho: 1.6, ufecha: "2026-11-10" });
  expect(t.cortesTotal).toEqual({ cantidad: 4, metros: 1791.1 });
  expect(t.cortesDespuesDeLaFecha).toEqual({ cantidad: 2, metros: 1666.1 });
  expect(t.cortesSinFecha).toEqual({ cantidad: 1, metros: 25 });
  expect(t.saldoEstimado).toBe(155.16); // 1821,26 − 1666,1
  expect(t.mejorCoincidencia.clave).toBe("ml_menos_cortes");
  expect(t.mejorCoincidencia.diferencia).toBe(81.38);
  expect(t.ultimosCortes[0]).toEqual({ lote: "7646", fecha: "2026-11-27", metros: 659 });
  expect(r.avisos.some((a) => /sin fecha|no tienen fecha/.test(a))).toBe(true);
});

test("sin tela encontrada o sin fecha de último movimiento, lo dice", () => {
  expect(armarDiagnosticoInventarioTela({ filasInventario: inv, filasCortes: cortes, filasOrden: orden, buscar: { texto: "inexistente" } }).avisos[0]).toMatch(/No encontré/);
  const sinFecha = [{ Codcomp: 26, Componente: "X", Color: "NEGRO", Telas: "T", ICant: 10 }];
  const r = armarDiagnosticoInventarioTela({ filasInventario: sinFecha, filasCortes: cortes, filasOrden: orden, buscar: { color: "negro" } });
  expect(r.avisos.join(" ")).toMatch(/Ufecha/);
  expect(r.telas[0].cortesDespuesDeLaFecha.cantidad).toBe(0);
});

test("usa la fecha propia de la fila de corte si el detalle la trae", () => {
  const conFecha = cortes.map((c) => ({ ...c, Fecha: c.NumLote === 7645 ? "2026-11-05" : c.NumLote === 7646 ? "2026-11-27" : "" }));
  const r = armarDiagnosticoInventarioTela({ filasInventario: inv, filasCortes: conFecha, filasOrden: orden, buscar: { codcomp: "26" } });
  expect(r.columnaFechaCorte).toBe("Fecha");
  expect(r.telas[0].cortesDespuesDeLaFecha).toEqual({ cantidad: 1, metros: 659 }); // 7645 queda antes (05/11 < 10/11)
});

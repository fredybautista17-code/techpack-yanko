// Registro automático en Nómina de la Sublimación de Busint (functions/sublimacion-automatica.js).
const A = require("../functions/sublimacion-automatica");

const persona = { id: "t1", nombre: "Víctor" };
const reglas = { manoObraMetro: 700, manoObraMetroPieza: 1400 };
const reglasDe = () => reglas;
const metrosTabla = { CAMICU: { metros: 0.7, insumo: "SUBLIMATION PAPER" }, MANGA: { metros: 0.18, insumo: "SUBLIMATION PAPER" } };
const metrosDe = (ref) => metrosTabla[String(ref).toUpperCase()] || null;
const plan = (o) => A.planificar({ entradasRollo: [], lotesPiezas: [], metrosDe, reglasDe, persona, produccion: [], exclusiones: [], desde: "2026-12-01", ahoraISO: "2026-12-05T10:00:00.000Z", ...o });

describe("esInsumoPapel", () => {
  test.each([["SUBLIMATION PAPER", true], ["Sublimation Paper Fastdry 1.6M", true], ["PAPEL SUBLIMACION 1.6", true], ["PAPER PET FILM 61X100M", false], ["INTERLOCK EYE SUBLIMA", false], ["", false]])("%s → %s", (n, ok) => {
    expect(A.esInsumoPapel(n)).toBe(ok);
  });
});

describe("metrosPapelPorReferencia (ficha de Busint)", () => {
  test("toma la cantidad del papel de sublimación por referencia", () => {
    const m = A.metrosPapelPorReferencia([
      { ID: 1, Ref: "CAMICU", Insumo: "BOLSA INDIVIDUAL 10X14", Cant: 1 },
      { ID: 2, Ref: "CAMICU", Insumo: "SUBLIMATION PAPER", Cant: 0.7 },
      { ID: 3, Ref: "CAMICU", Insumo: "PAPER PET FILM 61X100M", Cant: 0.0054 },
      { ID: 4, Ref: "GM2008", Insumo: "TERMINACION", Cant: 500 },
    ]);
    expect(m.get("CAMICU")).toEqual({ ref: "CAMICU", metros: 0.7, insumo: "SUBLIMATION PAPER" });
    expect(m.has("GM2008")).toBe(false);
  });
  test("si la referencia está escrita de dos formas usa SOLO el grupo con el ID más alto", () => {
    const m = A.metrosPapelPorReferencia([
      { ID: 5, Ref: "C5008", Insumo: "SUBLIMATION PAPER", Cant: 0.9 },
      { ID: 20, Ref: "C-5008", Insumo: "SUBLIMATION PAPER", Cant: 0.6 },
    ]);
    expect(m.get("C5008")).toMatchObject({ ref: "C-5008", metros: 0.6 });
  });
});

describe("personaDeSublimacion", () => {
  const t = (id, nombre, extra = {}) => ({ id, nombre, activo: true, area: "ZONA CALOR", procesoZonaCalor: "Sublimación", ...extra });
  test("una sola persona activa asignada", () => {
    expect(A.personaDeSublimacion([t("1", "Víctor"), t("2", "Ana", { procesoZonaCalor: "DTF" }), t("3", "Luis", { area: "Corte" })]).persona).toEqual({ id: "1", nombre: "Víctor" });
  });
  test("ninguna o varias: no hay persona y se dice por qué", () => {
    expect(A.personaDeSublimacion([t("2", "Ana", { procesoZonaCalor: "DTF" })])).toMatchObject({ persona: null, motivo: "sin_persona" });
    expect(A.personaDeSublimacion([t("1", "Víctor"), t("2", "Ana")])).toMatchObject({ persona: null, motivo: "varias_personas", candidatas: ["Víctor", "Ana"] });
  });
  test("sin activas, se acredita a la retirada que sigue con Sublimación (la de retiro más reciente)", () => {
    expect(A.personaDeSublimacion([t("1", "Víctor", { activo: false, fechaRetiro: "2026-11-30" })]).persona).toEqual({ id: "1", nombre: "Víctor" });
    expect(A.personaDeSublimacion([t("1", "Víctor", { activo: false, fechaRetiro: "2026-11-30" }), t("2", "Ana", { activo: false, fechaRetiro: "2025-03-01" })]).persona).toEqual({ id: "1", nombre: "Víctor" });
    expect(A.personaDeSublimacion([t("1", "Víctor", { activo: false, fechaRetiro: "2026-11-30" }), t("2", "Ana", { activo: false, fechaRetiro: "2026-11-30" })])).toMatchObject({ persona: null, motivo: "varias_personas" });
  });
  test("con una activa, la retirada no cuenta", () => {
    expect(A.personaDeSublimacion([t("1", "Víctor", { activo: false, fechaRetiro: "2026-11-30" }), t("2", "Ana")]).persona).toEqual({ id: "2", nombre: "Ana" });
  });
});

describe("planificar · rollo a rollo", () => {
  const entradas = [{ entrada: "5100", fecha: "2026-12-03", metros: 180.5 }];
  test("crea un registro por entrada a la mano de obra por metro", () => {
    const r = plan({ entradasRollo: entradas });
    expect(r.crear).toHaveLength(1);
    expect(r.crear[0]).toMatchObject({ id: "auto_rollo_5100_18050", trabajadorId: "t1", proceso: "SUBLIMACION ROLLO", entradaBusint: "5100", cantidad: 180.5, precioUnidad: 700, total: 126350, fecha: "2026-12-03", origenAutomatico: "sublimacion_busint", claveAuto: "rollo_5100", creadoPor: "Automático (Busint)" });
  });
  test("es idempotente: con el registro ya guardado no genera nada más", () => {
    const r1 = plan({ entradasRollo: entradas });
    const r2 = plan({ entradasRollo: entradas, produccion: r1.crear });
    expect(r2.crear).toEqual([]);
    expect(r2.resumen.yaRegistrado).toBe(1);
  });
  test("descuenta lo que alguien ya registró a mano en esa entrada", () => {
    const r = plan({ entradasRollo: entradas, produccion: [{ id: "x", proceso: "SUBLIMACION ROLLO", entradaBusint: "5100", cantidad: 100 }] });
    expect(r.crear[0].cantidad).toBe(80.5);
  });
  test("si Busint trae más metros después, solo genera la diferencia", () => {
    const r1 = plan({ entradasRollo: entradas });
    const r2 = plan({ entradasRollo: [{ ...entradas[0], metros: 200 }], produccion: r1.crear });
    expect(r2.crear).toHaveLength(1);
    expect(r2.crear[0]).toMatchObject({ cantidad: 19.5, id: "auto_rollo_5100_20000" });
  });
  test("lo que un administrador borró (exclusión) no se vuelve a generar", () => {
    const r = plan({ entradasRollo: entradas, exclusiones: [{ clave: "rollo_5100", cantidad: 180.5 }] });
    expect(r.crear).toEqual([]);
  });
  test("las entradas anteriores a la fecha de inicio no se generan", () => {
    const r = plan({ entradasRollo: [{ entrada: "4000", fecha: "2026-11-27", metros: 300 }] });
    expect(r.crear).toEqual([]);
    expect(r.resumen.anteriores).toBe(1);
    expect(plan({ entradasRollo: [{ entrada: "4000", fecha: "2026-11-27", metros: 300 }], desde: "2026-11-01" }).crear).toHaveLength(1);
  });
  test("sin persona asignada no crea nada y deja la entrada como omitida", () => {
    const r = plan({ entradasRollo: entradas, persona: null });
    expect(r.crear).toEqual([]);
    expect(r.omitidos).toEqual([{ tipo: "rollo", clave: "rollo_5100", entrada: "5100", cantidad: 180.5, motivo: "sin_persona" }]);
  });
});

describe("planificar · pieza a pieza (CALANDRAR)", () => {
  const lotes = [{ numLote: "7630", ref: "CAMICU", fecha: "2026-12-02", piezas: 100 }];
  test("mano de obra por pieza = metros de papel de la ficha × mano de obra por metro de pieza a pieza", () => {
    const r = plan({ lotesPiezas: lotes });
    expect(r.crear).toHaveLength(1);
    expect(r.crear[0]).toMatchObject({ id: "auto_pieza_7630_100", proceso: "CALANDRAR", referencia: "CAMICU", numLote: "7630", cantidad: 100, precioUnidad: 980, total: 98000, metrosPapelPorPieza: 0.7, claveAuto: "pieza_7630" });
  });
  test("descuenta lo registrado a mano en CALANDRAR (por cualquier persona) y es idempotente", () => {
    const r = plan({ lotesPiezas: lotes, produccion: [{ id: "m1", proceso: "CALANDRAR", numLote: "7630", cantidad: 40 }] });
    expect(r.crear[0].cantidad).toBe(60);
    expect(plan({ lotesPiezas: lotes, produccion: r.crear }).crear).toEqual([]);
  });
  test("una referencia sin papel en la ficha no se genera y se avisa", () => {
    const r = plan({ lotesPiezas: [{ numLote: "7700", ref: "ZZ99", fecha: "2026-12-02", piezas: 50 }] });
    expect(r.crear).toEqual([]);
    expect(r.omitidos[0]).toMatchObject({ tipo: "pieza", numLote: "7700", motivo: "sin_metros_papel" });
  });
  test("piezas que llegan después en el mismo lote: solo la diferencia, con otro id", () => {
    const r1 = plan({ lotesPiezas: lotes });
    const r2 = plan({ lotesPiezas: [{ ...lotes[0], piezas: 130, fecha: "2026-12-04" }], produccion: r1.crear });
    expect(r2.crear).toHaveLength(1);
    expect(r2.crear[0]).toMatchObject({ id: "auto_pieza_7630_130", cantidad: 30, fecha: "2026-12-04", precioUnidad: 980 });
  });
  test("con el precio del operador en 0 no genera", () => {
    const r = plan({ lotesPiezas: lotes, reglasDe: () => ({ manoObraMetro: 700, manoObraMetroPieza: 0 }) });
    expect(r.crear).toEqual([]);
    expect(r.omitidos[0].motivo).toBe("sin_precio");
  });
});

describe("exclusionDeRegistro", () => {
  test("solo los registros automáticos dejan exclusión", () => {
    expect(A.exclusionDeRegistro({ id: "auto_pieza_7630_100", origenAutomatico: "sublimacion_busint", claveAuto: "pieza_7630", cantidad: 100, proceso: "CALANDRAR", fecha: "2026-12-02" })).toMatchObject({ clave: "pieza_7630", cantidad: 100 });
    expect(A.exclusionDeRegistro({ id: "m1", proceso: "CALANDRAR", cantidad: 5 })).toBeNull();
  });
});

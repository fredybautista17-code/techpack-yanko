import {
  CONTROLES, ultimoRegistro, estadoControl, controlExigido, controlDisponible, controlFaltante, mensajeControlFaltante,
  nuevoRegistro, validarRegistro, agregarRegistro,
} from "./control-muestra-calculo";

// etapas: 0 ILUS, 1 PDS, 2 CORT, 3 CONF, 4 COTIZACIÓN, 5 P.ENV
const iCorte = 2, iCot = 4;
const reg = (control, ok) => nuevoRegistro({ control, ok, nota: ok ? "" : "mal", por: "DAYANA", ahora: "2026-12-18T15:00:00.000Z", id: control + ok });

test("hay 3 controles en orden", () => {
  expect(CONTROLES.map((c) => c.id)).toEqual(["medidas_corte", "muestra", "medidas_finales"]);
});

test("el último registro de cada control es el vigente", () => {
  let cm = agregarRegistro(null, reg("medidas_corte", false));
  expect(estadoControl(cm, "medidas_corte")).toBe("corregir");
  cm = agregarRegistro(cm, reg("medidas_corte", true));
  expect(estadoControl(cm, "medidas_corte")).toBe("ok");
  expect(cm.registros.length).toBe(2);
  expect(ultimoRegistro(cm, "muestra")).toBe(null);
  expect(estadoControl(cm, "muestra")).toBe("pendiente");
});

test("la nota es obligatoria solo cuando no está bien", () => {
  expect(validarRegistro({ ok: false, nota: "  " })).toMatch(/obligatoria/);
  expect(validarRegistro({ ok: false, nota: "pecho corto" })).toBe("");
  expect(validarRegistro({ ok: true, nota: "" })).toBe("");
});

test("en Corte pide medidas al cortar para pasar a Confección", () => {
  const item = {};
  expect(controlFaltante({ item, stageIdx: 2, iNext: 3, iCorte, iCot })).toEqual(["Medidas OK al cortar"]);
  const ok = { controlMuestra: agregarRegistro(null, reg("medidas_corte", true)) };
  expect(controlFaltante({ item: ok, stageIdx: 2, iNext: 3, iCorte, iCot })).toEqual([]);
  const mal = { controlMuestra: agregarRegistro(null, reg("medidas_corte", false)) };
  expect(controlFaltante({ item: mal, stageIdx: 2, iNext: 3, iCorte, iCot })).toEqual(["Medidas OK al cortar"]);
});

test("de Confección a Cotización pide muestra aprobada y medidas finales", () => {
  let cm = agregarRegistro(null, reg("medidas_corte", true));
  expect(controlFaltante({ item: { controlMuestra: cm }, stageIdx: 3, iNext: 4, iCorte, iCot })).toEqual(["Muestra aprobada (¿quedó bien?)", "Medidas finales OK"]);
  cm = agregarRegistro(cm, reg("muestra", true));
  expect(controlFaltante({ item: { controlMuestra: cm }, stageIdx: 3, iNext: 4, iCorte, iCot })).toEqual(["Medidas finales OK"]);
  cm = agregarRegistro(cm, reg("medidas_finales", true));
  expect(controlFaltante({ item: { controlMuestra: cm }, stageIdx: 3, iNext: 4, iCorte, iCot })).toEqual([]);
});

test("saltar de Corte directo a Cotización pide los tres", () => {
  expect(controlFaltante({ item: {}, stageIdx: 2, iNext: 4, iCorte, iCot }).length).toBe(3);
});

test("etapas anteriores a Corte no piden nada", () => {
  expect(controlFaltante({ item: {}, stageIdx: 0, iNext: 1, iCorte, iCot })).toEqual([]);
  expect(controlFaltante({ item: {}, stageIdx: 1, iNext: 2, iCorte, iCot })).toEqual([]);
});

test("un prototipo que ya iba en Confección sin controles queda exento", () => {
  const viejo = {};
  expect(controlExigido(viejo, 3, iCorte)).toBe(false);
  expect(controlFaltante({ item: viejo, stageIdx: 3, iNext: 4, iCorte, iCot })).toEqual([]);
  // si devuelven ese prototipo a Corte, ahí sí se le exige
  expect(controlExigido(viejo, 2, iCorte)).toBe(true);
  // si alguien registra el control 1 en uno viejo, desde ahí se le exige el resto
  const conRegistro = { controlMuestra: agregarRegistro(null, reg("medidas_corte", true)) };
  expect(controlExigido(conRegistro, 3, iCorte)).toBe(true);
});

test("sin etapa Corte configurada no se bloquea nada", () => {
  expect(controlFaltante({ item: {}, stageIdx: 2, iNext: 3, iCorte: -1, iCot })).toEqual([]);
});

test("disponibilidad: el 1 desde Corte, el 2 desde Confección y el 3 solo con la muestra aprobada", () => {
  expect(controlDisponible(null, "medidas_corte", 1, iCorte).ok).toBe(false);
  expect(controlDisponible(null, "medidas_corte", 2, iCorte).ok).toBe(true);
  expect(controlDisponible(null, "muestra", 2, iCorte).ok).toBe(false);
  expect(controlDisponible(null, "muestra", 3, iCorte).ok).toBe(true);
  expect(controlDisponible(null, "medidas_finales", 3, iCorte)).toEqual({ ok: false, motivo: "Primero la muestra aprobada" });
  const cm = agregarRegistro(null, reg("muestra", true));
  expect(controlDisponible(cm, "medidas_finales", 3, iCorte).ok).toBe(true);
});

test("el mensaje de bloqueo nombra lo que falta", () => {
  expect(mensajeControlFaltante([])).toBe("");
  expect(mensajeControlFaltante(["Medidas OK al cortar"])).toMatch(/Medidas OK al cortar/);
});

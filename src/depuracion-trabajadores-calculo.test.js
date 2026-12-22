import {
  normEmpresa, normCedula, idPersona, aISO, fmtFecha, periodosDesdeFilas, revisarDesdeFilas, armarPersonas, fusionarPersona, planCarga,
  trabajadoresDelAnio, personasNuevasDesdeAtlas, fechasVigentes, aplicarRevision, confirmarPersona, resolverAviso, estadoPersona, filtrarPersonas,
  lineaDeTiempo, traslados, filasHistorial, filasPorAnio, aniosDisponibles, retiroAprobado, liquidacionesPorAnio, aniosQueFaltan,
} from "./depuracion-trabajadores-calculo";

// Reloj fijo: «sin retiro = sigue vinculado» cuenta los años hasta el año actual, y los tests no deben depender de la fecha real.
beforeAll(() => { jest.useFakeTimers({ now: new Date("2026-12-09T12:00:00"), doNotFake: ["nextTick", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "queueMicrotask", "performance", "hrtime"] }); });
afterAll(() => { jest.useRealTimers(); });

const filaP = (o = {}) => ({ "Cédula": "12345678", Nombre: "PERSONA UNO", Empresa: "INDUTEX", "Código original": "INDUTEX", "Primer año": 2022, "Último año": 2023, Ingreso: 44704, Retiro: "", Estado: "", "Forma de pago (Contabilidad)": "DESTAJO", ...o });
const base = () => armarPersonas(
  periodosDesdeFilas([filaP(), filaP({ Empresa: "YANKO NF", "Primer año": 2024, "Último año": 2026, Ingreso: "09/01/2024" })]),
  revisarDesdeFilas([{ "Cédula": "12345678", Nombre: "PERSONA UNO", "Año": 2023, Empresa: "INDUTEX", "Qué revisar": "Dejó de aparecer después de 2023", Fuente: "x" }]),
)["12345678"];

test("empresas y cédulas se normalizan", () => {
  expect(normEmpresa("Industrias Yanko BC SAS")).toBe("YANKO");
  expect(normEmpresa("YANKO NF")).toBe("YANKO");
  expect(normEmpresa("indutex")).toBe("INDUTEX");
  expect(normEmpresa("")).toBe("");
  expect(normCedula(" 1.090.478.794 ")).toBe("1090478794");
  expect(normCedula(88260792.0)).toBe("88260792");
  expect(idPersona("a/b")).toBe("A_B");
});

test("fechas: serial de Excel, dd/mm/aaaa y aaaa-mm-dd; las inválidas quedan vacías", () => {
  expect(aISO(44704)).toBe("2022-05-23");
  expect(aISO("09/01/2024")).toBe("2024-01-09");
  expect(aISO("2024-01-09")).toBe("2024-01-09");
  expect(aISO("31/02/2024")).toBe("");
  expect(aISO("")).toBe("");
  expect(aISO("hola")).toBe("");
  expect(aISO(new Date(2026, 11, 4))).toBe("2026-12-04");
  expect(fmtFecha("2024-01-09")).toBe("09/01/2024");
  expect(fmtFecha("")).toBe("—");
});

test("lee la hoja Períodos y descarta filas sin cédula, empresa o primer año", () => {
  const ps = periodosDesdeFilas([filaP(), filaP({ "Cédula": "" }), filaP({ "Primer año": "" }), filaP({ Empresa: "" })]);
  expect(ps).toHaveLength(1);
  expect(ps[0]).toMatchObject({ cedula: "12345678", empresa: "INDUTEX", primerAnio: 2022, ultimoAnio: 2023, ingreso: "2022-05-23", retiro: "", clave: "INDUTEX|2022" });
});

test("arma la persona con sus períodos y avisos", () => {
  const p = base();
  expect(p.periodos.map((x) => x.clave)).toEqual(["INDUTEX|2022", "YANKO|2024"]);
  expect(p.revisar).toHaveLength(1);
  expect(p.revisar[0].estado).toBe("Pendiente");
});

test("primera carga: crea la persona; repetir la misma carga no cambia nada", () => {
  const nueva = base();
  const r1 = fusionarPersona(null, nueva);
  expect(r1.cambio).toBe(true);
  expect(r1.nuevos).toBe(2);
  expect(r1.doc.anioMin).toBe(2022);
  expect(r1.doc.anioMax).toBe(2026);
  expect(r1.doc.periodos[0].revision.estado).toBe("Pendiente");
  const r2 = fusionarPersona(r1.doc, base());
  expect(r2.cambio).toBe(false);
  expect(planCarga({ "12345678": r1.doc }, { "12345678": base() }).escribir).toHaveLength(0);
});

test("recargar la base NUNCA pisa lo que ya confirmó o corrigió la persona que depura", () => {
  const r1 = fusionarPersona(null, base());
  const corr = aplicarRevision(r1.doc, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-24", retiroOk: "2024-01-08", evidencia: "Contrato", nota: "" }, "Xiomara", "2026-12-05");
  expect(corr.ok).toBe(true);
  const nuevaBase = armarPersonas(periodosDesdeFilas([filaP({ Ingreso: "01/01/2000", Area: "X", "Área": "CORTE" })]), [])["12345678"];
  const r2 = fusionarPersona(corr.doc, nuevaBase);
  const p = r2.doc.periodos.find((x) => x.clave === "INDUTEX|2022");
  expect(r2.actualizados).toBe(1);
  expect(p.ingreso).toBe("2000-01-01"); // la base sí se actualiza
  expect(p.area).toBe("CORTE");
  expect(p.revision).toMatchObject({ estado: "Corregido", ingresoOk: "2022-05-24", retiroOk: "2024-01-08", por: "Xiomara" }); // la revisión intacta
  expect(r2.doc.periodos.find((x) => x.clave === "YANKO|2024")).toBeTruthy(); // lo que no vino en la carga no se borra
  expect(r2.doc.revisar).toHaveLength(1);
});

test("un aviso ya resuelto sigue resuelto al recargar", () => {
  const r1 = fusionarPersona(null, base());
  const id = r1.doc.revisar[0].id;
  const doc = resolverAviso(r1.doc, id, "Era renovación");
  const r2 = fusionarPersona(doc, base());
  expect(r2.doc.revisar[0]).toMatchObject({ estado: "Resuelto", nota: "Era renovación" });
});

test("fechas vigentes: manda lo confirmado/corregido; si no, la base", () => {
  const doc = fusionarPersona(null, base()).doc;
  expect(fechasVigentes(doc.periodos[0])).toEqual({ ingreso: "2022-05-23", retiro: "" });
  const c = aplicarRevision(doc, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-06-01", retiroOk: "2023-12-31" }, "X", "2026-12-05").doc;
  expect(fechasVigentes(c.periodos[0])).toEqual({ ingreso: "2022-06-01", retiro: "2023-12-31" });
  const nc = aplicarRevision(doc, "INDUTEX|2022", { estado: "No se pudo confirmar", nota: "No hay contrato" }, "X", "2026-12-05").doc;
  expect(fechasVigentes(nc.periodos[0])).toEqual({ ingreso: "2022-05-23", retiro: "" });
});

test("validaciones al guardar una revisión", () => {
  const doc = fusionarPersona(null, base()).doc;
  expect(aplicarRevision(doc, "NO|1", { estado: "Confirmado" }, "X", "").ok).toBe(false);
  expect(aplicarRevision(doc, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", retiroOk: "2022-01-01" }, "X", "").error).toMatch(/anterior/);
  expect(aplicarRevision(doc, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "xx" }, "X", "").error).toMatch(/ingreso/);
  expect(aplicarRevision(doc, "INDUTEX|2022", { estado: "No se pudo confirmar" }, "X", "").error).toMatch(/nota/);
  expect(aplicarRevision(doc, "INDUTEX|2022", { estado: "Pendiente" }, "X", "").ok).toBe(false);
});

test("confirmar persona: da por buenos los pendientes, resuelve avisos y pide ingreso si falta", () => {
  const doc = fusionarPersona(null, base()).doc;
  expect(estadoPersona(doc)).toBe("por_revisar");
  const r = confirmarPersona(doc, "Xiomara", "2026-12-05");
  expect(r.ok).toBe(true);
  expect(r.doc.periodos.every((p) => p.revision.estado === "Confirmado")).toBe(true);
  expect(r.doc.periodos[0].revision).toMatchObject({ ingresoOk: "2022-05-23", por: "Xiomara" });
  expect(estadoPersona(r.doc)).toBe("confirmado");
  const sin = armarPersonas(periodosDesdeFilas([filaP({ Ingreso: "" })]), [])["12345678"];
  const d2 = fusionarPersona(null, sin).doc;
  const r2 = confirmarPersona(d2, "X", "");
  expect(r2.ok).toBe(false);
  expect(r2.error).toMatch(/Indutex 2022/);
});

test("estado de la persona", () => {
  const sinAvisos = fusionarPersona(null, armarPersonas(periodosDesdeFilas([filaP()]), [])["12345678"]).doc;
  expect(estadoPersona(sinAvisos)).toBe("pendiente");
  expect(estadoPersona({ periodos: [], revisar: [] })).toBe("pendiente");
  const nc = aplicarRevision(sinAvisos, "INDUTEX|2022", { estado: "No se pudo confirmar", nota: "n" }, "X", "").doc;
  expect(estadoPersona(nc)).toBe("no_confirmado");
});

test("ATLAS: quién estuvo en 2026 y creación de los que faltan en la base", () => {
  const trab = [
    { cedula: "1", nombre: "ACTIVA", empleador: "YANKO", fechaIngreso: "2022-03-01", area: "CORTE", zona: "CORTADOR", tipoNomina: "Fiscal" },
    { cedula: "2", nombre: "RETIRADA 2026", empleador: "INDUTEX", fechaIngreso: "2025-01-10", fechaRetiro: "2026-03-15" },
    { cedula: "3", nombre: "RETIRADA 2025", empleador: "YANKO", fechaIngreso: "2024-01-10", fechaRetiro: "2025-03-15" },
    { cedula: "4", nombre: "INACTIVA SIN FECHA", activo: false, empleador: "YANKO" },
    { nombre: "SIN CEDULA" },
  ];
  expect(trabajadoresDelAnio(trab, 2026).map((t) => t.nombre)).toEqual(["ACTIVA", "RETIRADA 2026"]);
  const nuevas = personasNuevasDesdeAtlas(trab, 2026, { "1": {} });
  expect(Object.keys(nuevas)).toEqual(["2"]);
  expect(nuevas["2"].periodos[0]).toMatchObject({ empresa: "INDUTEX", primerAnio: 2025, ultimoAnio: 2026, ingreso: "2025-01-10", retiro: "2026-03-15", clave: "INDUTEX|2025" });
  const d = fusionarPersona(null, nuevas["2"]).doc;
  expect(d.periodos[0].fuentes).toMatch(/ATLAS/);
});

test("filtros, línea de tiempo, traslados y años", () => {
  const a = fusionarPersona(null, base()).doc;
  const b = fusionarPersona(null, armarPersonas(periodosDesdeFilas([filaP({ "Cédula": "999", Nombre: "OTRA PERSONA", Empresa: "YANKO", "Primer año": 2025, "Último año": 2026 })]), [])["999"]).doc;
  const c = confirmarPersona(b, "X", "").doc;
  expect(filtrarPersonas([a, b, c]).map((d) => d.nombre)).toEqual(["PERSONA UNO", "OTRA PERSONA", "OTRA PERSONA"]);
  expect(filtrarPersonas([a, b], { texto: "otra" })).toHaveLength(1);
  expect(filtrarPersonas([a, b], { texto: "1234" })).toHaveLength(1);
  expect(filtrarPersonas([a, b], { anio: "2022" }).map((d) => d.cedula)).toEqual(["12345678"]);
  expect(filtrarPersonas([a, b], { empresa: "YANKO" })).toHaveLength(2);
  expect(filtrarPersonas([a, c], { estado: "confirmado" }).map((d) => d.cedula)).toEqual(["999"]);
  expect(filtrarPersonas([c, a]).map((d) => d.cedula)).toEqual(["12345678", "999"]); // por revisar primero, confirmados al final
  // sin retiro = contrato indefinido: Indutex sigue contando hasta el año actual (2026) aunque la base no lo mostró en los archivos
  expect(lineaDeTiempo(a).map((x) => `${x.anio}:${x.empresas.join("+")}`)).toEqual(["2022:INDUTEX", "2023:INDUTEX", "2024:INDUTEX+YANKO", "2025:INDUTEX+YANKO", "2026:INDUTEX+YANKO"]);
  expect(traslados(a)).toEqual([{ de: "INDUTEX", a: "YANKO", anio: 2024 }]);
  expect(aniosDisponibles([a, b])).toEqual([2026, 2025, 2024, 2023, 2022]);
});

test("filas para el Excel usan las fechas vigentes", () => {
  const doc = aplicarRevision(fusionarPersona(null, base()).doc, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-06-01", retiroOk: "2024-01-08", evidencia: "Contrato", nota: "" }, "Xiomara", "2026-12-05").doc;
  const h = filasHistorial([doc]);
  expect(h).toHaveLength(2);
  expect(h[0]).toMatchObject({ empresa: "Indutex", ingreso: "2022-06-01", retiro: "2024-01-08", estado: "Corregido", evidencia: "Contrato", por: "Xiomara" });
  expect(h[1]).toMatchObject({ empresa: "Industrias Yanko", estado: "Pendiente" });
  const y = filasPorAnio([doc]);
  expect(y).toHaveLength(3 + 3); // el retiro corregido (2024) lleva el último año de Indutex a 2024; la base decía 2023
  expect(y[0]).toMatchObject({ anio: 2022, empresa: "Indutex" });
  expect(h[0]).toMatchObject({ aniosBase: "2022–2023", primerAnio: 2022, ultimoAnio: 2024 });
});

import { validarSoporte, nombreSeguro, rutaSoporte, escalaImagen, soportesDePeriodo, fmtTamano } from "./depuracion-trabajadores-calculo";
import { aniosExtendidos, aniosCorregidos, etiquetaPeriodo, siguientePeriodoPendiente, rangosDeAnios } from "./depuracion-trabajadores-calculo";
test("validarSoporte: acepta foto y PDF, rechaza lo demás y lo pesado", () => {
  expect(validarSoporte({ name: "a.jpg", type: "image/jpeg", size: 3e6 }).ok).toBe(true);
  expect(validarSoporte({ name: "a.pdf", type: "application/pdf", size: 5e6 }).ok).toBe(true);
  expect(validarSoporte({ name: "a.pdf", type: "application/pdf", size: 11e6 }).ok).toBe(false);
  expect(validarSoporte({ name: "a.xlsx", type: "application/vnd.ms-excel", size: 1e5 }).ok).toBe(false);
  expect(validarSoporte({ name: "a.png", type: "image/png", size: 30e6 }).ok).toBe(false);
  expect(validarSoporte({ name: "a.png", type: "image/png", size: 0 }).ok).toBe(false);
});
test("nombreSeguro y rutaSoporte", () => {
  expect(nombreSeguro("Liquidación Ñandú 2023 (1).pdf")).toBe("Liquidacion_Nandu_2023_1_.pdf");
  expect(rutaSoporte("60.399.834", "liq 2023.pdf", 123)).toBe("depuracion_soportes/60399834/123_liq_2023.pdf");
});
test("escalaImagen reduce el lado mayor y no agranda", () => {
  expect(escalaImagen(4000, 3000, 1800)).toEqual({ w: 1800, h: 1350 });
  expect(escalaImagen(1000, 800, 1800)).toEqual({ w: 1000, h: 800 });
});
test("soportesDePeriodo filtra por persona y período, nuevos primero", () => {
  const s = [
    { id: "1", personaId: "A", periodoClave: "INDUTEX|2022", subidoEn: "2026-12-01" },
    { id: "2", personaId: "A", periodoClave: "INDUTEX|2022", subidoEn: "2026-12-03" },
    { id: "3", personaId: "A", periodoClave: "YANKO|2024", subidoEn: "2026-12-02" },
    { id: "4", personaId: "B", periodoClave: "INDUTEX|2022", subidoEn: "2026-12-02" },
  ];
  expect(soportesDePeriodo(s, "A", "INDUTEX|2022").map((x) => x.id)).toEqual(["2", "1"]);
  expect(fmtTamano(2048)).toBe("2 KB");
  expect(fmtTamano(3.5 * 1048576)).toBe("3.5 MB");
});

// ---- Tipo de nómina, períodos a mano y aprobación (2026-12-07) ----
import {
  TIPOS_NOMINA, tipoNominaDesdeTexto, tipoVigente, origenPeriodo, crucesPeriodo, agregarPeriodo, separarPeriodo, quitarPeriodo,
  motivosSinAprobar, aprobarPersona, reabrirPersona, estaBloqueada, filasPorTipo, TIPO_SIN_DEFINIR,
} from "./depuracion-trabajadores-calculo";

const confirmada = () => confirmarPersona(fusionarPersona(null, base()).doc, "Xiomara", "2026-12-05T10:00:00Z").doc;

test("tipo de nómina: se interpreta la forma de pago y la corrección manda", () => {
  expect(TIPOS_NOMINA).toEqual(["Fiscal", "Fiscal Destajo", "Destajo", "Prestación de Servicios"]);
  expect(tipoNominaDesdeTexto("DESTAJO")).toBe("Destajo");
  expect(tipoNominaDesdeTexto("Fiscal Destajo")).toBe("Fiscal Destajo");
  expect(tipoNominaDesdeTexto("FISCAL-DESTAJO")).toBe("Fiscal Destajo");
  expect(tipoNominaDesdeTexto("nómina fiscal")).toBe("Fiscal");
  expect(tipoNominaDesdeTexto("Prestación de servicios")).toBe("Prestación de Servicios");
  expect(tipoNominaDesdeTexto("")).toBe("");
  expect(tipoNominaDesdeTexto("otra cosa")).toBe("");
  expect(tipoVigente({ formaPago: "DESTAJO" })).toBe("Destajo");
  expect(tipoVigente({ formaPago: "DESTAJO", tipoNominaOk: "Fiscal" })).toBe("Fiscal");
  expect(tipoVigente({ formaPago: "", tipoNominaOk: "inventado" })).toBe("");
  const doc = fusionarPersona(null, base()).doc;
  expect(tipoVigente(doc.periodos[0])).toBe("Destajo"); // la base trae DESTAJO
});

test("aplicarRevision guarda el tipo de nómina corregido y la recarga de la base no lo pisa", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  const r = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Confirmado", ingresoOk: "2022-05-23", retiroOk: "", evidencia: "", nota: "", tipoNomina: "Fiscal" }, "Xiomara", "2026-12-07T10:00:00Z");
  expect(r.ok).toBe(true);
  expect(tipoVigente(r.doc.periodos[0])).toBe("Fiscal");
  expect(aplicarRevision(doc0, "INDUTEX|2022", { estado: "Confirmado", tipoNomina: "Inventado" }, "X", "t").ok).toBe(false);
  const rec = fusionarPersona(r.doc, base());
  expect(tipoVigente(rec.doc.periodos[0])).toBe("Fiscal");
  expect(rec.cambio).toBe(false);
});

test("agregar período a mano: queda corregido, con clave propia y avisa si se cruza", () => {
  const doc = confirmada();
  const r = agregarPeriodo(doc, { empresa: "YANKO", tipoNomina: "Fiscal Destajo", ingreso: "2024-02-02", retiro: "2024-06-15", area: "Costura", cargo: "Operaria", evidencia: "Liquidación", nota: "Trabajó 4 meses" }, "Xiomara", "2026-12-07T10:00:00Z");
  expect(r.ok).toBe(true);
  expect(r.clave).toBe("YANKO|2024|m1");
  const nuevo = r.doc.periodos.find((p) => p.clave === r.clave);
  expect(nuevo).toMatchObject({ empresa: "YANKO", primerAnio: 2024, ultimoAnio: 2024, ingreso: "2024-02-02", retiro: "2024-06-15", origen: "Manual", creado: true, tipoNominaOk: "Fiscal Destajo" });
  expect(nuevo.revision).toMatchObject({ estado: "Corregido", ingresoOk: "2024-02-02", retiroOk: "2024-06-15", por: "Xiomara" });
  expect(origenPeriodo(nuevo)).toBe("Agregado a mano");
  expect(r.avisos.length).toBeGreaterThan(0); // se cruza con YANKO 2024 que sigue abierto
  expect(r.doc.periodos).toHaveLength(3);
  // misma empresa y mismo año otra vez: clave distinta
  const r2 = agregarPeriodo(r.doc, { empresa: "YANKO", tipoNomina: "Destajo", ingreso: "2024-08-01", retiro: "2024-09-01", nota: "otro" }, "X", "2026-12-07T10:00:00Z");
  expect(r2.clave).toBe("YANKO|2024|m2");
  // sin retiro: llega hasta el año actual
  const r3 = agregarPeriodo(doc, { empresa: "INDUTEX", tipoNomina: "Fiscal", ingreso: "2025-03-01", nota: "n" }, "X", "2026-12-07T10:00:00Z");
  expect(r3.doc.periodos.find((p) => p.clave === r3.clave).ultimoAnio).toBe(2026);
});

test("agregar período: validaciones", () => {
  const doc = confirmada();
  const ok = { empresa: "YANKO", tipoNomina: "Fiscal", ingreso: "2024-02-02", nota: "n" };
  expect(agregarPeriodo(doc, { ...ok, empresa: "" }, "X", "t").ok).toBe(false);
  expect(agregarPeriodo(doc, { ...ok, tipoNomina: "" }, "X", "t").error).toMatch(/tipo de nómina/);
  expect(agregarPeriodo(doc, { ...ok, ingreso: "" }, "X", "t").error).toMatch(/ingreso/);
  expect(agregarPeriodo(doc, { ...ok, retiro: "2024-01-01" }, "X", "t").error).toMatch(/anterior/);
  expect(agregarPeriodo(doc, { ...ok, retiro: "31/02/2024" }, "X", "t").ok).toBe(false);
  expect(agregarPeriodo(doc, { ...ok, nota: "" }, "X", "t").error).toMatch(/nota/);
});

test("cruces: solo avisa cuando las fechas se montan", () => {
  const doc = aplicarRevision(confirmada(), "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", retiroOk: "2023-11-30" }, "X", "t").doc;
  expect(crucesPeriodo(doc, "2023-01-01", "2023-02-01").map((p) => p.clave)).toEqual(["INDUTEX|2022"]);
  expect(crucesPeriodo(doc, "2023-11-30", "2023-12-15")).toEqual([]); // empieza el día del retiro: no se monta
  expect(crucesPeriodo(doc, "2023-12-01", "2023-12-15")).toEqual([]);
  expect(crucesPeriodo(doc, "", "")).toEqual([]);
});

test("separar período: dos períodos, el primero conserva la clave y la recarga no los pisa", () => {
  const doc = confirmada();
  const r = separarPeriodo(doc, "INDUTEX|2022", { retiroPrimero: "2023-11-30", ingresoSegundo: "2024-01-08", nota: "La base juntó dos ingresos" }, "Xiomara", "2026-12-07T10:00:00Z");
  expect(r.ok).toBe(true);
  const primero = r.doc.periodos.find((p) => p.clave === "INDUTEX|2022");
  const segundo = r.doc.periodos.find((p) => p.clave === r.clave);
  expect(r.clave).toBe("INDUTEX|2024|m1");
  expect(primero).toMatchObject({ retiro: "2023-11-30", ultimoAnio: 2023, origen: "Separado", tipoNominaOk: "Destajo" });
  expect(fechasVigentes(primero)).toEqual({ ingreso: "2022-05-23", retiro: "2023-11-30" });
  expect(segundo).toMatchObject({ empresa: "INDUTEX", primerAnio: 2024, ingreso: "2024-01-08", creado: true, origen: "Separado", tipoNominaOk: "Destajo" });
  expect(fechasVigentes(segundo)).toEqual({ ingreso: "2024-01-08", retiro: "" });
  expect(segundo.ultimoAnio).toBe(2024); // el original terminaba en 2023: nunca antes de su primer año
  // recargar la base: no toca lo separado ni crea períodos nuevos
  const rec = fusionarPersona(r.doc, base());
  expect(rec.cambio).toBe(false);
  expect(rec.doc.periodos.find((p) => p.clave === "INDUTEX|2022")).toMatchObject({ retiro: "2023-11-30", ultimoAnio: 2023 });
  expect(rec.doc.periodos).toHaveLength(3);
});

test("separar período: validaciones", () => {
  const doc = confirmada();
  const d = { retiroPrimero: "2023-11-30", ingresoSegundo: "2024-01-08", nota: "n" };
  expect(separarPeriodo(doc, "NO|0", d, "X", "t").ok).toBe(false);
  expect(separarPeriodo(doc, "INDUTEX|2022", { ...d, retiroPrimero: "" }, "X", "t").ok).toBe(false);
  expect(separarPeriodo(doc, "INDUTEX|2022", { ...d, retiroPrimero: "2022-05-23" }, "X", "t").error).toMatch(/posterior/);
  expect(separarPeriodo(doc, "INDUTEX|2022", { ...d, ingresoSegundo: "2023-10-01" }, "X", "t").error).toMatch(/anterior al retiro/);
  expect(separarPeriodo(doc, "INDUTEX|2022", { ...d, nota: "" }, "X", "t").error).toMatch(/nota/);
  const conRetiro = aplicarRevision(doc, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", retiroOk: "2024-03-01" }, "X", "t").doc;
  expect(separarPeriodo(conRetiro, "INDUTEX|2022", { ...d, ingresoSegundo: "2024-04-01" }, "X", "t").error).toMatch(/posterior al retiro/);
  const ok = separarPeriodo(conRetiro, "INDUTEX|2022", d, "X", "t");
  expect(ok.doc.periodos.find((p) => p.clave === ok.clave).retiro).toBe("2024-03-01"); // el segundo hereda el retiro original
});

test("quitar período: solo los creados a mano", () => {
  const doc = confirmada();
  expect(quitarPeriodo(doc, "INDUTEX|2022").ok).toBe(false);
  const a = agregarPeriodo(doc, { empresa: "YANKO", tipoNomina: "Fiscal", ingreso: "2020-01-01", retiro: "2020-02-01", nota: "n" }, "X", "2026-12-07T00:00:00Z");
  const q = quitarPeriodo(a.doc, a.clave);
  expect(q.ok).toBe(true);
  expect(q.doc.periodos).toHaveLength(2);
  const s = separarPeriodo(doc, "INDUTEX|2022", { retiroPrimero: "2023-11-30", ingresoSegundo: "2024-01-08", nota: "n" }, "X", "t");
  expect(quitarPeriodo(s.doc, s.clave).ok).toBe(true);
  expect(quitarPeriodo(s.doc, "INDUTEX|2022").ok).toBe(false);
});

test("aprobar: exige períodos confirmados, sin avisos y con tipo de nómina; bloquea y se reabre con nota", () => {
  const sin = fusionarPersona(null, base()).doc; // pendiente + 1 aviso
  const ms = motivosSinAprobar(sin);
  expect(ms.some((m) => /aviso/.test(m))).toBe(true);
  expect(ms.some((m) => /pendiente de confirmar/.test(m))).toBe(true);
  expect(aprobarPersona(sin, "X", "t").ok).toBe(false);
  let doc = confirmada(); // confirmar persona resuelve avisos; Yanko NF trae DESTAJO
  expect(motivosSinAprobar(doc)).toEqual(["Queda 1 aviso de fechas por revisar: márcalo «Es correcto» (con nota) o corrige las fechas."]); // Indutex sin retiro y empezó Yanko
  doc = marcarTodo(doc);
  expect(motivosSinAprobar(doc)).toEqual([]);
  // un período sin tipo bloquea
  const sinTipo = { ...doc, periodos: doc.periodos.map((p, i) => (i === 0 ? { ...p, formaPago: "", tipoNominaOk: "" } : p)) };
  expect(motivosSinAprobar(sinTipo).join(" ")).toMatch(/no tiene tipo de nómina/);
  // «No se pudo confirmar» bloquea
  const nc = aplicarRevision(doc, "INDUTEX|2022", { estado: "No se pudo confirmar", nota: "sin papeles" }, "X", "t").doc;
  expect(motivosSinAprobar(nc).join(" ")).toMatch(/No se pudo confirmar/);

  const ap = aprobarPersona(doc, "Xiomara", "2026-12-07T10:00:00Z");
  expect(ap.ok).toBe(true);
  doc = ap.doc;
  expect(estaBloqueada(doc)).toBe(true);
  expect(estadoPersona(doc)).toBe("aprobado");
  expect(doc.aprobacion).toEqual({ por: "Xiomara", cuando: "2026-12-07T10:00:00Z" });
  // bloqueada: nada se edita
  expect(aplicarRevision(doc, "INDUTEX|2022", { estado: "Confirmado" }, "X", "t").ok).toBe(false);
  expect(confirmarPersona(doc, "X", "t").ok).toBe(false);
  expect(agregarPeriodo(doc, { empresa: "YANKO", tipoNomina: "Fiscal", ingreso: "2020-01-01", nota: "n" }, "X", "t").ok).toBe(false);
  expect(separarPeriodo(doc, "INDUTEX|2022", { retiroPrimero: "2023-11-30", ingresoSegundo: "2024-01-08", nota: "n" }, "X", "t").ok).toBe(false);
  expect(quitarPeriodo(doc, "INDUTEX|2022").ok).toBe(false);
  expect(aprobarPersona(doc, "X", "t").ok).toBe(false);
  // la recarga de la base no toca al aprobado
  expect(fusionarPersona(doc, base()).cambio).toBe(false);
  expect(planCarga({ "12345678": doc }, { "12345678": base() }).escribir).toHaveLength(0);
  // reabrir: pide nota y vuelve a confirmado
  expect(reabrirPersona(doc, "", "Fredy", "t").ok).toBe(false);
  const re = reabrirPersona(doc, "Falta un soporte", "Fredy", "2026-12-08T10:00:00Z");
  expect(re.ok).toBe(true);
  expect(estadoPersona(re.doc)).toBe("confirmado");
  expect(re.doc.historialAprobacion.map((h) => h.accion)).toEqual(["Aprobado", "Reabierto"]);
  expect(reabrirPersona(re.doc, "x", "F", "t").ok).toBe(false);
  // el historial sobrevive a una recarga de la base
  expect(fusionarPersona({ ...re.doc, periodos: re.doc.periodos.slice(0, 1) }, base()).doc.historialAprobacion).toHaveLength(2);
});

test("lista: filtro por tipo («alguna vez»), línea de tiempo con número de períodos y filas del Excel", () => {
  const doc = fusionarPersona(null, base()).doc; // Indutex DESTAJO + Yanko DESTAJO
  const otro = { ...doc, cedula: "555", nombre: "OTRA", periodos: [{ ...doc.periodos[0], clave: "YANKO|2024", empresa: "YANKO", formaPago: "FISCAL" }, { ...doc.periodos[1], formaPago: "", clave: "YANKO|2025", primerAnio: 2025, ultimoAnio: 2025 }] };
  expect(filtrarPersonas([doc, otro], { tipo: "Destajo" }).map((d) => d.cedula)).toEqual(["12345678"]);
  expect(filtrarPersonas([doc, otro], { tipo: "Fiscal" }).map((d) => d.cedula)).toEqual(["555"]);
  expect(filtrarPersonas([doc, otro], { tipo: TIPO_SIN_DEFINIR }).map((d) => d.cedula)).toEqual(["555"]);
  const a = agregarPeriodo(confirmada(), { empresa: "YANKO", tipoNomina: "Fiscal", ingreso: "2024-02-02", retiro: "2024-06-15", nota: "n" }, "X", "2026-12-07T00:00:00Z").doc;
  const t2024 = lineaDeTiempo(a).find((x) => x.anio === 2024);
  expect(t2024.periodos).toBe(3); // Indutex (sin retiro, sigue vinculado) + Yanko de la base + el agregado a mano
  const h = filasHistorial([a]);
  expect(h.map((x) => x.origen).sort()).toEqual(["Agregado a mano", "Base", "Base"]);
  expect(h[0]).toMatchObject({ tipoNomina: "Destajo", aprobado: "" });
  const apr = aprobarPersona(marcarTodo(a), "Xiomara", "2026-12-07T10:00:00Z").doc;
  expect(filasHistorial([apr])[0]).toMatchObject({ aprobado: "Aprobado", aprobadoPor: "Xiomara" });
  const pt = filasPorTipo([a]);
  expect(pt.map((x) => x.tipo)).toEqual(["Fiscal", "Destajo", "Destajo"]);
  expect(filasPorTipo([{ ...a, periodos: [{ ...a.periodos[0], formaPago: "", tipoNominaOk: "" }] }])[0].tipo).toBe("Sin definir");
});

// ---- Cargo y área por período (2026-12-07) ----
import { inconsistenciasPersona, marcarFechaCorrecta } from "./depuracion-trabajadores-calculo";
// Marca «Es correcto» todos los avisos «por revisar» (para probar la aprobación sin tocar las fechas).
const marcarTodo = (d) => inconsistenciasPersona(d, { hoy: "2026-12-09" }).filter((i) => i.marcable).reduce((acc, i) => marcarFechaCorrecta(acc, i.id, "ok", "X", "t", "2026-12-09").doc, d);
import { cargoVigente, areaVigente } from "./depuracion-trabajadores-calculo";

test("cargo y área: la corrección manda, se guarda con la revisión y la recarga no la pisa", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  const p0 = doc0.periodos[0];
  expect(cargoVigente({ cargo: "CORTADOR" })).toBe("CORTADOR");
  expect(cargoVigente({ cargo: "CORTADOR", cargoOk: "Líder" })).toBe("Líder");
  expect(cargoVigente({ cargo: "CORTADOR", cargoOk: "" })).toBe(""); // dejarlo vacío a propósito también vale
  expect(areaVigente({})).toBe("");
  expect(cargoVigente(p0)).toBe(p0.cargo || "");
  const r = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Confirmado", ingresoOk: "2022-05-23", cargo: "Operaria de confección", area: "Costura" }, "Xiomara", "2026-12-07T10:00:00Z");
  expect(r.ok).toBe(true);
  expect(cargoVigente(r.doc.periodos[0])).toBe("Operaria de confección");
  expect(areaVigente(r.doc.periodos[0])).toBe("Costura");
  expect(fusionarPersona(r.doc, base()).doc.periodos[0]).toMatchObject({ cargoOk: "Operaria de confección", areaOk: "Costura" });
  // sin datos.cargo no se toca
  const r2 = aplicarRevision(r.doc, "INDUTEX|2022", { estado: "Confirmado" }, "X", "t");
  expect(cargoVigente(r2.doc.periodos[0])).toBe("Operaria de confección");
});

test("separar: el 2.º período puede llevar otro cargo; si no, hereda el vigente", () => {
  const doc = aplicarRevision(fusionarPersona(null, base()).doc, "INDUTEX|2022", { estado: "Confirmado", ingresoOk: "2022-05-23", cargo: "Operaria", area: "Costura" }, "X", "t").doc;
  const d = { retiroPrimero: "2023-11-30", ingresoSegundo: "2024-01-08", nota: "n" };
  const hereda = separarPeriodo(doc, "INDUTEX|2022", d, "X", "t");
  expect(cargoVigente(hereda.doc.periodos.find((p) => p.clave === hereda.clave))).toBe("Operaria");
  const otro = separarPeriodo(doc, "INDUTEX|2022", { ...d, cargoSegundo: "Patinadora", areaSegundo: "Acabados" }, "X", "t");
  const seg = otro.doc.periodos.find((p) => p.clave === otro.clave);
  expect(cargoVigente(seg)).toBe("Patinadora");
  expect(areaVigente(seg)).toBe("Acabados");
  expect(cargoVigente(otro.doc.periodos.find((p) => p.clave === "INDUTEX|2022"))).toBe("Operaria");
});

test("agregar período con cargo y filas del Excel con cargo y área vigentes", () => {
  const a = agregarPeriodo(confirmada(), { empresa: "YANKO", tipoNomina: "Fiscal", ingreso: "2024-02-02", retiro: "2024-06-15", cargo: "Líder", area: "Calidad", nota: "n" }, "X", "2026-12-07T00:00:00Z");
  const nuevo = a.doc.periodos.find((p) => p.clave === a.clave);
  expect(cargoVigente(nuevo)).toBe("Líder");
  expect(filasHistorial([a.doc]).find((x) => x.origen === "Agregado a mano")).toMatchObject({ cargo: "Líder", area: "Calidad" });
  expect(filasPorTipo([a.doc])[0]).toMatchObject({ tipo: "Fiscal", cargo: "Líder", area: "Calidad" });
});


// ---- Empresa corregible con la base intacta, años vigentes, registro de cambios (2026-12-07) ----
import { empresaVigente, empresaCorregida, aniosVigentes, datoBase, etiquetaBase, tieneCorreccion, periodosConCorreccion, periodosDelAnio, filasCambios } from "./depuracion-trabajadores-calculo";

test("empresa corregida: va en empresaOk, la base no se toca y la recarga no la pisa", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  const r = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", empresa: "YANKO" }, "Xiomara", "2026-12-07T10:00:00Z");
  expect(r.ok).toBe(true);
  const p = r.doc.periodos.find((x) => x.clave === "INDUTEX|2022");
  expect(p.empresa).toBe("INDUTEX"); // base intacta
  expect(p.empresaOk).toBe("YANKO");
  expect(empresaVigente(p)).toBe("YANKO");
  expect(empresaCorregida(p)).toBe(true);
  expect(datoBase(p).empresa).toBe("INDUTEX");
  expect(etiquetaBase(p)).toBe("Indutex 2022–2023");
  const rec = fusionarPersona(r.doc, base()).doc.periodos.find((x) => x.clave === "INDUTEX|2022");
  expect(rec).toMatchObject({ empresa: "INDUTEX", empresaOk: "YANKO" });
  expect(filasHistorial([r.doc])[0]).toMatchObject({ empresa: "Industrias Yanko", empresaBase: "Indutex", empresaCorregida: "Industrias Yanko" });
  expect(lineaDeTiempo(r.doc)[0].empresas).toEqual(["YANKO"]);
  expect(filtrarPersonas([r.doc], { empresa: "INDUTEX" })).toHaveLength(0);
  expect(filtrarPersonas([r.doc], { empresa: "YANKO" })).toHaveLength(1);
});

test("empresa: valida, y «volver a la base» borra solo la corrección", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  expect(aplicarRevision(doc0, "INDUTEX|2022", { estado: "Confirmado", ingresoOk: "2022-05-23", empresa: "OTRA" }, "X", "t").error).toMatch(/empresa/);
  const a = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", empresa: "Industrias Yanko" }, "X", "t1").doc;
  expect(a.periodos[0].empresaOk).toBe("YANKO");
  const b = aplicarRevision(a, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", empresa: "" }, "X", "t2");
  expect(b.doc.periodos[0].empresaOk).toBe("");
  expect(empresaVigente(b.doc.periodos[0])).toBe("INDUTEX");
  const log = b.doc.periodos[0].historialCambios;
  expect(log.map((c) => `${c.campo}:${c.antes}→${c.despues}`)).toEqual(["Empresa:Indutex (base)→Industrias Yanko", "Empresa:Industrias Yanko→Indutex"]);
  expect(log[1].marca).toBe("volvió a la base");
  // corregir a la misma empresa de la base equivale a no corregir
  expect(aplicarRevision(doc0, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", empresa: "INDUTEX" }, "X", "t").doc.periodos[0].empresaOk).toBe("");
});

test("volver a la base en cargo y área con null", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  const a = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Confirmado", ingresoOk: "2022-05-23", cargo: "Operaria", area: "Costura" }, "X", "t").doc;
  expect(cargoVigente(a.periodos[0])).toBe("Operaria");
  const b = aplicarRevision(a, "INDUTEX|2022", { estado: "Confirmado", ingresoOk: "2022-05-23", cargo: null, area: null }, "X", "t2").doc;
  expect(cargoVigente(b.periodos[0])).toBe(b.periodos[0].cargo || "");
  expect(areaVigente(b.periodos[0])).toBe(b.periodos[0].area || "");
  expect(b.periodos[0].historialCambios.some((c) => c.campo === "Cargo" && c.marca === "volvió a la base")).toBe(true);
});

test("años vigentes: salen de las fechas corregidas; sin corrección, los de la base", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  expect(aniosVigentes(doc0.periodos[0])).toEqual({ primero: 2022, ultimo: 2026 }); // la base decía 2022–2023, pero sin retiro sigue vinculado hasta el año actual
  const c = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2021-03-15" }, "X", "t").doc;
  expect(aniosVigentes(c.periodos[0])).toEqual({ primero: 2021, ultimo: 2026 }); // sin retiro, sigue contando hasta el año actual
  expect(c.periodos[0].primerAnio).toBe(2022); // base intacta
  expect(c.anioMin).toBe(2021);
  expect(aniosDisponibles([c]).includes(2021)).toBe(true);
  expect(periodosDelAnio(c, 2021).map((p) => p.clave)).toEqual(["INDUTEX|2022"]);
  expect(periodosDelAnio(c, 2024).map((p) => p.clave)).toEqual(["INDUTEX|2022", "YANKO|2024"]); // Indutex sigue sin retiro
  expect(tieneCorreccion(c.periodos[0])).toBe(true);
  expect(tieneCorreccion(c.periodos[1])).toBe(false);
  expect(periodosConCorreccion(c)).toBe(1);
  // confirmar con la misma fecha de la base no mueve los años
  const k = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Confirmado", ingresoOk: doc0.periodos[0].ingreso }, "X", "t").doc;
  expect(aniosVigentes(k.periodos[0])).toEqual({ primero: 2022, ultimo: 2026 });
});

test("sin retiro = contrato indefinido: cuenta año tras año hasta el año actual; con retiro termina ese año; no es una «corrección»", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  const p0 = doc0.periodos[0]; // Indutex 2022–2023 en la base, sin retiro
  expect(aniosExtendidos(p0)).toEqual({ desde: 2024, hasta: 2026 });
  expect(tieneCorreccion(p0)).toBe(false); // extender no es una corrección de Xiomara
  expect(aniosCorregidos(p0)).toBe(false);
  expect(etiquetaPeriodo(p0)).toBe("Indutex 2022–2026");
  // la línea de tiempo marca los años que se cuentan solo porque no tiene retiro
  const lt = lineaDeTiempo(doc0);
  expect(lt.filter((x) => x.continua).map((x) => x.anio)).toEqual([2024, 2025, 2026]);
  expect(lt.find((x) => x.anio === 2023).continua).toBe(false);
  // el filtro «Año» y las filas por año lo incluyen
  expect(filtrarPersonas([doc0], { anio: "2026" })).toHaveLength(1);
  expect(filasPorAnio([doc0]).filter((x) => x.empresa === "Indutex").map((x) => x.anio)).toEqual([2022, 2023, 2024, 2025, 2026]);
  // Xiomara escribe el retiro: termina ese año y ya no se extiende
  const r = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Corregido", ingresoOk: p0.ingreso, retiroOk: "2023-06-30" }, "X", "t").doc;
  expect(aniosVigentes(r.periodos[0])).toEqual({ primero: 2022, ultimo: 2023 });
  expect(aniosExtendidos(r.periodos[0])).toBeNull();
  // si borra el retiro (queda sin retiro) vuelve a seguir vinculado
  const v = aplicarRevision(r, "INDUTEX|2022", { estado: "Corregido", ingresoOk: p0.ingreso, retiroOk: "" }, "X", "t").doc;
  expect(aniosVigentes(v.periodos[0]).ultimo).toBe(2026);
  // un período con retiro en la base (y sin corregir) nunca se extiende
  const conRetiro = { ...p0, retiro: "2023-06-30" };
  expect(aniosVigentes(conRetiro)).toEqual({ primero: 2022, ultimo: 2023 });
  // el año siguiente se suma solo
  jest.setSystemTime(new Date("2027-01-15T12:00:00"));
  expect(aniosVigentes(p0)).toEqual({ primero: 2022, ultimo: 2027 });
  jest.setSystemTime(new Date("2026-12-09T12:00:00"));
});

test("caso Carolina: al cerrar con retiro un período que seguía abierto se pierden los años siguientes (el aviso previo los nombra)", () => {
  const d = armarPersonas(periodosDesdeFilas([filaP({ Empresa: "INDUTEX", "Primer año": 2022, "Último año": 2025, Ingreso: "2022-05-23", Retiro: "" })]), [])["12345678"];
  const clave = d.periodos[0].clave;
  const ab = { estado: "Corregido", ingresoOk: "2022-01-04", retiroOk: "", evidencia: "", nota: "", empresa: "INDUTEX", tipoNomina: "Destajo" };
  expect(aniosQueQuedanSinPeriodo(d, clave, ab)).toEqual([]); // abierto: sigue cubriendo todos los años
  expect(aniosQueQuedanSinPeriodo(d, clave, { ...ab, retiroOk: "2022-04-07" })).toEqual([2023, 2024, 2025, 2026]);
});

test("registro de cambios: solo se agrega; guarda antes, después, quién y cuándo", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  const a = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", empresa: "YANKO", tipoNomina: "Fiscal" }, "Xiomara", "2026-12-07T10:42:00Z").doc;
  const log = a.periodos[0].historialCambios;
  expect(log).toEqual(expect.arrayContaining([
    expect.objectContaining({ campo: "Empresa", antes: "Indutex (base)", despues: "Industrias Yanko", por: "Xiomara", cuando: "2026-12-07T10:42:00Z" }),
    expect.objectContaining({ campo: "Tipo de nómina", despues: "Fiscal" }),
  ]));
  // guardar sin cambiar nada no agrega filas
  const b = aplicarRevision(a, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23" }, "Xiomara", "2026-12-07T11:00:00Z").doc;
  expect(b.periodos[0].historialCambios).toHaveLength(log.length);
  expect(filasCambios([b]).length).toBe(log.length);
  expect(filasCambios([b])[0]).toMatchObject({ nombre: "PERSONA UNO", periodo: expect.stringContaining("Industrias Yanko") });
});

test("recargar la base: si cambia un dato original queda anotado y la corrección sigue", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  const a = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", empresa: "YANKO" }, "X", "t").doc;
  const nueva = armarPersonas(periodosDesdeFilas([filaP({ Retiro: "30/11/2023" }), filaP({ Empresa: "YANKO NF", "Primer año": 2024, "Último año": 2026, Ingreso: "09/01/2024" })]), [])["12345678"];
  const r = fusionarPersona(a, nueva, "2027-01-09T09:00:00Z").doc.periodos.find((p) => p.clave === "INDUTEX|2022");
  expect(r.empresaOk).toBe("YANKO");
  expect(r.retiro).toBe("2023-11-30");
  expect(r.historialCambios.find((c) => c.campo === "Retiro (base)")).toMatchObject({ por: "Sistema", antes: "—", despues: "2023-11-30", marca: "cambió en la base", cuando: "2027-01-09T09:00:00Z" });
});

test("aviso de cruce al cambiar empresa o fechas, sin impedir guardar", () => {
  const doc0 = confirmada();
  const r = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", retiroOk: "2024-06-30" }, "X", "t");
  expect(r.ok).toBe(true);
  expect(r.avisos.length).toBe(1);
  expect(r.avisos[0]).toMatch(/Se cruza con/);
  const sinCambio = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Confirmado", nota: "ok" }, "X", "t");
  expect(sinCambio.avisos).toEqual([]);
});

test("separar período: guarda lo que decía la base en baseOriginal y los años siguen a las fechas", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  const original = { ingreso: doc0.periodos[0].ingreso, retiro: doc0.periodos[0].retiro };
  const c = aplicarRevision(doc0, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2021-03-15", empresa: "YANKO" }, "X", "t").doc;
  const r = separarPeriodo(c, "INDUTEX|2022", { retiroPrimero: "2022-12-31", ingresoSegundo: "2023-02-01", nota: "n" }, "X", "t2");
  expect(r.ok).toBe(true);
  const p1 = r.doc.periodos.find((p) => p.clave === "INDUTEX|2022");
  const p2 = r.doc.periodos.find((p) => p.clave === r.clave);
  expect(p1.baseOriginal).toMatchObject({ empresa: "INDUTEX", primerAnio: 2022, ingreso: original.ingreso, retiro: original.retiro });
  expect(etiquetaBase(p1)).toBe("Indutex 2022–2023");
  expect(aniosVigentes(p1)).toEqual({ primero: 2021, ultimo: 2022 });
  expect(empresaVigente(p1)).toBe("YANKO");
  expect(empresaVigente(p2)).toBe("YANKO"); // el 2.º tramo hereda la empresa vigente
  expect(p2.clave.startsWith("YANKO|2023")).toBe(true);
  expect(p1.historialCambios.some((c) => c.campo === "Retiro" && c.marca === "separado en dos períodos")).toBe(true);
  expect(p2.historialCambios[0]).toMatchObject({ campo: "Período" });
});

test("aprobado: la empresa tampoco se puede corregir", () => {
  const ap = aprobarPersona(marcarTodo(aplicarRevision(confirmada(), "INDUTEX|2022", { estado: "Confirmado", ingresoOk: "2022-05-23", tipoNomina: "Destajo" }, "X", "t").doc), "Xiomara", "t");
  expect(ap.ok).toBe(true);
  expect(aplicarRevision(ap.doc, "INDUTEX|2022", { estado: "Corregido", empresa: "YANKO" }, "X", "t").ok).toBe(false);
});


// ---- Período claro: duración, archivos de la base, resumen confirmado y cambio rápido de empresa (2026-12-09) ----
import { duracionTexto, textoArchivos, resumenConfirmado, cambiarEmpresaPeriodo } from "./depuracion-trabajadores-calculo";

test("duración: años, meses y días en español", () => {
  expect(duracionTexto("2023-03-01", "2023-12-15")).toBe("9 meses y 14 días");
  expect(duracionTexto("2022-05-23", "2024-08-23")).toBe("2 años y 3 meses");
  expect(duracionTexto("2022-01-10", "2023-03-11")).toBe("1 año, 2 meses y 1 día");
  expect(duracionTexto("2023-05-31", "2023-06-01")).toBe("1 día");
  expect(duracionTexto("2023-05-10", "2023-05-10")).toBe("1 día");
  expect(duracionTexto("2024-02-01", "2024-03-01")).toBe("1 mes");
  expect(duracionTexto("", "2023-12-15")).toBe("");
  expect(duracionTexto("2023-12-15", "2023-03-01")).toBe("");
});

test("años de los archivos de la base: solo referencia", () => {
  const doc = fusionarPersona(null, base()).doc;
  expect(textoArchivos(doc.periodos[0])).toBe("Contabilidad lo mostró en los archivos de 2022 y 2023");
  expect(textoArchivos(doc.periodos[1])).toBe("Contabilidad lo mostró en los archivos de 2024 a 2026");
  expect(textoArchivos({ primerAnio: 2024, ultimoAnio: 2024 })).toBe("Contabilidad lo mostró en el archivo de 2024");
  // si se corrigen las fechas, el texto sigue hablando de la base, no de lo corregido
  const c = aplicarRevision(doc, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2021-03-15" }, "X", "t").doc;
  expect(textoArchivos(c.periodos[0])).toBe("Contabilidad lo mostró en los archivos de 2022 y 2023");
});

test("resumen confirmado: orden por fecha, empresa vigente y tiempo", () => {
  let doc = fusionarPersona(null, base()).doc;
  doc = aplicarRevision(doc, "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2023-03-01", retiroOk: "2023-12-15", empresa: "YANKO", tipoNomina: "Destajo", area: "Corte", cargo: "Cortador" }, "X", "t").doc;
  const r = resumenConfirmado(doc, "2026-12-09");
  expect(r).toHaveLength(2);
  expect(r[0]).toMatchObject({ empresa: "YANKO", desde: "2023-03-01", hasta: "2023-12-15", sigue: false, tiempo: "9 meses y 14 días", tipo: "Destajo", area: "Corte", cargo: "Cortador" });
  expect(r[1]).toMatchObject({ desde: "2024-01-09", hasta: "", sigue: true });
  expect(r[1].tiempo).toBe(duracionTexto("2024-01-09", "2026-12-09"));
  // sin fecha de ingreso va al final
  const sin = { periodos: [{ clave: "A", empresa: "YANKO", primerAnio: 2024, ultimoAnio: 2024, ingreso: "", retiro: "", revision: { estado: "Pendiente" } }, { clave: "B", empresa: "INDUTEX", primerAnio: 2020, ultimoAnio: 2020, ingreso: "2020-01-01", retiro: "", revision: { estado: "Pendiente" } }] };
  expect(resumenConfirmado(sin, "2026-12-09").map((x) => x.clave)).toEqual(["B", "A"]);
});

test("cambiar empresa del período: no toca el estado ni la base y se puede deshacer", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  const a = cambiarEmpresaPeriodo(doc0, "INDUTEX|2022", "YANKO", "Xiomara", "2026-12-09T10:00:00Z");
  expect(a.ok).toBe(true);
  const p = a.doc.periodos.find((x) => x.clave === "INDUTEX|2022");
  expect(p.empresa).toBe("INDUTEX");
  expect(p.empresaOk).toBe("YANKO");
  expect(p.revision.estado).toBe("Pendiente"); // sigue pendiente por confirmar
  expect(empresaVigente(p)).toBe("YANKO");
  expect(p.historialCambios).toEqual([expect.objectContaining({ campo: "Empresa", antes: "Indutex (base)", despues: "Industrias Yanko", por: "Xiomara" })]);
  expect(lineaDeTiempo(a.doc)[0].empresas).toEqual(["YANKO"]);
  const b = cambiarEmpresaPeriodo(a.doc, "INDUTEX|2022", "", "Xiomara", "2026-12-09T11:00:00Z");
  const q = b.doc.periodos.find((x) => x.clave === "INDUTEX|2022");
  expect(q.empresaOk).toBe("");
  expect(empresaVigente(q)).toBe("INDUTEX");
  expect(q.historialCambios[1]).toMatchObject({ marca: "volvió a la base", despues: "Indutex" });
  // la misma empresa o repetir el cambio no agrega filas
  expect(cambiarEmpresaPeriodo(b.doc, "INDUTEX|2022", "INDUTEX", "X", "t").doc.periodos[0].historialCambios).toHaveLength(2);
});

test("cambiar empresa del período: valida, avisa cruce y respeta el bloqueo", () => {
  const doc0 = fusionarPersona(null, base()).doc;
  expect(cambiarEmpresaPeriodo(doc0, "INDUTEX|2022", "OTRA", "X", "t").ok).toBe(false);
  expect(cambiarEmpresaPeriodo(doc0, "NO|1", "YANKO", "X", "t").ok).toBe(false);
  const solapado = aplicarRevision(confirmada(), "INDUTEX|2022", { estado: "Corregido", ingresoOk: "2022-05-23", retiroOk: "2024-06-30" }, "X", "t").doc;
  const r = cambiarEmpresaPeriodo(solapado, "INDUTEX|2022", "YANKO", "X", "t");
  expect(r.avisos.length).toBe(1);
  const ap = aprobarPersona(marcarTodo(aplicarRevision(confirmada(), "INDUTEX|2022", { estado: "Confirmado", ingresoOk: "2022-05-23", tipoNomina: "Destajo" }, "X", "t").doc), "Xiomara", "t");
  expect(ap.ok).toBe(true);
  expect(cambiarEmpresaPeriodo(ap.doc, "INDUTEX|2022", "YANKO", "X", "t").ok).toBe(false);
});

// ---- Fechas que no concuerdan (orden cronológico) ----
import { resumenFechas, etiquetasPorPeriodo, quitarMarcaFecha } from "./depuracion-trabajadores-calculo";
const HOY = "2026-12-09";
const perF = (empresa, ingreso, retiro, extra = {}) => {
  const pa = extra.primerAnio || Number(String(ingreso || "2020").slice(0, 4));
  return { clave: `${empresa}|${pa}|${ingreso}`, empresa, primerAnio: pa, ultimoAnio: extra.ultimoAnio || (retiro ? Number(retiro.slice(0, 4)) : pa), ingreso, retiro: retiro || "", revision: { estado: "Pendiente", ingresoOk: "", retiroOk: "" }, ...extra };
};
const docF = (...periodos) => ({ cedula: "1", nombre: "X", periodos });
const reglas = (d, o = {}) => inconsistenciasPersona(d, { hoy: HOY, ...o }).map((i) => i.regla);

test("fechas: retiro antes del ingreso y fechas imposibles son errores", () => {
  const d = docF(perF("INDUTEX", "2023-03-15", "2023-01-10"));
  const it = inconsistenciasPersona(d, { hoy: HOY });
  expect(it.map((i) => i.regla)).toEqual(["retiro_antes"]);
  expect(it[0]).toMatchObject({ gravedad: "error", marcable: false, resuelto: false, corto: "Indutex: retiro antes del ingreso" });
  expect(it[0].detalle).toBe("Indutex: ingresó el 15/03/2023 y se retiró el 10/01/2023.");
  expect(it[0].etiquetas).toEqual({ [d.periodos[0].clave]: "Retiro antes del ingreso" });
  const fut = inconsistenciasPersona(docF(perF("YANKO", "2027-01-05", "")), { hoy: HOY });
  expect(fut.map((i) => i.regla)).toEqual(["fecha_imposible"]);
  expect(fut[0].detalle).toMatch(/el ingreso \(05\/01\/2027\) está en el futuro/);
  const viejo = inconsistenciasPersona(docF(perF("YANKO", "1975-01-05", "")), { hoy: HOY });
  expect(viejo[0].detalle).toMatch(/es de antes de 1980/);
  expect(reglas(docF(perF("YANKO", "2024-01-05", "2024-12-31")))).toEqual([]);
});

test("fechas: dos períodos al mismo tiempo; el cambio de empresa el mismo día no cuenta", () => {
  const mismoDia = docF(perF("INDUTEX", "2022-01-10", "2022-11-30"), perF("YANKO", "2022-11-30", ""));
  expect(reglas(mismoDia)).toEqual([]);
  const cruce = docF(perF("INDUTEX", "2022-01-10", "2023-03-31"), perF("YANKO", "2023-03-01", "2024-02-01"));
  const it = inconsistenciasPersona(cruce, { hoy: HOY });
  expect(it.map((i) => i.regla)).toEqual(["cruce"]);
  expect(it[0]).toMatchObject({ gravedad: "revisar", marcable: true });
  expect(it[0].detalle).toMatch(/vigentes a la vez desde el 01\/03\/2023 hasta el 31\/03\/2023/);
  expect(it[0].etiquetas).toEqual({ [cruce.periodos[0].clave]: "Se cruza con Industrias Yanko", [cruce.periodos[1].clave]: "Se cruza con Indutex" });
  const repetido = inconsistenciasPersona(docF(perF("YANKO", "2024-01-09", ""), perF("YANKO", "2024-02-02", "2024-06-15")), { hoy: HOY });
  expect(repetido[0].regla).toBe("cruce");
  expect(repetido[0].detalle).toMatch(/Puede que el período esté repetido/);
});

test("fechas: sigue vinculado en una empresa y ya empezó otra", () => {
  const d = docF(perF("INDUTEX", "2023-03-15", ""), perF("YANKO", "2024-09-10", ""));
  const it = inconsistenciasPersona(d, { hoy: HOY });
  expect(it.map((i) => i.regla)).toEqual(["sigue_vinculado"]); // no se repite como «dos períodos»
  expect(it[0].detalle).toMatch(/Industrias Yanko empezó el 10\/09\/2024 y Indutex no tiene fecha de retiro/);
  expect(it[0].etiquetas[d.periodos[0].clave]).toBe("Sin retiro y empezó otro");
  expect(it[0].etiquetas[d.periodos[1].clave]).toBe("Se cruza con Indutex");
});

test("fechas: aparece en archivos de Contabilidad fuera de sus fechas (salvo fechas corregidas a propósito)", () => {
  const p = perF("YANKO", "2022-01-10", "2024-06-30", { primerAnio: 2022, ultimoAnio: 2025 });
  const it = inconsistenciasPersona(docF(p), { hoy: HOY });
  expect(it.map((i) => i.regla)).toEqual(["fuera_de_fechas"]);
  expect(it[0].detalle).toBe("Industrias Yanko: tiene retiro el 30/06/2024, pero Contabilidad lo mostró en el archivo de 2025.");
  // el ingreso también cuenta
  const ant = inconsistenciasPersona(docF(perF("YANKO", "2023-02-01", "", { primerAnio: 2022, ultimoAnio: 2024 })), { hoy: HOY });
  expect(ant[0].detalle).toMatch(/ingreso el 01\/02\/2023, pero Contabilidad lo mostró en el archivo de 2022/);
  // confirmado con las mismas fechas de la base: sigue avisando
  const igual = { ...p, revision: { estado: "Confirmado", ingresoOk: "2022-01-10", retiroOk: "2024-06-30" } };
  expect(reglas(docF(igual))).toEqual(["fuera_de_fechas"]);
  // fechas corregidas a propósito: no avisa
  const corr = { ...p, revision: { estado: "Corregido", ingresoOk: "2022-01-10", retiroOk: "2025-06-30" } };
  expect(reglas(docF(corr))).toEqual([]);
  // agregado a mano o de ATLAS: no hay archivo de Contabilidad
  expect(reglas(docF({ ...p, origen: "Agregado a mano" }))).toEqual([]);
  expect(reglas(docF({ ...p, fuentes: "ATLAS (ficha del trabajador)" }))).toEqual([]);
});

test("fechas: períodos en desorden, hueco largo y ATLAS dice otra fecha", () => {
  const a = perF("INDUTEX", "2022-05-01", "2022-12-31", { primerAnio: 2020, ultimoAnio: 2022 });
  const b = perF("YANKO", "2021-02-01", "2021-12-31", { primerAnio: 2021, ultimoAnio: 2021 });
  const it = inconsistenciasPersona(docF(a, b), { hoy: HOY });
  expect(it.map((i) => i.regla)).toContain("desorden");
  expect(it.find((i) => i.regla === "desorden").gravedad).toBe("revisar");
  // en orden: no avisa
  expect(reglas(docF(perF("INDUTEX", "2020-01-01", "2020-12-31"), perF("YANKO", "2021-02-01", "")))).toEqual([]);
  // hueco de más de 1 año: informativo; de menos, nada
  const h = inconsistenciasPersona(docF(perF("INDUTEX", "2019-01-01", "2020-01-01"), perF("YANKO", "2021-06-01", "")), { hoy: HOY });
  expect(h.map((i) => i.regla)).toEqual(["hueco"]);
  expect(h[0]).toMatchObject({ gravedad: "info", marcable: false });
  expect(h[0].detalle).toMatch(/pasó más de 1 año \(1 año y 5 meses\)/);
  expect(reglas(docF(perF("INDUTEX", "2019-01-01", "2020-01-01"), perF("YANKO", "2020-12-31", "")))).toEqual([]);
  // ATLAS: solo si hay ficha y el período toca el año de hoy
  const act = perF("YANKO", "2026-03-01", "", { primerAnio: 2026, ultimoAnio: 2026 });
  expect(reglas(docF(act))).toEqual([]);
  const at = inconsistenciasPersona(docF(act), { hoy: HOY, atlas: { fechaIngreso: "2026-02-01", fechaRetiro: "" } });
  expect(at.map((i) => i.regla)).toEqual(["atlas_otra_fecha"]);
  expect(at[0].detalle).toBe("Industrias Yanko: en ATLAS el ingreso es 01/02/2026 (aquí 01/03/2026).");
  expect(inconsistenciasPersona(docF(act), { hoy: HOY, atlas: { fechaIngreso: "2026-03-01", fechaRetiro: "" } })).toEqual([]);
  expect(reglas(docF(perF("YANKO", "2020-03-01", "2021-01-01")), { atlas: { fechaIngreso: "2026-02-01" } })).toEqual([]);
});

test("fechas: «Es correcto» solo vale para «por revisar», guarda quién y cuándo, y se pierde si cambian las fechas", () => {
  const d = docF(perF("INDUTEX", "2023-03-15", ""), perF("YANKO", "2024-09-10", ""));
  const it = inconsistenciasPersona(d, { hoy: HOY })[0];
  const r = marcarFechaCorrecta(d, it.id, " cambio de contrato ", "Xiomara", "2026-12-09T10:00:00Z", HOY);
  expect(r.ok).toBe(true);
  const rev = inconsistenciasPersona(r.doc, { hoy: HOY })[0];
  expect(rev).toMatchObject({ resuelto: true, nota: "cambio de contrato", por: "Xiomara", cuando: "2026-12-09T10:00:00Z" });
  const f = resumenFechas(r.doc, { hoy: HOY });
  expect(f).toMatchObject({ errores: 0, porRevisar: 0, revisadas: 1, estado: "ok" });
  expect(etiquetasPorPeriodo(f.items)).toEqual({}); // revisado: ya no marca el título
  expect(etiquetasPorPeriodo(resumenFechas(d, { hoy: HOY }).items)[d.periodos[1].clave]).toEqual([{ texto: "Se cruza con Indutex", gravedad: "revisar" }]);
  // quitar la marca lo vuelve a dejar por revisar
  expect(resumenFechas(quitarMarcaFecha(r.doc, it.id).doc, { hoy: HOY }).porRevisar).toBe(1);
  // si la fecha cambia, el aviso es otro y vuelve a salir
  const cambiado = { ...r.doc, periodos: [{ ...r.doc.periodos[0], ingreso: "2023-04-01" }, r.doc.periodos[1]] };
  expect(resumenFechas(cambiado, { hoy: HOY }).porRevisar).toBe(1);
  // errores, informativos y avisos que ya no existen no se marcan
  const err = docF(perF("INDUTEX", "2023-03-15", "2023-01-10"));
  const e0 = inconsistenciasPersona(err, { hoy: HOY })[0];
  expect(marcarFechaCorrecta(err, e0.id, "", "X", "t", HOY)).toMatchObject({ ok: false, error: expect.stringMatching(/se corrige en el período/) });
  const hueco = docF(perF("INDUTEX", "2019-01-01", "2020-01-01"), perF("YANKO", "2021-06-01", ""));
  expect(marcarFechaCorrecta(hueco, inconsistenciasPersona(hueco, { hoy: HOY })[0].id, "", "X", "t", HOY).error).toMatch(/solo informativo/);
  expect(marcarFechaCorrecta(d, "no-existe", "", "X", "t", HOY).ok).toBe(false);
  // aprobado: bloqueado
  expect(marcarFechaCorrecta({ ...d, aprobacion: { por: "X" } }, it.id, "", "X", "t", HOY).ok).toBe(false);
});

test("fechas: errores y avisos por revisar impiden aprobar; los informativos no", () => {
  const ok = (e) => ({ ...e, revision: { estado: "Confirmado", ingresoOk: e.ingreso, retiroOk: e.retiro, evidencia: "", nota: "", por: "X", cuando: "t" }, tipoNominaOk: "Fiscal" });
  const conError = { ...docF(ok(perF("INDUTEX", "2023-03-15", "2023-01-10"))), revisar: [] };
  const m1 = motivosSinAprobar(conError, { hoy: HOY });
  expect(m1).toEqual(["Hay 1 error de fechas: «Indutex: retiro antes del ingreso»."]);
  expect(aprobarPersona(conError, "X", "t", { hoy: HOY }).ok).toBe(false);
  const dosAvisos = { ...docF(ok(perF("INDUTEX", "2023-03-15", "")), ok(perF("YANKO", "2024-09-10", "")), ok(perF("YANKO", "2024-10-10", "2024-12-31"))), revisar: [] };
  expect(motivosSinAprobar(dosAvisos, { hoy: HOY })).toEqual(["Quedan 3 avisos de fechas por revisar: márcalos «Es correcto» (con nota) o corrige las fechas."]);
  const marcado = marcarTodo(dosAvisos);
  expect(motivosSinAprobar(marcado, { hoy: HOY })).toEqual([]);
  expect(aprobarPersona(marcado, "X", "t", { hoy: HOY }).ok).toBe(true);
  // solo informativo (hueco largo): se puede aprobar
  const hueco = { ...docF(ok(perF("INDUTEX", "2019-01-01", "2020-01-01")), ok(perF("YANKO", "2021-06-01", ""))), revisar: [] };
  expect(motivosSinAprobar(hueco, { hoy: HOY })).toEqual([]);
});

test("fechas: filtro de la lista y la base recargada no pierde las marcas", () => {
  const malo = { ...docF(perF("INDUTEX", "2023-03-15", "2023-01-10")), cedula: "1", nombre: "A" };
  const aviso = { ...docF(perF("INDUTEX", "2023-03-15", ""), perF("YANKO", "2024-09-10", "")), cedula: "2", nombre: "B" };
  const bien = { ...docF(perF("INDUTEX", "2020-01-01", "2020-12-31")), cedula: "3", nombre: "C" };
  const lista = [malo, aviso, bien];
  const cedulas = (f) => filtrarPersonas(lista, { fechas: f }).map((d) => d.cedula).sort();
  expect(cedulas("errores")).toEqual(["1"]);
  expect(cedulas("avisos")).toEqual(["1", "2"]);
  expect(cedulas("orden")).toEqual(["3"]);
  expect(cedulas("")).toEqual(["1", "2", "3"]);
  // las marcas «Es correcto» sobreviven a subir otra vez la base de Contabilidad
  const marcado = marcarFechaCorrecta(base2(), inconsistenciasPersona(base2(), { hoy: HOY })[0].id, "ok", "X", "t", HOY).doc;
  expect(marcado.inconsistenciasOk.length).toBe(1);
  const otra = fusionarPersona(marcado, armarPersonas(periodosDesdeFilas([filaP(), filaP({ Empresa: "YANKO NF", "Primer año": 2024, "Último año": 2026, Ingreso: "09/01/2024", Cargo: "Operario" })]), [])["12345678"]);
  expect(otra.doc.inconsistenciasOk).toEqual(marcado.inconsistenciasOk);
});
function base2() { return fusionarPersona(null, base()).doc; }

// ---- Una persona con varias cédulas (agrupar en la vista) ----
import { candidatosMismaPersona, miembrosDeGrupo, principalDe, agruparPersonas, desagruparPersonas, descartarSugerencia, estadoGrupo, docCombinado, avisosDeMiembro, marcarFechaGrupo, quitarMarcaGrupo, filasLista, nombreClave, fechasDelAnio, revisarDelAnio, pendientesPorAnio, aniosQueQuedanSinPeriodo } from "./depuracion-trabajadores-calculo";
const conf = (p) => ({ ...p, revision: { estado: "Confirmado", ingresoOk: p.ingreso, retiroOk: p.retiro, evidencia: "", nota: "", por: "X", cuando: "t" } });
const ana = () => [
  { id: "a", cedula: "19925974", nombre: "ANA ADELAIDA USECHE", periodos: [perF("INDUTEX", "2022-05-23", "")], revisar: [] },
  { id: "b", cedula: "PPT1", nombre: "Ana  Adelaida Úseche", periodos: [perF("INDUTEX", "2023-02-01", "2023-12-31")], revisar: [{ id: "r1", estado: "Pendiente" }] },
  { id: "c", cedula: "PPT2", nombre: "ANA ADELAIDA USECHE", periodos: [conf(perF("YANKO", "2024-01-10", "", { tipoNominaOk: "Fiscal" }))], revisar: [], aprobacion: { por: "X", cuando: "t" } },
  { id: "d", cedula: "777", nombre: "OTRA PERSONA", periodos: [perF("YANKO", "2020-01-10", "2020-12-31")], revisar: [] },
];
const aplicar = (docs, r) => docs.map((d) => { const e = r.escribir.find((x) => x.id === d.id); return e ? e.doc : d; });

test("agrupar: sugiere el mismo nombre con otra cédula (sin tildes ni espacios dobles)", () => {
  expect(nombreClave("  Ana  Adelaida Úseche ")).toBe("ana adelaida useche");
  const docs = ana();
  expect(candidatosMismaPersona(docs, docs[0]).map((d) => d.id)).toEqual(["b", "c"]);
  expect(candidatosMismaPersona(docs, docs[3])).toEqual([]);
  // «no, son personas distintas» deja de sugerirlo (desde cualquiera de las dos)
  const desc = descartarSugerencia(docs[0], ["b"]);
  expect(candidatosMismaPersona([desc, ...docs.slice(1)], desc).map((d) => d.id)).toEqual(["c"]);
  expect(candidatosMismaPersona([desc, ...docs.slice(1)], docs[1]).map((d) => d.id)).toEqual(["c"]);
});

test("agrupar: marca cada cédula sin tocar sus datos; se puede desagrupar", () => {
  const docs = ana();
  expect(agruparPersonas(docs, ["a", "b"], "c").ok).toBe(false); // la principal debe estar entre las elegidas
  expect(agruparPersonas(docs, ["a"], "a").ok).toBe(false);
  const r = agruparPersonas(docs, ["a", "b", "c"], "a", "Xiomara", "2026-12-09T10:00:00Z");
  expect(r.ok).toBe(true);
  expect(r.escribir.map((e) => e.id)).toEqual(["a", "b", "c"]);
  r.escribir.forEach((e) => expect(e.doc.grupo).toEqual({ principal: "a", por: "Xiomara", cuando: "2026-12-09T10:00:00Z" }));
  const nuevos = aplicar(docs, r);
  expect(nuevos[2].periodos).toEqual(docs[2].periodos); // nada se movió
  expect(nuevos[2].aprobacion).toEqual(docs[2].aprobacion); // la aprobada sigue aprobada
  expect(miembrosDeGrupo(nuevos, nuevos[1]).map((d) => d.id)).toEqual(["a", "b", "c"]); // la principal primero
  expect(principalDe(miembrosDeGrupo(nuevos, nuevos[2])).id).toBe("a");
  expect(candidatosMismaPersona(nuevos, nuevos[0])).toEqual([]);
  expect(miembrosDeGrupo(nuevos, nuevos[3]).map((d) => d.id)).toEqual(["d"]);
  const des = desagruparPersonas(nuevos, nuevos[1]);
  expect(des.ok).toBe(true);
  const vueltos = aplicar(nuevos, des);
  vueltos.forEach((d, i) => { expect(d.grupo).toBeUndefined(); expect(d.periodos).toEqual(docs[i].periodos); });
  expect(desagruparPersonas(vueltos, vueltos[0]).ok).toBe(false);
  // sumar una cédula a un grupo que ya existe arrastra todo el grupo
  const g1 = aplicar(docs, agruparPersonas(docs, ["a", "b"], "a"));
  const g2 = agruparPersonas(g1, ["a", "c"], "a");
  expect(g2.escribir.map((e) => e.id)).toEqual(["a", "b", "c"]);
});

test("agrupar: estado de la persona = el más atrasado; lista con una fila por persona", () => {
  const docs = aplicar(ana(), agruparPersonas(ana(), ["a", "b", "c"], "a"));
  expect(estadoGrupo(docs.slice(0, 3))).toEqual({ estado: "por_revisar", aprobadas: 1, total: 3 });
  const filas = filasLista(docs, {});
  expect(filas.map((f) => [f.id, f.esGrupo, f.miembros.length, f.estado])).toEqual([["a", true, 3, "por_revisar"], ["d", false, 1, "pendiente"]]);
  expect(filasLista(docs, { texto: "ana" }).map((f) => f.id)).toEqual(["a"]);
  expect(filasLista(docs, { texto: "PPT2" }).map((f) => f.id)).toEqual(["a"]); // por la cédula de cualquiera de las tres
  expect(filasLista(docs, { estado: "pendiente" }).map((f) => f.id)).toEqual(["d"]);
  expect(filasLista(docs, { estado: "por_revisar" }).map((f) => f.id)).toEqual(["a"]);
  // aprobada solo cuando todas lo están
  const todas = docs.map((d) => ({ ...d, aprobacion: { por: "X" } }));
  expect(filasLista(todas, { estado: "aprobado" }).map((f) => f.id)).toEqual(["a", "d"]);
  expect(filasLista(todas, {}).find((f) => f.id === "a").aprobadas).toBe(3);
});

test("agrupar: años de todas las cédulas juntos y avisos de fechas entre cédulas", () => {
  const docs = aplicar(ana(), agruparPersonas(ana(), ["a", "b", "c"], "a"));
  const dg = docCombinado(docs.slice(0, 3));
  expect(dg).toMatchObject({ id: "a", cedula: "19925974", anioMin: 2022, anioMax: 2026 });
  // a y c no tienen retiro (siguen vinculadas hasta 2026); b sí (2023)
  expect(lineaDeTiempo(dg).map((x) => [x.anio, x.periodos])).toEqual([[2022, 1], [2023, 2], [2024, 2], [2025, 2], [2026, 2]]);
  const del2022 = periodosDelAnio(dg, 2022);
  expect(del2022.length).toBe(1);
  expect(del2022[0]).toMatchObject({ _doc: "a", _cedula: "19925974", _clave: "INDUTEX|2022|2022-05-23" });
  // la cédula principal sigue sin retiro y ya empezó Yanko en otra cédula
  const items = inconsistenciasPersona(dg, { hoy: HOY });
  expect(items.map((i) => i.regla)).toEqual(expect.arrayContaining(["sigue_vinculado"]));
  const sv = items.find((i) => i.regla === "sigue_vinculado");
  expect(sv.claves.sort()).toEqual(["a::INDUTEX|2022|2022-05-23", "c::YANKO|2024|2024-01-10"]);
  expect(avisosDeMiembro(items, "c").map((i) => i.regla)).toContain("sigue_vinculado");
  expect(avisosDeMiembro(items, "d")).toEqual([]);
  // aprobar una cédula se decide con los avisos de esa cédula
  expect(motivosSinAprobar(docs[2], { hoy: HOY, items: avisosDeMiembro(items, "c") }).join(" ")).toMatch(/avisos? de fechas por revisar/);
  expect(motivosSinAprobar(docs[2], { hoy: HOY, items: [] })).toEqual([]);
});

test("agrupar: «Es correcto» del grupo se guarda en la principal, vale al unir o separar y se quita donde esté", () => {
  const docs = aplicar(ana(), agruparPersonas(ana(), ["a", "b", "c"], "a"));
  const ms = docs.slice(0, 3);
  const it = inconsistenciasPersona(docCombinado(ms), { hoy: HOY }).find((i) => i.regla === "sigue_vinculado");
  const r = marcarFechaGrupo(ms, it.id, "cambió de contrato", "Xiomara", "t", HOY);
  expect(r.ok).toBe(true);
  expect(r.escribir.map((e) => e.id)).toEqual(["a"]);
  const con = aplicar(docs, r).slice(0, 3);
  expect(inconsistenciasPersona(docCombinado(con), { hoy: HOY }).find((i) => i.id === it.id)).toMatchObject({ resuelto: true, nota: "cambió de contrato" });
  expect(marcarFechaGrupo(ms, "no-existe", "", "X", "t", HOY).ok).toBe(false);
  const sin = aplicar(con, quitarMarcaGrupo(con, it.id));
  expect(inconsistenciasPersona(docCombinado(sin), { hoy: HOY }).find((i) => i.id === it.id).resuelto).toBe(false);
});

test("agrupar: la base recargada no pierde la agrupación", () => {
  const prev = { ...fusionarPersona(null, base()).doc, grupo: { principal: "x", por: "X", cuando: "t" }, noAgrupar: ["z"] };
  const otra = fusionarPersona(prev, armarPersonas(periodosDesdeFilas([filaP(), filaP({ Empresa: "YANKO NF", "Primer año": 2024, "Último año": 2026, Ingreso: "09/01/2024", Cargo: "Operario" })]), [])["12345678"]);
  expect(otra.doc.grupo).toEqual(prev.grupo);
  expect(otra.doc.noAgrupar).toEqual(["z"]);
});

test("problemas por año: la tarjeta de un año deja solo los avisos que tocan ese año (incluso entre cédulas)", () => {
  const docs = aplicar(ana(), agruparPersonas(ana(), ["a", "b", "c"], "a"));
  const dg = docCombinado(docs.slice(0, 3));
  const items = inconsistenciasPersona(dg, { hoy: HOY });
  const sv = items.find((i) => i.regla === "sigue_vinculado");
  // el aviso involucra a la cédula principal (2022) y a la de 2024: sale en ambos años y no en un año sin períodos
  expect(fechasDelAnio(items, dg, 2022).map((i) => i.id)).toContain(sv.id);
  expect(fechasDelAnio(items, dg, 2024).map((i) => i.id)).toContain(sv.id);
  expect(fechasDelAnio(items, dg, 2019)).toEqual([]);
  // «Por revisar» de la base: solo en el año que trae
  const rev = [{ id: "r1", anio: 2023, estado: "Pendiente" }, { id: "r2", anio: "2024", estado: "Resuelto" }, { id: "r3", estado: "Pendiente" }];
  expect(revisarDelAnio(rev, 2023).map((r) => r.id)).toEqual(["r1"]);
  expect(revisarDelAnio(rev, 2024).map((r) => r.id)).toEqual(["r2"]);
  // círculos de las tarjetas: solo años con pendientes; los resueltos no cuentan
  const pa = pendientesPorAnio(items, rev, dg);
  expect(pa[2023].n).toBe(1 + (fechasDelAnio(items, dg, 2023).filter((i) => !i.resuelto && i.gravedad !== "info").length));
  expect(pa[2024].error).toBe(false);
  expect(pa[2019]).toBeUndefined();
  const marcado = marcarFechaGrupo(docs.slice(0, 3), sv.id, "ok", "X", "t", HOY);
  expect(marcado.ok).toBe(true);
});

test("«No es correcto»: pide nota, deja el aviso por corregir, impide aprobar y se limpia solo al cambiar las fechas", () => {
  const docs = aplicar(ana(), agruparPersonas(ana(), ["a", "b", "c"], "a"));
  const ms = docs.slice(0, 3);
  const dg = docCombinado(ms);
  const sv = inconsistenciasPersona(dg, { hoy: HOY }).find((i) => i.regla === "sigue_vinculado");
  expect(sv.marcable).toBe(true);
  // sin nota no se puede
  expect(marcarFechaGrupo(ms, sv.id, "", "Xiomara", "t", HOY, "incorrecto")).toMatchObject({ ok: false });
  const r = marcarFechaGrupo(ms, sv.id, "Al primero le falta el retiro", "Xiomara", "2026-12-09T10:00:00Z", HOY, "incorrecto");
  expect(r.ok).toBe(true);
  expect(r.escribir.map((e) => e.id)).toEqual(["a"]);
  const aplicado = aplicar(docs, r);
  const dg2 = docCombinado(aplicado.slice(0, 3));
  const it = inconsistenciasPersona(dg2, { hoy: HOY }).find((i) => i.id === sv.id);
  expect(it).toMatchObject({ resuelto: false, porCorregir: true, nota: "Al primero le falta el retiro", por: "Xiomara" });
  // el resumen lo cuenta aparte, sigue impidiendo aprobar y la etiqueta del período sale en rojo
  const res = resumenFechas(dg2, { hoy: HOY });
  expect(res.porCorregir).toBe(1);
  expect(res.estado).not.toBe("ok");
  const per = etiquetasPorPeriodo(inconsistenciasPersona(dg2, { hoy: HOY }));
  const etq = Object.values(per).flat().filter((e) => /^Por corregir:/.test(e.texto));
  expect(etq.length).toBeGreaterThan(0);
  expect(etq.every((e) => e.gravedad === "error")).toBe(true);
  const mot = motivosSinAprobar(aplicado[2], { hoy: HOY, items: avisosDeMiembro(inconsistenciasPersona(dg2, { hoy: HOY }), "c") }).join(" ");
  expect(mot).toMatch(/por corregir/);
  expect(mot).not.toMatch(/por revisar: márcalo/);
  // el círculo del año sale rojo
  expect(pendientesPorAnio(inconsistenciasPersona(dg2, { hoy: HOY }), [], dg2)[2024].error).toBe(true);
  // «Quitar marca» lo devuelve a pendiente; «Es correcto» lo resuelve y no cuenta como por corregir
  const q = quitarMarcaGrupo(aplicado.slice(0, 3), sv.id);
  const dq = docCombinado(aplicar(aplicado, q).slice(0, 3));
  expect(inconsistenciasPersona(dq, { hoy: HOY }).find((i) => i.id === sv.id)).toMatchObject({ porCorregir: false, resuelto: false });
  const ok = marcarFechaGrupo(ms, sv.id, "", "X", "t", HOY);
  expect(inconsistenciasPersona(docCombinado(aplicar(docs, ok).slice(0, 3)), { hoy: HOY }).find((i) => i.id === sv.id)).toMatchObject({ porCorregir: false, resuelto: true });
  // al corregir la fecha (el retiro del primero) el id cambia y la marca ya no aplica
  const corregido = aplicado.map((d) => (d.id === "a" ? { ...d, periodos: d.periodos.map((p) => ({ ...p, retiro: "2023-12-31", revision: { estado: "Corregido", ingresoOk: p.ingreso, retiroOk: "2023-12-31", evidencia: "", nota: "x", por: "X", cuando: "t" } })) } : d));
  const nuevos = inconsistenciasPersona(docCombinado(corregido.slice(0, 3)), { hoy: HOY });
  expect(nuevos.some((i) => i.porCorregir)).toBe(false);
});

test("«No es correcto» en un solo trabajador y no vale para errores ni informativos", () => {
  const d = armarPersonas(periodosDesdeFilas([filaP({ Ingreso: "2022-05-23", Retiro: "" }), filaP({ Empresa: "YANKO NF", "Primer año": 2024, "Último año": 2026, Ingreso: "2024-01-09" })]), [])["12345678"];
  const sv = inconsistenciasPersona(d, { hoy: HOY }).find((i) => i.regla === "sigue_vinculado");
  const r = marcarFechaCorrecta(d, sv.id, "mal", "X", "t", HOY, "incorrecto");
  expect(r.ok).toBe(true);
  expect(r.doc.inconsistenciasOk[0]).toMatchObject({ tipo: "incorrecto", nota: "mal" });
  expect(resumenFechas(r.doc, { hoy: HOY })).toMatchObject({ porCorregir: 1, porRevisar: 0 });
  expect(marcarFechaCorrecta(d, "no-existe", "mal", "X", "t", HOY, "incorrecto").ok).toBe(false);
});

test("aviso antes de guardar: años que quedarían sin ningún período (caso del período de 2022 reescrito como 2024)", () => {
  const d = armarPersonas(periodosDesdeFilas([
    filaP({ Empresa: "INDUTEX", "Primer año": 2022, "Último año": 2026, Ingreso: "2022-05-23", Retiro: "" }),
    filaP({ Empresa: "YANKO NF", "Primer año": 2025, "Último año": 2025, Ingreso: "2025-02-03", Retiro: "2025-11-30" }),
  ]), [])["12345678"];
  const clave = d.periodos.find((p) => p.ingreso === "2022-05-23").clave;
  const base = { estado: "Corregido", ingresoOk: "2022-05-23", retiroOk: "", evidencia: "", nota: "", empresa: "INDUTEX", tipoNomina: "Destajo" };
  // sin cambiar fechas: nada que avisar
  expect(aniosQueQuedanSinPeriodo(d, clave, base)).toEqual([]);
  // reescribirlo como 2024 (13/01/2024 → 15/12/2024): 2022, 2023 y 2026 dejarían de tener período; 2025 sigue por el otro
  expect(aniosQueQuedanSinPeriodo(d, clave, { ...base, ingresoOk: "2024-01-13", retiroOk: "2024-12-15" })).toEqual([2022, 2023, 2026]);
  // solo acortar el retiro a 2023: se pierden 2024 y 2026 (2025 lo cubre el otro período)
  expect(aniosQueQuedanSinPeriodo(d, clave, { ...base, retiroOk: "2023-12-31" })).toEqual([2024, 2026]);
  // datos inválidos o período inexistente: no avisa ni se cae
  expect(aniosQueQuedanSinPeriodo(d, clave, { ...base, ingresoOk: "xx" })).toEqual([]);
  expect(aniosQueQuedanSinPeriodo(d, "no-existe", base)).toEqual([]);
  // no cambia el documento
  expect(d.periodos.find((p) => p.clave === clave).revision).toBeUndefined();
});

test("separar período: se puede corregir el ingreso del 1.er período al separar (caso retiro 07/04 e ingreso 2.º 16/05 con ingreso actual 23/05)", () => {
  const doc = confirmada();
  const d = { retiroPrimero: "2022-04-07", ingresoSegundo: "2022-05-16", nota: "se separa para ingresar las liquidaciones por período" };
  // como estaba: el mensaje explica qué hacer
  const mal = separarPeriodo(doc, "INDUTEX|2022", d, "X", "t");
  expect(mal.ok).toBe(false);
  expect(mal.error).toMatch(/posterior a su ingreso/);
  expect(mal.error).toMatch(/07\/04\/2022/);
  expect(mal.error).toMatch(/23\/05\/2022/);
  expect(mal.error).toMatch(/Ingreso del 1\.er período/);
  // corrigiendo el ingreso del primero en el mismo paso
  expect(separarPeriodo(doc, "INDUTEX|2022", { ...d, ingresoPrimero: "xx" }, "X", "t").ok).toBe(false);
  expect(separarPeriodo(doc, "INDUTEX|2022", { ...d, ingresoPrimero: "2022-04-07" }, "X", "t").ok).toBe(false); // retiro = ingreso: no es posterior
  const r = separarPeriodo(doc, "INDUTEX|2022", { ...d, ingresoPrimero: "2022-01-10" }, "Xiomara", "2026-12-10T10:00:00Z");
  expect(r.ok).toBe(true);
  const primero = r.doc.periodos.find((p) => p.clave === "INDUTEX|2022");
  const segundo = r.doc.periodos.find((p) => p.clave === r.clave);
  expect(fechasVigentes(primero)).toEqual({ ingreso: "2022-01-10", retiro: "2022-04-07" });
  expect(fechasVigentes(segundo)).toEqual({ ingreso: "2022-05-16", retiro: "" });
  expect(primero.primerAnio).toBe(2022);
  // queda en el registro y la base original conserva el ingreso que decía Contabilidad
  expect(primero.historialCambios.map((h) => [h.campo, h.antes, h.despues])).toEqual(expect.arrayContaining([["Ingreso", "23/05/2022", "10/01/2022"]]));
  expect(primero.baseOriginal.ingreso).toBe("2022-05-23");
  // sin ingresoPrimero todo sigue como antes (conserva el ingreso vigente)
  const ok = separarPeriodo(doc, "INDUTEX|2022", { retiroPrimero: "2023-11-30", ingresoSegundo: "2024-01-08", nota: "n" }, "X", "t");
  expect(fechasVigentes(ok.doc.periodos.find((p) => p.clave === "INDUTEX|2022")).ingreso).toBe("2022-05-23");
  expect(ok.doc.periodos.find((p) => p.clave === "INDUTEX|2022").historialCambios.some((h) => h.campo === "Ingreso")).toBe(false);
});

test("rangosDeAnios junta los años seguidos", () => {
  expect(rangosDeAnios([2023, 2024, 2025, 2026])).toBe("2023 a 2026");
  expect(rangosDeAnios([2022, 2024])).toBe("2022 y 2024");
  expect(rangosDeAnios([2022, 2024, 2025])).toBe("2022 y 2024 a 2025");
  expect(rangosDeAnios([2023])).toBe("2023");
  expect(rangosDeAnios([])).toBe("");
});

test("un retiro que deja años sin período queda anotado en el registro de cambios (y repetir el guardado no lo duplica)", () => {
  const d = armarPersonas(periodosDesdeFilas([filaP({ Empresa: "INDUTEX", "Primer año": 2022, "Último año": 2025, Ingreso: "2022-05-23", Retiro: "" })]), [])["12345678"];
  const clave = d.periodos[0].clave;
  const datos = { estado: "Corregido", ingresoOk: "2022-01-04", retiroOk: "2022-04-07", evidencia: "", nota: "se retiró", empresa: "INDUTEX", tipoNomina: "Destajo" };
  const r = aplicarRevision(d, clave, datos, "Xiomara", "2026-12-10T10:00:00Z");
  expect(r.ok).toBe(true);
  const log = r.doc.periodos[0].historialCambios.filter((c) => c.campo === "Años sin período");
  expect(log).toHaveLength(1);
  expect(log[0].despues).toBe("2023 a 2026");
  // un segundo guardado con los mismos datos no repite la anotación
  const r2 = aplicarRevision(r.doc, clave, datos, "Xiomara", "2026-12-10T11:00:00Z");
  expect(r2.doc.periodos[0].historialCambios.filter((c) => c.campo === "Años sin período")).toHaveLength(1);
  // sin pérdida de años no se anota nada
  const ok = aplicarRevision(d, clave, { ...datos, retiroOk: "" }, "Xiomara", "2026-12-10T10:00:00Z");
  expect(ok.doc.periodos[0].historialCambios.filter((c) => c.campo === "Años sin período")).toHaveLength(0);
});

test("siguiente período por revisar: el de ingreso inmediatamente posterior; si no hay, el primero pendiente; null si todo está confirmado", () => {
  const filas = [
    filaP({ Empresa: "YANKO", "Primer año": 2020, "Último año": 2021, Ingreso: "2020-01-13", Retiro: "2021-12-15" }),
    filaP({ Empresa: "INDUTEX", "Primer año": 2022, "Último año": 2022, Ingreso: "2022-01-04", Retiro: "2022-04-07" }),
    filaP({ Empresa: "INDUTEX", "Primer año": 2023, "Último año": 2023, Ingreso: "2023-05-16", Retiro: "" }),
  ];
  let d = armarPersonas(periodosDesdeFilas(filas), [])["12345678"];
  const [a, b, c] = d.periodos.map((p) => p.clave);
  expect(siguientePeriodoPendiente(d, a).clave).toBe(b);
  expect(siguientePeriodoPendiente(d, b).clave).toBe(c);
  const conf = (doc, k) => aplicarRevision(doc, k, { estado: "Confirmado", ingresoOk: doc.periodos.find((p) => p.clave === k).ingreso, retiroOk: doc.periodos.find((p) => p.clave === k).retiro, evidencia: "", nota: "", tipoNomina: "Destajo" }, "X", "t").doc;
  d = conf(d, b);
  expect(siguientePeriodoPendiente(d, c).clave).toBe(a); // no hay posterior pendiente: vuelve al primero que falta
  d = conf(conf(d, a), c);
  expect(siguientePeriodoPendiente(d, c)).toBeNull();
});

// ---- Falta subir la liquidación (2026-12-21) ----
const perLiq = (clave, retiro, estado = "Confirmado") => ({ clave, empresa: "YANKO", primerAnio: 2022, ultimoAnio: 2023, ingreso: "2022-02-01", retiro: "", revision: { estado, retiroOk: retiro, ingresoOk: "2022-02-01" } });
const docLiq = (periodos) => ({ id: "111", cedula: "111", nombre: "X", periodos });

test("retiro aprobado: solo si Xiomara lo confirmó o corrigió y hay fecha de retiro", () => {
  expect(retiroAprobado(perLiq("a", "2022-12-15"))).toBe(true);
  expect(retiroAprobado(perLiq("a", "2022-12-15", "Corregido"))).toBe(true);
  expect(retiroAprobado(perLiq("a", "2022-12-15", "Pendiente"))).toBe(false);
  expect(retiroAprobado(perLiq("a", ""))).toBe(false);
});

test("falta liquidación por año: sin soporte avisa el año del retiro; con soporte queda OK; sin retiro aprobado no avisa", () => {
  const d = docLiq([perLiq("Y|2022", "2022-12-15"), perLiq("I|2023", "2023-06-01"), perLiq("Y|2024", "", "Pendiente")]);
  const sop = [{ personaId: "111", periodoClave: "I|2023" }];
  const r = liquidacionesPorAnio([d], { soportes: sop });
  expect(r[2022].estado).toBe("falta");
  expect(r[2023].estado).toBe("ok");
  expect(r[2024]).toBe(undefined);
  expect(aniosQueFaltan(r)).toEqual([2022]);
});

test("falta liquidación: retiro de ATLAS sin liquidación guardada avisa el año; con liquidación dice si está pagada", () => {
  const d = docLiq([perLiq("Y|2022", "2022-12-15")]);
  const atlas = { id: "t1", cedula: "111", fechaRetiro: "2026-12-15", activo: false };
  const sinLiq = liquidacionesPorAnio([d], { atlasPorId: { 111: atlas } });
  expect(sinLiq[2026]).toEqual({ estado: "ok", estimada: true, enAtlas: true, fuente: "atlas", retiro: "2026-12-15" });
  expect(aniosQueFaltan(sinLiq)).toEqual([2022]);
  // reincorporado (activo con fecha de retiro vieja): no se da por liquidado
  expect(liquidacionesPorAnio([d], { atlasPorId: { 111: { ...atlas, activo: true } } })[2026].estado).toBe("falta");
  const liqs = [{ trabajadorId: "t1", fechaCorte: "2026-12-15", totalAPagar: 4552829, estadoPago: "no_pagada" }];
  const conLiq = liquidacionesPorAnio([d], { atlasPorId: { 111: atlas }, liqs });
  expect(conLiq[2026]).toEqual({ estado: "ok", pago: "no_pagada", total: 4552829, enAtlas: true, fuente: "atlas", retiro: "2026-12-15" });
  const pagada = liquidacionesPorAnio([d], { atlasPorId: { 111: atlas }, liqs: [{ ...liqs[0], estadoPago: "pagada" }] });
  expect(pagada[2026].pago).toBe("pagada");
});

test("falta liquidación: un ATLAS sin retiro no avisa nada; si el período del mismo año tiene soporte no se avisa", () => {
  const d = docLiq([perLiq("Y|2026", "2026-12-15")]);
  const sop = [{ personaId: "111", periodoClave: "Y|2026" }];
  expect(liquidacionesPorAnio([d], { atlasPorId: { 111: { id: "t1", cedula: "111", fechaRetiro: "" } } })[2026].estado).toBe("falta");
  expect(liquidacionesPorAnio([d], { soportes: sop, atlasPorId: { 111: { id: "t1", cedula: "111", fechaRetiro: "2026-12-15" } } })[2026].estado).toBe("ok");
  expect(liquidacionesPorAnio([docLiq([])], { atlasPorId: { 111: { id: "t1", cedula: "111", fechaRetiro: "" } } })).toEqual({});
});

test("liquidación de ATLAS: con archivo trae el link; se reconoce por cédula y por año de retiro/liquidación; años anteriores con período sin soporte quedan cumplidos", () => {
  const d = docLiq([perLiq("Y|2025", "2025-12-15"), perLiq("Y|2026", "2026-12-15")]);
  const atlas = { id: "t1", cedula: "111", fechaRetiro: "2026-12-15", activo: false };
  const liqs = [
    { cedula: "111", fechaRetiro: "2026-12-15", totalAPagar: 1284560, estadoPago: "no_pagada", archivoUrl: "https://x/liq.pdf", archivoNombre: "liq.pdf" },
    { trabajadorId: "t1", fechaLiquidacion: "2025-12-20", totalAPagar: 900000, estadoPago: "pagada" },
  ];
  const r = liquidacionesPorAnio([d], { atlasPorId: { 111: atlas }, liqs });
  expect(r[2026]).toEqual({ estado: "ok", pago: "no_pagada", total: 1284560, enAtlas: true, archivoUrl: "https://x/liq.pdf", archivoNombre: "liq.pdf", fuente: "atlas", retiro: "2026-12-15" });
  expect(r[2025].estado).toBe("ok");
  expect(r[2025].pago).toBe("pagada");
  expect(r[2025].archivoUrl).toBe(undefined);
  expect(aniosQueFaltan(r)).toEqual([]);
});

test("liquidación de ATLAS: de otra persona no cuenta, y un año sin período ni retiro no se inventa", () => {
  const d = docLiq([perLiq("Y|2025", "2025-12-15")]);
  const liqs = [{ trabajadorId: "otro", cedula: "999", fechaCorte: "2025-12-15", totalAPagar: 1, archivoUrl: "u" }, { cedula: "111", fechaCorte: "2019-01-01", totalAPagar: 5 }];
  const r = liquidacionesPorAnio([d], { liqs });
  expect(r[2025].estado).toBe("falta");
  expect(r[2019]).toBe(undefined);
});

import {
  normEmpresa, normCedula, idPersona, aISO, fmtFecha, periodosDesdeFilas, revisarDesdeFilas, armarPersonas, fusionarPersona, planCarga,
  trabajadoresDelAnio, personasNuevasDesdeAtlas, fechasVigentes, aplicarRevision, confirmarPersona, resolverAviso, estadoPersona, filtrarPersonas,
  lineaDeTiempo, traslados, filasHistorial, filasPorAnio, aniosDisponibles,
} from "./depuracion-trabajadores-calculo";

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
  expect(lineaDeTiempo(a).map((x) => `${x.anio}:${x.empresas.join("+")}`)).toEqual(["2022:INDUTEX", "2023:INDUTEX", "2024:YANKO", "2025:YANKO", "2026:YANKO"]);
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
  expect(y).toHaveLength(2 + 3);
  expect(y[0]).toMatchObject({ anio: 2022, empresa: "Indutex" });
});

import { validarSoporte, nombreSeguro, rutaSoporte, escalaImagen, soportesDePeriodo, fmtTamano } from "./depuracion-trabajadores-calculo";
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

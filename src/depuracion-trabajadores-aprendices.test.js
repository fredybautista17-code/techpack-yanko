import {
  periodosDesdeFilas, revisarDesdeFilas, armarPersonas, fusionarPersona, aplicarRevision, separarPeriodo, filtrarPersonas,
  vinculoSugerido, vinculoMarcado, vinculoVigente, esAprendiz, tuvoAprendizaje, aprendizajeDe, filasAprendices, filasHistorial, VINCULACIONES,
} from "./depuracion-trabajadores-calculo";

beforeAll(() => { jest.useFakeTimers({ now: new Date("2026-12-12T12:00:00"), doNotFake: ["nextTick", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] }); });
afterAll(() => { jest.useRealTimers(); });

const fila = (o = {}) => ({ "Cédula": "1090000101", Nombre: "LAURA EJEMPLO", Empresa: "YANKO", "Código original": "YANKO", "Primer año": 2024, "Último año": 2025, Ingreso: "03/03/2024", Retiro: "30/11/2025", Estado: "", "Forma de pago (Contabilidad)": "FISCAL", "Área": "DISEÑO", Cargo: "APRENDIZ SENA", ...o });
const docDe = (filas) => armarPersonas(periodosDesdeFilas(filas), revisarDesdeFilas([]))[filas[0]["Cédula"]];
const aprendiz = () => docDe([fila()]);
const empleado = () => docDe([fila({ "Cédula": "37000202", Nombre: "MARIA EMPLEADA", Cargo: "OPERARIO", "Área": "CONFECCIÓN" })]);
const revisar = (doc, datos) => aplicarRevision(doc, doc.periodos[0].clave, { estado: "Confirmado", ingresoOk: "2024-03-03", retiroOk: "2025-11-30", ...datos }, "Xiomara", "2026-12-12T10:00:00Z");

test("sin marca, el cargo «aprendiz» o «SENA» sugiere Aprendiz SENA; otro cargo, Empleado", () => {
  const p = aprendiz().periodos[0];
  expect(vinculoMarcado(p)).toBe("");
  expect(vinculoSugerido(p)).toBe(true);
  expect(vinculoVigente(p)).toBe("Aprendiz SENA");
  expect(esAprendiz(p)).toBe(true);
  const e = empleado().periodos[0];
  expect(vinculoSugerido(e)).toBe(false);
  expect(vinculoVigente(e)).toBe("Empleado");
  expect(vinculoVigente({ cargo: "Practicante SENA - diseño" })).toBe("Aprendiz SENA");
  expect(vinculoVigente({ cargo: "Asesor de sensores" })).toBe("Empleado"); // «sena» dentro de otra palabra no cuenta
  expect(VINCULACIONES).toEqual(["Empleado", "Aprendiz SENA"]);
});

test("una marca explícita manda sobre la sugerencia", () => {
  const p = { ...aprendiz().periodos[0], vinculoOk: "Empleado" };
  expect(vinculoVigente(p)).toBe("Empleado");
  expect(vinculoSugerido(p)).toBe(false);
});

test("marcar Aprendiz SENA exige el área; con área guarda la marca y la anota en el registro de cambios", () => {
  const sinArea = docDe([fila({ "Área": "" })]);
  const mal = revisar(sinArea, { vinculo: "Aprendiz SENA" });
  expect(mal.ok).toBe(false);
  expect(mal.error).toMatch(/área/i);
  const bien = revisar(sinArea, { vinculo: "Aprendiz SENA", area: "DISEÑO" });
  expect(bien.ok).toBe(true);
  expect(bien.doc.periodos[0].vinculoOk).toBe("Aprendiz SENA");
  expect(bien.doc.periodos[0].areaOk).toBe("DISEÑO");
  const e = empleado();
  const r = revisar(e, { vinculo: "Aprendiz SENA", area: "CONFECCIÓN" });
  expect(r.doc.periodos[0].historialCambios.some((c) => c.campo === "Vinculación" && c.antes === "Empleado" && c.despues === "Aprendiz SENA")).toBe(true);
});

test("vinculación no válida se rechaza; sin tocar el campo, la marca se conserva; vacía vuelve a la sugerencia", () => {
  expect(revisar(aprendiz(), { vinculo: "Becario" }).ok).toBe(false);
  const marcado = revisar(aprendiz(), { vinculo: "Aprendiz SENA" }).doc;
  expect(marcado.periodos[0].vinculoOk).toBe("Aprendiz SENA");
  const otra = aplicarRevision(marcado, marcado.periodos[0].clave, { estado: "Corregido", ingresoOk: "2024-03-03", retiroOk: "2025-12-15", nota: "ajuste" }, "X", "t");
  expect(otra.ok).toBe(true);
  expect(otra.doc.periodos[0].vinculoOk).toBe("Aprendiz SENA"); // no se mandó `vinculo`: queda como estaba
  const limpia = aplicarRevision(marcado, marcado.periodos[0].clave, { estado: "Corregido", ingresoOk: "2024-03-03", retiroOk: "2025-11-30", vinculo: "" }, "X", "t").doc;
  expect(vinculoMarcado(limpia.periodos[0])).toBe("");
  expect(vinculoVigente(limpia.periodos[0])).toBe("Aprendiz SENA"); // sigue sugerido por el cargo
});

test("filtrar por aprendices y resumen para la lista", () => {
  const docs = [aprendiz(), empleado()];
  expect(tuvoAprendizaje(docs[0])).toBe(true);
  expect(tuvoAprendizaje(docs[1])).toBe(false);
  expect(filtrarPersonas(docs, { vinculo: "aprendiz" }).map((d) => d.nombre)).toEqual(["LAURA EJEMPLO"]);
  expect(filtrarPersonas(docs, {}).length).toBe(2);
  const ap = aprendizajeDe(docs[0]);
  expect(ap).toEqual({ tiene: true, areas: ["DISEÑO"], luegoEmpleado: false, sugerido: true });
  expect(aprendizajeDe(docs[1]).tiene).toBe(false);
});

test("aprendiz que luego es empleado: separar deja el 1.º aprendiz y el 2.º empleado; la lista y la hoja lo dicen", () => {
  const doc = docDe([fila({ "Último año": 2026, Retiro: "" })]);
  const r = separarPeriodo(doc, doc.periodos[0].clave, { retiroPrimero: "2024-12-31", ingresoSegundo: "2025-01-02", nota: "Pasó de aprendiz a empleado", cargoSegundo: "DISEÑADORA", areaSegundo: "DISEÑO" }, "Xiomara", "2026-12-12T10:00:00Z");
  expect(r.ok).toBe(true);
  const [p1, p2] = [...r.doc.periodos].sort((a, b) => String(a.ingreso).localeCompare(String(b.ingreso)));
  expect(vinculoVigente(p1)).toBe("Aprendiz SENA");
  expect(p1.vinculoOk).toBe("Aprendiz SENA");
  expect(p2.vinculoOk).toBe("Empleado");
  expect(vinculoVigente(p2)).toBe("Empleado");
  expect(aprendizajeDe(r.doc)).toMatchObject({ tiene: true, areas: ["DISEÑO"], luegoEmpleado: true });
  const filas = filasAprendices([r.doc]);
  expect(filas.length).toBe(1);
  expect(filas[0]).toMatchObject({ cedula: "1090000101", empresa: "Industrias Yanko", area: "DISEÑO", cargo: "APRENDIZ SENA", siguio: true });
  // vinculación elegida a mano al separar
  const r2 = separarPeriodo(doc, doc.periodos[0].clave, { retiroPrimero: "2024-12-31", ingresoSegundo: "2025-01-02", nota: "x", vinculoPrimero: "Empleado", vinculoSegundo: "Aprendiz SENA" }, "X", "t");
  expect(r2.ok).toBe(true);
  expect(r2.doc.periodos.map((p) => p.vinculoOk).sort()).toEqual(["Aprendiz SENA", "Empleado"]);
  expect(separarPeriodo(doc, doc.periodos[0].clave, { retiroPrimero: "2024-12-31", ingresoSegundo: "2025-01-02", nota: "x", vinculoSegundo: "Becario" }, "X", "t").ok).toBe(false);
});

test("la hoja Historial trae la vinculación y recargar la base no borra la marca", () => {
  const doc = revisar(aprendiz(), { vinculo: "Aprendiz SENA" }).doc;
  expect(filasHistorial([doc])[0].vinculo).toBe("Aprendiz SENA");
  expect(filasHistorial([empleado()])[0].vinculo).toBe("Empleado");
  const nueva = aprendiz();
  const f = fusionarPersona(doc, nueva, "2026-12-12");
  expect(f.doc.periodos[0].vinculoOk).toBe("Aprendiz SENA");
});

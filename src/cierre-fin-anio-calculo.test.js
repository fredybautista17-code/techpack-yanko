import {
  docVacio, normalizar, agregarArea, renombrarArea, quitarArea, agregarTarea, editarTarea, quitarTarea, marcarTarea, cambiarFechaLimite,
  puedeEditarTarea, puedeAdministrar, estadoFecha, resumen, ordenarPendientes, ordenarHechas, cerrarAnio, reabrirAnio, copiarDelAnterior, sumarAnios, esISO, AREAS_INICIALES,
} from "./cierre-fin-anio-calculo";

const base = () => {
  let d = docVacio(2026, AREAS_INICIALES);
  const add = (titulo, area, resp, fecha) => { const r = agregarTarea(d, { titulo, area, resp, fecha }, "Admin", "2026-12-01T10:00:00Z"); expect(r.ok).toBe(true); d = r.doc; return r.id; };
  const a = add("Mantenimiento de máquinas de coser", "Mantenimiento", "Yuli", "2026-12-20");
  const b = add("Limpieza profunda de la planta", "Limpieza", "Bodega", "2026-12-04");
  const c = add("Inventario físico de tela", "Inventarios", "Yuli", "2027-01-05");
  return { d, a, b, c };
};

test("documento nuevo: lista vacía, fecha límite 15 de enero del año siguiente", () => {
  const d = docVacio(2026);
  expect(d).toMatchObject({ anio: 2026, cerrado: false, areas: [], tareas: [], lim: "2027-01-15" });
  expect(normalizar(null, 2026).tareas).toEqual([]);
  expect(normalizar({ tareas: [{ id: "t4" }] }, 2026).siguienteId).toBe(5); // nunca repite el número de un item que ya existe
});

test("áreas: agregar, no repetir, renombrar mueve sus items, quitar solo si está vacía", () => {
  let d = docVacio(2026);
  expect(agregarArea(d, "  ").ok).toBe(false);
  d = agregarArea(d, "Seguridad").doc;
  expect(agregarArea(d, "seguridad").error).toMatch(/ya existe/);
  const t = agregarTarea(d, { titulo: "Revisar extintores", area: "Seguridad", resp: "Yuli" }, "A", "t");
  d = t.doc;
  expect(t.doc.tareas[0].fecha).toBe("2027-01-15"); // sin fecha: usa la límite del cierre
  d = renombrarArea(d, "Seguridad", "Seguridad y salud").doc;
  expect(d.areas).toEqual(["Seguridad y salud"]);
  expect(d.tareas[0].area).toBe("Seguridad y salud");
  expect(quitarArea(d, "Seguridad y salud").error).toMatch(/tiene 1 item/);
  d = quitarTarea(d, "t1").doc;
  expect(quitarArea(d, "Seguridad y salud").doc.areas).toEqual([]);
  expect(renombrarArea(d, "Nada", "X").ok).toBe(false);
});

test("items: validaciones, editar, marcar (quién y cuándo) y desmarcar", () => {
  const { d, a } = base();
  expect(agregarTarea(d, { titulo: "", area: "Limpieza" }, "A", "t").error).toMatch(/Escribe el item/);
  expect(agregarTarea(d, { titulo: "X", area: "NoExiste" }, "A", "t").error).toMatch(/área que exista/);
  expect(agregarTarea(d, { titulo: "X", area: "Limpieza", fecha: "31-12-2026" }, "A", "t").error).toMatch(/fecha/);
  const e = editarTarea(d, a, { titulo: "Mantenimiento general", area: "Limpieza", resp: "Bodega", fecha: "2026-12-22", nota: "con mecánicos" });
  expect(e.doc.tareas[0]).toMatchObject({ titulo: "Mantenimiento general", area: "Limpieza", resp: "Bodega", fecha: "2026-12-22", nota: "con mecánicos" });
  expect(editarTarea(d, a, { titulo: " " }).ok).toBe(false);
  const m = marcarTarea(d, a, true, "Yuli", "2026-12-03T09:00:00Z");
  expect(m.doc.tareas[0].hecha).toEqual({ por: "Yuli", cuando: "2026-12-03T09:00:00Z" });
  expect(marcarTarea(m.doc, a, false, "Yuli", "t").doc.tareas[0].hecha).toBeNull();
  expect(marcarTarea(d, "t99", true, "Y", "t").ok).toBe(false);
  expect(quitarTarea(d, "t99").ok).toBe(false);
  expect(cambiarFechaLimite(d, "2027-01-31").doc.lim).toBe("2027-01-31");
  expect(cambiarFechaLimite(d, "x").ok).toBe(false);
});

test("permisos: el administrador todo; el líder solo sus items", () => {
  const { d } = base();
  const yuli = { name: "Yuli" }, admin = { name: "Fredy", isAdmin: true }, otro = { name: "Otro" };
  const t = d.tareas[0]; // responsable Yuli
  expect(puedeEditarTarea(t, yuli)).toBe(true);
  expect(puedeEditarTarea(t, { name: " yuli " })).toBe(true);
  expect(puedeEditarTarea(t, otro)).toBe(false);
  expect(puedeEditarTarea(t, admin)).toBe(true);
  expect(puedeEditarTarea({ ...t, resp: "" }, otro)).toBe(false);
  expect(puedeEditarTarea(t, null)).toBe(false);
  expect(puedeAdministrar(admin)).toBe(true);
  expect(puedeAdministrar(yuli)).toBe(false);
});

test("estado de la fecha y resumen (hechas, pendientes, vencidas, por área)", () => {
  let { d, a, b } = base();
  const hoy = "2026-12-05";
  expect(estadoFecha(d.tareas[1], hoy)).toBe("vencida");   // 4 dic
  expect(estadoFecha(d.tareas[0], hoy)).toBe("normal");    // 20 dic (15 días)
  expect(estadoFecha({ ...d.tareas[0], fecha: "2026-12-12" }, hoy)).toBe("pronto");
  d = marcarTarea(d, b, true, "Bodega", "t").doc;
  expect(estadoFecha(d.tareas[1], hoy)).toBe("hecha");
  const r = resumen(d, hoy);
  expect(r).toMatchObject({ total: 3, hechas: 1, pendientes: 2, vencidas: 0, pct: 33, todoHecho: false });
  expect(r.porArea.Limpieza).toEqual({ total: 1, hechas: 1, pct: 100 });
  expect(r.porArea.Nómina).toEqual({ total: 0, hechas: 0, pct: 0 });
  expect(ordenarPendientes(d.tareas).map((t) => t.id)).toEqual([a, "t3"]);
  expect(ordenarHechas(d.tareas).map((t) => t.id)).toEqual([b]);
  expect(resumen(docVacio(2026), hoy).todoHecho).toBe(false);
});

test("cerrar: con todo hecho cierra; con pendientes exige nota; reabrir exige nota y queda el registro", () => {
  let { d, a, b, c } = base();
  expect(cerrarAnio(docVacio(2026), "", "A", "t").error).toMatch(/agrega al menos/);
  expect(cerrarAnio(d, "", "A", "t").error).toMatch(/Quedan 3 items sin marcar/);
  const cp = cerrarAnio(d, "Falta el inventario por falta de personal", "Fredy", "2026-12-30T10:00:00Z");
  expect(cp.doc.cerrado).toBe(true);
  expect(cp.doc.cierre).toMatchObject({ por: "Fredy", conPendientes: 3, nota: "Falta el inventario por falta de personal" });
  // cerrado: nada se puede cambiar
  expect(agregarTarea(cp.doc, { titulo: "X", area: "Limpieza" }, "A", "t").error).toMatch(/ya está cerrado/);
  expect(marcarTarea(cp.doc, a, true, "A", "t").ok).toBe(false);
  expect(agregarArea(cp.doc, "Nueva").ok).toBe(false);
  expect(editarTarea(cp.doc, a, { titulo: "Y" }).ok).toBe(false);
  expect(quitarTarea(cp.doc, a).ok).toBe(false);
  expect(cerrarAnio(cp.doc, "x", "A", "t").ok).toBe(false);
  expect(reabrirAnio(cp.doc, " ", "Fredy", "t").error).toMatch(/nota/);
  const re = reabrirAnio(cp.doc, "Faltó un item", "Fredy", "2027-01-02T08:00:00Z").doc;
  expect(re.cerrado).toBe(false);
  expect(re.reaperturas).toHaveLength(1);
  expect(re.reaperturas[0]).toMatchObject({ por: "Fredy", nota: "Faltó un item" });
  expect(re.reaperturas[0].cierreAnterior.conPendientes).toBe(3);
  expect(reabrirAnio(re, "x", "A", "t").ok).toBe(false);
  // con todo hecho no pide nota
  [a, b, c].forEach((id) => { d = marcarTarea(d, id, true, "A", "t").doc; });
  const todo = cerrarAnio(d, "", "Fredy", "t");
  expect(todo.ok).toBe(true);
  expect(todo.doc.cierre.conPendientes).toBe(0);
});

test("año nuevo: copia áreas e items sin marcar y con fechas del nuevo año (29 feb → 28 feb)", () => {
  let { d, a } = base();
  d = marcarTarea(d, a, true, "Yuli", "t").doc;
  d = agregarTarea(d, { titulo: "Bisiesto", area: "Contable", resp: "", fecha: "2028-02-29" }, "A", "t").doc;
  expect(copiarDelAnterior(docVacio(2026), 2027, "A", "t").ok).toBe(false);
  const n = copiarDelAnterior(d, 2027, "Fredy", "2027-01-03T10:00:00Z").doc;
  expect(n).toMatchObject({ anio: 2027, cerrado: false, lim: "2028-01-15", areas: AREAS_INICIALES });
  expect(n.tareas).toHaveLength(4);
  expect(n.tareas.every((t) => t.hecha === null)).toBe(true);
  expect(n.tareas[0].fecha).toBe("2027-12-20");
  expect(n.tareas[3].fecha).toBe("2029-02-28");
  expect(n.tareas[0].creado.copiadoDe).toBe(2026);
  expect(n.siguienteId).toBe(5);
  expect(agregarTarea(n, { titulo: "Nuevo", area: "Limpieza" }, "A", "t").id).toBe("t5"); // los ids no se repiten
  expect(sumarAnios("2026-12-20", 1)).toBe("2027-12-20");
  expect(esISO("2026-02-30")).toBe(false);
});

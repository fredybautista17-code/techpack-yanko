// ─── CIERRE DE FIN DE AÑO (Planeación) ───────────────────────────────────────
// (2026-12-10, a pedido de Fredy) Lista de pendientes para cerrar el año: áreas que el administrador crea
// (Mantenimiento, Limpieza, Inventarios, Nómina, Contable…) y items que se escriben y se marcan. Cada año tiene su lista
// (documento `cierre_fin_anio/{año}`), que se cierra con nota si quedan pendientes y se puede reabrir con nota.
// Todo es cálculo puro: cada función recibe el documento y devuelve { ok, error, doc }; no toca nada más de ATLAS.

export const COLECCION_CIERRE = "cierre_fin_anio";
export const AREAS_INICIALES = ["Mantenimiento", "Limpieza", "Inventarios", "Nómina", "Contable"];
export const MSG_CERRADO = "El cierre de este año ya está cerrado: pídele al administrador que lo reabra.";
export const DIAS_PRONTO = 10; // «pronto» = vence en los próximos 10 días

const txt = (v) => String(v == null ? "" : v).trim();
export const esISO = (f) => {
  const s = String(f || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; // rechaza 30 de febrero, 31 de abril…
};
const ok = (doc) => ({ ok: true, error: "", doc });
const mal = (error) => ({ ok: false, error, doc: null });

// Mismo día y mes en otro año (29 de febrero → 28).
export function sumarAnios(iso, n) {
  if (!esISO(iso)) return iso;
  const y = Number(iso.slice(0, 4)) + n, m = iso.slice(5, 7);
  let d = iso.slice(8, 10);
  if (m === "02" && d === "29") { const bis = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; if (!bis) d = "28"; }
  return `${String(y).padStart(4, "0")}-${m}-${d}`;
}
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

export function docVacio(anio, areas = []) {
  return { anio: Number(anio), cerrado: false, cierre: null, reaperturas: [], lim: `${Number(anio) + 1}-01-15`, areas: [...areas], tareas: [], siguienteId: 1 };
}
// Normaliza un documento leído de Firestore (por si faltan campos).
export function normalizar(d, anio) {
  const b = docVacio(anio);
  const x = { ...b, ...(d || {}) };
  x.areas = Array.isArray(x.areas) ? x.areas : [];
  x.tareas = Array.isArray(x.tareas) ? x.tareas : [];
  x.reaperturas = Array.isArray(x.reaperturas) ? x.reaperturas : [];
  const mayor = x.tareas.reduce((m, t) => { const n = Number(String(t.id || "").replace(/^t/, "")); return Number.isFinite(n) && n > m ? n : m; }, 0);
  x.siguienteId = Math.max(Number(x.siguienteId) || 1, mayor + 1, 1);
  return x;
}
const bloqueado = (doc) => !!doc.cerrado;
const tareaDe = (doc, id) => doc.tareas.find((t) => t.id === id);

// ─── Áreas ──────────────────────────────────────────────────────────────────
export function agregarArea(doc0, nombre) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  if (bloqueado(doc)) return mal(MSG_CERRADO);
  const n = txt(nombre);
  if (!n) return mal("Escribe el nombre del área.");
  if (doc.areas.some((a) => a.toLowerCase() === n.toLowerCase())) return mal("Esa área ya existe.");
  return ok({ ...doc, areas: [...doc.areas, n] });
}
export function renombrarArea(doc0, viejo, nuevo) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  if (bloqueado(doc)) return mal(MSG_CERRADO);
  const n = txt(nuevo);
  if (!doc.areas.includes(viejo)) return mal("No encuentro esa área.");
  if (!n) return mal("Escribe el nombre del área.");
  if (n !== viejo && doc.areas.some((a) => a.toLowerCase() === n.toLowerCase())) return mal("Ya hay un área con ese nombre.");
  return ok({ ...doc, areas: doc.areas.map((a) => (a === viejo ? n : a)), tareas: doc.tareas.map((t) => (t.area === viejo ? { ...t, area: n } : t)) });
}
export function quitarArea(doc0, nombre) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  if (bloqueado(doc)) return mal(MSG_CERRADO);
  if (!doc.areas.includes(nombre)) return mal("No encuentro esa área.");
  const n = doc.tareas.filter((t) => t.area === nombre).length;
  if (n) return mal(`El área «${nombre}» tiene ${n} ${n === 1 ? "item" : "items"}: muévelos o quítalos primero.`);
  return ok({ ...doc, areas: doc.areas.filter((a) => a !== nombre) });
}

// ─── Items ──────────────────────────────────────────────────────────────────
// datos: { titulo, area, resp, fecha?, nota? }. Si no viene fecha, usa la fecha límite del cierre.
export function agregarTarea(doc0, datos, usuario, cuando) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  if (bloqueado(doc)) return mal(MSG_CERRADO);
  const titulo = txt(datos && datos.titulo);
  if (!titulo) return mal("Escribe el item.");
  if (!doc.areas.includes(datos.area)) return mal("Escoge un área que exista.");
  const fecha = txt(datos.fecha) || doc.lim;
  if (!esISO(fecha)) return mal("La fecha límite no es válida.");
  const t = { id: `t${doc.siguienteId}`, titulo, area: datos.area, resp: txt(datos.resp), fecha, nota: txt(datos.nota), hecha: null, creado: { por: usuario || "", cuando: cuando || "" } };
  return { ...ok({ ...doc, tareas: [...doc.tareas, t], siguienteId: doc.siguienteId + 1 }), id: t.id };
}
export function editarTarea(doc0, id, datos) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  if (bloqueado(doc)) return mal(MSG_CERRADO);
  const t = tareaDe(doc, id);
  if (!t) return mal("No encuentro ese item.");
  const titulo = datos.titulo !== undefined ? txt(datos.titulo) : t.titulo;
  if (!titulo) return mal("Escribe el item.");
  const area = datos.area !== undefined ? datos.area : t.area;
  if (!doc.areas.includes(area)) return mal("Escoge un área que exista.");
  const fecha = datos.fecha !== undefined ? txt(datos.fecha) : t.fecha;
  if (!esISO(fecha)) return mal("La fecha límite no es válida.");
  const n = { ...t, titulo, area, fecha, resp: datos.resp !== undefined ? txt(datos.resp) : t.resp, nota: datos.nota !== undefined ? txt(datos.nota) : t.nota };
  return ok({ ...doc, tareas: doc.tareas.map((x) => (x.id === id ? n : x)) });
}
export function quitarTarea(doc0, id) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  if (bloqueado(doc)) return mal(MSG_CERRADO);
  if (!tareaDe(doc, id)) return mal("No encuentro ese item.");
  return ok({ ...doc, tareas: doc.tareas.filter((x) => x.id !== id) });
}
export function marcarTarea(doc0, id, hecho, usuario, cuando) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  if (bloqueado(doc)) return mal(MSG_CERRADO);
  const t = tareaDe(doc, id);
  if (!t) return mal("No encuentro ese item.");
  const n = { ...t, hecha: hecho ? { por: usuario || "", cuando: cuando || "" } : null };
  return ok({ ...doc, tareas: doc.tareas.map((x) => (x.id === id ? n : x)) });
}
export function cambiarFechaLimite(doc0, fecha) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  if (bloqueado(doc)) return mal(MSG_CERRADO);
  if (!esISO(fecha)) return mal("La fecha límite no es válida.");
  return ok({ ...doc, lim: fecha });
}

// ─── Permisos: el administrador todo; un líder solo marca y edita los items donde él es el responsable ─────────────
export const nombreUsuario = (u) => txt(u && (u.name || u.nombre || u.username));
export const puedeEditarTarea = (t, usuario) => !!usuario && (!!usuario.isAdmin || (!!t.resp && txt(t.resp).toLowerCase() === nombreUsuario(usuario).toLowerCase()));
export const puedeAdministrar = (usuario) => !!usuario && !!usuario.isAdmin; // áreas, quitar items, cerrar, reabrir, copiar

// ─── Estado de cada item y resumen ───────────────────────────────────────────
export function estadoFecha(t, hoy) {
  if (t.hecha) return "hecha";
  if (!esISO(t.fecha) || !esISO(hoy)) return "normal";
  if (t.fecha < hoy) return "vencida";
  return diasEntre(hoy, t.fecha) <= DIAS_PRONTO ? "pronto" : "normal";
}
export function resumen(doc0, hoy) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  const ts = doc.tareas;
  const hechas = ts.filter((t) => t.hecha).length;
  const vencidas = ts.filter((t) => estadoFecha(t, hoy) === "vencida").length;
  const porArea = {};
  doc.areas.forEach((a) => { const x = ts.filter((t) => t.area === a); const h = x.filter((t) => t.hecha).length; porArea[a] = { total: x.length, hechas: h, pct: x.length ? Math.round((h * 100) / x.length) : 0 }; });
  return { total: ts.length, hechas, pendientes: ts.length - hechas, vencidas, pct: ts.length ? Math.round((hechas * 100) / ts.length) : 0, todoHecho: ts.length > 0 && hechas === ts.length, porArea };
}
export const ordenarPendientes = (ts) => [...ts].filter((t) => !t.hecha).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.titulo.localeCompare(b.titulo, "es")));
export const ordenarHechas = (ts) => [...ts].filter((t) => t.hecha).sort((a, b) => String(b.hecha.cuando || "").localeCompare(String(a.hecha.cuando || "")));

// ─── Cerrar / reabrir ───────────────────────────────────────────────────────
export function cerrarAnio(doc0, nota, usuario, cuando) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  if (bloqueado(doc)) return mal("Este año ya está cerrado.");
  if (!doc.tareas.length) return mal("No hay items en la lista: agrega al menos uno antes de cerrar.");
  const pend = doc.tareas.filter((t) => !t.hecha).length;
  if (pend && !txt(nota)) return mal(`Quedan ${pend} ${pend === 1 ? "item sin marcar" : "items sin marcar"}: marca todo o escribe una nota de por qué se cierra con pendientes.`);
  return ok({ ...doc, cerrado: true, cierre: { por: usuario || "", cuando: cuando || "", conPendientes: pend, nota: txt(nota) } });
}
export function reabrirAnio(doc0, nota, usuario, cuando) {
  const doc = normalizar(doc0, doc0 && doc0.anio);
  if (!doc.cerrado) return mal("Este año no está cerrado.");
  if (!txt(nota)) return mal("Escribe la nota de por qué se reabre.");
  return ok({ ...doc, cerrado: false, cierre: null, reaperturas: [...doc.reaperturas, { por: usuario || "", cuando: cuando || "", nota: txt(nota), cierreAnterior: doc.cierre || null }] });
}

// ─── Año nuevo: copiar áreas e items del año anterior (sin marcar y con las fechas pasadas al nuevo año) ───────────────
export function copiarDelAnterior(docAnterior, anio, usuario, cuando) {
  const prev = normalizar(docAnterior, docAnterior && docAnterior.anio);
  if (!prev.areas.length && !prev.tareas.length) return mal("El año anterior no tiene nada que copiar.");
  const salto = Number(anio) - Number(prev.anio || Number(anio) - 1);
  let doc = { ...docVacio(anio, prev.areas), lim: sumarAnios(prev.lim, salto) };
  doc.tareas = prev.tareas.map((t, i) => ({ id: `t${i + 1}`, titulo: t.titulo, area: t.area, resp: t.resp, fecha: sumarAnios(t.fecha, salto), nota: t.nota, hecha: null, creado: { por: usuario || "", cuando: cuando || "", copiadoDe: Number(prev.anio) } }));
  doc.siguienteId = doc.tareas.length + 1;
  return ok(doc);
}

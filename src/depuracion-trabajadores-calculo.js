// Depuración de trabajadores (2026-12-04, a pedido de Fredy): historial laboral por año y empresa (Indutex / Industrias Yanko)
// para certificaciones laborales. Lógica pura (sin Firebase ni React) para poder probarla.
//
// Colección `nomina_depuracion_personas/{cédula}`: una persona por documento.
//   { cedula, nombre, anioMin, anioMax,
//     periodos: [{ clave, empresa, codigoOriginal, primerAnio, ultimoAnio, ingreso, retiro, estadoBase, formaPago, area, cargo, fuentes, observaciones,
//                  revision: { estado, ingresoOk, retiroOk, evidencia, nota, por, cuando } }],
//     revisar:  [{ id, anio, empresa, texto, fuente, estado, nota }] }
// Regla de oro: la base que sube el administrador (Contabilidad) NUNCA pisa lo que la persona que depura ya confirmó o corrigió.

export const EMPRESAS = { INDUTEX: "Indutex", YANKO: "Industrias Yanko" };
export const ESTADOS_PERIODO = ["Pendiente", "Confirmado", "Corregido", "No se pudo confirmar"];
export const nombreEmpresa = (c) => EMPRESAS[c] || c || "—";

const p2 = (n) => String(n).padStart(2, "0");
const sinAcentos = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function normEmpresa(v) {
  const s = sinAcentos(v);
  if (s.includes("indutex")) return "INDUTEX";
  if (/yanko|yanco/.test(s)) return "YANKO";
  return String(v == null ? "" : v).trim().toUpperCase();
}

export function normCedula(c) {
  return String(c == null ? "" : c).trim().replace(/\.0+$/, "").replace(/[.\s]/g, "").toUpperCase();
}
export const idPersona = (cedula) => normCedula(cedula).replace(/[\/\\#?[\]]/g, "_");

function fechaValida(a, m, d) {
  const y = Number(a), mo = Number(m), da = Number(d);
  const t = new Date(Date.UTC(y, mo - 1, da));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== da) return "";
  return `${y}-${p2(mo)}-${p2(da)}`;
}
// Acepta Date, número de serie de Excel, «aaaa-mm-dd» o «dd/mm/aaaa». Devuelve «aaaa-mm-dd» o "".
export function aISO(v) {
  if (v == null || v === "") return "";
  if (v instanceof Date) return isNaN(v) ? "" : `${v.getFullYear()}-${p2(v.getMonth() + 1)}-${p2(v.getDate())}`;
  if (typeof v === "number") {
    if (v < 20000 || v > 80000) return "";
    return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return fechaValida(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (m) return fechaValida(m[3], m[2], m[1]);
  return "";
}
export const fmtFecha = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");

const num = (v) => { const n = parseInt(String(v == null ? "" : v).trim(), 10); return Number.isFinite(n) && n > 1900 && n < 2200 ? n : null; };
const txt = (v) => String(v == null ? "" : v).trim();

function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// Lee una fila de hoja (objeto con los encabezados del Excel) sin depender de mayúsculas ni tildes.
function campo(fila, ...nombres) {
  const mapa = {};
  Object.keys(fila || {}).forEach((k) => { mapa[sinAcentos(k)] = fila[k]; });
  for (const n of nombres) { const v = mapa[sinAcentos(n)]; if (v !== undefined && v !== "") return v; }
  return "";
}

export const clavePeriodo = (empresa, primerAnio) => `${empresa}|${primerAnio || ""}`;

// Hoja «Períodos» del Excel → lista de períodos base. Se ignoran las filas sin cédula, sin empresa o sin primer año.
export function periodosDesdeFilas(filas) {
  const salida = [];
  (filas || []).forEach((f) => {
    const cedula = normCedula(campo(f, "Cédula", "Cedula"));
    const empresa = normEmpresa(campo(f, "Empresa"));
    const primerAnio = num(campo(f, "Primer año", "Primer anio"));
    if (!cedula || !empresa || !primerAnio) return;
    const ultimo = num(campo(f, "Último año", "Ultimo anio")) || primerAnio;
    salida.push({
      cedula, nombre: txt(campo(f, "Nombre")), clave: clavePeriodo(empresa, primerAnio), empresa,
      codigoOriginal: txt(campo(f, "Código original", "Codigo original")), primerAnio, ultimoAnio: Math.max(ultimo, primerAnio),
      ingreso: aISO(campo(f, "Ingreso")), retiro: aISO(campo(f, "Retiro")), estadoBase: txt(campo(f, "Estado")),
      formaPago: txt(campo(f, "Forma de pago (Contabilidad)", "Forma de pago")), area: txt(campo(f, "Área", "Area")), cargo: txt(campo(f, "Cargo")),
      fuentes: txt(campo(f, "Fuentes")), observaciones: txt(campo(f, "Observaciones")),
    });
  });
  return salida;
}

// Hoja «Por revisar» → lista de cosas que Xiomara debe aclarar.
export function revisarDesdeFilas(filas) {
  const salida = [];
  (filas || []).forEach((f) => {
    const cedula = normCedula(campo(f, "Cédula", "Cedula"));
    const texto = txt(campo(f, "Qué revisar", "Que revisar"));
    if (!cedula || !texto) return;
    const anio = num(campo(f, "Año", "Anio"));
    const empresa = normEmpresa(campo(f, "Empresa"));
    salida.push({ cedula, nombre: txt(campo(f, "Nombre")), id: hash(`${anio || ""}|${empresa}|${texto}`), anio, empresa, texto, fuente: txt(campo(f, "Fuente")) });
  });
  return salida;
}

const CAMPOS_BASE = ["empresa", "codigoOriginal", "primerAnio", "ultimoAnio", "ingreso", "retiro", "estadoBase", "formaPago", "area", "cargo", "fuentes", "observaciones"];
const pickBase = (p) => { const o = {}; CAMPOS_BASE.forEach((c) => { o[c] = p[c] == null ? "" : p[c]; }); return o; };
export const revisionVacia = () => ({ estado: "Pendiente", ingresoOk: "", retiroOk: "", evidencia: "", nota: "", por: "", cuando: "" });

function derivados(doc) {
  const ps = doc.periodos || [];
  const anios = ps.flatMap((p) => [p.primerAnio, p.ultimoAnio]).filter(Boolean);
  return { ...doc, anioMin: anios.length ? Math.min(...anios) : null, anioMax: anios.length ? Math.max(...anios) : null };
}
const ordenarPeriodos = (ps) => [...ps].sort((a, b) => (a.primerAnio || 0) - (b.primerAnio || 0) || String(a.empresa).localeCompare(String(b.empresa)));

// Agrupa períodos y pendientes por persona: { [idPersona]: { cedula, nombre, periodos, revisar } }.
export function armarPersonas(periodos, revisar) {
  const mapa = {};
  const dame = (cedula, nombre) => {
    const id = idPersona(cedula);
    if (!mapa[id]) mapa[id] = { cedula, nombre: nombre || "", periodos: [], revisar: [] };
    if (!mapa[id].nombre && nombre) mapa[id].nombre = nombre;
    return mapa[id];
  };
  (periodos || []).forEach((p) => { const { cedula, nombre, ...base } = p; dame(cedula, nombre).periodos.push(base); });
  (revisar || []).forEach((r) => { const { cedula, nombre, ...item } = r; dame(cedula, nombre).revisar.push({ ...item, estado: "Pendiente", nota: "" }); });
  return mapa;
}

// Une lo que trae el Excel (`nueva`) con lo que ya hay guardado (`existente`) SIN pisar la revisión.
export function fusionarPersona(existente, nueva) {
  const prev = existente || {};
  const porClave = new Map((prev.periodos || []).map((p) => [p.clave, p]));
  const vistos = new Set();
  let nuevos = 0, actualizados = 0;
  const periodos = [];
  (nueva.periodos || []).forEach((b) => {
    vistos.add(b.clave);
    const ant = porClave.get(b.clave);
    if (ant) {
      if (CAMPOS_BASE.some((c) => (ant[c] == null ? "" : ant[c]) !== (b[c] == null ? "" : b[c]))) actualizados++;
      periodos.push({ ...ant, ...pickBase(b) });
    } else {
      nuevos++;
      periodos.push({ clave: b.clave, ...pickBase(b), revision: revisionVacia() });
    }
  });
  (prev.periodos || []).forEach((p) => { if (!vistos.has(p.clave)) periodos.push(p); });
  const itemsPrev = new Map((prev.revisar || []).map((r) => [r.id, r]));
  const idsNuevos = new Set();
  let revisarNuevos = 0;
  const revisar = [];
  (nueva.revisar || []).forEach((r) => {
    idsNuevos.add(r.id);
    const ant = itemsPrev.get(r.id);
    if (ant) revisar.push({ ...ant, anio: r.anio, empresa: r.empresa, texto: r.texto, fuente: r.fuente });
    else { revisarNuevos++; revisar.push({ id: r.id, anio: r.anio, empresa: r.empresa, texto: r.texto, fuente: r.fuente, estado: "Pendiente", nota: "" }); }
  });
  (prev.revisar || []).forEach((r) => { if (!idsNuevos.has(r.id)) revisar.push(r); });
  const nombre = nueva.nombre || prev.nombre || "";
  const doc = derivados({ cedula: nueva.cedula || prev.cedula, nombre, periodos: ordenarPeriodos(periodos), revisar });
  const cambio = !existente || nuevos > 0 || actualizados > 0 || revisarNuevos > 0 || nombre !== (prev.nombre || "");
  return { doc, nuevos, actualizados, revisarNuevos, cambio };
}

// Plan de carga: qué documentos escribir y el resumen para mostrar antes de confirmar.
export function planCarga(existentes, personasNuevas) {
  const escribir = [];
  const resumen = { personas: 0, personasNuevas: 0, personasConCambios: 0, sinCambios: 0, periodosNuevos: 0, periodosActualizados: 0, revisarNuevos: 0 };
  Object.keys(personasNuevas || {}).forEach((id) => {
    resumen.personas++;
    const r = fusionarPersona((existentes || {})[id], personasNuevas[id]);
    if (!r.cambio) { resumen.sinCambios++; return; }
    if (!(existentes || {})[id]) resumen.personasNuevas++; else resumen.personasConCambios++;
    resumen.periodosNuevos += r.nuevos; resumen.periodosActualizados += r.actualizados; resumen.revisarNuevos += r.revisarNuevos;
    escribir.push({ id, doc: r.doc });
  });
  return { escribir, resumen };
}

// ---- ATLAS (trabajadores de la ficha de Nómina) ----
// Quién estuvo con nosotros en el año `anio`: sin retiro, o con retiro dentro/después de ese año.
export function trabajadoresDelAnio(trabajadores, anio) {
  return (trabajadores || []).filter((t) => {
    if (!t || !normCedula(t.cedula)) return false;
    const ret = aISO(t.fechaRetiro);
    if (ret) return Number(ret.slice(0, 4)) >= anio;
    return t.activo !== false;
  });
}
export function periodoDesdeAtlas(t, anio) {
  const ingreso = aISO(t.fechaIngreso);
  const retiro = aISO(t.fechaRetiro);
  const empresa = normEmpresa(t.empleador) || "YANKO";
  const primerAnio = Math.min(anio, ingreso ? Number(ingreso.slice(0, 4)) : anio);
  return { clave: clavePeriodo(empresa, primerAnio), empresa, codigoOriginal: txt(t.empleador), primerAnio, ultimoAnio: anio, ingreso, retiro, estadoBase: "", formaPago: txt(t.tipoNomina), area: txt(t.area), cargo: txt(t.zona || t.cargo), fuentes: "ATLAS (ficha del trabajador)", observaciones: "" };
}
// Personas de ATLAS del año que aún no están en la base: se crean con un período tomado de la ficha.
export function personasNuevasDesdeAtlas(trabajadores, anio, existentes) {
  const salida = {};
  trabajadoresDelAnio(trabajadores, anio).forEach((t) => {
    const id = idPersona(t.cedula);
    if ((existentes || {})[id] || salida[id]) return;
    salida[id] = { cedula: normCedula(t.cedula), nombre: txt(t.nombre), periodos: [periodoDesdeAtlas(t, anio)], revisar: [] };
  });
  return salida;
}
export function indexarAtlas(trabajadores) {
  const m = {};
  (trabajadores || []).forEach((t) => { const id = idPersona(t && t.cedula); if (id) m[id] = t; });
  return m;
}

// ---- Revisión de Xiomara ----
// Fechas que valen hoy para un período: lo confirmado/corregido manda; si no, la base.
export function fechasVigentes(p) {
  const r = (p && p.revision) || {};
  if (r.estado === "Confirmado" || r.estado === "Corregido") return { ingreso: r.ingresoOk || p.ingreso || "", retiro: r.retiroOk || "" };
  return { ingreso: (p && p.ingreso) || "", retiro: (p && p.retiro) || "" };
}

function reemplazarPeriodo(doc, clave, fn) {
  return derivados({ ...doc, periodos: (doc.periodos || []).map((p) => (p.clave === clave ? fn(p) : p)) });
}

// datos: { estado, ingresoOk, retiroOk, evidencia, nota } (fechas «aaaa-mm-dd»). Devuelve { ok, error, doc }.
export function aplicarRevision(doc, clave, datos, usuario, cuando) {
  const p = (doc.periodos || []).find((x) => x.clave === clave);
  if (!p) return { ok: false, error: "No encuentro ese período." };
  const estado = datos.estado;
  if (!ESTADOS_PERIODO.includes(estado) || estado === "Pendiente") return { ok: false, error: "Estado no válido." };
  const ingresoOk = datos.ingresoOk ? aISO(datos.ingresoOk) : "";
  const retiroOk = datos.retiroOk ? aISO(datos.retiroOk) : "";
  if (datos.ingresoOk && !ingresoOk) return { ok: false, error: "La fecha de ingreso no es válida." };
  if (datos.retiroOk && !retiroOk) return { ok: false, error: "La fecha de retiro no es válida." };
  const nota = txt(datos.nota), evidencia = txt(datos.evidencia);
  if (estado === "No se pudo confirmar") {
    if (!nota) return { ok: false, error: "Escribe en la nota por qué no se pudo confirmar." };
  } else {
    const ing = ingresoOk || p.ingreso;
    if (!ing) return { ok: false, error: "Falta la fecha de ingreso: escríbela para poder confirmar." };
    if (retiroOk && retiroOk < ing) return { ok: false, error: "El retiro no puede ser anterior al ingreso." };
  }
  const nuevo = reemplazarPeriodo(doc, clave, (x) => ({
    ...x,
    revision: { estado, ingresoOk: estado === "No se pudo confirmar" ? (ingresoOk || "") : (ingresoOk || x.ingreso || ""), retiroOk, evidencia, nota, por: usuario || "", cuando: cuando || "" },
  }));
  return { ok: true, error: "", doc: nuevo };
}

// «Confirmar persona»: da por buenos todos los períodos pendientes con la fecha de la base y resuelve los avisos.
export function confirmarPersona(doc, usuario, cuando) {
  const sinIngreso = (doc.periodos || []).filter((p) => (!p.revision || p.revision.estado === "Pendiente") && !p.ingreso);
  if (sinIngreso.length) return { ok: false, error: `Falta la fecha de ingreso de ${sinIngreso.map((p) => `${nombreEmpresa(p.empresa)} ${p.primerAnio}`).join(", ")}: escríbela y usa «Guardar corrección».`, doc };
  const periodos = (doc.periodos || []).map((p) => (!p.revision || p.revision.estado === "Pendiente"
    ? { ...p, revision: { estado: "Confirmado", ingresoOk: p.ingreso, retiroOk: p.retiro || "", evidencia: (p.revision && p.revision.evidencia) || "", nota: (p.revision && p.revision.nota) || "", por: usuario || "", cuando: cuando || "" } }
    : p));
  const revisar = (doc.revisar || []).map((r) => (r.estado === "Pendiente" ? { ...r, estado: "Resuelto" } : r));
  return { ok: true, error: "", doc: derivados({ ...doc, periodos, revisar }) };
}

export function resolverAviso(doc, id, nota) {
  return { ...doc, revisar: (doc.revisar || []).map((r) => (r.id === id ? { ...r, estado: "Resuelto", nota: txt(nota) || r.nota || "" } : r)) };
}

// confirmado | no_confirmado | por_revisar | pendiente
export function estadoPersona(doc) {
  const ps = (doc && doc.periodos) || [];
  const hayAvisos = ((doc && doc.revisar) || []).some((r) => r.estado !== "Resuelto");
  const pend = ps.filter((p) => !p.revision || p.revision.estado === "Pendiente");
  if (ps.length && !pend.length && !hayAvisos) return ps.some((p) => p.revision.estado === "No se pudo confirmar") ? "no_confirmado" : "confirmado";
  if (hayAvisos) return "por_revisar";
  return "pendiente";
}
export const ROTULO_ESTADO = { confirmado: "Confirmado", no_confirmado: "No se pudo confirmar", por_revisar: "Por revisar", pendiente: "Pendiente" };
const ORDEN_ESTADO = { por_revisar: 0, pendiente: 1, no_confirmado: 2, confirmado: 3 };

export function filtrarPersonas(docs, { texto = "", anio = "", empresa = "", estado = "" } = {}) {
  const t = sinAcentos(texto);
  const a = anio ? Number(anio) : null;
  return (docs || [])
    .filter((d) => {
      if (t && !(sinAcentos(d.nombre).includes(t) || String(d.cedula || "").toLowerCase().includes(t))) return false;
      if (a && !(d.periodos || []).some((p) => p.primerAnio <= a && a <= p.ultimoAnio)) return false;
      if (empresa && !(d.periodos || []).some((p) => p.empresa === empresa)) return false;
      if (estado && estadoPersona(d) !== estado) return false;
      return true;
    })
    .sort((x, y) => ORDEN_ESTADO[estadoPersona(x)] - ORDEN_ESTADO[estadoPersona(y)] || String(x.nombre).localeCompare(String(y.nombre)));
}

export function aniosDisponibles(docs) {
  const s = new Set();
  (docs || []).forEach((d) => (d.periodos || []).forEach((p) => { for (let y = p.primerAnio; y <= p.ultimoAnio; y++) s.add(y); }));
  return [...s].sort((a, b) => b - a);
}

// Línea de tiempo: un casillero por año con la(s) empresa(s) de ese año.
export function lineaDeTiempo(doc) {
  if (!doc || !doc.anioMin) return [];
  const salida = [];
  for (let y = doc.anioMin; y <= doc.anioMax; y++) {
    const empresas = [...new Set((doc.periodos || []).filter((p) => p.primerAnio <= y && y <= p.ultimoAnio).map((p) => p.empresa))];
    salida.push({ anio: y, empresas });
  }
  return salida;
}

// Cambios de empresa entre períodos seguidos (traslados).
export function traslados(doc) {
  const ps = ordenarPeriodos((doc && doc.periodos) || []);
  const salida = [];
  for (let i = 1; i < ps.length; i++) if (ps[i].empresa !== ps[i - 1].empresa) salida.push({ de: ps[i - 1].empresa, a: ps[i].empresa, anio: ps[i].primerAnio });
  return salida;
}

// Filas para el Excel: una por período (fechas vigentes) y otra por persona-año.
export function filasHistorial(docs) {
  const salida = [];
  (docs || []).forEach((d) => (d.periodos || []).forEach((p) => {
    const v = fechasVigentes(p), r = p.revision || {};
    salida.push({ cedula: d.cedula, nombre: d.nombre, empresa: nombreEmpresa(p.empresa), primerAnio: p.primerAnio, ultimoAnio: p.ultimoAnio, ingreso: v.ingreso, retiro: v.retiro, estado: r.estado || "Pendiente", evidencia: r.evidencia || "", nota: r.nota || "", por: r.por || "", cuando: r.cuando || "", fuentes: p.fuentes || "" });
  }));
  return salida;
}
export function filasPorAnio(docs) {
  const salida = [];
  (docs || []).forEach((d) => (d.periodos || []).forEach((p) => {
    const v = fechasVigentes(p), r = p.revision || {};
    for (let y = p.primerAnio; y <= p.ultimoAnio; y++) salida.push({ anio: y, empresa: nombreEmpresa(p.empresa), cedula: d.cedula, nombre: d.nombre, ingreso: v.ingreso, retiro: v.retiro, estado: r.estado || "Pendiente" });
  }));
  return salida.sort((a, b) => a.anio - b.anio || String(a.nombre).localeCompare(String(b.nombre)));
}

// ─── Soportes (fotos / PDF de liquidaciones) por período — 2da entrega (2026-12-04) ───────────────────────────────
export const TIPOS_SOPORTE = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const MAX_FOTO_ORIGINAL = 25 * 1024 * 1024; // la foto se reduce antes de subirla
export const MAX_PDF = 10 * 1024 * 1024;
// Valida un archivo elegido ({name,type,size}). Devuelve { ok } o { ok:false, error }.
export function validarSoporte(f) {
  const tipo = String((f && f.type) || "").toLowerCase();
  const nombre = (f && f.name) || "archivo";
  const esImg = tipo.startsWith("image/");
  if (!(tipo === "application/pdf" || esImg)) return { ok: false, error: `«${nombre}» no es una foto ni un PDF.` };
  if (tipo === "application/pdf" && f.size > MAX_PDF) return { ok: false, error: `«${nombre}» pesa más de 10 MB. Sube un PDF más liviano.` };
  if (esImg && f.size > MAX_FOTO_ORIGINAL) return { ok: false, error: `«${nombre}» es una foto demasiado pesada (más de 25 MB).` };
  if (!(f.size > 0)) return { ok: false, error: `«${nombre}» está vacío.` };
  return { ok: true };
}
// Nombre apto para una ruta de Storage (sin tildes, espacios ni símbolos raros).
export function nombreSeguro(nombre) {
  const base = String(nombre || "archivo").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return (base || "archivo").slice(-80);
}
export function rutaSoporte(cedula, nombre, ahoraMs) {
  return `depuracion_soportes/${normCedula(cedula) || "sin_cedula"}/${ahoraMs}_${nombreSeguro(nombre)}`;
}
// Tamaño al que se reduce una foto (lado mayor máx. `max`); nunca la agranda.
export function escalaImagen(w, h, max = 1800) {
  const m = Math.max(w, h);
  if (!(m > max)) return { w, h };
  const k = max / m;
  return { w: Math.round(w * k), h: Math.round(h * k) };
}
// Soportes de UN período de UNA persona, más recientes primero.
export function soportesDePeriodo(soportes, personaId, periodoClave) {
  return (soportes || []).filter((s) => s.personaId === personaId && s.periodoClave === periodoClave)
    .sort((a, b) => String(b.subidoEn || "").localeCompare(String(a.subidoEn || "")));
}
export function fmtTamano(bytes) {
  const n = Number(bytes) || 0;
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

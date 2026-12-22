// Depuración de trabajadores (2026-12-04, a pedido de Fredy): historial laboral por año y empresa (Indutex / Industrias Yanko)
// para certificaciones laborales. Lógica pura (sin Firebase ni React) para poder probarla.
//
// Colección `nomina_depuracion_personas/{cédula}`: una persona por documento.
//   { cedula, nombre, anioMin, anioMax,
//     periodos: [{ clave, empresa, codigoOriginal, primerAnio, ultimoAnio, ingreso, retiro, estadoBase, formaPago, area, cargo, fuentes, observaciones,
//                  tipoNominaOk / cargoOk / areaOk / empresaOk (correcciones de quien depura, en campos APARTE: la base original nunca se sobrescribe; null o vacío = sin corrección),
//                  baseOriginal (copia de lo que dijo la base, solo si el período se separó), historialCambios [{ cuando, por, campo, antes, despues, marca }] (solo se agrega), origen ("Manual" | "Separado"; vacío = viene de la base), creado (true si se agregó a mano),
//                  revision: { estado, ingresoOk, retiroOk, evidencia, nota, por, cuando } }],
//     revisar:  [{ id, anio, empresa, texto, fuente, estado, nota }],
//     aprobacion: { por, cuando } | null   (trabajador aprobado = depuración terminada y bloqueada), historialAprobacion: [{ accion, por, cuando, nota }] }
// Regla de oro: la base que sube el administrador (Contabilidad) NUNCA pisa lo que la persona que depura ya confirmó o corrigió.

export const EMPRESAS = { INDUTEX: "Indutex", YANKO: "Industrias Yanko" };
export const ESTADOS_PERIODO = ["Pendiente", "Confirmado", "Corregido", "No se pudo confirmar"];
export const nombreEmpresa = (c) => EMPRESAS[c] || c || "—";
// Tipos de nómina (mismos nombres que ATLAS). La forma de pago de la base se interpreta sola; quien depura puede corregirla.
export const TIPOS_NOMINA = ["Fiscal", "Fiscal Destajo", "Destajo", "Prestación de Servicios"];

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
// Si al recargar la base cambia un dato original, se anota en el registro del período (la corrección de quien depura no se pisa).
const ETQ_BASE = { ingreso: "Ingreso (base)", retiro: "Retiro (base)", formaPago: "Forma de pago (base)", area: "Área (base)", cargo: "Cargo (base)", ultimoAnio: "Último año (base)" };
const vTxt = (v) => (v == null || v === "" ? "—" : String(v));
function cambiosDeBase(ant, b, cuando) {
  return Object.keys(ETQ_BASE)
    .filter((c) => (ant[c] == null ? "" : ant[c]) !== (b[c] == null ? "" : b[c]))
    .map((c) => ({ cuando: cuando || "", por: "Sistema", campo: ETQ_BASE[c], antes: vTxt(ant[c]), despues: vTxt(b[c]), marca: "cambió en la base" }));
}
export const revisionVacia = () => ({ estado: "Pendiente", ingresoOk: "", retiroOk: "", evidencia: "", nota: "", por: "", cuando: "" });

function derivados(doc) {
  const ps = doc.periodos || [];
  const anios = ps.flatMap((p) => { const a = aniosVigentes(p); return [a.primero, a.ultimo]; }).filter(Boolean);
  return { ...doc, anioMin: anios.length ? Math.min(...anios) : null, anioMax: anios.length ? Math.max(...anios) : null };
}
const ordenarPeriodos = (ps) => [...ps].sort((a, b) => (aniosVigentes(a).primero || 0) - (aniosVigentes(b).primero || 0) || String(empresaVigente(a)).localeCompare(String(empresaVigente(b))));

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
export function fusionarPersona(existente, nueva, cuando = "") {
  const prev = existente || {};
  if (prev.aprobacion) return { doc: prev, nuevos: 0, actualizados: 0, revisarNuevos: 0, cambio: false }; // aprobado: la base no lo toca
  const porClave = new Map((prev.periodos || []).map((p) => [p.clave, p]));
  const vistos = new Set();
  let nuevos = 0, actualizados = 0;
  const periodos = [];
  (nueva.periodos || []).forEach((b) => {
    vistos.add(b.clave);
    const ant = porClave.get(b.clave);
    if (ant) {
      if (ant.origen) { periodos.push(ant); return; } // agregado o separado a mano: la base no lo pisa
      if (CAMPOS_BASE.some((c) => (ant[c] == null ? "" : ant[c]) !== (b[c] == null ? "" : b[c]))) actualizados++;
      const bitacora = cambiosDeBase(ant, b, cuando);
      periodos.push({ ...ant, ...pickBase(b), ...(bitacora.length ? { historialCambios: [...(ant.historialCambios || []), ...bitacora] } : {}) });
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
  const doc = derivados({ cedula: nueva.cedula || prev.cedula, nombre, periodos: ordenarPeriodos(periodos), revisar, ...(prev.historialAprobacion ? { historialAprobacion: prev.historialAprobacion } : {}), ...(prev.inconsistenciasOk ? { inconsistenciasOk: prev.inconsistenciasOk } : {}), ...(prev.grupo ? { grupo: prev.grupo } : {}), ...(prev.noAgrupar ? { noAgrupar: prev.noAgrupar } : {}) });
  const cambio = !existente || nuevos > 0 || actualizados > 0 || revisarNuevos > 0 || nombre !== (prev.nombre || "");
  return { doc, nuevos, actualizados, revisarNuevos, cambio };
}

// Plan de carga: qué documentos escribir y el resumen para mostrar antes de confirmar.
export function planCarga(existentes, personasNuevas, cuando = "") {
  const escribir = [];
  const resumen = { personas: 0, personasNuevas: 0, personasConCambios: 0, sinCambios: 0, periodosNuevos: 0, periodosActualizados: 0, revisarNuevos: 0 };
  Object.keys(personasNuevas || {}).forEach((id) => {
    resumen.personas++;
    const r = fusionarPersona((existentes || {})[id], personasNuevas[id], cuando);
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
  if (estaBloqueada(doc)) return { ok: false, error: MSG_BLOQUEADO };
  const p = (doc.periodos || []).find((x) => x.clave === clave);
  if (!p) return { ok: false, error: "No encuentro ese período." };
  const estado = datos.estado;
  if (!ESTADOS_PERIODO.includes(estado) || estado === "Pendiente") return { ok: false, error: "Estado no válido." };
  const ingresoOk = datos.ingresoOk ? aISO(datos.ingresoOk) : "";
  const retiroOk = datos.retiroOk ? aISO(datos.retiroOk) : "";
  if (datos.ingresoOk && !ingresoOk) return { ok: false, error: "La fecha de ingreso no es válida." };
  if (datos.retiroOk && !retiroOk) return { ok: false, error: "La fecha de retiro no es válida." };
  const nota = txt(datos.nota), evidencia = txt(datos.evidencia);
  const tipoNomina = txt(datos.tipoNomina);
  if (tipoNomina && !TIPOS_NOMINA.includes(tipoNomina)) return { ok: false, error: "El tipo de nómina no es válido." };
  // Empresa corregida: se guarda en `empresaOk`; la `empresa` de la base no se toca. "" o null = volver al dato de la base.
  let empresaOk;
  if (datos.empresa !== undefined) {
    const e = datos.empresa === null || txt(datos.empresa) === "" ? "" : normEmpresa(datos.empresa);
    if (e && !EMPRESAS[e]) return { ok: false, error: "La empresa no es válida." };
    empresaOk = e && e !== p.empresa ? e : "";
  }
  // Vinculación: undefined = no se toca; ""/null = sin marcar (vuelve a la sugerencia por cargo); si no, debe ser una de VINCULACIONES.
  let vinculoOk;
  if (datos.vinculo !== undefined) {
    vinculoOk = datos.vinculo === null ? "" : txt(datos.vinculo);
    if (vinculoOk && !VINCULACIONES.includes(vinculoOk)) return { ok: false, error: "La vinculación no es válida." };
  }
  if (estado !== "No se pudo confirmar" && vinculoOk === VINCULO_APRENDIZ) {
    const areaFinal = datos.area === undefined ? areaVigente(p) : (datos.area === null ? txt(p.area) : txt(datos.area));
    if (!areaFinal) return { ok: false, error: "Escribe el área donde estaba el aprendiz." };
  }
  if (estado === "No se pudo confirmar") {
    if (!nota) return { ok: false, error: "Escribe en la nota por qué no se pudo confirmar." };
  } else {
    const ing = ingresoOk || p.ingreso;
    if (!ing) return { ok: false, error: "Falta la fecha de ingreso: escríbela para poder confirmar." };
    if (retiroOk && retiroOk < ing) return { ok: false, error: "El retiro no puede ser anterior al ingreso." };
  }
  let cambios = [], avisos = [];
  let nuevo = reemplazarPeriodo(doc, clave, (x) => {
    const nx = {
      ...x,
      ...(datos.tipoNomina !== undefined ? { tipoNominaOk: tipoNomina } : {}),
      ...(datos.cargo !== undefined ? { cargoOk: datos.cargo === null ? null : txt(datos.cargo) } : {}),
      ...(datos.area !== undefined ? { areaOk: datos.area === null ? null : txt(datos.area) } : {}),
      ...(empresaOk !== undefined ? { empresaOk } : {}),
      ...(vinculoOk !== undefined ? { vinculoOk: vinculoOk || null } : {}),
      revision: { estado, ingresoOk: estado === "No se pudo confirmar" ? (ingresoOk || "") : (ingresoOk || x.ingreso || ""), retiroOk, evidencia, nota, por: usuario || "", cuando: cuando || "" },
    };
    cambios = diferenciasVigentes(x, nx, usuario, cuando);
    return cambios.length ? { ...nx, historialCambios: [...(x.historialCambios || []), ...cambios] } : nx;
  });
  // Si la corrección deja años sin ningún período (ej. un retiro que cierra un período que seguía abierto), queda anotado en el registro: nada se pierde en silencio.
  if (estado !== "No se pudo confirmar") {
    const sin = aniosPerdidosEntre(doc, nuevo);
    if (sin.length) {
      const nota = { cuando: cuando || "", por: usuario || "", campo: "Años sin período", antes: "—", despues: rangosDeAnios(sin), marca: "" };
      nuevo = reemplazarPeriodo(nuevo, clave, (x) => ({ ...x, historialCambios: [...(x.historialCambios || []), nota] }));
    }
  }
  if (cambios.some((c) => ["Empresa", "Ingreso", "Retiro"].includes(c.campo))) {
    const np = nuevo.periodos.find((x) => x.clave === clave);
    const v = fechasVigentes(np);
    avisos = crucesPeriodo(nuevo, v.ingreso, v.retiro, clave).map((o) => `Se cruza con «${etiquetaPeriodo(o)}».`);
  }
  return { ok: true, error: "", avisos, doc: nuevo };
}

// Aviso antes de guardar (2026-12-09): años que dejarían de tener algún período si se guarda esta corrección (p. ej. al cambiar el ingreso de 2022 a 2024 se pierden 2022 y 2023).
// No cambia nada; solo mira qué pasaría. Si otro período cubre ese año, no cuenta como perdido.
const aniosCubiertosDe = (d) => { const set = new Set(); ((d && d.periodos) || []).forEach((p) => { const v = aniosVigentes(p); for (let y = v.primero; y <= v.ultimo; y++) set.add(y); }); return set; };
function aniosPerdidosEntre(antes, despues) {
  const a = aniosCubiertosDe(antes), b = aniosCubiertosDe(despues);
  return [...a].filter((y) => !b.has(y)).sort((x, y) => x - y);
}
// «2023 a 2026», «2022 y 2024», «2023, 2025 a 2026»: años seguidos juntos.
export function rangosDeAnios(anios) {
  const out = []; let i = 0;
  while (i < anios.length) { let j = i; while (j + 1 < anios.length && anios[j + 1] === anios[j] + 1) j++; out.push(j > i ? `${anios[i]} a ${anios[j]}` : `${anios[i]}`); i = j + 1; }
  return out.length > 1 ? `${out.slice(0, -1).join(", ")} y ${out[out.length - 1]}` : out[0] || "";
}
// Tras confirmar un período: el siguiente por revisar (el de ingreso inmediatamente posterior; si no hay, el primero que quede pendiente). null si no queda ninguno.
export function siguientePeriodoPendiente(doc, clave) {
  const todos = (doc && doc.periodos) || [];
  const ing = (p) => fechasVigentes(p).ingreso || "9999-12-31";
  const pend = todos.filter((p) => p.clave !== clave && !["Confirmado", "Corregido"].includes((p.revision || {}).estado)).sort((a, b) => (ing(a) < ing(b) ? -1 : ing(a) > ing(b) ? 1 : 0));
  const ref = todos.find((p) => p.clave === clave);
  return (ref && pend.find((p) => ing(p) >= ing(ref))) || pend[0] || null;
}
export function aniosQueQuedanSinPeriodo(doc, clave, datos) {
  try {
    const r = aplicarRevision(doc, clave, datos, "", "");
    if (!r.ok) return [];
    return aniosPerdidosEntre(doc, r.doc);
  } catch (e) { return []; }
}

// «¿No es esta empresa? Cambiar»: corrige solo la empresa del período (en `empresaOk`), sin tocar su estado de revisión ni la base. "" o la misma de la base = volver a la base.
export function cambiarEmpresaPeriodo(doc, clave, empresa, usuario, cuando) {
  if (estaBloqueada(doc)) return { ok: false, error: MSG_BLOQUEADO };
  const p = (doc.periodos || []).find((x) => x.clave === clave);
  if (!p) return { ok: false, error: "No encuentro ese período." };
  const e = empresa === null || txt(empresa) === "" ? "" : normEmpresa(empresa);
  if (e && !EMPRESAS[e]) return { ok: false, error: "La empresa no es válida." };
  const empresaOk = e && e !== p.empresa ? e : "";
  let cambios = [];
  const nuevo = reemplazarPeriodo(doc, clave, (x) => {
    const nx = { ...x, empresaOk };
    cambios = diferenciasVigentes(x, nx, usuario, cuando);
    return cambios.length ? { ...nx, historialCambios: [...(x.historialCambios || []), ...cambios] } : nx;
  });
  let avisos = [];
  if (cambios.length) {
    const np = nuevo.periodos.find((x) => x.clave === clave);
    const v = fechasVigentes(np);
    avisos = crucesPeriodo(nuevo, v.ingreso, v.retiro, clave).map((o) => `Se cruza con «${etiquetaPeriodo(o)}».`);
  }
  return { ok: true, error: "", avisos, doc: nuevo };
}

// «Confirmar persona»: da por buenos todos los períodos pendientes con la fecha de la base y resuelve los avisos.
export function confirmarPersona(doc, usuario, cuando) {
  if (estaBloqueada(doc)) return { ok: false, error: MSG_BLOQUEADO, doc };
  const sinIngreso = (doc.periodos || []).filter((p) => (!p.revision || p.revision.estado === "Pendiente") && !p.ingreso);
  if (sinIngreso.length) return { ok: false, error: `Falta la fecha de ingreso de ${sinIngreso.map((p) => etiquetaPeriodo(p)).join(", ")}: escríbela y usa «Guardar corrección».`, doc };
  const periodos = (doc.periodos || []).map((p) => (!p.revision || p.revision.estado === "Pendiente"
    ? { ...p, revision: { estado: "Confirmado", ingresoOk: p.ingreso, retiroOk: p.retiro || "", evidencia: (p.revision && p.revision.evidencia) || "", nota: (p.revision && p.revision.nota) || "", por: usuario || "", cuando: cuando || "" } }
    : p));
  const revisar = (doc.revisar || []).map((r) => (r.estado === "Pendiente" ? { ...r, estado: "Resuelto" } : r));
  return { ok: true, error: "", doc: derivados({ ...doc, periodos, revisar }) };
}

export function resolverAviso(doc, id, nota) {
  if (estaBloqueada(doc)) return doc;
  return { ...doc, revisar: (doc.revisar || []).map((r) => (r.id === id ? { ...r, estado: "Resuelto", nota: txt(nota) || r.nota || "" } : r)) };
}

// ---- Tipo de nómina, períodos a mano y aprobación (2026-12-07, a pedido de Fredy) ----
export function tipoNominaDesdeTexto(v) {
  const t = sinAcentos(v);
  if (!t) return "";
  if (t.includes("fiscal") && t.includes("destajo")) return "Fiscal Destajo";
  if (t.includes("destajo")) return "Destajo";
  if (t.includes("fiscal")) return "Fiscal";
  if (t.includes("prestacion")) return "Prestación de Servicios";
  return "";
}
// Lo que vale hoy: la corrección de quien depura; si no hay, lo que dice la base (forma de pago). "" = sin definir.
export function tipoVigente(p) {
  const ok = p && p.tipoNominaOk;
  if (ok && TIPOS_NOMINA.includes(ok)) return ok;
  return tipoNominaDesdeTexto(p && p.formaPago);
}
// Cargo y área vigentes: la corrección de quien depura (si existe) o lo que dice la base.
export const cargoVigente = (p) => (p && p.cargoOk !== undefined && p.cargoOk !== null ? txt(p.cargoOk) : txt(p && p.cargo));
export const areaVigente = (p) => (p && p.areaOk !== undefined && p.areaOk !== null ? txt(p.areaOk) : txt(p && p.area));
// ---- Vinculación (2026-12-12, a pedido de Fredy): saber quiénes fueron aprendices SENA y de qué área ----
// `vinculoOk` ("Empleado" | "Aprendiz SENA"; vacío = sin marcar) es una marca de quien depura, en campo APARTE: la base no se toca.
// Sin marca, se SUGIERE «Aprendiz SENA» si el cargo que vale dice «aprendiz» o «SENA»; al guardar el período queda marcado.
export const VINCULACIONES = ["Empleado", "Aprendiz SENA"];
export const VINCULO_APRENDIZ = "Aprendiz SENA";
const textoDeAprendiz = (v) => { const t = sinAcentos(v); return t.includes("aprendiz") || /(^|[^a-z])sena([^a-z]|$)/.test(t); };
export const vinculoMarcado = (p) => (p && VINCULACIONES.includes(p.vinculoOk) ? p.vinculoOk : "");
export const vinculoSugerido = (p) => !!p && !vinculoMarcado(p) && textoDeAprendiz(cargoVigente(p));
export const vinculoVigente = (p) => vinculoMarcado(p) || (vinculoSugerido(p) ? VINCULO_APRENDIZ : "Empleado");
export const esAprendiz = (p) => vinculoVigente(p) === VINCULO_APRENDIZ;
export const tuvoAprendizaje = (d) => ((d && d.periodos) || []).some(esAprendiz);
// Resumen para la lista: áreas donde fue aprendiz y si después siguió como empleado (algún período de empleado que empieza después del ingreso del aprendizaje).
export function aprendizajeDe(d) {
  const ps = ((d && d.periodos) || []);
  const ap = ps.filter(esAprendiz);
  if (!ap.length) return { tiene: false, areas: [], luegoEmpleado: false, sugerido: false };
  const areas = [...new Set(ap.map((p) => areaVigente(p)).filter(Boolean))];
  const primerIngreso = ap.map((p) => fechasVigentes(p).ingreso || "").filter(Boolean).sort()[0] || "";
  const luegoEmpleado = ps.some((p) => !esAprendiz(p) && (fechasVigentes(p).ingreso || "") > primerIngreso && !!primerIngreso);
  return { tiene: true, areas, luegoEmpleado, sugerido: ap.some(vinculoSugerido) };
}
export function origenPeriodo(p) {
  if (p && p.origen === "Manual") return "Agregado a mano";
  if (p && p.origen === "Separado") return "Separado a mano";
  return String((p && p.fuentes) || "").startsWith("ATLAS") ? "ATLAS" : "Base";
}
const MSG_BLOQUEADO = "Este trabajador ya está aprobado y bloqueado. Un administrador debe reabrirlo para poder cambiarlo.";
export const estaBloqueada = (doc) => !!(doc && doc.aprobacion);
const anioDe = (iso) => Number(String(iso).slice(0, 4));

// ---- Dato vigente vs dato de la base (2026-12-07): la base nunca se sobrescribe; la corrección vive aparte ----
// Empresa que vale hoy: la corregida (`empresaOk`) si existe; si no, la de la base (`empresa`).
export const empresaVigente = (p) => (p && p.empresaOk && EMPRESAS[p.empresaOk] ? p.empresaOk : (p && p.empresa) || "");
export const empresaCorregida = (p) => !!(p && p.empresaOk && EMPRESAS[p.empresaOk] && p.empresaOk !== p.empresa);
// Lo que dijo la base originalmente (si el período se separó, se guardó una copia en `baseOriginal`).
export const datoBase = (p) => (p && p.baseOriginal) || p || {};
// Años de las fechas que valen, SIN la regla de «sin retiro = contrato indefinido» (ver aniosVigentes).
function aniosSinExtension(p) {
  const r = (p && p.revision) || {};
  let primero = p ? p.primerAnio : undefined, ultimo = p ? p.ultimoAnio : undefined;
  if (p && (r.estado === "Confirmado" || r.estado === "Corregido")) {
    if (r.ingresoOk && r.ingresoOk !== p.ingreso && /^\d{4}-/.test(r.ingresoOk)) primero = anioDe(r.ingresoOk);
    if (r.retiroOk && r.retiroOk !== p.retiro && /^\d{4}-/.test(r.retiroOk)) ultimo = anioDe(r.retiroOk);
  }
  if (primero && ultimo && ultimo < primero) primero = ultimo;
  return { primero, ultimo };
}
// Años que valen hoy: salen de las fechas CORREGIDAS (ingreso → primer año; retiro → último año). Sin corrección de fechas, los de la base.
// (2026-12-10, a pedido de Fredy) Un período SIN retiro es un contrato indefinido: sigue vinculado y se cuenta año tras año hasta el año actual.
// Si en realidad la persona se retiró, Xiomara escribe el retiro y el período termina ese año.
export function aniosVigentes(p) {
  const a = aniosSinExtension(p);
  if (p && a.primero && a.ultimo && !fechasVigentes(p).retiro) {
    const hoy = Number(hoyLocalISO().slice(0, 4));
    if (a.ultimo < hoy) return { primero: a.primero, ultimo: hoy };
  }
  return a;
}
// Años que se cuentan solo porque el período no tiene retiro: { desde, hasta } o null.
export function aniosExtendidos(p) {
  const a = aniosSinExtension(p), b = aniosVigentes(p);
  return a.ultimo && b.ultimo > a.ultimo ? { desde: a.ultimo + 1, hasta: b.ultimo } : null;
}
export const aniosCorregidos = (p) => { const a = aniosSinExtension(p); return a.primero !== p.primerAnio || a.ultimo !== p.ultimoAnio; };
const rangoDe = (a, b) => (a === b ? `${a}` : `${a}–${b}`);
const rangoAnios = (p) => { const a = aniosVigentes(p); return rangoDe(a.primero, a.ultimo); };
export const etiquetaPeriodo = (p) => `${nombreEmpresa(empresaVigente(p))} ${rangoAnios(p)}`;
export const etiquetaBase = (p) => { const b = datoBase(p); return `${nombreEmpresa(b.empresa)} ${rangoDe(b.primerAnio, b.ultimoAnio)}`; };
// ¿Tiene alguna corrección en empresa o años (lo nuevo)?
export const tieneCorreccion = (p) => empresaCorregida(p) || aniosCorregidos(p);
export const periodosConCorreccion = (doc) => ((doc && doc.periodos) || []).filter(tieneCorreccion).length;

// ---- Lectura clara del período (2026-12-09, a pedido de Xiomara vía Fredy) ----
// El título muestra las fechas que valen (no los años de los archivos de Contabilidad) y, ya confirmado, solo los datos confirmados.
const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
// Tiempo entre dos fechas «aaaa-mm-dd»: «9 meses y 14 días», «2 años y 3 meses». Vacío si falta alguna o el orden no es válido.
export function duracionTexto(desde, hasta) {
  const d = aISO(desde), h = aISO(hasta);
  if (!d || !h || h < d) return "";
  let y = Number(h.slice(0, 4)) - Number(d.slice(0, 4));
  let m = Number(h.slice(5, 7)) - Number(d.slice(5, 7));
  let dd = Number(h.slice(8, 10)) - Number(d.slice(8, 10));
  if (dd < 0) { m -= 1; dd += new Date(Date.UTC(Number(h.slice(0, 4)), Number(h.slice(5, 7)) - 1, 0)).getUTCDate(); }
  if (m < 0) { y -= 1; m += 12; }
  const partes = [];
  if (y) partes.push(pl(y, "año", "años"));
  if (m) partes.push(pl(m, "mes", "meses"));
  if (dd || !partes.length) partes.push(pl(dd || 1, "día", "días"));
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}` : partes[0];
}
// «Contabilidad lo mostró en los archivos de 2022 y 2023»: los años de la base, solo como referencia mientras el período está pendiente.
export function textoArchivos(p) {
  const b = datoBase(p);
  const a = b.primerAnio, z = b.ultimoAnio;
  if (!a) return "";
  if (!z || a === z) return `Contabilidad lo mostró en el archivo de ${a}`;
  if (z === a + 1) return `Contabilidad lo mostró en los archivos de ${a} y ${z}`;
  return `Contabilidad lo mostró en los archivos de ${a} a ${z}`;
}
// Resumen del trabajador con lo confirmado, período por período y en orden (para el aprobado y la certificación).
export function resumenConfirmado(doc, hoy) {
  return ((doc && doc.periodos) || []).map((p) => {
    const v = fechasVigentes(p);
    return { clave: p.clave, cedula: p._cedula || "", empresa: empresaVigente(p), desde: v.ingreso || "", hasta: v.retiro || "", sigue: !v.retiro, tiempo: duracionTexto(v.ingreso, v.retiro || hoy), tipo: tipoVigente(p), area: areaVigente(p), cargo: cargoVigente(p) };
  }).sort((a, b) => (a.desde ? 0 : 1) - (b.desde ? 0 : 1) || String(a.desde).localeCompare(String(b.desde)) || String(a.empresa).localeCompare(String(b.empresa)));
}

// Registro de cambios (solo se agrega): compara lo vigente antes y después de guardar.
function vigentesDe(p) {
  const v = fechasVigentes(p);
  return {
    "Empresa": nombreEmpresa(empresaVigente(p)), "Ingreso": v.ingreso ? fmtFecha(v.ingreso) : "Sin fecha", "Retiro": v.retiro ? fmtFecha(v.retiro) : "—",
    "Tipo de nómina": tipoVigente(p) || "Sin definir", "Vinculación": vinculoVigente(p), "Área": areaVigente(p) || "—", "Cargo": cargoVigente(p) || "—",
  };
}
function diferenciasVigentes(antes, despues, usuario, cuando) {
  const a = vigentesDe(antes), d = vigentesDe(despues);
  const confAntes = antes.revision && (antes.revision.estado === "Confirmado" || antes.revision.estado === "Corregido");
  const sinCorreccionAntes = { "Empresa": !antes.empresaOk, "Tipo de nómina": !antes.tipoNominaOk, "Área": antes.areaOk == null, "Cargo": antes.cargoOk == null, "Ingreso": !confAntes, "Retiro": !confAntes };
  const volvio = { "Empresa": !!antes.empresaOk && !despues.empresaOk, "Tipo de nómina": !!antes.tipoNominaOk && !despues.tipoNominaOk, "Área": antes.areaOk != null && despues.areaOk == null, "Cargo": antes.cargoOk != null && despues.cargoOk == null, "Vinculación": !!vinculoMarcado(antes) && !vinculoMarcado(despues) };
  return Object.keys(a).filter((c) => a[c] !== d[c]).map((c) => ({
    cuando: cuando || "", por: usuario || "", campo: c, antes: a[c] + (sinCorreccionAntes[c] ? " (base)" : ""), despues: d[c], marca: volvio[c] ? "volvió a la base" : "",
  }));
}

function claveNueva(doc, empresa, anio) {
  const usadas = new Set((doc.periodos || []).map((p) => p.clave));
  let k = 1;
  while (usadas.has(`${empresa}|${anio}|m${k}`)) k++;
  return `${empresa}|${anio}|m${k}`;
}

// Períodos que se cruzan con [ingreso, retiro] (retiro vacío = sigue vinculado). Solo para avisar: no impide guardar.
export function crucesPeriodo(doc, ingreso, retiro, exceptoClave) {
  const i = aISO(ingreso);
  if (!i) return [];
  const fin = aISO(retiro) || "9999-12-31";
  return ((doc && doc.periodos) || []).filter((p) => p.clave !== exceptoClave).filter((p) => {
    const v = fechasVigentes(p);
    if (!v.ingreso) return false;
    return v.ingreso < fin && i < (v.retiro || "9999-12-31");
  });
}

// datos: { empresa, tipoNomina, ingreso, retiro, area, cargo, evidencia, nota }. Queda «Corregido» y marcado «Agregado a mano».
export function agregarPeriodo(doc, datos, usuario, cuando) {
  if (estaBloqueada(doc)) return { ok: false, error: MSG_BLOQUEADO };
  const empresa = normEmpresa(datos.empresa);
  if (!EMPRESAS[empresa]) return { ok: false, error: "Escoge la empresa." };
  const tipo = txt(datos.tipoNomina);
  if (!TIPOS_NOMINA.includes(tipo)) return { ok: false, error: "Escoge el tipo de nómina." };
  const ingreso = aISO(datos.ingreso);
  if (!ingreso) return { ok: false, error: "Escribe una fecha de ingreso válida." };
  const retiro = datos.retiro ? aISO(datos.retiro) : "";
  if (datos.retiro && !retiro) return { ok: false, error: "La fecha de retiro no es válida." };
  if (retiro && retiro < ingreso) return { ok: false, error: "El retiro no puede ser anterior al ingreso." };
  const nota = txt(datos.nota);
  if (!nota) return { ok: false, error: "Escribe en la nota por qué agregas este período." };
  const primerAnio = anioDe(ingreso);
  const anioHoy = /^\d{4}/.test(String(cuando || "")) ? anioDe(cuando) : primerAnio;
  const ultimoAnio = retiro ? anioDe(retiro) : Math.max(primerAnio, anioHoy);
  const clave = claveNueva(doc, empresa, primerAnio);
  const periodo = {
    clave, empresa, codigoOriginal: "", primerAnio, ultimoAnio, ingreso, retiro, estadoBase: "", formaPago: "", area: txt(datos.area), cargo: txt(datos.cargo),
    fuentes: "Agregado a mano", observaciones: "", origen: "Manual", creado: true, tipoNominaOk: tipo,
    historialCambios: [{ cuando: cuando || "", por: usuario || "", campo: "Período", antes: "—", despues: "Agregado a mano", marca: "" }],
    revision: { estado: "Corregido", ingresoOk: ingreso, retiroOk: retiro, evidencia: txt(datos.evidencia), nota, por: usuario || "", cuando: cuando || "" },
  };
  const avisos = crucesPeriodo(doc, ingreso, retiro).map((p) => `Se cruza con «${etiquetaPeriodo(p)}».`);
  return { ok: true, error: "", avisos, clave, doc: derivados({ ...doc, periodos: ordenarPeriodos([...(doc.periodos || []), periodo]) }) };
}

// Parte un período en dos (cuando la base juntó dos ingresos). datos: { retiroPrimero, ingresoSegundo, nota, evidencia, ingresoPrimero? }.
// `ingresoPrimero` (opcional): corrige el ingreso del primer tramo al separar (queda en el historial); si no viene, conserva el ingreso vigente.
// El primero conserva la clave y los adjuntos; el segundo es nuevo y hereda tipo de nómina, área y cargo.
export function separarPeriodo(doc, clave, datos, usuario, cuando) {
  if (estaBloqueada(doc)) return { ok: false, error: MSG_BLOQUEADO };
  const p = (doc.periodos || []).find((x) => x.clave === clave);
  if (!p) return { ok: false, error: "No encuentro ese período." };
  const v = fechasVigentes(p);
  if (datos.ingresoPrimero && !aISO(datos.ingresoPrimero)) return { ok: false, error: "La fecha de ingreso del primer período no es válida." };
  const ing1 = datos.ingresoPrimero ? aISO(datos.ingresoPrimero) : v.ingreso;
  if (!ing1) return { ok: false, error: "Este período no tiene fecha de ingreso: escríbela primero." };
  const ret1 = aISO(datos.retiroPrimero);
  const ing2 = aISO(datos.ingresoSegundo);
  if (!ret1) return { ok: false, error: "Escribe el retiro del primer período." };
  if (!ing2) return { ok: false, error: "Escribe el ingreso del segundo período." };
  if (ret1 <= ing1) return { ok: false, error: `El retiro del primer período (${fmtFecha(ret1)}) debe ser posterior a su ingreso (${fmtFecha(ing1)}). Si ese ingreso no es el real, corrígelo en «Ingreso del 1.er período».` };
  if (ing2 < ret1) return { ok: false, error: "El ingreso del segundo período no puede ser anterior al retiro del primero." };
  if (v.retiro && ing2 > v.retiro) return { ok: false, error: "El ingreso del segundo período es posterior al retiro de este período." };
  const nota = txt(datos.nota);
  if (!nota) return { ok: false, error: "Escribe en la nota por qué separas el período." };
  const evidencia = txt(datos.evidencia) || ((p.revision && p.revision.evidencia) || "");
  const tipo = tipoVigente(p);
  // Vinculación de cada tramo: la que elija quien separa; si no, el 1.º conserva su vinculación y, si era aprendiz, el 2.º queda «Empleado» (lo usual: aprendiz que luego es contratado).
  const vinc1 = datos.vinculoPrimero !== undefined ? txt(datos.vinculoPrimero) : (esAprendiz(p) ? VINCULO_APRENDIZ : vinculoMarcado(p));
  const vinc2 = datos.vinculoSegundo !== undefined ? txt(datos.vinculoSegundo) : (esAprendiz(p) ? "Empleado" : vinculoMarcado(p));
  if ((vinc1 && !VINCULACIONES.includes(vinc1)) || (vinc2 && !VINCULACIONES.includes(vinc2))) return { ok: false, error: "La vinculación no es válida." };
  const primerAnio2 = anioDe(ing2);
  const av = aniosSinExtension(p), emp = empresaVigente(p); // años guardados tal cual (sin la regla «sin retiro = sigue vinculado»)
  // El primer tramo conserva la clave, los adjuntos y el historial; lo que decía la base se guarda en `baseOriginal` antes de ajustar sus fechas.
  const primero = {
    ...p, ...(!p.origen && !p.baseOriginal ? { baseOriginal: pickBase(p) } : {}),
    ingreso: ing1, retiro: ret1, primerAnio: ing1 !== v.ingreso ? anioDe(ing1) : av.primero, ultimoAnio: Math.max(ing1 !== v.ingreso ? anioDe(ing1) : av.primero, anioDe(ret1)), origen: p.origen || "Separado", tipoNominaOk: tipo, ...(vinc1 ? { vinculoOk: vinc1 } : {}),
    historialCambios: [...(p.historialCambios || []), ...(ing1 !== v.ingreso ? [{ cuando: cuando || "", por: usuario || "", campo: "Ingreso", antes: v.ingreso ? fmtFecha(v.ingreso) : "—", despues: fmtFecha(ing1), marca: "corregido al separar en dos períodos" }] : []), { cuando: cuando || "", por: usuario || "", campo: "Retiro", antes: v.retiro ? fmtFecha(v.retiro) : "—", despues: fmtFecha(ret1), marca: "separado en dos períodos" }],
    revision: { estado: "Corregido", ingresoOk: ing1, retiroOk: ret1, evidencia, nota, por: usuario || "", cuando: cuando || "" },
  };
  const segundo = {
    clave: claveNueva(doc, emp, primerAnio2), empresa: emp, codigoOriginal: p.codigoOriginal || "", primerAnio: primerAnio2,
    ultimoAnio: Math.max(primerAnio2, v.retiro ? anioDe(v.retiro) : av.ultimo), ingreso: ing2, retiro: v.retiro || "", estadoBase: "", formaPago: p.formaPago || "",
    area: txt(datos.areaSegundo) || areaVigente(p), cargo: txt(datos.cargoSegundo) || cargoVigente(p), fuentes: `Separado de ${etiquetaPeriodo(p)}`, observaciones: "", origen: "Separado", creado: true, tipoNominaOk: tipo, ...(vinc2 ? { vinculoOk: vinc2 } : {}),
    historialCambios: [{ cuando: cuando || "", por: usuario || "", campo: "Período", antes: "—", despues: `Separado de ${etiquetaPeriodo(p)}`, marca: "" }],
    revision: { estado: "Corregido", ingresoOk: ing2, retiroOk: v.retiro || "", evidencia, nota, por: usuario || "", cuando: cuando || "" },
  };
  const periodos = (doc.periodos || []).map((x) => (x.clave === clave ? primero : x)).concat([segundo]);
  return { ok: true, error: "", clave: segundo.clave, doc: derivados({ ...doc, periodos: ordenarPeriodos(periodos) }) };
}

// Solo se quitan los períodos creados a mano (agregados o la segunda parte de una separación).
export function quitarPeriodo(doc, clave) {
  if (estaBloqueada(doc)) return { ok: false, error: MSG_BLOQUEADO };
  const p = (doc.periodos || []).find((x) => x.clave === clave);
  if (!p) return { ok: false, error: "No encuentro ese período." };
  if (!p.creado) return { ok: false, error: "Solo se pueden quitar los períodos agregados a mano. Los de la base se corrigen o se marcan «No se pudo confirmar»." };
  return { ok: true, error: "", doc: derivados({ ...doc, periodos: (doc.periodos || []).filter((x) => x.clave !== clave) }) };
}

// ---- Fechas que no concuerdan (2026-12-09, a pedido de Fredy) ----
// Se calculan al leer, con las fechas que valen hoy: NO cambian ningún dato. «Es correcto» (solo para «por revisar») se guarda en `inconsistenciasOk`.
// Gravedad: «error» (hay que corregir), «revisar» (corregir o marcar «Es correcto»; ambos impiden aprobar) e «info» (se ve, no impide aprobar).
const ANIO_MIN_FECHA = 1980;
const SIN_FIN = "9999-12-31";
const DIAS_HUECO = 365;
const hoyLocalISO = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const diasEntre = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);
const ORDEN_GRAVEDAD = { error: 0, revisar: 1, info: 2 };

// Devuelve la lista de avisos: { id, regla, gravedad, titulo, corto, detalle, claves, etiquetas{clave: texto corto}, marcable, resuelto, porCorregir, nota, por, cuando }.
// «No es correcto» (2026-12-09): la marca lleva tipo «incorrecto»; el aviso sigue pendiente (porCorregir) y se limpia solo cuando cambian las fechas (el id cambia).
// opts: { atlas (ficha de ATLAS de la persona, para el aviso informativo), hoy («aaaa-mm-dd») }.
export function inconsistenciasPersona(doc, { atlas = null, hoy = hoyLocalISO() } = {}) {
  const ps = (doc && doc.periodos) || [];
  const marcas = new Map(((doc && doc.inconsistenciasOk) || []).map((m) => [m.id, m]));
  const datos = ps.map((p) => ({ p, v: fechasVigentes(p) }));
  const nombreP = (p) => nombreEmpresa(empresaVigente(p));
  const rango = (v) => `${fmtFecha(v.ingreso)} → ${v.retiro ? fmtFecha(v.retiro) : "sigue vinculado"}`;
  const items = [];
  const agregar = (regla, gravedad, titulo, corto, detalle, partes, etiquetas, extra = "") => {
    const firma = partes.map(({ p, v }) => `${p._clave || p.clave}:${v.ingreso}:${v.retiro}`).sort().join("|");
    const id = `${regla}-${hash(`${firma}|${extra}`)}`;
    const m = marcas.get(id);
    const marcable = gravedad === "revisar";
    items.push({ id, regla, gravedad, titulo, corto, detalle, claves: partes.map(({ p }) => p.clave), etiquetas: etiquetas || {}, marcable, resuelto: !!(m && marcable && m.tipo !== "incorrecto"), porCorregir: !!(m && marcable && m.tipo === "incorrecto"), nota: m && marcable ? m.nota || "" : "", por: m && marcable ? m.por || "" : "", cuando: m && marcable ? m.cuando || "" : "" });
  };

  // 1 y 2: un período solo
  datos.forEach(({ p, v }) => {
    const nom = nombreP(p);
    if (v.ingreso && v.retiro && v.retiro < v.ingreso) {
      agregar("retiro_antes", "error", "Retiro antes del ingreso", `${nom}: retiro antes del ingreso`, `${nom}: ingresó el ${fmtFecha(v.ingreso)} y se retiró el ${fmtFecha(v.retiro)}.`, [{ p, v }], { [p.clave]: "Retiro antes del ingreso" });
    }
    const raras = [["el ingreso", v.ingreso], ["el retiro", v.retiro]].filter(([, f]) => f && (f > hoy || Number(f.slice(0, 4)) < ANIO_MIN_FECHA));
    if (raras.length) {
      const txtRaras = raras.map(([c, f]) => `${c} (${fmtFecha(f)}) ${f > hoy ? "está en el futuro" : `es de antes de ${ANIO_MIN_FECHA}`}`).join(" y ");
      agregar("fecha_imposible", "error", "Fecha imposible", `${nom}: fecha imposible`, `${nom}: ${txtRaras}.`, [{ p, v }], { [p.clave]: "Fecha imposible" });
    }
  });

  const validos = datos.filter(({ v }) => v.ingreso && !(v.retiro && v.retiro < v.ingreso));

  // 3 y 4: períodos que coinciden en el tiempo (el cambio de empresa el mismo día no cuenta)
  for (let i = 0; i < validos.length; i++) {
    for (let j = i + 1; j < validos.length; j++) {
      const A = validos[i], B = validos[j];
      const finA = A.v.retiro || SIN_FIN, finB = B.v.retiro || SIN_FIN;
      if (!(A.v.ingreso < finB && B.v.ingreso < finA)) continue;
      const [E, L] = A.v.ingreso <= B.v.ingreso ? [A, B] : [B, A];
      const nE = nombreP(E.p), nL = nombreP(L.p);
      const mismaEmpresa = empresaVigente(E.p) === empresaVigente(L.p);
      if (!E.v.retiro && L.v.ingreso > E.v.ingreso && !mismaEmpresa) {
        agregar("sigue_vinculado", "revisar", "Sigue vinculado, pero empezó otro", `${nE} sigue vinculado y empezó ${nL}`,
          `${nE} (${rango(E.v)}) y ${nL} (${rango(L.v)}): ${nL} empezó el ${fmtFecha(L.v.ingreso)} y ${nE} no tiene fecha de retiro. Si cambió de empresa, el primero debería tener retiro.`,
          [E, L], { [E.p.clave]: "Sin retiro y empezó otro", [L.p.clave]: `Se cruza con ${nE}` });
      } else {
        const fin = finA < finB ? finA : finB;
        agregar("cruce", "revisar", "Dos períodos al mismo tiempo", `${nE} y ${nL} al mismo tiempo`,
          `${nE} (${rango(E.v)}) y ${nL} (${rango(L.v)}) están vigentes a la vez desde el ${fmtFecha(L.v.ingreso)}${fin !== SIN_FIN ? ` hasta el ${fmtFecha(fin)}` : ""}.${mismaEmpresa ? " Puede que el período esté repetido." : ""}`,
          [E, L], { [E.p.clave]: mismaEmpresa ? `Se cruza con otro período de ${nE}` : `Se cruza con ${nL}`, [L.p.clave]: mismaEmpresa ? `Se cruza con otro período de ${nL}` : `Se cruza con ${nE}` });
      }
    }
  }

  // 5: aparece en archivos de Contabilidad fuera de sus fechas (solo períodos de la base; si se corrigieron las fechas a propósito, no avisa)
  datos.forEach(({ p, v }) => {
    if (p.origen || String(p.fuentes || "").startsWith("ATLAS")) return;
    const r = p.revision || {};
    const conf = r.estado === "Confirmado" || r.estado === "Corregido";
    if (conf && ((r.ingresoOk || "") !== (p.ingreso || "") || (r.retiroOk || "") !== (p.retiro || ""))) return;
    const partes = [];
    if (v.retiro && p.ultimoAnio && p.ultimoAnio > Number(v.retiro.slice(0, 4))) partes.push(`tiene retiro el ${fmtFecha(v.retiro)}, pero Contabilidad lo mostró en el archivo de ${p.ultimoAnio}`);
    if (v.ingreso && p.primerAnio && p.primerAnio < Number(v.ingreso.slice(0, 4))) partes.push(`tiene ingreso el ${fmtFecha(v.ingreso)}, pero Contabilidad lo mostró en el archivo de ${p.primerAnio}`);
    if (partes.length) {
      const nom = nombreP(p);
      agregar("fuera_de_fechas", "revisar", "Aparece en archivos fuera de sus fechas", `${nom}: aparece en archivos fuera de sus fechas`, `${nom}: ${partes.join(" y ")}.`, [{ p, v }], { [p.clave]: "Fuera de fechas en los archivos" }, `${p.primerAnio}-${p.ultimoAnio}`);
    }
  });

  // 6: el orden por año de la base no coincide con el orden de las fechas de ingreso
  for (let i = 0; i < validos.length; i++) {
    for (let j = i + 1; j < validos.length; j++) {
      const A = validos[i], B = validos[j];
      const ya = aniosVigentes(A.p).primero, yb = aniosVigentes(B.p).primero;
      if (!ya || !yb || ya === yb || A.v.ingreso === B.v.ingreso) continue;
      if ((ya < yb) === (A.v.ingreso < B.v.ingreso)) continue;
      const [primeroAnio, otro] = ya < yb ? [A, B] : [B, A];
      agregar("desorden", "revisar", "Períodos en desorden", `${etiquetaPeriodo(primeroAnio.p)} y ${etiquetaPeriodo(otro.p)} en desorden`,
        `Por los años de la base «${etiquetaPeriodo(primeroAnio.p)}» va primero, pero su ingreso (${fmtFecha(primeroAnio.v.ingreso)}) es posterior al de «${etiquetaPeriodo(otro.p)}» (${fmtFecha(otro.v.ingreso)}).`,
        [A, B], { [A.p.clave]: "Fuera de orden", [B.p.clave]: "Fuera de orden" });
    }
  }

  // 7: hueco largo entre períodos (informativo)
  const orden = [...validos].sort((a, b) => a.v.ingreso.localeCompare(b.v.ingreso));
  let finPrev = null, dePrev = null;
  orden.forEach((cur) => {
    if (finPrev && finPrev !== SIN_FIN && cur.v.ingreso > finPrev && diasEntre(finPrev, cur.v.ingreso) > DIAS_HUECO) {
      agregar("hueco", "info", "Hueco largo entre períodos", `${nombreP(dePrev.p)} y ${nombreP(cur.p)}: hueco largo`,
        `Entre el retiro de ${nombreP(dePrev.p)} (${fmtFecha(finPrev)}) y el ingreso de ${nombreP(cur.p)} (${fmtFecha(cur.v.ingreso)}) pasó más de 1 año (${duracionTexto(finPrev, cur.v.ingreso)}). Puede ser real.`, [dePrev, cur], {});
    }
    const fin = cur.v.retiro || SIN_FIN;
    if (finPrev === null || fin > finPrev) { finPrev = fin; dePrev = cur; }
  });

  // 8: ATLAS dice otra fecha (informativo; solo el período que toca el año de hoy)
  if (atlas) {
    const anioHoy = Number(hoy.slice(0, 4));
    const actuales = validos.filter(({ p }) => (aniosVigentes(p).ultimo || 0) >= anioHoy).sort((a, b) => b.v.ingreso.localeCompare(a.v.ingreso));
    const act = actuales[0];
    if (act) {
      const ai = aISO(atlas.fechaIngreso), ar = aISO(atlas.fechaRetiro);
      const dif = [];
      if (ai && ai !== act.v.ingreso) dif.push(`el ingreso es ${fmtFecha(ai)} (aquí ${fmtFecha(act.v.ingreso)})`);
      if (ar !== act.v.retiro) dif.push(`el retiro es ${ar ? fmtFecha(ar) : "—"} (aquí ${act.v.retiro ? fmtFecha(act.v.retiro) : "sin retiro"})`);
      if (dif.length) agregar("atlas_otra_fecha", "info", "ATLAS dice otra fecha", `${nombreP(act.p)}: ATLAS dice otra fecha`, `${nombreP(act.p)}: en ATLAS ${dif.join(" y ")}.`, [act], {}, `${ai}|${ar}`);
    }
  }

  return items.sort((a, b) => ORDEN_GRAVEDAD[a.gravedad] - ORDEN_GRAVEDAD[b.gravedad]);
}

// Resumen para la lista y para aprobar: cuenta solo lo que sigue sin resolver. estado: «error» | «revisar» | «ok».
export function resumenFechas(doc, opts) {
  const items = inconsistenciasPersona(doc, opts);
  const pend = items.filter((i) => !i.resuelto);
  const errores = pend.filter((i) => i.gravedad === "error").length;
  const porCorregir = pend.filter((i) => i.porCorregir).length;
  const porRevisar = pend.filter((i) => i.gravedad === "revisar" && !i.porCorregir).length;
  return { items, errores, porRevisar, porCorregir, revisadas: items.filter((i) => i.resuelto).length, informativos: items.filter((i) => i.gravedad === "info").length, estado: errores ? "error" : porRevisar || porCorregir ? "revisar" : "ok" };
}

// Etiquetas cortas por período (solo avisos sin resolver de error o por revisar): { [clavePeriodo]: [{ texto, gravedad }] }.
export function etiquetasPorPeriodo(items) {
  const m = {};
  (items || []).filter((i) => !i.resuelto && i.gravedad !== "info").forEach((i) => {
    Object.keys(i.etiquetas || {}).forEach((k) => { (m[k] = m[k] || []).push({ texto: i.porCorregir ? `Por corregir: ${i.etiquetas[k]}` : i.etiquetas[k], gravedad: i.porCorregir ? "error" : i.gravedad }); });
  });
  return m;
}

// «Es correcto»: solo para avisos «por revisar». Guarda quién y cuándo, con una nota opcional. No cambia ninguna fecha.
// tipo = "incorrecto": «No es correcto» (la nota es obligatoria): el aviso queda «por corregir» y sigue impidiendo aprobar.
export function marcarFechaCorrecta(doc, id, nota, usuario, cuando, hoy, tipo = "correcto") {
  if (estaBloqueada(doc)) return { ok: false, error: MSG_BLOQUEADO };
  const it = inconsistenciasPersona(doc, hoy ? { hoy } : {}).find((x) => x.id === id);
  if (!it) return { ok: false, error: "Ese aviso ya no aplica: las fechas cambiaron." };
  if (!it.marcable) return { ok: false, error: it.gravedad === "error" ? "Un error de fechas se corrige en el período; no se puede marcar como correcto." : "Este aviso es solo informativo." };
  const incorrecto = tipo === "incorrecto";
  if (incorrecto && !txt(nota)) return { ok: false, error: "Escribe qué está mal para dejarlo «por corregir»." };
  const resto = ((doc && doc.inconsistenciasOk) || []).filter((m) => m.id !== id);
  return { ok: true, error: "", doc: { ...doc, inconsistenciasOk: [...resto, { id, regla: it.regla, nota: txt(nota), por: usuario || "", cuando: cuando || "", ...(incorrecto ? { tipo: "incorrecto" } : {}) }] } };
}
export function quitarMarcaFecha(doc, id) {
  if (estaBloqueada(doc)) return { ok: false, error: MSG_BLOQUEADO };
  return { ok: true, error: "", doc: { ...doc, inconsistenciasOk: ((doc && doc.inconsistenciasOk) || []).filter((m) => m.id !== id) } };
}

// Qué falta para aprobar (lista vacía = se puede aprobar).
export function motivosSinAprobar(doc, opts) {
  const ms = [];
  const ps = (doc && doc.periodos) || [];
  if (!ps.length) ms.push("No tiene períodos.");
  const avisos = ((doc && doc.revisar) || []).filter((r) => r.estado !== "Resuelto").length;
  if (avisos) ms.push(avisos === 1 ? "Queda 1 aviso «Por revisar»." : `Quedan ${avisos} avisos «Por revisar».`);
  ps.forEach((p) => {
    const est = (p.revision && p.revision.estado) || "Pendiente";
    const et = `«${etiquetaPeriodo(p)}»`;
    if (est === "Pendiente") ms.push(`${et} está pendiente de confirmar.`);
    else if (est === "No se pudo confirmar") ms.push(`${et} está en «No se pudo confirmar».`);
    if (!tipoVigente(p)) ms.push(`${et} no tiene tipo de nómina.`);
  });
  if (ps.length) {
    const items = opts && opts.items ? opts.items : inconsistenciasPersona(doc, opts);
    const errs = items.filter((i) => !i.resuelto && i.gravedad === "error");
    const porCorregir = items.filter((i) => !i.resuelto && i.porCorregir).length;
    const porRevisar = items.filter((i) => !i.resuelto && i.gravedad === "revisar" && !i.porCorregir).length;
    if (errs.length) ms.push(errs.length === 1 ? `Hay 1 error de fechas: «${errs[0].corto}».` : `Hay ${errs.length} errores de fechas: ${errs.map((i) => `«${i.corto}»`).join(", ")}.`);
    if (porCorregir) ms.push(porCorregir === 1 ? "Queda 1 aviso de fechas por corregir (lo marcaste «No es correcto»): corrige las fechas." : `Quedan ${porCorregir} avisos de fechas por corregir (los marcaste «No es correcto»): corrige las fechas.`);
    if (porRevisar) ms.push(porRevisar === 1 ? "Queda 1 aviso de fechas por revisar: márcalo «Es correcto» (con nota) o corrige las fechas." : `Quedan ${porRevisar} avisos de fechas por revisar: márcalos «Es correcto» (con nota) o corrige las fechas.`);
  }
  return ms;
}
export function aprobarPersona(doc, usuario, cuando, opts) {
  if (estaBloqueada(doc)) return { ok: false, error: "Este trabajador ya está aprobado." };
  const ms = motivosSinAprobar(doc, opts);
  if (ms.length) return { ok: false, error: `No se puede aprobar todavía: ${ms.join(" ")}` };
  return { ok: true, error: "", doc: { ...doc, aprobacion: { por: usuario || "", cuando: cuando || "" }, historialAprobacion: [...(doc.historialAprobacion || []), { accion: "Aprobado", por: usuario || "", cuando: cuando || "", nota: "" }] } };
}
export function reabrirPersona(doc, nota, usuario, cuando) {
  if (!estaBloqueada(doc)) return { ok: false, error: "Este trabajador no está aprobado." };
  if (!txt(nota)) return { ok: false, error: "Escribe en la nota por qué se reabre." };
  return { ok: true, error: "", doc: { ...doc, aprobacion: null, historialAprobacion: [...(doc.historialAprobacion || []), { accion: "Reabierto", por: usuario || "", cuando: cuando || "", nota: txt(nota) }] } };
}

// confirmado | no_confirmado | por_revisar | pendiente
export function estadoPersona(doc) {
  if (doc && doc.aprobacion) return "aprobado";
  const ps = (doc && doc.periodos) || [];
  const hayAvisos = ((doc && doc.revisar) || []).some((r) => r.estado !== "Resuelto");
  const pend = ps.filter((p) => !p.revision || p.revision.estado === "Pendiente");
  if (ps.length && !pend.length && !hayAvisos) return ps.some((p) => p.revision.estado === "No se pudo confirmar") ? "no_confirmado" : "confirmado";
  if (hayAvisos) return "por_revisar";
  return "pendiente";
}
export const ROTULO_ESTADO = { aprobado: "Aprobado", confirmado: "Confirmado · por aprobar", no_confirmado: "No se pudo confirmar", por_revisar: "Por revisar", pendiente: "Pendiente" };
const ORDEN_ESTADO = { por_revisar: 0, pendiente: 1, no_confirmado: 2, confirmado: 3, aprobado: 4 };

export const TIPO_SIN_DEFINIR = "__sin";
// fechas: "errores" (con errores sin corregir) | "avisos" (con errores o avisos por revisar) | "orden" (sin ninguno).
export function filtrarPersonas(docs, { texto = "", anio = "", empresa = "", estado = "", tipo = "", fechas = "", vinculo = "" } = {}) {
  const t = sinAcentos(texto);
  const a = anio ? Number(anio) : null;
  const hoy = fechas ? hoyLocalISO() : "";
  return (docs || [])
    .filter((d) => {
      if (fechas) {
        const f = resumenFechas(d, { hoy });
        if (fechas === "errores" && f.estado !== "error") return false;
        if (fechas === "avisos" && f.estado === "ok") return false;
        if (fechas === "orden" && f.estado !== "ok") return false;
      }
      if (t && !(sinAcentos(d.nombre).includes(t) || String(d.cedula || "").toLowerCase().includes(t))) return false;
      if (a && !(d.periodos || []).some((p) => { const v = aniosVigentes(p); return v.primero <= a && a <= v.ultimo; })) return false;
      if (empresa && !(d.periodos || []).some((p) => empresaVigente(p) === empresa)) return false;
      if (estado && estadoPersona(d) !== estado) return false;
      if (vinculo === "aprendiz" && !tuvoAprendizaje(d)) return false; // «alguna vez» fue aprendiz
      if (tipo && !(d.periodos || []).some((p) => (tipo === TIPO_SIN_DEFINIR ? !tipoVigente(p) : tipoVigente(p) === tipo))) return false; // «alguna vez» fue de ese tipo
      return true;
    })
    .sort((x, y) => ORDEN_ESTADO[estadoPersona(x)] - ORDEN_ESTADO[estadoPersona(y)] || String(x.nombre).localeCompare(String(y.nombre)));
}

// ---- Una persona con varias cédulas (2026-12-09, a pedido de Fredy) ----
// Solo se agrupa la VISTA: cada cédula conserva su documento, sus períodos, adjuntos y aprobación. La marca `grupo: { principal, por, cuando }` va en cada cédula del grupo;
// `noAgrupar: [ids]` guarda «no, son personas distintas». Las funciones reciben documentos con su `id`.
export const nombreClave = (n) => sinAcentos(n).replace(/\s+/g, " ").trim();
const idGrupo = (d) => (d && d.grupo && d.grupo.principal) || "";

// Cédulas con el mismo nombre que aún no están agrupadas con `d` ni descartadas: la sugerencia «¿es la misma persona?».
export function candidatosMismaPersona(docs, d) {
  const k = nombreClave(d && d.nombre);
  if (!k) return [];
  const mio = idGrupo(d);
  return (docs || []).filter((o) => o.id !== d.id && nombreClave(o.nombre) === k && normCedula(o.cedula) !== normCedula(d.cedula)
    && !(mio && idGrupo(o) === mio) && !(d.noAgrupar || []).includes(o.id) && !(o.noAgrupar || []).includes(d.id));
}
// Las cédulas del grupo de `d` (la principal primero). Sin grupo, o con una sola cédula viva: [d].
export function miembrosDeGrupo(docs, d) {
  const g = idGrupo(d);
  if (!g) return [d];
  const m = (docs || []).filter((x) => idGrupo(x) === g);
  if (m.length < 2) return [d];
  return m.sort((a, b) => (a.id === g ? -1 : 0) - (b.id === g ? -1 : 0) || String(a.cedula).localeCompare(String(b.cedula)));
}
export const principalDe = (miembros) => (miembros || []).find((m) => m.id === idGrupo(m)) || (miembros || [])[0];
// Agrupa las cédulas `ids` con `principalId` como principal (si alguna ya tenía grupo, se suma todo ese grupo). Devuelve { ok, error, escribir:[{id, doc}] }.
export function agruparPersonas(docs, ids, principalId, usuario, cuando) {
  const todos = docs || [];
  const elegidos = new Set(ids || []);
  if (!elegidos.has(principalId)) return { ok: false, error: "Escoge cuál es la cédula principal." };
  todos.filter((x) => elegidos.has(x.id)).forEach((x) => { const g = idGrupo(x); if (g) todos.filter((y) => idGrupo(y) === g).forEach((y) => elegidos.add(y.id)); });
  const miembros = todos.filter((x) => elegidos.has(x.id));
  if (miembros.length < 2) return { ok: false, error: "Hacen falta al menos dos cédulas para agrupar." };
  return { ok: true, error: "", escribir: miembros.map((m) => ({ id: m.id, doc: { ...m, grupo: { principal: principalId, por: usuario || "", cuando: cuando || "" } } })) };
}
// Quita solo la marca de agrupación (no toca períodos, adjuntos ni aprobaciones).
export function desagruparPersonas(docs, d) {
  const ms = miembrosDeGrupo(docs, d);
  if (ms.length < 2) return { ok: false, error: "Esta persona no está agrupada." };
  return { ok: true, error: "", escribir: ms.map((m) => { const resto = { ...m }; delete resto.grupo; return { id: m.id, doc: resto }; }) };
}
// «No, son personas distintas»: deja de sugerirlo.
export function descartarSugerencia(d, otrosIds) {
  return { ...d, noAgrupar: [...new Set([...(d.noAgrupar || []), ...(otrosIds || [])])] };
}
// Estado de la persona agrupada: el más atrasado de sus cédulas.
export function estadoGrupo(miembros) {
  const ests = (miembros || []).map(estadoPersona);
  const estado = ests.reduce((a, b) => (ORDEN_ESTADO[b] < ORDEN_ESTADO[a] ? b : a), ests[0] || "pendiente");
  return { estado, aprobadas: ests.filter((e) => e === "aprobado").length, total: ests.length };
}
// Documento de lectura con los períodos de todas las cédulas (clave `docId::clave` para que no choquen; `_doc`, `_clave`, `_cedula` dicen de dónde vienen).
export function docCombinado(miembros) {
  const principal = principalDe(miembros);
  const periodos = miembros.flatMap((m) => (m.periodos || []).map((p) => ({ ...p, clave: `${m.id}::${p.clave}`, _clave: p.clave, _doc: m.id, _cedula: m.cedula })));
  const aprobada = miembros.every((m) => m.aprobacion);
  return derivados({ id: principal.id, cedula: principal.cedula, nombre: principal.nombre, periodos: ordenarPeriodos(periodos), revisar: [], inconsistenciasOk: miembros.flatMap((m) => m.inconsistenciasOk || []), ...(aprobada ? { aprobacion: principal.aprobacion } : {}) });
}
// De los avisos de fechas del grupo, los que tocan algún período de esa cédula (para decidir si se puede aprobar esa cédula).
export const avisosDeMiembro = (items, docId) => (items || []).filter((i) => (i.claves || []).some((c) => String(c).startsWith(`${docId}::`)));
// «Es correcto» en un grupo: la marca se guarda en la cédula principal; quitarla la borra de donde esté.
export function marcarFechaGrupo(miembros, id, nota, usuario, cuando, hoy, tipo = "correcto") {
  const r = marcarFechaCorrecta(docCombinado(miembros), id, nota, usuario, cuando, hoy, tipo);
  if (!r.ok) return r;
  const marca = r.doc.inconsistenciasOk.find((m) => m.id === id);
  const pr = principalDe(miembros);
  return { ok: true, error: "", escribir: [{ id: pr.id, doc: { ...pr, inconsistenciasOk: [...(pr.inconsistenciasOk || []).filter((m) => m.id !== id), marca] } }] };
}
export function quitarMarcaGrupo(miembros, id) {
  return { ok: true, error: "", escribir: miembros.filter((m) => (m.inconsistenciasOk || []).some((x) => x.id === id)).map((m) => ({ id: m.id, doc: { ...m, inconsistenciasOk: m.inconsistenciasOk.filter((x) => x.id !== id) } })) };
}
// Filas de la lista: una por persona (las cédulas agrupadas salen juntas). El filtro de estado se aplica al estado de la fila; los demás, si alguna cédula los cumple.
export function filasLista(docs, filtros = {}) {
  const { estado = "", ...resto } = filtros;
  const vistos = new Set();
  const filas = [];
  filtrarPersonas(docs, resto).forEach((d) => {
    const ms = miembrosDeGrupo(docs, d);
    const clave = ms.length > 1 ? `g:${idGrupo(d)}` : d.id;
    if (vistos.has(clave)) return;
    vistos.add(clave);
    const g = estadoGrupo(ms);
    filas.push({ id: ms.length > 1 ? principalDe(ms).id : d.id, miembros: ms, esGrupo: ms.length > 1, estado: g.estado, aprobadas: g.aprobadas, total: g.total });
  });
  return filas.filter((f) => !estado || f.estado === estado).sort((a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] || String(principalDe(a.miembros).nombre).localeCompare(String(principalDe(b.miembros).nombre)));
}

export function aniosDisponibles(docs) {
  const s = new Set();
  (docs || []).forEach((d) => (d.periodos || []).forEach((p) => { const v = aniosVigentes(p); for (let y = v.primero; y <= v.ultimo; y++) s.add(y); }));
  return [...s].sort((a, b) => b - a);
}

// Períodos que cubren un año (con los años vigentes). Sirve para la línea de tiempo y para las tarjetas de año con clic.
export function periodosDelAnio(doc, anio) {
  return ((doc && doc.periodos) || []).filter((p) => { const v = aniosVigentes(p); return v.primero <= anio && anio <= v.ultimo; });
}

// ---- Problemas por año (tarjeta de año pulsada) ----
// Un aviso de fechas toca un año si alguno de los períodos que involucra cubre ese año. Un «Por revisar» de la base toca solo el año que trae.
export function fechasDelAnio(items, doc, anio) {
  const claves = new Set(periodosDelAnio(doc, anio).map((p) => p.clave));
  return (items || []).filter((i) => (i.claves || []).some((c) => claves.has(c)));
}
export function revisarDelAnio(avisos, anio) {
  return (avisos || []).filter((r) => Number(r.anio) === Number(anio));
}
// Por año: cuántos avisos pendientes (sin contar informativos ni revisados) y si alguno es error. Solo años con pendientes.
export function pendientesPorAnio(items, avisos, doc) {
  const salida = {};
  (lineaDeTiempo(doc) || []).forEach(({ anio }) => {
    const f = fechasDelAnio(items, doc, anio).filter((i) => !i.resuelto && i.gravedad !== "info");
    const r = revisarDelAnio(avisos, anio).filter((x) => x.estado !== "Resuelto");
    const n = f.length + r.length;
    if (n) salida[anio] = { n, error: f.some((i) => i.gravedad === "error" || i.porCorregir) };
  });
  return salida;
}

// Línea de tiempo: un casillero por año con la(s) empresa(s) de ese año.
export function lineaDeTiempo(doc) {
  if (!doc || !doc.anioMin) return [];
  const salida = [];
  for (let y = doc.anioMin; y <= doc.anioMax; y++) {
    const delAnio = periodosDelAnio(doc, y);
    const empresas = [...new Set(delAnio.map((p) => empresaVigente(p)))];
    salida.push({ anio: y, empresas, periodos: delAnio.length, corregidos: delAnio.filter(tieneCorreccion).length, continua: delAnio.some((p) => { const e = aniosExtendidos(p); return !!e && y >= e.desde && y <= e.hasta; }) });
  }
  return salida;
}

// Cambios de empresa entre períodos seguidos (traslados).
export function traslados(doc) {
  const ps = ordenarPeriodos((doc && doc.periodos) || []);
  const salida = [];
  for (let i = 1; i < ps.length; i++) if (empresaVigente(ps[i]) !== empresaVigente(ps[i - 1])) salida.push({ de: empresaVigente(ps[i - 1]), a: empresaVigente(ps[i]), anio: aniosVigentes(ps[i]).primero });
  return salida;
}

// Filas para el Excel: una por período (fechas vigentes) y otra por persona-año.
export function filasHistorial(docs) {
  const salida = [];
  (docs || []).forEach((d) => (d.periodos || []).forEach((p) => {
    const v = fechasVigentes(p), r = p.revision || {};
    const ap = d.aprobacion || null;
    const av = aniosVigentes(p), bs = datoBase(p);
    salida.push({ cedula: d.cedula, nombre: d.nombre, empresa: nombreEmpresa(empresaVigente(p)), empresaBase: nombreEmpresa(bs.empresa), empresaCorregida: empresaCorregida(p) ? nombreEmpresa(p.empresaOk) : "",
      aniosBase: rangoDe(bs.primerAnio, bs.ultimoAnio), primerAnio: av.primero, ultimoAnio: av.ultimo, ingreso: v.ingreso, retiro: v.retiro, estado: r.estado || "Pendiente", evidencia: r.evidencia || "", nota: r.nota || "", por: r.por || "", cuando: r.cuando || "", fuentes: p.fuentes || "",
      tipoNomina: tipoVigente(p), vinculo: vinculoVigente(p), area: areaVigente(p), cargo: cargoVigente(p), origen: origenPeriodo(p), aprobado: ap ? "Aprobado" : "", aprobadoPor: ap ? ap.por || "" : "", aprobadoEn: ap ? ap.cuando || "" : "" });
  }));
  return salida;
}
// Hoja «Por tipo de nómina»: un período por fila, agrupado por tipo (Fiscal, Fiscal Destajo, Destajo, Prestación, Sin definir).
export function filasPorTipo(docs) {
  const orden = (t) => (TIPOS_NOMINA.includes(t) ? TIPOS_NOMINA.indexOf(t) : TIPOS_NOMINA.length);
  const salida = [];
  (docs || []).forEach((d) => (d.periodos || []).forEach((p) => {
    const v = fechasVigentes(p), r = p.revision || {};
    salida.push({ tipo: tipoVigente(p) || "Sin definir", cedula: d.cedula, nombre: d.nombre, empresa: nombreEmpresa(empresaVigente(p)), area: areaVigente(p), cargo: cargoVigente(p), ingreso: v.ingreso, retiro: v.retiro, estado: d.aprobacion ? "Aprobado" : (r.estado || "Pendiente") });
  }));
  return salida.sort((a, b) => orden(a.tipo) - orden(b.tipo) || String(a.nombre).localeCompare(String(b.nombre)) || String(a.ingreso).localeCompare(String(b.ingreso)));
}
// Hoja «Aprendices SENA»: un período de aprendizaje por fila (áreas incluidas), con si la persona siguió después como empleado.
export function filasAprendices(docs) {
  const salida = [];
  (docs || []).forEach((d) => {
    const ps = d.periodos || [];
    ps.filter(esAprendiz).forEach((p) => {
      const v = fechasVigentes(p), r = p.revision || {};
      const siguio = ps.some((o) => o !== p && !esAprendiz(o) && !!v.ingreso && (fechasVigentes(o).ingreso || "") >= v.ingreso);
      salida.push({ cedula: d.cedula, nombre: d.nombre, empresa: nombreEmpresa(empresaVigente(p)), ingreso: v.ingreso, retiro: v.retiro, area: areaVigente(p), cargo: cargoVigente(p), sugerido: vinculoSugerido(p), siguio, estado: d.aprobacion ? "Aprobado" : (r.estado || "Pendiente") });
    });
  });
  return salida.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)) || String(a.ingreso).localeCompare(String(b.ingreso)));
}
// Hoja «Cambios»: el registro de cambios de todos los períodos (quién corrigió qué y cuándo).
export function filasCambios(docs) {
  const salida = [];
  (docs || []).forEach((d) => (d.periodos || []).forEach((p) => (p.historialCambios || []).forEach((c) => {
    salida.push({ cedula: d.cedula, nombre: d.nombre, periodo: etiquetaPeriodo(p), cuando: c.cuando || "", por: c.por || "", campo: c.campo || "", antes: c.antes || "", despues: c.despues || "", marca: c.marca || "" });
  })));
  return salida.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)) || String(a.cuando).localeCompare(String(b.cuando)));
}
export function filasPorAnio(docs) {
  const salida = [];
  (docs || []).forEach((d) => (d.periodos || []).forEach((p) => {
    const v = fechasVigentes(p), r = p.revision || {};
    const av = aniosVigentes(p);
    for (let y = av.primero; y <= av.ultimo; y++) salida.push({ anio: y, empresa: nombreEmpresa(empresaVigente(p)), cedula: d.cedula, nombre: d.nombre, ingreso: v.ingreso, retiro: v.retiro, estado: r.estado || "Pendiente" });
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

// ---- Falta subir la liquidación (2026-12-21, a pedido de Fredy) ----
// Solo LECTURA: no cambia ningún dato de la base ni de las aprobaciones.
// Un año «con retiro aprobado» es el año del retiro de un período cuyo retiro Xiomara ya confirmó o corrigió.
// Para ese año se mira si el período tiene la liquidación adjunta (foto o PDF). Para el retiro que viene de ATLAS (Retiro en lote o Liquidación de
// Trabajador) se mira si ya hay una liquidación guardada en el historial de Nómina, y si está pagada o no.
export const retiroAprobado = (p) => {
  const r = p && p.revision;
  return !!r && (r.estado === "Confirmado" || r.estado === "Corregido") && !!aISO(fechasVigentes(p).retiro);
};
// miembros: documentos de la persona (una o varias cédulas). Devuelve { [año]: { estado: "falta"|"ok", pago?, total?, fuente } }.
// (2026-12-22, a pedido de Fredy) La liquidación que ya tiene ATLAS se reconoce por trabajador o por cédula y por el año de su fecha de corte
// (o de retiro / de liquidación); si tiene archivo se guarda el link para abrirla. Solo lectura.
const anioDeLiq = (l) => String((l && (l.fechaCorte || l.fechaRetiro || l.fechaLiquidacion)) || "").slice(0, 4);
const liqsDeMiembro = (liqs, m, a) => {
  const idM = idPersona(m && m.cedula);
  return (liqs || []).filter((l) => (a && l.trabajadorId && l.trabajadorId === a.id) || (idM && l.cedula && idPersona(l.cedula) === idM));
};
const mejorLiq = (lista) => [...lista].sort((x, y) => (y.archivoUrl ? 1 : 0) - (x.archivoUrl ? 1 : 0)
  || String(y.fechaCorte || y.fechaRetiro || "").localeCompare(String(x.fechaCorte || x.fechaRetiro || "")))[0];
const datosLiq = (liq) => ({
  estado: "ok", pago: liq.estadoPago === "pagada" ? "pagada" : "no_pagada", total: Number(liq.totalAPagar) || 0, enAtlas: true,
  ...(liq.archivoUrl ? { archivoUrl: liq.archivoUrl, archivoNombre: liq.archivoNombre || "" } : {}),
});
export function liquidacionesPorAnio(miembros, { soportes = [], atlasPorId = {}, liqs = [] } = {}) {
  const salida = {};
  const poner = (anio, nuevo) => {
    const antes = salida[anio];
    if (!antes) { salida[anio] = nuevo; return; }
    if (antes.estado === "falta" || nuevo.estado === "falta") salida[anio] = { ...(antes.estado === "falta" ? antes : nuevo), estado: "falta" };
  };
  const liqsAnio = {}; // año -> liquidaciones de ATLAS de la persona (todas sus cédulas)
  (miembros || []).forEach((m) => {
    (m.periodos || []).forEach((p) => {
      if (!retiroAprobado(p)) return;
      const anio = Number(aISO(fechasVigentes(p).retiro).slice(0, 4));
      const tiene = soportesDePeriodo(soportes, m.id, p.clave).length > 0;
      poner(anio, { estado: tiene ? "ok" : "falta", fuente: "periodo" });
    });
    const a = atlasPorId[idPersona(m.cedula)];
    liqsDeMiembro(liqs, m, a).forEach((l) => { const y = anioDeLiq(l); if (y) (liqsAnio[y] = liqsAnio[y] || []).push(l); });
    const ret = a ? aISO(a.fechaRetiro) : "";
    if (!ret) return;
    const anio = Number(ret.slice(0, 4));
    const liq = liqsAnio[String(anio)] && mejorLiq(liqsAnio[String(anio)]);
    if (liq) {
      salida[anio] = { ...datosLiq(liq), fuente: "atlas", retiro: ret };
    } else if (!(salida[anio] && salida[anio].estado === "ok")) {
      // (2026-12-22, a pedido de Fredy) Retirado en ATLAS sin liquidación guardada: ATLAS ya la tiene calculada (estimada en el Historial de
      // liquidaciones), así que el año se da por liquidado en ATLAS, marcado «estimada»; al guardarse la real se reemplaza sola.
      salida[anio] = a.activo === false
        ? { estado: "ok", estimada: true, enAtlas: true, fuente: "atlas", retiro: ret }
        : { estado: "falta", fuente: "atlas", retiro: ret };
    }
  });
  // Otros años con retiro aprobado (o ya en la línea): si ATLAS tiene una liquidación de ese año, el año queda cumplido.
  Object.keys(salida).forEach((y) => {
    const lista = liqsAnio[y];
    if (!lista || salida[y].enAtlas) return;
    salida[y] = { ...salida[y], ...datosLiq(mejorLiq(lista)) };
  });
  return salida;
}
export const aniosQueFaltan = (porAnio) => Object.keys(porAnio || {}).filter((y) => porAnio[y].estado === "falta").map(Number).sort((a, b) => a - b);

// ─── ADMINISTRACIÓN: CENTRO DE PARÁMETROS ─────────────────────────────────────
// (2026-11-23, a pedido de Fredy) Pantalla de SOLO LECTURA que junta en un lugar lo que se parametriza en ATLAS: qué hay configurado,
// con qué valor y qué falta. No escribe nada ni crea colecciones. Lee lo que ya existe: config/main (llega por props), users (props),
// nomina_trabajadores / nomina_areas / nomina_turnos / nomina_grupos_trabajo, config/planta_modulos, cotizador_parametros,
// bodega_config/main y corte_config/main. Las filas de Administración tienen botón «Abrir»; las de otros módulos dicen en texto dónde se edita.
import React, { useEffect, useMemo, useState, useCallback } from "react";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { getApps } from "firebase/app";
import { getFunctions, httpsCallable } from "firebase/functions";

// (2026-12-05, a pedido de Fredy) Copias de las constantes de Nómina que usa la sección «Nómina: reglas de pago» (solo para mostrar).
// Si cambian en modulo-nomina.jsx (SMMLV_2026, DIVISOR_HORAS_MES_EXTRA, RETARDOS_LIBRES_POR_MES, FECHA_INICIO_COBRO_PERMISO_HORAS,
// TOPE_PERMISOS_POR_MES), hay que cambiarlas también acá.
const NOM_SMMLV = 1750905;
const NOM_DIVISOR_HORAS = 210;
const NOM_RETARDOS_LIBRES = 3;
const NOM_TOPE_PERMISOS = 3;
const NOM_FECHA_INICIO = "2026-11-16";
// (2026-12-29) Tasas que usa la «Pausa total» (TASA_EPS_TRABAJADOR, TASA_PENSION_TRABAJADOR, TASA_PENSION_EMPLEADOR de modulo-nomina.jsx).
const NOM_SALUD_PAUSA = 4;
const NOM_PENSION_TRAB = 4;
const NOM_PENSION_EMP = 12;
const pesos = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("es-CO");

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const lista = (v) => (Array.isArray(v) ? v : []);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const muestra = (arr, max = 6) => (arr.length <= max ? arr.join(", ") : `${arr.slice(0, max).join(", ")} y ${arr.length - max} más`);

// Lee una colección o un documento sin tumbar la pantalla si falla (permisos, red).
async function leerColeccion(db, nombre) {
  try {
    const s = await getDocs(collection(db, nombre));
    return { ok: true, data: s.docs.map((d) => ({ ...d.data(), id: d.id })) };
  } catch (e) {
    return { ok: false, data: [], error: e?.message || "sin permiso" };
  }
}
async function leerDoc(db, col, id) {
  try {
    const s = await getDoc(doc(db, col, id));
    return { ok: true, existe: s.exists(), data: s.exists() ? s.data() : null };
  } catch (e) {
    return { ok: false, existe: false, data: null, error: e?.message || "sin permiso" };
  }
}

// Estado de la clave fija de autorización (la colección es solo del servidor: se pregunta con la función; solo la ve el administrador).
async function leerEstadoClave() {
  try {
    const app = getApps()[0];
    if (!app) return { ok: false, error: "sin conexión a las funciones" };
    const r = await httpsCallable(getFunctions(app), "nominaClaveFijaEstado")({});
    return { ok: true, ...(r.data || {}) };
  } catch (e) {
    return { ok: false, error: e?.message || "sin permiso" };
  }
}

const ESTADOS = {
  ok: { txt: "Completo", color: "jade", bg: "jadeBg" },
  aviso: { txt: "Revisar", color: "amber", bg: "amberBg" },
  falta: { txt: "Sin configurar", color: "coral", bg: "coralBg" },
  info: { txt: "Informativo", color: "denim", bg: "denimBg" },
};

// Arma todas las secciones a partir de los datos leídos. Función pura: se puede probar sin pantalla.
export function construirParametros({ config, users, datos }) {
  const cfg = config || {};
  const us = lista(users);
  const secciones = [];
  const fila = (id, nombre, estado, valor, donde, extra = {}) => ({ id, nombre, estado, valor, donde, ...extra });
  const noLeido = (d, nombre, donde) => fila("nl_" + nombre, nombre, "aviso", "No se pudo leer (" + (d.error || "sin permiso") + ")", donde);

  // ── Diseño y catálogos (Administración) ───────────────────────────────────
  const catalogo = (id, nombre, arr, tab, vacioMsg) => {
    const a = lista(arr);
    return fila(id, nombre, a.length ? "ok" : "falta", a.length ? `${a.length} · ${muestra(a.map((x) => (typeof x === "string" ? x : x.nombre || x.label || x.id)).filter(Boolean), 5)}` : vacioMsg || "Vacío", "Administración → " + nombre, { tab });
  };
  const etapas = lista(cfg.stages);
  const diasEtapas = etapas.reduce((s, e) => s + (Number(e.days) || 0), 0);
  const cats = lista(cfg.categorias);
  const conBloque = new Set([...lista(cfg.bloquesCategoria).map((b) => norm(b.categoria)), ...lista(cfg.codigosReferencia).map((c) => norm(c.categoria))]);
  const catsSinCodigo = cats.filter((c) => !conBloque.has(norm(c)));
  const clientes = lista(cfg.clientes);
  const extras = cfg.notificacionesExtras && typeof cfg.notificacionesExtras === "object" ? cfg.notificacionesExtras : {};
  const nExtras = Object.values(extras).reduce((s, a) => s + lista(a).length, 0);
  secciones.push({
    id: "diseno", titulo: "Diseño y catálogos", icono: "🎨", filas: [
      fila("etapas", "Etapas", etapas.length ? "ok" : "falta", etapas.length ? `${plural(etapas.length, "etapa", "etapas")} · ${diasEtapas} días en total` : "Sin etapas", "Administración → Etapas", { tab: "etapas" }),
      catalogo("categorias", "Categorías", cats, "categorias"),
      catalogo("siluetas", "Siluetas", cfg.siluetas, "siluetas"),
      fila("lineas", "Línea", lista(cfg.lineas).length ? "ok" : "falta", lista(cfg.lineas).length ? `${lista(cfg.lineas).length} líneas · ${Object.keys(cfg.lineaGrupoMap || {}).length} con grupo` : "Vacío: cargar líneas desde Busint", "Administración → Línea", { tab: "lineas" }),
      catalogo("rangos", "Rangos", cfg.rangos, "rangos"),
      fila("codigos", "Códigos de Referencia", catsSinCodigo.length ? "aviso" : cats.length ? "ok" : "falta",
        `${plural(lista(cfg.bloquesCategoria).length, "bloque", "bloques")} por categoría · ${plural(lista(cfg.codigosReferencia).length, "regla puntual", "reglas puntuales")}` + (catsSinCodigo.length ? ` · sin código: ${muestra(catsSinCodigo, 4)}` : ""), "Administración → Códigos de Referencia", { tab: "codigos_referencia" }),
      catalogo("disenadores", "Diseñadores", cfg.disenadores, "disenadores"),
      catalogo("kpi_areas", "Áreas (KPI)", cfg.kpiAreas, "kpi_areas"),
      catalogo("talleres", "Talleres de Muestra", cfg.talleresMuestra, "talleres"),
      catalogo("prioridades", "Prioridades de Muestra", cfg.prioridadesMuestra, "prioridades"),
      fila("clientes", "Clientes", clientes.length ? "ok" : "falta", clientes.length ? `${clientes.length} · ${muestra(clientes.map((c) => c.nombre).filter(Boolean), 5)}` : "Vacío", "Administración → Clientes", { tab: "clientes" }),
      fila("notif", "Notificaciones (destinatarios extra)", "info", nExtras ? `${plural(nExtras, "destinatario", "destinatarios")} en ${plural(Object.keys(extras).length, "aviso", "avisos")}` : "Sin destinatarios extra", "Administración → Notificaciones", { tab: "notificaciones" }),
    ],
  });

  // ── Accesos ───────────────────────────────────────────────────────────────
  const roles = lista(cfg.roles);
  const nombresRol = new Set(roles.map((r) => norm(r.name)));
  const rolesVacios = roles.filter((r) => !lista(r.modulos).length && !lista(r.perms).length).map((r) => r.name);
  const sinRol = us.filter((u) => u.role !== "Cliente" && !nombresRol.has(norm(u.role))).map((u) => u.name || u.username);
  const admins = us.filter((u) => u.isAdmin).map((u) => u.name || u.username);
  const lideresSinArea = us.filter((u) => (u.nominaLiderArea || u.nominaLiderAsistencia || u.nominaLiderResumen) && !u.areaNomina).map((u) => u.name || u.username);
  secciones.push({
    id: "accesos", titulo: "Accesos", icono: "🔐", filas: [
      fila("roles", "Roles", roles.length ? (rolesVacios.length ? "aviso" : "ok") : "falta",
        roles.length ? `${plural(roles.length, "rol", "roles")}` + (rolesVacios.length ? ` · sin ningún acceso: ${muestra(rolesVacios, 4)}` : "") : "Sin roles", "Administración → Roles", { tab: "roles" }),
      fila("usuarios", "Usuarios", sinRol.length ? "aviso" : us.length ? "ok" : "falta",
        `${plural(us.length, "usuario", "usuarios")}` + (sinRol.length ? ` · con rol que ya no existe: ${muestra(sinRol, 4)}` : ""), "Administración → Usuarios", { tab: "usuarios" }),
      fila("admins", "Usuarios con «Acceso de administrador»", "info", admins.length ? `${admins.length} · ${muestra(admins, 6)}` : "Ninguno", "Administración → Usuarios → Accesos especiales", { tab: "usuarios" }),
      fila("lideres", "Líderes de área de Nómina con Área Interna", lideresSinArea.length ? "aviso" : "ok",
        lideresSinArea.length ? `Falta el Área Interna de: ${muestra(lideresSinArea, 5)}` : "Todos tienen su Área Interna", "Administración → Usuarios → Área Interna", { tab: "usuarios" }),
    ],
  });

  // ── Nómina ────────────────────────────────────────────────────────────────
  const dTr = datos.trabajadores, dAr = datos.areas, dTu = datos.turnos, dGr = datos.grupos;
  const nomina = [];
  if (!dTr.ok) nomina.push(noLeido(dTr, "Trabajadores", "Nómina → Administrativo → Trabajadores"));
  if (!dAr.ok) nomina.push(noLeido(dAr, "Área Interna", "Nómina → Administrativo → Área Interna"));
  if (dTr.ok && dAr.ok) {
    const activos = dTr.data.filter((t) => t.activo !== false);
    const nombresArea = new Set(dAr.data.map((a) => norm(a.nombre || a.id)));
    const sinArea = activos.filter((t) => !t.area || norm(t.area) === "sin asignar");
    const fueraCatalogo = [...new Set(activos.filter((t) => t.area && norm(t.area) !== "sin asignar" && !nombresArea.has(norm(t.area))).map((t) => t.area))];
    const sinTurno = activos.filter((t) => !t.turnoId);
    nomina.push(fila("trabajadores", "Trabajadores activos", sinArea.length ? "aviso" : activos.length ? "ok" : "falta",
      `${activos.length} activos` + (sinArea.length ? ` · ${sinArea.length} sin área asignada` : "") + (sinTurno.length ? ` · ${sinTurno.length} sin turno (horario completo)` : ""), "Nómina → Administrativo → Trabajadores"));
    nomina.push(fila("areas_fuera", "Áreas de trabajadores que no están en Área Interna", fueraCatalogo.length ? "aviso" : "ok",
      fueraCatalogo.length ? muestra(fueraCatalogo, 6) : "Todas las áreas existen en el catálogo", "Nómina → Administrativo → Área Interna"));
  }
  if (dAr.ok) {
    const sinGrupo = dAr.data.filter((a) => !a.grupoTrabajoId).map((a) => a.nombre || a.id);
    nomina.push(fila("areas", "Área Interna", dAr.data.length ? (sinGrupo.length ? "aviso" : "ok") : "falta",
      dAr.data.length ? `${plural(dAr.data.length, "área", "áreas")}` + (sinGrupo.length ? ` · sin Grupo de Trabajo: ${muestra(sinGrupo, 4)}` : "") : "Vacío", "Nómina → Administrativo → Área Interna"));
  }
  if (dGr.ok) nomina.push(fila("grupos", "Grupos de Trabajo", dGr.data.length ? "ok" : "info", dGr.data.length ? `${dGr.data.length} · ${muestra(dGr.data.map((g) => g.nombre).filter(Boolean), 5)}` : "Sin grupos (es solo organizativo)", "Nómina → Administrativo → Grupos de Trabajo"));
  else nomina.push(noLeido(dGr, "Grupos de Trabajo", "Nómina → Administrativo → Grupos de Trabajo"));
  if (dTu.ok) nomina.push(fila("turnos", "Turnos", dTu.data.length ? "ok" : "info", dTu.data.length ? `${dTu.data.length} · ${muestra(dTu.data.map((t) => t.nombre).filter(Boolean), 5)}` : "Sin turnos: todos con horario completo", "Nómina → Administrativo → Turnos"));
  else nomina.push(noLeido(dTu, "Turnos", "Nómina → Administrativo → Turnos"));
  secciones.push({ id: "nomina", titulo: "Nómina", icono: "👷", filas: nomina });

  // ── Nómina: reglas de pago (2026-12-05) ───────────────────────────────────
  // Reglas fijas en el código de Nómina (solo consulta). Lo que sí se lee en vivo: cuántos Destajo tienen mínimo garantizado, el tope de
  // permisos, las quincenas abiertas y si ya hay clave de autorización.
  const reglas = [];
  const dTope = datos.topePermisos, dAb = datos.quincenasAbiertas, dCl = datos.claveEstado;
  const tope = dTope && dTope.ok && dTope.existe && Number(dTope.data?.tope) >= 0 ? Number(dTope.data.tope) : NOM_TOPE_PERMISOS;
  const minQuincena = NOM_SMMLV / 2;
  reglas.push(fila("rp_permisos", "Permisos por horas", "info",
    `Rige desde el ${NOM_FECHA_INICIO}. Valor hora = sueldo ÷ ${NOM_DIVISOR_HORAS} (si no hay sueldo, salario mínimo ÷ ${NOM_DIVISOR_HORAS} = ${pesos(NOM_SMMLV / NOM_DIVISOR_HORAS)}). Se descuentan las horas no repuestas a Fiscal, Fiscal Destajo y Destajo con mínimo garantizado. Destajo sin mínimo garantizado: solo si en la quincena produjo menos del mínimo. Alerta desde el permiso n.º ${tope + 1} del mes.`,
    "Nómina → Novedades → Permisos (tope de permisos por mes: botón del calendario). El resto es regla fija del cálculo"));
  reglas.push(fila("rp_retardos", "Retardos", "info",
    `Sin tolerancia (7:01 ya es retardo). Los ${NOM_RETARDOS_LIBRES} primeros del mes son libres; desde el ${NOM_RETARDOS_LIBRES + 1}.º cada retardo descuenta 1 hora (sueldo ÷ ${NOM_DIVISOR_HORAS}). Aplica a todos y siempre se descuenta, también en Destajo.`,
    "Nómina → Novedades → Retardos del mes (Talento Humano puede forzar un descuento). El resto es regla fija"));
  reglas.push(fila("rp_dia", "Día completo sin venir", "info", "Licencia No Remunerada: se descuenta sueldo ÷ 30 (y auxilio ÷ 30) de ese día; también en Destajo con mínimo garantizado. No se puede reponer con horas.", "Nómina → Novedades → Permisos → «Día completo». Regla fija"));
  // (2026-12-29, a pedido de Fredy) Suspensión de contrato con «Pausa total» (caso aprendiz SENA con vacaciones colectivas).
  reglas.push(fila("rp_pausa", "Suspensión de contrato con «Pausa total»", "info",
    `Se registra con el motivo «Suspensión de Contrato» y la casilla «Pausa total». Sueldo y auxilio de transporte quedan en $0 por días de calendario (mes de 30 días: el 31 no cuenta y febrero se completa a 30). La empresa asume salud (${NOM_SALUD_PAUSA} %) y pensión (${NOM_PENSION_TRAB + NOM_PENSION_EMP} %: ${NOM_PENSION_TRAB} % del trabajador + ${NOM_PENSION_EMP} % de la empresa) sobre el sueldo de la ficha ÷ 30 por cada día de pausa, hasta 15 días por quincena; se ve en las columnas EPS, Pensión trab. y Pensión empresa de Nómina Fiscal (neto del trabajador en $0). ARL y caja no se calculan en la pausa. Los días que la persona venga a trabajar durante la pausa se pagan en Nómina Por Días y no cuentan como trabajados ni «con permiso» en Fiscal. Pensión, ARL y caja del aprendiz: por confirmar con el contador o el SENA.`,
    "Nómina → Novedades → Motivos de Ausencia → «+ Nueva Ausencia» (casilla «Pausa total»). Regla fija del cálculo"));
  // (2026-12-29, a pedido de Fredy) Prestaciones a pagar: programar pagos y recibo por pago.
  reglas.push(fila("rp_prest_programar", "Prestaciones a pagar: programar los pagos", "info",
    "Cada liquidación de prestaciones (prima, intereses, cesantías, vacaciones) se programa por concepto con su propia fecha y monto, y se puede partir en cuotas; varias personas a la vez. La suma de las cuotas no puede pasar de lo que falta por pagar. Si la fecha pasa del plazo legal de referencia (prima 30 de junio y 20 de diciembre, intereses 31 de enero, cesantías 14 de febrero) sale un aviso, sin bloquear; confírmalo con tu contador. Lo programado entra a Financiera → Cuánto debo pagar (y Qué pagar primero) en la fila «Prestaciones (prima, intereses…)»: plan del mes = cuotas programadas pendientes + lo pagado ese mes.",
    "Nómina → Liquidaciones → Prestaciones a pagar → Liquidaciones guardadas → «Programar». Regla fija"));
  reglas.push(fila("rp_prest_recibo", "Prestaciones a pagar: pago real y recibo por pago", "info",
    "Al marcar «Pagado» se registra el valor y la fecha reales (y la forma de pago) y se genera un recibo con número consecutivo (RP-0001…) que muestra lo pagado ese día y el saldo de lo que sigue pendiente de esa persona. Un pago parcial deja el resto como saldo del mismo concepto. La liquidación pasa a «Pagada» solo cuando todo lo liquidado está cubierto. «Deshacer» anula el pago: el recibo queda ANULADO (se puede ver, no vale) y el saldo vuelve a subir. Hay también un recibo resumen con todos los pagos. El consecutivo se calcula con los recibos existentes (si dos personas pagan en el mismo segundo podrían repetirse). Cuenta de referencia: no soy abogado ni contador.",
    "Nómina → Prestaciones a pagar → «Pagos y recibos», o Financiera → Cuánto debo pagar → «Pagado / recibo». Regla fija"));
  // (2026-12-29, a pedido de Fredy) Liquidaciones de retiro: pagos parciales por concepto con recibo por pago.
  reglas.push(fila("rp_liq_retiro_parciales", "Liquidaciones de retiro: pagos parciales y recibo por pago", "info",
    "Cada liquidación de retiro se puede pagar por partes y por concepto (cesantías, intereses, prima y vacaciones), con el valor y la fecha reales y la forma de pago. Cada pago genera un recibo con consecutivo propio (RL-0001…) que muestra lo pagado y el saldo pendiente. El estado del Historial es PAGADA, NO PAGADA o PAGO PARCIAL y se calcula con los pagos; las tarjetas «Total pagado» y «Total por pagar» suman lo realmente pagado y lo que falta. Las liquidaciones ya marcadas «Pagada» no cambian (se toman como pagadas por completo; para registrarles pagos hay que devolverlas a «No pagada»). Se pueden programar cuotas con fecha; Financiera cuenta solo el saldo. En el Excel, «Solo primas por pagar» resta la prima ya pagada. «Deshacer» un pago deja su recibo ANULADO. Cuenta de referencia: confirmar con el contador.",
    "Nómina → Liquidaciones → Historial → «💳 Pagos». Regla fija"));
  // (2026-12-30, a pedido de Fredy) Destajo retirado con «Pagarle por día trabajado»: se paga en Nómina Por Días.
  reglas.push(fila("rp_destajo_retirado_pordia", "Destajo retirado con «Pagarle por día»: se paga en Pago por días", "info",
    "Un trabajador de Destajo retirado que sigue viniendo y tiene marcado «Pagarle por día trabajado» en su ficha (sin salario mínimo garantizado) se paga en Nómina → Pago por días, agregándolo con «＋ Agregar persona» → «Incluir retirados»: los días del huellero posteriores a su fecha de retiro × el valor del día de la ficha (editable en la fila), sin cargas prestacionales. Nómina Destajo deja de mostrarlo esa quincena para no pagarle dos veces. Los días hasta su retiro y las quincenas ya confirmadas se quedan donde estaban. Los Destajo retirados sin esa marca siguen pagándose por producción o Causación Manual.",
    "Nómina → Pago por días → Agregar persona. Regla fija"));
  // (2026-12-30, a pedido de Fredy) La liquidación de retiro se genera sola al retirar.
  reglas.push(fila("rp_liq_retiro_automatica", "Liquidación de retiro: se genera sola al retirar", "info",
    "Apenas se retira a alguien en Retiro en lote, ATLAS calcula su liquidación (misma fórmula de «✓ Liquidar») y la guarda como NO PAGADA, lista para pagar por partes desde «💳 Pagos». Si no se puede (sin fecha de ingreso en la ficha, cálculo que falla o cruce de fechas con otra liquidación), el retirado queda como «FALTA LIQUIDACIÓN» y el aviso dice qué falta. El botón «✓ Liquidar todos (N)» del Historial genera de una vez las de los retirados que siguen sin liquidación. La liquidación queda con los datos del momento: si después se corrigen faltas, permisos o vacaciones, se borra con 🗑 (el retirado vuelve a «falta liquidación») y se genera de nuevo. No es asesoría legal: validar con abogado o contador.",
    "Nómina → Liquidaciones → Retiro en lote / Historial. Regla fija"));
  // (2026-12-30, a pedido de Fredy) Prestaciones a pagar: liquidar y registrar el pago de una vez.
  reglas.push(fila("rp_prestaciones_liquidar_y_pagar", "Prestaciones a pagar: «Liquidar y registrar pago»", "info",
    "Al liquidar a los seleccionados en Prestaciones a pagar hay dos botones: «Solo liquidar» (queda NO PAGADA, como siempre) y «Liquidar y registrar pago». Este último guarda la liquidación y abre de una vez la ventana «Pagos y recibos» (pago por concepto, por ejemplo solo la prima, con valor y fecha reales y recibo); con varias personas abre la ventana de cada una, una tras otra. Además, cada fila de la tabla tiene su botón «💳 Pagos»: si falta liquidar algo de los conceptos activos en «Qué liquidar», lo liquida (queda NO PAGADA) y abre la ventana; si ya está liquidado, abre su liquidación guardada. Para pagar solo la prima, deja activo solo ese concepto antes de liquidar, o liquida todo y registra el pago solo en la prima. En la tabla, cada concepto ya liquidado dice si está «✓ pagada», en «pago parcial» (pagado y falta) o «liquidada · sin pagar», según los pagos registrados; «liquidada» no significa pagada.",
    "Nómina → Prestaciones a pagar → Liquidar. Regla fija"));
  // (2026-12-30, a pedido de Fredy) Tabulador de Asistencia: los retirados salen los días en que todavía trabajaban.
  reglas.push(fila("rp_tabulador_retirados_fecha", "Tabulador de Asistencia: los retirados salen en las fechas en que aún trabajaban", "info",
    "En el Tabulador de Asistencia del área, al escoger una fecha salen también los trabajadores que hoy están retirados y que en ese día todavía trabajaban (fecha entre su ingreso y su fecha de retiro, inclusive), con la etiqueta «retirado el dd/mm/aaaa»: es un hecho que ya pasó y su asistencia o falta de ese día cuenta. Después de su fecha de retiro solo salen los marcados «retirado · sigue viniendo». No cambia el retiro, la liquidación ni la nómina; la asistencia que se marque sí queda registrada como la de cualquier otro día.",
    "Nómina → Tabulador de Asistencia. Regla fija"));
  // (2026-12-30, a pedido de Fredy) Recibo de liquidación de retiro: fechas de la licencia no remunerada.
  reglas.push(fila("rp_liq_fechas_licencia", "Liquidación de retiro: el recibo muestra las fechas que faltó", "info",
    "El recibo de la liquidación de retiro, además de «Días no trabajados (sin sueldo)», muestra las fechas: una sección «Fechas de licencia no remunerada» (cada rango con los días laborales que descuenta) y la ya existente «Fechas de días sin justificar». También se ven en la pantalla al calcular la liquidación. En las liquidaciones guardadas antes, las fechas de la licencia se calculan al imprimir el recibo con los permisos registrados.",
    "Nómina → Liquidaciones → Historial → 🖨 recibo. Regla fija"));
  reglas.push(fila("rp_recibo_dias_no_vino", "Recibo quincenal: días que no vino", "El desprendible de pago de cada quincena muestra qué fechas no vino el trabajador y por qué.", "Todos los tipos de nómina (Fiscal, Fiscal Destajo, Destajo, Por días, Prestación de Servicios). Bloque «📋 Días que no vino» con cada fecha y su motivo: «Falta sin justificar» o «Licencia no remunerada» (o Suspensión de contrato sin pausa total). Fiscal y Fiscal Destajo muestran cuánto descuenta cada día (sueldo + auxilio ÷ 30); Destajo dice «Se paga por producción» y Por días «Ese día no se paga». No salen permisos con sueldo, vacaciones ni incapacidades; un día ya justificado no sale; si no faltó ninguno el bloque no se imprime. En quincenas ya guardadas las fechas se calculan al imprimir con las faltas y permisos registrados. No cambia ningún valor de la nómina.", "Nómina → recibo de liquidación (pago quincenal). Regla fija"));
  reglas.push(fila("rp_incap", "Incapacidad", "info", "Solo suma al pago de la quincena en Nómina Fiscal (con piso del mínimo, SMMLV ÷ 30 por día). En Fiscal Destajo y Destajo no se suma ni se resta; sigue registrada y cuenta en las estadísticas. «Incapacidades por cobrar» (EPS/ARL) es solo Fiscal.", "Nómina → Novedades → Permisos (registro) · Liquidaciones → Incapacidades por cobrar. Regla fija"));
  if (dTr.ok) {
    const destajo = dTr.data.filter((t) => t.activo !== false && t.tipoNomina === "Destajo");
    const conMin = destajo.filter((t) => t.salarioMinimoGarantizado);
    const porDia = destajo.filter((t) => t.pagoPorDia);
    reglas.push(fila("rp_minimo", "Salario mínimo garantizado (Destajo)", "info",
      `Salario mínimo 2026: ${pesos(NOM_SMMLV)}; mínimo de la quincena: ${pesos(minQuincena)} más el auxilio de la ficha ÷ 2. De ${plural(destajo.length, "Destajo activo", "Destajo activos")}: ${conMin.length} con mínimo garantizado, ${porDia.length} con «Pagar por día» y ${destajo.length - conMin.length - porDia.length} pagados por lo que producen. La ayuda de salario mínimo es la diferencia entre el mínimo y lo producido.`,
      "Nómina → Administrativo → Trabajadores → ficha del trabajador"));
    // (2026-12-21, a pedido de Fredy) Destajo retirados que siguen por operación.
    const retirados = dTr.data.filter((t) => t.activo === false && t.tipoNomina === "Destajo");
    reglas.push(fila("rp_destajo_retirados", "Destajo retirados que siguen por operación", "info",
      `Todo trabajador de Destajo que se retira sigue disponible en Registrar Producción (aparece como «retirado · por operación») para causarle producción. En Nómina Destajo entra a la quincena solo si tiene producción registrada en ese periodo y se le paga como a cualquier Destajo. Hoy hay ${plural(retirados.length, "Destajo retirado", "Destajo retirados")}. No cambia su ficha ni su liquidación de retiro, y los retirados de otras nóminas no aparecen.`,
      "Nómina → Registrar Producción y Nómina Destajo. Regla fija"));
    // (2026-12-29, a pedido de Fredy) Fiscal / Fiscal Destajo retirados que siguen viniendo: Pago por días.
    const retFiscal = dTr.data.filter((t) => t.activo === false && (t.tipoNomina === "Fiscal" || t.tipoNomina === "Fiscal Destajo"));
    reglas.push(fila("rp_fiscal_retirado_dias", "Fiscal y Fiscal Destajo retirados que siguen viniendo: se pagan en Pago por días", "info",
      `El retirado de Fiscal o Fiscal Destajo que sigue trabajando NO se paga por operación: se paga en Nómina → Pago por días, agregándolo con «＋ Agregar persona» → «Incluir retirados». Solo cuentan los días con huellero posteriores a su fecha de retiro, a valor día de su sueldo, sin cargas prestacionales. Hoy hay ${plural(retFiscal.length, "retirado Fiscal o Fiscal Destajo", "retirados Fiscal o Fiscal Destajo")}. Los de Destajo siguen en Nómina Destajo.`,
      "Nómina → Pago por días → Agregar persona. Regla fija"));
  } else reglas.push(noLeido(dTr, "Salario mínimo garantizado (Destajo)", "Nómina → Administrativo → Trabajadores"));
  if (dCl) {
    reglas.push(!dCl.ok
      ? fila("rp_clave", "Clave de autorización (vacaciones, retiro, reactivar, abrir quincena)", "aviso", "No se pudo consultar (" + (dCl.error || "sin permiso") + ")", "Nómina → Novedades → Códigos de autorización")
      : fila("rp_clave", "Clave de autorización (vacaciones, retiro, reactivar, abrir quincena)", dCl.configurada ? "ok" : "falta",
        dCl.configurada ? `Definida${dCl.actualizadaPor ? " por " + dCl.actualizadaPor : ""}. El administrador no la necesita; 5 intentos fallidos bloquean 10 minutos.` : "Sin definir: nadie, salvo el administrador, puede autorizar esas acciones",
        "Nómina → Novedades → Códigos de autorización (solo el administrador la cambia)"));
  }
  if (dAb) {
    reglas.push(!dAb.ok
      ? noLeido(dAb, "Quincenas abiertas para editar", "Nómina → cada pantalla de nómina")
      : fila("rp_abiertas", "Quincenas abiertas para editar", dAb.data.length ? "aviso" : "ok",
        dAb.data.length ? `${dAb.data.length} abierta${dAb.data.length === 1 ? "" : "s"}: ${muestra(dAb.data.map((a) => a.id), 4)}. Hay que volver a calcular y confirmar para cerrarlas.` : "Ninguna",
        "Nómina → cada pantalla de nómina → «Abrir quincena para editar»"));
  }
  secciones.push({ id: "nomina_reglas", titulo: "Nómina: reglas de pago", icono: "💵", filas: reglas });

  // ── Talento Humano: presupuesto por eventos (2026-12-29) ──────────────────
  const th = [];
  const dEv = datos.eventosTalento, dPr = datos.presTalento, dGa = datos.gastosTalento;
  const anioP = datos.anioPresTalento || new Date().getFullYear() + 1;
  if (dEv && dPr) {
    if (!dEv.ok || !dPr.ok) th.push(noLeido(!dEv.ok ? dEv : dPr, `Presupuesto ${anioP} por eventos`, "Nómina → Personal → Gastos de Talento Humano"));
    else {
      const delAnio = dEv.data.filter((e) => e.valores && e.valores[String(anioP)]);
      const guardadoEv = dPr.existe && dPr.data?.modo === "eventos";
      th.push(fila("th_presupuesto", `Presupuesto ${anioP} por eventos`, guardadoEv ? "ok" : delAnio.length ? "aviso" : "falta",
        guardadoEv ? `${plural(delAnio.length, "evento", "eventos")} · guardado por ${pesos(dPr.data.total)}${dPr.data.actualizadoPor ? " (" + dPr.data.actualizadoPor + ")" : ""}`
          : delAnio.length ? `${plural(delAnio.length, "evento creado", "eventos creados")} pero el presupuesto no se ha guardado (se guarda con «Guardar presupuesto»)`
            : dPr.existe ? `Hay un presupuesto mes por mes guardado por ${pesos(dPr.data.total)}; todavía no hay eventos` : "Sin eventos: se crean en «Presupuesto por eventos»",
        "Nómina → Personal → Gastos de Talento Humano → 🎉 Presupuesto por eventos"));
    }
  }
  th.push(fila("th_reglas", "Cómo se calcula el presupuesto por eventos", "info",
    "Cada evento tiene un mes y un valor: fijo, o por persona × las personas activas (trabajadores activos de Nómina). El presupuesto de cada mes es la suma de sus eventos y el total anual alimenta la tarjeta de Mi Día de Talento Humano. «Mes por mes» muestra ese mismo presupuesto en solo lectura (con un ítem filtrado solo muestra el sugerido como referencia). Un presupuesto mes por mes guardado antes no se borra: al reemplazarlo pide confirmar y queda copiado.",
    "Nómina → Personal → Gastos de Talento Humano. Regla fija"));
  th.push(fila("th_comparar", "Comparar eventos con años anteriores", "info",
    "Lo gastado por evento sale de las facturas de Busint cargadas al evento (dato exacto); si el evento no tiene facturas ese año se toma el total del mes y se marca «~ aproximado». Un gasto de más de 20 veces la mediana de los años con gasto es «dato atípico»: no entra en el promedio y conviene revisar la factura.",
    "Nómina → Personal → Gastos de Talento Humano → Comparar con años anteriores. Regla fija"));
  if (dGa) {
    th.push(!dGa.ok ? noLeido(dGa, "Facturas cargadas a eventos", "Nómina → Personal → Gastos de Talento Humano")
      : fila("th_facturas", "Facturas de Talento Humano cargadas a un evento", !dGa.data.length ? "info" : dGa.data.some((g) => !g.eventoId) ? "aviso" : "ok",
        dGa.data.length ? `${dGa.data.filter((g) => g.eventoId).length} con evento · ${dGa.data.filter((g) => !g.eventoId).length} sin evento (de ${dGa.data.length} facturas traídas de Busint)` : "Todavía no se han traído facturas de Busint",
        "Nómina → Personal → Gastos de Talento Humano → «Asignar facturas» en cada evento"));
  }
  secciones.push({ id: "talento_presupuesto", titulo: "Talento Humano: presupuesto", icono: "💜", filas: th });

  // ── Costos: estructura por bolitas en ¿Cubro mis costos? (2026-12-29) ─────
  const bol = [];
  const dBol = datos.bolitasCfg;
  bol.push(fila("bol_impuestos", "Bolita «Impuestos»", "info",
    "Solo cuentan ICA (industria y comercio) y retención en la fuente. Predial, vehículos, timbre y demás impuestos quedan fuera de la bolita con su motivo (siguen contando en «Gastos del mes» si están activos). El contador debe confirmar que la retención en la fuente sea costo de la operación; no es asesoría contable.",
    "Planeación → Tablero de Costos → ¿Cubro mis costos? → 2.1 Bolitas. Regla fija"));
  bol.push(fila("bol_papeleria", "Bolita «Papelería»", "info",
    "Va el concepto de Busint con código CPAPE («Útiles de papelería y fotocopias»); también lo que en el nombre diga papelería, útiles, tóner o fotocopias.",
    "¿Cubro mis costos? → 2.1 Bolitas. Regla fija"));
  bol.push(fila("bol_transportes", "Bolitas «Transporte nacional» y «Transporte urbano»", "info",
    "Transporte nacional: códigos STR («Servicio de trans mercancía», cuando se factura como Veloenvíos) y *STR («*Servicio de transp. mercancía CIF sin factura»), y las transportadoras. También TMUES («Servicio transporte muestras CIF», cuando se envían muestras). Transporte urbano: mensajería, domicilios y transporte interno. Cada concepto se puede cambiar de bolita desde la ventana de la bolita («Va en la bolita») y vale para todos los meses.",
    "¿Cubro mis costos? → 2.1 Bolitas. Regla fija"));
  bol.push(fila("bol_lote", "Transporte de tela e insumos (ya va en el lote)", "info",
    "«*SERVICIO TRNSP. TELA E INSUMOS CIF» (código *TRTI, p. ej. el domiciliario al comprar insumos) ya va dentro del costo del lote: no suma a ninguna bolita. Se compara el gasto de Busint con el transporte que los lotes del periodo ya llevan (transporte por prenda × prendas despachadas, campo «Transporte» de Dado por Cumplido). La diferencia solo suma si Fredy lo elige. Si el gasto está activo en «Gastos del mes» se avisa porque se estaría contando dos veces.",
    "¿Cubro mis costos? → 2.1 Bolitas → Transporte urbano. Regla fija"));
  bol.push(fila("bol_tarifa", "Tarifa por prenda de cada bolita", "info",
    "Promedio de los últimos 3 meses cerrados con gastos guardados ÷ promedio de prendas despachadas de esos meses (de los cierres guardados; si no hay cierres, las del periodo actual). Las líneas apagadas en «Gastos del mes» no cuentan y se avisan en el cruce de la bolita.",
    "¿Cubro mis costos? → 2.1 Bolitas. Regla fija"));
  if (dBol) {
    bol.push(!dBol.ok ? noLeido(dBol, "Elecciones de bolita guardadas", "¿Cubro mis costos? → 2.1 Bolitas")
      : fila("bol_elecciones", "Conceptos que elegiste mover de bolita", "info",
        `${plural(Object.keys(dBol.data?.asignaciones || {}).length, "concepto cambiado a mano", "conceptos cambiados a mano")} · diferencia del transporte de tela: ${dBol.data?.loteSumaDiferencia ? "se suma" : "no se suma"}`,
        "¿Cubro mis costos? → 2.1 Bolitas → ventana de cada bolita"));
  }
  secciones.push({ id: "costos_bolitas", titulo: "Costos: bolitas de estructura", icono: "🫧", filas: bol });

  // ── Planta Yanko ──────────────────────────────────────────────────────────
  const dPl = datos.planta;
  const planta = [];
  if (!dPl.ok) planta.push(noLeido(dPl, "Módulos de Planta", "Planta → Carga por Módulos → ⚙ Configurar módulos"));
  else {
    const p = dPl.data || {};
    const mods = lista(p.modulos);
    const sinCap = mods.filter((m) => !(Number(m.capacidadDia) > 0)).map((m) => m.nombre);
    const sinCats = mods.filter((m) => !lista(m.categorias).length).map((m) => m.nombre);
    planta.push(fila("mods", "Módulos de Planta", !mods.length ? "falta" : sinCap.length || sinCats.length ? "aviso" : "ok",
      !mods.length ? "Ningún módulo configurado" : `${plural(mods.length, "módulo", "módulos")}` + (sinCap.length ? ` · sin capacidad/día: ${muestra(sinCap, 4)}` : "") + (sinCats.length ? ` · sin categorías: ${muestra(sinCats, 4)}` : ""),
      "Planta → Carga por Módulos → ⚙ Configurar módulos"));
    planta.push(fila("horizonte", "Horizonte de carga", p.horizonteDias ? "ok" : "info", p.horizonteDias ? `${p.horizonteDias} días` : "Por defecto", "Planta → Carga por Módulos → ⚙ Configurar módulos"));
    const def = (v, d) => (v ? `${v}` : `${d}`);
    const porDefecto = [p.disenoPocoDias, p.disenoLeadDias, p.disenoMinEnCamino].some((v) => !v);
    planta.push(fila("que_disenar", "«Qué diseñar»: poco trabajo · tiempo de un diseño · diseños en camino", "ok",
      `${def(p.disenoPocoDias, 10)} días · ${def(p.disenoLeadDias, 45)} días · ${def(p.disenoMinEnCamino, 3)} diseños` + (porDefecto ? " (alguno es el valor por defecto)" : ""), "Planta → Carga por Módulos → ⚙ Configurar módulos"));
  }
  secciones.push({ id: "planta", titulo: "Planta Yanko", icono: "🏭", filas: planta });

  // ── Cotizaciones, Bodega, Corte ───────────────────────────────────────────
  const otros = [];
  const dCo = datos.cotParametros;
  if (!dCo.ok) otros.push(noLeido(dCo, "Parámetros de Cotizaciones", "Cotizaciones → Parámetros por cliente"));
  else {
    const tienen = new Set(dCo.data.flatMap((p) => [norm(p.id), norm(p.nombre)]));
    const sinPropios = clientes.map((c) => c.nombre).filter((n) => n && !tienen.has(norm(n)));
    const hayGeneral = dCo.data.some((p) => norm(p.id) === "general");
    otros.push(fila("cot_general", "Parámetros generales de Cotizaciones", hayGeneral ? "ok" : "falta", hayGeneral ? "Definidos" : "No existen (los clientes sin parámetros propios no pueden cotizar bien)", "Cotizaciones → Parámetros por cliente"));
    otros.push(fila("cot_clientes", "Parámetros por cliente", "info", `${plural(dCo.data.filter((p) => norm(p.id) !== "general").length, "cliente con parámetros propios", "clientes con parámetros propios")}` + (sinPropios.length ? ` · usan los generales: ${muestra(sinPropios, 5)}` : ""), "Cotizaciones → Parámetros por cliente"));
  }
  const dBo = datos.bodega;
  otros.push(!dBo.ok ? noLeido(dBo, "Bodega", "Bodega → Despacho y Saldo → Código Edición")
    : fila("bod_pin", "Código (PIN) de edición de despachos", dBo.data?.pinEdicion ? "ok" : "aviso", dBo.data?.pinEdicion ? "Definido" : "Sin definir: Contabilidad no puede editar despachos guardados", "Bodega → Despacho y Saldo → Código Edición"));
  const dCt = datos.corte;
  otros.push(!dCt.ok ? noLeido(dCt, "Corte", "Planeación → Corte → Configuración")
    : fila("corte", "Configuración de Corte", dCt.existe ? "ok" : "falta", dCt.existe ? `${plural(lista(dCt.data.plantas).length, "planta", "plantas")} configuradas` : "No existe el documento de configuración", "Planeación → Corte → Configuración"));
  secciones.push({ id: "otros", titulo: "Cotizaciones, Bodega y Corte", icono: "🧩", filas: otros });

  // ── Ajustes que viven solo en un equipo ───────────────────────────────────
  let local = null;
  try { local = typeof localStorage !== "undefined" ? localStorage.getItem("atlas_proyeccion_deuda_opciones") : null; } catch { local = null; }
  secciones.push({
    id: "local", titulo: "Ajustes guardados solo en este equipo", icono: "💻", filas: [
      fila("deuda", "Proyección de Deuda (ingreso, colchón, plazo de compras)", "info", local ? "Hay ajustes guardados en este navegador" : "Sin ajustes aquí: valen los de siempre (conservador, 10 %, compras a 30 días)", "Financiera → Proyección de Deuda · no se comparte entre equipos"),
    ],
  });
  return secciones;
}

export default function CentroParametros({ db, T, config, users, onIrTab }) {
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [busca, setBusca] = useState("");
  const [soloPend, setSoloPend] = useState(false);
  const [leidoEn, setLeidoEn] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    const anioPresTalento = new Date().getFullYear() + 1;
    const [trabajadores, areas, turnos, grupos, planta, cotParametros, bodega, corte, topePermisos, quincenasAbiertas, claveEstado, eventosTalento, presTalento, gastosTalento, bolitasCfg] = await Promise.all([
      leerColeccion(db, "nomina_trabajadores"), leerColeccion(db, "nomina_areas"), leerColeccion(db, "nomina_turnos"), leerColeccion(db, "nomina_grupos_trabajo"),
      leerDoc(db, "config", "planta_modulos"), leerColeccion(db, "cotizador_parametros"), leerDoc(db, "bodega_config", "main"), leerDoc(db, "corte_config", "main"),
      leerDoc(db, "config", "nomina_permisos"), leerColeccion(db, "nomina_quincenas_abiertas"), leerEstadoClave(),
      leerColeccion(db, "nomina_talento_eventos"), leerDoc(db, "nomina_talento_presupuesto", `${anioPresTalento}__todos`), leerColeccion(db, "nomina_talento_gastos"),
      leerDoc(db, "costos_config", "bolitas"),
    ]);
    setDatos({ trabajadores, areas, turnos, grupos, planta, cotParametros, bodega, corte, topePermisos, quincenasAbiertas, claveEstado, eventosTalento, presTalento, gastosTalento, bolitasCfg, anioPresTalento });
    setLeidoEn(new Date());
    setCargando(false);
  }, [db]);
  useEffect(() => { cargar(); }, [cargar]);

  const secciones = useMemo(() => (datos ? construirParametros({ config, users, datos }) : []), [config, users, datos]);
  const todas = useMemo(() => secciones.flatMap((s) => s.filas), [secciones]);
  const cuenta = (e) => todas.filter((f) => f.estado === e).length;

  const q = norm(busca);
  const visibles = secciones
    .map((s) => ({ ...s, filas: s.filas.filter((f) => (!soloPend || f.estado === "aviso" || f.estado === "falta") && (!q || norm(`${f.nombre} ${f.valor} ${f.donde} ${s.titulo}`).includes(q))) }))
    .filter((s) => s.filas.length);

  const pill = (e) => {
    const x = ESTADOS[e];
    return <span style={{ padding: "2px 9px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: T[x.bg], color: T[x.color], whiteSpace: "nowrap" }}>{x.txt}</span>;
  };
  const kpi = (e, etiqueta) => (
    <div style={{ flex: "1 1 130px", minWidth: 130, padding: "10px 14px", borderRadius: 10, background: T[ESTADOS[e].bg] }}>
      <div style={{ fontSize: 22, fontWeight: 800, color: T[ESTADOS[e].color], fontVariantNumeric: "tabular-nums" }}>{cuenta(e)}</div>
      <div style={{ fontSize: 12, color: T.slate }}>{etiqueta}</div>
    </div>
  );

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15, color: T.ink }}>Centro de parámetros</div>
          <div style={{ fontSize: 12, color: T.slate, marginTop: 2 }}>Todo lo que está parametrizado en ATLAS, con su valor actual y lo que falta. Es de consulta: aquí no se cambia nada.</div>
        </div>
        <button onClick={cargar} disabled={cargando} style={{ padding: "7px 14px", borderRadius: 8, border: `1px solid ${T.border}`, background: T.white, color: T.ink, fontSize: 12, fontWeight: 600, cursor: cargando ? "default" : "pointer" }}>
          {cargando ? "Leyendo…" : "↻ Volver a leer"}
        </button>
      </div>

      {cargando && !datos ? <div style={{ padding: 30, textAlign: "center", color: T.slate, fontSize: 13 }}>Leyendo la configuración…</div> : (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
            {kpi("ok", "completos")}{kpi("aviso", "para revisar")}{kpi("falta", "sin configurar")}{kpi("info", "informativos")}
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar un parámetro…" style={{ flex: "1 1 220px", minWidth: 200, padding: "8px 12px", borderRadius: 8, border: `1px solid ${T.border}`, fontSize: 13, color: T.ink, background: T.white }} />
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: T.ink, cursor: "pointer" }}>
              <input type="checkbox" checked={soloPend} onChange={(e) => setSoloPend(e.target.checked)} /> Solo pendientes
            </label>
            {leidoEn && <span style={{ fontSize: 11, color: T.slate }}>Leído a las {leidoEn.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}</span>}
          </div>

          {!visibles.length && <div style={{ padding: 24, textAlign: "center", color: T.slate, fontSize: 13 }}>{soloPend && !q ? "No hay nada pendiente. Todo lo revisado está configurado." : "Ningún parámetro coincide con la búsqueda."}</div>}

          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            {visibles.map((s) => (
              <div key={s.id}>
                <div style={{ fontSize: 13, fontWeight: 800, color: T.ink, marginBottom: 6 }}>{s.icono} {s.titulo}</div>
                <div style={{ borderTop: `1px solid ${T.border}` }}>
                  {s.filas.map((f) => (
                    <div key={f.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 4px", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap" }}>
                      <div style={{ width: 112, flexShrink: 0, paddingTop: 1 }}>{pill(f.estado)}</div>
                      <div style={{ flex: "1 1 280px", minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: T.ink }}>{f.nombre}</div>
                        <div style={{ fontSize: 12.5, color: T.ink, marginTop: 2, overflowWrap: "anywhere" }}>{f.valor}</div>
                        <div style={{ fontSize: 11, color: T.slate, marginTop: 3 }}>Se edita en: {f.donde}</div>
                      </div>
                      {f.tab && onIrTab && (
                        <button onClick={() => onIrTab(f.tab)} style={{ padding: "5px 12px", borderRadius: 7, border: `1px solid ${T.border}`, background: T.white, color: T.denim, fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>Abrir</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

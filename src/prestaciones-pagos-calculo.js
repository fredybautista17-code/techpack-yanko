// Prestaciones a pagar · programar pagos y recibo por pago (2026-12-29, a pedido de Fredy; maqueta aprobada).
// Lógica pura (sin React ni Firebase) sobre una liquidación de `nomina_liquidaciones_prestaciones`:
//   items:        [{ k, label, periodo, textoPeriodo, clave, monto }]   (lo liquidado; ya existía)
//   programacion: [{ id, k, f: "AAAA-MM-DD", m }]                       (cuotas PENDIENTES con fecha; al pagarse pasan a `pagos`)
//   pagos:        [{ id, k, fecha, monto, forma, recibo: "RP-0001", por, creadoEn, anulado, anuladoEn, anuladoPor, motivo }]
//   estadoPago / pagadaEn: se calculan con los pagos reales (queda «pagada» solo cuando todo lo liquidado está cubierto).
// Liquidaciones antiguas sin pagos: si estaban marcadas «pagada» a mano se toman como pagadas por completo.
// Los plazos legales son de referencia (no bloquean): prima 30 jun / 20 dic, intereses 31 ene, cesantías 14 feb. No es asesoría legal ni contable.

const num = (n) => Number(n) || 0;
const redondo = (n) => Math.round(num(n));
export const ORDEN_CONCEPTOS = ["p1", "p2", "int", "ces", "vac"];

export function esPagoVigente(p) { return !!p && !p.anulado; }
export function pagosVigentes(l) { return (Array.isArray(l && l.pagos) ? l.pagos : []).filter(esPagoVigente); }
export function tienePagos(l) { return Array.isArray(l && l.pagos) && l.pagos.length > 0; }

export function totalLiquidado(l) {
  const items = (l && l.items) || [];
  return items.length ? items.reduce((s, i) => s + redondo(i.monto), 0) : redondo(l && l.total);
}

// Lo pagado de un concepto. Sin pagos registrados: «pagada» a mano = todo pagado.
export function pagadoDeConcepto(l, k) {
  const item = ((l && l.items) || []).find((i) => i.k === k);
  if (!item) return 0;
  if (!tienePagos(l)) return l && l.estadoPago === "pagada" ? redondo(item.monto) : 0;
  return pagosVigentes(l).filter((p) => p.k === k).reduce((s, p) => s + redondo(p.monto), 0);
}
export function pagadoTotal(l) {
  return ((l && l.items) || []).reduce((s, i) => s + pagadoDeConcepto(l, i.k), 0);
}

// Un renglón por concepto: liquidado, pagado, programado (pendiente con fecha), falta y sin programar.
export function conceptosDe(l) {
  return ((l && l.items) || []).map((i) => {
    const total = redondo(i.monto);
    const pagado = Math.min(total, pagadoDeConcepto(l, i.k));
    const falta = Math.max(0, total - pagado);
    const progs = (Array.isArray(l.programacion) ? l.programacion : []).filter((p) => p.k === i.k && p.f);
    const programado = Math.min(falta, progs.reduce((s, p) => s + redondo(p.m), 0));
    return { k: i.k, label: i.label, textoPeriodo: i.textoPeriodo, periodo: i.periodo, total, pagado, falta, programado, sinProgramar: Math.max(0, falta - programado), progs };
  });
}
export function resumenLiquidacion(l) {
  const cs = conceptosDe(l);
  const total = cs.reduce((s, c) => s + c.total, 0);
  const pagado = cs.reduce((s, c) => s + c.pagado, 0);
  const programado = cs.reduce((s, c) => s + c.programado, 0);
  return { total, pagado, falta: Math.max(0, total - pagado), programado, sinProgramar: Math.max(0, total - pagado - programado), conceptos: cs, pagada: total > 0 && pagado >= total };
}

// ── Plazo legal de referencia ───────────────────────────────────────────────────────────────────────────────────
export function plazoLegal(item) {
  if (!item) return null;
  const anio = Number(String(item.periodo || "").slice(0, 4));
  if (!anio) return null;
  if (item.k === "p1") return { f: `${anio}-06-30`, texto: "30 de junio" };
  if (item.k === "p2") return { f: `${anio}-12-20`, texto: "20 de diciembre" };
  if (item.k === "int") return { f: `${anio + 1}-01-31`, texto: "31 de enero" };
  if (item.k === "ces") return { f: `${anio + 1}-02-14`, texto: "14 de febrero" };
  return null; // vacaciones: sin plazo fijo aquí
}
export function pasaDelPlazo(item, fechaISO) {
  const p = plazoLegal(item);
  return !!(p && fechaISO && fechaISO > p.f);
}

// ── Número de recibo ────────────────────────────────────────────────────────────────────────────────────────────
export const PREFIJO_RECIBO = "RP-";
export function siguienteNumeroRecibo(liquidaciones) {
  let max = 0;
  (liquidaciones || []).forEach((l) => (Array.isArray(l.pagos) ? l.pagos : []).forEach((p) => {
    const m = /^RP-(\d+)$/.exec(String(p.recibo || ""));
    if (m) max = Math.max(max, Number(m[1]));
  }));
  return `${PREFIJO_RECIBO}${String(max + 1).padStart(4, "0")}`;
}

// ── Programar ───────────────────────────────────────────────────────────────────────────────────────────────────
// nuevas = [{ k, f, m }] con las cuotas que se quieren dejar programadas (las que no traen fecha se descartan).
// Devuelve { ok, error, patch } con la nueva `programacion`. Cada concepto: lo programado no puede pasar de lo que falta por pagar.
export function armarProgramacion(l, nuevas, nuevoId = () => Math.random().toString(36).slice(2, 9)) {
  const lista = [];
  const porConcepto = {};
  for (const n of nuevas || []) {
    if (!n || !n.f) continue;
    const m = redondo(n.m);
    if (!(m > 0)) return { ok: false, error: "Cada cuota con fecha necesita un monto mayor que 0." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(n.f))) return { ok: false, error: "Hay una fecha que no es válida." };
    lista.push({ id: n.id || nuevoId(), k: n.k, f: n.f, m });
    porConcepto[n.k] = (porConcepto[n.k] || 0) + m;
  }
  const cs = conceptosDe(l);
  for (const k of Object.keys(porConcepto)) {
    const c = cs.find((x) => x.k === k);
    if (!c) return { ok: false, error: "Hay un concepto que no está en esta liquidación." };
    if (porConcepto[k] > c.falta) return { ok: false, error: `${c.label}: las cuotas suman más de lo que falta por pagar (${c.falta.toLocaleString("es-CO")}).` };
  }
  lista.sort((a, b) => a.f.localeCompare(b.f));
  return { ok: true, patch: { programacion: lista } };
}

// ── Registrar un pago real ──────────────────────────────────────────────────────────────────────────────────────
// Devuelve { ok, error, patch, pago } con `pagos`, `programacion`, `estadoPago` y `pagadaEn` nuevos. progId = cuota programada que se está pagando (sale de `programacion`).
export function armarPago(l, { k, monto, fecha, forma, progId, por, recibo, ahoraISO, nuevoId = () => Math.random().toString(36).slice(2, 9) }) {
  const c = conceptosDe(l).find((x) => x.k === k);
  if (!c) return { ok: false, error: "Ese concepto no está en la liquidación." };
  const m = redondo(monto);
  if (!(m > 0)) return { ok: false, error: "Escribe un valor pagado mayor que 0." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || ""))) return { ok: false, error: "Escribe la fecha real del pago." };
  if (m > c.falta) return { ok: false, error: `Lo pagado (${m.toLocaleString("es-CO")}) pasa de lo que falta de ${c.label} (${c.falta.toLocaleString("es-CO")}).` };
  // Si la liquidación venía marcada «pagada» a mano pero tenía algo por pagar no hay problema; si tiene pagos antiguos sin lista se arranca la lista desde cero.
  const pago = { id: nuevoId(), k, fecha, monto: m, forma: String(forma || ""), recibo, por: String(por || ""), creadoEn: ahoraISO || new Date().toISOString(), anulado: false };
  const pagos = [...(Array.isArray(l.pagos) ? l.pagos : []), pago];
  const programacion = (Array.isArray(l.programacion) ? l.programacion : []).filter((p) => p.id !== progId);
  const sig = { ...l, pagos, programacion };
  const r = resumenLiquidacion(sig);
  // Lo programado de ese concepto no puede quedar por encima de lo que aún falta.
  const falta = Math.max(0, c.falta - m);
  let sobra = 0;
  const ajustada = programacion.map((p) => p).sort((a, b) => a.f.localeCompare(b.f));
  const suma = ajustada.filter((p) => p.k === k).reduce((s, p) => s + redondo(p.m), 0);
  if (suma > falta) sobra = suma - falta;
  if (sobra > 0) {
    for (let i = ajustada.length - 1; i >= 0 && sobra > 0; i--) {
      if (ajustada[i].k !== k) continue;
      const quitar = Math.min(sobra, redondo(ajustada[i].m));
      ajustada[i] = { ...ajustada[i], m: redondo(ajustada[i].m) - quitar };
      sobra -= quitar;
    }
  }
  const prog2 = ajustada.filter((p) => redondo(p.m) > 0);
  const completa = r.pagada;
  return { ok: true, pago, saldoConcepto: falta, patch: { pagos, programacion: prog2, estadoPago: completa ? "pagada" : "no_pagada", pagadaEn: completa ? fecha : "" } };
}

// ── Anular (deshacer) un pago ───────────────────────────────────────────────────────────────────────────────────
export function armarAnulacion(l, pagoId, { por, motivo, ahoraISO }) {
  const pagos = Array.isArray(l.pagos) ? l.pagos : [];
  const p = pagos.find((x) => x.id === pagoId);
  if (!p) return { ok: false, error: "No encontré ese pago." };
  if (p.anulado) return { ok: false, error: "Ese pago ya está anulado." };
  const nuevos = pagos.map((x) => (x.id === pagoId ? { ...x, anulado: true, anuladoEn: ahoraISO || new Date().toISOString(), anuladoPor: String(por || ""), motivo: String(motivo || "") } : x));
  const r = resumenLiquidacion({ ...l, pagos: nuevos });
  const ultima = pagosVigentesDe(nuevos).map((x) => x.fecha).sort().pop() || "";
  return { ok: true, patch: { pagos: nuevos, estadoPago: r.pagada ? "pagada" : "no_pagada", pagadaEn: r.pagada ? ultima : "" } };
}
function pagosVigentesDe(pagos) { return (pagos || []).filter(esPagoVigente); }

// ── Lo que ve Financiera ────────────────────────────────────────────────────────────────────────────────────────
// Plan del mes = cuotas programadas pendientes de ese mes + lo realmente pagado ese mes. Falta = lo pendiente programado.
// Pagadas de antes (sin lista de pagos) no cuentan aquí: Financiera solo ve lo programado desde esta pantalla.
export function resumenMes(liquidaciones, ym) {
  const personas = new Map();
  let pendiente = 0, pagado = 0, diaMin = 0;
  (liquidaciones || []).forEach((l) => {
    // Lo programado solo cuenta mientras a la liquidación le falte algo por pagar.
    const abierta = !resumenLiquidacion(l).pagada;
    const prog = (abierta && Array.isArray(l.programacion) ? l.programacion : []).filter((p) => String(p.f || "").slice(0, 7) === ym && redondo(p.m) > 0);
    const pagos = pagosVigentes(l).filter((p) => String(p.fecha || "").slice(0, 7) === ym);
    if (!prog.length && !pagos.length) return;
    const pend = prog.reduce((s, p) => s + redondo(p.m), 0);
    const pag = pagos.reduce((s, p) => s + redondo(p.monto), 0);
    pendiente += pend; pagado += pag;
    prog.forEach((p) => { const d = Number(String(p.f).slice(8, 10)); if (d && (!diaMin || d < diaMin)) diaMin = d; });
    personas.set(l.id, { liqId: l.id, nombre: l.nombre || "", pendiente: pend, pagado: pag, prog, pagos });
  });
  return { ym, plan: pendiente + pagado, pendiente, pagado, falta: pendiente, dia: diaMin || 25, personas: [...personas.values()] };
}
export function mesesConPrestaciones(liquidaciones) {
  const s = new Set();
  (liquidaciones || []).forEach((l) => {
    if (!resumenLiquidacion(l).pagada) (Array.isArray(l.programacion) ? l.programacion : []).forEach((p) => { if (p.f && redondo(p.m) > 0) s.add(String(p.f).slice(0, 7)); });
    pagosVigentes(l).forEach((p) => { if (p.fecha) s.add(String(p.fecha).slice(0, 7)); });
  });
  return [...s].sort();
}
// Documentos con la misma forma que usa cuotasConLiquidaciones() para el plan de liquidaciones de retiro.
export function docsPlanPrestaciones(liquidaciones) {
  return mesesConPrestaciones(liquidaciones).map((ym) => resumenMes(liquidaciones, ym)).filter((r) => r.plan > 0)
    .map((r) => ({ id: `plan_prestaciones__${r.ym}`, kind: "plan_prestaciones", ym: r.ym, plan: r.plan, diaPago: r.dia }));
}
// Entradas `{ pagado }` del mapa de pagos por «{idCuota}__{AAAA-MM}» para esas cuotas automáticas.
export function pagadoPrestacionesMapa(liquidaciones) {
  const o = {};
  mesesConPrestaciones(liquidaciones).forEach((ym) => { o[`plan_prestaciones__${ym}__${ym}`] = { pagado: resumenMes(liquidaciones, ym).pagado }; });
  return o;
}

// Para el recibo de un pago: lo pagado antes de ese pago por concepto, y el saldo después de él.
export function datosRecibo(l, pagoId) {
  const pagos = Array.isArray(l.pagos) ? l.pagos : [];
  const idx = pagos.findIndex((x) => x.id === pagoId);
  if (idx < 0) return null;
  const pago = pagos[idx];
  const items = l.items || [];
  const antesDe = pagos.slice(0, idx).filter(esPagoVigente);
  const hastaEste = pagos.slice(0, idx + 1).filter(esPagoVigente);
  const item = items.find((i) => i.k === pago.k) || {};
  const pagadoAntes = antesDe.filter((x) => x.k === pago.k).reduce((s, x) => s + redondo(x.monto), 0);
  const filas = items.map((i) => {
    const total = redondo(i.monto);
    const pag = hastaEste.filter((x) => x.k === i.k).reduce((s, x) => s + redondo(x.monto), 0);
    const prog = (Array.isArray(l.programacion) ? l.programacion : []).filter((p) => p.k === i.k && p.f).sort((a, b) => a.f.localeCompare(b.f));
    return { k: i.k, label: i.label, textoPeriodo: i.textoPeriodo, total, pagado: pag, saldo: Math.max(0, total - pag), proxima: prog.length ? prog[0].f : "" };
  });
  const total = items.reduce((s, i) => s + redondo(i.monto), 0);
  const pagadoHasta = hastaEste.reduce((s, x) => s + redondo(x.monto), 0);
  return { pago, item, pagadoAntes, parcial: redondo(item.monto) > pagadoAntes + redondo(pago.monto), saldoConcepto: Math.max(0, redondo(item.monto) - pagadoAntes - redondo(pago.monto)), filas: filas.filter((f) => f.saldo > 0), total, pagadoHasta, falta: Math.max(0, total - pagadoHasta) };
}

// ─── FINANCIERA · Cuotas: pagado / falta y liquidaciones de retiro ───────────────────────────────────────────────
// (2026-11-06, a pedido de Fredy) Dos cosas en la tabla de cuotas de «Cuánto debo pagar»:
//   · Cada cuota se puede marcar PAGADA a mano en el mes (completa o con un pago parcial): guarda `contabilidad_cuotas_pagos/{cuotaId}__{AAAA-MM}`
//     { pagado }. No cambia la cuota: «Necesito al mes» sigue siendo la base; lo pagado solo baja lo que FALTA.
//   · Fila de «Liquidaciones de retiro»: el pendiente total sale solo de Nómina (liquidaciones «No pagadas»); el plan del mes (cuánto se piensa pagar este mes)
//     se escribe a mano y entra al cálculo como una cuota más (`contabilidad_cuotas_pagos/plan_liquidaciones__{AAAA-MM}` { plan, pagadoManual }); lo pagado del mes
//     sale de las liquidaciones marcadas «Pagada» ese mes en Nómina (guardan `pagadaEn`), o se escribe a mano.
// (2026-11-10, a pedido de Fredy) Programar el pago de liquidaciones PERSONA POR PERSONA: en «ver quién» se marca a quién se le quiere pagar este mes (con monto y día)
//   y se guarda `contabilidad_cuotas_pagos/liq_prog__{liquidaciónId}__{AAAA-MM}` { kind:"liq_programada", liqId, nombre, ym, monto, dia }. El plan del mes pasa a ser la suma de lo
//   programado (se escribe solo en `plan_liquidaciones__{ym}`: plan, diaPago = el día más temprano, programado:true, planManual = lo que había escrito a mano), así el cálculo no cambia.
//   «Pagado» marca la liquidación «Pagada» en Nómina (estadoPago + pagadaEn, igual que Nómina): sale de pendientes y entra a «pagado» del mes sola.
// (2026-12-29, a pedido de Fredy) Fila «Prestaciones (prima, intereses…)»: lo programado en Nómina → Prestaciones a pagar (colección nomina_liquidaciones_prestaciones: programacion, pagos con recibo).
//   Plan del mes = cuotas programadas pendientes + lo ya pagado ese mes; «Pagado» abre la ventana de pagos (valor y fecha reales, recibo, saldo de lo que sigue pendiente). Se lee con useCuotasPagos().prestaciones.
// La colección empieza por «contabilidad_» a propósito: así ya queda cubierta por las reglas de Firestore que ocultan lo interno a los usuarios Cliente.
import React, { useEffect, useMemo, useState } from "react";
import { collection, deleteField, doc, onSnapshot, setDoc, writeBatch } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { pagadoPrestacionesMapa, resumenLiquidacion, resumenMes } from "./prestaciones-pagos-calculo";
import { PagosLiquidacionModal, ProgramarPagoModal, fechaCorta } from "./prestaciones-pagos-vista";
import { saldoRetiro, pagadoRetiroEnMes } from "./liquidacion-retiro-pagos";

export const COL_PAGOS_CUOTAS = "contabilidad_cuotas_pagos";
const C = { ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF", green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", amber: "#C47C1A", amberBg: "#FDF5E6", blue: "#3D6B9E" };
const money = (n) => (Number(n) < 0 ? "-$" : "$") + Math.round(Math.abs(Number(n) || 0)).toLocaleString("es-CO");
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const mesCorto = (ym) => `${MESES[Number(String(ym).slice(5, 7)) - 1]} ${String(ym).slice(0, 4)}`;
const th = { padding: "7px 8px", fontSize: 10.5, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3, textAlign: "right", borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
const td = { padding: "9px 8px", fontSize: 13, color: C.ink, textAlign: "right", borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };
const thL = { ...th, textAlign: "left" };
const tdL = { ...td, textAlign: "left", fontWeight: 700 };
const btn = { border: `1.5px solid ${C.border}`, background: C.white, borderRadius: 8, padding: "4px 10px", fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", color: C.ink };

// (2026-11-21, a pedido de Fredy) Abonos con historial. `pagado` sigue siendo el total del mes (lo leen Cuánto debo pagar, Qué pagar primero y Lo que cuesta operar);
// `abonos` guarda cada movimiento [{ fecha, monto, tipo: "abono" | "ajuste" | "pagada" }] para saber cuándo y cuánto se abonó. Lo que falte de la cuota pasa solo al mes siguiente.
const hoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
export async function registrarPagoCuota(db, cuotaId, ym, nuevoTotal, mapa, tipo = "ajuste", fecha) {
  const prev = (mapa || {})[`${cuotaId}__${ym}`] || {};
  const total = Math.max(0, Math.round(Number(nuevoTotal) || 0));
  const diff = total - (Number(prev.pagado) || 0);
  const abonos = Array.isArray(prev.abonos) ? [...prev.abonos] : [];
  if (Math.abs(diff) >= 1) abonos.push({ fecha: fecha || hoyBogota(), monto: Math.round(diff), tipo });
  await setDoc(doc(db, COL_PAGOS_CUOTAS, `${cuotaId}__${ym}`), { kind: "pago", cuotaId, ym, pagado: total, abonos, actualizadoEn: new Date().toISOString() });
}
export function abonarCuota(db, cuotaId, ym, monto, mapa, fecha) {
  const prev = (mapa || {})[`${cuotaId}__${ym}`] || {};
  return registrarPagoCuota(db, cuotaId, ym, (Number(prev.pagado) || 0) + Math.round(Number(monto) || 0), mapa, "abono", fecha);
}
export const textoSaldoCuota = (c) => (Number(c.arrastre) > 0 ? (c.vencida ? `Saldo de una cuota que ya terminó: ${money(c.arrastre)}` : `Incluye ${money(c.arrastre)} de meses anteriores`) : Number(c.arrastre) < 0 ? `Saldo a favor de meses anteriores: ${money(-c.arrastre)}` : "");

// Pagos de cuotas del mes + plan de liquidaciones (colección contabilidad_cuotas_pagos) y liquidaciones de retiro de Nómina.
export function useCuotasPagos(db) {
  const [pagos, setPagos] = useState([]);
  const [liquidaciones, setLiquidaciones] = useState([]);
  const [prestaciones, setPrestaciones] = useState([]);
  useEffect(() => onSnapshot(collection(db, "nomina_liquidaciones_prestaciones"), (s) => setPrestaciones(s.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}), [db]);
  useEffect(() => onSnapshot(collection(db, COL_PAGOS_CUOTAS), (s) => setPagos(s.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}), [db]);
  useEffect(() => onSnapshot(collection(db, "nomina_liquidaciones_retiro"), (s) => setLiquidaciones(s.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}), [db]);
  const mapa = useMemo(() => { const o = {}; pagos.forEach((p) => { o[p.id] = p; }); return { ...o, ...pagadoPrestacionesMapa(prestaciones) }; }, [pagos, prestaciones]);
  return { pagos, mapa, liquidaciones, prestaciones };
}

// Una persona con liquidación pendiente: casilla «Pagar este mes» (con monto y día) y botón «Pagado».
function FilaLiqProg({ l, prog, puedeEditar, onProgramar, onPagada }) {
  const total = Math.round(saldoRetiro(l));
  const [monto, setMonto] = useState(String(Math.round(prog?.monto ?? total)));
  const [dia, setDia] = useState(String(prog?.dia ?? 25));
  useEffect(() => { setMonto(String(Math.round(prog?.monto ?? total))); setDia(String(prog?.dia ?? 25)); }, [prog?.monto, prog?.dia, total]);
  const cambio = !!prog && (Math.round(Number(monto) || 0) !== Math.round(prog.monto) || Number(dia) !== Number(prog.dia));
  const entrada = { width: 96, padding: "3px 6px", border: `1.5px solid ${C.border}`, borderRadius: 7, fontSize: 12, textAlign: "right", fontFamily: "inherit" };
  const guardarCambio = () => onProgramar({ liqId: l.id, nombre: l.nombre, monto: Math.min(total, Math.max(0, Number(monto) || 0)), dia });
  return (
    <tr style={{ background: prog ? C.greenBg : undefined }}>
      <td style={{ ...td, textAlign: "left", fontWeight: 700, fontSize: 12.5 }}>{l.nombre || "—"}</td>
      <td style={{ ...td, fontSize: 12.5 }}>{money(total)}</td>
      <td style={{ ...td, textAlign: "center" }}>
        <input type="checkbox" checked={!!prog} disabled={!puedeEditar} aria-label={`Pagar este mes a ${l.nombre || "esta persona"}`}
          onChange={(e) => (e.target.checked ? onProgramar({ liqId: l.id, nombre: l.nombre, monto: total, dia: 25 }) : onProgramar({ liqId: l.id, quitar: true }))} />
      </td>
      <td style={{ ...td, fontSize: 12.5 }}>{prog ? (puedeEditar ? <input type="number" min="0" max={total} value={monto} onChange={(e) => setMonto(e.target.value)} style={entrada} /> : money(prog.monto)) : "—"}</td>
      <td style={{ ...td, fontSize: 12.5 }}>{prog ? (puedeEditar ? <input type="number" min="1" max="31" value={dia} onChange={(e) => setDia(e.target.value)} style={{ ...entrada, width: 54 }} /> : prog.dia) : "—"}</td>
      {puedeEditar ? (
        <td style={td}>
          <span style={{ display: "inline-flex", gap: 6 }}>
            {cambio ? <button style={{ ...btn, color: C.green }} onClick={guardarCambio}>Guardar</button> : null}
            {Array.isArray(l.pagos) && l.pagos.length ? <span style={{ fontSize: 11, color: C.slate }} title="Tiene pagos parciales: se registran en Nómina → Liquidaciones → 💳 Pagos">pago parcial · ver en Nómina</span> : <button style={btn} onClick={onPagada}>Pagado</button>}
          </span>
        </td>
      ) : null}
    </tr>
  );
}

// Campo numérico con botón «Guardar»; solo escribe si cambió.
function EditorValor({ valor, onGuardar, ancho = 118 }) {
  const [txt, setTxt] = useState(String(Math.round(Number(valor) || 0)));
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { setTxt(String(Math.round(Number(valor) || 0))); }, [valor]);
  const cambio = Math.round(Number(txt) || 0) !== Math.round(Number(valor) || 0);
  async function guardar() {
    setGuardando(true);
    try { await onGuardar(Math.max(0, Math.round(Number(txt) || 0))); } finally { setGuardando(false); }
  }
  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
      <input type="number" min="0" value={txt} onChange={(e) => setTxt(e.target.value)} style={{ width: ancho, padding: "4px 6px", border: `1.5px solid ${C.border}`, borderRadius: 7, fontSize: 12.5, textAlign: "right", fontFamily: "inherit" }} />
      {cambio ? <button onClick={guardar} disabled={guardando} style={{ ...btn, color: C.green }}>{guardando ? "…" : "Guardar"}</button> : null}
    </span>
  );
}

// cuotasLista = cuotas vigentes del mes (las manuales + la sintética de liquidaciones si ya hay plan). Se muestran las manuales y siempre la fila de liquidaciones.
export function TablaCuotasPago({ db, ym, cuotasLista, mapa, liquidaciones, prestaciones, puedeEditar, compacto }) {
  const manuales = (cuotasLista || []).filter((c) => !c.auto);
  const planDoc = mapa[`plan_liquidaciones__${ym}`] || null;
  const hoyISO = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
  const progs = Object.values(mapa || {}).filter((d) => d && d.kind === "liq_programada" && d.ym === ym && (liquidaciones || []).some((l) => l.id === d.liqId));
  const planProgramado = !!planDoc?.programado && progs.length > 0;
  const pagadasMes = (liquidaciones || []).filter((l) => l.estadoPago === "pagada" && String(l.pagadaEn || "").slice(0, 7) === ym);
  const plan = planProgramado ? Math.round(progs.reduce((t, d) => t + (Number(d.monto) || 0), 0)) : Number(planDoc?.plan) || 0;
  const pendientes = (liquidaciones || []).filter((l) => l.estadoPago !== "pagada");
  const pendTotal = pendientes.reduce((s, l) => s + saldoRetiro(l), 0);
  const pagadoAuto = (liquidaciones || []).reduce((s, l) => s + pagadoRetiroEnMes(l, ym), 0);
  const hayManual = planDoc && planDoc.pagadoManual !== undefined && planDoc.pagadoManual !== null && planDoc.pagadoManual !== "";
  const pagadoLiq = hayManual ? Number(planDoc.pagadoManual) || 0 : pagadoAuto;
  const [verPend, setVerPend] = useState(false);
  const [error, setError] = useState("");
  // Prestaciones programadas en Nómina (2026-12-29)
  const listaPrest = useMemo(() => prestaciones || [], [prestaciones]);
  const resPrest = useMemo(() => resumenMes(listaPrest, ym), [listaPrest, ym]);
  const prestAbiertas = useMemo(() => listaPrest.filter((l) => resumenLiquidacion(l).falta > 0), [listaPrest]);
  const [verPrest, setVerPrest] = useState(false);
  const [pagosPrestId, setPagosPrestId] = useState(null);
  const [programPrest, setProgramPrest] = useState(null);
  const mostrarPrest = resPrest.plan > 0 || prestAbiertas.length > 0;
  const guardarPrest = (id, patch) => setDoc(doc(db, "nomina_liquidaciones_prestaciones", id), patch, { merge: true });
  const usuarioPrest = (() => { try { return getAuth().currentUser?.email || ""; } catch (e) { return ""; } })();
  const liqPagosPrest = pagosPrestId ? listaPrest.find((l) => l.id === pagosPrestId) || null : null;

  const pagoDe = (c) => Number(mapa[`${c.id}__${ym}`]?.pagado) || 0;
  async function guardarPago(c, valor, tipo = "ajuste") {
    setError("");
    try { await registrarPagoCuota(db, c.id, ym, valor, mapa, tipo); }
    catch (e) { setError(e?.message || "No se pudo guardar el pago."); }
  }
  // Abonos: una cuota abierta a la vez con su formulario (monto y fecha) y el historial del mes.
  const [abierto, setAbierto] = useState(null);
  const [abMonto, setAbMonto] = useState("");
  const [abFecha, setAbFecha] = useState(hoyISO);
  async function registrarAbono(c) {
    const monto = Math.round(Number(abMonto) || 0);
    if (!(monto > 0)) { setError("Escribe un abono mayor que 0."); return; }
    setError("");
    try { await abonarCuota(db, c.id, ym, monto, mapa, abFecha || hoyISO); setAbMonto(""); }
    catch (e) { setError(e?.message || "No se pudo guardar el abono."); }
  }
  const columnas = 6 - (compacto ? 1 : 0) + (puedeEditar ? 1 : 0);
  async function guardarPlan(valor) {
    setError("");
    try { await setDoc(doc(db, COL_PAGOS_CUOTAS, `plan_liquidaciones__${ym}`), { kind: "plan_liquidaciones", ym, plan: valor, actualizadoEn: new Date().toISOString() }, { merge: true }); }
    catch (e) { setError(e?.message || "No se pudo guardar el plan."); }
  }
  // Programar / quitar a una persona y dejar el plan del mes igual a la suma de lo programado.
  async function programar(cambio) {
    setError("");
    try {
      const otros = progs.filter((d) => d.liqId !== cambio.liqId);
      const nuevo = cambio.quitar ? null : { kind: "liq_programada", liqId: cambio.liqId, nombre: cambio.nombre || "", ym, monto: Math.max(0, Math.round(Number(cambio.monto) || 0)), dia: Math.min(31, Math.max(1, Math.round(Number(cambio.dia) || 25))), actualizadoEn: new Date().toISOString() };
      const lista = nuevo ? [...otros, nuevo] : otros;
      const batch = writeBatch(db);
      const ref = doc(db, COL_PAGOS_CUOTAS, `liq_prog__${cambio.liqId}__${ym}`);
      if (nuevo) batch.set(ref, nuevo); else batch.delete(ref);
      const planRef = doc(db, COL_PAGOS_CUOTAS, `plan_liquidaciones__${ym}`);
      if (lista.length) {
        batch.set(planRef, { kind: "plan_liquidaciones", ym, plan: lista.reduce((t, d) => t + (Number(d.monto) || 0), 0), diaPago: Math.min(...lista.map((d) => Number(d.dia) || 25)), programado: true, ...(planDoc?.programado ? {} : { planManual: Number(planDoc?.plan) || 0 }), actualizadoEn: new Date().toISOString() }, { merge: true });
      } else {
        batch.set(planRef, { kind: "plan_liquidaciones", ym, plan: Number(planDoc?.planManual) || 0, programado: false, diaPago: deleteField(), actualizadoEn: new Date().toISOString() }, { merge: true });
      }
      await batch.commit();
    } catch (e) { setError(e?.message || "No se pudo programar el pago."); }
  }
  // «Pagado» = lo mismo que el botón de Nómina: marca la liquidación pagada hoy. Sale de pendientes y suma a lo pagado del mes.
  async function marcarPagada(l, pagada) {
    setError("");
    try { await setDoc(doc(db, "nomina_liquidaciones_retiro", l.id), { estadoPago: pagada ? "pagada" : "no_pagada", pagadaEn: pagada ? hoyISO : "" }, { merge: true }); }
    catch (e) { setError(`No se pudo marcar en Nómina: ${e?.message || e}`); }
  }
  async function guardarPagadoLiq(valor) {
    setError("");
    try { await setDoc(doc(db, COL_PAGOS_CUOTAS, `plan_liquidaciones__${ym}`), { kind: "plan_liquidaciones", ym, pagadoManual: valor, actualizadoEn: new Date().toISOString() }, { merge: true }); }
    catch (e) { setError(e?.message || "No se pudo guardar lo pagado."); }
  }
  async function volverAutomatico() {
    setError("");
    try { await setDoc(doc(db, COL_PAGOS_CUOTAS, `plan_liquidaciones__${ym}`), { pagadoManual: deleteField() }, { merge: true }); }
    catch (e) { setError(e?.message || "No se pudo volver a automático."); }
  }

  const totValor = manuales.reduce((s, c) => s + (Number(c.valorMensual) || 0), 0) + plan + resPrest.plan;
  const totPagado = manuales.reduce((s, c) => s + pagoDe(c), 0) + pagadoLiq + resPrest.pagado;
  const totFalta = manuales.reduce((s, c) => s + Math.max(0, (Number(c.valorMensual) || 0) - pagoDe(c)), 0) + Math.max(0, plan - pagadoLiq) + resPrest.falta;
  const avisoManualLiq = manuales.some((c) => /liquidaci/i.test(String(c.nombre || "")));

  return (
    <div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "baseline", marginBottom: 8, fontSize: 12.5, color: C.slate }}>
        <span>Cuotas y liquidaciones: <b style={{ color: C.green }}>pagado {money(totPagado)}</b> · <b style={{ color: totFalta > 0 ? C.red : C.green }}>falta {money(totFalta)}</b> de {money(totValor)}</span>
      </div>
      {error ? <div style={{ background: C.redBg, color: C.red, borderRadius: 8, padding: "7px 10px", fontSize: 12, marginBottom: 8 }}>{error}</div> : null}
      {avisoManualLiq ? <div style={{ background: C.amberBg, color: C.amber, borderRadius: 8, padding: "7px 10px", fontSize: 12, marginBottom: 8, lineHeight: 1.5 }}>Tienes una cuota manual de liquidaciones además de la fila automática de abajo: si cuentan lo mismo, bórrala en «Endeudamiento» para no sumarlo dos veces.</div> : null}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", background: C.white }}>
          <thead>
            <tr>
              <th style={thL}>Cuota</th><th style={th}>Valor mensual</th><th style={th}>Se paga</th>{compacto ? null : <th style={th}>Termina</th>}<th style={th}>Pagado</th><th style={th}>Falta</th>{puedeEditar ? <th style={th} /> : null}
            </tr>
          </thead>
          <tbody>
            {manuales.map((c) => {
              const val = Number(c.valorMensual) || 0;
              const pag = pagoDe(c);
              const completa = pag >= val && val > 0;
              const abonos = Array.isArray(mapa[`${c.id}__${ym}`]?.abonos) ? mapa[`${c.id}__${ym}`].abonos : [];
              const nota = textoSaldoCuota(c);
              const faltaC = Math.max(0, val - pag);
              return (
                <React.Fragment key={c.id}>
                <tr style={{ background: completa ? C.greenBg : undefined }}>
                  <td style={tdL}><span style={{ textDecoration: completa ? "line-through" : "none" }}>{c.nombre}</span>{c.acreedor ? <div style={{ fontSize: 11, fontWeight: 500, color: C.slate }}>{c.acreedor}</div> : null}{nota ? <div style={{ fontSize: 11, fontWeight: 700, color: c.arrastre > 0 ? C.amber : C.green }}>{nota}</div> : null}{abonos.length ? <button style={{ ...btn, padding: "1px 7px", fontSize: 10.5, marginTop: 3 }} onClick={() => { setAbierto(abierto === c.id ? null : c.id); setAbMonto(String(Math.round(faltaC))); setAbFecha(hoyISO); }}>abonos ({abonos.length})</button> : null}</td>
                  <td style={td}>{money(val)}{Number(c.arrastre) ? <div style={{ fontSize: 10.5, color: C.slate, fontWeight: 500 }}>{money(c.base)} {c.arrastre > 0 ? "+" : "−"} {money(Math.abs(c.arrastre))}</div> : null}</td>
                  <td style={td}>{c.diaPago ? `día ${c.diaPago}` : "—"}</td>
                  {compacto ? null : <td style={td}>{c.hasta ? mesCorto(c.hasta) : "Sin fecha"}</td>}
                  <td style={{ ...td, color: pag > 0 ? C.green : C.slate, fontWeight: 700 }}>{puedeEditar ? <EditorValor valor={pag} onGuardar={(v) => guardarPago(c, v)} /> : money(pag)}</td>
                  <td style={{ ...td, color: val - pag > 0 ? C.red : C.green, fontWeight: 800 }}>{completa ? "✓ Pagada" : money(Math.max(0, val - pag))}</td>
                  {puedeEditar ? <td style={td}><span style={{ display: "inline-flex", gap: 6 }}>{!completa ? <button style={btn} onClick={() => { setAbierto(abierto === c.id ? null : c.id); setAbMonto(String(Math.round(faltaC))); setAbFecha(hoyISO); }}>Abonar</button> : null}{!completa ? <button style={btn} onClick={() => guardarPago(c, val, "pagada")}>Marcar pagada</button> : <button style={btn} onClick={() => guardarPago(c, 0)}>Deshacer</button>}</span></td> : null}
                </tr>
                {abierto === c.id ? (
                  <tr style={{ background: C.canvas }}>
                    <td colSpan={columnas} style={{ ...td, textAlign: "left", whiteSpace: "normal" }}>
                      {puedeEditar && !completa ? (
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: abonos.length ? 8 : 0 }}>
                          <b style={{ fontSize: 12 }}>Abonar a {c.nombre}</b>
                          <input type="number" min="0" value={abMonto} onChange={(e) => setAbMonto(e.target.value)} aria-label="Monto del abono" style={{ width: 118, padding: "4px 6px", border: `1.5px solid ${C.border}`, borderRadius: 7, fontSize: 12.5, textAlign: "right", fontFamily: "inherit" }} />
                          <input type="date" value={abFecha} onChange={(e) => setAbFecha(e.target.value)} aria-label="Fecha del abono" style={{ padding: "3px 6px", border: `1.5px solid ${C.border}`, borderRadius: 7, fontSize: 12.5, fontFamily: "inherit" }} />
                          <button style={{ ...btn, color: C.green }} onClick={() => registrarAbono(c)}>Registrar abono</button>
                          <button style={btn} onClick={() => setAbierto(null)}>Cerrar</button>
                          <span style={{ fontSize: 11.5, color: C.slate }}>Falta {money(faltaC)}{Number(abMonto) > 0 ? ` → quedaría ${money(Math.max(0, faltaC - Number(abMonto)))}${faltaC - Number(abMonto) > 0 ? " (pasa al mes siguiente si no se paga este mes)" : ""}` : ""}</span>
                        </div>
                      ) : null}
                      {abonos.length ? (
                        <div style={{ fontSize: 11.5, color: C.slate, lineHeight: 1.6 }}>
                          <b>Movimientos de {mesCorto(ym)}:</b> {abonos.map((a, i) => <span key={i} style={{ marginRight: 12 }}>{a.fecha} · <b style={{ color: a.monto < 0 ? C.red : C.green }}>{money(a.monto)}</b>{a.tipo === "ajuste" ? " (ajuste)" : a.tipo === "pagada" ? " (pagada)" : ""}</span>)}
                        </div>
                      ) : (!puedeEditar || completa ? <span style={{ fontSize: 11.5, color: C.slate }}>Sin movimientos este mes.</span> : null)}
                    </td>
                  </tr>
                ) : null}
                </React.Fragment>
              );
            })}
            <tr style={{ background: C.canvas }}>
              <td style={tdL}>
                Liquidaciones de retiro
                <div style={{ fontSize: 11, fontWeight: 500, color: C.slate }}>
                  Pendiente en Nómina: {money(pendTotal)} ({pendientes.length} {pendientes.length === 1 ? "persona" : "personas"}){" "}
                  {pendientes.length || pagadasMes.length ? <button onClick={() => setVerPend(!verPend)} style={{ ...btn, padding: "1px 7px", fontSize: 10.5 }}>{verPend ? "ocultar" : "programar / ver quién"}</button> : null}
                </div>
              </td>
              <td style={td}>{puedeEditar && !planProgramado ? <EditorValor valor={plan} onGuardar={guardarPlan} /> : money(plan)}<div style={{ fontSize: 10.5, color: C.slate, fontWeight: 500 }}>{planProgramado ? `suma de lo programado (${progs.length})` : `plan de ${mesCorto(ym)}`}</div></td>
              <td style={td}>día {planProgramado && planDoc?.diaPago ? planDoc.diaPago : 25}</td>
              {compacto ? null : <td style={td}>—</td>}
              <td style={{ ...td, color: pagadoLiq > 0 ? C.green : C.slate, fontWeight: 700 }}>
                {puedeEditar ? <EditorValor valor={pagadoLiq} onGuardar={guardarPagadoLiq} /> : money(pagadoLiq)}
                <div style={{ fontSize: 10.5, color: C.slate, fontWeight: 500 }}>{hayManual ? "a mano" : "según Nómina (marcadas «Pagada» este mes)"}</div>
              </td>
              <td style={{ ...td, color: plan - pagadoLiq > 0 ? C.red : C.green, fontWeight: 800 }}>{plan > 0 && pagadoLiq >= plan ? "✓ Cubierto" : money(Math.max(0, plan - pagadoLiq))}</td>
              {puedeEditar ? <td style={td}>{hayManual ? <button style={btn} onClick={volverAutomatico}>Usar Nómina</button> : null}</td> : null}
            </tr>
            {verPend ? (
              <tr><td colSpan={compacto ? (puedeEditar ? 6 : 5) : (puedeEditar ? 7 : 6)} style={{ ...td, textAlign: "left", background: C.white, whiteSpace: "normal" }}>
                <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 6, lineHeight: 1.5 }}>Marca <b>Pagar este mes</b> en quien vas a pagar (con monto y día): el plan del mes pasa a ser la suma de lo programado. Cuando le pagues, pulsa <b>Pagado</b> y sale de pendientes.</div>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr><th style={thL}>Persona</th><th style={th}>Liquidación</th><th style={{ ...th, textAlign: "center" }}>Pagar este mes</th><th style={th}>Monto</th><th style={th}>Día</th>{puedeEditar ? <th style={th} /> : null}</tr></thead>
                  <tbody>
                    {pendientes.slice().sort((x, y) => saldoRetiro(y) - saldoRetiro(x)).map((l) => (
                      <FilaLiqProg key={l.id} l={l} prog={mapa[`liq_prog__${l.id}__${ym}`] || null} puedeEditar={puedeEditar} onProgramar={programar} onPagada={() => marcarPagada(l, true)} />
                    ))}
                    {!pendientes.length ? <tr><td colSpan={6} style={{ ...td, textAlign: "left", color: C.slate }}>No quedan liquidaciones pendientes.</td></tr> : null}
                  </tbody>
                </table>
                {pagadasMes.length ? (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3, marginBottom: 4 }}>Pagadas en {mesCorto(ym)}</div>
                    {pagadasMes.slice().sort((x, y) => String(y.pagadaEn || "").localeCompare(String(x.pagadaEn || ""))).map((l) => (
                      <div key={l.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, fontSize: 12, padding: "3px 0", color: C.green }}>
                        <span>✓ {l.nombre || "—"} · {l.pagadaEn}</span>
                        <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}><b>{money(l.totalAPagar)}</b>{puedeEditar ? <button style={btn} onClick={() => marcarPagada(l, false)}>Deshacer</button> : null}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </td></tr>
            ) : null}
            {mostrarPrest ? (
              <tr style={{ background: C.canvas }}>
                <td style={tdL}>
                  Prestaciones (prima, intereses…)
                  <div style={{ fontSize: 11, fontWeight: 500, color: C.slate }}>
                    Programadas en Nómina: {resPrest.personas.length} {resPrest.personas.length === 1 ? "persona" : "personas"} este mes{prestAbiertas.length ? ` · con algo por pagar: ${prestAbiertas.length}` : ""}{" "}
                    <button onClick={() => setVerPrest(!verPrest)} style={{ ...btn, padding: "1px 7px", fontSize: 10.5 }}>{verPrest ? "ocultar" : "programar / ver quién"}</button>
                  </div>
                </td>
                <td style={td}>{money(resPrest.plan)}<div style={{ fontSize: 10.5, color: C.slate, fontWeight: 500 }}>suma de lo programado y lo pagado en {mesCorto(ym)}</div></td>
                <td style={td}>{resPrest.plan > 0 ? `día ${resPrest.dia}` : "—"}</td>
                {compacto ? null : <td style={td}>—</td>}
                <td style={{ ...td, color: resPrest.pagado > 0 ? C.green : C.slate, fontWeight: 700 }}>{money(resPrest.pagado)}<div style={{ fontSize: 10.5, color: C.slate, fontWeight: 500 }}>pagos registrados con recibo</div></td>
                <td style={{ ...td, color: resPrest.falta > 0 ? C.red : C.green, fontWeight: 800 }}>{resPrest.plan > 0 && resPrest.falta <= 0 ? "✓ Cubierto" : money(resPrest.falta)}</td>
                {puedeEditar ? <td style={td} /> : null}
              </tr>
            ) : null}
            {mostrarPrest && verPrest ? (
              <tr><td colSpan={compacto ? (puedeEditar ? 6 : 5) : (puedeEditar ? 7 : 6)} style={{ ...td, textAlign: "left", background: C.white, whiteSpace: "normal" }}>
                <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 6, lineHeight: 1.5 }}>Estas son las liquidaciones de prestaciones de Nómina. <b>Programar</b> pone fechas y montos por concepto; <b>Pagos y recibos</b> registra el pago real (valor y fecha) y saca el recibo con el saldo de lo que sigue pendiente.</div>
                {resPrest.personas.length ? (
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3, marginBottom: 4 }}>Programadas o pagadas en {mesCorto(ym)}</div>
                    {resPrest.personas.map((pp) => {
                      const l = listaPrest.find((x) => x.id === pp.liqId) || {};
                      return (
                        <div key={pp.liqId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, fontSize: 12, padding: "4px 0", borderBottom: `1px solid ${C.border}` }}>
                          <span><b>{pp.nombre || "—"}</b> <span style={{ color: C.slate }}>{[...pp.prog.map((x) => `📅 ${fechaCorta(x.f)}`), ...pp.pagos.map((x) => `✓ ${fechaCorta(x.fecha)} (${x.recibo})`)].join(" · ")}</span></span>
                          <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                            <span style={{ color: pp.pendiente > 0 ? C.red : C.green, fontWeight: 700 }}>{pp.pendiente > 0 ? `falta ${money(pp.pendiente)}` : `pagado ${money(pp.pagado)}`}</span>
                            {l.id ? <button style={btn} onClick={() => setPagosPrestId(l.id)}>{puedeEditar ? "Pagado / recibo" : "Ver pagos"}</button> : null}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3, marginBottom: 4 }}>Con algo por pagar</div>
                {prestAbiertas.length ? prestAbiertas.slice().sort((x, y) => resumenLiquidacion(y).falta - resumenLiquidacion(x).falta).map((l) => {
                  const r = resumenLiquidacion(l);
                  return (
                    <div key={l.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, fontSize: 12, padding: "4px 0" }}>
                      <span><b>{l.nombre || "—"}</b> <span style={{ color: C.slate }}>{r.sinProgramar > 0 ? `sin programar ${money(r.sinProgramar)}` : "todo programado"}</span></span>
                      <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                        <b>{money(r.falta)}</b>
                        {puedeEditar ? <button style={btn} onClick={() => setProgramPrest([l.id])}>📅 Programar</button> : null}
                        <button style={btn} onClick={() => setPagosPrestId(l.id)}>{puedeEditar ? "Pagos y recibos" : "Ver pagos"}</button>
                      </span>
                    </div>
                  );
                }) : <div style={{ fontSize: 12, color: C.slate }}>No quedan prestaciones por pagar.</div>}
              </td></tr>
            ) : null}
            <tr style={{ background: C.canvas }}>
              <td style={{ ...tdL }}>Total</td><td style={{ ...td, fontWeight: 900 }}>{money(totValor)}</td><td style={td} />{compacto ? null : <td style={td} />}<td style={{ ...td, fontWeight: 900, color: C.green }}>{money(totPagado)}</td><td style={{ ...td, fontWeight: 900, color: totFalta > 0 ? C.red : C.green }}>{money(totFalta)}</td>{puedeEditar ? <td style={td} /> : null}
            </tr>
          </tbody>
        </table>
      </div>
      {liqPagosPrest ? <PagosLiquidacionModal l={liqPagosPrest} todas={listaPrest} puedeEditar={!!puedeEditar} usuario={usuarioPrest} guardar={guardarPrest} onClose={() => setPagosPrestId(null)} /> : null}
      {programPrest && puedeEditar ? <ProgramarPagoModal liquidaciones={listaPrest.filter((l) => programPrest.includes(l.id))} onGuardar={async (parches) => { for (const x of parches) await guardarPrest(x.id, x.patch); }} onClose={() => setProgramPrest(null)} /> : null}
      {!plan && puedeEditar ? <div style={{ fontSize: 11.5, color: C.slate, marginTop: 6 }}>Abre «programar / ver quién» y marca a quién le vas a pagar este mes, o escribe en «Valor mensual» de liquidaciones cuánto piensas pagar: ese valor entra a «Necesito al mes» como una cuota más.</div> : null}
    </div>
  );
}

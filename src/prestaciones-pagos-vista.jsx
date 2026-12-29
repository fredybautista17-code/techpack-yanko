// Prestaciones a pagar · pantallas de programar pagos, registrar pagos reales y recibo por pago (2026-12-29, a pedido de Fredy; maqueta aprobada).
// Se usa en Nómina (Prestaciones a pagar → Liquidaciones guardadas) y en Financiera (Cuánto debo pagar). No importa modulo-nomina a propósito
// (así Financiera puede usarla sin enredar los módulos): lleva sus propios colores y su propia ventana. Quien la usa pasa `guardar(id, patch)`.
// La lógica de cuentas está en prestaciones-pagos-calculo.js. Cuenta de referencia: confirmar con el contador (no es asesoría legal ni contable).
import { useMemo, useState } from "react";
import {
  conceptosDe, resumenLiquidacion, armarProgramacion, armarPago, armarAnulacion, siguienteNumeroRecibo, plazoLegal, pasaDelPlazo, datosRecibo,
} from "./prestaciones-pagos-calculo";
import { siguienteReciboRetiro } from "./liquidacion-retiro-pagos";

const C = { ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF", green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", amber: "#C47C1A", amberBg: "#FDF5E6", blue: "#3D6B9E", blueBg: "#EBF1F7" };
const money = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("es-CO");
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const hoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
export const fechaCorta = (iso) => { const s = String(iso || "").slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ""; return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`; };
const nuevoId = () => Math.random().toString(36).slice(2, 9);

const btn = { border: `1.5px solid ${C.border}`, background: C.white, borderRadius: 8, padding: "6px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", color: C.ink };
const btnPri = { ...btn, background: C.ink, color: C.white, borderColor: C.ink };
const btnChico = { ...btn, padding: "3px 9px", fontSize: 11.5 };
const entrada = { padding: "5px 8px", border: `1.5px solid ${C.border}`, borderRadius: 7, fontSize: 12.5, fontFamily: "inherit", width: "100%", boxSizing: "border-box" };
const th = { padding: "7px 8px", fontSize: 10.5, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3, textAlign: "left", borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
const td = { padding: "8px", fontSize: 12.5, color: C.ink, borderBottom: `1px solid ${C.border}`, verticalAlign: "top" };

function Ventana({ titulo, sub, onClose, ancho = 760, children, pie }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,.45)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 16, zIndex: 1000, overflow: "auto" }} onClick={onClose}>
      <div style={{ background: C.canvas, borderRadius: 14, width: `min(${ancho}px, 100%)`, margin: "24px auto", boxShadow: "0 12px 40px rgba(0,0,0,.25)", display: "flex", flexDirection: "column", maxHeight: "calc(100vh - 48px)" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div><div style={{ fontWeight: 800, fontSize: 16 }}>{titulo}</div>{sub ? <div style={{ fontSize: 12, color: C.slate, marginTop: 2 }}>{sub}</div> : null}</div>
          <button type="button" style={btn} onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <div style={{ padding: "12px 18px", overflow: "auto", flex: 1 }}>{children}</div>
        {pie ? <div style={{ padding: "12px 18px", borderTop: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>{pie}</div> : null}
      </div>
    </div>
  );
}

// ─── Recibos para imprimir ───────────────────────────────────────────────────────────────────────────────────────
const ESTILO_RECIBO = "body{font:14px/1.45 Arial,sans-serif;color:#161a33;margin:32px;max-width:720px}h1{font-size:19px;margin:0 0 4px}h2{font-size:12px;text-transform:uppercase;letter-spacing:.4px;color:#59607a;margin:20px 0 4px}.s{color:#59607a;font-size:12.5px;margin-bottom:14px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e4dfd6;padding:8px 6px;text-align:left}th{font-size:12px;color:#59607a}.r{text-align:right}.pg td{font-weight:800;background:#EBF7F2}.t td{font-weight:800;border-top:2px solid #161a33}.cu{display:flex;gap:10px;margin-top:12px}.cu div{flex:1;border:1px solid #e4dfd6;border-radius:8px;padding:8px 10px}.cu small{display:block;font-size:10.5px;text-transform:uppercase;color:#59607a;font-weight:700}.cu b{font-size:16px}.n{font-size:12px;color:#59607a;margin-top:12px}.f{display:flex;gap:40px;margin-top:56px}.f div{flex:1;border-top:1px solid #161a33;padding-top:4px;font-size:12px;text-align:center}.an{border:3px solid #E85D4A;color:#E85D4A;font-weight:800;font-size:28px;letter-spacing:3px;text-align:center;padding:8px;margin:12px 120px;border-radius:8px}.pa{background:#FDF5E6;color:#C47C1A;border-radius:20px;font-size:10.5px;font-weight:800;padding:1px 8px}";
function abrirHtml(titulo, cuerpo) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>${ESTILO_RECIBO}</style></head><body>${cuerpo}<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`;
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.open(); w.document.write(html); w.document.close();
  return true;
}
const per = (t) => (t ? ` <span style="color:#59607a">(${esc(t)})</span>` : "");
const proxRecibo = (l, todas) => (l && l.esRetiro ? siguienteReciboRetiro(todas) : siguienteNumeroRecibo(todas));
const cabeza = (l) => `${esc(l.nombre)}${l.cedula ? " · C.C. " + esc(l.cedula) : ""} · ${esc(l.area || "")} · ${esc(l.empleador || "")}<br>Ingreso ${esc(fechaCorta(l.fechaIngreso))}`;

// Recibo de UN pago: lo pagado ese día y el saldo de lo que sigue pendiente de la liquidación.
export function abrirReciboPago(l, pagoId) {
  const d = datosRecibo(l, pagoId);
  if (!d) return false;
  const p = d.pago;
  const saldoFilas = d.filas.map((f) => `<tr><td>${esc(f.label)}${per(f.textoPeriodo)}</td><td>${f.proxima ? esc(fechaCorta(f.proxima)) : "sin programar"}</td><td class="r" style="color:#B45309">${esc(money(f.saldo))}</td></tr>`).join("");
  const anulado = p.anulado ? `<div class="an">ANULADO</div><div class="n" style="text-align:center">Anulado el ${esc(fechaCorta(p.anuladoEn))}${p.anuladoPor ? " por " + esc(p.anuladoPor) : ""}${p.motivo ? " · motivo: " + esc(p.motivo) : ""}. Este recibo ya no es válido como constancia de pago.</div>` : "";
  const cuerpo = `${anulado}<h1>${l.esRetiro ? "Recibo de pago de liquidación de retiro" : "Recibo de pago de prestaciones"}</h1>
<div class="s">${cabeza(l)} · pago registrado el ${esc(fechaCorta(p.fecha))} · Recibo ${esc(p.recibo)}<br>${l.esRetiro ? "Retiro el " + esc(fechaCorta(l.fechaCorte)) + ". Este recibo no es paz y salvo mientras exista saldo." : "El trabajador continúa activo (este recibo no es de retiro)."}</div>
<h2>Pagado en esta fecha</h2>
<table><thead><tr><th>Concepto</th><th class="r">Valor liquidado</th><th class="r">Pagado antes</th><th class="r">Pagado hoy</th></tr></thead><tbody>
<tr class="pg"><td>${esc(d.item.label)}${per(d.item.textoPeriodo)}${d.parcial ? ' <span class="pa">PAGO PARCIAL</span>' : ""}</td><td class="r">${esc(money(d.item.monto))}</td><td class="r">${esc(money(d.pagadoAntes))}</td><td class="r">${esc(money(p.monto))}</td></tr></tbody></table>
${p.forma ? `<div class="n" style="margin-top:6px">Forma de pago: ${esc(p.forma)}.</div>` : ""}
<h2>Saldo pendiente de esta liquidación</h2>
${saldoFilas ? `<table><thead><tr><th>Concepto</th><th>Fecha programada</th><th class="r">Saldo</th></tr></thead><tbody>${saldoFilas}<tr class="t"><td colspan="2">TOTAL QUE FALTA</td><td class="r">${esc(money(d.falta))}</td></tr></tbody></table>` : `<div class="n">No queda nada pendiente: esta liquidación quedó pagada por completo.</div>`}
<div class="cu"><div><small>Total liquidado</small><b>${esc(money(d.total))}</b></div><div><small>Pagado hasta esta fecha</small><b style="color:#2D9E6B">${esc(money(d.pagadoHasta))}</b></div><div><small>Falta por pagar</small><b style="color:#B45309">${esc(money(d.falta))}</b></div></div>
<div class="n">Cuenta de referencia generada en ATLAS; confirmar con el contador.</div>
<div class="f"><div>Firma del trabajador</div><div>Firma de la empresa</div></div>`;
  return abrirHtml(`Recibo ${p.recibo} — ${l.nombre}`, cuerpo);
}

// Recibo resumen: todos los pagos de la liquidación y lo que falta.
export function abrirReciboResumen(l) {
  const pagos = Array.isArray(l.pagos) ? l.pagos : [];
  const r = resumenLiquidacion(l);
  const filas = pagos.map((p) => {
    const it = (l.items || []).find((i) => i.k === p.k) || {};
    return `<tr${p.anulado ? ' style="color:#999;text-decoration:line-through"' : ""}><td>${esc(p.recibo)}</td><td>${esc(fechaCorta(p.fecha))}</td><td>${esc(it.label || p.k)}</td><td class="r">${esc(money(p.monto))}</td><td>${p.anulado ? "ANULADO" : ""}</td></tr>`;
  }).join("");
  const saldos = r.conceptos.map((c) => `<tr><td>${esc(c.label)}${per(c.textoPeriodo)}</td><td class="r">${esc(money(c.total))}</td><td class="r">${esc(money(c.pagado))}</td><td class="r" style="color:${c.falta > 0 ? "#B45309" : "#2D9E6B"}">${esc(money(c.falta))}</td></tr>`).join("");
  const cuerpo = `<h1>${l.esRetiro ? "Resumen de pagos de la liquidación de retiro" : "Resumen de pagos de prestaciones"}</h1>
<div class="s">${cabeza(l)}<br>${l.esRetiro ? "Retiro el " + esc(fechaCorta(l.fechaCorte)) + "." : "El trabajador continúa activo (esta liquidación no es de retiro)."}</div>
<h2>Pagos registrados</h2>
${filas ? `<table><thead><tr><th>Recibo</th><th>Fecha</th><th>Concepto</th><th class="r">Valor</th><th></th></tr></thead><tbody>${filas}</tbody></table>` : '<div class="n">Aún no hay pagos registrados.</div>'}
<h2>Estado por concepto</h2>
<table><thead><tr><th>Concepto</th><th class="r">Liquidado</th><th class="r">Pagado</th><th class="r">Falta</th></tr></thead><tbody>${saldos}<tr class="t"><td>TOTAL</td><td class="r">${esc(money(r.total))}</td><td class="r">${esc(money(r.pagado))}</td><td class="r">${esc(money(r.falta))}</td></tr></tbody></table>
<div class="n">Cuenta de referencia generada en ATLAS; confirmar con el contador.</div>
<div class="f"><div>Firma del trabajador</div><div>Firma de la empresa</div></div>`;
  return abrirHtml(`Resumen de pagos — ${l.nombre}`, cuerpo);
}

// ─── Programar pagos (una o varias personas) ─────────────────────────────────────────────────────────────────────
// liquidaciones = las elegidas (objetos completos). onGuardar([{ id, patch }]) las guarda. hoy = AAAA-MM-DD.
export function ProgramarPagoModal({ liquidaciones, hoy, onGuardar, onClose }) {
  const hoyISO = hoy || hoyBogota();
  const [M, setM] = useState(() => {
    const o = {};
    liquidaciones.forEach((l) => {
      o[l.id] = {};
      conceptosDe(l).filter((c) => c.falta > 0).forEach((c) => {
        o[l.id][c.k] = c.progs.length ? c.progs.map((p) => ({ id: p.id, f: p.f, m: p.m })) : [{ id: nuevoId(), f: "", m: c.falta }];
      });
    });
    return o;
  });
  const [fechaTodos, setFechaTodos] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  const cambiarCuota = (lid, k, i, campo, valor) => setM((prev) => ({ ...prev, [lid]: { ...prev[lid], [k]: prev[lid][k].map((c, j) => (j === i ? { ...c, [campo]: campo === "m" ? Math.round(Number(valor) || 0) : valor } : c)) } }));
  const quitarCuota = (lid, k, i) => setM((prev) => ({ ...prev, [lid]: { ...prev[lid], [k]: prev[lid][k].filter((_, j) => j !== i) } }));
  const partir = (lid, k, falta) => setM((prev) => {
    const cs = prev[lid][k];
    if (cs.length === 1) { const mitad = Math.round(cs[0].m / 2); return { ...prev, [lid]: { ...prev[lid], [k]: [{ ...cs[0], m: mitad }, { id: nuevoId(), f: "", m: cs[0].m - mitad }] } }; }
    const usado = cs.reduce((s, c) => s + (Number(c.m) || 0), 0);
    return { ...prev, [lid]: { ...prev[lid], [k]: [...cs, { id: nuevoId(), f: "", m: Math.max(0, falta - usado) }] } };
  });
  const aplicar = (fn) => setM((prev) => {
    const o = {};
    Object.keys(prev).forEach((lid) => { o[lid] = {}; Object.keys(prev[lid]).forEach((k) => { o[lid][k] = prev[lid][k].map((c, i) => fn(lid, k, c, i, prev[lid][k].length)); }); });
    return o;
  });
  const itemDe = (l, k) => (l.items || []).find((i) => i.k === k);
  const enPlazoLegal = () => aplicar((lid, k, c, i, n) => {
    const l = liquidaciones.find((x) => x.id === lid);
    const p = plazoLegal(itemDe(l, k));
    return n === 1 && p ? { ...c, f: p.f < hoyISO ? hoyISO : p.f } : c;
  });

  let sumP = 0; let sumT = 0;
  const bloques = liquidaciones.map((l) => {
    const cs = conceptosDe(l).filter((c) => c.falta > 0);
    return { l, cs };
  });
  bloques.forEach(({ l, cs }) => cs.forEach((c) => { sumT += c.falta; sumP += (M[l.id]?.[c.k] || []).filter((x) => x.f).reduce((s, x) => s + (Number(x.m) || 0), 0); }));

  async function guardar() {
    setError("");
    const parches = [];
    for (const { l } of bloques) {
      const nuevas = [];
      Object.keys(M[l.id] || {}).forEach((k) => M[l.id][k].forEach((c) => nuevas.push({ id: c.id, k, f: c.f, m: c.m })));
      const r = armarProgramacion(l, nuevas, nuevoId);
      if (!r.ok) { setError(`${l.nombre}: ${r.error}`); return; }
      parches.push({ id: l.id, patch: r.patch });
    }
    setGuardando(true);
    try { await onGuardar(parches); onClose(); }
    catch (e) { setError(e?.message || "No se pudo guardar la programación."); }
    finally { setGuardando(false); }
  }

  return (
    <Ventana titulo={liquidaciones.length === 1 ? "Programar pago" : `Programar pago · ${liquidaciones.length} personas`} sub={liquidaciones.length === 1 ? `${liquidaciones[0].nombre} · ${liquidaciones[0].area || ""}` : "Ajusta cada persona; lo que dejes sin fecha queda sin programar."} onClose={onClose}
      pie={(
        <>
          <span style={{ fontSize: 12.5 }}>Programado: <b>{money(sumP)}</b> de {money(sumT)}{sumP < sumT ? <span style={{ color: C.amber }}> · falta {money(sumT - sumP)}</span> : <span style={{ color: C.green }}> · completo</span>}</span>
          <span style={{ display: "inline-flex", gap: 8 }}><button type="button" style={btn} onClick={onClose}>Cancelar</button><button type="button" style={btnPri} onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : "Guardar programación"}</button></span>
        </>
      )}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 6, fontSize: 12, color: C.slate }}>
        <span>Atajos para todo:</span>
        {liquidaciones.some((x) => x.esRetiro) ? null : <button type="button" style={btnChico} onClick={enPlazoLegal}>Cada uno en su plazo legal</button>}
        <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
          <input type="date" value={fechaTodos} onChange={(e) => setFechaTodos(e.target.value)} aria-label="Misma fecha para todo" style={{ ...entrada, width: 140 }} />
          <button type="button" style={btnChico} disabled={!fechaTodos} onClick={() => aplicar((lid, k, c) => ({ ...c, f: fechaTodos }))}>Poner esta fecha a todo</button>
        </span>
        <button type="button" style={btnChico} onClick={() => aplicar((lid, k, c) => ({ ...c, f: "" }))}>Limpiar fechas</button>
      </div>
      {error ? <div style={{ background: C.redBg, color: C.red, borderRadius: 8, padding: "7px 10px", fontSize: 12.5, margin: "8px 0" }}>{error}</div> : null}
      {bloques.map(({ l, cs }) => (
        <div key={l.id}>
          {liquidaciones.length > 1 ? <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", marginTop: 6, borderBottom: `2px solid ${C.ink}` }}><b>{l.nombre}</b><span style={{ fontSize: 12, color: C.slate }}>{l.area || ""} · falta {money(resumenLiquidacion(l).falta)}</span></div> : null}
          {!cs.length ? <div style={{ fontSize: 12.5, color: C.slate, padding: "10px 0" }}>No queda nada por programar de esta persona.</div> : null}
          {cs.map((c) => {
            const lista = M[l.id]?.[c.k] || [];
            const item = itemDe(l, c.k);
            const lg = plazoLegal(item);
            const prog = lista.filter((x) => x.f).reduce((s, x) => s + (Number(x.m) || 0), 0);
            return (
              <div key={c.k} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, margin: "10px 0", overflow: "hidden" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "10px 14px", background: C.canvas, borderBottom: `1px solid ${C.border}`, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 13.5 }}>{c.label}{c.textoPeriodo ? <span style={{ fontWeight: 600, color: C.slate }}> ({c.textoPeriodo})</span> : null}</div>
                    {lg ? <div style={{ fontSize: 11.5, color: lg.f < hoyISO ? "#8a5200" : C.slate }}>Plazo legal de referencia: {lg.texto}{lg.f < hoyISO ? " (ya pasó)" : ""}</div> : null}
                  </div>
                  <div style={{ fontWeight: 800 }}>{money(c.falta)}{c.pagado > 0 ? <span style={{ fontWeight: 600, fontSize: 11.5, color: C.slate }}> · ya pagado {money(c.pagado)}</span> : null}</div>
                </div>
                {lista.map((q, i) => {
                  const tarde = q.f && pasaDelPlazo(item, q.f);
                  return (
                    <div key={q.id} style={{ display: "grid", gridTemplateColumns: "70px 1fr 1fr 30px", gap: 8, alignItems: "center", padding: "8px 14px", borderBottom: `1px solid ${C.border}` }}>
                      <span style={{ fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase" }}>{lista.length > 1 ? `Cuota ${i + 1}` : "Pago"}</span>
                      <input type="date" value={q.f} onChange={(e) => cambiarCuota(l.id, c.k, i, "f", e.target.value)} aria-label={`Fecha de ${c.label}`} style={entrada} />
                      <input type="number" min="0" value={q.m} onChange={(e) => cambiarCuota(l.id, c.k, i, "m", e.target.value)} aria-label={`Monto de ${c.label}`} style={{ ...entrada, textAlign: "right" }} />
                      {lista.length > 1 ? <button type="button" onClick={() => quitarCuota(l.id, c.k, i)} title="Quitar cuota" aria-label="Quitar cuota" style={{ border: 0, background: "none", color: C.slate, cursor: "pointer", fontSize: 15 }}>✕</button> : <span />}
                      {tarde ? <div style={{ gridColumn: "2 / 4", fontSize: 11, color: "#8a5200", background: C.amberBg, borderRadius: 6, padding: "3px 7px", marginTop: -2 }}>⚠ Pasa del plazo legal ({lg.texto}). Confírmalo con tu contador.</div> : null}
                    </div>
                  );
                })}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "8px 14px", flexWrap: "wrap" }}>
                  <button type="button" style={btnChico} onClick={() => partir(l.id, c.k, c.falta)}>+ Partir en otra cuota</button>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: prog === c.falta ? C.green : prog > c.falta ? C.red : C.amber }}>{prog === c.falta ? "✓ Todo programado" : prog > c.falta ? "⚠ Las cuotas pasan de lo que falta" : `Falta programar ${money(c.falta - prog)}`}</span>
                </div>
              </div>
            );
          })}
        </div>
      ))}
      <div style={{ fontSize: 11.5, color: C.slate, lineHeight: 1.5, marginTop: 8 }}>Cada concepto tiene su propia fecha (por ejemplo la prima hoy y los intereses en enero). Si lo partes en cuotas, la suma no debe pasar de lo que falta. Las fechas legales son de referencia: no soy abogado ni contador.</div>
    </Ventana>
  );
}

// ─── Registrar un pago real ──────────────────────────────────────────────────────────────────────────────────────
function RegistrarPagoModal({ l, k, prog, hoy, recibo, onConfirmar, onClose }) {
  const c = conceptosDe(l).find((x) => x.k === k);
  const [monto, setMonto] = useState(String(Math.round(prog ? Math.min(prog.m, c.falta) : c.falta)));
  const [fecha, setFecha] = useState(hoy);
  const [forma, setForma] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const m = Math.round(Number(monto) || 0);
  async function confirmar() {
    setError(""); setGuardando(true);
    try { const err = await onConfirmar({ k, monto: m, fecha, forma, progId: prog ? prog.id : "" }); if (err) setError(err); }
    catch (e) { setError(e?.message || "No se pudo registrar el pago."); }
    finally { setGuardando(false); }
  }
  return (
    <Ventana titulo="Registrar pago" sub={`${l.nombre} · ${c.label}${c.textoPeriodo ? " (" + c.textoPeriodo + ")" : ""}`} ancho={520} onClose={onClose}
      pie={(<><span style={{ fontSize: 12, color: C.slate }}>Recibo que se generará: <b>{recibo}</b></span><span style={{ display: "inline-flex", gap: 8 }}><button type="button" style={btn} onClick={onClose}>Cancelar</button><button type="button" style={btnPri} onClick={confirmar} disabled={guardando}>{guardando ? "Guardando…" : "Confirmar y ver recibo"}</button></span></>)}>
      <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 10, alignItems: "center", fontSize: 13 }}>
        <span>Falta de este concepto</span><b>{money(c.falta)}</b>
        {prog ? (<><span>Programado</span><b>{money(prog.m)} · {fechaCorta(prog.f)}</b></>) : null}
        <span>Valor pagado</span><input type="number" min="0" value={monto} onChange={(e) => setMonto(e.target.value)} aria-label="Valor pagado" style={{ ...entrada, textAlign: "right" }} />
        <span>Fecha real del pago</span><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha real del pago" style={entrada} />
        <span>Forma de pago</span><input value={forma} onChange={(e) => setForma(e.target.value)} placeholder="Ej: Transferencia Bancolombia" aria-label="Forma de pago" style={entrada} />
      </div>
      <div style={{ fontSize: 12, color: C.slate, marginTop: 10 }}>{m > 0 && m <= c.falta ? `Después de este pago quedaría por pagar de ${c.label}: ${money(c.falta - m)}.` : "Si pagas menos de lo que falta, la diferencia queda como saldo de este concepto."}</div>
      {error ? <div style={{ background: C.redBg, color: C.red, borderRadius: 8, padding: "7px 10px", fontSize: 12.5, marginTop: 10 }}>{error}</div> : null}
    </Ventana>
  );
}

// ─── Pagos de una liquidación: lo programado, «Pagado», recibos y anulaciones ────────────────────────────────────
// todas = todas las liquidaciones (para el consecutivo del recibo). guardar(id, patch) escribe en Firestore. puedeEditar = puede registrar/anular.
export function PagosLiquidacionModal({ l, todas, puedeEditar, usuario, guardar, onClose, hoy, onProgramar }) {
  const hoyISO = hoy || hoyBogota();
  const [registrando, setRegistrando] = useState(null); // { k, prog }
  const [recien, setRecien] = useState(null); // { pagoId, recibo, avisoPopup }
  const [anulando, setAnulando] = useState(null); // pagoId
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const r = useMemo(() => resumenLiquidacion(l), [l]);
  const pagos = Array.isArray(l.pagos) ? l.pagos : [];
  const progs = (Array.isArray(l.programacion) ? l.programacion : []).filter((p) => p.f).slice().sort((a, b) => a.f.localeCompare(b.f));
  const proximoRecibo = proxRecibo(l, todas || [l]);
  const rotulo = (k) => { const it = (l.items || []).find((i) => i.k === k); return it ? `${it.label}${it.textoPeriodo ? " (" + it.textoPeriodo + ")" : ""}` : k; };

  async function confirmarPago(params) {
    const res = armarPago(l, { ...params, por: usuario || "", recibo: proxRecibo(l, todas || [l]), nuevoId });
    if (!res.ok) return res.error;
    await guardar(l.id, res.patch);
    const ok = abrirReciboPago({ ...l, ...res.patch }, res.pago.id);
    setRegistrando(null);
    setRecien({ pagoId: res.pago.id, recibo: res.pago.recibo, avisoPopup: !ok, l: { ...l, ...res.patch } });
    return "";
  }
  async function anular(pagoId) {
    setError("");
    const res = armarAnulacion(l, pagoId, { por: usuario || "", motivo });
    if (!res.ok) { setError(res.error); return; }
    try { await guardar(l.id, res.patch); setAnulando(null); setMotivo(""); }
    catch (e) { setError(e?.message || "No se pudo anular el pago."); }
  }

  return (
    <Ventana titulo="Pagos y recibos" sub={`${l.nombre} · ${l.area || ""} · total liquidado ${money(r.total)}`} onClose={onClose}
      pie={(<><span style={{ fontSize: 12.5 }}>Pagado <b style={{ color: C.green }}>{money(r.pagado)}</b> · falta <b style={{ color: r.falta > 0 ? C.red : C.green }}>{money(r.falta)}</b></span><span style={{ display: "inline-flex", gap: 8 }}>{puedeEditar && onProgramar && r.falta > 0 ? <button type="button" style={btn} onClick={onProgramar}>📅 Programar pagos</button> : null}{pagos.length ? <button type="button" style={btn} onClick={() => abrirReciboResumen(l)}>🖨 Recibo resumen</button> : null}</span></>)}>
      {error ? <div style={{ background: C.redBg, color: C.red, borderRadius: 8, padding: "7px 10px", fontSize: 12.5, marginBottom: 8 }}>{error}</div> : null}
      {recien ? (
        <div style={{ background: C.greenBg, border: `1px solid ${C.green}`, borderRadius: 10, padding: "10px 12px", marginBottom: 10, fontSize: 12.5 }}>
          <b style={{ color: C.green }}>✓ Pago registrado · recibo {recien.recibo}.</b>{" "}
          {recien.avisoPopup ? "El navegador bloqueó la ventana del recibo; " : ""}
          <button type="button" style={btnChico} onClick={() => abrirReciboPago(recien.l, recien.pagoId)}>🖨 Ver / imprimir el recibo</button>
        </div>
      ) : null}

      <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3, margin: "4px 0" }}>Por concepto</div>
      <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>Concepto</th><th style={{ ...th, textAlign: "right" }}>Liquidado</th><th style={{ ...th, textAlign: "right" }}>Pagado</th><th style={{ ...th, textAlign: "right" }}>Falta</th><th style={th} /></tr></thead>
          <tbody>
            {r.conceptos.map((c) => (
              <tr key={c.k}>
                <td style={td}>{c.label}{c.textoPeriodo ? <span style={{ color: C.slate }}> ({c.textoPeriodo})</span> : null}</td>
                <td style={{ ...td, textAlign: "right" }}>{money(c.total)}</td>
                <td style={{ ...td, textAlign: "right", color: C.green, fontWeight: 700 }}>{money(c.pagado)}</td>
                <td style={{ ...td, textAlign: "right", color: c.falta > 0 ? C.red : C.green, fontWeight: 800 }}>{c.falta > 0 ? money(c.falta) : "✓ Pagado"}</td>
                <td style={td}>{puedeEditar && c.falta > 0 ? <button type="button" style={btnChico} onClick={() => setRegistrando({ k: c.k, prog: null })}>Registrar pago</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3, margin: "14px 0 4px" }}>Pagos programados</div>
      {progs.length ? progs.map((p) => (
        <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12.5 }}>
          <span>📅 <b>{fechaCorta(p.f)}</b> · {rotulo(p.k)} {p.f < hoyISO ? <span style={{ color: C.red, fontWeight: 700 }}>(vencida)</span> : null}</span>
          <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}><b>{money(p.m)}</b>{puedeEditar ? <button type="button" style={btnChico} onClick={() => setRegistrando({ k: p.k, prog: p })}>Pagado</button> : null}</span>
        </div>
      )) : <div style={{ fontSize: 12.5, color: C.slate }}>Nada programado.</div>}

      <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3, margin: "14px 0 4px" }}>Pagos registrados y recibos</div>
      {pagos.length ? pagos.map((p) => (
        <div key={p.id} style={{ padding: "7px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12.5, color: p.anulado ? C.slate : C.ink }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ textDecoration: p.anulado ? "line-through" : "none" }}><b>{p.recibo}</b> · {fechaCorta(p.fecha)} · {rotulo(p.k)}{p.forma ? ` · ${p.forma}` : ""}</span>
            <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
              <b style={{ textDecoration: p.anulado ? "line-through" : "none" }}>{money(p.monto)}</b>
              {p.anulado ? <span style={{ background: C.amberBg, color: C.amber, borderRadius: 20, fontSize: 10.5, fontWeight: 800, padding: "1px 8px" }}>ANULADO</span> : null}
              <button type="button" style={btnChico} onClick={() => abrirReciboPago(l, p.id)}>{p.anulado ? "🖨 Ver anulado" : "🖨 Recibo"}</button>
              {puedeEditar && !p.anulado ? <button type="button" style={btnChico} onClick={() => { setAnulando(anulando === p.id ? null : p.id); setMotivo(""); }}>Deshacer</button> : null}
            </span>
          </div>
          {anulando === p.id ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (opcional), ej: pago devuelto por el banco" aria-label="Motivo de la anulación" style={{ ...entrada, flex: 1, minWidth: 220 }} />
              <button type="button" style={{ ...btnChico, color: C.red }} onClick={() => anular(p.id)}>Anular este pago</button>
              <span style={{ fontSize: 11, color: C.slate }}>El recibo queda anulado y el saldo vuelve a subir.</span>
            </div>
          ) : null}
          {p.anulado ? <div style={{ fontSize: 11, color: C.slate }}>Anulado el {fechaCorta(p.anuladoEn)}{p.anuladoPor ? ` por ${p.anuladoPor}` : ""}{p.motivo ? ` · ${p.motivo}` : ""}</div> : null}
        </div>
      )) : <div style={{ fontSize: 12.5, color: C.slate }}>Aún no hay pagos registrados.{r.pagado > 0 ? " Esta liquidación estaba marcada «Pagada» a mano antes de que existieran los recibos por pago." : ""}</div>}

      {registrando ? <RegistrarPagoModal l={l} k={registrando.k} prog={registrando.prog} hoy={hoyISO} recibo={proximoRecibo} onConfirmar={confirmarPago} onClose={() => setRegistrando(null)} /> : null}
    </Ventana>
  );
}

// Texto corto de «Pago programado» para la tabla de Nómina.
export function textoProgramado(l) {
  const r = resumenLiquidacion(l);
  const progs = (Array.isArray(l.programacion) ? l.programacion : []).filter((p) => p.f).slice().sort((a, b) => a.f.localeCompare(b.f));
  return { r, progs };
}

// Nómina → Liquidaciones → «Prestaciones a pagar» (2026-12-21, a pedido de Fredy; rediseño con maqueta aprobada).
// Para trabajadores ACTIVOS (que no se retiran): se escoge qué liquidar (prima por semestre, intereses, cesantías, vacaciones), se eligen
// varias personas a la vez y «Liquidar seleccionados» guarda UNA liquidación por persona (colección nomina_liquidaciones_prestaciones), sin
// retirar a nadie. Las vacaciones ya tomadas según ATLAS se descuentan; se ve cuántos días ganó/tomó y qué días no se contaron.
// Lo liquidado sale «✓ liquidada» y no se vuelve a cobrar; en la pestaña 2 se marca Pagada/No pagada, se imprime el recibo o se borra.
// Fórmula: la misma de calcularLiquidacionRetiro (base sueldo+auxilio, 360 días, intereses 12 %). Cuenta de referencia: confirmar con el contador.
import { useMemo, useState } from "react";
import {
  C, Btn, Field, FInput, FSel, Modal, today, uid, fmtMoney, fmtFechaISO, calcularLiquidacionRetiro, TIPOS_NOMINA_LIQUIDABLES, normalizarNombreParaComparar,
} from "./modulo-nomina";
import { ProgramarPagoModal, PagosLiquidacionModal, fechaCorta } from "./prestaciones-pagos-vista";
import { resumenLiquidacion, tienePagos, pagadoDeConcepto } from "./prestaciones-pagos-calculo";

const redondo = (n) => Math.round(Number(n) || 0);
const dec1 = (n) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString("es-CO", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ETQ = { p1: "Prima 1.er sem.", p2: "Prima 2.º sem.", int: "Intereses cesantías", ces: "Cesantías", vac: "Vacaciones" };
const ORDEN = ["p1", "p2", "int", "ces", "vac"];
const MOTIVOS_NO_CONTADOS = ["Licencia No Remunerada", "Suspensión de Contrato"];

// Cálculo de un tramo [ini, fin] recortado a la fecha de ingreso y a la fecha de corte; null si no hay días en el tramo.
function calcularTramo(t, ini, fin, corte, ausencias, faltas, areasNomina, turnos) {
  const desde = t.fechaIngreso > ini ? t.fechaIngreso : ini;
  const hasta = fin < corte ? fin : corte;
  if (!t.fechaIngreso || desde > hasta) return null;
  return calcularLiquidacionRetiro({ ...t, fechaIngreso: desde }, hasta, ausencias, faltas, areasNomina, turnos, []);
}

function periodoDe(k, anio, corte) {
  if (k === "p1") return `${anio}-S1`;
  if (k === "p2") return `${anio}-S2`;
  if (k === "vac") return corte;
  return String(anio);
}
function textoPeriodo(k, anio, corte) {
  if (k === "p1") return `1.er semestre ${anio}`;
  if (k === "p2") return `2.º semestre ${anio}`;
  if (k === "vac") return `a ${fmtFechaISO(corte)}`;
  return String(anio);
}

function abrirRecibo(l) {
  const filas = (l.items || []).map((i) => `<tr><td>${esc(i.label)} <span style="color:#59607a">(${esc(i.textoPeriodo)})</span></td><td style="text-align:right">${esc(fmtMoney(i.monto))}</td></tr>`).join("");
  const hayVac = (l.items || []).some((i) => i.k === "vac");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Liquidación de prestaciones — ${esc(l.nombre)}</title>
<style>body{font:14px/1.45 Arial,sans-serif;color:#161a33;margin:32px;max-width:720px}h1{font-size:19px;margin:0 0 4px}.s{color:#59607a;font-size:12.5px;margin-bottom:16px}table{width:100%;border-collapse:collapse;margin-top:8px}td,th{border-bottom:1px solid #e4dfd6;padding:8px 6px;text-align:left}th{font-size:12px;color:#59607a}.t td{font-weight:800;border-top:2px solid #161a33}.n{font-size:12px;color:#59607a;margin-top:12px}.f{display:flex;gap:40px;margin-top:60px}.f div{flex:1;border-top:1px solid #161a33;padding-top:6px;font-size:12px}</style></head><body>
<h1>Liquidación de prestaciones</h1>
<div class="s">${esc(l.nombre)}${l.cedula ? " · C.C. " + esc(l.cedula) : ""} · ${esc(l.area || "")} · ${esc(l.empleador || "")}<br>Ingreso ${esc(fmtFechaISO(l.fechaIngreso))} · corte ${esc(fmtFechaISO(l.fechaCorte))} · generada ${esc(fmtFechaISO(String(l.generadaEn || "").slice(0, 10)))}<br>El trabajador continúa activo (esta liquidación no es de retiro).</div>
<table><thead><tr><th>Concepto</th><th style="text-align:right">Valor</th></tr></thead><tbody>${filas}<tr class="t"><td>TOTAL</td><td style="text-align:right">${esc(fmtMoney(l.total))}</td></tr></tbody></table>
${hayVac ? `<div class="n">Vacaciones: ${esc(dec1(l.vacGanados))} días ganados − ${esc(dec1(l.vacTomados))} tomados según ATLAS (${esc(fmtMoney(l.vacValorTomado))} descontados).${(l.vacFechas || []).length ? " Tomadas: " + esc(l.vacFechas.join("; ")) + "." : ""}</div>` : ""}
${l.diasNoContados ? `<div class="n">Días no contados (restan antigüedad): ${esc(l.diasNoContados)}${(l.noContadosDetalle || []).length ? " — " + esc(l.noContadosDetalle.join("; ")) : ""}.</div>` : ""}
<div class="n">Cuenta de referencia generada en ATLAS; confirmar con el contador.</div>
<div class="f"><div>Firma del trabajador</div><div>Firma de la empresa</div></div>
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`;
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}

export function PrestacionesPagarView({ trabajadores, ausencias, faltas, liquidacionesRetiro, areasNomina, turnos, liquidaciones, onGuardarLiquidacion, onCambiarEstadoPago, onBorrarLiquidacion, onActualizarLiquidacion, currentUser }) {
  const anioActual = today().slice(0, 4);
  const [pestana, setPestana] = useState("liquidar");
  const [anio, setAnio] = useState(anioActual);
  const [corte, setCorte] = useState(today());
  const [tipo, setTipo] = useState("");
  const [area, setArea] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [queLiq, setQueLiq] = useState({ p1: true, p2: true, int: true, ces: true, vac: true });
  const [sel, setSel] = useState({});
  const [detalle, setDetalle] = useState(null); // { t, fila, cual: "vac"|"nc" }
  const [confirmando, setConfirmando] = useState(false);
  const [conPago, setConPago] = useState(false); // true = la confirmación viene del botón «Liquidar y registrar pago»
  const [guardando, setGuardando] = useState(false);
  const [borrar, setBorrar] = useState(null);
  // (2026-12-29, a pedido de Fredy) Programar pagos por concepto/persona, registrar el pago real y sacar un recibo por pago.
  const [selG, setSelG] = useState({}); // { [idLiquidacion]: true }
  const [programando, setProgramando] = useState(null); // [idLiquidacion…]
  const [pagosId, setPagosId] = useState(null);
  const [colaPagos, setColaPagos] = useState([]); // liquidaciones que siguen, cuando se liquidan varias con «Liquidar y registrar pago»
  const [mensaje, setMensaje] = useState({ ok: true, texto: "" });

  const aniosOpc = Array.from({ length: 4 }, (_, i) => String(Number(anioActual) - i));
  const activosConc = ORDEN.filter((k) => queLiq[k]);
  const hayVac = activosConc.includes("vac");

  const personas = useMemo(
    () => (trabajadores || []).filter((t) => TIPOS_NOMINA_LIQUIDABLES.includes(t.tipoNomina) && t.activo !== false),
    [trabajadores]
  );
  const sinIngreso = personas.filter((t) => !t.fechaIngreso);
  const areasOpc = useMemo(() => [...new Set(personas.map((t) => t.area || "Sin asignar"))].sort(), [personas]);

  // Claves de lo ya liquidado (y vacaciones ya liquidadas por persona, para no volver a pagarlas en otra fecha de corte).
  const liquidadas = useMemo(() => {
    const m = new Map();
    (liquidaciones || []).forEach((l) => (l.items || []).forEach((i) => m.set(i.clave, { monto: Number(i.monto) || 0, liq: l })));
    return m;
  }, [liquidaciones]);

  const filasCalculo = useMemo(() => {
    return personas.filter((t) => t.fechaIngreso).map((t) => {
      const p1 = calcularTramo(t, `${anio}-01-01`, `${anio}-06-30`, corte, ausencias, faltas, areasNomina, turnos);
      const p2 = calcularTramo(t, `${anio}-07-01`, `${anio}-12-31`, corte, ausencias, faltas, areasNomina, turnos);
      const c = calcularTramo(t, `${anio}-01-01`, `${anio}-12-31`, corte, ausencias, faltas, areasNomina, turnos);
      let vacRes = null;
      try {
        vacRes = calcularLiquidacionRetiro(t, corte, ausencias, faltas, areasNomina, turnos, (liquidacionesRetiro || []).filter((l) => l.trabajadorId === t.id));
      } catch (e) {
        vacRes = null;
      }
      const claves = {};
      ORDEN.forEach((k) => { claves[k] = `${t.id}__${k}__${periodoDe(k, anio, corte)}`; });
      // Vacaciones ya liquidadas antes (otra fecha de corte): se restan para no pagarlas dos veces.
      let vacYaLiq = 0;
      (liquidaciones || []).forEach((l) => { if (l.trabajadorId === t.id) (l.items || []).forEach((i) => { if (i.k === "vac" && i.clave !== claves.vac) vacYaLiq += Number(i.monto) || 0; }); });
      const sueldoDia = (Number(t.sueldo) || 0) / 30;
      const tomados = (vacRes?.diasVacacionesTomados || 0) + (vacRes?.diasVacacionesPagadasAntes || 0);
      const vacFechas = (ausencias || [])
        .filter((a) => a.trabajadorId === t.id && a.motivo === "Vacaciones" && a.fechaInicio <= corte)
        .sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio))
        .map((a) => `${fmtFechaISO(a.fechaInicio)} – ${fmtFechaISO(a.fechaFin)}`);
      const noContadosDetalle = [
        ...(ausencias || [])
          .filter((a) => a.trabajadorId === t.id && MOTIVOS_NO_CONTADOS.includes(a.motivo) && a.fechaInicio <= `${anio}-12-31` && a.fechaFin >= `${anio}-01-01`)
          .map((a) => `${a.motivo} ${fmtFechaISO(a.fechaInicio)} – ${fmtFechaISO(a.fechaFin)}`),
        ...((c?.fechasSinJustificar || []).length ? [`Sin justificar: ${(c.fechasSinJustificar || []).map((f) => fmtFechaISO(typeof f === "string" ? f : f?.fecha || "")).join(", ")}`] : []),
      ];
      return {
        t, claves,
        valores: {
          p1: redondo(p1?.prima), p2: redondo(p2?.prima), int: redondo(c?.intereses), ces: redondo(c?.cesantias),
          vac: redondo(Math.max(0, (vacRes?.vacaciones || 0) - vacYaLiq)),
        },
        vac: { ganados: vacRes?.diasVacacionesGanados || 0, tomados, pendientes: Math.max(0, (vacRes?.diasVacacionesGanados || 0) - tomados), valorTomado: redondo(sueldoDia * tomados), exceso: (vacRes?.diasVacacionesExceso || 0) > 0, fechas: vacFechas },
        noContados: (c?.diasLicenciaNoRemunerada || 0) + (c?.diasSinJustificar || 0),
        noContadosDetalle,
      };
    });
  }, [personas, anio, corte, ausencias, faltas, areasNomina, turnos, liquidacionesRetiro, liquidaciones]);

  const filas = useMemo(() => {
    const q = normalizarNombreParaComparar(busqueda);
    return filasCalculo
      .filter(({ t }) => !tipo || t.tipoNomina === tipo)
      .filter(({ t }) => !area || (t.area || "Sin asignar") === area)
      .filter(({ t }) => !empresa || String(t.empleador || "").trim().toUpperCase() === empresa)
      .filter(({ t }) => !q || normalizarNombreParaComparar(t.nombre).includes(q))
      .sort((a, b) => (a.t.nombre || "").localeCompare(b.t.nombre || "", "es"));
  }, [filasCalculo, tipo, area, empresa, busqueda]);

  const valorCelda = (f, k) => (liquidadas.has(f.claves[k]) ? liquidadas.get(f.claves[k]).monto : f.valores[k]);
  const porLiquidarFila = (f) => activosConc.reduce((s, k) => s + (liquidadas.has(f.claves[k]) ? 0 : f.valores[k]), 0);
  const seleccionadas = filas.filter((f) => sel[f.t.id] && porLiquidarFila(f) > 0);
  const totalSel = seleccionadas.reduce((s, f) => s + porLiquidarFila(f), 0);
  const totalTabla = filas.reduce((s, f) => s + porLiquidarFila(f), 0);
  const totalLiquidado = (liquidaciones || []).filter((l) => String(l.anio) === String(anio)).reduce((s, l) => s + (Number(l.total) || 0), 0);

  function alternarConcepto(k) { setQueLiq((p) => ({ ...p, [k]: !p[k] })); setSel({}); }
  function poner(on) { setQueLiq({ p1: on, p2: on, int: on, ces: on, vac: on }); setSel({}); }
  function elegirTodos() {
    const nuevo = {};
    filas.forEach((f) => { if (porLiquidarFila(f) > 0) nuevo[f.t.id] = true; });
    setSel(nuevo);
  }

  // (2026-12-30, a pedido de Fredy) «Liquidar y registrar pago»: liquida y abre de una vez los pagos (una persona: su ventana de Pagos; varias: la pestaña de guardadas con ellas marcadas).
  // (2026-12-30, a pedido de Fredy) Guarda UNA liquidación (NO PAGADA) con lo que falta por liquidar de esa persona en los conceptos activos; devuelve su id (o null si no hay nada).
  async function guardarLiquidacionFila(f, quien, ahora) {
    const items = activosConc.filter((k) => !liquidadas.has(f.claves[k]) && f.valores[k] > 0)
      .map((k) => ({ k, label: ETQ[k], periodo: periodoDe(k, anio, corte), textoPeriodo: textoPeriodo(k, anio, corte), clave: f.claves[k], monto: f.valores[k] }));
    if (!items.length) return null;
    const conVac = items.some((i) => i.k === "vac");
    const liqId = uid();
    await onGuardarLiquidacion({
      id: liqId, trabajadorId: f.t.id, nombre: f.t.nombre, cedula: f.t.cedula || "", area: f.t.area || "Sin asignar", tipoNomina: f.t.tipoNomina, empleador: f.t.empleador || "",
      fechaIngreso: f.t.fechaIngreso, anio: Number(anio), fechaCorte: corte, items, total: items.reduce((s2, i) => s2 + i.monto, 0),
      vacGanados: conVac ? f.vac.ganados : null, vacTomados: conVac ? f.vac.tomados : null, vacValorTomado: conVac ? f.vac.valorTomado : null, vacFechas: conVac ? f.vac.fechas : [],
      diasNoContados: f.noContados, noContadosDetalle: f.noContadosDetalle,
      estadoPago: "no_pagada", generadaEn: ahora, generadaPor: quien,
    });
    return liqId;
  }

  // Botón «💳 Pagos» de cada fila de la pestaña «Liquidar»: si falta liquidar algo de los conceptos activos, lo liquida y abre la ventana de pagos; si ya está liquidado, abre la liquidación guardada.
  async function abrirPagosFila(f) {
    if (!onActualizarLiquidacion || guardando) return;
    setMensaje({ ok: true, texto: "" });
    if (porLiquidarFila(f) > 0) {
      setGuardando(true);
      try {
        const id = await guardarLiquidacionFila(f, currentUser?.name || currentUser?.username || "", new Date().toISOString());
        if (id) { setSel((p) => ({ ...p, [f.t.id]: false })); setColaPagos([]); setPagosId(id); }
      } catch (err) {
        setMensaje({ ok: false, texto: `No se pudo guardar la liquidación de ${f.t.nombre}: ${err?.message || err}.` });
      } finally { setGuardando(false); }
      return;
    }
    const suyas = guardadas.filter((l) => l.trabajadorId === f.t.id && String(l.anio) === String(anio));
    const conFalta = suyas.find((l) => resumenLiquidacion(l).falta > 0);
    const elegida = conFalta || suyas[0];
    if (elegida) { setColaPagos([]); setPagosId(elegida.id); }
    else setMensaje({ ok: false, texto: `${f.t.nombre} no tiene una liquidación guardada de ${anio} con estos conceptos.` });
  }

  async function liquidar(abrirPagos = false) {
    setGuardando(true);
    setMensaje({ ok: true, texto: "" });
    try {
      const quien = currentUser?.name || currentUser?.username || "";
      const ahora = new Date().toISOString();
      let n = 0;
      const idsNuevos = [];
      for (const f of seleccionadas) {
        const liqId = await guardarLiquidacionFila(f, quien, ahora);
        if (!liqId) continue;
        idsNuevos.push(liqId);
        n++;
      }
      setSel({});
      if (abrirPagos && idsNuevos.length === 1) {
        setMensaje({ ok: true, texto: "Listo: se guardó la liquidación. Registra el pago en la ventana que se abrió." });
        setPagosId(idsNuevos[0]);
      } else if (abrirPagos && idsNuevos.length > 1) {
        setColaPagos(idsNuevos.slice(1));
        setPagosId(idsNuevos[0]);
        setMensaje({ ok: true, texto: `Listo: se guardaron ${n} liquidaciones. Registra los pagos de cada una: al cerrar una ventana se abre la siguiente (faltan ${idsNuevos.length - 1}).` });
      } else {
        setMensaje({ ok: true, texto: `Listo: se guardaron ${n} liquidación(es). Míralas en la pestaña «Liquidaciones guardadas».` });
      }
    } catch (err) {
      setMensaje({ ok: false, texto: `No se pudo terminar: ${err?.message || err}. Revisa la pestaña «Liquidaciones guardadas»: puede haber quedado alguna ya guardada.` });
    } finally {
      setGuardando(false);
      setConfirmando(false);
    }
  }

  async function descargarExcel() {
    const XLSX = await import("xlsx");
    const enc = [...activosConc.map((k) => ETQ[k]), ...(hayVac ? ["Vac. ganadas (días)", "Vac. tomadas (días)"] : [])];
    const aoa = [
      ["Prestaciones a pagar"],
      [`Año ${anio} · corte ${fmtFechaISO(corte)} · ${activosConc.map((k) => ETQ[k]).join(", ") || "nada"}`],
      [],
      ["Trabajador", "Cédula", "Área", "Tipo nómina", "Empresa", "Ingreso", ...enc, "Días no contados", "Por liquidar"],
      ...filas.map((f) => [
        f.t.nombre, f.t.cedula || "", f.t.area || "Sin asignar", f.t.tipoNomina, f.t.empleador || "", f.t.fechaIngreso,
        ...activosConc.map((k) => (liquidadas.has(f.claves[k]) ? "liquidada" : f.valores[k])),
        ...(hayVac ? [Math.round(f.vac.ganados * 10) / 10, Math.round(f.vac.tomados * 10) / 10] : []),
        f.noContados, porLiquidarFila(f),
      ]),
      ["TOTAL POR LIQUIDAR", "", "", "", "", "", ...activosConc.map((k) => filas.reduce((s, f) => s + (liquidadas.has(f.claves[k]) ? 0 : f.valores[k]), 0)), ...(hayVac ? ["", ""] : []), "", totalTabla],
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 38 }, { wch: 14 }, { wch: 16 }, { wch: 14 }, { wch: 10 }, { wch: 12 }, ...enc.map(() => ({ wch: 16 })), { wch: 14 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws, "Prestaciones");
    XLSX.writeFile(wb, `prestaciones-a-pagar_${anio}.xlsx`);
  }

  const selectStyle = { width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, fontFamily: "inherit" };
  const tile = (titulo, valor, color, bg, sub) => (
    <div style={{ background: bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 14px", minWidth: 160 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: C.slate }}>{titulo}</div>
      <div style={{ fontSize: 20, fontWeight: 800, color }}>{fmtMoney(valor)}</div>
      {sub && <div style={{ fontSize: 11, color: C.slate }}>{sub}</div>}
    </div>
  );
  const pill = (k, label, on, onClick, suave) => (
    <button
      key={k}
      type="button"
      aria-pressed={on}
      onClick={onClick}
      style={{
        fontFamily: "inherit", fontWeight: 800, fontSize: 13, padding: "7px 14px", borderRadius: 99, cursor: "pointer", display: "inline-flex", gap: 7, alignItems: "center",
        border: `1.5px ${suave ? "dashed" : "solid"} ${on ? C.ink : C.border}`, background: on ? C.ink : suave ? "transparent" : C.white, color: on ? "#fff" : C.slate,
      }}
    >
      {!suave && <span style={{ width: 15, height: 15, borderRadius: "50%", border: `1.5px solid ${on ? "#fff" : C.border}`, background: on ? "#fff" : "transparent", color: C.ink, fontSize: 10, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{on ? "✓" : ""}</span>}
      {label}
    </button>
  );
  const enlace = (texto, onClick) => (
    <span role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } }} style={{ color: C.blue, fontWeight: 800, cursor: "pointer", textDecoration: "underline dotted" }}>{texto}</span>
  );
  const th = (txt, der) => <th style={{ padding: "9px 10px", color: "#fff", textAlign: der ? "right" : "left", fontWeight: 700, fontSize: 10.5, whiteSpace: "nowrap" }}>{txt}</th>;
  const td = { padding: "7px 10px", whiteSpace: "nowrap", verticalAlign: "top" };

  const guardadas = [...(liquidaciones || [])].sort((a, b) => (b.generadaEn || "").localeCompare(a.generadaEn || ""));
  const resumenes = new Map(guardadas.map((l) => [l.id, resumenLiquidacion(l)]));
  const totalPagadoG = guardadas.reduce((s, l) => s + resumenes.get(l.id).pagado, 0);
  const totalPorPagarG = guardadas.reduce((s, l) => s + resumenes.get(l.id).falta, 0);
  const totalProgramadoG = guardadas.reduce((s, l) => s + resumenes.get(l.id).programado, 0);
  const totalSinProgramarG = guardadas.reduce((s, l) => s + resumenes.get(l.id).sinProgramar, 0);
  const idsSelG = guardadas.filter((l) => selG[l.id] && resumenes.get(l.id).falta > 0).map((l) => l.id);
  const liqPagos = pagosId ? guardadas.find((l) => l.id === pagosId) || null : null;
  const guardarParches = async (parches) => { for (const x of parches) await onActualizarLiquidacion(x.id, x.patch); };

  return (
    <div>
      <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 4 }}>Prestaciones a pagar</div>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 14, maxWidth: 840 }}>
        Para los trabajadores activos (que no se retiran): elige personas y conceptos, mira lo que ya tomaron de vacaciones y liquídalos. Cuenta de referencia con la fórmula de Liquidación de Trabajador; confírmala con tu contador (no soy contador ni abogado).
      </div>
      <div role="tablist" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        {[["liquidar", "1. Liquidar"], ["guardadas", `2. Liquidaciones guardadas${guardadas.length ? ` (${guardadas.length})` : ""}`]].map(([k, t]) => (
          <button key={k} role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)} style={{ fontFamily: "inherit", fontWeight: 800, fontSize: 13, padding: "8px 14px", borderRadius: 10, cursor: "pointer", background: C.white, color: C.ink, border: `1.5px solid ${pestana === k ? C.ink : C.border}` }}>{t}</button>
        ))}
      </div>

      {pestana === "liquidar" && (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, maxWidth: 1000, marginBottom: 10 }}>
            <Field label="Año">
              <select value={anio} onChange={(e) => { setAnio(e.target.value); setSel({}); }} aria-label="Año" style={selectStyle}>{aniosOpc.map((a) => <option key={a} value={a}>{a}</option>)}</select>
            </Field>
            <Field label="Calcular hasta (fecha de corte)"><FInput type="date" value={corte} onChange={(v) => { setCorte(v); setSel({}); }} /></Field>
            <Field label="Tipo de nómina"><FSel value={tipo} onChange={setTipo} options={TIPOS_NOMINA_LIQUIDABLES} placeholder="Todos" /></Field>
            <Field label="Área"><FSel value={area} onChange={setArea} options={areasOpc} placeholder="Todas" /></Field>
            <Field label="Empresa"><FSel value={empresa} onChange={setEmpresa} options={[{ value: "YANKO", label: "Yanko" }, { value: "INDUTEX", label: "Indutex" }]} placeholder="Todas" /></Field>
            <Field label="Buscar"><FInput icon="🔍" value={busqueda} onChange={setBusqueda} placeholder="Nombre…" /></Field>
          </div>

          <div role="group" aria-label="Qué liquidar" style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 10, maxWidth: 900 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: C.slate, marginBottom: 8 }}>Qué liquidar <span style={{ fontWeight: 600 }}>(toca para marcar o quitar; puedes combinar)</span></div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: 10.5, fontWeight: 800, color: C.slate }}>PRIMA</span>
              {pill("p1", "1.er semestre", !!queLiq.p1, () => alternarConcepto("p1"))}
              {pill("p2", "2.º semestre", !!queLiq.p2, () => alternarConcepto("p2"))}
              <span style={{ fontSize: 10.5, fontWeight: 800, color: C.slate, marginLeft: 8 }}>AÑO</span>
              {pill("int", "Intereses", !!queLiq.int, () => alternarConcepto("int"))}
              {pill("ces", "Cesantías", !!queLiq.ces, () => alternarConcepto("ces"))}
              <span style={{ fontSize: 10.5, fontWeight: 800, color: C.slate, marginLeft: 8 }}>VACACIONES</span>
              {pill("vac", "Pendientes", !!queLiq.vac, () => alternarConcepto("vac"))}
              {pill("todo", "Todo", false, () => poner(true), true)}
              {pill("nada", "Ninguno", false, () => poner(false), true)}
            </div>
            <div style={{ fontSize: 11, color: C.slate, marginTop: 8 }}>
              {activosConc.length ? activosConc.map((k) => ({
                p1: "Prima 1.er sem.: vence el 30 de junio.", p2: "Prima 2.º sem.: vence el 20 de diciembre.", int: `Intereses: a más tardar el 31 de enero de ${Number(anio) + 1}.`,
                ces: `Cesantías: se consignan al fondo antes del 14 de febrero de ${Number(anio) + 1}.`, vac: "Vacaciones: ganadas menos las ya tomadas según ATLAS.",
              }[k])).join(" · ") : "Marca al menos un concepto."}
            </div>
          </div>

          {corte < `${anio}-12-31` && (
            <div style={{ fontSize: 12, color: C.amber, background: C.amberBg, border: `1px solid ${C.amber}`, borderRadius: 8, padding: "7px 12px", marginBottom: 10, maxWidth: 900 }}>
              La fecha de corte ({fmtFechaISO(corte)}) es anterior al fin del año: los valores cuentan solo hasta esa fecha. Para el valor completo, pon el 31 de diciembre.
            </div>
          )}
          {sinIngreso.length > 0 && (
            <div style={{ fontSize: 12, color: C.red, background: C.redBg, border: `1px solid ${C.red}`, borderRadius: 8, padding: "7px 12px", marginBottom: 10, maxWidth: 900 }}>
              {sinIngreso.length} trabajador(es) sin fecha de ingreso no se calculan: {sinIngreso.slice(0, 6).map((t) => t.nombre).join(", ")}{sinIngreso.length > 6 ? "…" : ""}.
            </div>
          )}

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "12px 0" }}>
            {tile("Seleccionado para liquidar", totalSel, C.red, C.redBg, `${seleccionadas.length} ${seleccionadas.length === 1 ? "persona" : "personas"}`)}
            {tile("Total de la tabla (sin liquidar)", totalTabla, C.ink, C.white, `${filas.length} trabajador(es)`)}
            {tile(`Ya liquidado ${anio}`, totalLiquidado, C.green, C.greenBg)}
          </div>

          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
            <Btn variant="secondary" onClick={elegirTodos}>Elegir todos</Btn>
            <Btn variant="success" disabled={!seleccionadas.length || guardando || !activosConc.length} onClick={() => { setConPago(false); setConfirmando(true); }}>{seleccionadas.length ? `Liquidar ${seleccionadas.length} seleccionado${seleccionadas.length > 1 ? "s" : ""}` : "Liquidar seleccionados"}</Btn>
            <Btn variant="success" disabled={!seleccionadas.length || guardando || !activosConc.length || !onActualizarLiquidacion} onClick={() => { setConPago(true); setConfirmando(true); }}>💳 Liquidar y registrar pago</Btn>
            <Btn variant="secondary" disabled={!filas.length} onClick={descargarExcel}>📊 Descargar Excel</Btn>
            {mensaje.texto && <span style={{ fontSize: 12.5, fontWeight: 700, color: mensaje.ok ? C.green : C.red }}>{mensaje.texto}</span>}
          </div>

          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  <th style={{ padding: "9px 10px", width: 30 }} />
                  {th("Trabajador")}{th("Área")}{th("Ingreso")}
                  {activosConc.map((k) => <th key={k} style={{ padding: "9px 10px", color: "#fff", textAlign: "right", fontWeight: 700, fontSize: 10.5, whiteSpace: "nowrap" }}>{ETQ[k]}</th>)}
                  {hayVac && th("Vacaciones ganadas / tomadas")}
                  {th("Días no contados", true)}{th("Por liquidar", true)}{onActualizarLiquidacion && th("💳 Pagos")}
                </tr>
              </thead>
              <tbody>
                {filas.length === 0 && (
                  <tr><td colSpan={8 + activosConc.length} style={{ textAlign: "center", padding: 30, color: C.slate }}>No hay trabajadores activos con estos filtros.</td></tr>
                )}
                {filas.map((f, i) => {
                  const por = porLiquidarFila(f);
                  return (
                    <tr key={f.t.id} style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                      <td style={td}><input type="checkbox" aria-label={`Elegir a ${f.t.nombre}`} checked={!!sel[f.t.id] && por > 0} disabled={por <= 0} onChange={(e) => setSel((p) => ({ ...p, [f.t.id]: e.target.checked }))} /></td>
                      <td style={{ ...td, fontWeight: 700 }}>{f.t.nombre}</td>
                      <td style={td}>{f.t.area || "Sin asignar"}</td>
                      <td style={td}>{fmtFechaISO(f.t.fechaIngreso)}</td>
                      {activosConc.map((k) => {
                        const ya = liquidadas.has(f.claves[k]);
                        const v = valorCelda(f, k);
                        return (
                          <td key={k} style={{ ...td, textAlign: "right" }}>
                            {!v && !ya ? <span style={{ color: C.slate }}>—</span> : ya
                              ? (() => {
                                // (2026-12-30, a pedido de Fredy) «Liquidada» no significa pagada: cada celda dice si ya se pagó (lo pagado y lo que falta, según los pagos registrados).
                                const info = liquidadas.get(f.claves[k]);
                                const monto = Math.round(Number(info?.monto) || Number(v) || 0);
                                const pagado = info?.liq ? Math.min(monto, Math.round(pagadoDeConcepto(info.liq, k))) : 0;
                                const falta = Math.max(0, monto - pagado);
                                const estado = pagado >= monto && monto > 0 ? "pagada" : pagado > 0 ? "parcial" : "sin_pagar";
                                const col = estado === "pagada" ? C.green : C.amber;
                                const bg = estado === "pagada" ? C.greenBg : C.amberBg;
                                const txt = estado === "pagada" ? "✓ pagada" : estado === "parcial" ? "pago parcial" : "liquidada · sin pagar";
                                return (
                                  <span>
                                    <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 8, fontWeight: 700, fontSize: 12, background: bg, color: col, border: `1px solid ${col}` }}>{txt}</span>
                                    <div style={{ fontSize: 10.5, color: C.slate, fontWeight: 600 }}>
                                      {estado === "pagada" ? `pagado ${fmtMoney(pagado)}` : estado === "parcial" ? `pagado ${fmtMoney(pagado)} · falta ${fmtMoney(falta)}` : `${fmtMoney(monto)} por pagar`}
                                    </div>
                                  </span>
                                );
                              })()
                              : <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 8, fontWeight: 700, fontSize: 12, border: `1px solid ${C.border}`, background: C.white }}>{fmtMoney(v)}</span>}
                          </td>
                        );
                      })}
                      {hayVac && (
                        <td style={td}>
                          {dec1(f.vac.ganados)} gan. · {enlace(`${dec1(f.vac.tomados)} tomadas`, () => setDetalle({ f, cual: "vac" }))} · {dec1(f.vac.pendientes)} pend.
                          {f.vac.exceso && <span style={{ color: C.amber, fontWeight: 800 }}> ⚠ excede</span>}
                          <div style={{ fontSize: 10.5, color: C.slate, fontWeight: 600 }}>descuenta {fmtMoney(f.vac.valorTomado)} → paga {fmtMoney(valorCelda(f, "vac"))}</div>
                        </td>
                      )}
                      <td style={{ ...td, textAlign: "right" }}>{f.noContados ? enlace(`${dec1(f.noContados)} días`, () => setDetalle({ f, cual: "nc" })) : "0"}</td>
                      <td style={{ ...td, textAlign: "right", fontWeight: 800, color: por ? C.red : C.green }}>{por ? fmtMoney(por) : "✓ al día"}</td>
                      {onActualizarLiquidacion && (
                        <td style={td}>
                          <button type="button" disabled={guardando} onClick={() => abrirPagosFila(f)}
                            title={por > 0 ? "Liquida lo que falta (queda NO PAGADA) y abre Pagos y recibos" : "Abre Pagos y recibos de su liquidación"}
                            style={{ fontFamily: "inherit", fontWeight: 800, fontSize: 12, padding: "5px 10px", borderRadius: 8, cursor: guardando ? "default" : "pointer", background: C.white, color: C.blue, border: `1px solid ${C.border}`, whiteSpace: "nowrap" }}>
                            {por > 0 ? "💳 Pagos" : "💳 Pagos y recibos"}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 12, color: C.slate, marginTop: 10, maxWidth: 900 }}>
            «Días no contados» son los días que restan antigüedad (licencia no remunerada, suspensión de contrato y días sin justificar) y bajan prima, cesantías e intereses. Las vacaciones tomadas se descuentan de las ganadas.
          </div>
        </div>
      )}

      {pestana === "guardadas" && (
        <div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
            {tile("Total pagado", totalPagadoG, C.green, C.greenBg)}
            {tile("Total por pagar", totalPorPagarG, C.red, C.redBg)}
            {tile("Ya programado", totalProgramadoG, C.amber, C.amberBg)}
            {tile("Por pagar sin programar", totalSinProgramarG, C.ink, C.white)}
          </div>
          {onActualizarLiquidacion && guardadas.length > 0 && (
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", background: C.blueBg, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 12px", marginBottom: 10, fontSize: 12.5 }}>
              <label style={{ display: "inline-flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
                <input type="checkbox" checked={idsSelG.length > 0 && idsSelG.length === guardadas.filter((l) => resumenes.get(l.id).falta > 0).length} onChange={(e) => setSelG(e.target.checked ? Object.fromEntries(guardadas.filter((l) => resumenes.get(l.id).falta > 0).map((l) => [l.id, true])) : {})} aria-label="Elegir todas las que tienen algo por pagar" />
                Elegir todas las que tienen algo por pagar
              </label>
              <span style={{ color: C.slate }}>{idsSelG.length} seleccionada(s)</span>
              <Btn small disabled={!idsSelG.length} onClick={() => setProgramando(idsSelG)}>📅 Programar seleccionadas</Btn>
            </div>
          )}
          {guardadas.length === 0 ? (
            <div style={{ textAlign: "center", padding: 40, color: C.slate, fontSize: 13 }}>Aún no hay liquidaciones guardadas. Liquida a alguien en la pestaña 1.</div>
          ) : (
            <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead><tr style={{ background: C.ink }}>{th("")}{th("Trabajador")}{th("Área")}{th("Qué se liquidó")}{th("Total", true)}{th("Estado")}{th("Pago programado")}{th("Liquidada")}{th("")}</tr></thead>
                <tbody>
                  {guardadas.map((l, i) => (
                    <tr key={l.id} style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                      <td style={td}>{onActualizarLiquidacion && resumenes.get(l.id).falta > 0 ? <input type="checkbox" checked={!!selG[l.id]} onChange={(e) => setSelG((prev) => ({ ...prev, [l.id]: e.target.checked }))} aria-label={`Elegir a ${l.nombre}`} /> : null}</td>
                      <td style={{ ...td, fontWeight: 700 }}>{l.nombre}</td>
                      <td style={td}>{l.area}</td>
                      <td style={td}>{(l.items || []).map((x) => `${x.label} (${x.textoPeriodo})`).join(" · ")}</td>
                      <td style={{ ...td, textAlign: "right", fontWeight: 800 }}>{fmtMoney(l.total)}</td>
                      <td style={td}>
                        {(() => {
                          const rr = resumenes.get(l.id);
                          const conPagos = tienePagos(l);
                          const parcial = rr.pagado > 0 && !rr.pagada;
                          const etiqueta = rr.pagada ? "PAGADA" : parcial ? "PAGO PARCIAL" : "NO PAGADA";
                          const bg = rr.pagada ? C.greenBg : parcial ? C.amberBg : C.redBg;
                          const col = rr.pagada ? C.green : parcial ? C.amber : C.red;
                          const cambiar = () => onCambiarEstadoPago(l.id, l.estadoPago === "pagada" ? "no_pagada" : "pagada");
                          return (
                            <span
                              role={conPagos ? undefined : "button"} tabIndex={conPagos ? undefined : 0}
                              onClick={conPagos ? undefined : cambiar}
                              onKeyDown={conPagos ? undefined : (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cambiar(); } }}
                              title={conPagos ? "El estado se calcula con los pagos registrados" : "Clic para cambiar el estado"}
                              style={{ cursor: conPagos ? "default" : "pointer", padding: "2px 8px", borderRadius: 20, fontSize: 10.5, fontWeight: 800, background: bg, color: col }}
                            >{etiqueta}</span>
                          );
                        })()}
                        {resumenes.get(l.id).pagado > 0 && resumenes.get(l.id).falta > 0 && <div style={{ fontSize: 10.5, color: C.slate, marginTop: 2 }}>falta {fmtMoney(resumenes.get(l.id).falta)}</div>}
                      </td>
                      <td style={{ ...td, whiteSpace: "normal", minWidth: 150 }}>
                        {(() => {
                          const prog = (resumenes.get(l.id).falta > 0 && Array.isArray(l.programacion) ? l.programacion : []).filter((x) => x.f).slice().sort((a, b) => a.f.localeCompare(b.f));
                          return (
                            <span style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                              {prog.length ? prog.slice(0, 3).map((x) => <span key={x.id} style={{ fontSize: 11.5 }}>📅 {fechaCorta(x.f)} · {fmtMoney(x.m)} <span style={{ color: C.slate }}>({(l.items || []).find((i) => i.k === x.k)?.label || x.k})</span></span>) : <span style={{ fontSize: 11.5, color: C.slate }}>{resumenes.get(l.id).falta > 0 ? "Sin programar" : "—"}</span>}
                              {prog.length > 3 && <span style={{ fontSize: 11, color: C.slate }}>y {prog.length - 3} más…</span>}
                              {onActualizarLiquidacion && (
                                <span style={{ display: "flex", gap: 10 }}>
                                  {resumenes.get(l.id).falta > 0 && enlace("📅 Programar", () => setProgramando([l.id]))}
                                  {enlace(tienePagos(l) ? "💳 Pagos y recibos" : "💳 Pagos", () => setPagosId(l.id))}
                                </span>
                              )}
                            </span>
                          );
                        })()}
                      </td>
                      <td style={td}>{l.generadaEn ? new Date(l.generadaEn).toLocaleDateString("es-CO") : "—"}</td>
                      <td style={td}>
                        <span style={{ display: "flex", gap: 12 }}>
                          {enlace("🖨 Recibo", () => { if (!abrirRecibo(l)) setMensaje({ ok: false, texto: "El navegador bloqueó la ventana del recibo. Permite las ventanas emergentes e inténtalo de nuevo." }); })}
                          <span role="button" tabIndex={0} onClick={() => setBorrar(l)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setBorrar(l); } }} title="Borrar: lo liquidado vuelve a salir como pendiente" style={{ color: C.red, cursor: "pointer", fontWeight: 800 }}>🗑</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {mensaje.texto && !mensaje.ok && <div style={{ fontSize: 12.5, fontWeight: 700, color: C.red, marginTop: 10 }}>{mensaje.texto}</div>}
        </div>
      )}

      {detalle && detalle.cual === "vac" && (
        <Modal title={`Vacaciones — ${detalle.f.t.nombre}`} onClose={() => setDetalle(null)} width={520}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <tbody>
              <tr><td style={{ padding: "5px 0" }}>Días ganados (a la fecha de corte)</td><td style={{ textAlign: "right", fontWeight: 800 }}>{dec1(detalle.f.vac.ganados)}</td></tr>
              <tr><td style={{ padding: "5px 0" }}>Días tomados según ATLAS</td><td style={{ textAlign: "right", fontWeight: 800 }}>{dec1(detalle.f.vac.tomados)}</td></tr>
              <tr><td style={{ padding: "5px 0" }}>Pendientes</td><td style={{ textAlign: "right", fontWeight: 800 }}>{dec1(detalle.f.vac.pendientes)}</td></tr>
              <tr><td style={{ padding: "5px 0" }}>Valor de lo ya tomado (se descuenta)</td><td style={{ textAlign: "right" }}>− {fmtMoney(detalle.f.vac.valorTomado)}</td></tr>
              <tr><td style={{ padding: "5px 0", fontWeight: 800 }}>Vacaciones a pagar</td><td style={{ textAlign: "right", fontWeight: 800 }}>{fmtMoney(valorCelda(detalle.f, "vac"))}</td></tr>
            </tbody>
          </table>
          <div style={{ marginTop: 10, fontSize: 12.5 }}><strong>Fechas tomadas:</strong><br />{detalle.f.vac.fechas.length ? detalle.f.vac.fechas.map((x) => <div key={x}>{x}</div>) : "No ha tomado vacaciones registradas en ATLAS."}</div>
          {detalle.f.vac.exceso && <div style={{ marginTop: 10, fontSize: 12, color: C.amber, background: C.amberBg, border: `1px solid ${C.amber}`, borderRadius: 8, padding: "7px 12px" }}>Disfrutó más días de los que ganó: el adelanto no se descuenta (vacaciones queda en $0) pero se muestra.</div>}
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}><Btn variant="secondary" onClick={() => setDetalle(null)}>Cerrar</Btn></div>
        </Modal>
      )}
      {detalle && detalle.cual === "nc" && (
        <Modal title={`Días no contados — ${detalle.f.t.nombre}`} onClose={() => setDetalle(null)} width={520}>
          <div style={{ fontSize: 13 }}>{detalle.f.noContadosDetalle.length ? detalle.f.noContadosDetalle.map((x) => <div key={x}>{x}</div>) : "Sin detalle."}</div>
          <div style={{ marginTop: 10, fontSize: 12, color: C.slate }}>Estos días restan antigüedad y bajan prima, cesantías e intereses del año {anio}.</div>
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}><Btn variant="secondary" onClick={() => setDetalle(null)}>Cerrar</Btn></div>
        </Modal>
      )}
      {confirmando && (
        <Modal title="Liquidar prestaciones" onClose={() => !guardando && setConfirmando(false)} width={520}>
          <div style={{ fontSize: 14, marginBottom: 8 }}>Vas a liquidar a <strong>{seleccionadas.length}</strong> persona(s) por <strong>{fmtMoney(totalSel)}</strong>: {activosConc.map((k) => ETQ[k]).join(", ")}.</div>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 14 }}>Se guarda una liquidación por persona, sin retirar a nadie. Lo liquidado queda «✓ liquidada» y no se vuelve a cobrar. Podrás cambiarla a Pagada, imprimir el recibo o borrarla.</div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" disabled={guardando} onClick={() => setConfirmando(false)}>Cancelar</Btn>
            {!conPago && <Btn variant="secondary" disabled={guardando} onClick={() => liquidar(false)}>{guardando ? "Guardando…" : "Solo liquidar"}</Btn>}
            {(conPago || onActualizarLiquidacion) && <Btn variant="success" disabled={guardando || !onActualizarLiquidacion} onClick={() => liquidar(true)}>{guardando ? "Guardando…" : "Liquidar y registrar pago"}</Btn>}
          </div>
        </Modal>
      )}
      {programando && onActualizarLiquidacion && (
        <ProgramarPagoModal liquidaciones={guardadas.filter((l) => programando.includes(l.id))} onGuardar={guardarParches} onClose={() => setProgramando(null)} />
      )}
      {liqPagos && onActualizarLiquidacion && (
        <PagosLiquidacionModal l={liqPagos} todas={liquidaciones || []} puedeEditar usuario={currentUser?.name || currentUser?.username || ""} guardar={onActualizarLiquidacion} onClose={() => { const sig = colaPagos[0]; setColaPagos((c) => c.slice(1)); setPagosId(sig || null); }} />
      )}
      {borrar && (
        <Modal title="Borrar liquidación" onClose={() => setBorrar(null)} width={480}>
          <div style={{ fontSize: 14, marginBottom: 16 }}>¿Borrar la liquidación de <strong>{borrar.nombre}</strong> por {fmtMoney(borrar.total)}? Lo que incluía vuelve a salir como pendiente. No se puede deshacer.</div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setBorrar(null)}>Cancelar</Btn>
            <Btn variant="danger" onClick={async () => { const l = borrar; setBorrar(null); try { await onBorrarLiquidacion(l.id); } catch (err) { setMensaje({ ok: false, texto: `No se pudo borrar: ${err?.message || err}` }); } }}>Sí, borrar</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

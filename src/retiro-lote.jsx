import { useState, useEffect, useMemo, useRef } from "react";
import {
  C, Btn, Field, FInput, FSel, Modal, Tabla, today, uid, fmtMoney, fmtFechaISO, fmtFechaHora, empleadorRecibo, calcularLiquidacionRetiro,
  armarReciboLiquidacionRetiroHTML, AutorizacionModal, TIPOS_NOMINA_LIQUIDABLES, normalizarNombreParaComparar,
} from "./modulo-nomina";

// (2026-12-17, a pedido de Fredy) Retiro en lote: retirar a varios trabajadores de una vez, con carta de renuncia que el
// trabajador firma en pantalla (con el dedo o el mouse) y un solo archivo para imprimir con una hoja por persona.
// Reusa calcularLiquidacionRetiro, el recibo de retiro y la clave de gerencia (AutorizacionModal, acción «retiro»).
// (2026-12-21, a pedido de Fredy) Retiro en 2 pasos: RR.HH. decidió montar el retiro solo después de cerrada la liquidación.
// Paso 1 «Preparar el lote»: se calcula, se firma y se imprime, y se guarda como PENDIENTE (nomina_retiros_pendientes); la persona sigue activa.
// Paso 2 «Pendientes de montar»: con la clave de gerencia se guarda la liquidación y la carta y la persona queda inactiva.
const CAUSAS_RETIRO_LOTE = [
  { value: "renuncia", label: "Renuncia voluntaria (el trabajador firma su carta de renuncia)" },
  { value: "otra", label: "Otra causa (sin carta de renuncia)" },
];
function escHtmlRetiro(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function fechaLargaRetiro(iso) {
  if (!iso) return "";
  const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const [y, m, d] = iso.split("-");
  return `${Number(d)} de ${meses[Number(m) - 1]} de ${y}`;
}
// Hoja de la carta de renuncia (texto modelo: conviene que lo revise un abogado laboralista).
function armarCartaRenunciaBloqueHTML({ trabajador, fechaRetiro, ciudad, firma, firmadaEn }) {
  const emp = empleadorRecibo(trabajador);
  const nombre = escHtmlRetiro(trabajador?.nombre || "");
  const cedula = escHtmlRetiro(trabajador?.cedula || "______________");
  const lugar = ciudad ? `${escHtmlRetiro(ciudad)}, ` : "";
  const hoy = fechaLargaRetiro((firmadaEn || new Date().toISOString()).slice(0, 10));
  return `<div class="carta-retiro">
    <p class="cr-fecha">${lugar}${hoy}</p>
    <p>Señores<br/><strong>${escHtmlRetiro(emp.nombre)}</strong><br/>Recursos Humanos</p>
    <p><strong>Asunto: Renuncia voluntaria al cargo</strong></p>
    <p>Yo, <strong>${nombre}</strong>, identificado(a) con cédula de ciudadanía No. <strong>${cedula}</strong>, por medio de la presente manifiesto de manera libre, voluntaria y espontánea mi decisión de renunciar al cargo que vengo desempeñando en la empresa, con efectos a partir del <strong>${escHtmlRetiro(fechaLargaRetiro(fechaRetiro))}</strong>, fecha en la cual se dará por terminado mi contrato de trabajo.</p>
    <p>Solicito que se realice la liquidación final de mis prestaciones sociales y demás acreencias laborales que me correspondan, y que se me entregue la orden para el examen médico de egreso.</p>
    <p>Agradezco la oportunidad de trabajo y el tiempo compartido en la empresa.</p>
    <p>Atentamente,</p>
    <div class="cr-firma">
      ${firma ? `<img src="${firma}" alt="Firma" />` : '<div class="cr-espacio"></div>'}
      <div class="cr-linea">${nombre}<br/>C.C. ${cedula}${firma && firmadaEn ? `<br/><span class="cr-sello">Firmada en pantalla el ${escHtmlRetiro(fechaLargaRetiro(firmadaEn.slice(0, 10)))}</span>` : ""}</div>
    </div>
  </div>`;
}
// Archivo para imprimir: por cada persona, su carta de renuncia (si aplica) y su recibo de liquidación (si se pidió).
function abrirPaqueteRetiroLote(items, titulo = "Retiro en lote") {
  const hojas = [];
  let estilos = "";
  (items || []).forEach((it) => {
    if (it.conCarta) hojas.push(`<section class="hoja">${armarCartaRenunciaBloqueHTML(it)}</section>`);
    if (it.conLiquidacion && it.liquidacion) {
      const h = armarReciboLiquidacionRetiroHTML({ trabajador: it.trabajador, liquidacion: it.liquidacion }).html;
      if (!estilos) estilos = (h.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || "";
      const i = h.indexOf('<div class="page">');
      const j = h.lastIndexOf("</body>");
      if (i >= 0 && j > i) hojas.push(`<section class="hoja">${h.slice(i, j)}</section>`);
    }
  });
  if (!hojas.length) return false;
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"/><title>${escHtmlRetiro(titulo)}</title><style>${estilos}
@page{margin:14mm}
body{padding:16px!important}
.hoja{break-after:page;page-break-after:always;margin-bottom:24px}
.hoja:last-child{break-after:auto;page-break-after:auto}
.hoja .footer{display:none}
.carta-retiro{max-width:700px;margin:0 auto;background:#fff;padding:36px 44px;font-family:Georgia,'Times New Roman',serif;font-size:14.5px;line-height:1.7;color:#1A1A2E;border-radius:10px}
.carta-retiro p{margin:0 0 14px;text-align:justify}
.carta-retiro .cr-fecha{text-align:left}
.cr-firma{margin-top:26px;width:300px}
.cr-firma img{display:block;height:90px;max-width:300px;object-fit:contain}
.cr-espacio{height:80px}
.cr-linea{border-top:1px solid #1A1A2E;padding-top:6px;font-size:13px;line-height:1.45}
.cr-sello{font-size:11px;color:#5A5A7A}
@media print{body{padding:0!important;background:#fff!important}.carta-retiro{border-radius:0;padding:0}.hoja{margin-bottom:0}}
</style></head><body>${hojas.join("\n")}</body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8;" }));
  const w = window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 120000);
  return !!w;
}
// Cuadro para firmar con el dedo o el mouse. Devuelve la firma como imagen PNG (data URL).
function FirmaPad({ nombre, onGuardar, onClose }) {
  const lienzo = useRef(null);
  const dibujando = useRef(false);
  const [hayTrazo, setHayTrazo] = useState(false);
  useEffect(() => {
    const ctx = lienzo.current.getContext("2d");
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1A1A2E";
  }, []);
  function punto(e) {
    const r = lienzo.current.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (lienzo.current.width / r.width), y: (e.clientY - r.top) * (lienzo.current.height / r.height) };
  }
  function bajar(e) {
    e.preventDefault();
    if (lienzo.current.setPointerCapture) lienzo.current.setPointerCapture(e.pointerId);
    dibujando.current = true;
    const ctx = lienzo.current.getContext("2d");
    const p = punto(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }
  function mover(e) {
    if (!dibujando.current) return;
    e.preventDefault();
    const ctx = lienzo.current.getContext("2d");
    const p = punto(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setHayTrazo(true);
  }
  function subir() { dibujando.current = false; }
  function borrar() {
    lienzo.current.getContext("2d").clearRect(0, 0, lienzo.current.width, lienzo.current.height);
    setHayTrazo(false);
  }
  return (
    <Modal title={`✍️ Firma de ${nombre}`} onClose={onClose} width={560}>
      <div style={{ fontSize: 13, color: C.slate, marginBottom: 10 }}>
        Firma dentro del recuadro con el dedo o el mouse. Con esta firma queda la carta de renuncia firmada en pantalla.
      </div>
      <canvas
        ref={lienzo}
        width={600}
        height={220}
        onPointerDown={bajar}
        onPointerMove={mover}
        onPointerUp={subir}
        onPointerLeave={subir}
        style={{ width: "100%", height: "auto", aspectRatio: "600 / 220", border: `2px dashed ${C.seam}`, borderRadius: 10, background: C.white, touchAction: "none", cursor: "crosshair", display: "block" }}
      />
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 14 }}>
        <Btn variant="secondary" onClick={borrar}>Borrar</Btn>
        <Btn variant="secondary" onClick={onClose}>Cancelar</Btn>
        <Btn disabled={!hayTrazo} onClick={() => onGuardar(lienzo.current.toDataURL("image/png"))}>Guardar firma</Btn>
      </div>
    </Modal>
  );
}
export function RetiroLoteView({ trabajadores, ausencias, faltas, liquidacionesRetiro, areasNomina, turnos, cartasRetiro, retirosPendientes, onGuardarLiquidacionRetiro, onGuardarTrabajador, onGuardarCarta, onGuardarPendiente, currentUser }) {
  const [areaFiltro, setAreaFiltro] = useState("");
  const [empresaFiltro, setEmpresaFiltro] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [sel, setSel] = useState({});
  const [fechaComun, setFechaComun] = useState(today());
  const [fechasPropias, setFechasPropias] = useState({});
  const [causa, setCausa] = useState("renuncia");
  const [ciudad, setCiudad] = useState("");
  const [conLiquidacion, setConLiquidacion] = useState(true);
  const [calculos, setCalculos] = useState(null);
  const [firmas, setFirmas] = useState({});
  const [firmando, setFirmando] = useState(null);
  const [confirmando, setConfirmando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [ultimoLote, setUltimoLote] = useState(null);
  const [pestana, setPestana] = useState("preparar");
  const [selPend, setSelPend] = useState({});
  const [autorizandoMontar, setAutorizandoMontar] = useState(false);
  const [montando, setMontando] = useState(false);
  const [quitando, setQuitando] = useState("");
  const pendientes = useMemo(() => (retirosPendientes || []).filter((p) => p.estado === "pendiente").sort((a, b) => (a.registradoEn || "").localeCompare(b.registradoEn || "")), [retirosPendientes]);
  const idsPendientes = useMemo(() => new Set(pendientes.map((p) => p.trabajadorId)), [pendientes]);
  const pendSel = pendientes.filter((p) => selPend[p.id]);
  const personas = useMemo(() => {
    const q = normalizarNombreParaComparar(busqueda);
    return (trabajadores || [])
      .filter((t) => TIPOS_NOMINA_LIQUIDABLES.includes(t.tipoNomina) && t.activo !== false && !idsPendientes.has(t.id))
      .filter((t) => !areaFiltro || (t.area || "Sin asignar") === areaFiltro)
      .filter((t) => !empresaFiltro || String(t.empleador || "").trim().toUpperCase() === empresaFiltro)
      .filter((t) => !q || normalizarNombreParaComparar(t.nombre).includes(q))
      .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
  }, [trabajadores, areaFiltro, empresaFiltro, busqueda, idsPendientes]);
  const seleccionados = (trabajadores || []).filter((t) => sel[t.id]).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
  const fechaDe = (t) => fechasPropias[t.id] || fechaComun;
  const firmaVigente = (t) => (firmas[t.id] && firmas[t.id].fechaRetiro === fechaDe(t) ? firmas[t.id] : null);
  function tocarSeleccion(fn) { fn(); setCalculos(null); setMensaje(""); }
  function alternar(id) { tocarSeleccion(() => setSel((p) => ({ ...p, [id]: !p[id] }))); }
  function calcular() {
    const out = {};
    seleccionados.forEach((t) => {
      const f = fechaDe(t);
      if (!t.fechaIngreso) { out[t.id] = { error: "Su ficha no tiene fecha de ingreso." }; return; }
      if (!f) { out[t.id] = { error: "Falta la fecha de retiro." }; return; }
      if (f < t.fechaIngreso) { out[t.id] = { error: "La fecha de retiro es anterior a su ingreso." }; return; }
      const previas = (liquidacionesRetiro || []).filter((l) => l.trabajadorId === t.id);
      const r = calcularLiquidacionRetiro(t, f, ausencias, faltas, areasNomina, turnos, previas);
      const conflicto = previas.find((l) => l.fechaIngreso <= r.fechaCorte && r.fechaIngreso <= l.fechaCorte);
      out[t.id] = conflicto ? { error: `Ya tiene una liquidación entre ${fmtFechaISO(conflicto.fechaIngreso)} y ${fmtFechaISO(conflicto.fechaCorte)}. Bórrala desde el Historial si es un error.` } : { resultado: r };
    });
    setCalculos(out);
    setMensaje("");
  }
  const conError = calculos ? seleccionados.filter((t) => calculos[t.id]?.error) : [];
  const sinFirma = causa === "renuncia" ? seleccionados.filter((t) => !firmaVigente(t)) : [];
  const totalLote = calculos ? seleccionados.reduce((s, t) => s + (Number(calculos[t.id]?.resultado?.totalAPagar) || 0), 0) : 0;
  const listoParaConfirmar = !!calculos && seleccionados.length > 0 && !conError.length && !sinFirma.length;
  function itemsPaquete(lista) {
    return lista.map((t) => {
      const fi = firmaVigente(t);
      return { trabajador: t, liquidacion: calculos?.[t.id]?.resultado ? { ...calculos[t.id].resultado, nombre: t.nombre, area: t.area || "Sin asignar", tipoNomina: t.tipoNomina } : null, fechaRetiro: fechaDe(t), ciudad, firma: fi?.firma || "", firmadaEn: fi?.firmadaEn || "", conCarta: causa === "renuncia", conLiquidacion: conLiquidacion && !!calculos?.[t.id]?.resultado };
    });
  }
  function imprimir() {
    const ok = abrirPaqueteRetiroLote(itemsPaquete(seleccionados), "Retiro en lote");
    if (!ok) setMensaje("El navegador bloqueó la ventana. Permite las ventanas emergentes de ATLAS e inténtalo de nuevo.");
  }
  // Paso 1: guarda el lote como pendiente. Nadie queda retirado todavía.
  async function guardarLote() {
    setConfirmando(true);
    setMensaje("");
    try {
      const quien = currentUser?.name || currentUser?.username || "";
      const ahora = new Date().toISOString();
      const loteId = uid();
      const items = itemsPaquete(seleccionados);
      let n = 0;
      for (const t of seleccionados) {
        const fi = firmaVigente(t);
        await onGuardarPendiente({
          id: uid(), loteId, estado: "pendiente", trabajadorId: t.id, nombre: t.nombre, cedula: t.cedula || "", tipoNomina: t.tipoNomina,
          area: t.area || "Sin asignar", empleador: t.empleador || "", fechaRetiro: fechaDe(t), causa, ciudad,
          firma: causa === "renuncia" && fi ? fi.firma : "", firmadaEn: causa === "renuncia" && fi ? fi.firmadaEn : "",
          liquidacion: calculos[t.id].resultado, registradoPor: quien, registradoEn: ahora,
        });
        n++;
      }
      setUltimoLote({ n, items });
      setSel({}); setCalculos(null); setFirmas({}); setFechasPropias({});
      setMensaje(`Listo: ${n} trabajador(es) quedaron guardados como pendientes de montar. Siguen activos hasta que montes el retiro, cuando esté cerrada su liquidación (pestaña «Pendientes de montar»).`);
    } catch (err) {
      setMensaje(`No se pudo guardar el lote: ${err?.message || err}. Revisa «Pendientes de montar»: puede haber quedado alguno guardado.`);
    } finally {
      setConfirmando(false);
    }
  }
  // Paso 2: monta el retiro de los pendientes marcados (liquidación cerrada). Pide la clave de gerencia una sola vez.
  async function montarRetiros() {
    setMontando(true);
    setMensaje("");
    try {
      const quien = currentUser?.name || currentUser?.username || "";
      const ahora = new Date().toISOString();
      let n = 0;
      const omitidos = [];
      for (const p of pendSel) {
        const t = (trabajadores || []).find((x) => x.id === p.trabajadorId);
        if (!t) { omitidos.push(`${p.nombre} (ya no está en la lista de trabajadores)`); continue; }
        if (t.activo === false) { omitidos.push(`${p.nombre} (ya figura como retirado)`); continue; }
        const liqId = uid();
        await onGuardarLiquidacionRetiro({
          id: liqId, trabajadorId: p.trabajadorId, nombre: p.nombre, tipoNomina: p.tipoNomina, area: p.area || "Sin asignar", empleador: p.empleador || "",
          ...p.liquidacion, estadoPago: "no_pagada", generadaEn: ahora, origen: "retiro_lote", loteRetiroId: p.loteId,
        });
        if (p.causa === "renuncia") {
          await onGuardarCarta({ id: uid(), loteId: p.loteId, tipo: "renuncia", trabajadorId: p.trabajadorId, nombre: p.nombre, cedula: p.cedula || "", empleador: p.empleador || "", fechaRetiro: p.fechaRetiro, ciudad: p.ciudad || "", firma: p.firma, firmadaEn: p.firmadaEn, liquidacionId: liqId, registradoPor: p.registradoPor || quien, registradoEn: ahora });
        }
        await onGuardarTrabajador({ ...t, fechaRetiro: p.fechaRetiro, activo: false, causaRetiro: p.causa === "renuncia" ? "Renuncia voluntaria" : "Otra" });
        await onGuardarPendiente({ ...p, estado: "montado", montadoEn: ahora, montadoPor: quien, liquidacionId: liqId });
        n++;
      }
      setSelPend({});
      setMensaje(`${n ? "Listo: " : ""}${n} retiro(s) montados: quedaron inactivos con su liquidación guardada${n ? " (la encuentras en el Historial de Liquidación de Trabajador)" : ""}.${omitidos.length ? ` No se montaron: ${omitidos.join("; ")}.` : ""}`);
      if (!n) setMensaje(`No se montó ningún retiro.${omitidos.length ? ` ${omitidos.join("; ")}.` : ""}`);
    } catch (err) {
      setMensaje(`No se pudo terminar el montaje: ${err?.message || err}. Revisa el Historial: puede haber quedado alguno ya guardado.`);
    } finally {
      setMontando(false);
    }
  }
  async function quitarPendiente(p) {
    try { await onGuardarPendiente({ ...p, estado: "cancelado", canceladoEn: new Date().toISOString(), canceladoPor: currentUser?.name || currentUser?.username || "" }); setSelPend((x) => ({ ...x, [p.id]: false })); }
    catch (err) { setMensaje(`No se pudo quitar: ${err?.message || err}`); }
    setQuitando("");
  }
  function itemPaquetePendiente(p) {
    const t = (trabajadores || []).find((x) => x.id === p.trabajadorId) || { nombre: p.nombre, cedula: p.cedula, empleador: p.empleador };
    return { trabajador: t, liquidacion: p.liquidacion ? { ...p.liquidacion, nombre: p.nombre, area: p.area || "Sin asignar", tipoNomina: p.tipoNomina } : null, fechaRetiro: p.fechaRetiro, ciudad: p.ciudad || "", firma: p.firma || "", firmadaEn: p.firmadaEn || "", conCarta: p.causa === "renuncia", conLiquidacion: !!p.liquidacion };
  }
  const empresasOpc = [{ value: "", label: "Todas" }, { value: "YANKO", label: "Yanko" }, { value: "INDUTEX", label: "Indutex" }];
  const cartasOrdenadas = [...(cartasRetiro || [])].sort((a, b) => (b.registradoEn || "").localeCompare(a.registradoEn || ""));
  return (
    <div>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 12, maxWidth: 820 }}>
        Retira a varios trabajadores de una sola vez: eliges a las personas, una fecha de retiro y la causa; ves la liquidación de cada una; cada trabajador firma su carta de renuncia en pantalla; y al final sale un solo archivo para imprimir con una hoja por persona. Los cálculos son los mismos de «Liquidación de Trabajador».
      </div>
      <div style={{ fontSize: 11.5, color: C.amber, background: C.amberBg, border: `1px solid ${C.amber}`, borderRadius: 8, padding: "8px 12px", marginBottom: 16, maxWidth: 820 }}>
        ⚠️ La carta es un modelo. La renuncia solo es válida si el trabajador la decide libremente: pídele a tu abogado laboralista que revise el texto y la causa de cada retiro (no soy abogado).
      </div>
      {mensaje && <div style={{ fontSize: 13, fontWeight: 600, color: mensaje.startsWith("Listo") ? C.green : C.red, background: mensaje.startsWith("Listo") ? C.greenBg : C.redBg, border: `1px solid ${mensaje.startsWith("Listo") ? C.green : C.red}`, borderRadius: 8, padding: "10px 14px", marginBottom: 14, maxWidth: 820 }}>{mensaje}</div>}
      {ultimoLote && (
        <div style={{ marginBottom: 16 }}>
          <Btn variant="ghost" onClick={() => abrirPaqueteRetiroLote(ultimoLote.items, "Retiro en lote")}>🖨 Imprimir el paquete del último lote ({ultimoLote.n})</Btn>
        </div>
      )}
      <div role="tablist" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {[["preparar", "1. Preparar el lote"], ["pendientes", `2. Pendientes de montar${pendientes.length ? ` (${pendientes.length})` : ""}`]].map(([k, t]) => (
          <button key={k} role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)} style={{ fontFamily: "inherit", fontWeight: 800, fontSize: 13, padding: "8px 14px", borderRadius: 10, cursor: "pointer", background: C.white, color: C.ink, border: `1.5px solid ${pestana === k ? C.ink : C.border}` }}>{t}</button>
        ))}
      </div>
      {pestana === "preparar" && (<>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
        <Field label="Área"><FSel value={areaFiltro} onChange={setAreaFiltro} options={(areasNomina || []).map((a) => a.nombre)} placeholder="Todas las áreas" /></Field>
        <Field label="Empresa"><FSel value={empresaFiltro} onChange={setEmpresaFiltro} options={empresasOpc.slice(1)} placeholder="Todas" /></Field>
        <Field label="Buscar"><FInput icon="🔍" value={busqueda} onChange={setBusqueda} placeholder="Nombre…" /></Field>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8, fontSize: 12.5, color: C.slate }}>
        <span>{personas.length} trabajador(es) activos · <strong style={{ color: C.ink }}>{seleccionados.length} elegido(s)</strong></span>
        <span onClick={() => tocarSeleccion(() => setSel((p) => { const o = { ...p }; personas.forEach((t) => { o[t.id] = true; }); return o; }))} style={{ cursor: "pointer", color: C.blue, fontWeight: 700 }}>Elegir todos los de la lista</span>
        <span onClick={() => tocarSeleccion(() => setSel({}))} style={{ cursor: "pointer", color: C.red, fontWeight: 700 }}>Quitar elección</span>
      </div>
      <div style={{ maxHeight: 260, overflowY: "auto", border: `1px solid ${C.border}`, borderRadius: 10, background: C.white, marginBottom: 16, maxWidth: 820 }}>
        {personas.length === 0 && <div style={{ padding: 14, fontSize: 13, color: C.slate }}>No hay trabajadores activos con ese filtro.</div>}
        {personas.map((t) => (
          <label key={t.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "7px 12px", borderBottom: `1px solid ${C.border}`, fontSize: 13, cursor: "pointer", background: sel[t.id] ? C.blueBg : "transparent" }}>
            <input type="checkbox" checked={!!sel[t.id]} onChange={() => alternar(t.id)} />
            <span style={{ flex: 1, fontWeight: 600, color: C.ink }}>{t.nombre}</span>
            <span style={{ color: C.slate, fontSize: 12 }}>{t.area || "Sin asignar"} · {t.tipoNomina}{t.empleador ? ` · ${t.empleador}` : ""}</span>
          </label>
        ))}
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
        <Field label="Fecha de retiro (para todos)"><FInput type="date" value={fechaComun} onChange={(v) => tocarSeleccion(() => { setFechaComun(v); setFechasPropias({}); })} /></Field>
        <Field label="Causa"><FSel value={causa} onChange={(v) => tocarSeleccion(() => setCausa(v))} options={CAUSAS_RETIRO_LOTE} placeholder="Causa" /></Field>
        {causa === "renuncia" && <Field label="Ciudad de la carta (opcional)"><FInput value={ciudad} onChange={setCiudad} placeholder="Ej: Cali" /></Field>}
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: C.ink, marginBottom: 14 }}>
        <input type="checkbox" checked={conLiquidacion} onChange={(e) => setConLiquidacion(e.target.checked)} /> Incluir el recibo de liquidación de cada persona en el archivo para imprimir
      </label>
      <div style={{ marginBottom: 18 }}>
        <Btn disabled={!seleccionados.length} onClick={calcular}>Calcular liquidaciones de {seleccionados.length || "…"}</Btn>
      </div>
      {calculos && seleccionados.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <Tabla
            vacio="Sin trabajadores."
            columnas={[
              { key: "nombre", label: "Trabajador" },
              { key: "ingreso", label: "Ingreso", render: (t) => (t.fechaIngreso ? fmtFechaISO(t.fechaIngreso) : "—") },
              { key: "retiro", label: "Retiro", render: (t) => (
                <input type="date" value={fechaDe(t)} onChange={(e) => { const v = e.target.value; setFechasPropias((p) => ({ ...p, [t.id]: v })); setCalculos(null); }} style={{ padding: "4px 6px", border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12.5 }} />
              ) },
              { key: "total", label: "Total a pagar", align: "right", render: (t) => {
                const c = calculos[t.id];
                if (c?.error) return <span style={{ color: C.red, fontWeight: 600, fontSize: 12 }}>⚠️ {c.error}</span>;
                const r = c?.resultado;
                return <span><strong>{fmtMoney(r?.totalAPagar)}</strong>{(r?.valorVacacionesExceso || 0) > 0 ? <span style={{ color: C.red, fontSize: 11 }}> · vacaciones adelantadas</span> : null}</span>;
              } },
              ...(causa === "renuncia" ? [{ key: "firma", label: "Carta de renuncia", render: (t) => {
                const fi = firmaVigente(t);
                const vencida = firmas[t.id] && !fi;
                return (
                  <span onClick={() => setFirmando(t)} style={{ cursor: "pointer", fontWeight: 700, color: fi ? C.green : C.blue }}>
                    {fi ? "✓ Firmada (cambiar)" : vencida ? "✍ Volver a firmar (cambió la fecha)" : "✍ Firmar"}
                  </span>
                );
              } }] : []),
            ]}
            filas={seleccionados}
          />
          <div style={{ marginTop: 10, fontSize: 13, color: C.ink }}>Total de las liquidaciones: <strong>{fmtMoney(totalLote)}</strong></div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
            <Btn variant="secondary" onClick={imprimir}>🖨 Ver / imprimir el paquete</Btn>
            <Btn disabled={!listoParaConfirmar || confirmando} variant="success" onClick={guardarLote}>{confirmando ? "Guardando…" : `Guardar lote para liquidar (${seleccionados.length})`}</Btn>
          </div>
          <div style={{ marginTop: 10, fontSize: 12, color: C.slate, maxWidth: 820 }}>Al guardar, nadie queda retirado todavía: siguen activos hasta que montes el retiro en «Pendientes de montar».</div>
          {conError.length > 0 && <div style={{ marginTop: 10, fontSize: 12.5, color: C.red, fontWeight: 600 }}>Corrige o quita a: {conError.map((t) => t.nombre).join(", ")}.</div>}
          {!conError.length && sinFirma.length > 0 && <div style={{ marginTop: 10, fontSize: 12.5, color: C.amber, fontWeight: 600 }}>Falta la firma de la carta de: {sinFirma.map((t) => t.nombre).join(", ")}.</div>}
        </div>
      )}
      </>)}
      {pestana === "pendientes" && (
        <div style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 10, maxWidth: 820 }}>
            Personas con su lote ya preparado que siguen activas. Marca a las que ya tienen la liquidación cerrada y móntales el retiro: quedan inactivas con su fecha de retiro, su liquidación guardada y su carta firmada. Mientras estén pendientes siguen apareciendo como activas en Nómina.
          </div>
          {pendientes.length > 0 && (
            <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8, fontSize: 12.5, color: C.slate }}>
              <span><strong style={{ color: C.ink }}>{pendSel.length}</strong> marcado(s) de {pendientes.length}</span>
              <span onClick={() => setSelPend(Object.fromEntries(pendientes.map((p) => [p.id, true])))} style={{ cursor: "pointer", color: C.blue, fontWeight: 700 }}>Marcar todos</span>
              <span onClick={() => setSelPend({})} style={{ cursor: "pointer", color: C.red, fontWeight: 700 }}>Quitar marcas</span>
            </div>
          )}
          <Tabla
            vacio="No hay retiros pendientes. Prepara un lote en la pestaña 1."
            columnas={[
              { key: "m", label: "", render: (p) => <input type="checkbox" aria-label={`Marcar a ${p.nombre}`} checked={!!selPend[p.id]} onChange={() => setSelPend((x) => ({ ...x, [p.id]: !x[p.id] }))} /> },
              { key: "nombre", label: "Trabajador" },
              { key: "lote", label: "Lote", render: (p) => fmtFechaISO((p.registradoEn || "").slice(0, 10)) },
              { key: "retiro", label: "Fecha de retiro", render: (p) => fmtFechaISO(p.fechaRetiro) },
              { key: "total", label: "Liquidación", align: "right", render: (p) => fmtMoney(p.liquidacion?.totalAPagar) },
              { key: "carta", label: "Carta", render: (p) => (p.causa === "renuncia" ? (p.firma ? "✓ Firmada" : "Sin firma") : "No aplica") },
              { key: "acc", label: "", align: "right", render: (p) => (
                quitando === p.id
                  ? <span style={{ fontSize: 12 }}>¿Quitar del lote? <span onClick={() => quitarPendiente(p)} style={{ cursor: "pointer", color: C.red, fontWeight: 800 }}>Sí</span> · <span onClick={() => setQuitando("")} style={{ cursor: "pointer", color: C.slate, fontWeight: 800 }}>No</span></span>
                  : <span style={{ whiteSpace: "nowrap" }}>
                    <span onClick={() => abrirPaqueteRetiroLote([itemPaquetePendiente(p)], `Retiro — ${p.nombre}`)} style={{ cursor: "pointer", color: C.blue, fontWeight: 700 }}>Ver / imprimir</span>
                    {" · "}
                    <span onClick={() => setQuitando(p.id)} style={{ cursor: "pointer", color: C.red, fontWeight: 700 }}>Quitar</span>
                  </span>
              ) },
            ]}
            filas={pendientes}
          />
          {pendientes.length > 0 && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
              <Btn disabled={!pendSel.length || montando} variant="success" onClick={() => setAutorizandoMontar(true)}>{montando ? "Montando…" : `Montar el retiro de ${pendSel.length}`}</Btn>
            </div>
          )}
        </div>
      )}
      {firmando && (
        <FirmaPad
          nombre={firmando.nombre}
          onClose={() => setFirmando(null)}
          onGuardar={(png) => { const t = firmando; setFirmas((p) => ({ ...p, [t.id]: { firma: png, firmadaEn: new Date().toISOString(), fechaRetiro: fechaDe(t) } })); setFirmando(null); }}
        />
      )}
      {autorizandoMontar && (
        <AutorizacionModal
          accion="retiro"
          nombreLibre={`Montar retiro: ${pendSel.length} persona(s)`}
          nombre={`Montar retiro: ${pendSel.length} persona(s)`}
          detalle={`${pendSel.map((p) => p.nombre).join(", ")}. Al confirmar quedan inactivas con su liquidación guardada.`}
          onOk={async () => { await montarRetiros(); }}
          onClose={() => setAutorizandoMontar(false)}
        />
      )}
      {cartasOrdenadas.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 8 }}>Cartas de renuncia firmadas</div>
          <Tabla
            vacio="Sin cartas."
            columnas={[
              { key: "nombre", label: "Trabajador" },
              { key: "fechaRetiro", label: "Retiro", render: (c) => fmtFechaISO(c.fechaRetiro) },
              { key: "firmadaEn", label: "Firmada", render: (c) => fmtFechaHora(c.firmadaEn) },
              { key: "registradoPor", label: "Registró", render: (c) => c.registradoPor || "—" },
              { key: "acc", label: "", align: "right", render: (c) => (
                <span onClick={() => abrirPaqueteRetiroLote([{ trabajador: (trabajadores || []).find((t) => t.id === c.trabajadorId) || { nombre: c.nombre, cedula: c.cedula, empleador: c.empleador }, fechaRetiro: c.fechaRetiro, ciudad: c.ciudad, firma: c.firma, firmadaEn: c.firmadaEn, conCarta: true, conLiquidacion: false }], `Carta de renuncia — ${c.nombre}`)} style={{ cursor: "pointer", color: C.blue, fontWeight: 700 }}>Ver / imprimir</span>
              ) },
            ]}
            filas={cartasOrdenadas}
          />
        </div>
      )}
    </div>
  );
}

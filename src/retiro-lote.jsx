import { useState, useMemo } from "react";
import {
  C, Btn, Field, FInput, FSel, Modal, Tabla, today, uid, fmtMoney, fmtFechaISO, fmtFechaHora, empleadorRecibo, calcularLiquidacionRetiro,
  armarReciboLiquidacionRetiroHTML, AutorizacionModal, TIPOS_NOMINA_LIQUIDABLES, normalizarNombreParaComparar,
} from "./modulo-nomina";
import { estadoPagoAlSubir } from "./liquidacion-estado-pago";

// (2026-12-17, a pedido de Fredy) Retiro en lote: retirar a varios trabajadores de una vez, con carta de renuncia que el
// trabajador firma en pantalla (con el dedo o el mouse) y un solo archivo para imprimir con una hoja por persona.
// Reusa calcularLiquidacionRetiro, el recibo de retiro y la clave de gerencia (AutorizacionModal, acción «retiro»).
// (2026-12-21, a pedido de Fredy) «Solo retirar»: con un lote grande (ej. 49 personas) NO se calculan liquidaciones ni se piden firmas.
// Pestaña 1: se elige gente, fecha y causa y, con la clave de gerencia, quedan inactivas (activo:false + fechaRetiro + causaRetiro) y se
// anota un registro en nomina_retiros_lote. Pestaña 2: por cada retirado se sube después el documento de su liquidación
// (foto o PDF) con fecha, total a pagar y nota. La carta de renuncia firmada ya no va en este flujo (las guardadas se siguen viendo).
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
// (2026-12-21) Cuadro para subir (o cambiar) la liquidación de un retirado. Se usa en la pestaña 2 de Retiro en lote y en el Historial de liquidaciones.
// La primera vez crea la liquidación normal en el historial («No pagada» o, si se elige, «Pagada» con su fecha de pago; con su total) y la deja ligada al registro; después solo cambia total, archivo,
// fecha y nota (sin tocar el estado de pago).
export function SubirLiquidacionModal({ registro, trabajadores, currentUser, onSubirArchivo, onGuardarRetiroLote, onGuardarLiquidacionRetiro, onClose, onGuardado }) {
  const r = registro;
  const [form, setForm] = useState({ fecha: r.liquidacion?.fecha || today(), total: r.liquidacion?.total != null ? String(r.liquidacion.total) : "", nota: r.liquidacion?.nota || "", archivo: null });
  // (2026-12-24, a pedido de Fredy) Solo al subir por primera vez: dejar la liquidación ya como Pagada (con fecha de pago). Si ya estaba subida, el estado se cambia con el clic del Historial.
  const esNueva = !r.liquidacion?.liquidacionId;
  const [pagada, setPagada] = useState(false);
  const [fechaPago, setFechaPago] = useState(today());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  async function guardar() {
    const total = Number(String(form.total).replace(/[^0-9.]/g, ""));
    if (!form.archivo && !r.liquidacion?.archivoUrl) { setError("Elige la foto o el PDF de la liquidación."); return; }
    if (form.archivo && form.archivo.size > 10 * 1024 * 1024) { setError("El archivo pesa más de 10 MB. Sube una foto o PDF más liviano."); return; }
    if (!form.fecha) { setError("Indica la fecha de la liquidación."); return; }
    if (form.total === "" || !Number.isFinite(total) || total < 0) { setError("Escribe el total a pagar (solo números)."); return; }
    const pago = esNueva ? estadoPagoAlSubir({ pagada, fechaPago }) : null;
    if (pago?.error) { setError(pago.error); return; }
    setGuardando(true);
    setError("");
    try {
      let archivoUrl = r.liquidacion?.archivoUrl || "";
      let archivoNombre = r.liquidacion?.archivoNombre || "";
      if (form.archivo) {
        const sub = await onSubirArchivo(form.archivo);
        archivoUrl = sub.url;
        archivoNombre = sub.nombre;
      }
      const quien = currentUser?.name || currentUser?.username || "";
      const ahora = new Date().toISOString();
      const t = (trabajadores || []).find((x) => x.id === r.trabajadorId) || {};
      const liqId = r.liquidacion?.liquidacionId || uid();
      const datos = { totalAPagar: total, archivoUrl, archivoNombre, fechaLiquidacion: form.fecha, notaLiquidacion: form.nota.trim() };
      if (r.liquidacion?.liquidacionId) {
        await onGuardarLiquidacionRetiro({ id: liqId, ...datos });
      } else {
        await onGuardarLiquidacionRetiro({
          id: liqId, trabajadorId: r.trabajadorId, nombre: r.nombre, tipoNomina: r.tipoNomina || t.tipoNomina || "", area: r.area || "Sin asignar", empleador: r.empleador || "",
          fechaIngreso: t.fechaIngreso || "", fechaCorte: r.fechaRetiro, ...datos, estadoPago: pago.estadoPago, pagadaEn: pago.pagadaEn, generadaEn: ahora, origen: "retiro_lote", loteRetiroId: r.loteId || "", liquidacionSubida: true,
        });
      }
      await onGuardarRetiroLote({ ...r, liquidacion: { liquidacionId: liqId, archivoUrl, archivoNombre, fecha: form.fecha, total, nota: form.nota.trim(), subidaPor: quien, subidaEn: ahora } });
      if (onGuardado) onGuardado(r);
    } catch (err) {
      setError(`No se pudo guardar: ${err?.message || err}. Revisa tu conexión e inténtalo de nuevo.`);
    } finally {
      setGuardando(false);
    }
  }
  return (
    <Modal title={`${r.liquidacion ? "Liquidación" : "Subir liquidación"} — ${r.nombre}`} onClose={() => !guardando && onClose()} width={520}>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 10 }}>Retiro: {fmtFechaISO(r.fechaRetiro)} · {r.causa === "renuncia" ? "Renuncia voluntaria" : "Otra"}</div>
      {r.liquidacion?.archivoUrl && (
        <div style={{ fontSize: 13, marginBottom: 10 }}>
          Archivo guardado: <a href={r.liquidacion.archivoUrl} target="_blank" rel="noreferrer" style={{ color: C.blue, fontWeight: 700 }}>{r.liquidacion.archivoNombre || "ver archivo"}</a>
          <span style={{ color: C.slate }}> (si eliges otro, lo reemplaza)</span>
        </div>
      )}
      <div style={{ display: "grid", gap: 10, marginBottom: 12 }}>
        <Field label="Foto o PDF de la liquidación">
          <input type="file" accept="image/*,application/pdf" aria-label="Archivo de la liquidación" onChange={(e) => setForm((f) => ({ ...f, archivo: e.target.files?.[0] || null }))} />
        </Field>
        <Field label="Fecha de la liquidación"><FInput type="date" value={form.fecha} onChange={(v) => setForm((f) => ({ ...f, fecha: v }))} /></Field>
        {r.liquidacion?.origen === "atlas"
          ? <Field label="Total a pagar (calculado por ATLAS)"><div style={{ padding: "10px 12px", border: `1.5px solid ${C.border}`, borderRadius: 10, background: C.canvas, fontWeight: 800 }}>{fmtMoney(r.liquidacion.total)}</div></Field>
          : <Field label="Total a pagar"><FInput value={form.total} onChange={(v) => setForm((f) => ({ ...f, total: v }))} placeholder="Ej: 4552829" /></Field>}
        {esNueva && (
          <div style={{ display: "grid", gap: 10 }}>
            <Field label="Estado de pago">
              <div style={{ display: "flex", border: `1.5px solid ${C.border}`, borderRadius: 10, overflow: "hidden" }}>
                {[[false, "No pagada", C.red, C.redBg], [true, "✓ Pagada", C.green, C.greenBg]].map(([val, txt, col, bg]) => (
                  <button key={txt} type="button" onClick={() => setPagada(val)} aria-pressed={pagada === val}
                    style={{ flex: 1, padding: "10px", border: "none", fontWeight: 800, fontSize: 13, fontFamily: "inherit", cursor: "pointer", background: pagada === val ? bg : C.white, color: pagada === val ? col : C.slate }}>{txt}</button>
                ))}
              </div>
            </Field>
            {pagada && <Field label="Fecha de pago"><FInput type="date" value={fechaPago} onChange={setFechaPago} /></Field>}
          </div>
        )}
        <Field label="Nota (opcional)"><FInput value={form.nota} onChange={(v) => setForm((f) => ({ ...f, nota: v }))} placeholder="Ej: pagada por transferencia el 22/12" /></Field>
      </div>
      {error && <div style={{ fontSize: 12.5, color: C.red, fontWeight: 600, marginBottom: 10 }}>{error}</div>}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="secondary" disabled={guardando} onClick={onClose}>Cancelar</Btn>
        <Btn variant="success" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar liquidación"}</Btn>
      </div>
    </Modal>
  );
}
export function RetiroLoteView({ trabajadores, retirosLote, cartasRetiro, onGuardarRetiroLote, onGuardarLiquidacionRetiro, onGuardarTrabajador, onSubirArchivo, currentUser, onLiquidarAuto }) {
  const [pestana, setPestana] = useState("retirar");
  const [areaFiltro, setAreaFiltro] = useState("");
  const [empresaFiltro, setEmpresaFiltro] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [sel, setSel] = useState({});
  const [fecha, setFecha] = useState(today());
  const [causa, setCausa] = useState("renuncia");
  const [autorizando, setAutorizando] = useState(false);
  const [retirando, setRetirando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("faltan");
  const [subiendo, setSubiendo] = useState(null);
  const anioActual = String(today()).slice(0, 4);
  const [anio, setAnio] = useState(anioActual);
  const [tipoFiltro, setTipoFiltro] = useState("");
  const nombreCausa = (c) => (c === "renuncia" ? "Renuncia voluntaria" : "Otra");
  const personas = useMemo(() => {
    const q = normalizarNombreParaComparar(busqueda);
    return (trabajadores || [])
      .filter((t) => TIPOS_NOMINA_LIQUIDABLES.includes(t.tipoNomina) && t.activo !== false)
      .filter((t) => !t.fechaIngreso || t.fechaIngreso <= `${anio}-12-31`)
      .filter((t) => !tipoFiltro || t.tipoNomina === tipoFiltro)
      .filter((t) => !areaFiltro || (t.area || "Sin asignar") === areaFiltro)
      .filter((t) => !empresaFiltro || String(t.empleador || "").trim().toUpperCase() === empresaFiltro)
      .filter((t) => !q || normalizarNombreParaComparar(t.nombre).includes(q))
      .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
  }, [trabajadores, areaFiltro, empresaFiltro, busqueda, anio, tipoFiltro]);
  const areasDisponibles = useMemo(() => [...new Set((trabajadores || []).filter((t) => TIPOS_NOMINA_LIQUIDABLES.includes(t.tipoNomina) && t.activo !== false).map((t) => t.area || "Sin asignar"))].sort(), [trabajadores]);
  const seleccionados = (trabajadores || []).filter((t) => sel[t.id] && t.activo !== false).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
  const antesDelIngreso = seleccionados.filter((t) => t.fechaIngreso && fecha && fecha < t.fechaIngreso);
  const fechaEnAnio = !!fecha && String(fecha).slice(0, 4) === anio;
  const listo = seleccionados.length > 0 && fechaEnAnio && !antesDelIngreso.length;
  function cambiarAnio(v) { setAnio(v); setFecha(v === anioActual ? today() : `${v}-12-31`); }
  const aniosOpc = Array.from({ length: 5 }, (_, i) => String(Number(anioActual) - i));
  // Solo se listan los registros cuya persona sigue retirada (si la reactivan, deja de aparecer).
  const retirados = useMemo(() => {
    const porId = new Map((trabajadores || []).map((t) => [t.id, t]));
    return (retirosLote || [])
      .filter((r) => r.estado !== "reversado" && porId.get(r.trabajadorId)?.activo === false)
      .sort((a, b) => (b.retiradoEn || "").localeCompare(a.retiradoEn || "") || (a.nombre || "").localeCompare(b.nombre || ""));
  }, [retirosLote, trabajadores]);
  const faltan = retirados.filter((r) => !r.liquidacion);
  const subidas = retirados.filter((r) => !!r.liquidacion);
  const visibles = filtroEstado === "faltan" ? faltan : filtroEstado === "subidas" ? subidas : retirados;
  // (2026-12-21, a pedido de Fredy) Reversar un día completo de retiros hechos por error: vuelven a quedar activos y el registro queda «reversado» (no se borra).
  // A quien ya tiene la liquidación subida no se le reversa (esa se borra aparte desde el Historial de liquidaciones).
  const [revFecha, setRevFecha] = useState("");
  const [confirmRev, setConfirmRev] = useState(false);
  const [autRev, setAutRev] = useState(false);
  const [reversando, setReversando] = useState(false);
  const diasRetiro = useMemo(() => {
    const m = new Map();
    retirados.forEach((r) => m.set(r.fechaRetiro, (m.get(r.fechaRetiro) || 0) + 1));
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [retirados]);
  const delDia = retirados.filter((r) => revFecha && r.fechaRetiro === revFecha);
  const aReversar = delDia.filter((r) => !r.liquidacion);
  const noReversables = delDia.filter((r) => !!r.liquidacion);
  async function reversar() {
    setReversando(true);
    setMensaje("");
    try {
      const quien = currentUser?.name || currentUser?.username || "";
      const ahora = new Date().toISOString();
      let n = 0;
      for (const r of aReversar) {
        const t = (trabajadores || []).find((x) => x.id === r.trabajadorId);
        if (t) await onGuardarTrabajador({ ...t, activo: true, fechaRetiro: "", causaRetiro: "" });
        await onGuardarRetiroLote({ ...r, estado: "reversado", reversadoPor: quien, reversadoEn: ahora });
        n++;
      }
      setMensaje(`Listo: se reversó el retiro de ${n} trabajador(es) del ${fmtFechaISO(revFecha)}; vuelven a estar activos.${noReversables.length ? ` No se reversaron ${noReversables.length} porque ya tienen la liquidación subida (bórrala en el Historial de liquidaciones y luego reversa).` : ""}`);
      setRevFecha("");
    } catch (err) {
      setMensaje(`No se pudo terminar el reverso: ${err?.message || err}. Revisa la lista: puede haber quedado alguno ya activo.`);
    } finally {
      setReversando(false);
    }
  }
  async function retirar() {
    setRetirando(true);
    setMensaje("");
    try {
      const quien = currentUser?.name || currentUser?.username || "";
      const ahora = new Date().toISOString();
      const loteId = uid();
      let n = 0;
      let conLiq = 0;
      const sinLiq = [];
      for (const t of seleccionados) {
        const reg = {
          id: uid(), loteId, trabajadorId: t.id, nombre: t.nombre, cedula: t.cedula || "", tipoNomina: t.tipoNomina, area: t.area || "Sin asignar", empleador: t.empleador || "",
          fechaRetiro: fecha, causa, retiradoPor: quien, retiradoEn: ahora, liquidacion: null,
        };
        await onGuardarRetiroLote(reg);
        const retirado = { ...t, fechaRetiro: fecha, activo: false, causaRetiro: nombreCausa(causa) };
        await onGuardarTrabajador(retirado);
        n++;
        // (2026-12-30, a pedido de Fredy) Apenas queda retirado se genera su liquidación (NO PAGADA) con el cálculo de ATLAS; si no se puede, queda «por subir».
        if (onLiquidarAuto) {
          try {
            const x = await onLiquidarAuto(reg, retirado);
            if (x && x.ok) conLiq++; else sinLiq.push(`${t.nombre} (${x?.error || "no se pudo"})`);
          } catch (e) { sinLiq.push(`${t.nombre} (${e?.message || e})`); }
        }
      }
      setSel({});
      setMensaje(onLiquidarAuto
        ? `Listo: ${n} trabajador(es) quedaron retirados con fecha ${fmtFechaISO(fecha)}. ${conLiq} con su liquidación ya generada (No pagada; se paga desde el Historial → 💳 Pagos).${sinLiq.length ? ` Sin liquidación: ${sinLiq.join("; ")}. Quedan en la pestaña «Liquidaciones por subir».` : ""}`
        : `Listo: ${n} trabajador(es) quedaron retirados con fecha ${fmtFechaISO(fecha)}. Les falta la liquidación: súbela en la pestaña «Liquidaciones por subir».`);
    } catch (err) {
      setMensaje(`No se pudo terminar el retiro: ${err?.message || err}. Revisa la pestaña «Liquidaciones por subir»: puede haber quedado alguno ya retirado.`);
    } finally {
      setRetirando(false);
    }
  }
  const empresasOpc = [{ value: "YANKO", label: "Yanko" }, { value: "INDUTEX", label: "Indutex" }];
  const cartasOrdenadas = [...(cartasRetiro || [])].sort((a, b) => (b.registradoEn || "").localeCompare(a.registradoEn || ""));
  const chip = (k, t, n) => (
    <button key={k} aria-pressed={filtroEstado === k} onClick={() => setFiltroEstado(k)} style={{ fontFamily: "inherit", fontWeight: 800, fontSize: 12.5, padding: "6px 12px", borderRadius: 99, cursor: "pointer", background: C.white, color: C.ink, border: `1.5px solid ${filtroEstado === k ? C.ink : C.border}` }}>{t} ({n})</button>
  );
  return (
    <div>
      <div role="tablist" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {[["retirar", "1. Retirar"], ["liquidaciones", `2. Liquidaciones por subir${faltan.length ? ` (${faltan.length})` : ""}`]].map(([k, t]) => (
          <button key={k} role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)} style={{ fontFamily: "inherit", fontWeight: 800, fontSize: 13, padding: "8px 14px", borderRadius: 10, cursor: "pointer", background: C.white, color: C.ink, border: `1.5px solid ${pestana === k ? C.ink : C.border}` }}>{t}</button>
        ))}
      </div>
      {mensaje && <div style={{ fontSize: 13, fontWeight: 600, color: mensaje.startsWith("Listo") ? C.green : C.red, background: mensaje.startsWith("Listo") ? C.greenBg : C.redBg, border: `1px solid ${mensaje.startsWith("Listo") ? C.green : C.red}`, borderRadius: 8, padding: "10px 14px", marginBottom: 14, maxWidth: 820 }}>{mensaje}</div>}
      {pestana === "retirar" && (
        <div>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 12, maxWidth: 820 }}>
            Retira a varios trabajadores de una sola vez: eliges a las personas, la fecha de retiro y la causa. Quedan retiradas sin calcular liquidaciones ni pedir firmas; la liquidación de cada una la subes después en la pestaña 2.
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
            <Field label="Año">
              <select value={anio} onChange={(e) => cambiarAnio(e.target.value)} aria-label="Año" style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, fontFamily: "inherit" }}>
                {aniosOpc.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </Field>
            <Field label="Área"><FSel value={areaFiltro} onChange={setAreaFiltro} options={areasDisponibles} placeholder="Todas las áreas" /></Field>
            <Field label="Empresa"><FSel value={empresaFiltro} onChange={setEmpresaFiltro} options={empresasOpc} placeholder="Todas" /></Field>
            <Field label="Tipo de nómina"><FSel value={tipoFiltro} onChange={setTipoFiltro} options={TIPOS_NOMINA_LIQUIDABLES} placeholder="Todos" /></Field>
            <Field label="Buscar"><FInput icon="🔍" value={busqueda} onChange={setBusqueda} placeholder="Nombre…" /></Field>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8, fontSize: 12.5, color: C.slate, flexWrap: "wrap" }}>
            <span>{personas.length} trabajador(es) activos en {anio} · <strong style={{ color: C.ink }}>{seleccionados.length} elegido(s)</strong></span>
            <span onClick={() => setSel((p) => { const o = { ...p }; personas.forEach((t) => { o[t.id] = true; }); return o; })} style={{ cursor: "pointer", color: C.blue, fontWeight: 700 }}>Elegir todos los de la lista</span>
            <span onClick={() => setSel({})} style={{ cursor: "pointer", color: C.red, fontWeight: 700 }}>Quitar elección</span>
          </div>
          <div style={{ maxHeight: 260, overflowY: "auto", border: `1px solid ${C.border}`, borderRadius: 10, background: C.white, marginBottom: 16, maxWidth: 820 }}>
            {personas.length === 0 && <div style={{ padding: 14, fontSize: 13, color: C.slate }}>No hay trabajadores activos con ese filtro.</div>}
            {personas.map((t) => (
              <label key={t.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "7px 12px", borderBottom: `1px solid ${C.border}`, fontSize: 13, cursor: "pointer", background: sel[t.id] ? C.blueBg : "transparent" }}>
                <input type="checkbox" checked={!!sel[t.id]} onChange={() => setSel((p) => ({ ...p, [t.id]: !p[t.id] }))} />
                <span style={{ flex: 1, fontWeight: 600, color: C.ink }}>{t.nombre}</span>
                <span style={{ color: C.slate, fontSize: 12 }}>{t.area || "Sin asignar"} · {t.tipoNomina}{t.empleador ? ` · ${t.empleador}` : ""}</span>
              </label>
            ))}
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
            <Field label={`Fecha de retiro (solo de ${anio})`}><FInput type="date" value={fecha} onChange={setFecha} /></Field>
            <Field label="Causa"><FSel value={causa} onChange={setCausa} options={CAUSAS_RETIRO_LOTE} placeholder="Causa" /></Field>
          </div>
          {!fechaEnAnio && <div style={{ marginBottom: 10, fontSize: 12.5, color: C.red, fontWeight: 600 }}>La fecha de retiro debe ser del año {anio}. Cambia el año o la fecha.</div>}
          {antesDelIngreso.length > 0 && <div style={{ marginBottom: 10, fontSize: 12.5, color: C.red, fontWeight: 600 }}>La fecha de retiro es anterior al ingreso de: {antesDelIngreso.map((t) => t.nombre).join(", ")}.</div>}
          <Btn disabled={!listo || retirando} variant="success" onClick={() => setAutorizando(true)}>{retirando ? "Retirando…" : `Retirar a ${seleccionados.length}`}</Btn>
          <div style={{ marginTop: 10, fontSize: 12, color: C.slate, maxWidth: 820 }}>
            Al retirar quedan inactivas con su fecha y su causa; no se calcula ni se firma nada. Pide la clave de gerencia una sola vez. Lo que falte de cada persona lo ves en «Liquidaciones por subir». No soy abogado: confirma con tu abogado laboralista que los plazos de la liquidación se cumplan.
          </div>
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
      )}
      {pestana === "liquidaciones" && (
        <div>
          <div style={{ fontSize: 11.5, color: C.amber, background: C.amberBg, border: `1px solid ${C.amber}`, borderRadius: 8, padding: "8px 12px", marginBottom: 14, maxWidth: 820 }}>
            Aquí subes la foto o el PDF de la liquidación que RR.HH. ya cerró, con su fecha y el total a pagar. Revisa con tu abogado laboralista que los plazos se cumplan (no soy abogado).
          </div>
          {diasRetiro.length > 0 && (
            <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 14, padding: "10px 12px", border: `1px solid ${C.border}`, borderRadius: 10, background: C.white, maxWidth: 820 }}>
              <div style={{ minWidth: 240 }}>
                <Field label="¿Retiraste por error? Reversar los retiros de un día">
                  <select value={revFecha} onChange={(e) => setRevFecha(e.target.value)} aria-label="Día de retiro a reversar" style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, fontFamily: "inherit" }}>
                    <option value="">Elige la fecha de retiro…</option>
                    {diasRetiro.map(([f, n]) => <option key={f} value={f}>{fmtFechaISO(f)} — {n} retirado(s)</option>)}
                  </select>
                </Field>
              </div>
              <Btn variant="danger" disabled={!aReversar.length || reversando} onClick={() => setConfirmRev(true)}>{reversando ? "Reversando…" : `↩ Reversar ${aReversar.length || ""}`}</Btn>
            </div>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            {chip("faltan", "Faltan", faltan.length)}{chip("subidas", "Subidas", subidas.length)}{chip("todas", "Todas", retirados.length)}
          </div>
          <Tabla
            vacio={filtroEstado === "faltan" ? "No hay liquidaciones por subir. ✅" : "No hay retirados en esta lista."}
            columnas={[
              { key: "nombre", label: "Trabajador" },
              { key: "retiro", label: "Retiro", render: (r) => fmtFechaISO(r.fechaRetiro) },
              { key: "causa", label: "Causa", render: (r) => nombreCausa(r.causa) },
              { key: "total", label: "Total a pagar", align: "right", render: (r) => (r.liquidacion ? fmtMoney(r.liquidacion.total) : "—") },
              { key: "estado", label: "Estado", render: (r) => (r.liquidacion
                ? <span style={{ fontWeight: 800, fontSize: 11.5, padding: "3px 9px", borderRadius: 99, background: C.greenBg, color: C.green }}>{r.liquidacion.origen === "atlas" ? "✓ Liquidada en ATLAS" : "✓ Liquidación subida"}</span>
                : <span style={{ fontWeight: 800, fontSize: 11.5, padding: "3px 9px", borderRadius: 99, background: C.amberBg, color: C.amber }}>Falta liquidación</span>) },
              { key: "acc", label: "", align: "right", render: (r) => (
                <span onClick={() => setSubiendo(r)} style={{ cursor: "pointer", color: C.blue, fontWeight: 800 }}>{r.liquidacion ? "Ver / cambiar" : "Subir liquidación"}</span>
              ) },
            ]}
            filas={visibles}
          />
        </div>
      )}
      {subiendo && (
        <SubirLiquidacionModal
          registro={subiendo}
          trabajadores={trabajadores}
          currentUser={currentUser}
          onSubirArchivo={onSubirArchivo}
          onGuardarRetiroLote={onGuardarRetiroLote}
          onGuardarLiquidacionRetiro={onGuardarLiquidacionRetiro}
          onClose={() => setSubiendo(null)}
          onGuardado={(r) => { setSubiendo(null); setMensaje(`Listo: la liquidación de ${r.nombre} quedó guardada en el Historial de liquidaciones.`); }}
        />
      )}
      {confirmRev && (
        <Modal title="Reversar retiros" onClose={() => setConfirmRev(false)} width={520}>
          <div style={{ fontSize: 14, color: C.ink, marginBottom: 10 }}>
            ¿Reversar el retiro de <strong>{aReversar.length}</strong> trabajador(es) del <strong>{fmtFechaISO(revFecha)}</strong>? Vuelven a quedar <strong>activos</strong>, sin fecha de retiro, y salen de esta lista y del Historial de liquidaciones.
          </div>
          {aReversar.length <= 12 && <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 10 }}>{aReversar.map((r) => r.nombre).join(", ")}</div>}
          {noReversables.length > 0 && <div style={{ fontSize: 12.5, color: C.amber, fontWeight: 700, marginBottom: 10 }}>No se reversan {noReversables.length} que ya tienen la liquidación subida: {noReversables.map((r) => r.nombre).join(", ")}.</div>}
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setConfirmRev(false)}>Cancelar</Btn>
            <Btn variant="danger" onClick={() => { setConfirmRev(false); setAutRev(true); }}>Sí, reversar</Btn>
          </div>
        </Modal>
      )}
      {autRev && (
        <AutorizacionModal
          accion="retiro"
          nombreLibre={`Reversar retiros del ${fmtFechaISO(revFecha)}: ${aReversar.length} persona(s)`}
          nombre={`Reversar retiros del ${fmtFechaISO(revFecha)}: ${aReversar.length} persona(s)`}
          detalle={`Vuelven a quedar activas ${aReversar.length} persona(s) retiradas el ${fmtFechaISO(revFecha)}.`}
          onOk={async () => { await reversar(); }}
          onClose={() => setAutRev(false)}
        />
      )}
      {autorizando && (
        <AutorizacionModal
          accion="retiro"
          nombreLibre={`Retiro en lote: ${seleccionados.length} persona(s)`}
          nombre={`Retiro en lote: ${seleccionados.length} persona(s)`}
          detalle={`Fecha de retiro ${fmtFechaISO(fecha)}. ${seleccionados.length <= 12 ? seleccionados.map((t) => t.nombre).join(", ") + ". " : ""}Al confirmar quedan inactivas.`}
          onOk={async () => { await retirar(); }}
          onClose={() => setAutorizando(false)}
        />
      )}
    </div>
  );
}

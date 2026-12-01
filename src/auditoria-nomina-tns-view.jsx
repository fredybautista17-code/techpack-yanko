// Pantalla «🛡 Auditoría» de Nómina → Administrativo → Comparar con TNS. La lógica está en ./auditoria-nomina-tns.js (con pruebas).
// Trae el Balance de TNS de uno o varios meses para Yanko e Indutex, lo cruza con lo liquidado en ATLAS y explica cada diferencia
// (incluida la causa por motivo de ausencia). SOLO LEE: no escribe nada en TNS ni en ATLAS.
import React, { useMemo, useRef, useState } from "react";
import { CONCEPTOS, ITEMS_CHECKLIST, CUENTA_NETO_DEFECTO, construirComparacion, resumir, mesesEntre, sucursalTNS, ausenciasFiscalesDelMes } from "./auditoria-nomina-tns";
import { MOTIVOS_FISCALES } from "./ausencias-dashboard";

const K = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF", seam: "#C8B8A2",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", blue: "#3D6B9E", blueBg: "#EBF1F7",
  amber: "#C47C1A", amberBg: "#FDF5E6", violet: "#7B5EA7", violetBg: "#F3EEF9", track: "#EFEAE1",
};
const ESTADO = {
  cuadra: { label: "Cuadra", bg: K.greenBg, fg: K.green },
  revisar: { label: "Revisar", bg: K.amberBg, fg: K.amber },
  soloTns: { label: "Solo TNS", bg: K.violetBg, fg: K.violet },
  soloAtlas: { label: "Solo ATLAS", bg: K.blueBg, fg: K.blue },
};
const NIVEL = { alto: { bg: K.redBg, fg: K.red }, medio: { bg: K.amberBg, fg: K.amber }, info: { bg: K.blueBg, fg: K.blue } };
const EMPRESAS = [["yanko", "Yanko"], ["indutex", "Indutex"]];
const ITEMS_KEYS = ITEMS_CHECKLIST.map((i) => i.key);
const difItems = (f) => ITEMS_KEYS.reduce((s, k) => s + Math.abs(f.difs?.[k]?.d || 0), 0);

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("es-CO");
const money = (n) => `${Number(n) < 0 ? "-" : ""}$${fmt(Math.abs(Number(n) || 0))}`;
const mayus = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const nombreMes = (mes) => mayus(new Date(`${mes}-01T00:00:00`).toLocaleDateString("es-CO", { month: "long", year: "numeric" }).replace(" de ", " "));
const panel = { background: K.white, border: `1px solid ${K.border}`, borderRadius: 14, padding: "16px 18px", minWidth: 0 };
const th = { padding: "9px 10px", color: K.seam, textAlign: "left", fontWeight: 700, fontSize: 10.5, whiteSpace: "nowrap", textTransform: "uppercase", letterSpacing: "0.04em" };
const td = { padding: "9px 10px", borderBottom: `1px solid ${K.border}`, verticalAlign: "middle", fontSize: 12.5 };
const campo = { fontFamily: "inherit", fontSize: 13, border: `1px solid ${K.border}`, borderRadius: 8, padding: "8px 10px", background: K.white, color: K.ink, minHeight: 36 };
const etiqueta = { display: "flex", flexDirection: "column", gap: 3, fontSize: 10.5, fontWeight: 700, color: K.slate, textTransform: "uppercase", letterSpacing: "0.05em" };
const boton = (primario, off) => ({ fontFamily: "inherit", fontSize: 13, fontWeight: 800, border: `1px solid ${primario ? K.ink : K.border}`, background: off ? K.track : primario ? K.ink : K.white, color: off ? K.slate : primario ? "#fff" : K.ink, borderRadius: 8, padding: "9px 16px", cursor: off ? "default" : "pointer", minHeight: 36 });

function Chip({ bg, fg, children, title }) {
  return <span title={title} style={{ display: "inline-block", padding: "2px 9px", borderRadius: 999, background: bg, color: fg, fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" }}>{children}</span>;
}
function ChipEstado({ estado }) {
  const e = ESTADO[estado] || ESTADO.revisar;
  return <Chip bg={e.bg} fg={e.fg}>{e.label}</Chip>;
}
// Una casilla del checklist: ✔ cuadra, ⚠ con la diferencia, — sin valor; si el trabajador solo está en un lado, el valor de ese lado en gris.
function Casilla({ fila, k, sinDatosTns, tol }) {
  const e = fila.diag.items?.[k] || "sin";
  const x = fila.difs?.[k];
  if (e === "ok") return <span title={`ATLAS ${money(x.a)} · TNS ${money(x.t)}`} style={{ display: "inline-block", minWidth: 26, padding: "2px 8px", borderRadius: 999, background: K.greenBg, color: K.green, fontWeight: 800, fontSize: 13 }}>✔</span>;
  if (e === "mal" && ITEMS_CHECKLIST.find((i) => i.key === k)?.informativo) return <span title={`Diferencia de método con TNS (no cuenta en «por revisar»). ATLAS ${money(x.a)} · TNS ${money(x.t)}`} style={{ display: "inline-block", padding: "2px 8px", borderRadius: 999, background: K.amberBg, color: K.amber, fontWeight: 800, fontSize: 12, whiteSpace: "nowrap" }}>≈ {money(x.d)}</span>;
  if (e === "mal") return <span title={`ATLAS ${money(x.a)} · TNS ${money(x.t)} · tolerancia ${money(tol)}`} style={{ display: "inline-block", padding: "2px 8px", borderRadius: 999, background: K.redBg, color: K.red, fontWeight: 800, fontSize: 12, whiteSpace: "nowrap" }}>⚠ {money(x.d)}</span>;
  if (e === "sin" && x) {
    const v = sinDatosTns || fila.soloAtlas ? x.a : x.t;
    return v ? <span style={{ fontSize: 12, color: K.slate, fontVariantNumeric: "tabular-nums" }}>{money(v)}</span> : <span style={{ color: K.slate }}>—</span>;
  }
  return <span style={{ color: K.slate }}>—</span>;
}
const clave = (empresa, mes) => `${empresa}|${mes}`;

function csvDe(filas) {
  const esc = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
  return filas.map((f) => f.map(esc).join(";")).join("\r\n");
}
function bajar(nombre, texto) {
  try {
    const blob = new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e) { /* sin descarga */ }
}

export default function AuditoriaNominaTNSView({ trabajadores, liquidaciones, ausencias, medir, consultarBalance }) {
  const hoy = new Date();
  const mesAnt = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  const mesDefecto = `${mesAnt.getFullYear()}-${String(mesAnt.getMonth() + 1).padStart(2, "0")}`;
  const [desde, setDesde] = useState(mesDefecto);
  const [hasta, setHasta] = useState(mesDefecto);
  const [empresas, setEmpresas] = useState({ yanko: true, indutex: true });
  const [tolerancia, setTolerancia] = useState("200");
  const [conNeto, setConNeto] = useState(true);
  const [netoDesde, setNetoDesde] = useState(CUENTA_NETO_DEFECTO.desde);
  const [netoHasta, setNetoHasta] = useState(CUENTA_NETO_DEFECTO.hasta);
  const [opciones, setOpciones] = useState(false);
  const [corriendo, setCorriendo] = useState(false);
  const [progreso, setProgreso] = useState("");
  const [crudos, setCrudos] = useState({}); // clave -> { comp, avisoNeto } | { error }
  const [sel, setSel] = useState("");
  const [filtro, setFiltro] = useState("revisar");
  const [buscar, setBuscar] = useState("");
  const [abiertos, setAbiertos] = useState({});
  const [itemSel, setItemSel] = useState(null); // ítem del checklist pulsado: la lista de abajo muestra ATLAS | TNS | Diferencia de ese ítem
  const [itemTodos, setItemTodos] = useState(false);
  const listaRef = useRef(null);

  const tol = Number(tolerancia) || 0;
  const meses = mesesEntre(desde, hasta, 6);
  const empresasSel = EMPRESAS.filter(([k]) => empresas[k]);

  async function auditar() {
    if (!meses.length) { setProgreso("Elige un rango de meses válido (máximo 6)."); return; }
    if (!empresasSel.length) { setProgreso("Elige al menos una empresa."); return; }
    setCorriendo(true);
    const nuevo = {};
    let primero = "";
    for (const mes of meses) {
      for (const [emp, etiquetaEmp] of empresasSel) {
        setProgreso(`Consultando TNS · ${etiquetaEmp} · ${nombreMes(mes)}…`);
        const k = clave(emp, mes);
        if (!primero) primero = k;
        try {
          const suc = sucursalTNS(emp);
          const cuentas = await consultarBalance({ empresa: emp, mes, sucursal: suc, cuentaInicial: "510500", cuentaFinal: "510599" });
          let cuentasNeto = null;
          let avisoNeto = "";
          if (conNeto) {
            try { cuentasNeto = await consultarBalance({ empresa: emp, mes, sucursal: suc, cuentaInicial: netoDesde, cuentaFinal: netoHasta }); if (!cuentasNeto.length) avisoNeto = "TNS no devolvió movimientos de Salarios por pagar."; }
            catch (e) { avisoNeto = `No se pudo leer Salarios por pagar: ${e?.message || "error"}`; }
          }
          nuevo[k] = { comp: construirComparacion({ cuentas, cuentasNeto, empresa: emp, mes, trabajadores, liquidaciones }), avisoNeto };
        } catch (e) {
          nuevo[k] = { error: e?.message || "No se pudo consultar TNS." };
        }
        setCrudos({ ...nuevo });
      }
    }
    setCorriendo(false);
    setProgreso("");
    setSel((s) => (s && nuevo[s] ? s : primero));
    setFiltro(nuevo[primero]?.comp?.nCuentas === 0 ? "todos" : "revisar");
    setAbiertos({});
    setItemSel(null);
  }

  // Ausencias fiscales de cada trabajador en el mes (para explicar las diferencias).
  const ausenciasDelMes = useMemo(() => {
    const cache = new Map();
    return (mes) => {
      if (!cache.has(mes)) cache.set(mes, ausenciasFiscalesDelMes(ausencias, mes, medir, MOTIVOS_FISCALES));
      return cache.get(mes);
    };
  }, [ausencias, medir]);

  const resumenes = useMemo(() => {
    const out = {};
    Object.entries(crudos).forEach(([k, v]) => {
      if (v.error) { out[k] = { error: v.error }; return; }
      const mes = k.split("|")[1];
      out[k] = { ...resumir(v.comp, ausenciasDelMes(mes), tol, ITEMS_KEYS), avisoNeto: v.avisoNeto };
    });
    return out;
  }, [crudos, tol, ausenciasDelMes]);

  const actual = sel ? resumenes[sel] : null;
  const [selEmp, selMes] = sel ? sel.split("|") : ["", ""];
  const itemActivo = itemSel ? ITEMS_CHECKLIST.find((i) => i.key === itemSel) : null;
  const filasVista = actual && !actual.error
    ? actual.filas
      .filter((f) => (itemActivo ? ["ok", "mal"].includes(f.diag.items?.[itemActivo.key]) && (itemTodos || f.diag.items[itemActivo.key] === "mal") : filtro === "todos" || f.diag.estado === filtro))
      .filter((f) => !buscar.trim() || f.nombre.toLowerCase().includes(buscar.trim().toLowerCase()) || String(f.cedula).includes(buscar.trim()))
      .sort((a, b) => (itemActivo
        ? Math.abs(b.difs[itemActivo.key].d) - Math.abs(a.difs[itemActivo.key].d)
        : (a.diag.estado === "cuadra") - (b.diag.estado === "cuadra") || difItems(b) - difItems(a)) || a.nombre.localeCompare(b.nombre, "es"))
    : [];

  function exportar() {
    if (!actual || actual.error) return;
    const txt = { ok: "OK", mal: "REVISAR", na: "—", sin: "—" };
    const txtItem = (f, i) => { const e = f.diag.items?.[i.key] || "sin"; return e === "mal" && i.informativo ? "MÉTODO" : txt[e]; };
    const cab = ["Estado", "Trabajador", "Cédula", ...ITEMS_CHECKLIST.flatMap((i) => [i.label, `Dif. ${i.label}`]), "Causas"];
    const filas = actual.filas.map((f) => [ESTADO[f.diag.estado].label, f.nombre, f.cedula, ...ITEMS_CHECKLIST.flatMap((i) => [txtItem(f, i), f.difs?.[i.key] ? f.difs[i.key].d : ""]), f.diag.causas.map((c) => c.texto).join(" | ")]);
    bajar(`auditoria-nomina-${selEmp}-${selMes}.csv`, csvDe([cab, ...filas]));
  }

  const hayResultados = Object.keys(crudos).length > 0;
  const irALista = () => setTimeout(() => listaRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 60);
  const verItem = (key) => {
    if (itemSel === key) { setItemSel(null); return; }
    setItemSel(key); setItemTodos(false); setBuscar(""); setAbiertos({}); irALista();
  };
  const verGrupo = (g) => {
    if (!itemSel && filtro === g) { setFiltro("todos"); return; }
    setItemSel(null); setFiltro(g); setBuscar(""); setAbiertos({}); irALista();
  };
  const pulsable = (onClick, activo, color) => (onClick ? {
    role: "button", tabIndex: 0, "aria-pressed": !!activo, onClick,
    onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } },
    style: { cursor: "pointer", outline: activo ? `2px solid ${color}` : "none", outlineOffset: 1 },
  } : { style: {} });
  const kpi = (label, valor, color, bg, sub, onClick, activo) => (
    <div {...pulsable(onClick, activo, color)} style={{ background: bg, borderRadius: 12, padding: "12px 16px", border: `1px solid ${color}22`, minWidth: 130, ...pulsable(onClick, activo, color).style }}>
      <div style={{ fontSize: 22, fontWeight: 900, color, lineHeight: 1 }}>{valor}</div>
      <div style={{ fontSize: 11, color: K.slate, marginTop: 4, fontWeight: 600 }}>{label}</div>
      {onClick && <div style={{ fontSize: 10.5, color: K.slate, marginTop: 3 }}>{activo ? "▾ Viendo abajo" : "Pulsa para ver"}</div>}
      {sub && <div style={{ fontSize: 11, color, fontWeight: 700, marginTop: 2 }}>{sub}</div>}
    </div>
  );

  return (
    <div>
      <div style={{ fontSize: 12, color: K.slate, marginBottom: 14, maxWidth: 820, lineHeight: 1.5 }}>
        Revisa la Nómina Fiscal (la única que está en TNS) entre ATLAS y TNS, para Yanko e Indutex, de uno o varios meses. Fiscal Destajo y Destajo no se incluyen. Solo consulta: no cambia nada en TNS ni en ATLAS.
        TNS contabiliza la nómina al cierre del mes, así que solo se pueden auditar meses ya cerrados; ATLAS empezó a liquidar en septiembre de 2026.
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", marginBottom: 12 }}>
        <label style={etiqueta}>Desde<input type="month" value={desde} onChange={(e) => setDesde(e.target.value)} style={campo} /></label>
        <label style={etiqueta}>Hasta<input type="month" value={hasta} onChange={(e) => setHasta(e.target.value)} style={campo} /></label>
        <div style={etiqueta}>Empresas
          <div style={{ display: "flex", gap: 12, alignItems: "center", minHeight: 36 }}>
            {EMPRESAS.map(([k, l]) => (
              <label key={k} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, color: K.ink, textTransform: "none", letterSpacing: 0, fontWeight: 600 }}>
                <input type="checkbox" checked={!!empresas[k]} onChange={(e) => setEmpresas({ ...empresas, [k]: e.target.checked })} />{l}
              </label>
            ))}
          </div>
        </div>
        <label style={etiqueta}>Tolerancia ($)<input type="number" value={tolerancia} onChange={(e) => setTolerancia(e.target.value)} style={{ ...campo, width: 100 }} /></label>
        <button type="button" onClick={auditar} disabled={corriendo} style={boton(true, corriendo)}>{corriendo ? "Auditando…" : "🛡 Auditar"}</button>
        <button type="button" onClick={() => setOpciones(!opciones)} style={boton(false)}>⚙ Opciones {opciones ? "▴" : "▾"}</button>
      </div>
      {opciones && (
        <div style={{ ...panel, marginBottom: 12, display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end" }}>
          <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, fontWeight: 600 }}><input type="checkbox" checked={conNeto} onChange={(e) => setConNeto(e.target.checked)} /> Comparar también el neto pagado (Salarios por pagar de TNS)</label>
          <label style={etiqueta}>Cuenta desde<input value={netoDesde} onChange={(e) => setNetoDesde(e.target.value)} style={{ ...campo, width: 110 }} /></label>
          <label style={etiqueta}>Cuenta hasta<input value={netoHasta} onChange={(e) => setNetoHasta(e.target.value)} style={{ ...campo, width: 110 }} /></label>
          <div style={{ fontSize: 11.5, color: K.slate, maxWidth: 420 }}>El neto se compara con los créditos de esas cuentas por trabajador. Es una comparación de apoyo: no decide si el trabajador «cuadra» porque esa cuenta puede traer otros movimientos. Cambia el rango si tu plan de cuentas usa otro.</div>
        </div>
      )}
      {progreso && <div style={{ fontSize: 13, color: K.slate, margin: "6px 0 12px" }}>{progreso}</div>}

      {hayResultados && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(250px,1fr))", gap: 12, marginBottom: 16 }}>
          {meses.flatMap((mes) => empresasSel.map(([emp, etiquetaEmp]) => {
            const k = clave(emp, mes);
            const r = resumenes[k];
            if (!r) return null;
            const on = sel === k;
            return (
              <button key={k} type="button" onClick={() => { setSel(k); setFiltro(r.sinDatosTns ? "todos" : "revisar"); setAbiertos({}); setItemSel(null); }} style={{ textAlign: "left", fontFamily: "inherit", color: K.ink, background: K.white, border: `1px solid ${on ? K.seam : K.border}`, boxShadow: on ? `0 0 0 2px ${K.seam}` : "none", borderRadius: 14, padding: "14px 16px", cursor: "pointer", display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <b style={{ fontSize: 14 }}>{etiquetaEmp}</b><span style={{ fontSize: 12, color: K.slate }}>{nombreMes(mes)}</span>
                </div>
                {r.error ? <div style={{ fontSize: 12, color: K.red }}>❌ {r.error}</div> : r.sinDatosTns ? <div style={{ fontSize: 12, color: K.amber }}>TNS aún no contabiliza este mes.{r.total ? <> ATLAS liquidó a <b>{r.total}</b> {r.total === 1 ? "trabajador" : "trabajadores"}: <b>{money(r.totalAtlas)}</b>.</> : " ATLAS tampoco tiene quincenas liquidadas."}</div> : (
                  <>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      <Chip bg={ESTADO.cuadra.bg} fg={ESTADO.cuadra.fg}>{r.cuadran} cuadran</Chip>
                      {r.revisar > 0 && <Chip bg={ESTADO.revisar.bg} fg={ESTADO.revisar.fg}>{r.revisar} por revisar</Chip>}
                      {r.soloTns > 0 && <Chip bg={ESTADO.soloTns.bg} fg={ESTADO.soloTns.fg}>{r.soloTns} solo TNS</Chip>}
                      {r.soloAtlas > 0 && <Chip bg={ESTADO.soloAtlas.bg} fg={ESTADO.soloAtlas.fg}>{r.soloAtlas} solo ATLAS</Chip>}
                    </div>
                    <div style={{ fontSize: 12, color: K.slate }}>Diferencia ATLAS − TNS (sin intereses): <b style={{ color: Math.abs(r.difDecisiva) > tol ? K.red : K.green }}>{money(r.difDecisiva)}</b></div>
                  </>
                )}
              </button>
            );
          }))}
        </div>
      )}

      {actual && !actual.error && (
        <div>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
            <div style={{ fontSize: 17, fontWeight: 800 }}>{EMPRESAS.find(([k]) => k === selEmp)?.[1]} · {nombreMes(selMes)}</div>
            <button type="button" onClick={exportar} style={{ ...boton(false), marginLeft: "auto" }}>⬇ Exportar (CSV)</button>
          </div>
          {actual.sinDatosTns && <div style={{ background: K.amberBg, color: K.amber, border: `1px solid ${K.amber}`, borderRadius: 10, padding: 12, fontSize: 12, marginBottom: 12 }}>TNS aún no contabiliza este mes (o la sucursal es otra; se guarda en «Por trabajador»). Abajo ves lo que liquidó ATLAS en Nómina Fiscal, trabajador por trabajador; cuando TNS cierre el mes, vuelve a auditar para compararlo.</div>}
          {actual.sinLiquidacionesAtlas && <div style={{ background: K.blueBg, color: K.blue, border: `1px solid ${K.blue}`, borderRadius: 10, padding: 12, fontSize: 12, marginBottom: 12 }}>ATLAS no tiene quincenas liquidadas en este mes para esta empresa (ATLAS empezó a liquidar en septiembre de 2026): todo lo de TNS aparece como «Solo TNS».</div>}
          {actual.avisoNeto && !actual.sinDatosTns && <div style={{ background: K.canvas, color: K.slate, border: `1px solid ${K.border}`, borderRadius: 10, padding: 10, fontSize: 12, marginBottom: 12 }}>ℹ️ {actual.avisoNeto}</div>}

          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
            {actual.sinDatosTns ? (
              <>
                {kpi("Trabajadores en Nómina Fiscal", actual.total, K.blue, K.blueBg)}
                {kpi("Liquidado en ATLAS", money(actual.totalAtlas), K.ink, K.canvas, "TNS aún sin datos de este mes")}
              </>
            ) : (
              <>
                {kpi("Cuadran", actual.cuadran, K.green, K.greenBg, null, actual.cuadran ? () => verGrupo("cuadra") : null, !itemSel && filtro === "cuadra")}
                {kpi("Por revisar", actual.revisar, K.amber, K.amberBg, null, actual.revisar ? () => verGrupo("revisar") : null, !itemSel && filtro === "revisar")}
                {kpi("Solo TNS", actual.soloTns, K.violet, K.violetBg, null, actual.soloTns ? () => verGrupo("soloTns") : null, !itemSel && filtro === "soloTns")}
                {kpi("Solo ATLAS", actual.soloAtlas, K.blue, K.blueBg, null, actual.soloAtlas ? () => verGrupo("soloAtlas") : null, !itemSel && filtro === "soloAtlas")}
                {kpi("Diferencia total (sin intereses)", money(actual.difDecisiva), Math.abs(actual.difDecisiva) > tol ? K.red : K.green, Math.abs(actual.difDecisiva) > tol ? K.redBg : K.greenBg, `ATLAS ${money(actual.atlasDecisivo)} · TNS ${money(actual.tnsDecisivo)}`)}
              </>
            )}
          </div>

          <div style={{ ...panel, marginBottom: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>Checklist por ítem</div>
            <div style={{ fontSize: 12, color: K.slate, margin: "2px 0 10px" }}>Los ítems que lleva TNS en la Nómina Fiscal. Cada uno cuenta cuántos trabajadores cuadran con TNS (tolerancia {money(tol)}).</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10 }}>
              {actual.checklist.map((c) => {
                const comparables = c.ok + c.mal;
                const todoOk = comparables > 0 && c.mal === 0;
                const color = actual.sinDatosTns || !comparables ? K.slate : todoOk ? K.green : K.amber;
                const bg = actual.sinDatosTns || !comparables ? K.canvas : todoOk ? K.greenBg : K.amberBg;
                const pz = pulsable(!actual.sinDatosTns && comparables ? () => verItem(c.key) : null, itemSel === c.key, color);
                return (
                  <div key={c.key} {...pz} style={{ background: bg, border: `1px solid ${color}33`, borderRadius: 12, padding: "12px 14px", ...pz.style }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <b style={{ fontSize: 13.5, color: K.ink }}>{c.label}</b>
                      <span style={{ fontSize: 16, color }}>{actual.sinDatosTns || !comparables ? "—" : todoOk ? "✔" : "⚠"}</span>
                    </div>
                    {actual.sinDatosTns ? <div style={{ fontSize: 12, color: K.slate, marginTop: 6 }}>Sin datos de TNS</div> : !comparables ? <div style={{ fontSize: 12, color: K.slate, marginTop: 6 }}>Nada para comparar este mes</div> : (
                      <>
                        <div style={{ fontSize: 20, fontWeight: 900, color, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{c.ok} <span style={{ fontSize: 12, fontWeight: 700, color: K.slate }}>de {comparables} cuadran</span></div>
                        <div style={{ height: 6, borderRadius: 4, background: K.track, marginTop: 6, overflow: "hidden" }}><div style={{ width: `${(c.ok / comparables) * 100}%`, height: "100%", background: K.green }} /></div>
                        <div style={{ fontSize: 11, color: K.slate, marginTop: 5 }}>{itemSel === c.key ? "▾ Viendo abajo" : "Pulsa para ver el detalle"}</div>
                        {c.mal > 0 && (c.informativo ? <div style={{ fontSize: 11.5, color: K.amber, fontWeight: 700, marginTop: 5 }}>Diferencia de método con TNS · no cuenta en «por revisar»</div> : <div style={{ fontSize: 11.5, color: K.red, fontWeight: 700, marginTop: 5 }}>{c.mal} por revisar</div>)}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div style={{ ...panel, marginBottom: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 8 }}>Por concepto</div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
                <thead><tr style={{ background: K.ink }}>{["Concepto", "Cuenta TNS", "ATLAS", "TNS", "Diferencia", "Por revisar"].map((c, i) => <th key={c} style={{ ...th, textAlign: i >= 2 ? "right" : "left" }}>{c}</th>)}</tr></thead>
                <tbody>
                  {actual.porConcepto.map((c) => (
                    <tr key={c.key}>
                      <td style={td}><b>{c.label}</b> <span style={{ color: K.slate, fontSize: 11 }}>{c.grupo === "provision" ? "provisión" : "devengado"}</span></td>
                      <td style={{ ...td, color: K.slate }}>{c.cuenta}</td>
                      <td style={{ ...td, textAlign: "right" }}>{money(c.atlas)}</td>
                      <td style={{ ...td, textAlign: "right" }}>{actual.sinDatosTns ? "—" : money(c.tns)}</td>
                      <td style={{ ...td, textAlign: "right", fontWeight: 800, color: actual.sinDatosTns ? K.slate : Math.abs(c.dif) > tol ? K.red : K.green }}>{actual.sinDatosTns ? "—" : Math.abs(c.dif) > tol ? money(c.dif) : "✓"}</td>
                      <td style={{ ...td, textAlign: "right" }}>{actual.sinDatosTns ? "" : c.nRevisar ? <b>{c.nRevisar}</b> : <span style={{ color: K.slate }}>0</span>}</td>
                    </tr>
                  ))}
                  {actual.netoTns !== null && (
                    <tr style={{ background: K.canvas }}>
                      <td style={td}><b>Neto pagado</b> <span style={{ color: K.slate, fontSize: 11 }}>apoyo, no decide el estado</span></td>
                      <td style={{ ...td, color: K.slate }}>{netoDesde}–{netoHasta}</td>
                      <td style={{ ...td, textAlign: "right" }}>{money(actual.netoAtlas)}</td>
                      <td style={{ ...td, textAlign: "right" }}>{money(actual.netoTns)}</td>
                      <td style={{ ...td, textAlign: "right", fontWeight: 800, color: Math.abs(actual.netoAtlas - actual.netoTns) > tol ? K.red : K.green }}>{Math.abs(actual.netoAtlas - actual.netoTns) > tol ? money(actual.netoAtlas - actual.netoTns) : "✓"}</td>
                      <td style={{ ...td, textAlign: "right" }}>{actual.nNeto}</td>
                    </tr>
                  )}
                  {actual.aportes.map((a) => (
                    <tr key={a.key} style={{ background: K.canvas }}>
                      <td style={td}><b>{a.label}</b> <span style={{ color: K.slate, fontSize: 11 }}>aporte, solo en total</span></td>
                      <td style={{ ...td, color: K.slate }}>{a.cuenta}</td>
                      <td style={{ ...td, textAlign: "right" }}>{money(a.atlas)}</td>
                      <td style={{ ...td, textAlign: "right" }}>{a.tns === null ? "—" : money(a.tns)}</td>
                      <td style={{ ...td, textAlign: "right", fontWeight: 800, color: a.dif === null ? K.slate : Math.abs(a.dif) > tol ? K.red : K.green }}>{a.dif === null ? "—" : Math.abs(a.dif) > tol ? money(a.dif) : "✓"}</td>
                      <td style={td} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ ...panel, scrollMarginTop: 12 }} ref={listaRef}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 10 }}>
              <div style={{ fontWeight: 800, fontSize: 15, marginRight: 6 }}>Por trabajador</div>
              <div style={{ display: "inline-flex", background: K.white, border: `1px solid ${K.border}`, borderRadius: 10, padding: 3, gap: 2, flexWrap: "wrap" }}>
                {[["revisar", `Por revisar (${actual.revisar})`], ["soloTns", `Solo TNS (${actual.soloTns})`], ["soloAtlas", `Solo ATLAS (${actual.soloAtlas})`], ["cuadra", `Cuadran (${actual.cuadran})`], ["todos", `Todos (${actual.total})`]].map(([v, l]) => (
                  <button key={v} type="button" onClick={() => { setItemSel(null); setFiltro(v); }} style={{ border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 700, padding: "6px 11px", borderRadius: 8, background: !itemSel && filtro === v ? K.ink : "transparent", color: !itemSel && filtro === v ? "#fff" : K.slate }}>{l}</button>
                ))}
              </div>
              <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar trabajador o cédula…" style={{ ...campo, marginLeft: "auto", minWidth: 220 }} aria-label="Buscar trabajador o cédula" />
            </div>
            {itemActivo && (
              <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, background: K.canvas, border: `1px solid ${K.border}`, borderRadius: 10, padding: "8px 12px", marginBottom: 10 }}>
                <b style={{ fontSize: 13 }}>Viendo: {itemActivo.label}{itemActivo.informativo ? " (informativo)" : ""}</b>
                <span style={{ fontSize: 12, color: K.slate }}>{filasVista.length} {filasVista.length === 1 ? "trabajador" : "trabajadores"}{itemActivo.informativo ? " · diferencia de método con TNS (ATLAS: cesantías del mes × 12 %; TNS sobre el acumulado)" : ""}</span>
                <span style={{ display: "inline-flex", border: `1px solid ${K.border}`, borderRadius: 8, overflow: "hidden", marginLeft: "auto" }}>
                  {[[false, "Solo los que no cuadran"], [true, "Todos"]].map(([v, t]) => (
                    <button key={t} type="button" onClick={() => setItemTodos(v)} aria-pressed={itemTodos === v} style={{ border: "none", padding: "5px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 700, background: itemTodos === v ? K.ink : K.white, color: itemTodos === v ? "#fff" : K.slate }}>{t}</button>
                  ))}
                </span>
                <button type="button" onClick={() => setItemSel(null)} style={{ border: `1px solid ${K.border}`, background: K.white, borderRadius: 8, padding: "5px 10px", cursor: "pointer", fontFamily: "inherit", fontWeight: 700, fontSize: 12, color: K.ink }}>✕ Quitar</button>
              </div>
            )}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
                <thead><tr style={{ background: K.ink }}>{(itemActivo ? ["Estado", "Trabajador", "ATLAS", "TNS", "Diferencia", "Causa probable"] : ["Estado", "Trabajador", ...ITEMS_CHECKLIST.map((i) => i.label), "Causa probable"]).map((c, i) => <th key={c} style={{ ...th, textAlign: itemActivo ? (i >= 2 && i <= 4 ? "right" : "left") : (i >= 2 && i < 2 + ITEMS_CHECKLIST.length ? "center" : "left") }}>{c}</th>)}</tr></thead>
                <tbody>
                  {filasVista.map((f) => {
                    const abierto = !!abiertos[f.id];
                    const principal = f.diag.causas[0];
                    return (
                      <React.Fragment key={f.id}>
                        <tr onClick={() => setAbiertos({ ...abiertos, [f.id]: !abierto })} style={{ cursor: "pointer", background: abierto ? "#EFE6D8" : "transparent" }}>
                          <td style={td}><ChipEstado estado={f.diag.estado} /></td>
                          <td style={td}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ color: K.slate, width: 12 }}>{abierto ? "▾" : "▸"}</span><span><b>{f.nombre}</b><span style={{ display: "block", fontSize: 11.5, color: K.slate }}>{f.cedula || "sin cédula"}</span></span></span></td>
                          {itemActivo ? (() => {
                            const x = f.difs[itemActivo.key];
                            return (<>
                              <td style={{ ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{money(x.a)}</td>
                              <td style={{ ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{money(x.t)}</td>
                              <td style={{ ...td, textAlign: "right" }}><Casilla fila={f} k={itemActivo.key} sinDatosTns={actual.sinDatosTns} tol={tol} /></td>
                            </>);
                          })() : ITEMS_CHECKLIST.map((i) => <td key={i.key} style={{ ...td, textAlign: "center" }}><Casilla fila={f} k={i.key} sinDatosTns={actual.sinDatosTns} tol={tol} /></td>)}
                          <td style={{ ...td, maxWidth: 360 }}>{actual.sinDatosTns ? <span style={{ fontSize: 12, color: K.slate }}>TNS aún no contabiliza este mes: valores de ATLAS.</span> : principal ? <span style={{ fontSize: 12, color: NIVEL[principal.nivel].fg }}>{principal.texto}</span> : <span style={{ color: K.slate }}>—</span>}</td>
                        </tr>
                        {abierto && (
                          <tr><td colSpan={itemActivo ? 6 : 2 + ITEMS_CHECKLIST.length + 1} style={{ ...td, background: K.canvas, padding: "12px 16px 16px 40px" }}>
                            {f.diag.causas.length > 1 && f.diag.causas.slice(1).map((c) => <div key={c.codigo} style={{ fontSize: 12, color: NIVEL[c.nivel].fg, background: NIVEL[c.nivel].bg, borderRadius: 8, padding: "6px 10px", marginBottom: 6 }}>{c.texto}</div>)}
                            {(ausenciasDelMes(selMes).get(f.trabajadorId) || []).length > 0 && (
                              <div style={{ fontSize: 12, color: K.ink, margin: "6px 0 10px" }}><b>Ausencias del mes en ATLAS:</b> {(ausenciasDelMes(selMes).get(f.trabajadorId) || []).map((a) => `${a.motivo} · ${a.desde}${a.hasta !== a.desde ? ` → ${a.hasta}` : ""} · ${a.dias} ${a.dias === 1 ? "día" : "días"}`).join("  |  ")}</div>
                            )}
                            <table style={{ borderCollapse: "collapse", minWidth: 460 }}>
                              <thead><tr>{["Concepto", "ATLAS", "TNS", "Diferencia"].map((c, i) => <th key={c} style={{ ...th, background: K.ink, textAlign: i ? "right" : "left" }}>{c}</th>)}</tr></thead>
                              <tbody>
                                {ITEMS_CHECKLIST.map((i) => CONCEPTOS.find((c) => c.key === i.key)).map((c) => {
                                  const x = f.difs[c.key];
                                  return <tr key={c.key}><td style={td}>{c.label}</td><td style={{ ...td, textAlign: "right" }}>{money(x.a)}</td><td style={{ ...td, textAlign: "right" }}>{actual.sinDatosTns ? "—" : money(x.t)}</td><td style={{ ...td, textAlign: "right", fontWeight: 800, color: actual.sinDatosTns ? K.slate : Math.abs(x.d) > tol ? K.red : K.green }}>{actual.sinDatosTns ? "—" : Math.abs(x.d) > tol ? money(x.d) : "✓"}</td></tr>;
                                })}
                                {f.netoTns !== null && f.netoTns !== undefined && <tr><td style={td}>Neto pagado</td><td style={{ ...td, textAlign: "right" }}>{money(f.netoAtlas)}</td><td style={{ ...td, textAlign: "right" }}>{money(f.netoTns)}</td><td style={{ ...td, textAlign: "right", fontWeight: 800, color: Math.abs(f.netoAtlas - f.netoTns) > tol ? K.red : K.green }}>{Math.abs(f.netoAtlas - f.netoTns) > tol ? money(f.netoAtlas - f.netoTns) : "✓"}</td></tr>}
                              </tbody>
                            </table>
                            {f.desc && <div style={{ fontSize: 11.5, color: K.slate, marginTop: 8 }}>Descuentos de ATLAS en el mes: salud {money(f.desc.eps)} · pensión {money(f.desc.pension)} · cobros {money(f.desc.cobros)} · deducciones {money(f.desc.deducciones)}</div>}
                          </td></tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {!filasVista.length && <tr><td colSpan={itemActivo ? 6 : 2 + ITEMS_CHECKLIST.length + 1} style={{ ...td, textAlign: "center", color: K.slate, padding: 30 }}>{itemActivo ? "Todos cuadran en este ítem ✔" : filtro === "revisar" ? "No hay trabajadores por revisar con esta tolerancia. 🎉" : "Nadie coincide con el filtro."}</td></tr>}
                </tbody>
              </table>
            </div>
            <div style={{ fontSize: 11, color: K.slate, marginTop: 8 }}>✔ cuadra con TNS · ⚠ se aleja más que la tolerancia · — no hay valor que comparar. ≈ Intereses: diferencia de método con TNS, no cuenta en «por revisar». Prima, auxilio y bonificaciones no se revisan en el checklist. Las provisiones pueden diferir unos pesos: TNS usa fracciones exactas (1/12, 15/360) y los intereses de cesantías los calcula con otro método. Los aportes del empleador se comparan solo en total porque TNS los contabiliza por entidad.</div>
          </div>
        </div>
      )}
    </div>
  );
}

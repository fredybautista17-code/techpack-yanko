// Pantalla «📊 Dashboard» de Motivos de Ausencia (Nómina → Novedades). La lógica está en ./ausencias-dashboard.js (con pruebas).
// Recibe de Nómina lo que ya existe: trabajadores, ausencias, y tres funciones que miden con las mismas reglas de Estadísticas de
// Permisos (turnos, descansos, festivos) y de Reposición de horas (cobro de permisos por horas).
import React, { useMemo, useState } from "react";
import {
  TIPOS_NOMINA, QUIEN_PAGA, DIAS_CORTO, rangoPeriodo, cubetasDelPeriodo, construirRegistros, asignarColores,
  kpis, agruparPorMotivo, serieTemporal, porDiaSemana, porArea, porTipoNomina, porPersona, ORDENES_PERSONA, avisos,
} from "./ausencias-dashboard";

const K = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF", seam: "#C8B8A2", tanInk: "#3A2F1E",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", blue: "#3D6B9E", blueBg: "#EBF1F7",
  amber: "#C47C1A", amberBg: "#FDF5E6", violet: "#7B5EA7", violetBg: "#F3EEF9", track: "#EFEAE1",
};
const PALETA = ["#0072B2", "#E69F00", "#009E73", "#CC79A7", "#56B4E9", "#D55E00", "#8E6BBF", "#8A8DA3"];
const COLOR_TIPO = { "Fiscal": { bg: K.ink, fg: "#fff" }, "Fiscal Destajo": { bg: K.seam, fg: K.tanInk }, "Destajo": { bg: K.blueBg, fg: K.blue } };
const CHIP_PAGA = { empresa: { bg: K.blueBg, fg: K.blue }, eps: { bg: K.greenBg, fg: K.green }, descuenta: { bg: K.redBg, fg: K.red }, cobra: { bg: K.amberBg, fg: K.amber }, ninguno: { bg: K.canvas, fg: K.slate } };

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("es-CO");
const fmtH = (n) => `${(Math.round((Number(n) || 0) * 10) / 10).toLocaleString("es-CO")} h`;
const fmtMoney = (n) => `$${fmt(n)}`;
const money = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1).replace(".", ",")} M` : fmtMoney(n));
const fmtFecha = (iso) => { const [y, m, d] = String(iso || "").split("-"); return d ? `${d}/${m}/${y}` : "—"; };
const mayus = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const nombreMes = (mes) => mayus(new Date(`${mes}-01T00:00:00`).toLocaleDateString("es-CO", { month: "long", year: "numeric" }).replace(" de ", " "));
const plural = (n, uno, varios) => (Number(n) === 1 ? uno : varios);
const mesMas = (mes, n) => { const [y, m] = mes.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const corto = (m) => (m === "Inconveniente de salud personal / familiar" ? "Salud personal / familiar" : m);

function Chip({ bg, fg, children, title }) {
  return <span title={title} style={{ display: "inline-block", padding: "2px 9px", borderRadius: 999, background: bg, color: fg, fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" }}>{children}</span>;
}
function ChipTipo({ tipo }) {
  const c = COLOR_TIPO[tipo] || { bg: K.canvas, fg: K.slate };
  return <Chip bg={c.bg} fg={c.fg}>{tipo}</Chip>;
}
function ChipRep({ r }) {
  if (!r.cobra) return null;
  if (r.estadoRep === "repuesta") return <Chip bg={K.greenBg} fg={K.green}>Repuesta</Chip>;
  if (r.estadoRep === "cobrada") return <Chip bg={K.canvas} fg={K.slate}>Ya cobrada</Chip>;
  if (r.estadoRep === "parcial") return <Chip bg={K.amberBg} fg={K.amber}>Parcial · faltan {fmtH(r.horasPorReponer)}</Chip>;
  return <Chip bg={K.redBg} fg={K.red}>Sin reponer</Chip>;
}
const panel = { background: K.white, border: `1px solid ${K.border}`, borderRadius: 14, padding: "16px 18px", minWidth: 0 };
const th = { padding: "9px 10px", color: K.seam, textAlign: "left", fontWeight: 700, fontSize: 10.5, whiteSpace: "nowrap", textTransform: "uppercase", letterSpacing: "0.04em" };
const td = { padding: "9px 10px", borderBottom: `1px solid ${K.border}`, verticalAlign: "middle", fontSize: 12.5 };
const seg = { display: "inline-flex", background: K.white, border: `1px solid ${K.border}`, borderRadius: 10, padding: 3, gap: 2, flexWrap: "wrap" };
const segBtn = (on) => ({ border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 700, padding: "7px 12px", borderRadius: 8, background: on ? K.ink : "transparent", color: on ? "#fff" : K.slate, display: "inline-flex", gap: 6, alignItems: "center" });
const contador = (on) => ({ fontSize: 11, padding: "1px 7px", borderRadius: 999, background: on ? "rgba(255,255,255,.2)" : K.track, color: on ? "#fff" : K.slate });
const selectStyle = { fontFamily: "inherit", fontSize: 13, border: `1px solid ${K.border}`, borderRadius: 8, padding: "8px 10px", background: K.white, color: K.ink, minHeight: 36 };

function Barras({ filas, color }) {
  const mx = Math.max(1, ...filas.map((f) => f.v));
  if (!filas.length) return <div style={{ color: K.slate, fontSize: 12.5 }}>Sin datos en este período.</div>;
  return (
    <div>
      {filas.map((f) => (
        <div key={f.n} style={{ display: "grid", gridTemplateColumns: "minmax(110px,1.5fr) 1.4fr auto", gap: 8, alignItems: "center", padding: "5px 0" }}>
          <div title={f.n} style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.n}</div>
          <div style={{ height: 8, background: K.track, borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${(f.v / mx) * 100}%`, height: "100%", background: color, borderRadius: "0 4px 4px 0" }} /></div>
          <div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{f.t}</div>
        </div>
      ))}
    </div>
  );
}

function GraficaApilada({ serie, colores, sel }) {
  const W = 640, H = 330, L = 44, R = 10, T = 18, B = 34;
  const iw = W - L - R, ih = H - T - B;
  const maxV = Math.max(8, ...serie.map((s) => s.total));
  const paso = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find((p) => maxV / p <= 5) || 5000;
  const ymax = Math.ceil(maxV / paso) * paso;
  const y = (v) => T + ih - (v / ymax) * ih;
  const bw = iw / Math.max(1, serie.length);
  const ticks = [];
  for (let t = 0; t <= ymax; t += paso) ticks.push(t);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Horas de ausencia por período y motivo" style={{ width: "100%", height: "auto", display: "block" }}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={K.border} strokeWidth="1" />
          <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={K.slate}>{t}</text>
        </g>
      ))}
      {serie.map((s, i) => {
        const x = L + i * bw + bw * 0.18, w = bw * 0.64;
        let acc = 0;
        return (
          <g key={s.cubeta.ini}>
            {Object.entries(s.porMotivo).sort((a, b) => a[0].localeCompare(b[0], "es")).map(([mot, h]) => {
              const y1 = y(acc + h), alto = y(acc) - y1; acc += h;
              return (
                <rect key={mot} x={x} y={y1} width={w} height={Math.max(alto, 1)} fill={colores[mot]} stroke={K.white} strokeWidth="2" opacity={sel && sel !== mot ? 0.22 : 1}>
                  <title>{`${corto(mot)} · ${s.cubeta.label}: ${fmtH(h)}`}</title>
                </rect>
              );
            })}
            {s.total > 0 && <text x={x + w / 2} y={y(s.total) - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill={K.ink}>{Math.round(s.total)}</text>}
            <text x={x + w / 2} y={H - 14} textAnchor="middle" fontSize="11" fill={K.slate}>{s.cubeta.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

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

export default function DashboardAusenciasView({ trabajadores, ausencias, medir, cobro, valorHoraDe, mostrarDinero = true, hoyISO = "" }) {
  const [modo, setModo] = useState("mes");
  const [mes, setMes] = useState((hoyISO || new Date().toISOString()).slice(0, 7));
  const [empresa, setEmpresa] = useState("");
  const [area, setArea] = useState("");
  const [tipo, setTipo] = useState("");
  const [vista, setVista] = useState("motivo");
  const [sel, setSel] = useState("");
  const [q, setQ] = useState("");
  const [orden, setOrden] = useState("cantidad");
  const [incluirSin, setIncluirSin] = useState(false);
  const [abiertos, setAbiertos] = useState({});

  const activos = useMemo(() => (trabajadores || []).filter((t) => t.activo !== false), [trabajadores]);
  const areas = useMemo(() => [...new Set((trabajadores || []).map((t) => t.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")), [trabajadores]);
  const colores = useMemo(() => asignarColores((ausencias || []).map((a) => a.motivo || "Sin motivo"), PALETA), [ausencias]);

  const { desde, hasta } = rangoPeriodo(modo, mes);
  const cubetas = useMemo(() => cubetasDelPeriodo(modo, desde, hasta), [modo, desde, hasta]);
  const regsTodos = useMemo(
    () => construirRegistros(ausencias, trabajadores, { desde, hasta, cubetas, medir, cobro, valorHoraDe }),
    [ausencias, trabajadores, desde, hasta, cubetas, medir, cobro, valorHoraDe]
  );
  const filtraEA = (r) => (!empresa || r.empresa === empresa) && (!area || r.area === area);
  const regsBase = regsTodos.filter(filtraEA);
  const regs = tipo ? regsBase.filter((r) => r.tipoNomina === tipo) : regsBase;
  const roster = activos.filter((t) => (!empresa || String(t.empleador || "").toUpperCase() === empresa) && (!area || t.area === area));
  const rosterTipo = tipo ? roster.filter((t) => t.tipoNomina === tipo) : roster;

  const k = kpis(regs);
  const av = avisos(regs);
  const porMotivo = agruparPorMotivo(regs);
  const maxH = Math.max(1, ...porMotivo.map((m) => m.horas));
  const tipos = porTipoNomina(regsBase, roster);
  const regsSel = sel ? regs.filter((r) => r.motivo === sel) : regs;
  const serie = serieTemporal(regs, cubetas);
  const motivosPresentes = [...new Set(regs.map((r) => r.motivo))].sort((a, b) => a.localeCompare(b, "es"));
  const colorSel = sel ? colores[sel] : PALETA[0];

  const personasSel = (() => {
    const m = new Map();
    regsSel.forEach((r) => { const kk = r.trabajadorId || r.nombre; const o = m.get(kk) || { n: r.nombre, c: 0, h: 0 }; o.c++; o.h += r.horas; m.set(kk, o); });
    return [...m.values()].sort((a, b) => b.c - a.c || b.h - a.h).slice(0, 7).map((o) => ({ n: o.n, v: o.c, t: `${o.c} × · ${fmtH(o.h)}${o.c >= 3 ? " · repite" : ""}` }));
  })();
  const dias = porDiaSemana(regsSel);
  const diasOrden = [1, 2, 3, 4, 5, 6].concat(dias[0] > 0 ? [0] : []);
  const maxDia = Math.max(1, ...diasOrden.map((d) => dias[d]));
  const areasSel = porArea(regsSel).map((a) => ({ n: a.area, v: a.horas, t: fmtH(a.horas) }));
  const ultimas = regsSel.slice().sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio)).slice(0, 7);
  const fiscales = porMotivo.filter((m) => m.fiscal);

  const personas = porPersona(regs, rosterTipo, { incluirSin })
    .filter((p) => !q.trim() || p.nombre.toLowerCase().includes(q.trim().toLowerCase()))
    .sort(ORDENES_PERSONA[orden] || ORDENES_PERSONA.cantidad);
  const conNovedad = new Set(regs.map((r) => r.trabajadorId || `n:${r.nombre}`)).size;

  function exportar() {
    const cab = ["Persona", "Tipo de nómina", "Área", "Empresa", "Motivo", "Desde", "Hasta", "Horario", "Horas", "Días", "Reposición", "Horas sin reponer"];
    const filas = regs.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, "es") || a.fechaInicio.localeCompare(b.fechaInicio)).map((r) => [
      r.nombre, r.tipoNomina, r.area, r.empresa, r.motivo, r.fechaInicio, r.fechaFin, r.parcial ? `${r.horaInicio}-${r.horaFin}` : "", String(r.horas).replace(".", ","), r.dias,
      r.estadoRep === "repuesta" ? "Repuesta" : r.estadoRep === "parcial" ? "Parcial" : r.estadoRep === "sin" ? "Sin reponer" : r.estadoRep === "cobrada" ? "Ya cobrada" : "", String(r.horasPorReponer).replace(".", ","),
    ]);
    bajar(`novedades-ausencias-${desde}_${hasta}.csv`, csvDe([cab, ...filas]));
  }

  const kpiCard = (label, valor, sub, alerta) => (
    <div style={{ background: K.white, border: `1px solid ${K.border}`, borderRadius: 14, padding: "14px 16px" }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: K.slate, letterSpacing: "0.04em", textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 900, color: alerta ? K.red : K.ink, margin: "6px 0 2px", lineHeight: 1.1 }}>{valor}</div>
      <div style={{ fontSize: 11.5, color: K.slate, fontWeight: 600 }}>{sub}</div>
    </div>
  );
  const aviso = (color, bg, ic, texto) => (
    <div style={{ background: bg, color, borderRadius: 12, padding: "12px 14px", fontSize: 13, display: "flex", gap: 10, alignItems: "flex-start" }}>
      <span style={{ background: color, color: bg, width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 800, flex: "none" }}>{ic}</span>
      <span>{texto}</span>
    </div>
  );
  const etiquetaPeriodo = modo === "mes" ? nombreMes(mes) : modo === "trimestre" ? `${cubetas[0] ? cubetas[0].label : ""} – ${cubetas[cubetas.length - 1] ? cubetas[cubetas.length - 1].label : ""} ${mes.slice(0, 4)}` : mes.slice(0, 4);

  return (
    <div>
      <style>{".ad-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:14px}@media (max-width:1000px){.ad-grid{grid-template-columns:minmax(0,1fr)}}"}</style>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4, background: K.white, border: `1px solid ${K.border}`, borderRadius: 10, padding: 4 }}>
          <button onClick={() => setMes(mesMas(mes, modo === "mes" ? -1 : modo === "trimestre" ? -3 : -12))} aria-label="Período anterior" style={{ border: "none", background: "transparent", fontSize: 16, padding: "4px 10px", cursor: "pointer", color: K.slate }}>‹</button>
          <b style={{ minWidth: 150, textAlign: "center", fontSize: 14 }}>{etiquetaPeriodo}</b>
          <button onClick={() => setMes(mesMas(mes, modo === "mes" ? 1 : modo === "trimestre" ? 3 : 12))} aria-label="Período siguiente" style={{ border: "none", background: "transparent", fontSize: 16, padding: "4px 10px", cursor: "pointer", color: K.slate }}>›</button>
        </div>
        <div style={seg} role="group" aria-label="Alcance del período">
          {[["mes", "Mes"], ["trimestre", "Trimestre"], ["anio", "Año"]].map(([v, l]) => <button key={v} type="button" onClick={() => setModo(v)} style={segBtn(modo === v)}>{l}</button>)}
        </div>
        <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 10.5, fontWeight: 700, color: K.slate, textTransform: "uppercase", letterSpacing: "0.05em" }}>Empresa
          <select value={empresa} onChange={(e) => setEmpresa(e.target.value)} style={selectStyle}><option value="">Yanko e Indutex</option><option value="YANKO">Yanko</option><option value="INDUTEX">Indutex</option></select>
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 10.5, fontWeight: 700, color: K.slate, textTransform: "uppercase", letterSpacing: "0.05em" }}>Área
          <select value={area} onChange={(e) => setArea(e.target.value)} style={selectStyle}><option value="">Todas las áreas</option>{areas.map((a) => <option key={a} value={a}>{a}</option>)}</select>
        </label>
        <div style={{ marginLeft: "auto" }}><button type="button" onClick={exportar} style={{ ...selectStyle, cursor: "pointer", fontWeight: 700 }}>⬇ Exportar novedades (CSV)</button></div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <div style={seg} role="group" aria-label="Tipo de nómina">
          {[["", "Todos los tipos", new Set(regsBase.map((r) => r.trabajadorId || `n:${r.nombre}`)).size]].concat(TIPOS_NOMINA.map((t) => [t, t, new Set(regsBase.filter((r) => r.tipoNomina === t).map((r) => r.trabajadorId || `n:${r.nombre}`)).size])).map(([v, l, n]) => (
            <button key={v || "todos"} type="button" onClick={() => setTipo(v)} style={segBtn(tipo === v)}>{l} <span style={contador(tipo === v)}>{n}</span></button>
          ))}
        </div>
        <div style={seg} role="group" aria-label="Vista">
          <button type="button" onClick={() => setVista("motivo")} style={segBtn(vista === "motivo")}>📊 Por motivo</button>
          <button type="button" onClick={() => setVista("persona")} style={segBtn(vista === "persona")}>👥 Personas con novedad</button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, marginBottom: 14 }}>
        {kpiCard("Ausencias registradas", fmt(k.ausencias), `en ${fmt(k.personas)} ${k.personas === 1 ? "persona" : "personas"}`)}
        {kpiCard("Horas ausentes", fmtH(k.horas), `≈ ${fmt(k.diasEquivalentes)} días de trabajo`)}
        {mostrarDinero
          ? kpiCard("Lo que paga la empresa", money(k.costoEmpresa), `${fmtH(k.horasEmpresa)} de vacaciones y licencias remuneradas (aprox.)`)
          : kpiCard("Pagadas por la empresa", fmtH(k.horasEmpresa), "vacaciones y licencias remuneradas")}
        {kpiCard("Horas por reponer o cobrar", fmtH(k.horasPorReponer), mostrarDinero ? `≈ ${money(k.valorPorReponer)} a descontar` : "de permisos por horas", k.horasPorReponer > 0)}
        {kpiCard("Incapacidades", `${fmt(k.incapDias)} ${plural(k.incapDias, "día", "días")}`, `${fmt(k.incapPersonas)} ${k.incapPersonas === 1 ? "persona" : "personas"}`)}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 12, marginBottom: 14 }}>
        {av.motivoTop && aviso(K.blue, K.blueBg, "1", <span><b>{corto(av.motivoTop.motivo)}</b> es el motivo que más horas pesa: {fmtH(av.motivoTop.horas)} ({av.motivoTop.pct} % del total).</span>)}
        {aviso(K.amber, K.amberBg, "!", <span><b>{av.pctSinReponer} %</b> de las horas de permiso sigue sin reponerse ni cobrarse ({fmtH(av.horasSinReponer)}).</span>)}
        {aviso(av.reincidentes > 2 ? K.red : K.amber, av.reincidentes > 2 ? K.redBg : K.amberBg, "!", <span><b>{av.reincidentes} {av.reincidentes === 1 ? "persona" : "personas"}</b> con 3 o más permisos por horas en el período. <b>{av.lunesViernes} %</b> de las ausencias empiezan lunes o viernes.</span>)}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 12, marginBottom: 14 }}>
        {tipos.map((t) => (
          <button key={t.tipo} type="button" onClick={() => setTipo(tipo === t.tipo ? "" : t.tipo)} style={{ textAlign: "left", fontFamily: "inherit", color: K.ink, background: K.white, border: `1px solid ${tipo === t.tipo ? K.seam : K.border}`, boxShadow: tipo === t.tipo ? `0 0 0 2px ${K.seam}` : "none", borderRadius: 14, padding: "14px 16px", cursor: "pointer", display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}><ChipTipo tipo={t.tipo} /><span style={{ color: K.slate }}>{t.trabajadores} trabajadores</span></div>
            <div style={{ fontSize: 26, fontWeight: 800 }}>{t.conNovedad} <small style={{ fontSize: 12.5, fontWeight: 600, color: K.slate }}>con novedad · {t.pct} %</small></div>
            <div style={{ height: 8, background: K.track, borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${Math.min(100, t.pct)}%`, height: "100%", background: PALETA[0] }} /></div>
            {[["Ausencias", fmt(t.ausencias)], ["Horas ausentes", fmtH(t.horas)], ["Sin reponer", fmtH(t.horasPorReponer)], ["Días con efecto fiscal", fmt(t.diasFiscales)], ["Motivo principal", t.motivoPrincipal ? corto(t.motivoPrincipal) : "—"]].map(([a, b]) => (
              <div key={a} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12.5, color: K.slate, borderTop: `1px solid ${K.border}`, paddingTop: 5 }}><span>{a}</span><b style={{ color: K.ink, textAlign: "right" }}>{b}</b></div>
            ))}
          </button>
        ))}
      </div>

      {vista === "motivo" && (
        <div>
          <div className="ad-grid" style={{ marginBottom: 14 }}>
            <div style={panel}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>Peso de cada motivo</div>
              <div style={{ fontSize: 12.5, color: K.slate, margin: "2px 0 12px" }}>Clic en un motivo para ver su detalle abajo. Las horas salen del turno de cada persona, sin descansos ni festivos.</div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
                  <thead><tr style={{ background: K.ink }}>{["Motivo", "Registros", "Pers.", "Horas", "Quién paga", "Sin reponer", "Fiscal"].map((c, i) => <th key={c} style={{ ...th, textAlign: i === 1 || i === 2 || i === 5 ? "right" : "left", borderRadius: i === 0 ? "8px 0 0 0" : i === 6 ? "0 8px 0 0" : 0 }}>{c}</th>)}</tr></thead>
                  <tbody>
                    {porMotivo.map((m) => {
                      const on = sel === m.motivo;
                      return (
                        <tr key={m.motivo} onClick={() => setSel(on ? "" : m.motivo)} style={{ cursor: "pointer", background: on ? "#EFE6D8" : "transparent", opacity: sel && !on ? 0.55 : 1 }}>
                          <td style={td}><span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: colores[m.motivo], flex: "none" }} />{corto(m.motivo)}</span></td>
                          <td style={{ ...td, textAlign: "right" }}>{m.ausencias}</td>
                          <td style={{ ...td, textAlign: "right" }}>{m.personas}</td>
                          <td style={td}><span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 130 }}><span style={{ flex: 1, height: 8, background: K.track, borderRadius: 4, overflow: "hidden" }}><span style={{ display: "block", width: `${(m.horas / maxH) * 100}%`, height: "100%", background: colores[m.motivo] }} /></span><b style={{ minWidth: 44, textAlign: "right" }}>{fmt(m.horas)}</b></span></td>
                          <td style={td}><Chip bg={CHIP_PAGA[m.paga].bg} fg={CHIP_PAGA[m.paga].fg}>{QUIEN_PAGA[m.paga]}</Chip></td>
                          <td style={{ ...td, textAlign: "right" }}>{m.paga === "cobra" ? (m.horasPorReponer ? <b>{fmtH(m.horasPorReponer)}</b> : <span style={{ color: K.slate }}>0</span>) : <span style={{ color: K.slate }}>—</span>}</td>
                          <td style={td}>{m.fiscal ? <Chip bg={K.ink} fg="#fff">Sí · TNS</Chip> : <span style={{ color: K.slate }}>No</span>}</td>
                        </tr>
                      );
                    })}
                    {!porMotivo.length && <tr><td colSpan={7} style={{ ...td, textAlign: "center", color: K.slate, padding: 30 }}>No hay ausencias en este período.</td></tr>}
                  </tbody>
                  {porMotivo.length > 0 && <tfoot><tr style={{ background: K.canvas, fontWeight: 800 }}><td style={td}>Total</td><td style={{ ...td, textAlign: "right" }}>{k.ausencias}</td><td style={td} /><td style={td}>{fmtH(k.horas)}</td><td style={td} /><td style={{ ...td, textAlign: "right" }}>{fmtH(k.horasPorReponer)}</td><td style={td} /></tr></tfoot>}
                </table>
              </div>
            </div>
            <div style={panel}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>{modo === "mes" ? "Evolución por semana" : "Evolución por mes"}</div>
              <div style={{ fontSize: 12.5, color: K.slate, margin: "2px 0 8px" }}>Horas de ausencia por motivo. Clic en la leyenda para resaltar uno.</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 12px", marginBottom: 8 }}>
                {motivosPresentes.map((m) => (
                  <button key={m} type="button" onClick={() => setSel(sel === m ? "" : m)} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "inherit", fontSize: 12, color: K.slate, background: "none", border: "none", padding: "2px 4px", cursor: "pointer", opacity: sel && sel !== m ? 0.4 : 1 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: colores[m] }} />{corto(m)}
                  </button>
                ))}
              </div>
              <GraficaApilada serie={serie} colores={colores} sel={sel} />
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, margin: "4px 0 10px" }}>
            <div style={{ fontWeight: 800, fontSize: 17 }}>Detalle: {sel ? corto(sel) : "todos los motivos"}</div>
            {sel && <button type="button" onClick={() => setSel("")} style={{ fontFamily: "inherit", fontSize: 12.5, fontWeight: 700, border: `1px solid ${K.border}`, background: K.white, borderRadius: 999, padding: "4px 12px", cursor: "pointer" }}>Ver todos los motivos</button>}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 14, marginBottom: 14 }}>
            <div style={panel}><div style={{ fontWeight: 800, fontSize: 15 }}>Quiénes lo usan más</div><div style={{ fontSize: 12.5, color: K.slate, margin: "2px 0 10px" }}>Por número de ausencias</div><Barras filas={personasSel} color={colorSel} /></div>
            <div style={panel}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>Día de la semana</div><div style={{ fontSize: 12.5, color: K.slate, margin: "2px 0 10px" }}>Cuántas ausencias empiezan cada día</div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 130, paddingTop: 10 }}>
                {diasOrden.map((d) => (
                  <div key={d} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%", gap: 4 }}>
                    <div style={{ fontSize: 12, fontWeight: 700 }}>{dias[d]}</div>
                    <div style={{ width: "100%", height: Math.max(2, (dias[d] / maxDia) * 86), background: colorSel, opacity: d === 1 || d === 5 ? 1 : 0.6, borderRadius: "4px 4px 0 0" }} />
                    <div style={{ fontSize: 11.5, color: K.slate }}>{DIAS_CORTO[d]}</div>
                  </div>
                ))}
              </div>
            </div>
            <div style={panel}><div style={{ fontWeight: 800, fontSize: 15 }}>Por área</div><div style={{ fontSize: 12.5, color: K.slate, margin: "2px 0 10px" }}>Horas de ausencia</div><Barras filas={areasSel} color={colorSel} /></div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 14 }}>
            <div style={panel}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>Últimas ausencias</div><div style={{ fontSize: 12.5, color: K.slate, margin: "2px 0 8px" }}>Las mismas del Registro, filtradas por tu selección</div>
              {ultimas.map((r) => (
                <div key={r.id} style={{ display: "grid", gridTemplateColumns: "78px 1fr auto", gap: 8, padding: "7px 0", borderBottom: `1px solid ${K.border}`, fontSize: 12.5, alignItems: "center" }}>
                  <span style={{ color: K.slate }}>{fmtFecha(r.fechaInicio)}</span>
                  <span style={{ minWidth: 0 }}><b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.nombre}</b><span style={{ color: K.slate, fontSize: 11.5 }}><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: colores[r.motivo], marginRight: 5 }} />{corto(r.motivo)} · {r.area}</span></span>
                  <b>{r.parcial ? fmtH(r.horas) : `${r.dias} d`}</b>
                </div>
              ))}
              {!ultimas.length && <div style={{ color: K.slate, fontSize: 12.5 }}>Sin ausencias.</div>}
            </div>
            <div style={panel}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>Lo que mueve la nómina fiscal</div><div style={{ fontSize: 12.5, color: K.slate, margin: "2px 0 10px" }}>Estos motivos cambian salario, auxilio y provisiones: son los que la auditoría contrasta con TNS.</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10 }}>
                {fiscales.map((m) => (
                  <div key={m.motivo} style={{ border: `1px solid ${K.border}`, borderRadius: 10, padding: 12 }}>
                    <div style={{ fontWeight: 800, display: "flex", alignItems: "center", gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: colores[m.motivo] }} />{m.motivo}</div>
                    <div style={{ fontSize: 22, fontWeight: 800, margin: "4px 0" }}>{fmt(m.dias)} {plural(m.dias, "día", "días")}</div>
                    <div style={{ fontSize: 12, color: K.slate }}>{m.ausencias} {m.ausencias === 1 ? "registro" : "registros"} · {m.personas} {m.personas === 1 ? "persona" : "personas"}</div>
                  </div>
                ))}
                {!fiscales.length && <div style={{ color: K.slate, fontSize: 12.5 }}>Ningún motivo fiscal en este período.</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {vista === "persona" && (
        <div style={panel}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "space-between", alignItems: "flex-end", marginBottom: 12 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15 }}>Personas con novedad</div>
              <div style={{ fontSize: 12.5, color: K.slate }}><b>{conNovedad} {conNovedad === 1 ? "persona" : "personas"}</b> con novedad de {rosterTipo.length} trabajadores ({rosterTipo.length ? Math.round((conNovedad / rosterTipo.length) * 100) : 0} %) · {etiquetaPeriodo}{tipo ? ` · ${tipo}` : ""}</div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre…" aria-label="Buscar por nombre" style={{ ...selectStyle, minWidth: 200 }} />
              <select value={orden} onChange={(e) => setOrden(e.target.value)} aria-label="Ordenar" style={selectStyle}>
                <option value="cantidad">Más novedades</option><option value="horas">Más horas</option><option value="fiscal">Más efecto fiscal</option><option value="reponer">Más horas sin reponer</option><option value="nombre">Nombre (A–Z)</option>
              </select>
              <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, color: K.slate, fontWeight: 600 }}><input type="checkbox" checked={incluirSin} onChange={(e) => setIncluirSin(e.target.checked)} /> Incluir sin novedad</label>
            </div>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
              <thead><tr style={{ background: K.ink }}>{["Persona", "Tipo de nómina", "Novedades", "Horas", "Motivos", "Sin reponer", "Fiscal"].map((c, i) => <th key={c} style={{ ...th, textAlign: i === 2 || i === 3 || i === 5 ? "right" : "left", borderRadius: i === 0 ? "8px 0 0 0" : i === 6 ? "0 8px 0 0" : 0 }}>{c}</th>)}</tr></thead>
              <tbody>
                {personas.map((p) => {
                  const abierto = !!abiertos[p.clave];
                  return (
                    <React.Fragment key={p.clave}>
                      <tr onClick={() => setAbiertos({ ...abiertos, [p.clave]: !abierto })} style={{ cursor: "pointer", background: abierto ? "#EFE6D8" : "transparent" }}>
                        <td style={td}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ color: K.slate, width: 12 }}>{abierto ? "▾" : "▸"}</span><span><b>{p.nombre}</b><span style={{ display: "block", fontSize: 11.5, color: K.slate }}>{p.area}{p.empresa ? ` · ${p.empresa}` : ""}</span></span></span></td>
                        <td style={td}><ChipTipo tipo={p.tipoNomina} /></td>
                        <td style={{ ...td, textAlign: "right" }}>{p.cantidad ? <b>{p.cantidad}</b> : <span style={{ color: K.slate }}>0</span>}</td>
                        <td style={{ ...td, textAlign: "right" }}>{p.horas ? fmtH(p.horas) : <span style={{ color: K.slate }}>—</span>}</td>
                        <td style={td}>{p.cantidad ? <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{Object.entries(p.motivos).sort((a, b) => b[1] - a[1]).map(([m, n]) => <span key={m} title={m} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 600, background: K.canvas, border: `1px solid ${K.border}`, borderRadius: 999, padding: "2px 8px", whiteSpace: "nowrap" }}><span style={{ width: 8, height: 8, borderRadius: 2, background: colores[m] }} />{corto(m)} ×{n}</span>)}</span> : <span style={{ color: K.slate }}>Sin novedad</span>}</td>
                        <td style={{ ...td, textAlign: "right" }}>{p.horasPorReponer ? <b>{fmtH(p.horasPorReponer)}</b> : <span style={{ color: K.slate }}>—</span>}</td>
                        <td style={td}>{p.diasFiscales ? <Chip bg={K.ink} fg="#fff">{fmt(p.diasFiscales)} d · TNS</Chip> : <span style={{ color: K.slate }}>—</span>}</td>
                      </tr>
                      {abierto && (
                        <tr><td colSpan={7} style={{ ...td, background: K.canvas, padding: "10px 14px 14px 36px" }}>
                          {p.novedades.length ? p.novedades.map((r) => (
                            <div key={r.id} style={{ display: "grid", gridTemplateColumns: "110px 1.6fr 70px 1fr", gap: 8, padding: "6px 0", borderBottom: `1px solid ${K.border}`, fontSize: 12.5, alignItems: "center" }}>
                              <span style={{ color: K.slate }}>{DIAS_CORTO[r.dow]} {fmtFecha(r.fechaInicio)}{r.fechaFin !== r.fechaInicio ? ` → ${fmtFecha(r.fechaFin)}` : ""}</span>
                              <span><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: colores[r.motivo], marginRight: 6 }} />{r.motivo}{r.parcial ? ` · ${r.horaInicio}–${r.horaFin}` : ""}</span>
                              <b>{r.parcial ? fmtH(r.horas) : `${r.dias} d`}</b>
                              <span>{r.cobra ? <ChipRep r={r} /> : r.fiscal ? <Chip bg={K.ink} fg="#fff">Contrastar con TNS</Chip> : null}</span>
                            </div>
                          )) : <span style={{ color: K.slate }}>Sin novedades en el período.</span>}
                        </td></tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {!personas.length && <tr><td colSpan={7} style={{ ...td, textAlign: "center", color: K.slate, padding: 30 }}>Nadie coincide con los filtros.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

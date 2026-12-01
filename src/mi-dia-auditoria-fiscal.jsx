// ─── MI DÍA: AUDITORÍA DE NÓMINA FISCAL (ATLAS vs TNS) ───────────────────────────────────────────────────────────────────────────────────────────
// (2026-12-01, a pedido de Fredy) Tarjeta `auditoria_fiscal` de «Mi Día». No consulta nada al abrir: se carga con el botón «Cargar auditoría»
// (mes anterior por defecto, Yanko e Indutex) y muestra solo lo que no cuadra, con el checklist de los 5 ítems de TNS (Sueldo, Vacaciones,
// Cesantías, Intereses y Ausencias). Usa la misma lógica de Nómina → Comparar con TNS → Auditoría (./auditoria-nomina-tns). SOLO LEE.
import React, { useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { ITEMS_CHECKLIST, auditarMesEmpresa, filasPorRevisar } from "./auditoria-nomina-tns";
import { MOTIVOS_FISCALES } from "./ausencias-dashboard";
import { medirAusenciaEnRango } from "./modulo-nomina";

const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF", seam: "#C8B8A2",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", blue: "#3D6B9E", blueBg: "#EBF1F7", amber: "#C47C1A", amberBg: "#FDF5E6", violet: "#7B5EA7", violetBg: "#F3EEF9",
};
const EMPRESAS = [["yanko", "Yanko"], ["indutex", "Indutex"]];
const TOLERANCIA = 200;
const money = (n) => `${Number(n) < 0 ? "-" : ""}$${Math.round(Math.abs(Number(n) || 0)).toLocaleString("es-CO")}`;
const mayus = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const nombreMes = (mes) => mayus(new Date(`${mes}-01T00:00:00`).toLocaleDateString("es-CO", { month: "long", year: "numeric" }).replace(" de ", " "));
const mesAnterior = () => { const h = new Date(); const d = new Date(h.getFullYear(), h.getMonth() - 1, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const ESTADO = { revisar: ["Revisar", C.amberBg, C.amber], soloTns: ["Solo TNS", C.violetBg, C.violet], soloAtlas: ["Solo ATLAS", C.blueBg, C.blue] };
const pill = (bg, fg) => ({ display: "inline-block", padding: "2px 10px", borderRadius: 999, background: bg, color: fg, fontSize: 11.5, fontWeight: 800, whiteSpace: "nowrap" });
const caja = { background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, padding: "16px 18px" };
const NIVEL = { alto: C.red, medio: C.amber, info: C.blue };

// Lee de Firestore (una sola vez) lo que necesita la auditoría. Las quincenas se piden solo del mes.
async function leerDatos(db, mes) {
  const todo = async (nombre) => (await getDocs(collection(db, nombre))).docs.map((d) => ({ ...d.data(), id: d.id }));
  const quincenas = await getDocs(query(collection(db, "nomina_fiscal_liquidaciones"), where("periodoId", ">=", `${mes}-Q`), where("periodoId", "<=", `${mes}-Q~`)));
  const [trabajadores, ausencias, areasNomina, turnos] = await Promise.all([todo("nomina_trabajadores"), todo("nomina_ausencias"), todo("nomina_areas"), todo("nomina_turnos")]);
  return { trabajadores, ausencias, areasNomina, turnos, liquidacionesF: quincenas.docs.map((d) => ({ ...d.data(), id: d.id })) };
}

function Casillas({ fila }) {
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4 }}>
      {ITEMS_CHECKLIST.filter((i) => !i.informativo).map((i) => {
        if (fila.diag.items?.[i.key] !== "mal") return null;
        const x = fila.difs?.[i.key];
        return <span key={i.key} title={`ATLAS ${money(x.a)} · TNS ${money(x.t)}`} style={pill(C.redBg, C.red)}>⚠ {i.label} {money(x.d)}</span>;
      })}
    </span>
  );
}

function Kpi({ label, valor, color, bg, sub }) {
  return (
    <div style={{ background: bg, borderRadius: 12, padding: "12px 16px", border: `1px solid ${color}22`, minWidth: 120, flex: "1 1 120px" }}>
      <div style={{ fontSize: 22, fontWeight: 900, color, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{valor}</div>
      <div style={{ fontSize: 11, color: C.slate, marginTop: 4, fontWeight: 600 }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color, fontWeight: 700, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function TarjetaChecklist({ c }) {
  const comparables = c.ok + c.mal;
  const sin = !comparables;
  const todoOk = !sin && c.mal === 0;
  const color = sin ? C.slate : todoOk ? C.green : C.amber;
  const bg = sin ? C.canvas : todoOk ? C.greenBg : C.amberBg;
  return (
    <div style={{ background: bg, border: `1px solid ${color}33`, borderRadius: 12, padding: "12px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <b style={{ fontSize: 13.5, color: C.ink }}>{c.label}</b>
        <span style={{ fontSize: 16, color }}>{sin ? "—" : todoOk ? "✔" : "⚠"}</span>
      </div>
      {sin ? <div style={{ fontSize: 12, color: C.slate, marginTop: 6 }}>Nada para comparar este mes</div> : (
        <>
          <div style={{ fontSize: 20, fontWeight: 900, color, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{c.ok} <span style={{ fontSize: 12, fontWeight: 700, color: C.slate }}>de {comparables} cuadran</span></div>
          <div style={{ height: 6, borderRadius: 4, background: "#EFEAE1", marginTop: 6, overflow: "hidden" }}><div style={{ width: `${(c.ok / comparables) * 100}%`, height: "100%", background: C.green }} /></div>
          {c.mal > 0 && (c.informativo
            ? <div style={{ fontSize: 11.5, color: C.amber, fontWeight: 700, marginTop: 5 }}>Diferencia de método con TNS · no cuenta en «por revisar»</div>
            : <div style={{ fontSize: 11.5, color: C.red, fontWeight: 700, marginTop: 5 }}>{c.mal} por revisar</div>)}
        </>
      )}
    </div>
  );
}

function TarjetaEmpresa({ nombre, mes, r }) {
  const [todos, setTodos] = useState(false);
  if (r.error) return <div style={caja}><b>{nombre}</b><div style={{ color: C.red, fontSize: 13, marginTop: 6 }}>❌ {r.error}</div></div>;
  const filas = filasPorRevisar(r);
  const visibles = todos ? filas : filas.slice(0, 8);
  const estadoGeneral = r.sinDatosTns
    ? <span style={pill(C.amberBg, C.amber)}>TNS aún no contabiliza {nombreMes(mes)}</span>
    : r.sinLiquidacionesAtlas && !r.soloTns
      ? <span style={pill(C.blueBg, C.blue)}>ATLAS sin quincenas liquidadas</span>
      : filas.length ? <span style={pill(C.amberBg, C.amber)}>{filas.length} por revisar</span> : <span style={pill(C.greenBg, C.green)}>✔ Cuadra</span>;
  const difMala = Math.abs(r.difDecisiva) > TOLERANCIA;
  return (
    <div style={caja}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: C.ink }}>{nombre} <span style={{ fontSize: 12, fontWeight: 500, color: C.slate }}>· {nombreMes(mes)}</span></div>
        {estadoGeneral}
      </div>

      {r.sinDatosTns ? (
        <div style={{ fontSize: 13, color: C.slate, marginTop: 10 }}>
          {r.total ? <>ATLAS liquidó la Nómina Fiscal de <b>{r.total}</b> {r.total === 1 ? "trabajador" : "trabajadores"} ({money(r.totalAtlas)}), pero TNS todavía no tiene este mes. Cuando lo cierren, pulsa «Actualizar».</> : "TNS todavía no tiene este mes y ATLAS tampoco tiene quincenas liquidadas."}
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
            <Kpi label="Cuadran" valor={r.cuadran} color={C.green} bg={C.greenBg} />
            <Kpi label="Por revisar" valor={r.revisar} color={C.amber} bg={C.amberBg} />
            <Kpi label="Solo TNS" valor={r.soloTns} color={C.violet} bg={C.violetBg} />
            <Kpi label="Solo ATLAS" valor={r.soloAtlas} color={C.blue} bg={C.blueBg} />
            <Kpi label="Diferencia total (sin intereses)" valor={money(r.difDecisiva)} color={difMala ? C.red : C.green} bg={difMala ? C.redBg : C.greenBg} sub={`ATLAS ${money(r.atlasDecisivo)} · TNS ${money(r.tnsDecisivo)}`} />
          </div>

          <div style={{ fontWeight: 800, fontSize: 14.5, color: C.ink, margin: "16px 0 8px" }}>Checklist por ítem</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
            {r.checklist.map((c) => <TarjetaChecklist key={c.key} c={c} />)}
          </div>

          {!filas.length ? (
            <div style={{ background: C.greenBg, color: C.green, borderRadius: 10, padding: "10px 14px", fontSize: 13, fontWeight: 700, marginTop: 14 }}>Todo cuadra en {nombreMes(mes)} ✔ ({r.cuadran} {r.cuadran === 1 ? "trabajador" : "trabajadores"})</div>
          ) : (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontWeight: 800, fontSize: 14.5, color: C.ink, marginBottom: 2 }}>Lo que no cuadra</div>
              {visibles.map((f) => {
                const [et, bg, fg] = ESTADO[f.diag.estado] || ESTADO.revisar;
                const causa = f.diag.causas?.[0];
                return (
                  <div key={f.id} style={{ padding: "10px 0", borderTop: `1px solid ${C.border}` }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={pill(bg, fg)}>{et}</span>
                      <b style={{ fontSize: 13.5 }}>{f.nombre}</b>
                      <span style={{ fontSize: 11.5, color: C.slate }}>{f.cedula || "sin cédula"}</span>
                      {f.diag.estado === "revisar" && <Casillas fila={f} />}
                    </div>
                    {causa && <div style={{ fontSize: 12, color: NIVEL[causa.nivel] || C.slate, marginTop: 4 }}>{causa.texto}</div>}
                  </div>
                );
              })}
              {filas.length > 8 && <button type="button" onClick={() => setTodos(!todos)} style={{ marginTop: 8, background: "transparent", border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit", fontWeight: 700, fontSize: 12.5, color: C.ink }}>{todos ? "Ver menos" : `Ver los ${filas.length}`}</button>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function AuditoriaFiscalMiDia({ db }) {
  const [mes, setMes] = useState(mesAnterior());
  const [estado, setEstado] = useState("inicial"); // inicial | cargando | listo
  const [progreso, setProgreso] = useState("");
  const [resultados, setResultados] = useState({});
  const [mesCargado, setMesCargado] = useState("");
  const [errorGeneral, setErrorGeneral] = useState("");

  async function cargar() {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) { setErrorGeneral("Elige un mes válido."); return; }
    setEstado("cargando"); setErrorGeneral(""); setResultados({});
    try {
      setProgreso("Leyendo la nómina de ATLAS…");
      const d = await leerDatos(db, mes);
      const llamar = httpsCallable(getFunctions(), "probarBalanceTNS", { timeout: 120000 });
      const medir = (a, ini, fin) => medirAusenciaEnRango(a, { trabajadores: d.trabajadores, areasNomina: d.areasNomina, turnos: d.turnos }, ini, fin);
      const nuevo = {};
      for (const [emp, etiqueta] of EMPRESAS) {
        setProgreso(`Consultando TNS · ${etiqueta}…`);
        try {
          nuevo[emp] = await auditarMesEmpresa({ llamar, empresa: emp, mes, trabajadores: d.trabajadores, liquidacionesF: d.liquidacionesF, ausencias: d.ausencias, medir, motivosFiscales: MOTIVOS_FISCALES, tol: TOLERANCIA });
        } catch (e) {
          nuevo[emp] = { error: e?.message || "No se pudo consultar TNS." };
        }
        setResultados({ ...nuevo });
      }
      setMesCargado(mes);
      setEstado("listo");
    } catch (e) {
      setErrorGeneral(e?.message || "No se pudo leer la nómina de ATLAS.");
      setEstado("inicial");
    } finally {
      setProgreso("");
    }
  }

  const cargando = estado === "cargando";
  const aviso = (() => {
    if (estado !== "listo") return null;
    const rs = EMPRESAS.map(([k]) => resultados[k]).filter(Boolean);
    if (rs.some((r) => r.error)) return null;
    const pendientes = rs.reduce((s, r) => s + (r.sinDatosTns ? 0 : filasPorRevisar(r).length), 0);
    if (rs.every((r) => r.sinDatosTns)) return null;
    return pendientes ? `${pendientes} ${pendientes === 1 ? "trabajador por revisar" : "trabajadores por revisar"} en Nómina Fiscal` : "Todo cuadra en Nómina Fiscal ✔";
  })();

  return (
    <div>
      <div style={{ ...caja, marginBottom: 14 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ minWidth: 260, flex: "1 1 320px" }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: C.ink }}>🛡 Auditoría de Nómina Fiscal contra TNS</div>
            <div style={{ fontSize: 12.5, color: C.slate, marginTop: 4, lineHeight: 1.5 }}>Compara lo liquidado en ATLAS con la contabilidad de TNS (Yanko e Indutex) en Sueldo, Vacaciones, Cesantías, Intereses y Ausencias, y muestra solo lo que no cuadra. Solo consulta: no cambia nada. Solo se puede auditar un mes que TNS ya cerró.</div>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 10.5, fontWeight: 700, color: C.slate, textTransform: "uppercase", letterSpacing: "0.05em" }}>Mes
              <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} disabled={cargando} style={{ fontFamily: "inherit", fontSize: 13, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", minHeight: 36 }} />
            </label>
            <button type="button" onClick={cargar} disabled={cargando} style={{ fontFamily: "inherit", fontSize: 13, fontWeight: 800, border: "none", borderRadius: 8, padding: "9px 18px", minHeight: 36, cursor: cargando ? "default" : "pointer", background: cargando ? "#EFEAE1" : C.ink, color: cargando ? C.slate : "#fff" }}>
              {cargando ? "Cargando…" : estado === "listo" ? "↻ Actualizar" : "Cargar auditoría"}
            </button>
          </div>
        </div>
        {progreso && <div style={{ fontSize: 12.5, color: C.slate, marginTop: 10 }}>{progreso}</div>}
        {errorGeneral && <div style={{ fontSize: 12.5, color: C.red, marginTop: 10, fontWeight: 600 }}>{errorGeneral}</div>}
        {aviso && <div style={{ fontSize: 13, fontWeight: 800, color: aviso.startsWith("Todo") ? C.green : C.amber, marginTop: 10 }}>{aviso}</div>}
      </div>

      {estado === "inicial" && !errorGeneral && (
        <div style={{ ...caja, color: C.slate, fontSize: 13 }}>Elige el mes y pulsa <b>Cargar auditoría</b>. Hasta entonces no se consulta nada a TNS.</div>
      )}

      {(estado === "cargando" || estado === "listo") && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(520px,1fr))", gap: 14, alignItems: "start" }}>
          {EMPRESAS.map(([k, etiqueta]) => (resultados[k] ? <TarjetaEmpresa key={k} nombre={etiqueta} mes={mesCargado || mes} r={resultados[k]} /> : null))}
        </div>
      )}

      {estado === "listo" && <div style={{ fontSize: 11.5, color: C.slate, marginTop: 12 }}>Detalle completo, con el checklist por trabajador, varios meses y exportación: Nómina → Administrativo → Comparar con TNS → 🛡 Auditoría. Tolerancia por ítem: {money(TOLERANCIA)}.</div>}
    </div>
  );
}

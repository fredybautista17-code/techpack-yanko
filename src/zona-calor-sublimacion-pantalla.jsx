// ─── ÁREAS → ZONA CALOR → 🔥 SUBLIMACIÓN (Fase 1, 2026-11-30, a pedido de Fredy) ───────────────────────────────────────
// Sublimación como centro de costo de Zona Calor, SIN marca diaria: lo producido son los metros que regresan sublimados a la planta 1018 (Busint) por el
// precio de referencia; se compara con el sueldo de las personas que Nómina tiene asignadas a Sublimación (campo «Proceso de Zona Calor» del trabajador).
// Además verifica cada salida de tela contra lo que regresó. Cálculo puro en zona-calor-sublimacion.js (con pruebas); datos de Busint con la función
// getSublimacionBusint (solo lectura). Lo de papel, tintas y protector llega en la Fase 3.
import React, { useMemo, useState, useCallback } from "react";
import { getApps } from "firebase/app";
import { getFunctions, httpsCallable } from "firebase/functions";
import { personasDeProceso, diaADia, verificarSalidas, PRECIO_REFERENCIA_METRO } from "./zona-calor-sublimacion";
import { PROCESO_SUBLIMACION } from "./zona-calor-procesos";

const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", amber: "#C47C1A", amberBg: "#FDF5E6", violet: "#7A55B3", violetBg: "#F0EAF8",
};
const fmt = (n) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(Number(n) || 0)).toLocaleString("es-CO")}`;
const fmt1 = (n) => (Number(n) || 0).toLocaleString("es-CO", { maximumFractionDigits: 1 });
const pill = (bg, color) => ({ display: "inline-block", padding: "2px 10px", borderRadius: 20, fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap", background: bg, color });
const btn = (deshabilitado) => ({ padding: "9px 16px", borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: deshabilitado ? "not-allowed" : "pointer", opacity: deshabilitado ? 0.6 : 1, border: "none", background: C.ink, color: "#fff" });
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS_SEM = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const hoyISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const etiquetaDia = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${DIAS_SEM[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, "0")}`;
};
const fmtFecha = (iso) => String(iso || "").split("-").reverse().join("/");

export default function SublimacionZonaCalor({ trabajadores }) {
  const fx = useMemo(() => getFunctions(getApps()[0]), []);
  const hoy = hoyISO();
  const [anio, setAnio] = useState(Number(hoy.slice(0, 4)));
  const [mes, setMes] = useState(Number(hoy.slice(5, 7)));
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [datos, setDatos] = useState(null); // respuesta de getSublimacionBusint
  const [verTablas, setVerTablas] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true); setError("");
    try {
      const r = await httpsCallable(fx, "getSublimacionBusint", { timeout: 300000 })({});
      setDatos(r.data);
    } catch (e) {
      setError(e?.message || "No se pudo consultar Busint.");
    } finally {
      setCargando(false);
    }
  }, [fx]);

  const { personas, sueldoDia } = useMemo(() => personasDeProceso(trabajadores, anio, mes, PROCESO_SUBLIMACION), [trabajadores, anio, mes]);
  const esMesActual = `${anio}-${String(mes).padStart(2, "0")}` === hoy.slice(0, 7);
  const hastaISO = esMesActual ? hoy : null;
  const calculo = useMemo(
    () => diaADia({ anio, mes, hastaISO, metrosPorDia: datos?.metrosPorDia || {}, sueldoDia }),
    [anio, mes, hastaISO, datos, sueldoDia]
  );
  const t = calculo.totales;
  const verificacion = useMemo(() => verificarSalidas(datos?.salidas || [], hoy), [datos, hoy]);
  const sinDatosBusint = !!datos && Object.keys(datos.metrosPorDia || {}).length === 0;
  const hayPersonas = personas.length > 0;
  const filasMostradas = [...calculo.filas].reverse();

  const cambiarMes = (delta) => {
    let m = mes + delta, a = anio;
    if (m < 1) { m = 12; a -= 1; } else if (m > 12) { m = 1; a += 1; }
    setMes(m); setAnio(a);
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 16, color: C.ink }}>🔥 Sublimación · {MESES[mes - 1]} {anio}</div>
          <div style={{ fontSize: 12.5, color: C.slate }}>Metros que regresan sublimados a la planta 1018 (Busint) contra la nómina de las personas asignadas a Sublimación.</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button style={{ ...btn(false), background: C.white, color: C.ink, border: `1px solid ${C.border}` }} onClick={() => cambiarMes(-1)} aria-label="Mes anterior">‹</button>
          <button style={{ ...btn(false), background: C.white, color: C.ink, border: `1px solid ${C.border}` }} onClick={() => cambiarMes(1)} aria-label="Mes siguiente">›</button>
          <button style={btn(cargando)} disabled={cargando} onClick={cargar}>{cargando ? "Consultando Busint…" : datos ? "↻ Actualizar de Busint" : "Traer metros de Busint"}</button>
        </div>
      </div>

      {error && <div style={{ padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{error}</div>}

      {!hayPersonas && (
        <div style={{ padding: "10px 14px", background: C.amberBg, color: C.amber, borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
          Ninguna persona está asignada a Sublimación. En Nómina → Trabajadores, edita a la persona de Zona Calor y elige «Proceso de Zona Calor: Sublimación».
        </div>
      )}

      {!datos && !cargando && (
        <div style={{ padding: "14px 16px", background: C.canvas, borderRadius: 10, fontSize: 13, color: C.slate, marginBottom: 12 }}>
          Pulsa «Traer metros de Busint» para cargar los metros sublimados y las salidas de tela. Es solo lectura: no cambia nada en Busint.
        </div>
      )}

      {datos && (datos.avisos || []).length > 0 && (
        <div style={{ padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12.5, fontWeight: 600, marginBottom: 12 }}>
          ⚠ {(datos.avisos || []).join(" · ")}
        </div>
      )}
      {sinDatosBusint && (
        <div style={{ padding: "10px 14px", background: C.amberBg, color: C.amber, borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
          Busint no devolvió metros sublimados de la planta 1018. Mira «Ver lo que encontré en Busint» abajo y pega ese texto a Claude para ajustar la lectura.
        </div>
      )}

      {datos && !sinDatosBusint && (
        <>
          <div style={{ background: C.violetBg, borderRadius: 12, padding: "12px 14px", marginBottom: 14, fontSize: 13.5, color: C.ink }}>
            {hayPersonas
              ? <>Sublimación lleva <b>{fmt1(t.metros)} m</b> sublimados: producido <b>{fmt(t.producido)}</b> contra nómina asignada <b>{fmt(t.sueldo)}</b>. {calculo.cubre ? "Saldo a favor" : "Saldo en contra"}: <b>{fmt(Math.abs(t.saldo))}</b>. Nómina por metro: <b>{t.nominaPorMetro ? fmt(t.nominaPorMetro) : "—"}</b>.</>
              : <>Sublimación lleva <b>{fmt1(t.metros)} m</b> sublimados (producido <b>{fmt(t.producido)}</b>). Falta asignar personas para comparar con la nómina.</>}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10, marginBottom: 16 }}>
            {[
              { k: "Metros sublimados", v: `${fmt1(t.metros)} m`, s: `promedio ${fmt1(t.metrosPorDia)} m por día de trabajo`, bg: C.violetBg, col: C.violet },
              { k: `Producido (a ${fmt(PRECIO_REFERENCIA_METRO)}/m)`, v: fmt(t.producido), s: "precio de referencia por confirmar", bg: C.greenBg, col: C.green },
              { k: "Nómina asignada", v: fmt(t.sueldo), s: `${personas.length} persona${personas.length === 1 ? "" : "s"} · ${t.diasDeTrabajo} días de trabajo`, bg: C.canvas, col: C.slate },
              { k: "Saldo del mes", v: fmt(t.saldo), s: hayPersonas ? (calculo.cubre ? "cubre su nómina" : "no cubre su nómina") : "sin personas asignadas", bg: calculo.cubre ? C.greenBg : C.redBg, col: calculo.cubre ? C.green : C.red },
            ].map((x) => (
              <div key={x.k} style={{ background: x.bg, borderRadius: 12, padding: "11px 13px" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: x.col, textTransform: "uppercase", letterSpacing: 0.3 }}>{x.k}</div>
                <div style={{ fontSize: 21, fontWeight: 800, color: C.ink }}>{x.v}</div>
                <div style={{ fontSize: 11.5, color: C.slate }}>{x.s}</div>
              </div>
            ))}
          </div>

          {hayPersonas && (
            <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 12 }}>
              Personas en Sublimación: {personas.map((p) => `${p.nombre} (${fmt(p.sueldoDia)} por día)`).join(" · ")}. Sueldo del día = (sueldo + auxilio de transporte) ÷ días de trabajo del mes; no cuenta domingos ni festivos.
            </div>
          )}

          <div style={{ fontWeight: 700, fontSize: 13, color: C.ink, marginBottom: 6 }}>Día a día</div>
          <div style={{ overflow: "auto", maxHeight: 360, border: `1px solid ${C.border}`, borderRadius: 10, background: C.white, marginBottom: 18 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 620 }}>
              <thead>
                <tr style={{ background: C.ink, color: "#E8E2DA" }}>
                  {["Día", "Metros sublimados", "Producido", "Sueldo del día", "Saldo del día", "Saldo acumulado"].map((h, i) => (
                    <th key={h} style={{ padding: "8px 10px", textAlign: i === 0 ? "left" : "right", whiteSpace: "nowrap", fontSize: 11.5, position: "sticky", top: 0, background: C.ink }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filasMostradas.map((f) => (
                  <tr key={f.iso} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "7px 10px" }}>{etiquetaDia(f.iso)}{!f.diaDeTrabajo && <span style={{ ...pill(C.canvas, C.slate), marginLeft: 6 }}>sin sueldo</span>}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{f.metros ? `${fmt1(f.metros)} m` : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{f.metros ? fmt(f.producido) : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{f.sueldo ? fmt(f.sueldo) : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: f.saldoDia >= 0 ? C.green : C.red }}>{fmt(f.saldoDia)}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: f.saldoAcum >= 0 ? C.green : C.red }}>{fmt(f.saldoAcum)}</td>
                  </tr>
                ))}
                {!filasMostradas.length && <tr><td colSpan={6} style={{ padding: 14, color: C.slate }}>No hay días con trabajo ni metros en este mes.</td></tr>}
              </tbody>
            </table>
          </div>

          <div style={{ fontWeight: 700, fontSize: 13, color: C.ink, marginBottom: 2 }}>Verificación contra Busint · salidas de tela a la planta 1018</div>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 6 }}>Busint no enlaza cada entrada con su salida: lo que regresó se cruza con lo que salió por orden de llegada (la salida más antigua se da por regresada primero). El papel no cuenta como metros.</div>
          <div style={{ overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: 10, background: C.white }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 680 }}>
              <thead><tr style={{ background: C.canvas, color: C.slate }}>
                {["Salida", "Fecha", "Metros que salieron", "Metros que regresaron", "Pendiente", "Días en planta", "Estado"].map((h, i) => <th key={h} style={{ padding: "8px 10px", textAlign: i === 0 || i === 1 ? "left" : "right", fontSize: 11.5 }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {verificacion.filas.map((s) => (
                  <tr key={s.salida} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "7px 10px" }}><b>{s.salida}</b>{s.detalle ? <div style={{ color: C.slate, fontSize: 11.5 }}>{s.detalle}</div> : null}</td>
                    <td style={{ padding: "7px 10px" }}>{fmtFecha(s.fecha)}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{fmt1(s.salieron)} m</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{fmt1(s.regresaron)} m</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{s.pendiente ? `${fmt1(s.pendiente)} m` : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{s.pendiente ? `${s.dias} d` : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>
                      {s.estado === "completa" && <span style={pill(C.greenBg, C.green)}>Completa</span>}
                      {s.estado === "en_proceso" && <span style={pill(C.amberBg, C.amber)}>En proceso</span>}
                      {s.estado === "sin_regresar" && <span style={pill(C.redBg, C.red)}>Sin regresar</span>}
                    </td>
                  </tr>
                ))}
                {!verificacion.filas.length && <tr><td colSpan={7} style={{ padding: 14, color: C.slate }}>Busint no devolvió salidas de tela de la planta 1018 en 2026.</td></tr>}
              </tbody>
            </table>
          </div>
          {verificacion.sinRegresar.length > 0 && (
            <div style={{ marginTop: 10, padding: "9px 12px", background: C.redBg, color: C.red, borderRadius: 10, fontSize: 13, fontWeight: 600 }}>
              ⚠ {verificacion.sinRegresar.map((s) => `Salida ${s.salida}: ${fmt1(s.pendiente)} m sin regresar desde el ${fmtFecha(s.fecha)} (${s.dias} días)`).join(" · ")}. ¿Siguen en Sublimación o ya se devolvieron sin registrar la entrada?
            </div>
          )}
        </>
      )}

      {datos && (
        <div style={{ marginTop: 16 }}>
          <button style={{ ...btn(false), background: C.white, color: C.ink, border: `1px solid ${C.border}`, fontSize: 12 }} onClick={() => setVerTablas((v) => !v)}>{verTablas ? "Ocultar" : "Ver"} lo que encontré en Busint</button>
          {verTablas && (
            <pre style={{ background: C.white, borderRadius: 10, padding: 12, fontSize: 11.5, overflow: "auto", maxHeight: 360, border: `1px solid ${C.border}`, marginTop: 8 }}>
              {JSON.stringify({ mapeo: datos.mapeo, avisos: datos.avisos, catalogoPlanta: datos.catalogoPlanta, tablas: datos.tablas }, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

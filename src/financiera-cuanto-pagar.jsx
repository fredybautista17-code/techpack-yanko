// ─── FINANCIERA · ¿Cuánto debo pagar al mes? y Endeudamiento ──────────────────
// (2026-11-05, a pedido de Fredy) Dos pantallas del módulo Financiera:
//   · «Cuánto debo pagar»: nómina + seguridad social + provisiones + gastos del Excel + cuotas del mes, contra el mes anterior; dice cuánto se
//     necesita al mes (base: mes anterior + cuotas vigentes) y si el Presupuesto de Clientes alcanza para cumplirlo (bloque «¿Cumplo con el presupuesto?»).
//   · «Endeudamiento»: lista de cuotas (valor mensual fijo, día de pago, mes en que empieza y termina). Es lo único que se escribe
//     (colección financiera_cuotas); lo demás se lee de Nómina (liquidaciones confirmadas) y de costos_gastos_mes.
import React, { useState, useEffect, useMemo } from "react";
import { collection, doc, getDocs, onSnapshot, query, setDoc, deleteDoc, where } from "firebase/firestore";
import { leerGastosPlanta } from "./financiera-gastos-planta";
import { cuantoPagarMes, cuotasDelMes, cuotasConLiquidaciones, escalonCuotas, sumarMes, arrastreCuotas, TIPOS_NOMINA, MESES_PONDERADO, cumplimientoPresupuesto } from "./financiera-cuanto-pagar-calculo";
import { docsPlanPrestaciones } from "./prestaciones-pagos-calculo";
import { saldoRetiro } from "./liquidacion-retiro-pagos";
import { TablaCuotasPago, useCuotasPagos, abonarCuota, textoSaldoCuota } from "./financiera-cuotas-pagos";
import { httpsCallable } from "firebase/functions";
import { diasDeTrabajoDelMes } from "./dias-habiles";

export const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF", seam: "#C8B8A2",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", blue: "#3D6B9E", blueBg: "#EBF1F7",
  amber: "#C47C1A", amberBg: "#FDF5E6", violet: "#9E5B8F", gris: "#8A8FA8",
};
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MESES_CORTO = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const money = (n) => (Number(n) < 0 ? "-$" : "$") + Math.round(Math.abs(Number(n) || 0)).toLocaleString("es-CO");
const nombreMes = (ym) => { const [a, m] = String(ym).split("-").map(Number); return `${MESES[m - 1]} ${a}`; };
const mesCorto = (ym) => MESES_CORTO[Number(String(ym).slice(5, 7)) - 1];
const minusculaMes = (ym) => MESES[Number(String(ym).slice(5, 7)) - 1].toLowerCase();
const variacion = (a, b) => (b > 0 ? ((a - b) / b) * 100 : null);
const txtVariacion = (p) => (p === null ? "—" : `${p >= 0 ? "▲" : "▼"} ${Math.abs(p).toFixed(1).replace(".", ",")} %`);
const COL_CUOTAS = "financiera_cuotas";

const RUBROS = [
  { k: "nomina", label: "Nómina (neto a pagar)", color: C.blue, campoTipo: "neto" },
  { k: "seguridad", label: "Seguridad social", color: C.violet, campoTipo: "seguridad" },
  { k: "provisiones", label: "Provisiones", color: C.amber, campoTipo: "prestaciones" },
  { k: "gastos", label: "Gastos (Excel y Planta)", color: C.gris },
  { k: "cuotas", label: "Cuotas (endeudamiento)", color: C.red },
];

export const caja = { background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "14px 16px" };
const th = { padding: "7px 8px", fontSize: 10.5, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3, textAlign: "right", borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
const td = { padding: "9px 8px", fontSize: 13, color: C.ink, textAlign: "right", borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };
const thL = { ...th, textAlign: "left" };
const tdL = { ...td, textAlign: "left", fontWeight: 700 };

export function Boton({ children, onClick, variante = "claro", disabled, chico }) {
  const est = { claro: { background: C.white, color: C.ink, border: `1.5px solid ${C.border}` }, oscuro: { background: C.ink, color: C.white, border: `1.5px solid ${C.ink}` }, rojo: { background: C.red, color: C.white, border: `1.5px solid ${C.red}` } }[variante];
  return <button onClick={onClick} disabled={disabled} style={{ ...est, borderRadius: 8, padding: chico ? "4px 10px" : "8px 14px", fontSize: chico ? 12 : 13, fontWeight: 700, fontFamily: "inherit", cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.55 : 1 }}>{children}</button>;
}
export function Ventana({ titulo, sub, onClose, children, ancho = 680, alto }) {
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.45)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.canvas, borderRadius: 14, width: `min(${ancho}px, 100%)`, maxWidth: "100%", maxHeight: "92vh", ...(alto ? { height: alto } : {}), minWidth: 320, minHeight: 240, resize: "both", overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 12px 40px rgba(0,0,0,0.25)" }} title={undefined}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "16px 20px", borderBottom: `1px solid ${C.border}` }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: C.ink }}>{titulo}</div>
            {sub ? <div style={{ fontSize: 12.5, color: C.slate, marginTop: 3, lineHeight: 1.5 }}>{sub}</div> : null}
          </div>
          <button onClick={onClose} aria-label="Cerrar" style={{ border: "none", background: "transparent", fontSize: 22, lineHeight: 1, cursor: "pointer", color: C.slate }}>×</button>
        </div>
        <div style={{ overflow: "auto", padding: 20, flex: 1, minHeight: 0 }}>{children}</div>
      </div>
    </div>
  );
}
export function Tarjeta({ titulo, valor, sub, fondo, borde, colorValor, oscura }) {
  return (
    <div style={{ flex: "1 1 220px", background: fondo || C.white, border: `1px solid ${borde || C.border}`, borderRadius: 12, padding: "13px 16px", color: oscura ? C.white : C.ink }}>
      <div style={{ fontSize: 10.5, fontWeight: 800, color: oscura ? C.seam : C.slate, textTransform: "uppercase", letterSpacing: 0.4 }}>{titulo}</div>
      <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4, color: colorValor || (oscura ? C.white : C.ink), fontVariantNumeric: "tabular-nums" }}>{valor}</div>
      {sub ? <div style={{ fontSize: 11.5, color: oscura ? C.seam : C.slate, marginTop: 3, lineHeight: 1.4 }}>{sub}</div> : null}
    </div>
  );
}

// Cuotas en vivo (colección propia de Financiera).
function useCuotas(db) {
  const [cuotas, setCuotas] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => onSnapshot(collection(db, COL_CUOTAS), (snap) => { setCuotas(snap.docs.map((d) => ({ ...d.data(), id: d.id }))); setError(""); }, (e) => setError(e?.message || "No se pudieron leer las cuotas.")), [db]);
  return { cuotas, error };
}

// Barras apiladas de los 7 meses con la línea del ponderado.
function Grafico({ lista, ponderado, etiqueta = "ponderado" }) {
  const W = 520, H = 250, pad = 30, bw = 44;
  const gap = (W - 2 * pad - lista.length * bw) / (lista.length - 1);
  const max = Math.max(1, ...lista.map((m) => m.total), ponderado.mesesUsados ? ponderado.total : 0) * 1.08;
  const base = H - 26;
  const escala = (v) => (v / max) * (base - 34);
  const millones = (v) => (v / 1e6).toFixed(0);
  const yPond = base - escala(ponderado.total);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Lo que se paga cada mes por rubro, con la línea de lo que necesito al mes">
      {lista.map((m, k) => {
        const x = pad + k * (bw + gap);
        let y = base;
        const partes = RUBROS.map((r) => { const h = escala(m[r.k]); y -= h; return <rect key={r.k} x={x} y={y} width={bw} height={Math.max(0, h)} fill={r.color} />; });
        return (
          <g key={m.ym}>
            {m.hayDatos ? partes : <rect x={x} y={base - 3} width={bw} height={3} fill={C.border} />}
            {m.hayDatos ? <text x={x + bw / 2} y={y - 5} fontSize="10.5" fontWeight="700" textAnchor="middle" fill={C.ink}>{millones(m.total)}</text> : <text x={x + bw / 2} y={base - 9} fontSize="10" textAnchor="middle" fill={C.slate}>s/d</text>}
            <text x={x + bw / 2} y={H - 8} fontSize="11" textAnchor="middle" fill={C.slate} fontWeight={k === lista.length - 1 ? 800 : 500}>{mesCorto(m.ym)}</text>
          </g>
        );
      })}
      {ponderado.mesesUsados ? <line x1={pad - 8} x2={W - pad + 8} y1={yPond} y2={yPond} stroke={C.ink} strokeWidth="1.5" strokeDasharray="5 4" /> : null}
      <line x1={pad - 8} x2={pad + 14} y1={11} y2={11} stroke={C.ink} strokeWidth="1.5" strokeDasharray="5 4" />
      <text x={pad + 20} y={15} fontSize="10.5" fontWeight="700" fill={C.ink}>{ponderado.mesesUsados ? `${etiqueta} ${millones(ponderado.total)} (millones)` : `sin ${etiqueta} todavía`}</text>
    </svg>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
export function CuantoPagarMesView({ db, onIrEndeudamiento, functionsClient, isAdmin }) {
  const hoy = useMemo(() => new Date(Date.now() - 5 * 3600 * 1000), []);
  const [ym, setYm] = useState(`${hoy.getUTCFullYear()}-${String(hoy.getUTCMonth() + 1).padStart(2, "0")}`);
  const [datos, setDatos] = useState({ liq: {}, gastos: [] });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [detalle, setDetalle] = useState(null);
  // (2026-11-05) Provisiones: tipo de nómina abierto (lista de personas) y mes que se muestra ("actual" | "anterior").
  const [provTipo, setProvTipo] = useState(null);
  const [provMes, setProvMes] = useState("actual");
  // (2026-11-05) Correo de prueba del cumplimiento (lunes 8 a. m. → Gerencia y Tesorería): lo manda solo al correo real del administrador.
  const [probando, setProbando] = useState(false);
  const [msgPrueba, setMsgPrueba] = useState("");
  async function enviarPrueba() {
    setProbando(true);
    setMsgPrueba("");
    try {
      await httpsCallable(functionsClient, "enviarCorreoCumplimientoPrueba", { timeout: 540000 })({ paraMi: true });
      setMsgPrueba("Listo: te mandé el correo de prueba (revisa tu bandeja y el spam).");
    } catch (e) {
      setMsgPrueba(e?.message || "No se pudo enviar el correo de prueba.");
    }
    setProbando(false);
  }
  const { cuotas: cuotasManuales, error: errorCuotas } = useCuotas(db);
  // (2026-11-06) Pagos de cuotas del mes y plan de liquidaciones de retiro (el plan entra como una cuota más).
  const { pagos: pagosCuotas, mapa: mapaPagos, liquidaciones: liqRetiro, prestaciones } = useCuotasPagos(db);
  const cuotas = useMemo(() => cuotasConLiquidaciones(cuotasManuales, [...pagosCuotas, ...docsPlanPrestaciones(prestaciones)]), [cuotasManuales, pagosCuotas, prestaciones]);
  // (2026-11-05) Resumen mensual de ingresos de clientes (lo guarda la pantalla «Ingresos» al traer de Busint).
  // Se prefiere el «Total Yanko» (TNS + traslados externos de Busint); si no existe, el de Busint.
  const [cacheBusint, setCacheBusint] = useState(null);
  const [cacheTotal, setCacheTotal] = useState(null);
  useEffect(() => onSnapshot(doc(db, "financiera_ingresos_cache", "main"), (s) => setCacheBusint(s.exists() ? s.data() : null), () => {}), [db]);
  useEffect(() => onSnapshot(doc(db, "financiera_ingresos_cache", "total_yanko"), (s) => setCacheTotal(s.exists() ? s.data() : null), () => {}), [db]);
  const ingresosCache = cacheTotal || cacheBusint;
  // (2026-11-05) Presupuesto de Clientes y abonos (ingresos clasificados) para saber si alcanza.
  const [presClientes, setPresClientes] = useState([]);
  const [movIngresos, setMovIngresos] = useState([]);
  useEffect(() => onSnapshot(collection(db, "contabilidad_presupuestos_cliente"), (s) => setPresClientes(s.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}), [db]);
  useEffect(() => onSnapshot(query(collection(db, "contabilidad_movimientos"), where("tipo", "==", "ingreso")), (s) => setMovIngresos(s.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}), [db]);
  const [ingresosIndutex, setIngresosIndutex] = useState(null);
  useEffect(() => onSnapshot(doc(db, "financiera_ingresos_cache", "tns_indutex"), (s) => setIngresosIndutex(s.exists() ? s.data() : null), () => {}), [db]);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    setError("");
    const desde = `${sumarMes(ym, -MESES_PONDERADO)}-Q1`;
    const hasta = `${ym}-Q2`;
    const leer = (col) => getDocs(query(collection(db, col), where("periodoId", ">=", desde), where("periodoId", "<=", hasta)));
    Promise.all([leer("nomina_fiscal_liquidaciones"), leer("nomina_fiscal_destajo_liquidaciones"), leer("nomina_destajo_liquidaciones"), leer("nomina_prestacion_servicios_liquidaciones"), leer("nomina_por_dias_liquidaciones"), getDocs(collection(db, "costos_gastos_mes")), leerGastosPlanta(db, ym).catch(() => [])])
      .then(([f, fd, d, ps, pd, g, gpl]) => {
        if (!vivo) return;
        const lista = (s) => s.docs.map((x) => ({ ...x.data(), id: x.id }));
        setDatos({ liq: { "Fiscal": lista(f), "Fiscal Destajo": lista(fd), "Destajo": lista(d), "Prestación de Servicios": lista(ps), "Por días": lista(pd) }, gastos: lista(g), gastosPlanta: gpl });
        setCargando(false);
      })
      .catch((e) => { if (vivo) { setError(e?.message || "No se pudieron leer los datos."); setCargando(false); } });
    return () => { vivo = false; };
  }, [db, ym]);

  const res = useMemo(() => cuantoPagarMes({ ym, liquidaciones: datos.liq, gastosDocs: datos.gastos, gastosPlanta: datos.gastosPlanta, cuotas, pagosMapa: mapaPagos }), [ym, datos, cuotas, mapaPagos]);
  const { actual, anterior } = res;
  const hayBase = anterior.hayDatos;
  const textoFaltan = (m) => m.faltan.map((f) => `${f.tipo} ${f.falta.join(" y ")}`).join(" · ");
  const psMonto = actual.porTipo["Prestación de Servicios"]?.neto || 0;

  // Ingresos promedio: hasta 3 meses completos (anteriores al mes de hoy en Bogotá) con ingresos > 0, frente a lo que necesito al mes.
  const promIngresos = (cache) => {
    const mesHoy = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 7);
    const lista = (cache?.meses || []).filter((m) => m.ym < mesHoy && Number(m.total) > 0).sort((a, b) => (a.ym < b.ym ? 1 : -1)).slice(0, 3);
    if (!lista.length) return null;
    return { n: lista.length, desde: lista[lista.length - 1].ym, hasta: lista[0].ym, prom: lista.reduce((t, m) => t + Number(m.total), 0) / lista.length };
  };
  const ingresosProm = useMemo(() => promIngresos(ingresosCache), [ingresosCache]);
  const indutexProm = useMemo(() => promIngresos(ingresosIndutex), [ingresosIndutex]);
  const difIngreso = ingresosProm && hayBase ? ingresosProm.prom - res.necesitoAnterior : null;

  // Cumplimiento del presupuesto de clientes del mes elegido (días de trabajo con festivos).
  const hoyISO = hoy.toISOString().slice(0, 10);
  const cumpl = useMemo(() => {
    const [a, m] = ym.split("-").map(Number);
    const diasTotal = diasDeTrabajoDelMes(a, m);
    const diasTranscurridos = ym === hoyISO.slice(0, 7) ? diasDeTrabajoDelMes(a, m, Number(hoyISO.slice(8, 10))) : 0;
    return cumplimientoPresupuesto({ ym, presupuestos: presClientes, movimientos: movIngresos, confirmado: res.actual, estimado: res.estimado, hoyISO, diasTotal, diasTranscurridos });
  }, [ym, presClientes, movIngresos, res, hoyISO]);

  const subActual = actual.completo ? "Todas las quincenas confirmadas" : actual.hayDatos ? `Faltan por confirmar: ${textoFaltan(actual)}` : "Todavía no hay liquidaciones confirmadas este mes";
  const varMes = actual.hayDatos && anterior.hayDatos ? variacion(actual.total, anterior.total) : null;

  const abrirDetalle = (r) => { setDetalle(r.k); setProvTipo(null); setProvMes("actual"); };
  const vd = detalle ? RUBROS.find((r) => r.k === detalle) : null;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 6 }}>
        <h2 style={{ margin: 0, fontSize: 21, fontWeight: 900, color: C.ink }}>Cuánto debo pagar al mes</h2>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
          <Boton onClick={() => setYm(sumarMes(ym, -1))}>‹</Boton>
          <div style={{ fontSize: 15, fontWeight: 800, minWidth: 130, textAlign: "center" }}>{nombreMes(ym)}</div>
          <Boton onClick={() => setYm(sumarMes(ym, 1))}>›</Boton>
        </div>
      </div>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 16, maxWidth: 840, lineHeight: 1.5 }}>
        Suma lo que sale cada mes: nómina, seguridad social, provisiones, gastos del Excel y cuotas. Compara con el <b>mes anterior</b>, que es la base para saber cuánto necesitas al mes (más las cuotas vigentes), y dice si el <b>Presupuesto de Clientes</b> alcanza para cumplirlo. Solo cuentan liquidaciones ya confirmadas.
      </div>
      {error || errorCuotas ? <div style={{ background: C.redBg, color: C.red, borderRadius: 10, padding: "10px 14px", fontSize: 13, marginBottom: 12 }}>{error || errorCuotas}</div> : null}
      {cargando ? <div style={{ fontSize: 13, color: C.slate, marginBottom: 12 }}>Leyendo nómina y gastos…</div> : null}

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <Tarjeta oscura fondo={C.ink} borde={C.ink} titulo={`Debo pagar en ${minusculaMes(ym)}`} valor={money(actual.total)} sub={subActual} />
        <Tarjeta titulo={`Mes anterior · ${minusculaMes(anterior.ym)}`} valor={anterior.hayDatos ? money(anterior.total) : "—"} sub={anterior.hayDatos ? `${nombreMes(ym).split(" ")[0]} es ${txtVariacion(varMes)} frente a ${minusculaMes(anterior.ym)}${anterior.completo ? "" : ` · incompleto: ${textoFaltan(anterior)}`}` : "Sin liquidaciones confirmadas ese mes"} />
        <Tarjeta fondo={C.redBg} borde="#F3C9C2" colorValor={C.red} titulo="Necesito al mes (con endeudamiento)" valor={hayBase ? money(res.necesitoAnterior) : "—"} sub={hayBase ? `${money(res.operacionAnterior)} de operación de ${minusculaMes(anterior.ym)} (base: mes anterior) + ${money(res.cuotasHoy)} de cuotas vigentes${anterior.completo ? "" : ` · ${minusculaMes(anterior.ym)} incompleto`}` : `Sin datos del mes anterior; hoy las cuotas vigentes suman ${money(res.cuotasHoy)}`} />
        <Tarjeta
          titulo="Ingresos de clientes (promedio)"
          valor={ingresosProm ? money(ingresosProm.prom) : "—"}
          colorValor={difIngreso === null ? undefined : difIngreso >= 0 ? "#1E7B4B" : C.red}
          sub={ingresosProm
            ? `${difIngreso === null ? "Sin mes anterior para comparar" : difIngreso >= 0 ? `Sobran ${money(difIngreso)} al mes frente a lo que necesito` : `Faltan ${money(-difIngreso)} al mes frente a lo que necesito`} · promedio de ${ingresosProm.n} ${ingresosProm.n === 1 ? "mes" : "meses"} (${nombreMes(ingresosProm.desde)}${ingresosProm.n > 1 ? ` a ${nombreMes(ingresosProm.hasta)}` : ""}) · ${cacheTotal ? "cobros de TNS + traslados externos de Busint (Yanko)" : "cobros de Busint (Yanko)"}${indutexProm ? ` · Indutex (TNS) aparte: ${money(indutexProm.prom)} al mes` : ""}`
            : "Entra a Financiera > Ingresos y pulsa «Traer desde TNS y Busint» para ver cuánto entra frente a cuánto debo pagar"}
        />
      </div>

      <CumplePresupuesto ym={ym} cumpl={cumpl} confirmado={actual} estimado={res.estimado} onProbar={isAdmin && functionsClient ? enviarPrueba : null} probando={probando} msgPrueba={msgPrueba} />

      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 16 }}>
        <div style={{ ...caja, flex: "1.45 1 520px", overflowX: "auto" }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 8 }}>Por rubro: este mes y el mes anterior (base)</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={thL}>Rubro</th><th style={th}>{nombreMes(ym).split(" ")[0]}</th><th style={{ ...th, background: "#FFE9A8", color: "#7A5200" }}>{MESES[Number(anterior.ym.slice(5, 7)) - 1]} (base)</th><th style={th}>vs. anterior</th></tr></thead>
            <tbody>
              {RUBROS.map((r) => (
                <tr key={r.k} onClick={() => abrirDetalle(r)} style={{ cursor: "pointer" }} title="Clic para ver el detalle">
                  <td style={tdL}><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: "50%", background: r.color, marginRight: 8 }} />{r.label} ▸</td>
                  <td style={td}>{money(actual[r.k])}</td>
                  <td style={{ ...td, background: "#FFF4D6", fontWeight: 800 }}>{anterior.hayDatos ? money(anterior[r.k]) : "—"}</td>
                  <td style={{ ...td, color: C.slate, fontSize: 12 }}>{anterior.hayDatos && anterior[r.k] !== actual[r.k] ? txtVariacion(variacion(actual[r.k], anterior[r.k])) : "—"}</td>
                </tr>
              ))}
              <tr style={{ background: C.canvas }}>
                <td style={{ ...tdL, fontWeight: 900, borderBottom: "none" }}>Total por pagar</td>
                <td style={{ ...td, fontWeight: 900, borderBottom: "none" }}>{money(actual.total)}</td>
                <td style={{ ...td, fontWeight: 900, background: "#FFF4D6", borderBottom: "none" }}>{anterior.hayDatos ? money(anterior.total) : "—"}</td>
                <td style={{ ...td, color: C.slate, fontSize: 12, fontWeight: 800, borderBottom: "none" }}>{txtVariacion(varMes)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div style={{ ...caja, flex: "1 1 340px" }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 6 }}>Los últimos 7 meses (millones)</div>
          <Grafico lista={res.lista} ponderado={{ total: res.necesitoAnterior, mesesUsados: hayBase ? 1 : 0 }} etiqueta="necesito al mes" />
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 11, color: C.slate, marginTop: 2 }}>
            {RUBROS.map((r) => <span key={r.k}><i style={{ display: "inline-block", width: 9, height: 9, borderRadius: "50%", background: r.color, marginRight: 5 }} />{r.label.split(" (")[0]}</span>)}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 16 }}>
        <div style={{ ...caja, flex: "1.45 1 520px", overflowX: "auto" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <div style={{ fontSize: 13.5, fontWeight: 800 }}>Endeudamiento: cuotas que se pagan en {minusculaMes(ym)}</div>
            <div style={{ flex: 1 }} />
            {onIrEndeudamiento ? <Boton chico onClick={onIrEndeudamiento}>Administrar cuotas →</Boton> : null}
          </div>
          <TablaCuotasPago db={db} ym={ym} cuotasLista={actual.cuotasLista} mapa={mapaPagos} liquidaciones={liqRetiro} prestaciones={prestaciones} puedeEditar={!!isAdmin} />
        </div>
        <div style={{ ...caja, flex: "1 1 340px" }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 8 }}>Cuánto baja lo que pago por cuotas</div>
          <Escalon pasos={res.escalon} />
        </div>
      </div>

      {psMonto > 0 ? (
        <div style={{ background: C.amberBg, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", fontSize: 12, color: C.amber, lineHeight: 1.5, marginBottom: 10 }}>
          Prestación de Servicios ({money(psMonto)}) ya está sumada en la nómina. Si esos pagos también están en el Excel de gastos, se cuentan dos veces: revisa el detalle de «Gastos (Excel y Planta)».
        </div>
      ) : null}
      {actual.gastosInfo.origen === "anterior" ? <div style={{ background: C.amberBg, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", fontSize: 12, color: C.amber, lineHeight: 1.5, marginBottom: 10 }}>Este mes no tiene gastos guardados: se usan los de {nombreMes(actual.gastosInfo.deMes)}. Cárgalos en ¿Cubro mis costos? para dejarlos fijos.</div> : null}
      {actual.gastosInfo.origen === "ninguno" ? <div style={{ background: C.amberBg, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", fontSize: 12, color: C.amber, lineHeight: 1.5, marginBottom: 10 }}>Todavía no hay gastos del Excel cargados. Súbelos en Planeación → Tablero de Costos → ¿Cubro mis costos?</div> : null}
      {actual.gastosPlantaInfo.origen === "promedio" ? <div style={{ background: C.amberBg, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", fontSize: 12, color: C.amber, lineHeight: 1.5, marginBottom: 10 }}>Gastos de Planta (repuestos, hilazas…): este mes lleva {money(actual.gastosPlantaInfo.real)} registrados; se provisiona el promedio de los {actual.gastosPlantaInfo.meses.length} meses anteriores con gastos ({money(actual.gastosPlantaInfo.promedio)}).</div> : null}
      {actual.gastosPlantaInfo.origen === "ninguno" ? <div style={{ background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", fontSize: 12, color: C.slate, lineHeight: 1.5, marginBottom: 10 }}>Todavía no hay gastos de Planta (repuestos, hilazas…) registrados: no suman. Se cargan en Planta Yanko → Costo real total (Agregar gasto, Traer de Busint o Cargar Excel).</div> : null}
      <div style={{ fontSize: 11.5, color: C.slate, lineHeight: 1.6 }}>
        La base de «Necesito al mes» es el mes anterior (con las cuotas vigentes de hoy); si ese mes está incompleto se avisa. Los gastos de cada mes salen de lo que hayas guardado ese mes en ¿Cubro mis costos? (si falta, el último mes cargado) más los gastos de Planta (repuestos, hilazas…): lo registrado, o el promedio de los meses anteriores si el mes está en curso. Las cuotas cuentan en los meses entre su inicio y su fin.
      </div>

      {vd ? (
        <Ventana ancho={vd.k === "provisiones" ? 1100 : 680} titulo={`${vd.label} — ${nombreMes(ym)}`} sub={vd.campoTipo ? "Por tipo de nómina, de las liquidaciones confirmadas." : vd.k === "gastos" ? (actual.gastosInfo.origen === "anterior" ? `Gastos de ${nombreMes(actual.gastosInfo.deMes)} (el mes no tiene gastos guardados).` : "Gastos incluidos del Excel y gastos de Planta (repuestos, hilazas…).") : "Cuotas vigentes en el mes."} onClose={() => setDetalle(null)}>
          {vd.campoTipo ? (
            <>
            <table style={{ width: "100%", borderCollapse: "collapse", background: C.white }}>
              <thead><tr><th style={thL}>Tipo de nómina</th><th style={th}>Personas</th><th style={th}>Quincenas</th><th style={th}>{nombreMes(ym).split(" ")[0]}</th><th style={th}>{MESES[Number(anterior.ym.slice(5, 7)) - 1]}</th></tr></thead>
              <tbody>
                {TIPOS_NOMINA.map((t) => { const a = actual.porTipo[t]; const b = anterior.porTipo[t]; return (
                  <tr key={t} onClick={vd.k === "provisiones" ? () => setProvTipo(provTipo === t ? null : t) : undefined} style={vd.k === "provisiones" ? { cursor: "pointer", background: provTipo === t ? C.canvas : undefined } : undefined} title={vd.k === "provisiones" ? "Clic para ver las cuatro provisiones y las personas" : undefined}><td style={tdL}>{vd.k === "provisiones" ? <span style={{ display: "inline-block", transition: "transform 0.15s", transform: provTipo === t ? "rotate(90deg)" : "none", fontSize: 11, marginRight: 6, color: C.slate }}>›</span> : null}{t}</td><td style={td}>{a.personas}</td><td style={td}>{a.quincenas.length ? a.quincenas.join(" y ") : "—"}</td><td style={td}>{money(a[vd.campoTipo])}</td><td style={td}>{money(b[vd.campoTipo])}</td></tr>
                ); })}
                <tr style={{ background: C.canvas }}><td style={{ ...tdL, fontWeight: 900 }}>Total</td><td style={td} /><td style={td} /><td style={{ ...td, fontWeight: 900 }}>{money(actual[vd.k])}</td><td style={{ ...td, fontWeight: 900 }}>{money(anterior[vd.k])}</td></tr>
              </tbody>
            </table>
            {vd.k === "provisiones" && (() => {
              const mesMostrado = provMes === "anterior" ? anterior : actual;
              const t = provTipo ? mesMostrado.porTipo[provTipo] : null;
              return (
                <div style={{ marginTop: 14 }}>
                  <div style={{ background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", fontSize: 12, color: C.slate, lineHeight: 1.6, marginBottom: 12 }}>
                    <b>De dónde salen:</b> de las liquidaciones de Nómina ya confirmadas (Q1 y Q2 de cada mes); aquí no se calcula nada nuevo. Cada liquidación trae, por persona y quincena: cesantías = (sueldo + auxilio) ÷ 12, intereses = cesantías × 12 %, prima = (sueldo + auxilio) ÷ 12 y vacaciones = sueldo × 15 ÷ 360. En Destajo se calculan sobre el sueldo mínimo de la ficha del trabajador, no sobre lo que produjo; Prestación de Servicios no tiene provisiones.
                    {!actual.hayDatos && <div style={{ marginTop: 6 }}><b>{nombreMes(ym).split(" ")[0]} sale en $0</b> porque todavía no hay quincenas de ese mes confirmadas en Nómina; se llena cuando se confirme la Q1.</div>}
                  </div>
                  {provTipo ? (
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                        <div style={{ fontWeight: 800, color: C.ink, fontSize: 13 }}>{provTipo}</div>
                        {[["actual", nombreMes(ym).split(" ")[0]], ["anterior", MESES[Number(anterior.ym.slice(5, 7)) - 1]]].map(([k, label]) => (
                          <Boton key={k} chico variante={provMes === k ? "oscuro" : "claro"} onClick={() => setProvMes(k)}>{label}</Boton>
                        ))}
                      </div>
                      {t.personasLista.length === 0 ? (
                        <div style={{ fontSize: 12.5, color: C.slate }}>Sin liquidaciones confirmadas de este tipo en {nombreMes(mesMostrado.ym)}.</div>
                      ) : (
                        <table style={{ width: "100%", borderCollapse: "collapse", background: C.white }}>
                          <thead><tr>{[["#", "right"], ["Persona", "left"], ["Quinc.", "right"], ["Cesantías", "right"], ["Intereses", "right"], ["Prima", "right"], ["Vacaciones", "right"], ["Total", "right"]].map(([h, al]) => <th key={h} style={{ ...th, textAlign: al, position: "sticky", top: 0, background: C.white, zIndex: 1 }}>{h}</th>)}</tr></thead>
                          <tbody>
                            {t.personasLista.map((p, i) => (
                              <tr key={p.clave}><td style={{ ...td, color: C.slate, width: 36 }}>{i + 1}</td><td style={{ ...td, textAlign: "left" }}>{p.nombre}</td><td style={td}>{p.quincenas}</td><td style={td}>{money(p.cesantias)}</td><td style={td}>{money(p.intereses)}</td><td style={td}>{money(p.prima)}</td><td style={td}>{money(p.vacaciones)}</td><td style={{ ...td, fontWeight: 800 }}>{money(p.total)}</td></tr>
                            ))}
                            <tr style={{ background: C.canvas }}><td style={td} /><td style={tdL}>Total ({t.personasLista.length} personas)</td><td style={td} /><td style={{ ...td, fontWeight: 800 }}>{money(t.cesantias)}</td><td style={{ ...td, fontWeight: 800 }}>{money(t.intereses)}</td><td style={{ ...td, fontWeight: 800 }}>{money(t.prima)}</td><td style={{ ...td, fontWeight: 800 }}>{money(t.vacaciones)}</td><td style={{ ...td, fontWeight: 900 }}>{money(t.prestaciones)}</td></tr>
                          </tbody>
                        </table>
                      )}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: C.slate }}>Toca un tipo de nómina para ver las cuatro provisiones y las personas.</div>
                  )}
                </div>
              );
            })()}
            </>
          ) : vd.k === "gastos" ? (
            <table style={{ width: "100%", borderCollapse: "collapse", background: C.white }}>
              <thead><tr><th style={thL}>Empresa</th><th style={thL}>Concepto</th><th style={th}>Valor mensual</th></tr></thead>
              <tbody>
                {actual.gastosInfo.lineas.map((l, i) => <tr key={i}><td style={{ ...td, textAlign: "left" }}>{l.empresa}</td><td style={tdL}>{l.concepto}</td><td style={td}>{money(l.valor)}</td></tr>)}
                {!actual.gastosInfo.lineas.length && <tr><td colSpan={3} style={{ ...td, textAlign: "left", color: C.slate }}>Sin gastos del Excel cargados.</td></tr>}
                {actual.gastosPlantaInfo.origen === "promedio" ? <tr><td style={{ ...td, textAlign: "left" }}>Planta (MAQUILA)</td><td style={tdL}>Provisión: promedio de {actual.gastosPlantaInfo.meses.length} meses anteriores (este mes lleva {money(actual.gastosPlantaInfo.real)} registrados)</td><td style={td}>{money(actual.gastosPlantaInfo.total)}</td></tr> : null}
                {actual.gastosPlantaInfo.origen === "guardado" ? actual.gastosPlantaInfo.lineas.map((l, i) => <tr key={`p${i}`}><td style={{ ...td, textAlign: "left" }}>Planta (MAQUILA)</td><td style={tdL}>{[l.proveedor, l.concepto, l.numeroFactura ? `fact. ${l.numeroFactura}` : ""].filter(Boolean).join(" · ")}</td><td style={td}>{money(l.monto)}</td></tr>) : null}
                <tr style={{ background: C.canvas }}><td style={tdL} colSpan={2}>Total</td><td style={{ ...td, fontWeight: 900 }}>{money(actual.gastos)}</td></tr>
              </tbody>
            </table>
          ) : (
            <TablaCuotasPago db={db} ym={ym} cuotasLista={actual.cuotasLista} mapa={mapaPagos} liquidaciones={liqRetiro} prestaciones={prestaciones} puedeEditar={!!isAdmin} compacto />
          )}
        </Ventana>
      ) : null}
    </div>
  );
}

// (2026-11-05, a pedido de Fredy) ¿El Presupuesto de Clientes alcanza para lo que debo pagar? Compara contra lo confirmado (piso seguro) y contra
// el estimado del mes (por tipo de nómina: lo confirmado si está completo; si no, se completa con el mes anterior), y mira el ritmo de abonos.
const NIVELES = {
  verde: { txt: "Sí cumplo", color: C.green, bg: C.greenBg },
  ambar: { txt: "En riesgo", color: C.amber, bg: C.amberBg },
  rojo: { txt: "No alcanza", color: C.red, bg: C.redBg },
  sin_dato: { txt: "Sin datos", color: C.gris, bg: C.canvas },
  sin_presupuesto: { txt: "Sin presupuesto", color: C.gris, bg: C.canvas },
};
const pct = (x) => (x === null || x === undefined ? "—" : `${(x * 100).toFixed(0)} %`);
function CumplePresupuesto({ ym, cumpl, confirmado, estimado, onProbar, probando, msgPrueba }) {
  const nv = NIVELES[cumpl.nivel] || NIVELES.sin_dato;
  const mes = minusculaMes(ym);
  const razones = [];
  if (cumpl.ratioPres !== null) {
    razones.push(cumpl.ratioPres >= 1
      ? `el presupuesto de clientes (${money(cumpl.presupuestado)}) cubre lo estimado (${money(estimado.total)}) con ${money(cumpl.presupuestado - estimado.total)} de sobra`
      : `el presupuesto de clientes (${money(cumpl.presupuestado)}) queda ${money(estimado.total - cumpl.presupuestado)} por debajo de lo estimado (${money(estimado.total)})`);
  }
  if (cumpl.ratioRitmo !== null) {
    razones.push(cumpl.ratioRitmo >= 1
      ? `al ritmo actual los abonos cerrarían en ${money(cumpl.proyeccion)}, suficiente para lo estimado`
      : `al ritmo actual los abonos cerrarían en ${money(cumpl.proyeccion)}, ${money(estimado.total - cumpl.proyeccion)} por debajo de lo estimado`);
  }
  const veredicto = cumpl.nivel === "sin_presupuesto"
    ? `No hay presupuesto de clientes cargado para ${mes}. Cárgalo en Financiera → Presupuesto Clientes para saber si se cumple.`
    : razones.length ? `${nv.txt}: ${razones.join("; ")}.` : "Todavía no hay datos suficientes para comparar.";
  const cat = (k) => cumpl.porCategoria.find((c) => c.categoria === k) || { presupuestado: 0, abonado: 0 };
  const nom = cat("Anticipo Nómina");
  const ins = cat("Anticipo Insumos");
  const maq = cat("Anticipo Maquinaria");
  const filas = [
    { k: "nom", label: "Anticipo Nómina ↔ nómina, seguridad social y provisiones", pres: nom.presupuestado, ab: nom.abonado, debo: estimado.nomina + estimado.seguridad + estimado.provisiones },
    { k: "res", label: "Insumos y Maquinaria ↔ gastos del Excel y cuotas", pres: ins.presupuestado + maq.presupuestado, ab: ins.abonado + maq.abonado, debo: estimado.gastos + estimado.cuotas },
  ];
  const textoFuente = (f) => `${f.tipo}: ${f.fuente === "confirmado" ? "confirmado" : f.fuente === "parcial" ? "1 quincena confirmada + el resto del mes anterior" : "mes anterior"}`;
  const origenGastos = estimado.gastosOrigen === "guardado" ? "guardados este mes" : estimado.gastosOrigen === "anterior" ? "del último mes cargado" : "sin cargar";
  return (
    <div style={{ ...caja, marginBottom: 16, borderColor: nv.color, borderWidth: 1.5 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ fontSize: 15, fontWeight: 900, color: C.ink }}>¿Cumplo con el presupuesto de clientes en {mes}?</div>
        <span style={{ padding: "3px 12px", borderRadius: 999, background: nv.bg, color: nv.color, fontSize: 12, fontWeight: 900, border: `1px solid ${nv.color}` }}>{nv.txt}</span>
        {onProbar ? <div style={{ marginLeft: "auto" }}><Boton chico onClick={onProbar} disabled={probando}>{probando ? "Enviando…" : "✉ Enviarme el correo de prueba"}</Boton></div> : null}
      </div>
      {msgPrueba ? <div style={{ fontSize: 12, color: C.slate, marginBottom: 8 }}>{msgPrueba}</div> : null}
      <div style={{ fontSize: 13, color: C.ink, lineHeight: 1.55, marginBottom: 12 }}>{veredicto}</div>
      {cumpl.nivel !== "sin_presupuesto" ? (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
            <Tarjeta titulo="Presupuesto de clientes" valor={money(cumpl.presupuestado)} sub={`${cumpl.lineas} ${cumpl.lineas === 1 ? "línea" : "líneas"} · Anticipo Tela no cuenta`} />
            <Tarjeta titulo="Abonado hasta hoy" valor={money(cumpl.abonado)} colorValor={C.blue} sub={`${pct(cumpl.avance)} del presupuesto · faltan ${money(cumpl.faltaAbonar)}`} />
            <Tarjeta titulo="Debo pagar · confirmado" valor={money(confirmado.total)} sub={cumpl.coberturaConfirmado >= 0 ? `El presupuesto lo cubre con ${money(cumpl.coberturaConfirmado)} de sobra` : `Al presupuesto le faltan ${money(-cumpl.coberturaConfirmado)} para cubrirlo`} />
            <Tarjeta titulo="Debo pagar · estimado del mes" valor={money(estimado.total)} fondo={C.amberBg} borde="#F0DDB4" sub={cumpl.coberturaEstimado >= 0 ? `El presupuesto lo cubre con ${money(cumpl.coberturaEstimado)} de sobra` : `Al presupuesto le faltan ${money(-cumpl.coberturaEstimado)} para cubrirlo`} />
          </div>
          {cumpl.estado === "en curso" ? (
            <div style={{ fontSize: 12.5, color: C.slate, lineHeight: 1.55, marginBottom: 10 }}>
              <b style={{ color: C.ink }}>Ritmo:</b> van {cumpl.transcurridos} de {cumpl.diasTotal} días de trabajo del mes (sin festivos). {cumpl.proyeccion !== null ? <>Al ritmo actual los abonos cerrarían en <b>{money(cumpl.proyeccion)}</b>{cumpl.confiable ? "" : " (pocos días transcurridos: tómalo como referencia)"}. </> : null}
              {cumpl.faltaParaEstimado > 0 && cumpl.abonoPorDia !== null ? <>Para cubrir lo estimado faltan <b>{money(cumpl.faltaParaEstimado)}</b>, unos <b>{money(cumpl.abonoPorDia)}</b> por día de trabajo que queda.</> : cumpl.faltaParaEstimado <= 0 ? <>Lo abonado ya cubre lo estimado.</> : null}
            </div>
          ) : null}
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={thL}>Por categoría</th><th style={th}>Presupuesto</th><th style={th}>Abonado</th><th style={th}>Debo pagar (estimado)</th><th style={th}>Presupuesto − pagar</th></tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.k}>
                    <td style={tdL}>{f.label}</td><td style={td}>{money(f.pres)}</td><td style={td}>{money(f.ab)}</td><td style={td}>{money(f.debo)}</td>
                    <td style={{ ...td, fontWeight: 800, color: f.pres - f.debo >= 0 ? C.green : C.red }}>{money(f.pres - f.debo)}</td>
                  </tr>
                ))}
                <tr style={{ background: C.canvas }}>
                  <td style={{ ...tdL, fontWeight: 900, borderBottom: "none" }}>Total</td>
                  <td style={{ ...td, fontWeight: 900, borderBottom: "none" }}>{money(cumpl.presupuestado)}</td>
                  <td style={{ ...td, fontWeight: 900, borderBottom: "none" }}>{money(cumpl.abonado)}</td>
                  <td style={{ ...td, fontWeight: 900, borderBottom: "none" }}>{money(estimado.total)}</td>
                  <td style={{ ...td, fontWeight: 900, borderBottom: "none", color: cumpl.coberturaEstimado >= 0 ? C.green : C.red }}>{money(cumpl.coberturaEstimado)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      <div style={{ fontSize: 11.5, color: C.slate, lineHeight: 1.55, marginTop: 10 }}>
        <b>Cómo se estima el mes:</b> {estimado.fuentes.length ? estimado.fuentes.map(textoFuente).join(" · ") : "sin nómina de este mes ni del anterior"}; gastos del Excel {origenGastos}; cuotas vigentes del mes. El semáforo toma el peor de dos controles: que el presupuesto cubra lo estimado (verde desde 100 %, en riesgo desde 85 %) y que el ritmo de abonos, con al menos 5 días de trabajo, también lo cubra. Los abonos salen de los ingresos que clasificas en Financiera → Ingresos. Cada lunes a las 8 a. m. este resumen (con las órdenes de compra pendientes) le llega por correo a Gerencia y Tesorería.
      </div>
    </div>
  );
}

function Escalon({ pasos }) {
  const [abierto, setAbierto] = useState(null);
  const tope = Math.max(1, ...pasos.map((p) => p.total));
  if (!pasos.length || tope <= 1) return <div style={{ fontSize: 12.5, color: C.slate }}>Todavía no hay cuotas registradas.</div>;
  const paso = abierto ? pasos.find((p) => p.ym === abierto) : null;
  const anterior = paso ? pasos[pasos.indexOf(paso) - 1] : null;
  return (
    <div>
      <div style={{ maxHeight: 420, overflowY: "auto", paddingRight: 4 }}>
        {pasos.map((p, i) => (
          <button key={p.ym} type="button" onClick={() => setAbierto(p.ym)} title="Ver qué cuotas se pagan desde este mes"
            style={{ display: "block", width: "100%", textAlign: "left", border: "none", background: "transparent", padding: "4px 6px", margin: "0 0 5px", borderRadius: 8, cursor: "pointer", fontFamily: "inherit", color: C.ink }}>
            <div style={{ fontSize: 11.5, color: C.slate, display: "flex", gap: 8 }}>
              <span>{i === 0 ? `Desde ${nombreMes(p.ym)}` : nombreMes(p.ym)}</span>
              <span style={{ marginLeft: "auto", color: C.red, fontWeight: 700 }}>ver detalle ›</span>
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{money(p.total)}</div>
            <div style={{ height: 7, width: `${(p.total / tope) * 100}%`, minWidth: p.total > 0 ? 4 : 0, background: C.red, borderRadius: 4, marginTop: 3 }} />
          </button>
        ))}
      </div>
      <div style={{ fontSize: 11.5, color: C.slate, marginTop: 4 }}>Cuando se acaba una cuota, lo que necesitas al mes baja solo. Toca un mes para ver qué se paga.</div>
      {paso ? (
        <Ventana titulo={`Endeudamiento desde ${nombreMes(paso.ym)}`} sub={`Lo que debes pagar cada mes en cuotas a partir de ${nombreMes(paso.ym)}, hasta el siguiente escalón.`} onClose={() => setAbierto(null)} ancho={760}>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
            <Tarjeta titulo="Pago mensual en cuotas" valor={money(paso.total)} sub={`${paso.lista.length} cuota${paso.lista.length === 1 ? "" : "s"} vigente${paso.lista.length === 1 ? "" : "s"}`} />
            {anterior ? <Tarjeta titulo="Baja frente al escalón anterior" valor={money(anterior.total - paso.total)} sub={`Antes (${nombreMes(anterior.ym)}): ${money(anterior.total)}`} colorValor={C.green} /> : null}
          </div>
          {paso.lista.length ? (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr><th style={thL}>Cuota</th><th style={thL}>Acreedor</th><th style={th}>Valor mensual</th><th style={th}>Día de pago</th><th style={th}>Termina</th></tr></thead>
                <tbody>
                  {[...paso.lista].sort((a, b) => (Number(b.valorMensual) || 0) - (Number(a.valorMensual) || 0)).map((c, k) => (
                    <tr key={c.id || k}>
                      <td style={tdL}>{c.nombre}</td>
                      <td style={{ ...td, textAlign: "left" }}>{c.acreedor || "—"}</td>
                      <td style={td}>{money(c.valorMensual)}</td>
                      <td style={td}>{c.diaPago ? `día ${c.diaPago}` : "—"}</td>
                      <td style={td}>{c.hasta ? nombreMes(c.hasta) : "Sin fecha de fin"}</td>
                    </tr>
                  ))}
                  <tr><td style={{ ...tdL, borderTop: `2px solid ${C.ink}` }} colSpan={2}>Total al mes</td><td style={{ ...td, fontWeight: 800, borderTop: `2px solid ${C.ink}` }}>{money(paso.total)}</td><td style={{ ...td, borderTop: `2px solid ${C.ink}` }} colSpan={2} /></tr>
                </tbody>
              </table>
            </div>
          ) : <div style={{ fontSize: 13, color: C.slate }}>Desde este mes no queda ninguna cuota vigente: no hay deuda por cuotas.</div>}
          {paso.terminan && paso.terminan.length ? (
            <div style={{ marginTop: 14, fontSize: 12.5, lineHeight: 1.6 }}>
              <div style={{ fontWeight: 800, marginBottom: 4 }}>Cuotas que se terminaron antes de este mes</div>
              {paso.terminan.map((c, k) => <div key={c.id || k}>{c.nombre}{c.acreedor ? ` (${c.acreedor})` : ""} — {money(c.valorMensual)} al mes, última cuota en {nombreMes(c.hasta)}</div>)}
            </div>
          ) : null}
          {paso.sinFin ? <div style={{ marginTop: 12, fontSize: 12, color: C.amber }}>Alguna cuota de esta lista no tiene fecha de fin, así que este pago no baja solo.</div> : null}
        </Ventana>
      ) : null}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
const FORM_VACIO = { id: "", nombre: "", acreedor: "", valorMensual: "", diaPago: "", desde: "", hasta: "", nota: "", vinculoLiquidaciones: false };
const entrada = { width: "100%", padding: "9px 11px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" };

export function EndeudamientoView({ db, isAdmin }) {
  const hoy = useMemo(() => new Date(Date.now() - 5 * 3600 * 1000), []);
  const ymHoy = `${hoy.getUTCFullYear()}-${String(hoy.getUTCMonth() + 1).padStart(2, "0")}`;
  const { cuotas, error } = useCuotas(db);
  // (2026-11-21, a pedido de Fredy) Abonos y saldo que pasa al mes siguiente: lo pagado de cada cuota este mes, lo que falta y lo que viene de meses anteriores.
  const { mapa: mapaPagos } = useCuotasPagos(db);
  const saldos = useMemo(() => arrastreCuotas(cuotas, mapaPagos, ymHoy, ymHoy), [cuotas, mapaPagos, ymHoy]);
  const [abono, setAbono] = useState(null); // { cuota, monto, fecha }
  const [form, setForm] = useState(null);
  const [borrar, setBorrar] = useState(null);
  const [msg, setMsg] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [verTerminadas, setVerTerminadas] = useState(false);
  // (2026-11-10, a pedido de Fredy) «Traer liquidaciones pendientes»: el total «No pagadas» de las liquidaciones de retiro de Nómina se puede traer a la cuota de liquidaciones.
  const [liqs, setLiqs] = useState([]);
  const [verLiq, setVerLiq] = useState(false);
  useEffect(() => onSnapshot(collection(db, "nomina_liquidaciones_retiro"), (s) => setLiqs(s.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}), [db]);
  const liqPend = useMemo(() => liqs.filter((l) => l.estadoPago !== "pagada" && saldoRetiro(l) > 0).sort((a, b) => saldoRetiro(b) - saldoRetiro(a)), [liqs]);
  const liqTotal = Math.round(liqPend.reduce((s, l) => s + saldoRetiro(l), 0));
  const esCuotaLiq = (c) => !!c.vinculoLiquidaciones || /liquidaci/i.test(String(c.nombre || ""));
  async function traerLiq(c) {
    setMsg("");
    setGuardando(true);
    try { await setDoc(doc(db, COL_CUOTAS, c.id), { valorMensual: liqTotal, vinculoLiquidaciones: true, actualizadoEn: new Date().toISOString() }, { merge: true }); }
    catch (err) { setMsg(`No se pudo traer de Nómina: ${err?.message || err}`); }
    finally { setGuardando(false); }
  }

  const estadoDe = (c) => (c.desde > ymHoy ? "futura" : c.hasta && c.hasta < ymHoy ? (saldos[c.id] > 0 ? "saldo" : "terminada") : c.hasta && c.hasta <= sumarMes(ymHoy, 2) ? "pronto" : "vigente");
  const ordenadas = useMemo(() => [...cuotas].sort((a, b) => (a.hasta || "9999-99").localeCompare(b.hasta || "9999-99") || String(a.nombre).localeCompare(String(b.nombre))), [cuotas]);
  const activas = ordenadas.filter((c) => estadoDe(c) !== "terminada");
  const terminadas = ordenadas.filter((c) => estadoDe(c) === "terminada");
  const hoyCuotas = cuotasDelMes(cuotas, ymHoy, saldos);
  const hoyISOAbono = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
  async function registrarAbono() {
    const monto = Math.round(Number(abono?.monto) || 0);
    if (!(monto > 0)) { setMsg("Escribe un abono mayor que 0."); return; }
    setGuardando(true);
    setMsg("");
    try { await abonarCuota(db, abono.cuota.id, ymHoy, monto, mapaPagos, abono.fecha || hoyISOAbono); setAbono(null); }
    catch (err) { setMsg(`No se pudo guardar el abono: ${err?.message || err}`); }
    finally { setGuardando(false); }
  }
  const pasos = escalonCuotas(cuotas, ymHoy);

  const ETIQUETA = { vigente: ["Vigente", C.green, C.greenBg], pronto: ["Termina pronto", C.amber, C.amberBg], futura: ["Aún no empieza", C.blue, C.blueBg], terminada: ["Terminada", C.slate, C.canvas], saldo: ["Terminó con saldo", C.red, C.redBg] };

  function validar(f) {
    if (!f.nombre.trim()) return "Escribe el nombre de la cuota.";
    if (!(Number(f.valorMensual) > 0)) return "El valor mensual debe ser mayor que 0.";
    if (!/^\d{4}-\d{2}$/.test(f.desde)) return "Elige el mes en que empieza.";
    if (f.hasta && !/^\d{4}-\d{2}$/.test(f.hasta)) return "El mes en que termina no es válido.";
    if (f.hasta && f.hasta < f.desde) return "La cuota no puede terminar antes de empezar.";
    if (f.diaPago !== "" && !(Number(f.diaPago) >= 1 && Number(f.diaPago) <= 31)) return "El día de pago va de 1 a 31.";
    return "";
  }
  async function guardar() {
    const e = validar(form);
    if (e) { setMsg(e); return; }
    setGuardando(true);
    setMsg("");
    try {
      const id = form.id || `cuota_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const previa = cuotas.find((c) => c.id === id);
      await setDoc(doc(db, COL_CUOTAS, id), {
        nombre: form.nombre.trim(), acreedor: form.acreedor.trim(), vinculoLiquidaciones: !!form.vinculoLiquidaciones, valorMensual: Number(form.valorMensual), diaPago: form.diaPago === "" ? null : Number(form.diaPago),
        desde: form.desde, hasta: form.hasta || "", nota: form.nota.trim(), creadoEn: previa?.creadoEn || new Date().toISOString(), actualizadoEn: new Date().toISOString(),
      }, { merge: true });
      setForm(null);
    } catch (err) { setMsg(`No se pudo guardar: ${err?.message || err}`); }
    finally { setGuardando(false); }
  }
  async function eliminar() {
    if (!borrar) return;
    setGuardando(true);
    try { await deleteDoc(doc(db, COL_CUOTAS, borrar.id)); setBorrar(null); setMsg(""); }
    catch (err) { setMsg(`No se pudo eliminar (solo un administrador puede): ${err?.message || err}`); setBorrar(null); }
    finally { setGuardando(false); }
  }
  const campo = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const fila = (c) => {
    const [txt, col, fondo] = ETIQUETA[estadoDe(c)];
    const mes = hoyCuotas.lista.find((x) => x.id === c.id); // la cuota tal como cuenta este mes (con el saldo de meses anteriores)
    const pagadoMes = Number(mapaPagos[`${c.id}__${ymHoy}`]?.pagado) || 0;
    const faltaMes = mes ? Math.max(0, mes.valorMensual - pagadoMes) : 0;
    const notaSaldo = mes ? textoSaldoCuota(mes) : "";
    return (
      <tr key={c.id}>
        <td style={tdL}>{c.nombre}{c.acreedor ? <div style={{ fontSize: 11, fontWeight: 500, color: C.slate }}>{c.acreedor}</div> : null}{esCuotaLiq(c) ? (
          <div style={{ marginTop: 3, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 11, fontWeight: 700, color: Math.abs(liqTotal - (Number(c.valorMensual) || 0)) <= 1 ? C.green : C.amber }}>
            <span>{Math.abs(liqTotal - (Number(c.valorMensual) || 0)) <= 1 ? `✓ Igual al pendiente de Nómina (${liqPend.length} ${liqPend.length === 1 ? "persona" : "personas"})` : `Nómina hoy: ${money(liqTotal)} · ${liqPend.length} ${liqPend.length === 1 ? "persona" : "personas"}`}</span>
            {isAdmin && Math.abs(liqTotal - (Number(c.valorMensual) || 0)) > 1 ? <Boton chico onClick={() => traerLiq(c)} disabled={guardando}>Traer de Nómina</Boton> : null}
            <Boton chico onClick={() => setVerLiq(true)}>Ver quién</Boton>
          </div>
        ) : null}{c.nota ? <div style={{ fontSize: 11, fontWeight: 500, color: C.slate }}>{c.nota}</div> : null}</td>
        <td style={td}>{money(c.valorMensual)}{mes && Number(mes.arrastre) ? <div style={{ fontSize: 10.5, fontWeight: 700, color: mes.arrastre > 0 ? C.amber : C.green }}>{notaSaldo}</div> : null}</td>
        <td style={td}>{c.diaPago ? `día ${c.diaPago}` : "—"}</td>
        <td style={td}>{nombreMes(c.desde)}</td>
        <td style={td}>{c.hasta ? nombreMes(c.hasta) : "Sin fecha"}</td>
        <td style={{ ...td, color: pagadoMes > 0 ? C.green : C.slate, fontWeight: 700 }}>{mes ? money(pagadoMes) : "—"}</td>
        <td style={{ ...td, fontWeight: 800, color: !mes ? C.slate : faltaMes > 0 ? C.red : C.green }}>{!mes ? "—" : faltaMes > 0 ? money(faltaMes) : mes.valorMensual > 0 ? "✓ Pagada" : "—"}</td>
        <td style={{ ...td, textAlign: "center" }}><span style={{ fontSize: 11, fontWeight: 800, color: col, background: fondo, padding: "2px 9px", borderRadius: 10 }}>{txt}</span></td>
        {isAdmin ? <td style={{ ...td, textAlign: "right" }}><span style={{ display: "inline-flex", gap: 6 }}>{mes && faltaMes > 0 ? <Boton chico onClick={() => { setMsg(""); setAbono({ cuota: c, monto: String(Math.round(faltaMes)), fecha: hoyISOAbono }); }}>Abonar</Boton> : null}<Boton chico onClick={() => { setMsg(""); setForm({ ...FORM_VACIO, ...c, valorMensual: String(c.valorMensual ?? ""), diaPago: c.diaPago == null ? "" : String(c.diaPago), hasta: c.hasta || "", acreedor: c.acreedor || "", nota: c.nota || "" }); }}>Editar</Boton><Boton chico onClick={() => setBorrar(c)}>Eliminar</Boton></span></td> : null}
      </tr>
    );
  };
  const cabecera = <thead><tr><th style={thL}>Cuota</th><th style={th}>Valor mensual</th><th style={th}>Se paga</th><th style={th}>Empieza</th><th style={th}>Termina</th><th style={th}>Pagado {nombreMes(ymHoy).split(" ")[0].toLowerCase()}</th><th style={th}>Falta</th><th style={{ ...th, textAlign: "center" }}>Estado</th>{isAdmin ? <th style={th} /> : null}</tr></thead>;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 6 }}>
        <h2 style={{ margin: 0, fontSize: 21, fontWeight: 900, color: C.ink }}>Endeudamiento</h2>
        <div style={{ flex: 1 }} />
        {isAdmin && liqTotal > 0 && !cuotas.some(esCuotaLiq) ? <Boton onClick={() => { setMsg(""); setForm({ ...FORM_VACIO, nombre: "LIQUIDACIONES PENDIENTES", acreedor: "TRABAJADORES", valorMensual: String(liqTotal), diaPago: "25", desde: ymHoy, hasta: ymHoy, vinculoLiquidaciones: true }); }}>＋ Traer liquidaciones de Nómina ({money(liqTotal)})</Boton> : null}
        {isAdmin ? <Boton variante="oscuro" onClick={() => { setMsg(""); setForm({ ...FORM_VACIO, desde: ymHoy }); }}>＋ Agregar cuota</Boton> : null}
      </div>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 16, maxWidth: 840, lineHeight: 1.5 }}>
        Las cuotas que pagas cada mes (créditos, leasing, acuerdos con proveedores). Cada una suma en «Cuánto debo pagar» los meses entre su inicio y su fin. {isAdmin ? "" : "Solo un administrador puede agregarlas o cambiarlas."}
      </div>
      {error ? <div style={{ background: C.redBg, color: C.red, borderRadius: 10, padding: "10px 14px", fontSize: 13, marginBottom: 12 }}>{error}</div> : null}
      {msg ? <div style={{ background: C.redBg, color: C.red, borderRadius: 10, padding: "10px 14px", fontSize: 13, marginBottom: 12 }}>{msg}</div> : null}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <Tarjeta fondo={C.redBg} borde="#F3C9C2" colorValor={C.red} titulo={`Cuotas de ${minusculaMes(ymHoy)}`} valor={money(hoyCuotas.total)} sub={`${hoyCuotas.lista.length} ${hoyCuotas.lista.length === 1 ? "cuota vigente" : "cuotas vigentes"}${hoyCuotas.arrastre ? ` · incluye ${money(hoyCuotas.arrastre)} de meses anteriores` : ""}`} />
        <Tarjeta titulo="Próxima en terminar" valor={(() => { const p = hoyCuotas.lista.filter((c) => c.hasta).sort((a, b) => a.hasta.localeCompare(b.hasta))[0]; return p ? nombreMes(p.hasta) : "—"; })()} sub={(() => { const p = hoyCuotas.lista.filter((c) => c.hasta).sort((a, b) => a.hasta.localeCompare(b.hasta))[0]; return p ? `${p.nombre} · ${money(p.valorMensual)} al mes` : "Ninguna vigente tiene fecha de fin"; })()} />
        <Tarjeta titulo="Cuando termine la última" valor={(() => { const f = hoyCuotas.lista.map((c) => c.hasta); return f.length && f.every(Boolean) ? nombreMes(f.sort().slice(-1)[0]) : "—"; })()} sub={hoyCuotas.lista.some((c) => !c.hasta) ? "Alguna cuota vigente no tiene fecha de fin" : "Sin deuda por cuotas después de esa fecha"} />
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 16 }}>
        <div style={{ ...caja, flex: "1.6 1 560px", overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            {cabecera}
            <tbody>
              {activas.map(fila)}
              {!activas.length && <tr><td colSpan={isAdmin ? 9 : 8} style={{ ...td, textAlign: "left", color: C.slate }}>Todavía no hay cuotas.{isAdmin ? " Usa «Agregar cuota»." : ""}</td></tr>}
              {verTerminadas ? terminadas.map(fila) : null}
            </tbody>
          </table>
          {terminadas.length > 0 ? <div style={{ marginTop: 10 }}><Boton chico onClick={() => setVerTerminadas((v) => !v)}>{verTerminadas ? "Ocultar terminadas" : `Ver terminadas (${terminadas.length})`}</Boton></div> : null}
        </div>
        <div style={{ ...caja, flex: "1 1 300px" }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 8 }}>Cuánto baja lo que pago por cuotas</div>
          <Escalon pasos={pasos} />
        </div>
      </div>

      {form ? (
        <Ventana titulo={form.id ? "Editar cuota" : "Agregar cuota"} ancho={560} onClose={() => setForm(null)}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <label style={{ gridColumn: "1 / -1", fontSize: 12, fontWeight: 700, color: C.slate }}>Nombre de la cuota<input style={entrada} value={form.nombre} onChange={campo("nombre")} placeholder="Ej.: Crédito de capital de trabajo" /></label>
            <label style={{ gridColumn: "1 / -1", fontSize: 12, fontWeight: 700, color: C.slate }}>A quién se paga<input style={entrada} value={form.acreedor} onChange={campo("acreedor")} placeholder="Banco, leasing, proveedor…" /></label>
            <label style={{ fontSize: 12, fontWeight: 700, color: C.slate }}>Valor mensual ($)<input style={entrada} type="number" min="0" value={form.valorMensual} onChange={campo("valorMensual")} /></label>
            <label style={{ fontSize: 12, fontWeight: 700, color: C.slate }}>Día de pago (1 a 31)<input style={entrada} type="number" min="1" max="31" value={form.diaPago} onChange={campo("diaPago")} /></label>
            <label style={{ fontSize: 12, fontWeight: 700, color: C.slate }}>Empieza (mes)<input style={entrada} type="month" value={form.desde} onChange={campo("desde")} /></label>
            <label style={{ fontSize: 12, fontWeight: 700, color: C.slate }}>Termina (mes, opcional)<input style={entrada} type="month" value={form.hasta} onChange={campo("hasta")} /></label>
            {liqTotal > 0 || form.vinculoLiquidaciones ? (
              <div style={{ gridColumn: "1 / -1", fontSize: 12, color: C.slate, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <Boton chico onClick={() => setForm((f) => ({ ...f, valorMensual: String(liqTotal), vinculoLiquidaciones: true }))}>Traer de Nómina: {money(liqTotal)}</Boton>
                <span>{liqPend.length} {liqPend.length === 1 ? "liquidación pendiente" : "liquidaciones pendientes"} («No pagadas») en Nómina.{form.vinculoLiquidaciones ? " Esta cuota queda marcada como de liquidaciones." : ""}</span>
              </div>
            ) : null}
            <label style={{ gridColumn: "1 / -1", fontSize: 12, fontWeight: 700, color: C.slate }}>Nota (opcional)<input style={entrada} value={form.nota} onChange={campo("nota")} /></label>
          </div>
          {msg ? <div style={{ color: C.red, fontSize: 12.5, marginTop: 10 }}>{msg}</div> : null}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
            <Boton onClick={() => setForm(null)}>Cancelar</Boton>
            <Boton variante="oscuro" onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : "Guardar cuota"}</Boton>
          </div>
        </Ventana>
      ) : null}
      {abono ? (
        <Ventana titulo={`Abonar a ${abono.cuota.nombre}`} sub={`Cuota de ${nombreMes(ymHoy)}. Lo que no se pague este mes pasa a la cuota del mes siguiente.`} ancho={460} onClose={() => setAbono(null)}>
          {(() => {
            const m = hoyCuotas.lista.find((x) => x.id === abono.cuota.id);
            const pag = Number(mapaPagos[`${abono.cuota.id}__${ymHoy}`]?.pagado) || 0;
            const falta = m ? Math.max(0, m.valorMensual - pag) : 0;
            const quedaria = Math.max(0, falta - (Number(abono.monto) || 0));
            const movs = Array.isArray(mapaPagos[`${abono.cuota.id}__${ymHoy}`]?.abonos) ? mapaPagos[`${abono.cuota.id}__${ymHoy}`].abonos : [];
            return (
              <div style={{ fontSize: 13, color: C.ink, lineHeight: 1.6 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>Cuota de este mes{m && Number(m.arrastre) ? ` (${money(m.base)} ${m.arrastre > 0 ? "+" : "−"} ${money(Math.abs(m.arrastre))} de meses anteriores)` : ""}</span><b>{money(m ? m.valorMensual : 0)}</b></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>Ya abonado</span><b style={{ color: C.green }}>{money(pag)}</b></div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}><span>Falta</span><b style={{ color: C.red }}>{money(falta)}</b></div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: C.slate }}>Monto del abono ($)<input style={entrada} type="number" min="0" value={abono.monto} onChange={(e) => setAbono((a) => ({ ...a, monto: e.target.value }))} /></label>
                  <label style={{ fontSize: 12, fontWeight: 700, color: C.slate }}>Fecha<input style={entrada} type="date" value={abono.fecha} onChange={(e) => setAbono((a) => ({ ...a, fecha: e.target.value }))} /></label>
                </div>
                <div style={{ marginTop: 10, fontSize: 12.5, color: quedaria > 0 ? C.amber : C.green, fontWeight: 700 }}>{quedaria > 0 ? `Quedaría faltando ${money(quedaria)}: si no se paga este mes, pasa a la cuota del mes siguiente.` : "Con este abono la cuota queda pagada."}</div>
                {movs.length ? <div style={{ marginTop: 10, fontSize: 11.5, color: C.slate }}><b>Movimientos de este mes:</b> {movs.map((a, i) => <span key={i} style={{ marginRight: 10 }}>{a.fecha} · {money(a.monto)}</span>)}</div> : null}
              </div>
            );
          })()}
          {msg ? <div style={{ color: C.red, fontSize: 12.5, marginTop: 10 }}>{msg}</div> : null}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
            <Boton onClick={() => setAbono(null)}>Cancelar</Boton>
            <Boton variante="oscuro" onClick={registrarAbono} disabled={guardando}>{guardando ? "Guardando…" : "Registrar abono"}</Boton>
          </div>
        </Ventana>
      ) : null}
      {verLiq ? (
        <Ventana titulo="Liquidaciones pendientes en Nómina" ancho={520} onClose={() => setVerLiq(false)}>
          {!liqPend.length ? <div style={{ fontSize: 13, color: C.slate }}>No hay liquidaciones «No pagadas» en Nómina.</div> : (
            <div>
              {liqPend.map((l) => <div key={l.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, padding: "4px 0", borderBottom: `1px solid ${C.border}` }}><span>{l.nombre || "—"}</span><b style={{ fontVariantNumeric: "tabular-nums" }}>{money(saldoRetiro(l))}</b></div>)}
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13.5, padding: "8px 0 0", fontWeight: 900 }}><span>Total ({liqPend.length})</span><span>{money(liqTotal)}</span></div>
            </div>
          )}
        </Ventana>
      ) : null}
      {borrar ? (
        <Ventana titulo="Eliminar cuota" ancho={460} onClose={() => setBorrar(null)}>
          <div style={{ fontSize: 13.5, lineHeight: 1.6, color: C.ink }}>¿Eliminar «{borrar.nombre}» ({money(borrar.valorMensual)} al mes)? Dejará de sumar en todos los meses, también en los anteriores. Si solo terminó, mejor ponle el mes en que termina.</div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
            <Boton onClick={() => setBorrar(null)}>Cancelar</Boton>
            <Boton variante="rojo" onClick={eliminar} disabled={guardando}>Sí, eliminar</Boton>
          </div>
        </Ventana>
      ) : null}
    </div>
  );
}

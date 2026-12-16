import { useState, useEffect, Fragment } from "react";
import { initializeApp, getApps } from "firebase/app";
import { getFirestore, collection, doc, setDoc, deleteDoc, onSnapshot, query, where, writeBatch } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { abrirRecibosLiquidacionLote, useContextoVacaciones } from "./modulo-nomina";
import { CuantoPagarMesView, EndeudamientoView } from "./financiera-cuanto-pagar";
import QuePagarPrimero from "./financiera-que-pagar";
import { IngresosView } from "./financiera-ingresos";
import ProgramarPagosView from "./financiera-programar-pagos";
import ProyeccionDeudaView, { useProyeccionMensual } from "./financiera-proyeccion-deuda";
import InsumosOperarView from "./financiera-insumos";
import DireccionFinancieraView from "./financiera-direccion";
import LoQueCuestaOperarView from "./financiera-operar";
import CostosEquilibrioView from "./financiera-costos-equilibrio";
import CorreosView from "./modulo-correos";

const firebaseConfig = {
  apiKey: "AIzaSyBDNvCaem-IbP0Z87eBt1pBtDy8sZdkEqc",
  authDomain: "techpack-yanko-f37b8.firebaseapp.com",
  projectId: "techpack-yanko-f37b8",
  storageBucket: "techpack-yanko-f37b8.firebasestorage.app",
  messagingSenderId: "700796768091",
  appId: "1:700796768091:web:5ab0db90c17390e6e7547e",
};
const fbApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const db = getFirestore(fbApp);
const functionsClient = getFunctions(fbApp);
async function fsSave(col, id, data) {
  await setDoc(doc(db, col, id), data, { merge: true });
}
async function fsDelete(col, id) {
  await deleteDoc(doc(db, col, id));
}

// ─── TOKENS (mismos de los demás módulos, para mantener el mismo look) ────────
const C = {
  ink: "#1A1A2E",
  slate: "#5A5A7A",
  border: "#E8E2DB",
  canvas: "#F7F4F0",
  white: "#FFFFFF",
  seam: "#C8B8A2",
  green: "#2D9E6B",
  greenBg: "#EBF7F2",
  red: "#E85D4A",
  redBg: "#FDF0EE",
  blue: "#3D6B9E",
  blueBg: "#EBF1F7",
  amber: "#C47C1A",
  amberBg: "#FDF5E6",
  violet: "#7B5EA7",
  violetBg: "#F3EEF9",
};
function fmtMoney(n) {
  return "$ " + Number(n || 0).toLocaleString("es-CO", { maximumFractionDigits: 0 });
}
const MESES_LARGO = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
// ─── UI ATOMS (mismas de los demás módulos) ───────────────────────────────────
function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: C.slate, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 6 }}>
        {label}
      </label>
      {children}
    </div>
  );
}
function FInput({ value, onChange, placeholder, type = "text" }) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit" }}
    />
  );
}
function FSel({ value, onChange, options, placeholder = "Seleccionar..." }) {
  return (
    <select
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
      style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit" }}
    >
      <option value="">{placeholder}</option>
      {(options || []).map((o) => (
        <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>
      ))}
    </select>
  );
}
function Btn({ children, onClick, variant = "primary", small, disabled }) {
  const S = {
    primary: { background: C.ink, color: C.white, border: "none" },
    secondary: { background: C.canvas, color: C.ink, border: `1px solid ${C.border}` },
    success: { background: C.green, color: C.white, border: "none" },
    danger: { background: C.red, color: C.white, border: "none" },
    ghost: { background: "transparent", color: C.blue, border: `1.5px solid ${C.blue}` },
  };
  const s = S[variant] || S.primary;
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        ...s,
        borderRadius: 8,
        padding: small ? "5px 10px" : "9px 18px",
        fontWeight: 700,
        fontSize: small ? 12 : 13,
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: "inherit",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {children}
    </button>
  );
}
function Modal({ title, onClose, children, width = 560 }) {
  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.55)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
      onClick={onClose}
    >
      <div
        style={{ background: C.white, borderRadius: 14, width: "100%", maxWidth: width, maxHeight: "90vh", overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 24px 80px rgba(26,26,46,0.18)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ padding: "18px 24px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <span style={{ fontWeight: 800, fontSize: 16, color: C.ink }}>{title}</span>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", color: C.slate }}>×</button>
        </div>
        <div style={{ padding: 24, overflowY: "auto" }}>{children}</div>
      </div>
    </div>
  );
}
function KPI({ icon, label, value, color, bg, sub }) {
  return (
    <div style={{ background: bg || C.canvas, borderRadius: 12, padding: "16px 18px", border: `1px solid ${color}22` }}>
      <div style={{ fontSize: 22, marginBottom: 4 }}>{icon}</div>
      <div style={{ fontSize: 22, fontWeight: 900, color, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 11, color: C.slate, marginTop: 4, fontWeight: 600 }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color, fontWeight: 700, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}
// (2026-09-29, a pedido de Fredy) Seguridad social y prestaciones sociales
// partidas en 2 funciones separadas (antes iban juntas dentro de
// costoTotalLiquidacion) -- las usa Pago de Nómina para mostrarlas en 2
// tarjetas distintas, porque son 2 cuentas contables distintas al causar.
// Seguridad social: EPS + pensión (trabajador y empresa) + ARL + Caja de
// Compensación -- solo aplica a Fiscal, las demás nóminas no tienen estos
// campos.
function seguridadSocialLiquidacion(l) {
  return (l.epsTrabajador || 0) + (l.pensionTrabajador || 0)
    + (l.pensionEmpleador || 0) + (l.arlEmpleador || 0) + (l.cajaCompensacionEmpleador || 0) + (l.epsEmpleador || 0);
}
// Prestaciones sociales: cesantías + intereses + prima + vacaciones de la
// quincena -- aplica a Fiscal/Fiscal Destajo/Destajo (en Destajo, $0 si el
// trabajador tiene marcado "Pagar por día"). Prestación de Servicios nunca
// aporta nada (son contratistas, no tienen prestaciones).
function prestacionesSocialesLiquidacion(l) {
  return (l.cesantiasPeriodo || 0) + (l.interesesPeriodo || 0) + (l.primaPeriodo || 0) + (l.vacacionesPeriodo || 0);
}
// (2026-09-19, a pedido de Fredy) "Costo total para la empresa" de una
// liquidación -- misma fórmula que ya usa Nómina → Reporte por Área
// (costoTotalLiquidacion en modulo-nomina.jsx): lo que se le paga al
// trabajador + seguridad social + prestaciones sociales (ver las 2
// funciones de arriba).
function costoTotalLiquidacion(l) {
  return (l.netoAPagar || 0) + seguridadSocialLiquidacion(l) + prestacionesSocialesLiquidacion(l);
}

// ═══════════════════════════════════════════════════════════════════════════
// FINANCIERA (2026-09-19, a pedido de Fredy) -- módulo nuevo de nivel
// superior en el menú principal (igual que Contabilidad, Planeación,
// Planta, Bodega...), NO una pantalla dentro de Nómina. Primera versión:
// solo los 2 números que pidió --
//   1) "Total a pagar" = suma del Neto a Pagar de las liquidaciones YA
//      CONFIRMADAS de los 5 tipos de nómina (el quinto, «Por días», se confirma en Nómina → Nómina Por Días) en el período elegido (misma
//      fuente que Nómina → Reporte por Área).
//   2) "Provisión" = lo que hay que tener aparte en seguridad social
//      (aportes patronales: pensión, ARL, Caja) + prestaciones sociales
//      (cesantías, intereses, prima, vacaciones) de ese mismo período --
//      es decir, costoTotalLiquidacion() menos el Neto a Pagar. Es la
//      provisión DEL PERÍODO elegido (mensual si eliges "Mes completo"),
//      no el acumulado histórico desde que cada quien entró a trabajar --
//      ese acumulado es un número aparte y mucho más grande, el que ya
//      muestra Nómina → Provisión (hasta hoy).
// Se conecta directo a las 4 colecciones de liquidaciones, sin pasar por
// ModuloNomina -- mismo patrón "standalone" que ya usa AreasStandalone en
// modulo-planeacion.jsx (módulo de nivel superior con sus propias
// suscripciones a Firestore).
// Pendiente para una siguiente vuelta (a pedido de Fredy, se deja para
// después de validar estos 2 números): descuentos pendientes por cobrar,
// lo recaudado por préstamos, y el desglose de la deducción "Los Olivos".
//
// (2026-09-19, a pedido de Fredy) "¿Cómo pagar?" -- además de saber CUÁNTO
// pagar, Fredy necesita saber en qué FORMA pagarlo (Efectivo o Banco) y a
// cuál empresa corresponde (Yanko o Indutex, el campo "Empleador" que ya
// tiene cada trabajador). La forma de pago no se guarda por trabajador --
// la definió Fredy directamente por tipo de nómina (confirmado por chat):
// Destajo, Fiscal Destajo y Prestación de Servicios se pagan en Efectivo;
// Fiscal se paga por Banco.
const FORMA_PAGO_POR_TIPO = {
  "Fiscal": "Banco",
  "Fiscal Destajo": "Efectivo",
  "Destajo": "Efectivo",
  "Prestación de Servicios": "Efectivo",
  "Por días": "Efectivo", // (2026-12-16) esporádicos, sin carga prestacional
};
const EMPLEADORES_COLUMNAS = ["YANKO", "INDUTEX"];
// ═══════════════════════════════════════════════════════════════════════════
// (2026-09-27, a pedido de Fredy) Helpers migrados de modulo-contabilidad.jsx
// junto con Proyección, Presupuesto Clientes y Programación de Pagos --
// Financiera pasa de ser una sola pantalla (Pago de Nómina) a un módulo con
// varias vistas, igual que Contabilidad. Se traen tal cual, sin cambiar su
// lógica.
function uid() {
  return Math.random().toString(36).slice(2, 9);
}
function today() {
  return new Date().toISOString().slice(0, 10);
}
function sumarMes(mes, n = 1) {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function proximosMeses(n) {
  const out = [];
  const d = new Date();
  for (let i = 0; i < n; i++) {
    const mm = d.getMonth() + 1 + i;
    const y = d.getFullYear() + Math.floor((mm - 1) / 12);
    const m = ((mm - 1) % 12) + 1;
    out.push(`${y}-${String(m).padStart(2, "0")}`);
  }
  return out;
}
function fmtCOP(n) {
  return `$${Number(Math.round(n || 0)).toLocaleString("es-CO")}`;
}
function fmtMesLargo(mes) {
  if (!mes) return "";
  return new Date(mes + "-02").toLocaleDateString("es-CO", { month: "long", year: "numeric" });
}
function fmtMesCorto(mes) {
  if (!mes) return "";
  return new Date(mes + "-02").toLocaleDateString("es-CO", { month: "short", year: "2-digit" });
}
function Avatar({ name, size = 30 }) {
  const cols = [C.violet, C.green, C.amber, C.red, C.blue];
  const bg = cols[(name || "?").charCodeAt(0) % cols.length];
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: bg,
        color: C.white,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: size * 0.36,
        fontWeight: 800,
        flexShrink: 0,
      }}
    >
      {(name || "?")
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()}
    </div>
  );
}
const CATS_INGRESO = [
  "Anticipo Nómina",
  "Anticipo Insumos",
  "Anticipo Tela",
  "Anticipo Maquinaria",
];
// ═════════════════════════════════════════════════════════════════════
// NÓMINA POR ÁREA (2026-10-23, a pedido de Fredy) -- dentro de Pago de
// Nómina: cada área con su sueldo causado y sus bonificaciones aparte, la
// lista de personas por pagar, y el control de pagos (completos o parciales)
// por persona. Los pagos viven en `financiera_pagos_persona` (uno por pago,
// amarrado a la liquidación de esa persona en esa quincena); la "falta por
// pagar" es el neto de la liquidación menos lo ya pagado. NO reemplaza el
// "+ Pago" por forma/empleador de arriba: son dos registros independientes.
// "Sueldo causado" = devengado básico, calculado como lo que queda del neto
// al quitar bonificaciones y horas extra y devolver los descuentos, así
// siempre cuadra con el Neto a pagar de la liquidación.
const COL_PAGOS_PERSONA = "financiera_pagos_persona";
const FORMAS_PERSONA = ["Efectivo", "Banco", "Banco + Efectivo"];
const escH = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const hoyISOBogota = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
function formaPrincipalDe(tipo, efectivoAparte) {
  const f = FORMA_PAGO_POR_TIPO[tipo] || "Efectivo";
  return f === "Banco" && efectivoAparte > 0 ? "Banco + Efectivo" : f;
}
function filaPersonaDe(tipo, l, t) {
  const bonifPuntual = l.bonificacionPuntual || 0;
  const bonif = bonifPuntual + (l.bonificacionCausacion || 0);
  const he = l.totalHorasExtra || 0;
  const desc = (l.epsTrabajador || 0) + (l.pensionTrabajador || 0) + (l.descuentoCobros || 0) + (l.descuentoDeducciones || 0);
  const neto = l.netoAPagar || 0;
  const area = (t?.area || "").trim() || "Sin área";
  return {
    liqKeys: [`${l.periodoId}|${tipo}|${l.trabajadorId}`],
    periodoId: l.periodoId, tipo, trabajadorId: l.trabajadorId,
    nombre: t?.nombre || l.nombre || "(sin nombre)", cedula: t?.cedula || "",
    area, areaKey: area.toUpperCase(),
    empleador: t?.empleador && EMPLEADORES_COLUMNAS.includes(t.empleador) ? t.empleador : "Sin asignar",
    forma: formaPrincipalDe(tipo, he + bonifPuntual),
    sueldo: neto - bonif - he + desc, bonif, he, desc, neto,
    liqs: [{ tipo, l, t }],
  };
}
function unirFilasPersona(filas) {
  const m = new Map();
  filas.forEach((f) => {
    const k = `${f.tipo}|${f.trabajadorId}`;
    const p = m.get(k);
    if (!p) { m.set(k, { ...f, liqKeys: [...f.liqKeys], liqs: [...f.liqs] }); return; }
    ["sueldo", "bonif", "he", "desc", "neto"].forEach((c) => { p[c] += f[c]; });
    p.liqKeys.push(...f.liqKeys);
    p.liqs.push(...f.liqs);
  });
  return [...m.values()];
}
// Búsqueda de trabajadores: sin mayúsculas ni tildes; varias palabras = todas deben aparecer (nombre o cédula).
const normBusq = (v) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function coincideBusqueda(f, q) {
  const palabras = normBusq(q).split(/\s+/).filter(Boolean);
  if (!palabras.length) return true;
  const pajar = normBusq(`${f.nombre} ${f.cedula}`);
  return palabras.every((w) => pajar.includes(w));
}
const estadoDe = (neto, pagado, falta) => (neto < 1 ? "Sin valor" : falta < 1 ? "Pagado" : pagado < 1 ? "Pendiente" : "Parcial");
const ESTADO_COLOR = {
  "Pagado": { bg: C.greenBg, fg: C.green }, "Pagada": { bg: C.greenBg, fg: C.green },
  "Parcial": { bg: C.amberBg, fg: C.amber },
  "Pendiente": { bg: C.redBg, fg: C.red },
  "Sin valor": { bg: C.canvas, fg: C.slate },
};
function EstadoPill({ estado }) {
  const c = ESTADO_COLOR[estado] || ESTADO_COLOR["Sin valor"];
  return <span style={{ display: "inline-block", fontSize: 11, fontWeight: 800, borderRadius: 6, padding: "2px 8px", background: c.bg, color: c.fg }}>{estado}</span>;
}
function BarraAvance({ pct }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span style={{ display: "inline-block", width: 70, height: 7, borderRadius: 4, background: C.border, overflow: "hidden" }}>
        <span style={{ display: "block", height: "100%", width: `${Math.max(0, Math.min(100, pct))}%`, background: C.green }} />
      </span>
      <span style={{ fontSize: 11, color: C.slate, minWidth: 30 }}>{pct} %</span>
    </span>
  );
}
function abrirHojaImpresion(titulo, cuerpo) {
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"/><title>${escH(titulo)}</title><style>
*{box-sizing:border-box}body{font-family:'Segoe UI',Arial,sans-serif;color:#1A1A2E;margin:0;padding:28px 34px;font-size:12px}
h1{font-size:19px;margin:0}.sub{color:#5A5A7A;margin:3px 0 14px}h2{font-size:13px;margin:18px 0 6px}
table{width:100%;border-collapse:collapse;margin-bottom:10px}th{background:#1A1A2E;color:#fff;padding:6px 7px;font-size:10.5px;text-align:right}
th.l,td.l{text-align:left}td{padding:6px 7px;border-bottom:1px solid #DDD;text-align:right;font-variant-numeric:tabular-nums}
tr.tot td{font-weight:bold;border-top:2px solid #222;border-bottom:none}.k{display:flex;gap:10px;margin:8px 0 14px}
.k div{flex:1;border:1px solid #DDD;border-radius:8px;padding:8px 12px;color:#5A5A7A}.k b{display:block;font-size:16px;color:#1A1A2E}
.firmas{display:flex;gap:50px;margin-top:46px}.firmas div{flex:1;border-top:1px solid #333;padding-top:5px;color:#555;font-size:11px}
.bar{margin-bottom:14px}.bar button{background:#1A1A2E;color:#C8B8A2;border:none;border-radius:6px;padding:7px 16px;font-weight:700;cursor:pointer}
@media print{.bar{display:none}body{padding:10mm}}</style></head><body>
<div class="bar"><button onclick="window.print()">🖨 Imprimir / PDF</button></div>${cuerpo}</body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8;" }));
  const w = window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 120000);
  return !!w;
}
function NominaPorAreaSection({ porTipo, trabajadores, tipoPeriodo, rangoTexto, anio, mes, currentUser, matrizPago, columnasPago }) {
  // (2026-11-12) Los desprendibles que se imprimen aquí muestran las vacaciones de la quincena: necesitan las ausencias.
  useContextoVacaciones(db);
  const isAdmin = !!currentUser?.isAdmin;
  const puedePagar = tipoPeriodo === "quincena";
  const quienRegistra = currentUser?.name || currentUser?.username || currentUser?.email || "";
  const [pagosP, setPagosP] = useState([]);
  const [abiertas, setAbiertas] = useState({});
  const [modalPago, setModalPago] = useState(null); // { fila }
  const [verPagos, setVerPagos] = useState(null); // fila
  const [confirmArea, setConfirmArea] = useState(null); // area
  const [confirmDel, setConfirmDel] = useState(null); // pago
  const [busqGlobal, setBusqGlobal] = useState("");
  const [busqArea, setBusqArea] = useState({});
  const [editPago, setEditPago] = useState(null); // pago en edición
  const [editFecha, setEditFecha] = useState("");
  const [editMonto, setEditMonto] = useState("");
  const [editForma, setEditForma] = useState("Efectivo");
  const [editObs, setEditObs] = useState("");
  const [editError, setEditError] = useState("");
  const [fechaP, setFechaP] = useState("");
  const [montoP, setMontoP] = useState("");
  const [formaP, setFormaP] = useState("Efectivo");
  const [obsP, setObsP] = useState("");
  const [errorP, setErrorP] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState(null); // { texto, deshacer: [ids], error }
  useEffect(() => {
    const q = query(collection(db, COL_PAGOS_PERSONA), where("mesClave", "==", `${anio}-${mes}`));
    return onSnapshot(q, (snap) => setPagosP(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => setPagosP([]));
  }, [anio, mes]);
  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(null), 9000);
    return () => clearTimeout(t);
  }, [aviso]);

  const trabajadorPorId = new Map(trabajadores.map((t) => [t.id, t]));
  const filasBase = porTipo.flatMap((g) => g.liquidaciones.map((l) => filaPersonaDe(g.tipo, l, trabajadorPorId.get(l.trabajadorId))));
  const filas = unirFilasPersona(filasBase);
  const pagadoPorLiq = {};
  pagosP.forEach((p) => { pagadoPorLiq[p.liqKey] = (pagadoPorLiq[p.liqKey] || 0) + (Number(p.monto) || 0); });
  filas.forEach((f) => {
    f.pagado = f.liqKeys.reduce((s, k) => s + (pagadoPorLiq[k] || 0), 0);
    f.falta = Math.max(0, f.neto - f.pagado);
    f.estado = estadoDe(f.neto, f.pagado, f.falta);
  });
  const areasMap = new Map();
  filas.forEach((f) => {
    let a = areasMap.get(f.areaKey);
    if (!a) { a = { key: f.areaKey, nombre: f.area, filas: [] }; areasMap.set(f.areaKey, a); }
    a.filas.push(f);
  });
  const areas = [...areasMap.values()]
    .map((a) => {
      a.filas.sort((x, y) => x.nombre.localeCompare(y.nombre, "es"));
      const sum = (k) => a.filas.reduce((s, f) => s + f[k], 0);
      const neto = sum("neto"), pagado = sum("pagado"), falta = sum("falta");
      return { ...a, personas: a.filas.length, sueldo: sum("sueldo"), bonif: sum("bonif"), he: sum("he"), desc: sum("desc"), neto, pagado, falta, estado: estadoDe(neto, pagado, falta) };
    })
    .sort((x, y) => (x.key === "SIN ÁREA" ? 1 : y.key === "SIN ÁREA" ? -1 : x.nombre.localeCompare(y.nombre, "es")));
  const tot = areas.reduce((s, a) => ({ personas: s.personas + a.personas, sueldo: s.sueldo + a.sueldo, bonif: s.bonif + a.bonif, he: s.he + a.he, desc: s.desc + a.desc, neto: s.neto + a.neto, pagado: s.pagado + a.pagado, falta: s.falta + a.falta }), { personas: 0, sueldo: 0, bonif: 0, he: 0, desc: 0, neto: 0, pagado: 0, falta: 0 });
  const pct = (pagado, neto) => (neto > 0 ? Math.min(100, Math.round((pagado / neto) * 100)) : 0);

  function abrirRegistrar(fila) {
    setModalPago({ fila });
    setFechaP(hoyISOBogota());
    setMontoP(fila.falta >= 1 ? String(Math.round(fila.falta)) : "");
    setFormaP(fila.forma);
    setObsP("");
    setErrorP("");
  }
  function docPago(fila, monto, fecha, forma, observacion) {
    return {
      liqKey: fila.liqKeys[0], periodoId: fila.periodoId, mesClave: `${anio}-${mes}`, tipoNomina: fila.tipo,
      trabajadorId: fila.trabajadorId, nombre: fila.nombre, cedula: fila.cedula, area: fila.area, empleador: fila.empleador,
      monto, fecha, forma, observacion: observacion || "", registradoPor: quienRegistra, creadoEn: new Date().toISOString(),
    };
  }
  async function pagarCompleto(fila) {
    if (fila.falta < 1) return;
    try {
      const ref = doc(collection(db, COL_PAGOS_PERSONA));
      await setDoc(ref, docPago(fila, fila.falta, hoyISOBogota(), fila.forma, ""));
      setAviso({ texto: `Pago registrado: ${fila.nombre} · ${fmtMoney(fila.falta)}`, deshacer: [ref.id] });
    } catch (e) {
      setAviso({ texto: "No se pudo guardar el pago. Revisa tu conexión e intenta de nuevo.", error: true });
    }
  }
  async function guardarPagoParcial() {
    const fila = modalPago?.fila;
    if (!fila) return;
    const monto = Number(montoP);
    if (!fechaP) { setErrorP("Elige la fecha del pago."); return; }
    if (!(monto > 0)) { setErrorP("Escribe un monto mayor a cero."); return; }
    if (monto > fila.falta + 1) { setErrorP(`No puede ser mayor a lo que falta por pagar (${fmtMoney(fila.falta)}).`); return; }
    setGuardando(true);
    try {
      const ref = doc(collection(db, COL_PAGOS_PERSONA));
      await setDoc(ref, docPago(fila, monto, fechaP, formaP, (obsP || "").trim()));
      setModalPago(null);
      setAviso({ texto: `Pago registrado: ${fila.nombre} · ${fmtMoney(monto)}`, deshacer: [ref.id] });
    } catch (e) {
      setErrorP("No se pudo guardar el pago. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }
  async function pagarAreaPendiente(area) {
    const pendientes = area.filas.filter((f) => f.falta >= 1);
    if (!pendientes.length) { setConfirmArea(null); return; }
    setGuardando(true);
    try {
      const batch = writeBatch(db);
      const ids = [];
      pendientes.forEach((f) => {
        const ref = doc(collection(db, COL_PAGOS_PERSONA));
        ids.push(ref.id);
        batch.set(ref, docPago(f, f.falta, hoyISOBogota(), f.forma, `Pago del área ${area.nombre}`));
      });
      await batch.commit();
      setConfirmArea(null);
      setAviso({ texto: `Pagos registrados en ${area.nombre}: ${pendientes.length} persona${pendientes.length === 1 ? "" : "s"} · ${fmtMoney(pendientes.reduce((s, f) => s + f.falta, 0))}`, deshacer: ids });
    } catch (e) {
      setConfirmArea(null);
      setAviso({ texto: "No se pudieron guardar los pagos del área. Revisa tu conexión e intenta de nuevo.", error: true });
    } finally {
      setGuardando(false);
    }
  }
  async function deshacer(ids) {
    setAviso(null);
    try { await Promise.all(ids.map((id) => fsDelete(COL_PAGOS_PERSONA, id))); } catch (e) { setAviso({ texto: "No se pudo deshacer. Solo un administrador puede borrar pagos.", error: true }); }
  }
  // Lo máximo que puede valer un pago editado: el neto de ESA liquidación menos lo que ya tiene pagado en
  // otros pagos de la misma liquidación (así nunca queda pagada de más).
  function maximoParaEditar(fila, pago) {
    const x = (fila?.liqs || []).find((y) => `${y.l.periodoId}|${y.tipo}|${y.l.trabajadorId}` === pago.liqKey);
    const netoLiq = x ? x.l.netoAPagar || 0 : fila?.neto || 0;
    const otros = pagosP.filter((q) => q.liqKey === pago.liqKey && q.id !== pago.id).reduce((s2, q) => s2 + (Number(q.monto) || 0), 0);
    return Math.max(0, netoLiq - otros);
  }
  function abrirEditar(pago) {
    setEditPago(pago);
    setEditFecha(pago.fecha || hoyISOBogota());
    setEditMonto(String(Math.round(Number(pago.monto) || 0)));
    setEditForma(FORMAS_PERSONA.includes(pago.forma) ? pago.forma : "Efectivo");
    setEditObs(pago.observacion || "");
    setEditError("");
  }
  async function guardarEdicion() {
    const p = editPago;
    if (!p) return;
    const monto = Number(editMonto);
    const maximo = maximoParaEditar(verPagos, p);
    if (!editFecha) { setEditError("Elige la fecha del pago."); return; }
    if (!(monto > 0)) { setEditError("Escribe un monto mayor a cero."); return; }
    if (monto > maximo + 1) { setEditError(`No puede ser mayor a ${fmtMoney(maximo)}: lo que sobra del neto después de los otros pagos de esta persona.`); return; }
    const cambio = monto !== Number(p.monto) || editFecha !== p.fecha || editForma !== p.forma || (editObs || "").trim() !== (p.observacion || "");
    if (!cambio) { setEditPago(null); return; }
    setGuardando(true);
    try {
      const entrada = { por: quienRegistra, en: new Date().toISOString(), antes: { monto: Number(p.monto) || 0, fecha: p.fecha || "", forma: p.forma || "", observacion: p.observacion || "" } };
      await fsSave(COL_PAGOS_PERSONA, p.id, {
        monto, fecha: editFecha, forma: editForma, observacion: (editObs || "").trim(),
        editado: true, ediciones: [...(Array.isArray(p.ediciones) ? p.ediciones : []), entrada].slice(-10),
      });
      setEditPago(null);
      setAviso({ texto: `Pago corregido: ${p.nombre} · ${fmtMoney(monto)}` });
    } catch (e) {
      setEditError("No se pudo guardar el cambio. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }
  function desprendibles(filasSel, titulo) {
    const items = filasSel.flatMap((f) => f.liqs.map((x) => ({ tipoNomina: x.tipo, trabajador: x.t || { id: x.l.trabajadorId, nombre: f.nombre }, liquidacion: x.l })));
    if (!items.length) return;
    if (!abrirRecibosLiquidacionLote(items, titulo)) setAviso({ texto: "El navegador bloqueó la ventana. Permite las ventanas emergentes de ATLAS e intenta de nuevo.", error: true });
  }
  const fm = (n) => (n ? fmtMoney(n) : "—");
  const fechaImpresion = new Date().toLocaleDateString("es-CO", { dateStyle: "long" });
  function imprimirResumen() {
    const filasA = areas.map((a) => `<tr><td class="l">${escH(a.nombre)}</td><td>${a.personas}</td><td>${fm(a.sueldo)}</td><td>${fm(a.bonif)}</td><td>${fm(a.he)}</td><td>${fm(a.desc)}</td><td>${fm(a.neto)}</td><td>${fm(a.pagado)}</td><td>${fm(a.falta)}</td></tr>`).join("");
    const filasM = ["Efectivo", "Banco"].map((forma) => `<tr><td class="l">${forma}</td>${columnasPago.map((e) => `<td>${fm(matrizPago[forma][e])}</td>`).join("")}<td>${fm(columnasPago.reduce((s, e) => s + matrizPago[forma][e], 0))}</td></tr>`).join("");
    const totM = columnasPago.map((e) => matrizPago.Efectivo[e] + matrizPago.Banco[e]);
    const cuerpo = `<h1>Industrias Yanko · Resumen de nómina por área</h1><div class="sub">${escH(rangoTexto)} · Impreso el ${escH(fechaImpresion)}${quienRegistra ? ` por ${escH(quienRegistra)}` : ""}</div>
<div class="k"><div>Neto a pagar<b>${fmtMoney(tot.neto)}</b></div><div>Ya pagado<b>${fmtMoney(tot.pagado)}</b></div><div>Falta por pagar<b>${fmtMoney(tot.falta)}</b></div><div>Avance<b>${pct(tot.pagado, tot.neto)} %</b></div></div>
<table><tr><th class="l">Área</th><th>Pers.</th><th>Sueldo causado</th><th>Bonificaciones</th><th>Horas extra</th><th>Descuentos</th><th>Neto a pagar</th><th>Pagado</th><th>Falta</th></tr>${filasA}
<tr class="tot"><td class="l">TOTAL</td><td>${tot.personas}</td><td>${fm(tot.sueldo)}</td><td>${fm(tot.bonif)}</td><td>${fm(tot.he)}</td><td>${fm(tot.desc)}</td><td>${fm(tot.neto)}</td><td>${fm(tot.pagado)}</td><td>${fm(tot.falta)}</td></tr></table>
<h2>¿Cómo pagar?</h2><table><tr><th class="l">Forma de pago</th>${columnasPago.map((e) => `<th>${escH(e)}</th>`).join("")}<th>Total</th></tr>${filasM}
<tr class="tot"><td class="l">TOTAL</td>${totM.map((v) => `<td>${fm(v)}</td>`).join("")}<td>${fm(totM.reduce((s, v) => s + v, 0))}</td></tr></table>
<div class="firmas"><div>Elaboró</div><div>Revisó</div><div>Aprobó</div></div>`;
    if (!abrirHojaImpresion("Resumen de nómina por área", cuerpo)) setAviso({ texto: "El navegador bloqueó la ventana. Permite las ventanas emergentes de ATLAS e intenta de nuevo.", error: true });
  }
  function imprimirArea(a) {
    const filasP = a.filas.map((f) => `<tr><td class="l">${escH(f.nombre)}</td><td class="l">${escH(f.cedula)}</td><td class="l">${escH(f.tipo)}</td><td class="l">${escH(f.empleador)}</td><td class="l">${escH(f.forma)}</td><td>${fm(f.sueldo)}</td><td>${fm(f.bonif)}</td><td>${fm(f.he)}</td><td>${fm(f.desc)}</td><td>${fm(f.neto)}</td><td>${fm(f.pagado)}</td><td>${fm(f.falta)}</td></tr>`).join("");
    const cuerpo = `<h1>Industrias Yanko · Nómina del área ${escH(a.nombre)}</h1><div class="sub">${escH(rangoTexto)} · ${a.personas} persona${a.personas === 1 ? "" : "s"} · Impreso el ${escH(fechaImpresion)}</div>
<table><tr><th class="l">Trabajador</th><th class="l">Cédula</th><th class="l">Nómina</th><th class="l">Empresa</th><th class="l">Pagar en</th><th>Sueldo causado</th><th>Bonif.</th><th>Horas extra</th><th>Desc.</th><th>Neto a pagar</th><th>Pagado</th><th>Falta</th></tr>${filasP}
<tr class="tot"><td class="l" colspan="5">TOTAL ${escH(a.nombre)}</td><td>${fm(a.sueldo)}</td><td>${fm(a.bonif)}</td><td>${fm(a.he)}</td><td>${fm(a.desc)}</td><td>${fm(a.neto)}</td><td>${fm(a.pagado)}</td><td>${fm(a.falta)}</td></tr></table>
<div class="firmas"><div>Elaboró</div><div>Revisó</div><div>Aprobó</div></div>`;
    if (!abrirHojaImpresion(`Nómina ${a.nombre}`, cuerpo)) setAviso({ texto: "El navegador bloqueó la ventana. Permite las ventanas emergentes de ATLAS e intenta de nuevo.", error: true });
  }

  const th = (txt, l) => <th style={{ padding: "9px 10px", color: C.seam, textAlign: l ? "left" : "right", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>{txt}</th>;
  const td = (v, o = {}) => <td style={{ padding: "8px 10px", textAlign: o.l ? "left" : "right", borderTop: `1px solid ${C.border}`, fontWeight: o.b ? 800 : 500, color: o.c || C.ink, fontVariantNumeric: "tabular-nums", whiteSpace: o.wrap ? "normal" : "nowrap" }}>{v}</td>;
  const pagosDeFila = verPagos ? pagosP.filter((p) => verPagos.liqKeys.includes(p.liqKey)).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || String(a.creadoEn).localeCompare(String(b.creadoEn))) : [];

  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 15, color: C.ink }}>Nómina por área</div>
          <div style={{ fontSize: 12, color: C.slate, maxWidth: 760, marginTop: 3 }}>
            Sueldo causado (sueldo del período + auxilio, producción o valor del contrato) y bonificaciones por separado, con lo pagado y lo que falta por pagar. Toca un área para ver a quién se le debe pagar.
            {!puedePagar && " Para registrar pagos, elige \"Una quincena\" arriba; en el mes completo se ven las sumas."}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Btn variant="secondary" small onClick={imprimirResumen}>🖨 Imprimir resumen</Btn>
          <Btn variant="secondary" small onClick={() => desprendibles(filas, "Desprendibles de nómina")}>📄 Desprendibles (todos)</Btn>
        </div>
      </div>

      {aviso && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "9px 14px", marginBottom: 10, borderRadius: 8, fontSize: 13, fontWeight: 600, background: aviso.error ? C.redBg : C.greenBg, color: aviso.error ? C.red : C.green }}>
          <span>{aviso.texto}</span>
          <span style={{ display: "flex", gap: 12 }}>
            {aviso.deshacer && isAdmin && <span onClick={() => deshacer(aviso.deshacer)} style={{ cursor: "pointer", textDecoration: "underline" }}>Deshacer</span>}
            <span onClick={() => setAviso(null)} style={{ cursor: "pointer" }}>✕</span>
          </span>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12, marginBottom: 14 }}>
        <KPI icon="💵" label="Neto a pagar" value={fmtMoney(tot.neto)} color={C.ink} bg={C.canvas} />
        <KPI icon="✅" label="Ya pagado" value={fmtMoney(tot.pagado)} color={C.green} bg={C.greenBg} />
        <KPI icon="⏳" label="Falta por pagar" value={fmtMoney(tot.falta)} color={C.red} bg={C.redBg} />
        <KPI icon="📈" label="Avance de pagos" value={`${pct(tot.pagado, tot.neto)} %`} color={C.blue} bg={C.blueBg} />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ position: "relative", flex: "1 1 280px", maxWidth: 420 }}>
          <input
            value={busqGlobal}
            onChange={(e) => { setBusqGlobal(e.target.value); setAbiertas({}); }}
            placeholder="Buscar un trabajador en todas las áreas (nombre o cédula)"
            style={{ width: "100%", padding: "9px 32px 9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit", boxSizing: "border-box" }}
          />
          {busqGlobal && <span onClick={() => { setBusqGlobal(""); setAbiertas({}); }} style={{ position: "absolute", right: 10, top: 9, cursor: "pointer", color: C.slate, fontSize: 14 }} title="Limpiar búsqueda">✕</span>}
        </div>
        {busqGlobal.trim() && (() => {
          const coinc = filas.filter((f) => coincideBusqueda(f, busqGlobal));
          const nAreas = new Set(coinc.map((f) => f.areaKey)).size;
          return <span style={{ fontSize: 12, color: coinc.length ? C.green : C.red, fontWeight: 700 }}>{coinc.length ? `${coinc.length} coincidencia${coinc.length === 1 ? "" : "s"} en ${nAreas} área${nAreas === 1 ? "" : "s"}` : "Nadie coincide con esa búsqueda"}</span>;
        })()}
      </div>

      <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ background: C.ink }}>
              {th("Área", true)}{th("Pers.")}{th("Sueldo causado")}{th("Bonificaciones")}{th("Horas extra")}{th("Descuentos")}{th("Neto a pagar")}{th("Pagado")}{th("Falta")}{th("Avance", true)}{th("Estado", true)}
            </tr>
          </thead>
          <tbody>
            {areas.map((a) => {
              const qGlobal = busqGlobal.trim();
              const qArea = busqArea[a.key] || "";
              const qTotal = `${qGlobal} ${qArea}`.trim();
              const nCoincGlobal = qGlobal ? a.filas.filter((f) => coincideBusqueda(f, qGlobal)).length : 0;
              const abierta = abiertas[a.key] ?? (!!qGlobal && nCoincGlobal > 0);
              const filasVis = qTotal ? a.filas.filter((f) => coincideBusqueda(f, qTotal)) : a.filas;
              return (
                <Fragment key={a.key}>
                  <tr onClick={() => setAbiertas((s) => ({ ...s, [a.key]: !abierta }))} style={{ cursor: "pointer", background: abierta ? C.canvas : C.white }}>
                    {td(<span>{abierta ? "▾" : "▸"} {a.nombre}{qGlobal && nCoincGlobal > 0 && <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 800, color: C.green, background: C.greenBg, borderRadius: 5, padding: "1px 6px" }}>{nCoincGlobal} coincide{nCoincGlobal === 1 ? "" : "n"}</span>}</span>, { l: true, b: true })}
                    {td(a.personas)}{td(fm(a.sueldo))}
                    {td(fm(a.bonif), { c: a.bonif ? C.green : C.slate, b: !!a.bonif })}
                    {td(fm(a.he), { c: a.he ? C.amber : C.slate, b: !!a.he })}
                    {td(a.desc ? `− ${fmtMoney(a.desc)}` : "—", { c: a.desc ? C.red : C.slate })}
                    {td(fmtMoney(a.neto), { b: true })}
                    {td(fm(a.pagado), { c: a.pagado ? C.green : C.slate })}
                    {td(fm(a.falta), { c: a.falta >= 1 ? C.red : C.slate, b: a.falta >= 1 })}
                    {td(<BarraAvance pct={pct(a.pagado, a.neto)} />, { l: true })}
                    {td(<EstadoPill estado={a.falta < 1 && a.neto >= 1 ? "Pagada" : a.estado} />, { l: true })}
                  </tr>
                  {abierta && (
                    <tr>
                      <td colSpan={11} style={{ padding: 0, borderTop: `1px solid ${C.border}`, background: "#FBF9F5" }}>
                        <div style={{ padding: "12px 14px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                            <div style={{ fontSize: 13, fontWeight: 800, color: C.ink }}>
                              {a.nombre} · {a.personas} persona{a.personas === 1 ? "" : "s"}
                              <span style={{ fontWeight: 600, color: C.slate, marginLeft: 8 }}>falta por pagar {fmtMoney(a.falta)}</span>
                            </div>
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                              <Btn variant="secondary" small onClick={() => imprimirArea(a)}>🖨 Imprimir esta área</Btn>
                              <Btn variant="secondary" small onClick={() => desprendibles(a.filas, `Desprendibles ${a.nombre}`)}>📄 Desprendibles del área</Btn>
                              {puedePagar && <Btn small onClick={() => setConfirmArea(a)} disabled={a.falta < 1}>Pagar todo lo pendiente del área</Btn>}
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                            <div style={{ position: "relative", flex: "1 1 260px", maxWidth: 360 }}>
                              <input
                                value={qArea}
                                onChange={(e) => { const v = e.target.value; setBusqArea((m) => ({ ...m, [a.key]: v })); }}
                                placeholder={`Buscar trabajador en ${a.nombre}`}
                                style={{ width: "100%", padding: "8px 30px 8px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit", boxSizing: "border-box" }}
                              />
                              {qArea && <span onClick={() => setBusqArea((m) => ({ ...m, [a.key]: "" }))} style={{ position: "absolute", right: 10, top: 8, cursor: "pointer", color: C.slate, fontSize: 14 }} title="Limpiar búsqueda">✕</span>}
                            </div>
                            {qTotal && <span style={{ fontSize: 12, color: C.slate, fontWeight: 600 }}>Mostrando {filasVis.length} de {a.personas} persona{a.personas === 1 ? "" : "s"}</span>}
                          </div>
                          {qTotal && filasVis.length === 0 && <div style={{ padding: "10px 12px", fontSize: 13, color: C.slate }}>Nadie coincide con esa búsqueda en esta área.</div>}
                          <div style={{ overflow: "auto", background: C.white, borderRadius: 10, border: `1px solid ${C.border}` }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                              <thead>
                                <tr style={{ background: C.canvas }}>
                                  {["Trabajador", "Pagar en", "Sueldo causado", "Bonif.", "Horas extra", "Desc.", "Neto a pagar", "Pagado", "Falta", "Estado", "Acción"].map((h, i) => (
                                    <th key={h} style={{ padding: "8px 10px", color: C.slate, textAlign: i === 0 || i === 1 || i === 9 ? "left" : "right", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {filasVis.map((f) => (
                                  <tr key={`${f.tipo}|${f.trabajadorId}`}>
                                    {td(<div><div style={{ fontWeight: 800 }}>{f.nombre}</div><div style={{ fontSize: 10.5, color: C.slate, fontWeight: 500 }}>{[f.cedula, f.tipo, f.empleador].filter(Boolean).join(" · ")}</div></div>, { l: true, wrap: true })}
                                    {td(f.forma, { l: true })}
                                    {td(fm(f.sueldo))}
                                    {td(fm(f.bonif), { c: f.bonif ? C.green : C.slate, b: !!f.bonif })}
                                    {td(fm(f.he), { c: f.he ? C.amber : C.slate, b: !!f.he })}
                                    {td(f.desc ? `− ${fmtMoney(f.desc)}` : "—", { c: f.desc ? C.red : C.slate })}
                                    {td(fmtMoney(f.neto), { b: true })}
                                    {td(fm(f.pagado), { c: f.pagado ? C.green : C.slate })}
                                    {td(fm(f.falta), { c: f.falta >= 1 ? C.red : C.slate, b: f.falta >= 1 })}
                                    {td(<EstadoPill estado={f.estado} />, { l: true })}
                                    <td style={{ padding: "6px 10px", textAlign: "right", borderTop: `1px solid ${C.border}`, whiteSpace: "nowrap" }}>
                                      <span style={{ display: "inline-flex", gap: 6 }}>
                                        {f.pagado > 0 && <Btn variant="secondary" small onClick={() => setVerPagos(f)}>Ver pagos</Btn>}
                                        {puedePagar && f.estado === "Pendiente" && <Btn small onClick={() => pagarCompleto(f)}>Pagar completo</Btn>}
                                        {puedePagar && (f.estado === "Pendiente" || f.estado === "Parcial") && <Btn variant={f.estado === "Parcial" ? "primary" : "secondary"} small onClick={() => abrirRegistrar(f)}>{f.estado === "Parcial" ? "Registrar pago" : "Parcial…"}</Btn>}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            <tr style={{ background: "#FBF9F5" }}>
              {td("TOTAL", { l: true, b: true })}{td(tot.personas, { b: true })}{td(fm(tot.sueldo), { b: true })}
              {td(fm(tot.bonif), { b: true, c: C.green })}{td(fm(tot.he), { b: true, c: C.amber })}
              {td(tot.desc ? `− ${fmtMoney(tot.desc)}` : "—", { b: true, c: C.red })}
              {td(fmtMoney(tot.neto), { b: true })}{td(fm(tot.pagado), { b: true, c: C.green })}{td(fm(tot.falta), { b: true, c: C.red })}
              {td(<BarraAvance pct={pct(tot.pagado, tot.neto)} />, { l: true })}{td("", { l: true })}
            </tr>
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 11, color: C.slate, marginTop: 8, maxWidth: 820 }}>
        El área y la empresa son las que tiene HOY cada trabajador. Sueldo causado = neto a pagar − bonificaciones − horas extra + descuentos (EPS, pensión, cobros de Bodega y deducciones). Maquila aparece aquí aunque esté excluida de las tarjetas de causación de arriba, porque sí hay que pagarle.
      </div>

      {modalPago && (
        <Modal title={`Registrar pago — ${modalPago.fila.nombre}`} onClose={() => setModalPago(null)} width={460}>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 14 }}>
            Neto {fmtMoney(modalPago.fila.neto)} · ya pagado {fmtMoney(modalPago.fila.pagado)} · <strong style={{ color: C.red }}>falta {fmtMoney(modalPago.fila.falta)}</strong>
          </div>
          <Field label="Fecha del pago"><FInput type="date" value={fechaP} onChange={setFechaP} /></Field>
          <Field label="Monto pagado"><FInput type="number" value={montoP} onChange={(v) => { setMontoP(v); setErrorP(""); }} placeholder="0" /></Field>
          <Field label="Forma de pago"><FSel value={formaP} onChange={setFormaP} options={FORMAS_PERSONA} /></Field>
          <Field label="Observación (opcional)"><FInput value={obsP} onChange={setObsP} placeholder="N° de comprobante, nota..." /></Field>
          {errorP && <div style={{ fontSize: 12, color: C.red, fontWeight: 700, marginBottom: 12 }}>{errorP}</div>}
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setModalPago(null)}>Cancelar</Btn>
            <Btn onClick={guardarPagoParcial} disabled={guardando}>{guardando ? "Guardando..." : "Guardar pago"}</Btn>
          </div>
        </Modal>
      )}

      {confirmArea && (
        <Modal title={`Pagar todo lo pendiente — ${confirmArea.nombre}`} onClose={() => setConfirmArea(null)} width={460}>
          <div style={{ fontSize: 14, color: C.ink, marginBottom: 18 }}>
            Se registrará el pago completo de <strong>{confirmArea.filas.filter((f) => f.falta >= 1).length}</strong> persona(s) por un total de <strong>{fmtMoney(confirmArea.falta)}</strong>, con fecha de hoy y la forma de pago de cada una.
            <div style={{ marginTop: 8, color: C.slate, fontSize: 12 }}>Quienes ya tenían un pago parcial solo se completan con lo que les faltaba.</div>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setConfirmArea(null)}>Cancelar</Btn>
            <Btn onClick={() => pagarAreaPendiente(confirmArea)} disabled={guardando}>{guardando ? "Guardando..." : "Sí, registrar los pagos"}</Btn>
          </div>
        </Modal>
      )}

      {verPagos && (
        <Modal title={`Pagos de ${verPagos.nombre}`} onClose={() => setVerPagos(null)} width={560}>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>
            Neto {fmtMoney(verPagos.neto)} · pagado {fmtMoney(pagosDeFila.reduce((s, p) => s + (Number(p.monto) || 0), 0))}
          </div>
          {pagosDeFila.length === 0 ? (
            <div style={{ fontSize: 13, color: C.slate }}>Todavía no hay pagos registrados.</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead><tr style={{ background: C.canvas }}>{["Fecha", "Monto", "Forma", "Registró", "", ""].map((h, i) => <th key={i} style={{ padding: "7px 8px", textAlign: i === 1 ? "right" : "left", color: C.slate, fontSize: 10, fontWeight: 700 }}>{h}</th>)}</tr></thead>
              <tbody>
                {pagosDeFila.map((p) => (
                  <tr key={p.id}>
                    <td style={{ padding: "7px 8px", borderTop: `1px solid ${C.border}` }}>{p.fecha}{p.editado && <span title={(p.ediciones || []).map((e) => `${(e.en || "").slice(0, 10)} · ${e.por || "—"} · antes: ${fmtMoney(e.antes?.monto)} (${e.antes?.fecha || ""}, ${e.antes?.forma || ""})`).join("\n")} style={{ marginLeft: 6, fontSize: 10, fontWeight: 800, color: C.amber, background: C.amberBg, borderRadius: 5, padding: "1px 6px" }}>editado</span>}{p.observacion ? <div style={{ fontSize: 10.5, color: C.slate }}>{p.observacion}</div> : null}</td>
                    <td style={{ padding: "7px 8px", borderTop: `1px solid ${C.border}`, textAlign: "right", fontWeight: 800 }}>{fmtMoney(p.monto)}</td>
                    <td style={{ padding: "7px 8px", borderTop: `1px solid ${C.border}` }}>{p.forma}</td>
                    <td style={{ padding: "7px 8px", borderTop: `1px solid ${C.border}`, color: C.slate }}>{p.registradoPor || "—"}</td>
                    <td style={{ padding: "7px 8px", borderTop: `1px solid ${C.border}`, textAlign: "center" }}><span onClick={() => abrirEditar(p)} style={{ cursor: "pointer", color: C.blue }} title="Editar este pago">✎</span></td>
                    <td style={{ padding: "7px 8px", borderTop: `1px solid ${C.border}`, textAlign: "center" }}>{isAdmin && <span onClick={() => setConfirmDel(p)} style={{ cursor: "pointer", color: C.red }} title="Eliminar este pago">🗑</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Modal>
      )}

      {editPago && (
        <Modal title={`Editar pago — ${editPago.nombre}`} onClose={() => setEditPago(null)} width={460}>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 14 }}>
            Pago registrado el {editPago.creadoEn ? editPago.creadoEn.slice(0, 10) : editPago.fecha} por {editPago.registradoPor || "—"} · máximo permitido <strong>{fmtMoney(maximoParaEditar(verPagos, editPago))}</strong>
          </div>
          <Field label="Fecha del pago"><FInput type="date" value={editFecha} onChange={setEditFecha} /></Field>
          <Field label="Monto pagado"><FInput type="number" value={editMonto} onChange={(v) => { setEditMonto(v); setEditError(""); }} placeholder="0" /></Field>
          <Field label="Forma de pago"><FSel value={editForma} onChange={setEditForma} options={FORMAS_PERSONA} /></Field>
          <Field label="Observación (opcional)"><FInput value={editObs} onChange={setEditObs} placeholder="N° de comprobante, nota..." /></Field>
          {editError && <div style={{ fontSize: 12, color: C.red, fontWeight: 700, marginBottom: 12 }}>{editError}</div>}
          <div style={{ fontSize: 11, color: C.slate, marginBottom: 14 }}>Queda guardado el valor anterior, quién lo cambió y cuándo.</div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setEditPago(null)}>Cancelar</Btn>
            <Btn onClick={guardarEdicion} disabled={guardando}>{guardando ? "Guardando..." : "Guardar cambios"}</Btn>
          </div>
        </Modal>
      )}

      {confirmDel && (
        <Modal title="Confirmar eliminación" onClose={() => setConfirmDel(null)} width={420}>
          <div style={{ fontSize: 14, color: C.ink, marginBottom: 20 }}>
            ¿Eliminar el pago de <strong>{fmtMoney(confirmDel.monto)}</strong> del {confirmDel.fecha} a {confirmDel.nombre}?
            <div style={{ marginTop: 8, color: C.slate, fontSize: 13 }}>Esta acción no se puede deshacer.</div>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setConfirmDel(null)}>Cancelar</Btn>
            <Btn variant="danger" onClick={async () => { await fsDelete(COL_PAGOS_PERSONA, confirmDel.id); setConfirmDel(null); }}>Sí, eliminar</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

// (2026-09-19, a pedido de Fredy) Pantalla original de Financiera -- ahora
// una vista más dentro del módulo (ver FinancieraStandalone al final del
// archivo), no el módulo completo. Su lógica interna no cambió.
function PagoNominaView({ currentUser }) {
  const isAdmin = currentUser?.isAdmin;
  const hoy = new Date();
  const [tipoPeriodo, setTipoPeriodo] = useState("mes"); // "quincena" | "mes"
  // (2026-09-29, a pedido de Fredy) Checkbox "Excluir Maquila (para
  // causación)" -- Fredy no causa la seguridad social ni las prestaciones
  // sociales de Maquila en la contabilidad, así que necesita ver esas 4
  // tarjetas sin ese personal. NO afecta el resto de la pantalla (cuántos
  // trabajadores hay, la matriz "¿Cómo pagar?") -- a Maquila sí hay que
  // pagarle igual, solo que no se causa aquí.
  const [excluirMaquila, setExcluirMaquila] = useState(false);
  const [anio, setAnio] = useState(String(hoy.getFullYear()));
  const [mes, setMes] = useState(String(hoy.getMonth() + 1).padStart(2, "0"));
  const [quincena, setQuincena] = useState(hoy.getDate() <= 15 ? "1" : "2");

  const [trabajadores, setTrabajadores] = useState([]);
  const [liquidacionesF, setLiquidacionesF] = useState([]);
  const [liquidacionesFD, setLiquidacionesFD] = useState([]);
  const [liquidacionesD, setLiquidacionesD] = useState([]);
  const [liquidacionesPS, setLiquidacionesPS] = useState([]);
  const [liquidacionesPD, setLiquidacionesPD] = useState([]);
  const [loading, setLoading] = useState(true);
  // (2026-09-19, a pedido de Fredy) "Registrar pago" -- pagos ya hechos,
  // guardados en su propia colección `financiera_pagos` (no toca las
  // liquidaciones ni las nóminas). Cada pago queda amarrado a la celda
  // exacta de la tabla "¿Cómo pagar?" (Forma de pago + Empleador) y al
  // período en que se registró -- ver pagoAplicaAlPeriodo() más abajo.
  const [pagos, setPagos] = useState([]);
  const [formPago, setFormPago] = useState(null); // { forma, empleador, montoEsperado, montoPagadoPrevio }
  const [fechaPago, setFechaPago] = useState("");
  const [montoPago, setMontoPago] = useState("");
  const [obsPago, setObsPago] = useState("");
  const [guardandoPago, setGuardandoPago] = useState(false);
  const [confirmDelPago, setConfirmDelPago] = useState(null); // { id, monto, fecha, forma, empleador }

  useEffect(() => {
    const unsubs = [
      onSnapshot(collection(db, "nomina_trabajadores"), (snap) => { setTrabajadores(snap.docs.map((d) => ({ ...d.data(), id: d.id }))); setLoading(false); }),
      onSnapshot(collection(db, "nomina_fiscal_liquidaciones"), (snap) => setLiquidacionesF(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "nomina_fiscal_destajo_liquidaciones"), (snap) => setLiquidacionesFD(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "nomina_destajo_liquidaciones"), (snap) => setLiquidacionesD(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "nomina_prestacion_servicios_liquidaciones"), (snap) => setLiquidacionesPS(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "nomina_por_dias_liquidaciones"), (snap) => setLiquidacionesPD(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "financiera_pagos"), (snap) => setPagos(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const periodoId = `${anio}-${mes}-Q${quincena}`;
  function enPeriodo(l) {
    return tipoPeriodo === "quincena" ? l.periodoId === periodoId : (l.periodoId || "").startsWith(`${anio}-${mes}-`);
  }
  const porTipo = [
    { tipo: "Fiscal", liquidaciones: liquidacionesF.filter(enPeriodo), color: C.blue, bg: C.blueBg },
    { tipo: "Fiscal Destajo", liquidaciones: liquidacionesFD.filter(enPeriodo), color: C.violet, bg: C.violetBg },
    { tipo: "Destajo", liquidaciones: liquidacionesD.filter(enPeriodo), color: C.amber, bg: C.amberBg },
    { tipo: "Prestación de Servicios", liquidaciones: liquidacionesPS.filter(enPeriodo), color: C.green, bg: C.greenBg },
    { tipo: "Por días", liquidaciones: liquidacionesPD.filter(enPeriodo), color: C.slate, bg: C.canvas },
  ].map((g) => ({
    ...g,
    neto: g.liquidaciones.reduce((s, l) => s + (l.netoAPagar || 0), 0),
    costoTotal: g.liquidaciones.reduce((s, l) => s + costoTotalLiquidacion(l), 0),
  }));
  const totalTrabajadores = porTipo.reduce((s, g) => s + g.liquidaciones.length, 0);
  const totalAPagar = porTipo.reduce((s, g) => s + g.neto, 0);
  // (2026-09-29, a pedido de Fredy) Las 4 tarjetas de arriba tienen su
  // propia version de los totales, separada de totalAPagar (que sigue
  // siendo el real de toda la empresa, usado en la matriz "¿Cómo pagar?"
  // mas abajo) -- para que el checkbox de Maquila solo afecte esas 4
  // tarjetas.
  const areaPorTrabajadorId = new Map(trabajadores.map((t) => [t.id, (t.area || "").trim().toUpperCase()]));
  const todasLasLiquidaciones = porTipo.flatMap((g) => g.liquidaciones);
  const liquidacionesKPI = excluirMaquila
    ? todasLasLiquidaciones.filter((l) => areaPorTrabajadorId.get(l.trabajadorId) !== "MAQUILA")
    : todasLasLiquidaciones;
  const totalAPagarKPI = liquidacionesKPI.reduce((s, l) => s + (l.netoAPagar || 0), 0);
  const totalSeguridadSocial = liquidacionesKPI.reduce((s, l) => s + seguridadSocialLiquidacion(l), 0);
  const totalPrestacionesSociales = liquidacionesKPI.reduce((s, l) => s + prestacionesSocialesLiquidacion(l), 0);
  const totalCostoEmpresaKPI = totalAPagarKPI + totalSeguridadSocial + totalPrestacionesSociales;
  // (2026-09-19, a pedido de Fredy) Matriz "¿Cómo pagar?" -- Forma de pago
  // (Efectivo/Banco, según FORMA_PAGO_POR_TIPO) x Empleador (Yanko/Indutex,
  // el que tiene HOY cada trabajador -- si ya no está en el sistema o no
  // tiene Empleador asignado, cae en "Sin asignar" para no perderlo del
  // total). Suma el Neto a Pagar, que es lo que de verdad hay que
  // desembolsar (no el costo total con provisión).
  const matrizPago = { Efectivo: {}, Banco: {} };
  [...EMPLEADORES_COLUMNAS, "Sin asignar"].forEach((emp) => {
    matrizPago.Efectivo[emp] = 0;
    matrizPago.Banco[emp] = 0;
  });
  porTipo.forEach((g) => {
    const forma = FORMA_PAGO_POR_TIPO[g.tipo] || "Efectivo";
    g.liquidaciones.forEach((l) => {
      const trabajador = trabajadores.find((t) => t.id === l.trabajadorId);
      const empleador = trabajador?.empleador && EMPLEADORES_COLUMNAS.includes(trabajador.empleador) ? trabajador.empleador : "Sin asignar";
      // (2026-09-21, a pedido de Fredy) Horas Extras y Bonificación puntual
      // SIEMPRE se pagan en Efectivo, sin importar la forma de pago normal
      // del tipo de nómina (ej. Fiscal se paga por Banco, pero su Hora
      // Extra y su Bonificación van aparte por Efectivo) -- se separan del
      // resto del Neto a Pagar. Cuando la forma ya es Efectivo (Destajo/
      // Fiscal Destajo/Prestación de Servicios), las líneas de abajo caen
      // en el mismo bolsillo y el total no cambia.
      const totalHorasExtra = l.totalHorasExtra || 0;
      const bonificacionPuntual = l.bonificacionPuntual || 0;
      const totalEfectivoAparte = totalHorasExtra + bonificacionPuntual;
      matrizPago[forma][empleador] += (l.netoAPagar || 0) - totalEfectivoAparte;
      matrizPago.Efectivo[empleador] += totalEfectivoAparte;
    });
  });
  const hayTrabajadoresSinAsignar = matrizPago.Efectivo["Sin asignar"] > 0 || matrizPago.Banco["Sin asignar"] > 0;
  const columnasPago = hayTrabajadoresSinAsignar ? [...EMPLEADORES_COLUMNAS, "Sin asignar"] : EMPLEADORES_COLUMNAS;
  const totalPorForma = (forma) => columnasPago.reduce((s, emp) => s + matrizPago[forma][emp], 0);
  const totalPorEmpleadorCol = (emp) => matrizPago.Efectivo[emp] + matrizPago.Banco[emp];
  // (2026-09-19, a pedido de Fredy) Un pago registrado en una quincena
  // específica SÍ cuenta cuando se ve el "Mes completo" (es parte de ese
  // mes); pero un pago registrado viendo "Mes completo" (sin quincena) no
  // se reparte entre las 2 quincenas -- solo se ve en la vista de Mes.
  function pagoAplicaAlPeriodo(p) {
    if (p.anio !== anio || p.mes !== mes) return false;
    if (tipoPeriodo === "mes") return true;
    return p.quincena === quincena;
  }
  const pagosPeriodo = pagos.filter(pagoAplicaAlPeriodo);
  function pagosDeCelda(forma, empleador) {
    return pagosPeriodo.filter((p) => p.forma === forma && p.empleador === empleador);
  }
  function montoPagadoCelda(forma, empleador) {
    return pagosDeCelda(forma, empleador).reduce((s, p) => s + (p.monto || 0), 0);
  }
  function abrirFormPago(forma, empleador) {
    const montoEsperado = matrizPago[forma][empleador];
    const montoPagadoPrevio = montoPagadoCelda(forma, empleador);
    setFormPago({ forma, empleador, montoEsperado, montoPagadoPrevio });
    setFechaPago(new Date().toISOString().slice(0, 10));
    setMontoPago(montoEsperado > montoPagadoPrevio ? String(montoEsperado - montoPagadoPrevio) : "");
    setObsPago("");
  }
  async function guardarPago() {
    if (!formPago || !fechaPago || !montoPago) return;
    setGuardandoPago(true);
    try {
      const ref = doc(collection(db, "financiera_pagos"));
      await setDoc(ref, {
        anio, mes, tipoPeriodo, quincena: tipoPeriodo === "quincena" ? quincena : null,
        forma: formPago.forma, empleador: formPago.empleador,
        fecha: fechaPago, monto: Number(montoPago) || 0, observacion: (obsPago || "").trim(),
        registradoPor: currentUser?.name || currentUser?.username || currentUser?.email || "",
        creadoEn: new Date().toISOString(),
      });
      setFormPago(null);
    } finally {
      setGuardandoPago(false);
    }
  }
  async function eliminarPago(id) {
    await fsDelete("financiera_pagos", id);
  }
  // (2026-09-19, a pedido de Fredy) El desglose por tipo de nómina también
  // debe distinguir Yanko de Indutex, igual que la tabla de "¿Cómo pagar?"
  // de arriba -- cada tipo se abre en una sub-fila por Empleador.
  const porTipoConEmpleador = porTipo.map((g) => {
    const porEmpleador = columnasPago.map((emp) => {
      const liqsEmp = g.liquidaciones.filter((l) => {
        const trabajador = trabajadores.find((t) => t.id === l.trabajadorId);
        const empActual = trabajador?.empleador && EMPLEADORES_COLUMNAS.includes(trabajador.empleador) ? trabajador.empleador : "Sin asignar";
        return empActual === emp;
      });
      return {
        empleador: emp,
        trabajadores: liqsEmp.length,
        neto: liqsEmp.reduce((s, l) => s + (l.netoAPagar || 0), 0),
        costoTotal: liqsEmp.reduce((s, l) => s + costoTotalLiquidacion(l), 0),
      };
    }).filter((e) => e.trabajadores > 0);
    return { ...g, porEmpleador };
  });
  const rangoTexto = tipoPeriodo === "quincena"
    ? `Quincena ${quincena} (${quincena === "1" ? "1-15" : "16-fin de mes"}) de ${MESES_LARGO[Number(mes) - 1]} ${anio}`
    : `Mes completo de ${MESES_LARGO[Number(mes) - 1]} ${anio}`;

  return (
    <>
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>Pago de Nómina</h2>
        <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate, maxWidth: 780 }}>
          Cuánto hay que pagar y cuánto hay que tener aparte en seguridad social y prestaciones sociales, juntando las liquidaciones YA CONFIRMADAS de las 5 nóminas (Fiscal, Fiscal Destajo, Destajo, Prestación de Servicios y Por días) del período elegido.
        </p>
      </div>

          <div style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 16, flexWrap: "wrap" }}>
            <Field label="Período">
              <FSel value={tipoPeriodo} onChange={setTipoPeriodo} options={[{ value: "mes", label: "Mes completo (2 quincenas)" }, { value: "quincena", label: "Una quincena" }]} />
            </Field>
            <Field label="Año"><FInput type="number" value={anio} onChange={setAnio} /></Field>
            <Field label="Mes">
              <FSel value={mes} onChange={setMes} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1).padStart(2, "0"), label: MESES_LARGO[i] }))} />
            </Field>
            {tipoPeriodo === "quincena" && (
              <Field label="Quincena">
                <FSel value={quincena} onChange={setQuincena} options={[{ value: "1", label: "1 (días 1-15)" }, { value: "2", label: "2 (16-fin de mes)" }]} />
              </Field>
            )}
          </div>

          {loading ? (
            <div style={{ padding: "12px 16px", color: C.slate, fontSize: 13 }}>Cargando...</div>
          ) : totalTrabajadores === 0 ? (
            <div style={{ padding: "12px 16px", background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, color: C.slate, fontSize: 13, maxWidth: 560 }}>
              No hay ninguna liquidación confirmada para {rangoTexto.toLowerCase()} todavía. Cierra las nóminas en Talento Humano → Nómina para que aparezcan acá.
            </div>
          ) : (
            <>
              <div style={{ fontSize: 12, color: C.slate, fontWeight: 700, marginBottom: 10 }}>{rangoTexto} — {totalTrabajadores} trabajador{totalTrabajadores === 1 ? "" : "es"} con liquidación confirmada</div>
              <label style={{ display: "flex", alignItems: "center", gap: 10, background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 16px", marginBottom: 16, maxWidth: 480, cursor: "pointer" }}>
                <input type="checkbox" checked={excluirMaquila} onChange={(e) => setExcluirMaquila(e.target.checked)} style={{ width: 17, height: 17, accentColor: C.violet, cursor: "pointer" }} />
                <span>
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.ink }}>Excluir Maquila (para causación)</div>
                  <div style={{ fontSize: 11, color: C.slate, fontWeight: 500, marginTop: 1 }}>Recalcula las 4 tarjetas de abajo sin los trabajadores del área Maquila</div>
                </span>
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 14, marginBottom: 24 }}>
                <KPI icon="💵" label="Total a pagar" value={fmtMoney(totalAPagarKPI)} color={C.green} bg={C.greenBg} sub="Neto a pagar de las 5 nóminas" />
                <KPI icon="🏛️" label="Seguridad social" value={fmtMoney(totalSeguridadSocial)} color={C.violet} bg={C.violetBg} sub="EPS + Pensión + ARL + Caja" />
                <KPI icon="🎁" label="Prestaciones sociales" value={fmtMoney(totalPrestacionesSociales)} color={C.violet} bg={C.violetBg} sub="Cesantías + intereses + prima + vacaciones" />
                <KPI icon="📊" label="Costo total de nómina" value={fmtMoney(totalCostoEmpresaKPI)} color={C.ink} bg={C.canvas} sub="Total a pagar + las dos de arriba" />
              </div>

              <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 10 }}>¿Cómo pagar?</div>
              <div style={{ fontSize: 12, color: C.slate, marginBottom: 10, maxWidth: 780 }}>
                Destajo, Fiscal Destajo, Prestación de Servicios y Por días se pagan en Efectivo; Fiscal se paga por Banco — separado por Empleador (Yanko / Indutex). Las Horas Extras y la Bonificación puntual de cualquier tipo de nómina siempre van por Efectivo, aparte del resto.
              </div>
              <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto", marginBottom: 24 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: C.ink }}>
                      <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Forma de pago</th>
                      {columnasPago.map((emp) => (
                        <th key={emp} style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>{emp}</th>
                      ))}
                      <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {["Efectivo", "Banco"].map((forma, i) => (
                      <tr key={forma} style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                        <td style={{ padding: "7px 12px" }}>
                          <span style={{ padding: "2px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: forma === "Efectivo" ? C.amberBg : C.blueBg, color: forma === "Efectivo" ? C.amber : C.blue }}>{forma === "Efectivo" ? "💵 Efectivo" : "🏦 Banco"}</span>
                        </td>
                        {columnasPago.map((emp) => {
                          const montoEsperado = matrizPago[forma][emp];
                          const montoPagado = montoPagadoCelda(forma, emp);
                          return (
                            <td key={emp} style={{ padding: "7px 12px", textAlign: "right" }}>
                              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
                                <span>{fmtMoney(montoEsperado)}</span>
                                {montoEsperado > 0 && (
                                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                    {montoPagado > 0 && (
                                      <span style={{ padding: "1px 6px", borderRadius: 20, fontSize: 9, fontWeight: 800, background: montoPagado >= montoEsperado ? C.greenBg : C.amberBg, color: montoPagado >= montoEsperado ? C.green : C.amber }}>
                                        {montoPagado >= montoEsperado ? "✅ Pagado" : `Parcial ${fmtMoney(montoPagado)}`}
                                      </span>
                                    )}
                                    <span onClick={() => abrirFormPago(forma, emp)} style={{ cursor: "pointer", color: C.blue, fontSize: 10, fontWeight: 700 }}>
                                      + Pago
                                    </span>
                                  </div>
                                )}
                              </div>
                            </td>
                          );
                        })}
                        <td style={{ padding: "7px 12px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(totalPorForma(forma))}</td>
                      </tr>
                    ))}
                    <tr style={{ background: C.canvas, borderTop: `2px solid ${C.border}` }}>
                      <td style={{ padding: "7px 12px", fontWeight: 800 }}>TOTAL</td>
                      {columnasPago.map((emp) => (
                        <td key={emp} style={{ padding: "7px 12px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(totalPorEmpleadorCol(emp))}</td>
                      ))}
                      <td style={{ padding: "7px 12px", textAlign: "right", fontWeight: 900 }}>{fmtMoney(totalAPagar)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 10 }}>Pagos registrados {tipoPeriodo === "quincena" ? "de esta quincena" : "de este mes"}</div>
              {pagosPeriodo.length === 0 ? (
                <div style={{ padding: "10px 14px", background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, color: C.slate, fontSize: 12, marginBottom: 24, maxWidth: 780 }}>
                  Todavía no has registrado ningún pago para este período. Usa "+ Pago" en la tabla de arriba.
                </div>
              ) : (
                <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto", marginBottom: 24 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: C.ink }}>
                        <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Fecha</th>
                        <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Forma</th>
                        <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Empleador</th>
                        <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Monto</th>
                        <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Observación</th>
                        <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Registrado por</th>
                        {isAdmin && <th style={{ padding: "9px 12px", color: C.seam, textAlign: "center", fontWeight: 700, fontSize: 10 }}></th>}
                      </tr>
                    </thead>
                    <tbody>
                      {[...pagosPeriodo].sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "")).map((p, i) => (
                        <tr key={p.id} style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                          <td style={{ padding: "7px 12px" }}>{p.fecha}</td>
                          <td style={{ padding: "7px 12px" }}>{p.forma === "Efectivo" ? "💵 Efectivo" : "🏦 Banco"}</td>
                          <td style={{ padding: "7px 12px" }}>{p.empleador}</td>
                          <td style={{ padding: "7px 12px", textAlign: "right", fontWeight: 700 }}>{fmtMoney(p.monto)}</td>
                          <td style={{ padding: "7px 12px", color: C.slate }}>{p.observacion || "—"}</td>
                          <td style={{ padding: "7px 12px", color: C.slate }}>{p.registradoPor || "—"}</td>
                          {isAdmin && (
                            <td style={{ padding: "7px 12px", textAlign: "center" }}>
                              <span
                                onClick={() => setConfirmDelPago(p)}
                                style={{ cursor: "pointer", color: C.red, fontSize: 12 }}
                                title="Eliminar este pago"
                              >🗑</span>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <NominaPorAreaSection porTipo={porTipo} trabajadores={trabajadores} tipoPeriodo={tipoPeriodo} rangoTexto={rangoTexto} anio={anio} mes={mes} currentUser={currentUser} matrizPago={matrizPago} columnasPago={columnasPago} />

              <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 10 }}>Desglose por tipo de nómina</div>
              <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto", marginBottom: 8 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: C.ink }}>
                      <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Tipo de nómina</th>
                      <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Trabajadores</th>
                      <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Neto a pagar</th>
                      <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Provisión</th>
                    </tr>
                  </thead>
                  <tbody>
                    {porTipoConEmpleador.filter((g) => g.liquidaciones.length > 0).map((g, i) => (
                      <Fragment key={g.tipo}>
                        <tr style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: g.porEmpleador.length > 1 ? "none" : `1px solid ${C.border}` }}>
                          <td style={{ padding: "7px 12px" }}>
                            <span style={{ padding: "2px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: g.bg, color: g.color }}>{g.tipo}</span>
                          </td>
                          <td style={{ padding: "7px 12px", textAlign: "right", fontWeight: 800 }}>{g.liquidaciones.length}</td>
                          <td style={{ padding: "7px 12px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(g.neto)}</td>
                          <td style={{ padding: "7px 12px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(g.costoTotal - g.neto)}</td>
                        </tr>
                        {g.porEmpleador.length > 1 && g.porEmpleador.map((e, j) => (
                          <tr key={e.empleador} style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: j === g.porEmpleador.length - 1 ? `1px solid ${C.border}` : "none" }}>
                            <td style={{ padding: "3px 12px 3px 28px", fontSize: 11, color: C.slate }}>— {e.empleador}</td>
                            <td style={{ padding: "3px 12px", textAlign: "right", fontSize: 11, color: C.slate }}>{e.trabajadores}</td>
                            <td style={{ padding: "3px 12px", textAlign: "right", fontSize: 11, color: C.slate }}>{fmtMoney(e.neto)}</td>
                            <td style={{ padding: "3px 12px", textAlign: "right", fontSize: 11, color: C.slate }}>{fmtMoney(e.costoTotal - e.neto)}</td>
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 11, color: C.slate, maxWidth: 780 }}>
                "Prestación de Servicios" no tiene provisión (son contratistas independientes, sin seguridad social ni prestaciones sociales a cargo de la empresa) — por eso aporta $0 a esa columna. Lo mismo pasa con «Por días» (personal esporádico, sin carga prestacional).
              </div>
            </>
          )}

      {formPago && (
        <Modal title={`Registrar pago — ${formPago.forma === "Efectivo" ? "💵 Efectivo" : "🏦 Banco"} · ${formPago.empleador}`} onClose={() => setFormPago(null)} width={460}>
          <Field label="Fecha del pago">
            <FInput type="date" value={fechaPago} onChange={setFechaPago} />
          </Field>
          <Field label="Monto pagado">
            <FInput type="number" value={montoPago} onChange={setMontoPago} placeholder="0" />
          </Field>
          <Field label="Observación / comprobante (opcional)">
            <FInput value={obsPago} onChange={setObsPago} placeholder="N° de comprobante, banco, nota..." />
          </Field>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 20 }}>
            Se debía pagar {fmtMoney(formPago.montoEsperado)} en {formPago.forma} para {formPago.empleador}
            {formPago.montoPagadoPrevio > 0 && <> — ya hay {fmtMoney(formPago.montoPagadoPrevio)} registrado.</>}
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setFormPago(null)}>Cancelar</Btn>
            <Btn onClick={guardarPago} disabled={!fechaPago || !montoPago || guardandoPago}>{guardandoPago ? "Guardando..." : "Guardar pago"}</Btn>
          </div>
        </Modal>
      )}

      {confirmDelPago && (
        <Modal title="Confirmar eliminación" onClose={() => setConfirmDelPago(null)} width={420}>
          <div style={{ fontSize: 14, color: C.ink, marginBottom: 20 }}>
            ¿Eliminar el pago de <strong>{fmtMoney(confirmDelPago.monto)}</strong> registrado el {confirmDelPago.fecha} ({confirmDelPago.forma} · {confirmDelPago.empleador})?
            <div style={{ marginTop: 10, color: C.slate, fontSize: 13 }}>Esta acción no se puede deshacer.</div>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setConfirmDelPago(null)}>Cancelar</Btn>
            <Btn variant="danger" onClick={async () => { await eliminarPago(confirmDelPago.id); setConfirmDelPago(null); }}>Sí, eliminar</Btn>
          </div>
        </Modal>
      )}
    </>
  );
}
// ═══════════════════════════════════════════════════════════════════════════
// (2026-09-27, a pedido de Fredy) Migrado tal cual desde modulo-contabilidad.jsx:
// Proyección (presupuesto por rubro, a partir del histórico de compras),
// Presupuesto Clientes (lo que se espera que abone cada cliente) y
// Programación de Pagos (cruce de ingresos esperados vs. egresos
// comprometidos, mes a mes). Contabilidad se queda solo con el registro
// (saldos, vencidos, cartera y costos); la planeación/estrategia vive acá.
// ═══════════════════════════════════════════════════════════════════════════

function calcularBaseItemsPromedio(compras) {
  const mesesCompras = [...new Set(compras.map((c) => c.mes))].sort();
  const map = {};
  compras.forEach((c) => {
    const key = `${c.codConcep}__${c.concepto}`;
    if (!map[key]) map[key] = { codConcep: c.codConcep, concepto: c.concepto, total: 0 };
    const neto = c.valor + (c.iva || 0) - (c.retencion || 0);
    map[key].total += neto;
  });
  return Object.values(map)
    .map((b) => ({ ...b, promedio: mesesCompras.length ? b.total / mesesCompras.length : 0 }))
    .sort((a, b) => b.promedio - a.promedio);
}
function ProyeccionForm({ compras, presupuestoExistente, onGuardar, onClose }) {
  const mesesCompras = [...new Set(compras.map((c) => c.mes))].sort();
  const baseItems = calcularBaseItemsPromedio(compras);
  const [mesForm, setMesForm] = useState(
    presupuestoExistente?.mes || (mesesCompras.length ? sumarMes(mesesCompras[mesesCompras.length - 1]) : sumarMes(today().slice(0, 7)))
  );
  const [ajustePct, setAjustePct] = useState(presupuestoExistente?.ajustePct ?? 0);
  const [incluidos, setIncluidos] = useState(() => {
    const init = {};
    baseItems.forEach((b) => {
      const key = `${b.codConcep}__${b.concepto}`;
      const guardado = presupuestoExistente?.items?.find((i) => i.codConcep === b.codConcep && i.concepto === b.concepto);
      init[key] = guardado ? !!guardado.incluido : true;
    });
    return init;
  });
  function toggle(key) {
    setIncluidos((inc) => ({ ...inc, [key]: !inc[key] }));
  }
  const itemsFinal = baseItems.map((b) => {
    const key = `${b.codConcep}__${b.concepto}`;
    const incluido = !!incluidos[key];
    const valorFinal = incluido ? b.promedio * (1 + (parseFloat(ajustePct) || 0) / 100) : 0;
    return { ...b, key, incluido, valorFinal };
  });
  const totalProyectado = itemsFinal.filter((i) => i.incluido).reduce((s, i) => s + i.valorFinal, 0);
  function guardar() {
    if (!mesForm) return;
    onGuardar({
      id: mesForm,
      mes: mesForm,
      ajustePct: parseFloat(ajustePct) || 0,
      items: itemsFinal.map((i) => ({
        codConcep: i.codConcep,
        concepto: i.concepto,
        promedio: i.promedio,
        incluido: i.incluido,
        valorFinal: i.valorFinal,
      })),
      totalProyectado,
      estado: "borrador",
      creadoEn: presupuestoExistente?.creadoEn || new Date().toISOString(),
      actualizadoEn: new Date().toISOString(),
    });
    onClose();
  }
  return (
    <Modal title={presupuestoExistente ? "Editar Proyección" : "Nueva Proyección"} onClose={onClose} width={820}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
        <Field label="Mes a proyectar">
          <FInput
            type="month"
            value={mesForm}
            onChange={setMesForm}
          />
        </Field>
        <Field label="Ajuste % sobre el promedio">
          <FInput
            type="number"
            value={ajustePct}
            onChange={setAjustePct}
            placeholder="Ej: 3 (para +3%)"
          />
        </Field>
      </div>
      {!baseItems.length ? (
        <div style={{ textAlign: "center", padding: 32, color: C.slate, fontSize: 13 }}>
          Aún no hay rubros históricos en Comparativo por Concepto para calcular un promedio.
        </div>
      ) : (
        <>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 10 }}>
            Promedio calculado sobre {mesesCompras.length} mes{mesesCompras.length !== 1 ? "es" : ""} cargado{mesesCompras.length !== 1 ? "s" : ""}. Desmarca los rubros que no quieres incluir en la proyección (ej. los que ya te cubre un cliente).
          </div>
          <div
            style={{
              maxHeight: 360,
              overflowY: "auto",
              border: `1px solid ${C.border}`,
              borderRadius: 10,
              marginBottom: 16,
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink, position: "sticky", top: 0 }}>
                  {["", "Código", "Concepto", "Promedio", "Con ajuste"].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: "8px 10px",
                        color: C.seam,
                        textAlign: h === "Promedio" || h === "Con ajuste" ? "right" : "left",
                        fontWeight: 700,
                        fontSize: 10,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {itemsFinal.map((i) => (
                  <tr
                    key={i.key}
                    style={{
                      background: i.incluido ? C.white : C.canvas,
                      opacity: i.incluido ? 1 : 0.5,
                      borderBottom: `1px solid ${C.border}`,
                    }}
                  >
                    <td style={{ padding: "6px 10px" }}>
                      <input type="checkbox" checked={i.incluido} onChange={() => toggle(i.key)} />
                    </td>
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>{i.codConcep}</td>
                    <td style={{ padding: "6px 10px" }}>{i.concepto}</td>
                    <td style={{ padding: "6px 10px", textAlign: "right", color: C.slate, whiteSpace: "nowrap" }}>
                      {fmtCOP(i.promedio)}
                    </td>
                    <td style={{ padding: "6px 10px", textAlign: "right", fontWeight: 700, color: C.ink, whiteSpace: "nowrap" }}>
                      {i.incluido ? fmtCOP(i.valorFinal) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "12px 16px",
          background: C.violetBg,
          borderRadius: 10,
          marginBottom: 16,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 700, color: C.violet }}>Total proyectado para {fmtMesLargo(mesForm)}</span>
        <span style={{ fontSize: 18, fontWeight: 900, color: C.violet }}>{fmtCOP(totalProyectado)}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <Btn variant="secondary" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn variant="danger" onClick={guardar} disabled={!baseItems.length}>
          Guardar Proyección
        </Btn>
      </div>
    </Modal>
  );
}
function normalizarEncabezado(k) {
  return String(k)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}
// Categoría de Proyección de un código de concepto -- función pura (no un
// hook) para poder usarla tanto en Administración (asignar) como en
// Proyección (agrupar el presupuesto), que ahora son dos componentes
// separados. Si la categoría guardada ya no existe (se borró), cae a "".
function categoriaDeConceptoProyeccion(codConcep, categoriasPorConceptoProyeccion, categoriasProyeccionLista) {
  const cat = categoriasPorConceptoProyeccion.find((c) => c.codConcep === codConcep)?.categoria || "";
  return categoriasProyeccionLista.some((c) => c.id === cat) ? cat : "";
}
// (2026-09-27, a pedido de Fredy) Importa desde Excel el mapeo código de
// concepto -> categoría de Proyección, en vez de asignar cada uno a mano en
// el desplegable (son ~37 códigos). Columnas esperadas: "Cod Concepto" y
// "Categoría" (nombres flexibles vía normalizarEncabezado) -- se puede
// repetir el mismo nombre de categoría en varias filas para agruparlas. Las
// categorías que no existan todavía se crean solas (ver
// importarCategoriasProyeccion en FinancieraStandalone); volver a subir el
// mismo archivo actualizado no borra nada de lo que no traiga la fila.
function ImportarCategoriasProyeccionModal({ onImportar, onClose }) {
  const [pares, setPares] = useState(null);
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [error, setError] = useState("");
  const [importando, setImportando] = useState(false);

  async function manejarArchivo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setNombreArchivo(file.name);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });
      const vistos = new Map(); // codConcep -> categoria (última fila manda)
      rows.forEach((row) => {
        const map = {};
        Object.keys(row).forEach((k) => { map[normalizarEncabezado(k)] = row[k]; });
        const codConcep = String(
          map["codconcepto"] ?? map["codconcep"] ?? map["cod concepto"] ?? map["codigo"] ?? ""
        ).trim();
        const categoria = String(map["categoria"] ?? "").trim();
        if (!codConcep || !categoria) return;
        vistos.set(codConcep, categoria);
      });
      if (!vistos.size) {
        setError('No se encontraron filas válidas. Revisa que el Excel tenga las columnas "Cod Concepto" y "Categoría".');
        setPares(null);
        return;
      }
      setPares([...vistos.entries()].map(([codConcep, categoria]) => ({ codConcep, categoria })));
    } catch (err) {
      setError("No se pudo leer el archivo. ¿Es un Excel válido?");
      setPares(null);
    }
  }

  const categoriasDistintas = pares ? [...new Set(pares.map((p) => p.categoria))].sort() : [];

  async function confirmar() {
    if (!pares?.length) return;
    setImportando(true);
    try {
      await onImportar(pares);
      onClose();
    } finally {
      setImportando(false);
    }
  }

  return (
    <Modal title="Importar categorías de Proyección" onClose={onClose} width={480}>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 14 }}>
        Sube un Excel con las columnas <strong>Cod Concepto</strong> y <strong>Categoría</strong>. Repite el mismo nombre de categoría en varias filas para agruparlas -- las categorías que no existan se crean solas.
      </div>
      <input type="file" accept=".xlsx,.xls" onChange={manejarArchivo} style={{ marginBottom: 12, fontSize: 12.5 }} />
      {error && <div style={{ fontSize: 12, color: C.red, marginBottom: 12 }}>{error}</div>}
      {pares && !error && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 12.5, color: C.ink, marginBottom: 8 }}>
            <strong>{nombreArchivo}</strong>: {pares.length} código{pares.length !== 1 ? "s" : ""} en {categoriasDistintas.length} categoría{categoriasDistintas.length !== 1 ? "s" : ""}.
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {categoriasDistintas.map((c) => (
              <span key={c} style={{ padding: "3px 10px", borderRadius: 20, background: C.violetBg, color: C.violet, fontSize: 11.5, fontWeight: 700 }}>
                {c}
              </span>
            ))}
          </div>
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <Btn variant="secondary" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn onClick={confirmar} disabled={!pares?.length || importando}>
          {importando ? "Importando..." : "Confirmar importación"}
        </Btn>
      </div>
    </Modal>
  );
}
function ProyeccionView({ compras, movimientos, presupuestos, calendarioCxp, categoriasProyeccionLista, categoriasPorConceptoProyeccion, onGuardar, onFinalizar, onDeletePresupuesto, onRecalcular, isAdmin }) {
  const [showForm, setShowForm] = useState(false);
  const [editando, setEditando] = useState(null);
  // Cada mes arranca colapsado (como una fila de lista) — se despliega solo
  // al hacer clic, para no tener que desplazarse por todos los meses
  // acumulados con su detalle completo abierto de una vez.
  const [expandidos, setExpandidos] = useState(new Set());
  function toggleExpand(id) {
    setExpandidos((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const lista = [...presupuestos].sort((a, b) => b.mes.localeCompare(a.mes));
  return (
    <div>
      {showForm && (
        <ProyeccionForm
          compras={compras}
          presupuestoExistente={editando}
          onGuardar={onGuardar}
          onClose={() => {
            setShowForm(false);
            setEditando(null);
          }}
        />
      )}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>Proyección</h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: C.slate }}>
            Presupuesto mensual estimado a partir del histórico de Comparativo por Concepto. Si cuadras IVA/Retención de una compra después de crear un presupuesto, usa "🔄 Recalcular" en esa tarjeta para actualizarlo.
          </p>
        </div>
        <Btn
          variant="danger"
          onClick={() => {
            setEditando(null);
            setShowForm(true);
          }}
        >
          + Nueva Proyección
        </Btn>
      </div>
      {!lista.length ? (
        <div style={{ textAlign: "center", padding: 48, color: C.slate, fontSize: 14 }}>
          Aún no has creado ninguna proyección. Usa "+ Nueva Proyección" para armar el presupuesto del próximo mes.
        </div>
      ) : (
        <>
          {/* Selector de mes: todos los meses quedan a la vista como chips —
              al hacer clic en uno, la página se desplaza directo a esa
              tarjeta, sin tener que bajar buscando entre todas. */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
            {lista.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  setExpandidos((s) => new Set(s).add(p.id));
                  setTimeout(() => document.getElementById(`proy-${p.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
                }}
                style={{
                  padding: "6px 14px",
                  borderRadius: 20,
                  border: `1.5px solid ${p.estado === "terminado" ? C.green : C.amber}`,
                  background: p.estado === "terminado" ? C.greenBg : C.amberBg,
                  color: p.estado === "terminado" ? C.green : C.amber,
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: "pointer",
                  textTransform: "capitalize",
                }}
              >
                {fmtMesLargo(p.mes)}
              </button>
            ))}
          </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {lista.map((p) => {
            const ingresosMes = movimientos.filter((m) => m.tipo === "ingreso" && m.fecha?.slice(0, 7) === p.mes);
            const ingresosReales = ingresosMes.reduce((s, m) => s + m.valor, 0);
            const avancePct = p.totalProyectado > 0 ? Math.min((ingresosReales / p.totalProyectado) * 100, 999) : 0;
            const terminado = p.estado === "terminado";
            const pagosCxpMes = (calendarioCxp || []).filter((c) => c.mes === p.mes);
            const totalPagosCxp = pagosCxpMes.reduce((s, c) => s + c.monto, 0);
            // Avance por rubro: cuánto de cada rubro presupuestado ya fue cubierto
            // por distribuciones de ingresos de clientes registradas ese mes.
            const itemsConAvance = terminado
              ? (p.items || [])
                  .filter((i) => i.incluido)
                  .map((i) => {
                    const cubierto = ingresosMes.reduce((s, m) => {
                      const enEsteRubro = (m.distribucion || []).filter((d) => d.codConcep === i.codConcep);
                      return s + enEsteRubro.reduce((s2, d) => s2 + (parseFloat(d.monto) || 0), 0);
                    }, 0);
                    // Si ya se cuadró el IVA/Retención de la compra real de ESTE
                    // mes (en Comparativo por Concepto), el avance se compara
                    // contra ese Valor Neto real en vez del promedio proyectado
                    // — así no se ve "pagado de más" solo porque el proyectado
                    // no incluía IVA.
                    const registroReal = compras.find(
                      (c) => c.mes === p.mes && c.codConcep === i.codConcep && c.concepto === i.concepto
                    );
                    const cuadrado = !!registroReal && (registroReal.iva !== undefined || registroReal.retencion !== undefined);
                    const objetivo = cuadrado
                      ? registroReal.valor + (registroReal.iva || 0) - (registroReal.retencion || 0)
                      : i.valorFinal;
                    const pct = objetivo > 0 ? Math.min((cubierto / objetivo) * 100, 999) : 0;
                    return { ...i, cubierto, objetivo, cuadrado, pct };
                  })
              : [];
            const disponibleSinAsignar = ingresosMes.reduce((s, m) => {
              const asignado = (m.distribucion || []).reduce((s2, d) => s2 + (parseFloat(d.monto) || 0), 0);
              return s + (m.valor - asignado);
            }, 0);
            const expandido = expandidos.has(p.id);
            // Agrupa los rubros incluidos de ESTE presupuesto por categoría
            // de Proyección, con "Sin categoría" al final -- se ve siempre
            // que se expande la tarjeta, esté en borrador o terminado
            // (a diferencia de "Avance por rubro", que solo aplica una vez
            // terminado).
            const itemsIncluidos = (p.items || []).filter((i) => i.incluido);
            const gruposCategoria = [...categoriasProyeccionLista.map((c) => c.id), ""]
              .map((catId) => {
                const itemsGrupo = itemsIncluidos.filter((i) => (categoriaDeConceptoProyeccion(i.codConcep, categoriasPorConceptoProyeccion, categoriasProyeccionLista) || "") === catId);
                const label = catId ? categoriasProyeccionLista.find((c) => c.id === catId)?.label || "" : "Sin categoría";
                const subtotal = itemsGrupo.reduce((s, i) => s + i.valorFinal, 0);
                return { id: catId || "sin_categoria", label, items: itemsGrupo, subtotal };
              })
              .filter((g) => g.items.length > 0);
            return (
              <div key={p.id} id={`proy-${p.id}`} style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "hidden", scrollMarginTop: 20 }}>
                <div
                  onClick={() => toggleExpand(p.id)}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 20, cursor: "pointer" }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontWeight: 800, fontSize: 16, color: C.ink, textTransform: "capitalize" }}>{fmtMesLargo(p.mes)}</span>
                      <span
                        style={{
                          padding: "2px 10px",
                          borderRadius: 20,
                          fontSize: 11,
                          fontWeight: 700,
                          background: terminado ? C.greenBg : C.amberBg,
                          color: terminado ? C.green : C.amber,
                        }}
                      >
                        {terminado ? "✓ Terminado" : "Borrador"}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: C.slate, marginTop: 4 }}>
                      Total proyectado: <strong style={{ color: C.ink }}>{fmtCOP(p.totalProyectado)}</strong>
                      {p.ajustePct ? ` (ajuste ${p.ajustePct > 0 ? "+" : ""}${p.ajustePct}%)` : ""}
                      {totalPagosCxp > 0 ? ` · 🧾 ${fmtCOP(totalPagosCxp)} programados` : ""}
                    </div>
                  </div>
                  <span style={{ fontSize: 20, color: C.slate, transform: expandido ? "rotate(90deg)" : "none", transition: "transform 0.15s", flexShrink: 0, marginLeft: 12 }}>
                    ›
                  </span>
                </div>
                {expandido && (
                  <div style={{ padding: "0 20px 20px" }}>
                    {!!gruposCategoria.length && (
                      <div style={{ marginBottom: 16 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: C.ink, marginBottom: 8 }}>Presupuesto por categoría</div>
                        <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                            <tbody>
                              {gruposCategoria.map((g) => (
                                <Fragment key={g.id}>
                                  <tr style={{ background: C.canvas }}>
                                    <td colSpan={2} style={{ padding: "7px 12px", borderTop: `2px solid ${C.border}`, borderBottom: `1px solid ${C.border}` }}>
                                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                                        <span style={{ fontWeight: 800, fontSize: 11, color: C.slate, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                                          {g.label} <span style={{ fontWeight: 500, textTransform: "none" }}>({g.items.length})</span>
                                        </span>
                                        <span style={{ fontWeight: 800, fontSize: 12, color: C.ink }}>{fmtCOP(g.subtotal)}</span>
                                      </div>
                                    </td>
                                  </tr>
                                  {g.items.map((i) => (
                                    <tr key={i.key || `${i.codConcep}__${i.concepto}`} style={{ borderBottom: `1px solid ${C.border}` }}>
                                      <td style={{ padding: "6px 12px", color: C.ink }}>
                                        {i.concepto} <span style={{ color: C.slate, fontSize: 11 }}>({i.codConcep})</span>
                                      </td>
                                      <td style={{ padding: "6px 12px", textAlign: "right", fontWeight: 600, color: C.ink, whiteSpace: "nowrap" }}>
                                        {fmtCOP(i.valorFinal)}
                                      </td>
                                    </tr>
                                  ))}
                                </Fragment>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                    {isAdmin && (
                      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                        {!terminado && (
                          <>
                            <Btn
                              small
                              variant="secondary"
                              onClick={() => {
                                setEditando(p);
                                setShowForm(true);
                              }}
                            >
                              Editar
                            </Btn>
                            <Btn small variant="success" onClick={() => onFinalizar(p.id)}>
                              Presupuesto Terminado
                            </Btn>
                          </>
                        )}
                        <Btn small variant="secondary" onClick={() => onRecalcular(p.id)}>
                          🔄 Recalcular
                        </Btn>
                        <Btn small variant="danger" onClick={() => onDeletePresupuesto(p.id)}>
                          Eliminar
                        </Btn>
                      </div>
                    )}
                    {totalPagosCxp > 0 && (
                      <div style={{ marginTop: 0, marginBottom: terminado ? 14 : 0, padding: "10px 14px", background: C.amberBg, borderRadius: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, color: C.amber, marginBottom: 6 }}>
                          <span>🧾 Pagos programados (Cuentas por Pagar)</span>
                          <span>{fmtCOP(totalPagosCxp)}</span>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 3, maxHeight: 180, overflowY: "auto", paddingRight: 4 }}>
                          {pagosCxpMes.map((c) => (
                            <div key={c.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: C.slate }}>
                              <span>{c.proveedor}</span>
                              <span>{fmtCOP(c.monto)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {terminado && (
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: C.slate, marginBottom: 6 }}>
                          <span>
                            Ingresos reales de {fmtMesLargo(p.mes)}: <strong style={{ color: C.green }}>{fmtCOP(ingresosReales)}</strong>
                          </span>
                          <span style={{ fontWeight: 700, color: avancePct >= 100 ? C.green : C.amber }}>{Math.round(avancePct)}% del presupuesto total</span>
                        </div>
                        <div style={{ height: 10, borderRadius: 5, background: C.canvas, overflow: "hidden", marginBottom: 14 }}>
                          <div
                            style={{
                              height: "100%",
                              width: `${Math.min(avancePct, 100)}%`,
                              background: avancePct >= 100 ? C.green : C.amber,
                              borderRadius: 5,
                            }}
                          />
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: C.ink, marginBottom: 8 }}>Avance por rubro</div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14, maxHeight: 260, overflowY: "auto", paddingRight: 4 }}>
                          {itemsConAvance.map((i) => (
                            <div key={i.key || `${i.codConcep}__${i.concepto}`}>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: C.slate, marginBottom: 3 }}>
                                <span>
                                  {i.concepto} <span style={{ color: C.slate, fontWeight: 400 }}>({i.codConcep})</span>
                                  {i.cuadrado && (
                                    <span title="Objetivo ajustado con IVA/Retención cuadrados" style={{ marginLeft: 6, fontSize: 10, color: C.green, fontWeight: 700 }}>
                                      ● Neto cuadrado
                                    </span>
                                  )}
                                </span>
                                <span style={{ fontWeight: 700, color: i.pct >= 100 ? C.green : C.ink }}>
                                  {fmtCOP(i.cubierto)} / {fmtCOP(i.objetivo)} · {Math.round(i.pct)}%
                                </span>
                              </div>
                              <div style={{ height: 7, borderRadius: 4, background: C.canvas, overflow: "hidden" }}>
                                <div
                                  style={{
                                    height: "100%",
                                    width: `${Math.min(i.pct, 100)}%`,
                                    background: i.pct >= 100 ? C.green : C.violet,
                                    borderRadius: 4,
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "10px 14px",
                            borderRadius: 10,
                            background: disponibleSinAsignar >= 0 ? C.greenBg : C.redBg,
                          }}
                        >
                          <span style={{ fontSize: 12, fontWeight: 700, color: disponibleSinAsignar >= 0 ? C.green : C.red }}>
                            Disponible sin asignar a rubro
                          </span>
                          <span style={{ fontSize: 15, fontWeight: 900, color: disponibleSinAsignar >= 0 ? C.green : C.red }}>
                            {fmtCOP(disponibleSinAsignar)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        </>
      )}
    </div>
  );
}

// (2026-09-27, a pedido de Fredy) Administración propia de Financiera --
// separada de la de Contabilidad. Por ahora solo vive acá la gestión de
// categorías de Proyección (antes estaba metida dentro de la pantalla de
// Proyección, en un panel "⚙️"); es el lugar natural para lo que se vaya
// necesitando administrar en Financiera más adelante.
function AdministracionFinancieraView({ compras, categoriasProyeccionLista, categoriasPorConceptoProyeccion, onAgregarCategoriaProyeccionLista, onEliminarCategoriaProyeccionLista, onGuardarCategoriaConceptoProyeccion, onImportarCategoriasProyeccion, isAdmin }) {
  const [nuevaCategoriaProyeccion, setNuevaCategoriaProyeccion] = useState("");
  const [mostrarImportarCategorias, setMostrarImportarCategorias] = useState(false);
  // Todos los códigos de concepto vistos alguna vez en Comparativo por
  // Concepto (no solo los de un presupuesto puntual), para poder
  // categorizarlos desde acá aunque todavía no estén en ningún presupuesto.
  const conceptosVistos = calcularBaseItemsPromedio(compras);
  async function agregarCategoriaProyeccion() {
    const label = nuevaCategoriaProyeccion.trim();
    if (!label) return;
    await onAgregarCategoriaProyeccionLista(label);
    setNuevaCategoriaProyeccion("");
  }
  return (
    <div>
      {mostrarImportarCategorias && (
        <ImportarCategoriasProyeccionModal
          onImportar={onImportarCategoriasProyeccion}
          onClose={() => setMostrarImportarCategorias(false)}
        />
      )}
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>Administración</h2>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: C.slate }}>
          Configuración propia de Financiera. Por ahora, las categorías que agrupan el presupuesto de Proyección.
        </p>
      </div>
      {!isAdmin ? (
        <div style={{ textAlign: "center", padding: 48, color: C.slate, fontSize: 14 }}>
          Solo un administrador puede editar esta sección.
        </div>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, background: C.white, width: 320 }}>
            <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 4 }}>🏷️ Categorías de Proyección</div>
            <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 10 }}>
              Propias de Proyección -- no son las mismas de Cuentas por Pagar.
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
              {categoriasProyeccionLista.map((c) => (
                <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 10px", background: C.canvas, borderRadius: 8 }}>
                  <span style={{ fontSize: 12, color: C.ink, fontWeight: 600 }}>{c.label}</span>
                  <button
                    onClick={() => onEliminarCategoriaProyeccionLista(c.id)}
                    title="Eliminar categoría"
                    style={{ background: "none", border: "none", cursor: "pointer", color: C.red, fontWeight: 700, fontSize: 12 }}
                  >
                    ✕
                  </button>
                </div>
              ))}
              {!categoriasProyeccionLista.length && (
                <div style={{ fontSize: 11.5, color: C.slate }}>Aún no hay categorías creadas.</div>
              )}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <div style={{ flex: 1 }}>
                <FInput value={nuevaCategoriaProyeccion} onChange={setNuevaCategoriaProyeccion} placeholder="Categoría nueva" />
              </div>
              <Btn small onClick={agregarCategoriaProyeccion} disabled={!nuevaCategoriaProyeccion.trim()}>+ Agregar</Btn>
            </div>
          </div>
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, background: C.white, flex: 1, minWidth: 320 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 4 }}>
              <div style={{ fontWeight: 800, fontSize: 13, color: C.ink }}>🔗 Categoría por concepto</div>
              <Btn small variant="secondary" onClick={() => setMostrarImportarCategorias(true)}>📥 Importar desde Excel</Btn>
            </div>
            <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 10 }}>
              Se asigna una sola vez por código y aplica a todos los meses, pasados y futuros, que usen ese concepto.
            </div>
            {!conceptosVistos.length ? (
              <div style={{ fontSize: 11.5, color: C.slate }}>
                Aún no hay conceptos -- importa Comparativo por Concepto primero.
              </div>
            ) : !categoriasProyeccionLista.length ? (
              <div style={{ fontSize: 11.5, color: C.slate }}>Crea primero al menos una categoría.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 380, overflowY: "auto", paddingRight: 4 }}>
                {conceptosVistos.map((b) => {
                  const actual = categoriaDeConceptoProyeccion(b.codConcep, categoriasPorConceptoProyeccion, categoriasProyeccionLista);
                  return (
                    <div key={b.codConcep} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "6px 10px", background: C.canvas, borderRadius: 8 }}>
                      <span style={{ fontSize: 12, color: C.ink, fontWeight: 600 }}>
                        {b.concepto} <span style={{ fontWeight: 400, color: C.slate, fontSize: 10.5 }}>({b.codConcep})</span>
                      </span>
                      <select
                        value={actual}
                        onChange={(e) => onGuardarCategoriaConceptoProyeccion(b.codConcep, e.target.value || null)}
                        style={{ padding: "5px 8px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 11.5, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit" }}
                      >
                        <option value="">Sin categoría</option>
                        {categoriasProyeccionLista.map((cat) => (
                          <option key={cat.id} value={cat.id}>{cat.label}</option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// (2026-11-24, a pedido de Fredy) Pantalla modernizada: flechas de mes,
// 4 resúmenes (incluye «Falta por abonar»), búsqueda + filtro por categoría +
// orden, cliente en fila compacta que se abre, editar monto, copiar del mes
// anterior y confirmación al quitar. La lógica de «abonado» no cambió.
const CATEGORIA_NO_CUENTA_PRESUPUESTO = "Anticipo Tela";
function sumarMesPresupuesto(mes, delta) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(a, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function nombreCategoriaCorto(cat) {
  return (cat || "").replace(/^Anticipo\s+/i, "");
}
function tonoAvance(pct, hayPresupuesto) {
  if (!hayPresupuesto) return { fg: C.slate, bg: C.canvas, texto: "Sin presupuesto" };
  if (pct >= 100) return { fg: C.green, bg: C.greenBg, texto: "cumplido" };
  if (pct >= 50) return { fg: C.amber, bg: C.amberBg, texto: "en curso" };
  return { fg: C.red, bg: C.redBg, texto: "atrasado" };
}
function PresupuestoClientesView({ movimientos, presupuestosCliente, clientesDiseno, onGuardar, onDelete, isAdmin }) {
  const [mes, setMes] = useState(() => today().slice(0, 7));
  const [modal, setModal] = useState(null); // { editId, cliente, categoria, monto }
  const [busqueda, setBusqueda] = useState("");
  const [filtroCat, setFiltroCat] = useState("Todas");
  const [orden, setOrden] = useState("pres");
  const [abiertos, setAbiertos] = useState({});
  const presupuestosMes = presupuestosCliente.filter((p) => p.mes === mes);
  // Un mismo cliente puede tener varias líneas de presupuesto el mismo mes,
  // una por categoría — así se sabe cuánto se espera de cada cliente Y de
  // cada categoría por separado.
  const lineaDe = (cliente, categoria) =>
    presupuestosMes.find((p) => p.cliente === cliente && p.categoria === categoria);
  function abonadoDe(cliente, categoria) {
    return movimientos
      .filter(
        (m) =>
          m.tipo === "ingreso" &&
          m.fecha?.slice(0, 7) === mes &&
          (m.cliente || m.proveedor) === cliente &&
          (!categoria || m.categoria === categoria)
      )
      .reduce((s, m) => s + m.valor, 0);
  }
  function abrirModal(cliente, categoria) {
    const p = cliente && categoria ? lineaDe(cliente, categoria) : null;
    setModal({
      editId: p ? p.id : null,
      cliente: cliente || "",
      categoria: categoria || "",
      monto: p ? String(p.monto) : "",
    });
  }
  const duplicado =
    modal && !modal.editId && modal.cliente && modal.categoria && !!lineaDe(modal.cliente, modal.categoria);
  function guardarModal() {
    if (!modal || !modal.cliente || !modal.categoria) return;
    const monto = parseFloat(modal.monto) || 0;
    if (monto <= 0 || duplicado) return;
    if (modal.editId) {
      const previo = presupuestosMes.find((p) => p.id === modal.editId);
      if (!previo) return;
      onGuardar({ ...previo, monto, editadoEn: new Date().toISOString() });
    } else {
      onGuardar({
        id: uid(),
        mes,
        cliente: modal.cliente,
        categoria: modal.categoria,
        monto,
        creadoEn: new Date().toISOString(),
      });
      setAbiertos((a) => ({ ...a, [modal.cliente]: true }));
    }
    setModal(null);
  }
  function quitar(p) {
    if (!window.confirm(`¿Quitar el presupuesto de ${nombreCategoriaCorto(p.categoria)} de ${p.cliente} en ${fmtMesLargo(mes)}?`)) return;
    onDelete(p.id);
  }
  const mesAnterior = sumarMesPresupuesto(mes, -1);
  const porCopiar = presupuestosCliente.filter(
    (p) => p.mes === mesAnterior && !lineaDe(p.cliente, p.categoria)
  );
  function copiarDelMesAnterior() {
    if (!porCopiar.length) return;
    if (
      !window.confirm(
        `Se copiarán ${porCopiar.length} presupuesto(s) de ${fmtMesLargo(mesAnterior)} a ${fmtMesLargo(mes)}. Los que ya existen no se tocan. ¿Continuar?`
      )
    )
      return;
    porCopiar.forEach((p) =>
      onGuardar({
        id: uid(),
        mes,
        cliente: p.cliente,
        categoria: p.categoria,
        monto: p.monto,
        creadoEn: new Date().toISOString(),
        copiadoDe: p.id,
      })
    );
  }
  // Una línea por cliente, con sus categorías.
  const filas = Array.from(new Set(presupuestosMes.map((p) => p.cliente))).map((cliente) => {
    const ramas = CATS_INGRESO.map((cat) => {
      const p = lineaDe(cliente, cat);
      const monto = p ? p.monto : 0;
      const abonado = abonadoDe(cliente, cat);
      const pct = monto > 0 ? (abonado / monto) * 100 : 0;
      return { cat, p, monto, abonado, pct, cuenta: cat !== CATEGORIA_NO_CUENTA_PRESUPUESTO };
    });
    // Con «Todas» no entra Anticipo Tela; si se filtra por Tela, se ve normal.
    const visibles = ramas.filter((r) => (filtroCat === "Todas" ? r.cuenta : filtroCat === r.cat));
    const pres = visibles.reduce((s, r) => s + r.monto, 0);
    const abon = visibles.reduce((s, r) => s + r.abonado, 0);
    return { cliente, ramas, pres, abon, pct: pres > 0 ? (abon / pres) * 100 : 0 };
  });
  const q = busqueda.trim().toLowerCase();
  const filasVisibles = filas
    .filter((f) => !q || f.cliente.toLowerCase().includes(q))
    .filter((f) => filtroCat === "Todas" || f.ramas.some((r) => r.cat === filtroCat && r.p))
    .sort((a, b) => {
      if (orden === "az") return a.cliente.localeCompare(b.cliente);
      if (orden === "avance") {
        const ra = a.pres > 0 ? a.pct : 9999;
        const rb = b.pres > 0 ? b.pct : 9999;
        return ra - rb;
      }
      return b.pres - a.pres;
    });
  const totalPres = filasVisibles.reduce((s, f) => s + f.pres, 0);
  const totalAbon = filasVisibles.reduce((s, f) => s + f.abon, 0);
  const faltaAbonar = Math.max(totalPres - totalAbon, 0);
  const pctMes = totalPres > 0 ? (totalAbon / totalPres) * 100 : 0;
  const tonoMes = tonoAvance(pctMes, totalPres > 0);
  const todosAbiertos = filasVisibles.length > 0 && filasVisibles.every((f) => abiertos[f.cliente]);
  const btnFlecha = {
    background: C.white,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: "7px 12px",
    cursor: "pointer",
    fontWeight: 700,
    color: C.ink,
    fontFamily: "inherit",
  };
  const kpi = (label, valor, extra) => (
    <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 16px" }}>
      <div style={{ fontSize: 11, color: C.slate, fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 900, color: C.ink, marginTop: 2 }}>{valor}</div>
      {extra}
    </div>
  );
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>Presupuesto Clientes</h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: C.slate }}>
            Cuánto se espera abonar este mes y cuánto ya abonó cada cliente
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button style={btnFlecha} aria-label="Mes anterior" onClick={() => setMes(sumarMesPresupuesto(mes, -1))}>
            ◀
          </button>
          <span style={{ fontWeight: 800, fontSize: 16, color: C.ink, minWidth: 150, textAlign: "center" }}>
            {fmtMesLargo(mes).replace(/^./, (c) => c.toUpperCase())}
          </span>
          <button style={btnFlecha} aria-label="Mes siguiente" onClick={() => setMes(sumarMesPresupuesto(mes, 1))}>
            ▶
          </button>
          <button style={btnFlecha} onClick={() => setMes(today().slice(0, 7))}>
            Hoy
          </button>
        </div>
      </div>
      {isAdmin && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
          <Btn variant="secondary" onClick={copiarDelMesAnterior} disabled={!porCopiar.length}>
            Copiar del mes anterior{porCopiar.length ? ` (${porCopiar.length})` : ""}
          </Btn>
          <Btn variant="danger" onClick={() => abrirModal("", "")}>
            + Asignar presupuesto
          </Btn>
        </div>
      )}
      {modal && (
        <Modal
          title={modal.editId ? "Editar presupuesto" : "Asignar presupuesto"}
          onClose={() => setModal(null)}
          width={440}
        >
          <Field label="Cliente">
            {modal.editId ? (
              <div style={{ fontWeight: 700, color: C.ink, fontSize: 14 }}>{modal.cliente}</div>
            ) : (
              <FSel
                value={modal.cliente}
                onChange={(v) => setModal({ ...modal, cliente: v })}
                options={(clientesDiseno || []).map((c) => c.nombre)}
              />
            )}
          </Field>
          <Field label="Categoría">
            {modal.editId ? (
              <div style={{ fontWeight: 700, color: C.ink, fontSize: 14 }}>{modal.categoria}</div>
            ) : (
              <FSel value={modal.categoria} onChange={(v) => setModal({ ...modal, categoria: v })} options={CATS_INGRESO} />
            )}
          </Field>
          <Field label={`Monto esperado en ${fmtMesLargo(mes)}`}>
            <FInput
              type="number"
              value={modal.monto}
              onChange={(v) => setModal({ ...modal, monto: v })}
              placeholder="Ej: 20000000"
            />
          </Field>
          {duplicado && (
            <div style={{ padding: "8px 12px", background: C.redBg, borderRadius: 8, fontSize: 12, color: C.red, fontWeight: 600, marginBottom: 14 }}>
              Ya existe un presupuesto para este cliente en esta categoría este mes. Edítalo desde su fila.
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <Btn variant="secondary" onClick={() => setModal(null)}>
              Cancelar
            </Btn>
            <Btn
              variant="danger"
              onClick={guardarModal}
              disabled={!modal.cliente || !modal.categoria || !(parseFloat(modal.monto) > 0) || duplicado}
            >
              Guardar
            </Btn>
          </div>
        </Modal>
      )}
      {!presupuestosMes.length ? (
        <div style={{ textAlign: "center", padding: 48, color: C.slate, fontSize: 14 }}>
          Aún no le has puesto presupuesto a ningún cliente en {fmtMesLargo(mes)}.
          {isAdmin && porCopiar.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <Btn variant="secondary" onClick={copiarDelMesAnterior}>
                Copiar los {porCopiar.length} de {fmtMesLargo(mesAnterior)}
              </Btn>
            </div>
          )}
        </div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10, marginBottom: 16 }}>
            {kpi("Presupuestado", fmtCOP(totalPres))}
            {kpi("Abonado", fmtCOP(totalAbon))}
            {kpi("Falta por abonar", fmtCOP(faltaAbonar))}
            {kpi(
              "Avance del mes",
              `${Math.round(pctMes)}%`,
              <div style={{ height: 7, borderRadius: 20, background: C.border, overflow: "hidden", marginTop: 6 }}>
                <div style={{ height: "100%", width: `${Math.min(pctMes, 100)}%`, background: tonoMes.fg, borderRadius: 20 }} />
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar cliente"
              style={{ width: 200, padding: "8px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit" }}
            />
            {["Todas", ...CATS_INGRESO].map((k) => (
              <button
                key={k}
                onClick={() => setFiltroCat(k)}
                style={{
                  border: `1px solid ${filtroCat === k ? C.blue : C.border}`,
                  background: filtroCat === k ? C.blueBg : C.white,
                  color: filtroCat === k ? C.blue : C.slate,
                  borderRadius: 20,
                  padding: "4px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                {k === "Todas" ? k : nombreCategoriaCorto(k)}
              </button>
            ))}
            <span style={{ flex: 1 }} />
            <select
              value={orden}
              onChange={(e) => setOrden(e.target.value)}
              style={{ padding: "8px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.ink, background: C.white, fontFamily: "inherit" }}
            >
              <option value="pres">Mayor presupuesto</option>
              <option value="avance">Menor avance primero</option>
              <option value="az">A–Z</option>
            </select>
            <Btn
              variant="secondary"
              small
              onClick={() => {
                const nuevo = {};
                filasVisibles.forEach((f) => (nuevo[f.cliente] = !todosAbiertos));
                setAbiertos(nuevo);
              }}
            >
              {todosAbiertos ? "Contraer todos" : "Expandir todos"}
            </Btn>
          </div>
          {!filasVisibles.length && (
            <div style={{ textAlign: "center", padding: 32, color: C.slate, fontSize: 13 }}>
              Ningún cliente coincide con la búsqueda o el filtro.
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filasVisibles.map((f) => {
              const tono = tonoAvance(f.pct, f.pres > 0);
              const abierto = !!abiertos[f.cliente];
              const abonoAparte = f.ramas.find((r) => !r.cuenta);
              return (
                <div key={f.cliente} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
                  <div
                    onClick={() => setAbiertos((a) => ({ ...a, [f.cliente]: !a[f.cliente] }))}
                    style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", cursor: "pointer" }}
                  >
                    <Avatar name={f.cliente} size={34} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 14, color: C.ink }}>{f.cliente}</div>
                      <div style={{ fontSize: 12, color: C.slate }}>
                        {fmtCOP(f.abon)} de {fmtCOP(f.pres)}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 3 }} aria-hidden="true">
                      {f.ramas
                        .filter((r) => r.cuenta)
                        .map((r) => (
                          <span
                            key={r.cat}
                            title={nombreCategoriaCorto(r.cat)}
                            style={{
                              width: 22,
                              height: 5,
                              borderRadius: 3,
                              background: r.p ? tonoAvance(r.pct, true).fg : C.border,
                            }}
                          />
                        ))}
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 800, color: tono.fg, background: tono.bg, padding: "3px 10px", borderRadius: 20, whiteSpace: "nowrap" }}>
                      {f.pres > 0 ? `${Math.round(f.pct)}% · ${tono.texto}` : tono.texto}
                    </span>
                    <span style={{ color: C.slate, width: 12 }}>{abierto ? "▾" : "▸"}</span>
                  </div>
                  {abierto && (
                    <div style={{ borderTop: `1px solid ${C.border}`, padding: "8px 16px 12px" }}>
                      {f.ramas
                        .filter((r) => (filtroCat === "Todas" ? r.cuenta : filtroCat === r.cat))
                        .map((r) => {
                          if (!r.p) {
                            return (
                              <div key={r.cat} style={{ display: "grid", gridTemplateColumns: "140px 1fr 70px", gap: 12, alignItems: "center", padding: "6px 0", opacity: 0.75 }}>
                                <span style={{ fontSize: 13, fontWeight: 700, color: C.ink }}>{nombreCategoriaCorto(r.cat)}</span>
                                <span style={{ fontSize: 12, color: C.slate, fontStyle: "italic" }}>Sin presupuesto</span>
                                <span style={{ textAlign: "right" }}>
                                  {isAdmin && (
                                    <button title="Asignar presupuesto" onClick={() => abrirModal(f.cliente, r.cat)} style={{ background: "none", border: "none", cursor: "pointer", color: C.blue, fontWeight: 800, fontSize: 16 }}>
                                      ＋
                                    </button>
                                  )}
                                </span>
                              </div>
                            );
                          }
                          const t = tonoAvance(r.pct, true);
                          return (
                            <div key={r.cat} style={{ display: "grid", gridTemplateColumns: "140px 1fr 230px 70px", gap: 12, alignItems: "center", padding: "6px 0" }}>
                              <span style={{ fontSize: 13, fontWeight: 700, color: C.ink }}>{nombreCategoriaCorto(r.cat)}</span>
                              <div style={{ height: 7, borderRadius: 20, background: C.border, overflow: "hidden" }}>
                                <div style={{ height: "100%", width: `${Math.min(r.pct, 100)}%`, background: t.fg, borderRadius: 20, transition: "width 0.3s ease" }} />
                              </div>
                              <span style={{ fontSize: 12, fontWeight: 700, color: t.fg }}>
                                {fmtCOP(r.abonado)} / {fmtCOP(r.monto)} · {Math.round(r.pct)}%
                              </span>
                              <span style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                {isAdmin && (
                                  <>
                                    <button title="Editar monto" onClick={() => abrirModal(f.cliente, r.cat)} style={{ background: "none", border: "none", cursor: "pointer", color: C.slate, fontSize: 14 }}>
                                      ✎
                                    </button>
                                    <button title="Quitar presupuesto" onClick={() => quitar(r.p)} style={{ background: "none", border: "none", cursor: "pointer", color: C.red, fontSize: 13, fontWeight: 700 }}>
                                      ✕
                                    </button>
                                  </>
                                )}
                              </span>
                            </div>
                          );
                        })}
                      {filtroCat === "Todas" && abonoAparte && (abonoAparte.abonado > 0 || abonoAparte.p) && (
                        <div style={{ fontSize: 12, color: C.slate, borderTop: `1px dashed ${C.border}`, marginTop: 6, paddingTop: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span>
                            Anticipo Tela: {fmtCOP(abonoAparte.abonado)} abonado
                            {abonoAparte.p ? ` de ${fmtCOP(abonoAparte.monto)}` : ""} · va aparte, no cuenta en el total
                          </span>
                          {isAdmin && abonoAparte.p && (
                            <>
                              <button title="Editar monto" onClick={() => abrirModal(f.cliente, abonoAparte.cat)} style={{ background: "none", border: "none", cursor: "pointer", color: C.slate, fontSize: 14 }}>
                                ✎
                              </button>
                              <button title="Quitar presupuesto" onClick={() => quitar(abonoAparte.p)} style={{ background: "none", border: "none", cursor: "pointer", color: C.red, fontSize: 13, fontWeight: 700 }}>
                                ✕
                              </button>
                            </>
                          )}
                          {isAdmin && !abonoAparte.p && (
                            <button title="Asignar presupuesto" onClick={() => abrirModal(f.cliente, abonoAparte.cat)} style={{ background: "none", border: "none", cursor: "pointer", color: C.blue, fontWeight: 800, fontSize: 14 }}>
                              ＋
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function SaldoNetoChart({ filas }) {
  const W = 900, H = 300, padL = 90, padR = 24, padT = 20, padB = 40;
  const chartW = W - padL - padR, chartH = H - padT - padB;
  const n = filas.length;
  const vals = filas.map((f) => f.saldoAcumulado);
  const maxV = Math.max(0, ...vals, 1);
  const minV = Math.min(0, ...vals);
  const rango = maxV - minV || 1;
  const xAt = (i) => padL + (n > 1 ? (i * chartW) / (n - 1) : 0);
  const yAt = (v) => padT + chartH - ((v - minV) / rango) * chartH;
  const yZero = yAt(0);
  const puntos = filas.map((f, i) => ({ x: xAt(i), y: yAt(f.saldoAcumulado), ...f }));
  const linePath = puntos.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
  const areaPath = `${linePath} L ${puntos[puntos.length - 1].x},${yZero} L ${puntos[0].x},${yZero} Z`;
  const gridFracs = [0, 0.25, 0.5, 0.75, 1];
  const idxDeficit = filas.findIndex((f) => f.saldoAcumulado < 0);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
      <defs>
        <linearGradient id="pgAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={C.violet} stopOpacity="0.3" />
          <stop offset="100%" stopColor={C.violet} stopOpacity="0.03" />
        </linearGradient>
      </defs>
      {gridFracs.map((fr) => {
        const v = minV + fr * rango;
        const y = padT + chartH - fr * chartH;
        return (
          <g key={fr}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke={C.border} strokeWidth="1" />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill={C.slate}>
              {fmtCOP(v)}
            </text>
          </g>
        );
      })}
      <line x1={padL} y1={yZero} x2={W - padR} y2={yZero} stroke={C.ink} strokeWidth="1.2" strokeDasharray="3 3" />
      {idxDeficit >= 0 && (
        <g>
          <line
            x1={puntos[idxDeficit].x}
            y1={padT}
            x2={puntos[idxDeficit].x}
            y2={padT + chartH}
            stroke={C.red}
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          <text x={puntos[idxDeficit].x} y={padT - 6} textAnchor="middle" fontSize="10" fontWeight="700" fill={C.red}>
            Déficit desde: {fmtMesCorto(filas[idxDeficit].mes)}
          </text>
        </g>
      )}
      <path d={areaPath} fill="url(#pgAreaGrad)" stroke="none" />
      <path d={linePath} fill="none" stroke={C.violet} strokeWidth="2.5" />
      {puntos.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={i === 0 || i === n - 1 ? 3.5 : 2.5} fill={p.saldoAcumulado < 0 ? C.red : C.green}>
          <title>
            {fmtMesLargo(p.mes)} — Saldo acumulado: {fmtCOP(p.saldoAcumulado)} (neto del mes: {fmtCOP(p.saldoNeto)})
          </title>
        </circle>
      ))}
      {puntos.map((p, i) =>
        i === 0 || i === n - 1 || i % 3 === 0 ? (
          <text key={i} x={p.x} y={H - padB + 18} textAnchor="middle" fontSize="10" fill={C.slate} style={{ textTransform: "capitalize" }}>
            {fmtMesCorto(p.mes)}
          </text>
        ) : null
      )}
    </svg>
  );
}
// ─── PROGRAMACIÓN DE PAGOS ──────────────────────────────────────────────────
// Cruza, mes a mes, lo que se espera que entre de clientes (Presupuesto
// Clientes) contra lo que ya está comprometido salir: el presupuesto por
// rubro de Proyección más los pagos a proveedores programados en Cuentas por
// Pagar. El saldo neto de cada mes se arrastra (acumulado) para detectar con
// anticipación en qué mes la caja quedaría en déficit si no se ajusta el
// calendario de pagos.
function ProgramacionPagosView({ presupuestosCliente, presupuestos, calendarioCxp }) {
  const meses = proximosMeses(24);
  let acumulado = 0;
  const filas = meses.map((m) => {
    const ingresosEsperados = (presupuestosCliente || []).filter((p) => p.mes === m).reduce((s, p) => s + (p.monto || 0), 0);
    const egresosComprometidos = (presupuestos || []).filter((p) => p.mes === m).reduce((s, p) => s + (p.totalProyectado || 0), 0);
    const pagosCxp = (calendarioCxp || []).filter((c) => c.mes === m).reduce((s, c) => s + (c.monto || 0), 0);
    const saldoNeto = ingresosEsperados - egresosComprometidos - pagosCxp;
    acumulado += saldoNeto;
    return { mes: m, ingresosEsperados, egresosComprometidos, pagosCxp, saldoNeto, saldoAcumulado: acumulado };
  });
  const totalIngresos = filas.reduce((s, f) => s + f.ingresosEsperados, 0);
  const totalEgresos = filas.reduce((s, f) => s + f.egresosComprometidos, 0);
  const totalPagosCxp = filas.reduce((s, f) => s + f.pagosCxp, 0);
  const saldoFinal = filas.length ? filas[filas.length - 1].saldoAcumulado : 0;
  const primerDeficit = filas.find((f) => f.saldoAcumulado < 0);
  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>Programación de Pagos</h2>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: C.slate }}>
          Cruza mes a mes lo que esperas que te ingresen los clientes (Presupuesto Clientes) contra lo comprometido en Proyección y en el calendario de Cuentas por Pagar.
        </p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14, marginBottom: 20 }}>
        <KPI icon="🤝" label="Ingresos esperados (24m)" value={fmtCOP(totalIngresos)} color={C.green} bg={C.greenBg} />
        <KPI icon="🎯" label="Egresos comprometidos (24m)" value={fmtCOP(totalEgresos)} color={C.blue} bg={C.blueBg} />
        <KPI icon="🧾" label="Pagos CxP programados (24m)" value={fmtCOP(totalPagosCxp)} color={C.amber} bg={C.amberBg} />
        <KPI
          icon={saldoFinal >= 0 ? "✓" : "⚠"}
          label="Saldo neto acumulado (mes 24)"
          value={fmtCOP(saldoFinal)}
          color={saldoFinal >= 0 ? C.green : C.red}
          bg={saldoFinal >= 0 ? C.greenBg : C.redBg}
          sub={primerDeficit ? `Déficit desde ${fmtMesCorto(primerDeficit.mes)}` : "Sin déficit proyectado"}
        />
      </div>
      <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, padding: 20, marginBottom: 24 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 4 }}>Saldo neto acumulado proyectado</div>
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 16 }}>
          Ingresos esperados de clientes menos egresos comprometidos (Proyección) menos pagos a proveedores programados (Cuentas por Pagar), acumulado mes a mes.
        </div>
        <SaldoNetoChart filas={filas} />
      </div>
      <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ background: C.ink }}>
              {["Mes", "Ingresos esperados", "Egresos comprometidos", "Pagos CxP", "Saldo neto mes", "Saldo acumulado"].map((h) => (
                <th key={h} style={{ padding: "9px 12px", color: C.seam, textAlign: h === "Mes" ? "left" : "right", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((f, i) => (
              <tr key={f.mes} style={{ background: f.saldoAcumulado < 0 ? C.redBg : i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                <td style={{ padding: "8px 12px", fontWeight: 600, color: C.ink, textTransform: "capitalize" }}>{fmtMesLargo(f.mes)}</td>
                <td style={{ padding: "8px 12px", textAlign: "right", color: C.green }}>{fmtCOP(f.ingresosEsperados)}</td>
                <td style={{ padding: "8px 12px", textAlign: "right", color: C.blue }}>{fmtCOP(f.egresosComprometidos)}</td>
                <td style={{ padding: "8px 12px", textAlign: "right", color: C.amber }}>{fmtCOP(f.pagosCxp)}</td>
                <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, color: f.saldoNeto < 0 ? C.red : C.ink }}>{fmtCOP(f.saldoNeto)}</td>
                <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 800, color: f.saldoAcumulado < 0 ? C.red : C.green }}>{fmtCOP(f.saldoAcumulado)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── ESTRATEGIA DE PAGO ─────────────────────────────────────────────────────
// (2026-09-27, a pedido de Fredy) Ordena TODAS las cuentas por pagar por
// antigüedad (91+ días primero, igual que "Ordenar por" en Cuentas por
// Pagar, pero acá se aplica a todos los proveedores a la vez, no a uno por
// uno) y reparte el disponible proyectado de caja (mismo cruce Ingresos
// esperados de clientes − Egresos comprometidos de Proyección que usa
// Programación de Pagos) mes a mes, empezando siempre por lo más vencido.
// Es una SUGERENCIA de lectura — no toca el calendario de Cuentas por Pagar
// hasta que se pulse "Aplicar esta sugerencia", que reemplaza el calendario
// de cada proveedor incluido en el plan (mismo guardarCalendarioProveedor
// que se usa más abajo en aplicarPlanEstrategia, uno por uno).
// (2026-11-09, a pedido de Fredy) Estrategia de Pago y Vencimientos ya no usan el presupuesto viejo de compras de Proyección: toman lo que sale y lo que
// queda libre de la Proyección de Deuda (nómina, seguridad social, provisiones, gastos, compras de materiales y cuotas), con los mismos ajustes que
// se dejaron en esa pantalla. Este aviso dice con qué supuestos se calculó y si falta algún dato.
function AvisoProyeccion({ proy, texto }) {
  const alertas = [
    proy.error ? `No pude leer los datos de la Proyección de Deuda: ${proy.error}` : null,
    !proy.listo && !proy.error ? "Calculando con la Proyección de Deuda…" : null,
    proy.listo && proy.sinIngresos ? "Todavía no hay abonos de clientes guardados: el ingreso sale en $0. Entra a Financiera → Ingresos y pulsa «Traer desde TNS y Busint»." : null,
    proy.listo && proy.sinNomina ? "No hay nómina confirmada del mes anterior: lo que sale se vería menor de lo real. Confirma las quincenas en Pago de Nómina." : null,
  ].filter(Boolean);
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 12, color: C.slate, lineHeight: 1.5, background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 12px" }}>
        {texto} Calculado con la <b>Proyección de Deuda</b> ({proy.resumen}). Para cambiar esos supuestos, ajústalos en Financiera → Proyección de Deuda.
      </div>
      {alertas.map((a) => <div key={a} style={{ marginTop: 6, background: C.amberBg, color: C.amber, borderRadius: 10, padding: "8px 12px", fontSize: 12.5 }}>{a}</div>)}
    </div>
  );
}
function EstrategiaPagoView({ db, cortes, manuales, calendario, nombresProveedor, onAplicarPlan, isAdmin }) {
  const proy = useProyeccionMensual(db);
  const [aplicando, setAplicando] = useState(false);
  const [aplicado, setAplicado] = useState(false);

  // Mismo patrón que CuentasPorPagarView: si Busint no tiene el proveedor en
  // su catálogo, sale como "Proveedor <código>" — se muestra el nombre
  // manual si existe, pero `nombre` (el crudo) se deja intacto porque es la
  // llave que usa el calendario de pago.
  function conNombreMostrado(p) {
    const m = /^Proveedor (\d+)$/.exec(p.nombre || "");
    const codigoSinNombre = m ? m[1] : null;
    const nombreMostrado = (codigoSinNombre && nombresProveedor?.[codigoSinNombre]) || p.nombre;
    return { ...p, codigoSinNombre, nombreMostrado };
  }

  const cortesOrdenados = [...cortes].sort((a, b) => b.fechaCorte.localeCompare(a.fechaCorte));
  const corteActivo = cortesOrdenados[0];
  const filasCorte = (corteActivo?.proveedores || []).map((p) => conNombreMostrado({ ...p, origen: "corte" }));
  const filasManual = manuales.map((p) => conNombreMostrado({ ...p, origen: "manual" }));
  const filas = [...filasCorte, ...filasManual].filter((f) => f.total > 0);

  // Urgencia: la franja de vencimiento más vieja que tenga saldo manda el
  // orden (tier); dentro del mismo tier, primero el que más debe en esa
  // franja.
  function urgencia(f) {
    if (f.dias91mas > 0) return [4, f.dias91mas];
    if (f.dias61a90 > 0) return [3, f.dias61a90];
    if (f.dias31a60 > 0) return [2, f.dias31a60];
    if (f.dias0a30 > 0) return [1, f.dias0a30];
    return [0, f.total];
  }
  const ETIQUETAS_TIER = ["Al día / por vencer", "0-30 días", "31-60 días", "61-90 días", "91+ días (más urgente)"];
  const COLORES_TIER = [C.slate, C.amber, C.amber, C.red, C.red];

  const filasOrdenadas = [...filas].sort((a, b) => {
    const [ta, ma] = urgencia(a);
    const [tb, mb] = urgencia(b);
    if (tb !== ta) return tb - ta;
    return mb - ma;
  });

  // Disponible proyectado por mes (2026-11-09): lo que la Proyección de Deuda deja libre para proveedores (ingreso − nómina, gastos, compras de
  // materiales y cuotas − colchón). Es el mismo cupo de esa pantalla, así hay un solo número. No resta lo que ya esté en el calendario de Cuentas
  // por Pagar -- esta vista replantea desde cero cuánto hay para prometer, no lo que ya se prometió antes.
  const meses = proximosMeses(24);
  const disponibleMes = {};
  meses.forEach((m) => {
    disponibleMes[m] = proy.listo ? Math.max((proy.meses[m] && proy.meses[m].paraProveedores) || 0, 0) : 0;
  });

  // Reparto: recorre los proveedores en orden de urgencia y les va asignando
  // meses (del más próximo al más lejano) hasta cubrir su deuda, consumiendo
  // el mismo cupo mensual compartido entre todos -- así un 91+ siempre come
  // primero del disponible que uno recién vencido.
  const disponibleRestante = { ...disponibleMes };
  const planPorProveedor = {};
  filasOrdenadas.forEach((f) => {
    let pendiente = f.total;
    const entradas = [];
    for (const m of meses) {
      if (pendiente <= 0) break;
      const disp = disponibleRestante[m] || 0;
      if (disp <= 0) continue;
      const monto = Math.min(disp, pendiente);
      entradas.push({ mes: m, monto });
      disponibleRestante[m] -= monto;
      pendiente -= monto;
    }
    if (entradas.length) planPorProveedor[f.nombre] = entradas;
  });

  const totalDeuda = filas.reduce((s, f) => s + f.total, 0);
  const totalPlanificado = Object.values(planPorProveedor).reduce((s, es) => s + es.reduce((s2, e) => s2 + e.monto, 0), 0);
  const totalSinCubrir = totalDeuda - totalPlanificado;

  async function aplicar() {
    setAplicando(true);
    try {
      await onAplicarPlan(planPorProveedor);
      setAplicado(true);
    } finally {
      setAplicando(false);
    }
  }

  return (
    <div>
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>Estrategia de Pago</h2>
        <p style={{ margin: "6px 0 0", fontSize: 13, color: C.slate, maxWidth: 780 }}>
          Ordena todas las cuentas por pagar del corte más reciente por antigüedad (91+ días primero) y reparte el disponible proyectado de caja mes a mes, empezando siempre por lo más vencido. Es una sugerencia de lectura — no cambia nada hasta que se aplique.
        </p>
      </div>
      <AvisoProyeccion proy={proy} texto="El cupo de cada mes es lo que queda libre para pagar proveedores después de nómina, gastos, compras de materiales, cuotas y colchón." />
      {db ? <QuePagarPrimero db={db} items={filasOrdenadas.map((f) => { const tier = urgencia(f)[0]; return { nombre: f.nombreMostrado || f.nombre, total: f.total, tier, etiqueta: ETIQUETAS_TIER[tier] }; })} /> : null}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 22 }}>
        <KPI icon="📌" label="Deuda total (corte más reciente + manuales)" value={fmtCOP(totalDeuda)} color={C.violet} bg={C.violetBg} />
        <KPI icon="✅" label="Cubierto por el plan (próx. 24 meses)" value={fmtCOP(totalPlanificado)} color={C.green} bg={C.greenBg} />
        <KPI icon="⚠️" label="Sin cupo todavía" value={fmtCOP(totalSinCubrir)} color={totalSinCubrir > 0 ? C.red : C.green} bg={totalSinCubrir > 0 ? C.redBg : C.greenBg} />
      </div>
      {!filas.length ? (
        <div style={{ textAlign: "center", padding: "60px 20px", color: C.slate, fontSize: 13 }}>
          No hay cuentas por pagar registradas todavía. Importa un corte o agrega proveedores manuales desde Contabilidad → Cuentas por Pagar.
        </div>
      ) : (
        <>
          <div style={{ overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: 10 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.canvas }}>
                  <th style={{ textAlign: "left", padding: "9px 12px", color: C.slate, fontWeight: 700 }}>Proveedor</th>
                  <th style={{ textAlign: "left", padding: "9px 12px", color: C.slate, fontWeight: 700 }}>Urgencia</th>
                  <th style={{ textAlign: "right", padding: "9px 12px", color: C.slate, fontWeight: 700 }}>Deuda total</th>
                  <th style={{ textAlign: "left", padding: "9px 12px", color: C.slate, fontWeight: 700 }}>Mes(es) sugerido(s)</th>
                </tr>
              </thead>
              <tbody>
                {filasOrdenadas.map((f) => {
                  const [tier] = urgencia(f);
                  const entradas = planPorProveedor[f.nombre] || [];
                  return (
                    <tr key={f.nombre} style={{ borderBottom: `1px solid ${C.border}` }}>
                      <td style={{ padding: "9px 12px", fontWeight: 700, color: C.ink }}>{f.nombreMostrado}</td>
                      <td style={{ padding: "9px 12px", color: COLORES_TIER[tier], fontWeight: 700 }}>{ETIQUETAS_TIER[tier]}</td>
                      <td style={{ padding: "9px 12px", textAlign: "right", fontWeight: 700, color: C.ink }}>{fmtCOP(f.total)}</td>
                      <td style={{ padding: "9px 12px", color: C.slate }}>
                        {entradas.length
                          ? entradas.map((e) => `${fmtMesCorto(e.mes)}: ${fmtCOP(e.monto)}`).join(" · ")
                          : "Sin cupo disponible en los próximos 24 meses"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {isAdmin && (
            <div style={{ marginTop: 20, display: "flex", justifyContent: "flex-end", gap: 10, alignItems: "center" }}>
              {aplicado && <span style={{ fontSize: 12, color: C.green, fontWeight: 700 }}>✓ Plan aplicado al calendario de Cuentas por Pagar</span>}
              <Btn onClick={aplicar} disabled={aplicando || !proy.listo || !Object.keys(planPorProveedor).length}>
                {aplicando ? "Aplicando..." : "✅ Aplicar esta sugerencia"}
              </Btn>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── VENCIMIENTOS ───────────────────────────────────────────────────────────
// (2026-09-28, a pedido de Fredy) Semana a semana, cuánto vence en Cuentas
// por Pagar -- usando la fecha real de vencimiento que ya trae Busint
// (`vencimientosPorSemana` de cada proveedor, ver getCuentasPorPagarBusintGen
// en functions/index.js) más los proveedores manuales que tengan puesta su
// propia fecha de vencimiento -- cruzado contra el mismo disponible
// proyectado de caja que ya calcula Programación de Pagos (ingresos
// esperados de clientes menos egresos comprometidos de Proyección), pero
// repartido en partes iguales entre las semanas de cada mes, ya que esos dos
// presupuestos son mensuales, no semanales -- es un estimado, no una cifra
// exacta por semana.
const SEMANAS_VENCIMIENTOS = 12;
function lunesDeSemanaISO(fecha) {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  const dia = d.getDay(); // 0 = domingo, 1 = lunes, ...
  const diff = dia === 0 ? -6 : 1 - dia;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}
function proximasSemanas(n) {
  const inicio = lunesDeSemanaISO(new Date());
  const [y, m, d] = inicio.split("-").map(Number);
  const base = new Date(y, m - 1, d);
  const out = [];
  for (let i = 0; i < n; i++) {
    const dt = new Date(base);
    dt.setDate(dt.getDate() + i * 7);
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}
function fmtSemanaCorta(semanaISO) {
  if (!semanaISO) return "";
  const inicio = new Date(semanaISO + "T00:00:00");
  const fin = new Date(inicio);
  fin.setDate(fin.getDate() + 6);
  const opts = { day: "numeric", month: "short" };
  return `${inicio.toLocaleDateString("es-CO", opts)} - ${fin.toLocaleDateString("es-CO", opts)}`;
}
function VencimientosChart({ filas }) {
  const W = 900, H = 300, padL = 90, padR = 24, padT = 20, padB = 40;
  const chartW = W - padL - padR, chartH = H - padT - padB;
  const n = filas.length;
  const vals = filas.map((f) => f.saldoAcumulado);
  const maxV = Math.max(0, ...vals, 1);
  const minV = Math.min(0, ...vals);
  const rango = maxV - minV || 1;
  const xAt = (i) => padL + (n > 1 ? (i * chartW) / (n - 1) : 0);
  const yAt = (v) => padT + chartH - ((v - minV) / rango) * chartH;
  const yZero = yAt(0);
  const puntos = filas.map((f, i) => ({ x: xAt(i), y: yAt(f.saldoAcumulado), ...f }));
  const linePath = puntos.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
  const areaPath = `${linePath} L ${puntos[puntos.length - 1].x},${yZero} L ${puntos[0].x},${yZero} Z`;
  const gridFracs = [0, 0.25, 0.5, 0.75, 1];
  const idxDeficit = filas.findIndex((f) => f.saldoAcumulado < 0);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
      <defs>
        <linearGradient id="vczAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={C.amber} stopOpacity="0.3" />
          <stop offset="100%" stopColor={C.amber} stopOpacity="0.03" />
        </linearGradient>
      </defs>
      {gridFracs.map((fr) => {
        const v = minV + fr * rango;
        const y = padT + chartH - fr * chartH;
        return (
          <g key={fr}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke={C.border} strokeWidth="1" />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill={C.slate}>
              {fmtCOP(v)}
            </text>
          </g>
        );
      })}
      <line x1={padL} y1={yZero} x2={W - padR} y2={yZero} stroke={C.ink} strokeWidth="1.2" strokeDasharray="3 3" />
      {idxDeficit >= 0 && (
        <g>
          <line
            x1={puntos[idxDeficit].x}
            y1={padT}
            x2={puntos[idxDeficit].x}
            y2={padT + chartH}
            stroke={C.red}
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          <text x={puntos[idxDeficit].x} y={padT - 6} textAnchor="middle" fontSize="10" fontWeight="700" fill={C.red}>
            Déficit desde: {fmtSemanaCorta(filas[idxDeficit].semana).split(" - ")[0]}
          </text>
        </g>
      )}
      <path d={areaPath} fill="url(#vczAreaGrad)" stroke="none" />
      <path d={linePath} fill="none" stroke={C.amber} strokeWidth="2.5" />
      {puntos.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={i === 0 || i === n - 1 ? 3.5 : 2.5} fill={p.saldoAcumulado < 0 ? C.red : C.green}>
          <title>
            {fmtSemanaCorta(p.semana)} — Saldo acumulado: {fmtCOP(p.saldoAcumulado)} (neto de la semana: {fmtCOP(p.saldoNeto)}, vence: {fmtCOP(p.vence)})
          </title>
        </circle>
      ))}
      {puntos.map((p, i) =>
        i === 0 || i === n - 1 || i % 3 === 0 ? (
          <text key={i} x={p.x} y={H - padB + 18} textAnchor="middle" fontSize="9" fill={C.slate}>
            {fmtSemanaCorta(p.semana).split(" - ")[0]}
          </text>
        ) : null
      )}
    </svg>
  );
}
// (2026-11-05, a pedido de Fredy) Fecha de vencimiento visible en el tablero: "28 oct".
const MESES_CORTOS_VCTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
function fmtDiaMes(iso) {
  if (!iso) return "sin fecha";
  const [, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return m && d ? `${d} ${MESES_CORTOS_VCTO[m - 1]}` : "sin fecha";
}
function ColumnaSemana({ titulo, total, tono, tarjetas, detalleFacturasPorProveedor, fechasManual, tarjetaAbierta, onToggle, claveSemana }) {
  const fondos = {
    vencido: { bg: C.redBg, border: C.red },
    "esta-semana": { bg: C.greenBg, border: C.green },
    normal: { bg: C.white, border: C.border },
  };
  const estilo = fondos[tono] || fondos.normal;
  // Facturas de un proveedor que caen en ESTA columna, de la más próxima a vencer (o más antigua si es "Vencido") a la más lejana.
  const facturasDe = (nombre) => {
    const todas = detalleFacturasPorProveedor[nombre] || null;
    if (!todas) return null;
    return todas
      .filter((f) => (claveSemana === "vencido" ? (f.diasVencido || 0) > 0 : f.fechaVctoISO && lunesDeSemanaISO(f.fechaVctoISO) === claveSemana))
      .slice()
      .sort((a, b) => String(a.fechaVctoISO || "9999").localeCompare(String(b.fechaVctoISO || "9999")));
  };
  const fechasDe = (nombre, fs) => {
    const deFacturas = (fs || []).map((f) => f.fechaVctoISO).filter(Boolean);
    return (deFacturas.length ? deFacturas : (fechasManual || {})[nombre] || []).slice().sort();
  };
  // Con fecha conocida, lo más urgente arriba; sin fecha (aún no se trae el detalle), por monto como antes.
  const tarjetasOrdenadas = tarjetas
    .map((t) => { const fs = facturasDe(t.nombre); const fechas = fechasDe(t.nombre, fs); return { t, fs, fechas }; })
    .sort((a, b) => {
      if (a.fechas.length && b.fechas.length) return a.fechas[0].localeCompare(b.fechas[0]) || b.t.monto - a.t.monto;
      if (a.fechas.length !== b.fechas.length) return a.fechas.length ? -1 : 1;
      return b.t.monto - a.t.monto;
    });
  return (
    <div style={{ flex: "0 0 230px", background: estilo.bg, border: `1px solid ${estilo.border}`, borderRadius: 14, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, paddingBottom: 8, borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: C.ink }}>{titulo}</span>
        <span style={{ fontSize: 12, fontWeight: 800, color: tono === "vencido" && total > 0 ? C.red : C.ink }}>{fmtCOP(total)}</span>
      </div>
      {tarjetas.length === 0 ? (
        <div style={{ fontSize: 11, color: C.slate, textAlign: "center", padding: "14px 0" }}>
          {tono === "vencido" ? "Nada vencido." : "Nada vence esta semana."}
        </div>
      ) : (
        tarjetasOrdenadas.map(({ t, fs: facturas, fechas }) => {
          const key = `${claveSemana}::${t.nombre}`;
          const abierta = tarjetaAbierta === key;
          const todas = detalleFacturasPorProveedor[t.nombre] || null;
          const primera = fechas[0] || null;
          const ultima = fechas[fechas.length - 1] || null;
          const diasMax = tono === "vencido" && facturas ? Math.max(0, ...facturas.map((f) => f.diasVencido || 0)) : 0;
          const textoVcto = !primera
            ? ""
            : tono === "vencido"
              ? (diasMax > 0 ? `Más antigua: hace ${diasMax} d (${fmtDiaMes(primera)})` : `Venció el ${fmtDiaMes(primera)}`)
              : primera === ultima ? `Vence ${fmtDiaMes(primera)}` : `Vence ${fmtDiaMes(primera)} → ${fmtDiaMes(ultima)}`;
          return (
            <div key={t.nombre} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 11px", display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: C.ink, lineHeight: 1.25 }}>{t.nombre}</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: tono === "vencido" ? C.red : C.amber }}>{fmtCOP(t.monto)}</div>
              {textoVcto && <div style={{ fontSize: 11, fontWeight: 700, color: tono === "vencido" ? C.red : C.slate }}>🗓 {textoVcto}</div>}
              <button
                onClick={() => onToggle(abierta ? null : key)}
                style={{ alignSelf: "flex-start", fontSize: 11, fontWeight: 700, color: C.blue, background: "none", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline" }}
              >
                {abierta ? "▲ Ocultar facturas" : todas ? `🔍 Ver facturas (${facturas.length})` : "🔍 Ver facturas"}
              </button>
              {abierta && (
                <div style={{ marginTop: 2, paddingTop: 6, borderTop: `1px dashed ${C.border}`, display: "flex", flexDirection: "column", gap: 4 }}>
                  {!todas ? (
                    <div style={{ fontSize: 10.5, color: C.slate }}>Dale clic a "🔄 Actualizar facturas en vivo" arriba para traer el detalle.</div>
                  ) : facturas.length === 0 ? (
                    <div style={{ fontSize: 10.5, color: C.slate }}>No se encontró el detalle exacto (puede que el corte esté desactualizado).</div>
                  ) : (
                    facturas.map((f, i) => (
                      <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6, fontSize: 10.5, color: C.slate }}>
                        <span>
                          Fact. {f.nfact || "—"}
                          <br />
                          <span style={{ color: tono === "vencido" ? C.red : C.slate, fontWeight: 600 }}>
                            {f.fechaVctoISO ? `vence ${fmtDiaMes(f.fechaVctoISO)}` : "sin fecha"}{tono === "vencido" && (f.diasVencido || 0) > 0 ? ` · ${f.diasVencido} d vencida` : ""}
                          </span>
                        </span>
                        <b style={{ color: C.ink, fontWeight: 700 }}>{fmtCOP(f.saldo)}</b>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
function VencimientosView({ db, cortes, manuales, nombresProveedor }) {
  const proy = useProyeccionMensual(db);
  // (2026-09-28, a pedido de Fredy) Botón "Ver todas las semanas" -- por
  // defecto la ventana sigue siendo de 12 semanas (SEMANAS_VENCIMIENTOS);
  // al activarlo se amplía a 104 (2 años) para que prácticamente toda la
  // deuda con fecha quede visible en la tabla, en vez de escondida en el
  // total de "más adelante".
  const [verTodo, setVerTodo] = useState(false);
  const numSemanas = verTodo ? 104 : SEMANAS_VENCIMIENTOS;
  const semanas = proximasSemanas(numSemanas);
  const semanaSet = new Set(semanas);
  const inicioVentana = semanas[0];
  const finVentana = semanas[semanas.length - 1];
  // (2026-09-28, a pedido de Fredy) Tablero por semana (tipo Trello, una
  // tarjeta por proveedor) además de la tabla de siempre -- se alterna con
  // el botón de arriba, sin perder ninguna de las dos vistas.
  const [vistaDetalle, setVistaDetalle] = useState("tablero");
  // (2026-09-28, a pedido de Fredy) El detalle de facturas (número, fecha,
  // valor) nunca se guarda en Firestore -- solo el total por proveedor por
  // semana (ver vencimientosPorSemana en getCuentasPorPagarBusintGen), para
  // no volver a pegar contra el límite de 1MB por documento que ya rompió
  // el corte de Cheviotto una vez. Este botón trae el detalle EN VIVO desde
  // Busint -- igual que "Ver facturas" en Cuentas por Pagar -- solo para
  // verlo en esta sesión; no crea un corte nuevo ni guarda nada.
  const [detalleFacturasPorProveedor, setDetalleFacturasPorProveedor] = useState({});
  const [cargandoFacturas, setCargandoFacturas] = useState(false);
  const [errorFacturas, setErrorFacturas] = useState("");
  const [tarjetaAbierta, setTarjetaAbierta] = useState(null); // `${semana}::${nombre}`

  async function actualizarFacturasEnVivo() {
    setCargandoFacturas(true);
    setErrorFacturas("");
    try {
      const llamar = httpsCallable(functionsClient, "getCuentasPorPagarBusintGen");
      const resp = await llamar();
      const detalle = {};
      (resp.data.proveedores || []).forEach((p) => {
        detalle[p.nombre] = p.facturas || [];
      });
      setDetalleFacturasPorProveedor(detalle);
    } catch (err) {
      setErrorFacturas(err?.message || "No se pudo traer las facturas desde Busint.");
    } finally {
      setCargandoFacturas(false);
    }
  }

  let vencidoYa = 0;
  let sinFechaExacta = 0;
  let masAdelante = 0;
  const porSemana = {};
  semanas.forEach((s) => {
    porSemana[s] = 0;
  });
  // (2026-09-28, a pedido de Fredy) Además del total por semana de arriba,
  // se guarda quién lo compone -- una entrada por proveedor en "vencido" y
  // en cada semana, para el tablero.
  const provVencido = {};
  const provPorSemana = {};
  semanas.forEach((s) => {
    provPorSemana[s] = {};
  });
  function sumarProveedor(mapa, nombre, monto) {
    mapa[nombre] = (mapa[nombre] || 0) + monto;
  }
  // (2026-11-05) Fechas de vencimiento de los proveedores manuales, por columna del tablero, para mostrarlas en la tarjeta.
  const fechasManualPorClave = {};
  function anotarFechaManual(clave, nombre, iso) {
    if (!iso) return;
    fechasManualPorClave[clave] = fechasManualPorClave[clave] || {};
    (fechasManualPorClave[clave][nombre] = fechasManualPorClave[clave][nombre] || []).push(String(iso).slice(0, 10));
  }

  // (2026-09-28) Corrección: esta vista sumaba `p.vencimientosPorSemana` de
  // cada elemento de `cortes` directamente, pero un corte es
  // `{ id, fechaCorte, proveedores: [...] }` -- `vencimientosPorSemana` vive
  // dentro de cada proveedor, no en el corte. Esa suma siempre daba
  // undefined (0), así que "Vence en CxP" y el déficit nunca reflejaban las
  // facturas reales, solo Presupuesto/Proyección. Se corrige leyendo
  // `corteActivo.proveedores` -- el corte más reciente, el mismo criterio
  // que ya usan Cuentas por Pagar y Estrategia de Pago -- los cortes
  // anteriores son historial y no se vuelven a sumar (si se sumaran todos,
  // cada importación vieja se contaría de nuevo).
  const corteActivo = [...(cortes || [])].sort((a, b) => b.fechaCorte.localeCompare(a.fechaCorte))[0];
  (corteActivo?.proveedores || []).forEach((p) => {
    const vps = p.vencimientosPorSemana || {};
    const codigoSinNombre = /^Proveedor (\d+)$/.exec(p.nombre || "")?.[1];
    const nombre = (codigoSinNombre && nombresProveedor?.[codigoSinNombre]) || p.nombre;
    Object.entries(vps).forEach(([clave, monto]) => {
      if (clave === "vencido") {
        vencidoYa += monto;
        sumarProveedor(provVencido, nombre, monto);
      } else if (clave === "sinFecha") {
        sinFechaExacta += monto;
      } else if (clave < inicioVentana) {
        // El corte se trajo de Busint hace unos días: una semana que en ese
        // momento todavía no había llegado, para hoy ya pasó -- cuenta como
        // vencida en vez de perderse.
        vencidoYa += monto;
        sumarProveedor(provVencido, nombre, monto);
      } else if (semanaSet.has(clave)) {
        porSemana[clave] += monto;
        sumarProveedor(provPorSemana[clave], nombre, monto);
      } else if (clave > finVentana) {
        masAdelante += monto;
      }
    });
  });

  (manuales || []).forEach((m) => {
    const total = m.total || 0;
    const nombre = m.proveedor || "Proveedor manual";
    if (!m.fechaVencimiento) {
      sinFechaExacta += total;
      return;
    }
    const semana = lunesDeSemanaISO(m.fechaVencimiento);
    if (semana < inicioVentana) {
      vencidoYa += total;
      sumarProveedor(provVencido, nombre, total);
      anotarFechaManual("vencido", nombre, m.fechaVencimiento);
    } else if (semanaSet.has(semana)) {
      porSemana[semana] += total;
      sumarProveedor(provPorSemana[semana], nombre, total);
      anotarFechaManual(semana, nombre, m.fechaVencimiento);
    } else {
      masAdelante += total;
    }
  });

  function aTarjetas(mapa) {
    return Object.entries(mapa)
      .map(([nombre, monto]) => ({ nombre, monto }))
      .sort((a, b) => b.monto - a.monto);
  }
  const tarjetasVencido = aTarjetas(provVencido);

  const semanasPorMes = {};
  semanas.forEach((s) => {
    const mes = s.slice(0, 7);
    semanasPorMes[mes] = (semanasPorMes[mes] || 0) + 1;
  });

  let acumulado = 0;
  const filas = semanas.map((s) => {
    const mes = s.slice(0, 7);
    // (2026-11-09) Ingreso y salidas del mes según la Proyección de Deuda; si la ventana pasa del horizonte calculado se repite el último mes.
    const clavesProy = Object.keys(proy.meses).sort();
    const dato = proy.meses[mes] || proy.meses[clavesProy[clavesProy.length - 1]] || { ingreso: 0, salidas: 0 };
    const ingresosMes = dato.ingreso;
    const egresosMes = dato.salidas;
    const nSemanas = semanasPorMes[mes] || 1;
    const ingresosEsperados = ingresosMes / nSemanas;
    const egresosComprometidos = egresosMes / nSemanas;
    const vence = porSemana[s] || 0;
    const saldoNeto = ingresosEsperados - egresosComprometidos - vence;
    acumulado += saldoNeto;
    return { semana: s, ingresosEsperados, egresosComprometidos, vence, saldoNeto, saldoAcumulado: acumulado };
  });

  const totalVenceVentana = filas.reduce((s, f) => s + f.vence, 0);
  const primerDeficit = filas.find((f) => f.saldoAcumulado < 0);
  // (2026-09-28, a pedido de Fredy) Rediseño: en vez de 4 KPIs iguales más
  // una gráfica, dos tarjetas grandes responden de un vistazo lo más
  // urgente -- "Esta semana" (primera fila de filas[]) y cuándo empieza el
  // déficit (si aplica). Se quita la gráfica a pedido de Fredy; el resto
  // de los datos (vencido de antes, vence en la ventana, sin fecha exacta)
  // bajan a chips más chicos.
  const estaSemana = filas[0];

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>Vencimientos</h2>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: C.slate, maxWidth: 640 }}>
          Semana a semana, cuánto vence en Cuentas por Pagar (fecha real de Busint, más los proveedores manuales que
          tengan fecha) cruzado contra el disponible proyectado de caja -- el ingreso esperado menos lo que sale
          (nómina, gastos, compras de materiales y cuotas), repartido en partes iguales entre las semanas de cada mes.
        </p>
      </div>
      <AvisoProyeccion proy={proy} texto="«Egresos» es lo que sale sí o sí cada mes (sin colchón)." />
      <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1fr", gap: 14, marginBottom: 20 }}>
        <div style={{ borderRadius: 16, padding: "20px 22px", background: estaSemana.saldoAcumulado >= 0 ? C.greenBg : C.redBg, border: `1.5px solid ${estaSemana.saldoAcumulado >= 0 ? C.green : C.red}` }}>
          <div style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.03em", color: C.slate, marginBottom: 6 }}>
            ☀️ Esta semana · {fmtSemanaCorta(estaSemana.semana)}
          </div>
          <div style={{ fontSize: 30, fontWeight: 900, color: estaSemana.saldoAcumulado >= 0 ? C.green : C.red, marginBottom: 6 }}>
            {fmtCOP(estaSemana.saldoAcumulado)}
          </div>
          <div style={{ fontSize: 12.5, color: C.ink }}>
            {estaSemana.vence > 0 ? `Vencen ${fmtCOP(estaSemana.vence)} en Cuentas por Pagar esta semana. ` : "No vence nada esta semana en Cuentas por Pagar. "}
            {estaSemana.saldoAcumulado >= 0 ? "Sin sobresaltos por ahora." : "Ya estarías en déficit esta misma semana."}
          </div>
        </div>
        {primerDeficit ? (
          <div style={{ borderRadius: 16, padding: "20px 22px", background: C.redBg, border: `1.5px solid ${C.red}` }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: C.red, marginBottom: 6 }}>
              ⚠️ Ojo — el déficit empieza en {fmtSemanaCorta(primerDeficit.semana)}
            </div>
            <div style={{ fontSize: 24, fontWeight: 900, color: C.red, marginBottom: 6 }}>{fmtCOP(primerDeficit.saldoAcumulado)}</div>
            <div style={{ fontSize: 12, color: C.ink }}>Desde esa semana, lo que vence supera lo que esperas tener disponible.</div>
          </div>
        ) : (
          <div style={{ borderRadius: 16, padding: "20px 22px", background: C.greenBg, border: `1.5px solid ${C.green}` }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: C.green, marginBottom: 6 }}>✓ Sin déficit proyectado</div>
            <div style={{ fontSize: 24, fontWeight: 900, color: C.green, marginBottom: 6 }}>{fmtCOP(filas.length ? filas[filas.length - 1].saldoAcumulado : 0)}</div>
            <div style={{ fontSize: 12, color: C.ink }}>Saldo proyectado al final de la ventana mostrada.</div>
          </div>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 20 }}>
        <KPI icon="⚠️" label="Ya vencido" value={fmtCOP(vencidoYa)} color={C.red} bg={C.redBg} sub="Antes de esta semana" />
        <KPI icon="📆" label={`Vence en ${verTodo ? "toda la ventana" : `${SEMANAS_VENCIMIENTOS} semanas`}`} value={fmtCOP(totalVenceVentana)} color={C.amber} bg={C.amberBg} />
        <KPI icon="📋" label="Sin fecha exacta" value={fmtCOP(sinFechaExacta)} color={C.slate} bg={C.canvas} sub="Proveedores manuales sin fecha" />
      </div>
      {vencidoYa > 0 && (
        <div style={{ padding: "10px 14px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 20 }}>
          ⚠ Ya tienes {fmtCOP(vencidoYa)} vencido de antes de esta semana.
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink }}>Detalle semana a semana</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ display: "inline-flex", background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: 3 }}>
            <button
              onClick={() => setVistaDetalle("tablero")}
              style={{ border: "none", background: vistaDetalle === "tablero" ? C.ink : "transparent", color: vistaDetalle === "tablero" ? "#fff" : C.slate, padding: "7px 14px", fontSize: 12, fontWeight: 700, borderRadius: 7, cursor: "pointer" }}
            >
              🗂️ Tablero
            </button>
            <button
              onClick={() => setVistaDetalle("tabla")}
              style={{ border: "none", background: vistaDetalle === "tabla" ? C.ink : "transparent", color: vistaDetalle === "tabla" ? "#fff" : C.slate, padding: "7px 14px", fontSize: 12, fontWeight: 700, borderRadius: 7, cursor: "pointer" }}
            >
              📋 Tabla
            </button>
          </div>
          {vistaDetalle === "tablero" && (
            <button
              onClick={actualizarFacturasEnVivo}
              disabled={cargandoFacturas}
              style={{ padding: "7px 14px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.white, color: C.ink, fontWeight: 700, fontSize: 12, cursor: cargandoFacturas ? "default" : "pointer" }}
            >
              {cargandoFacturas ? "Consultando Busint…" : "🔄 Actualizar facturas en vivo"}
            </button>
          )}
          <button
            onClick={() => setVerTodo((v) => !v)}
            style={{ padding: "7px 14px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.white, color: C.ink, fontWeight: 700, fontSize: 12, cursor: "pointer" }}
          >
            {verTodo ? "Ver solo 12 semanas" : "Ver todas las semanas"}
          </button>
        </div>
      </div>
      {errorFacturas && (
        <div style={{ padding: "10px 14px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 14 }}>
          ⚠ {errorFacturas}
        </div>
      )}
      {vistaDetalle === "tablero" && !Object.keys(detalleFacturasPorProveedor).length && (
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 10 }}>
          Para ver la fecha de vencimiento de cada proveedor (y ordenarlos del más urgente al menos urgente) pulsa «🔄 Actualizar facturas en vivo».
        </div>
      )}
      {vistaDetalle === "tablero" ? (
        <div style={{ display: "flex", gap: 12, overflowX: "auto", paddingBottom: 10 }}>
          <ColumnaSemana
            titulo="⚠️ Vencido"
            total={vencidoYa}
            tono="vencido"
            tarjetas={tarjetasVencido}
            detalleFacturasPorProveedor={detalleFacturasPorProveedor}
            fechasManual={fechasManualPorClave.vencido}
            tarjetaAbierta={tarjetaAbierta}
            onToggle={setTarjetaAbierta}
            claveSemana="vencido"
          />
          {filas.map((f, i) => (
            <ColumnaSemana
              key={f.semana}
              titulo={(i === 0 ? "☀️ Esta semana · " : "") + fmtSemanaCorta(f.semana)}
              total={f.vence}
              tono={i === 0 ? "esta-semana" : "normal"}
              tarjetas={aTarjetas(provPorSemana[f.semana])}
              detalleFacturasPorProveedor={detalleFacturasPorProveedor}
              fechasManual={fechasManualPorClave[f.semana]}
              tarjetaAbierta={tarjetaAbierta}
              onToggle={setTarjetaAbierta}
              claveSemana={f.semana}
            />
          ))}
        </div>
      ) : (
        <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: C.ink }}>
                {["Semana", "Ingresos esperados", "Sale (nómina, gastos, tela, cuotas)", "Vence en CxP", "Saldo neto semana", "Saldo acumulado"].map((h) => (
                  <th key={h} style={{ padding: "9px 12px", color: C.seam, textAlign: h === "Semana" ? "left" : "right", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={f.semana} style={{ background: i === 0 ? (f.saldoAcumulado < 0 ? C.redBg : C.greenBg) : f.saldoAcumulado < 0 ? C.redBg : i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                  <td style={{ padding: "8px 12px", fontWeight: 600, color: C.ink, whiteSpace: "nowrap" }}>{i === 0 ? "☀️ Esta semana · " : ""}{fmtSemanaCorta(f.semana)}</td>
                  <td style={{ padding: "8px 12px", textAlign: "right", color: C.green }}>{fmtCOP(f.ingresosEsperados)}</td>
                  <td style={{ padding: "8px 12px", textAlign: "right", color: C.blue }}>{fmtCOP(f.egresosComprometidos)}</td>
                  <td style={{ padding: "8px 12px", textAlign: "right", color: f.vence > 0 ? C.amber : C.slate, fontWeight: f.vence > 0 ? 700 : 400 }}>{fmtCOP(f.vence)}</td>
                  <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, color: f.saldoNeto < 0 ? C.red : C.ink }}>{fmtCOP(f.saldoNeto)}</td>
                  <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 800, color: f.saldoAcumulado < 0 ? C.red : C.green }}>{fmtCOP(f.saldoAcumulado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {masAdelante > 0 && (
        <div style={{ marginTop: 14, fontSize: 11.5, color: C.slate }}>
          + {fmtCOP(masAdelante)} que vencen más adelante de las {numSemanas} semanas mostradas aquí.
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// (2026-09-27, a pedido de Fredy) Shell de nivel superior de Financiera --
// mismo patrón sidebar + NAV que Contabilidad. La pantalla original de
// Financiera (ver PagoNominaView, arriba) pasa a ser una vista más, junto a
// Proyección, Presupuesto Clientes y Programación de Pagos (migradas de
// Contabilidad, que se queda solo con el registro: saldos, vencidos,
// cartera y costos) y la vista nueva de Estrategia de Pago.
export function FinancieraStandalone({ currentUser, onVolver, onLogout, soloCorreos = false }) {
  const [subView, setSubView] = useState(soloCorreos ? "correos" : "pago_nomina");
  const [movimientos, setMovimientos] = useState([]);
  const [compras, setCompras] = useState([]);
  const [presupuestos, setPresupuestos] = useState([]);
  const [presupuestosCliente, setPresupuestosCliente] = useState([]);
  const [cortesCxp, setCortesCxp] = useState([]);
  const [manualCxp, setManualCxp] = useState([]);
  const [calendarioCxp, setCalendarioCxp] = useState([]);
  const [nombresProveedorCxp, setNombresProveedorCxp] = useState({});
  const [clientesDiseno, setClientesDiseno] = useState([]);
  // (2026-09-27, a pedido de Fredy) Categorías propias de Proyección (ej.
  // Vigilancia, Combustible, Seguros) para agrupar el presupuesto por
  // categoría -- separadas de las de Cuentas por Pagar. categoriasPorConceptoProyeccion
  // asigna cada código de concepto (codConcep de Comparativo por Concepto)
  // a una categoría, una sola vez.
  const [categoriasProyeccionLista, setCategoriasProyeccionLista] = useState([]);
  const [categoriasPorConceptoProyeccion, setCategoriasPorConceptoProyeccion] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubMovimientos = onSnapshot(collection(db, "contabilidad_movimientos"), (snap) => {
      setMovimientos(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      setLoading(false);
    });
    const unsubCompras = onSnapshot(collection(db, "contabilidad_compras"), (snap) => {
      setCompras(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    const unsubPresupuestos = onSnapshot(collection(db, "contabilidad_presupuestos"), (snap) => {
      setPresupuestos(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    const unsubPresupuestosCliente = onSnapshot(collection(db, "contabilidad_presupuestos_cliente"), (snap) => {
      setPresupuestosCliente(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    const unsubCortesCxp = onSnapshot(collection(db, "contabilidad_cxp_cortes"), (snap) => {
      // (2026-11-05) Estrategia de Pago y Vencimientos son de Yanko: los cortes/manuales marcados Indutex se quedan en Contabilidad.
      setCortesCxp(snap.docs.map((d) => ({ ...d.data(), id: d.id })).filter((c) => c.empresa !== "indutex"));
    });
    const unsubManualCxp = onSnapshot(collection(db, "contabilidad_cxp_manual"), (snap) => {
      setManualCxp(snap.docs.map((d) => ({ ...d.data(), id: d.id })).filter((c) => c.empresa !== "indutex"));
    });
    const unsubCalendarioCxp = onSnapshot(collection(db, "contabilidad_cxp_calendario"), (snap) => {
      setCalendarioCxp(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    const unsubNombresProveedorCxp = onSnapshot(collection(db, "contabilidad_cxp_nombres_proveedor"), (snap) => {
      const mapa = {};
      snap.docs.forEach((d) => { mapa[d.id] = d.data()?.nombre || ""; });
      setNombresProveedorCxp(mapa);
    });
    const unsubClientes = onSnapshot(doc(db, "config", "main"), (snap) => {
      setClientesDiseno(snap.exists() ? snap.data()?.clientes || [] : []);
    });
    const unsubCategoriasProyeccionLista = onSnapshot(
      collection(db, "contabilidad_proyeccion_categorias_lista"),
      (snap) => {
        setCategoriasProyeccionLista(
          snap.docs
            .map((d) => ({ ...d.data(), id: d.id }))
            .sort((a, b) => (a.creadoEn || "").localeCompare(b.creadoEn || ""))
        );
      }
    );
    // Categoría por código de concepto (doc id = codConcep, ej. "*COMB").
    const unsubCategoriasPorConceptoProyeccion = onSnapshot(
      collection(db, "contabilidad_proyeccion_categorias_concepto"),
      (snap) => {
        setCategoriasPorConceptoProyeccion(snap.docs.map((d) => ({ ...d.data(), codConcep: d.id })));
      }
    );
    return () => {
      unsubMovimientos();
      unsubCompras();
      unsubPresupuestos();
      unsubPresupuestosCliente();
      unsubCortesCxp();
      unsubManualCxp();
      unsubCalendarioCxp();
      unsubNombresProveedorCxp();
      unsubClientes();
      unsubCategoriasProyeccionLista();
      unsubCategoriasPorConceptoProyeccion();
    };
  }, []);

  async function guardarPresupuesto(p) {
    setPresupuestos((ps) => [...ps.filter((x) => x.id !== p.id), p]);
    await fsSave("contabilidad_presupuestos", p.id, p);
  }
  async function finalizarPresupuesto(id) {
    const p = presupuestos.find((x) => x.id === id);
    if (!p) return;
    const actualizado = { ...p, estado: "terminado", terminadoEn: new Date().toISOString() };
    setPresupuestos((ps) => ps.map((x) => (x.id === id ? actualizado : x)));
    await fsSave("contabilidad_presupuestos", id, actualizado);
  }
  async function recalcularPresupuesto(id) {
    const p = presupuestos.find((x) => x.id === id);
    if (!p) return;
    const baseItems = calcularBaseItemsPromedio(compras);
    const itemsNuevos = baseItems.map((b) => {
      const anterior = (p.items || []).find((i) => i.codConcep === b.codConcep && i.concepto === b.concepto);
      const incluido = anterior ? !!anterior.incluido : true;
      const valorFinal = incluido ? b.promedio * (1 + (parseFloat(p.ajustePct) || 0) / 100) : 0;
      return { codConcep: b.codConcep, concepto: b.concepto, promedio: b.promedio, incluido, valorFinal };
    });
    const totalProyectado = itemsNuevos.filter((i) => i.incluido).reduce((s, i) => s + i.valorFinal, 0);
    const patch = { items: itemsNuevos, totalProyectado, recalculadoEn: new Date().toISOString() };
    setPresupuestos((ps) => ps.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    await fsSave("contabilidad_presupuestos", id, patch);
  }
  async function deletePresupuesto(id) {
    setPresupuestos((ps) => ps.filter((x) => x.id !== id));
    await fsDelete("contabilidad_presupuestos", id);
  }
  async function addPresupuestoCliente(p) {
    // Upsert: si el id ya existe (editar monto) se reemplaza, si no se agrega.
    setPresupuestosCliente((ps) => (ps.some((x) => x.id === p.id) ? ps.map((x) => (x.id === p.id ? p : x)) : [...ps, p]));
    await fsSave("contabilidad_presupuestos_cliente", p.id, p);
  }
  async function deletePresupuestoCliente(id) {
    setPresupuestosCliente((ps) => ps.filter((p) => p.id !== id));
    await fsDelete("contabilidad_presupuestos_cliente", id);
  }
  async function agregarCategoriaProyeccionLista(label) {
    const limpio = (label || "").trim();
    if (!limpio) return;
    const nueva = { id: uid(), label: limpio, creadoEn: new Date().toISOString() };
    setCategoriasProyeccionLista((cs) => [...cs, nueva]);
    await fsSave("contabilidad_proyeccion_categorias_lista", nueva.id, nueva);
  }
  async function eliminarCategoriaProyeccionLista(id) {
    setCategoriasProyeccionLista((cs) => cs.filter((c) => c.id !== id));
    await fsDelete("contabilidad_proyeccion_categorias_lista", id);
  }
  // El id del documento es el código de concepto mismo (ej. "*COMB"), así
  // que volver a guardar el mismo código simplemente actualiza la
  // categoría.
  async function guardarCategoriaConceptoProyeccion(codConcep, categoria) {
    if (!codConcep) return;
    setCategoriasPorConceptoProyeccion((cs) => {
      const sinViejo = cs.filter((c) => c.codConcep !== codConcep);
      return categoria ? [...sinViejo, { codConcep, categoria, actualizadoEn: new Date().toISOString() }] : sinViejo;
    });
    if (categoria) {
      await fsSave("contabilidad_proyeccion_categorias_concepto", codConcep, { categoria, actualizadoEn: new Date().toISOString() });
    } else {
      await fsDelete("contabilidad_proyeccion_categorias_concepto", codConcep);
    }
  }
  // Importa de una vez un listado código de concepto -> nombre de categoría
  // (desde ImportarCategoriasProyeccionModal): crea las categorías que
  // falten (comparando el nombre sin distinguir mayúsculas/acentos, para no
  // duplicar "Telas" y "telas") y asigna cada código a la que le
  // corresponde. Volver a importar el mismo archivo actualizado no borra
  // categorías ni asignaciones que no vengan en el archivo -- solo agrega o
  // actualiza lo que sí trae.
  async function importarCategoriasProyeccion(pares) {
    const claveNombre = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    const porNombre = new Map(categoriasProyeccionLista.map((c) => [claveNombre(c.label), c]));
    const categoriasNuevas = [];
    [...new Set(pares.map((p) => p.categoria))].forEach((etiqueta) => {
      const clave = claveNombre(etiqueta);
      if (!porNombre.has(clave)) {
        const nueva = { id: uid(), label: etiqueta, creadoEn: new Date().toISOString() };
        porNombre.set(clave, nueva);
        categoriasNuevas.push(nueva);
      }
    });
    if (categoriasNuevas.length) {
      setCategoriasProyeccionLista((cs) => [...cs, ...categoriasNuevas]);
      await Promise.all(categoriasNuevas.map((c) => fsSave("contabilidad_proyeccion_categorias_lista", c.id, c)));
    }
    const asignaciones = pares
      .map((p) => ({
        codConcep: p.codConcep,
        categoria: porNombre.get(claveNombre(p.categoria))?.id,
        actualizadoEn: new Date().toISOString(),
      }))
      .filter((a) => a.categoria);
    setCategoriasPorConceptoProyeccion((cs) => {
      const sinViejos = cs.filter((c) => !asignaciones.some((a) => a.codConcep === c.codConcep));
      return [...sinViejos, ...asignaciones];
    });
    await Promise.all(
      asignaciones.map((a) =>
        fsSave("contabilidad_proyeccion_categorias_concepto", a.codConcep, { categoria: a.categoria, actualizadoEn: a.actualizadoEn })
      )
    );
  }
  // Reemplaza el calendario completo de un proveedor: borra las entradas
  // anteriores y guarda las nuevas -- usada por "Aplicar esta sugerencia" en
  // Estrategia de Pago (ver aplicarPlanEstrategia, abajo).
  async function guardarCalendarioProveedor(proveedor, entradas) {
    const existentes = calendarioCxp.filter((c) => c.proveedor === proveedor);
    const nuevos = entradas.map((e) => ({
      id: uid(),
      proveedor,
      mes: e.mes,
      monto: e.monto,
      creadoEn: new Date().toISOString(),
    }));
    setCalendarioCxp((cs) => [...cs.filter((c) => c.proveedor !== proveedor), ...nuevos]);
    await Promise.all(existentes.map((e) => fsDelete("contabilidad_cxp_calendario", e.id)));
    await Promise.all(nuevos.map((n) => fsSave("contabilidad_cxp_calendario", n.id, n)));
  }
  // Aplica de una vez el plan completo que sugiere Estrategia de Pago:
  // reemplaza el calendario de cada proveedor incluido, uno por uno, con
  // guardarCalendarioProveedor.
  async function aplicarPlanEstrategia(plan) {
    await Promise.all(Object.entries(plan).map(([proveedor, entradas]) => guardarCalendarioProveedor(proveedor, entradas)));
  }

  const isAdmin = currentUser?.isAdmin;
  // Correos dentro de Financiera: el administrador, o quien tenga acceso por persona (Usuarios → Accesos especiales: total o solo facturas).
  const puedeCorreos = !!isAdmin || ["total", "facturas"].includes(currentUser?.correosAcceso);
  // (2026-11-10) «Vencimientos» y «Estrategia de Pago» salen del menú (a pedido de Fredy) pero siguen abriéndose desde «Lo que cuesta operar».
  const NAV_COMPLETO = [
    { id: "direccion_financiera", icon: "📊", label: "Dirección financiera" },
    { id: "lo_que_cuesta_operar", icon: "🎯", label: "Lo que cuesta operar" },
    { id: "costos_equilibrio", icon: "⚖️", label: "Costos y equilibrio" },
    { id: "pago_nomina", icon: "💰", label: "Pago de Nómina" },
    { id: "cuanto_pagar", icon: "🧮", label: "Cuánto debo pagar" },
    { id: "endeudamiento", icon: "🏦", label: "Endeudamiento" },
    { id: "ingresos", icon: "💵", label: "Ingresos" },
    { id: "clientes", icon: "🤝", label: "Presupuesto Clientes" },
    { id: "programacion_pagos", icon: "🧭", label: "Proyección de Deuda" },
    { id: "insumos_operar", icon: "🧵", label: "Insumos y telas" },
    { id: "pagos_proveedores", icon: "🧾", label: "Pagos a Proveedores" },
    { id: "administracion", icon: "🗂️", label: "Administración" },
    ...(puedeCorreos ? [{ id: "correos", icon: "✉", label: "Correos" }] : []),
  ];
  // Con acceso solo a Correos (sin el área Financiera) el menú tiene únicamente esa opción.
  const NAV = soloCorreos ? NAV_COMPLETO.filter((n) => n.id === "correos") : NAV_COMPLETO;

  if (loading)
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.canvas }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>💰</div>
          <div style={{ color: C.slate }}>Cargando Financiera...</div>
        </div>
      </div>
    );

  return (
    <div style={{ minHeight: "100vh", background: C.canvas, fontFamily: "'Inter',-apple-system,sans-serif", display: "flex" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      {/* Sidebar */}
      <div style={{ width: 220, background: C.ink, padding: "24px 14px", display: "flex", flexDirection: "column", flexShrink: 0 }}>
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: C.white }}>💰 Financiera</div>
          <div style={{ fontSize: 10, color: C.seam, marginTop: 2, letterSpacing: "0.1em", textTransform: "uppercase" }}>
            Industrias Yanko
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: "#2A2A45", borderRadius: 10, marginBottom: 16 }}>
          <div style={{ width: 32, height: 32, borderRadius: "50%", background: `linear-gradient(135deg,${C.seam},#9E8870)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 800, color: C.ink, flexShrink: 0 }}>
            {(currentUser?.name || "U").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.white, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {currentUser?.name}
            </div>
            <div style={{ fontSize: 10, color: C.seam }}>{currentUser?.role}</div>
          </div>
        </div>
        <nav style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
          {NAV.map((item) => {
            const active = subView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setSubView(item.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  width: "100%",
                  padding: "9px 12px",
                  border: "none",
                  borderRadius: 8,
                  cursor: "pointer",
                  background: active ? "#C8B8A2" : "transparent",
                  color: active ? C.ink : "#8888AA",
                  fontWeight: active ? 800 : 500,
                  fontSize: 13,
                  textAlign: "left",
                }}
              >
                <span style={{ fontSize: 14 }}>{item.icon}</span>
                {item.label}
              </button>
            );
          })}
          {onVolver && (
            <button
              onClick={onVolver}
              style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "9px 12px", border: "none", borderRadius: 8, cursor: "pointer", background: "transparent", color: "rgba(200,184,162,0.5)", fontWeight: 500, fontSize: 12, textAlign: "left", marginTop: 8 }}
            >
              ← Volver al Inicio
            </button>
          )}
          {onLogout && (
            <button
              onClick={onLogout}
              style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "9px 12px", border: "none", borderRadius: 8, cursor: "pointer", background: "transparent", color: "rgba(232,93,74,0.85)", fontWeight: 700, fontSize: 12, textAlign: "left", marginTop: onVolver ? 2 : 8 }}
            >
              ⏏ Cerrar sesión
            </button>
          )}
        </nav>
      </div>
      {/* Main */}
      <div style={{ flex: 1, padding: "28px 32px", overflow: "auto" }}>
        <div style={{ maxWidth: subView === "costos_equilibrio" || subView === "correos" ? 1400 : 1100, margin: "0 auto" }}>
          {subView === "direccion_financiera" && <DireccionFinancieraView db={db} isAdmin={isAdmin} />}
          {subView === "lo_que_cuesta_operar" && <LoQueCuestaOperarView db={db} isAdmin={isAdmin} usuario={currentUser?.name || currentUser?.username || currentUser?.email || ""} onIr={setSubView} />}
          {subView === "costos_equilibrio" && <CostosEquilibrioView db={db} currentUser={currentUser} />}
          {subView === "correos" && puedeCorreos && <CorreosView currentUser={currentUser} incrustado notify={(msg) => alert(msg)} />}
          {subView === "pago_nomina" && <PagoNominaView currentUser={currentUser} />}
          {subView === "cuanto_pagar" && <CuantoPagarMesView db={db} functionsClient={functionsClient} isAdmin={isAdmin} onIrEndeudamiento={() => setSubView("endeudamiento")} />}
          {subView === "endeudamiento" && <EndeudamientoView db={db} isAdmin={isAdmin} />}
          {subView === "ingresos" && <IngresosView db={db} functionsClient={functionsClient} isAdmin={isAdmin} puedeActualizar={!!isAdmin || !!currentUser?.actualizaIngresos} puedeClasificarIngresos={!!isAdmin || !!currentUser?.clasificaIngresos} clientesNombres={[...new Set([...(clientesDiseno || []).map((c) => c.nombre), ...(presupuestosCliente || []).map((p) => p.cliente)])].filter(Boolean).sort((x, y) => x.localeCompare(y))} />}
          {subView === "administracion" && (
            <AdministracionFinancieraView
              compras={compras}
              categoriasProyeccionLista={categoriasProyeccionLista}
              categoriasPorConceptoProyeccion={categoriasPorConceptoProyeccion}
              onAgregarCategoriaProyeccionLista={agregarCategoriaProyeccionLista}
              onEliminarCategoriaProyeccionLista={eliminarCategoriaProyeccionLista}
              onGuardarCategoriaConceptoProyeccion={guardarCategoriaConceptoProyeccion}
              onImportarCategoriasProyeccion={importarCategoriasProyeccion}
              isAdmin={isAdmin}
            />
          )}
          {subView === "clientes" && (
            <PresupuestoClientesView
              movimientos={movimientos}
              presupuestosCliente={presupuestosCliente}
              clientesDiseno={clientesDiseno}
              onGuardar={addPresupuestoCliente}
              onDelete={deletePresupuestoCliente}
              isAdmin={isAdmin}
            />
          )}
          {subView === "pagos_proveedores" && <ProgramarPagosView db={db} isAdmin={isAdmin} usuario={currentUser?.name || currentUser?.username || currentUser?.email || ""} />}
          {subView === "programacion_pagos" && (
            <ProyeccionDeudaView
              db={db}
              isAdmin={isAdmin}
              onIrInsumos={() => setSubView("insumos_operar")}
              vistaPresupuesto={
                <ProyeccionView
                  compras={compras}
                  movimientos={movimientos}
                  presupuestos={presupuestos}
                  calendarioCxp={calendarioCxp}
                  categoriasProyeccionLista={categoriasProyeccionLista}
                  categoriasPorConceptoProyeccion={categoriasPorConceptoProyeccion}
                  onGuardar={guardarPresupuesto}
                  onFinalizar={finalizarPresupuesto}
                  onDeletePresupuesto={deletePresupuesto}
                  onRecalcular={recalcularPresupuesto}
                  isAdmin={isAdmin}
                />
              }
              vistaAnterior={<ProgramacionPagosView presupuestosCliente={presupuestosCliente} presupuestos={presupuestos} calendarioCxp={calendarioCxp} />}
            />
          )}
          {subView === "insumos_operar" && <InsumosOperarView db={db} />}
          {subView === "vencimientos" && (
            <VencimientosView
              db={db}
              cortes={cortesCxp}
              manuales={manualCxp}
              nombresProveedor={nombresProveedorCxp}
            />
          )}
          {subView === "estrategia_pago" && (
            <EstrategiaPagoView
              db={db}
              cortes={cortesCxp}
              manuales={manualCxp}
              calendario={calendarioCxp}
              nombresProveedor={nombresProveedorCxp}
              onAplicarPlan={aplicarPlanEstrategia}
              isAdmin={isAdmin}
            />
          )}
        </div>
      </div>
    </div>
  );
}

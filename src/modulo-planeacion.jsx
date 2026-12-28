import { useState, useEffect, useMemo, useRef, Fragment } from "react";
import { initializeApp, getApps } from "firebase/app";
import TableroMesonesHoy from "./tablero-mesones-hoy";
import { estadisticasPorTela } from "./corte-promedios";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import CentroCostoCorteEnAreas, { CentroCostoCierreCorte } from "./modulo-corte-areas";
import CentroCostoAnioPanel from "./centro-costo-historico";
import { cargaEntradasActivaDe } from "./entradas-planta-util";
import { DashboardEntregasView, EstadisticasPlantaView } from "./plantas-vistas";
import { SelectorMotivo, pedirMotivoIncumplimiento, registrarIncumplimiento, claveAreaMotivo, NOMBRE_AREA_MOTIVO } from "./motivos-incumplimiento";
import ProyeccionAreasView from "./proyeccion-areas";
import CierreFinAnioView from "./cierre-fin-anio"; // (2026-12-10) Lista de pendientes para el cierre de fin de año
import { num as numCotizador } from "./cotizador-calculo";
import { DevolucionesCalidadView } from "./devoluciones-cliente";
import { EmpacadorasEstadisticasView } from "./devoluciones-empacadoras";
import { claveArea as claveAreaHistorico } from "./centro-costo-historico-parser";
import { diasDeTrabajoDelMes, esDiaDeTrabajoISO, sabadoSeTrabajaISO } from "./dias-habiles";
import { esMotivoVacaciones, diasEntreISO, reduccionMetaPorVacaciones } from "./meta-vacaciones";
import { armarListaPorProgramar, estadisticasPedidos, prioridadPedido } from "./lista-programar-calculo";
import { CONCEPTOS_GASTOS_BUSINT, proveedoresDeTexto, candidatosGastos, gastoDeFactura } from "./gastos-busint-calculo";
import { MESES_HIST, COLECCION_HISTORICO_MAQUILA, textoAFilas, parsearHistorial, docHistoricoMes, resumenAnual } from "./historial-maquila-calculo";
import { PLANTA_PROPIA_VENTAS, rangoDelPeriodo, plantasDeEntradas, clientePorLoteDeCargas, candidatosVentas, ventaDeEntrada, totalLineaVenta, SERVICIOS_VENTA, SIN_SERVICIO, servicioValido, etiquetaServicio, sugerirServicio, resumenPorServicio, bloqueoLinea, servicioDeVenta } from "./ventas-entradas-calculo";
import ResumenAreasCC from "./centro-costo-resumen-areas";
import ZonaCalorCentro from "./zona-calor-centro";
import { quincenaCuentaDePersonaCC } from "./centro-costo-quincena";
import { fraccionEstructuraPeriodo } from "./estructura-retirados";
import { filasPagoPorDias } from "./pago-por-dias-cc";
import { esAreaZonaCalor } from "./zona-calor-procesos";
import SubirNominaQuincenaModal, { COLECCION_NOMINA_QUINCENA, COLECCION_NOMINA_CONFIG, NINGUNA as NINGUNA_NOMINA } from "./centro-costo-subir-nomina";
import { hojaHistoricoCargado, hojaCoberturaNomina, hojaPantalla, hojaNominaSubida } from "./centro-costo-datos-cargados";
import { aporteDeLote, despachadaEfectiva } from "./costos-general-calculo";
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
const storage = getStorage(fbApp);
async function fsSave(col, id, data) {
  await setDoc(doc(db, col, id), data, { merge: true });
}
async function fsDelete(col, id) {
  await deleteDoc(doc(db, col, id));
}
// ─── TOKENS ──────────────────────────────────────────────────────────────────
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
  teal: "#2A8C99",
  tealBg: "#EAF6F7",
};
function uid() {
  return Math.random().toString(36).slice(2, 9);
}
function today() {
  return new Date().toISOString().slice(0, 10);
}
function fmtNum(n) {
  return Number(n || 0).toLocaleString("es-CO");
}
function fmtMoney(n) {
  return "$" + Number(n || 0).toLocaleString("es-CO", { maximumFractionDigits: 0 });
}
// (2026-09-06, a pedido de Fredy) Etiqueta + color de cada tipo de
// diferencia que puede salir en la Auditoria Busint vs Nomina -- ver el
// comentario junto a "discrepancias" en functions/index.js para el detalle
// de como se calcula cada tipo.
function infoTipoAuditoria(tipo) {
  const M = {
    falta_registrar: { texto: "Falta registrar", icono: "❌", color: C.red },
    sobre_registrado: { texto: "Sobre-registrado", icono: "⚠️", color: C.amber },
    sin_entrada_busint: { texto: "Sin entrada en Busint", icono: "🟣", color: C.violet },
    diferencia_valor: { texto: "Diferencia de valor", icono: "💲", color: C.blue },
    // (2026-09-18, a pedido de Fredy) Cantidad y valor coinciden, pero la
    // fecha real de Busint no es la misma con la que quedo registrado en
    // ATLAS -- caso real: lote 7301, DGM-512 (Busint el 15, Atlas el 16).
    fecha_no_coincide: { texto: "Fecha no coincide", icono: "📅", color: C.teal },
  };
  return M[tipo] || { texto: tipo, icono: "❓", color: C.slate };
}
// ─── UI ATOMS ─────────────────────────────────────────────────────────────────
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
  // Botón para agrandar la ventana a casi toda la pantalla (95vw/95vh) — se
  // aplica a TODAS las ventanas de Planeación porque todas pasan por este
  // mismo componente. Empieza en su tamaño normal; el usuario decide si la
  // quiere más grande.
  const [expandido, setExpandido] = useState(false);
  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.55)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
      onClick={onClose}
    >
      <div
        style={{
          background: C.white,
          borderRadius: 14,
          width: "100%",
          maxWidth: expandido ? "95vw" : width,
          maxHeight: expandido ? "95vh" : "90vh",
          height: expandido ? "95vh" : "auto",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 24px 80px rgba(26,26,46,0.18)",
          transition: "max-width 0.15s, height 0.15s",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ padding: "18px 24px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <span style={{ fontWeight: 800, fontSize: 16, color: C.ink }}>{title}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <button
              onClick={() => setExpandido((v) => !v)}
              title={expandido ? "Reducir ventana" : "Agrandar ventana"}
              style={{ background: "none", border: "none", fontSize: 18, cursor: "pointer", color: C.slate, lineHeight: 1 }}
            >
              {expandido ? "⤡" : "⤢"}
            </button>
            <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", color: C.slate, lineHeight: 1 }}>×</button>
          </div>
        </div>
        <div style={{ padding: 24, overflowY: "auto" }}>{children}</div>
      </div>
    </div>
  );
}
// ─── PANEL LATERAL Y PIEZAS PARA INGRESAR GASTOS Y VENTAS ──────────────────────────────────────────────
// (2026-11-07, a pedido de Fredy) Gastos y Ventas de «Costo real total» en tarjetas separadas, con acciones grandes, y el ingreso a mano
// en un panel lateral cómodo (valor grande, sugerencias de proveedor, soporte arrastrable, «Guardar y agregar otro»).
const quitarTildesProv = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const estiloInputPanel = { width: "100%", padding: "10px 12px", border: `1.5px solid ${C.border}`, borderRadius: 10, fontSize: 14, fontFamily: "inherit", boxSizing: "border-box", background: C.white, color: C.ink };
function PanelLateral({ titulo, subtitulo, onClose, pie, children }) {
  // Solo se cierra con ✕, Cancelar o Esc (no al tocar afuera) para no perder lo digitado por accidente.
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(26,26,46,0.4)", display: "flex", justifyContent: "flex-end" }}>
      <div role="dialog" aria-label={titulo} style={{ width: "min(460px, 100vw)", height: "100%", background: C.white, boxShadow: "-12px 0 32px rgba(26,26,46,0.18)", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "18px 20px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16, color: C.ink }}>{titulo}</div>
            {subtitulo && <div style={{ fontSize: 12, color: C.slate, marginTop: 3 }}>{subtitulo}</div>}
          </div>
          <button onClick={onClose} aria-label="Cerrar" style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", color: C.slate, lineHeight: 1 }}>×</button>
        </div>
        <div style={{ padding: "18px 20px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: 16 }}>{children}</div>
        {pie && <div style={{ padding: "14px 20px", borderTop: `1px solid ${C.border}`, background: C.canvas, display: "flex", gap: 10, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>{pie}</div>}
      </div>
    </div>
  );
}
function SeccionPanel({ children }) {
  return <div style={{ fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: C.slate, fontWeight: 800, marginBottom: -6 }}>{children}</div>;
}
function CampoPanel({ label, hint, children }) {
  return (
    <div>
      <label style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: C.slate, marginBottom: 5 }}>{label}</label>
      {children}
      {hint && <div style={{ fontSize: 11.5, color: C.slate, marginTop: 4, lineHeight: 1.4 }}>{hint}</div>}
    </div>
  );
}
// Valor en pesos grande: se escribe solo con números y se muestra con puntos de miles; el estado guarda solo los dígitos.
function InputValorPanel({ value, onChange }) {
  const n = Number(value);
  const texto = value === "" || !Number.isFinite(n) ? "" : n.toLocaleString("es-CO");
  return (
    <input
      inputMode="numeric"
      value={texto ? `$ ${texto}` : ""}
      placeholder="$ 0"
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      style={{ ...estiloInputPanel, fontSize: 22, fontWeight: 800, padding: "12px 14px" }}
    />
  );
}
function ZonaArchivoPanel({ archivo, onChange }) {
  const [encima, setEncima] = useState(false);
  const tomar = (f) => { if (f && (f.type === "application/pdf" || String(f.type).startsWith("image/"))) onChange(f); };
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setEncima(true); }}
      onDragLeave={() => setEncima(false)}
      onDrop={(e) => { e.preventDefault(); setEncima(false); tomar(e.dataTransfer.files?.[0]); }}
      style={{ display: "block", border: `2px dashed ${encima ? C.blue : C.seam}`, borderRadius: 12, padding: 14, textAlign: "center", fontSize: 12.5, color: C.slate, background: encima ? C.blueBg : C.canvas, cursor: "pointer" }}
    >
      {archivo ? (
        <span>📎 <strong style={{ color: C.ink }}>{archivo.name}</strong> <button type="button" onClick={(e) => { e.preventDefault(); onChange(null); }} style={{ border: "none", background: "none", color: C.red, fontWeight: 700, cursor: "pointer" }}>✕ quitar</button></span>
      ) : "📎 Arrastra la foto o el PDF aquí, o toca para elegir"}
      <input type="file" accept="application/pdf,image/*" style={{ display: "none" }} onChange={(e) => { tomar(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );
}
function AccionGrande({ icono, titulo, detalle, onClick, principal, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{ display: "flex", gap: 12, alignItems: "flex-start", textAlign: "left", padding: "13px 14px", borderRadius: 12, border: `1.5px solid ${principal ? C.ink : C.border}`, background: principal ? C.ink : C.white, color: principal ? C.white : C.ink, fontFamily: "inherit", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.6 : 1 }}
    >
      <span style={{ fontSize: 22, lineHeight: 1 }}>{icono}</span>
      <span>
        <span style={{ display: "block", fontWeight: 800, fontSize: 13.5 }}>{titulo}</span>
        <span style={{ display: "block", fontSize: 11.5, lineHeight: 1.4, marginTop: 2, color: principal ? "#CFCFE0" : C.slate }}>{detalle}</span>
      </span>
    </button>
  );
}
function TarjetaCC({ icono, titulo, subtitulo, chip, chipBg, chipColor, acciones, children }) {
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 14, background: C.white }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "16px 20px", borderBottom: `1px solid ${C.border}` }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 15, color: C.ink }}>{icono} {titulo}</div>
          {subtitulo && <div style={{ fontSize: 12, color: C.slate, marginTop: 2 }}>{subtitulo}</div>}
        </div>
        {chip && <span style={{ fontSize: 12, fontWeight: 700, borderRadius: 99, padding: "4px 11px", background: chipBg, color: chipColor }}>{chip}</span>}
      </div>
      {acciones && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12, padding: "16px 20px 6px" }}>{acciones}</div>}
      <div style={{ padding: "12px 20px 18px" }}>{children}</div>
    </div>
  );
}
function KPI({ icon, label, value, color, bg, sub, onClick }) {
  // `onClick` es opcional — si se pasa, la tarjeta se vuelve clicable (cursor,
  // hover, "Ver detalle →") sin afectar los usos existentes que no lo pasan.
  return (
    <div
      onClick={onClick}
      style={{
        background: bg || C.canvas, borderRadius: 12, padding: "16px 18px", border: `1px solid ${color}22`,
        cursor: onClick ? "pointer" : "default", transition: "transform 0.12s",
      }}
      onMouseEnter={onClick ? (e) => { e.currentTarget.style.transform = "translateY(-2px)"; } : undefined}
      onMouseLeave={onClick ? (e) => { e.currentTarget.style.transform = "none"; } : undefined}
    >
      <div style={{ fontSize: 22, marginBottom: 4 }}>{icon}</div>
      <div style={{ fontSize: 22, fontWeight: 900, color, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 11, color: C.slate, marginTop: 4, fontWeight: 600 }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color, fontWeight: 700, marginTop: 2 }}>{sub}</div>}
      {onClick && <div style={{ fontSize: 10, color: C.blue, fontWeight: 700, marginTop: 6 }}>Ver detalle →</div>}
    </div>
  );
}
function EstadoBadge({ estado }) {
  if (!estado) return <span style={{ color: C.slate }}>—</span>;
  const map = {
    VENCIDO: { bg: C.redBg, color: C.red },
    URGENTE: { bg: C.amberBg, color: C.amber },
    "EN TIEMPO": { bg: C.greenBg, color: C.green },
    CUMPLIDO: { bg: C.greenBg, color: C.green },
    PENDIENTE: { bg: C.blueBg, color: C.blue },
    PROGRAMADO: { bg: C.blueBg, color: C.blue },
  };
  const s = map[estado] || { bg: C.canvas, color: C.slate };
  return (
    <span style={{ padding: "2px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: s.bg, color: s.color, whiteSpace: "nowrap" }}>
      {estado}
    </span>
  );
}
// (2026-09-28, a pedido de Fredy) Avatar con inicial + color por nombre --
// para las tarjetas por trabajador del Programador de Procesos (ver
// ProgramadorProcesosView más abajo). Mismo color siempre para el mismo
// nombre, sin necesidad de guardar nada nuevo.
const COLORES_AVATAR_PROGRAMADOR = [C.violet, C.blue, C.green, C.amber, C.teal, C.red];
function AvatarIniciales({ nombre }) {
  const texto = nombre || "?";
  const inicial = texto.trim().charAt(0).toUpperCase() || "?";
  let hash = 0;
  for (let i = 0; i < texto.length; i++) hash = (hash * 31 + texto.charCodeAt(i)) % 997;
  const color = COLORES_AVATAR_PROGRAMADOR[Math.abs(hash) % COLORES_AVATAR_PROGRAMADOR.length];
  return (
    <div style={{ width: 32, height: 32, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 800, fontSize: 13, flexShrink: 0, background: color }}>
      {inicial}
    </div>
  );
}
function UbicacionBadge({ ubicacion }) {
  const map = {
    Corte: { bg: C.blueBg, color: C.blue },
    BMP: { bg: C.amberBg, color: C.amber },
    Planta: { bg: C.greenBg, color: C.green },
    Semiterminado: { bg: C.violetBg, color: C.violet },
    BPT: { bg: C.blueBg, color: C.blue },
  };
  const s = map[ubicacion] || { bg: C.canvas, color: C.slate };
  return (
    <span style={{ padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 800, background: s.bg, color: s.color, whiteSpace: "nowrap" }}>
      {ubicacion}
    </span>
  );
}
// ─── PARSEO DE HOJA1 ───────────────────────────────────────────────────────────
// Hoja1 viene de un ERP: cada lote aparece en 2 filas — una fila de PEDIDO
// (col B>0, trae Fecha Entrega Pedido en D) y una fila de INVENTARIO (col B=0,
// trae planta, inventarios y Fecha Entrega Conf). Se lee por posición de
// columna (letra de Excel), no por nombre de encabezado, porque hay 15
// bloques de proceso con encabezados repetidos (Proceso1..Proceso15, etc).
function colIdx(letter) {
  let n = 0;
  for (let i = 0; i < letter.length; i++) n = n * 26 + (letter.charCodeAt(i) - 64);
  return n - 1;
}
const NOMBRE_COLS = ["AK", "AQ", "AU", "AZ", "BE", "BJ", "BO", "BT", "BY", "CD", "CI", "CN", "CS", "CX", "DC"];
const SALIDA_COLS = ["AN", "AR", "AW", "BB", "BG", "BL", "BQ", "BV", "CA", "CF", "CK", "CP", "CU", "CZ", "DE"];
const ENTREGA_COLS = ["AO", "AS", "AX", "BC", "BH", "BM", "BR", "BW", "CB", "CG", "CL", "CQ", "CV", "DA", "DF"];
const PLANTA_YANKO = "INDUSTRIAS YANKO MODULO CENTRO";
function esFechaValida(v) {
  return v instanceof Date && !isNaN(v.getTime());
}
function dateToISO(d) {
  if (!esFechaValida(d)) return null;
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
// Parsea un texto ISO (YYYY-MM-DD) a Date en hora LOCAL — `new Date(iso)`
// lo interpreta en UTC y puede correrse un día según la zona horaria del
// navegador; esto evita ese corrimiento. Se usa al recalcular
// semanaEntregaISO cuando se refresca el inventario desde Busint.
function isoToLocalDate(iso) {
  if (!iso) return null;
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}
function fmtFecha(d) {
  if (!esFechaValida(d)) return "";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}
function fmtFechaISO(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
// Fecha + hora de actualización de una carga (a partir de su `creadoEn`,
// timestamp ISO completo con hora, a diferencia de `fecha` que solo trae el
// día). Si por alguna razón una carga vieja no tiene `creadoEn`, no rompe —
// simplemente no muestra hora.
function fmtFechaHora(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const fecha = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  const hora = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${fecha} ${hora}`;
}
function lunesDeSemana(fecha) {
  if (!esFechaValida(fecha)) return null;
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  const isoDow = d.getDay() === 0 ? 7 : d.getDay();
  d.setDate(d.getDate() - (isoDow - 1));
  return d;
}
// Días entre hoy y una fecha ISO (YYYY-MM-DD), comparando por fecha local
// (evita el corrimiento de un día que da comparar vía toISOString/UTC).
function diasEntre(fechaISO) {
  if (!fechaISO) return null;
  const [y, m, d] = fechaISO.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const hoy = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - hoy) / 86400000);
}
function estadoDe(dias) {
  if (dias === null || dias === undefined) return "";
  if (dias < 0) return "VENCIDO";
  if (dias <= 7) return "URGENTE";
  return "EN TIEMPO";
}
// Encuentra en qué bloque de proceso (de los 15) quedó el lote: si hay algún
// bloque con salida pero sin entrega (pendiente), toma el de salida más
// reciente entre los pendientes; si hay empate prefiere "TERMINACION", si no
// el último. Si no hay ningún pendiente, toma el bloque con la salida más
// reciente de todos (mismo criterio de empate).
function calcularProcesoDondeQuedo(procesos, unidadesFueraDeBodega) {
  if (!(unidadesFueraDeBodega > 0)) return { proceso: "", planta: "", ultimaSalida: null, sinSalida: true };
  const pend = procesos.map((p) => (esFechaValida(p.salida) && !esFechaValida(p.entrega) ? p.salida : null));
  const pendValidas = pend.filter(esFechaValida);
  const mp = pendValidas.length ? new Date(Math.max(...pendValidas.map((d) => d.getTime()))) : null;
  const sals = procesos.map((p) => p.salida);
  const salsValidas = sals.filter(esFechaValida);
  const maxSal = salsValidas.length ? new Date(Math.max(...salsValidas.map((d) => d.getTime()))) : null;
  const base = mp ? pend : sals;
  const baseValidas = base.filter(esFechaValida);
  const mx = baseValidas.length ? new Date(Math.max(...baseValidas.map((d) => d.getTime()))) : null;
  let proceso = "", planta = "";
  if (mx) {
    const tieIdx = [];
    base.forEach((v, i) => {
      if (esFechaValida(v) && v.getTime() === mx.getTime()) tieIdx.push(i);
    });
    const termIdx = tieIdx.find((i) => procesos[i].nombre === "TERMINACION");
    const pos = termIdx !== undefined ? termIdx : tieIdx[tieIdx.length - 1];
    proceso = pos !== undefined ? procesos[pos].nombre || "" : "";
    planta = pos !== undefined ? procesos[pos].planta || "" : "";
  }
  const ultimaSalida = mp || maxSal || null;
  return { proceso, planta, ultimaSalida, sinSalida: !mp && !maxSal };
}
// (2026-09-09, a pedido de Fredy) Plantas propias vs externas/contratistas
// para el proceso donde quedó represado un lote -- mismo concepto que ya
// existe para Nómina (CODPLANTAS_PROPIAS en functions/index.js), pero acá
// se identifica por NOMBRE porque es lo único que trae, por proceso, el
// catálogo de Busint (ApiGen_PanelControlFlujoOperacional): no expone el
// Codplanta numérico a este nivel. Confirmado con Fredy: "SUBLIMACION
// IND-YKO" (código 1018 en Busint) es planta PROPIA, no contratista --
// agregar acá cualquier otra planta propia que aparezca represada.
const PLANTAS_PROCESO_PROPIAS = new Set(["SUBLIMACION IND-YKO"]);
function plantaProcesoEsPropia(nombrePlanta) {
  return PLANTAS_PROCESO_PROPIAS.has(String(nombrePlanta || "").trim().toUpperCase());
}
// Agrupa las filas crudas de Hoja1 (2 por lote) en un objeto por lote, con
// todas las columnas de apoyo (DN, DO, DR, DS, DT, DU, DV, DW, DX) ya
// calculadas. Los campos de fecha se guardan como texto ISO (YYYY-MM-DD) —
// los "días restantes"/"estado" NO se guardan aquí porque dependen de la
// fecha en que se mire el informe, se calculan al momento de generar cada
// reporte con diasEntre()/estadoDe().
function agruparLotes(rows) {
  const A = colIdx("A"), B = colIdx("B"), D = colIdx("D"), F = colIdx("F"),
    H = colIdx("H"), N = colIdx("N"), S = colIdx("S"), U = colIdx("U"),
    V = colIdx("V"), X = colIdx("X"), Z = colIdx("Z"), AA = colIdx("AA"), AC = colIdx("AC"),
    AF = colIdx("AF"), AG = colIdx("AG"), AJ = colIdx("AJ");
  const grupos = new Map();
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const numLote = row[A];
    if (numLote === null || numLote === undefined || numLote === "") continue;
    if (!grupos.has(numLote)) grupos.set(numLote, []);
    grupos.get(numLote).push(row);
  }
  const lotes = [];
  grupos.forEach((filas, numLote) => {
    const filaInv = filas.find((f) => !(Number(f[B]) > 0)) || filas[0];
    const filasPedido = filas.filter((f) => Number(f[B]) > 0);
    const numPedido = filasPedido.length ? Math.max(...filasPedido.map((f) => Number(f[B]) || 0)) : 0;
    const fechasEntregaPedido = filasPedido.map((f) => f[D]).filter(esFechaValida);
    const fechaEntregaPedido = fechasEntregaPedido.length ? new Date(Math.max(...fechasEntregaPedido.map((d) => d.getTime()))) : null;
    const filaCliente = filas.find((f) => f[F] !== null && f[F] !== undefined && f[F] !== "");
    const nombreCliente = filaCliente ? String(filaCliente[F]) : "(Sin cliente)";
    const referencia = filaInv[H] ?? (filasPedido[0] ? filasPedido[0][H] : "") ?? "";
    const categoria = filaInv[N] ?? (filasPedido[0] ? filasPedido[0][N] : "") ?? "";
    const fechaCorte = filaInv[S];
    const cantCortada = Number(filaInv[U]) || 0;
    const invCorte = Number(filaInv[V]) || 0;
    const invBMP = Number(filaInv[X]) || 0;
    const invPlanta = Number(filaInv[Z]) || 0;
    const nombrePlanta = filaInv[AA] || "";
    const fechaEntregaConf = filaInv[AC];
    const fechaEntBPT = filaInv[AF];
    const invBPT = Number(filaInv[AG]) || 0;
    const invSemiterminado = Number(filaInv[AJ]) || 0;
    const procesos = NOMBRE_COLS.map((nc, i) => ({
      nombre: filaInv[colIdx(nc)] || "",
      salida: filaInv[colIdx(SALIDA_COLS[i])],
      entrega: filaInv[colIdx(ENTREGA_COLS[i])],
    }));
    const { proceso: procesoDondeQuedo, ultimaSalida, sinSalida } = calcularProcesoDondeQuedo(procesos, invSemiterminado);
    let ultimaSalidaTexto = "";
    if (invSemiterminado > 0) ultimaSalidaTexto = sinSalida ? "Sin salida" : fmtFecha(ultimaSalida);
    const clienteAgrupado =
      nombreCliente === "KAMILA GROUP SAS-KAMILA COLOMBIA" || nombreCliente === "KAMILA VENEZUELA-KAMILA VENEZUELA"
        ? "KAMILA (COLOMBIA + VENEZUELA)"
        : nombreCliente;
    let ubicacionActual = "Sin inventario", unidadesUbicacion = 0;
    if (invBPT > 0) { ubicacionActual = "BPT"; unidadesUbicacion = invBPT; }
    else if (invSemiterminado > 0) { ubicacionActual = "Semiterminado"; unidadesUbicacion = invSemiterminado; }
    else if (invPlanta > 0) { ubicacionActual = "Planta"; unidadesUbicacion = invPlanta; }
    else if (invBMP > 0) { ubicacionActual = "BMP"; unidadesUbicacion = invBMP; }
    else if (invCorte > 0) { ubicacionActual = "Corte"; unidadesUbicacion = invCorte; }
    const semanaEntregaISO = invPlanta > 0 ? dateToISO(lunesDeSemana(fechaEntregaConf)) : null;
    lotes.push({
      numLote: Number(numLote),
      numPedido,
      referencia: String(referencia ?? ""),
      categoria: String(categoria ?? ""),
      nombreCliente,
      clienteAgrupado,
      nombrePlanta: String(nombrePlanta ?? ""),
      fechaCorteISO: dateToISO(fechaCorte),
      cantCortada,
      invCorte,
      invBMP,
      invPlanta,
      invBPT,
      invSemiterminado,
      fechaEntregaConfISO: dateToISO(fechaEntregaConf),
      fechaEntBPTISO: dateToISO(fechaEntBPT),
      fechaEntregaPedidoISO: dateToISO(fechaEntregaPedido),
      procesoDondeQuedo,
      ultimaSalidaTexto,
      semanaEntregaISO,
      ubicacionActual,
      unidadesUbicacion,
    });
  });
  return lotes;
}
// Toma los lotes ya normalizados que devuelve getCargaPlaneacionDesdeBusintGen
// (campos crudos + `procesos` con fechas en texto ISO) y les aplica EXACTAMENTE
// el mismo cálculo de campos derivados que agruparLotes() aplica a una Hoja1
// subida a mano (clienteAgrupado, ubicacionActual, unidadesUbicacion,
// semanaEntregaISO, procesoDondeQuedo, ultimaSalidaTexto) — así el resto de
// Planeación (Mi Día, Informes, etc.) no necesita saber si el lote vino de un
// Excel o de Busint, ve la misma forma de objeto en los dos casos.
function construirLotesDesdeBusintGen(filasBusint) {
  return (filasBusint || []).map((f) => {
    const procesos = (f.procesos || []).map((p) => ({
      nombre: p.nombre || "",
      planta: p.planta || "",
      salida: isoToLocalDate(p.fechaSalida),
      entrega: isoToLocalDate(p.fechaEntrada),
      inventario: Number(p.inventario) || 0,
    }));
    // (2026-09-09, a pedido de Fredy) Busint separa "Semiterminado" (en una
    // bodega propia) de "Inv Proceso" (afuera, en alguno de los 15 procesos
    // con nombre -- incluye plantas externas como Sublimación/1018). Para
    // Atlas los dos son lo mismo: trabajo que todavía no volvió, así que se
    // suman acá una sola vez -- de ahí en adelante todo el archivo sigue
    // viendo un solo "invSemiterminado", sin tener que tocar cada reporte.
    const invSemiterminadoRaw = Number(f.invSemiterminado) || 0;
    const invProcesoRaw = Number(f.invProceso) || 0;
    // (2026-09-10, a pedido de Fredy, caso lote 7259) Si los dos números son
    // EXACTAMENTE iguales, es casi seguro que Busint esté reportando el mismo
    // trabajo represado dos veces (una vez en su bodega general de
    // Semiterminado y otra en el proceso con nombre donde quedó) -- que
    // coincidan hasta la unidad por pura casualidad, si de verdad fueran dos
    // partes distintas del lote, es prácticamente imposible. Si son
    // distintos, SÍ se suman (reparto real: una parte en la bodega general,
    // otra afuera en un proceso -- ver conversación con Fredy).
    const invSemiterminadoTotal = invSemiterminadoRaw === invProcesoRaw ? invSemiterminadoRaw : invSemiterminadoRaw + invProcesoRaw;
    const { proceso: procesoDondeQuedo, planta: procesoDondeQuedoPlanta, ultimaSalida, sinSalida } = calcularProcesoDondeQuedo(procesos, invSemiterminadoTotal);
    let ultimaSalidaTexto = "";
    if (invSemiterminadoTotal > 0) ultimaSalidaTexto = sinSalida ? "Sin salida" : fmtFecha(ultimaSalida);
    // (2026-08-29) Ver comentario arriba: se guardan las fechas de cada
    // proceso ya como texto (no como Date) para que sobrevivan el viaje por
    // Firestore igual que ultimaSalidaTexto.
    const procesosParaGuardar = procesos.map((p) => ({
      nombre: p.nombre,
      planta: p.planta,
      inventario: p.inventario,
      salidaTexto: esFechaValida(p.salida) ? fmtFecha(p.salida) : "",
      entregaTexto: esFechaValida(p.entrega) ? fmtFecha(p.entrega) : "",
    }));
    const clienteAgrupado =
      f.nombreCliente === "KAMILA GROUP SAS-KAMILA COLOMBIA" || f.nombreCliente === "KAMILA VENEZUELA-KAMILA VENEZUELA"
        ? "KAMILA (COLOMBIA + VENEZUELA)"
        : f.nombreCliente;
    let ubicacionActual = "Sin inventario", unidadesUbicacion = 0;
    if (f.invBPT > 0) { ubicacionActual = "BPT"; unidadesUbicacion = f.invBPT; }
    else if (invSemiterminadoTotal > 0) { ubicacionActual = "Semiterminado"; unidadesUbicacion = invSemiterminadoTotal; }
    else if (f.invPlanta > 0) { ubicacionActual = "Planta"; unidadesUbicacion = f.invPlanta; }
    else if (f.invBMP > 0) { ubicacionActual = "BMP"; unidadesUbicacion = f.invBMP; }
    else if (f.invCorte > 0) { ubicacionActual = "Corte"; unidadesUbicacion = f.invCorte; }
    const semanaEntregaISO = f.invPlanta > 0 ? dateToISO(lunesDeSemana(isoToLocalDate(f.fechaEntregaConfISO))) : null;
    return {
      numLote: f.numLote,
      numPedido: f.numPedido,
      referencia: f.referencia,
      categoria: f.categoria,
      linea: f.linea,
      nombreCliente: f.nombreCliente,
      clienteAgrupado,
      nombrePlanta: f.nombrePlanta,
      fechaCorteISO: f.fechaCorteISO,
      cantCortada: f.cantCortada,
      invCorte: f.invCorte,
      invBMP: f.invBMP,
      invPlanta: f.invPlanta,
      invBPT: f.invBPT,
      invSemiterminado: invSemiterminadoTotal,
      fechaEntregaConfISO: f.fechaEntregaConfISO,
      fechaEntBPTISO: f.fechaEntBPTISO,
      fechaEntregaPedidoISO: f.fechaEntregaPedidoISO,
      procesoDondeQuedo,
      procesoDondeQuedoPlanta,
      ultimaSalidaTexto,
      semanaEntregaISO,
      ubicacionActual,
      unidadesUbicacion,
      procesos: procesosParaGuardar,
    };
  });
}
async function parsePlantaInformes(file) {
  const XLSX = await import("xlsx");
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  const sheetName = wb.SheetNames.find((n) => n.toLowerCase() === "hoja1") || wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  return agruparLotes(rows);
}
// ─── GENERADORES DE INFORMES ───────────────────────────────────────────────────
// Dashboard "Informe de Seguimiento": además del detalle plano por lote,
// agrupa por "Proceso Donde Quedó" para dar un resumen con lotes/unidades/%
// de unidades por proceso, y los totales generales — igual al formato que se
// arma a mano en la hoja de cálculo (dashboard de seguimiento semiterminado).
function generarSeguimientoSemiterminado(lotes) {
  const filas = lotes
    .filter((l) => l.invSemiterminado > 0)
    .map((l) => ({
      numLote: l.numLote,
      referencia: l.referencia,
      categoria: l.categoria,
      unidades: l.invSemiterminado,
      procesoDondeQuedo: l.procesoDondeQuedo || "(Sin proceso)",
      planta: l.procesoDondeQuedoPlanta || "",
      ultimaSalida: l.ultimaSalidaTexto,
      nombreCliente: l.nombreCliente || "(Sin cliente)",
    }))
    .sort((a, b) => a.procesoDondeQuedo.localeCompare(b.procesoDondeQuedo) || a.numLote - b.numLote);
  const totalLotes = filas.length;
  const totalUnidades = filas.reduce((s, f) => s + f.unidades, 0);
  const grupos = new Map();
  filas.forEach((f) => {
    if (!grupos.has(f.procesoDondeQuedo)) grupos.set(f.procesoDondeQuedo, { lotes: 0, unidades: 0 });
    const g = grupos.get(f.procesoDondeQuedo);
    g.lotes += 1;
    g.unidades += f.unidades;
  });
  const resumen = [...grupos.entries()]
    .map(([proceso, g]) => ({
      proceso,
      lotes: g.lotes,
      unidades: g.unidades,
      pct: totalUnidades > 0 ? g.unidades / totalUnidades : 0,
    }))
    .sort((a, b) => b.unidades - a.unidades);
  // Resumen por Cliente + Proceso Donde Quedó: mismas métricas que el
  // resumen por proceso (lotes/unidades/% de unidades), pero desglosado
  // también por cliente — para ver, por ejemplo, cuántas unidades de KAMILA
  // están detenidas en TERMINACION vs. las de otro cliente.
  const gruposCliente = new Map();
  filas.forEach((f) => {
    const clave = `${f.nombreCliente}||${f.procesoDondeQuedo}`;
    if (!gruposCliente.has(clave)) {
      gruposCliente.set(clave, { cliente: f.nombreCliente, proceso: f.procesoDondeQuedo, lotes: 0, unidades: 0 });
    }
    const g = gruposCliente.get(clave);
    g.lotes += 1;
    g.unidades += f.unidades;
  });
  const resumenPorCliente = [...gruposCliente.values()]
    .map((g) => ({ ...g, pct: totalUnidades > 0 ? g.unidades / totalUnidades : 0 }))
    .sort((a, b) => a.cliente.localeCompare(b.cliente) || b.unidades - a.unidades);
  return { filas, resumen, resumenPorCliente, totalLotes, totalUnidades, procesosDistintos: resumen.length };
}
// Compartido por En Planta / Por Cliente / Cliente Agrupado — solo cambia el
// campo por el que se agrupa (planta, cliente, o cliente agrupado KAMILA).
function generarAgrupadoPlanta(lotes, campoAgrupador) {
  const filas = lotes
    .filter((l) => l.invPlanta > 0)
    .map((l) => ({
      grupo: l[campoAgrupador] || "(Sin dato)",
      categoria: l.categoria,
      numLote: l.numLote,
      referencia: l.referencia,
      cantidad: l.invPlanta,
      fechaEntregaConf: l.fechaEntregaConfISO,
      diasParaEntrega: diasEntre(l.fechaEntregaConfISO),
    }))
    .sort((a, b) => a.grupo.localeCompare(b.grupo) || a.categoria.localeCompare(b.categoria));
  const gruposUnicos = [...new Set(filas.map((f) => f.grupo))].sort((a, b) => a.localeCompare(b));
  const resumen = gruposUnicos.map((g) => {
    const deGrupo = filas.filter((f) => f.grupo === g);
    return { grupo: g, lotes: deGrupo.length, unidades: deGrupo.reduce((s, f) => s + f.cantidad, 0) };
  });
  const totalLotes = resumen.reduce((s, r) => s + r.lotes, 0);
  const totalUnidades = resumen.reduce((s, r) => s + r.unidades, 0);
  return { filas, resumen, totalLotes, totalUnidades };
}
// (2026-10-21, a pedido de Fredy) UNA SOLA FECHA con Planta: si el lote ya está programado en
// Planta → Programación Diaria (colección planta_programacion, estado "pendiente"), el cronograma usa
// ESA fecha comprometida. Si no está programado, sigue con la "Fecha Entrega Conf" de la Hoja1 y se
// marca como "sin programar".
function generarCronograma(lotes, programacionPlanta) {
  const progPorLote = new Map();
  (programacionPlanta || [])
    .filter((p) => p.estado !== "cumplido" && p.fechaEnviado)
    .forEach((p) => {
      const prev = progPorLote.get(Number(p.numLote));
      if (!prev || String(p.creadoEn || "") > String(prev.creadoEn || "")) progPorLote.set(Number(p.numLote), p);
    });
  const enPlanta = lotes.filter((l) => l.invPlanta > 0);
  const semanaDe = (l) => {
    const prog = progPorLote.get(Number(l.numLote));
    if (prog) return dateToISO(lunesDeSemana(isoToLocalDate(prog.fechaEnviado)));
    return l.semanaEntregaISO;
  };
  const filas = enPlanta
    .filter((l) => semanaDe(l))
    .map((l) => {
      const prog = progPorLote.get(Number(l.numLote));
      return {
        numLote: l.numLote,
        referencia: l.referencia,
        planta: l.nombrePlanta || "(Sin planta)",
        categoria: l.categoria,
        unidades: l.invPlanta,
        semana: semanaDe(l),
        // Fecha exacta del lote (no solo el lunes de su semana) — se usa en el detalle emergente
        // al hacer clic en una semana. Programada en Planta tiene prioridad sobre la de la Hoja1.
        fechaEntregaConf: prog ? prog.fechaEnviado : l.fechaEntregaConfISO,
        origen: prog ? "programada" : "hoja1",
        prioridad: prog?.prioridad || null,
      };
    })
    .sort((a, b) => a.planta.localeCompare(b.planta) || a.categoria.localeCompare(b.categoria) || a.numLote - b.numLote);
  const sinSemana = enPlanta.filter((l) => !semanaDe(l));
  const semanas = [...new Set(filas.map((f) => f.semana))].sort();
  return { filas, semanas, sinSemana, nProgramadas: filas.filter((f) => f.origen === "programada").length, nSinProgramar: filas.filter((f) => f.origen !== "programada").length };
}
function generarPorPedido(lotes) {
  return [...lotes]
    .sort((a, b) => a.numPedido - b.numPedido || a.numLote - b.numLote)
    .map((l) => {
      const dias = diasEntre(l.fechaEntregaPedidoISO);
      return {
        numPedido: l.numPedido,
        numLote: l.numLote,
        referencia: l.referencia,
        categoria: l.categoria,
        nombrePlanta: l.nombrePlanta || "",
        ubicacionActual: l.ubicacionActual,
        unidades: l.unidadesUbicacion,
        fechaEntregaConf: l.fechaEntregaConfISO,
        fechaEntregaPedido: l.fechaEntregaPedidoISO,
        diasRestantes: dias,
        estado: estadoDe(dias),
      };
    });
}
function generarBMP(lotes) {
  return lotes
    .filter((l) => l.invBMP > 0)
    .map((l) => ({
      categoria: l.categoria,
      cliente: l.nombreCliente,
      referencia: l.referencia,
      numLote: l.numLote,
      numPedido: l.numPedido,
      cantidadBMP: l.invBMP,
      fechaCorte: l.fechaCorteISO,
      diasParaCorte: diasEntre(l.fechaCorteISO),
      fechaEntregaPedido: l.fechaEntregaPedidoISO,
      diasRestantesPedido: diasEntre(l.fechaEntregaPedidoISO),
    }))
    .sort((a, b) => a.categoria.localeCompare(b.categoria) || a.cliente.localeCompare(b.cliente));
}
// (2026-11-24, a pedido de Fredy) Fecha REAL de entrada a BPT de un lote:
// la que registra Terminación al entregar el lote (fecha de entrada del
// proceso TERMINACION en Busint -- misma señal que ya usa ATLAS para dar un
// lote por terminado). Los procesos pueden venir como Date (recién leídos)
// o como texto dd/mm/aaaa (ya guardados en la carga). Si el lote no trae
// fecha de Terminación (ej. Hoja1 manual), cae a "Fecha Ent BPT" y se marca
// como estimada para distinguirla.
function aISODeProceso(v) {
  if (esFechaValida(v)) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  const m = typeof v === "string" ? v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/) : null;
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}
function fechaRealEntBPT(l) {
  const term = (l?.procesos || []).find((p) =>
    String(p?.nombre || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase().startsWith("TERMINACION")
  );
  const real = term ? aISODeProceso(term.entrega) || aISODeProceso(term.entregaTexto) : null;
  if (real) return { iso: real, estimada: false };
  return { iso: l?.fechaEntBPTISO || null, estimada: !!l?.fechaEntBPTISO };
}
// Informe "BPT": lotes que ya están en Bodega de Producto Terminado
// (invBPT > 0), agrupados por cliente, con los días transcurridos desde que
// Terminación los entregó a BPT (fecha real; ver fechaRealEntBPT).
function generarBPT(lotes) {
  const filas = lotes
    .filter((l) => l.invBPT > 0)
    .map((l) => {
      const fe = fechaRealEntBPT(l);
      return {
        cliente: l.nombreCliente || "(Sin cliente)",
        numLote: l.numLote,
        referencia: l.referencia,
        categoria: l.categoria,
        cantidad: l.invBPT,
        fechaEntBPT: fe.iso,
        fechaEstimada: fe.estimada,
        diasEnBPT: fe.iso ? -diasEntre(fe.iso) : null,
      };
    })
    .sort((a, b) => (b.diasEnBPT ?? -Infinity) - (a.diasEnBPT ?? -Infinity) || a.cliente.localeCompare(b.cliente));
  const clientesUnicos = [...new Set(filas.map((f) => f.cliente))].sort((a, b) => a.localeCompare(b));
  const resumen = clientesUnicos.map((c) => {
    const deCliente = filas.filter((f) => f.cliente === c);
    return { cliente: c, lotes: deCliente.length, unidades: deCliente.reduce((s, f) => s + f.cantidad, 0) };
  });
  const totalLotes = filas.length;
  const totalUnidades = filas.reduce((s, f) => s + f.cantidad, 0);
  return { filas, resumen, totalLotes, totalUnidades };
}
function generarProgramacionYanko(lotes) {
  const filas = lotes
    .filter((l) => l.nombrePlanta === PLANTA_YANKO && l.invPlanta > 0)
    .map((l) => ({
      categoria: l.categoria,
      numPedido: l.numPedido,
      numLote: l.numLote,
      referencia: l.referencia,
      cantidad: l.invPlanta,
      fechaEntregaPedido: l.fechaEntregaPedidoISO,
      diasRestantes: diasEntre(l.fechaEntregaPedidoISO),
    }))
    .sort((a, b) => a.categoria.localeCompare(b.categoria) || (a.fechaEntregaPedido || "").localeCompare(b.fechaEntregaPedido || ""));
  const kamilaLotes = lotes.filter((l) => l.clienteAgrupado === "KAMILA (COLOMBIA + VENEZUELA)" && (l.invPlanta > 0 || l.invBMP > 0));
  const categorias = [...new Set(kamilaLotes.map((l) => l.categoria))].sort();
  const comparacion = categorias.map((cat) => {
    const planta = kamilaLotes.filter((l) => l.categoria === cat && l.invPlanta > 0);
    const bmp = kamilaLotes.filter((l) => l.categoria === cat && l.invBMP > 0);
    const plantaUnid = planta.reduce((s, l) => s + l.invPlanta, 0);
    const bmpUnid = bmp.reduce((s, l) => s + l.invBMP, 0);
    return { categoria: cat, plantaUnid, plantaLotes: planta.length, bmpUnid, bmpLotes: bmp.length, total: plantaUnid + bmpUnid };
  });
  return { filas, comparacion };
}
// "Mi Día" — Planeadora. Motor de prioridad compartido: cada tabla se ordena
// por días restantes hasta la Fecha Entrega Pedido (fechaEntregaPedidoISO),
// no por importancia arbitraria del área — así lo pidió el usuario ("es que
// al final nos llegue a cumplir los pedidos"). Los mismos criterios se
// reutilizarán para los "Mi Día" de Anny Beltrán (Terminación) y Sarai
// Méndez (Termofijación) más adelante.
function generarMiDiaPlaneadora(lotes, reporteBMP, programacionBMP) {
  // Plantas: el vencimiento se mide contra la Fecha Entrega CONF (la fecha
  // real comprometida, fechaEntregaConfISO) y no contra la Fecha Entrega
  // Pedido — así lo pidió el usuario, porque la de Pedido es orientativa y
  // la que de verdad se debe cumplir es la Conf.
  const plantasIncumpliendo = lotes
    .filter((l) => l.invPlanta > 0)
    .map((l) => {
      const dias = diasEntre(l.fechaEntregaConfISO);
      return {
        numLote: l.numLote,
        numPedido: l.numPedido,
        referencia: l.referencia,
        categoria: l.categoria,
        cliente: l.nombreCliente,
        planta: l.nombrePlanta || "(Sin planta)",
        cantidad: l.invPlanta,
        fechaEntregaConf: l.fechaEntregaConfISO,
        diasRestantes: dias,
        estado: estadoDe(dias),
      };
    })
    .sort((a, b) => (a.diasRestantes ?? Infinity) - (b.diasRestantes ?? Infinity));
  // BMP pendiente de programar hacia planta: lotes de reporteBMP cuyo
  // numLote todavía no tiene una fila en planeacion_programacion_bmp.
  const numLotesProgramados = new Set(programacionBMP.map((p) => p.numLote));
  const bmpPendiente = reporteBMP
    .filter((f) => !numLotesProgramados.has(f.numLote))
    .map((f) => ({ ...f, estado: estadoDe(f.diasRestantesPedido) }))
    .sort((a, b) => (a.diasRestantesPedido ?? Infinity) - (b.diasRestantesPedido ?? Infinity));
  return { plantasIncumpliendo, bmpPendiente };
}
// Lotes que las plantas deben ENTREGAR hoy, según la Fecha Entrega Conf. que
// ya viene en el propio archivo de Hoja1 (no la programación manual de BMP →
// Planta) — un lote en planta (invPlanta > 0) cuya fechaEntregaConfISO es
// hoy.
function generarLotesRecibirHoy(lotes) {
  const hoy = today();
  return lotes
    .filter((l) => l.invPlanta > 0 && l.fechaEntregaConfISO === hoy)
    .map((l) => ({
      numLote: l.numLote,
      numPedido: l.numPedido,
      referencia: l.referencia,
      categoria: l.categoria,
      cliente: l.nombreCliente,
      planta: l.nombrePlanta || "(Sin planta)",
      cantidad: l.invPlanta,
      fechaEntregaConf: l.fechaEntregaConfISO,
    }))
    .sort((a, b) => (a.planta || "").localeCompare(b.planta || ""));
}
// Programación de mesones de HOY, leída de Corte (corte_programacion) sin
// escribir nada — Planeación solo la muestra. Resuelve nombres de
// planta/mesón desde corte_config/main (ahí se guardan por id).
function generarMesonesHoy(programacionCorte, corteConfig, bloqueosMeson) {
  const hoy = today();
  // OJO: en Corte, `corte_programacion.planta` guarda el NOMBRE de la
  // planta (no un id — ver el selector "Planta" en modulo-corte.jsx, que
  // usa p.nombre como value), así que el cruce tiene que ser por nombre. El
  // mesón sí es un id real (scoped dentro de cada planta), por eso ese
  // cruce sigue siendo por `m.id === p.meson`. Lo mismo aplica a
  // `corte_bloqueos_meson.planta` (también guarda nombre, ver
  // guardarBloqueoMeson en modulo-corte.jsx).
  const plantasMap = new Map((corteConfig?.plantas || []).map((p) => [p.nombre, p]));
  const cortes = (programacionCorte || [])
    .filter((p) => p.fechaProgramada === hoy)
    .map((p) => {
      const planta = plantasMap.get(p.planta);
      const meson = planta?.mesones?.find((m) => m.id === p.meson);
      return {
        id: p.id,
        esBloqueo: false,
        referencia: p.ref,
        numPedido: p.numero,
        cliente: p.cliente,
        cantidad: p.cantidadProgramada,
        planta: planta?.nombre || (p.planta ? "(sin nombre)" : "Sin asignar"),
        meson: meson?.nombre || (p.meson ? "(sin nombre)" : "Sin asignar"),
        cortador: p.cortador || "Sin asignar",
        horaInicioEstimada: p.horaInicioEstimada || "",
        horaFinEstimada: p.horaFinEstimada || "",
        // (2026-11-19) para el promedio por tela de la ventana «Programación de mesones — hoy»
        tipoTela: p.tipoTela || "",
        numeroCorte: p.numeroCorte || "",
        color: p.descripcion || p.color || "",
        metros: p.metrosTendido || 0,
        estado: p.aprobado ? "Aprobado" : p.etapa === "programacion_hecha" ? "Programado" : "Por programar mesón",
      };
    });
  // Bloqueos de espacio (recuperación de telas, etc.) reservados desde
  // Corte → Disponibilidad de Mesones — se muestran aquí igual que un corte
  // más para que la Planeadora vea el mesón ocupado, pero no cuentan como
  // corte programado (no suman a "cortes programados" en ningún KPI de acá,
  // solo aparecen en este tablero/tabla de solo lectura).
  const bloqueos = (bloqueosMeson || [])
    .filter((b) => b.fecha === hoy)
    .map((b) => {
      const planta = plantasMap.get(b.planta);
      const meson = planta?.mesones?.find((m) => m.id === b.meson);
      return {
        id: `bloqueo-${b.id}`,
        esBloqueo: true,
        referencia: b.motivo || "Bloqueo de espacio",
        numPedido: "—",
        cliente: "—",
        cantidad: null,
        planta: planta?.nombre || (b.planta ? "(sin nombre)" : "Sin asignar"),
        meson: meson?.nombre || (b.meson ? "(sin nombre)" : "Sin asignar"),
        cortador: "—",
        horaInicioEstimada: b.horaInicioEstimada || "",
        horaFinEstimada: b.horaFinEstimada || "",
        estado: "Bloqueo",
      };
    });
  return [...cortes, ...bloqueos].sort(
    (a, b) => (a.planta || "").localeCompare(b.planta || "") || (a.referencia || "").localeCompare(b.referencia || "")
  );
}
// ─── SUBIR HOJA1 ────────────────────────────────────────────────────────────────
function SubirHoja1Modal({ onConfirm, onClose }) {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  async function handleFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    setError("");
    setCargando(true);
    try {
      const lotes = await parsePlantaInformes(f);
      if (!lotes.length) {
        setError("No se encontraron lotes válidos. Verifica que el archivo tenga una hoja \"Hoja1\" con el formato esperado.");
      } else {
        const resumen = {
          total: lotes.length,
          enPlanta: lotes.filter((l) => l.invPlanta > 0).length,
          enBMP: lotes.filter((l) => l.invBMP > 0).length,
          enSemiterminado: lotes.filter((l) => l.invSemiterminado > 0).length,
          enCorte: lotes.filter((l) => l.invCorte > 0).length,
        };
        setPreview({ lotes, resumen });
      }
    } catch (err) {
      setError("No se pudo leer el archivo. Verifica que sea un Excel válido (.xlsx) con una hoja llamada \"Hoja1\".");
    }
    setCargando(false);
  }
  function confirmar() {
    if (!preview) return;
    onConfirm(preview.lotes);
    onClose();
  }
  return (
    <Modal title="Subir Hoja1 — Planta Informes" onClose={onClose} width={520}>
      {!preview ? (
        <div>
          <div style={{ padding: "12px 14px", background: C.blueBg, borderRadius: 8, marginBottom: 18, fontSize: 13, color: C.blue, lineHeight: 1.5 }}>
            Sube el Excel con la hoja "Hoja1" (datos crudos del ERP). El sistema calcula automáticamente los 8 informes de producción a partir de esta información.
          </div>
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={handleFile}
            disabled={cargando}
            style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, fontFamily: "inherit" }}
          />
          {cargando && <div style={{ fontSize: 13, color: C.slate, marginTop: 10 }}>Leyendo archivo...</div>}
          {error && (
            <div style={{ marginTop: 14, padding: "10px 14px", background: C.redBg, borderRadius: 8, fontSize: 13, color: C.red, fontWeight: 600 }}>
              {error}
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
            <Btn variant="secondary" onClick={onClose}>Cancelar</Btn>
          </div>
        </div>
      ) : (
        <div>
          <div style={{ fontSize: 13, color: C.slate, marginBottom: 14 }}>
            Se encontraron <strong>{preview.resumen.total}</strong> lotes.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 10, marginBottom: 20 }}>
            <KPI icon="🏭" label="En Planta" value={preview.resumen.enPlanta} color={C.green} bg={C.greenBg} />
            <KPI icon="🧵" label="En BMP" value={preview.resumen.enBMP} color={C.amber} bg={C.amberBg} />
            <KPI icon="🧶" label="Semiterminado" value={preview.resumen.enSemiterminado} color={C.violet} bg={C.violetBg} />
            <KPI icon="✂" label="En Corte" value={preview.resumen.enCorte} color={C.blue} bg={C.blueBg} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <Btn variant="secondary" onClick={() => setPreview(null)}>← Volver</Btn>
            <Btn variant="danger" onClick={confirmar}>Guardar carga y generar informes</Btn>
          </div>
        </div>
      )}
    </Modal>
  );
}
// ─── TABLA GENÉRICA ─────────────────────────────────────────────────────────────
function Tabla({ columnas, filas, vacio, onRowClick }) {
  if (!filas.length) {
    return <div style={{ textAlign: "center", padding: 40, color: C.slate, fontSize: 13 }}>{vacio || "Sin datos."}</div>;
  }
  return (
    <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr style={{ background: C.ink, position: "sticky", top: 0 }}>
            {columnas.map((c) => (
              <th key={c.key} style={{ padding: "9px 12px", color: C.seam, textAlign: c.align || "left", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr
              key={f.id ?? i}
              onClick={onRowClick ? () => onRowClick(f) : undefined}
              style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}`, cursor: onRowClick ? "pointer" : "default" }}
            >
              {columnas.map((c) => (
                <td key={c.key} style={{ padding: "7px 12px", textAlign: c.align || "left", whiteSpace: "nowrap", color: c.color ? c.color(f) : C.ink }}>
                  {c.render ? c.render(f) : f[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function BloqueAgrupado({ titulo, primeraColLabel, data, mostrarFechaEntrega }) {
  const [grupoSel, setGrupoSel] = useState(null);
  const filasGrupoSel = grupoSel ? data.filas.filter((f) => f.grupo === grupoSel) : [];
  const columnasDetalle = [
    { key: "grupo", label: primeraColLabel },
    { key: "categoria", label: "Categoría" },
    { key: "numLote", label: "Num Lote", align: "right" },
    { key: "referencia", label: "Referencia" },
    { key: "cantidad", label: "Cant. en Planta", align: "right", render: (f) => fmtNum(f.cantidad) },
  ];
  if (mostrarFechaEntrega) {
    columnasDetalle.push({ key: "fechaEntregaConf", label: "Fecha Entrega Conf.", render: (f) => fmtFechaISO(f.fechaEntregaConf) });
    columnasDetalle.push({
      key: "diasParaEntrega",
      label: "Días para Vencer",
      align: "right",
      render: (f) => (f.diasParaEntrega ?? "—"),
      color: (f) => (f.diasParaEntrega < 0 ? C.red : f.diasParaEntrega <= 3 ? C.amber : C.ink),
    });
  }
  return (
    <div>
      {grupoSel && (
        <Modal title={`Lotes de ${grupoSel}`} onClose={() => setGrupoSel(null)} width={720}>
          <div style={{ marginBottom: 14, fontSize: 12, color: C.slate }}>
            {filasGrupoSel.length} lote{filasGrupoSel.length !== 1 ? "s" : ""} · {fmtNum(filasGrupoSel.reduce((s, f) => s + f.cantidad, 0))} unidades en total
          </div>
          <Tabla
            vacio="Sin lotes."
            columnas={[
              { key: "numLote", label: "Num Lote" },
              { key: "referencia", label: "Referencia" },
              { key: "categoria", label: "Categoría" },
              { key: "cantidad", label: "Cantidad", align: "right", render: (f) => fmtNum(f.cantidad) },
              { key: "fechaEntregaConf", label: "Fecha Entrega Conf.", render: (f) => fmtFechaISO(f.fechaEntregaConf) },
              {
                key: "diasParaEntrega",
                label: "Días para Vencer",
                align: "right",
                render: (f) => (f.diasParaEntrega ?? "—"),
                color: (f) => (f.diasParaEntrega < 0 ? C.red : f.diasParaEntrega <= 3 ? C.amber : C.ink),
              },
            ]}
            filas={filasGrupoSel}
          />
        </Modal>
      )}
      {data.resumen.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 10 }}>RESUMEN POR {titulo.toUpperCase()}</div>
          <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>{primeraColLabel}</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Lotes</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Unidades</th>
                </tr>
              </thead>
              <tbody>
                {data.resumen.map((r, i) => (
                  <tr key={r.grupo} style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                    <td
                      onClick={() => setGrupoSel(r.grupo)}
                      title="Ver lotes"
                      style={{ padding: "7px 12px", cursor: "pointer", textDecoration: "underline", textDecorationStyle: "dotted", textUnderlineOffset: 3, color: C.blue, fontWeight: 600 }}
                    >
                      {r.grupo}
                    </td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.lotes)}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.unidades)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: "#FFF2CC" }}>
                  <td style={{ padding: "8px 12px", fontWeight: 800, color: C.ink }}>TOTAL EN PLANTA</td>
                  <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right", color: C.ink }}>{fmtNum(data.totalLotes)}</td>
                  <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right", color: C.ink }}>{fmtNum(data.totalUnidades)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
      <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 10 }}>DETALLE POR LOTE</div>
      <Tabla vacio="Sin lotes en planta." columnas={columnasDetalle} filas={data.filas} />
    </div>
  );
}
// (2026-10-05, a pedido de Fredy) En las ventanas de lotes por proceso se
// muestra si el lote esta programado en el Programador de Procesos
// (coleccion planeacion_programacion_procesos: numLote + proceso + fecha +
// hora + operario + cantidad) y para cuando. Si la fecha programada ya paso
// y el lote sigue en ese proceso, se marca ATRASADA en rojo. La fecha de
// hoy se toma en hora de Bogota (today() usa UTC y despues de las 7 pm
// ya cuenta como el dia siguiente).
function normProcesoProg(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
}
function hoyBogotaISO() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}
// (2026-10-27, a pedido de Fredy) Correos de programación (Control de calidad / Zona calor): al programar, cambiar o cancelar
// sale de una vez un tablerito (lote, cantidad, pedido, prioridad) a la lista de esa área (Administración → Notificaciones).
// Si el correo falla, la programación igual queda guardada.
function itemCorreoProgramacion(p) {
  return {
    numLote: p.numLote,
    referencia: p.referencia || "",
    proceso: p.proceso || "",
    cantidad: p.cantidad ?? null,
    numPedido: p.numPedido ?? "",
    prioridad: p.prioridad || "",
    fecha: p.fechaProgramada || "",
    hora: p.horaInicio || "",
    trabajador: p.trabajadorNombre || "",
  };
}
// (2026-10-28) Dos correos al día: a las 7 p. m. sale la programación del SIGUIENTE día de trabajo y a las 10 a. m. se ratifica la de hoy.
// Una programación "ya se avisó" si su fecha es hasta hoy, o (desde las 7 p. m.) hasta el siguiente día de lunes a viernes
// (los festivos no se conocen aquí). Solo en ese caso un cambio o
// cancelación necesita su propio aviso con motivo; si aún no se avisaba, nadie la conoce y se cambia sin correo.
function programacionYaAvisada(fechaProgramada) {
  if (!fechaProgramada) return false;
  const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bogota", hour: "2-digit", hour12: false }).format(new Date())) % 24;
  const hoy = hoyBogotaISO();
  const [y, m, d] = hoy.split("-").map(Number);
  let limite = hoy;
  if (hora >= 19) {
    // Siguiente día de lunes a viernes después de hoy (el viernes por la noche ya salió el del lunes).
    let k = 1;
    let sig = new Date(Date.UTC(y, m - 1, d + k));
    while (sig.getUTCDay() === 0 || sig.getUTCDay() === 6) { k += 1; sig = new Date(Date.UTC(y, m - 1, d + k)); }
    limite = sig.toISOString().slice(0, 10);
  }
  return String(fechaProgramada) <= limite;
}
function avisarProgramacionPorCorreo({ tipo, areaTexto, items, motivo, programadoPor }) {
  httpsCallable(functionsClient, "notificarProgramacionCorreo")({ tipo, areaTexto: areaTexto || "", items, motivo: motivo || "", programadoPor: programadoPor || "" })
    .then((resp) => {
      if (resp.data?.sinDestinatarios) alert(`Quedó guardado, pero no salió correo: ${resp.data.area || "esta área"} no tiene destinatarios (Administración → Notificaciones).`);
      else if (resp.data?.ok === false && resp.data?.motivo === "area_desconocida") return; // otras áreas (no Calidad/Zona calor): sin correo
      else if (resp.data?.ok === false) alert("Quedó guardado, pero no se pudo enviar el correo.");
    })
    .catch((err) => alert(`Quedó guardado, pero no se pudo enviar el correo: ${err?.message || err}`));
}
function lotesDeUltimaCarga(cargas) {
  if (!cargas?.length) return [];
  return [...cargas].sort((a, b) => (b.creadoEn || b.fecha || "").localeCompare(a.creadoEn || a.fecha || ""))[0]?.lotes || [];
}
// Pedido y prioridad del lote (misma regla de Planta) para guardarlos con la programación y mostrarlos en el correo.
function enriquecerProgramacionConLote(datos, lotes) {
  const l = (lotes || []).find((x) => String(x.numLote) === String(datos.numLote));
  if (!l) return {};
  const prio = prioridadPedido(l, estadisticasPedidos(lotes), hoyBogotaISO());
  return { numPedido: l.numPedido ?? null, prioridad: prio.prioridad };
}
async function cancelarProgramacionConAviso(p, { areaTexto, programadoPor }) {
  if (!programacionYaAvisada(p?.fechaProgramada)) {
    // Aún no salió en ningún correo: se quita sin motivo ni aviso.
    await fsDelete("planeacion_programacion_procesos", p.id);
    return true;
  }
  const claveArea = claveAreaMotivo(areaTexto || p?.programadoDesdeArea || p?.proceso);
  const motivo = await pedirMotivoIncumplimiento({ area: claveArea, titulo: `¿Por qué se quita el lote ${p?.numLote || ""}${p?.proceso ? ` (${p.proceso})` : ""} de la programación?`, detalle: `${p?.referencia || ""}${p?.numPedido ? ` · Pedido ${p.numPedido}` : ""}` });
  if (!motivo || !motivo.trim()) return false;
  await fsDelete("planeacion_programacion_procesos", p.id);
  registrarIncumplimiento({ area: claveArea, areaNombre: NOMBRE_AREA_MOTIVO[claveArea], areaTexto: areaTexto || "", accion: "quitado", motivo: motivo.trim(), numLote: p?.numLote ?? null, numPedido: p?.numPedido ?? null, referencia: p?.referencia || "", proceso: p?.proceso || "", cantidad: p?.cantidad ?? null, fechaAntes: p?.fechaProgramada || "", fechaNueva: "", por: programadoPor || "" });
  avisarProgramacionPorCorreo({ tipo: "cancelada", areaTexto, items: [itemCorreoProgramacion(p)], motivo: motivo.trim(), programadoPor });
  return true;
}
async function cambiarProgramacionProceso(p, nuevo, motivo, { areaTexto, programadoPor }) {
  const parche = {
    fechaProgramada: nuevo.fechaProgramada,
    horaInicio: nuevo.horaInicio,
    trabajadorId: nuevo.trabajadorId,
    trabajadorNombre: nuevo.trabajadorNombre,
    cantidad: nuevo.cantidad,
    ultimoCambio: { por: programadoPor || "", motivo, en: new Date().toISOString() },
  };
  await fsSave("planeacion_programacion_procesos", p.id, parche);
  if (!programacionYaAvisada(p.fechaProgramada)) return; // aún no se había avisado: sin correo
  const claveArea = claveAreaMotivo(areaTexto || p?.programadoDesdeArea || p?.proceso);
  registrarIncumplimiento({ area: claveArea, areaNombre: NOMBRE_AREA_MOTIVO[claveArea], areaTexto: areaTexto || "", accion: "cambiado", motivo: motivo || "", numLote: p.numLote ?? null, numPedido: p.numPedido ?? null, referencia: p.referencia || "", proceso: p.proceso || "", cantidad: p.cantidad ?? null, fechaAntes: p.fechaProgramada || "", fechaNueva: nuevo.fechaProgramada || "", por: programadoPor || "" });
  avisarProgramacionPorCorreo({
    tipo: "cambio",
    areaTexto,
    items: [{ ...itemCorreoProgramacion({ ...p, ...parche }), antes: { fecha: p.fechaProgramada || "", hora: p.horaInicio || "", cantidad: p.cantidad ?? null, trabajador: p.trabajadorNombre || "" } }],
    motivo,
    programadoPor,
  });
}
// Modal "Cambiar programación": fecha, hora, trabajador y cantidad nuevos + motivo obligatorio; al guardar avisa por correo.
function CambiarProgramacionModal({ p, equipo, areaTexto, onGuardar, onClose }) {
  const [fecha, setFecha] = useState(p.fechaProgramada || hoyBogotaISO());
  const [hora, setHora] = useState(p.horaInicio || "06:00");
  const [trabajadorId, setTrabajadorId] = useState(p.trabajadorId || "");
  const [cantidad, setCantidad] = useState(p.cantidad != null ? String(p.cantidad) : "");
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const lista = equipo || [];
  const t = lista.find((x) => x.id === trabajadorId);
  const hayCambio = fecha !== (p.fechaProgramada || "") || hora !== (p.horaInicio || "") || trabajadorId !== (p.trabajadorId || "") || (cantidad !== "" && Number(cantidad) !== Number(p.cantidad));
  const puede = hayCambio && fecha && hora && trabajadorId && Number(cantidad) > 0 && motivo.trim().length >= 3 && !guardando;
  const campo = { width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" };
  const etiqueta = { fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" };
  async function guardar() {
    if (!puede) return;
    setGuardando(true);
    try {
      await onGuardar(p, { fechaProgramada: fecha, horaInicio: hora, trabajadorId, trabajadorNombre: t?.name || t?.nombre || p.trabajadorNombre || "", cantidad: Number(cantidad) }, motivo.trim());
      onClose();
    } finally {
      setGuardando(false);
    }
  }
  return (
    <Modal title={`Cambiar programación — Lote ${p.numLote}${p.proceso ? ` · ${p.proceso}` : ""}`} onClose={onClose} width={480}>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 14 }}>Cambia lo que haga falta y escribe por qué. Al guardar, le llega un correo a la lista de tu área con lo anterior y lo nuevo.</div>
      <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
        <div style={{ flex: 1 }}>
          <label style={etiqueta}>Fecha</label>
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} style={campo} />
        </div>
        <div style={{ flex: 1 }}>
          <label style={etiqueta}>Hora de inicio</label>
          <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} style={campo} />
        </div>
      </div>
      <div style={{ marginBottom: 14 }}>
        <label style={etiqueta}>Trabajador</label>
        <select value={trabajadorId} onChange={(e) => setTrabajadorId(e.target.value)} style={campo}>
          {!lista.some((x) => x.id === p.trabajadorId) && p.trabajadorId ? <option value={p.trabajadorId}>{p.trabajadorNombre || p.trabajadorId}</option> : null}
          <option value="">Seleccionar...</option>
          {lista.map((x) => <option key={x.id} value={x.id}>{x.name || x.nombre}</option>)}
        </select>
      </div>
      <div style={{ marginBottom: 14 }}>
        <label style={etiqueta}>Cantidad</label>
        <input type="number" min="1" value={cantidad} onChange={(e) => setCantidad(e.target.value)} style={campo} />
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={etiqueta}>Motivo del cambio (va en el correo)</label>
        <SelectorMotivo area={claveAreaMotivo(areaTexto || p.programadoDesdeArea || p.proceso)} onChange={setMotivo} />
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="secondary" onClick={onClose}>Cancelar</Btn>
        <Btn onClick={guardar} disabled={!puede}>{guardando ? "Guardando..." : "Guardar y avisar"}</Btn>
      </div>
    </Modal>
  );
}
function programacionesDeLote(programaciones, numLote, proceso) {
  const np = normProcesoProg(proceso);
  return (programaciones || [])
    .filter((p) => String(p.numLote) === String(numLote) && normProcesoProg(p.proceso) === np)
    .sort((a, b) => (a.fechaProgramada || "").localeCompare(b.fechaProgramada || "") || (a.horaInicio || "").localeCompare(b.horaInicio || ""));
}
function textoProgramacionExcel(progs) {
  if (!progs.length) return { estado: "Sin programar", fecha: "" };
  const hoy = hoyBogotaISO();
  const atrasada = progs.some((p) => (p.fechaProgramada || "") < hoy);
  return {
    estado: `${atrasada ? "ATRASADA" : "Sí"} - ${progs.map((p) => `${p.trabajadorNombre || "—"}${p.cantidad != null ? ` (${p.cantidad} u)` : ""}`).join(", ")}`,
    fecha: progs.map((p) => `${fmtFechaISO(p.fechaProgramada)}${p.horaInicio ? " " + p.horaInicio : ""}`).join(", "),
  };
}
function CeldaProgramado({ progs }) {
  if (!progs.length) {
    return <span style={{ background: C.amberBg, color: C.amber, padding: "3px 9px", borderRadius: 99, fontSize: 11, fontWeight: 700 }}>Sin programar</span>;
  }
  const hoy = hoyBogotaISO();
  const atrasada = progs.some((p) => (p.fechaProgramada || "") < hoy);
  return (
    <div>
      <span style={{ background: atrasada ? C.redBg : C.greenBg, color: atrasada ? C.red : C.green, padding: "3px 9px", borderRadius: 99, fontSize: 11, fontWeight: 700 }}>
        {atrasada ? "Atrasada" : "Sí"}
      </span>
      {progs.map((p, i) => (
        <div key={p.id || i} style={{ fontSize: 11, color: C.slate, marginTop: 2 }}>
          {p.trabajadorNombre || "—"}{p.cantidad != null ? ` · ${fmtNum(p.cantidad)} u` : ""}
        </div>
      ))}
    </div>
  );
}
function CeldaFechaProgramacion({ progs }) {
  if (!progs.length) return <span style={{ color: C.slate }}>—</span>;
  const hoy = hoyBogotaISO();
  return (
    <div>
      {progs.map((p, i) => {
        const tarde = (p.fechaProgramada || "") < hoy;
        return (
          <div key={p.id || i} style={{ color: tarde ? C.red : C.ink, fontWeight: tarde ? 700 : 400, marginTop: i === 0 ? 0 : 2 }}>
            {fmtFechaISO(p.fechaProgramada)}{p.horaInicio ? ` · ${p.horaInicio}` : ""}{tarde ? " · ATRASADA" : ""}
          </div>
        );
      })}
    </div>
  );
}
// Dashboard de "Informe de Seguimiento": KPIs + resumen por proceso (con %
// de unidades) + detalle de lotes agrupado por proceso, en vez de la tabla
// plana que tenía antes el reporte de Semiterminado.
function BloqueSeguimientoSemiterminado({ data, programaciones = [] }) {
  const { filas, resumen, resumenPorCliente, totalLotes, totalUnidades, procesosDistintos } = data;
  const [subTab, setSubTab] = useState("proceso");
  // Ventana de detalle: clic en una fila de "Resumen por Proceso" o de
  // "Resumen por Cliente" abre esto con la lista de lotes puntual (filtrada
  // por proceso, o por cliente+proceso) en vez de tener que buscarlos en la
  // tabla larga de abajo.
  const [detalleAbierto, setDetalleAbierto] = useState(null);
  // Filtro de proceso para la tabla de abajo — independiente del clic en
  // Resumen por Proceso/Cliente (ese abre una ventana puntual), esto deja el
  // "Detalle de Lotes por Proceso" filtrado mientras se sigue navegando.
  const [procesoFiltro, setProcesoFiltro] = useState("");
  if (!totalLotes) {
    return <div style={{ textAlign: "center", padding: 40, color: C.slate, fontSize: 13 }}>Sin lotes en semiterminado.</div>;
  }
  const filasFiltradas = procesoFiltro ? filas.filter((f) => f.procesoDondeQuedo === procesoFiltro) : filas;
  function abrirProceso(proceso) {
    setDetalleAbierto({ titulo: `Lotes en "${proceso}"`, filas: filas.filter((f) => f.procesoDondeQuedo === proceso) });
  }
  function abrirClienteProceso(cliente, proceso) {
    setDetalleAbierto({
      titulo: `${cliente} — "${proceso}"`,
      filas: filas.filter((f) => f.nombreCliente === cliente && f.procesoDondeQuedo === proceso),
    });
  }
  return (
    <div>
      {detalleAbierto && (
        <Modal title={detalleAbierto.titulo} onClose={() => setDetalleAbierto(null)} width={1000}>
          <div style={{ marginBottom: 12, fontSize: 12, color: C.slate }}>
            {fmtNum(detalleAbierto.filas.length)} lote{detalleAbierto.filas.length !== 1 ? "s" : ""} · {fmtNum(detalleAbierto.filas.reduce((s, f) => s + f.unidades, 0))} unidades
            {(() => {
              const prog = detalleAbierto.filas.filter((f) => programacionesDeLote(programaciones, f.numLote, f.procesoDondeQuedo).length > 0).length;
              return ` · ${fmtNum(prog)} programado${prog !== 1 ? "s" : ""} · ${fmtNum(detalleAbierto.filas.length - prog)} sin programar`;
            })()}
          </div>
          <Tabla
            vacio="Sin lotes."
            columnas={[
              { key: "nombreCliente", label: "Cliente" },
              { key: "numLote", label: "Num Lote", align: "right" },
              { key: "referencia", label: "Referencia" },
              { key: "categoria", label: "Categoría" },
              { key: "unidades", label: "Unidades", align: "right", render: (f) => fmtNum(f.unidades) },
              { key: "ultimaSalida", label: "Última Salida (sin entrega)" },
              { key: "programado", label: "Programado", render: (f) => <CeldaProgramado progs={programacionesDeLote(programaciones, f.numLote, f.procesoDondeQuedo)} /> },
              { key: "fechaProgramacion", label: "Fecha programación", render: (f) => <CeldaFechaProgramacion progs={programacionesDeLote(programaciones, f.numLote, f.procesoDondeQuedo)} /> },
            ]}
            filas={detalleAbierto.filas}
          />
        </Modal>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: 20 }}>
        <KPI icon="📦" label="Total Lotes" value={fmtNum(totalLotes)} color={C.ink} bg={C.canvas} />
        <KPI icon="🧶" label="Total Unidades" value={fmtNum(totalUnidades)} color={C.violet} bg={C.violetBg} />
        <KPI icon="🔀" label="Procesos Distintos" value={fmtNum(procesosDistintos)} color={C.blue} bg={C.blueBg} />
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        <div
          onClick={() => setSubTab("proceso")}
          style={{
            cursor: "pointer",
            padding: "9px 16px",
            borderRadius: 10,
            fontWeight: 800,
            fontSize: 12,
            background: subTab === "proceso" ? C.ink : C.white,
            color: subTab === "proceso" ? C.seam : C.ink,
            border: `1px solid ${subTab === "proceso" ? C.ink : C.border}`,
          }}
        >
          RESUMEN POR PROCESO
        </div>
        <div
          onClick={() => setSubTab("cliente")}
          style={{
            cursor: "pointer",
            padding: "9px 16px",
            borderRadius: 10,
            fontWeight: 800,
            fontSize: 12,
            background: subTab === "cliente" ? C.ink : C.white,
            color: subTab === "cliente" ? C.seam : C.ink,
            border: `1px solid ${subTab === "cliente" ? C.ink : C.border}`,
          }}
        >
          RESUMEN POR CLIENTE
        </div>
      </div>
      {subTab === "proceso" && (
        <div>
          <div style={{ fontSize: 11, color: C.slate, marginBottom: 10 }}>Clic en un proceso para ver qué lotes tiene.</div>
          <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "hidden", marginBottom: 24 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Proceso Donde Quedó</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Lotes</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Unidades</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>% Unidades</th>
                </tr>
              </thead>
              <tbody>
                {resumen.map((r, i) => (
                  <tr
                    key={r.proceso}
                    onClick={() => abrirProceso(r.proceso)}
                    title="Ver lotes de este proceso"
                    style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}`, cursor: "pointer" }}
                  >
                    <td style={{ padding: "7px 12px" }}>{r.proceso}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.lotes)}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.unidades)}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{Math.round(r.pct * 100)}%</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: "#FFF2CC" }}>
                  <td style={{ padding: "8px 12px", fontWeight: 800, color: C.ink }}>TOTAL</td>
                  <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right", color: C.ink }}>{fmtNum(totalLotes)}</td>
                  <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right", color: C.ink }}>{fmtNum(totalUnidades)}</td>
                  <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right", color: C.ink }}>100%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
      {subTab === "cliente" && (
        <div>
          <div style={{ fontSize: 11, color: C.slate, marginBottom: 10 }}>Clic en una fila para ver esos lotes puntuales.</div>
          <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "hidden", marginBottom: 24 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Cliente</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Proceso Donde Quedó</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Lotes</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Unidades</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>% Unidades</th>
                </tr>
              </thead>
              <tbody>
                {resumenPorCliente.map((r, i) => (
                  <tr
                    key={`${r.cliente}-${r.proceso}`}
                    onClick={() => abrirClienteProceso(r.cliente, r.proceso)}
                    title="Ver estos lotes"
                    style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}`, cursor: "pointer" }}
                  >
                    <td style={{ padding: "7px 12px" }}>{r.cliente}</td>
                    <td style={{ padding: "7px 12px" }}>{r.proceso}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.lotes)}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.unidades)}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{Math.round(r.pct * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 13, color: C.ink }}>DETALLE DE LOTES POR PROCESO</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <label style={{ fontSize: 12, color: C.slate, fontWeight: 600 }}>Filtrar por proceso:</label>
          <select
            value={procesoFiltro}
            onChange={(e) => setProcesoFiltro(e.target.value)}
            style={{ padding: "7px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 12, fontWeight: 700, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit", minWidth: 220 }}
          >
            <option value="">Todos los procesos</option>
            {resumen.map((r) => (
              <option key={r.proceso} value={r.proceso}>{r.proceso || "(Sin proceso)"} · {fmtNum(r.unidades)} und</option>
            ))}
          </select>
          {procesoFiltro && (
            <button
              onClick={() => setProcesoFiltro("")}
              style={{ fontSize: 11, color: C.blue, background: "none", border: "none", cursor: "pointer", textDecoration: "underline", padding: 0 }}
            >
              Quitar filtro
            </button>
          )}
        </div>
      </div>
      {procesoFiltro && (
        <div style={{ fontSize: 11, color: C.slate, marginBottom: 8 }}>
          {fmtNum(filasFiltradas.length)} lote{filasFiltradas.length !== 1 ? "s" : ""} · {fmtNum(filasFiltradas.reduce((s, f) => s + f.unidades, 0))} unidades en "{procesoFiltro}"
        </div>
      )}
      <Tabla
        vacio="Sin lotes para este filtro."
        columnas={[
          { key: "procesoDondeQuedo", label: "Proceso Donde Quedó" },
          { key: "planta", label: "Planta", render: (f) => f.planta ? (
            <span>
              {f.planta}{" "}
              <strong style={{ color: plantaProcesoEsPropia(f.planta) ? C.green : C.amber }}>
                ({plantaProcesoEsPropia(f.planta) ? "Interna" : "Externa"})
              </strong>
            </span>
          ) : <span style={{ color: C.slate }}>—</span> },
          { key: "nombreCliente", label: "Cliente" },
          { key: "numLote", label: "Num Lote", align: "right" },
          { key: "referencia", label: "Referencia" },
          { key: "categoria", label: "Categoría" },
          { key: "unidades", label: "Unidades", align: "right", render: (f) => fmtNum(f.unidades) },
          { key: "ultimaSalida", label: "Última Salida (sin entrega)" },
          { key: "programado", label: "Programado", render: (f) => <CeldaProgramado progs={programacionesDeLote(programaciones, f.numLote, f.procesoDondeQuedo)} /> },
          { key: "fechaProgramacion", label: "Fecha programación", render: (f) => <CeldaFechaProgramacion progs={programacionesDeLote(programaciones, f.numLote, f.procesoDondeQuedo)} /> },
        ]}
        filas={filasFiltradas}
      />
    </div>
  );
}
function BloqueCronograma({ data }) {
  const { filas, semanas, sinSemana, nProgramadas = 0, nSinProgramar = 0 } = data;
  const [semanaSel, setSemanaSel] = useState(null);
  if (!filas.length) return <div style={{ textAlign: "center", padding: 40, color: C.slate, fontSize: 13 }}>Sin lotes en planta con fecha de entrega confirmada.</div>;
  const totalPorSemana = semanas.map((s) => filas.filter((f) => f.semana === s).reduce((sum, f) => sum + f.unidades, 0));
  const lotesPorSemana = semanas.map((s) => filas.filter((f) => f.semana === s).length);
  const filasSemanaSel = semanaSel ? filas.filter((f) => f.semana === semanaSel).sort((a, b) => (a.fechaEntregaConf || "").localeCompare(b.fechaEntregaConf || "") || a.numLote - b.numLote) : [];
  return (
    <div>
      <div style={{ padding: "8px 14px", background: C.blueBg, borderRadius: 8, marginBottom: 12, fontSize: 12, color: C.blue, fontWeight: 600 }}>
        📅 {nProgramadas} lote{nProgramadas !== 1 ? "s" : ""} con la fecha programada en Planta · {nSinProgramar} sin programar (usan la Fecha Entrega Conf de la Hoja1, en gris).
      </div>
      {sinSemana.length > 0 && (
        <div style={{ padding: "8px 14px", background: C.amberBg, borderRadius: 8, marginBottom: 12, fontSize: 12, color: C.amber, fontWeight: 600 }}>
          {sinSemana.length} lote{sinSemana.length !== 1 ? "s" : ""} en planta sin fecha de entrega confirmada — no aparece{sinSemana.length !== 1 ? "n" : ""} agrupado{sinSemana.length !== 1 ? "s" : ""} por semana.
        </div>
      )}
      {semanaSel && (
        <Modal title={`Lotes que llegan la semana del ${fmtFechaISO(semanaSel)}`} onClose={() => setSemanaSel(null)} width={720}>
          <div style={{ marginBottom: 14, fontSize: 12, color: C.slate }}>
            {filasSemanaSel.length} lote{filasSemanaSel.length !== 1 ? "s" : ""} · {fmtNum(filasSemanaSel.reduce((s, f) => s + f.unidades, 0))} unidades en total
          </div>
          <Tabla
            vacio="Sin lotes en esta semana."
            columnas={[
              { key: "numLote", label: "Num Lote" },
              { key: "referencia", label: "Referencia" },
              { key: "planta", label: "Planta" },
              { key: "categoria", label: "Categoría" },
              { key: "unidades", label: "Unidades", align: "right", render: (f) => fmtNum(f.unidades) },
              { key: "fechaEntregaConf", label: "Fecha", render: (f) => fmtFechaISO(f.fechaEntregaConf) },
              { key: "origen", label: "Origen", render: (f) => (f.origen === "programada" ? "📅 Programada en Planta" : "Hoja1 · sin programar") },
            ]}
            filas={filasSemanaSel}
          />
        </Modal>
      )}
      <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto", maxHeight: 560 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
          <thead>
            <tr style={{ background: C.ink, position: "sticky", top: 0 }}>
              {["Lote", "Referencia", "Planta", "Categoría"].map((h) => (
                <th key={h} style={{ padding: "8px 10px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>{h}</th>
              ))}
              {semanas.map((s) => (
                <th
                  key={s}
                  onClick={() => setSemanaSel(s)}
                  title="Ver lotes de esta semana"
                  style={{ padding: "8px 10px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap", cursor: "pointer", textDecoration: "underline", textDecorationStyle: "dotted", textUnderlineOffset: 3 }}
                >
                  {fmtFechaISO(s)}
                </th>
              ))}
              <th style={{ padding: "8px 10px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>Total Unid.</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f, i) => (
              <tr key={`${f.numLote}-${i}`} style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>{f.numLote}{f.origen === "programada" && <span title="Fecha programada en Planta" style={{ marginLeft: 4 }}>📅</span>}</td>
                <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>{f.referencia}</td>
                <td style={{ padding: "6px 10px" }}>{f.planta}</td>
                <td style={{ padding: "6px 10px" }}>{f.categoria}</td>
                {semanas.map((s) => (
                  <td key={s} style={{ padding: "6px 10px", textAlign: "right", fontWeight: f.semana === s ? 700 : 400, color: f.semana === s ? C.ink : C.slate }}>
                    {f.semana === s ? (f.origen === "programada" ? fmtNum(f.unidades) : <span style={{ color: C.slate, fontWeight: 400 }}>{fmtNum(f.unidades)}</span>) : ""}
                  </td>
                ))}
                <td style={{ padding: "6px 10px", textAlign: "right", fontWeight: 700 }}>{fmtNum(f.unidades)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ background: "#DDEBF7" }}>
              <td colSpan={4} style={{ padding: "7px 10px", fontWeight: 800 }}>TOTAL UNIDADES / SEMANA</td>
              {totalPorSemana.map((t, i) => (
                <td key={i} style={{ padding: "7px 10px", textAlign: "right", fontWeight: 800 }}>{fmtNum(t)}</td>
              ))}
              <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 800 }}>{fmtNum(filas.reduce((s, f) => s + f.unidades, 0))}</td>
            </tr>
            <tr style={{ background: "#DDEBF7" }}>
              <td colSpan={4} style={{ padding: "7px 10px", fontWeight: 800 }}>TOTAL LOTES / SEMANA</td>
              {lotesPorSemana.map((t, i) => (
                <td key={i} style={{ padding: "7px 10px", textAlign: "right", fontWeight: 800 }}>{fmtNum(t)}</td>
              ))}
              <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 800 }}>{fmtNum(filas.length)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
// Informe "BPT": resumen por cliente (Lotes/Unidades) arriba, y detalle por
// lote (Cliente/Num Lote/Referencia/Cantidad/Días en BPT) abajo, ordenado
// por más días primero para ver de inmediato lo que lleva más tiempo ahí.
function BloqueBPT({ data }) {
  const { filas, resumen, totalLotes, totalUnidades } = data;
  const nEstimadas = filas.filter((f) => f.fechaEstimada).length;
  return (
    <div>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>
        «Días en BPT» cuenta desde que <b>Terminación entregó el lote</b> (fecha real de Busint).
        {nEstimadas > 0 && ` ${nEstimadas} de ${filas.length} lotes no traen esa fecha y usan la Fecha Ent BPT anterior (marcados «estimada»).`}
      </div>
      {resumen.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 10 }}>RESUMEN POR CLIENTE</div>
          <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Cliente</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Lotes</th>
                  <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Unidades</th>
                </tr>
              </thead>
              <tbody>
                {resumen.map((r, i) => (
                  <tr key={r.cliente} style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                    <td style={{ padding: "7px 12px" }}>{r.cliente}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.lotes)}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.unidades)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: "#FFF2CC" }}>
                  <td style={{ padding: "8px 12px", fontWeight: 800, color: C.ink }}>TOTAL EN BPT</td>
                  <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right", color: C.ink }}>{fmtNum(totalLotes)}</td>
                  <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right", color: C.ink }}>{fmtNum(totalUnidades)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
      <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 10 }}>DETALLE POR LOTE</div>
      <Tabla
        vacio="Sin lotes en BPT."
        columnas={[
          { key: "cliente", label: "Cliente" },
          { key: "numLote", label: "Num Lote", align: "right" },
          { key: "referencia", label: "Referencia" },
          { key: "categoria", label: "Categoría" },
          { key: "cantidad", label: "Cantidad", align: "right", render: (f) => fmtNum(f.cantidad) },
          { key: "fechaEntBPT", label: "Fecha Ent. BPT", align: "right", render: (f) => (f.fechaEntBPT ? <span title={f.fechaEstimada ? "Estimada: este lote no trae la fecha de Terminación, se usa la Fecha Ent BPT anterior" : "Real: fecha en que Terminación entregó el lote"}>{fmtFechaISO(f.fechaEntBPT)}{f.fechaEstimada && <span style={{ marginLeft: 4, fontSize: 10, color: C.slate, fontStyle: "italic" }}>estimada</span>}</span> : "—") },
          { key: "diasEnBPT", label: "Días en BPT", align: "right", render: (f) => (f.diasEnBPT === null || f.diasEnBPT === undefined ? "—" : fmtNum(f.diasEnBPT)) },
        ]}
        filas={filas}
      />
    </div>
  );
}
// ─── VERIFICADOR DE PRECIO DE CONFECCIÓN ────────────────────────────────────────
// Misma idea que el Verificador de Precio de Confección de Planta (módulo
// Planta → Dashboard de Entregas): busca por referencia y compara CostoFT
// (precio teórico, fijado en la ficha técnica) contra VaEnt (precio real de
// esa entrada puntual) para detectar cobros mal digitados. Mira TODAS las
// entradas del mismo Excel "Entradas de Planta" — planta propia (Industrias
// Yanko Módulo Centro) y talleres externos por igual, para que funcione
// igual sin importar a dónde se haya programado el lote. Los datos vienen de
// la misma colección "planta_entradas_cargas" que sube el módulo Planta;
// Planeación solo la lee, no la modifica.
// Compara referencias IGNORANDO el guion y espacios — igual que
// normalizarRefComparacion en App.js: Busint/Entradas de Planta a veces
// guardan el mismo código sin guion (ej. "961189") mientras que en otras
// pantallas se escribe o se ve con guion ("96-1189"). Sin esto, una
// búsqueda con o sin guion no encontraba entradas que sí existían.
function normalizarRef(v) {
  return String(v || "").trim().toUpperCase().replace(/[-\s]/g, "");
}
// ─── PRECIO DE CONFECCIÓN DE LA COTIZACIÓN APROBADA ───────────────────────────
// (2026-10-26, a pedido de Fredy) Cuando una referencia no tiene entradas a talleres, se muestra el valor del
// proceso "Confección" de su cotización APROBADA en ATLAS (solo la MISMA referencia, sin la vinculada).
// (2026-11-11, a pedido de Fredy) Se toma la ÚLTIMA versión cotizada (la última no deshabilitada que tenga valor de Confección), aprobada o no,
// y se dice su estado; en «Programar Lote» ese valor se rellena solo en el precio. Solo se lee Firestore ("cotizaciones").
let cacheConfeccionCotizada = null; // { en, mapa }
async function cargarConfeccionCotizada() {
  if (cacheConfeccionCotizada && Date.now() - cacheConfeccionCotizada.en < 5 * 60 * 1000) return cacheConfeccionCotizada.mapa;
  const snap = await getDocs(collection(db, "cotizaciones"));
  const mapa = new Map();
  snap.docs.forEach((d) => {
    const c = d.data() || {};
    if (c.eliminado) return; // en la Papelera del Cotizador
    const k = normalizarRef(c.referencia);
    if (!k) return;
    // Última versión (las deshabilitadas no cuentan) que tenga valor en el proceso «Confección».
    let ver = null;
    let valor = 0;
    const vs = c.versiones || [];
    for (let i = vs.length - 1; i >= 0; i -= 1) {
      if (!vs[i] || vs[i].estado === "deshabilitada") continue;
      const proc = (vs[i].v?.procesos || []).find((p) => String(p?.nombre || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase() === "confeccion");
      const val = numCotizador(proc?.valor);
      if (val > 0) { ver = vs[i]; valor = val; break; }
    }
    if (!ver) return;
    const estado = ver.estado || "borrador";
    const fecha = String((estado === "aprobada" ? ver.decision?.fecha : "") || ver.fecha || ver.envio?.fecha || "").slice(0, 10);
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push({ id: d.id, cliente: c.cliente || "General", referencia: c.referencia, version: ver.numero, estado, fecha, valor });
  });
  mapa.forEach((lista) => lista.sort((a, b) => b.fecha.localeCompare(a.fecha)));
  cacheConfeccionCotizada = { en: Date.now(), mapa };
  return mapa;
}
function useConfeccionCotizada() {
  const [mapa, setMapa] = useState(cacheConfeccionCotizada ? cacheConfeccionCotizada.mapa : null);
  useEffect(() => {
    let vivo = true;
    cargarConfeccionCotizada().then((m) => { if (vivo) setMapa(m); }).catch(() => { if (vivo) setMapa(new Map()); });
    return () => { vivo = false; };
  }, []);
  return mapa;
}
function CotizacionConfeccionBox({ items, referencia, onUsar }) {
  if (!items || !items.length) return null;
  return (
    <div style={{ marginBottom: 16, padding: "10px 12px", background: C.blueBg, borderRadius: 8, border: `1px solid ${C.border}` }}>
      <div style={{ fontSize: 10, fontWeight: 800, color: C.ink, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.04em" }}>
        📄 {items.length > 1 ? "Cotizaciones" : "Cotización"} · {referencia}
      </div>
      {items.map((it) => (
        <div key={it.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 12, padding: "5px 0" }}>
          <span style={{ color: C.slate }}>
            {it.cliente} · V{it.version}
            <span style={{ display: "inline-block", marginLeft: 6, padding: "1px 7px", borderRadius: 99, fontSize: 10, fontWeight: 700, ...(it.estado === "aprobada" ? { background: "#dff1e8", color: "#1d7a50" } : { background: "#fff4dc", color: "#8a6200", border: "1px solid #e8c982" }) }}>
              {{ aprobada: "aprobada", aprobacion: "en aprobación", devuelta: "devuelta" }[it.estado] || "sin aprobar"}
            </span>
            {it.fecha ? ` · ${fmtFechaISO(it.fecha)}` : ""}
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontWeight: 800, color: C.blue }}>Confección ${fmtNum(it.valor)}</span>
            {onUsar ? (
              <button type="button" onClick={() => onUsar(it.valor)} style={{ fontSize: 11, color: C.blue, background: "none", border: "none", cursor: "pointer", textDecoration: "underline", padding: 0 }}>usar</button>
            ) : null}
          </span>
        </div>
      ))}
      {items.some((it) => it.estado !== "aprobada") && (
        <div style={{ fontSize: 11, color: "#8a6200", background: "#fff4dc", border: "1px solid #e8c982", borderRadius: 6, padding: "6px 8px", marginTop: 4 }}>
          Hay versiones que todavía no están aprobadas: el precio puede cambiar.
        </div>
      )}
      <div style={{ fontSize: 11, color: C.slate, marginTop: 4 }}>No es una entrada real: es el valor del proceso «Confección» de la última versión cotizada para esta misma referencia.</div>
    </div>
  );
}
function VerificadorPrecioTalleresView({ entradas }) {
  const cotizadas = useConfeccionCotizada();
  const [busqueda, setBusqueda] = useState("");
  // (2026-09-25, a pedido de Fredy) Fuente EN VIVO desde Busint, además de
  // las Entradas de Planta subidas a mano (que siguen igual, abajo). Se
  // trae una sola vez por clic ("🔄 Traer desde Busint") y se guarda en
  // memoria -- la búsqueda por referencia filtra sobre lo ya traído, sin
  // volver a golpear Busint en cada tecla. Ver getVerificadorPrecioBusintGen
  // (functions/index.js) para el detalle de dónde sale cada número.
  const [datosBusint, setDatosBusint] = useState(null); // null = no se ha traído todavía en esta sesión
  const [cargandoBusint, setCargandoBusint] = useState(false);
  const [errorBusint, setErrorBusint] = useState(null);
  const [generadoEnBusint, setGeneradoEnBusint] = useState(null);
  async function traerVerificadorPrecioDesdeBusint() {
    setCargandoBusint(true);
    setErrorBusint(null);
    try {
      const llamar = httpsCallable(functionsClient, "getVerificadorPrecioBusintGen");
      const resp = await llamar();
      setDatosBusint(resp.data?.filas || []);
      setGeneradoEnBusint(resp.data?.generadoEn || new Date().toISOString());
    } catch (err) {
      setErrorBusint(err?.message || String(err));
    } finally {
      setCargandoBusint(false);
    }
  }
  const resultado = useMemo(() => {
    const q = normalizarRef(busqueda);
    if (!q) return [];
    return entradas
      .filter((e) => normalizarRef(e.refExt) === q || normalizarRef(e.refN) === q)
      .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""))
      .slice(0, 5);
  }, [entradas, busqueda]);
  const resultadoBusint = useMemo(() => {
    const q = normalizarRef(busqueda);
    if (!q || !datosBusint) return [];
    return datosBusint
      .filter((f) => normalizarRef(f.ref) === q)
      .sort((a, b) => (b.fechaISO || "").localeCompare(a.fechaISO || ""))
      .slice(0, 10);
  }, [datosBusint, busqueda]);
  const taller = resultado[0]?.nombrePlanta || null;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ fontSize: 12.5, color: C.slate, maxWidth: 640 }}>
          Busca una referencia para ver sus últimas entradas a talleres externos y comparar el precio teórico (CostoFT) contra el precio con el que realmente entró (VaEnt). Las que no coinciden salen en rojo.
        </div>
        <button
          onClick={traerVerificadorPrecioDesdeBusint}
          disabled={cargandoBusint}
          title="Trae en vivo de Busint el Teórico/Real de mano de obra de Confección y Corte por lote, para comparar junto a las Entradas de Planta"
          style={{ padding: "9px 16px", borderRadius: 8, border: `1.5px solid ${C.border}`, background: C.white, color: C.ink, fontSize: 12.5, fontWeight: 700, cursor: cargandoBusint ? "default" : "pointer", whiteSpace: "nowrap" }}
        >
          {cargandoBusint ? "Consultando Busint…" : "🔄 Traer desde Busint"}
        </button>
      </div>
      {errorBusint && (
        <div style={{ marginBottom: 14, padding: "10px 14px", borderRadius: 8, background: C.redBg, border: `1px solid ${C.red}`, fontSize: 12.5, color: C.red }}>
          ⚠ No se pudo traer de Busint: {errorBusint}
        </div>
      )}
      {datosBusint && !errorBusint && (
        <div style={{ marginBottom: 14, fontSize: 11.5, color: C.slate }}>
          ✓ {fmtNum(datosBusint.length)} filas de Confección/Corte traídas de Busint{generadoEnBusint ? ` (${fmtFechaISO(generadoEnBusint.slice(0, 10))})` : ""}.
        </div>
      )}
      <div style={{ marginBottom: 18, maxWidth: 360 }}>
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Escribe la referencia (ej. GM1002)"
          style={{ width: "100%", padding: "10px 14px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, fontFamily: "inherit" }}
        />
      </div>
      {!busqueda.trim() ? (
        <div style={{ textAlign: "center", padding: 40, color: C.slate, fontSize: 13 }}>Escribe una referencia para ver sus últimas entradas.</div>
      ) : (
        <>
          {datosBusint && (
            <div style={{ marginBottom: 28 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: C.ink, marginBottom: 8 }}>En vivo desde Busint (Confección y Corte)</div>
              {!resultadoBusint.length ? (
                <div style={{ textAlign: "center", padding: 24, color: C.slate, fontSize: 13, background: C.canvas, borderRadius: 12, border: `1px dashed ${C.border}` }}>
                  Busint no tiene mano de obra de Confección/Corte registrada para esta referencia.
                </div>
              ) : (
                <Tabla
                  vacio="Sin filas para esa referencia."
                  columnas={[
                    { key: "fechaISO", label: "Fecha", render: (f) => fmtFechaISO(f.fechaISO) },
                    { key: "numLote", label: "Lote" },
                    { key: "proceso", label: "Proceso" },
                    { key: "emp", label: "Planta", render: (f) => (f.emp == null || f.emp === "" ? "—" : String(f.emp)) },
                    {
                      key: "precioUnidad",
                      label: "Precio Unidad",
                      align: "right",
                      render: (f) => (f.precioUnidad == null ? "—" : `$${fmtNum(f.precioUnidad)}`),
                    },
                    { key: "teorico", label: "Teórico", align: "right", render: (f) => `$${fmtNum(f.teorico)}` },
                    { key: "real", label: "Real", align: "right", render: (f) => `$${fmtNum(f.real)}` },
                    {
                      key: "difer",
                      label: "Diferencia",
                      align: "right",
                      render: (f) => `$${fmtNum(f.difer)}`,
                      color: (f) => (f.difer !== 0 ? C.red : C.green),
                    },
                  ]}
                  filas={resultadoBusint}
                />
              )}
            </div>
          )}
          {!resultado.length && !resultadoBusint.length && cotizadas && (cotizadas.get(normalizarRef(busqueda)) || []).length > 0 && (
            <CotizacionConfeccionBox items={cotizadas.get(normalizarRef(busqueda))} referencia={busqueda.trim().toUpperCase()} />
          )}
          <div style={{ fontSize: 12.5, fontWeight: 800, color: C.ink, marginBottom: 8 }}>Entradas de Planta (subidas a mano)</div>
          {!entradas.length ? (
            <div style={{ textAlign: "center", padding: 40, color: C.slate, fontSize: 13, background: C.canvas, borderRadius: 12, border: `1px dashed ${C.border}` }}>
              Aún no hay ninguna carga de "Entradas de Planta" subida (se sube desde el módulo Planta, botón "Subir Entradas"). En cuanto haya una, se puede buscar por referencia acá mismo.
            </div>
          ) : !resultado.length ? (
            <div style={{ textAlign: "center", padding: 40, color: C.slate, fontSize: 13 }}>No se encontraron entradas de taller con esa referencia.</div>
          ) : (
            <>
              {taller && (
                <div style={{ marginBottom: 14, fontSize: 13, color: C.slate }}>
                  Taller: <span style={{ fontWeight: 800, color: C.ink }}>{taller}</span>
                </div>
              )}
              <Tabla
                vacio="Sin entradas para esa referencia."
                columnas={[
                  { key: "fecha", label: "Fecha", render: (f) => fmtFechaISO(f.fecha) },
                  { key: "nombrePlanta", label: "Taller" },
                  { key: "precioTeorico", label: "Precio teórico", align: "right", render: (f) => `$${fmtNum(f.precioTeorico)}` },
                  {
                    key: "precioEntrada",
                    label: "Precio de entrada",
                    align: "right",
                    render: (f) => `$${fmtNum(f.precioEntrada)}`,
                    color: (f) => (f.precioEntrada !== f.precioTeorico ? C.red : C.green),
                  },
                ]}
                filas={resultado}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
// ─── PROGRAMADOR DE BMP → PLANTA ────────────────────────────────────────────────
// Fila compacta (REF, Lote, Cantidad, Categoría) con un botón "Programar" que
// abre una ventana: ahí se escribe/confirma la referencia para ver de una
// vez cuándo se le han hecho entradas antes (mismo historial del Verificador
// de Precio de Talleres, con "usar" para copiar planta y precio de una
// entrada anterior), se elige la planta destino, el precio de confección, y
// se ve el valor total del lote calculado solo. Es independiente de
// "Programación Diaria" del módulo Planta (esa es sobre lo que Planta Yanko
// va a ENTREGAR); esta es sobre lo que BMP va a ENVIAR. Se guarda en
// Firestore ("planeacion_programacion_bmp") para que quede el registro
// aunque cambie la carga de Hoja1.
function ProgramarLoteBMPModal({ lote, existente, plantas, entradasTalleres, onConfirm, onClose }) {
  const cotizadas = useConfeccionCotizada();
  const [refBuscada, setRefBuscada] = useState(lote.referencia || "");
  const [planta, setPlanta] = useState(existente?.plantaDestino || "");
  const [fecha, setFecha] = useState(existente?.fechaProgramada || today());
  const [precioConfeccion, setPrecioConfeccion] = useState(existente?.precioConfeccion || "");
  // (2026-11-11) Si no hay entradas y hay cotización, el precio se rellena solo con la última versión cotizada, mientras nadie lo haya escrito o elegido a mano.
  const [precioManual, setPrecioManual] = useState(!!existente?.precioConfeccion);
  const elegirPrecio = (v) => { setPrecioManual(true); setPrecioConfeccion(v); };
  const historial = useMemo(() => {
    const ref = normalizarRef(refBuscada);
    if (!ref) return [];
    return (entradasTalleres || [])
      .filter((e) => normalizarRef(e.refExt) === ref || normalizarRef(e.refN) === ref)
      .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""))
      .slice(0, 5);
  }, [entradasTalleres, refBuscada]);
  const cotizacionesRef = useMemo(() => (!historial.length && cotizadas ? cotizadas.get(normalizarRef(refBuscada)) || [] : []), [historial, cotizadas, refBuscada]);
  useEffect(() => {
    if (precioManual) return;
    setPrecioConfeccion(cotizacionesRef.length ? cotizacionesRef[0].valor : "");
  }, [cotizacionesRef, precioManual]);
  const precioAutomatico = !precioManual && cotizacionesRef.length > 0;
  const valorLote = Number(precioConfeccion || 0) * Number(lote.cantidadBMP || 0);
  function confirmar() {
    if (!planta.trim() || !fecha) return;
    onConfirm(planta.trim(), fecha, precioConfeccion);
    onClose();
  }
  return (
    <Modal title={`Programar Lote ${lote.numLote}`} onClose={onClose} width={520}>
      <div style={{ fontSize: 13, color: C.slate, marginBottom: 16 }}>
        {lote.categoria} · {fmtNum(lote.cantidadBMP)} unidades en BMP
      </div>
      <div style={{ marginBottom: 14 }}>
        <label style={{ fontSize: 12, fontWeight: 700, color: C.ink, display: "block", marginBottom: 6 }}>Referencia (para ver entradas anteriores)</label>
        <input
          type="text"
          value={refBuscada}
          onChange={(e) => setRefBuscada(e.target.value)}
          style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }}
        />
      </div>
      {historial.length > 0 ? (
        <div style={{ marginBottom: 16, padding: "10px 12px", background: C.canvas, borderRadius: 8, border: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: C.ink, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.04em" }}>
            🔎 Entradas anteriores · {refBuscada}
          </div>
          {historial.map((h, i) => (
            <div
              key={i}
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 12, padding: "5px 0", borderTop: i > 0 ? `1px solid ${C.border}` : "none" }}
            >
              <span style={{ color: C.slate }}>{fmtFechaISO(h.fecha)} · {h.nombrePlanta}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: C.slate }}>Teórico ${fmtNum(h.precioTeorico)}</span>
                <span style={{ fontWeight: 800, color: h.precioEntrada !== h.precioTeorico ? C.red : C.green }}>Entrada ${fmtNum(h.precioEntrada)}</span>
                <button
                  type="button"
                  onClick={() => { elegirPrecio(h.precioEntrada); setPlanta(h.nombrePlanta || ""); }}
                  style={{ fontSize: 11, color: C.blue, background: "none", border: "none", cursor: "pointer", textDecoration: "underline", padding: 0 }}
                >
                  usar
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : cotizacionesRef.length > 0 ? (
        <>
          <div style={{ fontSize: 11, color: C.slate, marginBottom: 8 }}>
            Sin entradas registradas para "{refBuscada}": {precioAutomatico ? `se tomó el valor de la última versión cotizada (V${cotizacionesRef[0].version}) y se puso como precio; lo puedes cambiar.` : "se muestra el valor de la última versión cotizada."}
          </div>
          <CotizacionConfeccionBox items={cotizacionesRef} referencia={refBuscada.trim().toUpperCase()} onUsar={elegirPrecio} />
        </>
      ) : !(entradasTalleres || []).length ? (
        <div style={{ fontSize: 11, color: C.slate, marginBottom: 16 }}>
          Aún no hay ninguna carga de "Entradas de Planta" subida (se sube desde el módulo Planta) — por eso no hay historial para ninguna referencia todavía. Esto no impide programar el lote.
        </div>
      ) : (
        <div style={{ fontSize: 11, color: C.slate, marginBottom: 16 }}>
          Sin entradas registradas para "{refBuscada}" todavía — puede que este lote nunca se haya enviado antes a un taller. Esto no impide programarlo.
        </div>
      )}
      <div style={{ marginBottom: 14 }}>
        <label style={{ fontSize: 12, fontWeight: 700, color: C.ink, display: "block", marginBottom: 6 }}>Planta / taller destino</label>
        <input
          list="plantas-programador-bmp"
          value={planta}
          onChange={(e) => setPlanta(e.target.value)}
          placeholder="Escribe o elige de la lista"
          style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }}
        />
        <datalist id="plantas-programador-bmp">
          {plantas.map((p) => <option key={p} value={p} />)}
        </datalist>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 8 }}>
        <div>
          <label style={{ fontSize: 12, fontWeight: 700, color: C.ink, display: "block", marginBottom: 6 }}>Fecha comprometida de envío</label>
          <input
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }}
          />
        </div>
        <div>
          <label style={{ fontSize: 12, fontWeight: 700, color: C.ink, display: "block", marginBottom: 6 }}>Precio de confección (por unidad)</label>
          <input
            type="number"
            min={0}
            step="0.01"
            value={precioConfeccion}
            onChange={(e) => elegirPrecio(e.target.value)}
            placeholder="0"
            style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${precioAutomatico ? "#8db3d6" : C.border}`, background: precioAutomatico ? "#f4f9ff" : undefined, borderRadius: 8, fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }}
          />
        </div>
      </div>
      {valorLote > 0 && (
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 18 }}>
          Valor del lote: <strong style={{ color: C.ink }}>${fmtNum(valorLote)}</strong>
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <Btn variant="secondary" onClick={onClose}>Cancelar</Btn>
        <Btn variant="danger" onClick={confirmar} disabled={!planta.trim() || !fecha}>{existente ? "Guardar" : "Programar"}</Btn>
      </div>
    </Modal>
  );
}
function ProgramadorBMPView({ reporteBMP, programacion, plantas, entradasTalleres, onProgramar, onEditar, onCancelar }) {
  const [modalLote, setModalLote] = useState(null);
  const [mostrarVerificador, setMostrarVerificador] = useState(false);
  const porNumLote = useMemo(() => {
    const map = new Map();
    programacion.forEach((p) => map.set(p.numLote, p));
    return map;
  }, [programacion]);
  const costoTotalProgramado = useMemo(
    () => programacion.reduce((s, p) => s + Number(p.precioConfeccion || 0) * Number(p.cantidadBMP || 0), 0),
    [programacion]
  );
  // Verificador de Precio, pero automático por fila (mismo criterio que el
  // Verificador de Planta: última entrada de esa referencia, Precio teórico
  // vs. Precio de entrada, en rojo si no coinciden) — así no hay que
  // escribir la referencia a mano para ver si ya tuvo entradas antes.
  const ultimaEntradaPorRef = useMemo(() => {
    const map = new Map();
    (entradasTalleres || []).forEach((e) => {
      [e.refExt, e.refN].forEach((raw) => {
        const key = normalizarRef(raw);
        if (!key) return;
        const actual = map.get(key);
        if (!actual || (e.fecha || "") > (actual.fecha || "")) map.set(key, e);
      });
    });
    return map;
  }, [entradasTalleres]);
  const existenteAbierto = modalLote ? porNumLote.get(modalLote.numLote) || null : null;
  return (
    <div>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 14, maxWidth: 640 }}>
        Dale Programar a un lote para escribir su referencia, ver sus entradas anteriores, elegir la planta destino, el precio de confección y el valor total del lote.
      </div>
      <div style={{ marginBottom: 14 }}>
        <Btn small variant={mostrarVerificador ? "primary" : "secondary"} onClick={() => setMostrarVerificador((v) => !v)}>
          🔍 Verificador de Precio {mostrarVerificador ? "▲" : "▼"}
        </Btn>
        {mostrarVerificador && (
          <div style={{ marginTop: 12, padding: 16, background: C.white, borderRadius: 14, border: `1px solid ${C.border}` }}>
            <VerificadorPrecioTalleresView entradas={entradasTalleres || []} />
          </div>
        )}
      </div>
      {costoTotalProgramado > 0 && (
        <div style={{ marginBottom: 14 }}>
          <KPI icon="💲" label="Costo Confección Programado" value={`$${fmtNum(costoTotalProgramado)}`} color={C.amber} bg={C.amberBg} />
        </div>
      )}
      {modalLote && (
        <ProgramarLoteBMPModal
          lote={modalLote}
          existente={existenteAbierto}
          plantas={plantas}
          entradasTalleres={entradasTalleres}
          onConfirm={(plantaDestino, fechaProgramada, precioConfeccion) => {
            if (existenteAbierto) onEditar(existenteAbierto.id, plantaDestino, fechaProgramada, precioConfeccion);
            else onProgramar(modalLote, plantaDestino, fechaProgramada, precioConfeccion);
          }}
          onClose={() => setModalLote(null)}
        />
      )}
      <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ background: C.ink }}>
              {["Referencia", "Lote", "Cantidad", "Categoría", "Estado", "Verificador de Precio", ""].map((h, i) => (
                <th key={i} style={{ padding: "9px 12px", color: C.seam, textAlign: i === 2 ? "right" : "left", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!reporteBMP.length ? (
              <tr><td colSpan={7} style={{ textAlign: "center", padding: 30, color: C.slate, fontSize: 13 }}>Sin lotes en BMP.</td></tr>
            ) : (
              reporteBMP.map((l, i) => {
                const p = porNumLote.get(l.numLote) || null;
                const valorLote = p ? Number(p.precioConfeccion || 0) * Number(p.cantidadBMP || 0) : 0;
                const ultimaEntrada = ultimaEntradaPorRef.get(normalizarRef(l.referencia)) || null;
                return (
                  <tr key={l.numLote} style={{ background: p ? C.greenBg : i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                    <td style={{ padding: "7px 12px", fontWeight: 700 }}>{l.referencia}</td>
                    <td style={{ padding: "7px 12px" }}>{l.numLote}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(l.cantidadBMP)}</td>
                    <td style={{ padding: "7px 12px" }}>{l.categoria}</td>
                    <td style={{ padding: "7px 12px" }}>
                      {p ? (
                        <div>
                          <div>🏭 {p.plantaDestino} · {fmtFechaISO(p.fechaProgramada)}</div>
                          {Number(p.precioConfeccion || 0) > 0 && (
                            <div style={{ fontSize: 11, color: C.slate }}>${fmtNum(p.precioConfeccion)}/und · Valor: ${fmtNum(valorLote)}</div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: C.slate }}>Sin programar</span>
                      )}
                    </td>
                    <td style={{ padding: "7px 12px" }}>
                      {ultimaEntrada ? (
                        <div style={{ fontSize: 11 }}>
                          <div style={{ color: C.slate }}>{fmtFechaISO(ultimaEntrada.fecha)} · {ultimaEntrada.nombrePlanta}</div>
                          <div>
                            <span style={{ color: C.slate }}>Teórico ${fmtNum(ultimaEntrada.precioTeorico)}</span>{" "}
                            <span style={{ fontWeight: 800, color: ultimaEntrada.precioEntrada !== ultimaEntrada.precioTeorico ? C.red : C.green }}>
                              Entrada ${fmtNum(ultimaEntrada.precioEntrada)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: C.slate, fontSize: 11 }}>Sin entradas</span>
                      )}
                    </td>
                    <td style={{ padding: "7px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                      <Btn small variant={p ? "secondary" : "primary"} onClick={() => setModalLote(l)}>{p ? "Editar" : "Programar"}</Btn>
                      {p && (
                        <button
                          onClick={() => onCancelar(p.id)}
                          style={{ marginLeft: 8, background: "none", border: "none", color: C.red, cursor: "pointer", fontSize: 11, fontWeight: 700 }}
                        >
                          ✕ Quitar
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
// ─── VISTA PRINCIPAL: INFORMES ─────────────────────────────────────────────────
const REPORTES = [
  { id: "en_planta", label: "En Planta", icon: "🏭" },
  { id: "semiterminado", label: "Semiterminado", icon: "🧶" },
  { id: "bpt", label: "BPT", icon: "🏷" },
  { id: "por_cliente", label: "Por Cliente", icon: "🤝" },
  { id: "cliente_agrupado", label: "Cliente Agrupado", icon: "🏢" },
  { id: "cronograma", label: "Cronograma Entrega", icon: "📅" },
  { id: "por_pedido", label: "Por Pedido", icon: "📦" },
  { id: "bmp", label: "BMP", icon: "🧵" },
  { id: "programacion_yanko", label: "Programación Yanko", icon: "🎯" },
  { id: "programador_bmp", label: "Programador BMP → Planta", icon: "🚚" },
];
function InformesView({
  cargas,
  onAddCarga,
  onDeleteCarga,
  isAdmin,
  entradasTalleres,
  catalogoPlantas,
  programacionBMP,
  onProgramarBMP,
  onEditarProgramacionBMP,
  onCancelarProgramacionBMP,
}) {
  const [showUpload, setShowUpload] = useState(false);
  const [cargaId, setCargaId] = useState(null);
  const [tab, setTab] = useState("en_planta");
  const [programacionPlanta, setProgramacionPlanta] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planta_programacion"), (snap) => {
      setProgramacionPlanta(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    }, () => {});
    return () => unsub();
  }, []);
  const [programacionesProcesos, setProgramacionesProcesos] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_programacion_procesos"), (snap) => {
      setProgramacionesProcesos(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  const [actualizandoDesdeBusint, setActualizandoDesdeBusint] = useState(false);
  const [resultadoDesdeBusint, setResultadoDesdeBusint] = useState(null);
  // (2026-08-21) Genera una carga NUEVA completa desde
  // ApiGen_PanelControlFlujoOperacional (API gen de Busint) — validado
  // lote por lote contra la última Hoja1 subida (135/135 cliente, 135/135
  // fecha conf, 135/135 fecha pedido, 131/135 inventario, las 4
  // diferencias eran lotes ya más actualizados en Busint). No reemplaza
  // "Subir Hoja1": crea una carga aparte, seleccionable como cualquier
  // otra, para no perder la opción manual si algún día Busint falla.
  async function actualizarDesdeBusintGen() {
    setActualizandoDesdeBusint(true);
    setResultadoDesdeBusint(null);
    try {
      const llamar = httpsCallable(functionsClient, "getCargaPlaneacionDesdeBusintGen");
      const resp = await llamar();
      const filasBusint = resp.data?.lotes || [];
      const lotesNuevos = construirLotesDesdeBusintGen(filasBusint);
      const nuevaCarga = { id: uid(), fecha: today(), lotes: lotesNuevos, creadoEn: new Date().toISOString(), origen: "busint_gen" };
      onAddCarga(nuevaCarga);
      setCargaId(nuevaCarga.id);
      setResultadoDesdeBusint({ total: lotesNuevos.length });
    } catch (err) {
      setResultadoDesdeBusint({ error: err?.message || String(err) });
    } finally {
      setActualizandoDesdeBusint(false);
    }
  }
  // Ordena por `creadoEn` (timestamp completo con hora) cuando existe, para
  // que dos cargas del mismo día queden en el orden real en que se subieron
  // — antes solo se ordenaba por `fecha` (solo día), así que el orden entre
  // cargas del mismo día no era confiable.
  const cargasOrdenadas = [...cargas].sort(
    (a, b) => (b.creadoEn || b.fecha).localeCompare(a.creadoEn || a.fecha)
  );
  const cargaActiva = cargaId ? cargasOrdenadas.find((c) => c.id === cargaId) || cargasOrdenadas[0] : cargasOrdenadas[0];
  const lotes = useMemo(() => cargaActiva?.lotes || [], [cargaActiva]);
  // Buscador de lote — global, no depende de en qué pestaña estés parado.
  // Filtra por número de lote o por referencia y, si hay resultados, se
  // muestra un aviso arriba con dónde está cada uno AHORA MISMO
  // (ubicacionActual ya viene calculado por agruparLotes: Corte/BMP/
  // Planta/Semiterminado/BPT), sin que el usuario tenga que ir probando
  // pestaña por pestaña. Además, dentro de Semiterminado y En Planta, sigue
  // filtrando la tabla de esa pestaña como filtro rápido adicional.
  const [busquedaLote, setBusquedaLote] = useState("");
  const [loteMovimientosExpandido, setLoteMovimientosExpandido] = useState(null);
  const [movimientosPorLote, setMovimientosPorLote] = useState({});
  // (2026-10-30, a pedido de Fredy) Cantidades por color y talla de UN lote, desde Busint (misma consulta que usan Devoluciones).
  const [loteTallasExpandido, setLoteTallasExpandido] = useState(null);
  const [tallasPorLote, setTallasPorLote] = useState({});
  // (2026-08-29) Entradas/salidas REALES por proceso, directo de Busint BD
  // (tablas "bmp - entrada plantaproc ref" / "bmp - salida plantaproc ref")
  // — a diferencia del inventario pendiente que ya se muestra arriba, esto
  // es lo que Busint registró como trabajado de verdad en cada proceso
  // (ej. lote 7250: 432 asignados a Bajada de Vinilo, pero Entrada real
  // 396 por un faltante de insumo). Son tablas grandes (~27.000 filas cada
  // una) sin filtro por lote en la API de Busint, así que esto SOLO se
  // consulta cuando el usuario pide un lote puntual (no en cada tecla de
  // la búsqueda normal).
  async function toggleMovimientosLote(numLote) {
    const clave = String(numLote);
    if (loteMovimientosExpandido === clave) {
      setLoteMovimientosExpandido(null);
      return;
    }
    setLoteMovimientosExpandido(clave);
    if (movimientosPorLote[clave]) return; // ya en caché, no repetir la consulta
    setMovimientosPorLote((prev) => ({ ...prev, [clave]: { cargando: true } }));
    try {
      const llamar = httpsCallable(functionsClient, "getMovimientosLoteBusintBD");
      const resp = await llamar({ numLote: clave });
      setMovimientosPorLote((prev) => ({ ...prev, [clave]: { cargando: false, ...resp.data } }));
    } catch (err) {
      setMovimientosPorLote((prev) => ({ ...prev, [clave]: { cargando: false, error: err?.message || String(err) } }));
    }
  }
  async function toggleTallasLote(numLote) {
    const clave = String(numLote);
    if (loteTallasExpandido === clave) {
      setLoteTallasExpandido(null);
      return;
    }
    setLoteTallasExpandido(clave);
    if (tallasPorLote[clave] && !tallasPorLote[clave].error) return; // ya en caché, no repetir la consulta
    setTallasPorLote((prev) => ({ ...prev, [clave]: { cargando: true } }));
    try {
      const llamar = httpsCallable(functionsClient, "consultarLoteParaDevolucion", { timeout: 300000 });
      const resp = await llamar({ lote: clave });
      setTallasPorLote((prev) => ({ ...prev, [clave]: { cargando: false, ...resp.data } }));
    } catch (err) {
      setTallasPorLote((prev) => ({ ...prev, [clave]: { cargando: false, error: err?.message || String(err) } }));
    }
  }
  const busquedaLoteNorm = busquedaLote.trim().toLowerCase();
  // (2026-10-03, a pedido de Fredy) La referencia tambien se compara sin
  // guiones (normalizarRef, ya definido mas arriba en este archivo), para
  // que "978002" y "97-8002" encuentren lo mismo.
  const busquedaLoteRefNorm = normalizarRef(busquedaLote);
  const lotesBuscados = useMemo(() => {
    if (!busquedaLoteNorm) return lotes;
    return lotes.filter(
      (l) =>
        String(l.numLote ?? "").toLowerCase().includes(busquedaLoteNorm) ||
        (l.referencia || "").toLowerCase().includes(busquedaLoteNorm) ||
        (busquedaLoteRefNorm && normalizarRef(l.referencia).includes(busquedaLoteRefNorm))
    );
  }, [lotes, busquedaLoteNorm, busquedaLoteRefNorm]);
  const reporteSemiterminado = useMemo(() => generarSeguimientoSemiterminado(lotesBuscados), [lotesBuscados]);
  const reportePlanta = useMemo(() => generarAgrupadoPlanta(lotesBuscados, "nombrePlanta"), [lotesBuscados]);
  const reporteCliente = useMemo(() => generarAgrupadoPlanta(lotes, "nombreCliente"), [lotes]);
  const reporteClienteAgrupado = useMemo(() => generarAgrupadoPlanta(lotes, "clienteAgrupado"), [lotes]);
  const reporteCronograma = useMemo(() => generarCronograma(lotes, programacionPlanta), [lotes, programacionPlanta]);
  const reportePorPedido = useMemo(() => generarPorPedido(lotes), [lotes]);
  const reporteBMP = useMemo(() => generarBMP(lotes), [lotes]);
  const reporteBPT = useMemo(() => generarBPT(lotes), [lotes]);
  const reporteYanko = useMemo(() => generarProgramacionYanko(lotes), [lotes]);
  const kpis = useMemo(
    () => ({
      total: lotes.length,
      enPlanta: lotes.filter((l) => l.invPlanta > 0).length,
      enBMP: lotes.filter((l) => l.invBMP > 0).length,
      enSemiterminado: lotes.filter((l) => l.invSemiterminado > 0).length,
      vencidos: lotes.filter((l) => l.fechaEntregaPedidoISO && diasEntre(l.fechaEntregaPedidoISO) < 0).length,
    }),
    [lotes]
  );
  async function exportarExcel() {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    // "Informe de Seguimiento": dashboard con KPIs + resumen por proceso (con
    // % de unidades) + detalle de lotes lado a lado, en vez de la antigua
    // hoja plana "Informe Semiterminado".
    {
      const { filas: segFilas, resumen: segResumen, totalLotes: segTotalLotes, totalUnidades: segTotalUnidades, procesosDistintos: segProcesos } = reporteSemiterminado;
      const resumenRows = [
        ["Proceso Donde Quedó", "Lotes", "Unidades", "% Unidades"],
        ...segResumen.map((r) => [r.proceso, r.lotes, r.unidades, `${Math.round(r.pct * 100)}%`]),
        ["TOTAL", segTotalLotes, segTotalUnidades, "100%"],
      ];
      const detalleRows = [
        ["Proceso Donde Quedó", "Num Lote", "Referencia", "Categoría", "Unidades", "Última Salida", "Programado", "Fecha programación"],
        ...segFilas.map((f) => {
          const prog = textoProgramacionExcel(programacionesDeLote(programacionesProcesos, f.numLote, f.procesoDondeQuedo));
          return [f.procesoDondeQuedo, f.numLote, f.referencia, f.categoria, f.unidades, f.ultimaSalida, prog.estado, prog.fecha];
        }),
      ];
      const maxRows = Math.max(resumenRows.length, detalleRows.length);
      const combined = [];
      for (let i = 0; i < maxRows; i++) {
        const left = resumenRows[i] || ["", "", "", ""];
        const right = detalleRows[i] || ["", "", "", "", "", "", "", ""];
        combined.push([...left, "", ...right]);
      }
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ["DASHBOARD DE SEGUIMIENTO — SEMITERMINADO POR PROCESO"],
          ["Lotes en semiterminado agrupados por el proceso donde quedaron (Hoja1)"],
          [],
          ["Total Lotes", "Total Unidades", "Procesos Distintos"],
          [segTotalLotes, segTotalUnidades, segProcesos],
          [],
          ["RESUMEN POR PROCESO", "", "", "", "", "DETALLE DE LOTES POR PROCESO"],
          ...combined,
        ]),
        "Informe de Seguimiento"
      );
    }
    function hojaAgrupada(nombreHoja, primeraCol, data) {
      const filas = [
        [primeraCol, "Categoría", "Num Lote", "Referencia", "Cant. en Planta"],
        ...data.filas.map((f) => [f.grupo, f.categoria, f.numLote, f.referencia, f.cantidad]),
        [],
        ["RESUMEN POR " + primeraCol.toUpperCase()],
        [primeraCol, "Lotes", "Unidades"],
        ...data.resumen.map((r) => [r.grupo, r.lotes, r.unidades]),
        ["TOTAL EN PLANTA", data.totalLotes, data.totalUnidades],
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), nombreHoja);
    }
    hojaAgrupada("Informe En Planta", "Nombre Planta", reportePlanta);
    hojaAgrupada("Informe Por Cliente", "Nombre Cliente", reporteCliente);
    hojaAgrupada("Informe Cliente Agrupado", "Cliente Agrupado", reporteClienteAgrupado);
    const semanas = reporteCronograma.semanas;
    const filasCron = reporteCronograma.filas.map((f) => {
      const row = [f.numLote, f.referencia, f.planta, f.categoria];
      semanas.forEach((s) => row.push(f.semana === s ? f.unidades : ""));
      row.push(f.unidades);
      return row;
    });
    const totalPorSemana = semanas.map((s) => reporteCronograma.filas.filter((f) => f.semana === s).reduce((sum, f) => sum + f.unidades, 0));
    const lotesPorSemana = semanas.map((s) => reporteCronograma.filas.filter((f) => f.semana === s).length);
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Lote", "Referencia", "Planta", "Categoría", ...semanas.map(fmtFechaISO), "Total Unid."],
        ...filasCron,
        ["TOTAL UNIDADES / SEMANA", "", "", "", ...totalPorSemana, reporteCronograma.filas.reduce((s, f) => s + f.unidades, 0)],
        ["TOTAL LOTES / SEMANA", "", "", "", ...lotesPorSemana, reporteCronograma.filas.length],
      ]),
      "Cronograma Entrega"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Num Pedido", "Num Lote", "Referencia", "Categoría", "Nombre Planta", "Ubicación Actual", "Unidades", "Fecha Entrega Conf", "Fecha Entrega Pedido", "Días Restantes", "Estado"],
        ...reportePorPedido.map((r) => [
          r.numPedido, r.numLote, r.referencia, r.categoria, r.nombrePlanta, r.ubicacionActual, r.unidades,
          fmtFechaISO(r.fechaEntregaConf), fmtFechaISO(r.fechaEntregaPedido), r.diasRestantes, r.estado,
        ]),
      ]),
      "Informe Por Pedido"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Categoría", "Cliente", "Referencia", "Num Lote", "Cantidad BMP", "Fecha Corte", "Días para Corte", "Fecha Entrega Pedido", "Días Rest. Pedido"],
        ...reporteBMP.map((r) => [
          r.categoria, r.cliente, r.referencia, r.numLote, r.cantidadBMP,
          fmtFechaISO(r.fechaCorte), r.diasParaCorte, fmtFechaISO(r.fechaEntregaPedido), r.diasRestantesPedido,
        ]),
      ]),
      "Informe BMP"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Cliente", "Num Lote", "Referencia", "Categoría", "Cantidad", "Fecha Ent. BPT", "Origen de la fecha", "Días en BPT"],
        ...reporteBPT.filas.map((f) => [f.cliente, f.numLote, f.referencia, f.categoria, f.cantidad, fmtFechaISO(f.fechaEntBPT), f.fechaEntBPT ? (f.fechaEstimada ? "Estimada" : "Terminación") : "", f.diasEnBPT]),
        [],
        ["RESUMEN POR CLIENTE"],
        ["Cliente", "Lotes", "Unidades"],
        ...reporteBPT.resumen.map((r) => [r.cliente, r.lotes, r.unidades]),
        ["TOTAL EN BPT", reporteBPT.totalLotes, reporteBPT.totalUnidades],
      ]),
      "Informe BPT"
    );
    const totalKamila = reporteYanko.comparacion.reduce(
      (acc, r) => ({
        plantaUnid: acc.plantaUnid + r.plantaUnid,
        plantaLotes: acc.plantaLotes + r.plantaLotes,
        bmpUnid: acc.bmpUnid + r.bmpUnid,
        bmpLotes: acc.bmpLotes + r.bmpLotes,
        total: acc.total + r.total,
      }),
      { plantaUnid: 0, plantaLotes: 0, bmpUnid: 0, bmpLotes: 0, total: 0 }
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Categoría", "Num Pedido", "Num Lote", "Referencia", "Cantidad", "Fecha Entrega Pedido", "Días Restantes"],
        ...reporteYanko.filas.map((r) => [r.categoria, r.numPedido, r.numLote, r.referencia, r.cantidad, fmtFechaISO(r.fechaEntregaPedido), r.diasRestantes]),
        [],
        [],
        ["COMPARACIÓN KAMILA — PLANTA vs BMP"],
        ["Categoría", "Planta Unid", "Lotes Planta", "BMP Unid", "Lotes BMP", "Total Unid"],
        ...reporteYanko.comparacion.map((r) => [r.categoria, r.plantaUnid, r.plantaLotes, r.bmpUnid, r.bmpLotes, r.total]),
        ["TOTAL KAMILA", totalKamila.plantaUnid, totalKamila.plantaLotes, totalKamila.bmpUnid, totalKamila.bmpLotes, totalKamila.total],
      ]),
      "Programación Planta Yanko"
    );
    XLSX.writeFile(wb, `Informes_Planta_${cargaActiva.fecha}.xlsx`);
  }
  return (
    <div>
      {showUpload && (
        <SubirHoja1Modal
          onConfirm={(lotesNuevos) => {
            const nuevaCarga = { id: uid(), fecha: today(), lotes: lotesNuevos, creadoEn: new Date().toISOString() };
            onAddCarga(nuevaCarga);
            setCargaId(nuevaCarga.id);
          }}
          onClose={() => setShowUpload(false)}
        />
      )}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>Informes</h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: C.slate }}>
            {cargaActiva
              ? `Carga del ${cargaActiva.fecha}${cargaActiva.creadoEn ? ` · Actualizado ${fmtFechaHora(cargaActiva.creadoEn)}` : ""}`
              : "Sin cargas de Hoja1 todavía"}
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {cargasOrdenadas.length > 1 && (
            <select
              value={cargaActiva?.id || ""}
              onChange={(e) => setCargaId(e.target.value)}
              style={{ padding: "8px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit" }}
            >
              {cargasOrdenadas.map((c) => (
                <option key={c.id} value={c.id}>
                  Carga {c.fecha}
                  {c.creadoEn ? ` · ${fmtFechaHora(c.creadoEn).split(" ")[1]}` : ""}
                </option>
              ))}
            </select>
          )}
          {cargaActiva && (
            <Btn variant="secondary" onClick={exportarExcel}>📤 Exportar Excel</Btn>
          )}
          <Btn
            variant="secondary"
            onClick={actualizarDesdeBusintGen}
            disabled={actualizandoDesdeBusint}
            title="Genera una carga nueva completa (cliente, fechas, inventario por etapa) en vivo desde Busint, sin subir Excel — validado contra la última Hoja1 subida"
          >
            {actualizandoDesdeBusint ? "Consultando Busint…" : "🔄 Actualizar desde Busint"}
          </Btn>
          <Btn variant="danger" onClick={() => setShowUpload(true)}>📥 Subir Hoja1</Btn>
          {isAdmin && cargaActiva && (
            <button
              onClick={() => onDeleteCarga(cargaActiva.id)}
              title="Eliminar esta carga"
              style={{ background: C.redBg, border: "none", borderRadius: 8, padding: "9px 12px", color: C.red, fontWeight: 700, cursor: "pointer" }}
            >
              🗑
            </button>
          )}
        </div>
      </div>
      {resultadoDesdeBusint && (
        <div
          style={{
            marginBottom: 16,
            padding: "10px 14px",
            borderRadius: 10,
            background: resultadoDesdeBusint.error ? C.redBg : C.greenBg,
            border: `1px solid ${resultadoDesdeBusint.error ? C.red : C.green}`,
            fontSize: 12.5,
            color: C.ink,
          }}
        >
          {resultadoDesdeBusint.error
            ? `⚠ No se pudo traer la carga desde Busint: ${resultadoDesdeBusint.error}`
            : `✓ Se generó una carga nueva con ${resultadoDesdeBusint.total} lote(s) desde Busint.`}
        </div>
      )}
      {!cargaActiva ? (
        <div style={{ textAlign: "center", padding: 48, color: C.slate, fontSize: 14 }}>
          Aún no has subido ninguna Hoja1. Usa "Subir Hoja1" para generar el primer set de informes.
        </div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 12, marginBottom: 20 }}>
            <KPI icon="📦" label="Total lotes" value={fmtNum(kpis.total)} color={C.ink} bg={C.canvas} />
            <KPI icon="🏭" label="En Planta" value={fmtNum(kpis.enPlanta)} color={C.green} bg={C.greenBg} />
            <KPI icon="🧵" label="En BMP" value={fmtNum(kpis.enBMP)} color={C.amber} bg={C.amberBg} />
            <KPI icon="🧶" label="Semiterminado" value={fmtNum(kpis.enSemiterminado)} color={C.violet} bg={C.violetBg} />
            <KPI icon="⚠" label="Pedidos vencidos" value={fmtNum(kpis.vencidos)} color={C.red} bg={C.redBg} />
          </div>
          <div style={{ marginBottom: 16 }}>
            <input
              value={busquedaLote}
              onChange={(e) => setBusquedaLote(e.target.value)}
              placeholder="🔍 Buscar lote por número o referencia — te dice dónde está ahora mismo..."
              style={{ padding: "8px 12px", border: `1.5px solid ${busquedaLote ? C.ink : C.border}`, borderRadius: 8, fontSize: 13, minWidth: 340, outline: "none", fontFamily: "inherit" }}
            />
            {busquedaLoteNorm && (
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                {!lotesBuscados.length ? (
                  <div style={{ padding: "10px 14px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12, fontWeight: 700 }}>
                    Ningún lote coincide con "{busquedaLote}".
                  </div>
                ) : (
                  lotesBuscados.map((l) => (
                    <div key={l.numLote} style={{ padding: "10px 14px", background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 10, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                      <div style={{ fontWeight: 800, color: C.ink, fontSize: 13 }}>Lote #{l.numLote}</div>
                      <div style={{ fontSize: 12, color: C.slate }}>{l.referencia}{l.categoria ? ` · ${l.categoria}` : ""}</div>
                      <div style={{ fontSize: 12, color: C.slate }}>{l.nombreCliente}{l.numPedido ? ` · Pedido #${l.numPedido}` : ""}</div>
                      <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 12, color: C.slate }}>📍 Está en:</span>
                        <UbicacionBadge ubicacion={l.ubicacionActual} />
                        <span style={{ fontSize: 12, color: C.slate, fontWeight: 700 }}>{fmtNum(l.unidadesUbicacion)} und.</span>
                      </div>
                      {l.ubicacionActual === "Planta" && l.nombrePlanta && (
                        <div style={{ fontSize: 12, color: C.slate, width: "100%" }}>Planta: <strong>{l.nombrePlanta}</strong></div>
                      )}
                      {l.ubicacionActual === "Semiterminado" && (
                        <div style={{ fontSize: 12, color: C.slate, width: "100%" }}>
                          Proceso donde quedó: <strong>{l.procesoDondeQuedo || "—"}</strong>{l.ultimaSalidaTexto ? ` · Última salida: ${l.ultimaSalidaTexto}` : ""}
                        </div>
                      )}
                      {(l.procesos || []).some((p) => p.inventario > 0) && (
                        <div style={{ width: "100%", marginTop: 4, padding: 10, background: C.white, border: `1px solid ${C.border}`, borderRadius: 8 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", marginBottom: 6 }}>
                            Dónde quedó represado (por proceso)
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                            {(l.procesos || [])
                              .filter((p) => p.inventario > 0)
                              .map((p, i) => (
                                <div key={i} style={{ fontSize: 12, color: C.ink, display: "flex", gap: 8, flexWrap: "wrap" }}>
                                  <strong>{p.nombre || "(sin nombre)"}</strong>
                                  <span style={{ color: C.blue, fontWeight: 700 }}>{fmtNum(p.inventario)} und.</span>
                                  {p.planta && <span style={{ color: C.slate }}>{p.planta}</span>}
                                  <span style={{ color: C.slate }}>
                                    {p.salidaTexto ? `Salida: ${p.salidaTexto}` : "Sin fecha de salida"}
                                    {" · "}
                                    {p.entregaTexto ? `Entrada: ${p.entregaTexto}` : "Sin fecha de entrada"}
                                  </span>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}
                      <div style={{ width: "100%" }}>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                          <button
                            onClick={() => toggleMovimientosLote(l.numLote)}
                            style={{ padding: "5px 10px", borderRadius: 6, border: `1px solid ${C.border}`, background: C.white, color: C.ink, fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
                          >
                            {loteMovimientosExpandido === String(l.numLote) ? "▲ Ocultar entradas/salidas reales" : "📦 Ver entradas/salidas reales (Busint)"}
                          </button>
                          <button
                            onClick={() => toggleTallasLote(l.numLote)}
                            style={{ padding: "5px 10px", borderRadius: 6, border: `1px solid ${C.border}`, background: C.white, color: C.ink, fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
                          >
                            {loteTallasExpandido === String(l.numLote) ? "▲ Ocultar tallas del lote" : "📏 Ver tallas del lote (Busint)"}
                          </button>
                        </div>
                        {loteMovimientosExpandido === String(l.numLote) && (
                          <div style={{ marginTop: 8, padding: 10, background: C.white, border: `1px solid ${C.border}`, borderRadius: 8 }}>
                            {(() => {
                              const info = movimientosPorLote[String(l.numLote)];
                              if (!info || info.cargando) return <div style={{ fontSize: 12, color: C.slate }}>Consultando Busint (tabla grande, puede tardar)…</div>;
                              if (info.error) return <div style={{ fontSize: 12, color: C.red }}>⚠ {info.error}</div>;
                              const procesos = [...new Set([...(info.entradas || []), ...(info.salidas || [])].map((p) => p.proceso))];
                              if (!procesos.length) return <div style={{ fontSize: 12, color: C.slate }}>Busint no tiene movimientos de entrada/salida registrados para este lote.</div>;
                              return (
                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                  {procesos.map((p) => {
                                    const ent = (info.entradas || []).find((x) => x.proceso === p);
                                    const sal = (info.salidas || []).find((x) => x.proceso === p);
                                    return (
                                      <div key={p} style={{ fontSize: 12, color: C.ink }}>
                                        <strong>{p}</strong>
                                        <span style={{ color: C.green, fontWeight: 700 }}>
                                          {" "}· Entrada: {ent ? fmtNum(ent.total) : "—"}
                                          {ent?.numeros?.length ? <span style={{ color: C.slate, fontWeight: 400 }}> (doc. {ent.numeros.join(", ")})</span> : null}
                                        </span>
                                        <span style={{ color: C.red, fontWeight: 700 }}>
                                          {" "}· Salida: {sal ? fmtNum(sal.total) : "—"}
                                          {sal?.numeros?.length ? <span style={{ color: C.slate, fontWeight: 400 }}> (doc. {sal.numeros.join(", ")})</span> : null}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </div>
                        )}
                        {loteTallasExpandido === String(l.numLote) && (
                          <div style={{ marginTop: 8, padding: 10, background: C.white, border: `1px solid ${C.border}`, borderRadius: 8 }}>
                            {(() => {
                              const info = tallasPorLote[String(l.numLote)];
                              if (!info || info.cargando) return <div style={{ fontSize: 12, color: C.slate }}>Consultando Busint… (puede tardar unos segundos)</div>;
                              if (info.error) return <div style={{ fontSize: 12, color: C.red }}>⚠ {info.error}</div>;
                              if (!info.colores?.length || !info.tallas?.length) return <div style={{ fontSize: 12, color: C.slate }}>Busint no tiene cantidades por talla registradas para este lote.</div>;
                              const infantil = /ni[ñn][oa]/i.test(String(info.grupo || ""));
                              const LETRAS = { T2: "U", T4: "XS", T6: "S", T8: "M", T10: "L", T12: "XL", T14: "2XL", T16: "3XL", T18: "4XL" };
                              const etiqueta = (t) => (infantil ? String(t).replace(/^T/, "") : LETRAS[t] || String(t));
                              const totalColor = (c) => info.tallas.reduce((s, t) => s + (Number(c.tallas?.[t]) || 0), 0);
                              const totalTalla = (t) => info.colores.reduce((s, c) => s + (Number(c.tallas?.[t]) || 0), 0);
                              const totalLote = info.colores.reduce((s, c) => s + totalColor(c), 0);
                              const th = { padding: "7px 12px", color: C.seam, fontSize: 11, textAlign: "right", fontWeight: 700 };
                              const td = { padding: "7px 12px", borderBottom: `1px solid ${C.border}`, textAlign: "right", fontVariantNumeric: "tabular-nums" };
                              return (
                                <div>
                                  <div style={{ fontSize: 11, color: C.slate, marginBottom: 8 }}>
                                    Lote #{l.numLote} · {info.ref || l.referencia} · cantidades por color y talla según Busint · {fmtNum(totalLote)} und. en total
                                  </div>
                                  <div style={{ overflowX: "auto" }}>
                                    <table style={{ borderCollapse: "collapse", fontSize: 12.5, minWidth: 420 }}>
                                      <thead>
                                        <tr style={{ background: C.ink }}>
                                          <th style={{ ...th, textAlign: "left" }}>Color</th>
                                          {info.tallas.map((t) => <th key={t} style={th} title={t}>{etiqueta(t)}</th>)}
                                          <th style={th}>Total</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {info.colores.map((c, i) => (
                                          <tr key={c.color} style={{ background: i % 2 === 0 ? C.canvas : C.white }}>
                                            <td style={{ ...td, textAlign: "left", fontWeight: 600 }}>{c.nombre ? `${c.color} · ${c.nombre}` : c.color}</td>
                                            {info.tallas.map((t) => <td key={t} style={td}>{Number(c.tallas?.[t]) > 0 ? fmtNum(c.tallas[t]) : "—"}</td>)}
                                            <td style={{ ...td, fontWeight: 800 }}>{fmtNum(totalColor(c))}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                      <tfoot>
                                        <tr>
                                          <td style={{ ...td, textAlign: "left", fontWeight: 800, borderTop: `2px solid ${C.ink}`, borderBottom: "none" }}>Total del lote</td>
                                          {info.tallas.map((t) => <td key={t} style={{ ...td, fontWeight: 800, borderTop: `2px solid ${C.ink}`, borderBottom: "none" }}>{fmtNum(totalTalla(t))}</td>)}
                                          <td style={{ ...td, fontWeight: 800, borderTop: `2px solid ${C.ink}`, borderBottom: "none" }}>{fmtNum(totalLote)}</td>
                                        </tr>
                                      </tfoot>
                                    </table>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 6, marginBottom: 18, flexWrap: "wrap" }}>
            {REPORTES.map((r) => (
              <button
                key={r.id}
                onClick={() => setTab(r.id)}
                style={{
                  padding: "8px 14px",
                  borderRadius: 20,
                  border: `1.5px solid ${tab === r.id ? C.ink : C.border}`,
                  background: tab === r.id ? C.ink : C.white,
                  color: tab === r.id ? C.white : C.ink,
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {r.icon} {r.label}
              </button>
            ))}
          </div>
          {tab === "semiterminado" && <BloqueSeguimientoSemiterminado data={reporteSemiterminado} programaciones={programacionesProcesos} />}
          {tab === "bpt" && <BloqueBPT data={reporteBPT} />}
          {tab === "en_planta" && <BloqueAgrupado titulo="Planta" primeraColLabel="Nombre Planta" data={reportePlanta} mostrarFechaEntrega />}
          {tab === "por_cliente" && <BloqueAgrupado titulo="Cliente" primeraColLabel="Nombre Cliente" data={reporteCliente} />}
          {tab === "cliente_agrupado" && <BloqueAgrupado titulo="Cliente Agrupado" primeraColLabel="Cliente Agrupado" data={reporteClienteAgrupado} />}
          {tab === "cronograma" && <BloqueCronograma data={reporteCronograma} />}
          {tab === "por_pedido" && (
            <Tabla
              vacio="Sin pedidos."
              columnas={[
                { key: "numPedido", label: "Num Pedido" },
                { key: "numLote", label: "Num Lote" },
                { key: "referencia", label: "Referencia" },
                { key: "categoria", label: "Categoría" },
                { key: "nombrePlanta", label: "Nombre Planta", render: (f) => f.nombrePlanta || "—" },
                { key: "ubicacionActual", label: "Ubicación Actual" },
                { key: "unidades", label: "Unidades", align: "right", render: (f) => fmtNum(f.unidades) },
                { key: "fechaEntregaConf", label: "Fecha Entrega Conf", render: (f) => fmtFechaISO(f.fechaEntregaConf) || "—" },
                { key: "fechaEntregaPedido", label: "Fecha Entrega Pedido", render: (f) => fmtFechaISO(f.fechaEntregaPedido) || "—" },
                { key: "diasRestantes", label: "Días Restantes", align: "right", render: (f) => (f.diasRestantes ?? "—"), color: (f) => (f.diasRestantes < 0 ? C.red : C.ink) },
                { key: "estado", label: "Estado", render: (f) => <EstadoBadge estado={f.estado} /> },
              ]}
              filas={reportePorPedido}
            />
          )}
          {tab === "bmp" && (
            <Tabla
              vacio="Sin lotes en BMP."
              columnas={[
                { key: "categoria", label: "Categoría" },
                { key: "cliente", label: "Cliente" },
                { key: "referencia", label: "Referencia" },
                { key: "numLote", label: "Num Lote" },
                { key: "cantidadBMP", label: "Cantidad BMP", align: "right", render: (f) => fmtNum(f.cantidadBMP) },
                { key: "fechaCorte", label: "Fecha Corte", render: (f) => fmtFechaISO(f.fechaCorte) || "—" },
                { key: "diasParaCorte", label: "Días para Corte", align: "right", render: (f) => (f.diasParaCorte ?? "—"), color: (f) => (f.diasParaCorte < 0 ? C.red : C.ink) },
                { key: "fechaEntregaPedido", label: "Fecha Entrega Pedido", render: (f) => fmtFechaISO(f.fechaEntregaPedido) || "—" },
                { key: "diasRestantesPedido", label: "Días Rest. Pedido", align: "right", render: (f) => (f.diasRestantesPedido ?? "—"), color: (f) => (f.diasRestantesPedido < 0 ? C.red : C.ink) },
              ]}
              filas={reporteBMP}
            />
          )}
          {tab === "programador_bmp" && (
            <ProgramadorBMPView
              reporteBMP={reporteBMP}
              programacion={programacionBMP || []}
              plantas={catalogoPlantas || []}
              entradasTalleres={entradasTalleres}
              onProgramar={onProgramarBMP}
              onEditar={onEditarProgramacionBMP}
              onCancelar={onCancelarProgramacionBMP}
            />
          )}
          {tab === "programacion_yanko" && (
            <div>
              <Tabla
                vacio="Sin lotes en Industrias Yanko Módulo Centro."
                columnas={[
                  { key: "categoria", label: "Categoría" },
                  { key: "numPedido", label: "Num Pedido" },
                  { key: "numLote", label: "Num Lote" },
                  { key: "referencia", label: "Referencia" },
                  { key: "cantidad", label: "Cantidad", align: "right", render: (f) => fmtNum(f.cantidad) },
                  { key: "fechaEntregaPedido", label: "Fecha Entrega Pedido", render: (f) => fmtFechaISO(f.fechaEntregaPedido) || "—" },
                  { key: "diasRestantes", label: "Días Restantes", align: "right", render: (f) => (f.diasRestantes ?? "—"), color: (f) => (f.diasRestantes < 0 ? C.red : C.ink) },
                ]}
                filas={reporteYanko.filas}
              />
              {reporteYanko.comparacion.length > 0 && (
                <div style={{ marginTop: 24 }}>
                  <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 10 }}>COMPARACIÓN KAMILA — PLANTA vs BMP</div>
                  <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "hidden" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: C.ink }}>
                          {["Categoría", "Planta Unid", "Lotes Planta", "BMP Unid", "Lotes BMP", "Total Unid"].map((h) => (
                            <th key={h} style={{ padding: "9px 12px", color: C.seam, textAlign: h === "Categoría" ? "left" : "right", fontWeight: 700, fontSize: 10 }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {reporteYanko.comparacion.map((r, i) => (
                          <tr key={r.categoria} style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                            <td style={{ padding: "7px 12px" }}>{r.categoria}</td>
                            <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.plantaUnid)}</td>
                            <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.plantaLotes)}</td>
                            <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.bmpUnid)}</td>
                            <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtNum(r.bmpLotes)}</td>
                            <td style={{ padding: "7px 12px", textAlign: "right", fontWeight: 700 }}>{fmtNum(r.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr style={{ background: "#FFF2CC" }}>
                          <td style={{ padding: "8px 12px", fontWeight: 800 }}>TOTAL KAMILA</td>
                          <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right" }}>
                            {fmtNum(reporteYanko.comparacion.reduce((s, r) => s + r.plantaUnid, 0))}
                          </td>
                          <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right" }}>
                            {fmtNum(reporteYanko.comparacion.reduce((s, r) => s + r.plantaLotes, 0))}
                          </td>
                          <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right" }}>
                            {fmtNum(reporteYanko.comparacion.reduce((s, r) => s + r.bmpUnid, 0))}
                          </td>
                          <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right" }}>
                            {fmtNum(reporteYanko.comparacion.reduce((s, r) => s + r.bmpLotes, 0))}
                          </td>
                          <td style={{ padding: "8px 12px", fontWeight: 800, textAlign: "right" }}>
                            {fmtNum(reporteYanko.comparacion.reduce((s, r) => s + r.total, 0))}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
// ─── HOME PLANEACIÓN ────────────────────────────────────────────────────────────
function HomePlaneacion({ onGoInformes, onGoCentroCosto, onGoEstadisticas, onGoControlCalidad }) {
  // (2026-08-31) Pedido explícito de Fredy: 3 tarjetas nuevas junto a
  // Informes — Centro de Costo, Estadísticas y Control de Calidad (ver
  // las 3 vistas nuevas más abajo en este archivo).
  const tarjetas = [
    { icon: "📊", titulo: "Informes", desc: "Sube la Hoja1 y genera Semiterminado, En Planta, Por Cliente, Cronograma de Entrega, Por Pedido, BMP y Programación Yanko.", color: C.blue, bg: C.blueBg, onClick: onGoInformes },
    { icon: "💰", titulo: "Centro de Costo", desc: "Nómina por pagar en cada área versus el valor de lo que cada trabajador está produciendo.", color: C.green, bg: C.greenBg, onClick: onGoCentroCosto },
    { icon: "📈", titulo: "Estadísticas", desc: "Cumplimiento de las programaciones de los líderes de área, y volumen de producción/inventario.", color: C.violet, bg: C.violetBg, onClick: onGoEstadisticas },
    { icon: "🔍", titulo: "Control de Calidad", desc: "Devoluciones y reclamos de cliente por calidad.", color: C.red, bg: C.redBg, onClick: onGoControlCalidad },
  ];
  return (
    <div>
      <div style={{ marginBottom: 28 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>📋 Planeación</h2>
        <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>Informes de producción de Industrias Yanko</p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
        {tarjetas.map((t) => (
          <div
            key={t.titulo}
            onClick={t.onClick}
            style={{ background: C.white, borderRadius: 14, padding: 22, border: `1.5px solid ${C.border}`, cursor: "pointer", transition: "all 0.2s" }}
            onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.borderColor = t.color; }}
            onMouseLeave={(e) => { e.currentTarget.style.transform = "none"; e.currentTarget.style.borderColor = C.border; }}
          >
            <div style={{ width: 46, height: 46, borderRadius: 12, background: t.bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, marginBottom: 14 }}>{t.icon}</div>
            <div style={{ fontWeight: 800, fontSize: 15, color: C.ink, marginBottom: 6 }}>{t.titulo}</div>
            <div style={{ fontSize: 12, color: C.slate, lineHeight: 1.5, marginBottom: 12 }}>{t.desc}</div>
            <div style={{ fontSize: 12, fontWeight: 700, color: t.color }}>Entrar →</div>
          </div>
        ))}
      </div>
    </div>
  );
}
// "Mi Día" de la Planeadora: prioridades del día ordenadas por cercanía de
// vencimiento del pedido — Plantas (cumplimiento), BMP (pendiente de
// programar hacia planta), lotes que se reciben hoy, y programación de
// mesones de hoy (leída de Corte, solo lectura). Cada KPI es clicable y
// despliega el detalle correspondiente en una ventana emergente.
// (2026-10-26, a pedido de Fredy) `visibles`: lista de piezas que se muestran (null = todas, como siempre). Así el Mi Día
// por tarjetas de cada líder puede mostrar solo las que le marcaron en Usuarios. Ids: recibir_hoy, mesones_hoy,
// bmp_vencidos, bmp_urgentes, plantas_vencidas, plantas_urgentes, tabla_plantas, tabla_bmp.
function MiDiaPlaneadoraView({ lotes, reporteBMP, programacionBMP, programacionCorte, corteConfig, bloqueosMeson, visibles = null }) {
  const ver = (id) => !visibles || visibles.includes(id);
  const miDia = useMemo(() => generarMiDiaPlaneadora(lotes, reporteBMP, programacionBMP), [lotes, reporteBMP, programacionBMP]);
  const lotesRecibirHoy = useMemo(() => generarLotesRecibirHoy(lotes), [lotes]);
  const mesonesHoy = useMemo(() => generarMesonesHoy(programacionCorte, corteConfig, bloqueosMeson), [programacionCorte, corteConfig, bloqueosMeson]);
  const plantasVencidas = miDia.plantasIncumpliendo.filter((f) => f.diasRestantes < 0);
  const plantasUrgentes = miDia.plantasIncumpliendo.filter((f) => f.diasRestantes >= 0 && f.diasRestantes <= 7);
  const bmpVencidos = miDia.bmpPendiente.filter((f) => f.diasRestantesPedido < 0);
  const bmpUrgentes = miDia.bmpPendiente.filter((f) => f.diasRestantesPedido >= 0 && f.diasRestantesPedido <= 7);
  // Detalle genérico: cualquier KPI que se haga clic abre este mismo modal,
  // solo cambian título/columnas/filas.
  const [detalle, setDetalle] = useState(null);
  // La Programación de Mesones tiene su propio modal (no el genérico de
  // `detalle`) porque además de la tabla lleva el tablero visual dibujado.
  const [mostrarMesonesModal, setMostrarMesonesModal] = useState(false);
  // (2026-11-19) Promedios por tela para esa ventana: se leen los cortes realizados de pedidos_activos SOLO mientras está abierta
  // (con la caché de Firestore en memoria ya vienen cargados de App.js). null = todavía no hay / sin permiso.
  const [estadisticasCorteHoy, setEstadisticasCorteHoy] = useState(null);
  const [cargandoEstadisticasHoy, setCargandoEstadisticasHoy] = useState(false);
  useEffect(() => {
    if (!mostrarMesonesModal) return undefined;
    setCargandoEstadisticasHoy(true);
    const unsub = onSnapshot(
      collection(db, "pedidos_activos"),
      (snap) => {
        setEstadisticasCorteHoy(estadisticasPorTela(snap.docs.map((d) => d.data())));
        setCargandoEstadisticasHoy(false);
      },
      () => { setEstadisticasCorteHoy(null); setCargandoEstadisticasHoy(false); }
    );
    return () => unsub();
  }, [mostrarMesonesModal]);
  // Las dos tablas de abajo empiezan cerradas — se despliegan al hacer clic
  // en su encabezado, igual que el resto de secciones colapsables de
  // Planeación (ej. el Verificador de Precio dentro de Programador BMP).
  const [mostrarPlantas, setMostrarPlantas] = useState(false);
  const [mostrarBMPPendiente, setMostrarBMPPendiente] = useState(false);
  const columnasPlantas = [
    { key: "estado", label: "Estado", render: (f) => <EstadoBadge estado={f.estado} /> },
    { key: "diasRestantes", label: "Días", align: "right", render: (f) => (f.diasRestantes ?? "—") },
    { key: "numLote", label: "Lote" },
    { key: "referencia", label: "Referencia" },
    { key: "categoria", label: "Categoría" },
    { key: "cliente", label: "Cliente" },
    { key: "planta", label: "Planta" },
    { key: "cantidad", label: "Cantidad", align: "right", render: (f) => fmtNum(f.cantidad) },
    { key: "fechaEntregaConf", label: "Fecha Entrega Conf.", render: (f) => fmtFechaISO(f.fechaEntregaConf) },
  ];
  const columnasBMP = [
    { key: "estado", label: "Estado", render: (f) => <EstadoBadge estado={f.estado} /> },
    { key: "diasRestantesPedido", label: "Días", align: "right", render: (f) => (f.diasRestantesPedido ?? "—") },
    { key: "numLote", label: "Lote" },
    { key: "referencia", label: "Referencia" },
    { key: "categoria", label: "Categoría" },
    { key: "cliente", label: "Cliente" },
    { key: "cantidadBMP", label: "Cantidad", align: "right", render: (f) => fmtNum(f.cantidadBMP) },
    { key: "fechaEntregaPedido", label: "Fecha Entrega Pedido", render: (f) => fmtFechaISO(f.fechaEntregaPedido) },
  ];
  const columnasRecibirHoy = [
    { key: "numLote", label: "Lote" },
    { key: "referencia", label: "Referencia" },
    { key: "categoria", label: "Categoría" },
    { key: "cliente", label: "Cliente" },
    { key: "planta", label: "Planta" },
    { key: "cantidad", label: "Cantidad", align: "right", render: (f) => fmtNum(f.cantidad) },
    { key: "fechaEntregaConf", label: "Fecha Entrega Conf.", render: (f) => fmtFechaISO(f.fechaEntregaConf) },
  ];
  return (
    <div>
      {detalle && (
        <Modal title={detalle.titulo} onClose={() => setDetalle(null)} width={780}>
          <Tabla vacio={detalle.vacio} columnas={detalle.columnas} filas={detalle.filas} />
        </Modal>
      )}
      {mostrarMesonesModal && (
        <Modal title="Programación de mesones — hoy" onClose={() => setMostrarMesonesModal(false)} width={1000}>
          <TableroMesonesHoy items={mesonesHoy} estadisticas={estadisticasCorteHoy} cargandoEstadisticas={cargandoEstadisticasHoy} />
        </Modal>
      )}
      {!visibles && (
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>☀️ Mi Día</h2>
        <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>
          Prioridades de hoy, ordenadas por cercanía de la Fecha Entrega Pedido — lo más próximo a vencer va primero. Haz clic en cualquier KPI para ver el detalle.
        </p>
      </div>
      )}
      {!lotes.length && (
        <div style={{ background: C.white, borderRadius: 14, padding: 24, border: `1px solid ${C.border}`, color: C.slate, fontSize: 13, marginBottom: 20 }}>
          Aún no hay ninguna carga de Hoja1 subida en Informes. Sube una carga para ver aquí las prioridades del día.
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 24 }}>
        {ver("recibir_hoy") && (
        <KPI
          icon="📥" label="Lotes por recibir hoy" value={lotesRecibirHoy.length} color={C.blue} bg={C.blueBg}
          onClick={() => setDetalle({ titulo: "Plantas que deben entregar hoy (Fecha Entrega Conf.)", columnas: columnasRecibirHoy, filas: lotesRecibirHoy, vacio: "Ninguna planta tiene entrega programada para hoy." })}
        />
        )}
        {ver("mesones_hoy") && (
        <KPI
          icon="✂️" label="Programación de mesones (hoy)" value={mesonesHoy.length} color={C.violet} bg={C.violetBg}
          onClick={() => setMostrarMesonesModal(true)}
        />
        )}
        {ver("bmp_vencidos") && (
        <KPI
          icon="📦" label="BMP vencidos (pedido)" value={bmpVencidos.length} color={C.red} bg={C.redBg}
          onClick={() => setDetalle({ titulo: "BMP vencidos respecto al pedido", columnas: columnasBMP, filas: bmpVencidos, vacio: "Sin BMP vencidos." })}
        />
        )}
        {ver("bmp_urgentes") && (
        <KPI
          icon="📦" label="BMP urgentes (≤7 días)" value={bmpUrgentes.length} color={C.amber} bg={C.amberBg}
          onClick={() => setDetalle({ titulo: "BMP urgentes respecto al pedido", columnas: columnasBMP, filas: bmpUrgentes, vacio: "Sin BMP urgentes." })}
        />
        )}
        {ver("plantas_vencidas") && (
        <KPI
          icon="🏭" label="Plantas vencidas" value={plantasVencidas.length} color={C.red} bg={C.redBg}
          onClick={() => setDetalle({ titulo: "Plantas — pedidos vencidos", columnas: columnasPlantas, filas: plantasVencidas, vacio: "Sin plantas vencidas." })}
        />
        )}
        {ver("plantas_urgentes") && (
        <KPI
          icon="🏭" label="Plantas urgentes (≤7 días)" value={plantasUrgentes.length} color={C.amber} bg={C.amberBg}
          onClick={() => setDetalle({ titulo: "Plantas — pedidos urgentes", columnas: columnasPlantas, filas: plantasUrgentes, vacio: "Sin plantas urgentes." })}
        />
        )}
      </div>
      {ver("tabla_plantas") && (
      <div style={{ marginBottom: 28 }}>
        <div
          onClick={() => setMostrarPlantas((v) => !v)}
          style={{ cursor: "pointer", userSelect: "none", display: "flex", alignItems: "baseline", gap: 8 }}
        >
          <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 4 }}>Plantas — cumplimiento de pedidos</div>
          <span style={{ fontSize: 12, color: C.blue, fontWeight: 700 }}>{mostrarPlantas ? "▲ ocultar" : "▼ ver"}</span>
        </div>
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 10 }}>Lotes en planta, ordenados por cuál pedido se vence primero.</div>
        {mostrarPlantas && (
          <Tabla vacio="No hay lotes en planta en la carga activa." columnas={columnasPlantas} filas={miDia.plantasIncumpliendo} />
        )}
      </div>
      )}
      {ver("tabla_bmp") && (
      <div style={{ marginBottom: 28 }}>
        <div
          onClick={() => setMostrarBMPPendiente((v) => !v)}
          style={{ cursor: "pointer", userSelect: "none", display: "flex", alignItems: "baseline", gap: 8 }}
        >
          <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 4 }}>BMP — pendiente de programar hacia planta</div>
          <span style={{ fontSize: 12, color: C.blue, fontWeight: 700 }}>{mostrarBMPPendiente ? "▲ ocultar" : "▼ ver"}</span>
        </div>
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 10 }}>Lotes en BMP que todavía no tienen planta/fecha asignada en Programador BMP → Planta.</div>
        {mostrarBMPPendiente && (
          <Tabla vacio="No hay lotes de BMP pendientes de programar." columnas={columnasBMP} filas={miDia.bmpPendiente} />
        )}
      </div>
      )}
    </div>
  );
}
// Acceso directo de nivel superior a "Mi Día" — se entra desde el menú de
// ATLAS (junto a "Dashboard"), sin pasar primero por el módulo completo de
// Planeación. Trae sus propias suscripciones de Firestore (las mismas 4 que
// antes vivían dentro de ModuloPlaneacion) porque es una pantalla
// independiente, montada por separado desde App.js.
// (2026-10-26, a pedido de Fredy) Las tarjetas de planeación del Mi Día, para mostrarlas dentro del Mi Día por tarjetas de
// cada líder (mismas suscripciones y mismo contenido de MiDiaStandalone, sin encabezado de pantalla completa).
export function MiDiaPlaneacionBloque({ visibles }) {
  const [cargas, setCargas] = useState([]);
  const [programacionBMP, setProgramacionBMP] = useState([]);
  const [programacionCorte, setProgramacionCorte] = useState([]);
  const [corteConfig, setCorteConfig] = useState(null);
  const [bloqueosMeson, setBloqueosMeson] = useState([]);
  useEffect(() => {
    const u1 = onSnapshot(collection(db, "planeacion_cargas"), (snap) => setCargas(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    const u2 = onSnapshot(collection(db, "planeacion_programacion_bmp"), (snap) => setProgramacionBMP(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    const u3 = onSnapshot(collection(db, "corte_programacion"), (snap) => setProgramacionCorte(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    const u4 = onSnapshot(doc(db, "corte_config", "main"), (snap) => setCorteConfig(snap.exists() ? snap.data() : null));
    const u5 = onSnapshot(collection(db, "corte_bloqueos_meson"), (snap) => setBloqueosMeson(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return () => { u1(); u2(); u3(); u4(); u5(); };
  }, []);
  const lotesActivos = useMemo(() => {
    if (!cargas.length) return [];
    const ordenadas = [...cargas].sort((a, b) => (b.creadoEn || b.fecha).localeCompare(a.creadoEn || a.fecha));
    return ordenadas[0]?.lotes || [];
  }, [cargas]);
  const reporteBMPActivo = useMemo(() => generarBMP(lotesActivos), [lotesActivos]);
  return (
    <MiDiaPlaneadoraView
      lotes={lotesActivos}
      reporteBMP={reporteBMPActivo}
      programacionBMP={programacionBMP}
      programacionCorte={programacionCorte}
      corteConfig={corteConfig}
      bloqueosMeson={bloqueosMeson}
      visibles={visibles}
    />
  );
}
export function MiDiaStandalone({ currentUser, onVolver, onLogout }) {
  const [cargas, setCargas] = useState([]);
  const [programacionBMP, setProgramacionBMP] = useState([]);
  const [programacionCorte, setProgramacionCorte] = useState([]);
  const [corteConfig, setCorteConfig] = useState(null);
  const [bloqueosMeson, setBloqueosMeson] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_cargas"), (snap) => {
      setCargas(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      setLoading(false);
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_programacion_bmp"), (snap) => {
      setProgramacionBMP(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "corte_programacion"), (snap) => {
      setProgramacionCorte(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "corte_config", "main"), (snap) => {
      setCorteConfig(snap.exists() ? snap.data() : null);
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "corte_bloqueos_meson"), (snap) => {
      setBloqueosMeson(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);
  // Misma regla que usaba Informes/ModuloPlaneacion: siempre la carga de
  // Hoja1 más reciente, sin selector manual.
  const lotesActivos = useMemo(() => {
    if (!cargas.length) return [];
    const ordenadas = [...cargas].sort((a, b) => (b.creadoEn || b.fecha).localeCompare(a.creadoEn || a.fecha));
    return ordenadas[0]?.lotes || [];
  }, [cargas]);
  const reporteBMPActivo = useMemo(() => generarBMP(lotesActivos), [lotesActivos]);
  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.canvas }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>☀️</div>
          <div style={{ color: C.slate }}>Cargando Mi Día...</div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ minHeight: "100vh", background: C.canvas, fontFamily: "'Inter',-apple-system,sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 32px", background: C.ink }}>
        {onVolver && (
          <button onClick={onVolver} style={{ background: "transparent", border: "1px solid rgba(200,184,162,0.3)", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontWeight: 600, fontSize: 13, color: C.seam }}>
            ← Volver
          </button>
        )}
        <div style={{ flex: 1, fontSize: 14, fontWeight: 800, color: C.white }}>☀️ Mi Día — {currentUser?.name}</div>
        {onLogout && (
          <button onClick={onLogout} style={{ background: "transparent", border: "none", cursor: "pointer", color: "rgba(232,93,74,0.85)", fontWeight: 700, fontSize: 12 }}>
            ⏏ Cerrar sesión
          </button>
        )}
      </div>
      <div style={{ padding: "28px 32px" }}>
        <div style={{ maxWidth: 1400, margin: "0 auto" }}>
          <MiDiaPlaneadoraView
            lotes={lotesActivos}
            reporteBMP={reporteBMPActivo}
            programacionBMP={programacionBMP}
            programacionCorte={programacionCorte}
            corteConfig={corteConfig}
            bloqueosMeson={bloqueosMeson}
          />
        </div>
      </div>
    </div>
  );
}
// (2026-08-31) "Programador de Procesos" — Anny Beltrán (Postura Dije,
// Proceso Adicio. Cordón, Terminación) y Sarai Méndez (el resto de
// procesos, menos Estampación que queda fuera por ahora, a pedido de
// Fredy). Cada líder revisa cuánto tiene pendiente en SU proceso (mismo
// campo `procesos` por lote que ya trae la carga activa de Busint, la que
// usan Mi Día/Informes) y programa una fecha + un trabajador de su equipo
// para que ese lote pase por su proceso. El "equipo" reutiliza el mismo
// campo `areaNomina`/`Área Interna` que ya separa a Anny de Sarai en
// Nómina (Trabajadores con esa misma área) — no se inventó una fuente de
// equipos nueva. El cumplimiento se calcula contra Busint real (entrada o
// salida registrada en ese proceso, en la fecha programada o antes =
// CUMPLIDO; fecha programada ya pasada sin ese movimiento = VENCIDO; el
// resto queda PENDIENTE) usando getMovimientosProcesoBusintBD — una
// consulta pesada (trae 4 tablas completas de Busint BD), por eso es un
// botón "Actualizar cumplimiento" aparte, no algo que se dispare solo en
// cada carga de pantalla.
function estadoProgramacion(fechaProgramada, movEntrada, movSalida) {
  const candidatas = [movEntrada?.primera, movSalida?.primera].filter(Boolean);
  const cumplioEn = candidatas.length ? candidatas.sort()[0] : null;
  if (cumplioEn && cumplioEn <= fechaProgramada) return "CUMPLIDO";
  if (fechaProgramada < today()) return "VENCIDO";
  return "PROGRAMADO";
}

// (2026-09-07, a pedido de Fredy) Version mas minimalista de KPI/Tabla,
// SOLO para "Mi Dia" / Programador de Procesos y el panel de Auditoria
// Busint vs Nomina -- se mantienen los mismos colores de siempre (pastel
// en las tarjetas, franja oscura en el encabezado de las tablas), solo se
// suavizan bordes/sombras y se da mas espacio, sin tocar los componentes
// KPI/Tabla compartidos que usa el resto del ERP (Corte, Contabilidad,
// Bodega, etc.).
// (2026-10-26, a pedido de Fredy) Fila baja de totales (en vez de 4 recuadros grandes) para que Mi Día no sea tan largo.
function KpiFila({ items }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 16 }}>
      {items.map((it) => (
        <div key={it.label} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderRadius: 14, background: it.bg }}>
          <span style={{ fontSize: 20 }}>{it.icon}</span>
          <span style={{ fontSize: 26, fontWeight: 900, color: it.color, lineHeight: 1 }}>{it.value}</span>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: C.slate, lineHeight: 1.25 }}>{it.label}</span>
        </div>
      ))}
    </div>
  );
}
// Botón de sub-pestaña (Hoy / Por programar / Programados...), compartido por el Programador y la lista por programar.
function SubTab({ activo, onClick, children }) {
  return (
    <button onClick={onClick} style={{ padding: "7px 14px", borderRadius: 8, border: `1px solid ${activo ? C.ink : C.border}`, background: activo ? C.ink : C.white, color: activo ? "#fff" : C.slate, fontWeight: 800, fontSize: 12, cursor: "pointer" }}>
      {children}
    </button>
  );
}
function BuscadorMiDia({ value, onChange }) {
  return (
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="🔎 Buscar lote, ref. o trabajador"
      style={{ width: 230, padding: "6px 12px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, fontFamily: "inherit", background: C.white }}
    />
  );
}
function TablaSuave({ columnas, filas, vacio, onRowClick, alto }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  if (!filas.length) {
    return <div style={{ textAlign: "center", padding: 44, color: C.slate, fontSize: 13 }}>{vacio || "Sin datos."}</div>;
  }
  return (
    <div style={{ background: C.white, borderRadius: 16, boxShadow: "0 1px 3px rgba(15,15,25,0.06)", overflow: "auto", ...(alto ? { maxHeight: alto } : {}) }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr style={{ background: C.ink, position: "sticky", top: 0, zIndex: 1 }}>
            {columnas.map((c) => (
              <th key={c.key} style={{ padding: "12px 16px", color: C.seam, textAlign: c.align || "left", fontWeight: 700, fontSize: 10, letterSpacing: "0.04em", whiteSpace: "nowrap" }}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr
              key={f.id ?? i}
              onClick={onRowClick ? () => onRowClick(f) : undefined}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              style={{ background: hoverIdx === i ? "rgba(15,15,25,0.045)" : (i % 2 === 0 ? C.canvas : C.white), borderBottom: `1px solid ${C.border}88`, cursor: onRowClick ? "pointer" : "default", transition: "background 0.1s" }}
            >
              {columnas.map((c) => (
                <td key={c.key} style={{ padding: "10px 16px", textAlign: c.align || "left", whiteSpace: "nowrap", color: c.color ? c.color(f) : C.ink }}>
                  {c.render ? c.render(f) : f[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// (2026-09-07, a pedido de Fredy) Selector de pestanas tipo "segmented
// control" -- SOLO para separar "Programar" de "Auditoria" en Mi Dia, sin
// que se vea todo amontonado en una sola pantalla. Mismos colores de
// siempre (C.canvas de fondo, C.white/C.ink para la pestana activa).
function TabMiDia({ activo, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "9px 18px",
        borderRadius: 10,
        border: "none",
        background: activo ? C.white : "transparent",
        color: activo ? C.ink : C.slate,
        fontWeight: 800,
        fontSize: 13,
        cursor: "pointer",
        boxShadow: activo ? "0 1px 4px rgba(15,15,25,0.10)" : "none",
        transition: "all 0.15s",
      }}
    >
      <span style={{ fontSize: 15 }}>{icon}</span> {label}
    </button>
  );
}

function ProgramadorProcesosView({
  currentUser,
  // opcional: si se pasa, se usa en vez de currentUser.procesosPlaneacion —
  // permite ver esta pantalla como admin, para cualquier área, sin depender
  // del usuario logueado (ver AreasStandalone más abajo).
  procesos,
  // opcional: texto del renglón "Tus procesos: ..." (default sin cambios).
  etiquetaProcesos,
  // (2026-09-06, a pedido de Fredy) Nombre del Área Interna de esta
  // pantalla -- para mostrarle a la líder, arriba de todo, la Auditoría
  // Busint vs Nómina de su área (antes solo vivía en Áreas → Centro de
  // Costo Cierre y las líderes no la veían en su "Mi Día"). En
  // ProgramadorProcesosStandalone es currentUser.areaNomina; en
  // AreasStandalone (viéndolo como admin) es el área elegida
  // (areaActual.nombre).
  area,
  lotesActivos,
  trabajadoresEquipo,
  programaciones,
  // (2026-09-03, a pedido de Fredy) Producción registrada en Nómina --
  // se usa para marcar CUMPLIDO un lote+proceso+trabajador programado en
  // cuanto se le registre su producción, sin depender de Busint.
  produccion,
  movimientos,
  cargandoMovimientos,
  onActualizarMovimientos,
  onProgramar,
  onCancelarProgramacion,
  onCambiarProgramacion,
}) {
  const misProcesos = procesos || currentUser?.procesosPlaneacion || [];
  const [modalProgramar, setModalProgramar] = useState(null);
  const [cambiandoProg, setCambiandoProg] = useState(null);
  const [fechaForm, setFechaForm] = useState(today());
  // (2026-09-28, a pedido de Fredy) Hora de inicio de ESTA tanda
  // programada -- permite programar el mismo lote+proceso más de una vez
  // en el mismo día (ej. una tanda en la mañana y otra en la tarde) y
  // ordenar las tarjetas de "Lotes programados" por hora, no solo por
  // fecha.
  const [horaInicioForm, setHoraInicioForm] = useState("06:00");
  const [trabajadorForm, setTrabajadorForm] = useState("");
  // (2026-10-05, a pedido de Fredy) Quien hace POSTURA DIJE siempre hace
  // tambien TERMINACION (el cordon no, ese va aparte). Al programar un dije
  // se ofrece, ya marcado, programar de una vez la TERMINACION del mismo
  // lote para la misma persona y la misma cantidad. fechaTermForm/
  // horaTermForm vacios = igual que la del dije; si Anny los cambia, se
  // respeta lo que ponga.
  const [tambienTerminacion, setTambienTerminacion] = useState(true);
  const [fechaTermForm, setFechaTermForm] = useState("");
  const [horaTermForm, setHoraTermForm] = useState("");
  // (2026-09-02, a pedido de Fredy) Cantidad a programarle a ESTE
  // trabajador -- para poder repartir un mismo lote+proceso entre 2 o
  // más operadores, cada uno con su propia parte.
  const [cantidadForm, setCantidadForm] = useState("");
  const [filtroProceso, setFiltroProceso] = useState("");
  // (2026-09-30, a pedido de Fredy) Filtro para ver solo lo que esta
  // programado o solo lo que esta sin programar en "Bodega de tu proceso"
  // -- antes solo se podia filtrar por proceso y habia que ir fijandose
  // fila por fila cual tenia el sello "Programado". "" = todos.
  const [filtroEstadoProgramado, setFiltroEstadoProgramado] = useState("");
  const [guardando, setGuardando] = useState(false);
  // (2026-09-03, a pedido de Fredy) Pestaña activa de "Lotes
  // programados" -- "programados" | "vencidos" | "historicos".
  // (2026-10-26, a pedido de Fredy) Mi Día compacto: una sola vista a la vez ("hoy" | "bodega" | "programados" |
  // "vencidos" | "historicos") en vez de todo apilado, con buscador y los últimos 30 históricos.
  const [vista, setVista] = useState("hoy");
  const [busqueda, setBusqueda] = useState("");
  const [verTodosHistoricos, setVerTodosHistoricos] = useState(false);
  const tabLotes = vista === "vencidos" ? "vencidos" : vista === "historicos" ? "historicos" : "programados";
  // (2026-09-07, a pedido de Fredy) Pestana activa de "Mi Dia": Programar
  // (lo de siempre) o Auditoria (el panel de Auditoria Busint vs Nomina) --
  // para que no se vea todo amontonado en una sola pantalla.
  const [pestanaMiDia, setPestanaMiDia] = useState("programar");
  // (2026-10-26, a pedido de Fredy) Cada lote por programar trae su «necesidad» como en Planta: prioridad, por qué y fecha
  // sugerida (ver prioridadPedido en lista-programar-calculo.js). La tabla sale ordenada con las Alta arriba.
  const [filtroPrioridad, setFiltroPrioridad] = useState("");
  const statsPedidos = useMemo(() => estadisticasPedidos(lotesActivos), [lotesActivos]);
  const pendientes = useMemo(() => {
    const filas = [];
    const hoyISO = hoyBogotaISO();
    (lotesActivos || []).forEach((l) => {
      (l.procesos || []).forEach((p) => {
        if (!misProcesos.includes(p.nombre)) return;
        if (!(p.inventario > 0)) return;
        filas.push({
          numLote: l.numLote,
          referencia: l.referencia,
          cliente: l.clienteAgrupado || l.nombreCliente,
          proceso: p.nombre,
          inventario: p.inventario,
          planta: p.planta,
          ...prioridadPedido(l, statsPedidos, hoyISO),
        });
      });
    });
    const rango = { Alta: 0, Media: 1, Normal: 2 };
    return filas.sort((a, b) => (rango[a.prioridad] ?? 3) - (rango[b.prioridad] ?? 3) || (a.diasEntrega ?? 9999) - (b.diasEntrega ?? 9999));
  }, [lotesActivos, misProcesos, statsPedidos]);
  const pendientesFiltrados = filtroProceso ? pendientes.filter((f) => f.proceso === filtroProceso) : pendientes;
  const lookupEntradas = useMemo(() => {
    const m = new Map();
    (movimientos?.entradas || []).forEach((r) => m.set(`${r.numLote}||${r.proceso}`, r));
    return m;
  }, [movimientos]);
  const lookupSalidas = useMemo(() => {
    const m = new Map();
    (movimientos?.salidas || []).forEach((r) => m.set(`${r.numLote}||${r.proceso}`, r));
    return m;
  }, [movimientos]);
  // (2026-09-03, a pedido de Fredy) Igual que lookupEntradas/lookupSalidas
  // pero contra Nómina (Registrar Producción) -- clave por lote+proceso+
  // trabajador porque acá sí importa QUIÉN lo registró (debe ser el mismo
  // trabajador que se programó, no cualquiera).
  const lookupNomina = useMemo(() => {
    const m = new Map();
    (produccion || []).forEach((p) => {
      if (!p.numLote || !p.trabajadorId) return;
      const clave = `${p.numLote}||${p.proceso}||${p.trabajadorId}`;
      if (!m.has(clave)) m.set(clave, p);
    });
    return m;
  }, [produccion]);
  // (2026-09-02, a pedido de Fredy) Cuántas programaciones activas tiene
  // cada lote+proceso -- si hay más de una, ese lote+proceso está
  // "compartido" entre varios trabajadores (ver misProgramaciones y el
  // modal de Programar más abajo). Va ANTES de misProgramaciones porque
  // su callback la usa.
  const conteoPorLoteProceso = useMemo(() => {
    const m = new Map();
    (programaciones || []).filter((p) => misProcesos.includes(p.proceso)).forEach((p) => {
      const clave = `${p.numLote}||${p.proceso}`;
      m.set(clave, (m.get(clave) || 0) + 1);
    });
    return m;
  }, [programaciones, misProcesos]);
  // (2026-09-02, a pedido de Fredy) Cuánto ya está asignado (sumando la
  // cantidad de cada programación activa) por lote+proceso -- para el
  // aviso "✓ Ya programado" de la tabla de pendientes. Una
  // programación vieja sin campo "cantidad" (de antes de este cambio)
  // se cuenta como que ya ocupa TODO lo pendiente, para no dejar
  // repartir por encima de una programación que no se puede medir.
  const asignadoPorLoteProceso = useMemo(() => {
    const m = new Map();
    (programaciones || []).filter((p) => misProcesos.includes(p.proceso)).forEach((p) => {
      const clave = `${p.numLote}||${p.proceso}`;
      if (p.cantidad == null) {
        m.set(clave, Infinity);
        return;
      }
      if (m.get(clave) === Infinity) return;
      m.set(clave, (m.get(clave) || 0) + (Number(p.cantidad) || 0));
    });
    return m;
  }, [programaciones, misProcesos]);
  const misProgramaciones = useMemo(() => {
    return (programaciones || [])
      .filter((p) => misProcesos.includes(p.proceso))
      .map((p) => {
        const clave = `${p.numLote}||${p.proceso}`;
        const movEntrada = lookupEntradas.get(clave);
        const movSalida = lookupSalidas.get(clave);
        const regNomina = lookupNomina.get(`${p.numLote}||${p.proceso}||${p.trabajadorId}`);
        // (2026-09-02, a pedido de Fredy) Si este lote+proceso está
        // repartido entre 2+ trabajadores, Busint (que solo dice si el
        // lote completo se movió, no quién de los dos lo hizo) no sirve
        // para marcar Cumplido -- cada uno depende SOLO de su propio
        // registro en Nómina.
        const compartido = (conteoPorLoteProceso.get(clave) || 0) > 1;
        const estado = regNomina ? "CUMPLIDO" : estadoProgramacion(p.fechaProgramada, compartido ? null : movEntrada, compartido ? null : movSalida);
        // (2026-09-03, a pedido de Fredy) Si se cumplió (por Nómina o por
        // Busint) pero la fecha real fue DESPUÉS de la programada, queda
        // marcado como "llegó vencido" -- se ve en la pestaña Históricos.
        const candidatasBusint = [movEntrada?.primera, movSalida?.primera].filter(Boolean);
        const fechaCumplimiento = regNomina ? regNomina.fecha : (candidatasBusint.length ? candidatasBusint.sort()[0] : null);
        const llegoVencido = estado === "CUMPLIDO" && !!fechaCumplimiento && fechaCumplimiento > p.fechaProgramada;
        return { ...p, estado, movEntrada, movSalida, regNomina, llegoVencido };
      })
      .sort((a, b) => a.fechaProgramada.localeCompare(b.fechaProgramada));
  }, [programaciones, misProcesos, lookupEntradas, lookupSalidas, lookupNomina]);
  const vencidos = misProgramaciones.filter((p) => p.estado === "VENCIDO");
  const cumplidos = misProgramaciones.filter((p) => p.estado === "CUMPLIDO");
  const pendientesProg = misProgramaciones.filter((p) => p.estado === "PROGRAMADO");
  const textoBuscado = busqueda.trim().toLowerCase();
  const coincideBusqueda = (o) =>
    (!filtroProceso || o.proceso === filtroProceso) &&
    (!textoBuscado || [o.numLote, o.referencia, o.cliente, o.trabajadorNombre, o.proceso].some((v) => String(v ?? "").toLowerCase().includes(textoBuscado)));
  const filasLotesBase = (tabLotes === "vencidos" ? vencidos : tabLotes === "historicos" ? cumplidos : pendientesProg).filter(coincideBusqueda);
  const filasLotesTab = tabLotes === "historicos" && !verTodosHistoricos ? filasLotesBase.slice(-30) : filasLotesBase;
  const vacioLotesTab = tabLotes === "vencidos"
    ? "No hay lotes vencidos ahora mismo."
    : tabLotes === "historicos"
    ? "Todavía no hay lotes cumplidos."
    : "No hay lotes programados en tiempo ahora mismo.";
  // (2026-09-02, a pedido de Fredy) Para marcar en la tabla de arriba
  // ("Pendientes por programar") los lote+proceso que YA tienen una
  // programación activa -- así no parece que falta programarlos de nuevo.
  const clavesYaProgramadas = useMemo(() => new Set(misProgramaciones.map((p) => `${p.numLote}||${p.proceso}`)), [misProgramaciones]);
  // (2026-09-30, a pedido de Fredy) Aplica el filtro de "Sin programar" /
  // "Ya programados" encima del filtro por proceso que ya existia.
  const pendientesMostrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const porPrio = filtroPrioridad ? pendientesFiltrados.filter((f) => f.prioridad === filtroPrioridad) : pendientesFiltrados;
    const base = !q ? porPrio : porPrio.filter((f) => [f.numLote, f.referencia, f.cliente, f.proceso].some((v) => String(v ?? "").toLowerCase().includes(q)));
    if (!filtroEstadoProgramado) return base;
    return base.filter((f) => {
      const yaProgramado = clavesYaProgramadas.has(`${f.numLote}||${f.proceso}`);
      return filtroEstadoProgramado === "programado" ? yaProgramado : !yaProgramado;
    });
  }, [pendientesFiltrados, clavesYaProgramadas, filtroEstadoProgramado, busqueda, filtroPrioridad]);
  // (2026-09-02, a pedido de Fredy) Para la tabla de "Lotes programados":
  // cuando un lote sale CUMPLIDO, mostrar qué entrada/salida real de Busint
  // fue la que lo cumplió (unidades y fecha), no solo la palabra "Cumplido".
  function detalleCumplimiento(f) {
    if (f.regNomina) {
      return `✅ Registrado en Nómina: ${fmtNum(f.regNomina.cantidad)} und (${fmtFechaISO(f.regNomina.fecha)})`;
    }
    if (f.estado !== "CUMPLIDO") return null;
    const candidatos = [];
    if (f.movEntrada?.primera) candidatos.push({ tipo: "Entrada", ...f.movEntrada });
    if (f.movSalida?.primera) candidatos.push({ tipo: "Salida", ...f.movSalida });
    if (!candidatos.length) return null;
    candidatos.sort((a, b) => a.primera.localeCompare(b.primera));
    const c = candidatos[0];
    return `${c.tipo}: ${fmtNum(c.total)} und (${fmtFechaISO(c.primera)})`;
  }
  function abrirProgramar(fila) {
    setModalProgramar(fila);
    setFechaForm(fila.fechaSugerida || today());
    setHoraInicioForm("06:00");
    setTrabajadorForm("");
    setTambienTerminacion(true);
    setFechaTermForm("");
    setHoraTermForm("");
    const clave = `${fila.numLote}||${fila.proceso}`;
    const asignado = asignadoPorLoteProceso.get(clave) || 0;
    const restante = asignado === Infinity ? 0 : Math.max(0, fila.inventario - asignado);
    setCantidadForm(restante > 0 ? String(restante) : "");
  }
  async function confirmarProgramar() {
    if (!trabajadorForm || !horaInicioForm || !(Number(cantidadForm) > 0) || excedeCantidadModal) return;
    const trabajador = trabajadoresEquipo.find((t) => t.id === trabajadorForm);
    setGuardando(true);
    try {
      await onProgramar({
        numLote: modalProgramar.numLote,
        referencia: modalProgramar.referencia,
        proceso: modalProgramar.proceso,
        fechaProgramada: fechaForm,
        horaInicio: horaInicioForm,
        trabajadorId: trabajadorForm,
        trabajadorNombre: trabajador?.name || trabajador?.nombre || "",
        cantidad: Number(cantidadForm),
      });
      if (ofreceTerminacion && tambienTerminacion) {
        await onProgramar({
          numLote: modalProgramar.numLote,
          referencia: modalProgramar.referencia,
          proceso: procesoTerminacion,
          fechaProgramada: fechaTermForm || fechaForm,
          horaInicio: horaTermForm || horaInicioForm,
          trabajadorId: trabajadorForm,
          trabajadorNombre: trabajador?.name || trabajador?.nombre || "",
          cantidad: Number(cantidadForm),
          origen: "dije_terminacion",
        });
      }
      setModalProgramar(null);
    } finally {
      setGuardando(false);
    }
  }
  // (2026-09-02, a pedido de Fredy) Para el modal de Programar: quiénes
  // más ya están programados en este mismo lote+proceso (para repartir
  // entre 2+ operadores) y cuánto les toca, más el tope duro -- la suma
  // de lo ya asignado + lo nuevo no puede pasar de lo pendiente real.
  const otrosProgramadosModal = modalProgramar
    ? (programaciones || []).filter((p) => p.numLote === modalProgramar.numLote && p.proceso === modalProgramar.proceso)
    : [];
  const hayProgramacionSinCantidadModal = otrosProgramadosModal.some((p) => p.cantidad == null);
  const yaAsignadoModal = hayProgramacionSinCantidadModal
    ? (modalProgramar?.inventario || 0)
    : otrosProgramadosModal.reduce((s, p) => s + (Number(p.cantidad) || 0), 0);
  const procesoTerminacion = misProcesos.find((n) => normProcesoProg(n) === "TERMINACION") || "";
  const ofreceTerminacion = !!(modalProgramar && procesoTerminacion && normProcesoProg(modalProgramar.proceso) === "POSTURA DIJE");
  const trabajadorModalNombre = (() => {
    const t = trabajadoresEquipo.find((x) => x.id === trabajadorForm);
    return t ? (t.name || t.nombre) : "";
  })();
  const excedeCantidadModal = !!(modalProgramar && Number(cantidadForm) > 0 && (yaAsignadoModal + Number(cantidadForm)) > modalProgramar.inventario);
  const columnasPendientes = [
    { key: "prioridad", label: "Prioridad", render: (f) => <PillPrioridad valor={f.prioridad} /> },
    { key: "numLote", label: "Lote" },
    { key: "referencia", label: "Referencia" },
    { key: "cliente", label: "Cliente" },
    { key: "proceso", label: "Proceso" },
    { key: "inventario", label: "Pendiente", align: "right", render: (f) => fmtNum(f.inventario) },
    { key: "planta", label: "Planta/Taller" },
    { key: "yaProgramado", label: "", render: (f) => {
      const clave = `${f.numLote}||${f.proceso}`;
      if (!clavesYaProgramadas.has(clave)) return null;
      const asignado = asignadoPorLoteProceso.get(clave) || 0;
      const texto = asignado === Infinity ? "✓ Ya programado" : `✓ Programado: ${fmtNum(asignado)}/${fmtNum(f.inventario)}`;
      return <span style={{ fontSize: 11, fontWeight: 700, color: C.blue, background: C.blueBg, borderRadius: 20, padding: "2px 8px", whiteSpace: "nowrap" }}>{texto}</span>;
    } },
    { key: "razonesTxt", label: "Por qué" },
    { key: "fechaSugerida", label: "Fecha sugerida", render: (f) => fmtFechaISO(f.fechaSugerida) || "—" },
    { key: "_accion", label: "", render: (f) => <Btn small onClick={() => abrirProgramar(f)}>📅 Programar</Btn> },
  ];
  // (2026-09-28, a pedido de Fredy) Tarjetas por trabajador (ordenadas por
  // hora de inicio) en vez de tabla larga -- se usa tanto en "Hoy" como en
  // "Lotes programados" (ver renderTarjetasProgramacion más abajo), para
  // que las dos secciones se vean exactamente igual.
  function agruparPorTrabajador(lista) {
    const mapa = new Map();
    lista.forEach((p) => {
      const clave = p.trabajadorId || p.trabajadorNombre || "sin-asignar";
      if (!mapa.has(clave)) mapa.set(clave, { trabajadorNombre: p.trabajadorNombre || "Sin asignar", items: [] });
      mapa.get(clave).items.push(p);
    });
    return Array.from(mapa.values())
      .map((g) => ({ ...g, items: g.items.slice().sort((a, b) => (a.horaInicio || "").localeCompare(b.horaInicio || "")) }))
      .sort((a, b) => a.trabajadorNombre.localeCompare(b.trabajadorNombre, "es"));
  }
  const gruposLotesPorTrabajador = useMemo(() => agruparPorTrabajador(filasLotesTab), [filasLotesTab]);
  // (2026-09-28, a pedido de Fredy) "Hoy" -- agenda del día, SOLO lo
  // programado para la fecha de hoy (sin importar si ya venció una
  // programación de otro día), para que "Mi Día" abra mostrando primero lo
  // que toca hoy.
  const misProgramacionesHoy = useMemo(() => misProgramaciones.filter((p) => p.fechaProgramada === today()), [misProgramaciones]);
  const gruposHoyPorTrabajador = agruparPorTrabajador(misProgramacionesHoy.filter(coincideBusqueda));
  function renderTarjetasProgramacion(grupos, textoVacio) {
    if (!grupos.length) {
      return <div style={{ padding: 20, textAlign: "center", color: C.slate, fontSize: 13, background: C.white, border: `1px solid ${C.border}`, borderRadius: 14 }}>{textoVacio}</div>;
    }
    return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(400px, 1fr))", gap: 14, alignItems: "start" }}>{grupos.map((g) => (
      <div key={g.trabajadorNombre} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", background: C.canvas, borderBottom: `1px solid ${C.border}` }}>
          <AvatarIniciales nombre={g.trabajadorNombre} />
          <div style={{ fontWeight: 700, fontSize: 14, flex: 1 }}>{g.trabajadorNombre}</div>
          <div style={{ fontSize: 11, color: C.slate, fontWeight: 700, background: C.white, border: `1px solid ${C.border}`, borderRadius: 20, padding: "3px 10px" }}>{g.items.length} {g.items.length === 1 ? "lote" : "lotes"}</div>
        </div>
        {g.items.map((f, i) => (
          <div key={f.id} style={{ display: "grid", gridTemplateColumns: "52px 1fr auto auto", gap: 10, alignItems: "center", padding: "9px 14px", borderBottom: i === g.items.length - 1 ? "none" : `1px solid ${C.border}` }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.ink, fontVariantNumeric: "tabular-nums" }}>{f.horaInicio || "—"}</div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>Lote {f.numLote} — Ref. {f.referencia}</div>
              <div style={{ fontSize: 11.5, color: C.slate, marginTop: 2 }}>{f.proceso}{f.cantidad != null ? ` · ${fmtNum(f.cantidad)} und` : ""} · {fmtFechaISO(f.fechaProgramada)}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
              <EstadoBadge estado={f.estado} />
              {f.llegoVencido && <span style={{ fontSize: 10, fontWeight: 700, color: C.red }}>⚠️ Llegó vencido</span>}
              {detalleCumplimiento(f) && <span style={{ fontSize: 10.5, color: C.green, fontWeight: 600, textAlign: "right" }}>{detalleCumplimiento(f)}</span>}
            </div>
            <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
              {onCambiarProgramacion && f.estado !== "CUMPLIDO" && <span onClick={() => setCambiandoProg(f)} style={{ cursor: "pointer", color: C.blue, fontSize: 15 }} title="Cambiar programación y avisar">✎</span>}
              <span onClick={() => onCancelarProgramacion(f.id)} style={{ cursor: "pointer", color: C.red, fontSize: 16 }} title="Cancelar programación">✕</span>
            </span>
          </div>
        ))}
      </div>
    ))}</div>;
  }
  return (
    <div>
      {cambiandoProg && onCambiarProgramacion && (
        <CambiarProgramacionModal p={cambiandoProg} equipo={trabajadoresEquipo} areaTexto={area?.nombre || area} onGuardar={onCambiarProgramacion} onClose={() => setCambiandoProg(null)} />
      )}
      {modalProgramar && (
        <Modal title={`Programar Lote ${modalProgramar.numLote} — ${modalProgramar.proceso}`} onClose={() => setModalProgramar(null)} width={480}>
          <div style={{ fontSize: 13, color: C.slate, marginBottom: 14 }}>
            Referencia {modalProgramar.referencia} — {fmtNum(modalProgramar.inventario)} unidades pendientes en {modalProgramar.proceso}.
          </div>
          <BannerPrioridad lote={modalProgramar} />
          <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Fecha programada</label>
              <input type="date" value={fechaForm} onChange={(e) => setFechaForm(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Hora de inicio</label>
              <input type="time" value={horaInicioForm} onChange={(e) => setHoraInicioForm(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: C.slate, marginTop: -8, marginBottom: 14 }}>
            Puedes programar el mismo lote y proceso más de una vez en el día, cada uno con su propia hora de inicio.
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Trabajador de tu equipo</label>
            <select value={trabajadorForm} onChange={(e) => setTrabajadorForm(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }}>
              <option value="">Seleccionar...</option>
              {trabajadoresEquipo.map((t) => <option key={t.id} value={t.id}>{t.name || t.nombre}</option>)}
            </select>
            {!trabajadoresEquipo.length && (
              <div style={{ fontSize: 11, color: C.red, marginTop: 6 }}>
                No hay trabajadores en tu equipo (misma "Área Interna" que tu usuario) — pide a un administrador que los cree/asigne en Nómina → Trabajadores.
              </div>
            )}
          </div>
          {/* (2026-09-02, a pedido de Fredy) Cantidad a programarle a este
              trabajador -- para repartir un mismo lote+proceso entre 2+
              operadores, cada uno con su propia cantidad. */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Cantidad a programarle</label>
            <input type="number" min="1" value={cantidadForm} onChange={(e) => setCantidadForm(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
          </div>
          {ofreceTerminacion && (
            <div style={{ border: `1.5px solid ${tambienTerminacion ? C.green : C.border}`, background: tambienTerminacion ? C.greenBg : C.white, borderRadius: 10, padding: "12px 14px", marginBottom: 14 }}>
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 700, color: C.ink, cursor: "pointer" }}>
                <input type="checkbox" checked={tambienTerminacion} onChange={(e) => setTambienTerminacion(e.target.checked)} />
                Programar también {procesoTerminacion} {trabajadorModalNombre ? `a ${trabajadorModalNombre}` : "a esta misma persona"}
              </label>
              {tambienTerminacion && (
                <>
                  <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 4, textTransform: "uppercase" }}>Fecha terminación</label>
                      <input type="date" value={fechaTermForm || fechaForm} onChange={(e) => setFechaTermForm(e.target.value)} style={{ width: "100%", padding: "7px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, fontFamily: "inherit" }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 4, textTransform: "uppercase" }}>Hora</label>
                      <input type="time" value={horaTermForm || horaInicioForm} onChange={(e) => setHoraTermForm(e.target.value)} style={{ width: "100%", padding: "7px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, fontFamily: "inherit" }} />
                    </div>
                  </div>
                  <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8 }}>
                    Misma cantidad ({fmtNum(Number(cantidadForm) || 0)}). Puedes cambiar la fecha y la hora, o quitar la marca.
                  </div>
                </>
              )}
            </div>
          )}
          {otrosProgramadosModal.length > 0 && (
            <div style={{ background: C.blueBg, border: `1px solid ${C.blue}`, borderRadius: 10, padding: "10px 14px", fontSize: 12.5, color: C.ink, marginBottom: 14 }}>
              Este lote+proceso ya tiene programado:
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {otrosProgramadosModal.map((p) => (
                  <li key={p.id}>{p.trabajadorNombre || "(sin nombre)"}: {p.cantidad != null ? `${fmtNum(p.cantidad)} und` : "todo lo pendiente (programación anterior a este cambio)"}</li>
                ))}
              </ul>
            </div>
          )}
          {excedeCantidadModal && (
            <div style={{ background: C.redBg, border: `1px solid ${C.red}`, borderRadius: 10, padding: "10px 14px", fontSize: 12.5, color: C.red, fontWeight: 700, marginBottom: 14 }}>
              La suma de lo ya programado ({fmtNum(yaAsignadoModal)}) + esta cantidad ({fmtNum(Number(cantidadForm) || 0)}) supera lo pendiente en este proceso ({fmtNum(modalProgramar.inventario)} und) — no se puede guardar.
            </div>
          )}
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setModalProgramar(null)}>Cancelar</Btn>
            <Btn onClick={confirmarProgramar} disabled={!trabajadorForm || !horaInicioForm || !(Number(cantidadForm) > 0) || excedeCantidadModal || guardando}>{guardando ? "Guardando..." : "Guardar programación"}</Btn>
          </div>
        </Modal>
      )}
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>📋 Programador de Procesos</h2>
        <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>
          {etiquetaProcesos || "Tus procesos"}: {misProcesos.length ? misProcesos.join(", ") : "ninguno asignado todavía"}.
        </p>
      </div>
      {!misProcesos.length && (
        <div style={{ background: C.white, borderRadius: 14, padding: 24, border: `1px solid ${C.border}`, color: C.slate, fontSize: 13, marginBottom: 20 }}>
          {procesos
            ? "Ningún líder tiene esta área asignada todavía (o no tiene procesos marcados en \"Procesos que puede programar\") — sin eso no hay nada que programar aquí."
            : "Tu usuario todavía no tiene procesos asignados. Pide a un administrador que te los asigne en Administrador General → Usuarios → \"Procesos que puede programar\"."}
        </div>
      )}
      <div style={{ display: "inline-flex", gap: 4, padding: 5, background: C.canvas, borderRadius: 14, marginBottom: 24 }}>
        <TabMiDia activo={pestanaMiDia === "programar"} onClick={() => setPestanaMiDia("programar")} icon="📋" label="Programar" />
        <TabMiDia activo={pestanaMiDia === "auditoria"} onClick={() => setPestanaMiDia("auditoria")} icon="🔍" label="Auditoría" />
      </div>
      {pestanaMiDia === "auditoria" ? (
        <AuditoriaBusintNominaPanel area={area} currentUser={currentUser} />
      ) : (
        <>
        {movimientos?.generadoEn && (
          <div style={{ fontSize: 11, color: C.slate, marginBottom: 14 }}>Cumplimiento actualizado: {fmtFechaHora(movimientos.generadoEn)}</div>
        )}
        {!movimientos && (
          <div style={{ fontSize: 11, color: C.amber, marginBottom: 14 }}>Todavía no se ha consultado el cumplimiento contra Busint en esta sesión (se actualiza desde Estadísticas o Mi Día) — mientras tanto, lo que ya esté registrado en Nómina de todos modos se ve Cumplido.</div>
        )}
        <KpiFila items={[
          { icon: "📦", label: "Pendientes por programar", value: pendientes.length, color: C.blue, bg: C.blueBg },
          { icon: "⏳", label: "Programados en tiempo", value: pendientesProg.length, color: C.amber, bg: C.amberBg },
          { icon: "⚠️", label: "Vencidos", value: vencidos.length, color: C.red, bg: C.redBg },
          { icon: "✅", label: "Cumplidos", value: cumplidos.length, color: C.green, bg: C.greenBg },
        ]} />
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          <SubTab activo={vista === "hoy"} onClick={() => setVista("hoy")}>☀️ Hoy · {misProgramacionesHoy.length}</SubTab>
          <SubTab activo={vista === "bodega"} onClick={() => setVista("bodega")}>Por programar · {pendientes.length}</SubTab>
          <SubTab activo={vista === "programados"} onClick={() => setVista("programados")}>Programados · {pendientesProg.length}</SubTab>
          <SubTab activo={vista === "vencidos"} onClick={() => setVista("vencidos")}>Vencidos · {vencidos.length}</SubTab>
          <SubTab activo={vista === "historicos"} onClick={() => setVista("historicos")}>Cumplidos · {cumplidos.length}</SubTab>
          <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <BuscadorMiDia value={busqueda} onChange={setBusqueda} />
            {misProcesos.length > 1 && (
              <select value={filtroProceso} onChange={(e) => setFiltroProceso(e.target.value)} style={{ padding: "6px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, fontFamily: "inherit" }}>
                <option value="">Todos mis procesos</option>
                {misProcesos.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            )}
            {vista === "bodega" && (
              <select value={filtroEstadoProgramado} onChange={(e) => setFiltroEstadoProgramado(e.target.value)} style={{ padding: "6px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, fontFamily: "inherit" }}>
                <option value="">Programados y sin programar</option>
                <option value="sin_programar">Solo sin programar</option>
                <option value="programado">Solo ya programados</option>
              </select>
            )}
          </div>
        </div>
        {vista === "hoy" && (
          <div>
            <div style={{ fontWeight: 800, fontSize: 13, color: C.slate, marginBottom: 10 }}>☀️ Hoy — {fmtFechaISO(today())}</div>
            {renderTarjetasProgramacion(gruposHoyPorTrabajador, "No tienes nada programado para hoy.")}
          </div>
        )}
        {vista === "bodega" && <ChipsPrioridad valor={filtroPrioridad} onChange={setFiltroPrioridad} filas={pendientesFiltrados} />}
        {vista === "bodega" && (
          <TablaSuave alto={520} vacio="No hay lotes pendientes en tus procesos ahora mismo." columnas={columnasPendientes} filas={pendientesMostrados} />
        )}
        {(vista === "programados" || vista === "vencidos" || vista === "historicos") && (
          <div>
            {renderTarjetasProgramacion(gruposLotesPorTrabajador, vacioLotesTab)}
            {vista === "historicos" && filasLotesBase.length > 30 && (
              <div style={{ marginTop: 12, textAlign: "center" }}>
                <Btn small variant="secondary" onClick={() => setVerTodosHistoricos((v) => !v)}>
                  {verTodosHistoricos ? "Ver solo los últimos 30" : `Ver los ${filasLotesBase.length} cumplidos`}
                </Btn>
              </div>
            )}
          </div>
        )}
        </>
      )}
    </div>
  );
}
// Acceso directo de nivel superior a "Programador de Procesos" — igual
// patrón que MiDiaStandalone arriba: pantalla independiente montada desde
// App.js, con sus propias suscripciones de Firestore.
export function ProgramadorProcesosStandalone({ currentUser, onVolver, onLogout, incrustado = false }) {
  const [cargas, setCargas] = useState([]);
  const [trabajadores, setTrabajadores] = useState([]);
  const [programaciones, setProgramaciones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [movimientos, setMovimientos] = useState(null);
  const [cargandoMovimientos, setCargandoMovimientos] = useState(false);
  // (2026-09-02, a pedido de Fredy) El cumplimiento contra Busint se
  // cachea en Firestore -- antes vivía solo en memoria de este
  // componente y se perdía (volvía todo a "Programado") apenas
  // Anny/Sarai salían de esta pantalla y volvían a entrar. Ahora, en
  // cuanto alguien lo actualiza (desde cualquiera de las 3 pantallas
  // que usan este mismo caché), se guarda en Firestore y todos lo ven
  // al entrar, sin volver a consultar Busint.
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "planeacion_cache", "movimientos_procesos"), (snap) => {
      if (snap.exists()) setMovimientos(snap.data());
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_cargas"), (snap) => {
      setCargas(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      setLoading(false);
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_trabajadores"), (snap) => {
      setTrabajadores(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_programacion_procesos"), (snap) => {
      setProgramaciones(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  // (2026-09-03, a pedido de Fredy) Para poder marcar CUMPLIDO un lote+
  // proceso+trabajador en cuanto se le registre su producción en Nómina.
  const [produccion, setProduccion] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_produccion"), (snap) => {
      setProduccion(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  const lotesActivos = useMemo(() => {
    if (!cargas.length) return [];
    const ordenadas = [...cargas].sort((a, b) => (b.creadoEn || b.fecha).localeCompare(a.creadoEn || a.fecha));
    return ordenadas[0]?.lotes || [];
  }, [cargas]);
  const trabajadoresEquipo = useMemo(() => {
    if (!currentUser?.areaNomina) return [];
    return trabajadores.filter((t) => (t.area || "Sin asignar") === currentUser.areaNomina);
  }, [trabajadores, currentUser]);
  const misProgramaciones = useMemo(
    () => programaciones.filter((p) => p.liderUsername === currentUser?.username),
    [programaciones, currentUser]
  );
  async function actualizarMovimientos() {
    setCargandoMovimientos(true);
    try {
      const llamar = httpsCallable(functionsClient, "getMovimientosProcesoBusintBD");
      const resp = await llamar();
      setMovimientos(resp.data);
      await fsSave("planeacion_cache", "movimientos_procesos", resp.data);
    } catch (err) {
      alert(`No se pudo consultar el cumplimiento en Busint: ${err?.message || String(err)}`);
    } finally {
      setCargandoMovimientos(false);
    }
  }
  async function guardarProgramacion(datos) {
    const id = uid();
    const extra = enriquecerProgramacionConLote(datos, lotesActivos);
    await fsSave("planeacion_programacion_procesos", id, {
      ...datos,
      ...extra,
      liderUsername: currentUser?.username || "",
      liderNombre: currentUser?.name || "",
      creadoEn: new Date().toISOString(),
    });
  }
  async function cancelarProgramacion(id) {
    const fila = programaciones.find((x) => x.id === id);
    if (!fila) return;
    await cancelarProgramacionConAviso(fila, { areaTexto: currentUser?.areaNomina, programadoPor: currentUser?.name || currentUser?.username });
  }
  async function cambiarProgramacion(p, nuevo, motivo) {
    await cambiarProgramacionProceso(p, nuevo, motivo, { areaTexto: currentUser?.areaNomina, programadoPor: currentUser?.name || currentUser?.username });
  }
  if (loading) {
    return (
      <div style={{ minHeight: incrustado ? 120 : "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.canvas }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>📋</div>
          <div style={{ color: C.slate }}>Cargando Programador de Procesos...</div>
        </div>
      </div>
    );
  }
  return (
    <div style={incrustado ? {} : { minHeight: "100vh", background: C.canvas, fontFamily: "'Inter',-apple-system,sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      {!incrustado && (
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 32px", background: C.ink }}>
        {onVolver && (
          <button onClick={onVolver} style={{ background: "transparent", border: "1px solid rgba(200,184,162,0.3)", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontWeight: 600, fontSize: 13, color: C.seam }}>
            ← Volver
          </button>
        )}
        <div style={{ flex: 1, fontSize: 14, fontWeight: 800, color: C.white }}>📋 Programador de Procesos — {currentUser?.name}</div>
        {onLogout && (
          <button onClick={onLogout} style={{ background: "transparent", border: "none", cursor: "pointer", color: "rgba(232,93,74,0.85)", fontWeight: 700, fontSize: 12 }}>
            ⏏ Cerrar sesión
          </button>
        )}
      </div>
      )}
      <div style={incrustado ? {} : { padding: "28px 32px" }}>
        <div style={{ maxWidth: 1400, margin: "0 auto" }}>
          <ProgramadorProcesosView
            currentUser={currentUser}
            area={currentUser?.areaNomina}
            lotesActivos={lotesActivos}
            trabajadoresEquipo={trabajadoresEquipo}
            programaciones={misProgramaciones}
            produccion={produccion}
            movimientos={movimientos}
            cargandoMovimientos={cargandoMovimientos}
            onActualizarMovimientos={actualizarMovimientos}
            onProgramar={guardarProgramacion}
            onCancelarProgramacion={cancelarProgramacion}
            onCambiarProgramacion={cambiarProgramacion}
          />
        </div>
      </div>
    </div>
  );
}
// ─── MI LISTA POR PROGRAMAR (Zona calor / Control de calidad) ───────────────
// (2026-10-26, a pedido de Fredy) "Un TODO con las programaciones": el líder ve los lotes que ya llegaron al proceso de su
// área y le falta programar, y programa desde ahí (fecha, hora, trabajador de su equipo y cantidad). "Cumplido" sale SOLO de
// Busint (entrada registrada en el proceso). Cálculo en lista-programar-calculo.js; guarda en la misma colección del
// Programador de Procesos (planeacion_programacion_procesos), así las dos pantallas ven las mismas programaciones.
// Procesos del área: los marcados en Nómina → Área Interna (procesosCentroCosto); si no hay, por defecto TERMOFIJACION para
// Zona calor y EMPAQUE para Control de calidad; si tampoco, los «procesos que puede programar» de su usuario.
const PROCESOS_DEFECTO_LISTA = { ZONACALOR: ["TERMOFIJACION"], CONTROLCALIDAD: ["EMPAQUE"] };
// (2026-10-26, a pedido de Fredy) La «necesidad» del lote por programar, igual que en Planta («En planta Yanko sin programar»):
// prioridad Alta/Media/Normal, por qué y fecha sugerida (regla en lista-programar-calculo.js → prioridadPedido).
function BannerPrioridad({ lote }) {
  if (!lote?.prioridad) return null;
  const col = { Alta: [C.red, C.redBg], Media: [C.amber, C.amberBg], Normal: [C.green, C.greenBg] }[lote.prioridad] || [C.slate, C.canvas];
  return (
    <div style={{ padding: "10px 14px", background: col[1], borderRadius: 8, marginBottom: 14, fontSize: 12, color: col[0], fontWeight: 700 }}>
      Prioridad {lote.prioridad.toUpperCase()}: {lote.razonesTxt}
      {lote.fechaSugerida ? <div style={{ fontWeight: 500, marginTop: 4 }}>Fecha sugerida: {fmtFechaISO(lote.fechaSugerida)} (puedes cambiarla).</div> : null}
    </div>
  );
}
function ChipsPrioridad({ valor, onChange, filas }) {
  const n = (v) => filas.filter((f) => f.prioridad === v).length;
  const items = [
    ["", `Todas (${filas.length})`, C.ink, C.canvas],
    ["Alta", `🔴 Alta (${n("Alta")})`, C.red, C.redBg],
    ["Media", `🟠 Media (${n("Media")})`, C.amber, C.amberBg],
    ["Normal", `🟢 Normal (${n("Normal")})`, C.green, C.greenBg],
  ];
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
      {items.map(([v, txt, color, bg]) => (
        <button key={v || "todas"} onClick={() => onChange(v)} style={{ padding: "6px 14px", borderRadius: 20, border: `1.5px solid ${valor === v ? color : "transparent"}`, background: bg, color, fontWeight: 800, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>
          {txt}
        </button>
      ))}
    </div>
  );
}
function PillPrioridad({ valor }) {
  const mapa = { Alta: { bg: C.redBg, color: C.red }, Media: { bg: C.amberBg, color: C.amber }, Normal: { bg: C.blueBg, color: C.blue } };
  const s = mapa[valor];
  if (!s) return <span style={{ color: C.slate }}>—</span>;
  return <span style={{ padding: "2px 9px", borderRadius: 20, fontSize: 11, fontWeight: 800, background: s.bg, color: s.color, whiteSpace: "nowrap" }}>{valor}</span>;
}
function textoEntregaLista(f) {
  if (!f.fechaEntregaPedido) return "—";
  const d = f.diasEntrega;
  const cuando = d === null || d === undefined ? "" : d < 0 ? ` · vencido hace ${-d} d` : d === 0 ? " · hoy" : ` · en ${d} d`;
  return `${fmtFechaISO(f.fechaEntregaPedido)}${cuando}`;
}
export function ListaPorProgramarBloque({ currentUser, incrustado = true }) {
  const [cargas, setCargas] = useState([]);
  const [trabajadores, setTrabajadores] = useState([]);
  const [areas, setAreas] = useState([]);
  const [programaciones, setProgramaciones] = useState([]);
  const [movimientos, setMovimientos] = useState(null);
  const [cargandoMov, setCargandoMov] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [tab, setTab] = useState("por_programar");
  const [filtroProceso, setFiltroProceso] = useState("");
  const [filtroPrioridad, setFiltroPrioridad] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [verTodosCumplidos, setVerTodosCumplidos] = useState(false);
  const [modal, setModal] = useState(null);
  const [cambiando, setCambiando] = useState(null);
  const [fechaForm, setFechaForm] = useState(hoyBogotaISO());
  const [horaForm, setHoraForm] = useState("06:00");
  const [trabajadorForm, setTrabajadorForm] = useState("");
  const [cantidadForm, setCantidadForm] = useState("");
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    const u1 = onSnapshot(collection(db, "planeacion_cargas"), (snap) => { setCargas(snap.docs.map((d) => ({ ...d.data(), id: d.id }))); setCargando(false); });
    const u2 = onSnapshot(collection(db, "nomina_trabajadores"), (snap) => setTrabajadores(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    const u3 = onSnapshot(collection(db, "nomina_areas"), (snap) => setAreas(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    const u4 = onSnapshot(collection(db, "planeacion_programacion_procesos"), (snap) => setProgramaciones(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    const u6 = onSnapshot(doc(db, "planeacion_cache", "movimientos_procesos"), (snap) => { if (snap.exists()) setMovimientos(snap.data()); });
    return () => { u1(); u2(); u3(); u4(); u6(); };
  }, []);
  const hoy = hoyBogotaISO();
  const lotesActivos = useMemo(() => {
    if (!cargas.length) return [];
    const ordenadas = [...cargas].sort((a, b) => (b.creadoEn || b.fecha).localeCompare(a.creadoEn || a.fecha));
    return ordenadas[0]?.lotes || [];
  }, [cargas]);
  const areaNombre = currentUser?.areaNomina || "";
  const area = useMemo(() => areas.find((a) => normProcesoProg(a.nombre) === normProcesoProg(areaNombre)), [areas, areaNombre]);
  const procesos = useMemo(() => {
    const deArea = area?.procesosCentroCosto || [];
    if (deArea.length) return deArea;
    const porDefecto = PROCESOS_DEFECTO_LISTA[claveAreaHistorico(areaNombre)];
    if (porDefecto) return porDefecto;
    return currentUser?.procesosPlaneacion || [];
  }, [area, areaNombre, currentUser]);
  const equipo = useMemo(
    () => trabajadores.filter((t) => t.activo !== false && areaNombre && (t.area || "Sin asignar") === areaNombre),
    [trabajadores, areaNombre]
  );
  const lista = useMemo(
    () => armarListaPorProgramar({ lotes: lotesActivos, procesos, programaciones, entradas: movimientos?.entradas || [], hoyISO: hoy }),
    [lotesActivos, procesos, programaciones, movimientos, hoy]
  );
  const r = lista.resumen;
  const q = busqueda.trim().toLowerCase();
  const filtrarProc = (f) =>
    (!filtroProceso || normProcesoProg(f.proceso) === normProcesoProg(filtroProceso)) &&
    (!q || [f.numLote, f.referencia, f.cliente, f.trabajadorNombre, f.proceso].some((v) => String(v ?? "").toLowerCase().includes(q)));
  const porProgramarBase = lista.porProgramar.filter(filtrarProc);
  const porProgramar = porProgramarBase.filter((f) => !filtroPrioridad || f.prioridad === filtroPrioridad);
  const programados = lista.programados.filter(filtrarProc);
  const vencidos = lista.vencidos.filter(filtrarProc);
  const cumplidosTodos = lista.cumplidos.filter(filtrarProc);
  const cumplidos = verTodosCumplidos ? cumplidosTodos : cumplidosTodos.slice(0, 30);
  async function actualizarCumplimiento() {
    setCargandoMov(true);
    try {
      const llamar = httpsCallable(functionsClient, "getMovimientosProcesoBusintBD");
      const resp = await llamar();
      setMovimientos(resp.data);
      await fsSave("planeacion_cache", "movimientos_procesos", resp.data);
    } catch (err) {
      alert(`No se pudo consultar el cumplimiento en Busint: ${err?.message || String(err)}`);
    } finally {
      setCargandoMov(false);
    }
  }
  function abrirProgramar(f) {
    setModal(f);
    setFechaForm(f.fechaSugerida || hoy);
    setHoraForm("06:00");
    setTrabajadorForm("");
    setCantidadForm(String(f.restante));
  }
  const excede = !!(modal && Number(cantidadForm) > modal.restante);
  const puedeGuardar = !!(modal && trabajadorForm && horaForm && fechaForm && Number(cantidadForm) > 0 && !excede && !guardando);
  async function guardarProgramacion() {
    if (!puedeGuardar) return;
    const t = equipo.find((x) => x.id === trabajadorForm);
    setGuardando(true);
    try {
      await fsSave("planeacion_programacion_procesos", uid(), {
        numLote: modal.numLote,
        referencia: modal.referencia,
        proceso: modal.proceso,
        fechaProgramada: fechaForm,
        horaInicio: horaForm,
        trabajadorId: trabajadorForm,
        trabajadorNombre: t?.name || t?.nombre || "",
        cantidad: Number(cantidadForm),
        liderUsername: currentUser?.username || "",
        liderNombre: currentUser?.name || "",
        creadoEn: new Date().toISOString(),
        origen: "lista_por_programar",
        numPedido: modal.numPedido ?? null,
        prioridad: modal.prioridad || null,
      });
      setModal(null);
    } finally {
      setGuardando(false);
    }
  }
  async function cancelar(p) {
    if (!window.confirm(`¿Quitar la programación del lote ${p.numLote} (${p.proceso}) de ${p.trabajadorNombre || "sin nombre"}?`)) return;
    await cancelarProgramacionConAviso(p, { areaTexto: areaNombre, programadoPor: currentUser?.name || currentUser?.username });
  }
  async function cambiarProgramacion(p, nuevo, motivo) {
    await cambiarProgramacionProceso(p, { ...nuevo, prioridad: p.prioridad, numPedido: p.numPedido }, motivo, { areaTexto: areaNombre, programadoPor: currentUser?.name || currentUser?.username });
  }
  function btnTab(id, label, n) {
    return <SubTab key={id} activo={tab === id} onClick={() => setTab(id)}>{label} · {n}</SubTab>;
  }
  const estiloSelect = { padding: "5px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, fontFamily: "inherit" };
  const colsProgramados = [
    { key: "fechaProgramada", label: "Fecha", render: (p) => fmtFechaISO(p.fechaProgramada) },
    { key: "horaInicio", label: "Hora", render: (p) => p.horaInicio || "—" },
    { key: "numLote", label: "Lote" },
    { key: "referencia", label: "Referencia" },
    { key: "trabajadorNombre", label: "Trabajador" },
    { key: "cantidad", label: "Cantidad", align: "right", render: (p) => (p.cantidad != null ? fmtNum(p.cantidad) : "todo") },
    { key: "prioridad", label: "Prioridad", render: (p) => <PillPrioridad valor={p.prioridad} /> },
    { key: "estado", label: "Estado", render: (p) => (
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
        <EstadoBadge estado={p.estado} />
        {p.parcial && <span style={{ fontSize: 10.5, color: C.amber, fontWeight: 700 }}>parcial {fmtNum(p.hecho)}/{fmtNum(p.cantidad)}</span>}
      </span>
    ) },
    { key: "_x", label: "", render: (p) => (
      <span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}>
        <span onClick={() => setCambiando(p)} style={{ cursor: "pointer", color: C.blue, fontSize: 14 }} title="Cambiar la programación y avisar">✎</span>
        <span onClick={() => cancelar(p)} style={{ cursor: "pointer", color: C.red, fontSize: 15 }} title="Quitar programación">✕</span>
      </span>
    ) },
  ];
  const colsCumplidos = [
    { key: "fechaCumplimiento", label: "Cumplido (Busint)", render: (p) => fmtFechaISO(p.fechaCumplimiento) },
    { key: "numLote", label: "Lote" },
    { key: "referencia", label: "Referencia" },
    { key: "proceso", label: "Proceso" },
    { key: "trabajadorNombre", label: "Trabajador" },
    { key: "cantidad", label: "Cantidad", align: "right", render: (p) => (p.cantidad != null ? fmtNum(p.cantidad) : fmtNum(p.hecho)) },
    { key: "fechaProgramada", label: "Programado para", render: (p) => fmtFechaISO(p.fechaProgramada) },
    { key: "llegoVencido", label: "", render: (p) => (p.llegoVencido ? <span style={{ fontSize: 10.5, fontWeight: 700, color: C.red }}>⚠️ Llegó vencido</span> : <span style={{ fontSize: 10.5, fontWeight: 700, color: C.green }}>A tiempo</span>) },
  ];
  const colsPorProgramar = [
    { key: "prioridad", label: "Prioridad", render: (f) => <PillPrioridad valor={f.prioridad} /> },
    { key: "numLote", label: "Lote" },
    { key: "referencia", label: "Referencia" },
    { key: "cliente", label: "Cliente" },
    { key: "proceso", label: "Proceso" },
    { key: "razonesTxt", label: "Por qué" },
    { key: "fechaEntregaPedido", label: "Entrega del pedido", color: (f) => (f.diasEntrega !== null && f.diasEntrega < 0 ? C.red : C.ink), render: (f) => textoEntregaLista(f) },
    { key: "restante", label: "Por programar", align: "right", render: (f) => fmtNum(f.restante) },
    { key: "programado", label: "", render: (f) => (f.programado > 0 ? <span style={{ fontSize: 11, fontWeight: 700, color: C.blue, background: C.blueBg, borderRadius: 20, padding: "2px 8px", whiteSpace: "nowrap" }}>ya programado {fmtNum(f.programado)}</span> : null) },
    { key: "fechaSugerida", label: "Fecha sugerida", render: (f) => fmtFechaISO(f.fechaSugerida) || "—" },
    { key: "_a", label: "", render: (f) => <Btn small onClick={() => abrirProgramar(f)}>📅 Programar</Btn> },
  ];
  if (cargando) {
    return <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>Cargando tu lista por programar...</div>;
  }
  return (
    <div style={incrustado ? { marginBottom: 28 } : {}}>
      {cambiando && <CambiarProgramacionModal p={cambiando} equipo={equipo} areaTexto={areaNombre} onGuardar={cambiarProgramacion} onClose={() => setCambiando(null)} />}
      {modal && (
        <Modal title={`Programar Lote ${modal.numLote} — ${modal.proceso}`} onClose={() => setModal(null)} width={480}>
          <div style={{ fontSize: 13, color: C.slate, marginBottom: 14 }}>
            Referencia {modal.referencia} — faltan por programar {fmtNum(modal.restante)} de {fmtNum(modal.inventario)} unidades que hay en {modal.proceso}.
          </div>
          <BannerPrioridad lote={modal} />
          <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Fecha</label>
              <input type="date" value={fechaForm} onChange={(e) => setFechaForm(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Hora de inicio</label>
              <input type="time" value={horaForm} onChange={(e) => setHoraForm(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
            </div>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Trabajador de tu equipo</label>
            <select value={trabajadorForm} onChange={(e) => setTrabajadorForm(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }}>
              <option value="">Seleccionar...</option>
              {equipo.map((t) => <option key={t.id} value={t.id}>{t.name || t.nombre}</option>)}
            </select>
            {!equipo.length && (
              <div style={{ fontSize: 11, color: C.red, marginTop: 6 }}>
                No hay trabajadores en tu equipo (Área Interna «{areaNombre || "sin área"}») — pide a un administrador que los asigne en Nómina → Trabajadores.
              </div>
            )}
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Cantidad a programarle</label>
            <input type="number" min="1" value={cantidadForm} onChange={(e) => setCantidadForm(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
            <div style={{ fontSize: 11.5, color: C.slate, marginTop: 6 }}>Puedes repartir el lote entre varios trabajadores: programa una parte ahora y el resto después.</div>
          </div>
          {excede && (
            <div style={{ background: C.redBg, border: `1px solid ${C.red}`, borderRadius: 10, padding: "10px 14px", fontSize: 12.5, color: C.red, fontWeight: 700, marginBottom: 14 }}>
              Solo faltan {fmtNum(modal.restante)} por programar en este lote — la cantidad no puede pasar de ahí.
            </div>
          )}
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setModal(null)}>Cancelar</Btn>
            <Btn onClick={guardarProgramacion} disabled={!puedeGuardar}>{guardando ? "Guardando..." : "Guardar programación"}</Btn>
          </div>
        </Modal>
      )}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900, color: C.ink }}>📝 Mi lista por programar</h2>
          <p style={{ margin: "6px 0 0", fontSize: 13, color: C.slate }}>
            {areaNombre || "Sin área"} · procesos: {procesos.length ? procesos.join(", ") : "ninguno asignado todavía"}. «Cumplido» sale solo de Busint.
          </p>
        </div>
        <div style={{ textAlign: "right" }}>
          <Btn small variant="secondary" onClick={actualizarCumplimiento} disabled={cargandoMov}>{cargandoMov ? "Consultando Busint..." : "🔄 Actualizar cumplimiento"}</Btn>
          <div style={{ fontSize: 11, color: movimientos?.generadoEn ? C.slate : C.amber, marginTop: 4 }}>
            {movimientos?.generadoEn ? `Cumplimiento al ${fmtFechaHora(movimientos.generadoEn)}` : "Aún no se ha consultado Busint"}
          </div>
        </div>
      </div>
      {!procesos.length && (
        <div style={{ background: C.white, borderRadius: 14, padding: 22, border: `1px solid ${C.border}`, color: C.slate, fontSize: 13, marginBottom: 16 }}>
          Tu área todavía no tiene procesos asignados. Un administrador debe marcarlos en Nómina → Administrativo → Área Interna («{areaNombre || "tu área"}») para que aparezcan los lotes.
        </div>
      )}
      <KpiFila items={[
        { icon: "📦", label: `Por programar · ${fmtNum(r.unidadesPorProgramar)} und`, value: r.porProgramar, color: C.blue, bg: C.blueBg },
        { icon: "⏳", label: `Programados · ${r.programadosHoy} para hoy`, value: r.programados, color: C.amber, bg: C.amberBg },
        { icon: "⚠️", label: "Vencidos", value: r.vencidos, color: C.red, bg: C.redBg },
        { icon: "✅", label: "Cumplidos (Busint)", value: r.cumplidos, color: C.green, bg: C.greenBg },
      ]} />
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {btnTab("por_programar", "Por programar", porProgramar.length)}
        {btnTab("programados", "Programados", programados.length)}
        {btnTab("vencidos", "Vencidos", vencidos.length)}
        {btnTab("cumplidos", "Cumplidos", cumplidosTodos.length)}
        <span style={{ marginLeft: "auto" }}><BuscadorMiDia value={busqueda} onChange={setBusqueda} /></span>
        {procesos.length > 1 && (
          <select value={filtroProceso} onChange={(e) => setFiltroProceso(e.target.value)} style={estiloSelect}>
            <option value="">Todos mis procesos</option>
            {procesos.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        )}
      </div>
      {tab === "por_programar" && <ChipsPrioridad valor={filtroPrioridad} onChange={setFiltroPrioridad} filas={porProgramarBase} />}
      {tab === "por_programar" && <TablaSuave alto={520} vacio="No tienes lotes pendientes por programar. ¡Todo programado!" columnas={colsPorProgramar} filas={porProgramar} />}
      {tab === "programados" && <TablaSuave alto={520} vacio="No hay lotes programados en tiempo." columnas={colsProgramados} filas={programados} />}
      {tab === "vencidos" && <TablaSuave alto={520} vacio="No hay lotes vencidos." columnas={colsProgramados} filas={vencidos} />}
      {tab === "cumplidos" && (
        <>
          <TablaSuave alto={520} vacio="Todavía no hay lotes cumplidos en Busint." columnas={colsCumplidos} filas={cumplidos} />
          {cumplidosTodos.length > 30 && (
            <div style={{ marginTop: 12, textAlign: "center" }}>
              <Btn small variant="secondary" onClick={() => setVerTodosCumplidos((v) => !v)}>{verTodosCumplidos ? "Ver solo los últimos 30" : `Ver los ${cumplidosTodos.length} cumplidos`}</Btn>
            </div>
          )}
        </>
      )}
    </div>
  );
}
// ─── CENTRO DE COSTO (Planeación) ──────────────────────────────────────────
// Mismo patrón que "Centro de Costo — Corte" (modulo-corte.jsx, primer
// centro de costo del aplicativo): por cada trabajador de un Área Interna,
// compara cuánto le cuesta a la empresa (su sueldo, prorrateado por
// período: Día/Mes/Año) contra cuánto "generó" en producción registrada en
// Nómina (nomina_produccion.total, ya valorado con el precio máximo
// vigente de cada proceso — ver "Costeo por proceso/referencia" en el
// documento del proyecto). Pedido explícito de Fredy (2026-08-31): "EL
// CENTRO DE COSTO ES TOMAR LA NOMINA QUE DEBO PAGAR EN ESA AREA VERSUS A LO
// QUE ESTA HACEINDO CADA TRABAJADOR DEL AREA" — mismo concepto que ya
// existe en Corte, aplicado ahora a las áreas de Nómina/Planeación (hoy:
// el equipo de Anny Beltrán y el de Sarai Méndez). Un trabajador sin
// sueldo cargado en Nómina se marca aparte (no se le puede calcular costo)
// para que el balance no se lea como más positivo de lo que realmente es.
function diasHabiles(mes, anio) {
  // (2026-11-05) Días de trabajo reales: sin festivos, con el sábado antes de un lunes festivo (ver dias-habiles.js).
  return diasDeTrabajoDelMes(anio, mes);
}
const DIAS_LABORALES_MES = 20;
const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
// Dado el historial de Areas Internas de un trabajador (guardado
// automaticamente por guardarTrabajador en modulo-nomina.jsx cada vez
// que le cambian el Area), dice en cual estaba en una fecha puntual --
// para que Centro de Costo de un mes/anio pasado no le atribuya a la
// persona el Area de HOY si para ese entonces estaba en otra (a pedido
// de Fredy 2026-09-10, caso Andres Felipe Becerra). Sin historial
// (nunca le han cambiado el Area desde que existe este campo), cae de
// vuelta al Area actual -- no cambia nada para quien nunca se ha movido.
function areaEnFecha(t, fechaISO) {
  const historial = t?.historialAreas;
  if (!historial || !historial.length) return t?.area || "Sin asignar";
  for (const tramo of historial) {
    const desdeOk = !tramo.desde || fechaISO >= tramo.desde;
    const hastaOk = !tramo.hasta || fechaISO <= tramo.hasta;
    if (desdeOk && hastaOk) return tramo.area || "Sin asignar";
  }
  return historial[0]?.area || t?.area || "Sin asignar";
}
// (2026-09-14, a pedido de Fredy) Provision mensual de prestaciones
// sociales + aportes patronales, para sumar al costo de nomina del
// Centro de Costo (ver costoMensualCompletoCC mas abajo). Tasas
// duplicadas desde modulo-nomina.jsx -- mantener iguales si cambian alla.
const SMMLV_2026_CC = 1750905;
const TOPE_SUELDO_PARA_AUXILIO_CC = SMMLV_2026_CC * 2;
const TASA_CESANTIAS_MENSUAL_CC = 0.0833;
const TASA_PRIMA_MENSUAL_CC = 0.0833;
const TASA_VACACIONES_MENSUAL_CC = 0.0417;
const TASA_INTERES_CESANTIAS_ANUAL_CC = 0.12;
const TASA_PENSION_EMPLEADOR_CC = 0.12;
const TASA_CAJA_COMPENSACION_EMPLEADOR_CC = 0.04;
const TASA_ARL_POR_CLASE_CC = { I: 0.00522, II: 0.01044, III: 0.02436, IV: 0.0435, V: 0.0696 };
// Costo mensual COMPLETO de un trabajador: sueldo + auxilio + provision
// de prestaciones sociales + aportes patronales -- para saber cuanto le
// cuesta de verdad a la empresa cada mes, no solo el sueldo. Prestaciones
// sociales aplican a Fiscal, Fiscal Destajo y Destajo (todos acumulan
// cesantias/prima/vacaciones); aportes patronales (pension, ARL, caja de
// compensacion) SOLO a Fiscal, el unico tipo con seguridad social real
// (Fiscal Destajo y Destajo no la tienen, confirmado en Nomina). Fiscal
// Destajo calcula prestaciones solo sobre el sueldo (sin auxilio), igual
// que en su liquidacion real -- los demas suman sueldo + auxilio. Fiscal
// Destajo tambien calcula los intereses de cesantias distinto: sobre el
// SALDO YA ACUMULADO (cesantiasAcumuladas del trabajador), igual que en
// su liquidacion real -- no sobre lo que se acumula este mes.
function costoMensualCompletoCC(t) {
  const sueldo = Number(t?.sueldo) || 0;
  if (!sueldo) return 0;
  const auxilio = sueldo > TOPE_SUELDO_PARA_AUXILIO_CC ? 0 : (Number(t.auxilioTransporte) || 0);
  const esFiscalDestajo = t.tipoNomina === "Fiscal Destajo";
  const baseCesantiasPrima = esFiscalDestajo ? sueldo : (sueldo + auxilio);
  const cesantias = baseCesantiasPrima * TASA_CESANTIAS_MENSUAL_CC;
  const intereses = esFiscalDestajo
    ? (Number(t.cesantiasAcumuladas) || 0) * (TASA_INTERES_CESANTIAS_ANUAL_CC / 12)
    : cesantias * TASA_INTERES_CESANTIAS_ANUAL_CC;
  const prima = baseCesantiasPrima * TASA_PRIMA_MENSUAL_CC;
  const vacaciones = sueldo * TASA_VACACIONES_MENSUAL_CC;
  const prestaciones = cesantias + intereses + prima + vacaciones;
  let aportesPatronales = 0;
  if (t.tipoNomina === "Fiscal") {
    const tasaARL = TASA_ARL_POR_CLASE_CC[t.claseRiesgoARL] || 0;
    aportesPatronales = sueldo * (TASA_PENSION_EMPLEADOR_CC + tasaARL + TASA_CAJA_COMPENSACION_EMPLEADOR_CC);
  }
  return sueldo + auxilio + prestaciones + aportesPatronales;
}
// (2026-09-22, a pedido de Fredy) "Lo causado" -- para trabajadores tipo
// Destajo cuya quincena TODAVIA no se confirma en Nomina -> Destajo,
// Centro de Costo ya no se queda en $0: calcula en vivo, con la misma
// formula que usa calcularLiquidacionDestajo en modulo-nomina.jsx, lo que
// lleva causado hasta el momento (produccion o Causacion Manual + horas
// sueltas + horas extra + bonificacion puntual + ajuste manual - cobros
// pendientes de Bodega). Es un ESTIMADO que se actualiza solo a medida que
// se registra produccion -- en cuanto Fredy confirma esa quincena en
// Nomina -> Destajo, este calculo deja de usarse para esa quincena y se ve
// el numero real ya guardado (ver el useMemo de "filas" mas abajo).
// Duplicado a proposito (mismo patron que costoMensualCompletoCC arriba)
// en vez de importarlo de modulo-nomina.jsx -- mantener igual si cambia alla.
function rangoQuincenaCC(anio, mes, quincena) {
  const mm = String(mes).padStart(2, "0");
  if (Number(quincena) === 1) return { inicio: `${anio}-${mm}-01`, fin: `${anio}-${mm}-15` };
  const ultimoDia = new Date(Number(anio), Number(mes), 0).getDate();
  return { inicio: `${anio}-${mm}-16`, fin: `${anio}-${mm}-${String(ultimoDia).padStart(2, "0")}` };
}
// Festivos de Colombia 2026 -- duplicado a proposito de src/modulo-nomina.jsx
// (mismo patron del resto de este archivo, ver nota de costoMensualCompletoCC
// arriba: no se importa entre modulos, se mantiene igual si cambia alla). Hay
// que agregar los del anio que sigue cuando se sepan.
const FESTIVOS_COLOMBIA_2026_CC = [
  "2026-01-01", "2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03",
  "2026-05-01", "2026-05-18", "2026-06-08", "2026-06-15", "2026-06-29",
  "2026-07-13", "2026-07-20", "2026-08-07", "2026-08-17", "2026-10-12",
  "2026-11-02", "2026-11-16", "2026-12-08", "2026-12-25",
];
function esFestivoColombiaCC(iso) {
  return FESTIVOS_COLOMBIA_2026_CC.includes(iso);
}
// (2026-10-01, a pedido de Fredy) Dia esperado de trabajo con el horario
// completo por defecto -- lunes a viernes siempre (excepto festivo), sabado
// SOLO si esa semana tuvo un festivo entre semana (para reponer), domingo
// nunca. Misma regla confirmada y ya usada en modulo-nomina.jsx para el
// Reporte de Asistencia (diaEsperado) -- a diferencia de alla, Centro de
// Costo no trae el Turno de cada trabajador, asi que siempre usa el
// horario completo por defecto.
function diaEsperadoCC(iso) {
  const dow = new Date(iso + "T00:00:00").getDay(); // 0=domingo..6=sabado
  if (dow === 0) return false;
  if (esFestivoColombiaCC(iso)) return false;
  if (dow === 6) return sabadoSeTrabajaISO(iso); // (2026-11-05) incluye el sábado antes de un lunes festivo
  return true;
}
// (2026-09-22, a pedido de Fredy; corregido 2026-10-01 para usar festivos
// reales en vez de solo lunes-viernes -- ver diaEsperadoCC arriba) Dias
// habiles reales en un rango de fechas, usados para prorratear el Salario
// Minimo Garantizado y el nuevo "Sueldo esperado (hasta hoy)".
function diasHabilesEnRangoCC(fechaInicioISO, fechaFinISO) {
  const ini = new Date(`${fechaInicioISO}T00:00:00`);
  const fin = new Date(`${fechaFinISO}T00:00:00`);
  if (isNaN(ini) || isNaN(fin) || fin < ini) return 0;
  let dias = 0;
  const d = new Date(ini);
  while (d <= fin) {
    if (diaEsperadoCC(d.toISOString().slice(0, 10))) dias++;
    d.setDate(d.getDate() + 1);
  }
  return dias;
}
function calcularCausadoDestajoCC(trabajador, netoProduccion, totalHoras, proporcionMinimo = 1) {
  if (trabajador.pagoPorDia) {
    // Los "Por dia" dependen del huellero de la quincena, que Centro de
    // Costo no trae -- se deja en $0 causado hasta que se confirme en
    // Nomina -> Destajo (caso poco comun, no es el de Zona Calor/Maquila).
    return { netoBase: 0, salarioMinimoGarantizado: false, ayudaSalarioMinimo: 0, produccionReal: 0, cesantiasPeriodo: 0, primaPeriodo: 0, vacacionesPeriodo: 0 };
  }
  const sueldo = Number(trabajador.sueldo) || 0;
  const auxilio = Number(trabajador.auxilioTransporte) || 0;
  const sueldoQuincena = sueldo / 2;
  const auxilioQuincena = auxilio / 2;
  const baseConAuxilio = sueldoQuincena + auxilioQuincena;
  const cesantiasPeriodo = baseConAuxilio * TASA_CESANTIAS_MENSUAL_CC;
  const primaPeriodo = baseConAuxilio * TASA_PRIMA_MENSUAL_CC;
  const vacacionesPeriodo = sueldoQuincena * TASA_VACACIONES_MENSUAL_CC;
  const salarioMinimoGarantizado = !!trabajador.salarioMinimoGarantizado;
  const totalBruto = netoProduccion + (Number(totalHoras) || 0);
  let netoBase = totalBruto;
  let ayudaSalarioMinimo = 0;
  if (salarioMinimoGarantizado) {
    // (2026-09-22, a pedido de Fredy) Mientras la quincena sigue en curso
    // (todavia sin confirmar), no tiene sentido exigirle de una vez el
    // minimo COMPLETO de toda la quincena -- se prorratea por los dias
    // habiles que ya pasaron de esa quincena (proporcionMinimo, ver
    // causadoDestajoEnPeriodoCC). Una vez la quincena se confirma en
    // Nomina -> Destajo (calcularLiquidacionDestajo, el calculo real), ahi
    // si se exige el minimo completo -- esto NO cambia ese calculo real.
    const pagoFijo = (SMMLV_2026_CC / 2 + auxilioQuincena) * proporcionMinimo;
    ayudaSalarioMinimo = Math.max(0, pagoFijo - totalBruto);
    netoBase = pagoFijo;
  }
  return { netoBase, salarioMinimoGarantizado, ayudaSalarioMinimo, produccionReal: netoProduccion, cesantiasPeriodo, primaPeriodo, vacacionesPeriodo };
}
// (2026-10-02, a pedido de Fredy -- corrige bug real) "Sueldo esperado
// (hasta hoy)" NO se puede sacar ni de calcularCausadoDestajoCC/
// causadoDestajoEnPeriodoCC (ESTIMADO en vivo) ni de la liquidacion ya
// confirmada en Nomina -> Destajo: la liquidacion confirmada solo guarda
// "sueldoFijoQuincena"/"auxilioFijoQuincena" (el SMMLV legal, NO el campo
// "Sueldo" de la ficha), y ademas SOLO cuando el trabajador tiene marcado
// Salario minimo garantizado -- para los demas queda en 0 en el documento
// guardado. Eso causaba que, en una quincena YA CONFIRMADA, "Sueldo
// esperado" saliera en $0 para cualquiera sin esa casilla marcada (bug
// real detectado por Fredy comparando Quincena 1 ya confirmada vs
// Quincena 2 todavia en curso -- Quincena 1 daba $0).
// Se calcula entonces SIEMPRE igual, directo del sueldo/auxilio ACTUAL de
// la ficha del trabajador, prorrateado por dias habiles reales --
// independiente de si esa quincena puntual ya se confirmo o no (por eso
// ya no hace falta mirar ni "liq" ni "causado" para este numero).
// periodoId de quincena válido: "YYYY-MM-QN".
const esPidCC = (x) => /^\d{4}-\d{2}-Q[12]$/.test(String(x || ""));
// (2026-12-22, a pedido de Fredy) Centro de Costo también muestra a los Destajo RETIRADOS, con la misma regla de las otras nóminas: aparecen en el
// período donde tienen algo (liquidación, producción, Causación Manual, Excel de nómina) o donde cae su fecha de retiro; en los demás no. Antes solo
// contaba a los activos y, al retirar en lote, Zona Calor y Control de Calidad quedaron en $0 en todos los meses (incluso los que sí trabajaron).
function periodoTocaRangoCC(pid, inicio, fin) {
  const m = /^(\d{4})-(\d{2})-Q([12])$/.exec(String(pid || ""));
  if (!m) return false;
  const r = rangoQuincenaCC(m[1], m[2], m[3]);
  return r.inicio <= fin && r.fin >= inicio;
}
function retiradoDestajoConDatosCC(t, inicio, fin, liquidaciones, produccion, causacionManual, nominaQuincenaMap) {
  if (t.activo !== false || t.tipoNomina !== "Destajo") return false;
  if (t.fechaRetiro && t.fechaRetiro >= inicio && t.fechaRetiro <= fin) return true;
  if ((liquidaciones || []).some((l) => l.trabajadorId === t.id && periodoTocaRangoCC(l.periodoId, inicio, fin))) return true;
  if ((produccion || []).some((p) => p.trabajadorId === t.id && Number(p.total) > 0 && String(p.fecha || "").slice(0, 10) >= inicio && String(p.fecha || "").slice(0, 10) <= fin)) return true;
  const prefijo = `${t.id}__`;
  if ((causacionManual || []).some((c) => String(c.id || "").startsWith(prefijo) && periodoTocaRangoCC(String(c.id).slice(prefijo.length), inicio, fin))) return true;
  if (nominaQuincenaMap) {
    for (const k of nominaQuincenaMap.keys()) {
      if (k.startsWith(prefijo) && periodoTocaRangoCC(k.slice(prefijo.length), inicio, fin)) return true;
    }
  }
  return false;
}
// (2026-11-18, a pedido de Fredy) Una quincena «real» solo cuenta para QUIEN tiene su liquidación o su fila del Excel de nómina. Si la quincena es real
// para otros pero esta persona no tiene fila (ej. su nombre del Excel quedó sin ficha), se saltaba a estimar y le salían ≈ $1 M de «ayuda» por quincena
// con producción en cero (Yorleny: exactamente $3.000.000 = 3 quincenas). Con `soloEstimado` (el período no tiene ninguna quincena real) cuentan todas.
// (2026-11-30) quincenaCuentaDePersonaCC vive en centro-costo-quincena.js (con pruebas): una quincena cuenta para una persona si tiene su liquidación o su fila del
// Excel, o si nadie de su misma área tiene registro real en esa quincena (entonces se muestra estimada).
function sueldoEsperadoPeriodoCC(trabajador, inicio, fin, hoy) {
  if (trabajador.pagoPorDia) return 0;
  const diasHabilesTotales = diasHabilesEnRangoCC(inicio, fin);
  let proporcionMinimo = 1;
  if (diasHabilesTotales > 0) {
    if (hoy < inicio) proporcionMinimo = 0;
    else if (hoy < fin) proporcionMinimo = Math.min(1, diasHabilesEnRangoCC(inicio, hoy) / diasHabilesTotales);
  }
  const sueldoQuincena = (Number(trabajador.sueldo) || 0) / 2;
  const auxilioQuincena = (Number(trabajador.auxilioTransporte) || 0) / 2;
  return (sueldoQuincena + auxilioQuincena) * proporcionMinimo;
}
function sumaHorasExtraTrabajadorCC(horasExtras, trabajadorId, desde, hasta) {
  return (horasExtras || []).filter((h) => h.trabajadorId === trabajadorId && h.fecha >= desde && h.fecha <= hasta).reduce((s, h) => s + (Number(h.total) || 0), 0);
}
// (2026-10-01, a pedido de Fredy; corregido el mismo dia -- la primera
// version sumaba Horas Extra, y Fredy aclaro que queria Horas Trabajadas
// normales, no las extra) Suma la CANTIDAD de horas (campo "horas", no el
// valor en pesos) de una coleccion de horas (nomina_horas, "horas
// sueltas") para un trabajador en un rango de fechas -- para la columna
// "Horas trabajadas" de Centro de Costo.
function sumaCantidadHorasCC(registrosHoras, trabajadorId, desde, hasta) {
  return (registrosHoras || []).filter((h) => h.trabajadorId === trabajadorId && h.fecha >= desde && h.fecha <= hasta).reduce((s, h) => s + (Number(h.horas) || 0), 0);
}
// (2026-10-02, a pedido de Fredy) Etiqueta legible de un periodoId de
// quincena ("YYYY-MM-QN") para el desglose por quincena de Ayuda / Costo
// indirecto -- ej. "2026-09-Q1" -> "Q1 Sep 2026".
function labelQuincenaCC(periodoId) {
  const [anio, mes, qLabel] = periodoId.split("-");
  return `${qLabel} ${MESES_CORTOS[Number(mes) - 1]} ${anio}`;
}
function valorBonificacionCC(bonificaciones, trabajadorId, periodoId) {
  const base = `${trabajadorId}__${periodoId}`;
  return (bonificaciones || []).filter((b) => b.id === base || b.id.startsWith(`${base}__`)).reduce((s, b) => s + (Number(b.valor) || 0), 0);
}
// (2026-11-07, a pedido de Fredy) Cobros de bodega pendientes que se descuentan en UNA quincena. Antes se restaban en TODAS las
// quincenas mientras siguieran pendientes (la Q1 y la Q2 descontaban lo mismo, y la Q2 sin empezar salía negativa). En Nómina
// → Destajo el cobro se descuenta una sola vez, en la primera quincena que se confirma desde su fecha (y luego queda cobrado), así
// que aquí cada cobro pendiente se asigna a la primera quincena sin confirmar desde su fecha. Una quincena que no ha empezado no
// descuenta nada; un cobro sin fecha va a la quincena de hoy.
function quincenaSiguienteCC(pid) {
  const [a, m, q] = pid.split("-");
  if (q === "Q1") return `${a}-${m}-Q2`;
  return Number(m) === 12 ? `${Number(a) + 1}-01-Q1` : `${a}-${String(Number(m) + 1).padStart(2, "0")}-Q1`;
}
function cobrosDeQuincenaCC(lotesConCobros, trabajadorId, periodoId, inicio, fin, hoy, liquidaciones) {
  if (hoy < inicio) return [];
  const out = [];
  (lotesConCobros || []).forEach((l) => {
    (l.cobrosBodega || []).forEach((c) => {
      if (c.trabajadorId !== trabajadorId || c.cobrado === true) return;
      if (c.fecha && c.fecha > fin) return;
      if (!c.fecha && !(hoy >= inicio && hoy <= fin)) return;
      if (c.fecha && c.fecha < inicio) {
        const [a, m, d] = c.fecha.split("-");
        let pid = `${a}-${m}-Q${Number(d) <= 15 ? 1 : 2}`;
        let pasos = 0;
        let leToca = true;
        while (pid < periodoId && pasos < 48) {
          if (!(liquidaciones || []).some((x) => x.trabajadorId === trabajadorId && x.periodoId === pid)) { leToca = false; break; }
          pid = quincenaSiguienteCC(pid);
          pasos++;
        }
        if (!leToca) return;
      }
      out.push({ numLote: l.numLote ?? "", tipo: c.tipo || "cobro", valor: (Number(c.valor) || 0) * (Number(c.cantidad) || 1), fecha: c.fecha || "" });
    });
  });
  return out;
}
// Calcula lo causado de UN trabajador para UN periodoId puntual (una
// quincena que todavia no tiene liquidacion confirmada) -- se usa desde
// el useMemo de "filas" de CentroCostoPlaneacionView, una vez por cada
// periodoId de periodosDestajoSeleccionados que no tenga ya un registro
// real. Devuelve la misma forma (valorProducido/costo) que ya arma el
// useMemo para las liquidaciones SI confirmadas, para poder sumarlos igual.
function causadoDestajoEnPeriodoCC(t, periodoId, hoy, produccion, causacionManualCC, horasCC, horasExtrasCC, bonificacionesCC, ajustesDestajoCC, lotesConCobrosCC, liquidacionesCC) {
  const [anio, mes, qLabel] = periodoId.split("-");
  const quincena = qLabel.replace("Q", "");
  const { inicio, fin } = rangoQuincenaCC(anio, mes, quincena);
  const causacionDoc = (causacionManualCC || []).find((c) => c.id === `${t.id}__${periodoId}`);
  const netoProduccion = causacionDoc
    ? (Number(causacionDoc.valor) || 0)
    : (produccion || []).filter((p) => p.trabajadorId === t.id && p.fecha >= inicio && p.fecha <= fin).reduce((s, p) => s + (Number(p.total) || 0), 0);
  const totalHorasQuincena = (horasCC || []).filter((h) => h.trabajadorId === t.id && h.fecha >= inicio && h.fecha <= fin).reduce((s, h) => s + (Number(h.total) || 0), 0);
  // (2026-09-22, a pedido de Fredy) Proporcion de dias habiles ya
  // transcurridos de ESTA quincena (para prorratear el Salario minimo
  // garantizado -- ver calcularCausadoDestajoCC). Si la quincena ya paso
  // por completo (hoy > fin, ej. viendo "Mes" con la Q1 sin confirmar
  // todavia) o es una quincena futura sin haber empezado, se cae de
  // vuelta a los casos limite (100% o 0%) en vez de dividir raro.
  const diasHabilesTotales = diasHabilesEnRangoCC(inicio, fin);
  let proporcionMinimo = 1;
  if (diasHabilesTotales > 0) {
    if (hoy < inicio) proporcionMinimo = 0;
    else if (hoy < fin) proporcionMinimo = Math.min(1, diasHabilesEnRangoCC(inicio, hoy) / diasHabilesTotales);
  }
  const base = calcularCausadoDestajoCC(t, netoProduccion, totalHorasQuincena, proporcionMinimo);
  const totalHorasExtra = sumaHorasExtraTrabajadorCC(horasExtrasCC, t.id, inicio, fin);
  const bonificacionPuntual = valorBonificacionCC(bonificacionesCC, t.id, periodoId);
  const cobrosDetalle = cobrosDeQuincenaCC(lotesConCobrosCC, t.id, periodoId, inicio, fin, hoy, liquidacionesCC);
  const descuentoCobros = cobrosDetalle.reduce((a, c) => a + c.valor, 0);
  const ajusteDoc = (ajustesDestajoCC || []).find((a) => a.id === `${t.id}__${periodoId}`);
  const ajusteValor = (!base.salarioMinimoGarantizado && ajusteDoc) ? (Number(ajusteDoc.valor) || 0) : 0;
  const netoAPagar = base.netoBase - descuentoCobros + totalHorasExtra + bonificacionPuntual + ajusteValor;
  // (2026-11-07, a pedido de Fredy) Los Dctos TNS (cesantías, prima y vacaciones) se CAUSAN día a día, igual que el salario mínimo
  // garantizado: una quincena que no ha empezado causa $0 y la que va en curso causa la parte de los días hábiles que ya pasaron.
  // Antes se sumaban completos aunque la quincena no hubiera empezado (inflaba el Costo total en mitad de mes). Una quincena ya
  // terminada o confirmada no cambia. «...Completas» es lo que serán al terminar la quincena (solo informativo, no suma al costo).
  const diasHabilesPasados = hoy < inicio ? 0 : hoy < fin ? diasHabilesEnRangoCC(inicio, hoy) : diasHabilesTotales;
  const cesCausada = base.cesantiasPeriodo * proporcionMinimo;
  const primaCausada = base.primaPeriodo * proporcionMinimo;
  const vacCausada = base.vacacionesPeriodo * proporcionMinimo;
  return {
    valorProducido: netoProduccion,
    costo: netoAPagar + cesCausada + primaCausada + vacCausada,
    neto: netoAPagar,
    provisiones: cesCausada + primaCausada + vacCausada,
    cesantias: cesCausada,
    prima: primaCausada,
    vacaciones: vacCausada,
    provisionesCompletas: base.cesantiasPeriodo + base.primaPeriodo + base.vacacionesPeriodo,
    cesantiasCompletas: base.cesantiasPeriodo,
    primaCompleta: base.primaPeriodo,
    vacacionesCompletas: base.vacacionesPeriodo,
    proporcion: proporcionMinimo,
    diasHabilesPasados,
    diasHabilesTotales,
    inicio,
    fin,
    partes: { base: base.netoBase, produccion: netoProduccion, horas: totalHorasQuincena, horasExtra: totalHorasExtra, bonificacion: bonificacionPuntual, ajuste: ajusteValor, cobros: descuentoCobros },
    cobrosDetalle,
  };;
}
// ─── TRAER LOTES (Entradas de Planta → ventas del área) ───────────────────────
// (2026-11-06, a pedido de Fredy) En «Costos y ventas» se escogen con casillas las entradas de la planta (lote,
// referencia, cantidad y precio de la entrada) y se cargan como ventas del área, sin digitarlas una por una.
// Cantidad y precio se pueden corregir antes de cargar. Cada venta guarda de qué entrada vino (claveEntrada) para
// que no se cargue dos veces. Las de un mes cerrado no se cargan. Las devoluciones salen sin marcar (entran negativas).
function TraerLotesVentasModal({ area, ventasExistentes, rangoInicial, cierreDe, currentUser, onClose }) {
  const [cargasEntradas, setCargasEntradas] = useState(null);
  const [cargasPlaneacion, setCargasPlaneacion] = useState([]);
  const [planta, setPlanta] = useState(PLANTA_PROPIA_VENTAS);
  const [desde, setDesde] = useState(rangoInicial[0]);
  const [hasta, setHasta] = useState(rangoInicial[1]);
  const [busqueda, setBusqueda] = useState("");
  // (2026-11-07) Cada entrada puede llevar varias líneas, una por servicio (maquila, ojal, presilla, encauchado…), cada una con su
  // cantidad y precio. `lineas[clave]` guarda las líneas que el usuario tocó; si no hay, se usa una línea con el servicio sugerido.
  const [lineas, setLineas] = useState({});
  const [sel, setSel] = useState({}); // `${clave}#${idx}` -> true
  const [cargando, setCargando] = useState(false);
  const [resultado, setResultado] = useState(null);
  useEffect(() => {
    const u1 = onSnapshot(collection(db, "planta_entradas_cargas"), (snap) => setCargasEntradas(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    const u2 = onSnapshot(collection(db, "planeacion_cargas"), (snap) => setCargasPlaneacion(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    return () => { u1(); u2(); };
  }, []);
  const entradas = useMemo(() => (cargaEntradasActivaDe(cargasEntradas || []) || {}).entradas || [], [cargasEntradas]);
  const plantas = useMemo(() => plantasDeEntradas(entradas), [entradas]);
  const clientePorLote = useMemo(() => clientePorLoteDeCargas(cargasPlaneacion), [cargasPlaneacion]);
  const plantaEfectiva = planta === "" || plantas.includes(planta) ? planta : "";
  const filas = useMemo(
    () => candidatosVentas({ entradas, planta: plantaEfectiva, desde, hasta, busqueda, ventasExistentes, clientePorLote }),
    [entradas, plantaEfectiva, desde, hasta, busqueda, ventasExistentes, clientePorLote]
  );
  const sugerencias = useMemo(() => {
    const m = {};
    filas.forEach((f) => { m[f.clave] = sugerirServicio({ ref: f.ref, descripcion: f.descripcion, ventasExistentes }); });
    return m;
  }, [filas, ventasExistentes]);
  const lineasDe = (f) => lineas[f.clave] || (f.cargados.length ? [] : [{ servicio: sugerencias[f.clave] || "", cantidad: "", precio: "", propio: false }]);
  // Una fila por línea; cada una sabe su cantidad y precio efectivos y si se puede cargar.
  const items = useMemo(() => {
    const out = [];
    filas.forEach((f) => {
      const ls = lineas[f.clave] || (f.cargados.length ? [] : [{ servicio: sugerencias[f.clave] || "", cantidad: "", precio: "", propio: false }]);
      ls.forEach((l, idx) => {
        const cantidad = l.cantidad !== "" ? Number(l.cantidad) : f.cantidad;
        const precio = l.precio !== "" ? Number(l.precio) : l.propio ? 0 : f.precio;
        out.push({ f, l, idx, key: `${f.clave}#${idx}`, cantidad, precio, total: totalLineaVenta(cantidad, precio), bloqueo: bloqueoLinea(f, l.servicio) });
      });
    });
    return out;
  }, [filas, lineas, sugerencias]);
  const cargables = items.filter((it) => !it.bloqueo);
  const seleccionadas = cargables.filter((it) => sel[it.key]);
  const sinServicio = seleccionadas.filter((it) => !servicioValido(it.l.servicio));
  const totalSel = seleccionadas.reduce((a, it) => a + it.total, 0);
  const autoMarcables = cargables.filter((it) => !it.f.esDevolucion && it.precio > 0);
  const todasMarcadas = autoMarcables.length > 0 && autoMarcables.every((it) => sel[it.key]);
  function marcarTodas(on) {
    setSel((s) => { const n = { ...s }; autoMarcables.forEach((it) => { n[it.key] = on; }); return n; });
  }
  function setLinea(f, idx, campo, valor) {
    setLineas((prev) => {
      const base = prev[f.clave] || lineasDe(f);
      return { ...prev, [f.clave]: base.map((l, i) => (i === idx ? { ...l, [campo]: valor } : l)) };
    });
  }
  function agregarLinea(f) {
    setLineas((prev) => {
      const base = prev[f.clave] || lineasDe(f);
      return { ...prev, [f.clave]: [...base, { servicio: "", cantidad: "", precio: "", propio: true }] };
    });
  }
  function quitarLinea(f, idx) {
    setLineas((prev) => {
      const base = prev[f.clave] || lineasDe(f);
      return { ...prev, [f.clave]: base.filter((_, i) => i !== idx) };
    });
    setSel((s) => { const n = { ...s }; Object.keys(n).forEach((k) => { if (k.startsWith(`${f.clave}#`)) delete n[k]; }); return n; });
  }
  function servicioAMarcadas(servicio) {
    if (!servicio) return;
    setLineas((prev) => {
      const n = { ...prev };
      seleccionadas.forEach((it) => {
        const base = n[it.f.clave] || lineasDe(it.f);
        n[it.f.clave] = base.map((l, i) => (i === it.idx ? { ...l, servicio } : l));
      });
      return n;
    });
  }
  async function cargar() {
    if (!seleccionadas.length || sinServicio.length) return;
    setCargando(true);
    setResultado(null);
    try {
      const ahora = new Date().toISOString();
      const usuario = currentUser?.name || currentUser?.username || "";
      const aCargar = [];
      const mesCerrado = [];
      const sinPrecio = [];
      seleccionadas.forEach((it) => {
        if (cierreDe(it.f.fecha)) { mesCerrado.push(it.f.numLote); return; }
        const v = ventaDeEntrada(it.f, { cantidad: it.cantidad, precio: it.precio }, { id: `${uid()}${uid()}`, area, usuario, ahora, servicio: it.l.servicio });
        if (!v.total) { sinPrecio.push(it.f.numLote); return; }
        aCargar.push({ v, it });
      });
      for (let i = 0; i < aCargar.length; i += 20) {
        await Promise.all(aCargar.slice(i, i + 20).map(({ v }) => fsSave("centro_costo_ventas", v.id, v)));
      }
      // Las líneas cargadas salen de la lista de edición; las que no se cargaron quedan para corregirlas.
      const cargadasKeys = new Set(aCargar.map(({ it }) => it.key));
      setLineas((prev) => {
        const n = { ...prev };
        aCargar.forEach(({ it }) => {
          const base = n[it.f.clave] || lineasDe(it.f);
          n[it.f.clave] = base.filter((_, i) => !cargadasKeys.has(`${it.f.clave}#${i}`));
        });
        return n;
      });
      setSel((s) => { const n = { ...s }; Object.keys(n).forEach((k) => { if (cargadasKeys.has(k)) delete n[k]; }); return n; });
      const porServicio = resumenPorServicio(aCargar.map(({ v }) => v));
      setResultado({ ok: aCargar.length, total: aCargar.reduce((a, { v }) => a + v.total, 0), porServicio, mesCerrado, sinPrecio });
    } catch (err) {
      setResultado({ error: err?.message || String(err) });
    } finally {
      setCargando(false);
    }
  }
  const inp = { padding: "5px 8px", border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12.5, fontFamily: "inherit" };
  const th = (t, al) => <th key={t} style={{ padding: "9px 10px", color: C.seam, textAlign: al || "left", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap", position: "sticky", top: 0, background: C.ink }}>{t}</th>;
  const infoFila = (f, esExtra) => (
    <>
      <td style={{ padding: "7px 10px", whiteSpace: "nowrap", color: esExtra ? C.slate : C.ink }}>{esExtra ? "↳" : fmtFechaISO(f.fecha)}</td>
      <td style={{ padding: "7px 10px", fontWeight: 700 }}>{esExtra ? "" : f.numLote || "—"}</td>
      <td style={{ padding: "7px 10px" }}>{esExtra ? "" : f.ref || "—"}</td>
      <td style={{ padding: "7px 10px", color: C.slate, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={f.descripcion}>{esExtra ? "" : f.descripcion || "—"}</td>
      <td style={{ padding: "7px 10px", color: C.slate }}>{esExtra ? "" : f.cliente || "—"}</td>
    </>
  );
  return (
    <Modal title={`Traer lotes — ventas de ${area}`} onClose={onClose} width={1250}>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 12, maxWidth: 860, lineHeight: 1.5 }}>
        Entradas de Planta con el precio de la entrada (lo que se pagó por unidad). <strong>Escoge el servicio de cada lote</strong> (maquila, ojal, presilla, encauchado…). Si el lote lleva más de un servicio, usa «+ servicio» para agregar otra línea con su propia cantidad y precio. Las ya cargadas salen marcadas y no se duplican.
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        <select value={plantaEfectiva} onChange={(e) => setPlanta(e.target.value)} style={{ ...inp, fontWeight: 700 }}>
          <option value="">Todas las plantas</option>
          {plantas.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} style={inp} />
        <span style={{ fontSize: 12, color: C.slate, fontWeight: 700 }}>a</span>
        <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} style={inp} />
        <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="🔍 Lote, referencia o pedido..." style={{ ...inp, minWidth: 220 }} />
        <span style={{ fontSize: 12, color: C.slate }}>{cargasEntradas === null ? "Cargando entradas..." : `${filas.length} entrada(s)`}</span>
        <span style={{ flex: 1 }} />
        <select value="" disabled={!seleccionadas.length} onChange={(e) => servicioAMarcadas(e.target.value)} style={{ ...inp, fontWeight: 700 }} title="Pone el mismo servicio a todas las líneas marcadas">
          <option value="">Servicio a las marcadas…</option>
          {SERVICIOS_VENTA.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      {cargasEntradas !== null && !entradas.length && (
        <div style={{ padding: 16, borderRadius: 10, background: C.amberBg, color: C.amber, fontSize: 13, marginBottom: 12 }}>
          Todavía no hay Entradas de Planta cargadas. Se suben o sincronizan en Planeación → Plantas → Dashboard de entregas.
        </div>
      )}
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", maxHeight: "52vh" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 1100 }}>
          <thead>
            <tr style={{ background: C.ink }}>
              <th style={{ padding: "9px 10px", position: "sticky", top: 0, background: C.ink, width: 34 }}>
                <input type="checkbox" checked={todasMarcadas} onChange={(e) => marcarTodas(e.target.checked)} title="Marcar todas (con precio, sin devoluciones)" />
              </th>
              {th("Fecha")}{th("Lote")}{th("Ref")}{th("Descripción")}{th("Cliente")}{th("Servicio")}{th("Cant.", "right")}{th("Precio", "right")}{th("Total", "right")}{th("Estado")}
            </tr>
          </thead>
          <tbody>
            {filas.map((f, i) => {
              const fondo = f.yaCargada ? C.canvas : f.esDevolucion ? C.violetBg : i % 2 ? "#FAF8F5" : C.white;
              const its = items.filter((it) => it.f.clave === f.clave);
              const puedeAgregar = !f.cargados.includes(SIN_SERVICIO) && !f.esDevolucion;
              const nombresCargados = f.cargados.map((k) => etiquetaServicio(k)).join(", ");
              const botonAgregar = puedeAgregar ? <button type="button" onClick={() => agregarLinea(f)} style={{ marginLeft: 6, padding: "3px 8px", fontSize: 11, fontWeight: 700, border: `1px solid ${C.border}`, borderRadius: 6, background: C.white, cursor: "pointer", fontFamily: "inherit" }} title="El lote lleva otro servicio: agrega una línea con su propio precio">+ servicio</button> : null;
              if (!its.length) {
                return (
                  <tr key={f.clave} style={{ background: fondo, borderTop: `1px solid ${C.border}` }}>
                    <td />
                    {infoFila(f, false)}
                    <td colSpan={5} style={{ padding: "7px 10px", fontSize: 11.5, fontWeight: 700, color: C.green }}>✓ ya cargada: {nombresCargados}{botonAgregar}</td>
                  </tr>
                );
              }
              return its.map((it) => {
                const bloqueada = !!it.bloqueo;
                const falta = !bloqueada && !servicioValido(it.l.servicio);
                return (
                  <tr key={it.key} style={{ background: fondo, borderTop: `1px solid ${C.border}`, opacity: bloqueada ? 0.6 : 1 }}>
                    <td style={{ padding: "7px 10px", textAlign: "center" }}>
                      <input type="checkbox" disabled={bloqueada} checked={!!sel[it.key] && !bloqueada} onChange={(e) => setSel((s) => ({ ...s, [it.key]: e.target.checked }))} />
                    </td>
                    {infoFila(f, it.idx > 0)}
                    <td style={{ padding: "7px 10px", whiteSpace: "nowrap" }}>
                      <select value={servicioValido(it.l.servicio) ? it.l.servicio : ""} onChange={(e) => setLinea(f, it.idx, "servicio", e.target.value)} style={{ ...inp, fontWeight: 700, borderColor: falta && sel[it.key] ? C.red : C.border }}>
                        <option value="">Elegir…</option>
                        {SERVICIOS_VENTA.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                      </select>
                    </td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>
                      <input type="number" disabled={bloqueada} value={it.l.cantidad !== "" ? it.l.cantidad : f.cantidad} onChange={(e) => setLinea(f, it.idx, "cantidad", e.target.value)} style={{ ...inp, width: 80, textAlign: "right" }} />
                    </td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>
                      <input type="number" disabled={bloqueada} value={it.l.precio !== "" ? it.l.precio : it.l.propio ? "" : f.precio} placeholder={it.l.propio ? "precio" : ""} onChange={(e) => setLinea(f, it.idx, "precio", e.target.value)} style={{ ...inp, width: 90, textAlign: "right", borderColor: !bloqueada && !(it.precio > 0) ? C.red : C.border }} />
                    </td>
                    <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 800, color: it.total < 0 ? C.red : C.ink }}>{fmtMoney(it.total)}</td>
                    <td style={{ padding: "7px 10px", whiteSpace: "nowrap", fontSize: 11, fontWeight: 700 }}>
                      {it.bloqueo === "sin_tipo_cargada" ? <span style={{ color: C.amber }} title="Ya hay una venta de esta entrada sin tipo de servicio. Ponle su tipo en la tabla de ventas para poder agregar otros servicios.">⚠ cargada sin tipo</span>
                        : it.bloqueo === "ya_cargada" ? <span style={{ color: C.green }}>✓ ya cargada</span>
                        : f.esDevolucion ? <span style={{ color: C.violet }}>↩️ devolución</span>
                        : !(it.precio > 0) ? <span style={{ color: C.red }}>sin precio</span>
                        : f.posibleDuplicado ? <span style={{ color: C.amber }} title="Ya hay una venta digitada a mano con este mismo lote">⚠ ya hay venta del lote</span>
                        : null}
                      {it.idx === its.length - 1 && botonAgregar}
                      {it.idx > 0 && <button type="button" onClick={() => quitarLinea(f, it.idx)} style={{ marginLeft: 6, padding: "3px 7px", fontSize: 11, border: `1px solid ${C.border}`, borderRadius: 6, background: C.white, cursor: "pointer", color: C.red, fontFamily: "inherit" }} title="Quitar esta línea">✕</button>}
                    </td>
                  </tr>
                );
              });
            })}
            {!filas.length && cargasEntradas !== null && (
              <tr><td colSpan={11} style={{ padding: 24, textAlign: "center", color: C.slate }}>No hay entradas con estos filtros.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {resultado && (
        <div style={{ fontSize: 12.5, marginTop: 12, padding: "9px 12px", borderRadius: 8, fontWeight: 600, background: resultado.error ? C.redBg : C.greenBg, color: resultado.error ? C.red : C.green, lineHeight: 1.5 }}>
          {resultado.error
            ? `⚠ No se pudo cargar: ${resultado.error}`
            : `✓ ${resultado.ok} venta(s) cargada(s) por ${fmtMoney(resultado.total)}${resultado.porServicio.length ? ` (${resultado.porServicio.map((g) => `${g.etiqueta} ${fmtMoney(g.ventas)}`).join(" · ")})` : ""}.${resultado.mesCerrado.length ? ` Sin cargar por mes cerrado (lotes ${resultado.mesCerrado.join(", ")}): pide a un administrador que reabra el mes.` : ""}${resultado.sinPrecio.length ? ` Sin cargar por no tener precio (lotes ${resultado.sinPrecio.join(", ")}).` : ""}`}
        </div>
      )}
      <div style={{ display: "flex", gap: 14, justifyContent: "flex-end", alignItems: "center", marginTop: 14, flexWrap: "wrap" }}>
        {sinServicio.length > 0 && <span style={{ fontSize: 12, color: C.red, fontWeight: 700 }}>Falta escoger el servicio de {sinServicio.length} línea(s) marcada(s)</span>}
        <span style={{ fontSize: 13, color: C.slate }}>{seleccionadas.length} seleccionada(s) · <strong style={{ color: C.ink }}>{fmtMoney(totalSel)}</strong></span>
        <Btn variant="secondary" onClick={onClose}>Cerrar</Btn>
        <Btn onClick={cargar} disabled={cargando || !seleccionadas.length || sinServicio.length > 0}>{cargando ? "Cargando..." : `Cargar ${seleccionadas.length || ""} seleccionada(s)`}</Btn>
      </div>
    </Modal>
  );
}
// (2026-11-06, a pedido de Fredy) «Traer gastos»: facturas de compra de Busint de proveedores concretos (por defecto «repuestos de
// maquila» e «hilazas») para cargarlas como gastos del área con casillas, sin digitarlas. El gasto lleva la fecha de la factura.
// Lee "cartera cxp-fact" por el servidor (getFacturasCompraBusint); pagadas o no, porque el gasto cuenta al facturar.
function TraerGastosBusintModal({ area, gastosExistentes, rangoInicial, cierreDe, currentUser, onClose }) {
  const [textoProv, setTextoProv] = useState(CONCEPTOS_GASTOS_BUSINT.join(", "));
  const [desde, setDesde] = useState(rangoInicial[0]);
  const [hasta, setHasta] = useState(rangoInicial[1]);
  const [consulta, setConsulta] = useState({ n: 0, proveedores: CONCEPTOS_GASTOS_BUSINT, desde: rangoInicial[0], hasta: rangoInicial[1] });
  const [datos, setDatos] = useState(null);
  const [errorBusint, setErrorBusint] = useState("");
  const [provSel, setProvSel] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [sel, setSel] = useState({});
  const [cargando, setCargando] = useState(false);
  const [resultado, setResultado] = useState(null);
  useEffect(() => {
    let vigente = true;
    setDatos(null);
    setErrorBusint("");
    httpsCallable(functionsClient, "getFacturasCompraBusint", { timeout: 300000 })({ patrones: consulta.proveedores, desde: consulta.desde, hasta: consulta.hasta })
      .then((r) => { if (vigente) setDatos(r.data); })
      .catch((err) => { if (vigente) setErrorBusint(err?.message || String(err)); });
    return () => { vigente = false; };
  }, [consulta]);
  const fuentes = datos?.fuentes || [];
  const provEfectivo = fuentes.some((p) => p.id === provSel) ? provSel : "";
  const filas = useMemo(
    () => candidatosGastos({ facturas: datos?.facturas || [], gastosExistentes, fuenteId: provEfectivo, busqueda }),
    [datos, gastosExistentes, provEfectivo, busqueda]
  );
  const sinResultado = datos?.diagnostico?.sinResultado || [];
  const [diagCopiado, setDiagCopiado] = useState(false);
  function copiarDiagnostico() {
    try {
      navigator.clipboard.writeText(JSON.stringify(datos?.diagnostico || {}, null, 2));
      setDiagCopiado(true);
      setTimeout(() => setDiagCopiado(false), 2000);
    } catch (e) { /* sin portapapeles */ }
  }
  const elegibles = filas.filter((f) => !f.yaCargada);
  const seleccionadas = elegibles.filter((f) => sel[f.clave]);
  const totalSel = seleccionadas.reduce((a, f) => a + f.monto, 0);
  const autoMarcables = elegibles.filter((f) => !f.posibleDuplicado);
  const todasMarcadas = autoMarcables.length > 0 && autoMarcables.every((f) => sel[f.clave]);
  function marcarTodas(on) {
    setSel((s) => { const n = { ...s }; autoMarcables.forEach((f) => { n[f.clave] = on; }); return n; });
  }
  function buscar() {
    setSel({});
    setResultado(null);
    setConsulta((c) => ({ n: c.n + 1, proveedores: proveedoresDeTexto(textoProv), desde, hasta }));
  }
  async function cargar() {
    if (!seleccionadas.length) return;
    setCargando(true);
    setResultado(null);
    try {
      const ahora = new Date().toISOString();
      const usuario = currentUser?.name || currentUser?.username || "";
      const aCargar = [];
      const mesCerrado = [];
      seleccionadas.forEach((f) => {
        if (cierreDe(f.fecha)) { mesCerrado.push(f.numeroFactura); return; }
        aCargar.push(gastoDeFactura(f, { id: `${uid()}${uid()}`, area, usuario, ahora }));
      });
      for (let i = 0; i < aCargar.length; i += 20) {
        await Promise.all(aCargar.slice(i, i + 20).map((g) => fsSave("centro_costo_gastos", g.id, g)));
      }
      setSel((s) => { const n = { ...s }; aCargar.forEach((g) => { delete n[g.claveBusint]; }); return n; });
      setResultado({ ok: aCargar.length, total: aCargar.reduce((a, g) => a + g.monto, 0), mesCerrado });
    } catch (err) {
      setResultado({ error: err?.message || String(err) });
    } finally {
      setCargando(false);
    }
  }
  const inp = { padding: "5px 8px", border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12.5, fontFamily: "inherit" };
  const th = (t, al) => <th key={t} style={{ padding: "9px 10px", color: C.seam, textAlign: al || "left", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap", position: "sticky", top: 0, background: C.ink }}>{t}</th>;
  return (
    <Modal title={`Traer gastos desde Busint — ${area}`} onClose={onClose} width={1000}>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 12, maxWidth: 820 }}>
        Facturas de compra de Busint por <strong>concepto de gasto</strong> (por ejemplo REPUE = repuestos maquilas, CHILA = compra de hilos-hilazas) o por proveedor, pagadas o no (el gasto cuenta al facturar). El gasto queda con la <strong>fecha de la factura</strong> y el valor total de la factura. Las ya cargadas salen marcadas y no se duplican.
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <input value={textoProv} onChange={(e) => setTextoProv(e.target.value)} placeholder="Conceptos o proveedores separados por coma" title="Código o nombre del concepto de gasto (REPUE, CHILA…) o nombre de un proveedor, separados por coma." style={{ ...inp, minWidth: 300, flex: "1 1 300px" }} />
        <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} style={inp} />
        <span style={{ fontSize: 12, color: C.slate, fontWeight: 700 }}>a</span>
        <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} style={inp} />
        <Btn small onClick={buscar} disabled={!datos && !errorBusint}>🔄 Buscar en Busint</Btn>
      </div>
      {datos && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
          <select value={provEfectivo} onChange={(e) => setProvSel(e.target.value)} style={{ ...inp, fontWeight: 700 }}>
            <option value="">Todos ({fuentes.length})</option>
            {fuentes.map((p) => <option key={p.id} value={p.id}>{p.tipo === "concepto" ? `Concepto ${p.etiqueta}` : p.etiqueta} ({p.facturas} fact.)</option>)}
          </select>
          <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="🔍 Proveedor, concepto o N° de factura..." style={{ ...inp, minWidth: 220 }} />
          <span style={{ fontSize: 12, color: C.slate }}>{filas.length} factura(s)</span>
        </div>
      )}
      {!datos && !errorBusint && <div style={{ padding: 16, fontSize: 13, color: C.slate }}>Consultando Busint... puede tardar un minuto.</div>}
      {errorBusint && <div style={{ padding: 14, borderRadius: 10, background: C.redBg, color: C.red, fontSize: 13, marginBottom: 12 }}>⚠ No se pudo consultar Busint: {errorBusint}</div>}
      {datos && fuentes.some((f) => f.tipo === "concepto") && (
        <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 8 }}>
          {fuentes.filter((f) => f.tipo === "concepto").map((f) => `${f.etiqueta}: encontrado en la ${f.detalle} (${f.facturas} factura(s) en total)`).join(" · ")}
        </div>
      )}
      {sinResultado.length > 0 && (
        <div style={{ padding: 12, borderRadius: 10, background: C.amberBg, color: C.amber, fontSize: 12.5, marginBottom: 12, lineHeight: 1.5 }}>
          No encontré facturas para: {sinResultado.map((r) => `«${r.texto}»`).join(", ")}.
          {sinResultado.map((r) => (
            <div key={r.texto} style={{ marginTop: 6, color: C.ink }}>
              <strong>{r.texto}</strong>
              {r.proveedoresParecidos?.length > 0 && <span> · proveedores parecidos: {r.proveedoresParecidos.map((p) => p.nombre).join(", ")}</span>}
              {r.enOtrasTablas?.length > 0 && <span> · aparece en: {r.enOtrasTablas.map((t) => `${t.tabla} / ${t.columna} (${t.filas})`).join("; ")}</span>}
              {!r.proveedoresParecidos?.length && !r.enOtrasTablas?.length && <span> · no aparece en ninguna de las tablas de compras que reviso.</span>}
            </div>
          ))}
          <div style={{ marginTop: 8 }}>
            <Btn small variant="secondary" onClick={copiarDiagnostico}>{diagCopiado ? "✓ Copiado" : "📋 Copiar diagnóstico para Claude"}</Btn>
          </div>
        </div>
      )}
      {datos && (datos.sinFecha > 0 || datos.sinValor > 0) && (
        <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 10 }}>
          Fuera de la lista: {datos.sinFecha > 0 ? `${datos.sinFecha} factura(s) sin fecha de emisión` : ""}{datos.sinFecha > 0 && datos.sinValor > 0 ? " · " : ""}{datos.sinValor > 0 ? `${datos.sinValor} con valor cero o negativo (notas)` : ""}.
        </div>
      )}
      {datos && (
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", maxHeight: "48vh" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 760 }}>
            <thead>
              <tr style={{ background: C.ink }}>
                <th style={{ padding: "9px 10px", position: "sticky", top: 0, background: C.ink, width: 34 }}>
                  <input type="checkbox" checked={todasMarcadas} onChange={(e) => marcarTodas(e.target.checked)} title="Marcar todas las que faltan por cargar" />
                </th>
                {th("Fecha factura")}{th("Concepto")}{th("Proveedor")}{th("N° factura")}{th("Valor", "right")}{th("Estado")}
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={f.clave} style={{ background: f.yaCargada ? C.canvas : i % 2 ? "#FAF8F5" : C.white, borderTop: `1px solid ${C.border}`, opacity: f.yaCargada ? 0.6 : 1 }}>
                  <td style={{ padding: "7px 10px", textAlign: "center" }}>
                    <input type="checkbox" disabled={f.yaCargada} checked={!!sel[f.clave] && !f.yaCargada} onChange={(e) => setSel((s) => ({ ...s, [f.clave]: e.target.checked }))} />
                  </td>
                  <td style={{ padding: "7px 10px", whiteSpace: "nowrap" }}>{fmtFechaISO(f.fecha)}</td>
                  <td style={{ padding: "7px 10px", color: C.slate, fontWeight: 700 }}>{f.concepto || "—"}</td>
                  <td style={{ padding: "7px 10px", fontWeight: 700 }}>{f.proveedor}</td>
                  <td style={{ padding: "7px 10px" }}>{f.numeroFactura}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(f.monto)}</td>
                  <td style={{ padding: "7px 10px", whiteSpace: "nowrap", fontSize: 11, fontWeight: 700 }}>
                    {f.yaCargada ? <span style={{ color: C.green }}>✓ ya cargada</span>
                      : f.posibleDuplicado ? <span style={{ color: C.amber }} title="Ya hay un gasto digitado o por Excel con este proveedor y este número de factura">⚠ ya hay un gasto igual</span>
                      : cierreDe(f.fecha) ? <span style={{ color: C.red }} title="Ese mes está cerrado en Centro de Costo">🔒 mes cerrado</span>
                      : ""}
                  </td>
                </tr>
              ))}
              {!filas.length && (
                <tr><td colSpan={7} style={{ padding: 24, textAlign: "center", color: C.slate }}>No hay facturas de estos conceptos o proveedores en el período.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {resultado && (
        <div style={{ fontSize: 12.5, marginTop: 12, padding: "9px 12px", borderRadius: 8, fontWeight: 600, background: resultado.error ? C.redBg : C.greenBg, color: resultado.error ? C.red : C.green, lineHeight: 1.5 }}>
          {resultado.error
            ? `⚠ No se pudo cargar: ${resultado.error}`
            : `✓ ${resultado.ok} gasto(s) cargado(s) por ${fmtMoney(resultado.total)}.${resultado.mesCerrado.length ? ` Sin cargar por mes cerrado (facturas ${resultado.mesCerrado.join(", ")}): pide a un administrador que reabra el mes.` : ""}`}
        </div>
      )}
      <div style={{ display: "flex", gap: 14, justifyContent: "flex-end", alignItems: "center", marginTop: 14, flexWrap: "wrap" }}>
        <span style={{ fontSize: 13, color: C.slate }}>{seleccionadas.length} seleccionada(s) · <strong style={{ color: C.ink }}>{fmtMoney(totalSel)}</strong></span>
        <Btn variant="secondary" onClick={onClose}>Cerrar</Btn>
        <Btn onClick={cargar} disabled={cargando || !seleccionadas.length}>{cargando ? "Cargando..." : `Cargar ${seleccionadas.length || ""} seleccionada(s)`}</Btn>
      </div>
    </Modal>
  );
}
// (2026-11-06, a pedido de Fredy) De dónde viene cada gasto o venta de Costos y ventas: lote (Traer lotes), Excel o
// digitado a mano, y quién lo cargó. Los registros anteriores a esta columna no guardaron nada y salen «Sin registro».
function etiquetaOrigenCC(r) {
  if (!r.origen && !r.cargadoPor) return { txt: "Sin registro", titulo: r.creadoEn ? `Creado el ${new Date(r.creadoEn).toLocaleString("es-CO")} (no se guardó quién)` : "No se guardó quién lo cargó" };
  const tipo = r.origen === "entrada_planta" ? "📥 Lote" : r.origen === "busint" ? "📥 Busint" : r.origen === "excel" ? "📤 Excel" : "✍️ A mano";
  return { txt: `${tipo}${r.cargadoPor ? " · " + r.cargadoPor : ""}`, titulo: r.creadoEn ? `Cargado el ${new Date(r.creadoEn).toLocaleString("es-CO")}` : "" };
}
const colOrigenCC = { key: "origen", label: "Cargó", render: (r) => { const o = etiquetaOrigenCC(r); return <span title={o.titulo} style={{ fontSize: 11, color: C.slate, whiteSpace: "nowrap" }}>{o.txt}</span>; } };
// (2026-11-06, a pedido de Fredy) «¿De dónde sale la nómina?»: desglose del costo de nómina que entra al Costo total, por
// quincena y por trabajador. Distingue lo confirmado en Nómina → Destajo de lo estimado en vivo y de las quincenas que
// todavía no han empezado (que causan $0 de Dctos TNS hasta que empiezan). En Planta Yanko (mostrarNombres=false) solo sale el resumen por
// quincena, sin nombres.
const ESTADO_QUINCENA_CC = {
  confirmada: { txt: "✓ Confirmada", fg: "#2D9E6B", orden: 0 },
  sin_confirmar: { txt: "🟡 Sin confirmar", fg: "#C47C1A", orden: 1 },
  en_curso: { txt: "🟡 En curso", fg: "#C47C1A", orden: 2 },
  futura: { txt: "⏳ No ha empezado", fg: "#7B5EA7", orden: 3 },
  fijo: { txt: "Sueldo fijo", fg: "#5A5A7A", orden: 4 },
};
// (2026-11-07, a pedido de Fredy) Qué es una cifra de «Dctos TNS»: explicación en palabras de una quincena (o de un trabajador).
function ExplicacionDctosTnsModal({ datos, onClose }) {
  const esQ = datos.tipo === "q";
  const x = esQ ? datos.g : datos.f;
  const label = x.label;
  const causado = x.prov;
  const total = x.provT;
  const ces = x.cesT;
  const prima = x.primaT;
  const vac = x.vacT;
  const estados = esQ ? Object.keys(x.estados) : [x.estado];
  const soloConfirmada = estados.every((e) => e === "confirmada");
  const hayFutura = estados.includes("futura");
  const hayCurso = estados.includes("en_curso");
  const pct = x.diasT ? Math.round(((x.diasP || 0) / x.diasT) * 100) : null;
  let situacion;
  if (soloConfirmada) situacion = "Esta quincena ya está confirmada en Nómina → Destajo: estos son los valores reales liquidados.";
  else if (hayFutura && !hayCurso) situacion = `Esta quincena todavía no ha empezado${x.inicio ? ` (arranca el ${fmtFechaISO(x.inicio)})` : ""}. Todavía no se ha causado nada, por eso hoy cuenta $0.`;
  else if (hayCurso) situacion = `Esta quincena va en curso: han pasado ${x.diasP ?? "—"} de ${x.diasT ?? "—"} días hábiles${pct != null ? ` (${pct} %)` : ""}. Hoy se causa esa parte del total.`;
  else situacion = "Esta quincena ya terminó pero todavía no se confirma en Nómina → Destajo: se cuenta completa como estimado.";
  return (
    <Modal title={`Dctos TNS — ${label}${esQ ? "" : ` · ${x.nombre}`}`} onClose={onClose} width={560}>
      <div style={{ fontSize: 13, color: C.ink, lineHeight: 1.6 }}>
        <div style={{ marginBottom: 12 }}>
          Son lo que se aparta de cada pago para cesantías, prima y vacaciones. No se pagan hoy: se van acumulando mientras se trabaja.
        </div>
        <div style={{ background: C.violetBg, borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
          <div style={{ fontWeight: 800, color: C.violet }}>Causado hoy: {fmtMoney(causado)}</div>
          <div style={{ fontSize: 12.5, color: C.slate }}>Al terminar la quincena serán {fmtMoney(total)}: cesantías {fmtMoney(ces)}, prima {fmtMoney(prima)} y vacaciones {fmtMoney(vac)}.</div>
        </div>
        <div style={{ marginBottom: 12 }}>{situacion}</div>
        <div style={{ fontSize: 11.5, color: C.slate }}>
          Cómo se calcula: cesantías {(TASA_CESANTIAS_MENSUAL_CC * 100).toFixed(2).replace(".", ",")} % y prima {(TASA_PRIMA_MENSUAL_CC * 100).toFixed(2).replace(".", ",")} % sobre la mitad del sueldo más el auxilio de la ficha; vacaciones {(TASA_VACACIONES_MENSUAL_CC * 100).toFixed(2).replace(".", ",")} % sobre la mitad del sueldo. En quincenas sin confirmar se multiplican por la proporción de días hábiles que ya pasaron.
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
        <Btn variant="secondary" onClick={onClose}>Cerrar</Btn>
      </div>
    </Modal>
  );
}
// (2026-11-07, a pedido de Fredy) De dónde sale el «Neto a pagar» de una quincena (o de un trabajador), incluido cuando sale negativo.
function ExplicacionNetoModal({ datos, mostrarNombres, onClose }) {
  const esQ = datos.tipo === "nq";
  const x = esQ ? datos.g : datos.f;
  const p = x.partes || { base: 0, produccion: 0, horas: 0, horasExtra: 0, bonificacion: 0, ajuste: 0, cobros: 0 };
  const lista = esQ ? x.cobrosLista : (x.cobrosDetalle || []).map((c) => ({ ...c, nombre: x.nombre }));
  const confirmadoNeto = esQ ? x.netoConfirmado : 0;
  const nConf = esQ ? x.nConfirmadas : 0;
  const fila = (txt, val, fuerte, color) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "5px 0", borderTop: fuerte ? `2px solid ${C.ink}` : `1px solid ${C.border}`, fontWeight: fuerte ? 800 : 400, color: color || C.ink }}>
      <span>{txt}</span><span style={{ whiteSpace: "nowrap" }}>{fmtMoney(val)}</span>
    </div>
  );
  const sinEmpezar = Object.keys(esQ ? x.estados : { [x.estado]: 1 }).every((e) => e === "futura");
  return (
    <Modal title={`Neto a pagar — ${x.label}${esQ ? "" : ` · ${x.nombre}`}`} onClose={onClose} width={620}>
      <div style={{ fontSize: 13, color: C.ink, lineHeight: 1.6 }}>
        <div style={{ marginBottom: 12 }}>
          Es lo que se les paga en esa quincena después de descuentos. {sinEmpezar ? "Esta quincena todavía no ha empezado: no hay producción ni pagos, y no debería llevar descuentos." : ""}
        </div>
        <div style={{ marginBottom: 12 }}>
          {fila("Base: producción y horas, o el mínimo garantizado (prorrateado por días hábiles)", p.base)}
          {fila("+ Horas extra", p.horasExtra)}
          {fila("+ Bonificaciones", p.bonificacion)}
          {p.ajuste ? fila("± Ajustes", p.ajuste) : null}
          {fila("− Cobros de bodega pendientes", -p.cobros, false, p.cobros > 0 ? C.red : undefined)}
          {nConf > 0 ? fila(`+ ${nConf} persona(s) ya confirmadas en Nómina (neto real)`, confirmadoNeto) : null}
          {fila("= Neto a pagar", x.neto, true, x.neto < 0 ? C.red : undefined)}
        </div>
        {x.neto < 0 && (
          <div style={{ background: C.redBg, borderRadius: 10, padding: "10px 12px", marginBottom: 12, fontSize: 12.5 }}>
            Sale negativo porque todavía no hay producción ni pago, y solo queda un descuento de cobros de bodega de {fmtMoney(p.cobros)}.
          </div>
        )}
        <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 12 }}>
          Los cobros de bodega pendientes se descuentan una sola vez: en la primera quincena sin confirmar desde la fecha del cobro, igual que en Nómina → Destajo (después queda como cobrado). Una quincena que no ha empezado no descuenta nada.
        </div>
        {mostrarNombres && lista.length > 0 && (
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", maxHeight: "30vh" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  {["Trabajador", "Lote", "Cobro", "Fecha", "Valor"].map((h, i) => (
                    <th key={h} style={{ padding: "7px 10px", color: C.seam, textAlign: i === 4 ? "right" : "left", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap", position: "sticky", top: 0, background: C.ink }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lista.slice(0, 60).map((c, i) => (
                  <tr key={i} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "6px 10px", fontWeight: 600 }}>{c.nombre}</td>
                    <td style={{ padding: "6px 10px" }}>{c.numLote || "manual"}</td>
                    <td style={{ padding: "6px 10px" }}>{c.tipo}</td>
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>{c.fecha ? fmtFechaISO(c.fecha) : "sin fecha"}</td>
                    <td style={{ padding: "6px 10px", textAlign: "right", fontWeight: 700 }}>{fmtMoney(c.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
        <Btn variant="secondary" onClick={onClose}>Cerrar</Btn>
      </div>
    </Modal>
  );
}
function DetalleCostoNominaModal({ filas, totalTarjeta, area, etiquetaPeriodo, mostrarNombres, puedeVerFijos = false, onClose }) {
  const [verDctos, setVerDctos] = useState(true);
  // (2026-11-11, a pedido de Fredy) El administrador toca «Sueldo fijo del período» y ve quiénes son, con su sueldo y auxilio (también en Planta Yanko, que no muestra nombres).
  const [verFijos, setVerFijos] = useState(false);
  const fijos = useMemo(() => filas.filter((f) => f.estado === "fijo").sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es")), [filas]);
  const [verDctosTrab, setVerDctosTrab] = useState(false);
  const [explicar, setExplicar] = useState(null);
  const resumen = useMemo(() => {
    const m = new Map();
    filas.forEach((f) => {
      if (!m.has(f.pid)) m.set(f.pid, { pid: f.pid, label: f.label, n: 0, neto: 0, prov: 0, provT: 0, ces: 0, prima: 0, vac: 0, cesT: 0, primaT: 0, vacT: 0, costo: 0, estados: {}, diasP: f.diasP, diasT: f.diasT, inicio: f.inicio, partes: null, cobrosLista: [], netoConfirmado: 0, nConfirmadas: 0 });
      const g = m.get(f.pid);
      g.n += 1; g.neto += f.neto; g.prov += f.prov; g.provT += f.provT || 0; g.ces += f.ces || 0; g.prima += f.prima || 0; g.vac += f.vac || 0; g.cesT += f.cesT || 0; g.primaT += f.primaT || 0; g.vacT += f.vacT || 0; g.costo += f.costo;
      if (g.diasT == null && f.diasT != null) { g.diasP = f.diasP; g.diasT = f.diasT; g.inicio = f.inicio; }
      if (f.partes) {
        if (!g.partes) g.partes = { base: 0, produccion: 0, horas: 0, horasExtra: 0, bonificacion: 0, ajuste: 0, cobros: 0 };
        Object.keys(g.partes).forEach((k) => { g.partes[k] += f.partes[k] || 0; });
        (f.cobrosDetalle || []).forEach((c) => g.cobrosLista.push({ ...c, nombre: f.nombre }));
      } else if (f.estado === "confirmada") {
        g.netoConfirmado += f.neto;
        g.nConfirmadas += 1;
      }
      g.estados[f.estado] = (g.estados[f.estado] || 0) + 1;
    });
    return [...m.values()].sort((a, b) => a.pid.localeCompare(b.pid));
  }, [filas]);
  const suma = filas.reduce((a, f) => a + f.costo, 0);
  const dctosTotal = filas.reduce((a, f) => a + f.prov, 0);
  const dctosAlTerminar = filas.reduce((a, f) => a + (f.provT || 0), 0);
  const dctosPorQuincena = resumen.filter((g) => g.provT > 0);
  const dctosTrabajadores = useMemo(() => [...filas].filter((f) => f.provT > 0).sort((a, b) => b.prov - a.prov || String(a.nombre).localeCompare(String(b.nombre), "es") || a.pid.localeCompare(b.pid)), [filas]);
  const estimado = filas.filter((f) => f.estado !== "confirmada" && f.estado !== "fijo").reduce((a, f) => a + f.costo, 0);
  const confirmado = filas.filter((f) => f.estado === "confirmada").reduce((a, f) => a + f.costo, 0);
  const diferencia = Math.round(suma - totalTarjeta);
  const detalle = useMemo(() => [...filas].sort((a, b) => b.costo - a.costo || String(a.nombre).localeCompare(String(b.nombre), "es")), [filas]);
  return (
    <Modal title={`¿De dónde sale la nómina? — ${area}`} onClose={onClose} width={1000}>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 14, maxWidth: 780 }}>
        Costo de nómina de {area} en {etiquetaPeriodo} que entra al Costo total. Cada línea es neto a pagar + Dctos TNS (cesantías, prima y vacaciones).
        Lo confirmado sale de Nómina → Destajo; lo demás es un estimado con lo registrado hasta hoy.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12, marginBottom: 16 }}>
        <KPI icon="✅" label="Confirmado en Nómina" value={fmtMoney(confirmado)} color={C.green} bg={C.greenBg} />
        <KPI icon="🟡" label="Estimado (sin confirmar)" value={fmtMoney(estimado)} color={C.amber} bg={C.amberBg} />
        <KPI icon="🧾" label="Dctos TNS" value={fmtMoney(dctosTotal)} color={C.violet} bg={C.violetBg} sub={`Causado hasta hoy, ya incluido arriba${dctosAlTerminar - dctosTotal > 1 ? ` · al terminar el período serán ${fmtMoney(dctosAlTerminar)}` : ""} · clic para ${verDctos ? "ocultar" : "ver"} el detalle`} onClick={() => setVerDctos((v) => !v)} />
        <KPI icon="🏦" label="Total de nómina" value={fmtMoney(suma)} color={C.ink} bg={C.canvas} />
      </div>
      {Math.abs(diferencia) > 1 && (
        <div style={{ background: C.redBg, border: `1px solid ${C.red}`, borderRadius: 10, padding: "9px 13px", fontSize: 12.5, color: C.ink, marginBottom: 14 }}>
          ⚠ Este desglose suma {fmtMoney(suma)} pero la tarjeta de Costo total usa {fmtMoney(totalTarjeta)} de nómina (diferencia {fmtMoney(diferencia)}). Avísale a soporte para revisarlo.
        </div>
      )}
      {verDctos && (
        <div style={{ border: `2px solid ${C.violet}55`, borderRadius: 12, padding: "14px 16px", marginBottom: 18, background: C.violetBg }}>
          <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 4 }}>Dctos TNS — qué incluye</div>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 12, lineHeight: 1.5, maxWidth: 820 }}>
            Lo que se aparta de cada pago: cesantías ({(TASA_CESANTIAS_MENSUAL_CC * 100).toFixed(2).replace(".", ",")} %) y prima ({(TASA_PRIMA_MENSUAL_CC * 100).toFixed(2).replace(".", ",")} %) sobre la mitad del sueldo más el auxilio de la ficha, y vacaciones ({(TASA_VACACIONES_MENSUAL_CC * 100).toFixed(2).replace(".", ",")} %) sobre la mitad del sueldo. Se causan día a día: una quincena que no ha empezado causa $0 y la que va en curso causa la parte de los días hábiles que ya pasaron. En las quincenas ya confirmadas salen de Nómina → Destajo. Toca una cifra de «Causado hoy» para ver qué es.
          </div>
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", background: C.white }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 560 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  {["Quincena", "Personas", "Cesantías", "Prima", "Vacaciones", "Causado hoy", "Al terminar"].map((h, i) => (
                    <th key={h} style={{ padding: "9px 12px", color: C.seam, textAlign: i < 1 ? "left" : "right", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dctosPorQuincena.map((g, i) => (
                  <tr key={g.pid} style={{ background: i % 2 ? "#FAF8F5" : C.white, borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "8px 12px", fontWeight: 700, whiteSpace: "nowrap" }}>
                      {g.label}
                      {Object.keys(g.estados).sort((a, b) => ESTADO_QUINCENA_CC[a].orden - ESTADO_QUINCENA_CC[b].orden).map((e) => (
                        <span key={e} style={{ color: ESTADO_QUINCENA_CC[e].fg, marginLeft: 8, fontSize: 11 }}>{ESTADO_QUINCENA_CC[e].txt}</span>
                      ))}
                    </td>
                    <td style={{ padding: "8px 12px", textAlign: "right" }}>{fmtNum(g.n)}</td>
                    <td style={{ padding: "8px 12px", textAlign: "right" }}>{fmtMoney(g.ces)}</td>
                    <td style={{ padding: "8px 12px", textAlign: "right" }}>{fmtMoney(g.prima)}</td>
                    <td style={{ padding: "8px 12px", textAlign: "right" }}>{fmtMoney(g.vac)}</td>
                    <td style={{ padding: "8px 12px", textAlign: "right" }}>
                      <button type="button" onClick={() => setExplicar({ tipo: "q", g })} title="Toca para saber qué es" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontWeight: 800, fontSize: 12.5, color: C.violet, textDecoration: "underline", fontFamily: "inherit" }}>{fmtMoney(g.prov)}</button>
                    </td>
                    <td style={{ padding: "8px 12px", textAlign: "right", color: C.slate }}>{fmtMoney(g.provT)}</td>
                  </tr>
                ))}
                {!dctosPorQuincena.length && <tr><td colSpan={7} style={{ padding: 18, textAlign: "center", color: C.slate }}>No hay Dctos TNS en este período.</td></tr>}
                {dctosPorQuincena.length > 0 && (
                  <tr style={{ borderTop: `2px solid ${C.ink}` }}>
                    <td style={{ padding: "8px 12px", fontWeight: 800 }}>Total</td>
                    <td style={{ padding: "8px 12px" }}></td>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(dctosPorQuincena.reduce((a, g) => a + g.ces, 0))}</td>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(dctosPorQuincena.reduce((a, g) => a + g.prima, 0))}</td>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(dctosPorQuincena.reduce((a, g) => a + g.vac, 0))}</td>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(dctosTotal)}</td>
                    <td style={{ padding: "8px 12px", textAlign: "right", color: C.slate, fontWeight: 700 }}>{fmtMoney(dctosAlTerminar)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {mostrarNombres && dctosTrabajadores.length > 0 && (
            <>
              <div style={{ marginTop: 12 }}>
                <Btn small variant="secondary" onClick={() => setVerDctosTrab((v) => !v)}>{verDctosTrab ? "Ocultar" : "Ver"} por trabajador (solo administrador)</Btn>
              </div>
              {verDctosTrab && (
                <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", maxHeight: "36vh", marginTop: 10, background: C.white }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 560 }}>
                    <thead>
                      <tr style={{ background: C.ink }}>
                        {["Trabajador", "Quincena", "Cesantías", "Prima", "Vacaciones", "Causado hoy", "Al terminar"].map((h, i) => (
                          <th key={h} style={{ padding: "9px 12px", color: C.seam, textAlign: i < 2 ? "left" : "right", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap", position: "sticky", top: 0, background: C.ink }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {dctosTrabajadores.map((f, i) => (
                        <tr key={`d|${f.id}|${f.pid}`} style={{ background: i % 2 ? "#FAF8F5" : C.white, borderTop: `1px solid ${C.border}` }}>
                          <td style={{ padding: "7px 12px", fontWeight: 600 }}>{f.nombre}</td>
                          <td style={{ padding: "7px 12px", whiteSpace: "nowrap" }}>{f.label}</td>
                          <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtMoney(f.ces)}</td>
                          <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtMoney(f.prima)}</td>
                          <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtMoney(f.vac)}</td>
                          <td style={{ padding: "7px 12px", textAlign: "right" }}>
                            <button type="button" onClick={() => setExplicar({ tipo: "t", f })} title="Toca para saber qué es" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontWeight: 800, fontSize: 12.5, color: C.violet, textDecoration: "underline", fontFamily: "inherit" }}>{fmtMoney(f.prov)}</button>
                          </td>
                          <td style={{ padding: "7px 12px", textAlign: "right", color: C.slate }}>{fmtMoney(f.provT)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}
      <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 8 }}>Por quincena</div>
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", marginBottom: 18 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: C.ink }}>
              {["Quincena", "Estado", "Trabajadores", "Neto a pagar", "Dctos TNS", "Costo"].map((h, i) => (
                <th key={h} style={{ padding: "9px 12px", color: C.seam, textAlign: i < 2 ? "left" : "right", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {resumen.map((g, i) => (
              <tr key={g.pid} style={{ background: i % 2 ? "#FAF8F5" : C.white, borderTop: `1px solid ${C.border}` }}>
                <td style={{ padding: "8px 12px", fontWeight: 700 }}>
                  {g.pid === "fijo" && puedeVerFijos
                    ? <button type="button" onClick={() => setVerFijos(true)} title="Toca para ver quiénes son" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 12.5, fontWeight: 700, color: C.ink, fontFamily: "inherit", textAlign: "left" }}>{g.label} <span style={{ fontSize: 10, color: C.blue, fontWeight: 700 }}>Ver detalle →</span></button>
                    : g.label}
                </td>
                <td style={{ padding: "8px 12px", fontSize: 11.5, fontWeight: 700 }}>
                  {Object.keys(g.estados).sort((a, b) => ESTADO_QUINCENA_CC[a].orden - ESTADO_QUINCENA_CC[b].orden).map((e) => (
                    <span key={e} style={{ color: ESTADO_QUINCENA_CC[e].fg, marginRight: 10, whiteSpace: "nowrap" }}>{ESTADO_QUINCENA_CC[e].txt} ({g.estados[e]})</span>
                  ))}
                </td>
                <td style={{ padding: "8px 12px", textAlign: "right" }}>{fmtNum(g.n)}</td>
                <td style={{ padding: "8px 12px", textAlign: "right" }}>
                  {g.pid !== "fijo"
                    ? <button type="button" onClick={() => setExplicar({ tipo: "nq", g })} title="Toca para saber de dónde sale" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 12.5, color: g.neto < 0 ? C.red : C.violet, textDecoration: "underline", fontFamily: "inherit" }}>{fmtMoney(g.neto)}</button>
                    : fmtMoney(g.neto)}
                </td>
                <td style={{ padding: "8px 12px", textAlign: "right" }}>
                  {g.provT > 0
                    ? <button type="button" onClick={() => setExplicar({ tipo: "q", g })} title="Toca para saber qué es" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 12.5, color: C.violet, textDecoration: "underline", fontFamily: "inherit" }}>{fmtMoney(g.prov)}</button>
                    : fmtMoney(g.prov)}
                </td>
                <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(g.costo)}</td>
              </tr>
            ))}
            {!resumen.length && <tr><td colSpan={6} style={{ padding: 20, textAlign: "center", color: C.slate }}>Sin trabajadores de nómina en esta área para el período.</td></tr>}
          </tbody>
        </table>
      </div>
      {mostrarNombres && (
        <>
          <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 8 }}>Por trabajador y quincena</div>
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", maxHeight: "40vh" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 640 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  {["Trabajador", "Quincena", "Estado", "Neto a pagar", "Dctos TNS", "Costo"].map((h, i) => (
                    <th key={h} style={{ padding: "9px 12px", color: C.seam, textAlign: i < 3 ? "left" : "right", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap", position: "sticky", top: 0, background: C.ink }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {detalle.map((f, i) => (
                  <tr key={`${f.id}|${f.pid}`} style={{ background: i % 2 ? "#FAF8F5" : C.white, borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "7px 12px", fontWeight: 600 }}>{f.nombre}</td>
                    <td style={{ padding: "7px 12px", whiteSpace: "nowrap" }}>{f.label}</td>
                    <td style={{ padding: "7px 12px", fontSize: 11.5, fontWeight: 700, color: ESTADO_QUINCENA_CC[f.estado].fg, whiteSpace: "nowrap" }}>{ESTADO_QUINCENA_CC[f.estado].txt}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>
                      {f.estado !== "fijo" && f.partes
                        ? <button type="button" onClick={() => setExplicar({ tipo: "nt", f })} title="Toca para saber de dónde sale" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 12.5, color: f.neto < 0 ? C.red : C.violet, textDecoration: "underline", fontFamily: "inherit" }}>{fmtMoney(f.neto)}</button>
                        : fmtMoney(f.neto)}
                    </td>
                    <td style={{ padding: "7px 12px", textAlign: "right" }}>{fmtMoney(f.prov)}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right", fontWeight: 800 }}>{fmtMoney(f.costo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div style={{ fontSize: 11, color: C.slate, marginTop: 12, lineHeight: 1.5 }}>
        Los Dctos TNS (provisiones de cesantías, prima y vacaciones) y el salario mínimo garantizado se causan con los días hábiles que ya pasaron de cada quincena: la que no ha empezado causa $0 y, al terminar el mes, el total es el mismo de siempre.
      </div>
      {explicar && (explicar.tipo === "q" || explicar.tipo === "t"
        ? <ExplicacionDctosTnsModal datos={explicar} onClose={() => setExplicar(null)} />
        : <ExplicacionNetoModal datos={explicar} mostrarNombres={mostrarNombres} onClose={() => setExplicar(null)} />)}
      {verFijos && puedeVerFijos && (
        <Modal title={`Sueldo fijo del período · ${fijos.length} persona(s)`} onClose={() => setVerFijos(false)} width={640}>
          <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 14 }}>
            Trabajadores de {area} que no se pagan por destajo, con el sueldo y el auxilio de transporte de su ficha. El costo del período ({etiquetaPeriodo}) es sueldo + auxilio; no incluye provisiones de cesantías, prima ni vacaciones.
          </div>
          <Tabla
            vacio="No hay trabajadores de sueldo fijo en esta área."
            columnas={[
              { key: "nombre", label: "Trabajador" },
              { key: "sueldoMes", label: "Sueldo mensual", align: "right", render: (f) => fmtMoney(f.sueldoMes) },
              { key: "auxilioMes", label: "Auxilio de transporte", align: "right", render: (f) => fmtMoney(f.auxilioMes) },
              { key: "costo", label: "Costo del período", align: "right", render: (f) => <strong>{fmtMoney(f.costo)}</strong> },
            ]}
            filas={fijos}
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 12, padding: "12px 14px", borderRadius: 10, background: C.canvas, fontWeight: 800, fontSize: 14 }}>
            <span>Total · {fijos.length} persona(s)</span><span>{fmtMoney(fijos.reduce((a, f) => a + f.costo, 0))}</span>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
// (2026-11-07, a pedido de Fredy) «Historial del año» de MAQUILA: resumen mes a mes con las cifras históricas que se cargan (pegando la
// tabla de Excel) y, para los meses sin histórico, lo que se vaya cargando en ATLAS. Cálculos puros en historial-maquila-calculo.js.
function CargarHistorialMaquilaModal({ area, anioInicial, historico, currentUser, onClose }) {
  const [anio, setAnio] = useState(anioInicial);
  const [texto, setTexto] = useState("");
  const [archivo, setArchivo] = useState(null); // { nombre, filas }
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const filas = useMemo(() => parsearHistorial(archivo ? archivo.filas : textoAFilas(texto)), [archivo, texto]);
  const existentes = useMemo(() => {
    const s = new Set();
    (historico || []).forEach((h) => { if (String(h.area).toUpperCase() === String(area).toUpperCase() && Number(h.anio) === Number(anio)) s.add(Number(h.mes)); });
    return s;
  }, [historico, area, anio]);
  const guardables = filas.filter((f) => !f.vacio && !f.invalida);
  async function leerArchivo(file) {
    if (!file) return;
    setLeyendo(true);
    setResultado(null);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
      setArchivo({ nombre: file.name, filas: rows });
    } catch (err) {
      setResultado({ error: `No pude leer el archivo: ${err?.message || err}` });
    } finally {
      setLeyendo(false);
    }
  }
  async function guardar() {
    if (!guardables.length) return;
    setGuardando(true);
    setResultado(null);
    try {
      const ahora = new Date().toISOString();
      const usuario = currentUser?.name || currentUser?.username || "";
      const docs = guardables.map((f) => docHistoricoMes(f, { area, anio, usuario, ahora }));
      await Promise.all(docs.map((d) => fsSave(COLECCION_HISTORICO_MAQUILA, d.id, d)));
      setResultado({ ok: docs.length });
    } catch (err) {
      setResultado({ error: err?.message || String(err) });
    } finally {
      setGuardando(false);
    }
  }
  const inp = { padding: "5px 8px", border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12.5, fontFamily: "inherit" };
  const th = (t, al) => <th key={t} style={{ padding: "8px 10px", color: C.seam, textAlign: al || "left", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap", background: C.ink }}>{t}</th>;
  return (
    <Modal title={`Cargar historial — ${area}`} onClose={onClose} width={980}>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 12, maxWidth: 780, lineHeight: 1.5 }}>
        En Excel selecciona la tabla con sus títulos (MESES, VENTAS, GASTOS, RESULTADO, AHORRO DE LIQUIDACIONES, UNIDADES SERVICIO, UNIDADES DE MAQUILA), cópiala y pégala aquí. También puedes subir el archivo. Antes de guardar ves cada mes; los meses con todo en cero se ignoran.
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <label style={{ fontSize: 12, fontWeight: 700, color: C.ink }}>Año</label>
        <input type="number" value={anio} onChange={(e) => setAnio(Number(e.target.value) || anioInicial)} style={{ ...inp, width: 86, fontWeight: 700 }} />
        <label style={{ ...inp, cursor: "pointer", fontWeight: 700, background: C.white }}>
          {leyendo ? "Leyendo..." : "📤 Subir Excel en vez de pegar"}
          <input type="file" accept=".xlsx,.xls,.csv" style={{ display: "none" }} onChange={(e) => { leerArchivo(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {archivo && <span style={{ fontSize: 12, color: C.slate }}>{archivo.nombre} <button type="button" onClick={() => setArchivo(null)} style={{ border: "none", background: "none", color: C.red, cursor: "pointer", fontWeight: 700 }}>✕ quitar</button></span>}
      </div>
      {!archivo && (
        <textarea value={texto} onChange={(e) => { setTexto(e.target.value); setResultado(null); }} placeholder="Pega aquí la tabla (Ctrl+V)..." rows={7} style={{ ...inp, width: "100%", boxSizing: "border-box", fontFamily: "monospace", fontSize: 12, marginBottom: 12 }} />
      )}
      {filas.length > 0 && (
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", maxHeight: "40vh" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 820 }}>
            <thead><tr>{th("Mes")}{th("Ventas", "right")}{th("Gastos", "right")}{th("Resultado", "right")}{th("Ahorro liq.", "right")}{th("Und. servicio", "right")}{th("Und. maquila", "right")}{th("Estado")}</tr></thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={f.mes} style={{ borderTop: `1px solid ${C.border}`, background: f.vacio ? C.canvas : i % 2 ? "#FAF8F5" : C.white, opacity: f.vacio ? 0.55 : 1 }}>
                  <td style={{ padding: "7px 10px", fontWeight: 700 }}>{f.nombre}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right" }}>{fmtMoney(f.ventas)}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right" }}>{fmtMoney(f.gastos)}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 800, color: f.resultado < 0 ? C.red : C.green }}>{fmtMoney(f.resultado)}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right" }}>{fmtMoney(f.ahorro)}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right" }}>{fmtNum(f.unidadesServicio)}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right" }}>{fmtNum(f.unidadesMaquila)}</td>
                  <td style={{ padding: "7px 10px", fontSize: 11.5, fontWeight: 700, minWidth: 200 }}>
                    {f.vacio ? <span style={{ color: C.slate }}>sin datos (se ignora)</span>
                      : f.invalida ? <span style={{ color: C.red }}>✕ {f.avisos.join(" ")}</span>
                      : <>
                          {f.avisos.length ? <span style={{ color: C.amber }}>⚠ {f.avisos.join(" ")}</span> : <span style={{ color: C.green }}>✓ listo</span>}
                          {existentes.has(f.mes) && <span style={{ color: C.amber }}> · reemplaza lo ya cargado</span>}
                        </>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!filas.length && (texto.trim() || archivo) && <div style={{ fontSize: 12.5, color: C.amber, marginTop: 8 }}>No encontré filas de meses (ENERO, FEBRERO…). Revisa que copiaste la tabla completa.</div>}
      {resultado && (
        <div style={{ fontSize: 12.5, marginTop: 12, padding: "9px 12px", borderRadius: 8, fontWeight: 600, background: resultado.error ? C.redBg : C.greenBg, color: resultado.error ? C.red : C.green }}>
          {resultado.error ? `⚠ No se pudo guardar: ${resultado.error}` : `✓ Historial guardado: ${resultado.ok} mes(es) de ${anio}.`}
        </div>
      )}
      <div style={{ display: "flex", gap: 12, justifyContent: "flex-end", alignItems: "center", marginTop: 14 }}>
        <Btn variant="secondary" onClick={onClose}>Cerrar</Btn>
        <Btn onClick={guardar} disabled={guardando || !guardables.length}>{guardando ? "Guardando..." : `Guardar historial (${guardables.length} mes${guardables.length === 1 ? "" : "es"})`}</Btn>
      </div>
    </Modal>
  );
}
function GraficoVentasGastosMeses({ meses }) {
  const W = 720, H = 250, ml = 52, mr = 10, mt = 12, mb = 28;
  const pw = W - ml - mr, ph = H - mt - mb;
  const raw = Math.max(0, ...meses.map((m) => Math.max(m.ventas, m.gastos)));
  if (!raw) return null;
  const paso = [5e6, 10e6, 20e6, 25e6, 50e6, 100e6, 200e6].find((p) => raw / p <= 5) || 500e6;
  const tope = Math.ceil(raw / paso) * paso;
  const ticks = [];
  for (let v = 0; v <= tope; v += paso) ticks.push(v);
  const y = (v) => mt + ph - (v / tope) * ph;
  const gw = pw / 12, bw = Math.min(16, gw / 2 - 3);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ventas contra gastos por mes" style={{ width: "100%", maxWidth: 760, height: "auto", display: "block" }}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={ml} x2={W - mr} y1={y(v)} y2={y(v)} stroke={C.border} strokeWidth="1" />
          <text x={ml - 6} y={y(v) + 4} textAnchor="end" fontSize="10.5" fill={C.slate}>{`$${Math.round(v / 1e6)}M`}</text>
        </g>
      ))}
      {meses.map((m, i) => {
        const cx = ml + gw * i + gw / 2;
        return (
          <g key={m.mes}>
            {m.fuente && <rect x={cx - bw - 1} y={y(m.ventas)} width={bw} height={Math.max(0, mt + ph - y(m.ventas))} fill={C.blue} rx="2"><title>{`${MESES_CORTOS[i]} · Ventas ${fmtMoney(m.ventas)}`}</title></rect>}
            {m.fuente && <rect x={cx + 1} y={y(m.gastos)} width={bw} height={Math.max(0, mt + ph - y(m.gastos))} fill={C.amber} rx="2"><title>{`${MESES_CORTOS[i]} · Gastos ${fmtMoney(m.gastos)}`}</title></rect>}
            <text x={cx} y={H - 9} textAnchor="middle" fontSize="11" fill={C.slate}>{MESES_CORTOS[i]}</text>
          </g>
        );
      })}
    </svg>
  );
}
function HistorialAnualMaquila({ area, ventasCC, gastosCC, puedeCargar, currentUser }) {
  const anioActual = new Date().getFullYear();
  const [anio, setAnio] = useState(anioActual);
  const [historico, setHistorico] = useState([]);
  const [cargaAbierta, setCargaAbierta] = useState(false);
  useEffect(() => {
    const u = onSnapshot(collection(db, COLECCION_HISTORICO_MAQUILA), (snap) => setHistorico(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    return () => u();
  }, []);
  const resumen = useMemo(() => resumenAnual({ anio, area, historico, ventas: ventasCC, gastos: gastosCC }), [anio, area, historico, ventasCC, gastosCC]);
  const t = resumen.totales;
  const hayVivo = resumen.meses.some((m) => m.fuente === "vivo");
  const hayHistorico = resumen.meses.some((m) => m.fuente === "historico");
  const celda = (m, v, fmt) => (m.fuente ? fmt(v) : "—");
  const td = { padding: "8px 10px", textAlign: "right", borderTop: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const th = (txt, al) => <th key={txt} style={{ padding: "9px 10px", color: C.seam, textAlign: al || "right", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap", background: C.ink }}>{txt}</th>;
  return (
    <div style={{ marginTop: 28, paddingTop: 24, borderTop: `1.5px solid ${C.border}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 6 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 16, color: C.ink }}>📅 Historial del año — {area}</div>
          <div style={{ fontSize: 12, color: C.slate, marginTop: 4, maxWidth: 700, lineHeight: 1.5 }}>
            Mes a mes: lo histórico que se cargó y, en los meses sin histórico, lo que se va cargando en ATLAS. El resultado es ventas menos gastos.
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} style={{ padding: "5px 8px", border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12.5, fontWeight: 700, fontFamily: "inherit" }}>
            {[anioActual - 2, anioActual - 1, anioActual].map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          {puedeCargar && <Btn small variant="secondary" onClick={() => setCargaAbierta(true)}>📥 Cargar historial</Btn>}
        </div>
      </div>
      {t.mesesConDatos === 0 ? (
        <div style={{ fontSize: 13, color: C.slate, padding: "14px 0" }}>Todavía no hay datos de {anio}.{puedeCargar ? " Usa «Cargar historial» para pegar la tabla del año." : ""}</div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, margin: "14px 0 18px" }}>
            <KPI icon="🧾" label={`Ventas ${anio}`} value={fmtMoney(t.ventas)} color={C.blue} bg={C.blueBg} sub={`${t.mesesConDatos} mes(es) con datos`} />
            <KPI icon="🧵" label={`Gastos ${anio}`} value={fmtMoney(t.gastos)} color={C.amber} bg={C.amberBg} />
            <KPI icon={t.resultado >= 0 ? "✅" : "⚠️"} label="Resultado (ventas − gastos)" value={fmtMoney(t.resultado)} color={t.resultado >= 0 ? C.green : C.red} bg={t.resultado >= 0 ? C.greenBg : C.redBg} />
            {resumen.ahorroSaldo > 0 && <KPI icon="💰" label="Ahorro de liquidaciones" value={fmtMoney(resumen.ahorroSaldo)} color={C.violet} bg={C.violetBg} sub={`saldo a ${MESES_CORTOS[resumen.ahorroMes - 1]}`} />}
            <KPI icon="🧵" label="Unidades de maquila" value={fmtNum(t.unidadesMaquila)} color={C.ink} bg={C.canvas} />
            <KPI icon="🔧" label="Unidades de servicio" value={fmtNum(t.unidadesServicio)} color={C.ink} bg={C.canvas} />
          </div>
          <div style={{ fontWeight: 800, fontSize: 12.5, color: C.ink, marginBottom: 6 }}>Ventas contra gastos por mes</div>
          <div style={{ display: "flex", gap: 14, fontSize: 11.5, color: C.slate, marginBottom: 6 }}>
            <span><span style={{ display: "inline-block", width: 10, height: 10, background: C.blue, borderRadius: 2, marginRight: 5 }} />Ventas</span>
            <span><span style={{ display: "inline-block", width: 10, height: 10, background: C.amber, borderRadius: 2, marginRight: 5 }} />Gastos</span>
          </div>
          <GraficoVentasGastosMeses meses={resumen.meses} />
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", marginTop: 16 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 820 }}>
              <thead><tr>{th("Mes", "left")}{th("Ventas")}{th("Gastos")}{th("Resultado")}{th("Ahorro liq.")}{th("Und. servicio")}{th("Und. maquila")}{th("Fuente", "left")}</tr></thead>
              <tbody>
                {resumen.meses.map((m, i) => (
                  <tr key={m.mes} style={{ opacity: m.fuente ? 1 : 0.45 }}>
                    <td style={{ ...td, textAlign: "left", fontWeight: 700 }}>{MESES_HIST[i].charAt(0) + MESES_HIST[i].slice(1).toLowerCase()}</td>
                    <td style={td}>{celda(m, m.ventas, fmtMoney)}</td>
                    <td style={td}>{celda(m, m.gastos, fmtMoney)}</td>
                    <td style={{ ...td, fontWeight: 800, color: !m.fuente ? C.slate : m.resultado < 0 ? C.red : C.green }}>{celda(m, m.resultado, fmtMoney)}</td>
                    <td style={td}>{m.fuente === "historico" ? fmtMoney(m.ahorro) : "—"}</td>
                    <td style={td}>{celda(m, m.unidadesServicio, fmtNum)}</td>
                    <td style={td}>{celda(m, m.unidadesMaquila, fmtNum)}</td>
                    <td style={{ ...td, textAlign: "left", fontSize: 11.5, fontWeight: 700 }}>
                      {m.fuente === "historico" ? <span style={{ color: C.slate }}>📜 Histórico</span>
                        : m.fuente === "vivo" ? <span style={{ color: C.green }} title="Ventas y gastos cargados en ATLAS este mes (insumos); no incluye el costo de nómina">🟢 En vivo{m.sinTipo > 0 ? <span style={{ color: C.amber }}> · {fmtNum(m.sinTipo)} und sin tipo</span> : null}</span>
                        : ""}
                    </td>
                  </tr>
                ))}
                <tr style={{ background: C.canvas }}>
                  <td style={{ ...td, textAlign: "left", fontWeight: 900, borderTop: `2px solid ${C.ink}` }}>Total {anio}</td>
                  <td style={{ ...td, fontWeight: 900, borderTop: `2px solid ${C.ink}` }}>{fmtMoney(t.ventas)}</td>
                  <td style={{ ...td, fontWeight: 900, borderTop: `2px solid ${C.ink}` }}>{fmtMoney(t.gastos)}</td>
                  <td style={{ ...td, fontWeight: 900, borderTop: `2px solid ${C.ink}`, color: t.resultado < 0 ? C.red : C.green }}>{fmtMoney(t.resultado)}</td>
                  <td style={{ ...td, borderTop: `2px solid ${C.ink}`, color: C.slate }} title="Es un saldo, no se suma">{resumen.ahorroSaldo > 0 ? fmtMoney(resumen.ahorroSaldo) : "—"}</td>
                  <td style={{ ...td, fontWeight: 900, borderTop: `2px solid ${C.ink}` }}>{fmtNum(t.unidadesServicio)}</td>
                  <td style={{ ...td, fontWeight: 900, borderTop: `2px solid ${C.ink}` }}>{fmtNum(t.unidadesMaquila)}</td>
                  <td style={{ ...td, borderTop: `2px solid ${C.ink}` }} />
                </tr>
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8, lineHeight: 1.5, maxWidth: 780 }}>
            {resumen.ahorroSaldo > 0 && "El ahorro de liquidaciones es un saldo (sube y baja), por eso no se suma: se muestra el del último mes cargado y no se resta del resultado. "}
            {hayVivo && hayHistorico && "Los meses «En vivo» solo tienen las ventas y gastos que se cargaron en ATLAS (insumos): no incluyen el costo de nómina, así que no son comparables con el histórico. "}
            {hayVivo && "Las unidades en vivo salen del tipo de servicio de cada venta: maquila contra los demás servicios."}
          </div>
        </>
      )}
      {cargaAbierta && puedeCargar && (
        <CargarHistorialMaquilaModal area={area} anioInicial={anio} historico={historico} currentUser={currentUser} onClose={() => setCargaAbierta(false)} />
      )}
    </div>
  );
}
// (2026-11-11, a pedido de Fredy) Detalle de cada recuadro de «Costo real total»: al tocarlo se ve con qué se armó esa cifra
// (las facturas de insumos, la suma nómina + insumos, las ventas por servicio, ventas − costo). Solo lectura: usa los mismos
// datos y totales que ya suman los recuadros, así que el detalle nunca difiere de la cifra.
function DetalleCostoRealModal({ tipo, onClose, onIr, etiquetaPeriodo, gastos, ventas, ventasPorServicio, totalGastos, totalVentas, costoNomina, costoTotal, balance, puedeVerNomina }) {
  const porFechaDesc = (a, b) => String(b.fecha || "").localeCompare(String(a.fecha || ""));
  const gastosOrd = useMemo(() => [...(gastos || [])].sort(porFechaDesc), [gastos]);
  const ventasOrd = useMemo(() => [...(ventas || [])].sort(porFechaDesc), [ventas]);
  const enlace = { background: "none", border: "none", padding: 0, marginTop: 4, color: C.blue, fontWeight: 700, fontSize: 11.5, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" };
  const Total = ({ txt, valor, color, bg }) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 12, padding: "12px 14px", borderRadius: 10, background: bg, color, fontWeight: 800, fontSize: 14 }}>
      <span>{txt}</span><span>{fmtMoney(valor)}</span>
    </div>
  );
  const Linea = ({ titulo, sub, valor, color, bg, enlaceTxt, enlaceId, resultado }) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "12px 14px", border: `${resultado ? 2 : 1}px solid ${resultado ? color : C.border}`, borderRadius: 10, background: bg || C.white, color: color || C.ink }}>
      <div>
        <div style={{ fontSize: 13.5 }}>{titulo}</div>
        {sub ? <div style={{ fontSize: 11.5, color: C.slate, fontWeight: 400, marginTop: 2 }}>{sub}</div> : null}
        {enlaceTxt ? <button type="button" style={enlace} onClick={() => onIr(enlaceId)}>{enlaceTxt}</button> : null}
      </div>
      <b style={{ fontSize: 15, whiteSpace: "nowrap" }}>{fmtMoney(valor)}</b>
    </div>
  );
  const Op = ({ t }) => <div style={{ textAlign: "center", fontWeight: 800, color: C.slate, fontSize: 16, lineHeight: 1 }}>{t}</div>;
  if (tipo === "insumos") {
    return (
      <Modal title={`🧵 Costo insumos · ${etiquetaPeriodo}`} onClose={onClose} width={760}>
        <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 14 }}>Las facturas de insumos cargadas en esta área dentro del período. La suma de esta lista es el recuadro.</div>
        <Tabla
          vacio="Sin gastos digitados en este período."
          columnas={[
            { key: "fecha", label: "Fecha", render: (g) => fmtFechaISO(g.fecha) },
            { key: "proveedor", label: "Proveedor" },
            { key: "numeroFactura", label: "N° Factura" },
            { key: "monto", label: "Monto", align: "right", render: (g) => fmtMoney(g.monto) },
            colOrigenCC,
          ]}
          filas={gastosOrd}
        />
        <Total txt={`Total · ${gastosOrd.length} factura(s)`} valor={totalGastos} color={C.amber} bg={C.amberBg} />
        <div style={{ fontSize: 11.5, color: C.slate, marginTop: 10 }}>Cada factura se edita o se borra desde la lista «Gastos — facturas de insumos» de esta misma pantalla.</div>
      </Modal>
    );
  }
  if (tipo === "ventas") {
    return (
      <Modal title={`🧾 Ventas · ${etiquetaPeriodo}`} onClose={onClose} width={860}>
        <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 14 }}>Las ventas registradas en esta área dentro del período, con el subtotal por tipo de servicio. La suma de esta lista es el recuadro.</div>
        {ventasPorServicio.length > 0 && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {ventasPorServicio.map((g) => (
              <div key={g.servicio} style={{ padding: "6px 10px", borderRadius: 8, border: `1px solid ${g.servicio === SIN_SERVICIO ? C.amber : C.border}`, background: g.servicio === SIN_SERVICIO ? C.amberBg : C.white, fontSize: 11.5 }}>
                <div style={{ fontWeight: 800, color: g.servicio === SIN_SERVICIO ? C.amber : C.ink }}>{g.etiqueta}</div>
                <div style={{ color: C.slate }}><strong style={{ color: C.ink }}>{fmtMoney(g.ventas)}</strong> · {g.lineas} venta(s) · {fmtNum(g.unidades)} und</div>
              </div>
            ))}
          </div>
        )}
        <Tabla
          vacio="Sin ventas digitadas en este período."
          columnas={[
            { key: "fecha", label: "Fecha", render: (v) => fmtFechaISO(v.fecha) },
            { key: "referencia", label: "Ref" },
            { key: "lote", label: "Lote" },
            { key: "cliente", label: "Cliente" },
            { key: "servicio", label: "Servicio", render: (v) => etiquetaServicio(servicioDeVenta(v)) },
            { key: "cantidad", label: "Cant.", align: "right", render: (v) => fmtNum(v.cantidad) },
            { key: "total", label: "Total", align: "right", render: (v) => <strong>{fmtMoney(v.total)}</strong> },
            colOrigenCC,
          ]}
          filas={ventasOrd}
        />
        <Total txt={`Total · ${ventasOrd.length} venta(s)`} valor={totalVentas} color={C.blue} bg={C.blueBg} />
      </Modal>
    );
  }
  if (tipo === "total") {
    const pctNomina = costoTotal > 0 ? Math.max(0, Math.min(100, (costoNomina / costoTotal) * 100)) : 0;
    return (
      <Modal title={`🏦 Costo total · ${etiquetaPeriodo}`} onClose={onClose} width={560}>
        <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 14 }}>Lo que costó operar el área en el período: la nómina más los insumos comprados.</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Linea titulo="Costo de nómina" sub="Lo que cuesta la gente del área en el período" valor={costoNomina} enlaceTxt={puedeVerNomina ? "🔍 ¿De dónde sale la nómina?" : ""} enlaceId="nomina" />
          <Op t="+" />
          <Linea titulo="Costo de insumos" sub={`${(gastos || []).length} factura(s) del período`} valor={totalGastos} enlaceTxt="Ver las facturas →" enlaceId="insumos" />
          <Op t="=" />
          <Linea titulo="Costo total" valor={costoTotal} color={C.violet} bg={C.violetBg} resultado />
        </div>
        {costoTotal > 0 && (
          <>
            <div style={{ display: "flex", height: 10, borderRadius: 6, overflow: "hidden", gap: 2, margin: "14px 0 4px" }}>
              <span style={{ width: `${pctNomina}%`, background: C.violet }} />
              <span style={{ width: `${100 - pctNomina}%`, background: C.amber }} />
            </div>
            <div style={{ fontSize: 11.5, color: C.slate }}>Nómina {pctNomina.toFixed(1).replace(".", ",")} % · Insumos {(100 - pctNomina).toFixed(1).replace(".", ",")} %</div>
          </>
        )}
      </Modal>
    );
  }
  const margenPct = totalVentas > 0 ? (balance / totalVentas) * 100 : null;
  const etiquetaResultado = balance > 0 ? "hubo ganancia" : balance < 0 ? "hubo pérdida" : "en equilibrio";
  return (
    <Modal title={`${balance >= 0 ? "✅" : "⚠️"} Ganancia real · ${etiquetaPeriodo}`} onClose={onClose} width={560}>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 14 }}>Lo que vendió el área menos lo que costó operarla en el período.</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <Linea titulo="Ventas" sub={`${(ventas || []).length} venta(s) del período`} valor={totalVentas} enlaceTxt="Ver las ventas →" enlaceId="ventas" />
        <Op t="−" />
        <Linea titulo="Costo total" sub={`nómina ${fmtMoney(costoNomina)} + insumos ${fmtMoney(totalGastos)}`} valor={costoTotal} enlaceTxt="Ver cómo se arma →" enlaceId="total" />
        <Op t="=" />
        <Linea titulo={<>Ganancia real <span style={{ display: "inline-block", marginLeft: 6, padding: "2px 9px", borderRadius: 99, fontSize: 11, fontWeight: 800, background: balance >= 0 ? "#cdeedd" : "#fadbd8" }}>{etiquetaResultado}</span></>} valor={balance} color={balance >= 0 ? C.green : C.red} bg={balance >= 0 ? C.greenBg : C.redBg} resultado />
      </div>
      {margenPct !== null && (
        <div style={{ fontSize: 11.5, color: C.slate, marginTop: 10 }}>
          Equivale al {margenPct.toFixed(1).replace(".", ",")} % de las ventas.
        </div>
      )}
    </Modal>
  );
}
// (2026-11-06, a pedido de Fredy) Con soloCostoReal esta misma vista se monta en Planta Yanko mostrando SOLO el bloque
// «Costo real total» (gastos, ventas, ganancia real, historial y cierre de mes) de un área fija, sin el detalle por
// trabajador. puedeEditarCostos=false la deja de solo lectura (sin cargar, borrar ni cerrar mes).
export function CentroCostoPlaneacionView({ trabajadores, produccion, areasNomina, movimientos, cargandoMovimientos, onActualizarMovimientos, reclamosCalidad, areaFija, currentUser, soloCostoReal = false, puedeEditarCostos = true }) {
  const hoy = today();
  // (2026-09-22, a pedido de Fredy) Admin -- gatea "Reabrir mes" en el
  // Historial de Facturas y Ventas más abajo (Cerrar mes lo puede hacer
  // cualquiera con acceso a Centro de Costo, igual que Cerrar Quincena en
  // Nómina).
  const isAdmin = currentUser?.isAdmin;
  const puedeEditar = puedeEditarCostos !== false;
  const quienCarga = currentUser?.name || currentUser?.username || "";
  // (2026-09-17, a pedido de Fredy) Botón "Actualizar" del modo $/Destajo
  // (default). Los datos de "produccion" ya llegan en vivo (onSnapshot),
  // así que aquí no hay nada que consultar -- el botón solo le confirma
  // a quien lo mira que la vista está al día, igual que "Correr auditoría
  // ahora" en el panel de abajo.
  const [actualizadoDestajo, setActualizadoDestajo] = useState(false);
  function actualizarVistaDestajo() {
    setActualizadoDestajo(true);
    setTimeout(() => setActualizadoDestajo(false), 1500);
  }
  const [periodo, setPeriodo] = useState("mes"); // "dia" | "mes" | "anio"
  const [fechaDia, setFechaDia] = useState(hoy);
  const [mesSel, setMesSel] = useState(new Date().getMonth() + 1);
  const [anioSel, setAnioSel] = useState(new Date().getFullYear());
  // (2026-09-02, corrección a pedido de Fredy) Cuarta opción de período,
  // "Rango de fechas" -- para que el líder pueda elegir cualquier
  // ventana de días (ej. del 1 al día de hoy) y ver ahí mismo qué lleva
  // cada trabajador exactamente en esos días, sin esperar a que
  // termine el mes completo ni quedar atado a Día/Mes/Año fijos.
  // Arranca en el primer día del mes actual hasta hoy.
  const [fechaRangoInicio, setFechaRangoInicio] = useState(`${hoy.slice(0, 7)}-01`);
  const [fechaRangoFin, setFechaRangoFin] = useState(hoy);
  const [areaSel, setAreaSel] = useState(areaFija || "");
  // (2026-09-22, a pedido de Fredy) Quinta opción de período, "Quincena" --
  // para áreas con trabajadores tipo "Destajo" (Maquila), que se liquidan
  // por quincena completa en Nómina -> Destajo (ver hayDestajoReal más abajo).
  const [quincenaSel, setQuincenaSel] = useState("1");
  // (2026-09-22, a pedido de Fredy) "Costo real total" de un área: Gastos
  // (facturas de insumos digitadas a mano -- hilos, agujas, etc.) y Ventas
  // (digitadas a mano también), sumados/comparados con el costo de nómina
  // de arriba -- ver el bloque "Costo real total" más abajo en el render.
  // Genérico por área (no solo Maquila), guardado directo con fsSave/
  // fsDelete igual que el resto de este archivo (sin pasar por props).
  const [gastosCentroCosto, setGastosCentroCosto] = useState([]);
  const [ventasCentroCosto, setVentasCentroCosto] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "centro_costo_gastos"), (snap) => setGastosCentroCosto(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "centro_costo_ventas"), (snap) => setVentasCentroCosto(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    return () => unsub();
  }, []);
  const [gastoModalAbierto, setGastoModalAbierto] = useState(false);
  const [avisoPanel, setAvisoPanel] = useState(""); // «Guardado: …» dentro del panel después de «Guardar y agregar otro»
  const [gastoForm, setGastoForm] = useState({ proveedor: "", numeroFactura: "", monto: "", fecha: hoy });
  const [ventaModalAbierto, setVentaModalAbierto] = useState(false);
  const [traerLotesAbierto, setTraerLotesAbierto] = useState(false);
  const [traerGastosAbierto, setTraerGastosAbierto] = useState(false);
  const [detalleNominaAbierto, setDetalleNominaAbierto] = useState(false);
  const [detalleCostoReal, setDetalleCostoReal] = useState(null); // null | "insumos" | "total" | "ventas" | "ganancia"
  const [ventaForm, setVentaForm] = useState({ referencia: "", lote: "", cantidad: "", precio: "", total: "", cliente: "", servicio: "", totalManual: false, fecha: hoy });
  // (2026-09-22, a pedido de Fredy) Liquidaciones YA CONFIRMADAS de Nómina
  // -> Destajo (misma colección que usa NominaDestajoView en
  // modulo-nomina.jsx) -- para sacar el costo/valor REAL de los
  // trabajadores tipo "Destajo" (Maquila) en vez de Registrar Producción /
  // sueldo cargado. Ver hayDestajoReal y el useMemo de "filas" más abajo.
  const [liquidacionesDestajoCrudo, setLiquidacionesDestajoCrudo] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_destajo_liquidaciones"), (snap) => setLiquidacionesDestajoCrudo(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    return () => unsub();
  }, []);
  // (2026-12-23, a pedido de Fredy) Los Destajo RETIRADOS que siguen viniendo se agregan y se pagan en «Por días» (por su producción, marcados `destajoRetirado`).
  // Se suman a las liquidaciones de Destajo para que Valor producido y Costo nómina causado no los pierdan. Si la misma persona tiene pago en las dos colecciones
  // en una quincena, manda la de Destajo (va primero en la lista).
  const [liquidacionesPorDiasCC, setLiquidacionesPorDiasCC] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_por_dias_liquidaciones"), (snap) => setLiquidacionesPorDiasCC(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => setLiquidacionesPorDiasCC([]));
    return () => unsub();
  }, []);
  const liquidacionesDestajo = useMemo(
    () => [...liquidacionesDestajoCrudo, ...liquidacionesPorDiasCC.filter((l) => l.destajoRetirado === true)],
    [liquidacionesDestajoCrudo, liquidacionesPorDiasCC]
  );
  // (2026-11-18, a pedido de Fredy) Nómina de quincenas anteriores subida desde el Excel («📤 Subir nómina de la quincena»): por persona y quincena trae
  // producido, ayuda («AUXILIO») y pagado reales. Una quincena sin liquidación en ATLAS pero con Excel usa estos datos en vez de estimar.
  const [nominaQuincenaCC, setNominaQuincenaCC] = useState([]);
  const [subirNominaCC, setSubirNominaCC] = useState(false);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, COLECCION_NOMINA_QUINCENA), (snap) => setNominaQuincenaCC(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => setNominaQuincenaCC([]));
    return () => unsub();
  }, []);
  // Fichas que Fredy eligió a mano para cada nombre del Excel (se recuerdan entre cargas): si hay una decisión para ese nombre, manda sobre el cruce guardado.
  const [aliasNominaCC, setAliasNominaCC] = useState({});
  useEffect(() => {
    const unsub = onSnapshot(doc(db, COLECCION_NOMINA_CONFIG, "alias"), (snap) => setAliasNominaCC(snap.exists() ? snap.data().mapa || {} : {}), () => setAliasNominaCC({}));
    return () => unsub();
  }, []);
  const nominaQuincenaMapCC = useMemo(() => {
    const m = new Map();
    (nominaQuincenaCC || []).forEach((d) => {
      const decidida = d.nombreNorm ? aliasNominaCC[d.nombreNorm] : undefined;
      const idFicha = decidida !== undefined ? (decidida === NINGUNA_NOMINA ? "" : decidida) : d.trabajadorId;
      if (idFicha && d.periodoId) m.set(`${idFicha}__${d.periodoId}`, d);
    });
    return m;
  }, [nominaQuincenaCC, aliasNominaCC]);
  // (2026-09-22, a pedido de Fredy) Datos crudos para calcular "lo
  // causado" (ver causadoDestajoEnPeriodoCC arriba) de las quincenas de
  // Destajo que todavia no se confirman en Nomina -> Destajo. Mismas
  // colecciones que ya lee NominaDestajoView, leidas aca de nuevo (en vez
  // de pasarlas por props) porque Centro de Costo vive en un modulo
  // distinto (Planeacion) y no comparte el estado de ModuloNomina.
  const [causacionManualCC, setCausacionManualCC] = useState([]);
  const [horasCC, setHorasCC] = useState([]);
  const [horasExtrasCC, setHorasExtrasCC] = useState([]);
  const [bonificacionesCC, setBonificacionesCC] = useState([]);
  const [ajustesDestajoCC, setAjustesDestajoCC] = useState([]);
  const [lotesConCobrosCrudoCC, setLotesConCobrosCrudoCC] = useState([]);
  const [cobrosManualesCC, setCobrosManualesCC] = useState([]);
  // (2026-11-18) Ausencias de Nómina: quien está de vacaciones baja la meta del día (modo apoyo / unidades).
  const [ausenciasVacCC, setAusenciasVacCC] = useState([]);
  useEffect(() => {
    const unsubs = [
      onSnapshot(collection(db, "nomina_ausencias"), (snap) => setAusenciasVacCC(snap.docs.map((d) => { const x = d.data(); return { trabajadorId: x.trabajadorId, motivo: x.motivo, fechaInicio: x.fechaInicio, fechaFin: x.fechaFin }; })), () => {}),
      onSnapshot(collection(db, "nomina_causacion_manual"), (snap) => setCausacionManualCC(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "nomina_horas"), (snap) => setHorasCC(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "nomina_horas_extras"), (snap) => setHorasExtrasCC(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "nomina_bonificaciones"), (snap) => setBonificacionesCC(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "nomina_ajustes_destajo"), (snap) => setAjustesDestajoCC(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "dado_por_cumplido_lotes"), (snap) => setLotesConCobrosCrudoCC(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
      onSnapshot(collection(db, "nomina_cobros_manuales"), (snap) => setCobrosManualesCC(snap.docs.map((d) => ({ ...d.data(), id: d.id })))),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);
  const lotesConCobrosTotalCC = useMemo(() => {
    const manualesComoLotes = (cobrosManualesCC || []).map((c) => ({
      id: `manual__${c.id}`,
      cobrosBodega: [{ trabajadorId: c.trabajadorId, tipo: c.tipo, valor: c.valor, cantidad: 1, fecha: c.fecha, cobrado: c.cobrado === true }],
    }));
    return [...(lotesConCobrosCrudoCC || []), ...manualesComoLotes];
  }, [lotesConCobrosCrudoCC, cobrosManualesCC]);
  // (2026-09-22, a pedido de Fredy) "Cierre de mes" de Centro de Costo --
  // congela SOLO Gastos/Ventas/Balance de un mes ya revisado (NO el costo
  // de nómina, que sigue viniendo en vivo de Nómina -> Destajo/Trabajadores
  // para cualquier período elegido arriba). Mientras un mes está cerrado no
  // se pueden agregar/borrar gastos ni ventas con fecha dentro de ese mes --
  // solo un admin puede reabrirlo. Genérico por área, doc id "{area}__{YYYY-MM}".
  const [cierresMes, setCierresMes] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "centro_costo_cierres_mes"), (snap) => setCierresMes(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    return () => unsub();
  }, []);
  function cierreDe(fechaISO) {
    if (!fechaISO || !areaSel) return null;
    return (cierresMes || []).find((c) => c.id === `${areaSel}__${fechaISO.slice(0, 7)}`) || null;
  }
  async function cerrarMes(claveYYYYMM, totales) {
    if (!puedeEditar) return;
    const [anio, mes] = claveYYYYMM.split("-").map(Number);
    const id = `${areaSel}__${claveYYYYMM}`;
    await fsSave("centro_costo_cierres_mes", id, {
      id,
      area: areaSel,
      anio,
      mes,
      totalGastos: totales.totalGastos,
      totalVentas: totales.totalVentas,
      balance: totales.balance,
      cerradoEn: new Date().toISOString(),
      cerradoPor: currentUser?.nombre || currentUser?.email || "—",
    });
  }
  async function reabrirMes(id) {
    await fsDelete("centro_costo_cierres_mes", id);
  }
  // (2026-09-22, a pedido de Fredy) Adjuntar foto/PDF de la factura a un
  // gasto o venta -- mismo patrón de Storage que ImageListUploader en
  // App.js, pero con uploadBytes (no uploadString) porque acá el archivo
  // puede ser un PDF, no solo una foto comprimida a data_url.
  const [subiendoArchivo, setSubiendoArchivo] = useState(false);
  const [gastoArchivoFile, setGastoArchivoFile] = useState(null);
  const [ventaArchivoFile, setVentaArchivoFile] = useState(null);
  async function subirArchivoFactura(file) {
    if (!file) return "";
    const ext = (file.name.split(".").pop() || "bin").toLowerCase();
    const ref = storageRef(storage, `centro_costo_facturas/${uid()}.${ext}`);
    await uploadBytes(ref, file);
    return await getDownloadURL(ref);
  }
  // (2026-09-22, a pedido de Fredy) "Historial de Facturas y Ventas" por
  // mes -- un solo mes abierto a la vez (acordeón).
  const [mesHistorialAbierto, setMesHistorialAbierto] = useState(null);
  // (2026-09-22, a pedido de Fredy) Ranking de a qué trabajadores se les ha
  // dado más "Ayuda salario mínimo garantizado" en el año -- incluye
  // trabajadores que ya quedaron inactivos, porque usa directamente las
  // liquidaciones de Nómina -> Destajo (no se borran al desactivar a
  // alguien), no trabajadoresArea (que sí filtra activos). Ver rankingAyudas
  // más abajo.
  const [anioRanking, setAnioRanking] = useState(new Date().getFullYear());
  // (2026-09-22, a pedido de Fredy) Carga de gastos por Excel -- mismo
  // patrón de import dinámico de xlsx que el resto de este archivo, pero
  // leyendo un archivo en vez de generarlo.
  const excelGastosInputRef = useRef(null);
  const [cargandoExcelGastos, setCargandoExcelGastos] = useState(false);
  const [resultadoExcelGastos, setResultadoExcelGastos] = useState(null);
  function enPeriodo(fechaISO) {
    if (!fechaISO) return false;
    if (periodo === "dia") return fechaISO === fechaDia;
    if (periodo === "quincena") {
      const mm = String(mesSel).padStart(2, "0");
      if (fechaISO.slice(0, 7) !== `${anioSel}-${mm}`) return false;
      const dia = Number(fechaISO.slice(8, 10));
      return quincenaSel === "1" ? dia <= 15 : dia >= 16;
    }
    if (periodo === "mes") return fechaISO.slice(0, 7) === `${anioSel}-${String(mesSel).padStart(2, "0")}`;
    if (periodo === "anio") return fechaISO.slice(0, 4) === String(anioSel);
    if (periodo === "rango") return fechaISO >= fechaRangoInicio && fechaISO <= fechaRangoFin;
    return false;
  }
  // Cuenta días hábiles (lunes a viernes) reales dentro de un rango de
  // fechas -- usado por metaPeriodo/presupuestoPeriodo para "Rango".
  function diasHabilesEnRango(fechaInicioISO, fechaFinISO) {
    const ini = new Date(`${fechaInicioISO}T00:00:00`);
    const fin = new Date(`${fechaFinISO}T00:00:00`);
    if (isNaN(ini) || isNaN(fin) || fin < ini) return 0;
    let dias = 0;
    const d = new Date(ini);
    while (d <= fin) {
      if (esDiaDeTrabajoISO(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)) dias++;
      d.setDate(d.getDate() + 1);
    }
    return dias;
  }
  function costoPeriodo(sueldoMensual) {
    if (periodo === "dia") {
      const [y, m] = fechaDia.split("-").map(Number);
      return sueldoMensual / (diasHabiles(m, y) || DIAS_LABORALES_MES);
    }
    if (periodo === "anio") return sueldoMensual * 12;
    if (periodo === "rango") {
      // Día por día dentro del rango, cada uno con el divisor de días
      // hábiles de SU propio mes -- así un rango que cruza de un mes a
      // otro queda correcto aunque los dos meses no tengan la misma
      // cantidad de días hábiles.
      const ini = new Date(`${fechaRangoInicio}T00:00:00`);
      const fin = new Date(`${fechaRangoFin}T00:00:00`);
      if (isNaN(ini) || isNaN(fin) || fin < ini) return 0;
      let costo = 0;
      const d = new Date(ini);
      while (d <= fin) {
        const dow = d.getDay();
        if (dow !== 0 && dow !== 6) {
          const divisor = diasHabiles(d.getMonth() + 1, d.getFullYear()) || DIAS_LABORALES_MES;
          costo += sueldoMensual / divisor;
        }
        d.setDate(d.getDate() + 1);
      }
      return costo;
    }
    return sueldoMensual;
  }
  // Meta de unidades del periodo elegido, a partir de la meta DIARIA que se
  // configura en el área (Nómina → Administrativo → Área Interna) — misma
  // estimación que costoPeriodo (no hay histórico día a día de movimientos).
  function metaPeriodo(metaDiaria) {
    if (!metaDiaria) return 0;
    if (periodo === "dia") return metaDiaria;
    if (periodo === "anio") return metaDiaria * DIAS_LABORALES_MES * 12;
    if (periodo === "rango") return metaDiaria * diasHabilesEnRango(fechaRangoInicio, fechaRangoFin);
    return metaDiaria * (diasHabiles(mesSel, anioSel) || DIAS_LABORALES_MES);
  }
  // (2026-09-02, a pedido de Fredy) Presupuesto de nómina del área -- a
  // diferencia de la meta de unidades (que usa los días hábiles reales del
  // mes), el presupuesto se reparte siempre entre 20 días fijos: el
  // presupuesto mensual completo ÷ 20 da el presupuesto del día, y × 12 da
  // el del año. Se compara contra el costo de nómina real (el mismo que ya
  // se muestra en el KPI "Costo nómina") para avisar si el área se pasó
  // del presupuesto -- aplica a cualquier área, no solo a las que miden
  // por unidades (modoApoyo).
  function presupuestoPeriodo(presupuestoMensual) {
    if (!presupuestoMensual) return 0;
    if (periodo === "dia") return presupuestoMensual / DIAS_LABORALES_MES;
    if (periodo === "anio") return presupuestoMensual * 12;
    if (periodo === "rango") return (presupuestoMensual / DIAS_LABORALES_MES) * diasHabilesEnRango(fechaRangoInicio, fechaRangoFin);
    return presupuestoMensual;
  }
  const areaSeleccionada = useMemo(() => (areasNomina || []).find((a) => a.nombre === areaSel), [areasNomina, areaSel]);
  // Pedido explícito de Fredy (2026-09-01): áreas como CONTROL DE CALIDAD no
  // tienen procesos de Busint que medir (no cortan ni cosen), así que ni el
  // modo $ ni el modo unidades de arriba le sirven. Si el área tiene marcada
  // "mide reclamos de Control de Calidad" (Nómina -> Área Interna), se
  // agrega un panel aparte a la izquierda con sus reclamos/devoluciones del
  // mismo período elegido — no reemplaza lo de arriba, se suma (Fredy pidió
  // "que se vea como está" + el panel nuevo al lado).
  const mideReclamos = !!areaSeleccionada?.mideReclamosCalidad;
  const reclamosPeriodo = useMemo(() => {
    if (!mideReclamos) return [];
    return (reclamosCalidad || []).filter((r) => enPeriodo(r.fecha));
  }, [mideReclamos, reclamosCalidad, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]);
  const reclamosAbiertosPeriodo = reclamosPeriodo.filter((r) => r.estado !== "RESUELTO");
  const reclamosResueltosPeriodo = reclamosPeriodo.filter((r) => r.estado === "RESUELTO");
  const unidadesAfectadasPeriodo = reclamosAbiertosPeriodo.reduce((s, r) => s + (Number(r.cantidad) || 0), 0);
  // Pedido explícito de Fredy (2026-08-31): las áreas de sueldo fijo sin
  // Registrar Producción (ej. ZONA CALOR, CONTROL DE CALIDAD) no tienen $
  // producido que comparar contra su nómina — ahí "le da el día" no se
  // puede medir en plata. Si el área tiene procesos marcados en su
  // configuración (Nómina → Administrativo → Área Interna), este modo mide
  // unidades REALES movidas en esos procesos (entrada/salida en Busint, el
  // mismo dato que ya usa Estadísticas → "Actualizar cumplimiento") contra
  // la meta diaria configurada. Sin área elegida ("Todas las áreas") o sin
  // procesos marcados, se sigue viendo en modo $ (igual que Centro de Costo
  // — Corte: valor producido vs. costo de nómina).
  const procesosApoyo = areaSeleccionada?.procesosCentroCosto || [];
  // (2026-09-02, a pedido de Fredy) Modo de medición explícito (ver el
  // selector nuevo en AreaNominaModal, modulo-nomina.jsx): "destajo",
  // "despachado" o "busint_unidades". Si el área no tiene nada elegido
  // ("" o sin configurar todavía), se mantiene el comportamiento
  // automático de antes -- con procesos marcados = Busint, sin marcar =
  // Destajo -- así ninguna área que Fredy no haya reclasificado cambia
  // de comportamiento por este cambio.
  const modoMedicion =
    areaSel === "__lideres_base_admin__"
      ? "base_dado_por_cumplido"
      : !areaSel
      ? "destajo"
      : areaSeleccionada?.modoMedicion
      ? areaSeleccionada.modoMedicion
      : procesosApoyo.length > 0
      ? "busint_unidades"
      : "destajo";
  const fechaReferenciaPeriodo = useMemo(() => {
    if (periodo === "dia") return fechaDia;
    if (periodo === "rango") return fechaRangoFin;
    if (periodo === "anio") return `${anioSel}-12-31`;
    const ultimoDia = new Date(anioSel, mesSel, 0).getDate();
    return `${anioSel}-${String(mesSel).padStart(2, "0")}-${String(ultimoDia).padStart(2, "0")}`;
  }, [periodo, fechaDia, anioSel, mesSel, fechaRangoFin]);
  // (2026-12-22, a pedido de Fredy) Rango de fechas del período elegido, para decidir qué Destajo retirados se muestran (ver retiradoDestajoConDatosCC).
  const rangoPeriodoSelCC = useMemo(() => {
    const mm = String(mesSel).padStart(2, "0");
    if (periodo === "dia") return { inicio: fechaDia, fin: fechaDia };
    if (periodo === "rango") return { inicio: fechaRangoInicio, fin: fechaRangoFin };
    if (periodo === "anio") return { inicio: `${anioSel}-01-01`, fin: `${anioSel}-12-31` };
    if (periodo === "quincena") return rangoQuincenaCC(String(anioSel), mm, String(quincenaSel));
    return { inicio: `${anioSel}-${mm}-01`, fin: fechaReferenciaPeriodo };
  }, [periodo, fechaDia, fechaRangoInicio, fechaRangoFin, anioSel, mesSel, quincenaSel, fechaReferenciaPeriodo]);
  const trabajadoresArea = useMemo(() => {
    const { inicio: iniSel, fin: finSel } = rangoPeriodoSelCC;
    const activos = (trabajadores || []).filter((t) => t.activo !== false || retiradoDestajoConDatosCC(t, iniSel, finSel, liquidacionesDestajo, produccion, causacionManualCC, nominaQuincenaMapCC));
    if (areaSel === "__lideres_base_admin__") return activos.filter((t) => t.medirComoBaseAdministrativa);
    const sinLideresBaseAdmin = activos.filter((t) => !t.medirComoBaseAdministrativa);
    return areaSel ? sinLideresBaseAdmin.filter((t) => areaEnFecha(t, fechaReferenciaPeriodo) === areaSel) : sinLideresBaseAdmin;
  }, [trabajadores, areaSel, fechaReferenciaPeriodo, rangoPeriodoSelCC, liquidacionesDestajo, produccion, causacionManualCC, nominaQuincenaMapCC]);
  // (2026-09-22, a pedido de Fredy) Cuando el área tiene trabajadores tipo
  // "Destajo" (Maquila), Centro de Costo pasa a datos REALES desde Nómina
  // -> Destajo -- ver el useMemo de "filas" más abajo. Como esa nómina se
  // liquida por quincena completa (no hay dato diario ya calculado), el
  // selector de período se limita a Quincena/Mes/Año (Día y Rango se
  // ocultan más abajo cuando esto es true).
  const hayDestajoReal = useMemo(() => trabajadoresArea.some((t) => t.tipoNomina === "Destajo"), [trabajadoresArea]);
  useEffect(() => {
    if (hayDestajoReal && (periodo === "dia" || periodo === "rango")) setPeriodo("mes");
  }, [hayDestajoReal, periodo]);
  // Lista de periodoId de quincena ("YYYY-MM-QN") que caen dentro del
  // período elegido -- Mes suma sus 2 quincenas, Año las 24 del año,
  // Quincena es una sola. Día/Rango quedan sin periodoIds (sin dato real
  // exacto para esos).
  const periodosDestajoTodos = useMemo(() => {
    const ids = [];
    const pushMes = (anio, mes) => {
      const mm = String(mes).padStart(2, "0");
      ids.push(`${anio}-${mm}-Q1`, `${anio}-${mm}-Q2`);
    };
    if (periodo === "mes") pushMes(anioSel, mesSel);
    else if (periodo === "anio") { for (let m = 1; m <= 12; m++) pushMes(anioSel, m); }
    else if (periodo === "quincena") ids.push(`${anioSel}-${String(mesSel).padStart(2, "0")}-Q${quincenaSel}`);
    return ids;
  }, [periodo, anioSel, mesSel, quincenaSel]);
  // (2026-11-18, a pedido de Fredy) Quincenas REALES = con liquidación guardada en Nómina o con el Excel de nómina subido (producido, ayuda y
  // pagado de verdad). Las que solo tienen producción suelta o una causación manual son ESTIMADAS: con ellas «Año» inflaba la ayuda (lo que
  // faltaba para el garantizado se contaba como ayuda pagada). Si el período tiene alguna quincena real, solo cuentan esas y las estimadas se
  // avisan aparte; si no tiene ninguna, se deja el cálculo estimado de antes (ej. la quincena en curso) y se marca como estimado.
  const pidsRealesCC = useMemo(() => {
    const s = new Set();
    (liquidacionesDestajo || []).forEach((l) => { if (esPidCC(l.periodoId)) s.add(l.periodoId); });
    (nominaQuincenaCC || []).forEach((d) => { if (esPidCC(d.periodoId)) s.add(d.periodoId); });
    return s;
  }, [liquidacionesDestajo, nominaQuincenaCC]);
  const pidsEstimadosCC = useMemo(() => {
    const s = new Set();
    const idsDestajo = new Set((trabajadores || []).filter((t) => t.tipoNomina === "Destajo").map((t) => t.id));
    (produccion || []).forEach((p) => {
      if (!idsDestajo.has(p.trabajadorId) || !(Number(p.total) > 0)) return;
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(p.fecha || ""));
      if (m) s.add(`${m[1]}-${m[2]}-Q${Number(m[3]) <= 15 ? 1 : 2}`);
    });
    (causacionManualCC || []).forEach((c) => { const pid = String(c.id || "").split("__")[1]; if (esPidCC(pid)) s.add(pid); });
    return s;
  }, [produccion, trabajadores, causacionManualCC]);
  const pidsRealesEnPeriodoCC = useMemo(() => periodosDestajoTodos.filter((p) => pidsRealesCC.has(p)), [periodosDestajoTodos, pidsRealesCC]);
  const pidsEstimadosEnPeriodoCC = useMemo(() => periodosDestajoTodos.filter((p) => !pidsRealesCC.has(p) && pidsEstimadosCC.has(p)), [periodosDestajoTodos, pidsRealesCC, pidsEstimadosCC]);
  const soloEstimadoCC = pidsRealesEnPeriodoCC.length === 0 && pidsEstimadosEnPeriodoCC.length > 0;
  const periodosDestajoSeleccionados = useMemo(() => {
    if (pidsRealesEnPeriodoCC.length) return pidsRealesEnPeriodoCC;
    if (pidsEstimadosEnPeriodoCC.length) return periodosDestajoTodos.filter((p) => pidsEstimadosCC.has(p));
    return periodosDestajoTodos;
  }, [pidsRealesEnPeriodoCC, pidsEstimadosEnPeriodoCC, periodosDestajoTodos, pidsEstimadosCC]);
  const quincenasSinDatosCC = periodosDestajoTodos.length - periodosDestajoSeleccionados.length;
  const primerPidConDatosCC = useMemo(() => [...pidsRealesCC].sort()[0] || null, [pidsRealesCC]);
  // (2026-09-22, a pedido de Fredy) Ranking anual de "Ayuda salario mínimo
  // garantizado" por trabajador -- usa el área ACTUAL de la ficha del
  // trabajador (la liquidación no guarda el área en que estaba en ese
  // momento), e incluye inactivos porque busca por trabajadorId sobre TODA
  // la lista de trabajadores recibida (no sobre trabajadoresArea, que ya
  // filtra activos).
  const trabajadoresPorId = useMemo(() => {
    const m = new Map();
    (trabajadores || []).forEach((t) => m.set(t.id, t));
    return m;
  }, [trabajadores]);
  // (2026-11-30) «área__periodo» con al menos un registro real (liquidación de Nómina o fila del Excel de nómina con ficha, o con el área del Excel si no tiene ficha).
  const areasRealesPidCC = useMemo(() => {
    const set = new Set();
    (liquidacionesDestajo || []).forEach((l) => {
      const t = trabajadoresPorId.get(l.trabajadorId);
      if (t && esPidCC(l.periodoId)) set.add(`${t.area || "Sin asignar"}__${l.periodoId}`);
    });
    (nominaQuincenaCC || []).forEach((d) => {
      if (!esPidCC(d.periodoId)) return;
      const decidida = d.nombreNorm ? aliasNominaCC[d.nombreNorm] : undefined;
      const idFicha = decidida !== undefined ? (decidida === NINGUNA_NOMINA ? "" : decidida) : d.trabajadorId;
      const t = idFicha ? trabajadoresPorId.get(idFicha) : null;
      const area = t ? t.area || "Sin asignar" : d.area;
      if (area) set.add(`${area}__${d.periodoId}`);
    });
    return set;
  }, [liquidacionesDestajo, nominaQuincenaCC, aliasNominaCC, trabajadoresPorId]);
  const rankingAyudas = useMemo(() => {
    if (!areaSel || areaSel === "__lideres_base_admin__") return [];
    const m = new Map();
    (liquidacionesDestajo || []).forEach((l) => {
      if (!l.periodoId || !l.periodoId.startsWith(`${anioRanking}-`)) return;
      const ayuda = Number(l.ayudaSalarioMinimo) || 0;
      if (ayuda <= 0) return;
      const t = trabajadoresPorId.get(l.trabajadorId);
      if (!t || (t.area || "Sin asignar") !== areaSel) return;
      if (!m.has(l.trabajadorId)) m.set(l.trabajadorId, { trabajadorId: l.trabajadorId, nombre: l.nombre || t.nombre, activo: t.activo !== false, totalAyuda: 0, quincenas: 0 });
      const acc = m.get(l.trabajadorId);
      acc.totalAyuda += ayuda;
      acc.quincenas += 1;
    });
    return [...m.values()].sort((a, b) => b.totalAyuda - a.totalAyuda);
  }, [liquidacionesDestajo, trabajadoresPorId, areaSel, anioRanking]);
  const produccionPeriodo = useMemo(
    () => (produccion || []).filter((p) => enPeriodo(p.fecha)),
    [produccion, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]
  );
  // (2026-09-03, a pedido de Fredy) "Unidades en Terminadas" -- unidades
  // realmente terminadas (proceso TERMINACION), a diferencia de "Unidades
  // producidas" que suma cada paso de proceso por separado. Alcance TODA
  // LA EMPRESA en el período elegido, sin importar el área seleccionada
  // arriba -- así se ve cuánto se terminó de verdad aunque estés mirando
  // el Centro de Costo de un área que no hace terminación.
  const unidadesTerminadasPeriodo = useMemo(
    () =>
      produccionPeriodo
        .filter((p) => String(p.proceso || "").trim().toUpperCase() === "TERMINACION")
        .reduce((s, p) => s + (Number(p.cantidad) || 0), 0),
    [produccionPeriodo]
  );
  const porTrabajador = useMemo(() => {
    const m = new Map();
    produccionPeriodo.forEach((p) => {
      if (!p.trabajadorId) return;
      if (!m.has(p.trabajadorId)) m.set(p.trabajadorId, { unidades: 0, valor: 0 });
      const acc = m.get(p.trabajadorId);
      acc.unidades += Number(p.cantidad) || 0;
      acc.valor += Number(p.total) || 0;
    });
    return m;
  }, [produccionPeriodo]);
  // (2026-09-03, a pedido de Fredy) El monto de nómina usado en Centro de
  // Costo es sueldo + auxilio de transporte (no solo el sueldo) -- aplica
  // aquí (costo por trabajador en modo Destajo) y también en
  // costoAreaApoyo más abajo (modo Despachado/Busint). Un trabajador sin
  // sueldo cargado sigue sin contar (sinSueldo), aunque tenga auxilio de
  // transporte cargado.
  const filas = useMemo(() => {
    return trabajadoresArea
      .map((t) => {
        const datos = porTrabajador.get(t.id);
        // (2026-09-22, a pedido de Fredy) Para trabajadores tipo "Destajo"
        // (pensado para Maquila) el valor y el costo NO salen de Registrar
        // Producción ni del sueldo cargado en la ficha -- para cada quincena
        // dentro del período elegido (periodosDestajoSeleccionados): si ya
        // hay una liquidación CONFIRMADA en Nómina -> Destajo para esa
        // quincena, se usa ese número real (incluye Causación Manual +
        // provisiones); si todavía no se confirma, se calcula "lo causado"
        // en vivo con causadoDestajoEnPeriodoCC (misma fórmula, pero es un
        // ESTIMADO que se sigue moviendo hasta que se confirme). Se avisa
        // aparte cuál caso es (ver "huboCausado" y el render de abajo).
        const esDestajoReal = t.tipoNomina === "Destajo";
        let valorRealDestajo = 0;
        let costoRealDestajo = 0;
        let sueldoEsperadoDestajo = 0;
        let horasTrabajadasCantidad = 0;
        let horasTrabajadasValor = 0;
        let liquidacionesEnPeriodo = 0;
        let huboCausado = false;
        if (esDestajoReal) {
          periodosDestajoSeleccionados.filter((pid) => quincenaCuentaDePersonaCC(soloEstimadoCC, liquidacionesDestajo, nominaQuincenaMapCC, t.id, pid, t.area || "Sin asignar", areasRealesPidCC)).forEach((pid) => {
            const [anioPid, mesPid, qLabelPid] = pid.split("-");
            const { inicio: iniPid, fin: finPid } = rangoQuincenaCC(anioPid, mesPid, qLabelPid.replace("Q", ""));
            horasTrabajadasCantidad += sumaCantidadHorasCC(horasCC, t.id, iniPid, finPid);
            horasTrabajadasValor += sumaHorasExtraTrabajadorCC(horasCC, t.id, iniPid, finPid);
            // "Sueldo esperado" siempre se calcula igual (ficha actual,
            // prorrateado por dias habiles) -- independiente de si esta
            // quincena puntual ya se confirmo en Nomina -> Destajo o no.
            // (2026-12-22) Un retirado no «debería llevar devengado» sueldo de quincenas posteriores a su retiro.
            if (!(t.activo === false && t.fechaRetiro && iniPid > t.fechaRetiro)) sueldoEsperadoDestajo += sueldoEsperadoPeriodoCC(t, iniPid, finPid, hoy);
            const liq = (liquidacionesDestajo || []).find((l) => l.trabajadorId === t.id && l.periodoId === pid);
            if (liq) {
              liquidacionesEnPeriodo++;
              valorRealDestajo += liq.pagoPorDia ? (Number(liq.pagoDias) || 0) : (Number(liq.produccionReal) || 0);
              costoRealDestajo += (Number(liq.netoAPagar) || 0) + (Number(liq.cesantiasPeriodo) || 0) + (Number(liq.primaPeriodo) || 0) + (Number(liq.vacacionesPeriodo) || 0);
            } else if (nominaQuincenaMapCC.get(`${t.id}__${pid}`)) {
              // Quincena subida desde el Excel de nómina: producido y pagado reales (sin estimar).
              const hx = nominaQuincenaMapCC.get(`${t.id}__${pid}`);
              liquidacionesEnPeriodo++;
              valorRealDestajo += Number(hx.producido) || 0;
              costoRealDestajo += Number(hx.pagado) || 0;
            } else {
              const causado = causadoDestajoEnPeriodoCC(t, pid, hoy, produccion, causacionManualCC, horasCC, horasExtrasCC, bonificacionesCC, ajustesDestajoCC, lotesConCobrosTotalCC, liquidacionesDestajo);
              valorRealDestajo += causado.valorProducido;
              costoRealDestajo += causado.costo;
              huboCausado = true;
            }
          });
        }
        return {
          id: t.id,
          nombre: t.nombre,
          retirado: t.activo === false,
          area: t.area || "Sin asignar",
          unidades: datos?.unidades || 0,
          valorProducido: esDestajoReal ? valorRealDestajo : (datos?.valor || 0),
          costo: esDestajoReal ? costoRealDestajo : costoPeriodo((Number(t.sueldo) || 0) + (Number(t.auxilioTransporte) || 0)),
          // (2026-10-01, a pedido de Fredy) "Sueldo esperado (hasta hoy)" --
          // solo tiene sentido para el flujo de Destajo (que ya prorratea por
          // dias habiles); los demas tipos de nomina no pasan por aca.
          sueldoEsperado: esDestajoReal ? sueldoEsperadoDestajo : null,
          // (2026-10-01, a pedido de Fredy) "Horas trabajadas" -- cantidad de
          // horas sueltas registradas (Registrar Horas, NO Horas Extra),
          // sumadas directo de su propia coleccion (no depende de si la
          // quincena de Destajo ya se confirmo o no).
          horasTrabajadas: esDestajoReal ? horasTrabajadasCantidad : null,
          // (2026-10-01, a pedido de Fredy) Valor en pesos de esas horas
          // trabajadas -- SOLO se usa para sumarlo al "Valor producido" que
          // se ve en esta tabla (ver columnas mas abajo); los KPI de arriba
          // (Valor producido, Balance, etc.) siguen usando "valorProducido"
          // tal cual, sin las horas, a pedido explicito de Fredy.
          horasTrabajadasValor: esDestajoReal ? horasTrabajadasValor : null,
          sinSueldo: esDestajoReal ? false : !t.sueldo,
          esDestajoReal,
          liquidacionesEnPeriodo,
          huboCausado,
          // (2026-11-17) «Pagarle siempre el salario mínimo»: lo que Nómina le completa es sueldo fijo, no ayuda por producir poco.
          sueldoFijo: !!t.salarioMinimoGarantizado,
        };
      })
      .sort((a, b) => b.valorProducido - a.valorProducido);
  }, [trabajadoresArea, porTrabajador, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin, liquidacionesDestajo, nominaQuincenaMapCC, periodosDestajoSeleccionados, soloEstimadoCC, areasRealesPidCC, produccion, causacionManualCC, horasCC, horasExtrasCC, bonificacionesCC, ajustesDestajoCC, lotesConCobrosTotalCC, hoy]);
  // (2026-10-02, a pedido de Fredy) "Ayuda por quincena" y "Costo
  // indirecto por quincena" -- a diferencia de "filas" de arriba (que
  // suma las quincenas del período elegido en una sola cifra neta por
  // trabajador), acá se calcula cada quincena POR SEPARADO: si en la
  // Quincena 1 a alguien le faltó para su Sueldo esperado se le dio
  // ayuda, y eso no debe desaparecer solo porque en la Quincena 2
  // produjo de más y el "Mes" neto da parejo. Igual para Costo
  // indirecto (valor de Horas trabajadas): se guarda detalle por
  // quincena, sin netear, para ver cuándo se causó.
  const detalleQuincenasDestajoCC = useMemo(() => {
    const porQuincena = new Map();
    trabajadoresArea.forEach((t) => {
      if (t.tipoNomina !== "Destajo") return;
      periodosDestajoSeleccionados.filter((pid) => quincenaCuentaDePersonaCC(soloEstimadoCC, liquidacionesDestajo, nominaQuincenaMapCC, t.id, pid, t.area || "Sin asignar", areasRealesPidCC)).forEach((pid) => {
        const [anioPid, mesPid, qLabelPid] = pid.split("-");
        const { inicio: iniPid, fin: finPid } = rangoQuincenaCC(anioPid, mesPid, qLabelPid.replace("Q", ""));
        const sueldoEsperadoQ = sueldoEsperadoPeriodoCC(t, iniPid, finPid, hoy);
        const horasCantidadQ = sumaCantidadHorasCC(horasCC, t.id, iniPid, finPid);
        const horasValorQ = sumaHorasExtraTrabajadorCC(horasCC, t.id, iniPid, finPid);
        const liq = (liquidacionesDestajo || []).find((l) => l.trabajadorId === t.id && l.periodoId === pid);
        const histQ = liq ? null : nominaQuincenaMapCC.get(`${t.id}__${pid}`);
        const valorProducidoQ = liq
          ? (liq.pagoPorDia ? (Number(liq.pagoDias) || 0) : (Number(liq.produccionReal) || 0))
          : histQ ? (Number(histQ.producido) || 0)
          : causadoDestajoEnPeriodoCC(t, pid, hoy, produccion, causacionManualCC, horasCC, horasExtrasCC, bonificacionesCC, ajustesDestajoCC, lotesConCobrosTotalCC, liquidacionesDestajo).valorProducido;
        const valorTotalQ = valorProducidoQ + horasValorQ;
        const diferenciaQ = valorTotalQ - sueldoEsperadoQ;
        if (!porQuincena.has(pid)) porQuincena.set(pid, { pid, label: labelQuincenaCC(pid), ayudaTotal: 0, costoIndirectoTotal: 0, ayudaDetalle: [], costoIndirectoDetalle: [] });
        const acc = porQuincena.get(pid);
        // (2026-11-16, a pedido de Fredy) Quincena con liquidación: la ayuda es LO QUE DE VERDAD SE PUSO en Nómina (Ajuste manual positivo +
        // Ayuda salario mínimo), igual que «¿Cubro mis costos?»; sin liquidación se estima lo que le falta para el sueldo esperado.
        let ayudaQ = diferenciaQ < 0 ? -diferenciaQ : 0;
        if (liq) {
          const ajusteQ = (ajustesDestajoCC || []).find((a) => a.id === `${t.id}__${pid}`);
          ayudaQ = liq.salarioMinimoGarantizado
            ? (Number(liq.ayudaSalarioMinimo) || 0)
            : Math.max(0, Number(ajusteQ ? ajusteQ.valor : liq.ajusteValor) || 0);
        } else if (histQ) {
          // Quincena del Excel: la ayuda es la columna «AUXILIO» (lo que de verdad se ayudó).
          ayudaQ = Number(histQ.ayuda) || 0;
        }
        if (ayudaQ > 0) {
          acc.ayudaTotal += ayudaQ;
          acc.ayudaDetalle.push({ id: t.id, nombre: t.nombre, sueldoEsperado: sueldoEsperadoQ, valorTotal: valorTotalQ, diferencia: -ayudaQ });
        }
        if (horasValorQ > 0) {
          acc.costoIndirectoTotal += horasValorQ;
          acc.costoIndirectoDetalle.push({ id: t.id, nombre: t.nombre, horas: horasCantidadQ, valor: horasValorQ });
        }
      });
    });
    return [...porQuincena.values()].sort((a, b) => a.pid.localeCompare(b.pid));
  }, [trabajadoresArea, periodosDestajoSeleccionados, soloEstimadoCC, areasRealesPidCC, liquidacionesDestajo, nominaQuincenaMapCC, produccion, causacionManualCC, horasCC, horasExtrasCC, bonificacionesCC, ajustesDestajoCC, lotesConCobrosTotalCC, hoy]);
  const totalAyudaQuincenas = detalleQuincenasDestajoCC.reduce((s, q) => s + q.ayudaTotal, 0);
  // (2026-11-16, a pedido de Fredy) Por persona, para el resumen «Todas las áreas»: horas trabajadas (costo indirecto) y ayuda adicional (lo puesto en Nómina), sin netear.
  const horasPorIdCC = useMemo(() => {
    const m = {};
    detalleQuincenasDestajoCC.forEach((q) => q.costoIndirectoDetalle.forEach((d) => { m[d.id] = (m[d.id] || 0) + (Number(d.valor) || 0); }));
    return m;
  }, [detalleQuincenasDestajoCC]);
  const ayudaAdicionalPorIdCC = useMemo(() => {
    const m = {};
    detalleQuincenasDestajoCC.forEach((q) => q.ayudaDetalle.forEach((d) => { m[d.id] = (m[d.id] || 0) - (Number(d.diferencia) || 0); }));
    return m;
  }, [detalleQuincenasDestajoCC]);
  const totalCostoIndirectoQuincenas = detalleQuincenasDestajoCC.reduce((s, q) => s + q.costoIndirectoTotal, 0);
  // (2026-11-16, a pedido de Fredy) Total de la tarjeta 🆘 = ayuda de nómina (tarjeta 🩹) + costo indirecto (tarjeta ⏱️).
  // Antes se usaba «ayudado» (garantizado − producido), que ya traía las horas dentro del garantizado, y al sumarle el costo indirecto
  // las horas se contaban dos veces.
  const totalSosAyudaMasIndirecto = totalAyudaQuincenas + totalCostoIndirectoQuincenas;
  const totalUnidades = filas.reduce((s, f) => s + f.unidades, 0);
  const totalValor = filas.reduce((s, f) => s + f.valorProducido, 0);
  const totalCosto = filas.reduce((s, f) => s + (f.sinSueldo ? 0 : f.costo), 0);
  // (2026-11-06, a pedido de Fredy) Desglose del costo de nómina por trabajador y quincena (ver DetalleCostoNominaModal).
  const detalleCostoNomina = useMemo(() => {
    const out = [];
    trabajadoresArea.forEach((t) => {
      if (t.tipoNomina !== "Destajo") return;
      periodosDestajoSeleccionados.filter((pid) => quincenaCuentaDePersonaCC(soloEstimadoCC, liquidacionesDestajo, nominaQuincenaMapCC, t.id, pid, t.area || "Sin asignar", areasRealesPidCC)).forEach((pid) => {
        const [anioPid, mesPid, qLabelPid] = pid.split("-");
        const { inicio: iniPid, fin: finPid } = rangoQuincenaCC(anioPid, mesPid, qLabelPid.replace("Q", ""));
        const liq = (liquidacionesDestajo || []).find((l) => l.trabajadorId === t.id && l.periodoId === pid);
        let neto;
        let prov;
        let estado;
        let ces;
        let prima;
        let vac;
        let completas = null;
        let proporcion = 1;
        let diasP = null;
        let diasT = null;
        let partes = null;
        let cobrosDetalle = [];
        if (liq) {
          neto = Number(liq.netoAPagar) || 0;
          ces = Number(liq.cesantiasPeriodo) || 0;
          prima = Number(liq.primaPeriodo) || 0;
          vac = Number(liq.vacacionesPeriodo) || 0;
          prov = ces + prima + vac;
          completas = { ces, prima, vac };
          estado = "confirmada";
        } else if (nominaQuincenaMapCC.get(`${t.id}__${pid}`)) {
          // Quincena subida desde el Excel de nómina: lo pagado, sin prestaciones (el Excel no las trae).
          neto = Number(nominaQuincenaMapCC.get(`${t.id}__${pid}`).pagado) || 0;
          ces = 0; prima = 0; vac = 0; prov = 0;
          completas = { ces: 0, prima: 0, vac: 0 };
          estado = "confirmada";
        } else {
          const c = causadoDestajoEnPeriodoCC(t, pid, hoy, produccion, causacionManualCC, horasCC, horasExtrasCC, bonificacionesCC, ajustesDestajoCC, lotesConCobrosTotalCC, liquidacionesDestajo);
          neto = c.neto;
          prov = c.provisiones;
          ces = c.cesantias;
          prima = c.prima;
          vac = c.vacaciones;
          completas = { ces: c.cesantiasCompletas, prima: c.primaCompleta, vac: c.vacacionesCompletas };
          proporcion = c.proporcion;
          diasP = c.diasHabilesPasados;
          diasT = c.diasHabilesTotales;
          partes = c.partes;
          cobrosDetalle = c.cobrosDetalle;
          estado = hoy < iniPid ? "futura" : hoy <= finPid ? "en_curso" : "sin_confirmar";
        }
        out.push({ id: t.id, nombre: t.nombre, pid, label: labelQuincenaCC(pid), estado, neto, prov, ces, prima, vac, provT: completas.ces + completas.prima + completas.vac, cesT: completas.ces, primaT: completas.prima, vacT: completas.vac, proporcion, diasP, diasT, inicio: iniPid, fin: finPid, partes, cobrosDetalle, costo: neto + prov });
      });
    });
    return out;
  }, [trabajadoresArea, periodosDestajoSeleccionados, soloEstimadoCC, areasRealesPidCC, liquidacionesDestajo, nominaQuincenaMapCC, produccion, causacionManualCC, horasCC, horasExtrasCC, bonificacionesCC, ajustesDestajoCC, lotesConCobrosTotalCC, hoy]);
  const detalleCostoNominaCompleto = useMemo(
    () => [
      ...detalleCostoNomina,
      ...filas
        .filter((f) => !f.esDestajoReal && !f.sinSueldo)
        .map((f) => ({ id: f.id, nombre: f.nombre, sueldoMes: Number((trabajadoresArea.find((t) => t.id === f.id) || {}).sueldo) || 0, auxilioMes: Number((trabajadoresArea.find((t) => t.id === f.id) || {}).auxilioTransporte) || 0, pid: "fijo", label: "Sueldo fijo del período", estado: "fijo", neto: f.costo, prov: 0, ces: 0, prima: 0, vac: 0, provT: 0, cesT: 0, primaT: 0, vacT: 0, proporcion: 1, diasP: null, diasT: null, partes: null, cobrosDetalle: [], costo: f.costo })),
    ],
    [detalleCostoNomina, filas, trabajadoresArea]
  );
  // (2026-11-04, a pedido de Fredy) Se quitó el KPI "Balance" (y su % cubierto): confundía al convivir con Total ayudado.
  const algunoSinSueldo = trabajadoresArea.some((t) => t.tipoNomina !== "Destajo" && !t.sueldo);
  // ── Modo apoyo: unidades movidas (Busint) en los procesos del área ──────
  const movimientosArea = useMemo(() => {
    if (modoMedicion !== "busint_unidades") return [];
    return (movimientos?.salidas || [])
      .filter((r) => procesosApoyo.includes(r.proceso) && enPeriodo(r.ultima))
      .sort((a, b) => (b.ultima || "").localeCompare(a.ultima || ""));
  }, [modoMedicion, movimientos, procesosApoyo, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]);
  const unidadesMovidasApoyo = movimientosArea.reduce((s, r) => s + (r.total || 0), 0);
  const metaDiariaApoyo = Number(areaSeleccionada?.metaDiariaUnidades) || 0;
  // (2026-11-18) La meta del período se calcula como siempre y se le resta lo que baja por las vacaciones del grupo:
  // cada día de trabajo con personas de vacaciones vale meta × (quienes trabajan ÷ total); si todos están fuera, no cuenta.
  const vacApoyo = useMemo(() => {
    if (!(metaDiariaApoyo > 0) || !trabajadoresArea.length || !ausenciasVacCC.some((a) => esMotivoVacaciones(a.motivo))) return null;
    const mm = String(mesSel).padStart(2, "0");
    let desde = `${anioSel}-${mm}-01`;
    let hasta = `${anioSel}-${mm}-${String(new Date(anioSel, mesSel, 0).getDate()).padStart(2, "0")}`;
    if (periodo === "dia") { desde = fechaDia; hasta = fechaDia; }
    else if (periodo === "rango") { desde = fechaRangoInicio; hasta = fechaRangoFin; }
    else if (periodo === "anio") { desde = `${anioSel}-01-01`; hasta = `${anioSel}-12-31`; }
    const r = reduccionMetaPorVacaciones(metaDiariaApoyo, trabajadoresArea.filter((t) => t.activo !== false), ausenciasVacCC, diasEntreISO(desde, hasta, esDiaDeTrabajoISO));
    return r.reduccion > 0 ? r : null;
  }, [metaDiariaApoyo, trabajadoresArea, ausenciasVacCC, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]);
  const metaPeriodoApoyo = Math.max(0, metaPeriodo(metaDiariaApoyo) - (vacApoyo ? vacApoyo.reduccion : 0));
  const pctCumplimientoApoyo = metaPeriodoApoyo > 0 ? (unidadesMovidasApoyo / metaPeriodoApoyo) * 100 : 0;
  const estadoApoyo = metaPeriodoApoyo > 0 ? (unidadesMovidasApoyo >= metaPeriodoApoyo ? "ok" : "bad") : null;
  // (2026-12-22) El modo Despachado/Busint y el reparto cuentan solo ACTIVOS: los Destajo retirados que se muestran en la tabla no cambian estos números.
  const trabajadoresAreaActivos = trabajadoresArea.filter((t) => t.activo !== false);
  const costoAreaApoyo = trabajadoresAreaActivos.reduce((s, t) => s + costoPeriodo(costoMensualCompletoCC(t)), 0);
  // (2026-09-02, a pedido de Fredy) Presupuesto de nómina del área vs. el
  // costo real -- aplica sin importar si el área mide por unidades
  // (modoApoyo) o por $ producido, por eso usa "costoAreaApoyo" o
  // "totalCosto" según el modo (el mismo dato que efectivamente se
  // muestra en el KPI "Costo nómina" de cada rama).
  const presupuestoMensualArea = Number(areaSeleccionada?.presupuestoMensualNomina) || 0;
  const presupuestoPeriodoArea = presupuestoPeriodo(presupuestoMensualArea);
  const costoNominaPeriodo = modoMedicion === "destajo" ? totalCosto : costoAreaApoyo;
  const pctPresupuesto = presupuestoPeriodoArea > 0 ? (costoNominaPeriodo / presupuestoPeriodoArea) * 100 : 0;
  const dentroPresupuesto = presupuestoPeriodoArea > 0 ? costoNominaPeriodo <= presupuestoPeriodoArea : null;
  // (2026-09-02, a pedido de Fredy) En modo Destajo: cuando a un
  // trabajador el valor producido no le alcanza para llegar a su sueldo
  // garantizado, la empresa le "ayuda" con la diferencia -- y cuando lo
  // supera, ese extra es "excedente". Se excluyen los trabajadores sin
  // sueldo cargado (no hay con qué comparar). Se suman aparte del
  // Balance neto de arriba, para ver los dos lados por separado.
  // (2026-11-04, a pedido de Fredy) UNA sola ayuda en todas las pantallas: lo garantizado (sueldo + auxilio de la
  // ficha; en destajo, "Sueldo esperado") menos lo que la persona produjo. Antes se comparaba contra el costo causado
  // (que mezclaba prestaciones y otros pagos) y por eso no cuadraba con el cierre ni con «¿Cubro mis costos?».
  const garantizadoDe = (f) => (f.sueldoEsperado != null ? f.sueldoEsperado : f.costo);
  const personasAyudadas = filas.filter((f) => !f.sinSueldo && f.valorProducido < garantizadoDe(f));
  const totalAyuda = personasAyudadas.reduce((s, f) => s + (garantizadoDe(f) - f.valorProducido), 0);
  const totalExcedente = filas.reduce((s, f) => {
    if (f.sinSueldo) return s;
    const bal = f.valorProducido - garantizadoDe(f);
    return bal > 0 ? s + bal : s;
  }, 0);
  const nombresAyudados = personasAyudadas.map((f) => String(f.nombre || "").trim().split(/\s+/)[0]);
  const textoAyudados = personasAyudadas.length === 0 ? "nadie quedó por debajo de lo garantizado" : `${personasAyudadas.length} ${personasAyudadas.length === 1 ? "persona" : "personas"}: ${nombresAyudados.slice(0, 3).join(", ")}${nombresAyudados.length > 3 ? ` +${nombresAyudados.length - 3}` : ""}`;
  // (2026-09-04, a pedido de Fredy) El botón "Guardar cierre" y el
  // historial de cierres se movieron a la pestaña "Centro de Costo
  // Cierre" (CentroCostoCierreView, más abajo en este archivo) -- Centro
  // de Costo se queda solo con los números en vivo del período elegido.
  // (2026-09-03, a pedido de Fredy) Clic en un trabajador de la tabla
  // principal (modo Destajo) abre en una ventana aparte todo lo que
  // registró en Registrar Producción durante el período elegido --
  // fecha, lote, proceso, referencia, cantidad y total de cada registro
  // (la suma de estos es "Unidades"/"Valor producido" de su fila).
  const [trabajadorDetalleAbierto, setTrabajadorDetalleAbierto] = useState(null);
  // (2026-11-10, a pedido de Fredy) «Todas las áreas» se lee por área primero (ver centro-costo-resumen-areas.jsx); con un área elegida queda como antes.
  const [vistaCC, setVistaCC] = useState("area");
  const verPorAreaCC = !areaFija && !areaSel;
  // (2026-12-26, a pedido de Fredy) Tarjeta «Pago por días» (personas sin área que se pagan en Nómina Por Días): lo cerrado de la quincena o, si no, lo cargado (huellero × valor del día).
  const [agregadasPDCC, setAgregadasPDCC] = useState([]);
  const [huelleroPDCC, setHuelleroPDCC] = useState([]);
  useEffect(() => {
    if (!verPorAreaCC) return undefined;
    const unsub = onSnapshot(collection(db, "nomina_por_dias_agregadas"), (snap) => setAgregadasPDCC(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => setAgregadasPDCC([]));
    return () => unsub();
  }, [verPorAreaCC]);
  useEffect(() => {
    if (!verPorAreaCC) return undefined;
    // Solo se leen los últimos ~2 meses del huellero que toquen el período: más atrás ya no hay quincenas «sin confirmar» que estimar.
    const aISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const hoyD = new Date(); const haceD = new Date(); haceD.setDate(haceD.getDate() - 62);
    const desde = rangoPeriodoSelCC.inicio > aISO(haceD) ? rangoPeriodoSelCC.inicio : aISO(haceD);
    const hasta = rangoPeriodoSelCC.fin < aISO(hoyD) ? rangoPeriodoSelCC.fin : aISO(hoyD);
    if (hasta < desde) { setHuelleroPDCC([]); return undefined; }
    let vivo = true;
    getDocs(query(collection(db, "nomina_dias_trabajados"), where("fecha", ">=", desde), where("fecha", "<=", hasta)))
      .then((snap) => { if (vivo) setHuelleroPDCC(snap.docs.map((d) => d.data())); })
      .catch(() => { if (vivo) setHuelleroPDCC([]); });
    return () => { vivo = false; };
  }, [verPorAreaCC, rangoPeriodoSelCC]);
  // (2026-09-14, a pedido de Fredy) Modal para ver, por nombre, quienes son
  // los trabajadores que cuentan en el "Reparto por Despacho" -- antes solo
  // se veia el conteo ("4 de 20"), sin saber quienes son.
  const [mostrarTrabajadoresReparto, setMostrarTrabajadoresReparto] = useState(false);
  const registrosTrabajadorDetalle = trabajadorDetalleAbierto
    ? produccionPeriodo
        .filter((p) => p.trabajadorId === trabajadorDetalleAbierto.id)
        .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""))
    : [];
  // (2026-09-02, a pedido de Fredy) Modo "Despachado" (Administrativo,
  // Bodega): el costo de nómina del área se compara contra el
  // despachado TOTAL de toda la empresa (no repartido entre áreas --
  // Fredy pidió "participación por unidad despachada", cada área
  // comparada por separado contra el mismo total), usando la misma
  // clasificación Facturado/Consignación por cliente que se armó en
  // Facturación Clientes (colección "facturacion_tipo_cliente"). Consulta
  // en vivo a Busint (misma función que usa esa pantalla), con un botón
  // "Actualizar despachado" aparte -- no se mezcla con el botón de
  // "Actualizar movimientos" del modo Busint por proceso.
  const [tiposClienteFact, setTiposClienteFact] = useState({});
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "facturacion_tipo_cliente"), (snap) => {
      // (2026-09-02, corrección a pedido de Fredy) Mismo fix que en
      // Facturación Clientes (modulo-contabilidad.jsx): un cliente puede
      // venir identificado por código en un rango de fechas y solo por
      // nombre en otro -- se indexa por las dos claves de cada documento
      // guardado para reconocerlo sin importar cuál venga la próxima vez.
      const m = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        if (data.codigoCliente) m[data.codigoCliente] = data.tipo;
        if (data.nombreCliente) m[data.nombreCliente] = data.tipo;
        if (data.clave && !(data.clave in m)) m[data.clave] = data.tipo; // docs guardados antes de este cambio
      });
      setTiposClienteFact(m);
    });
    return () => unsub();
  }, []);
  // (2026-09-10, a pedido de Fredy) Modo "Base Administrativa" (Gerencia,
  // Contabilidad, Diseño...): el costo de nómina del área se compara
  // contra la BASE que ya se cobra en cada lote de Dado por Cumplido
  // (Base × Cantidad Cortada, el campo "total" que ya calcula cada lote
  // al aprobarse) -- esa base está pensada justamente para cubrir estos
  // gastos administrativos, a diferencia de la Ganancia final (que ya
  // tiene la base restada). Se agrupa por la fecha en que se APROBÓ el
  // lote (no la fecha del lote), a pedido explícito de Fredy. Lectura en
  // vivo, aparte de Contabilidad -- no duplica ni modifica nada de ahí.
  const [lotesDadoPorCumplido, setLotesDadoPorCumplido] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "dado_por_cumplido_lotes"), (snap) => {
      const filas = snap.docs
        .map((d) => d.data())
        .filter((l) => l.estado === "aprobado" && !l.eliminado)
        .map((l) => ({
          total: Number(l.total) || 0,
          // (2026-11-16, a pedido de Fredy) Lo recogido con los básicos = aporte del lote (básicos + porcentajes), la misma cifra de «¿Cubro mis costos?».
          aporte: aporteDeLote(l).aporte,
          // (2026-11-16, a pedido de Fredy) Unidades del mes = las del Dado por Cumplido (misma cifra de «¿Cubro mis costos?»).
          cortadas: Number(l.cantCortada) || 0,
          despachadas: despachadaEfectiva(l),
          // Fecha en hora Colombia (UTC−5), igual que «¿Cubro mis costos?»: un lote aprobado el 31 por la noche no cambia de mes entre pantallas.
          fechaAprobacion: l.fechaAprobacion?.toDate ? new Date(l.fechaAprobacion.toDate().getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10) : null,
        }))
        .filter((l) => l.fechaAprobacion);
      setLotesDadoPorCumplido(filas);
    });
    return () => unsub();
  }, []);
  const baseAdministrativaPeriodo = useMemo(
    () => lotesDadoPorCumplido.filter((l) => enPeriodo(l.fechaAprobacion)).reduce((s, l) => s + l.total, 0),
    [lotesDadoPorCumplido, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]
  );
  const lotesBaseAdministrativaPeriodo = useMemo(
    () => lotesDadoPorCumplido.filter((l) => enPeriodo(l.fechaAprobacion)).length,
    [lotesDadoPorCumplido, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]
  );
  const recogidoBasesPeriodo = useMemo(
    () => lotesDadoPorCumplido.filter((l) => enPeriodo(l.fechaAprobacion)).reduce((s, l) => s + l.aporte, 0),
    [lotesDadoPorCumplido, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]
  );
  const unidadesDespachadasPeriodo = useMemo(
    () => lotesDadoPorCumplido.filter((l) => enPeriodo(l.fechaAprobacion)).reduce((s, l) => s + l.despachadas, 0),
    [lotesDadoPorCumplido, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]
  );
  const unidadesCortadasPeriodo = useMemo(
    () => lotesDadoPorCumplido.filter((l) => enPeriodo(l.fechaAprobacion)).reduce((s, l) => s + l.cortadas, 0),
    [lotesDadoPorCumplido, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]
  );
  const balanceBaseAdministrativa = baseAdministrativaPeriodo - costoAreaApoyo;
  const pctCoberturaBaseAdministrativa = costoAreaApoyo > 0 ? (baseAdministrativaPeriodo / costoAreaApoyo) * 100 : 0;
  // (2026-11-10, a pedido de Fredy) «Todas las áreas» por área: las áreas con modo «Base Administrativa» y los Líderes (marcados Base Administrativa)
  // no se miden por producción; se juntan en «Estructura» y se comparan contra la Base cobrada del Dado por Cumplido (un solo monto).
  // (2026-11-16, a pedido de Fredy) «Estructura» = todas las áreas de apoyo (Base Administrativa, Reparto por Despacho y las que se miden por unidades/despachado sin ser destajo):
  // no son «ayuda», se pagan con lo recogido en las bases del Dado por Cumplido. Antes solo entraban las de Base Administrativa y las demás salían como «genera $0, necesita ayuda».
  const modoDeAreaCC = new Map((areasNomina || []).map((a) => [a.nombre, a.modoMedicion || ""]));
  const esApoyoCC = (t) => {
    const modo = modoDeAreaCC.get(t.area) || "";
    return !!t.medirComoBaseAdministrativa || modo === "base_dado_por_cumplido" || modo === "reparto_despacho"
      || ((modo === "busint_unidades" || modo === "despachado") && t.tipoNomina !== "Destajo");
  };
  // (2026-12-26, a pedido de Fredy) Entran también los retirados con sueldo fijo que trabajaron en el período elegido (en proporción de días hasta su retiro); ver estructura-retirados.js.
  const tramosEstructuraCC = verPorAreaCC
    ? (trabajadores || []).filter((t) => esApoyoCC(t)).map((t) => ({ t, fr: fraccionEstructuraPeriodo(t, rangoPeriodoSelCC.inicio, rangoPeriodoSelCC.fin) }))
    : [];
  const personasEstructuraCC = tramosEstructuraCC.filter((x) => x.fr.cuenta).map((x) => x.t);
  const fraccionEstructuraPorId = new Map(tramosEstructuraCC.filter((x) => x.fr.cuenta).map((x) => [x.t.id, x.fr]));
  const sinFechaRetiroEstructuraCC = tramosEstructuraCC.filter((x) => x.fr.sinFechaRetiro).map((x) => x.t.nombre);
  const idsEstructuraCC = new Set(personasEstructuraCC.map((t) => t.id));
  const pagoPorDiasCC = useMemo(() => {
    if (!verPorAreaCC) return null;
    const d = new Date();
    const hoyISO = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return filasPagoPorDias({ trabajadores: trabajadores || [], liquidaciones: liquidacionesPorDiasCC, agregadas: agregadasPDCC, diasHuellero: huelleroPDCC, inicio: rangoPeriodoSelCC.inicio, fin: rangoPeriodoSelCC.fin, hoy: hoyISO });
  }, [verPorAreaCC, trabajadores, liquidacionesPorDiasCC, agregadasPDCC, huelleroPDCC, rangoPeriodoSelCC]);
  const filasProduccionCC = verPorAreaCC ? filas.filter((f) => !idsEstructuraCC.has(f.id) && !(pagoPorDiasCC && pagoPorDiasCC.idsSinArea.has(f.id))) : filas;
  const estructuraCC = {
    personas: personasEstructuraCC.map((t) => ({ id: t.id, nombre: t.nombre, area: t.medirComoBaseAdministrativa ? "Líderes (Base Administrativa)" : (t.area || "Sin asignar"), costo: costoPeriodo(costoMensualCompletoCC(t)) * (fraccionEstructuraPorId.get(t.id)?.fraccion ?? 1), sinSueldo: !t.sueldo, retiro: fraccionEstructuraPorId.get(t.id)?.retiro || "", fraccion: fraccionEstructuraPorId.get(t.id)?.fraccion ?? 1 })),
    base: recogidoBasesPeriodo, lotes: lotesBaseAdministrativaPeriodo, sinFechaRetiro: sinFechaRetiroEstructuraCC,
  };
  // (2026-09-14, a pedido de Fredy) Modo "Reparto por Despacho": varias
  // areas de apoyo (Contabilidad, Diseno, Bodega, Gerencia, Mantenimiento,
  // Tesoreria, Talento Humano, Lideres de Area, Marketing) se reparten un
  // mismo "pastel" -- el valor generado por lo que Bodega REALMENTE
  // despacho (no lo cortado) -- proporcional a cuantos trabajadores tiene
  // cada una. Se lee de dado_por_cumplido_lotes, con la cantidad y fecha
  // que confirma Bodega en Despachos Generales (estadoEnvio "enviado" o
  // "recibido", fechaEnvio dentro del periodo): Base (baseValorUsado) x
  // Cantidad Despachada real (cantidadDespachadaBodega si Bodega ya la
  // confirmo, si no el estimado de Busint en cantDespachada -- mismo
  // criterio que usa Contabilidad, ver despachadaEfectiva en
  // modulo-contabilidad.jsx), sumado lote por lote (sin promediar nada).
  const [lotesDespachadosReparto, setLotesDespachadosReparto] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "dado_por_cumplido_lotes"), (snap) => {
      const filas = snap.docs
        .map((d) => d.data())
        .filter((l) => l.estado === "aprobado" && !l.eliminado && (l.estadoEnvio === "enviado" || l.estadoEnvio === "recibido") && l.fechaEnvio)
        .map((l) => {
          const cantidadDespachada = l.cantidadDespachadaBodega !== undefined ? (Number(l.cantidadDespachadaBodega) || 0) : (Number(l.cantDespachada) || 0);
          return { fechaEnvio: l.fechaEnvio, valor: (Number(l.baseValorUsado) || 0) * cantidadDespachada };
        });
      setLotesDespachadosReparto(filas);
    });
    return () => unsub();
  }, []);
  const valorGeneradoDespachoPeriodo = useMemo(
    () => lotesDespachadosReparto.filter((l) => enPeriodo(l.fechaEnvio)).reduce((s, l) => s + l.valor, 0),
    [lotesDespachadosReparto, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]
  );
  const lotesRepartoPeriodo = useMemo(
    () => lotesDespachadosReparto.filter((l) => enPeriodo(l.fechaEnvio)).length,
    [lotesDespachadosReparto, periodo, fechaDia, mesSel, anioSel, fechaRangoInicio, fechaRangoFin]
  );
  // Areas que hoy tienen elegido el modo "Reparto por Despacho" (se marca
  // por area en Nomina -> Administrativo -> Area Interna, igual que los
  // demas modos) -- entre esas se reparte el valor generado arriba.
  const areasEnRepartoDespacho = useMemo(
    () => (areasNomina || []).filter((a) => a.modoMedicion === "reparto_despacho").map((a) => a.nombre),
    [areasNomina]
  );
  const trabajadoresEnRepartoDespacho = useMemo(() => {
    const activos = (trabajadores || []).filter((t) => t.activo !== false && !t.medirComoBaseAdministrativa);
    return activos.filter((t) => areasEnRepartoDespacho.includes(areaEnFecha(t, fechaReferenciaPeriodo)));
  }, [trabajadores, areasEnRepartoDespacho, fechaReferenciaPeriodo]);
  const totalTrabajadoresReparto = trabajadoresEnRepartoDespacho.length;
  const trabajadoresRepartoPorArea = useMemo(() => {
    const grupos = new Map();
    trabajadoresEnRepartoDespacho.forEach((t) => {
      const area = areaEnFecha(t, fechaReferenciaPeriodo) || "(sin área)";
      if (!grupos.has(area)) grupos.set(area, []);
      grupos.get(area).push(t);
    });
    return [...grupos.entries()]
      .map(([area, lista]) => ({ area, lista: [...lista].sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "")) }))
      .sort((a, b) => a.area.localeCompare(b.area));
  }, [trabajadoresEnRepartoDespacho, fechaReferenciaPeriodo]);
  const trabajadoresEstaAreaReparto = trabajadoresAreaActivos.length;
  const pctParticipacionReparto = totalTrabajadoresReparto > 0 ? (trabajadoresEstaAreaReparto / totalTrabajadoresReparto) * 100 : 0;
  const valorAsignadoAreaReparto = valorGeneradoDespachoPeriodo * (pctParticipacionReparto / 100);
  const balanceReparto = valorAsignadoAreaReparto - costoAreaApoyo;
  const pctCoberturaReparto = costoAreaApoyo > 0 ? (valorAsignadoAreaReparto / costoAreaApoyo) * 100 : 0;
  const [despachadoData, setDespachadoData] = useState(null);
  const [cargandoDespachado, setCargandoDespachado] = useState(false);
  function rangoFechasPeriodo() {
    if (periodo === "dia") return { fechaInicio: fechaDia, fechaFin: fechaDia };
    if (periodo === "anio") return { fechaInicio: `${anioSel}-01-01`, fechaFin: `${anioSel}-12-31` };
    if (periodo === "rango") return { fechaInicio: fechaRangoInicio, fechaFin: fechaRangoFin };
    const mm = String(mesSel).padStart(2, "0");
    const ultimoDia = new Date(anioSel, mesSel, 0).getDate();
    return { fechaInicio: `${anioSel}-${mm}-01`, fechaFin: `${anioSel}-${mm}-${String(ultimoDia).padStart(2, "0")}` };
  }
  async function actualizarDespachado() {
    setCargandoDespachado(true);
    try {
      const { fechaInicio, fechaFin } = rangoFechasPeriodo();
      const llamar = httpsCallable(functionsClient, "getFacturacionPorClienteBusint");
      const resp = await llamar({ fechaInicio, fechaFin });
      setDespachadoData(resp.data);
    } catch (err) {
      alert(`No se pudo consultar el despachado en Busint: ${err?.message || String(err)}`);
    } finally {
      setCargandoDespachado(false);
    }
  }
  const despachadoTotal = (despachadoData?.clientes || []).reduce((acc, c) => {
    const tipo = tiposClienteFact[c.codigoCliente] || tiposClienteFact[c.nombreCliente] || "";
    if (tipo === "facturado") {
      return { monto: acc.monto + c.facturado.monto + c.trasladoExternoNeto.monto, unidades: acc.unidades + c.facturado.unidades + c.trasladoExternoNeto.unidades };
    }
    if (tipo === "consignacion") {
      return { monto: acc.monto + c.consignacionNeta.monto + c.trasladoExternoNeto.monto, unidades: acc.unidades + c.consignacionNeta.unidades + c.trasladoExternoNeto.unidades };
    }
    return acc;
  }, { monto: 0, unidades: 0 });
  const clientesSinClasificarDespachado = (despachadoData?.clientes || []).filter((c) => !(tiposClienteFact[c.codigoCliente] || tiposClienteFact[c.nombreCliente])).length;
  const participacionPct = despachadoTotal.monto > 0 ? (costoAreaApoyo / despachadoTotal.monto) * 100 : 0;
  const costoPorPrenda = despachadoTotal.unidades > 0 ? costoAreaApoyo / despachadoTotal.unidades : 0;
  const etiquetaPeriodo =
    periodo === "dia" ? fmtFechaISO(fechaDia)
    : periodo === "quincena" ? `Q${quincenaSel} ${MESES_CORTOS[mesSel - 1]} ${anioSel}`
    : periodo === "mes" ? `${MESES_CORTOS[mesSel - 1]} ${anioSel}`
    : periodo === "rango" ? `${fmtFechaISO(fechaRangoInicio)} – ${fmtFechaISO(fechaRangoFin)}`
    : String(anioSel);
  const btnPeriodo = (id, label) => (
    <button
      onClick={() => setPeriodo(id)}
      style={{ padding: "8px 16px", borderRadius: 8, border: `1px solid ${periodo === id ? C.ink : C.border}`, background: periodo === id ? C.ink : C.white, color: periodo === id ? "#fff" : C.slate, fontWeight: 800, fontSize: 12, cursor: "pointer" }}
    >
      {label}
    </button>
  );
  const columnas = [
    { key: "nombre", label: "Trabajador", render: (f) => (f.retirado ? <span>{f.nombre} <span style={{ marginLeft: 4, padding: "1px 6px", borderRadius: 999, background: "#EDE9FE", color: "#5B21B6", fontSize: 10, fontWeight: 800 }}>retirado</span></span> : f.nombre) },
    { key: "area", label: "Área Interna" },
    { key: "unidades", label: "Unidades", align: "right", render: (f) => fmtNum(f.unidades) },
    // (2026-10-01, a pedido de Fredy) En ESTA TABLA (no en los KPI de
    // arriba) "Valor producido" incluye tambien el valor de las Horas
    // Trabajadas (f.horasTrabajadasValor) -- el mismo total combinado se
    // reusa abajo en la columna de Balance.
    { key: "valorProducido", label: "Valor producido", align: "right", render: (f) => fmtMoney(f.valorProducido + (f.horasTrabajadasValor || 0)) },
    // (2026-10-01, a pedido de Fredy) Cantidad de horas trabajadas (horas
    // sueltas, NO horas extra) en el periodo -- reemplaza aqui a "Costo
    // nómina", que se quita de esta tabla (sigue calculandose para los KPI
    // de arriba, solo no se muestra mas en esta tabla).
    { key: "horasTrabajadas", label: "Horas trabajadas", align: "right", render: (f) => (f.horasTrabajadas == null ? "—" : fmtNum(f.horasTrabajadas)) },
    // (2026-10-01, a pedido de Fredy) Valor en pesos de esas horas
    // trabajadas, para que se vea de donde sale el ajuste de "Valor
    // producido" de esta tabla.
    { key: "horasTrabajadasValor", label: "Valor horas trabajadas", align: "right", render: (f) => (f.horasTrabajadasValor == null ? "—" : fmtMoney(f.horasTrabajadasValor)) },
    // (2026-10-01, a pedido de Fredy) Sueldo+auxilio de ficha prorrateado por
    // los dias habiles reales (festivos + sabado de reposicion incluidos)
    // que ya pasaron de la quincena en curso -- referencia de cuanto deberia
    // llevar devengado la persona hasta hoy, aplique o no Salario minimo
    // garantizado.
    { key: "sueldoEsperado", label: "Sueldo esperado (hasta hoy)", align: "right", render: (f) => (f.sueldoEsperado == null ? "—" : fmtMoney(f.sueldoEsperado)) },
    // (2026-10-01, a pedido de Fredy) Columna adicional al final: compara
    // Valor producido contra el Sueldo esperado (no contra el Costo nómina,
    // que ya incluye provisiones) -- lo que produjo menos lo que deberia
    // llevar devengado hasta hoy.
    {
      key: "balanceSueldoEsperado",
      label: "Balance (Sueldo esperado vs Producido)",
      align: "right",
      render: (f) => (f.sueldoEsperado == null ? "—" : (() => {
        const diff = (f.valorProducido + (f.horasTrabajadasValor || 0)) - f.sueldoEsperado;
        return <span style={{ color: diff >= 0 ? C.green : C.red, fontWeight: 700 }}>{fmtMoney(diff)}</span>;
      })()),
    },
  ];
  const columnasApoyo = [
    { key: "numLote", label: "Lote" },
    { key: "proceso", label: "Proceso" },
    { key: "total", label: "Unidades", align: "right", render: (f) => fmtNum(f.total) },
    { key: "ultima", label: "Última salida", render: (f) => fmtFechaISO(f.ultima) },
  ];
  // (2026-09-06, corregido a pedido de Fredy) Descarga en Excel del botón
  // principal de Centro de Costo. Antes exportaba una fila POR TRABAJADOR
  // con las cantidades generales (Unidades/Valor producido/Costo/Balance,
  // igual a lo que se ve en pantalla); ahora exporta TODOS LOS LOTES --
  // una fila por cada registro de Registrar Producción de los trabajadores
  // del área en el período elegido (mismo detalle que el modal de un solo
  // trabajador, pero de todos a la vez, con el nombre y área de cada uno).
  // (2026-11-17, a pedido de Fredy) «Datos cargados»: histórico subido + cobertura de Nómina por mes + lo que muestra «Por área». Solo lectura.
  async function descargarDatosCargadosCC() {
    try {
      const XLSX = await import("xlsx");
      const snapHist = await getDocs(collection(db, "centro_costo_historico_mes"));
      const historico = snapHist.docs.map((d) => ({ ...d.data(), id: d.id }));
      const cobertura = hojaCoberturaNomina({ liquidaciones: liquidacionesDestajo, produccion, horas: horasCC, ajustes: ajustesDestajoCC });
      const pantalla = hojaPantalla(filasProduccionCC.map((f) => ({ ...f, horas: horasPorIdCC[f.id], ayuda: ayudaAdicionalPorIdCC[f.id] })));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(hojaHistoricoCargado(historico)), "Histórico cargado");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cobertura.aoa), "Cobertura Nómina");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(hojaNominaSubida(nominaQuincenaCC)), "Nómina subida (Excel)");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pantalla), "Lo que muestra la pantalla");
      XLSX.writeFile(wb, `CentroDeCosto_DatosCargados_${etiquetaPeriodo}.xlsx`.replace(/[\/:*?"<>|\s]+/g, "_"));
    } catch (e) {
      window.alert(`No se pudo armar el Excel de datos cargados: ${e?.message || e}`);
    }
  }
  async function exportarCentroCostoExcel() {
    const XLSX = await import("xlsx");
    const idsTrabajadoresArea = new Set(trabajadoresArea.map((t) => t.id));
    const nombrePorId = new Map(trabajadoresArea.map((t) => [t.id, t.nombre]));
    const areaPorId = new Map(trabajadoresArea.map((t) => [t.id, t.area || "Sin asignar"]));
    const registros = produccionPeriodo
      .filter((p) => idsTrabajadoresArea.has(p.trabajadorId))
      .sort((a, b) => (nombrePorId.get(a.trabajadorId) || "").localeCompare(nombrePorId.get(b.trabajadorId) || "") || (a.fecha || "").localeCompare(b.fecha || ""));
    const rows = registros.map((p) => ({
      Trabajador: nombrePorId.get(p.trabajadorId) || "",
      "Área Interna": areaPorId.get(p.trabajadorId) || "",
      Fecha: p.fecha ? fmtFechaISO(p.fecha) : "",
      Lote: p.numLote || "",
      Proceso: p.proceso || "",
      Referencia: p.referencia || "",
      Cantidad: p.cantidad,
      Total: p.total,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Centro de Costo - Detalle");
    const areaTexto = (areaSel || "Todas_las_areas").replace(/[^\w-]+/g, "_");
    const periodoTexto = etiquetaPeriodo.replace(/[^\w-]+/g, "_");
    XLSX.writeFile(wb, `CentroDeCosto_Detalle_${areaTexto}_${periodoTexto}.xlsx`);
  }
  // (2026-09-06, a pedido de Fredy) Igual que arriba, pero para el detalle
  // de UN trabajador (el modal que se abre al hacer clic en su fila):
  // Fecha/Lote/Proceso/Referencia/Cantidad/Total.
  async function exportarDetalleTrabajadorExcel() {
    if (!trabajadorDetalleAbierto) return;
    const XLSX = await import("xlsx");
    const rows = registrosTrabajadorDetalle.map((f) => ({
      Fecha: f.fecha ? fmtFechaISO(f.fecha) : "",
      Lote: f.numLote || "",
      Proceso: f.proceso || "",
      Referencia: f.referencia || "",
      Cantidad: f.cantidad,
      Total: f.total,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Detalle");
    const nombreTexto = (trabajadorDetalleAbierto.nombre || "trabajador").replace(/[^\w-]+/g, "_");
    const periodoTexto = etiquetaPeriodo.replace(/[^\w-]+/g, "_");
    XLSX.writeFile(wb, `Detalle_${nombreTexto}_${periodoTexto}.xlsx`);
  }
  // ─── Gastos (facturas de insumos) y Ventas ───────────────────────────────
  // (2026-09-22, a pedido de Fredy) Costo real total de un área = costo de
  // nómina (arriba) + gastos de insumos digitados a mano (hilos, agujas,
  // etc., por factura) -- comparado contra las ventas, también digitadas a
  // mano. Aplica a cualquier área con una seleccionada (no "Todas las
  // áreas" ni "Líderes").
  const gastosPeriodo = useMemo(
    () => (gastosCentroCosto || []).filter((g) => g.area === areaSel && enPeriodo(g.fecha)),
    [gastosCentroCosto, areaSel, periodo, fechaDia, mesSel, anioSel, quincenaSel, fechaRangoInicio, fechaRangoFin]
  );
  const ventasCentroCostoPeriodo = useMemo(
    () => (ventasCentroCosto || []).filter((v) => v.area === areaSel && enPeriodo(v.fecha)),
    [ventasCentroCosto, areaSel, periodo, fechaDia, mesSel, anioSel, quincenaSel, fechaRangoInicio, fechaRangoFin]
  );
  const totalGastosPeriodo = gastosPeriodo.reduce((s, g) => s + (Number(g.monto) || 0), 0);
  const totalVentasCentroCostoPeriodo = ventasCentroCostoPeriodo.reduce((s, v) => s + (Number(v.total) || 0), 0);
  // (2026-11-07) Ventas y unidades por tipo de servicio (maquila, ojal, presilla, encauchado…) del período.
  const ventasPorServicio = useMemo(() => resumenPorServicio(ventasCentroCostoPeriodo), [ventasCentroCostoPeriodo]);
  // Proveedores que ya usaste en esta área, los más frecuentes primero, para sugerirlos al digitar un gasto.
  const proveedoresSugeridos = useMemo(() => {
    const m = new Map();
    (gastosCentroCosto || []).forEach((g) => {
      if (g.area !== areaSel || !String(g.proveedor || "").trim()) return;
      const k = quitarTildesProv(g.proveedor);
      const e = m.get(k) || { nombre: String(g.proveedor).trim(), n: 0 };
      e.n += 1;
      m.set(k, e);
    });
    return [...m.values()].sort((a, b) => b.n - a.n).map((e) => e.nombre);
  }, [gastosCentroCosto, areaSel]);
  // (2026-09-22, a pedido de Fredy) "Historial de Facturas y Ventas" -- a
  // diferencia de gastosPeriodo/ventasCentroCostoPeriodo (que dependen del
  // selector de período de arriba), esto agrupa TODOS los gastos/ventas del
  // área por mes calendario, para poder revisarlos y cerrarlos mes a mes
  // sin importar en qué período esté parado el selector de arriba.
  const gastosArea = useMemo(() => (gastosCentroCosto || []).filter((g) => g.area === areaSel), [gastosCentroCosto, areaSel]);
  const ventasAreaTodas = useMemo(() => (ventasCentroCosto || []).filter((v) => v.area === areaSel), [ventasCentroCosto, areaSel]);
  const mesesHistorial = useMemo(() => {
    const set = new Set();
    gastosArea.forEach((g) => g.fecha && set.add(g.fecha.slice(0, 7)));
    ventasAreaTodas.forEach((v) => v.fecha && set.add(v.fecha.slice(0, 7)));
    (cierresMes || []).forEach((c) => c.area === areaSel && set.add(`${c.anio}-${String(c.mes).padStart(2, "0")}`));
    return [...set].sort().reverse();
  }, [gastosArea, ventasAreaTodas, cierresMes, areaSel]);
  function nombreMesHistorial(claveYYYYMM) {
    const [anio, mes] = claveYYYYMM.split("-").map(Number);
    return `${MESES_CORTOS[mes - 1]} ${anio}`;
  }
  function datosDelMesHistorial(claveYYYYMM) {
    const gastos = gastosArea.filter((g) => (g.fecha || "").slice(0, 7) === claveYYYYMM);
    const ventas = ventasAreaTodas.filter((v) => (v.fecha || "").slice(0, 7) === claveYYYYMM);
    const totalGastos = gastos.reduce((s, g) => s + (Number(g.monto) || 0), 0);
    const totalVentas = ventas.reduce((s, v) => s + (Number(v.total) || 0), 0);
    const cierre = (cierresMes || []).find((c) => c.id === `${areaSel}__${claveYYYYMM}`) || null;
    return { gastos, ventas, totalGastos, totalVentas, balance: totalVentas - totalGastos, cierre };
  }
  const costoNominaParaTotal = modoMedicion === "destajo" ? totalCosto : costoAreaApoyo;
  const costoTotalConInsumos = costoNominaParaTotal + totalGastosPeriodo;
  const balanceRealConVentas = totalVentasCentroCostoPeriodo - costoTotalConInsumos;
  function abrirNuevoGasto() {
    if (!puedeEditar) return;
    setGastoForm({ proveedor: "", numeroFactura: "", monto: "", fecha: hoy });
    setGastoArchivoFile(null);
    setAvisoPanel("");
    setGastoModalAbierto(true);
  }
  async function guardarGastoForm(otro = false) {
    if (!gastoForm.proveedor.trim() || !gastoForm.monto) return;
    if (cierreDe(gastoForm.fecha)) {
      alert("Ese mes ya está cerrado en Centro de Costo -- pídele a un admin que lo reabra en el Historial antes de agregar gastos.");
      return;
    }
    setSubiendoArchivo(true);
    try {
      const facturaUrl = gastoArchivoFile ? await subirArchivoFactura(gastoArchivoFile) : "";
      const nuevo = {
        id: uid(),
        area: areaSel,
        proveedor: gastoForm.proveedor.trim(),
        numeroFactura: gastoForm.numeroFactura.trim(),
        monto: Number(gastoForm.monto) || 0,
        fecha: gastoForm.fecha,
        facturaUrl,
        creadoEn: new Date().toISOString(),
        origen: "manual",
        cargadoPor: quienCarga,
      };
      await fsSave("centro_costo_gastos", nuevo.id, nuevo);
      setGastoArchivoFile(null);
      if (otro) {
        setGastoForm((f) => ({ proveedor: "", numeroFactura: "", monto: "", fecha: f.fecha }));
        setAvisoPanel(`Guardado: ${nuevo.proveedor} · ${fmtMoney(nuevo.monto)}`);
      } else {
        setGastoModalAbierto(false);
      }
    } finally {
      setSubiendoArchivo(false);
    }
  }
  async function borrarGasto(g) {
    if (!puedeEditar) return;
    if (cierreDe(g.fecha)) {
      alert("Ese mes ya está cerrado en Centro de Costo -- pídele a un admin que lo reabra en el Historial antes de borrar gastos.");
      return;
    }
    await fsDelete("centro_costo_gastos", g.id);
  }
  async function handleExcelGastos(e) {
    if (!puedeEditar) return;
    const file = e.target.files?.[0];
    if (!file) return;
    setCargandoExcelGastos(true);
    setResultadoExcelGastos(null);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array", cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
      function col(row, ...nombres) {
        const keys = Object.keys(row);
        for (const nombre of nombres) {
          const norm = nombre.toLowerCase().replace(/[^a-z0-9]/g, "");
          const k = keys.find((kk) => kk.toLowerCase().replace(/[^a-z0-9]/g, "") === norm);
          if (k !== undefined) return row[k];
        }
        return undefined;
      }
      let importados = 0;
      let saltados = 0;
      for (const r of rows) {
        const proveedor = String(col(r, "Proveedor") || "").trim();
        const monto = Number(col(r, "Monto")) || 0;
        const fRaw = col(r, "Fecha");
        const fecha = fRaw instanceof Date ? fRaw.toISOString().slice(0, 10) : String(fRaw || "").slice(0, 10);
        if (!proveedor || !monto || !fecha) { saltados++; continue; }
        if (cierreDe(fecha)) { saltados++; continue; }
        const nuevo = {
          id: uid(),
          area: areaSel,
          proveedor,
          numeroFactura: String(col(r, "N° Factura", "NFactura", "Numero Factura", "NumeroFactura", "Factura") || "").trim(),
          monto,
          fecha,
          facturaUrl: "",
          creadoEn: new Date().toISOString(),
          origen: "excel",
          cargadoPor: quienCarga,
        };
        await fsSave("centro_costo_gastos", nuevo.id, nuevo);
        importados++;
      }
      setResultadoExcelGastos({ importados, saltados, total: rows.length });
    } catch (err) {
      setResultadoExcelGastos({ error: err?.message || String(err) });
    } finally {
      setCargandoExcelGastos(false);
      if (excelGastosInputRef.current) excelGastosInputRef.current.value = "";
    }
  }
  function abrirNuevaVenta() {
    if (!puedeEditar) return;
    setVentaForm({ referencia: "", lote: "", cantidad: "", precio: "", total: "", cliente: "", servicio: "", totalManual: false, fecha: hoy });
    setVentaArchivoFile(null);
    setAvisoPanel("");
    setVentaModalAbierto(true);
  }
  async function guardarVentaForm(otro = false) {
    if (!ventaForm.referencia.trim() || !ventaForm.total || !servicioValido(ventaForm.servicio)) return;
    if (cierreDe(ventaForm.fecha)) {
      alert("Ese mes ya está cerrado en Centro de Costo -- pídele a un admin que lo reabra en el Historial antes de agregar ventas.");
      return;
    }
    setSubiendoArchivo(true);
    try {
      const facturaUrl = ventaArchivoFile ? await subirArchivoFactura(ventaArchivoFile) : "";
      const nuevo = {
        id: uid(),
        area: areaSel,
        referencia: ventaForm.referencia.trim(),
        lote: ventaForm.lote.trim(),
        cantidad: Number(ventaForm.cantidad) || 0,
        precio: Number(ventaForm.precio) || 0,
        total: Number(ventaForm.total) || 0,
        cliente: ventaForm.cliente.trim(),
        servicio: ventaForm.servicio,
        fecha: ventaForm.fecha,
        facturaUrl,
        creadoEn: new Date().toISOString(),
        origen: "manual",
        cargadoPor: quienCarga,
      };
      await fsSave("centro_costo_ventas", nuevo.id, nuevo);
      setVentaArchivoFile(null);
      if (otro) {
        setVentaForm((f) => ({ referencia: "", lote: "", cantidad: "", precio: "", total: "", cliente: "", servicio: "", totalManual: false, fecha: f.fecha }));
        setAvisoPanel(`Guardado: ${nuevo.referencia} · ${etiquetaServicio(nuevo.servicio)} · ${fmtMoney(nuevo.total)}`);
      } else {
        setVentaModalAbierto(false);
      }
    } finally {
      setSubiendoArchivo(false);
    }
  }
  // (2026-11-07) Cambiar el tipo de servicio de una venta ya cargada (las anteriores a este cambio salen «Sin tipo»).
  async function cambiarServicioVenta(v, servicio) {
    if (!puedeEditar || !servicioValido(servicio)) return;
    if (cierreDe(v.fecha)) {
      alert("Ese mes ya está cerrado en Centro de Costo -- pídele a un admin que lo reabra en el Historial antes de cambiar el servicio.");
      return;
    }
    await fsSave("centro_costo_ventas", v.id, { servicio });
  }
  const colServicioVenta = {
    key: "servicio",
    label: "Servicio",
    render: (v) => {
      const sv = servicioDeVenta(v);
      if (!puedeEditar) return <span style={{ fontSize: 12, fontWeight: 700, color: sv === SIN_SERVICIO ? C.amber : C.ink }}>{etiquetaServicio(sv)}</span>;
      return (
        <select value={sv === SIN_SERVICIO ? "" : sv} onChange={(e) => cambiarServicioVenta(v, e.target.value)} title={sv === SIN_SERVICIO ? "Esta venta es anterior al tipo de servicio: escoge cuál es" : "Cambiar el servicio"} style={{ padding: "3px 6px", fontSize: 12, fontWeight: 700, borderRadius: 6, fontFamily: "inherit", border: `1px solid ${sv === SIN_SERVICIO ? C.amber : C.border}`, background: sv === SIN_SERVICIO ? C.amberBg : C.white }}>
          <option value="">Sin tipo</option>
          {SERVICIOS_VENTA.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      );
    },
  };
  async function borrarVenta(v) {
    if (!puedeEditar) return;
    if (cierreDe(v.fecha)) {
      alert("Ese mes ya está cerrado en Centro de Costo -- pídele a un admin que lo reabra en el Historial antes de borrar ventas.");
      return;
    }
    await fsDelete("centro_costo_ventas", v.id);
  }
  // (2026-10-06, a pedido de Fredy) Para el área CORTE se muestra la misma
  // pantalla que "Centro de Costo — Corte" del módulo de Corte (ver
  // modulo-corte-areas.jsx). Va después de TODOS los hooks de esta vista a
  // propósito (return temprano seguro) -- las demás áreas siguen igual.
  if (String(areaSel || "").trim().toUpperCase() === "CORTE") {
    return <CentroCostoCorteEnAreas areaNombre={areaSel} currentUser={currentUser} />;
  }
  return (
    <div>
      {soloCostoReal && (
        <div style={{ marginBottom: 22 }}>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>💵 Costos y ventas — {areaFija}</h2>
          <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>
            Carga aquí los gastos de insumos y las ventas de la planta. Se suman al costo de nómina del período para ver la ganancia real, y quedan guardados en el mismo Centro de Costo de Planeación.
          </p>
        </div>
      )}
      {!soloCostoReal && (
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>💰 Centro de Costo — Planeación</h2>
        <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>
          {modoMedicion === "busint_unidades"
            ? "Nómina del área versus unidades reales movidas (Busint) en sus procesos — pensado para áreas de sueldo fijo sin Registrar Producción."
            : modoMedicion === "despachado"
            ? "Nómina del área versus el despachado total de la empresa (Facturación Clientes) — pensado para áreas de sueldo fijo sin producción ni procesos propios que medir, como Administrativo o Bodega."
            : modoMedicion === "base_dado_por_cumplido"
            ? "Nómina del área versus la Base cobrada en los lotes de Dado por Cumplido aprobados — pensado para áreas administrativas (Gerencia, Contabilidad, Diseño) que esa Base ya está pensada para cubrir."
            : modoMedicion === "reparto_despacho"
            ? "Nómina del área versus su parte (según cantidad de trabajadores) del valor generado por lo que Bodega REALMENTE despachó (Base × Cantidad Despachada) — pensado para repartir ese valor entre varias áreas de apoyo a la vez."
            : "Nómina que hay que pagar en cada área versus el valor de lo que cada trabajador está produciendo (Registrar Producción de Nómina, valorado con el precio máximo vigente por proceso)."}
        </p>
      </div>
      )}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 18 }}>
        {!hayDestajoReal && btnPeriodo("dia", "Día")}
        {btnPeriodo("mes", "Mes")}
        {btnPeriodo("anio", "Año")}
        {hayDestajoReal && btnPeriodo("quincena", "Quincena")}
        {!hayDestajoReal && btnPeriodo("rango", "Rango")}
        {periodo === "dia" && (
          <input type="date" value={fechaDia} onChange={(e) => setFechaDia(e.target.value)} style={{ padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
        )}
        {periodo === "quincena" && (
          <>
            <select value={quincenaSel} onChange={(e) => setQuincenaSel(e.target.value)} style={{ padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }}>
              <option value="1">Quincena 1 (días 1-15)</option>
              <option value="2">Quincena 2 (16-fin de mes)</option>
            </select>
            <select value={mesSel} onChange={(e) => setMesSel(Number(e.target.value))} style={{ padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }}>
              {MESES_CORTOS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
            </select>
            <input type="number" value={anioSel} onChange={(e) => setAnioSel(Number(e.target.value))} style={{ width: 90, padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
          </>
        )}
        {periodo === "mes" && (
          <>
            <select value={mesSel} onChange={(e) => setMesSel(Number(e.target.value))} style={{ padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }}>
              {MESES_CORTOS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
            </select>
            <input type="number" value={anioSel} onChange={(e) => setAnioSel(Number(e.target.value))} style={{ width: 90, padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
          </>
        )}
        {periodo === "anio" && (
          <input type="number" value={anioSel} onChange={(e) => setAnioSel(Number(e.target.value))} style={{ width: 90, padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
        )}
        {periodo === "rango" && (
          <>
            <input type="date" value={fechaRangoInicio} onChange={(e) => setFechaRangoInicio(e.target.value)} style={{ padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
            <span style={{ fontSize: 12, color: C.slate, fontWeight: 700 }}>a</span>
            <input type="date" value={fechaRangoFin} onChange={(e) => setFechaRangoFin(e.target.value)} style={{ padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
          </>
        )}
        {areaFija ? (
          <div style={{ padding: "7px 12px", borderRadius: 8, background: C.canvas, border: `1px solid ${C.border}`, fontSize: 13, fontWeight: 700, color: C.ink, marginLeft: "auto" }}>{areaFija}</div>
        ) : (
          <select value={areaSel} onChange={(e) => setAreaSel(e.target.value)} style={{ padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13, marginLeft: "auto" }}>
            <option value="">Todas las áreas</option>
            <option value="__lideres_base_admin__">👑 Líderes (Base Administrativa)</option>
            {(areasNomina || []).map((a) => <option key={a.id} value={a.nombre}>{a.nombre}</option>)}
          </select>
        )}
        {modoMedicion === "busint_unidades" && (
          <Btn variant="ghost" onClick={onActualizarMovimientos} disabled={cargandoMovimientos}>
            {cargandoMovimientos ? "Consultando Busint..." : "🔄 Actualizar movimientos"}
          </Btn>
        )}
        {modoMedicion === "despachado" && (
          <Btn variant="ghost" onClick={actualizarDespachado} disabled={cargandoDespachado}>
            {cargandoDespachado ? "Consultando Busint..." : "🔄 Actualizar despachado"}
          </Btn>
        )}
        {modoMedicion === "destajo" && (
          <Btn variant="ghost" onClick={actualizarVistaDestajo}>
            {actualizadoDestajo ? "✓ Actualizado" : "🔄 Actualizar"}
          </Btn>
        )}
      </div>
      {periodo === "anio" && ["ZONACALOR", "CONTROLCALIDAD", "MAQUILA"].includes(claveAreaHistorico(areaSel)) && (
        <CentroCostoAnioPanel key={anioSel} areaNombre={areaSel} anioInicial={anioSel} currentUser={currentUser} puedeCargar={!!currentUser?.isAdmin} />
      )}
      {!soloCostoReal && algunoSinSueldo && (
        <div style={{ background: C.amberBg, border: `1px solid ${C.amber}`, borderRadius: 10, padding: "10px 14px", fontSize: 12.5, color: C.ink, marginBottom: 16 }}>
          ⚠️ Algunos trabajadores no tienen sueldo cargado en Nómina → Trabajadores — su costo no se suma al total, así que el costo de nómina está incompleto para ellos.
        </div>
      )}
      <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
        {!soloCostoReal && mideReclamos && (
          <div style={{ flex: "0 0 240px", padding: 16, borderRadius: 12, border: `1px solid ${C.border}`, background: C.canvas }}>
            <div style={{ fontWeight: 800, fontSize: 13, color: C.ink, marginBottom: 4 }}>📋 Calidad — {etiquetaPeriodo}</div>
            <div style={{ fontSize: 11, color: C.slate, marginBottom: 14 }}>Reclamos/devoluciones registrados en Control de Calidad, mismo período elegido arriba.</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <KPI icon="⚠️" label="Reclamos abiertos" value={fmtNum(reclamosAbiertosPeriodo.length)} color={C.red} bg={C.redBg} />
              <KPI icon="✅" label="Reclamos resueltos" value={fmtNum(reclamosResueltosPeriodo.length)} color={C.green} bg={C.greenBg} />
              <KPI icon="📦" label="Unidades afectadas" value={fmtNum(unidadesAfectadasPeriodo)} color={C.amber} bg={C.amberBg} />
            </div>
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          {soloCostoReal ? null : modoMedicion === "busint_unidades" ? (
            <>
              {!movimientos && (
                <div style={{ fontSize: 11, color: C.amber, marginBottom: 14 }}>Todavía no has consultado los movimientos de proceso en Busint en esta sesión — dale a "Actualizar movimientos" para ver las unidades reales.</div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 20 }}>
                <KPI icon="🏦" label={`Costo nómina (${etiquetaPeriodo})`} value={fmtMoney(costoAreaApoyo)} color={C.violet} bg={C.violetBg} />
                <KPI icon="💰" label={`Presupuesto (${etiquetaPeriodo})`} value={presupuestoPeriodoArea > 0 ? fmtMoney(presupuestoPeriodoArea) : "Sin presupuesto"} color={C.slate} bg={C.canvas} />
                {presupuestoPeriodoArea > 0 && (
                  <KPI icon={dentroPresupuesto ? "✅" : "⚠️"} label="Presupuesto nómina" value={`${pctPresupuesto.toFixed(0)}%`} color={dentroPresupuesto ? C.green : C.red} bg={dentroPresupuesto ? C.greenBg : C.redBg} sub={dentroPresupuesto ? "✓ Dentro del presupuesto" : "⚠ Se pasó del presupuesto"} />
                )}
                <KPI icon="📦" label="Unidades movidas" value={fmtNum(unidadesMovidasApoyo)} color={C.blue} bg={C.blueBg} />
                <KPI icon="🎯" label={`Meta ${etiquetaPeriodo}`} value={metaPeriodoApoyo > 0 ? fmtNum(metaPeriodoApoyo) : vacApoyo ? "Todos de vacaciones" : "Sin meta"} color={C.slate} bg={C.canvas} sub={vacApoyo ? `🏖 Ajustada por vacaciones (−${fmtNum(vacApoyo.reduccion)} und${vacApoyo.nombres.length ? ` · ${vacApoyo.nombres.join(", ")}` : ""})` : undefined} />
                {metaPeriodoApoyo > 0 && (
                  <KPI icon={estadoApoyo === "ok" ? "✅" : "⚠️"} label="Cumplimiento" value={`${pctCumplimientoApoyo.toFixed(0)}%`} color={estadoApoyo === "ok" ? C.green : C.red} bg={estadoApoyo === "ok" ? C.greenBg : C.redBg} sub={estadoApoyo === "ok" ? "✓ Le da el período" : "⚠ No le da el período"} />
                )}
              </div>
              <Tabla vacio="Sin movimientos de proceso en este periodo para los procesos configurados de esta área." columnas={columnasApoyo} filas={movimientosArea} />
            </>
          ) : modoMedicion === "despachado" ? (
            <>
              {!despachadoData && (
                <div style={{ fontSize: 11, color: C.amber, marginBottom: 14 }}>Todavía no has consultado el despachado de la empresa en esta sesión — dale a "Actualizar despachado" para ver el dato real.</div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 20 }}>
                <KPI icon="🏦" label={`Costo nómina (${etiquetaPeriodo})`} value={fmtMoney(costoAreaApoyo)} color={C.violet} bg={C.violetBg} />
                <KPI icon="💰" label={`Presupuesto (${etiquetaPeriodo})`} value={presupuestoPeriodoArea > 0 ? fmtMoney(presupuestoPeriodoArea) : "Sin presupuesto"} color={C.slate} bg={C.canvas} />
                {presupuestoPeriodoArea > 0 && (
                  <KPI icon={dentroPresupuesto ? "✅" : "⚠️"} label="Presupuesto nómina" value={`${pctPresupuesto.toFixed(0)}%`} color={dentroPresupuesto ? C.green : C.red} bg={dentroPresupuesto ? C.greenBg : C.redBg} sub={dentroPresupuesto ? "✓ Dentro del presupuesto" : "⚠ Se pasó del presupuesto"} />
                )}
                <KPI icon="🚚" label={`Despachado empresa (${etiquetaPeriodo})`} value={fmtMoney(despachadoTotal.monto)} color={C.blue} bg={C.blueBg} sub={`${fmtNum(despachadoTotal.unidades)} und.`} />
                <KPI icon="📊" label="Participación" value={despachadoTotal.monto > 0 ? `${participacionPct.toFixed(2)}%` : "—"} color={C.ink} bg={C.canvas} sub="del despachado total de la empresa" />
                <KPI icon="👕" label="Costo por prenda" value={despachadoTotal.unidades > 0 ? fmtMoney(costoPorPrenda) : "—"} color={C.ink} bg={C.canvas} sub="costo del área por cada unidad despachada" />
              </div>
              {clientesSinClasificarDespachado > 0 && (
                <div style={{ fontSize: 11, color: C.amber }}>⚠ {clientesSinClasificarDespachado} cliente(s) sin clasificar (Facturado/Consignación) en Facturación Clientes — no cuentan todavía en el despachado total.</div>
              )}
            </>
          ) : modoMedicion === "base_dado_por_cumplido" ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 20 }}>
                <KPI icon="🏦" label={`Costo nómina (${etiquetaPeriodo})`} value={fmtMoney(costoAreaApoyo)} color={C.violet} bg={C.violetBg} />
                <KPI icon="💰" label={`Presupuesto (${etiquetaPeriodo})`} value={presupuestoPeriodoArea > 0 ? fmtMoney(presupuestoPeriodoArea) : "Sin presupuesto"} color={C.slate} bg={C.canvas} />
                {presupuestoPeriodoArea > 0 && (
                  <KPI icon={dentroPresupuesto ? "✅" : "⚠️"} label="Presupuesto nómina" value={`${pctPresupuesto.toFixed(0)}%`} color={dentroPresupuesto ? C.green : C.red} bg={dentroPresupuesto ? C.greenBg : C.redBg} sub={dentroPresupuesto ? "✓ Dentro del presupuesto" : "⚠ Se pasó del presupuesto"} />
                )}
                <KPI icon="🧾" label={`Base cobrada (${etiquetaPeriodo})`} value={fmtMoney(baseAdministrativaPeriodo)} color={C.blue} bg={C.blueBg} sub={`${fmtNum(lotesBaseAdministrativaPeriodo)} lote(s) aprobado(s)`} />
                <KPI icon={balanceBaseAdministrativa >= 0 ? "✅" : "⚠️"} label="Balance (Base − Costo)" value={fmtMoney(balanceBaseAdministrativa)} color={balanceBaseAdministrativa >= 0 ? C.green : C.red} bg={balanceBaseAdministrativa >= 0 ? C.greenBg : C.redBg} />
                <KPI icon="📊" label="% Cobertura" value={costoAreaApoyo > 0 ? `${pctCoberturaBaseAdministrativa.toFixed(0)}%` : "—"} color={C.ink} bg={C.canvas} sub="de la nómina del área, cubierta por la Base" />
              </div>
              {!lotesBaseAdministrativaPeriodo && (
                <div style={{ fontSize: 11, color: C.amber }}>⚠ No hay lotes de Dado por Cumplido aprobados con fecha de aprobación en este período.</div>
              )}
            </>
          ) : modoMedicion === "reparto_despacho" ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 20 }}>
                <KPI icon="🏦" label={`Costo nómina (${etiquetaPeriodo})`} value={fmtMoney(costoAreaApoyo)} color={C.violet} bg={C.violetBg} />
                <KPI icon="💰" label={`Presupuesto (${etiquetaPeriodo})`} value={presupuestoPeriodoArea > 0 ? fmtMoney(presupuestoPeriodoArea) : "Sin presupuesto"} color={C.slate} bg={C.canvas} />
                {presupuestoPeriodoArea > 0 && (
                  <KPI icon={dentroPresupuesto ? "✅" : "⚠️"} label="Presupuesto nómina" value={`${pctPresupuesto.toFixed(0)}%`} color={dentroPresupuesto ? C.green : C.red} bg={dentroPresupuesto ? C.greenBg : C.redBg} sub={dentroPresupuesto ? "✓ Dentro del presupuesto" : "⚠ Se pasó del presupuesto"} />
                )}
                <KPI icon="🚚" label={`Valor generado por despacho (${etiquetaPeriodo})`} value={fmtMoney(valorGeneradoDespachoPeriodo)} color={C.blue} bg={C.blueBg} sub={`${fmtNum(lotesRepartoPeriodo)} lote(s) despachado(s), toda la empresa`} />
                <KPI icon="👥" label="% Participación (trabajadores)" value={totalTrabajadoresReparto > 0 ? `${pctParticipacionReparto.toFixed(1)}%` : "—"} color={C.ink} bg={C.canvas} sub={`${fmtNum(trabajadoresEstaAreaReparto)} de ${fmtNum(totalTrabajadoresReparto)} entre las áreas del reparto`} />
                <KPI icon="🧾" label="Valor asignado a esta área" value={fmtMoney(valorAsignadoAreaReparto)} color={C.blue} bg={C.blueBg} />
                <KPI icon={balanceReparto >= 0 ? "✅" : "⚠️"} label="Balance (Asignado − Costo)" value={fmtMoney(balanceReparto)} color={balanceReparto >= 0 ? C.green : C.red} bg={balanceReparto >= 0 ? C.greenBg : C.redBg} />
                <KPI icon="📊" label="% Cobertura" value={costoAreaApoyo > 0 ? `${pctCoberturaReparto.toFixed(0)}%` : "—"} color={C.ink} bg={C.canvas} sub="de la nómina del área, cubierta por lo asignado" />
              </div>
              {areasEnRepartoDespacho.length > 0 && (
                <div style={{ fontSize: 11, color: C.slate, marginBottom: 10 }}>
                  <strong style={{ color: C.ink }}>Áreas en el reparto ({areasEnRepartoDespacho.length}):</strong> {areasEnRepartoDespacho.join(", ")}
                  {totalTrabajadoresReparto > 0 && (
                    <>
                      {" · "}
                      <span onClick={() => setMostrarTrabajadoresReparto(true)} style={{ color: C.blue, fontWeight: 700, cursor: "pointer" }}>
                        👥 Ver los {totalTrabajadoresReparto} trabajadores
                      </span>
                    </>
                  )}
                </div>
              )}
              {mostrarTrabajadoresReparto && (
                <Modal title={`Trabajadores en el reparto (${totalTrabajadoresReparto})`} onClose={() => setMostrarTrabajadoresReparto(false)} width={520}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    {trabajadoresRepartoPorArea.map(({ area, lista }) => (
                      <div key={area}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: area === areaSel ? C.blue : C.ink, marginBottom: 6 }}>
                          {area === areaSel ? "⭐ " : ""}{area} ({lista.length})
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {lista.map((t) => (
                            <span key={t.id} style={{ fontSize: 12, padding: "4px 10px", borderRadius: 20, background: area === areaSel ? C.blueBg : C.canvas, color: C.ink }}>
                              {t.nombre}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </Modal>
              )}
              {totalTrabajadoresReparto === 0 && (
                <div style={{ fontSize: 11, color: C.amber }}>⚠ Ninguna área tiene marcado el modo "Reparto por Despacho" todavía (Nómina → Administrativo → Área Interna) — sin eso no hay entre quién repartir.</div>
              )}
              {!lotesRepartoPeriodo && (
                <div style={{ fontSize: 11, color: C.amber }}>⚠ No hay lotes despachados (marcados como enviados/recibidos en Bodega) con fecha de envío en este período.</div>
              )}
            </>
          ) : (
            <>
              {subirNominaCC && (
                <SubirNominaQuincenaModal db={db} trabajadores={trabajadores} currentUser={currentUser} existentes={nominaQuincenaCC} alias={aliasNominaCC} anioInicial={anioSel} onClose={() => setSubirNominaCC(false)} />
              )}
              {(pidsRealesEnPeriodoCC.length > 0 || soloEstimadoCC || quincenasSinDatosCC > 0) && (
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start", background: soloEstimadoCC ? C.amberBg : C.blueBg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 14px", marginBottom: 14, fontSize: 12.5, color: C.ink, lineHeight: 1.55 }}>
                  <span style={{ fontSize: 16 }}>{soloEstimadoCC ? "⚠️" : "ℹ️"}</span>
                  <span>
                    {soloEstimadoCC ? (
                      <>
                        <b>Cifras estimadas.</b> {etiquetaPeriodo} todavía no tiene quincenas liquidadas en Nómina ni Excel de nómina subido; la ayuda es lo que le falta a cada persona para su garantizado (estimado), no lo que ya se puso. Se vuelve real al liquidar la quincena o subir su Excel.
                      </>
                    ) : (
                      <>
                        <b>{pidsRealesEnPeriodoCC.length} {pidsRealesEnPeriodoCC.length === 1 ? "quincena real" : "quincenas reales"}</b> en {etiquetaPeriodo} (con liquidación en Nómina o Excel subido): {pidsRealesEnPeriodoCC.length <= 12 ? pidsRealesEnPeriodoCC.map(labelQuincenaCC).join(", ") : `${labelQuincenaCC(pidsRealesEnPeriodoCC[0])} … ${labelQuincenaCC(pidsRealesEnPeriodoCC[pidsRealesEnPeriodoCC.length - 1])}`}. Lo garantizado, la ayuda y las horas suman solo esas, y cada persona cuenta solo en las quincenas donde tiene su liquidación o su fila del Excel con ficha (un nombre del Excel sin ficha no suma hasta que se le asigne una).
                        {pidsEstimadosEnPeriodoCC.length > 0 && (
                          <> <b>No suman</b> ({pidsEstimadosEnPeriodoCC.length} sin liquidar ni Excel: {pidsEstimadosEnPeriodoCC.length <= 8 ? pidsEstimadosEnPeriodoCC.map(labelQuincenaCC).join(", ") : `${labelQuincenaCC(pidsEstimadosEnPeriodoCC[0])} …`}) hasta que se liquiden o subas su Excel.</>
                        )}
                        {areaSel && areaSel !== "__lideres_base_admin__" && pidsRealesEnPeriodoCC.some((pid) => !areasRealesPidCC.has(`${areaSel}__${pid}`)) && (
                          <> <b>En {areaSel}</b>, {pidsRealesEnPeriodoCC.filter((pid) => !areasRealesPidCC.has(`${areaSel}__${pid}`)).map(labelQuincenaCC).join(", ")} todavía no tiene liquidación ni Excel del área: se muestra con cifras estimadas.</>
                        )}
                        {primerPidConDatosCC ? <> Nómina tiene datos desde <b>{labelQuincenaCC(primerPidConDatosCC)}</b>.</> : null}
                      </>
                    )}
                  </span>
                </div>
              )}
              {verPorAreaCC && (
                <ResumenAreasCC
                  filas={filasProduccionCC} garantizadoDe={garantizadoDe} etiquetaPeriodo={etiquetaPeriodo}
                  estructura={estructuraCC} pagoPorDias={pagoPorDiasCC} unidadesTerminadas={unidadesTerminadasPeriodo}
                  unidadesDespachadas={unidadesDespachadasPeriodo} unidadesCortadas={unidadesCortadasPeriodo} lotesAprobados={lotesBaseAdministrativaPeriodo}
                  totalAyudaQuincenas={totalAyudaQuincenas} totalCostoIndirecto={totalCostoIndirectoQuincenas}
                  horasPorId={horasPorIdCC} ayudaAdicionalPorId={ayudaAdicionalPorIdCC}
                  hayCausado={filasProduccionCC.some((f) => f.huboCausado)} vista={vistaCC} onVista={setVistaCC}
                  onVerTrabajador={setTrabajadorDetalleAbierto} onExcel={filas.length > 0 ? exportarCentroCostoExcel : null} onDatosCargados={descargarDatosCargadosCC}
                  onSubirNomina={puedeEditarCostos ? () => setSubirNominaCC(true) : null}
                />
              )}
              {!verPorAreaCC && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 24 }}>
                <KPI icon="🚚" label="Unidades despachadas" value={fmtNum(unidadesDespachadasPeriodo)} color={C.green} bg={C.greenBg} sub={`${lotesBaseAdministrativaPeriodo} lotes aprobados en Dado por Cumplido · toda la empresa`} />
                <KPI icon="📦" label="Movimientos de proceso" value={fmtNum(totalUnidades)} color={C.blue} bg={C.blueBg} sub="cada prenda cuenta una vez por cada proceso; no son prendas" />
                <KPI icon="✅" label="Unidades en Terminadas" value={fmtNum(unidadesTerminadasPeriodo)} color={C.amber} bg={C.amberBg} sub="proceso Terminación, toda la empresa" />
                <KPI icon="💵" label="Valor producido" value={fmtMoney(totalValor)} color={C.green} bg={C.greenBg} sub={filas.some((f) => f.huboCausado) ? "🟡 incluye causado sin confirmar" : undefined} />
                <KPI icon="🏦" label={`Costo nómina causado (${etiquetaPeriodo})`} value={fmtMoney(totalCosto)} color={C.violet} bg={C.violetBg} sub={filas.some((f) => f.huboCausado) ? "🟡 incluye causado sin confirmar" : undefined} />
                <KPI icon="💰" label={`Presupuesto (${etiquetaPeriodo})`} value={presupuestoPeriodoArea > 0 ? fmtMoney(presupuestoPeriodoArea) : "Sin presupuesto"} color={C.slate} bg={C.canvas} />
                {presupuestoPeriodoArea > 0 && (
                  <KPI icon={dentroPresupuesto ? "✅" : "⚠️"} label="Presupuesto nómina" value={`${pctPresupuesto.toFixed(0)}%`} color={dentroPresupuesto ? C.green : C.red} bg={dentroPresupuesto ? C.greenBg : C.redBg} sub={dentroPresupuesto ? "✓ Dentro del presupuesto" : "⚠ Se pasó del presupuesto"} />
                )}
                <KPI icon="🆘" label="Total ayudado + costo indirecto" value={fmtMoney(totalSosAyudaMasIndirecto)} color={C.red} bg={C.redBg} sub={`ayuda de nómina ${fmtMoney(totalAyudaQuincenas)} + costo indirecto ${fmtMoney(totalCostoIndirectoQuincenas)} · ${textoAyudados}`} />
                <KPI icon="🩹" label="Ayuda por quincena (Nómina)" value={fmtMoney(totalAyudaQuincenas)} color={C.amber} bg={C.amberBg} sub="lo realmente puesto en Nómina por quincena (Ajuste manual + Ayuda salario mínimo), sin netear -- ver detalle abajo" />
                <KPI icon="📈" label="Total excedente" value={fmtMoney(totalExcedente)} color={C.green} bg={C.greenBg} sub="no se resta" />
                <KPI icon="⏱️" label="Costo indirecto" value={fmtMoney(totalCostoIndirectoQuincenas)} color={C.amber} bg={C.amberBg} sub="horas trabajadas causadas -- no es costo del producto, ver detalle abajo" />
              </div>
              )}
              {detalleQuincenasDestajoCC.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
                  <details style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12 }}>
                    <summary style={{ cursor: "pointer", padding: "12px 16px", fontWeight: 800, fontSize: 13, color: C.ink }}>
                      🩹 Ayuda por quincena (Nómina) ({fmtMoney(totalAyudaQuincenas)}) — clic para ver quién recibió ayuda en cada quincena
                    </summary>
                    <div style={{ padding: "0 16px 16px" }}>
                      {detalleQuincenasDestajoCC.every((q) => q.ayudaDetalle.length === 0) ? (
                        <div style={{ fontSize: 12, color: C.slate, padding: "8px 0" }}>Ninguna quincena de este período necesitó ayuda.</div>
                      ) : (
                        detalleQuincenasDestajoCC.map((q) => (
                          <div key={q.pid} style={{ marginTop: 10 }}>
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: C.slate, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                              {q.label} — Ayuda {fmtMoney(q.ayudaTotal)}
                            </div>
                            <TablaSuave
                              vacio="Nadie necesitó ayuda esta quincena."
                              columnas={[
                                { key: "nombre", label: "Trabajador" },
                                { key: "sueldoEsperado", label: "Sueldo esperado", align: "right", render: (f) => fmtMoney(f.sueldoEsperado) },
                                { key: "valorTotal", label: "Valor total", align: "right", render: (f) => fmtMoney(f.valorTotal) },
                                { key: "diferencia", label: "Diferencia", align: "right", render: (f) => <span style={{ color: C.red, fontWeight: 700 }}>{fmtMoney(f.diferencia)}</span> },
                              ]}
                              filas={q.ayudaDetalle}
                            />
                          </div>
                        ))
                      )}
                    </div>
                  </details>
                  <details style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12 }}>
                    <summary style={{ cursor: "pointer", padding: "12px 16px", fontWeight: 800, fontSize: 13, color: C.ink }}>
                      ⏱️ Costo indirecto por quincena ({fmtMoney(totalCostoIndirectoQuincenas)}) — clic para ver las horas trabajadas causadas en cada quincena
                    </summary>
                    <div style={{ padding: "0 16px 16px" }}>
                      {detalleQuincenasDestajoCC.every((q) => q.costoIndirectoDetalle.length === 0) ? (
                        <div style={{ fontSize: 12, color: C.slate, padding: "8px 0" }}>No hay horas trabajadas causadas en este período.</div>
                      ) : (
                        detalleQuincenasDestajoCC.map((q) => (
                          <div key={q.pid} style={{ marginTop: 10 }}>
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: C.slate, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                              {q.label} — {fmtMoney(q.costoIndirectoTotal)}
                            </div>
                            <TablaSuave
                              vacio="Sin horas trabajadas esta quincena."
                              columnas={[
                                { key: "nombre", label: "Trabajador" },
                                { key: "horas", label: "Horas", align: "right", render: (f) => fmtNum(f.horas) },
                                { key: "valor", label: "Valor", align: "right", render: (f) => fmtMoney(f.valor) },
                              ]}
                              filas={q.costoIndirectoDetalle}
                            />
                          </div>
                        ))
                      )}
                    </div>
                  </details>
                </div>
              )}
              {filas.length > 0 && !verPorAreaCC && (
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
                  <Btn variant="ghost" onClick={exportarCentroCostoExcel}>📥 Descargar Excel</Btn>
                </div>
              )}
              {(!verPorAreaCC || vistaCC === "trabajador") && <Tabla vacio="No hay trabajadores en esta área." columnas={columnas} filas={filas} onRowClick={setTrabajadorDetalleAbierto} />}
              {trabajadorDetalleAbierto && (
                <Modal title={`${trabajadorDetalleAbierto.nombre} — ${etiquetaPeriodo}`} onClose={() => setTrabajadorDetalleAbierto(null)} width={780}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
                    <div style={{ fontSize: 11, color: C.slate }}>
                      {trabajadorDetalleAbierto.area} — {fmtNum(trabajadorDetalleAbierto.unidades)} unidades, {fmtMoney(trabajadorDetalleAbierto.valorProducido)} producidos en total este período.
                    </div>
                    {registrosTrabajadorDetalle.length > 0 && (
                      <Btn variant="ghost" onClick={exportarDetalleTrabajadorExcel}>📥 Descargar Excel</Btn>
                    )}
                  </div>
                  <Tabla
                    vacio="Sin registros de producción en este período."
                    columnas={[
                      { key: "fecha", label: "Fecha", render: (f) => fmtFechaISO(f.fecha) },
                      { key: "numLote", label: "Lote", render: (f) => f.numLote || "—" },
                      { key: "proceso", label: "Proceso" },
                      { key: "referencia", label: "Referencia", render: (f) => f.referencia || "—" },
                      { key: "cantidad", label: "Cantidad", align: "right", render: (f) => fmtNum(f.cantidad) },
                      { key: "total", label: "Total", align: "right", render: (f) => <strong>{fmtMoney(f.total)}</strong> },
                    ]}
                    filas={registrosTrabajadorDetalle}
                  />
                </Modal>
              )}
            </>
          )}
          {areaSel && areaSel !== "__lideres_base_admin__" && (
            <div style={{ marginTop: 28, paddingTop: 24, borderTop: `1.5px solid ${C.border}` }}>
              <div style={{ fontWeight: 900, fontSize: 16, color: C.ink, marginBottom: 4 }}>💵 Costo real total — {areaSel}</div>
              <div style={{ fontSize: 12, color: C.slate, marginBottom: 16, maxWidth: 700 }}>
                Gastos de insumos (facturas digitadas a mano) y ventas registradas de esta área, sumados/comparados con el costo de nómina de arriba, para ver la ganancia real del período ({etiquetaPeriodo}).
              </div>
              {hayDestajoReal && periodosDestajoSeleccionados.length > 0 && filas.some((f) => f.huboCausado) && (
                <div style={{ background: C.amberBg, border: `1px solid ${C.amber}`, borderRadius: 10, padding: "10px 14px", fontSize: 12.5, color: C.ink, marginBottom: 16 }}>
                  🟡 Todavía no confirmas esa quincena en Nómina → Destajo — lo que ves marcado "🟡 causado" es un estimado con lo que lleva registrado hasta hoy (producción, horas, ajustes), no el número definitivo. Va a seguir cambiando hasta que le des "Confirmar y guardar liquidación de la quincena" allá.
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 20 }}>
                <KPI icon="🧵" label={`Costo insumos (${etiquetaPeriodo})`} value={fmtMoney(totalGastosPeriodo)} color={C.amber} bg={C.amberBg} sub={`${gastosPeriodo.length} factura(s)`} onClick={() => setDetalleCostoReal("insumos")} />
                <KPI icon="🏦" label="Costo total (nómina + insumos)" value={fmtMoney(costoTotalConInsumos)} color={C.violet} bg={C.violetBg} onClick={() => setDetalleCostoReal("total")} />
                <KPI icon="🧾" label={`Ventas (${etiquetaPeriodo})`} value={fmtMoney(totalVentasCentroCostoPeriodo)} color={C.blue} bg={C.blueBg} sub={`${ventasCentroCostoPeriodo.length} venta(s)`} onClick={() => setDetalleCostoReal("ventas")} />
                <KPI icon={balanceRealConVentas >= 0 ? "✅" : "⚠️"} label="Ganancia real (Ventas − Costo total)" value={fmtMoney(balanceRealConVentas)} color={balanceRealConVentas >= 0 ? C.green : C.red} bg={balanceRealConVentas >= 0 ? C.greenBg : C.redBg} onClick={() => setDetalleCostoReal("ganancia")} />
              </div>
              {modoMedicion === "destajo" && (
                <div style={{ marginBottom: 16 }}>
                  <Btn small variant="ghost" onClick={() => setDetalleNominaAbierto(true)}>🔍 ¿De dónde sale la nómina?</Btn>
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
                <TarjetaCC
                  icono="🧵"
                  titulo="Gastos — facturas de insumos"
                  subtitulo={`Lo que se compró en el período (${etiquetaPeriodo}) para producir`}
                  chip={`${fmtMoney(totalGastosPeriodo)} · ${gastosPeriodo.length} factura(s)`}
                  chipBg={C.amberBg}
                  chipColor={C.amber}
                  acciones={puedeEditar ? (
                    <>
                      <input ref={excelGastosInputRef} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={handleExcelGastos} />
                      <AccionGrande principal icono="✍️" titulo="Agregar gasto" detalle="Escribir una factura a mano" onClick={abrirNuevoGasto} />
                      <AccionGrande icono="📥" titulo="Traer de Busint" detalle="Repuestos de maquila e hilazas, con casillas" onClick={() => setTraerGastosAbierto(true)} />
                      <AccionGrande icono="📤" titulo={cargandoExcelGastos ? "Cargando..." : "Cargar Excel"} detalle="Columnas: Proveedor, N° Factura, Monto, Fecha" onClick={() => excelGastosInputRef.current?.click()} disabled={cargandoExcelGastos} />
                    </>
                  ) : null}
                >
                  {resultadoExcelGastos && (
                    <div style={{ fontSize: 11.5, marginBottom: 10, padding: "8px 12px", borderRadius: 8, background: resultadoExcelGastos.error ? C.redBg : C.greenBg, color: resultadoExcelGastos.error ? C.red : C.green, fontWeight: 600 }}>
                      {resultadoExcelGastos.error
                        ? `⚠ ${resultadoExcelGastos.error}`
                        : `✓ ${resultadoExcelGastos.importados} gasto(s) importado(s) de ${resultadoExcelGastos.total} fila(s)${resultadoExcelGastos.saltados ? ` -- ${resultadoExcelGastos.saltados} se saltaron (fila incompleta o mes ya cerrado)` : ""}.`}
                    </div>
                  )}
                  <Tabla
                    vacio="Sin gastos digitados en este período."
                    columnas={[
                      { key: "fecha", label: "Fecha", render: (g) => fmtFechaISO(g.fecha) },
                      { key: "proveedor", label: "Proveedor" },
                      { key: "numeroFactura", label: "N° Factura" },
                      { key: "monto", label: "Monto", align: "right", render: (g) => fmtMoney(g.monto) },
                      { key: "factura", label: "", render: (g) => (g.facturaUrl ? <a href={g.facturaUrl} target="_blank" rel="noreferrer" style={{ color: C.blue, fontWeight: 700, fontSize: 12 }}>📎 Ver</a> : null) },
                      colOrigenCC, { key: "acciones", label: "", align: "right", render: (g) => (puedeEditar ? <Btn small variant="danger" onClick={() => borrarGasto(g)}>🗑</Btn> : null) },
                    ]}
                    filas={gastosPeriodo}
                  />
                </TarjetaCC>
                <TarjetaCC
                  icono="🧾"
                  titulo="Ventas — servicios entregados"
                  subtitulo={`Lo que se cobró en el período (${etiquetaPeriodo}), por tipo de servicio`}
                  chip={`${fmtMoney(totalVentasCentroCostoPeriodo)} · ${ventasCentroCostoPeriodo.length} venta(s)`}
                  chipBg={C.blueBg}
                  chipColor={C.blue}
                  acciones={puedeEditar ? (
                    <>
                      <AccionGrande principal icono="✍️" titulo="Agregar venta" detalle="Escribir una venta a mano" onClick={abrirNuevaVenta} />
                      <AccionGrande icono="📥" titulo="Traer lotes" detalle="Entradas de Planta, con el servicio de cada lote" onClick={() => setTraerLotesAbierto(true)} />
                    </>
                  ) : null}
                >
                  {ventasPorServicio.length > 0 && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                      {ventasPorServicio.map((g) => (
                        <div key={g.servicio} title={`${g.lineas} línea(s) de venta`} style={{ padding: "6px 10px", borderRadius: 8, border: `1px solid ${g.servicio === SIN_SERVICIO ? C.amber : C.border}`, background: g.servicio === SIN_SERVICIO ? C.amberBg : C.white, fontSize: 12, lineHeight: 1.35 }}>
                          <div style={{ fontWeight: 800, color: g.servicio === SIN_SERVICIO ? C.amber : C.ink }}>{g.etiqueta}</div>
                          <div style={{ color: C.slate }}><strong style={{ color: C.ink }}>{fmtMoney(g.ventas)}</strong> · {fmtNum(g.unidades)} und</div>
                        </div>
                      ))}
                      {ventasPorServicio.some((g) => g.servicio === SIN_SERVICIO) && (
                        <div style={{ fontSize: 11.5, color: C.amber, alignSelf: "center", maxWidth: 260 }}>Hay ventas «Sin tipo»: escoge su servicio en la tabla.</div>
                      )}
                    </div>
                  )}
                  <Tabla
                    vacio="Sin ventas digitadas en este período."
                    columnas={[
                      { key: "fecha", label: "Fecha", render: (v) => fmtFechaISO(v.fecha) },
                      { key: "referencia", label: "Ref" },
                      { key: "lote", label: "Lote" },
                      { key: "cliente", label: "Cliente" },
                      colServicioVenta,
                      { key: "cantidad", label: "Cant.", align: "right", render: (v) => fmtNum(v.cantidad) },
                      { key: "precio", label: "Precio", align: "right", render: (v) => fmtMoney(v.precio) },
                      { key: "total", label: "Total", align: "right", render: (v) => <strong>{fmtMoney(v.total)}</strong> },
                      { key: "factura", label: "", render: (v) => (v.facturaUrl ? <a href={v.facturaUrl} target="_blank" rel="noreferrer" style={{ color: C.blue, fontWeight: 700, fontSize: 12 }}>📎 Ver</a> : null) },
                      colOrigenCC, { key: "acciones", label: "", align: "right", render: (v) => (puedeEditar ? <Btn small variant="danger" onClick={() => borrarVenta(v)}>🗑</Btn> : null) },
                    ]}
                    filas={ventasCentroCostoPeriodo}
                  />
                </TarjetaCC>
              </div>
            </div>
          )}
          {areaSel && String(areaSel).trim().toUpperCase() === "MAQUILA" && (
            <HistorialAnualMaquila area={areaSel} ventasCC={ventasCentroCosto} gastosCC={gastosCentroCosto} puedeCargar={!!isAdmin && puedeEditar} currentUser={currentUser} />
          )}
          {areaSel && areaSel !== "__lideres_base_admin__" && (
            <div style={{ marginTop: 28, paddingTop: 24, borderTop: `1.5px solid ${C.border}` }}>
              <div style={{ fontWeight: 900, fontSize: 16, color: C.ink, marginBottom: 4 }}>📚 Historial de Facturas y Ventas — {areaSel}</div>
              <div style={{ fontSize: 12, color: C.slate, marginBottom: 16, maxWidth: 700 }}>
                Clic en un mes para ver el detalle. "Cerrar mes" congela sus totales de Gastos/Ventas/Balance (el costo de nómina sigue viniendo en vivo del período elegido arriba).
              </div>
              {!mesesHistorial.length && <div style={{ fontSize: 13, color: C.slate }}>Todavía no hay gastos ni ventas digitados para esta área.</div>}
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {mesesHistorial.map((clave) => {
                  const d = datosDelMesHistorial(clave);
                  const abierto = mesHistorialAbierto === clave;
                  return (
                    <div key={clave} style={{ border: `1.5px solid ${C.border}`, borderRadius: 12, overflow: "hidden", background: C.white }}>
                      <div
                        onClick={() => setMesHistorialAbierto(abierto ? null : clave)}
                        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, padding: "12px 16px", cursor: "pointer", background: abierto ? C.canvas : C.white, flexWrap: "wrap" }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ display: "inline-block", transition: "transform .15s", transform: abierto ? "rotate(90deg)" : "none" }}>▶</span>
                          <span style={{ fontWeight: 800, fontSize: 14, color: C.ink }}>{nombreMesHistorial(clave)}</span>
                          {d.cierre && <span style={{ fontSize: 11, fontWeight: 700, color: C.violet, background: C.violetBg, padding: "2px 8px", borderRadius: 6 }}>🔒 Cerrado</span>}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 12.5, flexWrap: "wrap" }}>
                          <span style={{ color: C.slate }}>Gastos: <strong style={{ color: C.ink }}>{fmtMoney(d.totalGastos)}</strong></span>
                          <span style={{ color: C.slate }}>Ventas: <strong style={{ color: C.ink }}>{fmtMoney(d.totalVentas)}</strong></span>
                          <span style={{ color: d.balance >= 0 ? C.green : C.red, fontWeight: 800 }}>{fmtMoney(d.balance)}</span>
                        </div>
                      </div>
                      {abierto && (
                        <div onClick={(e) => e.stopPropagation()} style={{ padding: 16, borderTop: `1px solid ${C.border}` }}>
                          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 14 }}>
                            {d.cierre ? (
                              isAdmin && <Btn small variant="secondary" onClick={() => reabrirMes(d.cierre.id)}>Reabrir mes</Btn>
                            ) : (
                              puedeEditar && <Btn small onClick={() => cerrarMes(clave, d)}>🔒 Cerrar mes</Btn>
                            )}
                          </div>
                          {d.cierre && (
                            <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 14 }}>
                              Cerrado por {d.cierre.cerradoPor || "—"} el {new Date(d.cierre.cerradoEn).toLocaleString("es-CO")}.
                            </div>
                          )}
                          <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                            <div style={{ flex: "1 1 380px" }}>
                              <div style={{ fontWeight: 800, fontSize: 12.5, color: C.ink, marginBottom: 8 }}>Gastos</div>
                              <Tabla
                                vacio="Sin gastos este mes."
                                columnas={[
                                  { key: "fecha", label: "Fecha", render: (g) => fmtFechaISO(g.fecha) },
                                  { key: "proveedor", label: "Proveedor" },
                                  { key: "numeroFactura", label: "N° Factura" },
                                  { key: "monto", label: "Monto", align: "right", render: (g) => fmtMoney(g.monto) },
                                  { key: "factura", label: "", render: (g) => (g.facturaUrl ? <a href={g.facturaUrl} target="_blank" rel="noreferrer" style={{ color: C.blue, fontWeight: 700, fontSize: 12 }}>📎 Ver</a> : null) },
                                  colOrigenCC, { key: "acciones", label: "", align: "right", render: (g) => (puedeEditar ? <Btn small variant="danger" onClick={() => borrarGasto(g)}>🗑</Btn> : null) },
                                ]}
                                filas={d.gastos}
                              />
                            </div>
                            <div style={{ flex: "1 1 460px" }}>
                              <div style={{ fontWeight: 800, fontSize: 12.5, color: C.ink, marginBottom: 8 }}>Ventas</div>
                              <Tabla
                                vacio="Sin ventas este mes."
                                columnas={[
                                  { key: "fecha", label: "Fecha", render: (v) => fmtFechaISO(v.fecha) },
                                  { key: "referencia", label: "Ref" },
                                  { key: "cliente", label: "Cliente" },
                                  colServicioVenta,
                                  { key: "total", label: "Total", align: "right", render: (v) => <strong>{fmtMoney(v.total)}</strong> },
                                  { key: "factura", label: "", render: (v) => (v.facturaUrl ? <a href={v.facturaUrl} target="_blank" rel="noreferrer" style={{ color: C.blue, fontWeight: 700, fontSize: 12 }}>📎 Ver</a> : null) },
                                  colOrigenCC, { key: "acciones", label: "", align: "right", render: (v) => (puedeEditar ? <Btn small variant="danger" onClick={() => borrarVenta(v)}>🗑</Btn> : null) },
                                ]}
                                filas={d.ventas}
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {!soloCostoReal && areaSel && areaSel !== "__lideres_base_admin__" && hayDestajoReal && (
            <div style={{ marginTop: 28, paddingTop: 24, borderTop: `1.5px solid ${C.border}` }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4, flexWrap: "wrap", gap: 10 }}>
                <div style={{ fontWeight: 900, fontSize: 16, color: C.ink }}>🆘 Ranking — Ayuda salario mínimo garantizado ({anioRanking})</div>
                <input type="number" value={anioRanking} onChange={(e) => setAnioRanking(Number(e.target.value))} style={{ width: 90, padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
              </div>
              <div style={{ fontSize: 12, color: C.slate, marginBottom: 16, maxWidth: 700 }}>
                A qué trabajadores de esta área se les ha ayudado más con el salario mínimo garantizado durante el año — incluye trabajadores que ya quedaron inactivos.
              </div>
              <Tabla
                vacio="Sin ayudas de salario mínimo registradas para esta área en el año elegido."
                columnas={[
                  { key: "nombre", label: "Trabajador" },
                  { key: "activo", label: "Estado", render: (r) => <span style={{ fontSize: 11, fontWeight: 700, color: r.activo ? C.green : C.slate, background: r.activo ? C.greenBg : C.canvas, padding: "2px 8px", borderRadius: 6 }}>{r.activo ? "Activo" : "Inactivo"}</span> },
                  { key: "quincenas", label: "Quincenas ayudado", align: "right", render: (r) => fmtNum(r.quincenas) },
                  { key: "totalAyuda", label: "Total ayudado", align: "right", render: (r) => <strong>{fmtMoney(r.totalAyuda)}</strong> },
                ]}
                filas={rankingAyudas}
              />
            </div>
          )}
          {gastoModalAbierto && (() => {
            const txtProv = quitarTildesProv(gastoForm.proveedor);
            const sugeridos = proveedoresSugeridos.filter((n) => quitarTildesProv(n) !== txtProv && quitarTildesProv(n).includes(txtProv)).slice(0, 6);
            const mesCerrado = !!cierreDe(gastoForm.fecha);
            const duplicado = !!gastoForm.numeroFactura.trim() && (gastosCentroCosto || []).some((g) => g.area === areaSel && quitarTildesProv(g.proveedor) === txtProv && quitarTildesProv(g.numeroFactura) === quitarTildesProv(gastoForm.numeroFactura));
            const valido = !!gastoForm.proveedor.trim() && !!Number(gastoForm.monto) && !mesCerrado;
            return (
              <PanelLateral
                titulo="✍️ Nuevo gasto"
                subtitulo={`Se guarda en ${areaSel} · factura de insumos`}
                onClose={() => setGastoModalAbierto(false)}
                pie={(
                  <>
                    <Btn variant="secondary" onClick={() => setGastoModalAbierto(false)}>Cancelar</Btn>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <Btn variant="secondary" onClick={() => guardarGastoForm(true)} disabled={!valido || subiendoArchivo}>Guardar y agregar otro</Btn>
                      <Btn variant="success" onClick={() => guardarGastoForm(false)} disabled={!valido || subiendoArchivo}>{subiendoArchivo ? "Guardando..." : "Guardar"}</Btn>
                    </div>
                  </>
                )}
              >
                {avisoPanel && <div style={{ padding: "9px 12px", borderRadius: 8, background: C.greenBg, color: C.green, fontSize: 12.5, fontWeight: 700 }}>✓ {avisoPanel}</div>}
                <SeccionPanel>1 · ¿A quién se le compró?</SeccionPanel>
                <CampoPanel label="Proveedor" hint={sugeridos.length ? "Toca un proveedor que ya usaste para llenarlo." : undefined}>
                  <input autoFocus value={gastoForm.proveedor} onChange={(e) => setGastoForm((f) => ({ ...f, proveedor: e.target.value }))} placeholder="Ej: Coats, Hilos XYZ..." style={estiloInputPanel} />
                  {sugeridos.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 7 }}>
                      {sugeridos.map((n) => <button key={n} type="button" onClick={() => setGastoForm((f) => ({ ...f, proveedor: n }))} style={{ border: `1px solid ${C.border}`, background: C.canvas, borderRadius: 99, padding: "4px 10px", fontSize: 11.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", color: C.ink }}>{n}</button>)}
                    </div>
                  )}
                </CampoPanel>
                <SeccionPanel>2 · La factura</SeccionPanel>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <CampoPanel label="N° de factura"><input value={gastoForm.numeroFactura} onChange={(e) => setGastoForm((f) => ({ ...f, numeroFactura: e.target.value }))} placeholder="Ej: FV-20418" style={estiloInputPanel} /></CampoPanel>
                  <CampoPanel label="Fecha de la factura"><input type="date" value={gastoForm.fecha} onChange={(e) => setGastoForm((f) => ({ ...f, fecha: e.target.value }))} style={estiloInputPanel} /></CampoPanel>
                </div>
                {duplicado && <div style={{ padding: "8px 12px", borderRadius: 8, background: C.amberBg, color: C.amber, fontSize: 12, fontWeight: 600 }}>⚠ Ya hay un gasto con este proveedor y este N° de factura.</div>}
                {mesCerrado && <div style={{ padding: "8px 12px", borderRadius: 8, background: C.redBg, color: C.red, fontSize: 12, fontWeight: 600 }}>🔒 Ese mes ya está cerrado en Centro de Costo: pide a un administrador que lo reabra en el Historial.</div>}
                <CampoPanel label="Valor total" hint="Con el IVA incluido, tal como sale en la factura.">
                  <InputValorPanel value={gastoForm.monto} onChange={(v) => setGastoForm((f) => ({ ...f, monto: v }))} />
                </CampoPanel>
                <SeccionPanel>3 · Soporte (opcional)</SeccionPanel>
                <ZonaArchivoPanel archivo={gastoArchivoFile} onChange={setGastoArchivoFile} />
              </PanelLateral>
            );
          })()}
          {detalleCostoReal && areaSel && (
            <DetalleCostoRealModal
              tipo={detalleCostoReal}
              onClose={() => setDetalleCostoReal(null)}
              onIr={(destino) => { if (destino === "nomina") { setDetalleCostoReal(null); setDetalleNominaAbierto(true); } else setDetalleCostoReal(destino); }}
              etiquetaPeriodo={etiquetaPeriodo}
              gastos={gastosPeriodo}
              ventas={ventasCentroCostoPeriodo}
              ventasPorServicio={ventasPorServicio}
              totalGastos={totalGastosPeriodo}
              totalVentas={totalVentasCentroCostoPeriodo}
              costoNomina={costoNominaParaTotal}
              costoTotal={costoTotalConInsumos}
              balance={balanceRealConVentas}
              puedeVerNomina={modoMedicion === "destajo"}
            />
          )}
          {detalleNominaAbierto && areaSel && (
            <DetalleCostoNominaModal
              filas={detalleCostoNominaCompleto}
              totalTarjeta={costoNominaParaTotal}
              area={areaSel}
              etiquetaPeriodo={etiquetaPeriodo}
              mostrarNombres={!soloCostoReal}
              puedeVerFijos={!!isAdmin}
              onClose={() => setDetalleNominaAbierto(false)}
            />
          )}
          {traerGastosAbierto && puedeEditar && areaSel && (
            <TraerGastosBusintModal
              area={areaSel}
              gastosExistentes={gastosArea}
              rangoInicial={rangoDelPeriodo({ periodo, fechaDia, mesSel, anioSel, quincenaSel, fechaRangoInicio, fechaRangoFin })}
              cierreDe={cierreDe}
              currentUser={currentUser}
              onClose={() => setTraerGastosAbierto(false)}
            />
          )}
          {traerLotesAbierto && puedeEditar && areaSel && (
            <TraerLotesVentasModal
              area={areaSel}
              ventasExistentes={ventasAreaTodas}
              rangoInicial={rangoDelPeriodo({ periodo, fechaDia, mesSel, anioSel, quincenaSel, fechaRangoInicio, fechaRangoFin })}
              cierreDe={cierreDe}
              currentUser={currentUser}
              onClose={() => setTraerLotesAbierto(false)}
            />
          )}
          {ventaModalAbierto && (() => {
            const mesCerrado = !!cierreDe(ventaForm.fecha);
            const valido = !!ventaForm.referencia.trim() && !!Number(ventaForm.total) && servicioValido(ventaForm.servicio) && !mesCerrado;
            const recalcular = (f, campo, v) => {
              const n = { ...f, [campo]: v };
              if (!n.totalManual) { const t = Math.round((Number(n.cantidad) || 0) * (Number(n.precio) || 0)); n.total = t ? String(t) : ""; }
              return n;
            };
            return (
              <PanelLateral
                titulo="✍️ Nueva venta"
                subtitulo={`Se guarda en ${areaSel} · una venta por cada servicio del lote`}
                onClose={() => setVentaModalAbierto(false)}
                pie={(
                  <>
                    <Btn variant="secondary" onClick={() => setVentaModalAbierto(false)}>Cancelar</Btn>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <Btn variant="secondary" onClick={() => guardarVentaForm(true)} disabled={!valido || subiendoArchivo}>Guardar y agregar otra</Btn>
                      <Btn variant="success" onClick={() => guardarVentaForm(false)} disabled={!valido || subiendoArchivo}>{subiendoArchivo ? "Guardando..." : "Guardar"}</Btn>
                    </div>
                  </>
                )}
              >
                {avisoPanel && <div style={{ padding: "9px 12px", borderRadius: 8, background: C.greenBg, color: C.green, fontSize: 12.5, fontWeight: 700 }}>✓ {avisoPanel}</div>}
                <SeccionPanel>1 · ¿Qué servicio es?</SeccionPanel>
                <CampoPanel label="Servicio" hint="Si el lote lleva más de un servicio, agrega una venta por cada uno.">
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {SERVICIOS_VENTA.map((x) => {
                      const on = ventaForm.servicio === x.id;
                      return <button key={x.id} type="button" onClick={() => setVentaForm((f) => ({ ...f, servicio: x.id }))} style={{ padding: "8px 14px", borderRadius: 10, border: `1.5px solid ${on ? C.ink : C.border}`, background: on ? C.ink : C.white, color: on ? C.white : C.ink, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>{x.label}</button>;
                    })}
                  </div>
                </CampoPanel>
                <SeccionPanel>2 · El lote</SeccionPanel>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <CampoPanel label="Referencia"><input autoFocus value={ventaForm.referencia} onChange={(e) => setVentaForm((f) => ({ ...f, referencia: e.target.value }))} style={estiloInputPanel} /></CampoPanel>
                  <CampoPanel label="Lote"><input value={ventaForm.lote} onChange={(e) => setVentaForm((f) => ({ ...f, lote: e.target.value }))} style={estiloInputPanel} /></CampoPanel>
                  <CampoPanel label="Cliente"><input value={ventaForm.cliente} onChange={(e) => setVentaForm((f) => ({ ...f, cliente: e.target.value }))} style={estiloInputPanel} /></CampoPanel>
                  <CampoPanel label="Fecha"><input type="date" value={ventaForm.fecha} onChange={(e) => setVentaForm((f) => ({ ...f, fecha: e.target.value }))} style={estiloInputPanel} /></CampoPanel>
                </div>
                {mesCerrado && <div style={{ padding: "8px 12px", borderRadius: 8, background: C.redBg, color: C.red, fontSize: 12, fontWeight: 600 }}>🔒 Ese mes ya está cerrado en Centro de Costo: pide a un administrador que lo reabra en el Historial.</div>}
                <SeccionPanel>3 · Cantidad y precio</SeccionPanel>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <CampoPanel label="Cantidad (unidades)"><input type="number" value={ventaForm.cantidad} onChange={(e) => setVentaForm((f) => recalcular(f, "cantidad", e.target.value))} style={estiloInputPanel} /></CampoPanel>
                  <CampoPanel label="Precio por unidad"><input inputMode="numeric" value={ventaForm.precio ? `$ ${Number(ventaForm.precio).toLocaleString("es-CO")}` : ""} placeholder="$ 0" onChange={(e) => setVentaForm((f) => recalcular(f, "precio", e.target.value.replace(/\D/g, "")))} style={estiloInputPanel} /></CampoPanel>
                </div>
                <CampoPanel label="Valor total" hint={ventaForm.totalManual ? "Valor escrito a mano." : "Se calcula con cantidad × precio; puedes corregirlo."}>
                  <InputValorPanel value={ventaForm.total} onChange={(v) => setVentaForm((f) => (v === "" ? recalcular({ ...f, totalManual: false }, "total", "") : { ...f, total: v, totalManual: true }))} />
                </CampoPanel>
                <SeccionPanel>4 · Soporte (opcional)</SeccionPanel>
                <ZonaArchivoPanel archivo={ventaArchivoFile} onChange={setVentaArchivoFile} />
              </PanelLateral>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
// ─── ESTADÍSTICAS (Planeación) ─────────────────────────────────────────────
// Pedido explícito de Fredy (2026-08-31): cumplimiento de las
// programaciones de TODOS los líderes/procesos (reutiliza estadoProgramacion
// y getMovimientosProcesoBusintBD, ya construidos para Programador de
// Procesos, pero sin filtrar por "mis procesos" — acá se ve todo) y volumen
// de producción por proceso + inventario pendiente por planta/taller.
function EstadisticasPlaneacionView({ programaciones, produccion, lotesActivos, movimientos, cargandoMovimientos, onActualizarMovimientos }) {
  const [mesSel, setMesSel] = useState(new Date().getMonth() + 1);
  const [anioSel, setAnioSel] = useState(new Date().getFullYear());
  const lookupEntradas = useMemo(() => {
    const m = new Map();
    (movimientos?.entradas || []).forEach((r) => m.set(`${r.numLote}||${r.proceso}`, r));
    return m;
  }, [movimientos]);
  const lookupSalidas = useMemo(() => {
    const m = new Map();
    (movimientos?.salidas || []).forEach((r) => m.set(`${r.numLote}||${r.proceso}`, r));
    return m;
  }, [movimientos]);
  const programacionesConEstado = useMemo(() => {
    return (programaciones || []).map((p) => {
      const clave = `${p.numLote}||${p.proceso}`;
      return { ...p, estado: estadoProgramacion(p.fechaProgramada, lookupEntradas.get(clave), lookupSalidas.get(clave)) };
    });
  }, [programaciones, lookupEntradas, lookupSalidas]);
  function agruparEstado(campo) {
    const m = new Map();
    programacionesConEstado.forEach((p) => {
      const key = p[campo] || "(sin dato)";
      if (!m.has(key)) m.set(key, { clave: key, cumplidos: 0, vencidos: 0, pendientes: 0, total: 0 });
      const acc = m.get(key);
      acc.total++;
      if (p.estado === "CUMPLIDO") acc.cumplidos++;
      else if (p.estado === "VENCIDO") acc.vencidos++;
      else acc.pendientes++;
    });
    return [...m.values()].sort((a, b) => b.total - a.total);
  }
  const porLider = useMemo(() => agruparEstado("liderNombre"), [programacionesConEstado]);
  const porProcesoCumpl = useMemo(() => agruparEstado("proceso"), [programacionesConEstado]);
  const produccionMes = useMemo(
    () => (produccion || []).filter((p) => (p.fecha || "").slice(0, 7) === `${anioSel}-${String(mesSel).padStart(2, "0")}`),
    [produccion, mesSel, anioSel]
  );
  const porProcesoVolumen = useMemo(() => {
    const m = new Map();
    produccionMes.forEach((p) => {
      const key = p.proceso || "(sin proceso)";
      if (!m.has(key)) m.set(key, { proceso: key, unidades: 0, valor: 0 });
      const acc = m.get(key);
      acc.unidades += Number(p.cantidad) || 0;
      acc.valor += Number(p.total) || 0;
    });
    return [...m.values()].sort((a, b) => b.unidades - a.unidades);
  }, [produccionMes]);
  const porPlanta = useMemo(() => {
    const m = new Map();
    (lotesActivos || []).forEach((l) => (l.procesos || []).forEach((p) => {
      if (!(p.inventario > 0)) return;
      const key = p.planta || "(sin planta)";
      if (!m.has(key)) m.set(key, { planta: key, unidades: 0 });
      m.get(key).unidades += Number(p.inventario) || 0;
    }));
    return [...m.values()].sort((a, b) => b.unidades - a.unidades);
  }, [lotesActivos]);
  const columnasEstado = (primeraLabel, primeraKey) => [
    { key: primeraKey, label: primeraLabel, render: (f) => f.clave },
    { key: "total", label: "Programados", align: "right" },
    { key: "cumplidos", label: "Cumplidos", align: "right", render: (f) => <span style={{ color: C.green, fontWeight: 700 }}>{f.cumplidos}</span> },
    { key: "vencidos", label: "Vencidos", align: "right", render: (f) => <span style={{ color: C.red, fontWeight: 700 }}>{f.vencidos}</span> },
    { key: "pendientes", label: "Pendientes", align: "right", render: (f) => <span style={{ color: C.blue, fontWeight: 700 }}>{f.pendientes}</span> },
  ];
  const columnasVolumenProceso = [
    { key: "proceso", label: "Proceso" },
    { key: "unidades", label: "Unidades producidas", align: "right", render: (f) => fmtNum(f.unidades) },
    { key: "valor", label: "Valor producido", align: "right", render: (f) => fmtMoney(f.valor) },
  ];
  const columnasVolumenPlanta = [
    { key: "planta", label: "Planta/Taller" },
    { key: "unidades", label: "Pendiente (inventario)", align: "right", render: (f) => fmtNum(f.unidades) },
  ];
  // (2026-09-04, a pedido de Fredy) Clic en una fila de cualquiera de las
  // 4 tablas de arriba abre en una ventana aparte el detalle concreto que
  // arma ese total.
  const [detalle, setDetalle] = useState(null);
  const detalleFilas = useMemo(() => {
    if (!detalle) return [];
    if (detalle.tipo === "lider") {
      return programacionesConEstado.filter((p) => (p.liderNombre || "(sin dato)") === detalle.clave);
    }
    if (detalle.tipo === "proceso_cumpl") {
      return programacionesConEstado.filter((p) => (p.proceso || "(sin dato)") === detalle.clave);
    }
    if (detalle.tipo === "proceso_volumen") {
      return produccionMes.filter((p) => (p.proceso || "(sin proceso)") === detalle.clave);
    }
    if (detalle.tipo === "planta") {
      const filasPlanta = [];
      (lotesActivos || []).forEach((l) => (l.procesos || []).forEach((p) => {
        if (!(p.inventario > 0)) return;
        if ((p.planta || "(sin planta)") !== detalle.clave) return;
        filasPlanta.push({ numLote: l.numLote, referencia: l.referencia, proceso: p.nombre, inventario: p.inventario });
      }));
      return filasPlanta.sort((a, b) => (Number(b.inventario) || 0) - (Number(a.inventario) || 0));
    }
    return [];
  }, [detalle, programacionesConEstado, produccionMes, lotesActivos]);
  const detalleTitulo = !detalle
    ? ""
    : detalle.tipo === "lider" ? `Líder: ${detalle.clave}`
    : detalle.tipo === "proceso_cumpl" ? `Proceso: ${detalle.clave}`
    : detalle.tipo === "proceso_volumen" ? `Producción — ${detalle.clave} (${MESES_CORTOS[mesSel - 1]} ${anioSel})`
    : `Planta/Taller: ${detalle.clave}`;
  const columnasDetalleProgramacion = [
    { key: "numLote", label: "Lote" },
    { key: "referencia", label: "Referencia", render: (f) => f.referencia || "—" },
    { key: "proceso", label: "Proceso" },
    { key: "liderNombre", label: "Líder", render: (f) => f.liderNombre || "—" },
    { key: "trabajadorNombre", label: "Trabajador", render: (f) => f.trabajadorNombre || "—" },
    { key: "fechaProgramada", label: "Programado para", render: (f) => fmtFechaISO(f.fechaProgramada) },
    { key: "estado", label: "Estado", render: (f) => <EstadoBadge estado={f.estado} /> },
  ];
  const columnasDetalleProduccion = [
    { key: "fecha", label: "Fecha", render: (f) => fmtFechaISO(f.fecha) },
    { key: "numLote", label: "Lote", render: (f) => f.numLote || "—" },
    { key: "trabajadorNombre", label: "Trabajador", render: (f) => f.trabajadorNombre || "—" },
    { key: "cantidad", label: "Cantidad", align: "right", render: (f) => fmtNum(f.cantidad) },
    { key: "total", label: "Total", align: "right", render: (f) => <strong>{fmtMoney(f.total)}</strong> },
  ];
  const columnasDetallePlanta = [
    { key: "numLote", label: "Lote" },
    { key: "referencia", label: "Referencia", render: (f) => f.referencia || "—" },
    { key: "proceso", label: "Proceso" },
    { key: "inventario", label: "Pendiente", align: "right", render: (f) => fmtNum(f.inventario) },
  ];
  const totalCumplidos = programacionesConEstado.filter((p) => p.estado === "CUMPLIDO").length;
  const totalVencidos = programacionesConEstado.filter((p) => p.estado === "VENCIDO").length;
  const totalPendientes = programacionesConEstado.filter((p) => p.estado === "PROGRAMADO").length;
  return (
    <div>
      <div style={{ marginBottom: 22, display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>📈 Estadísticas — Planeación</h2>
          <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>Cumplimiento de las programaciones de los líderes de área, y volumen de producción/inventario.</p>
        </div>
        <Btn variant="ghost" onClick={onActualizarMovimientos} disabled={cargandoMovimientos}>
          {cargandoMovimientos ? "Consultando Busint..." : "🔄 Actualizar cumplimiento"}
        </Btn>
      </div>
      {!movimientos && (
        <div style={{ fontSize: 11, color: C.amber, marginBottom: 14 }}>Todavía no has consultado el cumplimiento contra Busint en esta sesión — dale a "Actualizar cumplimiento" para ver Cumplido/Vencido real.</div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 24 }}>
        <KPI icon="📋" label="Total programados" value={programacionesConEstado.length} color={C.blue} bg={C.blueBg} />
        <KPI icon="✅" label="Cumplidos" value={totalCumplidos} color={C.green} bg={C.greenBg} />
        <KPI icon="⚠️" label="Vencidos" value={totalVencidos} color={C.red} bg={C.redBg} />
        <KPI icon="⏳" label="Pendientes" value={totalPendientes} color={C.amber} bg={C.amberBg} />
      </div>
      <div style={{ marginBottom: 28 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 10 }}>Cumplimiento por líder</div>
        <Tabla vacio="Todavía no hay programaciones registradas." columnas={columnasEstado("Líder", "clave")} filas={porLider} onRowClick={(f) => setDetalle({ tipo: "lider", clave: f.clave })} />
      </div>
      <div style={{ marginBottom: 28 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 10 }}>Cumplimiento por proceso</div>
        <Tabla vacio="Todavía no hay programaciones registradas." columnas={columnasEstado("Proceso", "clave")} filas={porProcesoCumpl} onRowClick={(f) => setDetalle({ tipo: "proceso_cumpl", clave: f.clave })} />
      </div>
      <div style={{ marginBottom: 12, display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink }}>Producción registrada por proceso</div>
        <select value={mesSel} onChange={(e) => setMesSel(Number(e.target.value))} style={{ padding: "5px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }}>
          {MESES_CORTOS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
        </select>
        <input type="number" value={anioSel} onChange={(e) => setAnioSel(Number(e.target.value))} style={{ width: 80, padding: "5px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }} />
      </div>
      <div style={{ marginBottom: 28 }}>
        <Tabla vacio="Sin producción registrada en este mes." columnas={columnasVolumenProceso} filas={porProcesoVolumen} onRowClick={(f) => setDetalle({ tipo: "proceso_volumen", clave: f.proceso })} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink }}>Inventario pendiente por planta/taller (carga activa)</div>
      </div>
      <Tabla vacio="No hay inventario pendiente." columnas={columnasVolumenPlanta} filas={porPlanta} onRowClick={(f) => setDetalle({ tipo: "planta", clave: f.planta })} />
      {detalle && (
        <Modal title={detalleTitulo} onClose={() => setDetalle(null)} width={860}>
          <Tabla
            vacio="Sin detalle para mostrar."
            columnas={
              detalle.tipo === "proceso_volumen" ? columnasDetalleProduccion
              : detalle.tipo === "planta" ? columnasDetallePlanta
              : columnasDetalleProgramacion
            }
            filas={detalleFilas}
          />
        </Modal>
      )}
    </div>
  );
}
// ─── CONTROL DE CALIDAD (Planeación) ───────────────────────────────────────
// Nuevo, 2026-08-31, pedido explícito de Fredy: registrar devoluciones y
// reclamos de cliente por calidad — qué lote/referencia, motivo, cantidad.
// Confirmado por Fredy que esto NO existe en Busint — se registra directo
// en Atlas, colección nueva `planeacion_control_calidad`. Cada reclamo se
// puede marcar "Resuelto" (o reabrir) una vez atendido; borrar es solo admin.
function ControlCalidadView({ reclamos, onGuardar, onCambiarEstado, onBorrar, isAdmin, currentUser }) {
  // (2026-10-20, a pedido de Fredy) Pestaña "Devoluciones de clientes": lo que el cliente reporta en ATLAS y Calidad cuenta por color y talla al llegar la mercancía.
  const [pestanaCalidad, setPestanaCalidad] = useState("reclamos");
  const [numLote, setNumLote] = useState("");
  const [referencia, setReferencia] = useState("");
  const [cliente, setCliente] = useState("");
  const [motivo, setMotivo] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [fecha, setFecha] = useState(today());
  const [guardando, setGuardando] = useState(false);
  const puedeGuardar = referencia.trim() && motivo.trim() && Number(cantidad) > 0 && !guardando;
  async function guardar() {
    if (!puedeGuardar) return;
    setGuardando(true);
    try {
      await onGuardar({
        id: uid(),
        numLote: numLote.trim(),
        referencia: referencia.trim(),
        cliente: cliente.trim(),
        motivo: motivo.trim(),
        cantidad: Number(cantidad) || 0,
        fecha,
        estado: "ABIERTO",
        creadoEn: new Date().toISOString(),
      });
      setNumLote("");
      setReferencia("");
      setCliente("");
      setMotivo("");
      setCantidad("");
    } finally {
      setGuardando(false);
    }
  }
  const abiertos = (reclamos || []).filter((r) => r.estado !== "RESUELTO");
  const resueltos = (reclamos || []).filter((r) => r.estado === "RESUELTO");
  const totalUnidadesAbiertas = abiertos.reduce((s, r) => s + (Number(r.cantidad) || 0), 0);
  const columnas = [
    { key: "fecha", label: "Fecha", render: (f) => fmtFechaISO(f.fecha) },
    { key: "numLote", label: "Lote" },
    { key: "referencia", label: "Referencia" },
    { key: "cliente", label: "Cliente" },
    { key: "motivo", label: "Motivo" },
    { key: "cantidad", label: "Cantidad", align: "right", render: (f) => fmtNum(f.cantidad) },
    { key: "estado", label: "Estado", render: (f) => <EstadoBadge estado={f.estado === "RESUELTO" ? "CUMPLIDO" : "PENDIENTE"} /> },
    { key: "_accion", label: "", render: (f) => (
      <div style={{ display: "flex", gap: 6 }}>
        {f.estado !== "RESUELTO" && <Btn small onClick={() => onCambiarEstado(f.id, "RESUELTO")}>Marcar resuelto</Btn>}
        {f.estado === "RESUELTO" && <Btn small variant="secondary" onClick={() => onCambiarEstado(f.id, "ABIERTO")}>Reabrir</Btn>}
        {isAdmin && <Btn small variant="danger" onClick={() => onBorrar(f.id)}>Borrar</Btn>}
      </div>
    ) },
  ];
  const recientes = useMemo(() => [...(reclamos || [])].sort((a, b) => (b.creadoEn || "").localeCompare(a.creadoEn || "")), [reclamos]);
  return (
    <div>
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>🔍 Control de Calidad</h2>
        <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>Devoluciones y reclamos de cliente por calidad.</p>
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {[["reclamos", "📋 Reclamos"], ["devoluciones", "↩️ Devoluciones de clientes"], ["empacadoras", "📦 Empacadoras"]].map(([k, t]) => (
          <button key={k} onClick={() => setPestanaCalidad(k)} style={{ padding: "8px 14px", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", border: `1.5px solid ${pestanaCalidad === k ? C.blue : C.border}`, background: pestanaCalidad === k ? C.blueBg : C.white, color: pestanaCalidad === k ? C.blue : C.ink }}>{t}</button>
        ))}
      </div>
      {pestanaCalidad === "devoluciones" ? <DevolucionesCalidadView db={db} currentUser={currentUser} /> : pestanaCalidad === "empacadoras" ? <EmpacadorasEstadisticasView db={db} currentUser={currentUser} /> : (<>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 24 }}>
        <KPI icon="📋" label="Reclamos abiertos" value={abiertos.length} color={C.red} bg={C.redBg} />
        <KPI icon="📦" label="Unidades afectadas (abiertos)" value={fmtNum(totalUnidadesAbiertas)} color={C.amber} bg={C.amberBg} />
        <KPI icon="✅" label="Resueltos" value={resueltos.length} color={C.green} bg={C.greenBg} />
      </div>
      <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, padding: 20, marginBottom: 24, maxWidth: 640 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 14 }}>Registrar reclamo</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>N° Lote (opcional)</label>
            <input value={numLote} onChange={(e) => setNumLote(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Referencia</label>
            <input value={referencia} onChange={(e) => setReferencia(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Cliente</label>
            <input value={cliente} onChange={(e) => setCliente(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Fecha</label>
            <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Cantidad afectada</label>
            <input type="number" value={cantidad} onChange={(e) => setCantidad(e.target.value)} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit" }} />
          </div>
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Motivo</label>
          <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit", resize: "vertical" }} />
        </div>
        <Btn onClick={guardar} disabled={!puedeGuardar}>{guardando ? "Guardando..." : "Registrar reclamo"}</Btn>
      </div>
      <Tabla vacio="No hay reclamos registrados todavía." columnas={columnas} filas={recientes} />
      </>)}
    </div>
  );
}
// ─── ÁREAS (módulo nuevo de nivel superior) ────────────────────────────────
// Pedido explícito de Fredy (2026-09-01): un módulo aparte en el tablero
// principal (junto a Diseño/Pedidos/Contabilidad/Planeación/Planta/Bodega/
// Talento Humano/KPIs/Informes) donde entra por ÁREA (ej. Control de
// Calidad, Zona Calor) y ahí ve, para esa área puntual: Centro de Costo,
// Estadísticas (filtradas a los procesos de esa área), Reclamos y
// Programador (viéndolo él como admin — puede programar lotes de cualquier
// área, no solo la suya). Mismo patrón que ProgramadorProcesosStandalone/
// MiDiaStandalone: pantalla de nivel superior montada aparte desde App.js,
// con sus propias suscripciones de Firestore (no reutiliza el estado de
// ModuloPlaneacion).
//
// "Procesos de esta área": no existe un campo directo área→procesos, así
// que se deriva de los líderes cuya "Área Interna" (users.areaNomina)
// coincide con el área elegida, uniendo sus procesosPlaneacion — es el
// mismo dato que ya separa a Anny de Sarai en Nómina/Programador de
// Procesos, sin pedirle a Fredy que configure nada aparte. Si un área no
// tiene ningún líder asignado (o el líder no tiene procesos marcados),
// Estadísticas/Programador quedan vacíos para esa área — se avisa en
// pantalla, no se adivina un mapeo.
// (2026-09-04, a pedido de Fredy) "Centro de Costo Cierre" -- por área,
// igual que el resto de esta barra de pestañas (Centro de Costo,
// Estadísticas, Reclamos y Programador son todos por área; esta también).
// Acá vive el botón "Guardar cierre" (antes estaba en Centro de Costo,
// se movió para acá) con su propio selector de período Día/Mes/Año, y el
// historial de cierres guardados de ESTA área (manuales y el automático
// de las 10pm), con filtro por día del cierre y por trabajador -- al
// buscar uno se arma su historial cruzando todos los cierres donde
// aparece. El cálculo (sueldo + auxilio de transporte, días hábiles
// reales del mes para "Día") es el mismo que ya usaba Centro de Costo.
// (2026-09-06) Debe coincidir con AREAS_AUDITORIA_BUSINT en functions/index.js
const AREAS_CON_AUDITORIA_BUSINT = ["ZONA CALOR", "CONTROL DE CALIDAD"];

// (2026-09-06, a pedido de Fredy) Auditoría Busint vs Nómina como
// componente aparte -- antes vivía solo dentro de CentroCostoCierreView
// (Áreas → Centro de Costo Cierre) y las líderes con procesos asignados
// (Anny Beltrán, Sarai Méndez) no la veían en su "Mi Día"
// (ProgramadorProcesosView), que es la pantalla que de verdad revisan a
// diario. Ahora se muestra en ambas. `area` es el nombre exacto del Área
// Interna (nomina_areas / trabajadores.area); si no hay corridas ni está
// en AREAS_CON_AUDITORIA_BUSINT, no se dibuja nada (igual que antes).
function AuditoriaBusintNominaPanel({ area, currentUser }) {
  const [auditoriaHistorial, setAuditoriaHistorial] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "centro_costo_auditoria_busint"), (snap) => {
      setAuditoriaHistorial(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  const auditoriaArea = useMemo(
    () => auditoriaHistorial.filter((h) => h.area === area).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "")),
    [auditoriaHistorial, area]
  );
  const [auditoriaDetalleAbierto, setAuditoriaDetalleAbierto] = useState(null);
  const [corriendoAuditoria, setCorriendoAuditoria] = useState(false);
  async function correrAuditoriaAhora() {
    setCorriendoAuditoria(true);
    try {
      const llamar = httpsCallable(functionsClient, "correrAuditoriaBusintVsNominaAhora");
      await llamar();
      alert("Auditoría ejecutada. Los resultados de Zona Calor y Control de Calidad ya están actualizados arriba.");
    } catch (err) {
      alert(`No se pudo correr la auditoría: ${err?.message || String(err)}`);
    } finally {
      setCorriendoAuditoria(false);
    }
  }
  if (!area || (!AREAS_CON_AUDITORIA_BUSINT.includes(area) && auditoriaArea.length === 0)) return null;
  return (
    <>
      <div style={{ marginBottom: 24, padding: 16, border: `1px solid ${C.border}`, borderRadius: 12, background: C.canvas }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 14, color: C.ink }}>🔎 Auditoría Busint vs Nómina</div>
            <div style={{ fontSize: 11, color: C.slate }}>Compara las entradas reales en Busint contra lo registrado en Nómina (Registrar Producción) para esta área. Corre sola todos los días a las 7am.</div>
          </div>
          {currentUser?.isAdmin && (
            <Btn variant="ghost" small onClick={correrAuditoriaAhora} disabled={corriendoAuditoria}>
              {corriendoAuditoria ? "Corriendo..." : "▶️ Correr auditoría ahora"}
            </Btn>
          )}
        </div>
        {auditoriaArea.length === 0 ? (
          <div style={{ fontSize: 12, color: C.slate }}>Aún no hay corridas registradas para esta área.</div>
        ) : (
          <TablaSuave
            vacio="Sin corridas."
            columnas={[
              { key: "fecha", label: "Fecha" },
              { key: "totalDiscrepancias", label: "Diferencias", align: "right", render: (f) => (
                  <strong style={{ color: f.totalDiscrepancias > 0 ? C.red : C.green }}>{fmtNum(f.totalDiscrepancias)}</strong>
                ) },
            ]}
            filas={auditoriaArea}
            onRowClick={setAuditoriaDetalleAbierto}
          />
        )}
      </div>
      {auditoriaDetalleAbierto && (
        <Modal title={`Auditoría Busint vs Nómina — ${auditoriaDetalleAbierto.area} — ${auditoriaDetalleAbierto.fecha}`} onClose={() => setAuditoriaDetalleAbierto(null)} width={1180}>
          {(auditoriaDetalleAbierto.totalDiscrepancias || 0) === 0 ? (
            <div style={{ fontSize: 12, color: C.slate }}>No se encontraron diferencias en esta corrida.</div>
          ) : (
            <TablaSuave
              vacio="Sin diferencias."
              columnas={[
                { key: "numLote", label: "Lote" },
                { key: "proceso", label: "Proceso" },
                { key: "tipo", label: "Tipo", render: (f) => {
                    const info = infoTipoAuditoria(f.tipo);
                    return <span style={{ color: info.color, fontWeight: 700 }}>{info.icono} {info.texto}</span>;
                  } },
                { key: "entradaBusint", label: "Cant. Busint", align: "right", render: (f) => fmtNum(f.entradaBusint) },
                { key: "registradoNomina", label: "Cant. Nómina", align: "right", render: (f) => fmtNum(f.registradoNomina) },
                { key: "diferencia", label: "Dif. Cant.", align: "right", render: (f) => <strong style={{ color: f.diferencia !== 0 ? infoTipoAuditoria(f.tipo).color : C.slate }}>{fmtNum(Math.abs(f.diferencia))}</strong> },
                { key: "entradaBusintValor", label: "Valor Busint", align: "right", render: (f) => fmtMoney(f.entradaBusintValor) },
                { key: "registradoNominaValor", label: "Valor Nómina", align: "right", render: (f) => fmtMoney(f.registradoNominaValor) },
                { key: "diferenciaValor", label: "Dif. Valor", align: "right", render: (f) => <strong style={{ color: f.diferenciaValor !== 0 ? infoTipoAuditoria(f.tipo).color : C.slate }}>{fmtMoney(Math.abs(f.diferenciaValor))}</strong> },
                { key: "ultimaEntrada", label: "Última fecha" },
              ]}
              filas={(auditoriaDetalleAbierto.discrepancias || []).map((d, i) => ({ ...d, id: i }))}
            />
          )}
        </Modal>
      )}
    </>
  );
}

// (2026-09-06, a pedido de Fredy; ajustado 2026-09-07) Pantalla "Mi Dia"
// para personal de Nomina/Talento Humano que revisa la Auditoria Busint
// vs Nomina de TODAS las areas (no tiene un Area Interna fija como una
// lider) -- ej. Maria Fernanda Paez, Yuleisi Virginia. Se activa con el
// mismo checkbox "Mostrar Mi Dia" (landingAreas) que ya existe en
// Usuarios -- ver el boton de "Mi Dia" y moduloActivo === "mi_dia" en
// App.js. Se llega aqui como un boton mas del menu normal (con Volver),
// NO como pantalla completa aparte: elige el area con los botones de
// arriba y ve directo su auditoria, sin tener que navegar por pestanas.
export function MiDiaNominaStandalone({ currentUser, onVolver, onLogout, incrustado = false }) {
  const [areas, setAreas] = useState([]);
  const [auditoriaHistorial, setAuditoriaHistorial] = useState([]);
  const [loading, setLoading] = useState(true);
  const [areaSel, setAreaSel] = useState(null);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_areas"), (snap) => {
      const lista = snap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      setAreas(lista);
      setLoading(false);
      setAreaSel((prev) => prev || lista.find((a) => AREAS_CON_AUDITORIA_BUSINT.includes(a.nombre))?.nombre || lista[0]?.nombre || null);
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "centro_costo_auditoria_busint"), (snap) => {
      setAuditoriaHistorial(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  const tieneAuditoria = (nombre) => AREAS_CON_AUDITORIA_BUSINT.includes(nombre) || auditoriaHistorial.some((h) => h.area === nombre);
  // (2026-11-23, a pedido de Fredy) Áreas que la persona puede ver en la Auditoría: las que se le marcan en Usuarios (areasAuditoria).
  // Sin ninguna marcada ve todas (Talento Humano, Contabilidad); el administrador siempre ve todas.
  const normArea = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
  const marcadas = !currentUser?.isAdmin && Array.isArray(currentUser?.areasAuditoria) ? currentUser.areasAuditoria.map(normArea).filter(Boolean) : [];
  const restringida = marcadas.length > 0;
  const areasVisibles = restringida ? areas.filter((a) => marcadas.includes(normArea(a.nombre))) : areas;
  const areaMostrada = areasVisibles.some((a) => a.nombre === areaSel) ? areaSel : (areasVisibles.find((a) => AREAS_CON_AUDITORIA_BUSINT.includes(a.nombre))?.nombre || areasVisibles[0]?.nombre || null);
  if (loading) {
    return (
      <div style={{ minHeight: incrustado ? 120 : "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.canvas }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>☀️</div>
          <div style={{ color: C.slate }}>Cargando Mi Dia...</div>
        </div>
      </div>
    );
  }
  return (
    <div style={incrustado ? {} : { minHeight: "100vh", background: C.canvas, fontFamily: "'Inter',-apple-system,sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      {!incrustado && (
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 32px", background: C.ink }}>
        {onVolver && (
          <button onClick={onVolver} style={{ background: "transparent", border: "1px solid rgba(200,184,162,0.3)", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontWeight: 600, fontSize: 13, color: C.seam }}>
            ← Volver
          </button>
        )}
        <div style={{ flex: 1, fontSize: 14, fontWeight: 800, color: C.white }}>☀️ Mi Dia — {currentUser?.name}</div>
        {onLogout && (
          <button onClick={onLogout} style={{ background: "transparent", border: "none", cursor: "pointer", color: "rgba(232,93,74,0.85)", fontWeight: 700, fontSize: 12 }}>
            ⏏ Cerrar sesion
          </button>
        )}
      </div>
      )}
      <div style={incrustado ? {} : { padding: "28px 32px" }}>
        <div style={{ maxWidth: 1400, margin: "0 auto" }}>
          <div style={{ marginBottom: 22 }}>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>☀️ Mi Dia</h2>
            <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>{restringida && areasVisibles.length === 1 ? `Auditoria Busint vs Nomina de tu area: ${areasVisibles[0].nombre}.` : restringida && !areasVisibles.length ? "" : "Elige el area para ver su Auditoria Busint vs Nomina."}</p>
          </div>
          {restringida && !areasVisibles.length ? (
            <div style={{ background: C.white, borderRadius: 14, padding: 24, border: `1px solid ${C.border}`, color: C.slate, fontSize: 13 }}>
              Las areas que te asignaron para la Auditoria ({currentUser.areasAuditoria.join(", ")}) no existen en Nomina → Administrativo → Area Interna. Pidele al administrador que las revise en Usuarios.
            </div>
          ) : !areas.length ? (
            <div style={{ background: C.white, borderRadius: 14, padding: 24, border: `1px solid ${C.border}`, color: C.slate, fontSize: 13 }}>
              Todavia no hay ninguna Area Interna creada — creala en Nomina → Administrativo → Area Interna.
            </div>
          ) : (
            <>
              {areasVisibles.length > 1 && (
              <div style={{ display: "flex", gap: 8, marginBottom: 22, flexWrap: "wrap" }}>
                {areasVisibles.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => setAreaSel(a.nombre)}
                    style={{ padding: "9px 20px", borderRadius: 999, border: `1.5px solid ${areaMostrada === a.nombre ? C.violet : C.border}`, background: areaMostrada === a.nombre ? C.violet : C.white, color: areaMostrada === a.nombre ? "#fff" : C.slate, fontWeight: 800, fontSize: 13, cursor: "pointer", transition: "all 0.15s" }}
                  >
                    {a.nombre}
                  </button>
                ))}
              </div>
              )}
              {tieneAuditoria(areaMostrada) ? (
                <AuditoriaBusintNominaPanel area={areaMostrada} currentUser={currentUser} />
              ) : (
                <div style={{ background: C.white, borderRadius: 14, padding: 24, border: `1px solid ${C.border}`, color: C.slate, fontSize: 13 }}>
                  Esta area todavia no tiene corridas de auditoria. Por ahora corre automaticamente solo para Zona Calor y Control de Calidad -- un administrador puede correrla manualmente para otra area desde Areas → Centro de Costo Cierre.
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function CentroCostoCierreView({ area, trabajadores, produccion, currentUser }) {
  const hoy = today();
  const [periodo, setPeriodo] = useState("dia"); // "dia" | "mes" | "anio"
  const [fechaDia, setFechaDia] = useState(hoy);
  const [mesSel, setMesSel] = useState(new Date().getMonth() + 1);
  const [anioSel, setAnioSel] = useState(new Date().getFullYear());
  function enPeriodo(fechaISO) {
    if (!fechaISO) return false;
    if (periodo === "dia") return fechaISO === fechaDia;
    if (periodo === "mes") return fechaISO.slice(0, 7) === `${anioSel}-${String(mesSel).padStart(2, "0")}`;
    if (periodo === "anio") return fechaISO.slice(0, 4) === String(anioSel);
    return false;
  }
  function costoPeriodo(sueldoMensual) {
    if (periodo === "dia") {
      const [y, m] = fechaDia.split("-").map(Number);
      return sueldoMensual / (diasHabiles(m, y) || DIAS_LABORALES_MES);
    }
    if (periodo === "anio") return sueldoMensual * 12;
    return sueldoMensual;
  }
  const etiquetaPeriodo =
    periodo === "dia" ? fmtFechaISO(fechaDia)
    : periodo === "mes" ? `${MESES_CORTOS[mesSel - 1]} ${anioSel}`
    : String(anioSel);
  const trabajadoresArea = useMemo(
    () => (trabajadores || []).filter((t) => t.activo !== false && (t.area || "Sin asignar") === area),
    [trabajadores, area]
  );
  const produccionPeriodo = useMemo(
    () => (produccion || []).filter((p) => enPeriodo(p.fecha)),
    [produccion, periodo, fechaDia, mesSel, anioSel]
  );
  const porTrabajador = useMemo(() => {
    const m = new Map();
    produccionPeriodo.forEach((p) => {
      if (!p.trabajadorId) return;
      if (!m.has(p.trabajadorId)) m.set(p.trabajadorId, { unidades: 0, valor: 0 });
      const acc = m.get(p.trabajadorId);
      acc.unidades += Number(p.cantidad) || 0;
      acc.valor += Number(p.total) || 0;
    });
    return m;
  }, [produccionPeriodo]);
  const filas = useMemo(() => {
    return trabajadoresArea.map((t) => {
      const datos = porTrabajador.get(t.id);
      return {
        id: t.id,
        nombre: t.nombre,
        unidades: datos?.unidades || 0,
        valorProducido: datos?.valor || 0,
        costo: costoPeriodo((Number(t.sueldo) || 0) + (Number(t.auxilioTransporte) || 0)),
        sinSueldo: !t.sueldo,
      };
    });
  }, [trabajadoresArea, porTrabajador, periodo, fechaDia, mesSel, anioSel]);
  const totalValor = filas.reduce((s, f) => s + f.valorProducido, 0);
  const totalCosto = filas.reduce((s, f) => s + (f.sinSueldo ? 0 : f.costo), 0);
  const balance = totalValor - totalCosto;
  const totalAyudaActual = filas.reduce((s, f) => {
    if (f.sinSueldo) return s;
    const bal = f.valorProducido - f.costo;
    return bal < 0 ? s + (f.costo - f.valorProducido) : s;
  }, 0);
  const totalExcedenteActual = filas.reduce((s, f) => {
    if (f.sinSueldo) return s;
    const bal = f.valorProducido - f.costo;
    return bal > 0 ? s + bal : s;
  }, 0);
  async function guardarCierre() {
    await fsSave("centro_costo_historial_ayuda", uid(), {
      area,
      periodo,
      etiquetaPeriodo,
      fechaGuardado: new Date().toISOString(),
      totalCosto,
      totalValor,
      totalAyuda: totalAyudaActual,
      totalExcedente: totalExcedenteActual,
      balance,
      detalle: filas.map((f) => ({
        id: f.id,
        nombre: f.nombre,
        area,
        unidades: f.unidades,
        valorProducido: f.valorProducido,
        costo: f.costo,
        sinSueldo: f.sinSueldo,
      })),
    });
  }
  const btnPeriodo = (id, label) => (
    <button
      onClick={() => setPeriodo(id)}
      style={{ padding: "8px 16px", borderRadius: 8, border: `1px solid ${periodo === id ? C.ink : C.border}`, background: periodo === id ? C.ink : C.white, color: periodo === id ? "#fff" : C.slate, fontWeight: 800, fontSize: 12, cursor: "pointer" }}
    >
      {label}
    </button>
  );
  const [historial, setHistorial] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "centro_costo_historial_ayuda"), (snap) => {
      setHistorial(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  const historialArea = useMemo(() => historial.filter((h) => h.area === area), [historial, area]);
  const [filtroFecha, setFiltroFecha] = useState("");
  const [filtroTrabajador, setFiltroTrabajador] = useState("");
  const [detalleAbierto, setDetalleAbierto] = useState(null);
  const busq = filtroTrabajador.trim().toLowerCase();
  const cierresFiltrados = useMemo(() => {
    return historialArea
      .filter((h) => !filtroFecha || (h.fechaGuardado || "").slice(0, 10) === filtroFecha)
      .filter((h) => !busq || (h.detalle || []).some((d) => (d.nombre || "").toLowerCase().includes(busq)))
      .sort((a, b) => (b.fechaGuardado || "").localeCompare(a.fechaGuardado || ""));
  }, [historialArea, filtroFecha, busq]);
  const totalAyudado = cierresFiltrados.reduce((s, h) => s + (Number(h.totalAyuda) || 0), 0);
  const totalExcedente = cierresFiltrados.reduce((s, h) => s + (Number(h.totalExcedente) || 0), 0);
  const historialTrabajador = useMemo(() => {
    if (!busq) return [];
    const filasHist = [];
    cierresFiltrados.forEach((h) => {
      (h.detalle || []).forEach((d) => {
        if ((d.nombre || "").toLowerCase().includes(busq)) {
          filasHist.push({
            id: `${h.id}__${d.id}`,
            fechaGuardado: h.fechaGuardado,
            etiquetaPeriodo: h.etiquetaPeriodo,
            nombre: d.nombre,
            unidades: d.unidades,
            valorProducido: d.valorProducido,
            costo: d.sinSueldo ? 0 : d.costo,
            balance: (Number(d.valorProducido) || 0) - (d.sinSueldo ? 0 : Number(d.costo) || 0),
          });
        }
      });
    });
    return filasHist.sort((a, b) => (b.fechaGuardado || "").localeCompare(a.fechaGuardado || ""));
  }, [cierresFiltrados, busq]);
  async function borrarCierre(id) {
    await fsDelete("centro_costo_historial_ayuda", id);
    if (detalleAbierto?.id === id) setDetalleAbierto(null);
  }
  const columnasCierres = [
    { key: "fechaGuardado", label: "Guardado", render: (f) => new Date(f.fechaGuardado).toLocaleString("es-CO") },
    { key: "etiquetaPeriodo", label: "Período" },
    { key: "totalAyuda", label: "Ayudado", align: "right", render: (f) => <span style={{ color: C.red }}>{fmtMoney(f.totalAyuda)}</span> },
    { key: "totalExcedente", label: "Excedente", align: "right", render: (f) => <span style={{ color: C.green }}>{fmtMoney(f.totalExcedente)}</span> },
    { key: "balance", label: "Balance", align: "right", render: (f) => <strong>{fmtMoney(f.balance)}</strong> },
    { key: "borrar", label: "", align: "right", render: (f) => (
        <span onClick={(e) => { e.stopPropagation(); borrarCierre(f.id); }} style={{ cursor: "pointer", color: C.red, fontWeight: 700, fontSize: 11 }}>Borrar</span>
      ) },
  ];
  const columnasTrabajador = [
    { key: "fechaGuardado", label: "Guardado", render: (f) => new Date(f.fechaGuardado).toLocaleString("es-CO") },
    { key: "etiquetaPeriodo", label: "Período" },
    { key: "unidades", label: "Unidades", align: "right", render: (f) => fmtNum(f.unidades) },
    { key: "valorProducido", label: "Valor producido", align: "right", render: (f) => fmtMoney(f.valorProducido) },
    { key: "costo", label: "Costo nómina", align: "right", render: (f) => fmtMoney(f.costo) },
    { key: "balance", label: "Ayuda / Excedente", align: "right", render: (f) => <strong style={{ color: f.balance < 0 ? C.red : C.green }}>{fmtMoney(f.balance)}</strong> },
  ];
  return (
    <div>
      <h2 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 900, color: C.ink }}>🔒 Centro de Costo Cierre</h2>
      <p style={{ margin: "0 0 18px", fontSize: 14, color: C.slate }}>{area} — guarda y consulta los cierres de esta área (manuales y el automático de las 10pm).</p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        {btnPeriodo("dia", "Día")}
        {btnPeriodo("mes", "Mes")}
        {btnPeriodo("anio", "Año")}
        {periodo === "dia" && (
          <input type="date" value={fechaDia} onChange={(e) => setFechaDia(e.target.value)} style={{ padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
        )}
        {periodo === "mes" && (
          <>
            <select value={mesSel} onChange={(e) => setMesSel(Number(e.target.value))} style={{ padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }}>
              {MESES_CORTOS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
            </select>
            <input type="number" value={anioSel} onChange={(e) => setAnioSel(Number(e.target.value))} style={{ width: 90, padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
          </>
        )}
        {periodo === "anio" && (
          <input type="number" value={anioSel} onChange={(e) => setAnioSel(Number(e.target.value))} style={{ width: 90, padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 14 }}>
        <KPI icon="💵" label="Valor producido" value={fmtMoney(totalValor)} color={C.green} bg={C.greenBg} />
        <KPI icon="🏦" label={`Costo nómina (${etiquetaPeriodo})`} value={fmtMoney(totalCosto)} color={C.violet} bg={C.violetBg} />
        <KPI icon={balance >= 0 ? "✅" : "⚠️"} label="Balance" value={fmtMoney(balance)} color={balance >= 0 ? C.green : C.red} bg={balance >= 0 ? C.greenBg : C.redBg} />
        <KPI icon="🆘" label="Ayudado" value={fmtMoney(totalAyudaActual)} color={C.red} bg={C.redBg} />
        <KPI icon="📈" label="Excedente" value={fmtMoney(totalExcedenteActual)} color={C.green} bg={C.greenBg} />
      </div>
      <div style={{ marginBottom: 24 }}>
        <Btn variant="ghost" onClick={guardarCierre}>💾 Guardar cierre de este período</Btn>
      </div>
      <AuditoriaBusintNominaPanel area={area} currentUser={currentUser} />
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, marginBottom: 4 }}>Día del cierre guardado</div>
          <input type="date" value={filtroFecha} onChange={(e) => setFiltroFecha(e.target.value)} style={{ padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
        </div>
        <div style={{ flex: "0 1 260px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, marginBottom: 4 }}>Trabajador</div>
          <input type="text" value={filtroTrabajador} onChange={(e) => setFiltroTrabajador(e.target.value)} placeholder="Buscar por nombre..." style={{ width: "100%", padding: "7px 10px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
        </div>
        {(filtroFecha || filtroTrabajador) && (
          <Btn variant="ghost" small onClick={() => { setFiltroFecha(""); setFiltroTrabajador(""); }}>Limpiar filtros</Btn>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 20 }}>
        <KPI icon="🗂️" label="Cierres encontrados" value={fmtNum(cierresFiltrados.length)} color={C.slate} bg={C.canvas} />
        <KPI icon="🆘" label="Total ayudado (cierres)" value={fmtMoney(totalAyudado)} color={C.red} bg={C.redBg} />
        <KPI icon="📈" label="Total excedente (cierres)" value={fmtMoney(totalExcedente)} color={C.green} bg={C.greenBg} />
      </div>
      {busq && (
        <div style={{ marginBottom: 24 }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 10 }}>Historial de "{filtroTrabajador.trim()}"</div>
          <Tabla vacio="No aparece en ningún cierre guardado con los filtros de arriba." columnas={columnasTrabajador} filas={historialTrabajador} />
        </div>
      )}
      <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 10 }}>Cierres guardados de {area}</div>
      <div style={{ fontSize: 11, color: C.slate, marginBottom: 8 }}>Haz clic en un cierre para ver el detalle por trabajador, o en "Borrar" para deshacerlo.</div>
      <Tabla vacio="No hay cierres guardados con estos filtros." columnas={columnasCierres} filas={cierresFiltrados} onRowClick={setDetalleAbierto} />
      {detalleAbierto && (
        <Modal title={`${detalleAbierto.area} — ${detalleAbierto.etiquetaPeriodo}`} onClose={() => setDetalleAbierto(null)} width={780}>
          <div style={{ fontSize: 11, color: C.slate, marginBottom: 12 }}>
            Guardado el {new Date(detalleAbierto.fechaGuardado).toLocaleString("es-CO")} — Ayudado {fmtMoney(detalleAbierto.totalAyuda)}, Excedente {fmtMoney(detalleAbierto.totalExcedente)}, Balance {fmtMoney(detalleAbierto.balance)}.
          </div>
          {detalleAbierto.detalle ? (
            <Tabla
              vacio="Sin trabajadores en este cierre."
              columnas={[
                { key: "nombre", label: "Trabajador" },
                { key: "unidades", label: "Unidades", align: "right", render: (f) => fmtNum(f.unidades) },
                { key: "valorProducido", label: "Valor producido", align: "right", render: (f) => fmtMoney(f.valorProducido) },
                { key: "costo", label: "Costo nómina", align: "right", render: (f) => (f.sinSueldo ? "Sin sueldo" : fmtMoney(f.costo)) },
                { key: "balance", label: "Ayuda / Excedente", align: "right", render: (f) => {
                    const bal = (Number(f.valorProducido) || 0) - (f.sinSueldo ? 0 : Number(f.costo) || 0);
                    return <strong style={{ color: bal < 0 ? C.red : C.green }}>{fmtMoney(bal)}</strong>;
                  } },
              ]}
              filas={detalleAbierto.detalle}
            />
          ) : (
            <div style={{ fontSize: 12, color: C.slate }}>Este cierre se guardó antes de que se empezara a guardar el detalle por trabajador — no hay detalle disponible, solo los totales de arriba.</div>
          )}
        </Modal>
      )}
    </div>
  );
}
const AREAS_SECCIONES = [
  { id: "centro_costo", icon: "💰", label: "Centro de Costo" },
  { id: "cierre", icon: "🔒", label: "Centro de Costo Cierre" },
  { id: "sublimacion", icon: "🔥", label: "Zona Calor" }, // (2026-11-30) solo para Zona Calor; ver zona-calor-sublimacion-pantalla.jsx
  { id: "estadisticas", icon: "📈", label: "Estadísticas" },
  { id: "reclamos", icon: "🔍", label: "Reclamos" },
  { id: "programador", icon: "📋", label: "Programador" },
];
export function AreasStandalone({ currentUser, onVolver, onLogout, puedeCentroCosto, puedeEstadisticas, puedeReclamos, puedeProgramador, puedeEditarReglasZonaCalor }) {
  // Si es un líder de área (mismo criterio que ya usa Nómina: no-admin con
  // Área Interna asignada), el módulo Áreas entra DIRECTO a su propia área,
  // sin mostrarle la lista de las demás (2026-09-01, a pedido de Fredy).
  const areaLiderNombre = !currentUser?.isAdmin && currentUser?.areaNomina ? currentUser.areaNomina : null;
  // Qué pestañas puede ver este usuario (permiso por rol, ver App.js) — un
  // admin siempre las ve las 5 porque moduloVisible le da acceso total.
  // (2026-09-03, a pedido de Fredy) "cierre" usa el mismo permiso que
  // "centro_costo" -- no se pidió un rol aparte para esta pestaña.
  const PERMISO_TAB = { centro_costo: !!puedeCentroCosto, cierre: !!puedeCentroCosto, sublimacion: !!puedeCentroCosto, estadisticas: !!puedeEstadisticas, reclamos: !!puedeReclamos, programador: !!puedeProgramador };
  const seccionesVisibles = AREAS_SECCIONES.filter((s) => PERMISO_TAB[s.id]);
  const [areas, setAreas] = useState([]);
  const [trabajadores, setTrabajadores] = useState([]);
  const [produccion, setProduccion] = useState([]);
  const [cargas, setCargas] = useState([]);
  const [programaciones, setProgramaciones] = useState([]);
  const [reclamos, setReclamos] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [movimientos, setMovimientos] = useState(null);
  const [cargandoMovimientos, setCargandoMovimientos] = useState(false);
  // (2026-09-02, a pedido de Fredy) Mismo caché en Firestore que usan
  // ProgramadorProcesosStandalone y ModuloPlaneacion -- ver esa nota
  // para el detalle. Así el cumplimiento no se pierde al salir y
  // volver a esta pantalla.
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "planeacion_cache", "movimientos_procesos"), (snap) => {
      if (snap.exists()) setMovimientos(snap.data());
    });
    return () => unsub();
  }, []);
  const [areaSel, setAreaSel] = useState(() => areaLiderNombre || null);
  const [seccion, setSeccion] = useState(() => seccionesVisibles[0]?.id || "centro_costo");
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_areas"), (snap) => {
      setAreas(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      setLoading(false);
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_trabajadores"), (snap) => {
      setTrabajadores(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_produccion"), (snap) => {
      setProduccion(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_cargas"), (snap) => {
      setCargas(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_programacion_procesos"), (snap) => {
      setProgramaciones(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_control_calidad"), (snap) => {
      setReclamos(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "users"), (snap) => {
      setUsuarios(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  const lotesActivos = useMemo(() => {
    if (!cargas.length) return [];
    const ordenadas = [...cargas].sort((a, b) => (b.creadoEn || b.fecha).localeCompare(a.creadoEn || a.fecha));
    return ordenadas[0]?.lotes || [];
  }, [cargas]);
  const areaActual = useMemo(() => areas.find((a) => a.nombre === areaSel) || null, [areas, areaSel]);
  const lideresArea = useMemo(() => {
    if (!areaActual) return [];
    return usuarios.filter((u) => u.areaNomina === areaActual.nombre);
  }, [usuarios, areaActual]);
  const procesosArea = useMemo(() => {
    const set = new Set();
    lideresArea.forEach((u) => (u.procesosPlaneacion || []).forEach((p) => set.add(p)));
    return [...set];
  }, [lideresArea]);
  const trabajadoresArea = useMemo(() => {
    if (!areaActual) return [];
    return trabajadores.filter((t) => (t.area || "Sin asignar") === areaActual.nombre);
  }, [trabajadores, areaActual]);
  const programacionesArea = useMemo(
    () => programaciones.filter((p) => procesosArea.includes(p.proceso)),
    [programaciones, procesosArea]
  );
  const produccionArea = useMemo(
    () => produccion.filter((p) => procesosArea.includes(p.proceso)),
    [produccion, procesosArea]
  );
  const lotesActivosArea = useMemo(() => {
    return lotesActivos
      .map((l) => ({ ...l, procesos: (l.procesos || []).filter((p) => procesosArea.includes(p.nombre)) }))
      .filter((l) => l.procesos.length > 0);
  }, [lotesActivos, procesosArea]);
  async function actualizarMovimientos() {
    setCargandoMovimientos(true);
    try {
      const llamar = httpsCallable(functionsClient, "getMovimientosProcesoBusintBD");
      const resp = await llamar();
      setMovimientos(resp.data);
      await fsSave("planeacion_cache", "movimientos_procesos", resp.data);
    } catch (err) {
      alert(`No se pudo consultar el cumplimiento en Busint: ${err?.message || String(err)}`);
    } finally {
      setCargandoMovimientos(false);
    }
  }
  async function guardarReclamo(datos) {
    const nuevo = { ...datos, creadoPor: currentUser?.name || currentUser?.username || "" };
    setReclamos((rs) => [...rs, nuevo]);
    await fsSave("planeacion_control_calidad", nuevo.id, nuevo);
  }
  async function cambiarEstadoReclamo(id, estado) {
    setReclamos((rs) => rs.map((r) => (r.id === id ? { ...r, estado } : r)));
    await fsSave("planeacion_control_calidad", id, { estado });
  }
  async function borrarReclamo(id) {
    setReclamos((rs) => rs.filter((r) => r.id !== id));
    await fsDelete("planeacion_control_calidad", id);
  }
  async function guardarProgramacion(datos) {
    const id = uid();
    const extra = enriquecerProgramacionConLote(datos, lotesDeUltimaCarga(cargas));
    await fsSave("planeacion_programacion_procesos", id, {
      ...datos,
      ...extra,
      liderUsername: currentUser?.username || "",
      liderNombre: currentUser?.name || "",
      programadoDesdeArea: areaActual?.nombre || "",
      creadoEn: new Date().toISOString(),
    });
  }
  async function cancelarProgramacion(id) {
    const fila = programaciones.find((x) => x.id === id);
    if (!fila) return;
    await cancelarProgramacionConAviso(fila, { areaTexto: areaActual?.nombre, programadoPor: currentUser?.name || currentUser?.username });
  }
  async function cambiarProgramacion(p, nuevo, motivo) {
    await cambiarProgramacionProceso(p, nuevo, motivo, { areaTexto: areaActual?.nombre, programadoPor: currentUser?.name || currentUser?.username });
  }
  function abrirArea(nombre) {
    setAreaSel(nombre);
    setSeccion(seccionesVisibles[0]?.id || "centro_costo");
  }
  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.canvas }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>🗂️</div>
          <div style={{ color: C.slate }}>Cargando Áreas...</div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ minHeight: "100vh", background: C.canvas, fontFamily: "'Inter',-apple-system,sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 32px", background: C.ink }}>
        {areaSel && !areaLiderNombre ? (
          <button onClick={() => setAreaSel(null)} style={{ background: "transparent", border: "1px solid rgba(200,184,162,0.3)", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontWeight: 600, fontSize: 13, color: C.seam }}>
            ← Áreas
          </button>
        ) : onVolver && (
          <button onClick={onVolver} style={{ background: "transparent", border: "1px solid rgba(200,184,162,0.3)", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontWeight: 600, fontSize: 13, color: C.seam }}>
            ← Volver
          </button>
        )}
        <div style={{ flex: 1, fontSize: 14, fontWeight: 800, color: C.white }}>
          🗂️ Áreas{areaSel ? ` — ${areaSel}` : ""}
        </div>
        {onLogout && (
          <button onClick={onLogout} style={{ background: "transparent", border: "none", cursor: "pointer", color: "rgba(232,93,74,0.85)", fontWeight: 700, fontSize: 12 }}>
            ⏏ Cerrar sesión
          </button>
        )}
      </div>
      <div style={{ padding: "28px 32px" }}>
        <div style={{ maxWidth: 1400, margin: "0 auto" }}>
          {(!areaLiderNombre && !areaSel) ? (
            <div>
              <div style={{ marginBottom: 22 }}>
                <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>🗂️ Áreas</h2>
                <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>
                  Elige un área para ver junto su Centro de Costo, Estadísticas, Reclamos y Programador.
                </p>
              </div>
              {!areas.length ? (
                <div style={{ background: C.white, borderRadius: 14, padding: 24, border: `1px solid ${C.border}`, color: C.slate, fontSize: 13 }}>
                  Todavía no hay ninguna Área Interna creada — créalas en Nómina → Administrativo → Área Interna.
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
                  {areas.map((a) => {
                    const numLideres = usuarios.filter((u) => u.areaNomina === a.nombre).length;
                    const numTrabajadores = trabajadores.filter((t) => (t.area || "Sin asignar") === a.nombre).length;
                    return (
                      <div
                        key={a.id}
                        onClick={() => abrirArea(a.nombre)}
                        style={{ background: C.white, borderRadius: 14, padding: 22, border: `1.5px solid ${C.border}`, cursor: "pointer", transition: "all 0.2s" }}
                        onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.borderColor = C.violet; }}
                        onMouseLeave={(e) => { e.currentTarget.style.transform = "none"; e.currentTarget.style.borderColor = C.border; }}
                      >
                        <div style={{ width: 46, height: 46, borderRadius: 12, background: C.violetBg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, marginBottom: 14 }}>🗂️</div>
                        <div style={{ fontWeight: 800, fontSize: 16, color: C.ink, marginBottom: 6 }}>{a.nombre}</div>
                        <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>
                          {numTrabajadores} trabajador{numTrabajadores !== 1 ? "es" : ""} · {numLideres} líder{numLideres !== 1 ? "es" : ""} asignado{numLideres !== 1 ? "s" : ""}
                          {a.mideReclamosCalidad ? " · mide reclamos de Calidad" : ""}
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: C.violet }}>Entrar →</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (areaLiderNombre && !areaActual) ? (
            <div style={{ background: C.white, borderRadius: 14, padding: 24, border: `1px solid ${C.border}`, color: C.slate, fontSize: 13 }}>
              Tu Área Interna (<b>{areaLiderNombre}</b>) no coincide con ninguna área creada en Nómina → Administrativo → Área Interna. Pídele a un administrador que la cree, o que corrija tu Área Interna en Usuarios.
            </div>
          ) : (
            <div>
              <div style={{ display: "flex", gap: 8, marginBottom: 22, flexWrap: "wrap" }}>
                {seccionesVisibles.filter((s) => s.id !== "sublimacion" || esAreaZonaCalor(areaActual?.nombre)).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setSeccion(s.id)}
                    style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 16px", borderRadius: 8, border: `1.5px solid ${seccion === s.id ? C.ink : C.border}`, background: seccion === s.id ? C.ink : C.white, color: seccion === s.id ? "#fff" : C.slate, fontWeight: 800, fontSize: 13, cursor: "pointer" }}
                  >
                    <span>{s.icon}</span> {s.label}
                  </button>
                ))}
              </div>
              {seccion === "centro_costo" && PERMISO_TAB.centro_costo && (
                <CentroCostoPlaneacionView
                  trabajadores={trabajadores}
                  produccion={produccion}
                  areasNomina={areas}
                  areaFija={areaActual?.nombre}
                  movimientos={movimientos}
                  cargandoMovimientos={cargandoMovimientos}
                  onActualizarMovimientos={actualizarMovimientos}
                  reclamosCalidad={reclamos}
                  currentUser={currentUser}
                />
              )}
              {seccion === "estadisticas" && PERMISO_TAB.estadisticas && (
                <EstadisticasPlaneacionView
                  programaciones={programacionesArea}
                  produccion={produccionArea}
                  lotesActivos={lotesActivosArea}
                  movimientos={movimientos}
                  cargandoMovimientos={cargandoMovimientos}
                  onActualizarMovimientos={actualizarMovimientos}
                />
              )}
              {seccion === "reclamos" && PERMISO_TAB.reclamos && (
                <ControlCalidadView
                  reclamos={reclamos}
                  onGuardar={guardarReclamo}
                  onCambiarEstado={cambiarEstadoReclamo}
                  onBorrar={borrarReclamo}
                  isAdmin={currentUser?.isAdmin}
                  currentUser={currentUser}
                />
              )}
              {seccion === "programador" && PERMISO_TAB.programador && (
                <ProgramadorProcesosView
                  currentUser={currentUser}
                  area={areaActual?.nombre}
                  procesos={procesosArea}
                  etiquetaProcesos={`Procesos de ${areaActual?.nombre}`}
                  lotesActivos={lotesActivosArea}
                  trabajadoresEquipo={trabajadoresArea}
                  programaciones={programacionesArea}
                  produccion={produccionArea}
                  movimientos={movimientos}
                  cargandoMovimientos={cargandoMovimientos}
                  onActualizarMovimientos={actualizarMovimientos}
                  onProgramar={guardarProgramacion}
                  onCancelarProgramacion={cancelarProgramacion}
                  onCambiarProgramacion={cambiarProgramacion}
                />
              )}
              {seccion === "sublimacion" && PERMISO_TAB.sublimacion && esAreaZonaCalor(areaActual?.nombre) && (
                <ZonaCalorCentro trabajadores={trabajadoresArea} produccion={produccion} puedeEditarReglas={!!puedeEditarReglasZonaCalor} />
              )}
              {seccion === "cierre" && PERMISO_TAB.cierre && (
                String(areaActual?.nombre || "").trim().toUpperCase() === "CORTE"
                  ? <CentroCostoCierreCorte currentUser={currentUser} />
                  : <CentroCostoCierreView area={areaActual?.nombre} trabajadores={trabajadores} produccion={produccion} currentUser={currentUser} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
// ─── ROOT MÓDULO PLANEACIÓN ─────────────────────────────────────────────────────

// (2026-08-28) "Tubo Productivo" — pedido de Fredy: de un vistazo, cuánto
// hay AHORA en cada etapa de producción (cortado, bodega de materia prima,
// inventario en corte, planta, semiterminado, bodega de producto
// terminado), para saber en qué fase está la fábrica sin tener que entrar
// a revisar Informes con detenimiento. Usa la misma fuente ya validada
// (getCargaPlaneacionDesdeBusintGen, 135/135 contra Hoja1) y el mismo
// normalizador (construirLotesDesdeBusintGen) que ya usa Informes — no
// crea una "carga" nueva en Firestore, es una consulta en vivo aparte. El
// clic en una tarjeta despliega el detalle DEBAJO, en la misma pantalla
// (pedido explícito: sin cambiar de pantalla).
// (2026-10-05, a pedido de Fredy) En el detalle de Semiterminado se ve en
// que proceso esta cada lote y QUIEN lo tiene: la planta/taller (dato por
// proceso de Busint -- importa sobre todo en BAJADA DE VINILO y ESTAMPACION)
// y, si esta programado en ese proceso, el operario y la fecha. Si el lote
// esta repartido en varios procesos salen todos, con sus unidades.
// (2026-11-04, a pedido de Fredy) Kamila Colombia y Kamila Venezuela por
// separado en los filtros de cliente de Tubo Productivo y Por línea.
// "clienteAgrupado" (que une a las dos) se deja intacto porque lo usan otras
// pantallas (Informes, carga de Planeación); aquí se usa el nombre real de
// cada una, y se ofrece además la opción combinada para verlas juntas.
const CLIENTE_KAMILA_COMBINADO = "KAMILA (COLOMBIA + VENEZUELA)";
function clienteSeparadoKamila(l) {
  if (l.nombreCliente === "KAMILA GROUP SAS-KAMILA COLOMBIA") return "KAMILA COLOMBIA";
  if (l.nombreCliente === "KAMILA VENEZUELA-KAMILA VENEZUELA") return "KAMILA VENEZUELA";
  return l.clienteAgrupado || l.nombreCliente;
}
function opcionesClienteKamila(lotes) {
  const set = new Set(lotes.map(clienteSeparadoKamila).filter(Boolean));
  if (set.has("KAMILA COLOMBIA") || set.has("KAMILA VENEZUELA")) set.add(CLIENTE_KAMILA_COMBINADO);
  return [...set].sort();
}
function loteEsDeCliente(l, filtro) {
  if (!filtro) return true;
  if (filtro === CLIENTE_KAMILA_COMBINADO) return l.clienteAgrupado === CLIENTE_KAMILA_COMBINADO;
  return clienteSeparadoKamila(l) === filtro;
}
function procesosConUnidadesLote(l) {
  const conInv = (l.procesos || []).filter((p) => Number(p.inventario) > 0).map((p) => ({ nombre: p.nombre, planta: p.planta || "", unidades: Number(p.inventario) }));
  if (conInv.length) return conInv;
  if (l.procesoDondeQuedo) return [{ nombre: l.procesoDondeQuedo, planta: l.procesoDondeQuedoPlanta || "", unidades: Number(l.invSemiterminado) || 0 }];
  return [];
}
function CeldaDondeEstaLote({ lote }) {
  const procs = procesosConUnidadesLote(lote);
  if (!procs.length) return <span style={{ color: C.slate }}>Bodega de semiterminado</span>;
  return (
    <div>
      {procs.map((p, i) => (
        <div key={i} style={{ minHeight: procs.length > 1 ? 34 : undefined, marginTop: i === 0 ? 0 : 4, fontWeight: 700 }}>
          {p.nombre || "(sin nombre)"}
          {procs.length > 1 && <div style={{ fontSize: 11, fontWeight: 400, color: C.slate }}>{fmtNum(p.unidades)} und.</div>}
        </div>
      ))}
    </div>
  );
}
function CeldaQuienLoTieneLote({ lote, programaciones }) {
  const procs = procesosConUnidadesLote(lote);
  if (!procs.length) return <span style={{ color: C.slate }}>—</span>;
  const hoy = hoyBogotaISO();
  return (
    <div>
      {procs.map((p, i) => {
        const progs = programacionesDeLote(programaciones, lote.numLote, p.nombre);
        const esEstampacion = normProcesoProg(p.nombre) === "ESTAMPACION";
        return (
          <div key={i} style={{ minHeight: procs.length > 1 ? 34 : undefined, marginTop: i === 0 ? 0 : 4 }}>
            {p.planta ? (
              <span>
                {p.planta}
                <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 99, background: plantaProcesoEsPropia(p.planta) ? C.greenBg : C.amberBg, color: plantaProcesoEsPropia(p.planta) ? C.green : C.amber }}>
                  {plantaProcesoEsPropia(p.planta) ? "Interna" : "Externa"}
                </span>
              </span>
            ) : <span style={{ color: C.slate }}>Sin planta en Busint</span>}
            {progs.length > 0 ? progs.map((g, j) => {
              const tarde = (g.fechaProgramada || "") < hoy;
              return (
                <div key={g.id || j} style={{ fontSize: 11, color: tarde ? C.red : C.slate, fontWeight: tarde ? 700 : 400 }}>
                  Programado: {g.trabajadorNombre || "—"} · {fmtFechaISO(g.fechaProgramada)}{tarde ? " · ATRASADA" : ""}
                </div>
              );
            }) : (!esEstampacion && <div style={{ fontSize: 11, color: C.slate }}>Sin programar</div>)}
          </div>
        );
      })}
    </div>
  );
}
function TuboProductivoView() {
  const [programacionesProcesos, setProgramacionesProcesos] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_programacion_procesos"), (snap) => {
      setProgramacionesProcesos(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [lotes, setLotes] = useState([]);
  const [actualizadoEn, setActualizadoEn] = useState(null);
  const [etapaAbierta, setEtapaAbierta] = useState(null);
  const [docsPorPedido, setDocsPorPedido] = useState({});
  const [cargandoDocs, setCargandoDocs] = useState(false);
  const [errorDocs, setErrorDocs] = useState("");
  const [soloPendientesBPT, setSoloPendientesBPT] = useState(false);
  const [fechaInicioConsultaBPT, setFechaInicioConsultaBPT] = useState(null);
  const [filtroCliente, setFiltroCliente] = useState("");

  async function cargar() {
    setCargando(true);
    setError("");
    try {
      const llamar = httpsCallable(functionsClient, "getCargaPlaneacionDesdeBusintGen");
      const resp = await llamar();
      const filasBusint = resp.data?.lotes || [];
      setLotes(construirLotesDesdeBusintGen(filasBusint));
      setActualizadoEn(new Date());
    } catch (err) {
      setError(err?.message || "No se pudo consultar Busint.");
    } finally {
      setCargando(false);
    }
  }
  useEffect(() => {
    cargar();
  }, []);

  // (2026-10-02) Filtro de cliente -- pedido de Fredy: saber de un cliente
  // puntual, cuánto tiene en cada etapa. Usa el mismo campo "clienteAgrupado
  // || nombreCliente" que ya usa BuscarPorLineaView, para que un mismo
  // cliente con variantes de nombre en Busint se vea como uno solo.
  const clientesDisponibles = useMemo(
    () => opcionesClienteKamila(lotes),
    [lotes]
  );
  const lotesFiltrados = useMemo(() => {
    if (!filtroCliente) return lotes;
    return lotes.filter((l) => loteEsDeCliente(l, filtroCliente));
  }, [lotes, filtroCliente]);

  const etapas = useMemo(() => {
    const sum = (campo) => lotesFiltrados.reduce((s, l) => s + (Number(l[campo]) || 0), 0);
    return [
      { id: "cortado", label: "Cortado (total)", icon: "✂️", color: C.violet, bg: C.violetBg, campo: "cantCortada", valor: sum("cantCortada") },
      { id: "bmp", label: "Bodega Materia Prima", icon: "🧶", color: C.amber, bg: C.amberBg, campo: "invBMP", valor: sum("invBMP") },
      { id: "corte", label: "Inventario en Corte", icon: "✂️", color: C.red, bg: C.redBg, campo: "invCorte", valor: sum("invCorte") },
      { id: "planta", label: "En Planta", icon: "🏭", color: C.blue, bg: C.blueBg, campo: "invPlanta", valor: sum("invPlanta") },
      { id: "semiterminado", label: "Semiterminado", icon: "🧵", color: C.amber, bg: C.amberBg, campo: "invSemiterminado", valor: sum("invSemiterminado") },
      { id: "bpt", label: "Bodega Producto Terminado", icon: "📦", color: C.green, bg: C.greenBg, campo: "invBPT", valor: sum("invBPT") },
    ];
  }, [lotesFiltrados]);

  const etapaActiva = etapas.find((e) => e.id === etapaAbierta) || null;

  // (2026-08-28) Al abrir BPT, se busca AUTOMÁTICAMENTE (sin que Fredy
  // tenga que buscar lote por lote) qué pedidos de esos lotes ya tienen
  // factura/traslado en Busint, cruzando por "numped" — mismo mecanismo
  // que ya usa buscarTrasladoBusintPorNumero, pero para todos los lotes de
  // BPT de una vez. El rango de fechas se calcula desde la fecha de
  // entrada a BPT más antigua entre esos lotes (con 15 días de colchón),
  // para no pedirle a Busint un rango más ancho de lo necesario.
  useEffect(() => {
    if (etapaAbierta !== "bpt") return;
    const lotesBPT = lotesFiltrados.filter((l) => Number(l.invBPT) > 0);
    if (!lotesBPT.length) {
      setDocsPorPedido({});
      return;
    }
    let cancelado = false;
    (async () => {
      setCargandoDocs(true);
      setErrorDocs("");
      try {
        // (2026-08-28) OJO: hay lotes que llevan cientos de días en BPT
        // (se vio uno con "426 días" en el reporte viejo) — si se usa la
        // fecha de entrada a BPT más antigua tal cual, el rango a pedirle a
        // Busint puede terminar siendo de más de un año, y esa consulta es
        // tan pesada que la función se cae con un error genérico
        // "internal" (así se vio en la prueba real). Por eso se topa el
        // rango a máximo 180 días hacia atrás — para lotes más viejos que
        // eso simplemente no se revisa su facturación automáticamente
        // (mejor eso que tumbar la consulta para todos).
        const fechasEntBPT = lotesBPT.map((l) => fechaRealEntBPT(l).iso).filter(Boolean).sort();
        const hoy = new Date();
        const iso = (d) => d.toISOString().slice(0, 10);
        const TOPE_DIAS_ATRAS = 180;
        const fechaTope = new Date(hoy);
        fechaTope.setUTCDate(fechaTope.getUTCDate() - TOPE_DIAS_ATRAS);
        let fechaInicio;
        if (fechasEntBPT.length) {
          const masAntigua = new Date(`${fechasEntBPT[0]}T00:00:00Z`);
          masAntigua.setUTCDate(masAntigua.getUTCDate() - 15);
          fechaInicio = iso(masAntigua > fechaTope ? masAntigua : fechaTope);
        } else {
          fechaInicio = iso(fechaTope);
        }
        const fechaFin = iso(hoy);
        setFechaInicioConsultaBPT(fechaInicio);
        const numpeds = [...new Set(lotesBPT.map((l) => String(l.numPedido || "").trim()).filter(Boolean))];
        const llamar = httpsCallable(functionsClient, "getDocumentosPorPedidoBusint");
        const resp = await llamar({ fechaInicio, fechaFin, numpeds });
        if (!cancelado) setDocsPorPedido(resp.data?.documentosPorPedido || {});
      } catch (err) {
        if (!cancelado) setErrorDocs(err?.message || "No se pudo consultar la facturación de estos pedidos.");
      } finally {
        if (!cancelado) setCargandoDocs(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [etapaAbierta, lotesFiltrados]);

  const filasDetalle = useMemo(() => {
    if (!etapaActiva) return [];
    let filas = lotesFiltrados
      .filter((l) => Number(l[etapaActiva.campo]) > 0)
      .sort((a, b) => Number(b[etapaActiva.campo]) - Number(a[etapaActiva.campo]));
    if (etapaActiva.id === "bpt") {
      filas = filas.map((l) => {
        const docs = docsPorPedido[String(l.numPedido || "").trim()] || [];
        const docsFacturables = docs.filter((d) => d.tipo === "FAC" || d.tipo === "TCO" || d.tipo === "TEX");
        // Si el lote entró a BPT antes del rango que realmente se le pidió
        // a Busint (se topa a 180 días para no tumbar la consulta, ver
        // nota arriba), no se puede afirmar que esté "Sin facturar" — puede
        // que sí tenga documento, simplemente más viejo de lo que se
        // revisó. Se marca aparte para no dar un falso "Sin facturar".
        const fechaBPTLote = fechaRealEntBPT(l).iso;
        const fueraDeRango = fechaInicioConsultaBPT && fechaBPTLote && fechaBPTLote < fechaInicioConsultaBPT;
        return { ...l, _docs: docs, _facturado: docsFacturables.length > 0, _fueraDeRango: fueraDeRango };
      });
      if (soloPendientesBPT) filas = filas.filter((l) => !l._facturado && !l._fueraDeRango);
    }
    return filas;
  }, [lotesFiltrados, etapaActiva, docsPorPedido, soloPendientesBPT]);

  const pendientesBPT = useMemo(() => {
    if (etapaActiva?.id !== "bpt") return 0;
    const lotesBPT = lotesFiltrados.filter((l) => Number(l.invBPT) > 0);
    return lotesBPT.filter((l) => {
      const fechaBPTLote = fechaRealEntBPT(l).iso;
        const fueraDeRango = fechaInicioConsultaBPT && fechaBPTLote && fechaBPTLote < fechaInicioConsultaBPT;
      if (fueraDeRango) return false; // no verificado, no cuenta como "pendiente confirmado"
      const docs = docsPorPedido[String(l.numPedido || "").trim()] || [];
      return !docs.some((d) => d.tipo === "FAC" || d.tipo === "TCO" || d.tipo === "TEX");
    }).length;
  }, [lotesFiltrados, etapaActiva, docsPorPedido, fechaInicioConsultaBPT]);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 4 }}>
        <div style={{ fontSize: 22, fontWeight: 800, color: C.ink }}>🧵 Tubo Productivo</div>
        <Btn small variant="secondary" onClick={cargar} disabled={cargando}>
          {cargando ? "Actualizando..." : "🔄 Actualizar"}
        </Btn>
      </div>
      <div style={{ fontSize: 13, color: C.slate, marginBottom: 16 }}>
        En vivo desde Busint: cuánto hay en cada etapa de producción ahora mismo. Clic en una tarjeta para ver el detalle, sin salir de esta pantalla.
        {actualizadoEn && <span> · Actualizado {actualizadoEn.toLocaleTimeString()}</span>}
      </div>
      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, marginBottom: 4, textTransform: "uppercase" }}>Cliente</div>
        <select
          value={filtroCliente}
          onChange={(e) => setFiltroCliente(e.target.value)}
          style={{ fontSize: 13, padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.white, color: C.ink, minWidth: 260 }}
        >
          <option value="">Todos los clientes</option>
          {clientesDisponibles.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {error && (
        <div style={{ padding: 12, borderRadius: 8, background: C.redBg, color: C.red, fontSize: 13, fontWeight: 600, marginBottom: 16 }}>
          ⚠ {error}
        </div>
      )}
      {cargando ? (
        <div style={{ padding: 24, textAlign: "center", color: C.slate, fontSize: 13 }}>Consultando Busint...</div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 20 }}>
            {etapas.map((e) => (
              <KPI
                key={e.id}
                icon={e.icon}
                label={e.label}
                value={`${fmtNum(e.valor)} und.`}
                color={e.color}
                bg={etapaAbierta === e.id ? e.color + "22" : e.bg}
                sub={`${lotesFiltrados.filter((l) => Number(l[e.campo]) > 0).length} lotes`}
                onClick={() => { setEtapaAbierta(etapaAbierta === e.id ? null : e.id); setSoloPendientesBPT(false); }}
              />
            ))}
          </div>
          {etapaActiva && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: C.ink }}>
                  {etapaActiva.label} — {filasDetalle.length} lotes ({fmtNum(etapaActiva.valor)} und.)
                </div>
                {etapaActiva.id === "bpt" && (
                  <div style={{ display: "flex", gap: 4, background: C.canvas, borderRadius: 8, padding: 3, border: `1px solid ${C.border}` }}>
                    <button
                      onClick={() => setSoloPendientesBPT(false)}
                      style={{
                        border: "none", borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer",
                        background: !soloPendientesBPT ? C.white : "transparent", color: !soloPendientesBPT ? C.ink : C.slate,
                      }}
                    >
                      Todos
                    </button>
                    <button
                      onClick={() => setSoloPendientesBPT(true)}
                      style={{
                        border: "none", borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer",
                        background: soloPendientesBPT ? C.white : "transparent", color: soloPendientesBPT ? C.red : C.slate,
                      }}
                    >
                      Pendientes por despachar {!cargandoDocs && `(${pendientesBPT})`}
                    </button>
                  </div>
                )}
              </div>
              {etapaActiva.id === "bpt" && cargandoDocs && (
                <div style={{ fontSize: 12, color: C.slate, marginBottom: 8 }}>Buscando facturas/traslados de estos pedidos en Busint...</div>
              )}
              {etapaActiva.id === "bpt" && errorDocs && (
                <div style={{ padding: 10, borderRadius: 8, background: C.redBg, color: C.red, fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                  ⚠ {errorDocs}
                </div>
              )}
              <Tabla
                columnas={[
                  { key: "numLote", label: "Lote" },
                  { key: "numPedido", label: "Pedido" },
                  { key: "nombreCliente", label: "Cliente" },
                  { key: "linea", label: "Línea", render: (f) => f.linea || "—" },
                  { key: "referencia", label: "Referencia" },
                  { key: "unidades", label: "Unidades", align: "right", render: (f) => fmtNum(Number(f[etapaActiva.campo]) || 0) },
                  ...(etapaActiva.id === "semiterminado"
                    ? [
                        { key: "dondeEsta", label: "Dónde está", render: (f) => <CeldaDondeEstaLote lote={f} /> },
                        { key: "quienLoTiene", label: "Quién lo tiene", render: (f) => <CeldaQuienLoTieneLote lote={f} programaciones={programacionesProcesos} /> },
                      ]
                    : []),
                  ...(etapaActiva.id === "bpt"
                    ? [{
                        key: "documento",
                        label: "Documento",
                        render: (f) => {
                          if (f._fueraDeRango && (!f._docs || !f._docs.length)) {
                            return <span title="Este lote entró a BPT antes del rango revisado (180 días) — no se pudo confirmar." style={{ fontSize: 11, fontWeight: 700, color: C.slate, background: C.canvas, padding: "2px 8px", borderRadius: 20, border: `1px solid ${C.border}` }}>No verificado (muy antiguo)</span>;
                          }
                          if (!f._docs || !f._docs.length) {
                            return <span style={{ fontSize: 11, fontWeight: 700, color: C.red, background: C.redBg, padding: "2px 8px", borderRadius: 20 }}>Sin facturar</span>;
                          }
                          return (
                            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                              {f._docs.map((d, i) => (
                                <span
                                  key={i}
                                  style={{
                                    fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20, whiteSpace: "nowrap",
                                    background: d.tipo === "FAC" ? C.greenBg : (d.tipo === "DTE" || d.tipo === "DTC") ? C.redBg : C.blueBg,
                                    color: d.tipo === "FAC" ? C.green : (d.tipo === "DTE" || d.tipo === "DTC") ? C.red : C.blue,
                                  }}
                                >
                                  {d.tipo} {d.doc ? `#${d.doc}` : ""} {d.fecha ? `· ${fmtFechaISO(d.fecha)}` : ""}
                                </span>
                              ))}
                            </div>
                          );
                        },
                      }]
                    : []),
                ]}
                filas={filasDetalle}
                vacio="No hay lotes en esta etapa."
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

// (2026-08-28) "Buscar por línea" — pedido de Fredy: cuando le preguntan
// cuánto hay de un cliente en una línea puntual (caballero/dama/niño, el
// campo "linea" de ApiGen_PanelControlFlujoOperacional — confirmado con
// datos reales, es distinto de "categoria" que es el tipo de prenda como
// cachetero/leggings), hoy le toca buscar a mano por varias pestañas de
// Informes. Acá se filtra por cliente y/o línea y se ve de una vez cuánto
// hay pendiente (sumando lo que está en BMP+Corte+Planta+Semiterminado+BPT,
// es decir, todavía no despachado) y cuánto se ha cortado en total, con
// clic para ver los lotes puntuales detrás de cada combinación.
function agruparPorCategoria(lotesGrupo) {
  const mapa = new Map();
  lotesGrupo.forEach((l) => {
    const categoria = l.categoria || "(Sin categoría)";
    if (!mapa.has(categoria)) {
      mapa.set(categoria, { categoria, numLotes: 0, unidadesPendientes: 0, cantCortada: 0 });
    }
    const c = mapa.get(categoria);
    const pendientes =
      (Number(l.invBMP) || 0) +
      (Number(l.invCorte) || 0) +
      (Number(l.invPlanta) || 0) +
      (Number(l.invSemiterminado) || 0) +
      (Number(l.invBPT) || 0);
    c.numLotes += 1;
    c.unidadesPendientes += pendientes;
    c.cantCortada += Number(l.cantCortada) || 0;
  });
  return [...mapa.values()].sort((a, b) => b.unidadesPendientes - a.unidadesPendientes);
}

function BuscarPorLineaView() {
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [lotes, setLotes] = useState([]);
  const [actualizadoEn, setActualizadoEn] = useState(null);
  const [filtroCliente, setFiltroCliente] = useState("");
  const [filtroLinea, setFiltroLinea] = useState("");
  const [grupoAbierto, setGrupoAbierto] = useState(null);

  async function cargar() {
    setCargando(true);
    setError("");
    try {
      const llamar = httpsCallable(functionsClient, "getCargaPlaneacionDesdeBusintGen");
      const resp = await llamar();
      const filasBusint = resp.data?.lotes || [];
      setLotes(construirLotesDesdeBusintGen(filasBusint));
      setActualizadoEn(new Date());
    } catch (err) {
      setError(err?.message || "No se pudo consultar Busint.");
    } finally {
      setCargando(false);
    }
  }
  useEffect(() => {
    cargar();
  }, []);

  const clientes = useMemo(
    () => opcionesClienteKamila(lotes),
    [lotes]
  );
  const lineas = useMemo(() => [...new Set(lotes.map((l) => l.linea).filter(Boolean))].sort(), [lotes]);

  const lotesFiltrados = useMemo(() => {
    return lotes.filter((l) => {
      if (!loteEsDeCliente(l, filtroCliente)) return false;
      if (filtroLinea && l.linea !== filtroLinea) return false;
      return true;
    });
  }, [lotes, filtroCliente, filtroLinea]);

  const grupos = useMemo(() => {
    const mapa = new Map();
    lotesFiltrados.forEach((l) => {
      const cliente = clienteSeparadoKamila(l);
      const linea = l.linea || "(Sin línea)";
      const clave = `${cliente}||${linea}`;
      if (!mapa.has(clave)) {
        mapa.set(clave, { clave, cliente, linea, lotes: [], unidadesPendientes: 0, cantCortada: 0 });
      }
      const g = mapa.get(clave);
      const pendientes =
        (Number(l.invBMP) || 0) +
        (Number(l.invCorte) || 0) +
        (Number(l.invPlanta) || 0) +
        (Number(l.invSemiterminado) || 0) +
        (Number(l.invBPT) || 0);
      g.lotes.push(l);
      g.unidadesPendientes += pendientes;
      g.cantCortada += Number(l.cantCortada) || 0;
    });
    return [...mapa.values()].sort((a, b) => b.unidadesPendientes - a.unidadesPendientes);
  }, [lotesFiltrados]);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 4 }}>
        <div style={{ fontSize: 22, fontWeight: 800, color: C.ink }}>🔍 Buscar por Línea</div>
        <Btn small variant="secondary" onClick={cargar} disabled={cargando}>
          {cargando ? "Actualizando..." : "🔄 Actualizar"}
        </Btn>
      </div>
      <div style={{ fontSize: 13, color: C.slate, marginBottom: 16 }}>
        En vivo desde Busint. Filtra por cliente y/o línea para ver de una vez cuánto hay pendiente (sin despachar) de esa combinación.
        {actualizadoEn && <span> · Actualizado {actualizadoEn.toLocaleTimeString()}</span>}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "end", marginBottom: 16, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, marginBottom: 4, textTransform: "uppercase" }}>Cliente</div>
          <select
            value={filtroCliente}
            onChange={(e) => { setFiltroCliente(e.target.value); setGrupoAbierto(null); }}
            style={{ fontSize: 13, padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.white, color: C.ink, minWidth: 220 }}
          >
            <option value="">Todos los clientes</option>
            {clientes.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, marginBottom: 4, textTransform: "uppercase" }}>Línea</div>
          <select
            value={filtroLinea}
            onChange={(e) => { setFiltroLinea(e.target.value); setGrupoAbierto(null); }}
            style={{ fontSize: 13, padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.white, color: C.ink, minWidth: 180 }}
          >
            <option value="">Todas las líneas</option>
            {lineas.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
      </div>
      {error && (
        <div style={{ padding: 12, borderRadius: 8, background: C.redBg, color: C.red, fontSize: 13, fontWeight: 600, marginBottom: 16 }}>
          ⚠ {error}
        </div>
      )}
      {cargando ? (
        <div style={{ padding: 24, textAlign: "center", color: C.slate, fontSize: 13 }}>Consultando Busint...</div>
      ) : grupos.length === 0 ? (
        <div style={{ padding: 24, textAlign: "center", color: C.slate, fontSize: 13 }}>No hay lotes que coincidan con ese filtro.</div>
      ) : (
        <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: C.ink }}>
                <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Cliente</th>
                <th style={{ padding: "9px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10 }}>Línea</th>
                <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}># Lotes</th>
                <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Pendiente (und.)</th>
                <th style={{ padding: "9px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10 }}>Cortado total (und.)</th>
                <th style={{ padding: "9px 12px", color: C.seam, textAlign: "center", fontWeight: 700, fontSize: 10 }}></th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g, i) => {
                const abierto = grupoAbierto === g.clave;
                return (
                  <Fragment key={g.clave}>
                    <tr
                      onClick={() => setGrupoAbierto(abierto ? null : g.clave)}
                      style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}`, cursor: "pointer" }}
                    >
                      <td style={{ padding: "8px 12px", fontWeight: 700, color: C.ink }}>{g.cliente}</td>
                      <td style={{ padding: "8px 12px" }}>{g.linea}</td>
                      <td style={{ padding: "8px 12px", textAlign: "right", color: C.slate }}>{g.lotes.length}</td>
                      <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, color: C.blue }}>{fmtNum(g.unidadesPendientes)}</td>
                      <td style={{ padding: "8px 12px", textAlign: "right", color: C.slate }}>{fmtNum(g.cantCortada)}</td>
                      <td style={{ padding: "8px 12px", textAlign: "center", color: C.slate }}>{abierto ? "▲" : "▼"}</td>
                    </tr>
                    {abierto && (
                      <tr>
                        <td colSpan={6} style={{ padding: "0 12px 14px 12px", background: C.canvas }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", margin: "10px 0 6px" }}>
                            Por categoría
                          </div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
                            {agruparPorCategoria(g.lotes).map((c) => (
                              <div
                                key={c.categoria}
                                style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 12px", minWidth: 150 }}
                              >
                                <div style={{ fontSize: 12, fontWeight: 700, color: C.ink }}>{c.categoria}</div>
                                <div style={{ fontSize: 11, color: C.slate }}>{c.numLotes} lote{c.numLotes === 1 ? "" : "s"} · cortado {fmtNum(c.cantCortada)}</div>
                                <div style={{ fontSize: 13, fontWeight: 800, color: C.blue }}>{fmtNum(c.unidadesPendientes)} und. pend.</div>
                              </div>
                            ))}
                          </div>
                          <Tabla
                            columnas={[
                              { key: "categoria", label: "Categoría" },
                              { key: "numLote", label: "Lote" },
                              { key: "numPedido", label: "Pedido" },
                              { key: "referencia", label: "Referencia" },
                              { key: "ubicacionActual", label: "Ubicación", render: (f) => <UbicacionBadge ubicacion={f.ubicacionActual} /> },
                              { key: "unidadesUbicacion", label: "Und. en esa ubicación", align: "right", render: (f) => fmtNum(f.unidadesUbicacion) },
                              { key: "cantCortada", label: "Cortado", align: "right", render: (f) => fmtNum(f.cantCortada) },
                              { key: "fechaEntregaPedidoISO", label: "Fecha entrega pedido", render: (f) => fmtFechaISO(f.fechaEntregaPedidoISO) },
                            ]}
                            filas={g.lotes}
                            vacio="Sin lotes."
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── ENTRADAS DE TALLERES (ritmo de ingreso, plantas, categorías, clientes) ──────
// (2026-10-08, a pedido de Fredy) Lee la misma carga de "Entradas de Planta"
// que alimenta el módulo Planta (Excel o sincronización con Busint) y
// responde: ¿cuántos lotes me están entrando por día y por semana?, ¿cómo va
// cada planta contra el mes anterior?, ¿qué categoría hago más? y, para el
// cliente, cruza el lote/pedido de cada entrada con las cargas de Planeación
// (Hoja1 / panel de Busint). Solo cuenta ENTRADAS (cantidad > 0): las
// devoluciones no son lotes que ingresan.
function isoLunes(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // lunes = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
function isoSumarDias(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function mesAnteriorDe(mes) {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const NOMBRE_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function nombreMes(mes) {
  const [y, m] = mes.split("-").map(Number);
  return `${NOMBRE_MES[m - 1]} ${y}`;
}
// (2026-10-09, a pedido de Fredy) Las UNIDADES son netas: una devolución (que
// aquí es la corrección de una entrada mal hecha o de un precio) viene con
// unidades negativas y anula la entrada original; el lote vuelve a entrar ya
// corregido. Así coincide con Estadísticas de Planta. Un lote cuenta como
// lote solo si en ese grupo le queda algo neto (> 0).
function contarLotesNetos(lista) {
  const neto = new Map();
  lista.forEach((e) => {
    const id = String(e.numLote ?? `e${e.numEnt}`);
    neto.set(id, (neto.get(id) || 0) + e.cantidad);
  });
  let n = 0;
  neto.forEach((v) => {
    if (v > 0.0001) n += 1;
  });
  return n;
}
function agruparEntradas(lista, claveFn) {
  const m = new Map();
  lista.forEach((e) => {
    const k = claveFn(e);
    if (!m.has(k)) m.set(k, { clave: k, lista: [], unidades: 0, entradas: 0 });
    const g = m.get(k);
    g.lista.push(e);
    g.unidades += e.cantidad;
    g.entradas += 1;
  });
  return [...m.values()].map((g) => ({ clave: g.clave, unidades: g.unidades, entradas: g.entradas, lotes: contarLotesNetos(g.lista) }));
}
// Kamila maneja dos clientes (uno por país): "KAMILA GROUP SAS-KAMILA COLOMBIA"
// y "KAMILA VENEZUELA-KAMILA VENEZUELA". Aquí NO se juntan (como hace el
// "clienteAgrupado" de los informes) -- Fredy pidió ver Colombia y Venezuela
// aparte.
function etiquetaClienteEntradas(nombre) {
  const n = String(nombre || "").toUpperCase();
  if (n.includes("KAMILA") && n.includes("VENEZUELA")) return "KAMILA VENEZUELA";
  if (n.includes("KAMILA") && n.includes("COLOMBIA")) return "KAMILA COLOMBIA";
  return String(nombre || "").trim();
}
function BarraH({ valor, max, color }) {
  return (
    <div style={{ background: C.canvas, borderRadius: 4, height: 10, width: "100%", minWidth: 80 }}>
      <div style={{ width: `${max ? Math.max(2, (valor / max) * 100) : 0}%`, background: color || C.blue, height: 10, borderRadius: 4 }} />
    </div>
  );
}
function DeltaTxt({ actual, anterior, sufijo = "" }) {
  if (!anterior) return <span style={{ color: C.slate }}>{actual ? "nuevo" : "—"}</span>;
  const pct = ((actual - anterior) / anterior) * 100;
  const color = pct > 0.5 ? C.green : pct < -0.5 ? C.red : C.slate;
  return <span style={{ color, fontWeight: 700 }}>{`${pct > 0 ? "+" : ""}${Math.round(pct)}%${sufijo}`}</span>;
}
// ─── POR REFERENCIA ────────────────────────────────────────────────────────────
// (2026-10-09, a pedido de Fredy) Qué referencias se han hecho más y cuántas
// veces se repiten. OJO: RefExt es el código de la FAMILIA (ej. 985600 junta 44
// referencias distintas, una por diseño/color); la referencia real es RefN.
// Modo "Referencia": una fila por RefN. Modo "Familia": una fila por RefExt, y
// al abrirla se ven las referencias que contiene.
function ReferenciasView({ lista, clienteDe }) {
  const [modo, setModo] = useState("ref"); // ref | familia
  const [cat, setCat] = useState("todas");
  const [cli, setCli] = useState("todos");
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(null);
  const [verTodas, setVerTodas] = useState(false);
  const [detalle, setDetalle] = useState(null);
  const sinCli = "Sin identificar";
  const categorias = useMemo(() => [...new Set(lista.map((e) => e.categoria || "(Sin categoría)"))].sort(), [lista]);
  const clientes = useMemo(() => {
    const m = new Map();
    lista.forEach((e) => {
      const c = clienteDe(e) || sinCli;
      m.set(c, (m.get(c) || 0) + e.cantidad);
    });
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  }, [lista]);
  const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  const qn = q.trim().toLowerCase();
  const filtrada = useMemo(
    () =>
      lista.filter((e) => {
        if (cat !== "todas" && (e.categoria || "(Sin categoría)") !== cat) return false;
        if (cli !== "todos" && (clienteDe(e) || sinCli) !== cli) return false;
        if (qn && ![e.refN, e.refExt, e.descripcion, e.categoria].join(" ").toLowerCase().includes(qn)) return false;
        return true;
      }),
    [lista, cat, cli, qn]
  );
  const filas = useMemo(() => {
    const m = new Map();
    filtrada.forEach((e) => {
      const k = modo === "ref" ? String(e.refN || e.refExt || "—") : String(e.refExt || e.refN || "—");
      if (!m.has(k)) m.set(k, { k, lista: [], desc: new Map(), cat: new Map(), cli: new Map(), pv: 0, pq: 0 });
      const g = m.get(k);
      g.lista.push(e);
      if (e.descripcion) g.desc.set(e.descripcion, (g.desc.get(e.descripcion) || 0) + 1);
      const c = e.categoria || "(Sin categoría)";
      g.cat.set(c, (g.cat.get(c) || 0) + 1);
      const cl = clienteDe(e) || sinCli;
      g.cli.set(cl, (g.cli.get(cl) || 0) + Math.max(0, e.cantidad));
      if (e.cantidad > 0 && e.precioEntrada > 0) {
        g.pv += e.precioEntrada * e.cantidad;
        g.pq += e.cantidad;
      }
    });
    return [...m.values()]
      .map((g) => ({
        k: g.k,
        lista: g.lista,
        unidades: g.lista.reduce((s, e) => s + e.cantidad, 0),
        lotes: contarLotesNetos(g.lista),
        descripcion: top(g.desc),
        categoria: top(g.cat),
        cliente: top(g.cli),
        variantes: new Set(g.lista.map((e) => String(e.refN || e.refExt || "—"))).size,
        precio: g.pq ? g.pv / g.pq : 0,
      }))
      .filter((g) => g.unidades > 0)
      .sort((a, b) => b.unidades - a.unidades || b.lotes - a.lotes);
  }, [filtrada, modo]);
  const maxU = Math.max(1, ...filas.map((f) => f.unidades));
  const visibles = verTodas ? filas : filas.slice(0, 40);
  const sinDescripcion = filas.length > 0 && filas.every((f) => !f.descripcion);
  const th = { textAlign: "left", padding: "8px 10px", fontSize: 11, color: C.slate, fontWeight: 700, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const td = { padding: "8px 10px", fontSize: 12, color: C.ink, borderBottom: `1px solid ${C.border}` };
  const sel = { padding: "7px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 12, color: C.ink, background: C.white, fontFamily: "inherit", maxWidth: 220 };
  const chip = (activo) => ({ padding: "5px 12px", borderRadius: 16, fontSize: 12, fontWeight: 700, cursor: "pointer", border: `1.5px solid ${activo ? C.ink : C.border}`, background: activo ? C.ink : C.white, color: activo ? C.white : C.ink });
  return (
    <div>
      {detalle && <DetalleEntregasModal titulo={detalle.titulo} lista={detalle.lista} clienteDe={clienteDe} onClose={() => setDetalle(null)} />}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <span onClick={() => { setModo("ref"); setAbierto(null); }} style={chip(modo === "ref")}>Referencia exacta</span>
        <span onClick={() => { setModo("familia"); setAbierto(null); }} style={chip(modo === "familia")}>Familia (código)</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 Buscar referencia o descripción…" style={{ ...sel, minWidth: 220, maxWidth: 300 }} />
        <select value={cat} onChange={(e) => setCat(e.target.value)} style={sel}>
          <option value="todas">Todas las categorías</option>
          {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={cli} onChange={(e) => setCli(e.target.value)} style={sel}>
          <option value="todos">Todos los clientes</option>
          {clientes.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div style={{ fontSize: 11, color: C.slate, marginBottom: 10, lineHeight: 1.5 }}>
        {modo === "ref"
          ? "Cada fila es una referencia real (un diseño/color). Unidades netas: ya se restaron las correcciones. \"Lotes\" = cuántas veces se ha repetido. Clic en una fila para ver sus lotes."
          : "Cada fila es el código de familia (RefExt), que junta varias referencias del mismo producto. Clic para ver las referencias que contiene."}
        {sinDescripcion ? " Aún no hay descripciones guardadas: se llenan al traer el año desde Busint (Planta → Resumen → Traer de Busint → Año completo)." : ""}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={th}>#</th>
              <th style={th}>{modo === "ref" ? "Referencia" : "Familia"}</th>
              <th style={th}>Descripción</th>
              <th style={th}>Categoría</th>
              <th style={{ ...th, minWidth: 120 }}> </th>
              <th style={{ ...th, textAlign: "right" }}>Unidades</th>
              <th style={{ ...th, textAlign: "right" }}>Lotes</th>
              <th style={{ ...th, textAlign: "right" }} title="Precio de confección promedio ponderado por unidades">Precio prom.</th>
              <th style={th}>Cliente principal</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((f, i) => {
              const ab = abierto === f.k;
              return (
                <Fragment key={f.k}>
                  <tr onClick={() => setAbierto(ab ? null : f.k)} style={{ cursor: "pointer", background: ab ? C.canvas : "transparent" }}>
                    <td style={{ ...td, color: C.slate }}>{i + 1}</td>
                    <td style={{ ...td, fontWeight: 800, whiteSpace: "nowrap" }}>
                      {ab ? "▾" : "▸"} {f.k}
                      {modo === "familia" && f.variantes > 1 ? <span style={{ color: C.slate, fontWeight: 600, fontSize: 11 }}> · {f.variantes} referencias</span> : null}
                    </td>
                    <td style={{ ...td, maxWidth: 300, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={f.descripcion}>{f.descripcion || <span style={{ color: C.slate }}>—</span>}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{f.categoria}</td>
                    <td style={td}><BarraH valor={f.unidades} max={maxU} color={C.blue} /></td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 800 }}>{fmtNum(f.unidades)}</td>
                    <td style={{ ...td, textAlign: "right" }}>{fmtNum(f.lotes)}</td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>{f.precio ? `$${fmtNum(Math.round(f.precio))}` : "—"}</td>
                    <td style={{ ...td, whiteSpace: "nowrap", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis" }}>{f.cliente}</td>
                  </tr>
                  {ab && (
                    <tr>
                      <td colSpan={9} style={{ padding: "10px 14px", background: C.canvas, borderBottom: `1px solid ${C.border}` }}>
                        {modo === "familia" ? (
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, marginBottom: 4 }}>Referencias que contiene esta familia</div>
                            {agruparEntradas(f.lista, (e) => String(e.refN || e.refExt || "—"))
                              .sort((a, b) => b.unidades - a.unidades)
                              .slice(0, 15)
                              .map((s) => {
                                const d = f.lista.find((e) => String(e.refN || e.refExt || "—") === s.clave && e.descripcion)?.descripcion;
                                return (
                                  <div key={s.clave} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12, padding: "3px 0" }}>
                                    <span style={{ color: C.ink }}><strong>{s.clave}</strong>{d ? <span style={{ color: C.slate }}> · {d}</span> : null}</span>
                                    <span style={{ color: C.slate, whiteSpace: "nowrap" }}><strong style={{ color: C.ink }}>{fmtNum(s.unidades)}</strong> und · {s.lotes} lotes</span>
                                  </div>
                                );
                              })}
                          </div>
                        ) : (
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, marginBottom: 4 }}>
                              Últimas entradas de esta referencia{f.lista[0]?.refExt && String(f.lista[0].refExt) !== f.k ? ` (familia ${f.lista[0].refExt})` : ""}
                            </div>
                            {[...f.lista]
                              .sort((a, b) => b.fecha.localeCompare(a.fecha))
                              .slice(0, 12)
                              .map((e) => (
                                <div key={`${e.numEnt}|${e.fecha}|${e.esDevolucion ? "D" : "E"}`} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12, padding: "3px 0", color: e.cantidad < 0 ? C.red : C.ink }}>
                                  <span>{fmtFechaISO(e.fecha).slice(0, 5)} · lote <strong>{e.numLote ?? "—"}</strong> · {e.nombrePlanta} · {clienteDe(e) || "Sin identificar"}{e.cantidad < 0 ? " · corrección" : ""}</span>
                                  <span style={{ whiteSpace: "nowrap" }}><strong>{fmtNum(e.cantidad)}</strong> und{e.precioEntrada ? ` · $${fmtNum(e.precioEntrada)}` : ""}</span>
                                </div>
                              ))}
                          </div>
                        )}
                        <div style={{ marginTop: 8 }}>
                          <Btn variant="secondary" small onClick={() => setDetalle({ titulo: `${modo === "ref" ? "Referencia" : "Familia"} ${f.k}`, lista: f.lista })}>Ver todos los lotes</Btn>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!filas.length && (
              <tr><td colSpan={9} style={{ ...td, textAlign: "center", color: C.slate, padding: 24 }}>No hay referencias con esos filtros.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {filas.length > 40 && (
        <div style={{ textAlign: "center", marginTop: 10 }}>
          <Btn variant="secondary" small onClick={() => setVerTodas(!verTodas)}>{verTodas ? "Ver solo las 40 primeras" : `Ver las ${filas.length} referencias`}</Btn>
        </div>
      )}
    </div>
  );
}

// (2026-11-16, a pedido de Fredy) Planeación → Plantas: todo lo de las plantas y talleres externos en un solo lugar. Las dos últimas
// pestañas son las pantallas que estaban en Planta Yanko (mismo código, ver plantas-vistas.jsx); la primera es la comparación contra el
// mes anterior de «Entradas de Talleres».
function PlantasView({ entradas, cargas, cargaEntradas, onSubir, isAdmin }) {
  const [tab, setTab] = useState("mes");
  const TABS = [["mes", "Contra el mes anterior"], ["estadisticas", "Por planta y categoría"], ["entregas", "Dashboard de entregas"]];
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {TABS.map(([k, t]) => (
          <button key={k} onClick={() => setTab(k)} style={{ padding: "8px 16px", borderRadius: 999, border: `1.5px solid ${tab === k ? C.ink : C.border}`, background: tab === k ? C.ink : C.white, color: tab === k ? C.white : C.ink, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>{t}</button>
        ))}
      </div>
      {tab === "mes" && <EntradasTalleresView entradas={entradas} cargas={cargas} />}
      {tab === "estadisticas" && <EstadisticasPlantaView cargaActiva={cargaEntradas} />}
      {tab === "entregas" && <DashboardEntregasView cargaActiva={cargaEntradas} onSubir={onSubir} isAdmin={isAdmin} />}
    </div>
  );
}
function EntradasTalleresView({ entradas, cargas }) {
  // Todas las entradas con fecha, incluidas las correcciones (cantidad negativa): las unidades salen netas.
  const buenas = useMemo(() => entradas.filter((e) => e.fecha), [entradas]);
  const ultimaFecha = useMemo(() => buenas.reduce((m, e) => (e.fecha > m ? e.fecha : m), ""), [buenas]);
  const meses = useMemo(() => [...new Set(buenas.map((e) => e.fecha.slice(0, 7)))].sort().reverse(), [buenas]);
  const [mes, setMes] = useState("");
  const [vistaGrupo, setVistaGrupo] = useState("categoria");
  const [periodoCat, setPeriodoCat] = useState("todo");
  const [mercado, setMercado] = useState("todos");
  const [abierto, setAbierto] = useState(null);
  useEffect(() => {
    if (meses.length && !meses.includes(mes)) setMes(meses[0]);
  }, [meses]);

  // ── Ritmo: por semana y por día ──
  const semanas = useMemo(() => {
    const g = agruparEntradas(buenas, (e) => isoLunes(e.fecha));
    return g.sort((a, b) => a.clave.localeCompare(b.clave)).slice(-10);
  }, [buenas]);
  const lunesActual = ultimaFecha ? isoLunes(ultimaFecha) : "";
  const semanaEnCurso = ultimaFecha && ultimaFecha < isoSumarDias(lunesActual, 4); // aún no llega al viernes
  const semanasCompletas = semanas.filter((s) => !(semanaEnCurso && s.clave === lunesActual));
  const semUlt = semanasCompletas[semanasCompletas.length - 1];
  const semAnt = semanasCompletas[semanasCompletas.length - 2];
  const dias = useMemo(() => {
    const g = agruparEntradas(buenas, (e) => e.fecha);
    return g.sort((a, b) => a.clave.localeCompare(b.clave)).slice(-15);
  }, [buenas]);
  const maxSem = Math.max(1, ...semanas.map((s) => s.lotes));
  const maxDia = Math.max(1, ...dias.map((d) => d.lotes));

  // ── Plantas: mes seleccionado vs mes anterior (mismo tramo de días si el mes va en curso) ──
  const mesPrev = mes ? mesAnteriorDe(mes) : "";
  const enCurso = mes && ultimaFecha.slice(0, 7) === mes;
  const diaCorte = enCurso ? Number(ultimaFecha.slice(8, 10)) : 31;
  const tablaPlantas = useMemo(() => {
    if (!mes) return [];
    const act = agruparEntradas(buenas.filter((e) => e.fecha.slice(0, 7) === mes), (e) => e.nombrePlanta);
    const ant = agruparEntradas(
      buenas.filter((e) => e.fecha.slice(0, 7) === mesPrev && Number(e.fecha.slice(8, 10)) <= diaCorte),
      (e) => e.nombrePlanta
    );
    const mapAnt = new Map(ant.map((g) => [g.clave, g]));
    const nombres = new Set([...act.map((g) => g.clave), ...ant.map((g) => g.clave)]);
    return [...nombres]
      .map((n) => {
        const a = act.find((g) => g.clave === n);
        const p = mapAnt.get(n);
        return { planta: n, lotes: a?.lotes || 0, unidades: a?.unidades || 0, lotesAnt: p?.lotes || 0, unidadesAnt: p?.unidades || 0 };
      })
      .sort((x, y) => y.unidades - x.unidades);
  }, [buenas, mes, mesPrev, diaCorte]);
  const totPlantas = tablaPlantas.reduce(
    (t, f) => ({ lotes: t.lotes + f.lotes, unidades: t.unidades + f.unidades, lotesAnt: t.lotesAnt + f.lotesAnt, unidadesAnt: t.unidadesAnt + f.unidadesAnt }),
    { lotes: 0, unidades: 0, lotesAnt: 0, unidadesAnt: 0 }
  );

  // ── Categorías / clientes ──
  const periodoBase = useMemo(() => (periodoCat === "todo" ? buenas : buenas.filter((e) => e.fecha.slice(0, 7) === periodoCat)), [buenas, periodoCat]);
  const mapaCliente = useMemo(() => {
    const porLote = new Map();
    const porPedido = new Map();
    [...(cargas || [])]
      .sort((a, b) => (a.creadoEn || a.fecha || "").localeCompare(b.creadoEn || b.fecha || ""))
      .forEach((c) =>
        (c.lotes || []).forEach((l) => {
          const cli = etiquetaClienteEntradas(l.nombreCliente || l.clienteAgrupado);
          if (!cli) return;
          if (l.numLote !== undefined && l.numLote !== null && l.numLote !== "") porLote.set(String(l.numLote), cli);
          if (l.numPedido !== undefined && l.numPedido !== null && l.numPedido !== "") porPedido.set(String(l.numPedido), cli);
        })
      );
    return { porLote, porPedido };
  }, [cargas]);
  // Primero el cliente que trae la entrada desde Busint (orden de producción);
  // si no lo trae (cargas hechas con el Excel) se busca en el panel de Planeación.
  const clienteDe = (e) =>
    (e.cliente ? etiquetaClienteEntradas(e.cliente) : null) ||
    mapaCliente.porLote.get(String(e.numLote ?? "")) ||
    mapaCliente.porPedido.get(String(e.nPedido ?? "")) ||
    null;
  const periodoLista = useMemo(() => {
    if (mercado === "todos") return periodoBase;
    return periodoBase.filter((e) => {
      const c = clienteDe(e);
      if (mercado === "kamila_co") return c === "KAMILA COLOMBIA";
      if (mercado === "kamila_ve") return c === "KAMILA VENEZUELA";
      if (mercado === "sin") return !c;
      return !!c && c !== "KAMILA COLOMBIA" && c !== "KAMILA VENEZUELA"; // "otros"
    });
  }, [periodoBase, mercado, mapaCliente]);
  const resumenMercados = useMemo(() => {
    return ["KAMILA COLOMBIA", "KAMILA VENEZUELA"].map((nombre) => {
      const delMercado = periodoBase.filter((e) => clienteDe(e) === nombre);
      const cats = agruparEntradas(delMercado, (e) => e.categoria || "(Sin categoría)").sort((a, b) => b.unidades - a.unidades);
      return {
        nombre,
        unidades: delMercado.reduce((t, e) => t + e.cantidad, 0),
        lotes: contarLotesNetos(delMercado),
        top: cats.slice(0, 3),
      };
    });
  }, [periodoBase, mapaCliente]);
  const grupos = useMemo(() => {
    const clave = vistaGrupo === "categoria" ? (e) => e.categoria || "(Sin categoría)" : (e) => clienteDe(e) || "(Sin cliente identificado)";
    return agruparEntradas(periodoLista, clave).sort((a, b) => b.unidades - a.unidades);
  }, [periodoLista, vistaGrupo, mapaCliente]);
  const totalUnidadesPeriodo = periodoLista.reduce((s, e) => s + e.cantidad, 0);
  const maxGrupo = Math.max(1, ...grupos.map((g) => g.unidades));
  const unidadesConCliente = periodoBase.filter((e) => clienteDe(e)).reduce((s, e) => s + e.cantidad, 0);
  const unidadesBase = periodoBase.reduce((s, e) => s + e.cantidad, 0);
  const pctConCliente = unidadesBase ? Math.round((unidadesConCliente / unidadesBase) * 100) : 0;
  function detalleGrupo(g) {
    const delGrupo = periodoLista.filter((e) =>
      vistaGrupo === "categoria" ? (e.categoria || "(Sin categoría)") === g.clave : (clienteDe(e) || "(Sin cliente identificado)") === g.clave
    );
    // Referencia REAL = RefN (un diseño/color); RefExt es el código de la familia
    // y junta muchas referencias distintas (ej. 985600 agrupa 44).
    const sub = vistaGrupo === "categoria"
      ? agruparEntradas(delGrupo, (e) => String(e.refN || e.refExt || "—")).sort((a, b) => b.unidades - a.unidades).slice(0, 8)
      : agruparEntradas(delGrupo, (e) => e.categoria || "(Sin categoría)").sort((a, b) => b.unidades - a.unidades).slice(0, 8);
    const infoRef = new Map();
    delGrupo.forEach((e) => {
      const k = String(e.refN || e.refExt || "—");
      const x = infoRef.get(k) || { desc: "", fam: "" };
      if (!x.desc && e.descripcion) x.desc = e.descripcion;
      if (!x.fam && e.refExt && String(e.refExt) !== k) x.fam = String(e.refExt);
      infoRef.set(k, x);
    });
    const plantas = agruparEntradas(delGrupo, (e) => e.nombrePlanta).sort((a, b) => b.unidades - a.unidades).slice(0, 6);
    return { sub, plantas, infoRef };
  }
  const th = { textAlign: "left", padding: "8px 10px", fontSize: 11, color: C.slate, fontWeight: 700, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const td = { padding: "8px 10px", fontSize: 12, color: C.ink, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const tdn = { ...td, textAlign: "right" };
  const card = { background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, padding: 18 };
  const catTop = vistaGrupo === "categoria" ? grupos[0] : null;
  const plantaTop = [...tablaPlantas].sort((a, b) => b.lotes - a.lotes)[0];

  if (!buenas.length) {
    return (
      <div style={{ textAlign: "center", padding: 60, color: C.slate, fontSize: 13, background: C.white, borderRadius: 14, border: `1px solid ${C.border}` }}>
        Aún no hay Entradas de Planta cargadas. Súbelas o tráelas de Busint desde Planta → Resumen.
      </div>
    );
  }
  return (
    <div>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>Entradas de Talleres</h2>
      <p style={{ margin: "4px 0 18px", fontSize: 13, color: C.slate }}>
        Lotes que ingresan de los talleres a planta, por día y por semana, contra el mes anterior y por categoría. Datos hasta el {fmtFechaISO(ultimaFecha)}.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12, marginBottom: 18 }}>
        <KPI icon="📥" label="Lotes en la última semana completa" value={semUlt ? fmtNum(semUlt.lotes) : "—"} sub={semAnt ? `vs ${fmtNum(semAnt.lotes)} la anterior` : ""} color={C.ink} bg={C.canvas} />
        <KPI icon="📦" label="Unidades en la última semana" value={semUlt ? fmtNum(semUlt.unidades) : "—"} sub={semAnt ? `vs ${fmtNum(semAnt.unidades)} la anterior` : ""} color={C.ink} bg={C.canvas} />
        <KPI icon="🏆" label="Categoría que más haces" value={(vistaGrupo === "categoria" ? catTop : agruparEntradas(periodoLista, (e) => e.categoria || "(Sin categoría)").sort((a, b) => b.unidades - a.unidades)[0])?.clave || "—"} sub={totalUnidadesPeriodo ? `${Math.round(((vistaGrupo === "categoria" ? catTop : agruparEntradas(periodoLista, (e) => e.categoria || "(Sin categoría)").sort((a, b) => b.unidades - a.unidades)[0])?.unidades / totalUnidadesPeriodo) * 100)}% de las unidades` : ""} color={C.blue} bg={C.blueBg} />
        <KPI icon="🏭" label={`Planta con más lotes (${mes ? nombreMes(mes) : ""})`} value={plantaTop ? plantaTop.planta.replace("INDUSTRIAS YANKO MODULO CENTRO", "Yanko Módulo Centro") : "—"} sub={plantaTop ? `${fmtNum(plantaTop.lotes)} lotes` : ""} color={C.ink} bg={C.canvas} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(380px,1fr))", gap: 14, marginBottom: 18 }}>
        <div style={card}>
          <div style={{ fontSize: 14, fontWeight: 800, color: C.ink, marginBottom: 2 }}>Lotes que ingresan por semana</div>
          <div style={{ fontSize: 11, color: C.slate, marginBottom: 12 }}>Lotes distintos que tuvieron entrada · semana que empieza el lunes</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 150 }}>
            {semanas.map((s) => {
              const parcial = semanaEnCurso && s.clave === lunesActual;
              return (
                <div key={s.clave} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%" }} title={`${fmtNum(s.unidades)} unidades · ${s.entradas} entradas`}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: C.ink, marginBottom: 3 }}>{s.lotes}</div>
                  <div style={{ width: "70%", height: `${Math.max(3, (s.lotes / maxSem) * 105)}px`, background: parcial ? "#B9C9DD" : C.blue, borderRadius: "4px 4px 0 0" }} />
                  <div style={{ fontSize: 10, color: C.slate, marginTop: 4 }}>{fmtFechaISO(s.clave).slice(0, 5)}</div>
                  {parcial && <div style={{ fontSize: 9, color: C.slate }}>en curso</div>}
                </div>
              );
            })}
          </div>
        </div>
        <div style={card}>
          <div style={{ fontSize: 14, fontWeight: 800, color: C.ink, marginBottom: 2 }}>Lotes que ingresan por día</div>
          <div style={{ fontSize: 11, color: C.slate, marginBottom: 12 }}>Últimos {dias.length} días con entradas</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 5, height: 150 }}>
            {dias.map((d) => (
              <div key={d.clave} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%" }} title={`${fmtNum(d.unidades)} unidades`}>
                <div style={{ fontSize: 10, fontWeight: 800, color: C.ink, marginBottom: 3 }}>{d.lotes}</div>
                <div style={{ width: "75%", height: `${Math.max(3, (d.lotes / maxDia) * 105)}px`, background: C.teal, borderRadius: "3px 3px 0 0" }} />
                <div style={{ fontSize: 9, color: C.slate, marginTop: 4 }}>{fmtFechaISO(d.clave).slice(0, 5)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ ...card, marginBottom: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 4 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: C.ink }}>Por planta contra el mes anterior</div>
          <select value={mes} onChange={(e) => setMes(e.target.value)} style={{ padding: "7px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.ink, background: C.white, fontFamily: "inherit" }}>
            {meses.map((m) => (
              <option key={m} value={m}>{nombreMes(m)}</option>
            ))}
          </select>
        </div>
        <div style={{ fontSize: 11, color: C.slate, marginBottom: 10 }}>
          {mes && mesPrev ? `${nombreMes(mes)}${enCurso ? ` (hasta el ${diaCorte})` : ""} contra ${nombreMes(mesPrev)}${enCurso ? ` (del 1 al ${diaCorte}, para comparar los mismos días)` : ""}.` : ""}
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={th}>Planta</th>
                <th style={{ ...th, textAlign: "right" }}>Lotes</th>
                <th style={{ ...th, textAlign: "right" }}>Mes anterior</th>
                <th style={{ ...th, textAlign: "right" }}>Cambio</th>
                <th style={{ ...th, textAlign: "right" }}>Unidades</th>
                <th style={{ ...th, textAlign: "right" }}>Mes anterior</th>
                <th style={{ ...th, textAlign: "right" }}>Cambio</th>
              </tr>
            </thead>
            <tbody>
              {tablaPlantas.map((f) => (
                <tr key={f.planta}>
                  <td style={td}>{f.planta}</td>
                  <td style={{ ...tdn, fontWeight: 800 }}>{fmtNum(f.lotes)}</td>
                  <td style={tdn}>{fmtNum(f.lotesAnt)}</td>
                  <td style={tdn}><DeltaTxt actual={f.lotes} anterior={f.lotesAnt} /></td>
                  <td style={{ ...tdn, fontWeight: 800 }}>{fmtNum(f.unidades)}</td>
                  <td style={tdn}>{fmtNum(f.unidadesAnt)}</td>
                  <td style={tdn}><DeltaTxt actual={f.unidades} anterior={f.unidadesAnt} /></td>
                </tr>
              ))}
              <tr>
                <td style={{ ...td, fontWeight: 800 }}>Total</td>
                <td style={{ ...tdn, fontWeight: 800 }}>{fmtNum(totPlantas.lotes)}</td>
                <td style={tdn}>{fmtNum(totPlantas.lotesAnt)}</td>
                <td style={tdn}><DeltaTxt actual={totPlantas.lotes} anterior={totPlantas.lotesAnt} /></td>
                <td style={{ ...tdn, fontWeight: 800 }}>{fmtNum(totPlantas.unidades)}</td>
                <td style={tdn}>{fmtNum(totPlantas.unidadesAnt)}</td>
                <td style={tdn}><DeltaTxt actual={totPlantas.unidades} anterior={totPlantas.unidadesAnt} /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 11, color: C.slate, marginTop: 6 }}>
          Un lote cuenta una vez por planta aunque tenga varias entradas. Las unidades son netas: si una entrada se devolvió por error o por corrección de precio, se resta (así coincide con Estadísticas de Planta). Los lotes de la planta propia y los de los talleres se muestran juntos.
        </div>
      </div>

      <div style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
          <div style={{ display: "flex", gap: 6 }}>
            {[
              { id: "categoria", label: "🏷️ Por categoría" },
              { id: "cliente", label: "👤 Por cliente" },
              { id: "referencia", label: "📋 Por referencia" },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => { setVistaGrupo(t.id); setAbierto(null); }}
                style={{
                  padding: "7px 14px", borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: "pointer",
                  border: `1.5px solid ${vistaGrupo === t.id ? C.ink : C.border}`, background: vistaGrupo === t.id ? C.ink : C.white, color: vistaGrupo === t.id ? C.white : C.ink,
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <select value={periodoCat} onChange={(e) => { setPeriodoCat(e.target.value); setAbierto(null); }} style={{ padding: "7px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.ink, background: C.white, fontFamily: "inherit" }}>
            <option value="todo">Todo el período</option>
            {meses.map((m) => (
              <option key={m} value={m}>{nombreMes(m)}</option>
            ))}
          </select>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 12, marginBottom: 12 }}>
          {resumenMercados.map((m) => (
            <div key={m.nombre} style={{ background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 14px" }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: C.ink }}>{m.nombre === "KAMILA COLOMBIA" ? "🇨🇴 Kamila Colombia" : "🇻🇪 Kamila Venezuela"}</div>
              <div style={{ fontSize: 20, fontWeight: 900, color: C.ink, marginTop: 4 }}>
                {fmtNum(m.unidades)} <span style={{ fontSize: 12, fontWeight: 600, color: C.slate }}>und · {fmtNum(m.lotes)} lotes</span>
              </div>
              <div style={{ fontSize: 11, color: C.slate, marginTop: 4 }}>
                {m.top.length ? m.top.map((t) => `${t.clave} ${fmtNum(t.unidades)}`).join(" · ") : "Sin entradas identificadas en este período"}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          {[
            { id: "todos", label: "Todos" },
            { id: "kamila_co", label: "🇨🇴 Kamila Colombia" },
            { id: "kamila_ve", label: "🇻🇪 Kamila Venezuela" },
            { id: "otros", label: "Otros clientes" },
            { id: "sin", label: "Sin identificar" },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => { setMercado(f.id); setAbierto(null); }}
              style={{
                padding: "5px 12px", borderRadius: 16, fontSize: 12, fontWeight: 700, cursor: "pointer",
                border: `1.5px solid ${mercado === f.id ? C.blue : C.border}`, background: mercado === f.id ? C.blueBg : C.white, color: mercado === f.id ? C.blue : C.ink,
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        {vistaGrupo === "referencia" && <ReferenciasView lista={periodoLista} clienteDe={clienteDe} />}
        {vistaGrupo !== "referencia" && <div style={{ fontSize: 11, color: C.slate, marginBottom: 10 }}>
          {vistaGrupo === "categoria"
            ? "Qué categoría haces más (unidades que ingresaron). Haz clic en una fila para ver sus referencias y plantas."
            : `Cliente de cada entrada según la orden de producción de Busint (o el panel de Planeación si la carga viene del Excel). Identificado en el ${pctConCliente}% de las unidades; el resto aparece como "(Sin cliente identificado)". Para identificar el historial, trae las entradas desde Busint (Planta → Resumen → Traer de Busint ahora, 300 días).`}
        </div>}
        {vistaGrupo !== "referencia" && <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={th}>{vistaGrupo === "categoria" ? "Categoría" : "Cliente"}</th>
                <th style={{ ...th, minWidth: 140 }}> </th>
                <th style={{ ...th, textAlign: "right" }}>Unidades</th>
                <th style={{ ...th, textAlign: "right" }}>% del total</th>
                <th style={{ ...th, textAlign: "right" }}>Lotes</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => {
                const abiertoEste = abierto === g.clave;
                const det = abiertoEste ? detalleGrupo(g) : null;
                return (
                  <Fragment key={g.clave}>
                    <tr onClick={() => setAbierto(abiertoEste ? null : g.clave)} style={{ cursor: "pointer", background: abiertoEste ? C.canvas : "transparent" }}>
                      <td style={{ ...td, fontWeight: 700 }}>{abiertoEste ? "▾" : "▸"} {g.clave}</td>
                      <td style={td}><BarraH valor={g.unidades} max={maxGrupo} color={vistaGrupo === "categoria" ? C.blue : C.violet} /></td>
                      <td style={{ ...tdn, fontWeight: 800 }}>{fmtNum(g.unidades)}</td>
                      <td style={tdn}>{totalUnidadesPeriodo ? `${((g.unidades / totalUnidadesPeriodo) * 100).toFixed(1)}%` : "—"}</td>
                      <td style={tdn}>{fmtNum(g.lotes)}</td>
                    </tr>
                    {abiertoEste && (
                      <tr>
                        <td colSpan={5} style={{ padding: "10px 14px", background: C.canvas, borderBottom: `1px solid ${C.border}` }}>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 16 }}>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, marginBottom: 4 }}>
                                {vistaGrupo === "categoria" ? "Referencias que más salen" : "Categorías que más le haces"}
                              </div>
                              {det.sub.map((s) => (
                                <div key={s.clave} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12, padding: "3px 0" }}>
                                  <span style={{ color: C.ink }}>
                                    {s.clave}
                                    {vistaGrupo === "categoria" && det.infoRef.get(s.clave)?.desc ? <span style={{ color: C.slate }}> · {det.infoRef.get(s.clave).desc}</span> : null}
                                    {vistaGrupo === "categoria" && det.infoRef.get(s.clave)?.fam ? <span style={{ color: C.slate, fontSize: 10.5 }}> (familia {det.infoRef.get(s.clave).fam})</span> : null}
                                  </span>
                                  <span style={{ color: C.slate, whiteSpace: "nowrap" }}><strong style={{ color: C.ink }}>{fmtNum(s.unidades)}</strong> und · {s.lotes} lotes</span>
                                </div>
                              ))}
                            </div>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, marginBottom: 4 }}>Plantas que más lo hacen</div>
                              {det.plantas.map((s) => (
                                <div key={s.clave} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12, padding: "3px 0" }}>
                                  <span style={{ color: C.ink }}>{s.clave}</span>
                                  <span style={{ color: C.slate, whiteSpace: "nowrap" }}><strong style={{ color: C.ink }}>{fmtNum(s.unidades)}</strong> und · {s.lotes} lotes</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>}
      </div>
    </div>
  );
}

// ─── LOTES POR DÍA (tabla) ───────────────────────────────────────────────────────
// (2026-10-08, a pedido de Fredy) La misma información de "Entradas de Talleres"
// pero día por día en una tabla fácil de leer: cuántos lotes entraron cada día,
// cuántas unidades, de la planta propia vs. talleres y de Kamila Colombia /
// Kamila Venezuela. Agrupada por semana con subtotal. Un lote cuenta una vez
// por día (y una vez en el total de la semana/mes aunque entre en varios días).
const DIAS_SEMANA_CORTO = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
function diaSemanaISO(iso) {
  return new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = domingo
}
const NOMBRES_DIA_LARGO = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const PLANTA_PROPIA_NOMBRE = "INDUSTRIAS YANKO MODULO CENTRO";
const SIN_CLIENTE = "Sin identificar";
const PALETA_CLIENTES = [C.blue, C.green, "#B4577A", "#8A6D3B", "#5B8FC4", "#A0522D", "#3F8F6B"];
// "SURTIEXPORT SAS-SURTIEXPORT" -> "SURTIEXPORT" (Busint guarda "razón social-nombre comercial").
function etiquetaClienteCorta(nombre) {
  const n = String(nombre || "").trim();
  const m = n.match(/^(.+?)\s*-\s*(.+)$/);
  if (m) {
    const a = m[1].trim().toUpperCase();
    const b = m[2].trim().toUpperCase();
    if (a === b || a.includes(b)) return b;
    if (b.includes(a)) return a;
  }
  return n;
}
function normCliente(nombre) {
  const k = etiquetaClienteEntradas(nombre);
  return k ? etiquetaClienteCorta(k).toUpperCase() : null;
}
function colorFijoCliente(k) {
  if (k === "KAMILA COLOMBIA") return C.amber;
  if (k === "KAMILA VENEZUELA") return C.violet;
  if (String(k).startsWith("SURTIEXPORT")) return C.teal;
  return null;
}
function textoCumplimiento(d) {
  if (d === null || d === undefined) return "";
  if (d === 0) return "A tiempo";
  return d < 0 ? `${Math.abs(d)} d antes` : `${d} d tarde`;
}
// Referencia REAL del lote = RefN (la que ven Planeación y Busint). RefExt es
// el código externo/familia (columna Color) y solo se muestra como apoyo.
function refRealDeEntrada(e) {
  return String(e.refN || e.refExt || "").trim();
}
function refFamiliaDeEntrada(e) {
  const f = String(e.refExt || "").trim();
  return f && f !== refRealDeEntrada(e) ? f : "";
}
function filasDetalleEntregas(lista, clienteDe) {
  const cab = ["Entró", "Lote", "Taller / planta", "Referencia", "Ref. externa", "Categoría", "Cliente", "Pedido", "Unidades", "Enviado", "Comprometido", "Cumplimiento", "Precio entrada", "Precio teórico"];
  const filas = [...lista]
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.nombrePlanta).localeCompare(String(b.nombrePlanta)) || Number(a.numLote) - Number(b.numLote))
    .map((e) => [
      fmtFechaISO(e.fecha), e.numLote ?? "", e.nombrePlanta || "", refRealDeEntrada(e), refFamiliaDeEntrada(e), e.categoria || "", clienteDe(e) || SIN_CLIENTE,
      e.nPedido ?? "", e.cantidad, e.fechaInicio ? fmtFechaISO(e.fechaInicio) : "", e.fechaFin ? fmtFechaISO(e.fechaFin) : "",
      textoCumplimiento(e.diasCumplimiento), e.precioEntrada || "", e.precioTeorico || "",
    ]);
  return [cab, ...filas];
}
async function descargarDetalleExcel(lista, clienteDe, archivo) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filasDetalleEntregas(lista, clienteDe)), "Detalle");
  XLSX.writeFile(wb, archivo);
}

// Ventana de detalle: qué lotes entraron y qué talleres los entregaron (con la
// información de cada lote entregado). Se abre al hacer clic en un día, en el
// subtotal de una semana o en el total del mes de "Lotes por Día".
function DetalleEntregasModal({ titulo, lista, clienteDe, onClose, onExcel }) {
  const grupos = useMemo(() => {
    const m = new Map();
    lista.forEach((e) => {
      if (!m.has(e.nombrePlanta)) m.set(e.nombrePlanta, []);
      m.get(e.nombrePlanta).push(e);
    });
    return [...m.entries()]
      .map(([planta, filas]) => ({
        planta,
        filas: [...filas].sort((a, b) => a.fecha.localeCompare(b.fecha) || Number(a.numLote) - Number(b.numLote)),
        lotes: contarLotesNetos(filas),
        unidades: filas.reduce((s, e) => s + e.cantidad, 0),
      }))
      .sort((a, b) => b.unidades - a.unidades);
  }, [lista]);
  const totalLotes = contarLotesNetos(lista);
  const totalUnidades = lista.reduce((s, e) => s + e.cantidad, 0);
  const correcciones = lista.filter((e) => e.cantidad < 0);
  const multiDia = new Set(lista.map((e) => e.fecha)).size > 1;
  const th = { textAlign: "left", padding: "7px 8px", fontSize: 10.5, color: C.slate, fontWeight: 700, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const td = { padding: "7px 8px", fontSize: 12, color: C.ink, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const badge = (txt, color, bg) => (
    <span style={{ padding: "2px 8px", borderRadius: 10, fontSize: 11, fontWeight: 700, color, background: bg }}>{txt}</span>
  );
  return (
    <Modal title={titulo} onClose={onClose} width={1040}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <span style={{ fontSize: 13, color: C.ink }}><strong>{fmtNum(totalLotes)}</strong> lotes</span>
        <span style={{ fontSize: 13, color: C.slate }}>·</span>
        <span style={{ fontSize: 13, color: C.ink }}><strong>{fmtNum(totalUnidades)}</strong> unidades netas</span>
        {correcciones.length > 0 && (
          <span style={{ fontSize: 13, color: C.red }} title="Entradas que se devolvieron por error o por corrección de precio">
            (incluye {fmtNum(correcciones.reduce((s, e) => s + e.cantidad, 0))} und de {correcciones.length} correcciones)
          </span>
        )}
        <span style={{ fontSize: 13, color: C.slate }}>·</span>
        <span style={{ fontSize: 13, color: C.ink }}><strong>{grupos.length}</strong> {grupos.length === 1 ? "planta/taller" : "plantas/talleres"}</span>
      </div>
      <div style={{ maxHeight: "62vh", overflow: "auto" }}>
        {grupos.map((g) => (
          <div key={g.planta} style={{ marginBottom: 16, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "9px 12px", background: C.canvas }}>
              <strong style={{ fontSize: 13, color: C.ink }}>🏭 {g.planta}</strong>
              <span style={{ fontSize: 12, color: C.slate }}>
                <strong style={{ color: C.ink }}>{g.lotes}</strong> {g.lotes === 1 ? "lote" : "lotes"} · <strong style={{ color: C.ink }}>{fmtNum(g.unidades)}</strong> und
              </span>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    {multiDia && <th style={th}>Entró</th>}
                    <th style={th}>Lote</th>
                    <th style={th}>Referencia</th>
                    <th style={th}>Categoría</th>
                    <th style={th}>Cliente</th>
                    <th style={th}>Pedido</th>
                    <th style={{ ...th, textAlign: "right" }}>Unidades</th>
                    <th style={th}>Enviado</th>
                    <th style={th}>Comprometido</th>
                    <th style={th}>Cumplimiento</th>
                    <th style={{ ...th, textAlign: "right" }}>Precio entrada</th>
                    <th style={{ ...th, textAlign: "right" }}>Precio teórico</th>
                  </tr>
                </thead>
                <tbody>
                  {g.filas.map((e) => {
                    const cli = clienteDe(e);
                    const d = e.diasCumplimiento;
                    const precioAlto = e.precioTeorico > 0 && e.precioEntrada > e.precioTeorico;
                    return (
                      <tr key={`${e.numEnt}|${e.fecha}`}>
                        {multiDia && <td style={td}>{fmtFechaISO(e.fecha).slice(0, 5)}</td>}
                        <td style={{ ...td, fontWeight: 800 }}>
                          {e.numLote ?? "—"}
                          {e.cantidad < 0 ? <span title={e.observacion || "Corrección de una entrada"} style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: C.red, background: C.redBg, borderRadius: 8, padding: "1px 6px" }}>↩ corrección</span> : null}
                        </td>
                        <td style={td}>{refRealDeEntrada(e) || "—"}{refFamiliaDeEntrada(e) ? <div style={{ fontSize: 10, color: C.slate }}>ext. {refFamiliaDeEntrada(e)}</div> : null}</td>
                        <td style={td}>{e.categoria || "—"}</td>
                        <td style={td}>{cli || <span style={{ color: C.slate }}>—</span>}</td>
                        <td style={td}>{e.nPedido ?? "—"}</td>
                        <td style={{ ...td, textAlign: "right", fontWeight: 700, color: e.cantidad < 0 ? C.red : C.ink }}>{fmtNum(e.cantidad)}</td>
                        <td style={td}>{e.fechaInicio ? fmtFechaISO(e.fechaInicio).slice(0, 5) : "—"}</td>
                        <td style={td}>{e.fechaFin ? fmtFechaISO(e.fechaFin).slice(0, 5) : "—"}</td>
                        <td style={td}>
                          {d === null || d === undefined
                            ? <span style={{ color: C.slate }}>—</span>
                            : d <= 0
                              ? badge(d === 0 ? "A tiempo" : `${Math.abs(d)} d antes`, C.green, C.greenBg)
                              : badge(`${d} d tarde`, C.red, C.redBg)}
                        </td>
                        <td style={{ ...td, textAlign: "right", color: precioAlto ? C.red : C.ink, fontWeight: precioAlto ? 800 : 400 }}>{e.precioEntrada ? `$${fmtNum(e.precioEntrada)}` : "—"}</td>
                        <td style={{ ...td, textAlign: "right" }}>{e.precioTeorico ? `$${fmtNum(e.precioTeorico)}` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {!grupos.length && <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>No hay entradas en este período.</div>}
      </div>
      <div style={{ fontSize: 11, color: C.slate, marginTop: 8, lineHeight: 1.5 }}>
        Cumplimiento = fecha de entrada contra la fecha comprometida con el taller. El precio de la entrada sale en rojo cuando supera el precio teórico.
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
        {onExcel && <Btn variant="secondary" onClick={onExcel}>⬇ Excel</Btn>}
        <Btn variant="secondary" onClick={onClose}>Cerrar</Btn>
      </div>
    </Modal>
  );
}
const SIN_CLI_COLOR = "#B9B4AC";
function colorCliente(k) {
  if (k === SIN_CLIENTE) return SIN_CLI_COLOR;
  const f = colorFijoCliente(k);
  if (f) return f;
  let h = 0;
  for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0;
  return PALETA_CLIENTES[h % PALETA_CLIENTES.length];
}
function KpiLotes({ label, value, sub, subColor, serie, color, onClick }) {
  const max = Math.max(1, ...(serie && serie.length ? serie : [0]));
  return (
    <div
      className="lpd-kpi"
      onClick={onClick}
      title={onClick ? "Clic para ver el detalle" : undefined}
      style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, padding: "14px 16px", cursor: onClick ? "pointer" : "default", transition: "box-shadow .15s, transform .15s" }}
    >
      <div style={{ fontSize: 10.5, fontWeight: 700, color: C.slate, letterSpacing: 0.6, textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 900, color: color || C.ink, lineHeight: 1.1, marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</div>
      {sub !== undefined && sub !== null && <div style={{ fontSize: 12, fontWeight: 700, color: subColor || C.slate, marginTop: 3 }}>{sub}</div>}
      {serie && serie.length > 0 && (
        <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 22, marginTop: 8 }}>
          {serie.map((v, i) => (
            <div key={i} style={{ flex: 1, height: `${Math.max(8, (v / max) * 100)}%`, background: color || C.blue, opacity: v === max && v > 0 ? 1 : 0.28, borderRadius: 2 }} />
          ))}
        </div>
      )}
    </div>
  );
}
function deltaKpi(actual, anterior) {
  if (!anterior) return { texto: actual ? "sin datos del mes anterior" : "", color: C.slate };
  const pct = Math.round(((actual - anterior) / anterior) * 100);
  return { texto: `${pct > 0 ? "▲ +" : pct < 0 ? "▼ " : ""}${pct}% vs mes anterior`, color: pct > 0 ? C.green : pct < 0 ? C.red : C.slate };
}
function LotesPorDiaView({ entradas, cargas }) {
  // Incluye las correcciones (cantidad negativa): las unidades salen netas.
  const buenas = useMemo(() => entradas.filter((e) => e.fecha), [entradas]);
  const meses = useMemo(() => [...new Set(buenas.map((e) => e.fecha.slice(0, 7)))].sort().reverse(), [buenas]);
  const [mes, setMes] = useState("");
  const [vista, setVista] = useState("dia"); // dia | cliente
  const [detalle, setDetalle] = useState(null); // { titulo, lista }
  const [busqueda, setBusqueda] = useState("");
  const [planta, setPlanta] = useState("todas"); // todas | propia | talleres
  const [orden, setOrden] = useState(null); // { col, dir } (vista por día)
  const [cerradas, setCerradas] = useState([]); // lunes de semanas contraídas
  const [hover, setHover] = useState(null); // índice de día
  const [busqCliente, setBusqCliente] = useState("");
  const [ordenCliente, setOrdenCliente] = useState("lotes"); // lotes | unidades | nombre
  const [clienteAbierto, setClienteAbierto] = useState(null);
  const [actualizando, setActualizando] = useState(false);
  const [avisoSync, setAvisoSync] = useState(null); // { ok, texto }
  // Trae de Busint las entradas de los últimos días (solo administrador).
  // El tablero se refresca solo porque escucha planta_entradas_cargas.
  async function actualizarEntradasAhora() {
    setActualizando(true);
    setAvisoSync(null);
    try {
      const fn = httpsCallable(functionsClient, "sincronizarEntradasPlantaBusintBD", { timeout: 540000 });
      await fn({ modo: "guardar", dias: 7 });
      setAvisoSync({ ok: true, texto: "Entradas actualizadas desde Busint." });
    } catch (e) {
      const m = String(e?.message || "");
      setAvisoSync({ ok: false, texto: /admin/i.test(m) ? "Solo un administrador puede actualizar las entradas." : m || "No se pudo consultar Busint." });
    }
    setActualizando(false);
  }
  useEffect(() => {
    if (!avisoSync) return undefined;
    const t = setTimeout(() => setAvisoSync(null), 12000);
    return () => clearTimeout(t);
  }, [avisoSync]);
  useEffect(() => {
    if (meses.length && !meses.includes(mes)) setMes(meses[0]);
  }, [meses]);
  const ultimaFecha = useMemo(() => buenas.reduce((m, e) => (e.fecha > m ? e.fecha : m), ""), [buenas]);
  const mapaCliente = useMemo(() => {
    const porLote = new Map();
    const porPedido = new Map();
    [...(cargas || [])]
      .sort((a, b) => (a.creadoEn || a.fecha || "").localeCompare(b.creadoEn || b.fecha || ""))
      .forEach((c) =>
        (c.lotes || []).forEach((l) => {
          const cli = normCliente(l.nombreCliente || l.clienteAgrupado);
          if (!cli) return;
          if (l.numLote !== undefined && l.numLote !== null && l.numLote !== "") porLote.set(String(l.numLote), cli);
          if (l.numPedido !== undefined && l.numPedido !== null && l.numPedido !== "") porPedido.set(String(l.numPedido), cli);
        })
      );
    return { porLote, porPedido };
  }, [cargas]);
  const clienteDe = (e) =>
    (e.cliente ? normCliente(e.cliente) : null) ||
    mapaCliente.porLote.get(String(e.numLote ?? "")) ||
    mapaCliente.porPedido.get(String(e.nPedido ?? "")) ||
    null;
  const cliKey = (e) => clienteDe(e) || SIN_CLIENTE;
  const idLote = (e) => String(e.numLote ?? `e${e.numEnt}`);
  const q = busqueda.trim().toLowerCase();
  const pasa = (e) => {
    if (planta === "propia" && e.nombrePlanta !== PLANTA_PROPIA_NOMBRE) return false;
    if (planta === "talleres" && e.nombrePlanta === PLANTA_PROPIA_NOMBRE) return false;
    if (q) {
      const hay = [e.numLote, e.nombrePlanta, e.refExt, e.refN, e.categoria, clienteDe(e), e.nPedido].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };
  const hayFiltros = planta !== "todas" || q !== "";

  const { dias, semanas, total, previo } = useMemo(() => {
    if (!mes) return { dias: [], semanas: [], total: null, previo: null };
    const delMes = buenas.filter((e) => e.fecha.slice(0, 7) === mes && pasa(e));
    const porFecha = new Map();
    delMes.forEach((e) => {
      if (!porFecha.has(e.fecha)) porFecha.set(e.fecha, []);
      porFecha.get(e.fecha).push(e);
    });
    const [y, m] = mes.split("-").map(Number);
    const ultimoDiaMes = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const fechas = new Set(porFecha.keys());
    for (let d = 1; d <= ultimoDiaMes; d++) {
      const iso = `${mes}-${String(d).padStart(2, "0")}`;
      const dow = diaSemanaISO(iso);
      if (iso <= ultimaFecha && dow >= 1 && dow <= 5) fechas.add(iso);
    }
    const resumir = (lista) => {
      const neto = new Map();
      const porCli = new Map();
      lista.forEach((e) => {
        const id = idLote(e);
        neto.set(id, (neto.get(id) || 0) + e.cantidad);
        const k = cliKey(e);
        if (!porCli.has(k)) porCli.set(k, new Map());
        const mc = porCli.get(k);
        mc.set(id, (mc.get(id) || 0) + e.cantidad);
      });
      const cuenta = (mapa) => [...mapa.values()].filter((v) => v > 0.0001).length;
      const clientes = [...porCli.entries()]
        .map(([k, mc]) => ({ k, n: cuenta(mc) }))
        .filter((c) => c.n > 0)
        .sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));
      return {
        lotes: cuenta(neto),
        entradas: lista.length,
        unidades: lista.reduce((s, e) => s + e.cantidad, 0),
        correcciones: lista.filter((e) => e.cantidad < 0).reduce((s, e) => s + e.cantidad, 0),
        clientes,
      };
    };
    const dias = [...fechas].sort().map((f) => ({ fecha: f, lista: porFecha.get(f) || [], ...resumir(porFecha.get(f) || []) }));
    const mapaSem = new Map();
    dias.forEach((d) => {
      const k = isoLunes(d.fecha);
      if (!mapaSem.has(k)) mapaSem.set(k, []);
      mapaSem.get(k).push(d);
    });
    const semanas = [...mapaSem.entries()].map(([lunes, ds]) => {
      const lista = ds.flatMap((d) => d.lista);
      return { lunes, dias: ds, lista, ...resumir(lista) };
    });
    const habiles = dias.filter((d) => d.lotes > 0 && diaSemanaISO(d.fecha) >= 1 && diaSemanaISO(d.fecha) <= 5).length;
    // mes anterior (si el mes es el actual, solo hasta el mismo día del mes)
    const prevMes = mesAnteriorDe(mes);
    const topeDia = mes === ultimaFecha.slice(0, 7) ? ultimaFecha.slice(8, 10) : "99";
    const prevLista = buenas.filter((e) => e.fecha.slice(0, 7) === prevMes && e.fecha.slice(8, 10) <= topeDia && pasa(e));
    const prev = resumir(prevLista);
    return {
      dias, semanas,
      total: { ...resumir(delMes), lista: delMes, habiles },
      previo: { lotes: prev.lotes, unidades: prev.unidades, lista: prevLista },
    };
  }, [buenas, mes, ultimaFecha, mapaCliente, planta, q]);

  // Una fila por cliente (vista "Por cliente")
  const listaClientes = useMemo(() => {
    if (!total) return [];
    const m = new Map();
    total.lista.forEach((e) => {
      const k = cliKey(e);
      if (!m.has(k)) m.set(k, { k, lista: [], unidades: 0, dias: new Set(), ultimo: "" });
      const g = m.get(k);
      g.lista.push(e);
      g.unidades += e.cantidad;
      if (e.cantidad > 0) g.dias.add(e.fecha);
      if (e.cantidad > 0 && e.fecha > g.ultimo) g.ultimo = e.fecha;
    });
    const prev = new Map();
    previo.lista.forEach((e) => {
      const k = cliKey(e);
      if (!prev.has(k)) prev.set(k, []);
      prev.get(k).push(e);
    });
    return [...m.values()]
      .map((g) => ({ k: g.k, lista: g.lista, lotes: contarLotesNetos(g.lista), unidades: g.unidades, dias: g.dias.size, ultimo: g.ultimo, prev: prev.has(g.k) ? contarLotesNetos(prev.get(g.k)) : 0 }))
      .filter((c) => c.lotes > 0 || c.unidades !== 0);
  }, [total, previo, mapaCliente]);

  const maxLotes = Math.max(1, ...dias.map((d) => d.lotes));
  const mejor = dias.length ? dias.reduce((a, b) => (b.lotes > a.lotes ? b : a)) : null;
  const promedio = total && total.habiles ? total.lotes / total.habiles : 0;
  const mejorCli = total ? total.clientes.find((c) => c.k !== SIN_CLIENTE) || null : null;
  const abrir = (titulo, lista) => setDetalle({ titulo, lista });
  const tituloDia = (f) => `Entregas del ${NOMBRES_DIA_LARGO[diaSemanaISO(f)]} ${fmtFechaISO(f)}`;
  const cambiarOrden = (col) => {
    setOrden((o) => (!o || o.col !== col ? { col, dir: "desc" } : o.dir === "desc" ? { col, dir: "asc" } : null));
  };
  const flecha = (col) => (orden && orden.col === col ? (orden.dir === "desc" ? " ▼" : " ▲") : "");
  const alternarSemana = (lunes) => setCerradas((s) => (s.includes(lunes) ? s.filter((x) => x !== lunes) : [...s, lunes]));
  const irMes = (delta) => {
    const i = meses.indexOf(mes);
    const n = meses[i + delta];
    if (n) setMes(n);
  };
  const irACliente = (k) => {
    setVista("cliente");
    setBusqCliente("");
    setClienteAbierto(k);
  };
  const exportarExcel = async () => {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const filasDias = dias
      .filter((d) => d.lista.length)
      .map((d) => [fmtFechaISO(d.fecha), NOMBRES_DIA_LARGO[diaSemanaISO(d.fecha)], d.lotes, d.entradas, d.unidades, d.clientes.length]);
    filasDias.push(["TOTAL", nombreMes(mes), total.lotes, total.entradas, total.unidades, total.clientes.length]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Fecha", "Día", "Lotes", "Entradas", "Unidades", "Clientes distintos"], ...filasDias]), "Lotes por día");
    const filasCli = [...listaClientes]
      .sort((a, b) => b.lotes - a.lotes)
      .map((c) => [c.k, c.lotes, c.unidades, total.lotes ? Math.round((c.lotes / total.lotes) * 1000) / 10 : 0, c.dias, c.ultimo ? fmtFechaISO(c.ultimo) : "", c.prev]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Cliente", "Lotes", "Unidades", "% del mes", "Días con entradas", "Último ingreso", "Lotes mes anterior"], ...filasCli]), "Por cliente");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filasDetalleEntregas(total.lista, clienteDe)), "Detalle de lotes");
    XLSX.writeFile(wb, `Lotes_por_dia_${mes}.xlsx`);
  };

  const th = { textAlign: "right", padding: "10px 10px", fontSize: 11, color: C.slate, fontWeight: 700, borderBottom: `2px solid ${C.border}`, whiteSpace: "nowrap", background: C.canvas, position: "sticky", top: 0, zIndex: 2, cursor: "pointer", userSelect: "none" };
  const td = { padding: "8px 10px", fontSize: 13, color: C.ink, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap", textAlign: "right" };
  const guion = <span style={{ color: "#C9C3BA" }}>–</span>;
  const celdaLotes = (d) => {
    const r = maxLotes ? d.lotes / maxLotes : 0;
    const vacio = d.lotes === 0;
    return (
      <span style={{ display: "inline-block", minWidth: 42, textAlign: "center", padding: "4px 10px", borderRadius: 8, fontWeight: 800, fontSize: 14, background: vacio ? "#F0EEEA" : `rgba(61,107,158,${(0.1 + 0.85 * r).toFixed(2)})`, color: vacio ? "#B5B0A8" : r > 0.45 ? "#fff" : C.ink }}>
        {d.lotes}
      </span>
    );
  };
  if (!buenas.length) {
    return (
      <div style={{ textAlign: "center", padding: 60, color: C.slate, fontSize: 13, background: C.white, borderRadius: 14, border: `1px solid ${C.border}` }}>
        Aún no hay Entradas de Planta cargadas. Súbelas o tráelas de Busint desde Planta → Resumen.
      </div>
    );
  }
  const hoverDia = hover !== null ? dias[hover] : null;
  let hoverPrev = null;
  if (hoverDia) {
    const f28 = isoSumarDias(hoverDia.fecha, -28);
    hoverPrev = contarLotesNetos(buenas.filter((e) => e.fecha === f28 && pasa(e)));
  }
  const chip = (activo, color) => ({
    padding: "6px 12px", borderRadius: 99, fontSize: 12, fontWeight: 700, cursor: "pointer", transition: "all .15s",
    border: `1.5px solid ${activo ? color : C.border}`, background: activo ? color : C.white, color: activo ? "#fff" : C.ink,
  });
  const valorOrden = (d, col) => d[col];
  const filaDia = (d) => {
    const sinDatos = d.lista.length === 0;
    const finde = [0, 6].includes(diaSemanaISO(d.fecha));
    return (
      <tr
        key={d.fecha}
        className={sinDatos ? undefined : "lpd-fila"}
        onClick={sinDatos ? undefined : () => abrir(tituloDia(d.fecha), d.lista)}
        title={sinDatos ? undefined : "Clic para ver los lotes y talleres de este día"}
        style={{ background: finde ? C.amberBg : "transparent", opacity: sinDatos ? 0.5 : 1, cursor: sinDatos ? "default" : "pointer" }}
      >
        <td style={{ ...td, textAlign: "left", fontWeight: 700 }}>
          <span style={{ display: "inline-block", width: 34, color: finde ? C.amber : C.slate, fontWeight: 600 }}>{DIAS_SEMANA_CORTO[diaSemanaISO(d.fecha)]}</span>
          {fmtFechaISO(d.fecha).slice(0, 5)}
          {mejor && mejor.lotes > 0 && mejor.fecha === d.fecha ? <span title="Mejor día del mes"> ⭐</span> : null}
        </td>
        <td style={td}>{celdaLotes(d)}</td>
        <td style={td}>{d.entradas || guion}</td>
        <td style={td}>{d.unidades ? fmtNum(d.unidades) : guion}</td>
      </tr>
    );
  };
  const filaResumen = (key, etiqueta, r, fondo, colorTxt, onFila, abierto, alToggle) => (
    <tr key={key} className="lpd-fila" style={{ background: fondo, cursor: "pointer" }} onClick={onFila} title="Clic para ver los lotes y talleres">
      <td style={{ ...td, textAlign: "left", fontWeight: 800, color: colorTxt, borderBottom: "none" }} onClick={alToggle ? (ev) => { ev.stopPropagation(); alToggle(); } : undefined}>
        {alToggle ? <span title="Contraer / expandir la semana" style={{ display: "inline-block", width: 18 }}>{abierto ? "▾" : "▸"}</span> : null}
        {etiqueta}
      </td>
      <td style={{ ...td, fontWeight: 800, color: colorTxt, borderBottom: "none" }}>{fmtNum(r.lotes)}</td>
      <td style={{ ...td, fontWeight: 700, color: colorTxt, borderBottom: "none" }}>{fmtNum(r.entradas)}</td>
      <td style={{ ...td, fontWeight: 700, color: colorTxt, borderBottom: "none" }}>{fmtNum(r.unidades)}</td>
    </tr>
  );

  // ── Vista "Por cliente" ──
  const qc = busqCliente.trim().toLowerCase();
  const filasCli = listaClientes
    .filter((c) => !qc || c.k.toLowerCase().includes(qc))
    .sort((a, b) => {
      const sa = a.k === SIN_CLIENTE ? 1 : 0;
      const sb = b.k === SIN_CLIENTE ? 1 : 0;
      if (sa !== sb) return sa - sb;
      if (ordenCliente === "nombre") return a.k.localeCompare(b.k);
      if (ordenCliente === "unidades") return b.unidades - a.unidades || a.k.localeCompare(b.k);
      return b.lotes - a.lotes || b.unidades - a.unidades || a.k.localeCompare(b.k);
    });
  const maxLotesCli = Math.max(1, ...listaClientes.map((c) => c.lotes));
  const gridCli = "26px minmax(180px,2.2fr) 56px minmax(110px,1.4fr) 86px 70px 56px 78px 96px";
  const deltaCli = (c) => {
    if (c.k === SIN_CLIENTE) return <span style={{ color: C.slate }}>—</span>;
    if (!c.prev) return <span style={{ color: C.green, fontWeight: 700 }}>▲ nuevo</span>;
    const pct = Math.round(((c.lotes - c.prev) / c.prev) * 100);
    const color = pct > 0 ? C.green : pct < 0 ? C.red : C.slate;
    return <span style={{ color, fontWeight: 700 }}>{pct > 0 ? "▲ +" : pct < 0 ? "▼ " : ""}{pct}%</span>;
  };
  const detalleCliente = (c) => {
    const m = new Map();
    c.lista.forEach((e) => {
      if (!m.has(e.fecha)) m.set(e.fecha, []);
      m.get(e.fecha).push(e);
    });
    const dd = [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    return (
      <div style={{ background: C.white, border: `1.5px solid ${C.ink}`, borderTop: "none", borderRadius: "0 0 12px 12px", padding: "8px 16px 14px", marginBottom: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
          <span style={{ fontSize: 12, color: C.slate }}>{c.lotes} lotes · {fmtNum(c.unidades)} und · {c.dias} días con entradas</span>
          <span style={{ display: "flex", gap: 8 }}>
            <Btn variant="secondary" small onClick={() => abrir(`${nombreMes(mes)} · ${c.k}`, c.lista)}>Abrir detalle completo</Btn>
            <Btn small onClick={() => descargarDetalleExcel(c.lista, clienteDe, `Cliente_${c.k.replace(/[^A-Za-z0-9]+/g, "_")}_${mes}.xlsx`)}>⬇ Excel del cliente</Btn>
          </span>
        </div>
        <div style={{ maxHeight: 420, overflowY: "auto", marginTop: 6 }}>
          {dd.map(([f, l]) => {
            const lotesDia = contarLotesNetos(l);
            return (
              <div key={f}>
                <div style={{ display: "flex", justifyContent: "space-between", background: "#F3EFE9", borderRadius: 8, padding: "7px 12px", margin: "10px 0 3px", fontSize: 12, fontWeight: 700, color: C.ink }}>
                  <span>{DIAS_SEMANA_CORTO[diaSemanaISO(f)]} {fmtFechaISO(f).slice(0, 5)}</span>
                  <span>{lotesDia} {lotesDia === 1 ? "lote" : "lotes"} · {fmtNum(l.reduce((s, e) => s + e.cantidad, 0))} und</span>
                </div>
                {[...l].sort((a, b) => Number(a.numLote) - Number(b.numLote)).map((e) => {
                  const dc = e.diasCumplimiento;
                  const tarde = dc !== null && dc !== undefined && dc > 0;
                  return (
                    <div key={`${e.numEnt}|${e.fecha}`} style={{ display: "grid", gridTemplateColumns: "64px minmax(140px,1.6fr) minmax(120px,1.2fr) 70px 110px", gap: 10, padding: "6px 12px", fontSize: 12.5, borderBottom: `1px solid ${C.border}`, alignItems: "center" }}>
                      <b>{e.numLote ?? "—"}{e.cantidad < 0 ? <span style={{ marginLeft: 4, fontSize: 10, color: C.red }}>↩</span> : null}</b>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.nombrePlanta}</span>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: C.slate }}>{refRealDeEntrada(e) || "—"}{e.categoria ? ` · ${e.categoria}` : ""}</span>
                      <span style={{ textAlign: "right", fontWeight: 700, color: e.cantidad < 0 ? C.red : C.ink }}>{fmtNum(e.cantidad)}</span>
                      <span>
                        {dc === null || dc === undefined ? <span style={{ color: C.slate }}>—</span> : (
                          <span style={{ padding: "2px 9px", borderRadius: 10, fontSize: 11, fontWeight: 700, color: tarde ? C.red : C.green, background: tarde ? C.redBg : C.greenBg }}>{textoCumplimiento(dc)}</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div>
      <style>{`.lpd-fila:hover{background:#F1EDE6 !important}.lpd-kpi:hover{box-shadow:0 6px 18px rgba(26,26,46,.09);transform:translateY(-1px)}.lpd-bar{transition:filter .15s}.lpd-bar:hover{filter:brightness(1.07)}.lpd-cli:hover{box-shadow:0 2px 10px rgba(26,26,46,.08)}`}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>Lotes por Día</h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: C.slate }}>
            Qué lotes entran de los talleres a planta, por día o por cliente. Datos hasta el {fmtFechaISO(ultimaFecha)}.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ display: "flex", background: "#EFEAE3", borderRadius: 10, padding: 3, gap: 2 }}>
            {[["dia", "Por día"], ["cliente", "Por cliente"]].map(([k, t]) => (
              <span key={k} onClick={() => setVista(k)} style={{ padding: "7px 16px", borderRadius: 8, fontSize: 13, cursor: "pointer", fontWeight: vista === k ? 800 : 500, color: vista === k ? C.ink : C.slate, background: vista === k ? C.white : "transparent", boxShadow: vista === k ? "0 1px 3px rgba(0,0,0,.1)" : "none" }}>{t}</span>
            ))}
          </div>
          <button onClick={() => irMes(1)} disabled={meses.indexOf(mes) >= meses.length - 1} title="Mes anterior" style={{ border: `1.5px solid ${C.border}`, background: C.white, borderRadius: 8, padding: "7px 11px", cursor: "pointer", fontSize: 14, color: C.ink }}>‹</button>
          <select value={mes} onChange={(e) => setMes(e.target.value)} style={{ padding: "8px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontWeight: 700, color: C.ink, background: C.white, fontFamily: "inherit" }}>
            {meses.map((m) => (
              <option key={m} value={m}>{nombreMes(m)}</option>
            ))}
          </select>
          <button onClick={() => irMes(-1)} disabled={meses.indexOf(mes) <= 0} title="Mes siguiente" style={{ border: `1.5px solid ${C.border}`, background: C.white, borderRadius: 8, padding: "7px 11px", cursor: "pointer", fontSize: 14, color: C.ink }}>›</button>
          <Btn variant="secondary" onClick={actualizarEntradasAhora} disabled={actualizando} title="Trae de Busint las entradas de los últimos 7 días">
            {actualizando ? "Actualizando…" : "🔄 Actualizar entradas de hoy"}
          </Btn>
          <Btn onClick={exportarExcel} disabled={!total || !total.lotes}>⬇ Excel</Btn>
        </div>
      </div>
      {avisoSync && (
        <div style={{ marginBottom: 12, padding: "9px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600, background: avisoSync.ok ? C.greenBg : C.redBg, color: avisoSync.ok ? C.green : C.red }}>
          {avisoSync.ok ? "✓ " : "⚠ "}{avisoSync.texto}
        </div>
      )}
      {detalle && (
        <DetalleEntregasModal
          titulo={detalle.titulo}
          lista={detalle.lista}
          clienteDe={clienteDe}
          onClose={() => setDetalle(null)}
          onExcel={() => descargarDetalleExcel(detalle.lista, clienteDe, `Entregas_${mes}.xlsx`)}
        />
      )}

      {/* Filtros */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="🔍  Buscar lote, taller, referencia, cliente o pedido…"
          style={{ flex: "1 1 280px", maxWidth: 420, padding: "9px 14px", border: `1.5px solid ${C.border}`, borderRadius: 10, fontSize: 13, fontFamily: "inherit", color: C.ink, background: C.white }}
        />
        {[["todas", "Todas las plantas"], ["propia", "Planta propia"], ["talleres", "Talleres"]].map(([k, t]) => (
          <span key={k} onClick={() => setPlanta(k)} style={chip(planta === k, C.ink)}>{t}</span>
        ))}
        {hayFiltros && (
          <span onClick={() => { setPlanta("todas"); setBusqueda(""); }} style={{ fontSize: 12, fontWeight: 700, color: C.blue, cursor: "pointer" }}>Limpiar filtros ✕</span>
        )}
      </div>

      {total && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, marginBottom: 16 }}>
          <KpiLotes
            label="Lotes en el mes" value={fmtNum(total.lotes)} color={C.ink}
            sub={previo ? deltaKpi(total.lotes, previo.lotes).texto : ""} subColor={previo ? deltaKpi(total.lotes, previo.lotes).color : undefined}
            serie={dias.map((d) => d.lotes)} onClick={() => abrir(`Entregas de ${nombreMes(mes)}`, total.lista)}
          />
          <KpiLotes
            label="Unidades netas en el mes" value={fmtNum(total.unidades)} color={C.blue}
            sub={total.correcciones ? `incluye ${fmtNum(total.correcciones)} de correcciones` : previo ? deltaKpi(total.unidades, previo.unidades).texto : ""} subColor={total.correcciones ? C.red : previo ? deltaKpi(total.unidades, previo.unidades).color : undefined}
            serie={dias.map((d) => d.unidades)} onClick={() => abrir(`Entregas de ${nombreMes(mes)}`, total.lista)}
          />
          <KpiLotes label="Promedio por día hábil" value={total.habiles ? promedio.toFixed(1) : "—"} color={C.teal} sub={`${total.habiles} días hábiles con entradas`} />
          <KpiLotes
            label="Mejor día" value={mejor && mejor.lotes ? `${DIAS_SEMANA_CORTO[diaSemanaISO(mejor.fecha)]} ${fmtFechaISO(mejor.fecha).slice(0, 5)}` : "—"} color={C.green}
            sub={mejor && mejor.lotes ? `${mejor.lotes} lotes · ${fmtNum(mejor.unidades)} und` : ""}
            onClick={mejor && mejor.lotes ? () => abrir(tituloDia(mejor.fecha), mejor.lista) : undefined}
          />
          <KpiLotes
            label={`Cliente con más lotes${mejorCli ? " →" : ""}`} value={mejorCli ? mejorCli.k : "—"} color={mejorCli ? colorCliente(mejorCli.k) : C.ink}
            sub={mejorCli ? `${mejorCli.n} lotes · ${Math.round((mejorCli.n / Math.max(1, total.lotes)) * 100)}% del mes · ${total.clientes.length} clientes` : ""}
            onClick={mejorCli ? () => irACliente(mejorCli.k) : undefined}
          />
        </div>
      )}

      {vista === "dia" && total && (
        <>
          {/* Gráfico por día */}
          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, padding: "16px 18px", marginBottom: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: C.ink }}>Lotes que entran cada día</div>
            <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>Pase el mouse sobre una barra para ver los clientes de ese día y haga clic para abrir los lotes.</div>
            <div style={{ position: "relative" }}>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 5, height: 170, borderBottom: `1px solid ${C.border}`, position: "relative" }}>
                {promedio > 0 && (
                  <div style={{ position: "absolute", left: 0, right: 0, bottom: `${(promedio / maxLotes) * 100}%`, borderTop: `2px dashed ${C.red}`, opacity: 0.55, pointerEvents: "none" }}>
                    <span style={{ position: "absolute", right: 0, top: -17, fontSize: 10.5, color: C.red, background: C.white, padding: "0 4px", fontWeight: 700 }}>promedio {promedio.toFixed(1)}</span>
                  </div>
                )}
                {dias.map((d, i) => {
                  const finde = [0, 6].includes(diaSemanaISO(d.fecha));
                  return (
                    <div
                      key={d.fecha}
                      onMouseEnter={() => setHover(i)}
                      onMouseLeave={() => setHover(null)}
                      onClick={d.lista.length ? () => abrir(tituloDia(d.fecha), d.lista) : undefined}
                      style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end", cursor: d.lista.length ? "pointer" : "default" }}
                    >
                      <div
                        className="lpd-bar"
                        style={{ width: "100%", height: `${(d.lotes / maxLotes) * 100}%`, background: C.blue, borderRadius: "5px 5px 0 0", opacity: finde ? 0.5 : 0.35 + 0.65 * (d.lotes / maxLotes), outline: hover === i ? `2px solid ${C.ink}` : "none", transition: "height .35s" }}
                      />
                    </div>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 5, marginTop: 5 }}>
                {dias.map((d) => (
                  <span key={d.fecha} style={{ flex: 1, textAlign: "center", fontSize: 10, color: [0, 6].includes(diaSemanaISO(d.fecha)) ? C.amber : C.slate, fontWeight: 600 }}>{Number(d.fecha.slice(8))}</span>
                ))}
              </div>
              {hoverDia && (
                <div
                  style={{
                    position: "absolute", top: 0, zIndex: 6, pointerEvents: "none", width: 260, background: C.ink, color: "#fff", borderRadius: 12, padding: "12px 14px", fontSize: 12, boxShadow: "0 10px 30px rgba(26,26,46,.3)",
                    left: `${((hover + 0.5) / dias.length) * 100}%`,
                    transform: hover / dias.length > 0.65 ? "translateX(-105%)" : "translateX(10%)",
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{NOMBRES_DIA_LARGO[diaSemanaISO(hoverDia.fecha)]} {fmtFechaISO(hoverDia.fecha)}</div>
                  <div style={{ color: "#B9B9D0", fontSize: 11, marginTop: 2 }}>{hoverDia.lotes} lotes · {fmtNum(hoverDia.unidades)} unidades</div>
                  {hoverDia.clientes.length > 0 && <div style={{ borderTop: "1px solid #ffffff30", margin: "8px 0" }} />}
                  {hoverDia.clientes.slice(0, 5).map((c) => (
                    <div key={c.k} style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 4 }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: colorCliente(c.k), marginRight: 6 }} />{c.k}</span>
                      <strong>{c.n}</strong>
                    </div>
                  ))}
                  {hoverDia.clientes.length > 5 && (
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4, color: "#B9B9D0" }}>
                      <span>y {hoverDia.clientes.length - 5} clientes más…</span>
                      <span>{hoverDia.clientes.slice(5).reduce((s, c) => s + c.n, 0)}</span>
                    </div>
                  )}
                  {!hoverDia.lotes && <div style={{ color: "#B9B9D0", marginTop: 6 }}>Sin entradas</div>}
                  <div style={{ borderTop: "1px solid #ffffff30", margin: "8px 0" }} />
                  <div style={{ color: "#B9B9D0" }}>
                    Mismo día hace 4 semanas: <strong style={{ color: "#fff" }}>{hoverPrev}</strong>{" "}
                    {hoverPrev || hoverDia.lotes ? (
                      <strong style={{ color: hoverDia.lotes >= hoverPrev ? "#7fe0a8" : "#ff9c8f" }}>
                        {hoverDia.lotes >= hoverPrev ? "▲ +" : "▼ "}{hoverDia.lotes - hoverPrev}
                      </strong>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Tabla con mapa de calor */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
            <div style={{ fontSize: 12, color: C.slate }}>Clic en un día para ver los lotes · clic en un encabezado para ordenar{orden ? " (clic de nuevo: invertir / quitar)" : ""}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.slate }}>
              pocos
              {[0.15, 0.35, 0.55, 0.75, 0.95].map((a) => (
                <span key={a} style={{ width: 24, height: 10, borderRadius: 3, background: `rgba(61,107,158,${a})` }} />
              ))}
              muchos
            </div>
          </div>
          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "auto", maxHeight: "68vh" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...th, textAlign: "left" }} onClick={() => setOrden(null)} title="Orden cronológico">Día</th>
                  <th style={{ ...th, minWidth: 90 }} onClick={() => cambiarOrden("lotes")}>Lotes{flecha("lotes")}</th>
                  <th style={th} onClick={() => cambiarOrden("entradas")}>Entradas{flecha("entradas")}</th>
                  <th style={th} onClick={() => cambiarOrden("unidades")}>Unidades{flecha("unidades")}</th>
                </tr>
              </thead>
              <tbody>
                {orden
                  ? [...dias]
                      .filter((d) => d.lista.length)
                      .sort((a, b) => (orden.dir === "desc" ? -1 : 1) * (valorOrden(a, orden.col) - valorOrden(b, orden.col)) || a.fecha.localeCompare(b.fecha))
                      .map((d) => filaDia(d))
                  : semanas.map((sem) => {
                      const abierta = !cerradas.includes(sem.lunes);
                      return (
                        <Fragment key={sem.lunes}>
                          {filaResumen(`s${sem.lunes}`, `Semana del ${fmtFechaISO(sem.lunes).slice(0, 5)}`, sem, C.blueBg, C.blue, () => abrir(`Entregas de la semana del ${fmtFechaISO(sem.lunes)}`, sem.lista), abierta, () => alternarSemana(sem.lunes))}
                          {abierta && sem.dias.map((d) => filaDia(d))}
                        </Fragment>
                      );
                    })}
                {total && filaResumen("total", `TOTAL ${nombreMes(mes).toUpperCase()}`, total, C.ink, C.white, () => abrir(`Entregas de ${nombreMes(mes)}`, total.lista), false, null)}
              </tbody>
            </table>
            {total && !total.lotes && (
              <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>No hay lotes que coincidan con los filtros en {nombreMes(mes)}.</div>
            )}
          </div>
        </>
      )}

      {vista === "cliente" && total && (
        <div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
            <input
              value={busqCliente}
              onChange={(e) => setBusqCliente(e.target.value)}
              placeholder={`🔍  Buscar cliente… (${listaClientes.length} con entradas)`}
              style={{ flex: "0 1 280px", padding: "8px 12px", border: `1.5px solid ${C.border}`, borderRadius: 10, fontSize: 13, fontFamily: "inherit", color: C.ink, background: C.white }}
            />
            <span style={{ fontSize: 12, color: C.slate }}>Ordenar por:</span>
            {[["lotes", "Lotes"], ["unidades", "Unidades"], ["nombre", "Nombre"]].map(([k, t]) => (
              <span key={k} onClick={() => setOrdenCliente(k)} style={chip(ordenCliente === k, C.ink)}>{t}</span>
            ))}
            <span style={{ marginLeft: "auto", fontSize: 12, color: C.slate }}>Mostrando {filasCli.length} de {listaClientes.length} clientes</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <div style={{ minWidth: 820 }}>
              <div style={{ display: "grid", gridTemplateColumns: gridCli, gap: 10, padding: "4px 14px 6px", fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", letterSpacing: 0.5 }}>
                <span />
                <span>Cliente</span>
                <span style={{ textAlign: "right" }}>Lotes</span>
                <span>Peso en el mes</span>
                <span style={{ textAlign: "right" }}>Unidades</span>
                <span style={{ textAlign: "right" }}>% del mes</span>
                <span style={{ textAlign: "right" }}>Días</span>
                <span style={{ textAlign: "right" }}>Último</span>
                <span style={{ textAlign: "right" }}>vs mes ant.</span>
              </div>
              {filasCli.map((c) => {
                const abierto = clienteAbierto === c.k;
                const col = colorCliente(c.k);
                return (
                  <Fragment key={c.k}>
                    <div
                      className="lpd-cli"
                      onClick={() => setClienteAbierto(abierto ? null : c.k)}
                      title="Clic para ver los lotes de este cliente día por día"
                      style={{ display: "grid", gridTemplateColumns: gridCli, gap: 10, alignItems: "center", padding: "11px 14px", background: c.k === SIN_CLIENTE ? "#F3EFE9" : C.white, borderRadius: abierto ? "12px 12px 0 0" : 12, border: abierto ? `1.5px solid ${C.ink}` : `1px solid ${C.border}`, marginBottom: abierto ? 0 : 4, fontSize: 13, cursor: "pointer", transition: "box-shadow .15s" }}
                    >
                      <span style={{ color: C.slate }}>{abierto ? "▾" : "▸"}</span>
                      <span style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: "50%", background: col, marginRight: 7 }} />
                        {c.k}
                      </span>
                      <span style={{ textAlign: "right", fontWeight: 800 }}>{c.lotes}</span>
                      <span style={{ background: "#EFEAE3", borderRadius: 5, height: 9 }}>
                        <span style={{ display: "block", height: 9, borderRadius: 5, background: col, width: `${Math.max(3, (c.lotes / maxLotesCli) * 100)}%`, transition: "width .35s" }} />
                      </span>
                      <span style={{ textAlign: "right" }}>{fmtNum(c.unidades)}</span>
                      <span style={{ textAlign: "right" }}>{Math.round((c.lotes / Math.max(1, total.lotes)) * 100)}%</span>
                      <span style={{ textAlign: "right" }}>{c.dias}</span>
                      <span style={{ textAlign: "right" }}>{fmtFechaISO(c.ultimo).slice(0, 5)}</span>
                      <span style={{ textAlign: "right" }}>{deltaCli(c)}</span>
                    </div>
                    {abierto && detalleCliente(c)}
                  </Fragment>
                );
              })}
              {!filasCli.length && <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>No hay clientes que coincidan con los filtros en {nombreMes(mes)}.</div>}
            </div>
          </div>
        </div>
      )}
      <div style={{ fontSize: 11, color: C.slate, marginTop: 10, lineHeight: 1.6 }}>
        Las unidades son netas (las entradas devueltas por error o por corrección de precio se restan, como en Estadísticas de Planta). Un lote cuenta una vez por día; en los subtotales de semana y mes cuenta una sola vez aunque haya entrado en varios días, por eso la suma de los días puede ser mayor que el total. Cada lote pertenece a un solo cliente, así que la suma de los clientes da el total de lotes. El cliente sale de la orden de producción de Busint; los lotes sin cliente quedan en "{SIN_CLIENTE}" (para llenar el historial: Planta → Resumen → Traer de Busint con 300 días). Kamila Colombia y Kamila Venezuela se muestran como clientes separados.
      </div>
    </div>
  );
}

export default function ModuloPlaneacion({ currentUser, onVolver, onLogout }) {
  // "Mi Día" de la Planeadora ya no vive acá adentro — se movió a un acceso
  // directo de nivel superior en el menú de ATLAS (junto a "Dashboard"), ver
  // MiDiaStandalone más abajo en este mismo archivo. Este módulo vuelve a
  // ser el mismo para todos: aterriza en Informes.
  const [subView, setSubView] = useState("informes");
  const [cargas, setCargas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cargasEntradasPlanta, setCargasEntradasPlanta] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_cargas"), (snap) => {
      setCargas(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      setLoading(false);
    });
    return () => unsub();
  }, []);
  // Verificador de Precio de Confección (Talleres): reutiliza las cargas de
  // "Entradas de Planta" que sube el módulo Planta — Planeación solo las lee.
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planta_entradas_cargas"), (snap) => {
      setCargasEntradasPlanta(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  const cargaEntradasPlantaActiva = useMemo(() => cargaEntradasActivaDe(cargasEntradasPlanta), [cargasEntradasPlanta]);
  // (2026-11-16) «Plantas»: el Dashboard de Entregas y las Estadísticas de Planta vivían en Planta Yanko; la subida de entradas
  // escribe en la misma colección de siempre (planta_entradas_cargas), así que Planta Yanko y Planeación ven los mismos datos.
  async function agregarCargaEntradasPlantas(entradas) {
    const nueva = { id: uid(), fecha: today(), creadoEn: new Date().toISOString(), subidoPor: currentUser?.name || "—", entradas };
    setCargasEntradasPlanta((cs) => [...(cs || []), nueva]);
    await fsSave("planta_entradas_cargas", nueva.id, nueva);
  }
  // Todas las entradas de la carga activa de "Entradas de Planta" — planta
  // propia (INDUSTRIAS YANKO MODULO CENTRO) Y talleres externos por igual.
  // Antes esto excluía la planta propia (de ahí el nombre "entradasTalleres"),
  // pero el Programador BMP → Planta también programa lotes CON destino a la
  // planta propia, así que el verificador tiene que buscar ahí también —
  // igual que el Verificador de Precio de Confección del módulo Planta.
  const entradasTalleres = useMemo(() => cargaEntradasPlantaActiva?.entradas || [], [cargaEntradasPlantaActiva]);
  // Catálogo de plantas/talleres destino para el Programador de BMP: se toma
  // de todos los nombres de planta que ya han aparecido, en cualquier carga,
  // del Excel de Entradas de Planta (mismo dato que alimenta el Verificador
  // de Precio de Talleres) — no es una lista fija, crece sola con el uso.
  const catalogoPlantas = useMemo(() => {
    const set = new Set();
    cargasEntradasPlanta.forEach((c) => (c.entradas || []).forEach((e) => { if (e.nombrePlanta) set.add(e.nombrePlanta); }));
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [cargasEntradasPlanta]);
  async function addCarga(carga) {
    setCargas((cs) => [...cs, carga]);
    await fsSave("planeacion_cargas", carga.id, carga);
  }
  async function deleteCarga(id) {
    setCargas((cs) => cs.filter((c) => c.id !== id));
    await fsDelete("planeacion_cargas", id);
  }
  // Programador de BMP → Planta: cada registro dice qué lote se programó,
  // para qué planta/taller y con qué fecha comprometida de envío. Es
  // independiente de la Programación Diaria de Planta (esa es sobre lo que
  // Planta Yanko va a ENTREGAR; esta es sobre lo que BMP va a ENVIAR a una
  // planta/taller).
  const [programacionBMP, setProgramacionBMP] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_programacion_bmp"), (snap) => {
      setProgramacionBMP(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  async function programarLoteBMP(lote, plantaDestino, fechaProgramada, precioConfeccion) {
    const nuevo = {
      id: uid(),
      numLote: lote.numLote,
      numPedido: lote.numPedido || "",
      referencia: lote.referencia,
      categoria: lote.categoria,
      cliente: lote.cliente,
      cantidadBMP: lote.cantidadBMP,
      plantaDestino,
      fechaProgramada,
      precioConfeccion: Number(precioConfeccion) || 0,
      creadoEn: new Date().toISOString(),
      programadoPor: currentUser?.name || currentUser?.email || "",
    };
    setProgramacionBMP((ps) => [...ps, nuevo]);
    await fsSave("planeacion_programacion_bmp", nuevo.id, nuevo);
  }
  async function editarProgramacionBMP(id, plantaDestino, fechaProgramada, precioConfeccion) {
    const precio = Number(precioConfeccion) || 0;
    setProgramacionBMP((ps) => ps.map((p) => (p.id === id ? { ...p, plantaDestino, fechaProgramada, precioConfeccion: precio } : p)));
    const actual = programacionBMP.find((p) => p.id === id);
    if (actual) await fsSave("planeacion_programacion_bmp", id, { ...actual, plantaDestino, fechaProgramada, precioConfeccion: precio });
  }
  async function cancelarProgramacionBMP(id) {
    setProgramacionBMP((ps) => ps.filter((p) => p.id !== id));
    await fsDelete("planeacion_programacion_bmp", id);
  }
  // (2026-08-31) Datos para las 3 tarjetas nuevas de Planeación — Centro de
  // Costo, Estadísticas y Control de Calidad (ver las vistas más arriba en
  // este archivo). Se leen acá, en la raíz del módulo, porque las 3
  // vistas conviven en el mismo sidebar/subView que Informes/Tubo
  // Productivo/Buscar por Línea.
  const [trabajadoresNominaPlaneacion, setTrabajadoresNominaPlaneacion] = useState([]);
  const [produccionNominaPlaneacion, setProduccionNominaPlaneacion] = useState([]);
  const [areasNominaPlaneacion, setAreasNominaPlaneacion] = useState([]);
  const [programacionesProcesosTodas, setProgramacionesProcesosTodas] = useState([]);
  const [reclamosCalidad, setReclamosCalidad] = useState([]);
  const [movimientosEstadisticas, setMovimientosEstadisticas] = useState(null);
  const [cargandoMovimientosEstadisticas, setCargandoMovimientosEstadisticas] = useState(false);
  // (2026-09-02, a pedido de Fredy) Mismo caché en Firestore que usan
  // ProgramadorProcesosStandalone y AreasStandalone -- ver esa nota
  // para el detalle. Así el cumplimiento no se pierde al salir y
  // volver a esta pantalla.
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "planeacion_cache", "movimientos_procesos"), (snap) => {
      if (snap.exists()) setMovimientosEstadisticas(snap.data());
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_trabajadores"), (snap) => {
      setTrabajadoresNominaPlaneacion(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_produccion"), (snap) => {
      setProduccionNominaPlaneacion(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "nomina_areas"), (snap) => {
      setAreasNominaPlaneacion(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_programacion_procesos"), (snap) => {
      setProgramacionesProcesosTodas(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "planeacion_control_calidad"), (snap) => {
      setReclamosCalidad(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => unsub();
  }, []);
  const lotesActivosPlaneacion = useMemo(() => {
    if (!cargas.length) return [];
    const ordenadas = [...cargas].sort((a, b) => (b.creadoEn || b.fecha).localeCompare(a.creadoEn || a.fecha));
    return ordenadas[0]?.lotes || [];
  }, [cargas]);
  // Fecha de la carga de Busint más reciente (la que alimenta Proyección por Área).
  const fechaCargaActivaPlaneacion = useMemo(() => {
    if (!cargas.length) return "";
    const ordenadas = [...cargas].sort((a, b) => (b.creadoEn || b.fecha).localeCompare(a.creadoEn || a.fecha));
    return ordenadas[0]?.creadoEn || ordenadas[0]?.fecha || "";
  }, [cargas]);
  async function actualizarMovimientosEstadisticas() {
    setCargandoMovimientosEstadisticas(true);
    try {
      const llamar = httpsCallable(functionsClient, "getMovimientosProcesoBusintBD");
      const resp = await llamar();
      setMovimientosEstadisticas(resp.data);
      await fsSave("planeacion_cache", "movimientos_procesos", resp.data);
    } catch (err) {
      alert(`No se pudo consultar el cumplimiento en Busint: ${err?.message || String(err)}`);
    } finally {
      setCargandoMovimientosEstadisticas(false);
    }
  }
  async function guardarReclamoCalidad(datos) {
    const nuevo = { ...datos, creadoPor: currentUser?.name || currentUser?.username || "" };
    setReclamosCalidad((rs) => [...rs, nuevo]);
    await fsSave("planeacion_control_calidad", nuevo.id, nuevo);
  }
  async function cambiarEstadoReclamoCalidad(id, estado) {
    setReclamosCalidad((rs) => rs.map((r) => (r.id === id ? { ...r, estado } : r)));
    await fsSave("planeacion_control_calidad", id, { estado });
  }
  async function borrarReclamoCalidad(id) {
    setReclamosCalidad((rs) => rs.filter((r) => r.id !== id));
    await fsDelete("planeacion_control_calidad", id);
  }
  const isAdmin = currentUser?.isAdmin;
  const NAV = [
    { id: "home", icon: "◉", label: "Inicio" },
    { id: "informes", icon: "📊", label: "Informes" },
    { id: "tubo_productivo", icon: "🧵", label: "Tubo Productivo" },
    { id: "buscar_linea", icon: "🔍", label: "Buscar por Línea" },
    { id: "centro_costo", icon: "💰", label: "Centro de Costo" },
    { id: "estadisticas", icon: "📈", label: "Estadísticas" },
    { id: "entradas_talleres", icon: "📥", label: "Entradas de Talleres" },
    { id: "plantas", icon: "🏭", label: "Plantas" },
    { id: "lotes_por_dia", icon: "📅", label: "Lotes por Día" },
    { id: "proyeccion_areas", icon: "🗓", label: "Proyección por Área" },
    { id: "control_calidad", icon: "🔍", label: "Control de Calidad" },
    { id: "cierre_fin_anio", icon: "🗓️", label: "Cierre fin de año" },
  ];
  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.canvas }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>📋</div>
          <div style={{ color: C.slate }}>Cargando Planeación...</div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ minHeight: "100vh", background: C.canvas, fontFamily: "'Inter',-apple-system,sans-serif", display: "flex" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      <div style={{ width: 220, background: C.ink, padding: "24px 14px", display: "flex", flexDirection: "column", flexShrink: 0 }}>
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: C.white }}>📋 Planeación</div>
          <div style={{ fontSize: 10, color: C.seam, marginTop: 2, letterSpacing: "0.1em", textTransform: "uppercase" }}>Industrias Yanko</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: "#2A2A45", borderRadius: 10, marginBottom: 16 }}>
          <div
            style={{
              width: 32, height: 32, borderRadius: "50%", background: `linear-gradient(135deg,${C.seam},#9E8870)`,
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 800, color: C.ink, flexShrink: 0,
            }}
          >
            {(currentUser?.name || "U").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.white, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{currentUser?.name}</div>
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
                  display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "9px 12px", border: "none", borderRadius: 8, cursor: "pointer",
                  background: active ? "#C8B8A2" : "transparent", color: active ? C.ink : "#8888AA", fontWeight: active ? 800 : 500, fontSize: 13, textAlign: "left",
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
      <div style={{ flex: 1, padding: "28px 32px", overflow: "auto" }}>
        <div style={{ maxWidth: 1400, margin: "0 auto" }}>
          {subView === "home" && (
            <HomePlaneacion
              onGoInformes={() => setSubView("informes")}
              onGoCentroCosto={() => setSubView("centro_costo")}
              onGoEstadisticas={() => setSubView("estadisticas")}
              onGoControlCalidad={() => setSubView("control_calidad")}
            />
          )}
          {subView === "tubo_productivo" && <TuboProductivoView />}
          {subView === "buscar_linea" && <BuscarPorLineaView />}
          {subView === "centro_costo" && (
            <CentroCostoPlaneacionView
              trabajadores={trabajadoresNominaPlaneacion}
              produccion={produccionNominaPlaneacion}
              areasNomina={areasNominaPlaneacion}
              movimientos={movimientosEstadisticas}
              cargandoMovimientos={cargandoMovimientosEstadisticas}
              onActualizarMovimientos={actualizarMovimientosEstadisticas}
              reclamosCalidad={reclamosCalidad}
              currentUser={currentUser}
            />
          )}
          {subView === "cierre_fin_anio" && <CierreFinAnioView db={db} currentUser={currentUser} />}
          {subView === "entradas_talleres" && <EntradasTalleresView entradas={entradasTalleres} cargas={cargas} />}
          {subView === "plantas" && <PlantasView entradas={entradasTalleres} cargas={cargas} cargaEntradas={cargaEntradasPlantaActiva} onSubir={agregarCargaEntradasPlantas} isAdmin={isAdmin} />}
          {subView === "lotes_por_dia" && <LotesPorDiaView entradas={entradasTalleres} cargas={cargas} />}
          {subView === "proyeccion_areas" && (
            <ProyeccionAreasView
              db={db}
              functionsClient={functionsClient}
              currentUser={currentUser}
              lotes={lotesActivosPlaneacion}
              fechaCarga={fechaCargaActivaPlaneacion}
              entradas={entradasTalleres}
            />
          )}
          {subView === "estadisticas" && (
            <EstadisticasPlaneacionView
              programaciones={programacionesProcesosTodas}
              produccion={produccionNominaPlaneacion}
              lotesActivos={lotesActivosPlaneacion}
              movimientos={movimientosEstadisticas}
              cargandoMovimientos={cargandoMovimientosEstadisticas}
              onActualizarMovimientos={actualizarMovimientosEstadisticas}
            />
          )}
          {subView === "control_calidad" && (
            <ControlCalidadView
              reclamos={reclamosCalidad}
              onGuardar={guardarReclamoCalidad}
              onCambiarEstado={cambiarEstadoReclamoCalidad}
              onBorrar={borrarReclamoCalidad}
              isAdmin={isAdmin}
              currentUser={currentUser}
            />
          )}
          {subView === "informes" && (
            <InformesView
              cargas={cargas}
              onAddCarga={addCarga}
              onDeleteCarga={deleteCarga}
              isAdmin={isAdmin}
              entradasTalleres={entradasTalleres}
              catalogoPlantas={catalogoPlantas}
              programacionBMP={programacionBMP}
              onProgramarBMP={programarLoteBMP}
              onEditarProgramacionBMP={editarProgramacionBMP}
              onCancelarProgramacionBMP={cancelarProgramacionBMP}
            />
          )}
        </div>
      </div>
    </div>
  );
}


import { useState, useEffect, useMemo, useRef, Fragment } from "react";
import { initializeApp, getApps } from "firebase/app";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  deleteField,
  onSnapshot,
  writeBatch,
  runTransaction,
} from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { DevolucionesBodegaView } from "./devoluciones-cliente";
import { armarCuadreKamila, ETAPAS_CUADRE, PAISES_KAMILA, TASA_IVA_CUADRE } from "./cuadre-kamila-calculo";
import { kamilaColombiaTns, mezclarCarteraTnsDocs } from "./cuadre-kamila-tns";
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
function uid() {
  return Math.random().toString(36).slice(2, 9);
}
// (2026-10-03, a pedido de Fredy) Para que los buscadores de esta pantalla
// encuentren una referencia sin importar si se escribe con guion o sin
// guion ("978002" o "97-8002") -- mismo criterio que normalizarRefComparacion
// ya usa en App.js para esto mismo, copiado aca porque este archivo no
// comparte helpers con App.js.
function normalizarRefComparacion(v) {
  return String(v || "").trim().toUpperCase().replace(/-/g, "");
}
function today() {
  return new Date().toISOString().slice(0, 10);
}
// (2026-09-14, a pedido de Fredy) Fecha de corte para los rangos rapidos
// del Historial (Ultimos 7/30/90 dias) -- evita cargar de una vez listas
// de cientos o miles de lotes que solo van a crecer con el tiempo.
function fechaMenosDias(dias) {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return d.toISOString().slice(0, 10);
}
function fmtNum(n) {
  return Number(n || 0).toLocaleString("es-CO");
}
function fmtMoney(n) {
  return "$ " + Number(n || 0).toLocaleString("es-CO", { maximumFractionDigits: 0 });
}
function fmtFechaISO(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
function fmtFechaHora(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const fecha = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  const hora = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${fecha} ${hora}`;
}
// ─── UI ATOMS (mismas de los demás módulos) ───────────────────────────────────
function Btn({ children, onClick, variant = "primary", small, disabled }) {
  const S = {
    primary: { background: C.ink, color: C.white, border: "none" },
    secondary: { background: C.canvas, color: C.ink, border: `1px solid ${C.border}` },
    success: { background: C.green, color: C.white, border: "none" },
    danger: { background: C.red, color: C.white, border: "none" },
    ghost: { background: "transparent", color: C.blue, border: `1.5px solid ${C.blue}` },
    amber: { background: C.amber, color: C.white, border: "none" },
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
function FInput({ value, onChange, placeholder, type = "text", onEnter }) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={
        onEnter
          ? (e) => {
              // Una pistola lectora de código de barras escribe los dígitos
              // como si fuera un teclado y termina mandando "Enter" — con
              // esto ese Enter agrega el código de una, sin tener que hacer
              // clic en "+ Agregar" cada vez.
              if (e.key === "Enter") {
                e.preventDefault();
                onEnter();
              }
            }
          : undefined
      }
      placeholder={placeholder}
      style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit" }}
    />
  );
}
// Desplegable simple (mismo look de FInput) — para catálogos fijos como
// Marca/Segmento/Talla (hoja "BASE DATOS LISTAS DESP" del Excel original).
function FSel({ value, onChange, options, placeholder = "Seleccionar..." }) {
  return (
    <select
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
      style={{ width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit" }}
    >
      <option value="">{placeholder}</option>
      {(options || []).map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </select>
  );
}
// Catálogos fijos de la hoja "BASE DATOS LISTAS DESP" del Excel de despachos
// Venezuela — mismas listas desplegables que ya usaban ahí para Marca,
// Segmento y Talla.
const MARCAS_BODEGA = ["KML", "KAMILA", "MISSOFI"];
const SEGMENTOS_BODEGA = ["DAMA", "CAB", "NIÑA", "NIÑO"];
const TALLAS_BODEGA = ["S", "M", "L", "XL", "1XL", "2XL", "3XL", "UNICA", "4", "6", "8", "10", "12", "14", "16"];
// Curva estándar de GRUPOS de talla que siempre debe aparecer en la
// exportación (en este orden) — cada grupo junta varias tallas sueltas que
// en la práctica son la misma medida (ej. "S", "4", "UNICA" y "S/M" son la
// misma talla con distintos nombres). Al agregar un código de barra a mano
// en Montar Despacho, se elige uno de estos 7 grupos (no una talla suelta),
// para que el código caiga siempre en la columna/celda correcta al
// exportar a Excel.
const CURVA_TALLAS_ESTANDAR = [
  "S - 4 - U - S/M",
  "M - 6 - M/L - L/XL",
  "L - 8",
  "XL/10",
  "1XL - 12",
  "2XL - 14",
  "3XL - 16",
];
function normTalla(s) {
  return String(s || "").replace(/\s+/g, " ").trim().toUpperCase();
}
function Modal({ title, onClose, children, width = 560, alto = "90vh" }) {
  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.55)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
      onClick={onClose}
    >
      <div
        style={{ background: C.white, borderRadius: 14, width: "100%", maxWidth: width, maxHeight: alto, overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 24px 80px rgba(26,26,46,0.18)" }}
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
function EstadoBadge({ estado }) {
  const map = {
    montado: { bg: C.amberBg, color: C.amber, label: "MONTADO" },
    aprobado: { bg: C.greenBg, color: C.green, label: "APROBADO" },
    historico: { bg: C.canvas, color: C.slate, label: "HISTÓRICO" },
  };
  const s = map[estado] || { bg: C.canvas, color: C.slate, label: estado || "—" };
  return (
    <span style={{ padding: "2px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: s.bg, color: s.color, whiteSpace: "nowrap" }}>
      {s.label}
    </span>
  );
}
// (2026-09-10, a pedido de Fredy) Etapa de Contabilidad de un lote de Dado
// por Cumplido, vista desde Bodega -- mismo criterio que ya usa Contabilidad
// ahí mismo (pestañas "Con factura"/"Sin factura" + estado "aprobado"), para
// saber de un vistazo si falta que Busint facture, que Contabilidad apruebe,
// o si ya está listo para que Bodega lo despache.
function EtapaContabilidadBadge({ lote }) {
  const etapa =
    lote?.estado === "aprobado"
      ? { bg: C.greenBg, color: C.green, label: "📤 Por enviar" }
      : lote?.tieneFactura === false
      ? { bg: C.amberBg, color: C.amber, label: "⏳ Por facturar" }
      : { bg: C.blueBg, color: C.blue, label: "🧾 Por aprobar" };
  return (
    <span style={{ padding: "2px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: etapa.bg, color: etapa.color, whiteSpace: "nowrap" }}>
      {etapa.label}
    </span>
  );
}
// (2026-09-14, a pedido de Fredy) Franja de color a la izquierda de cada
// tarjeta de Despachos Generales, segun en que va el despacho del lote
// (distinto de EtapaContabilidadBadge, que es la etapa de aprobacion en
// Contabilidad) -- para que las tarjetas se vean "mas llenas" sin agregar
// otro badge de texto encima del que ya hay.
function colorEstadoEnvioLote(l) {
  if (l.estadoEnvio === "recibido") return C.green;
  if (l.estadoEnvio === "enviado") return C.blue;
  return C.amber;
}
// (2026-09-14, a pedido de Fredy) Badge del estado REAL del despacho, para
// el Historial de Estado de Despacho -- EtapaContabilidadBadge se queda
// en "Por enviar" para cualquier lote aprobado, sin importar si ya se
// envio o recibio, lo cual confundia en el Historial (todo se veia "por
// enviar" aunque ya hubiera llegado hace dias).
function EstadoEnvioBadge({ lote }) {
  const info =
    lote?.estadoEnvio === "recibido"
      ? { bg: C.greenBg, color: C.green, label: "✅ Recibido" }
      : lote?.estadoEnvio === "enviado"
      ? { bg: C.blueBg, color: C.blue, label: "🚚 Enviado" }
      : { bg: C.amberBg, color: C.amber, label: "📤 Por enviar" };
  return (
    <span style={{ padding: "2px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: info.bg, color: info.color, whiteSpace: "nowrap" }}>
      {info.label}
    </span>
  );
}
// (2026-09-14, a pedido de Fredy) Chip pequeño para mostrar una cifra
// (Despachada/Sacrificios/Segundas) en las tarjetas de Despachos
// Generales, en vez de una sola linea de texto plano separada por "·".
function ChipStat({ label, value }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, padding: "3px 9px", fontSize: 11.5, color: C.ink }}>
      {label} <strong>{value}</strong>
    </span>
  );
}
// (2026-09-14, a pedido de Fredy) Celda numerica para la tabla del
// Historial: los ceros (que son la mayoria) se ven atenuados para que lo
// que si tiene valor resalte a simple vista.
function CeldaNum({ valor, resaltarSiHayValor }) {
  const v = Number(valor) || 0;
  const color = v === 0 ? C.slate : resaltarSiHayValor ? C.amber : C.ink;
  return <span style={{ color, fontWeight: v === 0 ? 400 : 700 }}>{v}</span>;
}
// Version compacta de EstadoEnvioBadge para filas de tabla (punto de
// color + texto, en vez del badge/pill que ocupa mas espacio).
function EstadoEnvioDot({ lote }) {
  const recibido = lote?.estadoEnvio === "recibido";
  const color = recibido ? C.green : C.blue;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 700, fontSize: 11.5, color, whiteSpace: "nowrap" }}>
      <span style={{ width: 7, height: 7, borderRadius: "50%", background: color, display: "inline-block", flexShrink: 0 }} />
      {recibido ? "Recibido" : "Enviado"}
    </span>
  );
}
function Tabla({ columnas, filas, vacio, onRowClick, sortKey, sortDir, onSort }) {
  if (!filas.length) {
    return <div style={{ textAlign: "center", padding: 40, color: C.slate, fontSize: 13 }}>{vacio || "Sin datos."}</div>;
  }
  return (
    <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr style={{ background: C.ink, position: "sticky", top: 0 }}>
            {columnas.map((c) => (
              <th
                key={c.key}
                onClick={c.sortable && onSort ? () => onSort(c.key) : undefined}
                style={{ padding: "9px 12px", color: C.seam, textAlign: c.align || "left", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap", cursor: c.sortable && onSort ? "pointer" : "default" }}
              >
                {c.label}
                {c.sortable && sortKey === c.key ? (sortDir === 1 ? " ▲" : " ▼") : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr
              key={i}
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
// Próximo número consecutivo de despacho.
// Venezuela (y por default cualquier otro destino): sigue la numeración real
// de Busint (el histórico importado llega hasta 546), nunca vuelve a
// empezar en 1.
// Dubo es distinto: el histórico se importó con el N° de Traslado de Busint
// como "numero" (3556, 3309, 3170...) porque ahí no existía todavía el
// concepto de "despacho" propio de ATLAS — un despacho de Dubo junta VARIOS
// traslados/facturas de Busint en un solo envío. Por eso, para Dubo, el
// consecutivo simplemente cuenta despachos (34 despachos existentes → el
// siguiente es 35), sin mezclarse con los números de traslado de Busint.
function siguienteNumeroDespacho(despachos, destino) {
  if (destino === "Dubo") {
    return despachos.length + 1;
  }
  const max = despachos.reduce((m, d) => Math.max(m, Number(d.numero) || 0), 546);
  return max + 1;
}
// Calcula el total de una línea igual que en los despachos de Busint:
// (precio - dcto) × cantidad. dcto es un valor por unidad, no un porcentaje.
function calcularTotalLinea(l) {
  const precio = Number(l.precio) || 0;
  const dcto = Number(l.dcto) || 0;
  const cantidad = Number(l.cantidad) || 0;
  return Math.max(0, precio - dcto) * cantidad;
}
function lineaVacia() {
  return {
    id: uid(), referencia: "", cantidad: "", numTraslado: "", numCorte: "", numBulto: "",
    descripcion: "", marca: "", segmento: "", precio: "", dcto: "0", barras: [],
    buscando: false, busintEncontrada: null,
  };
}
// ─── MONTAR DESPACHO (bodega) ──────────────────────────────────────────────
// Etapa 1 (Bodega): referencia, códigos de barra, cantidades y todo lo
// demás — SIN precio ni descuento. Esos dos campos los define Contabilidad
// en la etapa de revisión ("Por Aprobar"), no bodega.
function LineaDespachoCard({ linea, index, onChange, onRemove, onBuscarBusint }) {
  const [grupoNuevo, setGrupoNuevo] = useState("");
  const [codigoNuevo, setCodigoNuevo] = useState("");
  // Agrega (o reemplaza si ya existía) el código de barra de un grupo de
  // talla a mano. Se guarda con la MISMA forma que trae Busint (cbarraI),
  // para que la exportación a Excel lo encuentre igual sin importar si
  // llegó automático o lo escribiste tú.
  function agregarCodigo() {
    if (!grupoNuevo || !codigoNuevo.trim()) return;
    const barras = (linea.barras || []).filter((b) => normTalla(b.talla) !== normTalla(grupoNuevo));
    onChange({ ...linea, barras: [...barras, { talla: grupoNuevo, cbarraI: codigoNuevo.trim(), cbarraE: "", cbarraM: "" }] });
    setGrupoNuevo("");
    setCodigoNuevo("");
  }
  function quitarCodigo(talla) {
    onChange({ ...linea, barras: (linea.barras || []).filter((b) => b.talla !== talla) });
  }
  return (
    <div style={{ background: C.white, borderRadius: 12, border: `1px solid ${C.border}`, padding: 16, marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 12, color: C.slate }}>LÍNEA {index + 1}</div>
        <span onClick={onRemove} style={{ cursor: "pointer", fontSize: 12, color: C.red, fontWeight: 700 }}>Quitar ✕</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "2fr auto 1fr 1fr", gap: 10, alignItems: "end" }}>
        <Field label="Referencia">
          <FInput
            value={linea.referencia}
            onChange={(v) => onChange({ ...linea, referencia: v, busintEncontrada: null })}
            placeholder="Ej. 98-872"
            onEnter={onBuscarBusint}
          />
        </Field>
        <div style={{ marginBottom: 14 }}>
          <Btn small variant="ghost" onClick={onBuscarBusint} disabled={!linea.referencia.trim() || linea.buscando}>
            {linea.buscando ? "Buscando..." : "🔍 Buscar en Busint"}
          </Btn>
        </div>
        <Field label="Cantidad">
          <FInput type="number" value={linea.cantidad} onChange={(v) => onChange({ ...linea, cantidad: v })} />
        </Field>
        <Field label="N° Corte">
          <FInput value={linea.numCorte} onChange={(v) => onChange({ ...linea, numCorte: v })} />
        </Field>
      </div>
      {linea.busintEncontrada === false && (
        <div style={{ fontSize: 11, color: C.red, fontWeight: 700, marginTop: -8, marginBottom: 10 }}>
          No se encontró esa referencia en Busint — completa los datos a mano.
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 10 }}>
        <Field label="Descripción">
          <FInput value={linea.descripcion} onChange={(v) => onChange({ ...linea, descripcion: v })} />
        </Field>
        <Field label="Marca">
          <FSel value={linea.marca} onChange={(v) => onChange({ ...linea, marca: v })} options={MARCAS_BODEGA} />
        </Field>
        <Field label="Segmento">
          <FSel value={linea.segmento} onChange={(v) => onChange({ ...linea, segmento: v })} options={SEGMENTOS_BODEGA} />
        </Field>
        <Field label="N° Bulto">
          <FInput value={linea.numBulto} onChange={(v) => onChange({ ...linea, numBulto: v })} placeholder="1/3" />
        </Field>
      </div>
      <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: C.slate, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Códigos de barra por grupo de talla</div>
        <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr auto", gap: 8, alignItems: "center", marginBottom: 8 }}>
          <FSel value={grupoNuevo} onChange={setGrupoNuevo} options={CURVA_TALLAS_ESTANDAR} />
          <FInput value={codigoNuevo} onChange={setCodigoNuevo} placeholder="Código de barra (o escanea con la pistola)" onEnter={agregarCodigo} />
          <Btn small variant="secondary" onClick={agregarCodigo} disabled={!grupoNuevo || !codigoNuevo.trim()}>+ Agregar</Btn>
        </div>
        {linea.barras && linea.barras.length > 0 && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {linea.barras.map((b, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 10px", background: C.blueBg, borderRadius: 6, fontSize: 11, color: C.blue }}>
                <strong>{b.talla || "—"}</strong> {b.cbarraI || b.cbarraE || b.cbarraM || "sin código"}
                <span onClick={() => quitarCodigo(b.talla)} style={{ cursor: "pointer", color: C.red, fontWeight: 800 }}>✕</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
// Código de cliente de GRUPO DUBO SAS en Busint — confirmado contra la
// remisión real ("TRASLADO Nº 3170", "Codigo Cliente: 118") que se subió
// para armar este flujo. Se usa para filtrar "listarDocumentosBusintCliente"
// solo a los documentos de Dubo, sin traer los de todos los demás clientes.
const CODIGO_CLIENTE_DUBO = "118";
function fechaHaceNDias(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}
// Dubo se factura en Busint día a día como "traslado externo" (una remisión
// chiquita por día) y solo cada tanto (mes o más) se junta un grupo de esas
// remisiones en un despacho físico real. Esta pantalla trae TODOS los
// documentos de Busint de Dubo en un rango de fechas, para elegir con
// casillas cuáles se van a combinar en el despacho de hoy — los que ya se
// usaron en un despacho anterior (por su N° de documento, guardado como
// numTraslado en cada línea) salen marcados y bloqueados para no duplicar.
function SelectorDocumentosBusintView({ despachosExistentes, onCargar, onClose }) {
  const [fechaInicio, setFechaInicio] = useState(fechaHaceNDias(45));
  const [fechaFin, setFechaFin] = useState(today());
  const [buscando, setBuscando] = useState(false);
  const [documentos, setDocumentos] = useState(null);
  const [error, setError] = useState("");
  const [seleccionados, setSeleccionados] = useState(new Set());

  const usados = useMemo(() => {
    const s = new Set();
    despachosExistentes.forEach((d) => (d.lineas || []).forEach((l) => { if (l.numTraslado) s.add(String(l.numTraslado).trim()); }));
    return s;
  }, [despachosExistentes]);

  async function buscar() {
    setBuscando(true);
    setError("");
    setDocumentos(null);
    setSeleccionados(new Set());
    try {
      const llamar = httpsCallable(functionsClient, "listarDocumentosBusintCliente");
      const resp = await llamar({ fechaInicio, fechaFin, codigoCliente: CODIGO_CLIENTE_DUBO });
      setDocumentos(resp.data.documentos || []);
    } catch (err) {
      setError(err?.message || "No se pudo consultar Busint.");
    } finally {
      setBuscando(false);
    }
  }
  function toggle(doc) {
    setSeleccionados((s) => {
      const n = new Set(s);
      if (n.has(doc)) n.delete(doc);
      else n.add(doc);
      return n;
    });
  }
  // Documentos que sí se pueden marcar (los "YA USADO" quedan afuera, igual
  // que al hacer clic uno por uno). "Seleccionar todo" alterna entre marcar
  // todos esos y dejar la lista vacía.
  const seleccionables = (documentos || []).filter((d) => !usados.has(String(d.doc).trim()));
  const todosSeleccionados = seleccionables.length > 0 && seleccionables.every((d) => seleccionados.has(d.doc));
  function toggleTodo() {
    setSeleccionados(todosSeleccionados ? new Set() : new Set(seleccionables.map((d) => d.doc)));
  }
  const elegidos = (documentos || []).filter((d) => seleccionados.has(d.doc));
  const totalUnidadesElegidas = elegidos.reduce((s, d) => s + d.totalUnidades, 0);

  return (
    <Modal title="Facturas / Traslados pendientes — Dubo" onClose={onClose} width={860}>
      <div style={{ display: "flex", gap: 10, alignItems: "end", marginBottom: 16, flexWrap: "wrap" }}>
        <Field label="Desde"><FInput type="date" value={fechaInicio} onChange={setFechaInicio} /></Field>
        <Field label="Hasta"><FInput type="date" value={fechaFin} onChange={setFechaFin} /></Field>
        <div style={{ marginBottom: 14 }}>
          <Btn onClick={buscar} disabled={buscando}>{buscando ? "Buscando..." : "🔍 Buscar en Busint"}</Btn>
        </div>
      </div>
      {error && <div style={{ padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12, fontWeight: 600, marginBottom: 12 }}>⚠ {error}</div>}
      {documentos && (
        documentos.length === 0 ? (
          <div style={{ padding: 24, textAlign: "center", color: C.slate, fontSize: 13 }}>No hay documentos de Dubo en ese rango de fechas.</div>
        ) : (
          <>
            <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, cursor: seleccionables.length ? "pointer" : "default", fontSize: 12, fontWeight: 700, color: C.ink }}>
              <input type="checkbox" checked={todosSeleccionados} disabled={!seleccionables.length} onChange={toggleTodo} />
              Seleccionar todo ({seleccionables.length} disponible{seleccionables.length !== 1 ? "s" : ""})
            </label>
            <div style={{ maxHeight: 380, overflowY: "auto", border: `1px solid ${C.border}`, borderRadius: 10 }}>
              {documentos.map((d) => {
                const yaUsado = usados.has(String(d.doc).trim());
                const marcado = seleccionados.has(d.doc);
                return (
                  <label
                    key={d.doc}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "10px 14px",
                      borderBottom: `1px solid ${C.border}`,
                      cursor: yaUsado ? "not-allowed" : "pointer",
                      opacity: yaUsado ? 0.45 : 1,
                      background: marcado ? C.violetBg : "transparent",
                    }}
                  >
                    <input type="checkbox" checked={marcado} disabled={yaUsado} onChange={() => toggle(d.doc)} />
                    <div style={{ width: 70, fontWeight: 800, fontSize: 13, color: C.ink }}>{d.doc}</div>
                    <div style={{ width: 90, fontSize: 11, color: C.slate }}>{fmtFechaISO(d.fecha)}</div>
                    <div style={{ width: 100, fontSize: 11, color: C.slate }}>{d.tipo || "—"}</div>
                    <div style={{ flex: 1, fontSize: 12, color: C.slate }}>{d.totalLineas} líneas · {fmtNum(d.totalUnidades)} und.</div>
                    <div style={{ fontWeight: 700, fontSize: 13, color: C.ink }}>{fmtMoney(d.totalValor)}</div>
                    {yaUsado && <div style={{ fontSize: 10, color: C.red, fontWeight: 800, marginLeft: 8, whiteSpace: "nowrap" }}>YA USADO</div>}
                  </label>
                );
              })}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16 }}>
              <div style={{ fontSize: 12, color: C.slate }}>
                {seleccionados.size} documento{seleccionados.size !== 1 ? "s" : ""} seleccionado{seleccionados.size !== 1 ? "s" : ""} · {fmtNum(totalUnidadesElegidas)} unidades
              </div>
              <Btn onClick={() => onCargar(elegidos)} disabled={!elegidos.length}>
                Cargar {elegidos.length || ""} seleccionada{elegidos.length !== 1 ? "s" : ""}
              </Btn>
            </div>
          </>
        )
      )}
    </Modal>
  );
}
function MontarDespachoView({ despachos, currentUser, onGuardado, coleccionDespachos, destino }) {
  const [numControl, setNumControl] = useState("");
  const [fecha, setFecha] = useState(today());
  // Dubo casi siempre carga sus líneas desde Busint (botón "Cargar desde
  // Busint" más abajo), así que no tiene sentido arrancar con una tarjeta de
  // línea vacía a mano — solo estorba. El resto de destinos sí arranca con
  // una línea lista para escribir, como siempre.
  const [lineas, setLineas] = useState(() => (destino === "Dubo" ? [] : [lineaVacia()]));
  const [guardando, setGuardando] = useState(false);
  const numeroSiguiente = useMemo(() => siguienteNumeroDespacho(despachos, destino), [despachos, destino]);
  const totalUnidades = lineas.reduce((s, l) => s + (Number(l.cantidad) || 0), 0);
  // Traer un Traslado completo de Busint (solo Dubo): en vez de digitar
  // referencia por referencia, se busca por el N° de Traslado impreso en la
  // remisión y se auto-llenan todas las líneas de un tirón.
  const [numTrasladoBuscar, setNumTrasladoBuscar] = useState("");
  const [fechaAproxBuscar, setFechaAproxBuscar] = useState("");
  const [buscandoTraslado, setBuscandoTraslado] = useState(false);
  const [avisoTraslado, setAvisoTraslado] = useState(null);
  const [mostrarBuscadorPuntual, setMostrarBuscadorPuntual] = useState(false);
  const [mostrarSelector, setMostrarSelector] = useState(false);

  function actualizarLinea(idx, nueva) {
    setLineas((ls) => ls.map((l, i) => (i === idx ? nueva : l)));
  }
  // Recibe los documentos que se marcaron en el listado (SelectorDocumentosBusintView)
  // y junta TODAS sus líneas en un solo despacho — así un envío que combina,
  // por ejemplo, 5 remisiones diarias de Dubo queda como un único despacho
  // en ATLAS, no cinco por separado.
  function cargarDocumentosSeleccionados(docs) {
    const todasLasLineas = docs.flatMap((doc) =>
      doc.lineas.map((l) => ({
        id: uid(),
        referencia: l.referencia,
        cantidad: String(l.cantidad),
        numTraslado: l.numTraslado || doc.doc,
        numCorte: "",
        numBulto: "",
        descripcion: l.descripcion || "",
        marca: "",
        segmento: "",
        precio: String(l.precio || ""),
        dcto: "0",
        barras: l.barras || [],
        buscando: false,
        busintEncontrada: true,
      }))
    );
    setLineas(todasLasLineas);
    setNumControl(docs.map((d) => d.doc).join(" + "));
    setAvisoTraslado({ tipo: "ok", msg: `Se cargaron ${todasLasLineas.length} líneas de ${docs.length} documento${docs.length !== 1 ? "s" : ""} (${docs.map((d) => d.doc).join(", ")}) — revísalas abajo antes de guardar.` });
    setMostrarSelector(false);
  }
  async function traerTrasladoDeBusint() {
    const num = numTrasladoBuscar.trim();
    if (!num) return;
    setBuscandoTraslado(true);
    setAvisoTraslado(null);
    try {
      const llamar = httpsCallable(functionsClient, "buscarTrasladoBusintPorNumero");
      const resp = await llamar({ numeroTraslado: num, fechaAprox: fechaAproxBuscar || undefined });
      const d = resp.data;
      if (!d.encontrado || !d.lineas.length) {
        setAvisoTraslado({ tipo: "error", msg: `No se encontró el Traslado ${num} en Busint. Si es viejo, escribe también la fecha aproximada para ampliar la búsqueda.` });
        return;
      }
      const nuevasLineas = d.lineas.map((l) => ({
        id: uid(),
        referencia: l.referencia,
        cantidad: String(l.cantidad),
        numTraslado: l.numTraslado || num,
        numCorte: "",
        numBulto: "",
        descripcion: l.descripcion || "",
        marca: "",
        segmento: "",
        precio: String(l.precio || ""),
        dcto: "0",
        barras: l.barras || [],
        buscando: false,
        busintEncontrada: true,
      }));
      setLineas(nuevasLineas);
      setNumControl(num);
      setAvisoTraslado({ tipo: "ok", msg: `Se trajeron ${d.totalLineas} líneas${d.tipo ? ` (${d.tipo})` : ""} del documento ${num}${d.fecha ? ` — ${fmtFechaISO(d.fecha)}` : ""} — revísalas abajo antes de guardar.` });
    } catch (err) {
      setAvisoTraslado({ tipo: "error", msg: err?.message || "No se pudo consultar Busint." });
    } finally {
      setBuscandoTraslado(false);
    }
  }
  async function buscarEnBusint(idx) {
    const ref = lineas[idx].referencia.trim();
    if (!ref) return;
    actualizarLinea(idx, { ...lineas[idx], buscando: true });
    try {
      const llamar = httpsCallable(functionsClient, "buscarReferenciaBusint");
      const resp = await llamar({ ref });
      const d = resp.data;
      setLineas((ls) =>
        ls.map((l, i) => {
          if (i !== idx) return l;
          if (!d.encontrada) return { ...l, buscando: false, busintEncontrada: false };
          return {
            ...l,
            buscando: false,
            busintEncontrada: true,
            descripcion: d.descripcion || l.descripcion,
            precio: d.precioPM || d.precioP || l.precio,
            barras: d.barras || [],
          };
        })
      );
    } catch (err) {
      setLineas((ls) => ls.map((l, i) => (i === idx ? { ...l, buscando: false, busintEncontrada: false } : l)));
    }
  }
  function agregarLinea() {
    setLineas((ls) => [...ls, lineaVacia()]);
  }
  function quitarLinea(idx) {
    setLineas((ls) => (ls.length > 1 ? ls.filter((_, i) => i !== idx) : ls));
  }
  const lineasValidas = lineas.filter((l) => l.referencia.trim() && Number(l.cantidad) > 0);
  const puedeGuardar = lineasValidas.length > 0 && !guardando;

  async function guardarDespacho() {
    if (!puedeGuardar) return;
    setGuardando(true);
    try {
      const id = uid();
      const lineasGuardar = lineasValidas.map((l) => ({
        referencia: l.referencia.trim(),
        cantidad: Number(l.cantidad) || 0,
        numTraslado: l.numTraslado.trim(),
        numCorte: l.numCorte.trim(),
        numBulto: l.numBulto.trim(),
        descripcion: l.descripcion.trim(),
        marca: l.marca.trim(),
        segmento: l.segmento.trim(),
        precio: Number(l.precio) || 0,
        dcto: Number(l.dcto) || 0,
        total: calcularTotalLinea(l),
        barras: l.barras || [],
      }));
      await fsSave(coleccionDespachos, id, {
        id,
        numero: numeroSiguiente,
        numControl: numControl.trim(),
        fecha,
        estado: "montado",
        lineas: lineasGuardar,
        totalDespacho: lineasGuardar.reduce((s, l) => s + l.total, 0),
        creadoPor: currentUser?.name || currentUser?.username || "",
        creadoEn: new Date().toISOString(),
      });
      setNumControl("");
      setFecha(today());
      setLineas([lineaVacia()]);
      onGuardado && onGuardado();
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 24 }}>
        <div style={{ background: C.violetBg, borderRadius: 12, padding: "14px 18px", border: `1px solid ${C.violet}22` }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase" }}>N° de Despacho</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: C.violet }}>{numeroSiguiente}</div>
          <div style={{ fontSize: 11, color: C.slate }}>Consecutivo automático</div>
        </div>
        <Field label="N Control">
          <FInput value={numControl} onChange={setNumControl} placeholder="Ej. VE2607294" />
        </Field>
        <Field label="Fecha">
          <FInput type="date" value={fecha} onChange={setFecha} />
        </Field>
      </div>
      {destino === "Dubo" && (
        <div style={{ background: C.violetBg, border: `1px solid ${C.violet}33`, borderRadius: 12, padding: 16, marginBottom: 20 }}>
          <div style={{ fontWeight: 800, fontSize: 13, color: C.violet, marginBottom: 4 }}>📋 Cargar desde Busint</div>
          <div style={{ fontSize: 11, color: C.slate, marginBottom: 12 }}>
            Dubo se factura día a día en Busint — cuando decidas hacer el despacho, elige de la lista cuáles facturas/traslados se van a juntar en este envío. Las que ya usaste en un despacho anterior salen marcadas para que no las repitas.
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <Btn onClick={() => setMostrarSelector(true)}>📋 Ver facturas / traslados pendientes</Btn>
            <span onClick={() => setMostrarBuscadorPuntual((v) => !v)} style={{ fontSize: 12, color: C.violet, fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>
              {mostrarBuscadorPuntual ? "Ocultar búsqueda puntual" : "o busca un documento puntual por número"}
            </span>
          </div>
          {mostrarBuscadorPuntual && (
            <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap", marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.violet}22` }}>
              <div style={{ flex: "0 0 180px" }}>
                <Field label="N° Traslado / Factura">
                  <FInput value={numTrasladoBuscar} onChange={setNumTrasladoBuscar} placeholder="Ej. 3170" onEnter={traerTrasladoDeBusint} />
                </Field>
              </div>
              <div style={{ flex: "0 0 170px" }}>
                <Field label="Fecha aprox. (opcional)">
                  <FInput type="date" value={fechaAproxBuscar} onChange={setFechaAproxBuscar} />
                </Field>
              </div>
              <div style={{ marginBottom: 14 }}>
                <Btn variant="secondary" onClick={traerTrasladoDeBusint} disabled={!numTrasladoBuscar.trim() || buscandoTraslado}>
                  {buscandoTraslado ? "Buscando en Busint..." : "🔍 Traer todas las líneas"}
                </Btn>
              </div>
            </div>
          )}
          {avisoTraslado && (
            <div style={{ marginTop: 10, padding: "8px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600, background: avisoTraslado.tipo === "ok" ? C.greenBg : C.redBg, color: avisoTraslado.tipo === "ok" ? C.green : C.red }}>
              {avisoTraslado.tipo === "ok" ? "✓" : "⚠"} {avisoTraslado.msg}
            </div>
          )}
        </div>
      )}
      {mostrarSelector && (
        <SelectorDocumentosBusintView despachosExistentes={despachos} onCargar={cargarDocumentosSeleccionados} onClose={() => setMostrarSelector(false)} />
      )}
      {lineas.map((l, i) => (
        <LineaDespachoCard
          key={l.id}
          linea={l}
          index={i}
          onChange={(nueva) => actualizarLinea(i, nueva)}
          onRemove={() => quitarLinea(i)}
          onBuscarBusint={() => buscarEnBusint(i)}
        />
      ))}
      <div style={{ marginBottom: 20 }}>
        <Btn variant="secondary" onClick={agregarLinea}>+ Agregar línea</Btn>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: C.canvas, borderRadius: 12, padding: "16px 20px" }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase" }}>Total de unidades</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: C.ink }}>{fmtNum(totalUnidades)}</div>
          <div style={{ fontSize: 11, color: C.slate, marginTop: 2 }}>El precio y el descuento los define Contabilidad al revisar el despacho.</div>
        </div>
        <Btn onClick={guardarDespacho} disabled={!puedeGuardar}>{guardando ? "Guardando..." : "Montar Despacho"}</Btn>
      </div>
    </div>
  );
}
// Exporta UN despacho a Excel con el mismo formato visual de las hojas
// "DESPACHO N" del archivo original: bloque N CONTROL/FECHA/DESPACHO arriba
// (azul con texto blanco para las etiquetas, verde claro para los valores),
// tabla REF/CANTIDAD/N TRASLADO/N CORTE/N BULTO/DESCRIPCION/MARCA/SEGMENTO/
// PRECIO/DCTO/TOTAL DCTTO/TOTAL con encabezado azul, filas de datos en azul
// claro con bordes y formato de moneda, una columna de código de barra por
// cada talla, y la fila de totales al final. Usa "xlsx-js-style" (ya estaba
// en package.json) en vez de "xlsx" porque xlsx (SheetJS) gratis no soporta
// colores/rellenos de celda - xlsx-js-style es la misma API con estilos.
const BORDE_FINO = { style: "thin", color: { rgb: "B7B7B7" } };
const TODOS_LOS_BORDES = { top: BORDE_FINO, bottom: BORDE_FINO, left: BORDE_FINO, right: BORDE_FINO };
const ESTILO_HEADER = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "1F4E78" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true }, border: TODOS_LOS_BORDES };
const ESTILO_VALOR = { font: { bold: true }, fill: { fgColor: { rgb: "E2EFDA" } }, alignment: { horizontal: "center", vertical: "center" }, border: TODOS_LOS_BORDES };
const ESTILO_DATO = { fill: { fgColor: { rgb: "D9E6F5" } }, border: TODOS_LOS_BORDES, alignment: { vertical: "center" } };
const ESTILO_TOTAL = { font: { bold: true }, border: TODOS_LOS_BORDES, alignment: { horizontal: "center" } };
const ESTILO_TOTAL_VACIA = { border: TODOS_LOS_BORDES };
const FORMATO_MONEDA = '"$" #,##0';
// Estilos extra para el Estado de Cuenta KAMILA GROUP: despachos en azul
// (igual que el resto de Bodega), abonos en verde (para distinguirlos de un
// vistazo), y el saldo final en rojo si KAMILA todavía debe o verde si está
// al día/a favor — mismo criterio de color que ya usa el dashboard normal.
const ESTILO_ABONO = { fill: { fgColor: { rgb: "D9EAD3" } }, border: TODOS_LOS_BORDES, alignment: { vertical: "center" } };
const ESTILO_SUBTOTAL = { font: { bold: true }, fill: { fgColor: { rgb: "FCE8B2" } }, border: TODOS_LOS_BORDES, alignment: { horizontal: "center" } };
const ESTILO_SALDO_ROJO = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "C0392B" } }, border: TODOS_LOS_BORDES, alignment: { horizontal: "center" } };
const ESTILO_SALDO_VERDE = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "2E7D32" } }, border: TODOS_LOS_BORDES, alignment: { horizontal: "center" } };
// Molde fijo del Excel original de Busint: siempre 31 filas (se rellena
// con celdas vacías del mismo color/borde aunque el despacho tenga menos
// líneas). Si un despacho llegara a tener MÁS de 25 líneas, la hoja crece
// más allá de 31 filas automáticamente (para no perder datos), pero en el
// caso normal siempre sale exactamente 31 filas. Las columnas de talla NO
// se rellenan de más: solo se muestran las tallas reales que tenga el
// despacho (ni una columna vacía extra).
const CAPACIDAD_LINEAS = 25;
const COLS_BASE = 13; // columna espaciadora + 12 campos (REF..TOTAL)
const COL_HEADERS_BASE = ["REF", "CANTIDAD", "N° TRASLADO", "N° DE CORTE", "N° DE BULTO COMO VIENE MARCADOS", "DESCRIPCION", "MARCA", "SEGMENTO", "PRECIO", "DCTO", "TOTAL DCTTO", "TOTAL"];
const COLS_MONEDA = new Set([9, 10, 11, 12]);
// Molde reducido SOLO para el Excel de Dubo: a diferencia de Venezuela/
// Colombia, Dubo no usa marca, segmento, N° de Corte, N° de Bulto ni códigos
// de barra por talla (esos campos siguen existiendo en el formulario de
// Bodega por si acaso, pero no se piden en este despacho) — así que el
// Excel que se descarga sale con menos columnas y la descripción más ancha.
// (2026-09-01, a pedido de Fredy) También se quitaron N° Traslado, Dcto y
// Total Dcto de este Excel — quedaban sin usar en Dubo. Los datos siguen
// guardados en Firestore (por si hicieran falta después), solo dejan de
// imprimirse en este archivo.
// Esto es solo para la exportación; el formulario en pantalla no cambia.
const COLS_BASE_DUBO = 6; // columna espaciadora + 5 campos (REF..TOTAL)
const COL_HEADERS_DUBO = ["REF", "CANTIDAD", "DESCRIPCION", "PRECIO", "TOTAL"];

function celda(v, style, numFmt) {
  if (v === null || v === undefined || v === "") {
    const c = { t: "s", v: "" };
    if (style) c.s = style;
    return c;
  }
  if (typeof v === "number" && !Number.isNaN(v)) {
    const c = { t: "n", v };
    if (style) c.s = style;
    if (numFmt) c.z = numFmt;
    return c;
  }
  const c = { t: "s", v: String(v) };
  if (style) c.s = style;
  return c;
}

// (CURVA_TALLAS_ESTANDAR y normTalla ahora están definidos arriba, junto a
// TALLAS_BODEGA, para poder usarlos también en Montar Despacho.)
// (2026-09-01, a pedido de Fredy) Solo para el Excel de Dubo que se
// descarga: unifica en una sola fila las líneas que comparten REF + N°
// Traslado + Descripción + Precio + Dcto, sumando Cantidad y Total — así
// no sale la misma referencia repetida varias veces con cantidades
// chicas cuando vino repartida en varios bultos. No toca lo guardado en
// Firestore ni lo que se ve en pantalla, solo el archivo descargado.
function agruparLineasPorRef(lineas) {
  const grupos = new Map();
  const orden = [];
  (lineas || []).forEach((l) => {
    const key = [l.referencia || "", l.numTraslado || "", l.descripcion || "", Number(l.precio) || 0, Number(l.dcto) || 0].join("||");
    if (!grupos.has(key)) {
      grupos.set(key, { ...l, cantidad: 0, total: 0 });
      orden.push(key);
    }
    const g = grupos.get(key);
    g.cantidad = (Number(g.cantidad) || 0) + (Number(l.cantidad) || 0);
    g.total = (Number(g.total) || 0) + (Number(l.total) || 0);
  });
  return orden.map((k) => grupos.get(k));
}
async function exportarDespachoExcel(despacho, esDubo) {
  const XLSX = await import("xlsx-js-style");
  const lineas = despacho.lineas || [];
  // Solo para Dubo: unifica filas repetidas de la misma REF (ver
  // agruparLineasPorRef arriba). Venezuela/Colombia sigue línea por línea
  // (cada bulto trae su propio N° de Corte/Bulto y códigos de barra).
  const lineasExport = esDubo ? agruparLineasPorRef(lineas) : lineas;
  // Dubo no lleva columnas de código de barra por talla en su Excel.
  const tallas = esDubo ? [] : [...CURVA_TALLAS_ESTANDAR];
  if (!esDubo) {
    lineas.forEach((l) => (l.barras || []).forEach((b) => {
      if (!b.talla) return;
      const yaExiste = tallas.some((t) => normTalla(t) === normTalla(b.talla));
      if (!yaExiste) tallas.push(b.talla);
    }));
  }
  const colsBase = esDubo ? COLS_BASE_DUBO : COLS_BASE;
  const colHeaders = esDubo ? COL_HEADERS_DUBO : COL_HEADERS_BASE;
  const nColsTallas = tallas.length;
  const nColsTotal = colsBase + nColsTallas;
  const nFilasDatos = Math.max(CAPACIDAD_LINEAS, lineasExport.length);
  const nColsBase = colHeaders.length;

  const grid = [];
  // fila 0: espaciadora
  grid.push([]);
  // fila 1: bloque N CONTROL / FECHA / DESPACHO
  const filaBloque = [];
  filaBloque[1] = celda("N CONTROL", ESTILO_HEADER);
  filaBloque[2] = celda(despacho.numControl || "", ESTILO_VALOR);
  filaBloque[3] = celda("FECHA", ESTILO_HEADER);
  filaBloque[4] = celda(despacho.fecha ? fmtFechaISO(despacho.fecha) : "", ESTILO_VALOR);
  filaBloque[6] = celda("DESPACHO", ESTILO_HEADER);
  filaBloque[7] = celda(despacho.numero, ESTILO_VALOR);
  grid.push(filaBloque);
  // fila 2: espaciadora
  grid.push([]);
  // fila 3: encabezado de tabla (banda azul completa, incluye cupos de talla vacíos)
  const filaHeader = [];
  for (let c = 1; c <= nColsTotal - 1; c++) {
    const label = c <= nColsBase ? colHeaders[c - 1] : (tallas[c - colsBase] || "");
    filaHeader[c] = celda(label, ESTILO_HEADER);
  }
  grid.push(filaHeader);
  // filas de datos: siempre CAPACIDAD_LINEAS filas (o más si el despacho tiene más líneas)
  for (let idx = 0; idx < nFilasDatos; idx++) {
    const l = lineasExport[idx];
    const fila = [];
    if (l) {
      const totalDcto = (Number(l.precio) || 0) - (Number(l.dcto) || 0);
      if (esDubo) {
        fila[1] = celda(l.referencia || "", ESTILO_DATO);
        fila[2] = celda(Number(l.cantidad) || 0, ESTILO_DATO);
        fila[3] = celda(l.descripcion || "", ESTILO_DATO);
        fila[4] = celda(Number(l.precio) || 0, ESTILO_DATO, FORMATO_MONEDA);
        fila[5] = celda(Number(l.total) || 0, ESTILO_DATO, FORMATO_MONEDA);
      } else {
        fila[1] = celda(l.referencia || "", ESTILO_DATO);
        fila[2] = celda(Number(l.cantidad) || 0, ESTILO_DATO);
        fila[3] = celda(l.numTraslado || "", ESTILO_DATO);
        fila[4] = celda(l.numCorte || "", ESTILO_DATO);
        fila[5] = celda(l.numBulto || "", ESTILO_DATO);
        fila[6] = celda(l.descripcion || "", ESTILO_DATO);
        fila[7] = celda(l.marca || "", ESTILO_DATO);
        fila[8] = celda(l.segmento || "", ESTILO_DATO);
        fila[9] = celda(Number(l.precio) || 0, ESTILO_DATO, FORMATO_MONEDA);
        fila[10] = celda(Number(l.dcto) || 0, ESTILO_DATO, FORMATO_MONEDA);
        fila[11] = celda(totalDcto, ESTILO_DATO, FORMATO_MONEDA);
        fila[12] = celda(Number(l.total) || 0, ESTILO_DATO, FORMATO_MONEDA);
        for (let t = 0; t < nColsTallas; t++) {
          const nombreTalla = tallas[t];
          const b = nombreTalla ? (l.barras || []).find((x) => normTalla(x.talla) === normTalla(nombreTalla)) : null;
          fila[colsBase + t] = celda(b ? (b.cbarraI || b.cbarraE || b.cbarraM || "") : "", ESTILO_DATO);
        }
      }
    } else {
      for (let c = 1; c <= nColsTotal - 1; c++) fila[c] = celda("", ESTILO_DATO);
    }
    grid.push(fila);
  }
  // fila espaciadora antes de totales
  grid.push([]);
  // fila de totales
  const totalUnd = lineasExport.reduce((s, l) => s + (Number(l.cantidad) || 0), 0);
  const totalGeneral = lineasExport.reduce((s, l) => s + (Number(l.total) || 0), 0);
  const filaTotales = [];
  for (let c = 1; c <= nColsTotal - 1; c++) filaTotales[c] = celda("", ESTILO_TOTAL_VACIA);
  filaTotales[1] = celda("TOTAL UND", ESTILO_TOTAL);
  filaTotales[2] = celda(totalUnd, ESTILO_TOTAL);
  if (esDubo) {
    filaTotales[4] = celda("TOTAL", ESTILO_TOTAL);
    filaTotales[5] = celda(totalGeneral, ESTILO_TOTAL, FORMATO_MONEDA);
  } else {
    const nBultos = new Set(lineasExport.map((l) => l.numBulto)).size;
    filaTotales[4] = celda("TOTAL BTS", ESTILO_TOTAL);
    filaTotales[5] = celda(nBultos, ESTILO_TOTAL);
    filaTotales[11] = celda("TOTAL", ESTILO_TOTAL);
    filaTotales[12] = celda(totalGeneral, ESTILO_TOTAL, FORMATO_MONEDA);
  }
  grid.push(filaTotales);

  const ws = XLSX.utils.aoa_to_sheet(grid);
  ws["!cols"] = esDubo
    ? [{ wch: 3 }, { wch: 10 }, { wch: 9 }, { wch: 40 }, { wch: 13 }, { wch: 13 }]
    : [{ wch: 3 }, { wch: 10 }, { wch: 9 }, { wch: 12 }, { wch: 11 }, { wch: 20 }, { wch: 28 }, { wch: 10 }, { wch: 10 }, { wch: 11 }, { wch: 9 }, { wch: 13 }, { wch: 13 }, ...Array.from({ length: nColsTallas }, () => ({ wch: 16 }))];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `DESPACHO ${despacho.numero}`.slice(0, 31));
  XLSX.writeFile(wb, `DESPACHO ${despacho.numero}.xlsx`);
}

// Exporta la lista completa (o filtrada) del Historial a un solo Excel
// resumen, una fila por despacho. Pensado para Contabilidad y para el
// usuario de solo lectura (rol Cliente) que necesita bajar el historial
// para revisarlo fuera de ATLAS. Reusa los mismos estilos que el export
// individual para que se vea consistente.
async function exportarHistorialExcel(lista) {
  const XLSX = await import("xlsx-js-style");
  const headers = ["N° DESPACHO", "ESTADO", "FECHA", "LÍNEAS", "TOTAL", "MONTADO POR"];
  const grid = [];
  grid.push(headers.map((h) => celda(h, ESTILO_HEADER)));
  let totalGeneral = 0;
  lista.forEach((d) => {
    const total = d.totalDespacho || 0;
    totalGeneral += total;
    grid.push([
      celda(d.numero, ESTILO_DATO),
      celda(String(d.estado || "").toUpperCase(), ESTILO_DATO),
      celda(fmtFechaISO(d.fecha), ESTILO_DATO),
      celda((d.lineas || []).length, ESTILO_DATO),
      celda(total, ESTILO_DATO, FORMATO_MONEDA),
      celda(d.creadoPor || "", ESTILO_DATO),
    ]);
  });
  const filaTotal = new Array(headers.length).fill(null).map(() => celda("", ESTILO_TOTAL_VACIA));
  filaTotal[3] = celda("TOTAL", ESTILO_TOTAL);
  filaTotal[4] = celda(totalGeneral, ESTILO_TOTAL, FORMATO_MONEDA);
  grid.push(filaTotal);

  const ws = XLSX.utils.aoa_to_sheet(grid);
  ws["!cols"] = [{ wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 9 }, { wch: 14 }, { wch: 22 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Historial Despachos");
  const hoy = today();
  XLSX.writeFile(wb, `Historial Despachos ${hoy}.xlsx`);
}
// ─── DETALLE DE UN DESPACHO (solo lectura: Historial) ──────────────────────
// ─── CÓDIGO DE EDICIÓN (PIN) ────────────────────────────────────────────────
// Un solo código, configurado por Administración, que Contabilidad debe
// escribir para poder editar un despacho ya montado o aprobado. Bodega no lo
// necesita (solo puede editar lo suyo) y Administración tampoco (siempre
// puede editar). Es una fricción a propósito, no una seguridad fuerte — el
// código vive en Firestore igual que el resto de la configuración del
// módulo.
function PinModal({ pinReal, onCorrecto, onClose }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  function verificar() {
    if (pin.trim() && pin.trim() === (pinReal || "")) {
      onCorrecto();
    } else {
      setError(true);
    }
  }
  return (
    <Modal title="Código de edición" onClose={onClose} width={360}>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 14 }}>
        Este despacho ya fue montado o aprobado. Escribe el código de edición para poder modificarlo.
      </div>
      <Field label="Código">
        <FInput
          type="password"
          value={pin}
          onChange={(v) => {
            setPin(v);
            setError(false);
          }}
          onEnter={verificar}
          placeholder="••••"
        />
      </Field>
      {error && <div style={{ fontSize: 12, color: C.red, fontWeight: 700, marginBottom: 10 }}>Código incorrecto.</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <Btn variant="secondary" onClick={onClose}>Cancelar</Btn>
        <Btn onClick={verificar} disabled={!pin.trim()}>Desbloquear</Btn>
      </div>
    </Modal>
  );
}
// ─── EDITAR DESPACHO (corregir uno que ya existe) ──────────────────────────
// A diferencia de Montar Despacho (crea uno nuevo) y de Revisar y Aprobar
// (el paso normal de Contabilidad antes de la primera aprobación), este
// modal reabre y corrige un despacho que ya existe, sin importar su estado.
// Reutiliza LineaDespachoCard para los campos de Bodega (referencia,
// cantidad, traslado, corte, bulto, descripción, marca, segmento, códigos de
// barra); si quien edita también puede ver precio/descuento (Contabilidad o
// Administración), se le agrega esa fila debajo de cada línea.
function EditarDespachoModal({ despacho, currentUser, puedeEditarPrecio, onClose, onGuardado, coleccionDespachos }) {
  const [numControl, setNumControl] = useState(despacho.numControl || "");
  const [fecha, setFecha] = useState(despacho.fecha || today());
  const [lineas, setLineas] = useState(() =>
    (despacho.lineas || []).map((l) => ({
      ...l,
      id: l.id || uid(),
      cantidad: String(l.cantidad ?? ""),
      precio: String(l.precio ?? ""),
      dcto: String(l.dcto ?? "0"),
      buscando: false,
      busintEncontrada: null,
    }))
  );
  const [guardando, setGuardando] = useState(false);

  function actualizarLinea(idx, nueva) {
    setLineas((ls) => ls.map((l, i) => (i === idx ? nueva : l)));
  }
  async function buscarEnBusint(idx) {
    const ref = lineas[idx].referencia.trim();
    if (!ref) return;
    actualizarLinea(idx, { ...lineas[idx], buscando: true });
    try {
      const llamar = httpsCallable(functionsClient, "buscarReferenciaBusint");
      const resp = await llamar({ ref });
      const d = resp.data;
      setLineas((ls) =>
        ls.map((l, i) => {
          if (i !== idx) return l;
          if (!d.encontrada) return { ...l, buscando: false, busintEncontrada: false };
          return { ...l, buscando: false, busintEncontrada: true, descripcion: d.descripcion || l.descripcion, barras: d.barras || l.barras };
        })
      );
    } catch (err) {
      setLineas((ls) => ls.map((l, i) => (i === idx ? { ...l, buscando: false, busintEncontrada: false } : l)));
    }
  }
  function agregarLinea() {
    setLineas((ls) => [...ls, lineaVacia()]);
  }
  function quitarLinea(idx) {
    setLineas((ls) => (ls.length > 1 ? ls.filter((_, i) => i !== idx) : ls));
  }
  const lineasValidas = lineas.filter((l) => l.referencia.trim() && Number(l.cantidad) > 0);
  const puedeGuardar = lineasValidas.length > 0 && !guardando;

  async function guardarCambios() {
    if (!puedeGuardar) return;
    setGuardando(true);
    try {
      const lineasGuardar = lineasValidas.map((l) => ({
        referencia: l.referencia.trim(),
        cantidad: Number(l.cantidad) || 0,
        numTraslado: (l.numTraslado || "").trim(),
        numCorte: (l.numCorte || "").trim(),
        numBulto: (l.numBulto || "").trim(),
        descripcion: (l.descripcion || "").trim(),
        marca: (l.marca || "").trim(),
        segmento: (l.segmento || "").trim(),
        precio: Number(l.precio) || 0,
        dcto: Number(l.dcto) || 0,
        total: calcularTotalLinea(l),
        barras: l.barras || [],
      }));
      await fsSave(coleccionDespachos, despacho.id, {
        numControl: numControl.trim(),
        fecha,
        lineas: lineasGuardar,
        totalDespacho: lineasGuardar.reduce((s, l) => s + l.total, 0),
        editadoPor: currentUser?.name || currentUser?.username || "",
        editadoEn: new Date().toISOString(),
      });
      onGuardado && onGuardado();
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal title={`Editar Despacho #${despacho.numero}`} onClose={onClose} width={980}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
        <Field label="N Control">
          <FInput value={numControl} onChange={setNumControl} />
        </Field>
        <Field label="Fecha">
          <FInput type="date" value={fecha} onChange={setFecha} />
        </Field>
      </div>
      {lineas.map((l, i) => (
        <div key={l.id}>
          <LineaDespachoCard linea={l} index={i} onChange={(nueva) => actualizarLinea(i, nueva)} onRemove={() => quitarLinea(i)} onBuscarBusint={() => buscarEnBusint(i)} />
          {puedeEditarPrecio && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, background: C.canvas, borderRadius: 10, padding: "10px 14px", marginTop: -6, marginBottom: 12 }}>
              <Field label="Precio">
                <FInput type="number" value={l.precio} onChange={(v) => actualizarLinea(i, { ...l, precio: v })} />
              </Field>
              <Field label="Dcto (por unidad)">
                <FInput type="number" value={l.dcto} onChange={(v) => actualizarLinea(i, { ...l, dcto: v })} />
              </Field>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", marginBottom: 6 }}>Total línea</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: C.ink }}>{fmtMoney(calcularTotalLinea(l))}</div>
              </div>
            </div>
          )}
        </div>
      ))}
      <div style={{ marginBottom: 20 }}>
        <Btn variant="secondary" onClick={agregarLinea}>+ Agregar línea</Btn>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <Btn variant="secondary" onClick={onClose}>Cancelar</Btn>
        <Btn onClick={guardarCambios} disabled={!puedeGuardar}>{guardando ? "Guardando..." : "💾 Guardar cambios"}</Btn>
      </div>
    </Modal>
  );
}
// ─── CONFIGURACIÓN: CÓDIGO DE EDICIÓN (Administración) ─────────────────────
function CodigoEdicionView({ pinActual, onGuardar }) {
  const [pin, setPin] = useState(pinActual || "");
  const [guardado, setGuardado] = useState(false);
  useEffect(() => {
    setPin(pinActual || "");
  }, [pinActual]);
  async function guardar() {
    await onGuardar(pin.trim());
    setGuardado(true);
    setTimeout(() => setGuardado(false), 2000);
  }
  return (
    <div>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 16, maxWidth: 520 }}>
        Este código lo debe escribir Contabilidad para poder editar un despacho ya montado o aprobado. Bodega solo puede
        editar los despachos que ella misma montó, y Administración siempre puede editar sin código.
      </div>
      <div style={{ maxWidth: 320 }}>
        <Field label="Código de edición">
          <FInput value={pin} onChange={setPin} placeholder="Ej. 4821" />
        </Field>
      </div>
      <Btn onClick={guardar} disabled={!pin.trim()}>💾 Guardar código</Btn>
      {guardado && <div style={{ fontSize: 12, color: C.green, fontWeight: 700, marginTop: 10 }}>Código guardado.</div>}
    </div>
  );
}
function DetalleDespachoModal({ despacho, onClose, onGuardado, currentUser, isAdmin, esContabilidad, esBodegaSolo, pinEdicion, onEliminar, coleccionDespachos }) {
  const [editando, setEditando] = useState(false);
  const [pidiendoPin, setPidiendoPin] = useState(false);
  const esPropio = !!despacho.creadoPor && despacho.creadoPor === (currentUser?.name || currentUser?.username);
  const puedeEditarDirecto = isAdmin || (esBodegaSolo && esPropio);
  const puedeEditarConPin = esContabilidad && !isAdmin;
  const puedeEditarPrecio = isAdmin || esContabilidad;
  function onClickEditar() {
    if (puedeEditarDirecto) {
      setEditando(true);
      return;
    }
    if (puedeEditarConPin) setPidiendoPin(true);
  }
  // Borrar el despacho por completo — solo Administración. Es irreversible
  // (a diferencia de editar), así que pide confirmación explícita.
  function onClickEliminar() {
    if (!window.confirm(`¿Borrar por completo el Despacho #${despacho.numero}? Esto no se puede deshacer.`)) return;
    onEliminar && onEliminar(despacho.id);
    onClose();
  }
  return (
    <Modal title={`Despacho #${despacho.numero}`} onClose={onClose} width={860}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10, marginBottom: 18, fontSize: 12 }}>
        <div><div style={{ color: C.slate, fontWeight: 700 }}>N Control</div><div>{despacho.numControl || "—"}</div></div>
        <div><div style={{ color: C.slate, fontWeight: 700 }}>Fecha</div><div>{fmtFechaISO(despacho.fecha)}</div></div>
        <div><div style={{ color: C.slate, fontWeight: 700 }}>Estado</div><EstadoBadge estado={despacho.estado} /></div>
        <div><div style={{ color: C.slate, fontWeight: 700 }}>Total</div><div style={{ fontWeight: 800 }}>{fmtMoney(despacho.totalDespacho)}</div></div>
      </div>
      <div style={{ marginBottom: 14, display: "flex", gap: 10 }}>
        <Btn variant="secondary" small onClick={() => exportarDespachoExcel(despacho, coleccionDespachos === "despachosDubo")}>⬇ Exportar a Excel</Btn>
        {(puedeEditarDirecto || puedeEditarConPin) && (
          <Btn variant="secondary" small onClick={onClickEditar}>{puedeEditarConPin ? "🔒 Editar (código)" : "✎ Editar"}</Btn>
        )}
        {isAdmin && (
          <Btn variant="danger" small onClick={onClickEliminar}>🗑 Eliminar despacho</Btn>
        )}
      </div>
      <Tabla
        vacio="Sin líneas."
        columnas={[
          { key: "referencia", label: "Ref" },
          { key: "descripcion", label: "Descripción" },
          { key: "marca", label: "Marca" },
          { key: "segmento", label: "Segmento" },
          { key: "cantidad", label: "Cant.", align: "right", render: (f) => fmtNum(f.cantidad) },
          { key: "precio", label: "Precio", align: "right", render: (f) => fmtMoney(f.precio) },
          { key: "dcto", label: "Dcto", align: "right", render: (f) => fmtMoney(f.dcto) },
          { key: "total", label: "Total", align: "right", render: (f) => fmtMoney(f.total) },
          { key: "numBulto", label: "Bulto" },
          {
            key: "barras", label: "Códigos de barra",
            render: (f) => (f.barras && f.barras.length ? f.barras.map((b) => `${b.talla}: ${b.cbarraI || b.cbarraE || b.cbarraM}`).join(" · ") : "—"),
          },
        ]}
        filas={despacho.lineas || []}
      />
      <div style={{ fontSize: 11, color: C.slate, marginTop: 14 }}>
        Montado por {despacho.creadoPor || "—"} · {fmtFechaHora(despacho.creadoEn)}
        {despacho.estado === "aprobado" && <> · Revisado y aprobado por {despacho.aprobadoPor || "—"} · {fmtFechaHora(despacho.aprobadoEn)}</>}
        {despacho.editadoPor && <> · Última edición: {despacho.editadoPor} · {fmtFechaHora(despacho.editadoEn)}</>}
      </div>
      {pidiendoPin && (
        <PinModal
          pinReal={pinEdicion}
          onClose={() => setPidiendoPin(false)}
          onCorrecto={() => {
            setPidiendoPin(false);
            setEditando(true);
          }}
        />
      )}
      {editando && (
        <EditarDespachoModal
          despacho={despacho}
          currentUser={currentUser}
          puedeEditarPrecio={puedeEditarPrecio}
          coleccionDespachos={coleccionDespachos}
          onClose={() => setEditando(false)}
          onGuardado={() => {
            setEditando(false);
            onGuardado && onGuardado();
            onClose();
          }}
        />
      )}
    </Modal>
  );
}
// ─── REVISAR Y APROBAR (Contabilidad) ──────────────────────────────────────
// Bodega monta el despacho con referencia, cantidades y códigos de
// barra pero sin precio ni descuento. Acá Contabilidad revisa (y puede
// corregir) las cantidades, pone el precio y aplica el descuento de cada
// línea, y desde aquí mismo aprueba el despacho.
function LineaRevisionRow({ linea, onChange }) {
  const total = calcularTotalLinea(linea);
  return (
    <tr style={{ borderBottom: `1px solid ${C.border}` }}>
      <td style={{ padding: "8px 6px", fontSize: 12, fontWeight: 700 }}>{linea.referencia}</td>
      <td style={{ padding: "8px 6px", fontSize: 12 }}>{linea.descripcion}</td>
      <td style={{ padding: "8px 6px", fontSize: 12, color: C.slate }}>{linea.marca}{linea.marca && linea.segmento ? " · " : ""}{linea.segmento}</td>
      <td style={{ padding: "8px 6px", width: 90 }}>
        <FInput type="number" value={linea.cantidad} onChange={(v) => onChange({ ...linea, cantidad: v })} />
      </td>
      <td style={{ padding: "8px 6px", width: 100 }}>
        <FInput value={linea.numTraslado} onChange={(v) => onChange({ ...linea, numTraslado: v })} />
      </td>
      <td style={{ padding: "8px 6px", width: 100 }}>
        <FInput type="number" value={linea.precio} onChange={(v) => onChange({ ...linea, precio: v })} />
      </td>
      <td style={{ padding: "8px 6px", width: 110 }}>
        <FInput type="number" value={linea.dcto} onChange={(v) => onChange({ ...linea, dcto: v })} />
      </td>
      <td style={{ padding: "8px 6px", fontSize: 12, fontWeight: 800, textAlign: "right" }}>{fmtMoney(total)}</td>
    </tr>
  );
}
function RevisarYAprobarModal({ despacho, currentUser, onClose, onGuardado, coleccionDespachos, destino }) {
  const [lineas, setLineas] = useState(() =>
    (despacho.lineas || []).map((l) => ({ ...l, cantidad: String(l.cantidad ?? ""), precio: String(l.precio ?? ""), dcto: String(l.dcto ?? "0") }))
  );
  const [guardando, setGuardando] = useState(false);
  const [numTrasladoGlobal, setNumTrasladoGlobal] = useState("");
  const totalDespacho = lineas.reduce((s, l) => s + calcularTotalLinea(l), 0);

  function actualizarLinea(idx, nueva) {
    setLineas((ls) => ls.map((l, i) => (i === idx ? nueva : l)));
  }
  // El traslado de Busint viene con UN solo N° de Traslado para TODA la
  // remisión (a veces 100+ líneas) — escribirlo línea por línea sería
  // absurdo, así que esto lo pone en todas de una sola vez.
  function aplicarTrasladoATodas() {
    if (!numTrasladoGlobal.trim()) return;
    setLineas((ls) => ls.map((l) => ({ ...l, numTraslado: numTrasladoGlobal.trim() })));
  }
  // Dubo solo recibe prendas de bodega de segundas: SIEMPRE van con 50% de
  // descuento sobre el precio de catálogo (Busint), sin excepción. En vez de
  // que Contabilidad calcule y escriba el 50% de cada línea a mano (puede
  // haber cientos), este botón lo aplica de una vez a partir del precio ya
  // cargado en cada línea.
  function aplicar50PorcientoATodas() {
    setLineas((ls) => ls.map((l) => ({ ...l, dcto: String((Number(l.precio) || 0) / 2) })));
  }
  function lineasParaGuardar() {
    return lineas.map((l) => {
      const total = calcularTotalLinea(l);
      return { ...l, cantidad: Number(l.cantidad) || 0, precio: Number(l.precio) || 0, dcto: Number(l.dcto) || 0, total };
    });
  }
  async function guardarCambios() {
    setGuardando(true);
    try {
      const lineasGuardar = lineasParaGuardar();
      await fsSave(coleccionDespachos, despacho.id, {
        lineas: lineasGuardar,
        totalDespacho: lineasGuardar.reduce((s, l) => s + l.total, 0),
        revisadoPor: currentUser?.name || currentUser?.username || "",
        revisadoEn: new Date().toISOString(),
      });
      onGuardado && onGuardado();
    } finally {
      setGuardando(false);
    }
  }
  async function aprobar() {
    setGuardando(true);
    try {
      const lineasGuardar = lineasParaGuardar();
      await fsSave(coleccionDespachos, despacho.id, {
        lineas: lineasGuardar,
        totalDespacho: lineasGuardar.reduce((s, l) => s + l.total, 0),
        estado: "aprobado",
        aprobadoPor: currentUser?.name || currentUser?.username || "",
        aprobadoEn: new Date().toISOString(),
      });
      onGuardado && onGuardado();
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal title={`Revisar Despacho #${despacho.numero}`} onClose={onClose} width={980}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10, marginBottom: 16, fontSize: 12 }}>
        <div><div style={{ color: C.slate, fontWeight: 700 }}>N Control</div><div>{despacho.numControl || "—"}</div></div>
        <div><div style={{ color: C.slate, fontWeight: 700 }}>Fecha</div><div>{fmtFechaISO(despacho.fecha)}</div></div>
        <div><div style={{ color: C.slate, fontWeight: 700 }}>Montado por</div><div>{despacho.creadoPor || "—"}</div></div>
        <div><div style={{ color: C.slate, fontWeight: 700 }}>Total (con tus cambios)</div><div style={{ fontWeight: 800 }}>{fmtMoney(totalDespacho)}</div></div>
      </div>
      <div style={{ fontSize: 11, color: C.slate, marginBottom: 12 }}>
        Bodega montó la referencia, cantidades y códigos de barra. Revisa las cantidades (corrígelas si hace falta), pon el N° de Traslado, el precio y el descuento por unidad de cada línea.
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "end", marginBottom: 16, flexWrap: "wrap", background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 10, padding: 12 }}>
        <div style={{ flex: "0 0 220px" }}>
          <Field label="N° Traslado (todo el despacho)">
            <FInput value={numTrasladoGlobal} onChange={setNumTrasladoGlobal} placeholder="Ej. 3170" onEnter={aplicarTrasladoATodas} />
          </Field>
        </div>
        <Btn small variant="secondary" onClick={aplicarTrasladoATodas} disabled={!numTrasladoGlobal.trim()}>
          Aplicar a todas las líneas
        </Btn>
        {destino === "Dubo" && (
          <>
            <div style={{ width: 1, alignSelf: "stretch", background: C.border, margin: "0 4px" }} />
            <Btn small variant="amber" onClick={aplicar50PorcientoATodas}>
              🏷 Aplicar 50% descuento (segundas Dubo)
            </Btn>
            <div style={{ fontSize: 11, color: C.slate, maxWidth: 220 }}>Pone el descuento en la mitad del precio de cada línea — Dubo solo recibe segundas.</div>
          </>
        )}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${C.border}` }}>
              {["Ref", "Descripción", "Marca / Segmento", "Cantidad", "N° Traslado", "Precio", "Dcto (por unidad)", "Total"].map((h) => (
                <th key={h} style={{ padding: "8px 6px", fontSize: 10, fontWeight: 800, color: C.slate, textTransform: "uppercase", textAlign: h === "Total" ? "right" : "left" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lineas.map((l, i) => (
              <LineaRevisionRow key={l.id || i} linea={l} onChange={(nueva) => actualizarLinea(i, nueva)} />
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 20, display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <Btn variant="secondary" onClick={guardarCambios} disabled={guardando}>{guardando ? "Guardando..." : "💾 Guardar cambios"}</Btn>
        <Btn variant="success" onClick={aprobar} disabled={guardando}>{guardando ? "Guardando..." : "✓ Aprobar Despacho"}</Btn>
      </div>
    </Modal>
  );
}
// ─── POR APROBAR (Contabilidad revisa cantidades, pone precio/dcto y aprueba) ─
function PorAprobarView({ despachos, currentUser, puedeAprobar, coleccionDespachos, destino }) {
  const [abierto, setAbierto] = useState(null);
  const pendientes = despachos.filter((d) => d.estado === "montado").sort((a, b) => parseFloat(a.numero) - parseFloat(b.numero));
  return (
    <div>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 14 }}>
        Estos despachos ya fueron montados por Bodega (referencia, cantidades y códigos de barra). Ábrelos para revisar cantidades, poner N° de Traslado, precio y descuento, y aprobar.
      </div>
      <Tabla
        vacio="No hay despachos pendientes por aprobar."
        onRowClick={(f) => setAbierto(f)}
        columnas={[
          { key: "numero", label: "N° Despacho", align: "right" },
          { key: "numControl", label: "N Control" },
          { key: "fecha", label: "Fecha", render: (f) => fmtFechaISO(f.fecha) },
          { key: "lineas", label: "Líneas", align: "right", render: (f) => fmtNum((f.lineas || []).length) },
          { key: "totalDespacho", label: "Total", align: "right", render: (f) => fmtMoney(f.totalDespacho) },
          { key: "creadoPor", label: "Montado por" },
        ]}
        filas={pendientes}
      />
      {abierto && puedeAprobar && (
        <RevisarYAprobarModal despacho={abierto} currentUser={currentUser} coleccionDespachos={coleccionDespachos} destino={destino} onClose={() => setAbierto(null)} onGuardado={() => setAbierto(null)} />
      )}
    </div>
  );
}
// ─── HISTORIAL (aprobados + importados) ────────────────────────────────────
// Para Administración y Contabilidad sigue mostrando solo lo aprobado/
// histórico (lo "montado" y aún sin aprobar vive en Por Aprobar). Para un
// usuario de Bodega sin esos dos permisos, se le muestran TODOS sus propios
// despachos sin importar el estado — antes no tenían dónde verlos ni
// corregirlos mientras seguían pendientes de aprobación.
function HistorialView({ despachos, currentUser, isAdmin, esContabilidad, esBodegaSolo, pinEdicion, onEliminar, coleccionDespachos }) {
  const [abierto, setAbierto] = useState(null);
  const [filtro, setFiltro] = useState("");
  const base = esBodegaSolo
    ? despachos.filter((d) => d.creadoPor === (currentUser?.name || currentUser?.username))
    : despachos.filter((d) => d.estado === "aprobado" || d.estado === "historico");
  // Ordenado por fecha (el más nuevo primero) y no por "numero": en Dubo,
  // parte del histórico importado quedó con el N° de Traslado de Busint como
  // "numero" (3556, 3309...) y otra parte con una fecha como "numero" — al
  // mezclarse, ordenar por numero salía en un orden sin sentido. La fecha sí
  // es confiable en todos los despachos, de cualquier destino.
  // (2026-10-03, a pedido de Fredy) La referencia tambien se compara sin
  // guiones, para que "978002" y "97-8002" encuentren lo mismo.
  const filtroRefNorm = normalizarRefComparacion(filtro);
  const visibles = base
    .filter((d) =>
      !filtro.trim() ||
      String(d.numero).includes(filtro.trim()) ||
      (d.lineas || []).some((l) =>
        (l.referencia || "").toUpperCase().includes(filtro.trim().toUpperCase()) ||
        (filtroRefNorm && normalizarRefComparacion(l.referencia).includes(filtroRefNorm))
      )
    )
    .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "") || parseFloat(b.numero) - parseFloat(a.numero));
  const totalGeneral = visibles.reduce((s, d) => s + (d.totalDespacho || 0), 0);
  // "¿Cuándo fue la última vez que se despachó la referencia X?" — busca
  // coincidencia EXACTA de esa referencia (no solo "contiene", como el
  // filtro de la tabla de abajo) en TODOS los despachos aprobados/
  // históricos, sin importar quién los montó — es una pregunta sobre la
  // referencia, no sobre el usuario que está buscando. Se queda con la
  // fecha más reciente.
  const refBuscada = filtro.trim().toUpperCase();
  let ultimoUsoRef = null;
  if (refBuscada) {
    const coincidencias = [];
    despachos.filter((d) => d.estado === "aprobado" || d.estado === "historico").forEach((d) => {
      (d.lineas || []).forEach((l) => {
        if ((l.referencia || "").trim().toUpperCase() === refBuscada) {
          coincidencias.push({ fecha: d.fecha, numero: d.numero, cantidad: l.cantidad, creadoPor: d.creadoPor });
        }
      });
    });
    coincidencias.sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
    ultimoUsoRef = coincidencias[0] || null;
  }
  return (
    <div>
      <div style={{ display: "flex", gap: 10, marginBottom: 16, alignItems: "center" }}>
        <div style={{ flex: 1, maxWidth: 320 }}>
          <div style={{ position: "relative" }}>
            <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", fontSize: 14, pointerEvents: "none" }}>🔍</span>
            <div style={{ paddingLeft: 26 }}>
              <FInput value={filtro} onChange={setFiltro} placeholder="Buscar ref o N° despacho — se ordena de más reciente a más antiguo" />
            </div>
          </div>
        </div>
        <div style={{ fontSize: 12, color: C.slate }}>{visibles.length} despachos · {fmtMoney(totalGeneral)}</div>
        <Btn variant="secondary" onClick={() => exportarHistorialExcel(visibles)}>⬇ Exportar a Excel</Btn>
      </div>
      {refBuscada && (
        ultimoUsoRef ? (
          <div style={{ padding: "10px 14px", background: C.blueBg, borderRadius: 8, marginBottom: 16, fontSize: 13, color: C.blue, fontWeight: 700 }}>
            🕐 "{filtro.trim()}" se despachó por última vez el {fmtFechaISO(ultimoUsoRef.fecha)} — Despacho N° {ultimoUsoRef.numero} · Cantidad: {fmtNum(ultimoUsoRef.cantidad)} · Montado por: {ultimoUsoRef.creadoPor || "—"}
          </div>
        ) : (
          <div style={{ padding: "10px 14px", background: C.amberBg, borderRadius: 8, marginBottom: 16, fontSize: 13, color: C.amber, fontWeight: 700 }}>
            ⚠ "{filtro.trim()}" no tiene ningún despacho aprobado registrado con ese código exacto.
          </div>
        )
      )}
      <Tabla
        vacio={esBodegaSolo ? "Aún no has montado ningún despacho." : "Sin despachos en el historial."}
        onRowClick={(f) => setAbierto(f)}
        columnas={[
          { key: "numero", label: "N° Despacho", align: "right" },
          { key: "estado", label: "Estado", render: (f) => <EstadoBadge estado={f.estado} /> },
          { key: "fecha", label: "Fecha", render: (f) => fmtFechaISO(f.fecha) },
          { key: "lineas", label: "Líneas", align: "right", render: (f) => fmtNum((f.lineas || []).length) },
          { key: "totalDespacho", label: "Total", align: "right", render: (f) => fmtMoney(f.totalDespacho) },
        ]}
        filas={visibles}
      />
      {abierto && (
        <DetalleDespachoModal
          despacho={abierto}
          onClose={() => setAbierto(null)}
          onGuardado={() => setAbierto(null)}
          currentUser={currentUser}
          isAdmin={isAdmin}
          esContabilidad={esContabilidad}
          esBodegaSolo={esBodegaSolo}
          pinEdicion={pinEdicion}
          onEliminar={onEliminar}
          coleccionDespachos={coleccionDespachos}
        />
      )}
    </div>
  );
}
// ─── ABONOS (ledger simple) ─────────────────────────────────────────────────
function AbonosView({ abonos, currentUser, puedeEditar, coleccionAbonos }) {
  const [fecha, setFecha] = useState(today());
  const [monto, setMonto] = useState("");
  const [concepto, setConcepto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const ordenados = [...abonos].sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  const totalAbonado = abonos.reduce((s, a) => s + (Number(a.monto) || 0), 0);

  async function agregarAbono() {
    if (!fecha || !Number(monto)) return;
    setGuardando(true);
    try {
      const id = uid();
      await fsSave(coleccionAbonos, id, {
        id, fecha, monto: Number(monto), concepto: concepto.trim(),
        origen: "manual",
        creadoPor: currentUser?.name || currentUser?.username || "",
        creadoEn: new Date().toISOString(),
      });
      setFecha(today());
      setMonto("");
      setConcepto("");
    } finally {
      setGuardando(false);
    }
  }
  async function borrarAbono(a) {
    await fsDelete(coleccionAbonos, a.id);
  }

  return (
    <div>
      {puedeEditar ? (
        <div style={{ background: C.white, borderRadius: 12, border: `1px solid ${C.border}`, padding: 16, marginBottom: 20 }}>
          <div style={{ fontWeight: 800, fontSize: 12, color: C.slate, marginBottom: 10 }}>NUEVO ABONO</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 2fr auto", gap: 10, alignItems: "end" }}>
            <Field label="Fecha"><FInput type="date" value={fecha} onChange={setFecha} /></Field>
            <Field label="Monto"><FInput type="number" value={monto} onChange={setMonto} /></Field>
            <Field label="Concepto"><FInput value={concepto} onChange={setConcepto} placeholder="Quién paga / referencia" /></Field>
            <div style={{ marginBottom: 14 }}>
              <Btn onClick={agregarAbono} disabled={guardando || !fecha || !Number(monto)}>{guardando ? "Guardando..." : "+ Agregar"}</Btn>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 20 }}>Solo Administración o Contabilidad pueden agregar o borrar abonos — aquí puedes ver el registro.</div>
      )}
      <div style={{ marginBottom: 12, fontSize: 13, fontWeight: 700, color: C.ink }}>Total abonado: {fmtMoney(totalAbonado)}</div>
      <Tabla
        vacio="Sin abonos registrados."
        columnas={[
          { key: "fecha", label: "Fecha", render: (f) => fmtFechaISO(f.fecha) },
          { key: "monto", label: "Monto", align: "right", render: (f) => fmtMoney(f.monto) },
          { key: "concepto", label: "Concepto" },
          { key: "origen", label: "Origen", render: (f) => (f.origen === "importado" ? `Importado (${f.fuenteHoja || ""})` : "Manual") },
          {
            key: "acciones", label: "", align: "right",
            render: (f) => (puedeEditar && f.origen === "manual" ? <span onClick={() => borrarAbono(f)} style={{ cursor: "pointer", color: C.red, fontWeight: 700, fontSize: 11 }}>Borrar</span> : null),
          },
        ]}
        filas={ordenados}
      />
    </div>
  );
}
// ─── SALDO YULIANA (cuenta aparte, no se mezcla con Abonos de despachos) ───
// A diferencia de "Abonos" (pagos contra el total de despachos, alimenta el
// Saldo del Dashboard de Bodega), esto es una cuenta corriente propia:
// depósitos que aumentan el saldo, y anticipos/traslados/pagos que lo
// reducen — como en la hoja de Excel (TOTAL DEPOSITOS YULIANA, ANTICIPO
// TRASLADO A VENE..., PAGO UNIFORMES, SALDO YULIANA). Se guarda en su propia
// colección para no distorsionar el cálculo de Abonos/Saldo de despachos.
function SaldoYulianaView({ entradas, currentUser, puedeEditar, coleccionSaldoYuliana }) {
  const [fecha, setFecha] = useState(today());
  const [tipo, setTipo] = useState("deposito");
  const [monto, setMonto] = useState("");
  const [concepto, setConcepto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const ordenados = [...entradas].sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  const totalDepositos = entradas.filter((e) => e.tipo === "deposito").reduce((s, e) => s + (Number(e.monto) || 0), 0);
  const totalSalidas = entradas.filter((e) => e.tipo === "salida").reduce((s, e) => s + (Number(e.monto) || 0), 0);
  const saldo = totalDepositos - totalSalidas;

  async function agregarEntrada() {
    if (!fecha || !Number(monto)) return;
    setGuardando(true);
    try {
      const id = uid();
      await fsSave(coleccionSaldoYuliana, id, {
        id, fecha, tipo, monto: Math.abs(Number(monto)), concepto: concepto.trim(),
        creadoPor: currentUser?.name || currentUser?.username || "",
        creadoEn: new Date().toISOString(),
      });
      setFecha(today());
      setMonto("");
      setConcepto("");
    } finally {
      setGuardando(false);
    }
  }
  async function borrarEntrada(e) {
    await fsDelete(coleccionSaldoYuliana, e.id);
  }

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: 20 }}>
        <KPI icon="💵" label="Total Depósitos" value={fmtMoney(totalDepositos)} color={C.green} bg={C.greenBg} />
        <KPI icon="📤" label="Anticipos / Salidas" value={fmtMoney(totalSalidas)} color={C.red} bg={C.redBg} />
        <KPI icon="⚖️" label="Saldo Yuliana" value={fmtMoney(saldo)} color={C.violet} bg={C.violetBg} />
      </div>
      {puedeEditar ? (
        <div style={{ background: C.white, borderRadius: 12, border: `1px solid ${C.border}`, padding: 16, marginBottom: 20 }}>
          <div style={{ fontWeight: 800, fontSize: 12, color: C.slate, marginBottom: 10 }}>NUEVO MOVIMIENTO</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr 1fr 2fr auto", gap: 10, alignItems: "end" }}>
            <Field label="Fecha"><FInput type="date" value={fecha} onChange={setFecha} /></Field>
            <Field label="Tipo">
              <select
                value={tipo}
                onChange={(e) => setTipo(e.target.value)}
                style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 13, color: C.ink, fontFamily: "inherit", outline: "none" }}
              >
                <option value="deposito">Depósito (suma)</option>
                <option value="salida">Anticipo / Traslado / Pago (resta)</option>
              </select>
            </Field>
            <Field label="Monto"><FInput type="number" value={monto} onChange={setMonto} /></Field>
            <Field label="Concepto"><FInput value={concepto} onChange={setConcepto} placeholder="Ej: Anticipo traslado a Vene 05/12/2025" /></Field>
            <div style={{ marginBottom: 14 }}>
              <Btn onClick={agregarEntrada} disabled={guardando || !fecha || !Number(monto)}>{guardando ? "Guardando..." : "+ Agregar"}</Btn>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 20 }}>Solo Administración o Contabilidad pueden agregar o borrar movimientos — aquí puedes ver el registro.</div>
      )}
      <Tabla
        vacio="Sin movimientos registrados."
        columnas={[
          { key: "fecha", label: "Fecha", render: (f) => fmtFechaISO(f.fecha) },
          { key: "tipo", label: "Tipo", render: (f) => (f.tipo === "deposito" ? <span style={{ color: C.green, fontWeight: 700 }}>Depósito</span> : <span style={{ color: C.red, fontWeight: 700 }}>Salida</span>) },
          { key: "concepto", label: "Concepto" },
          { key: "monto", label: "Monto", align: "right", render: (f) => <span style={{ color: f.tipo === "deposito" ? C.green : C.red, fontWeight: 700 }}>{f.tipo === "deposito" ? "+" : "−"}{fmtMoney(f.monto)}</span> },
          {
            key: "acciones", label: "", align: "right",
            render: (f) => (puedeEditar ? <span onClick={() => borrarEntrada(f)} style={{ cursor: "pointer", color: C.red, fontWeight: 700, fontSize: 11 }}>Borrar</span> : null),
          },
        ]}
        filas={ordenados}
      />
    </div>
  );
}
// ─── IMPORTADOR DEL HISTÓRICO (DESPACHOS KAMILA VENEZUELA.xlsx) ────────────
// Lógica validada a mano contra el archivo real: 546 hojas "DESPACHO N" con
// formato distinto según la época (2022-2026), pero casi todas tienen una
// tabla con encabezado REF/REFERENCIA + una fila de subtotal al final (sin
// referencia, con la suma de cantidad/total) que NO es una línea real — hay
// que descartarla o el total queda duplicado. Contra la hoja "TOTAL
// DESPACHOS VENEZUELA" (el resumen oficial, columna DESPACHADO confiable),
// esta lógica cuadra 542 de 546 despachos exactos; los que no cuadran quedan
// marcados en "avisos" para revisar a mano en vez de fallar en silencio.
function normCell(v) {
  if (v === null || v === undefined) return "";
  return String(v).trim().toUpperCase();
}
function numCell(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v;
  const n = parseFloat(String(v).replace(/,/g, "").replace(/\$/g, "").trim());
  return isNaN(n) ? null : n;
}
const HEADER_MAP_DESPACHO = {
  REF: "referencia", REFERENCIA: "referencia",
  CANTIDAD: "cantidad", "CANTIDAD CORTADO": "cantidadCortado",
  PRECIO: "precio", TOTAL: "total", "TOTAL DCTTO": "totalConDcto",
  DCTO: "descuento", DESCRIPCION: "descripcion", MARCA: "marca", SEGMENTO: "segmento",
  "N° DE BULTO": "bulto", "N° DE BULTO COMO VIENE MARCADOS": "bulto", "N BULTO": "bulto",
  "N° DE CORTE": "numCorte", "N CORTE": "numCorte",
  "N° TRASLADO": "numTraslado", "N TRASLADO": "numTraslado", CURVA: "curva",
  "N CONTROL": "numControl", "A QUIEN SE LE COBRO": "cobradoA", FECHA: "fecha",
};
const STOP_KEYWORDS_DESPACHO = new Set(["ABONO", "SALDO", "TOTAL UND", "TOTAL BTS"]);
const HOJAS_NO_DESPACHO = new Set([
  "BASE DATOS LISTAS DESP", "ABONO PANELES", "DEPOSITOS CUENTA YULIANA  M-J", "DUBO",
  "DEPOSITOS JULIO", "DEPOSITOS AGOSTO", "DEPOSITO SEP", "DEPOSITO OCT", "DEPOSITO NOV",
  "DICIEMBRE", "ENERO", "TOTAL DESPACHOS VENEZUELA", "DEMO (2)", "DEMO (4)",
]);
const HOJAS_ABONOS = [
  "ABONO PANELES", "DEPOSITOS CUENTA YULIANA  M-J", "DUBO",
  "DEPOSITOS JULIO", "DEPOSITOS AGOSTO", "DEPOSITO SEP", "DEPOSITO OCT", "DEPOSITO NOV",
  "DICIEMBRE", "ENERO",
];

function parseHojaDespacho(rows) {
  let fecha = null;
  let numControlHeader = null;
  for (let r = 0; r < Math.min(8, rows.length); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const label = normCell(row[c]);
      if (label.startsWith("FECHA") && row[c + 1] instanceof Date) fecha = row[c + 1];
      if (label === "N CONTROL" && row[c + 1] !== null && row[c + 1] !== undefined && row[c + 1] !== "") {
        numControlHeader = row[c + 1];
      }
    }
  }
  const headerStarts = [];
  rows.forEach((row, r) => {
    (row || []).forEach((v, c) => {
      const nv = normCell(v);
      if (nv === "REF" || nv === "REFERENCIA") headerStarts.push([r, c]);
    });
  });
  // Campos que de verdad distinguen una línea de producto real (cantidad,
  // precio o total) — algunas hojas (formato "FECHA/VALOR/CONCEPTO" de pagos,
  // ver DESPACHO 100) tienen un bloque de abonos justo debajo de la tabla,
  // sin fila en blanco ni palabra "ABONO" de por medio, y como la columna REF
  // queda alineada con la columna de fecha de esos pagos, sin este chequeo
  // esas filas se colaban como líneas falsas del despacho.
  const CAMPOS_NUMERICOS = new Set(["cantidad", "precio", "total", "totalConDcto"]);
  function filaEsLineaValida(row, colIdxs, colmap) {
    const numericos = colIdxs.filter((c) => CAMPOS_NUMERICOS.has(colmap[c]));
    if (numericos.length) return numericos.some((c) => numCell(row[c]) !== null);
    return colIdxs.some((c) => row[c] !== null && row[c] !== undefined && row[c] !== "");
  }
  const crudas = [];
  let finTabla = 0;
  headerStarts.forEach(([hr, hc]) => {
    const headerRow = rows[hr] || [];
    const nextSameRow = headerStarts.filter(([r, c]) => r === hr && c > hc).map(([, c]) => c);
    // OJO: antes este límite era "hc + 14", que alcanza para las 12
    // columnas fijas (REF..TOTAL) pero se queda corto en cuanto una
    // referencia tiene la curva completa de tallas (S-4-U-S/M, M-6-M/L-L/XL,
    // L-8, XL/10, 1XL-12, 2XL-14, 3XL-16 = 7 columnas más) — con 14 el corte
    // caía justo después de las primeras 2 columnas de talla, y las columnas
    // de la derecha (L-8 en adelante) se perdían en el importador aunque SÍ
    // tuvieran código de barra en el Excel original. Con 40 alcanza de sobra
    // para cualquier curva realista, sin afectar el corte real que sigue
    // dando "headerRow.length" o el próximo bloque REF en la misma fila.
    const windowEnd = nextSameRow.length ? Math.min(...nextSameRow) : Math.min(hc + 40, headerRow.length);
    const colmap = {};
    for (let c = hc; c < windowEnd; c++) {
      const nv = normCell(headerRow[c]);
      if (HEADER_MAP_DESPACHO[nv]) colmap[c] = HEADER_MAP_DESPACHO[nv];
    }
    colmap[hc] = "referencia";
    const colIdxs = Object.keys(colmap).map(Number);
    // Algunas hojas viejas (ej. DESPACHO 2, DESPACHO 320) tienen, en la MISMA
    // fila, una segunda columna suelta "REFERENCIA"/"CANTIDAD"/"N° DE BULTO"
    // a la izquierda de la tabla real — un listado de empaque por bulto que
    // repite las mismas cantidades con el código truncado (ej. "326" en vez
    // de "98-326"). Sin este filtro, ese bloque se cuela como líneas
    // duplicadas/erróneas del despacho. Una tabla real siempre trae al menos
    // una de estas columnas; un bloque que solo tiene referencia+cantidad+
    // bulto (sin ninguna) se descarta entero.
    const COLUMNAS_TABLA_REAL = new Set(["descripcion", "precio", "total", "totalConDcto", "marca", "curva", "numControl"]);
    if (!colIdxs.some((c) => COLUMNAS_TABLA_REAL.has(colmap[c]))) return;
    // Columnas de código de barra por talla: quedan siempre a la derecha de
    // TOTAL, con el nombre de la talla como encabezado (ej. "S - 4 - U -
    // S/M") — no están en HEADER_MAP_DESPACHO porque el texto cambia según
    // qué tallas tenga cada referencia, así que se toma cualquier columna con
    // encabezado no reconocido que quede después de la columna TOTAL.
    const totalColIdx = Math.max(-1, ...colIdxs.filter((c) => colmap[c] === "total"));
    const colBarras = [];
    if (totalColIdx >= 0) {
      for (let c = totalColIdx + 1; c < windowEnd; c++) {
        const label = String(headerRow[c] ?? "").trim();
        if (label) colBarras.push([c, label]);
      }
    }
    let blanks = 0;
    let r = hr + 1;
    // finTabla marca desde dónde parseAbonosDentroDeDespacho empieza a buscar
    // abonos. Antes se usaba la posición final de este while (r), pero esa
    // posición incluye hasta 2 filas "no válidas" que el while consume antes
    // de parar — y si la primera fila de abonos quedaba pegada justo ahí
    // (sin 2 filas en blanco de por medio, ej. DESPACHO 12/130), se perdía
    // por completo. Ahora se rastrea la última fila que de verdad tiene
    // referencia (ultimaValidaEstricta) y finTabla arranca justo después de
    // esa, así los abonos pegados quedan dentro del rango de búsqueda.
    let ultimaValidaEstricta = hr;
    while (r < rows.length && blanks < 2) {
      const row = rows[r] || [];
      if (row.some((v) => STOP_KEYWORDS_DESPACHO.has(normCell(v)))) break;
      if (!filaEsLineaValida(row, colIdxs, colmap)) { blanks++; r++; continue; }
      blanks = 0;
      // Una línea de producto real siempre trae algo en la columna REF. Los
      // bloques de abonos pegados justo debajo de la tabla (ej. DESPACHO
      // 22/86/100) a veces "pasan" el chequeo numérico de arriba porque su
      // monto cae en la misma columna que CANTIDAD/PRECIO/TOTAL, pero nunca
      // traen referencia — por eso no cuentan para ultimaValidaEstricta.
      const refFila = row[hc];
      if (refFila !== null && refFila !== undefined && String(refFila).trim() !== "") {
        ultimaValidaEstricta = r;
      }
      const item = {};
      colIdxs.forEach((c) => { item[colmap[c]] = row[c] ?? null; });
      if (colBarras.length) {
        item.barrasCrudas = colBarras
          .map(([c, talla]) => ({ talla, valor: row[c] != null ? String(row[c]).trim() : "" }))
          .filter((b) => b.valor);
      }
      crudas.push(item);
      r++;
    }
    finTabla = Math.max(finTabla, ultimaValidaEstricta + 1);
  });
  // Descarta dos tipos de fila que NO son una línea real:
  // (a) el subtotal/footer de la tabla — sin referencia, con un total que
  //     coincide con la suma acumulada de las líneas anteriores;
  // (b) una fila "resumen" suelta que a veces queda debajo del footer — sin
  //     referencia y sin total explícito (solo cantidad/precio residual de
  //     alguna celda vecina) — si se dejara, el total de respaldo
  //     cantidad×precio la contaría como una línea de más e infla el total
  //     (visto en DESPACHO 25/26: fila suelta con cantidad total y el último
  //     precio de la tabla, sin referencia ni total).
  // (c) filas de relleno con ceros que quedan debajo de la tabla real en las
  //     hojas más nuevas (ej. DESPACHO 458, 505-542): sin referencia y con
  //     cantidad/precio/total en 0 (no vacíos — por eso el chequeo de "tot
  //     === null" de arriba no las agarra) — sobrantes de la plantilla de
  //     Excel, no una línea real.
  const lineas = [];
  let running = 0;
  crudas.forEach((it) => {
    const ref = normCell(it.referencia);
    const tot = numCell(it.total);
    if (!ref && tot !== null && running > 0 && Math.abs(tot - running) < Math.max(1000, running * 0.01)) return;
    if (!ref && tot === null) return;
    if (!ref && tot === 0) return;
    lineas.push(it);
    running += tot || 0;
  });
  return { fecha, numControlHeader, lineas, finTabla };
}
// Abonos que aparecen DENTRO de cada hoja DESPACHO N (no en las 10 hojas de
// depósitos aparte — esas por ahora se dejan sin importar). Busca, desde
// donde terminó la tabla de líneas hasta el final de la hoja: (a) una fecha
// real seguida de un valor y, si la hay, una tercera celda de texto como
// concepto (formato "FECHA | VALOR | CONCEPTO", visto en varias hojas); o
// (b) la etiqueta "ABONO" seguida de un valor, sin fecha (formato de las
// hojas más antiguas).
// Detecta fechas que quedaron guardadas como TEXTO en vez de fecha real de
// Excel — normalmente por un typo al digitar (ej. "18/062021" en vez de
// "18/06/2021", visto en DESPACHO 22, fila con $30.000.000 que antes se
// perdia por completo porque `v instanceof Date` daba falso). Cubre el
// formato normal DD/MM/AAAA guardado como texto (por si se repite en otra
// hoja) y el formato roto DD/MESAAAA sin la segunda barra.
const RE_FECHA_TEXTO = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/;
const RE_FECHA_TEXTO_ROTA = /^\d{1,2}\/\d{5,6}$/;
function pareceFechaTexto(v) {
  if (typeof v !== "string") return false;
  const s = v.trim();
  return RE_FECHA_TEXTO.test(s) || RE_FECHA_TEXTO_ROTA.test(s);
}
function completarAnio(yRaw) {
  if (yRaw.length === 4) return yRaw;
  if (yRaw.length === 3) return "2" + yRaw;
  if (yRaw.length === 2) return "20" + yRaw;
  return yRaw;
}
// Convierte un texto tipo fecha (normal o roto, ver pareceFechaTexto) a un
// objeto Date real. IMPORTANTE: el resto del importador siempre espera un
// Date de verdad (hace `new Date(fecha).toISOString()` mas abajo) - dejar la
// fecha como texto plano hacia que esa conversion lanzara "Invalid time
// value" sin capturar en ningun lado, cortando el analisis completo en
// silencio (sin mostrar error ni resultado). Por eso se parsea aqui mismo,
// nunca se deja un string suelto en el campo fecha.
function parsearFechaTexto(v) {
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const [, d, mo, yRaw] = m;
    const y = completarAnio(yRaw);
    const date = new Date(Number(y), Number(mo) - 1, Number(d));
    return isNaN(date.getTime()) ? null : date;
  }
  m = s.match(/^(\d{1,2})\/(\d{5,6})$/);
  if (m) {
    const [, d, resto] = m;
    const mo = resto.slice(0, 2);
    const yRaw = resto.slice(2);
    const y = completarAnio(yRaw);
    const date = new Date(Number(y), Number(mo) - 1, Number(d));
    return isNaN(date.getTime()) ? null : date;
  }
  return null;
}
function parseAbonosDentroDeDespacho(rows, desdeFila) {
  const abonos = [];
  for (let r = desdeFila; r < rows.length; r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const v = row[c];
      const fechaDate = v instanceof Date ? v : (pareceFechaTexto(v) ? parsearFechaTexto(v) : null);
      if (fechaDate) {
        const valor = numCell(row[c + 1]);
        if (valor !== null && valor !== 0) {
          const concepto = row[c + 2] != null && row[c + 2] !== "" ? String(row[c + 2]).trim() : "";
          abonos.push({ fecha: fechaDate, monto: valor, concepto, fila: r, col: c });
        }
      } else if (normCell(v) === "ABONO") {
        const valor = numCell(row[c + 1]);
        if (valor !== null && valor !== 0) {
          abonos.push({ fecha: null, monto: valor, concepto: "ABONO", fila: r, col: c });
        }
      }
    }
  }
  return abonos;
}
function calcularTotalDespachoParseado(lineas) {
  let tot = 0, found = false;
  lineas.forEach((it) => {
    let v = numCell(it.total);
    if (v === null) v = numCell(it.totalConDcto);
    if (v === null) {
      const cant = numCell(it.cantidad), precio = numCell(it.precio);
      if (cant !== null && precio !== null) v = cant * precio;
    }
    if (v !== null) { tot += v; found = true; }
  });
  return found ? tot : null;
}
// Ledger general de abonos: busca en cada fila TODAS las celdas con fecha, y
// para cada una toma el primer número no nulo que aparezca después (antes de
// la siguiente fecha en la misma fila) — cubre los distintos formatos de las
// 10 hojas de depósitos (columnas en posiciones distintas por mes/año).
function parseAbonosGenerico(rows, sheetName) {
  const abonos = [];
  rows.forEach((row, rIdx) => {
    if (!row) return;
    const fechaIdxs = [];
    row.forEach((v, c) => { if (v instanceof Date) fechaIdxs.push(c); });
    fechaIdxs.forEach((fc, fi) => {
      const limite = fi + 1 < fechaIdxs.length ? fechaIdxs[fi + 1] : row.length;
      for (let c = fc + 1; c < limite; c++) {
        const n = numCell(row[c]);
        if (n !== null && n !== 0) {
          abonos.push({ fecha: row[fc], monto: n, fuenteHoja: sheetName, fila: rIdx, col: fc });
          break;
        }
      }
    });
  });
  return abonos;
}
async function parseDespachosVenezuelaExcel(file) {
  const XLSX = await import("xlsx");
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });

  const resumen = {};
  // Fila "TOTALES" de esta misma hoja (columna ABONO junto a DESPACHADO) —
  // es el total oficial de abonos que ya usa el negocio para su propio
  // control. Esa plata es la MISMA que las 10 hojas sueltas de depósitos
  // (confirmado con el usuario) — no se importa como abono aparte (se
  // duplicaría), solo se guarda acá para comparar en pantalla contra lo que
  // sí se logra importar de esas 10 hojas + lo de dentro de cada DESPACHO N.
  let totalAbonoOficial = null;
  if (wb.SheetNames.includes("TOTAL DESPACHOS VENEZUELA")) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets["TOTAL DESPACHOS VENEZUELA"], { header: 1, raw: true, defval: null });
    rows.forEach((row) => {
      if (!row) return;
      if (normCell(row[4]).includes("DESPACHO") && row[5] !== null && row[5] !== undefined) {
        // Se guarda como texto (no Number) porque algunos despachos tienen
        // identificador compuesto tipo "256-1" (una hoja aparte, distinta de
        // "DESPACHO 256", con su propia fila REVISADO en esta hoja maestra) -
        // Number("256-1") da NaN y esa fila se perdia entera.
        const numKey = String(row[5]).trim();
        const desp = row[7];
        if (numKey && desp !== null && desp !== undefined) resumen[numKey] = Number(desp);
      }
      if (normCell(row[5]) === "TOTALES" && row[6] !== null && row[6] !== undefined) {
        totalAbonoOficial = Number(row[6]);
      }
    });
  }

  const despachos = [];
  const abonos = [];
  const avisos = [];
  wb.SheetNames.forEach((name) => {
    if (HOJAS_NO_DESPACHO.has(name)) return;
    // Captura tambien un sufijo tipo "-1" (ej. "DESPACHO 256-1"): antes solo
    // se tomaba el primer numero ("256"), asi que esa hoja pisaba a
    // "DESPACHO 256" en la base de datos (mismo id "hist-256") y se perdia un
    // despacho completo con su plata. numero queda como texto ("256" o
    // "256-1"), no como entero.
    const m = name.match(/(\d+(?:-\d+)?)/);
    if (!m) return;
    const numero = m[1];
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
    const { fecha, numControlHeader, lineas, finTabla } = parseHojaDespacho(rows);
    parseAbonosDentroDeDespacho(rows, finTabla).forEach((a) => {
      abonos.push({
        id: `hist-abono-despacho-${numero}-${a.fila}-${a.col}`,
        fecha: a.fecha ? new Date(a.fecha).toISOString().slice(0, 10) : null,
        monto: a.monto,
        concepto: a.concepto,
        origen: "importado",
        fuenteHoja: name,
        despachoRelacionado: numero,
        creadoEn: new Date().toISOString(),
      });
    });
    const totalCalc = calcularTotalDespachoParseado(lineas);
    const totalOficial = resumen[numero] ?? null;
    if (!lineas.length) {
      avisos.push(`${name}: sin líneas detectadas${totalOficial ? ` (oficial ${fmtMoney(totalOficial)})` : ""} — revisar a mano.`);
    } else if (totalOficial !== null && totalCalc !== null && Math.abs(totalCalc - totalOficial) > Math.max(1000, totalOficial * 0.01)) {
      avisos.push(`${name}: calculado ${fmtMoney(totalCalc)} ≠ oficial ${fmtMoney(totalOficial)} — revisar a mano.`);
    }
    const numControlLinea = lineas.find((l) => l.numControl)?.numControl;
    const numControlFinal = numControlHeader ?? numControlLinea;
    despachos.push({
      id: `hist-${numero}`,
      numero,
      numControl: numControlFinal ? String(numControlFinal).trim() : "",
      fecha: fecha ? new Date(fecha).toISOString().slice(0, 10) : null,
      estado: "historico",
      lineas: lineas.map((l) => ({
        referencia: (l.referencia ?? "").toString().trim(),
        cantidad: numCell(l.cantidad) || 0,
        numTraslado: (l.numTraslado ?? "").toString().trim(),
        numCorte: (l.numCorte ?? "").toString().trim(),
        numBulto: (l.bulto ?? "").toString().trim(),
        descripcion: (l.descripcion ?? "").toString().trim(),
        marca: (l.marca ?? "").toString().trim(),
        segmento: (l.segmento ?? "").toString().trim(),
        precio: numCell(l.precio) || 0,
        dcto: numCell(l.descuento) || 0,
        total: numCell(l.total) ?? numCell(l.totalConDcto) ?? 0,
        // Códigos de barra por talla que ya venían escritos en la hoja
        // original (columnas después de TOTAL) — se guardan en el mismo
        // formato que usa el buscador de Busint (cbarraI) para que el
        // "Exportar a Excel" del despacho los muestre igual.
        barras: (l.barrasCrudas || []).map((b) => ({ talla: b.talla, pinta: "", color: "", cbarraI: b.valor, cbarraE: "", cbarraM: "" })),
      })),
      totalDespacho: totalCalc ?? totalOficial ?? 0,
      totalOficial,
      origen: "importado",
      creadoEn: new Date().toISOString(),
    });
  });

  // Las 10 hojas de depósitos aparte (ABONO PANELES, DEPOSITOS JULIO, DUBO,
  // etc.) — antes se dejaban sin importar, por eso el total de Abonos
  // quedaba muy por debajo del total de Despachos. Se agregan acá con
  // parseAbonosGenerico (fecha + primer monto no nulo después de cada
  // fecha, dentro de la misma fila) — funciona igual en las hojas de solo
  // FECHA/VALOR que en las de columnas ANTICIPO/ABONO/SALDO o con varios
  // bloques de fecha lado a lado en la misma fila (nunca toma la columna de
  // SALDO acumulado porque siempre se detiene en el primer monto).
  const slug = (s) => String(s).trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  HOJAS_ABONOS.forEach((name) => {
    if (!wb.SheetNames.includes(name)) return;
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
    parseAbonosGenerico(rows, name).forEach((a) => {
      abonos.push({
        id: `hist-abono-suelto-${slug(name)}-${a.fila}-${a.col}`,
        fecha: a.fecha ? new Date(a.fecha).toISOString().slice(0, 10) : null,
        monto: a.monto,
        concepto: name,
        origen: "importado",
        fuenteHoja: name,
        despachoRelacionado: null,
        creadoEn: new Date().toISOString(),
      });
    });
  });

  return { despachos, abonos, avisos, totalAbonoOficial };
}
async function importarADespachosFirestore(despachos, abonos, currentUser, coleccionDespachos, coleccionAbonos) {
  const CHUNK = 400;
  for (let i = 0; i < despachos.length; i += CHUNK) {
    const batch = writeBatch(db);
    despachos.slice(i, i + CHUNK).forEach((d) => {
      batch.set(doc(db, coleccionDespachos, d.id), { ...d, importadoPor: currentUser?.name || currentUser?.username || "" }, { merge: true });
    });
    await batch.commit();
  }
  for (let i = 0; i < abonos.length; i += CHUNK) {
    const batch = writeBatch(db);
    abonos.slice(i, i + CHUNK).forEach((a) => {
      batch.set(doc(db, coleccionAbonos, a.id), { ...a, importadoPor: currentUser?.name || currentUser?.username || "" }, { merge: true });
    });
    await batch.commit();
  }
}
async function borrarHistoricoImportado(despachosExistentes, abonosExistentes, coleccionDespachos, coleccionAbonos) {
  const CHUNK = 400;
  const idsDespachos = despachosExistentes.filter((d) => d.estado === "historico").map((d) => d.id);
  const idsAbonos = abonosExistentes.filter((a) => a.origen === "importado").map((a) => a.id);
  for (let i = 0; i < idsDespachos.length; i += CHUNK) {
    const batch = writeBatch(db);
    idsDespachos.slice(i, i + CHUNK).forEach((id) => batch.delete(doc(db, coleccionDespachos, id)));
    await batch.commit();
  }
  for (let i = 0; i < idsAbonos.length; i += CHUNK) {
    const batch = writeBatch(db);
    idsAbonos.slice(i, i + CHUNK).forEach((id) => batch.delete(doc(db, coleccionAbonos, id)));
    await batch.commit();
  }
  return { despachosBorrados: idsDespachos.length, abonosBorrados: idsAbonos.length };
}
// ─── IMPORTADOR HISTÓRICO DUBO (archivo "DESPACHOS  DUBO.xlsx") ────────────
// A diferencia de Venezuela (una hoja "DESPACHO N" por número consecutivo,
// formato casi uniforme), acá cada hoja es una fecha de entrega distinta y
// ya viene identificada por su propio nombre (ej. "13-08-2025") — un
// despacho por hoja, sin numeración propia. El formato de columnas cambia
// bastante entre 2023 y 2026 (con o sin SUBTOTAL/IVA, con o sin columna
// REMISION por línea, con o sin TRASLADO único en el encabezado, y hasta una
// hoja de 2023 sin fila de encabezado en absoluto) así que las columnas se
// detectan por su texto en vez de por posición fija. La fecha se toma
// siempre del NOMBRE de la hoja (no del encabezado interno "FECHA:") porque
// varias hojas traen ese campo con el año mal digitado (ej. la hoja
// "26-01-2024" dice adentro "FECHA: 2023-01-26"). Validado a mano: cuadra
// exacto contra la hoja "CONSOLI-PAGADO" en 34 de las 35 hojas de despacho;
// la única que no cuadra (08-07-2023, calculado el doble de lo oficial)
// queda marcada en avisos para revisar en el Excel original.
const HOJAS_NO_DESPACHO_DUBO = new Set(["CONSOLI-PAGADO", "observacione de entrega "]);
function slugHojaDubo(nombre) {
  return String(nombre).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-+|-+$)/g, "");
}
function fechaDesdeNombreHojaDubo(nombre) {
  const m = String(nombre).trim().match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (!m) return null;
  const [, d, mo, y] = m;
  return `${y}-${mo}-${d}`;
}
function clasificarColumnaDubo(headerCell) {
  const nv = normCell(headerCell);
  if (!nv) return null;
  if (nv === "REF" || nv.startsWith("REFERENCIA")) return "referencia";
  if (nv === "CANT" || nv.startsWith("CANTIDAD")) return "cantidad";
  if (nv === "SUBTOTAL") return "subtotal";
  if (nv === "IVA") return "iva";
  if (nv === "REMISION") return "remisionLinea";
  if (nv === "0.5" || nv === "50%") return "precioMitad";
  if (nv.startsWith("PRECIO") || nv === "VALOR UNITARIO") return "precioFull";
  if (nv.startsWith("TOTAL") || nv === "VALOR TOTAL") return "total";
  return null;
}
// Única hoja del archivo (2023-11-20) sin fila de encabezado de texto — los
// datos empiezan directo después del bloque REMITE/DESTINO/FECHA con
// columnas fijas por posición (Ubicación, Referencia, Descripción, Cantidad,
// Precio full, Mitad, Total). Se detecta buscando la primera fila con esa
// forma (2 columnas de texto + 4 columnas numéricas seguidas).
function detectarTablaPosicionalDubo(rows) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    if (row.length < 7) continue;
    if (
      row[0] && typeof row[0] === "string" &&
      row[1] !== null && row[1] !== undefined && row[1] !== "" &&
      numCell(row[3]) !== null && numCell(row[4]) !== null &&
      numCell(row[5]) !== null && numCell(row[6]) !== null
    ) {
      return r;
    }
  }
  return null;
}
function parseHojaDespachoDubo(rows) {
  let numTrasladoHeader = null;
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      if (normCell(row[c]) === "TRASLADO") {
        const v = row[c + 1];
        if (v !== null && v !== undefined && String(v).trim() !== "") numTrasladoHeader = String(v).trim();
      }
    }
  }
  let hr = -1, hc = -1, colmap = {};
  outer: for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const nv = normCell(row[c]);
      if (nv === "REF" || nv.startsWith("REFERENCIA")) { hr = r; hc = c; break outer; }
    }
  }
  if (hr === -1) {
    const rInicio = detectarTablaPosicionalDubo(rows);
    if (rInicio === null) return null;
    hr = rInicio - 1;
    hc = 1;
    colmap = { 1: "referencia", 3: "cantidad", 4: "precioFull", 5: "precioMitad", 6: "total" };
  } else {
    const headerRow = rows[hr] || [];
    headerRow.forEach((v, c) => {
      const tipo = clasificarColumnaDubo(v);
      if (tipo) colmap[c] = tipo;
    });
  }
  const colIdxs = Object.keys(colmap).map(Number);
  const totalCol = colIdxs.find((c) => colmap[c] === "total");

  const crudas = [];
  const avisosLinea = [];
  let blanks = 0;
  let r = hr + 1;
  let stopRow = null;
  while (r < rows.length) {
    const row = rows[r] || [];
    const refNorm = normCell(row[hc]);
    if (refNorm.startsWith("TOTAL")) { stopRow = r; break; }
    if (!refNorm) {
      const algunNumero = colIdxs.some((c) => numCell(row[c]) !== null);
      if (!algunNumero) {
        blanks++;
        if (blanks >= 3) { stopRow = r - blanks + 1; break; }
        r++; continue;
      }
      stopRow = r;
      break;
    }
    blanks = 0;
    const item = { referencia: row[hc] };
    colIdxs.forEach((c) => { item[colmap[c]] = row[c] ?? null; });
    // Nota suelta en alguna columna sin mapear (ej. "FALDAS DE DEVOLUCION",
    // vista en la hoja 14-06-2023) — se avisa pero la línea igual se
    // importa, porque su total ya está incluido en el cierre de la hoja.
    row.forEach((v, c) => {
      if (c === hc || colmap[c]) return;
      if (v !== null && v !== undefined && String(v).trim() !== "" && numCell(v) === null) {
        avisosLinea.push(`fila "${String(row[hc]).trim()}": nota "${String(v).trim()}"`);
      }
    });
    crudas.push(item);
    r++;
  }
  if (stopRow === null) stopRow = rows.length;

  // Total de cierre: se busca solo en la fila donde se cortó y, si ahí no
  // trae valor, en la siguiente (algunas hojas traen 2 filas de cierre:
  // primero una con la cantidad total sin plata, luego la real "TOTAL...
  // $"). Una ventana más ancha se metía en secciones sueltas más abajo (ej.
  // "UNIDADES DEVUELTAS" en la hoja 30-12-2025) y agarraba un número que no
  // era el cierre real.
  let totalOficial = null;
  for (let rr = stopRow; rr < Math.min(stopRow + 2, rows.length); rr++) {
    const row = rows[rr] || [];
    if (totalCol !== undefined) {
      const v = numCell(row[totalCol]);
      if (v !== null && v !== 0) { totalOficial = v; break; }
    }
  }
  if (totalOficial === null) {
    const row = rows[stopRow] || [];
    for (let c = row.length - 1; c >= 0; c--) {
      const v = numCell(row[c]);
      if (v !== null && v !== 0) { totalOficial = v; break; }
    }
  }

  // Algunas hojas (vista en 30-12-2025) traen, PEGADO después del cierre
  // normal, bloques extra de "UNIDADES DEVUELTAS" / "UNIDADES SIN FACTURA"
  // que SÍ cuentan para lo que Dubo pagó — no son devoluciones que se
  // restan, son líneas adicionales de la misma entrega — y terminan en una
  // fila "GRAN TOTAL" que es el cierre real (y el que cuadra contra
  // CONSOLI-PAGADO). Si aparece un "GRAN TOTAL" después del cierre normal,
  // se recorren esas filas de en medio agregando las que sí son líneas de
  // producto (tienen referencia y cantidad) — se saltan las etiquetas de
  // sección y las filas de subtotal — y el "GRAN TOTAL" reemplaza al total
  // de cierre normal.
  let granTotalRow = -1;
  for (let rr = stopRow; rr < Math.min(stopRow + 40, rows.length); rr++) {
    const row = rows[rr] || [];
    if (row.some((v) => normCell(v).includes("GRAN TOTAL"))) { granTotalRow = rr; break; }
  }
  let tieneDevoluciones = false;
  if (granTotalRow !== -1) {
    for (let rr = stopRow + 1; rr < granTotalRow; rr++) {
      const row = rows[rr] || [];
      const refNorm = normCell(row[hc]);
      if (!refNorm || /^(UNIDADES|TOTAL|GRAN)/.test(refNorm)) continue;
      const cantVal = colIdxs.some((c) => colmap[c] === "cantidad") ? numCell(row[colIdxs.find((c) => colmap[c] === "cantidad")]) : null;
      if (cantVal === null) continue;
      const item = { referencia: row[hc] };
      colIdxs.forEach((c) => { item[colmap[c]] = row[c] ?? null; });
      crudas.push(item);
    }
    const grRow = rows[granTotalRow] || [];
    let t = null;
    for (let c = grRow.length - 1; c >= 0; c--) {
      const v = numCell(grRow[c]);
      if (v !== null && v !== 0) { t = v; break; }
    }
    if (t !== null) totalOficial = t;
    avisosLinea.push(`se agregaron las líneas de "UNIDADES DEVUELTAS"/"UNIDADES SIN FACTURA" que trae la hoja después del cierre — el total final ahora sale de la fila "GRAN TOTAL".`);
  } else {
    // Aviso si hay una sección de devoluciones pegada después del cierre y
    // NO hay un "GRAN TOTAL" que las sume — ahí sí no se importa (no es una
    // venta más), pero se avisa para que quede registrado que existe en el
    // Excel original.
    for (let rr = stopRow; rr < Math.min(stopRow + 10, rows.length); rr++) {
      const row = rows[rr] || [];
      if (row.some((v) => normCell(v).includes("DEVOL"))) { tieneDevoluciones = true; break; }
    }
  }

  return { numTrasladoHeader, lineas: crudas, totalOficial, avisosLinea, tieneDevoluciones };
}
async function parseDespachosDuboExcel(file) {
  const XLSX = await import("xlsx");
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });

  // Ledger oficial "CONSOLI-PAGADO": fecha + valor por cada entrega — se usa
  // como respaldo solo cuando la hoja misma no trae una fila de total
  // reconocible (tomando, de las oficiales de esa fecha, la que quede más
  // cerca del total calculado, por si hubo más de una hoja el mismo día).
  const oficialesPorFecha = {};
  if (wb.SheetNames.includes("CONSOLI-PAGADO")) {
    const filas = XLSX.utils.sheet_to_json(wb.Sheets["CONSOLI-PAGADO"], { header: 1, raw: true, defval: null });
    filas.forEach((row) => {
      if (!row) return;
      const fechaCell = row[1];
      const valor = numCell(row[2]);
      if (fechaCell instanceof Date && valor !== null) {
        const iso = fechaCell.toISOString().slice(0, 10);
        (oficialesPorFecha[iso] = oficialesPorFecha[iso] || []).push(valor);
      }
    });
  }

  const despachos = [];
  const avisos = [];
  wb.SheetNames.forEach((name) => {
    if (HOJAS_NO_DESPACHO_DUBO.has(name)) return;
    const fecha = fechaDesdeNombreHojaDubo(name);
    if (!fecha) { avisos.push(`${name}: no se pudo leer la fecha del nombre de la hoja — revisar a mano.`); return; }
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
    const parsed = parseHojaDespachoDubo(rows);
    if (!parsed) { avisos.push(`${name}: no se encontró la tabla de referencias — revisar a mano.`); return; }
    const { numTrasladoHeader, lineas, totalOficial, avisosLinea, tieneDevoluciones } = parsed;
    avisosLinea.forEach((n) => avisos.push(`${name}: ${n}.`));
    if (tieneDevoluciones) avisos.push(`${name}: tiene una sección de "UNIDADES DEVUELTAS" (u otra devolución) después del total — no se importó, revisar aparte.`);
    if (!lineas.length) { avisos.push(`${name}: sin líneas detectadas — revisar a mano.`); return; }

    const lineasFinal = lineas.map((l) => {
      const remisionLinea = (l.remisionLinea ?? "").toString().trim();
      const cantidad = numCell(l.cantidad) || 0;
      const precioMitad = numCell(l.precioMitad);
      const precioFull = numCell(l.precioFull);
      const precio = precioMitad ?? (precioFull !== null ? precioFull / 2 : null) ?? 0;
      const total = numCell(l.total) ?? (cantidad && precio ? cantidad * precio : 0);
      return {
        referencia: (l.referencia ?? "").toString().trim(),
        cantidad,
        numTraslado: remisionLinea || (numTrasladoHeader ?? ""),
        numCorte: "",
        numBulto: "",
        descripcion: "",
        marca: "",
        segmento: "",
        precio,
        dcto: 0,
        total,
        barras: [],
      };
    });
    const totalCalc = lineasFinal.reduce((s, l) => s + (l.total || 0), 0);

    const candidatas = oficialesPorFecha[fecha] || [];
    let totalOficialCuadre = totalOficial;
    if (totalOficialCuadre === null && candidatas.length) {
      totalOficialCuadre = candidatas.reduce((mejor, v) => (Math.abs(v - totalCalc) < Math.abs(mejor - totalCalc) ? v : mejor), candidatas[0]);
    }
    if (totalOficialCuadre !== null && Math.abs(totalCalc - totalOficialCuadre) > Math.max(1000, totalOficialCuadre * 0.01)) {
      avisos.push(`${name}: calculado ${fmtMoney(totalCalc)} ≠ oficial ${fmtMoney(totalOficialCuadre)} — revisar a mano.`);
    }

    // numTraslado a nivel de despacho: solo si TODAS las líneas comparten un
    // mismo valor (formato normal, un TRASLADO para toda la hoja) — en las 2
    // hojas con REMISION por línea se deja vacío acá porque cada línea trae
    // la suya propia (queda igual visible dentro de cada línea).
    const numTrasladosUnicos = new Set(lineasFinal.map((l) => l.numTraslado).filter(Boolean));
    const numControl = numTrasladosUnicos.size === 1 ? [...numTrasladosUnicos][0] : (numTrasladoHeader || "");

    // Excepción confirmada con el usuario: la hoja 08-07-2023 despachó
    // $1.974.946,34 en mercancía, pero de eso Dubo solo pagó $981.592,12 (el
    // resto se resolvió de otra forma, no queda pendiente). En vez de dejar
    // el total del despacho en lo despachado y tener que sumar un abono
    // aparte, se deja el total del despacho directamente en lo pagado — así
    // el saldo de Dubo queda cuadrado sin pasos extra. Las líneas de detalle
    // (119 referencias) se dejan igual, solo cambia el total.
    let totalDespachoFinal = totalCalc || totalOficialCuadre || 0;
    if (name === "08-07-2023") totalDespachoFinal = 981592.12;

    despachos.push({
      id: `hist-dubo-${slugHojaDubo(name)}`,
      numero: numControl || fecha,
      numControl,
      fecha,
      estado: "historico",
      lineas: lineasFinal,
      totalDespacho: totalDespachoFinal,
      totalOficial: totalOficialCuadre,
      origen: "importado",
      creadoEn: new Date().toISOString(),
    });
  });

  // Hojas duplicadas del mismo despacho — vista en 02-03-2026 y 05-03-2026:
  // mismo TRASLADO (3309), las 90 filas idénticas y el mismo total, pero
  // "CONSOLI-PAGADO" solo trae ese pago UNA vez (el 2026-03-02) — alguien
  // copió la hoja y le cambió la fecha por error. Si dos hojas comparten
  // TRASLADO y total, se importa solo la primera para no duplicar la plata;
  // la otra queda marcada en avisos por si hay que revisarla a mano.
  const vistos = new Map();
  const despachosSinDuplicados = [];
  despachos.forEach((d) => {
    const clave = d.numControl ? `${d.numControl}|${Math.round(d.totalDespacho)}` : null;
    if (clave && vistos.has(clave)) {
      avisos.push(`${d.fecha}: hoja duplicada del despacho TRASLADO ${d.numControl} (mismo total que la hoja de ${vistos.get(clave)}) — no se importó para no duplicar la plata.`);
      return;
    }
    if (clave) vistos.set(clave, d.fecha);
    despachosSinDuplicados.push(d);
  });

  return { despachos: despachosSinDuplicados, abonos: [], avisos, totalAbonoOficial: null };
}
function ImportarHistoricoView({ currentUser, despachosExistentes, abonosExistentes, coleccionDespachos, coleccionAbonos, destino }) {
  const [analizando, setAnalizando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [importando, setImportando] = useState(false);
  const [importado, setImportado] = useState(false);
  const [error, setError] = useState(null);
  const [borrando, setBorrando] = useState(false);
  const [borrado, setBorrado] = useState(null);
  const yaImportado = despachosExistentes.some((d) => d.estado === "historico");

  async function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalizando(true);
    setResultado(null);
    setImportado(false);
    setError(null);
    try {
      const r = destino === "Dubo" ? await parseDespachosDuboExcel(file) : await parseDespachosVenezuelaExcel(file);
      setResultado(r);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setAnalizando(false);
    }
  }
  async function confirmar() {
    if (!resultado) return;
    setImportando(true);
    setError(null);
    try {
      await importarADespachosFirestore(resultado.despachos, resultado.abonos, currentUser, coleccionDespachos, coleccionAbonos);
      setImportado(true);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setImportando(false);
    }
  }
  async function borrarTodo() {
    const nDesp = despachosExistentes.filter((d) => d.estado === "historico").length;
    const nAb = abonosExistentes.filter((a) => a.origen === "importado").length;
    if (!window.confirm(`¿Borrar los ${nDesp} despachos y ${nAb} abonos históricos importados? Esto no se puede deshacer. Después puedes volver a subir el Excel para importarlos de nuevo.`)) return;
    setBorrando(true);
    setError(null);
    setBorrado(null);
    try {
      const r = await borrarHistoricoImportado(despachosExistentes, abonosExistentes, coleccionDespachos, coleccionAbonos);
      setBorrado(r);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBorrando(false);
    }
  }

  return (
    <div>
      <div style={{ fontSize: 13, color: C.slate, marginBottom: 16, lineHeight: 1.6 }}>
        {destino === "Venezuela" ? (
          <>Sube el archivo <strong>DESPACHOS KAMILA VENEZUELA.xlsx</strong>. Se analiza primero (sin guardar nada) para que revises el resultado antes de confirmar. Es seguro volver a correrlo — actualiza los mismos registros en vez de duplicarlos.</>
        ) : destino === "Dubo" ? (
          <>Sube el archivo <strong>DESPACHOS  DUBO.xlsx</strong>. Cada hoja es una fecha de entrega distinta (una hoja = un despacho) — se analiza primero (sin guardar nada) para que revises el resultado antes de confirmar. Es seguro volver a correrlo — actualiza los mismos registros en vez de duplicarlos. El número de REMISION/TRASLADO se guarda cuando la hoja lo trae; se deja vacío cuando no.</>
        ) : (
          <>Este importador está validado contra el formato del histórico de <strong>Venezuela</strong> (546 hojas "DESPACHO N°"). Se guardará en los datos de <strong>{destino}</strong> — solo úsalo aquí si el archivo de {destino} tiene la misma estructura de hojas y columnas.</>
        )}
        <br />
        {destino === "Dubo" ? (
          <>Este archivo no trae hojas de abonos o depósitos — solo se importan despachos.</>
        ) : (
          <>Los abonos se toman tanto de <strong>dentro de cada hoja DESPACHO 2 a 546</strong> como de las <strong>10 hojas sueltas de depósitos</strong> (ABONO PANELES, DEPOSITOS JULIO/AGOSTO/SEP/OCT/NOV, DUBO, DEPOSITOS CUENTA YULIANA M-J, DICIEMBRE, ENERO).</>
        )}
      </div>
      {yaImportado && (
        <div style={{ padding: "10px 14px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12, fontWeight: 700, marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <span>Ya hay despachos históricos importados. Volver a subir el archivo actualiza esos mismos registros — si algún registro viejo quedó con datos incorrectos de una importación anterior, bórralos primero.</span>
          <Btn small variant="danger" onClick={borrarTodo} disabled={borrando}>{borrando ? "Borrando..." : "🗑 Borrar histórico importado"}</Btn>
        </div>
      )}
      {borrado && (
        <div style={{ padding: "10px 14px", background: C.greenBg, color: C.green, borderRadius: 8, fontSize: 12, fontWeight: 700, marginBottom: 16 }}>
          ✓ Se borraron {borrado.despachosBorrados} despachos y {borrado.abonosBorrados} abonos históricos. Ya puedes subir el archivo de nuevo.
        </div>
      )}
      <input type="file" accept=".xlsx,.xls" onChange={onFile} disabled={analizando} style={{ marginBottom: 16 }} />
      {analizando && <div style={{ color: C.slate, fontSize: 13 }}>Analizando archivo... puede tardar un momento.</div>}
      {error && (
        <div style={{ padding: "10px 14px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12, fontWeight: 700, marginBottom: 16 }}>
          Error al procesar: {error}
        </div>
      )}
      {resultado && (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, margin: "16px 0" }}>
            <KPI icon="🚚" label="Despachos detectados" value={fmtNum(resultado.despachos.length)} color={C.blue} bg={C.blueBg} />
            <KPI icon="💵" label="Abonos detectados" value={fmtNum(resultado.abonos.length)} color={C.green} bg={C.greenBg} />
            <KPI icon="⚠️" label="Para revisar a mano" value={fmtNum(resultado.avisos.length)} color={resultado.avisos.length ? C.red : C.green} bg={resultado.avisos.length ? C.redBg : C.greenBg} />
          </div>
          {resultado.totalAbonoOficial !== null && (() => {
            const totalImportado = resultado.abonos.reduce((s, a) => s + (Number(a.monto) || 0), 0);
            const diferencia = resultado.totalAbonoOficial - totalImportado;
            const pct = resultado.totalAbonoOficial ? (Math.abs(diferencia) / resultado.totalAbonoOficial) * 100 : 0;
            const cuadra = Math.abs(diferencia) < Math.max(1000, resultado.totalAbonoOficial * 0.005);
            return (
              <div
                style={{
                  background: cuadra ? C.greenBg : C.amberBg,
                  border: `1.5px solid ${(cuadra ? C.green : C.amber)}55`,
                  borderRadius: 10,
                  padding: "12px 16px",
                  marginBottom: 16,
                  fontSize: 12,
                  color: C.ink,
                }}
              >
                <div style={{ fontWeight: 800, color: cuadra ? C.green : C.amber, marginBottom: 6 }}>
                  {cuadra ? "✓ Abonos cuadran contra la hoja TOTAL DESPACHOS VENEZUELA" : "⚠ Abonos no cuadran exacto contra la hoja TOTAL DESPACHOS VENEZUELA"}
                </div>
                <div>Importado (dentro de cada DESPACHO + 10 hojas sueltas): <strong>{fmtMoney(totalImportado)}</strong></div>
                <div>Oficial (columna ABONO, fila TOTALES): <strong>{fmtMoney(resultado.totalAbonoOficial)}</strong></div>
                <div>Diferencia: <strong style={{ color: cuadra ? C.green : C.amber }}>{fmtMoney(diferencia)} ({pct.toFixed(1)}%)</strong></div>
              </div>
            );
          })()}
          {resultado.avisos.length > 0 && (
            <div style={{ background: C.redBg, borderRadius: 10, padding: 14, marginBottom: 16, maxHeight: 220, overflowY: "auto" }}>
              {resultado.avisos.map((a, i) => (
                <div key={i} style={{ fontSize: 12, color: C.red, marginBottom: 4 }}>• {a}</div>
              ))}
            </div>
          )}
          {!importado ? (
            <Btn onClick={confirmar} disabled={importando}>{importando ? "Importando..." : `Confirmar e importar ${resultado.despachos.length} despachos`}</Btn>
          ) : (
            <div style={{ color: C.green, fontWeight: 700, fontSize: 13 }}>✓ Importación completa.</div>
          )}
        </div>
      )}
    </div>
  );
}
// ─── DASHBOARD ───────────────────────────────────────────────────────────────
// El saldo solo cuenta despachos "aprobado" e "historico" — uno "montado"
// (recién capturado por bodega, sin revisar) todavía no cuenta como valor
// despachado en firme, para no inflar el saldo con datos sin revisar.
function DashboardBodegaView({ despachos, abonos }) {
  const contables = despachos.filter((d) => d.estado === "aprobado" || d.estado === "historico");
  const pendientes = despachos.filter((d) => d.estado === "montado");
  const totalDespachado = contables.reduce((s, d) => s + (d.totalDespacho || 0), 0);
  const totalAbonado = abonos.reduce((s, a) => s + (Number(a.monto) || 0), 0);
  const saldo = totalDespachado - totalAbonado;
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginBottom: 24 }}>
        <KPI icon="🚚" label="Total Despachado" value={fmtMoney(totalDespachado)} color={C.blue} bg={C.blueBg} sub={`${contables.length} despachos`} />
        <KPI icon="💵" label="Total Abonado" value={fmtMoney(totalAbonado)} color={C.green} bg={C.greenBg} sub={`${abonos.length} abonos`} />
        <KPI icon="⚖️" label="Saldo" value={fmtMoney(saldo)} color={saldo > 0 ? C.red : C.green} bg={saldo > 0 ? C.redBg : C.greenBg} />
        <KPI icon="⏳" label="Por Aprobar" value={fmtNum(pendientes.length)} color={C.amber} bg={C.amberBg} sub={fmtMoney(pendientes.reduce((s, d) => s + (d.totalDespacho || 0), 0))} />
      </div>
      <div style={{ fontSize: 12, color: C.slate, lineHeight: 1.6 }}>
        El saldo se calcula con los despachos <strong>aprobados</strong> y los <strong>históricos</strong> importados — los que bodega acaba de montar y todavía no se han revisado no cuentan aquí todavía.
      </div>
    </div>
  );
}
// Descarga el estado de cuenta consolidado en Excel: una fila por
// movimiento (despacho o abono, de cualquiera de los dos destinos)
// ordenados por fecha con el saldo corriendo, y al final el desglose de
// Saldo Venezuela / Saldo Dubo / Saldo Total KAMILA GROUP resaltado en
// colores. Misma librería y mismos estilos que ya usa el resto de Bodega.
async function exportarEstadoCuentaKamilaExcel(movimientos, desglose) {
  const XLSX = await import("xlsx-js-style");
  const headers = ["FECHA", "DESTINO", "DETALLE", "DESPACHADO", "ABONADO", "SALDO CORRIDO"];
  const grid = [];
  grid.push(headers.map((h) => celda(h, ESTILO_HEADER)));
  movimientos.forEach((m) => {
    const estiloFila = m.tipo === "despacho" ? ESTILO_DATO : ESTILO_ABONO;
    grid.push([
      celda(fmtFechaISO(m.fecha), estiloFila),
      celda(etiquetaDestino(m.destino), estiloFila),
      celda(m.tipo === "despacho" ? `Despacho ${m.detalle}` : m.detalle, estiloFila),
      celda(m.tipo === "despacho" ? m.monto : "", estiloFila, FORMATO_MONEDA),
      celda(m.tipo === "abono" ? m.monto : "", estiloFila, FORMATO_MONEDA),
      celda(m.saldoCorrido, estiloFila, FORMATO_MONEDA),
    ]);
  });
  grid.push(new Array(headers.length).fill(null).map(() => celda("", ESTILO_TOTAL_VACIA)));
  function filaResumen(etiqueta, valor, estilo) {
    const fila = new Array(headers.length).fill(null).map(() => celda("", ESTILO_TOTAL_VACIA));
    fila[2] = celda(etiqueta, estilo);
    fila[5] = celda(valor, estilo, FORMATO_MONEDA);
    return fila;
  }
  grid.push(filaResumen(`SALDO ${etiquetaDestino("Venezuela").toUpperCase()}`, desglose.saldoVenezuela, ESTILO_SUBTOTAL));
  grid.push(filaResumen(`SALDO ${etiquetaDestino("Dubo").toUpperCase()}`, desglose.saldoDubo, ESTILO_SUBTOTAL));
  grid.push(filaResumen("SALDO TOTAL — KAMILA GROUP", desglose.saldoTotal, desglose.saldoTotal > 0 ? ESTILO_SALDO_ROJO : ESTILO_SALDO_VERDE));

  const ws = XLSX.utils.aoa_to_sheet(grid);
  ws["!cols"] = [{ wch: 12 }, { wch: 12 }, { wch: 30 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Estado de Cuenta Kamila");
  const hoy = today();
  XLSX.writeFile(wb, `Estado de Cuenta KAMILA GROUP ${hoy}.xlsx`);
}
// ─── CUADRE KAMILA (por cortar y despachar vs. saldo) ───────────────────────
// (2026-11-07, a pedido de Fredy) Botón «Cuadre por despachar» del Estado de Cuenta: lo que falta por cortar y despachar de Kamila Colombia y
// Kamila Venezuela (pedidos reales, sin preórdenes, precios sin IVA, mismo cálculo de «Disponible para despachar») y, para Venezuela, cuánto
// alcanza a cubrir el saldo del Estado de Cuenta. Solo usuarios internos: el cliente no debe ver lo que aún no se corta ni se despacha.
const COLOR_ETAPA_CUADRE = { sinCortar: C.red, corte: C.amber, planta: C.blue, semi: C.violet, producido: C.green };
async function exportarCuadreKamilaExcel(cuadre) {
  const XLSX = await import("xlsx-js-style");
  // Hoja 1: Cuadre
  const g1 = [];
  const vacias = (n) => new Array(n).fill(null).map(() => celda("", ESTILO_TOTAL_VACIA));
  g1.push([celda("CUADRE KAMILA — POR CORTAR Y POR DESPACHAR", { font: { bold: true, sz: 14 } })]);
  g1.push([celda(`Generado el ${today()} · solo pedidos reales (sin preórdenes) · valores sin IVA`, { font: { italic: true, color: { rgb: "5A5A7A" } } })]);
  g1.push([]);
  g1.push(["PAÍS", ...ETAPAS_CUADRE.map((e) => e.txt.toUpperCase()), "TOTAL PENDIENTE"].map((h) => celda(h, ESTILO_HEADER)));
  PAISES_KAMILA.forEach((pais) => {
    const d = cuadre.paises[pais];
    g1.push([celda(`Kamila ${pais}`, ESTILO_DATO), ...ETAPAS_CUADRE.map((e) => celda(d.porEtapa[e.k].valor, ESTILO_DATO, FORMATO_MONEDA)), celda(d.total, ESTILO_SUBTOTAL, FORMATO_MONEDA)]);
  });
  g1.push([]);
  // Cuadre general con fórmulas vivas: signos como vienen (negativo = lo que debemos), IVA = valor × tasa, TOTAL de cada bloque y SALDO = TOTAL 1 + TOTAL 2.
  const ESTILO_TASA = { font: { bold: true }, fill: { fgColor: { rgb: "FFF2CC" } }, border: TODOS_LOS_BORDES, alignment: { horizontal: "center" } };
  const ESTILO_NUM = { fill: { fgColor: { rgb: "D9E6F5" } }, border: TODOS_LOS_BORDES, alignment: { vertical: "center" } };
  const ESTILO_NUM_EDIT = { fill: { fgColor: { rgb: "FFF2CC" } }, border: TODOS_LOS_BORDES, alignment: { vertical: "center" } };
  const ESTILO_BLOQUE = { font: { bold: true, color: { rgb: "1F4E78" } }, fill: { fgColor: { rgb: "DDEBF7" } }, border: TODOS_LOS_BORDES };
  const ESTILO_RESULT = { font: { bold: true, color: { rgb: "FFFFFF" }, sz: 12 }, fill: { fgColor: { rgb: "1F4E78" } }, border: TODOS_LOS_BORDES, alignment: { horizontal: "center", vertical: "center" } };
  g1.push([celda("CUADRE GENERAL KAMILA", ESTILO_HEADER), celda("VALOR (como viene)", ESTILO_HEADER), celda("IVA", ESTILO_HEADER), celda("TOTAL", ESTILO_HEADER)]);
  const filaTasa = g1.length + 1; // número de fila en Excel
  g1.push([celda("Tasa de IVA (cámbiala y se recalcula todo)", ESTILO_DATO), celda(cuadre.tasa, ESTILO_TASA, "0%")]);
  const bloque = (titulo, b) => {
    g1.push([celda(titulo, ESTILO_BLOQUE), celda("", ESTILO_BLOQUE), celda("", ESTILO_BLOQUE), celda("", ESTILO_BLOQUE)]);
    const primera = g1.length + 1;
    b.filas.forEach((f) => {
      const r = g1.length + 1;
      const manual = f.k.startsWith("cxp") || f.k === "tela" || f.k === "insumos";
      g1.push([
        celda(f.k.startsWith("cxp") ? `Cuenta por pagar — ${f.concepto}` : f.concepto, ESTILO_DATO),
        celda(f.valor, manual ? ESTILO_NUM_EDIT : ESTILO_NUM, FORMATO_MONEDA),
        f.conIva ? { t: "n", f: `ROUND(B${r}*$B$${filaTasa},0)`, v: f.iva, s: ESTILO_NUM, z: FORMATO_MONEDA } : celda(0, ESTILO_NUM_EDIT, FORMATO_MONEDA),
        { t: "n", f: `B${r}+C${r}`, v: f.total, s: ESTILO_NUM, z: FORMATO_MONEDA },
      ]);
    });
    const ultima = g1.length;
    const rt = g1.length + 1;
    g1.push([
      celda("TOTAL", ESTILO_SUBTOTAL),
      { t: "n", f: `SUM(B${primera}:B${ultima})`, v: b.valor, s: ESTILO_SUBTOTAL, z: FORMATO_MONEDA },
      { t: "n", f: `SUM(C${primera}:C${ultima})`, v: b.iva, s: ESTILO_SUBTOTAL, z: FORMATO_MONEDA },
      { t: "n", f: `SUM(D${primera}:D${ultima})`, v: b.total, s: ESTILO_SUBTOTAL, z: FORMATO_MONEDA },
    ]);
    return rt;
  };
  const rTotal1 = bloque("1 · SALDOS Y CUENTAS POR PAGAR (negativo = lo que debemos)", cuadre.bloque1);
  g1.push([]);
  const rTotal2 = bloque("2 · LO QUE TENEMOS (por entregar, remisiones e inventarios)", cuadre.bloque2);
  g1.push([]);
  const filaSaldo = g1.length + 1;
  g1.push([
    { t: "s", f: `IF(D${filaSaldo}<0,"SALDO — lo que debemos supera lo que tenemos","SALDO — lo que tenemos supera lo que debemos")`, v: cuadre.saldo < 0 ? "SALDO — lo que debemos supera lo que tenemos" : "SALDO — lo que tenemos supera lo que debemos", s: ESTILO_RESULT },
    { t: "n", f: `B${rTotal1}+B${rTotal2}`, v: cuadre.bloque1.valor + cuadre.bloque2.valor, s: ESTILO_RESULT, z: FORMATO_MONEDA },
    { t: "n", f: `C${rTotal1}+C${rTotal2}`, v: cuadre.ivaTotal, s: ESTILO_RESULT, z: FORMATO_MONEDA },
    { t: "n", f: `D${rTotal1}+D${rTotal2}`, v: cuadre.saldo, s: ESTILO_RESULT, z: FORMATO_MONEDA },
  ]);
  g1.push([]);
  g1.push([celda("Todo suma «como viene»: el Estado de Cuenta, TNS y las cuentas por pagar van negativos (lo que debemos); lo por entregar y los inventarios, positivos. SALDO = TOTAL 1 + TOTAL 2. El IVA solo se suma a lo de Kamila Colombia (por despachar y remisiones). Las celdas amarillas se pueden editar y todo se recalcula.", { font: { italic: true, color: { rgb: "5A5A7A" } } })]);
  const ws1 = XLSX.utils.aoa_to_sheet(g1);
  ws1["!cols"] = [{ wch: 70 }, { wch: 22 }, { wch: 18 }, { wch: 20 }, { wch: 18 }, { wch: 24 }, { wch: 20 }];
  // Hoja 2: Lotes
  const heads = ["PAÍS", "CLIENTE", "PEDIDO", "REFERENCIA", "DESCRIPCIÓN", "LOTE", "SITUACIÓN", "UNIDADES", "PRECIO SIN IVA", "VALOR LISTO PARA FACTURAR", "VALOR PENDIENTE"];
  const g2 = [heads.map((h) => celda(h, ESTILO_HEADER))];
  PAISES_KAMILA.forEach((pais) => {
    const d = cuadre.paises[pais];
    d.lotes.forEach((l) => {
      const est = l.listo ? ESTILO_ABONO : ESTILO_DATO;
      g2.push([pais, l.cliente, l.numPed, l.ref, l.descripcion, l.lote || "", l.situacion, l.unidades, l.precio, l.listo ? l.valor : 0, l.valor].map((v, i) => celda(v, est, i === 7 ? "#,##0" : i >= 8 ? FORMATO_MONEDA : undefined)));
    });
    const fila = vacias(heads.length);
    fila[0] = celda(`TOTAL KAMILA ${pais.toUpperCase()}`, ESTILO_SUBTOTAL);
    fila[7] = celda(d.unidades, ESTILO_SUBTOTAL, "#,##0");
    fila[9] = celda(d.listo, ESTILO_SUBTOTAL, FORMATO_MONEDA);
    fila[10] = celda(d.total, ESTILO_SUBTOTAL, FORMATO_MONEDA);
    g2.push(fila);
  });
  const ws2 = XLSX.utils.aoa_to_sheet(g2);
  ws2["!cols"] = [{ wch: 12 }, { wch: 34 }, { wch: 10 }, { wch: 14 }, { wch: 32 }, { wch: 10 }, { wch: 32 }, { wch: 11 }, { wch: 15 }, { wch: 22 }, { wch: 18 }];
  ws2["!autofilter"] = { ref: `A1:K${Math.max(1, g2.length - 1)}` };
  const wb = XLSX.utils.book_new();
  wb.Workbook = { CalcPr: { fullCalcOnLoad: true } };
  XLSX.utils.book_append_sheet(wb, ws1, "Cuadre");
  XLSX.utils.book_append_sheet(wb, ws2, "Lotes");
  XLSX.writeFile(wb, `Cuadre KAMILA por despachar ${today()}.xlsx`);
}
function InputMonto({ valor, onChange, ancho = 150, etiqueta }) {
  return (
    <input
      value={valor ? Math.round(valor).toLocaleString("es-CO") : ""}
      onChange={(e) => onChange(Number(String(e.target.value).replace(/\D/g, "")) || 0)}
      inputMode="numeric"
      placeholder="0"
      aria-label={etiqueta}
      style={{ width: ancho, textAlign: "right", fontFamily: "inherit", fontWeight: 700, fontSize: 13, padding: "6px 9px", borderRadius: 8, border: `1px solid ${C.border}`, background: "#FFFBEF", fontVariantNumeric: "tabular-nums" }}
    />
  );
}
function CuadreKamilaModal({ saldoTotal, onClose }) {
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [datos, setDatos] = useState(null);
  const [vista, setVista] = useState("Todos");
  const [bajando, setBajando] = useState(false);
  const [conIva, setConIva] = useState(true);
  // Saldo y remisionado de Kamila Colombia: los Excel de TNS que se suben en Contabilidad → Cuadre por cliente
  const [tnsCartera, setTnsCartera] = useState(null);
  const [tnsRemisiones, setTnsRemisiones] = useState(null);
  const [quitadas, setQuitadas] = useState(null);
  // Lo que se escribe a mano (cuentas por pagar por nombre e inventarios de tela e insumos) se guarda solo en contabilidad_cuadre_kamila_manual/main
  const [manual, setManual] = useState(null);
  const [guardado, setGuardado] = useState("");
  const cargadoManual = useRef(false);
  const temporizador = useRef(null);
  // Proveedores del último corte de Cuentas por Pagar de Busint (Yanko) que ya guardó Contabilidad: para «Traer proveedor»
  const [cortesCxp, setCortesCxp] = useState(null);
  const [verProveedores, setVerProveedores] = useState(false);
  const [buscaProv, setBuscaProv] = useState("");
  useEffect(() => {
    const u1 = onSnapshot(collection(db, "contabilidad_saldos_tns"), (snap) => setTnsCartera(mezclarCarteraTnsDocs(snap.docs)), () => setTnsCartera({}));
    const u2 = onSnapshot(collection(db, "contabilidad_remisiones_tns"), (snap) => { const m = {}; snap.docs.forEach((d) => { m[d.id] = d.data(); }); setTnsRemisiones(m); }, () => setTnsRemisiones({}));
    const u3 = onSnapshot(doc(db, "contabilidad_cuadre_config", "main"), (snap) => setQuitadas(snap.exists() ? snap.data().quitadas || {} : {}), () => setQuitadas({}));
    const u5 = onSnapshot(collection(db, "contabilidad_cxp_cortes"), (snap) => setCortesCxp(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => setCortesCxp([]));
    const vacio = { cxp: [], tela: 0, insumos: 0 };
    const u4 = onSnapshot(
      doc(db, "contabilidad_cuadre_kamila_manual", "main"),
      (snap) => {
        if (cargadoManual.current) return; // solo la primera lectura: después manda lo que se escribe en pantalla
        cargadoManual.current = true;
        const d = snap.exists() ? snap.data() : {};
        setManual({ cxp: Array.isArray(d.cxp) ? d.cxp.map((c) => ({ nombre: String(c.nombre || ""), valor: Number(c.valor) || 0, auto: !!c.auto, proveedor: String(c.proveedor || "") })) : [], tela: Number(d.tela) || 0, insumos: Number(d.insumos) || 0 });
      },
      () => { cargadoManual.current = true; setManual(vacio); }
    );
    return () => { u1(); u2(); u3(); u4(); u5(); if (temporizador.current) clearTimeout(temporizador.current); };
  }, []);
  function cambiarManual(siguiente) {
    setManual(siguiente);
    setGuardado("Guardando…");
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(async () => {
      try {
        await setDoc(doc(db, "contabilidad_cuadre_kamila_manual", "main"), { cxp: siguiente.cxp, tela: siguiente.tela, insumos: siguiente.insumos, actualizadoEn: new Date().toISOString() });
        setGuardado("✓ Guardado");
      } catch (err) {
        setGuardado("No se pudo guardar: " + (err?.message || err));
      }
    }, 700);
  }
  async function consultar() {
    setCargando(true);
    setError("");
    try {
      const resp = await httpsCallable(functionsClient, "getDisponibleParaDespachar", { timeout: 540000 })({});
      setDatos(resp.data);
    } catch (err) {
      setError(err?.message || "No se pudo consultar Busint. Verifica que la función getDisponibleParaDespachar esté publicada.");
    }
    setCargando(false);
  }
  useEffect(() => { consultar(); /* eslint-disable-next-line */ }, []);
  const tns = useMemo(() => (tnsCartera && tnsRemisiones && quitadas ? kamilaColombiaTns(tnsCartera, tnsRemisiones, quitadas) : null), [tnsCartera, tnsRemisiones, quitadas]);
  // Último corte de Busint (Yanko): lo que le debemos a cada proveedor = facturas pendientes − anticipos (como el «Gran TOTAL» de Busint)
  const corteBusint = useMemo(() => {
    const lista = (cortesCxp || []).filter((c) => c.empresa !== "indutex").sort((a, b) => String(b.creadoEn || b.fechaCorte || "").localeCompare(String(a.creadoEn || a.fechaCorte || "")));
    const c = lista[0];
    if (!c) return null;
    const mapa = new Map();
    (c.proveedores || []).forEach((p) => {
      const total = Math.round(Number(p.total) || 0);
      const anticipos = Math.round(Number(p.anticiposTotal) || 0);
      mapa.set(p.nombre, { nombre: p.nombre, total, anticipos, neto: total - anticipos });
    });
    const f = String(c.fechaCorte || c.creadoEn || "").slice(0, 10);
    return { fecha: /^\d{4}-\d{2}-\d{2}$/.test(f) ? fmtFechaISO(f) : f, mapa, proveedores: [...mapa.values()] };
  }, [cortesCxp]);
  // Las líneas «automáticas» toman su valor del último corte; si el proveedor ya no aparece en él, cuentan $0 (ya se pagó o cambió de nombre)
  const manualEfectivo = useMemo(() => {
    if (!manual) return null;
    return { ...manual, cxp: manual.cxp.map((c) => (c.auto && corteBusint ? { ...c, valor: corteBusint.mapa.get(c.proveedor)?.neto ?? 0 } : c)) };
  }, [manual, corteBusint]);
  const cuadre = useMemo(() => (datos && tns && manualEfectivo ? armarCuadreKamila(datos.porCliente || [], saldoTotal, { saldo: tns.saldo, remisionadoSinIva: tns.remisionadoSinIva }, manualEfectivo, conIva ? TASA_IVA_CUADRE : 0) : null), [datos, tns, manualEfectivo, saldoTotal, conIva]);
  const nombresKamila = useMemo(() => (datos?.porCliente || []).map((g) => g.cliente).filter((n) => /KAMILA/i.test(n)), [datos]);
  const saldoNegativo = cuadre ? cuadre.saldo < 0 : false;
  const celdaTh = (t, al) => <th key={t} style={{ padding: "8px 8px", textAlign: al || "right", fontSize: 10.5, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: "0.04em", borderBottom: `2px solid ${C.border}`, whiteSpace: "nowrap" }}>{t}</th>;
  const celdaTd = (v, al, extra) => <td style={{ padding: "7px 8px", textAlign: al || "right", fontSize: 12, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap", ...extra }}>{v}</td>;
  const paisesVista = vista === "Todos" ? PAISES_KAMILA : [vista];
  return (
    <Modal title="⚖️ Cuadre por cortar y por despachar — KAMILA" onClose={onClose} width={1600} alto="96vh">
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 14 }}>Solo pedidos reales (sin preórdenes) · valores sin IVA · {fmtFechaISO(today())}</div>
      {(cargando || (datos && (!tns || !manual))) && <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>Consultando Busint… puede tardar un par de minutos.</div>}
      {error && (
        <div style={{ padding: "10px 14px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12, fontWeight: 600, marginBottom: 12 }}>
          {error} <button onClick={consultar} style={{ marginLeft: 8, fontWeight: 700, cursor: "pointer" }}>Reintentar</button>
        </div>
      )}
      {cuadre && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {datos?.avisos?.length > 0 && (
            <div style={{ padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12 }}>{datos.avisos.map((a, i) => <div key={i}>⚠️ {a}</div>)}</div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 12 }}>
            {PAISES_KAMILA.map((pais) => {
              const d = cuadre.paises[pais];
              return (
                <div key={pais} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 16px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div style={{ fontWeight: 800, fontSize: 14, color: C.ink }}>Kamila {pais}</div>
                    <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 20, background: C.blueBg, color: C.blue }}>sin IVA</span>
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 800, margin: "6px 0 8px", fontVariantNumeric: "tabular-nums" }}>{fmtMoney(d.total)}</div>
                  <div style={{ display: "flex", height: 8, borderRadius: 6, overflow: "hidden", background: C.border, marginBottom: 8 }}>
                    {d.total > 0 && ETAPAS_CUADRE.map((e) => <span key={e.k} style={{ width: `${(d.porEtapa[e.k].valor / d.total) * 100}%`, background: COLOR_ETAPA_CUADRE[e.k] }} />)}
                  </div>
                  {ETAPAS_CUADRE.map((e) => (
                    <div key={e.k} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, padding: "1px 0", fontVariantNumeric: "tabular-nums" }}>
                      <span><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: "50%", background: COLOR_ETAPA_CUADRE[e.k], marginRight: 7 }} />{e.txt} <span style={{ color: C.slate }}>({Math.round(d.porEtapa[e.k].unidades).toLocaleString("es-CO")} und)</span></span>
                      <span>{fmtMoney(d.porEtapa[e.k].valor)}</span>
                    </div>
                  ))}
                  {!d.encontrado && <div style={{ marginTop: 8, fontSize: 11.5, color: C.red, fontWeight: 600 }}>No encontré a Kamila {pais} entre los clientes de Busint{nombresKamila.length ? ` (veo: ${nombresKamila.join(" · ")})` : ""}.</div>}
                  {d.sinPrecio > 0 && <div style={{ marginTop: 8, fontSize: 11.5, color: C.amber, fontWeight: 600 }}>⚠️ {d.sinPrecio} línea(s) sin precio matriculado: valen $0 en este cuadre.</div>}
                </div>
              );
            })}
          </div>

          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "14px 18px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
              <div style={{ fontWeight: 800, fontSize: 14 }}>Cuadre general Kamila <span style={{ fontWeight: 600, fontSize: 12, color: C.slate }}>· negativo = lo que debemos · positivo = lo que tenemos</span></div>
              <label style={{ fontSize: 12.5, fontWeight: 600, color: C.slate, display: "flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                <input type="checkbox" checked={conIva} onChange={(e) => setConIva(e.target.checked)} /> Sumar IVA {Math.round(TASA_IVA_CUADRE * 100)} % a lo de Colombia
              </label>
            </div>
            {(() => {
              const GRID = "minmax(250px,1fr) 150px 120px 150px";
              const rojoSiNeg = (v) => (v < 0 ? C.red : C.ink);
              const encabezado = (
                <div style={{ display: "grid", gridTemplateColumns: GRID, gap: 10, padding: "6px 0", fontSize: 10.5, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: "0.04em", borderBottom: `2px solid ${C.border}` }}>
                  <div>Concepto</div><div style={{ textAlign: "right" }}>Valor (como viene)</div><div style={{ textAlign: "right" }}>IVA</div><div style={{ textAlign: "right" }}>Total</div>
                </div>
              );
              const filaFija = (f, detalle) => (
                <div key={f.k} style={{ display: "grid", gridTemplateColumns: GRID, gap: 10, alignItems: "center", padding: "8px 0", borderTop: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums" }}>
                  <div><div style={{ fontWeight: 700, fontSize: 13 }}>{f.concepto.toUpperCase()}</div>{detalle && <div style={{ color: C.slate, fontSize: 11, lineHeight: 1.4 }}>{detalle}</div>}</div>
                  <div style={{ textAlign: "right", fontWeight: 700, color: rojoSiNeg(f.valor) }}>{fmtMoney(f.valor)}</div>
                  <div style={{ textAlign: "right", color: C.slate }}>{f.conIva && conIva ? fmtMoney(f.iva) : "—"}</div>
                  <div style={{ textAlign: "right", fontWeight: 800, color: rojoSiNeg(f.total) }}>{fmtMoney(f.total)}</div>
                </div>
              );
              const filaTotal = (titulo, b) => (
                <div style={{ display: "grid", gridTemplateColumns: GRID, gap: 10, padding: "10px 8px", marginTop: 4, background: C.canvas, borderRadius: 8, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
                  <div>{titulo}</div><div style={{ textAlign: "right", color: rojoSiNeg(b.valor) }}>{fmtMoney(b.valor)}</div><div style={{ textAlign: "right", color: C.slate }}>{conIva ? fmtMoney(b.iva) : "—"}</div><div style={{ textAlign: "right", color: rojoSiNeg(b.total) }}>{fmtMoney(b.total)}</div>
                </div>
              );
              const f1 = cuadre.bloque1.filas;
              const f2 = cuadre.bloque2.filas;
              const un = (n) => Math.round(n).toLocaleString("es-CO");
              const dEstado = saldoTotal < 0 ? "Saldo Total del Estado de Cuenta: Kamila ha abonado de más" : saldoTotal > 0 ? "Saldo Total del Estado de Cuenta: Kamila debe" : "Saldo Total del Estado de Cuenta: en cero";
              return (
                <div style={{ overflowX: "auto" }}>
                  <div style={{ minWidth: 700 }}>
                    <div style={{ fontWeight: 800, fontSize: 12, color: C.blue, margin: "4px 0" }}>1 · SALDOS Y CUENTAS POR PAGAR</div>
                    {encabezado}
                    {filaFija(f1[0], `Cartera en TNS (Yanko + Indutex)${tns.clientesTomados.length ? ` · ${tns.clientesTomados.join(" · ")}` : ""}`)}
                    {filaFija(f1[1], dEstado)}
                    <div style={{ padding: "8px 0 2px", borderTop: `1px solid ${C.border}` }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>CUENTA POR PAGAR</div>
                      <div style={{ color: C.slate, fontSize: 11 }}>Una línea por nombre: escribe lo que debemos o trae un proveedor de Busint (se guarda solo y se resta).</div>
                    </div>
                    {manual.cxp.map((c, i) => {
                      const ef = manualEfectivo.cxp[i];
                      const auto = !!c.auto && !!corteBusint;
                      const dp = auto ? corteBusint.mapa.get(c.proveedor) : null;
                      return (
                        <div key={i} style={{ display: "grid", gridTemplateColumns: GRID, gap: 10, alignItems: "center", padding: "5px 0 5px 22px", fontVariantNumeric: "tabular-nums" }}>
                          {auto ? (
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 700, fontSize: 13 }}>{c.nombre}<span style={{ marginLeft: 8, fontSize: 10, fontWeight: 700, padding: "1px 8px", borderRadius: 20, background: C.blueBg, color: C.blue }}>automático · corte {corteBusint.fecha}</span></div>
                              <div style={{ color: dp ? C.slate : C.amber, fontSize: 11 }}>
                                {dp ? `Facturas ${fmtMoney(dp.total)} − anticipos ${fmtMoney(dp.anticipos)}` : "No aparece en el último corte (¿ya se pagó?): cuenta como $0"}
                                {" · "}
                                <button onClick={() => cambiarManual({ ...manual, cxp: manual.cxp.map((x, j) => (j === i ? { ...x, auto: false, valor: Math.max(0, ef.valor) } : x)) })} style={{ border: "none", background: "none", color: C.blue, fontFamily: "inherit", fontSize: 11, fontWeight: 700, cursor: "pointer", padding: 0 }}>pasar a manual</button>
                              </div>
                            </div>
                          ) : (
                            <input
                              value={c.nombre}
                              onChange={(e) => cambiarManual({ ...manual, cxp: manual.cxp.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)) })}
                              placeholder={`Nombre ${i + 1}`}
                              aria-label="Nombre de la cuenta por pagar"
                              style={{ fontFamily: "inherit", fontWeight: 600, fontSize: 13, padding: "6px 9px", borderRadius: 8, border: `1px solid ${C.border}`, background: "#FFFBEF", minWidth: 0 }}
                            />
                          )}
                          <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 6 }}>
                            {auto ? (
                              <span style={{ fontWeight: 700, fontSize: 13 }}>{fmtMoney(ef.valor)}</span>
                            ) : (
                              <InputMonto valor={c.valor} etiqueta={`Lo que debemos a ${c.nombre || `nombre ${i + 1}`}`} onChange={(v) => cambiarManual({ ...manual, cxp: manual.cxp.map((x, j) => (j === i ? { ...x, valor: v } : x)) })} />
                            )}
                          </div>
                          <div style={{ textAlign: "right", color: C.slate }}>—</div>
                          <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 6, fontWeight: 800, color: rojoSiNeg(-ef.valor) }}>
                            {fmtMoney(-ef.valor)}
                            <button onClick={() => cambiarManual({ ...manual, cxp: manual.cxp.filter((_, j) => j !== i) })} aria-label="Quitar" style={{ border: "none", background: "none", color: C.slate, fontSize: 18, cursor: "pointer", lineHeight: 1 }}>×</button>
                          </div>
                        </div>
                      );
                    })}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "6px 0 8px 22px" }}>
                      <button onClick={() => setVerProveedores((v) => !v)} style={{ border: `1px solid ${C.blue}`, background: verProveedores ? C.blueBg : C.white, color: C.blue, fontFamily: "inherit", fontWeight: 700, fontSize: 12.5, borderRadius: 8, padding: "5px 12px", cursor: "pointer" }}>🔎 Traer proveedor</button>
                      <button onClick={() => cambiarManual({ ...manual, cxp: [...manual.cxp, { nombre: "", valor: 0, auto: false, proveedor: "" }] })} style={{ border: `1px dashed ${C.seam}`, background: C.white, color: C.blue, fontFamily: "inherit", fontWeight: 700, fontSize: 12.5, borderRadius: 8, padding: "5px 12px", cursor: "pointer" }}>+ Agregar nombre</button>
                    </div>
                    {verProveedores && (() => {
                      const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
                      const q = norm(buscaProv).trim();
                      const yaAgregados = new Set(manual.cxp.filter((x) => x.auto).map((x) => x.proveedor));
                      const lista = corteBusint
                        ? corteBusint.proveedores.filter((p) => (q ? norm(p.nombre).includes(q) : p.neto !== 0)).sort((a, b) => b.neto - a.neto).slice(0, 200)
                        : [];
                      return (
                        <div style={{ margin: "0 0 12px 22px", border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, background: C.canvas }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
                            <div style={{ fontWeight: 800, fontSize: 12.5 }}>Proveedores de Busint (Yanko){corteBusint ? ` · corte del ${corteBusint.fecha}` : ""}</div>
                            <button onClick={() => setVerProveedores(false)} aria-label="Cerrar" style={{ border: "none", background: "none", fontSize: 18, cursor: "pointer", color: C.slate }}>×</button>
                          </div>
                          {!corteBusint ? (
                            <div style={{ fontSize: 12, color: C.amber }}>Todavía no hay un corte de Cuentas por Pagar de Busint. Trae uno en Contabilidad → Cuentas por pagar → «Traer desde Busint» y vuelve aquí.</div>
                          ) : (
                            <>
                              <input value={buscaProv} onChange={(e) => setBuscaProv(e.target.value)} placeholder="Buscar proveedor…" aria-label="Buscar proveedor" style={{ width: "100%", boxSizing: "border-box", fontFamily: "inherit", fontSize: 13, padding: "7px 10px", borderRadius: 8, border: `1px solid ${C.border}`, marginBottom: 8 }} />
                              <div style={{ maxHeight: 260, overflowY: "auto", background: C.white, borderRadius: 8, border: `1px solid ${C.border}` }}>
                                {!lista.length && <div style={{ padding: 14, fontSize: 12, color: C.slate, textAlign: "center" }}>{q ? "Ningún proveedor coincide." : "No hay proveedores con saldo en este corte."}</div>}
                                {lista.map((p) => (
                                  <div key={p.nombre} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 150px 96px", gap: 10, alignItems: "center", padding: "7px 10px", borderTop: `1px solid ${C.border}`, fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>
                                    <div style={{ minWidth: 0 }}>
                                      <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.nombre}</div>
                                      <div style={{ color: C.slate, fontSize: 11 }}>Facturas {fmtMoney(p.total)} − anticipos {fmtMoney(p.anticipos)}</div>
                                    </div>
                                    <div style={{ textAlign: "right", fontWeight: 800 }}>{fmtMoney(p.neto)}</div>
                                    {yaAgregados.has(p.nombre) ? (
                                      <span style={{ textAlign: "center", fontSize: 11.5, fontWeight: 700, color: C.green }}>✓ agregado</span>
                                    ) : (
                                      <button onClick={() => cambiarManual({ ...manual, cxp: [...manual.cxp, { nombre: p.nombre, valor: p.neto, auto: true, proveedor: p.nombre }] })} style={{ border: "none", background: C.ink, color: C.white, fontFamily: "inherit", fontWeight: 700, fontSize: 12, borderRadius: 7, padding: "5px 10px", cursor: "pointer" }}>Agregar</button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })()}
                    {filaTotal("TOTAL", cuadre.bloque1)}

                    <div style={{ fontWeight: 800, fontSize: 12, color: C.blue, margin: "16px 0 4px" }}>2 · LO QUE TENEMOS</div>
                    {encabezado}
                    {filaFija(f2[0], `${un(cuadre.paises.Colombia.unidades)} unidades por cortar y despachar · pedidos reales, sin preórdenes`)}
                    {filaFija(f2[1], `${un(cuadre.paises.Venezuela.unidades)} unidades por cortar y despachar · pedidos reales, sin IVA`)}
                    {filaFija(f2[2], `${un(tns.unidadesRemisionadas)} unidades por facturar · ${fmtMoney(tns.remisionadoConIva)} con IVA en TNS${tns.remisionesQuitadas ? ` · ${tns.remisionesQuitadas} remisión(es) quitada(s) en Contabilidad` : ""}`)}
                    {[["tela", f2[3], "Valor de la tela en inventario para Kamila (lo escribes tú)"], ["insumos", f2[4], "Valor de los insumos en inventario para Kamila (lo escribes tú)"]].map(([k, f, d]) => (
                      <div key={k} style={{ display: "grid", gridTemplateColumns: GRID, gap: 10, alignItems: "center", padding: "6px 0", borderTop: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums" }}>
                        <div><div style={{ fontWeight: 700, fontSize: 13 }}>{f.concepto.toUpperCase()}</div><div style={{ color: C.slate, fontSize: 11 }}>{d}</div></div>
                        <div style={{ display: "flex", justifyContent: "flex-end" }}><InputMonto valor={manual[k]} etiqueta={f.concepto} onChange={(v) => cambiarManual({ ...manual, [k]: v })} /></div>
                        <div style={{ textAlign: "right", color: C.slate }}>—</div>
                        <div style={{ textAlign: "right", fontWeight: 800 }}>{fmtMoney(f.total)}</div>
                      </div>
                    ))}
                    {filaTotal("TOTAL", cuadre.bloque2)}
                    <div style={{ fontSize: 11.5, color: C.slate, marginTop: 6, minHeight: 16 }}>{guardado}</div>
                  </div>
                </div>
              );
            })()}
            <div style={{ marginTop: 6, borderRadius: 10, padding: "14px 18px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", background: saldoNegativo ? C.redBg : C.greenBg, color: saldoNegativo ? C.red : C.green }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 12.5, letterSpacing: "0.06em" }}>SALDO = TOTAL 1 + TOTAL 2</div>
                <div style={{ fontWeight: 700, fontSize: 13, maxWidth: 520, lineHeight: 1.35, marginTop: 2 }}>
                  {saldoNegativo ? "Lo que debemos supera lo que tenemos." : "Lo que tenemos supera lo que debemos."}
                </div>
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{fmtMoney(cuadre.saldo)}</div>
            </div>
            {tns.avisos.length > 0 && <div style={{ marginTop: 8, padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12 }}>{tns.avisos.map((a, i) => <div key={i}>⚠️ {a}</div>)}</div>}
            {tns.clientesExcluidos.length > 0 && <div style={{ marginTop: 6, fontSize: 11.5, color: C.slate }}>No se cuentan en Colombia (son Venezuela): {tns.clientesExcluidos.join(" · ")}.</div>}
          </div>

          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "14px 18px" }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Listado de lotes por cliente</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
              {["Todos", ...PAISES_KAMILA].map((v) => (
                <button key={v} onClick={() => setVista(v)} style={{ border: `1px solid ${vista === v ? C.ink : C.border}`, background: vista === v ? C.ink : C.white, color: vista === v ? C.white : C.slate, borderRadius: 20, padding: "5px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                  {v === "Todos" ? "Todos" : `Kamila ${v}`}
                </button>
              ))}
            </div>
            <div style={{ overflowX: "auto", maxHeight: "62vh", overflowY: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900, fontVariantNumeric: "tabular-nums" }}>
                <thead style={{ position: "sticky", top: 0, background: C.white }}>
                  <tr>{celdaTh("Pedido", "left")}{celdaTh("Referencia", "left")}{celdaTh("Descripción", "left")}{celdaTh("Lote", "center")}{celdaTh("Situación", "center")}{celdaTh("Unidades")}{celdaTh("Precio")}{celdaTh("Valor listo para facturar")}{celdaTh("Valor pendiente")}</tr>
                </thead>
                <tbody>
                  {paisesVista.map((pais) => {
                    const d = cuadre.paises[pais];
                    const peds = [];
                    d.lotes.forEach((l) => { if (!peds.includes(l.numPed)) peds.push(l.numPed); });
                    return (
                      <Fragment key={pais}>
                        <tr><td colSpan={9} style={{ background: C.ink, color: C.white, fontWeight: 800, fontSize: 12, padding: "8px" }}>Kamila {pais} · {d.lotes.length} lotes · {Math.round(d.unidades).toLocaleString("es-CO")} unidades · {fmtMoney(d.total)} por cortar y despachar</td></tr>
                        {!d.lotes.length && <tr><td colSpan={9} style={{ padding: 14, textAlign: "center", color: C.slate, fontSize: 12 }}>Sin lotes pendientes.</td></tr>}
                        {peds.map((ped) => {
                          const ls = d.lotes.filter((l) => l.numPed === ped);
                          return (
                            <Fragment key={ped}>
                              {ls.map((l, i) => {
                                const et = COLOR_ETAPA_CUADRE[l.etapa];
                                return (
                                  <tr key={i}>
                                    {celdaTd(l.numPed, "left")}{celdaTd(l.ref, "left")}{celdaTd(l.descripcion, "left", { maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis" })}
                                    {celdaTd(l.lote || <span style={{ color: C.slate }}>sin lote</span>, "center")}
                                    {celdaTd(<span style={{ padding: "2px 9px", borderRadius: 20, fontSize: 11, fontWeight: 700, color: et, background: `${et}1f` }}>{l.situacion}</span>, "center")}
                                    {celdaTd(Math.round(l.unidades).toLocaleString("es-CO"))}{celdaTd(fmtMoney(l.precio))}
                                    {celdaTd(l.listo ? fmtMoney(l.valor) : "", "right", { color: C.green, fontWeight: 800 })}{celdaTd(fmtMoney(l.valor))}
                                  </tr>
                                );
                              })}
                              <tr style={{ background: C.canvas, fontWeight: 800 }}>
                                <td colSpan={5} style={{ padding: "7px 8px", fontSize: 12, borderBottom: `1px solid ${C.border}` }}>Total pedido {ped}</td>
                                {celdaTd(Math.round(ls.reduce((a, l) => a + l.unidades, 0)).toLocaleString("es-CO"), "right", { fontWeight: 800 })}
                                {celdaTd("")}
                                {celdaTd(fmtMoney(ls.filter((l) => l.listo).reduce((a, l) => a + l.valor, 0)), "right", { color: C.green, fontWeight: 800 })}
                                {celdaTd(fmtMoney(ls.reduce((a, l) => a + l.valor, 0)), "right", { fontWeight: 800 })}
                              </tr>
                            </Fragment>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ fontSize: 11.5, color: C.slate, lineHeight: 1.5 }}>
            El saldo a favor sale del Estado de Cuenta (Venezuela + Segundas Reprogramación); el saldo y lo remisionado de Kamila Colombia, de los Excel de TNS de Contabilidad (cartera y remisiones), así que están al día solo si esos Excel lo están.
            «Valor listo para facturar» es lo ya producido; lo demás sigue en producción o sin cortar (sin lote). Lo despachado se descuenta de los lotes más antiguos primero (Busint no dice de qué lote sale cada factura).
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
            <Btn variant="secondary" onClick={consultar} disabled={cargando}>🔄 Actualizar</Btn>
            <Btn disabled={bajando} onClick={async () => { setBajando(true); try { await exportarCuadreKamilaExcel(cuadre); } catch (e) { setError("No se pudo generar el Excel: " + (e?.message || e)); } setBajando(false); }}>⬇ Descargar Excel</Btn>
          </div>
        </div>
      )}
    </Modal>
  );
}
// ─── ESTADO DE CUENTA KAMILA GROUP ──────────────────────────────────────────
// KAMILA GROUP despacha por dos destinos (Venezuela y Dubo) que en Bodega
// viven en colecciones totalmente separadas — esta vista los junta en un
// solo estado de cuenta consolidado, sin tocar cómo se guardan. Colombia
// queda fuera a propósito (destino aparte, no es KAMILA GROUP).
// Saldo = Total Despachado (Venezuela + Dubo) − (Abonos Venezuela + Saldo
// Yuliana). Yuliana es la cuenta que de verdad mueve la plata de Dubo — los
// Abonos Dubo (la pestaña "Abonos" dentro del destino Dubo) NO entran acá.
function EstadoCuentaKamilaView({ data, puedeCuadre }) {
  const [verCuadre, setVerCuadre] = useState(false);
  const { despachosVenezuela, despachosDubo, abonosVenezuela, yulianaVenezuela, loading } = data;
  const movimientos = useMemo(() => {
    if (loading) return [];
    const contables = (lista, destino) =>
      lista
        .filter((d) => d.estado === "aprobado" || d.estado === "historico")
        .map((d) => ({
          tipo: "despacho",
          destino,
          fecha: d.fecha || "",
          monto: d.totalDespacho || 0,
          detalle: d.numero || d.numControl || "—",
          id: `${destino}-desp-${d.id}`,
        }));
    const abonosLista = (lista, destino) =>
      lista.map((a) => ({
        tipo: "abono",
        destino,
        fecha: a.fecha || "",
        monto: Number(a.monto) || 0,
        detalle: a.concepto || "Abono",
        id: `${destino}-abono-${a.id}`,
      }));
    // Cada entrada de Yuliana se convierte en un "abono" contra Dubo: un
    // depósito resta del saldo (como cualquier abono), y una salida/anticipo
    // hace lo contrario, así que entra con el monto en negativo — así el
    // saldo corrido de la tabla y el KPI "Abonado" quedan matemáticamente
    // correctos sin inventar un tercer tipo de movimiento.
    const yulianaLista = (lista) =>
      lista.map((e) => {
        const monto = Number(e.monto) || 0;
        return {
          tipo: "abono",
          destino: "Dubo",
          fecha: e.fecha || "",
          monto: e.tipo === "salida" ? -monto : monto,
          detalle: e.concepto || (e.tipo === "salida" ? "Salida Yuliana" : "Depósito Yuliana"),
          id: `yuliana-${e.id}`,
        };
      });
    const todos = [
      ...contables(despachosVenezuela, "Venezuela"),
      ...contables(despachosDubo, "Dubo"),
      ...abonosLista(abonosVenezuela, "Venezuela"),
      ...yulianaLista(yulianaVenezuela),
    ];
    todos.sort((a, b) => (a.fecha || "").localeCompare(b.fecha || ""));
    let saldo = 0;
    return todos.map((m) => {
      saldo += m.tipo === "despacho" ? m.monto : -m.monto;
      return { ...m, saldoCorrido: saldo };
    });
  }, [despachosVenezuela, despachosDubo, abonosVenezuela, yulianaVenezuela, loading]);
  const porDestino = (dest) => {
    const desp = movimientos.filter((m) => m.tipo === "despacho" && m.destino === dest).reduce((s, m) => s + m.monto, 0);
    const abo = movimientos.filter((m) => m.tipo === "abono" && m.destino === dest).reduce((s, m) => s + m.monto, 0);
    return { despachado: desp, abonado: abo, saldo: desp - abo };
  };
  const ve = porDestino("Venezuela");
  const du = porDestino("Dubo");
  const totalDespachado = ve.despachado + du.despachado;
  const totalAbonado = ve.abonado + du.abonado;
  const saldo = ve.saldo + du.saldo;
  if (loading) {
    return <div style={{ color: C.slate, fontSize: 13 }}>Cargando estado de cuenta...</div>;
  }
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 20, flexWrap: "wrap", gap: 10 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 16, color: C.ink }}>🧾 Estado de Cuenta — KAMILA GROUP</div>
          <div style={{ fontSize: 12, color: C.slate, marginTop: 2 }}>Consolidado {etiquetaDestino("Venezuela")} + {etiquetaDestino("Dubo")} (Colombia no se incluye)</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {puedeCuadre && <Btn variant="ghost" onClick={() => setVerCuadre(true)}>⚖️ Cuadre por despachar</Btn>}
          <Btn onClick={() => exportarEstadoCuentaKamilaExcel(movimientos, { saldoVenezuela: ve.saldo, saldoDubo: du.saldo, saldoTotal: saldo })}>⬇ Descargar Excel</Btn>
        </div>
      </div>
      {verCuadre && <CuadreKamilaModal saldoTotal={saldo} onClose={() => setVerCuadre(false)} />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: 12 }}>
        <KPI icon="🚚" label="Total Despachado" value={fmtMoney(totalDespachado)} color={C.blue} bg={C.blueBg} sub={`${etiquetaDestino("Venezuela")} + ${etiquetaDestino("Dubo")}`} />
        <KPI icon="💵" label="Total Abonado" value={fmtMoney(totalAbonado)} color={C.green} bg={C.greenBg} sub={`Abonos ${etiquetaDestino("Venezuela")} + Yuliana`} />
        <KPI icon="⚖️" label="Saldo Total" value={fmtMoney(saldo)} color={saldo > 0 ? C.red : C.green} bg={saldo > 0 ? C.redBg : C.greenBg} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 12, marginBottom: 24 }}>
        <KPI icon="📈" label={`Saldo ${etiquetaDestino("Venezuela")}`} value={fmtMoney(ve.saldo)} color={ve.saldo > 0 ? C.red : C.green} bg={ve.saldo > 0 ? C.redBg : C.greenBg} sub={`Despachado ${fmtMoney(ve.despachado)} · Abonado ${fmtMoney(ve.abonado)}`} />
        <KPI icon="📦" label={`Saldo ${etiquetaDestino("Dubo")}`} value={fmtMoney(du.saldo)} color={du.saldo > 0 ? C.red : C.green} bg={du.saldo > 0 ? C.redBg : C.greenBg} sub={`Despachado ${fmtMoney(du.despachado)} · Yuliana ${fmtMoney(du.abonado)}`} />
      </div>
      <div style={{ background: C.white, borderRadius: 12, border: `1px solid ${C.border}`, overflow: "hidden" }}>
        <div style={{ display: "grid", gridTemplateColumns: "100px 90px 1fr 130px 130px 140px", gap: 8, padding: "10px 16px", background: C.canvas, fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: "0.04em" }}>
          <div>Fecha</div>
          <div>Destino</div>
          <div>Detalle</div>
          <div style={{ textAlign: "right" }}>Despachado</div>
          <div style={{ textAlign: "right" }}>Abonado</div>
          <div style={{ textAlign: "right" }}>Saldo</div>
        </div>
        {!movimientos.length && (
          <div style={{ padding: 24, textAlign: "center", color: C.slate, fontSize: 13 }}>No hay movimientos todavía.</div>
        )}
        {movimientos.map((m) => (
          <div
            key={m.id}
            style={{ display: "grid", gridTemplateColumns: "100px 90px 1fr 130px 130px 140px", gap: 8, padding: "10px 16px", borderTop: `1px solid ${C.border}`, fontSize: 12, color: C.ink, alignItems: "center" }}
          >
            <div>{fmtFechaISO(m.fecha)}</div>
            <div>
              <span
                style={{
                  padding: "2px 8px",
                  borderRadius: 20,
                  fontSize: 10,
                  fontWeight: 700,
                  background: m.destino === "Venezuela" ? C.violetBg : C.amberBg,
                  color: m.destino === "Venezuela" ? C.violet : C.amber,
                }}
              >
                {etiquetaDestino(m.destino)}
              </span>
            </div>
            <div>{m.tipo === "despacho" ? `Despacho ${m.detalle}` : m.detalle}</div>
            <div style={{ textAlign: "right", color: C.blue, fontWeight: 700 }}>{m.tipo === "despacho" ? fmtMoney(m.monto) : ""}</div>
            <div style={{ textAlign: "right", color: C.green, fontWeight: 700 }}>{m.tipo === "abono" ? fmtMoney(m.monto) : ""}</div>
            <div style={{ textAlign: "right", fontWeight: 800, color: m.saldoCorrido > 0 ? C.red : C.green }}>{fmtMoney(m.saldoCorrido)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
// ─── RAÍZ DEL MÓDULO ────────────────────────────────────────────────────────
// Destinos de despacho — cada uno con sus propios datos, completamente
// separados (colección "despachos"+destino y "abonos"+destino en
// Firestore), como si fueran bodegas distintas que comparten la misma app.
// Para agregar un destino nuevo más adelante, solo hay que agregarlo acá.
const DESTINOS_BODEGA = ["Venezuela", "Dubo", "Colombia"];
// Firestore no acepta tildes/espacios como parte "limpia" de un nombre de
// colección aunque técnicamente los permite — se usa una versión sin tildes
// para el nombre real de la colección, pero el label que ve el usuario sí
// puede llevar tilde si algún destino la necesita.
function slugDestino(destino) {
  return String(destino || "Venezuela")
    .normalize("NFD")
    .replace(new RegExp("[\\u0300-\\u036f]", "g"), "");
}
// (2026-08-26) El VALOR interno de cada destino sigue siendo "Venezuela" /
// "Dubo" (así se llaman las colecciones en Firestore y así vive todo el
// histórico ya guardado — no se puede cambiar sin migrar datos) pero el
// usuario pidió que la ETIQUETA que se ve en pantalla cambie: "Venezuela"
// ahora se muestra como "Proyección Reprogramación" y "Dubo" como "Segundas
// Reprogramación". Esta función centraliza esa traducción para no repetirla
// por todo el archivo — se usa solo al MOSTRAR texto, nunca para comparar
// ni para armar nombres de colección.
function etiquetaDestino(destino) {
  if (destino === "Venezuela") return "Proyección Reprogramación";
  if (destino === "Dubo") return "Segundas Reprogramación";
  return destino;
}
function DespachoYSaldoView({ currentUser, puedeAprobarDespacho, canAccessContabilidad, soloLecturaBodega, onVolver, onLogout }) {
  const [subView, setSubView] = useState("dashboard");
  const [destino, setDestino] = useState("Venezuela");
  const [despachos, setDespachos] = useState([]);
  const [abonos, setAbonos] = useState([]);
  const [saldoYuliana, setSaldoYuliana] = useState([]);
  const [pinEdicion, setPinEdicion] = useState("");
  const [loading, setLoading] = useState(true);
  // (2026-11-17) Si Firestore niega la lectura (p. ej. un usuario Cliente sin acceso a este destino), antes la pantalla se quedaba
  // en «Cargando Bodega…» para siempre; ahora muestra el motivo y deja reintentar.
  const [errorCarga, setErrorCarga] = useState("");
  const [reintentoCarga, setReintentoCarga] = useState(0);
  const [estadoKamila, setEstadoKamila] = useState({ despachosVenezuela: [], despachosDubo: [], abonosVenezuela: [], yulianaVenezuela: [], loading: true });
  const coleccionDespachos = `despachos${slugDestino(destino)}`;
  const coleccionAbonos = `abonos${slugDestino(destino)}`;
  const coleccionSaldoYuliana = `cuentaYuliana${slugDestino(destino)}`;
  // Se vuelve a suscribir cada vez que cambia el destino — cada uno tiene su
  // propia colección en Firestore, así que hay que soltar los listeners
  // viejos y abrir los nuevos (por eso [destino] en las dependencias).
  useEffect(() => {
    setLoading(true);
    setErrorCarga("");
    const falloCarga = (err) => {
      const sinPermiso = err?.code === "permission-denied";
      setErrorCarga(sinPermiso ? "No tienes permiso para ver los datos de este destino. Pide a un administrador que revise tu perfil (rol y clientes asociados)." : `No se pudieron cargar los datos: ${err?.message || err}`);
      setLoading(false);
    };
    const unsubDespachos = onSnapshot(collection(db, coleccionDespachos), (snap) => {
      setDespachos(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      setLoading(false);
    }, falloCarga);
    const unsubAbonos = onSnapshot(collection(db, coleccionAbonos), (snap) => {
      setAbonos(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    }, falloCarga);
    const unsubSaldoYuliana = onSnapshot(collection(db, coleccionSaldoYuliana), (snap) => {
      setSaldoYuliana(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    }, falloCarga);
    const unsubConfig = onSnapshot(doc(db, "bodega_config", "main"), (snap) => {
      setPinEdicion(snap.exists() ? snap.data()?.pinEdicion || "" : "");
    });
    return () => {
      unsubDespachos();
      unsubAbonos();
      unsubSaldoYuliana();
      unsubConfig();
    };
  }, [coleccionDespachos, coleccionAbonos, coleccionSaldoYuliana, reintentoCarga]);
  // Estado de Cuenta KAMILA GROUP: junta Venezuela + Dubo en una sola vista,
  // sin importar qué destino esté elegido en el selector de arriba. Solo se
  // suscribe mientras esa pestaña está abierta, para no leer 4 colecciones
  // extra todo el tiempo si nadie la está mirando.
  useEffect(() => {
    if (subView !== "estadoCuentaKamila") return;
    setEstadoKamila((s) => ({ ...s, loading: true }));
    // El saldo Kamila resta Abonos Venezuela + Saldo Yuliana (la cuenta
    // Yuliana de Venezuela) — Abonos Dubo ya NO entra en esta cuenta, por
    // eso aquí se suscribe "cuentaYulianaVenezuela" en vez de "abonosDubo".
    let cargados = { dv: false, dd: false, av: false, yv: false };
    function marcarCargado(clave) {
      cargados = { ...cargados, [clave]: true };
      if (cargados.dv && cargados.dd && cargados.av && cargados.yv) {
        setEstadoKamila((s) => ({ ...s, loading: false }));
      }
    }
    const unsubDV = onSnapshot(collection(db, "despachosVenezuela"), (snap) => {
      setEstadoKamila((s) => ({ ...s, despachosVenezuela: snap.docs.map((d) => ({ ...d.data(), id: d.id })) }));
      marcarCargado("dv");
    });
    const unsubDD = onSnapshot(collection(db, "despachosDubo"), (snap) => {
      setEstadoKamila((s) => ({ ...s, despachosDubo: snap.docs.map((d) => ({ ...d.data(), id: d.id })) }));
      marcarCargado("dd");
    });
    const unsubAV = onSnapshot(collection(db, "abonosVenezuela"), (snap) => {
      setEstadoKamila((s) => ({ ...s, abonosVenezuela: snap.docs.map((d) => ({ ...d.data(), id: d.id })) }));
      marcarCargado("av");
    });
    const unsubYV = onSnapshot(collection(db, "cuentaYulianaVenezuela"), (snap) => {
      setEstadoKamila((s) => ({ ...s, yulianaVenezuela: snap.docs.map((d) => ({ ...d.data(), id: d.id })) }));
      marcarCargado("yv");
    });
    return () => { unsubDV(); unsubDD(); unsubAV(); unsubYV(); };
  }, [subView]);
  async function guardarPinEdicion(pin) {
    setPinEdicion(pin);
    await fsSave("bodega_config", "main", { pinEdicion: pin });
  }
  // Borrar un despacho por completo (histórico o aprobado) — solo
  // Administración puede hacerlo, se valida además al mostrar el botón en
  // DetalleDespachoModal.
  async function eliminarDespacho(id) {
    setDespachos((ds) => ds.filter((d) => d.id !== id));
    await fsDelete(coleccionDespachos, id);
  }
  const isAdmin = !!currentUser?.isAdmin;
  // Usuario de "solo lectura" (típicamente rol Cliente): ve todo el
  // historial completo igual que Contabilidad — no solo lo que él mismo
  // montó — pero no puede aprobar, editar, montar despachos nuevos ni tocar
  // abonos. Se activa pasando soloLecturaBodega desde src/App.js (hoy: rol
  // exactamente "Cliente").
  const soloLectura = !!soloLecturaBodega && !isAdmin;
  // Etapa 2 del despacho (revisar cantidades, poner precio/dcto y aprobar)
  // la hace Contabilidad. Se deja también el permiso "aprobarDespacho" por
  // compatibilidad, para no quitarle acceso a nadie que ya lo tuviera.
  const puedeAprobar = isAdmin || !!canAccessContabilidad || !!puedeAprobarDespacho;
  // Agregar/borrar abonos queda reservado a Administración o a quien tenga
  // acceso al módulo Contabilidad — el resto de usuarios de Bodega solo ve
  // el registro y el total, no puede editarlo.
  const puedeEditarAbonos = isAdmin || !!canAccessContabilidad;
  // Quién puede editar un despacho que ya existe: Administración siempre;
  // Bodega solo lo suyo (se valida por creadoPor en cada despacho); el resto
  // (Contabilidad) puede pedir el código de edición. Un usuario de solo
  // lectura NUNCA cae en "esBodegaSolo" (que filtra el historial a "solo lo
  // mío") — ve todo, como Contabilidad, pero sin ninguno de sus permisos de
  // edición (esContabilidad sigue en false para él).
  const esContabilidad = !isAdmin && puedeAprobar;
  const esBodegaSolo = !isAdmin && !esContabilidad && !soloLectura;
  const pendientesCount = despachos.filter((d) => d.estado === "montado").length;
  const NAV = [
    { id: "dashboard", icon: "◉", label: "Inicio" },
    // Montar Despacho no aplica para un usuario de solo lectura.
    ...(soloLectura ? [] : [{ id: "montar", icon: "📝", label: "Montar Despacho" }]),
    ...(puedeAprobar ? [{ id: "aprobar", icon: "✅", label: "Por Aprobar", badge: pendientesCount }] : []),
    { id: "historial", icon: "🕘", label: "Historial" },
    { id: "abonos", icon: "💵", label: "Abonos" },
    // Saldo Yuliana y Estado de Cuenta Kamila son cuentas propias de
    // Venezuela — no aplican en la pestaña Dubo, así que se ocultan ahí.
    ...(destino === "Dubo" ? [] : [{ id: "saldoYuliana", icon: "🧾", label: "Saldo Yuliana" }]),
    ...(destino !== "Dubo" && (isAdmin || puedeEditarAbonos || soloLectura) ? [{ id: "estadoCuentaKamila", icon: "📊", label: "Estado de Cuenta Kamila" }] : []),
    ...(isAdmin ? [{ id: "importar", icon: "⬆️", label: "Importar Histórico" }] : []),
    ...(isAdmin ? [{ id: "codigo", icon: "🔐", label: "Código Edición" }] : []),
  ];
  if (errorCarga) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.canvas, padding: 24 }}>
        <div style={{ textAlign: "center", maxWidth: 460 }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>🔒</div>
          <div style={{ color: C.ink, fontWeight: 700, marginBottom: 8 }}>No se pudo abrir Bodega</div>
          <div style={{ color: C.slate, fontSize: 14, marginBottom: 16 }}>{errorCarga}</div>
          <button type="button" onClick={() => setReintentoCarga((n) => n + 1)} style={{ padding: "9px 18px", borderRadius: 8, border: `1.5px solid ${C.border}`, background: C.white, color: C.ink, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>Reintentar</button>
        </div>
      </div>
    );
  }
  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.canvas }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>📦</div>
          <div style={{ color: C.slate }}>Cargando Bodega...</div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ minHeight: "100vh", background: C.canvas, fontFamily: "'Inter',-apple-system,sans-serif", display: "flex" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      <div style={{ width: 220, background: C.ink, padding: "24px 14px", display: "flex", flexDirection: "column", flexShrink: 0 }}>
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: C.white }}>📦 Bodega</div>
          <div style={{ fontSize: 10, color: C.seam, marginTop: 2, letterSpacing: "0.1em", textTransform: "uppercase" }}>Despachos</div>
          <select
            value={destino}
            onChange={(e) => { setDestino(e.target.value); setSubView("dashboard"); }}
            style={{ marginTop: 8, width: "100%", padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(200,184,162,0.35)", background: "#2A2A45", color: C.white, fontSize: 12, fontWeight: 700, fontFamily: "inherit", outline: "none", cursor: "pointer" }}
          >
            {DESTINOS_BODEGA.map((d) => (
              <option key={d} value={d} style={{ color: C.ink }}>{etiquetaDestino(d)}</option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: "#2A2A45", borderRadius: 10, marginBottom: 16 }}>
          <div style={{ width: 32, height: 32, borderRadius: "50%", background: `linear-gradient(135deg,${C.seam},#9E8870)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 800, color: C.ink, flexShrink: 0 }}>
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
                style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "9px 12px", border: "none", borderRadius: 8, cursor: "pointer", background: active ? "#C8B8A2" : "transparent", color: active ? C.ink : "#8888AA", fontWeight: active ? 800 : 500, fontSize: 13, textAlign: "left" }}
              >
                <span style={{ fontSize: 14 }}>{item.icon}</span>
                <span style={{ flex: 1 }}>{item.label}</span>
                {!!item.badge && (
                  <span style={{ background: C.red, color: C.white, borderRadius: 20, fontSize: 10, fontWeight: 800, padding: "1px 6px" }}>{item.badge}</span>
                )}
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
          <h1 style={{ margin: "0 0 20px", fontSize: 20, fontWeight: 900, color: C.ink }}>
            {NAV.find((n) => n.id === subView)?.label || ""}
            {subView !== "estadoCuentaKamila" && <span style={{ fontSize: 13, fontWeight: 700, color: C.slate, marginLeft: 10 }}>· {etiquetaDestino(destino)}</span>}
          </h1>
          {subView === "dashboard" && <DashboardBodegaView despachos={despachos} abonos={abonos} />}
          {subView === "montar" && <MontarDespachoView despachos={despachos} currentUser={currentUser} coleccionDespachos={coleccionDespachos} destino={destino} onGuardado={() => setSubView("dashboard")} />}
          {subView === "aprobar" && puedeAprobar && <PorAprobarView despachos={despachos} currentUser={currentUser} puedeAprobar={puedeAprobar} coleccionDespachos={coleccionDespachos} destino={destino} />}
          {subView === "historial" && (
            <HistorialView
              despachos={despachos}
              currentUser={currentUser}
              isAdmin={isAdmin}
              esContabilidad={esContabilidad}
              esBodegaSolo={esBodegaSolo}
              pinEdicion={pinEdicion}
              onEliminar={eliminarDespacho}
              coleccionDespachos={coleccionDespachos}
            />
          )}
          {subView === "abonos" && <AbonosView abonos={abonos} currentUser={currentUser} puedeEditar={puedeEditarAbonos} coleccionAbonos={coleccionAbonos} />}
          {subView === "saldoYuliana" && (
            <SaldoYulianaView entradas={saldoYuliana} currentUser={currentUser} puedeEditar={puedeEditarAbonos} coleccionSaldoYuliana={coleccionSaldoYuliana} />
          )}
          {subView === "estadoCuentaKamila" && (isAdmin || puedeEditarAbonos || soloLectura) && <EstadoCuentaKamilaView data={estadoKamila} puedeCuadre={!soloLectura} />}
          {subView === "importar" && isAdmin && (
            <ImportarHistoricoView
              currentUser={currentUser}
              despachosExistentes={despachos}
              abonosExistentes={abonos}
              coleccionDespachos={coleccionDespachos}
              coleccionAbonos={coleccionAbonos}
              destino={destino}
            />
          )}
          {subView === "codigo" && isAdmin && <CodigoEdicionView pinActual={pinEdicion} onGuardar={guardarPinEdicion} />}
        </div>
      </div>
    </div>
  );
}

// ─── Estado de Despacho: bitácora de bodega para los lotes ya Aprobados en
// Dado por Cumplido (Contabilidad) -- transportador, guía, cantidad
// despachada, sacrificios (prendas que no se pudieron fabricar), segundas
// (con desperfecto) y cobros a trabajadores, agrupados en un Despacho con
// consecutivo propio (AAAA-MM-DD-#### que nunca se reinicia, ni siquiera
// entre días distintos). Vive en Bodega porque es Contabilidad -- que ya
// tiene acceso a este módulo -- quien la diligencia. Lee y escribe la
// misma colección "dado_por_cumplido_lotes" que ya usa Contabilidad, y una
// colección nueva "bodega_despachos" para los despachos. No tiene nada que
// ver con los despachos a Venezuela/Dubo/Colombia de DespachoYSaldoView --
// por eso vive aparte, elegible desde el hub.
//
// (2026-09-10, a pedido de Fredy) formEnvio nacia vacio cada vez -- si
// alguien (p.ej. Contabilidad en Despachos Generales) ya habia guardado
// cantidadDespachadaBodega/sacrificios/segundas/cobrosBodega en el lote,
// esta pantalla no los mostraba, y si Jesus marcaba el despacho como
// enviado sin volver a escribirlos, se guardaban en blanco/0 encima de lo
// que ya habia. Esta funcion siempre recupera primero lo que ya esta en
// el lote, y solo usa el valor local si el usuario lo toco en esta sesion.
// (2026-11-06, a pedido de Fredy) Bodega guarda el arreglo completo `cobrosBodega` con la copia que cargó al abrir el
// formulario; si Nómina marcó un cobro como "cobrado" después de abrirlo, al guardar se borraba la marca y el cobro "se volvía
// a activar". Ahora, al guardar, se lee el lote FRESCO y se conserva la marca de los cobros que sigan siendo los mismos.
function conservarMarcasCobrado(cobrosNuevos, cobrosActuales) {
  const clave = (c) => [c.trabajadorId, String(c.tipo || "").trim(), Number(c.valor) || 0, Number(c.cantidad) || 0, c.fecha || ""].join("|");
  const usados = new Set();
  return cobrosNuevos.map((n) => {
    if (n.cobrado === true) return n;
    const idx = (cobrosActuales || []).findIndex((a, i) => !usados.has(i) && a.cobrado === true && clave(a) === clave(n));
    if (idx === -1) return n;
    usados.add(idx);
    const a = cobrosActuales[idx];
    return { ...n, cobrado: true, ...(a.periodoIdCobrado ? { periodoIdCobrado: a.periodoIdCobrado } : {}) };
  });
}
function datosEnvioLote(l, formEnvio) {
  const local = formEnvio[l.id] || {};
  return {
    cantidadDespachadaBodega: local.cantidadDespachadaBodega !== undefined ? local.cantidadDespachadaBodega : (l.cantidadDespachadaBodega ?? ""),
    sacrificios: local.sacrificios !== undefined ? local.sacrificios : (l.sacrificios ?? ""),
    segundas: local.segundas !== undefined ? local.segundas : (l.segundas ?? ""),
    cobroPlanta: local.cobroPlanta !== undefined ? local.cobroPlanta : (l.cobroPlanta ?? ""),
    cobros: local.cobros !== undefined ? local.cobros : (l.cobrosBodega || []).map((c) => ({ ...c })),
  };
}
function EstadoDespachoView({ onVolver, onLogout, puedeRevertirDespacho }) {
  const [lotes, setLotes] = useState([]);
  const [trabajadores, setTrabajadores] = useState([]);
  const [despachos, setDespachos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [vista, setVista] = useState("porEnviar");
  const [formEnvio, setFormEnvio] = useState({});
  const [fechaRecepcionPorDespacho, setFechaRecepcionPorDespacho] = useState({});
  const [guardandoId, setGuardandoId] = useState(null);
  const [vaciando, setVaciando] = useState(false);
  // (2026-09-14, a pedido de Fredy) "Enviados" colapsado: cada despacho se
  // ve solo con su fecha, y se abre con clic para ver el detalle completo
  // (antes se veia siempre todo expandido, se sentia muy cargado).
  const [despachoAbiertoId, setDespachoAbiertoId] = useState(null);
  // (2026-09-14, a pedido de Fredy) Filtros del Historial (recibidos): la
  // lista solo crece con el tiempo, asi que se puede buscar por lote o
  // cliente, acotar por rango de fecha, y elegir ver solo Enviados o solo
  // Recibidos en vez de todo mezclado.
  const [histBusqueda, setHistBusqueda] = useState("");
  const [histDesde, setHistDesde] = useState("");
  const [histHasta, setHistHasta] = useState("");
  const [histEstado, setHistEstado] = useState("todos");
  // (2026-09-14, a pedido de Fredy) El Historial ya tiene 810+ lotes y solo
  // va a seguir creciendo -- en vez de listas de tarjetas, se muestra como
  // tabla compacta, ordenable, y por defecto solo se cargan los ultimos 30
  // dias (con "Cargar mas" para el resto) en vez de todo de una vez.
  const [histRangoDias, setHistRangoDias] = useState(30);
  const [histSortKey, setHistSortKey] = useState("fecha");
  const [histSortDir, setHistSortDir] = useState(-1);
  const [histVisibles, setHistVisibles] = useState(50);
  // (2026-09-14, a pedido de Fredy) Detalle completo del lote al hacer
  // clic en una fila del Historial -- la tabla es compacta a proposito,
  // asi que lo que no cabe ahi (transportador, guia, codigo de despacho,
  // cant. cortada, cobros) se ve en este modal.
  const [loteDetalle, setLoteDetalle] = useState(null);
  const [revirtiendoLoteId, setRevirtiendoLoteId] = useState(null);

  // (2026-09-09, rediseño a pedido de Fredy) Panel de "Crear despacho":
  // antes, "Nuevo despacho" solo generaba un código vacío y uno lo dejaba
  // "activo" -- después ibas lote por lote en "Por enviar" repitiendo
  // transportador/guía cada vez. Ahora el despacho se arma ANTES: eliges
  // acá los lotes (de un solo cliente, agrupados para encontrarlos rápido)
  // y escribes transportador/guía (y N° de factura si ya lo tienes) una
  // sola vez -- esos lotes quedan reservados a ese despacho, listos para
  // completarles cantidad despachada/sacrificios/segundas en "Por enviar".
  const [mostrarCrearDespacho, setMostrarCrearDespacho] = useState(false);
  const [loteSeleccionIds, setLoteSeleccionIds] = useState([]);
  const [transportadorNuevo, setTransportadorNuevo] = useState("");
  const [guiaNuevo, setGuiaNuevo] = useState("");
  const [facturaNuevo, setFacturaNuevo] = useState("");
  const [creandoDespacho, setCreandoDespacho] = useState(false);

  // (2026-09-09, a pedido de Fredy) Catálogo de transportadoras -- antes
  // "Transportador" era texto libre y cada quien lo escribía distinto
  // (p.ej. "Envia" vs "Envía" vs "ENVIA"). Ahora se elige de una lista
  // guardada en Firestore (bodega_transportadoras), con opción de agregar
  // una nueva ahí mismo si no está.
  const [transportadoras, setTransportadoras] = useState([]);
  const [mostrarNuevaTransportadora, setMostrarNuevaTransportadora] = useState(false);
  const [nombreTransportadoraNueva, setNombreTransportadoraNueva] = useState("");
  const [guardandoTransportadora, setGuardandoTransportadora] = useState(false);

  // (2026-09-15, a pedido de Fredy) "Forzar ejecución" de la subida a
  // Dropbox de la Bitácora de Despachos -- normalmente corre sola todos los
  // días a las 6am, este botón es para probar sin esperar a esa hora (solo
  // admin -- el backend también lo valida con verificarLlamadorEsAdmin).
  const [subiendoDropbox, setSubiendoDropbox] = useState(false);
  async function subirBitacoraADropboxAhora() {
    setSubiendoDropbox(true);
    try {
      const llamar = httpsCallable(functionsClient, "exportarBitacoraDespachosADropboxAhora");
      const resp = await llamar();
      const d = resp.data || {};
      alert(`Listo — se subió la bitácora a Dropbox con ${d.totalLotes ?? 0} lote(s).`);
    } catch (err) {
      alert("No se pudo subir la bitácora a Dropbox: " + (err?.message || err));
    } finally {
      setSubiendoDropbox(false);
    }
  }

  useEffect(() => {
    const unsubLotes = onSnapshot(collection(db, "dado_por_cumplido_lotes"), (snap) => {
      setLotes(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      setLoading(false);
    });
    const unsubTrabajadores = onSnapshot(collection(db, "nomina_trabajadores"), (snap) => {
      setTrabajadores(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    const unsubDespachos = onSnapshot(collection(db, "bodega_despachos"), (snap) => {
      setDespachos(snap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => (b.codigo || "").localeCompare(a.codigo || "")));
    });
    const unsubTransportadoras = onSnapshot(collection(db, "bodega_transportadoras"), (snap) => {
      setTransportadoras(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => {
      unsubLotes();
      unsubTrabajadores();
      unsubDespachos();
      unsubTransportadoras();
    };
  }, []);

  const aprobados = lotes.filter((l) => l.estado === "aprobado").sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  // Ahora un lote pasa primero por "sin despacho" (recién aprobado, todavía
  // sin organizar), luego por "por enviar" (ya tiene despacho -- código,
  // cliente, transportador, guía -- pero le falta completar cantidad
  // despachada/sacrificios/segundas y marcarse enviado), y de ahí a
  // enviado/recibido como antes.
  const sinDespacho = aprobados.filter((l) => !l.despachoId && !l.estadoEnvio);
  const porEnviar = aprobados.filter((l) => l.despachoId && (!l.estadoEnvio || l.estadoEnvio === "pendiente"));
  // (2026-09-10, a pedido de Fredy) "Enviados" se habia vuelto un listado
  // que solo crecia (812 lotes acumulados desde siempre) porque nadie
  // marcaba "recibido". En vez de reescribir cientos de documentos viejos,
  // se archivan por fecha de corte: todo lo enviado hasta esta fecha se ve
  // directo en Historial (antes "Recibidos"); de ahi en adelante,
  // "Enviados" solo tiene lo que de verdad sigue en camino, y pasa a
  // Historial en cuanto se marca como recibido (como ya funcionaba).
  const CORTE_HISTORIAL_ENVIOS = "2026-09-09";
  const enviados = aprobados.filter((l) => l.estadoEnvio === "enviado" && (l.fechaEnvio || "") > CORTE_HISTORIAL_ENVIOS);
  const recibidos = aprobados
    .filter((l) => l.estadoEnvio === "recibido" || (l.estadoEnvio === "enviado" && (l.fechaEnvio || "") <= CORTE_HISTORIAL_ENVIOS))
    .sort((a, b) => (b.fechaRecibido || b.fechaEnvio || "").localeCompare(a.fechaRecibido || a.fechaEnvio || ""));
  const histDesdeEfectivo = histDesde || (histRangoDias > 0 ? fechaMenosDias(histRangoDias) : "");
  // (2026-11-19, a pedido de Fredy) La remisión (campo «N° de remisión / factura»
  // del despacho) se lee del despacho al que pertenece el lote.
  const remisionDeLote = (l) => {
    const d = l?.despachoId ? despachos.find((x) => x.id === l.despachoId) : null;
    return String(d?.numeroFactura || "").trim();
  };
  const recibidosFiltrados = recibidos.filter((l) => {
    if (histEstado !== "todos" && l.estadoEnvio !== histEstado) return false;
    const fechaRef = l.fechaRecibido || l.fechaEnvio || l.fecha || "";
    if (histDesdeEfectivo && fechaRef < histDesdeEfectivo) return false;
    if (histHasta && fechaRef > histHasta) return false;
    if (histBusqueda.trim()) {
      const q = histBusqueda.trim().toLowerCase();
      const enLote = String(l.numLote || "").toLowerCase().includes(q);
      const enCliente = (l.cliente || "").toLowerCase().includes(q);
      const enReferencia = (l.referencia || "").toLowerCase().includes(q);
      // (2026-10-03, a pedido de Fredy) La referencia tambien se compara
      // sin guiones, para que "978002" y "97-8002" encuentren lo mismo.
      const qRefNorm = normalizarRefComparacion(histBusqueda);
      const enReferenciaSinGuion = qRefNorm && normalizarRefComparacion(l.referencia).includes(qRefNorm);
      const enRemision = remisionDeLote(l).toLowerCase().includes(q);
      if (!enLote && !enCliente && !enReferencia && !enReferenciaSinGuion && !enRemision) return false;
    }
    return true;
  });
  const recibidosOrdenados = [...recibidosFiltrados].sort((a, b) => {
    if (histSortKey === "numLote") return histSortDir * (Number(a.numLote) - Number(b.numLote));
    const fa = a.fechaRecibido || a.fechaEnvio || a.fecha || "";
    const fb = b.fechaRecibido || b.fechaEnvio || b.fecha || "";
    return histSortDir * fa.localeCompare(fb);
  });
  const recibidosVisibles = recibidosOrdenados.slice(0, histVisibles);

  // Un despacho es de un solo cliente -- en cuanto se marca el primer
  // lote, los demás clientes quedan bloqueados en el panel de selección.
  const clienteSeleccionado = loteSeleccionIds.length ? (sinDespacho.find((l) => l.id === loteSeleccionIds[0])?.cliente || "(sin cliente)") : null;
  const gruposSinDespachoPorCliente = new Map();
  sinDespacho.forEach((l) => {
    const cliente = l.cliente || "(sin cliente)";
    if (!gruposSinDespachoPorCliente.has(cliente)) gruposSinDespachoPorCliente.set(cliente, []);
    gruposSinDespachoPorCliente.get(cliente).push(l);
  });

  function alternarSeleccionLote(loteId) {
    setLoteSeleccionIds((ids) => (ids.includes(loteId) ? ids.filter((id) => id !== loteId) : [...ids, loteId]));
  }

  // Agrupa una lista de lotes por despacho -- para "Por enviar" y
  // "Enviados", que ahora se muestran por despacho (con sus datos:
  // cliente/transportador/guía/factura) en vez de una lista plana de
  // lotes sueltos.
  function agruparPorDespacho(listaLotes) {
    const grupos = new Map();
    listaLotes.forEach((l) => {
      if (!grupos.has(l.despachoId)) grupos.set(l.despachoId, []);
      grupos.get(l.despachoId).push(l);
    });
    return [...grupos.entries()]
      .map(([despachoId, lotesGrupo]) => ({ despacho: despachos.find((d) => d.id === despachoId) || null, despachoId, lotesGrupo }))
      .sort((a, b) => (b.despacho?.codigo || "").localeCompare(a.despacho?.codigo || ""));
  }
  const gruposPorEnviar = agruparPorDespacho(porEnviar);
  const gruposEnviados = agruparPorDespacho(enviados);

  // Consecutivo de Despacho -- AAAA-MM-DD-####, nunca se reinicia (aunque
  // cambie el día) para que dos despachos jamás compartan código. El
  // contador vive en un solo documento y se incrementa dentro de una
  // transacción para que dos personas creando un despacho al mismo tiempo
  // no terminen con el mismo número. Crea el despacho YA con los lotes
  // elegidos (les asigna despachoId/despachoCodigo de una vez).
  async function crearDespachoConLotes() {
    const transportador = transportadorNuevo.trim();
    const numeroGuia = guiaNuevo.trim();
    const numeroFactura = facturaNuevo.trim();
    if (!transportador || !numeroGuia) {
      alert("Completa Transportador y Número de Guía.");
      return;
    }
    if (!loteSeleccionIds.length) {
      alert("Selecciona al menos un lote.");
      return;
    }
    setCreandoDespacho(true);
    try {
      const cliente = clienteSeleccionado || "(sin cliente)";
      const contadorRef = doc(db, "contadores", "bodega_despachos");
      const nuevoDespachoRef = doc(collection(db, "bodega_despachos"));
      const codigo = await runTransaction(db, async (tx) => {
        const contadorSnap = await tx.get(contadorRef);
        const siguiente = (Number(contadorSnap.data()?.ultimo) || 0) + 1;
        const cod = `${today()}-${String(siguiente).padStart(4, "0")}`;
        tx.set(contadorRef, { ultimo: siguiente }, { merge: true });
        tx.set(nuevoDespachoRef, { codigo: cod, cliente, transportador, numeroGuia, numeroFactura, creadoEn: today() });
        return cod;
      });
      const batch = writeBatch(db);
      loteSeleccionIds.forEach((loteId) => {
        batch.set(doc(db, "dado_por_cumplido_lotes", loteId), { despachoId: nuevoDespachoRef.id, despachoCodigo: codigo }, { merge: true });
      });
      await batch.commit();
      setLoteSeleccionIds([]);
      setTransportadorNuevo("");
      setGuiaNuevo("");
      setFacturaNuevo("");
      setMostrarCrearDespacho(false);
      setVista("porEnviar");
    } finally {
      setCreandoDespacho(false);
    }
  }

  // Agrega una transportadora nueva al catálogo (si el nombre ya existe,
  // solo la selecciona -- evita duplicados por escribirla de nuevo) y la
  // deja elegida de una vez para el despacho que se está armando.
  async function agregarTransportadora() {
    const nombre = nombreTransportadoraNueva.trim();
    if (!nombre) return;
    const yaExiste = transportadoras.some((t) => (t.nombre || "").trim().toLowerCase() === nombre.toLowerCase());
    if (yaExiste) {
      setTransportadorNuevo(nombre);
      setNombreTransportadoraNueva("");
      setMostrarNuevaTransportadora(false);
      return;
    }
    setGuardandoTransportadora(true);
    try {
      const ref = doc(collection(db, "bodega_transportadoras"));
      await setDoc(ref, { nombre, creadoEn: today() });
      setTransportadorNuevo(nombre);
      setNombreTransportadoraNueva("");
      setMostrarNuevaTransportadora(false);
    } finally {
      setGuardandoTransportadora(false);
    }
  }

  function campoEnvio(loteId, campo, valor) {
    setFormEnvio((f) => ({ ...f, [loteId]: { ...f[loteId], [campo]: valor } }));
  }

  // (2026-09-10) Si formEnvio todavia no tiene cobros para este lote,
  // arranca de lo que ya este guardado en cobrosBodega (por ejemplo, lo que
  // Contabilidad ya escribio en Despachos Generales) en vez de una lista
  // vacia -- asi el primer "+ Agregar cobro"/edicion de Jesus no empieza
  // borrando lo que ya habia.
  function cobrosBaseFormulario(actual, loteId) {
    if (actual.cobros !== undefined) return actual.cobros;
    return (lotes.find((l) => l.id === loteId)?.cobrosBodega || []).map((c) => ({ ...c }));
  }

  function agregarCobro(loteId) {
    setFormEnvio((f) => {
      const actual = f[loteId] || {};
      const cobros = [...cobrosBaseFormulario(actual, loteId), { trabajadorId: "", tipo: "", cantidad: "", valor: "" }];
      return { ...f, [loteId]: { ...actual, cobros } };
    });
  }

  function actualizarCobro(loteId, idx, campo, valor) {
    setFormEnvio((f) => {
      const actual = f[loteId] || {};
      const cobros = cobrosBaseFormulario(actual, loteId).map((c, i) => (i === idx ? { ...c, [campo]: valor } : c));
      return { ...f, [loteId]: { ...actual, cobros } };
    });
  }

  function quitarCobro(loteId, idx) {
    setFormEnvio((f) => {
      const actual = f[loteId] || {};
      const cobros = cobrosBaseFormulario(actual, loteId).filter((_, i) => i !== idx);
      return { ...f, [loteId]: { ...actual, cobros } };
    });
  }

  // Cobro (opcional) por lote: trabajador + motivo libre + valor manual --
  // por ahora solo queda registrado acá, sin tocar Nómina todavía (eso
  // queda para una siguiente vuelta, con la lista de tipos de cobro que
  // defina Fredy).
  //
  // (2026-09-09) Marca TODO un despacho como enviado de una sola vez --
  // transportador/guía ya no se piden acá (quedaron fijos desde que se
  // creó el despacho), solo se valida que cada lote tenga su cantidad
  // despachada completa antes de mandarlos todos juntos.
  async function marcarDespachoComoEnviado(despachoId) {
    const lotesDelDespacho = porEnviar.filter((l) => l.despachoId === despachoId);
    if (!lotesDelDespacho.length) return;
    const despacho = despachos.find((d) => d.id === despachoId);
    for (const l of lotesDelDespacho) {
      const datos = datosEnvioLote(l, formEnvio);
      const cantidadDespachadaBodega = Number(datos.cantidadDespachadaBodega) || 0;
      const sacrificios = Number(datos.sacrificios) || 0;
      const segundas = Number(datos.segundas) || 0;
      // (2026-09-10, a pedido de Fredy) Un Cobro con Cantidad > 0 tambien
      // explica unidades que faltan (ej. una prenda perdida que se le cobra
      // a un trabajador) -- cuenta igual que Sacrificios/Segundas para que
      // el lote cuadre contra Cant. Cortada.
      const cobroPlanta = Number(datos.cobroPlanta) || 0;
      const sumaCobros = (datos.cobros || []).reduce((s, c) => s + (Number(c.cantidad) || 0), 0);
      const cantCortada = Number(l.cantCortada) || 0;
      if (!cantidadDespachadaBodega) {
        alert(`Falta la Cantidad Despachada del lote ${l.numLote}.`);
        return;
      }
      if (cantCortada > 0 && cantidadDespachadaBodega + sacrificios + segundas + sumaCobros + cobroPlanta !== cantCortada) {
        alert(`Lote ${l.numLote}: Despachada + Sacrificios + Segundas + Cobros + Cobro a Planta debe dar ${cantCortada} (ahora suma ${cantidadDespachadaBodega + sacrificios + segundas + sumaCobros + cobroPlanta}).`);
        return;
      }
    }
    setGuardandoId(despachoId);
    try {
      await runTransaction(db, async (tx) => {
      const refsLotes = lotesDelDespacho.map((l) => doc(db, "dado_por_cumplido_lotes", l.id));
      const snapsLotes = [];
      for (const r of refsLotes) snapsLotes.push(await tx.get(r));
      lotesDelDespacho.forEach((l, idxLote) => {
        const datos = datosEnvioLote(l, formEnvio);
        const cobrosForm = (datos.cobros || [])
          .filter((c) => c.trabajadorId && Number(c.valor) > 0)
          .map((c) => ({
            trabajadorId: c.trabajadorId,
            trabajadorNombre: trabajadores.find((t) => t.id === c.trabajadorId)?.nombre || "",
            tipo: (c.tipo || "").trim(),
            cantidad: Number(c.cantidad) || 0,
            valor: Number(c.valor) || 0,
            fecha: c.fecha || today(),
            cobrado: c.cobrado === true,
            ...(c.periodoIdCobrado ? { periodoIdCobrado: c.periodoIdCobrado } : {}),
          }));
        const cobros = conservarMarcasCobrado(cobrosForm, snapsLotes[idxLote].data()?.cobrosBodega || []);
        tx.set(
          refsLotes[idxLote],
          {
            transportador: despacho?.transportador || "",
            numeroGuia: despacho?.numeroGuia || "",
            cantidadDespachadaBodega: Number(datos.cantidadDespachadaBodega) || 0,
            sacrificios: Number(datos.sacrificios) || 0,
            segundas: Number(datos.segundas) || 0,
            cobroPlanta: Number(datos.cobroPlanta) || 0,
            cobrosBodega: cobros,
            estadoEnvio: "enviado",
            fechaEnvio: today(),
          },
          { merge: true }
        );
      });
      });
      setFormEnvio((f) => {
        const resto = { ...f };
        lotesDelDespacho.forEach((l) => delete resto[l.id]);
        return resto;
      });
    } finally {
      setGuardandoId(null);
    }
  }

  // Igual que arriba, pero para confirmar de una sola vez que TODO el
  // despacho llegó.
  async function marcarDespachoComoRecibido(despachoId) {
    const lotesDelDespacho = enviados.filter((l) => l.despachoId === despachoId);
    if (!lotesDelDespacho.length) return;
    const fecha = fechaRecepcionPorDespacho[despachoId] || today();
    setGuardandoId(despachoId);
    try {
      const batch = writeBatch(db);
      lotesDelDespacho.forEach((l) => {
        batch.set(doc(db, "dado_por_cumplido_lotes", l.id), { estadoEnvio: "recibido", fechaRecibido: fecha }, { merge: true });
      });
      await batch.commit();
    } finally {
      setGuardandoId(null);
    }
  }

  // (2026-09-14, a pedido de Fredy) Por si un lote se marco como Recibido
  // por error (ej. al usar "Marcar como recibido" de un despacho que no
  // debia) -- lo regresa a Enviado y le quita la fecha de llegada.
  async function revertirLoteAEnviado(lote) {
    if (
      !window.confirm(`¿Revertir el lote ${lote.numLote} a "Enviado"? Se le quitará el estado de Recibido y la fecha de llegada.`)
    )
      return;
    setRevirtiendoLoteId(lote.id);
    try {
      await fsSave("dado_por_cumplido_lotes", lote.id, { estadoEnvio: "enviado", fechaRecibido: deleteField() });
      setLoteDetalle((d) => (d && d.id === lote.id ? { ...d, estadoEnvio: "enviado", fechaRecibido: undefined } : d));
    } finally {
      setRevirtiendoLoteId(null);
    }
  }
  // (2026-09-14, a pedido de Fredy) Para lotes que quedaron marcados
  // Enviado/Recibido sin que en realidad se les haya armado un despacho de
  // verdad (transportador, guia, cantidad despachada) -- los deja
  // completamente limpios para que vuelvan a "Sin despacho" y se les pueda
  // hacer el despacho real desde cero.
  async function revertirLoteASinDespacho(lote) {
    if (
      !window.confirm(`¿Devolver el lote ${lote.numLote} a "Sin despacho"? Quedará disponible para armarle un despacho real (transportador, guía) desde cero.`)
    )
      return;
    setRevirtiendoLoteId(lote.id);
    try {
      await fsSave("dado_por_cumplido_lotes", lote.id, {
        estadoEnvio: deleteField(),
        fechaEnvio: deleteField(),
        fechaRecibido: deleteField(),
        despachoId: deleteField(),
        despachoCodigo: deleteField(),
      });
      setLoteDetalle(null);
    } finally {
      setRevirtiendoLoteId(null);
    }
  }

  // (2026-09-10, a pedido de Fredy) Por si se arma un despacho por error --
  // antes de enviarlo, o incluso ya enviado. Borra el despacho y libera los
  // lotes que tenia adentro (quedan "sin despacho" otra vez, listos para
  // agruparse en uno nuevo). Lo que ya se habia registrado en Despachos
  // Generales (cantidad despachada, sacrificios, segundas, cobros) NO se
  // borra, solo se desarma el despacho en si.
  async function eliminarDespacho(despachoId) {
    const despacho = despachos.find((d) => d.id === despachoId);
    const lotesDelDespacho = lotes.filter((l) => l.despachoId === despachoId);
    if (
      !window.confirm(
        `¿Eliminar el despacho ${despacho?.codigo || despachoId}? Los ${lotesDelDespacho.length} lote(s) que tiene adentro quedarán sin despacho (sin transportador/guía/estado de envío) -- lo que ya hayas registrado en Despachos Generales no se pierde.`
      )
    )
      return;
    setGuardandoId(despachoId);
    try {
      const batch = writeBatch(db);
      lotesDelDespacho.forEach((l) => {
        batch.set(
          doc(db, "dado_por_cumplido_lotes", l.id),
          {
            despachoId: deleteField(),
            despachoCodigo: deleteField(),
            estadoEnvio: deleteField(),
            fechaEnvio: deleteField(),
            transportador: deleteField(),
            numeroGuia: deleteField(),
          },
          { merge: true }
        );
      });
      batch.delete(doc(db, "bodega_despachos", despachoId));
      await batch.commit();
    } finally {
      setGuardandoId(null);
    }
  }

  async function descargarBitacora() {
    const XLSX = await import("xlsx-js-style");
    const encabezados = ["Lote", "Referencia", "Cliente", "Cant. Cortada", "Cant. Despachada", "Sacrificios", "Segundas", "Cobro Planta", "Cobros", "Despacho", "Transportador", "Guía", "Remisión / Factura", "Fecha Envío", "Fecha Recibido", "Estado"];
    const grid = [encabezados.map((h) => celda(h, ESTILO_HEADER))];
    [...enviados, ...recibidos].forEach((l) => {
      const esRecibido = l.estadoEnvio === "recibido";
      const cobrosTexto = (l.cobrosBodega || []).map((c) => `${c.trabajadorNombre} (${c.tipo}): ${fmtMoney((Number(c.valor) || 0) * (Number(c.cantidad) || 1))}`).join(" / ");
      grid.push([
        celda(l.numLote || "", ESTILO_DATO),
        celda(l.referencia || "", ESTILO_DATO),
        celda(l.cliente || "", ESTILO_DATO),
        celda(Number(l.cantCortada) || 0, ESTILO_DATO),
        celda(Number(l.cantidadDespachadaBodega) || 0, ESTILO_DATO),
        celda(Number(l.sacrificios) || 0, ESTILO_DATO),
        celda(Number(l.segundas) || 0, ESTILO_DATO),
        celda(Number(l.cobroPlanta) || 0, ESTILO_DATO),
        celda(cobrosTexto, ESTILO_DATO),
        celda(l.despachoCodigo || "", ESTILO_DATO),
        celda(l.transportador || "", ESTILO_DATO),
        celda(l.numeroGuia || "", ESTILO_DATO),
        celda(remisionDeLote(l), ESTILO_DATO),
        celda(l.fechaEnvio || "", ESTILO_DATO),
        celda(l.fechaRecibido || "", ESTILO_DATO),
        celda(esRecibido ? "Recibido" : "Enviado", esRecibido ? ESTILO_SALDO_VERDE : ESTILO_SUBTOTAL),
      ]);
    });
    const ws = XLSX.utils.aoa_to_sheet(grid);
    ws["!cols"] = [{ wch: 8 }, { wch: 14 }, { wch: 20 }, { wch: 12 }, { wch: 14 }, { wch: 11 }, { wch: 10 }, { wch: 12 }, { wch: 34 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 12 }, { wch: 13 }, { wch: 11 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Bitácora");
    XLSX.writeFile(wb, `Bitacora Despachos ${today()}.xlsx`);
  }

  async function vaciarEstadoDespacho() {
    const afectados = lotes.filter(
      (l) =>
        l.estadoEnvio ||
        l.despachoId ||
        l.despachoCodigo ||
        l.transportador ||
        l.numeroGuia ||
        l.cantidadDespachadaBodega ||
        l.sacrificios ||
        l.segundas ||
        l.cobroPlanta ||
        (l.cobrosBodega && l.cobrosBodega.length) ||
        l.observacionesEnvio
    );
    if (!despachos.length && !afectados.length) {
      alert("No hay nada que vaciar -- Estado de Despacho ya está vacío.");
      return;
    }
    if (
      !window.confirm(
        `Esto va a descargar un respaldo en Excel y después borrar TODOS los despachos (${despachos.length}) y limpiar el envío de ${afectados.length} lote(s) (transportador, guía, cantidades, sacrificios, segundas, cobros) -- vuelven a "Por enviar" como si nunca se hubieran tocado, y el consecutivo de despacho vuelve a 0. Esto no se puede deshacer desde la app -- solo queda el respaldo en Excel. ¿Continuar?`
      )
    )
      return;
    setVaciando(true);
    try {
      const XLSX = await import("xlsx");
      const filasDespachos = despachos.map((d) => ({ "Código": d.codigo || "", "Creado": d.creadoEn || "" }));
      const filasLotes = afectados.map((l) => ({
        "Lote": l.numLote || "",
        "Referencia": l.referencia || "",
        "Cliente": l.cliente || "",
        "Cant. Cortada": l.cantCortada ?? "",
        "Cant. Despachada Bodega": l.cantidadDespachadaBodega ?? "",
        "Sacrificios": l.sacrificios ?? "",
        "Segundas": l.segundas ?? "",
        "Cobro Planta": l.cobroPlanta ?? "",
        "Cobros": (l.cobrosBodega || []).map((c) => `${c.trabajadorNombre} (${c.tipo}): ${(Number(c.valor) || 0) * (Number(c.cantidad) || 1)}`).join(" / "),
        "Despacho": l.despachoCodigo || "",
        "Transportador": l.transportador || "",
        "Guía": l.numeroGuia || "",
        "Fecha Envío": l.fechaEnvio || "",
        "Fecha Recibido": l.fechaRecibido || "",
        "Estado Envío": l.estadoEnvio || "",
        "Observaciones Envío": l.observacionesEnvio || "",
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filasDespachos), "Despachos");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filasLotes), "Lotes");
      XLSX.writeFile(wb, `Respaldo Estado de Despacho ${today()}.xlsx`);

      for (let i = 0; i < despachos.length; i += 450) {
        const grupo = despachos.slice(i, i + 450);
        const batch = writeBatch(db);
        grupo.forEach((d) => batch.delete(doc(db, "bodega_despachos", d.id)));
        await batch.commit();
      }
      await setDoc(doc(db, "contadores", "bodega_despachos"), { ultimo: 0 }, { merge: true });

      for (let i = 0; i < afectados.length; i += 450) {
        const grupo = afectados.slice(i, i + 450);
        const batch = writeBatch(db);
        grupo.forEach((l) => {
          batch.set(
            doc(db, "dado_por_cumplido_lotes", l.id),
            {
              estadoEnvio: deleteField(),
              transportador: deleteField(),
              numeroGuia: deleteField(),
              fechaEnvio: deleteField(),
              fechaRecibido: deleteField(),
              cantidadDespachadaBodega: deleteField(),
              sacrificios: deleteField(),
              segundas: deleteField(),
              cobroPlanta: deleteField(),
              cobrosBodega: deleteField(),
              despachoId: deleteField(),
              despachoCodigo: deleteField(),
              observacionesEnvio: deleteField(),
            },
            { merge: true }
          );
        });
        await batch.commit();
      }
      alert(`Listo -- se descargó el respaldo, se borraron ${despachos.length} despacho(s) y se limpiaron ${afectados.length} lote(s).`);
    } catch (err) {
      alert("No se pudo vaciar Estado de Despacho: " + (err?.message || err));
    }
    setVaciando(false);
  }

  if (loading) {
    return <div style={{ padding: 30, textAlign: "center", color: C.slate }}>Cargando...</div>;
  }

  return (
    <div style={{ minHeight: "100vh", background: `linear-gradient(180deg, ${C.greenBg} 0%, ${C.canvas} 260px)`, fontFamily: "'Inter',-apple-system,sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      <div style={{ maxWidth: 980, margin: "0 auto", padding: "28px 32px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 48, height: 48, borderRadius: 12, background: C.greenBg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, flexShrink: 0 }}>🚚</div>
            <div>
              <div style={{ fontSize: 22, fontWeight: 900, color: C.ink, marginBottom: 4 }}>Estado de Despacho</div>
              <div style={{ fontSize: 13, color: C.slate, maxWidth: 680 }}>
                Lotes ya Aprobados en Dado por Cumplido -- completa transportador, guía y la bitácora para marcarlos como enviados, y confirma cuando lleguen.
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Btn variant="ghost" small onClick={descargarBitacora}>📥 Descargar bitácora</Btn>
            <Btn variant="ghost" small onClick={subirBitacoraADropboxAhora} disabled={subiendoDropbox}>
              {subiendoDropbox ? "Subiendo..." : "☁️ Forzar subida a Dropbox"}
            </Btn>
            <Btn variant="danger" small onClick={vaciarEstadoDespacho} disabled={vaciando}>
              {vaciando ? "Vaciando..." : "🗑 Vaciar Estado de Despacho"}
            </Btn>
            {onVolver && <Btn variant="secondary" small onClick={onVolver}>← Volver a Bodega</Btn>}
            {onLogout && <Btn variant="ghost" small onClick={onLogout}>⏏ Cerrar sesión</Btn>}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <Btn variant="secondary" small onClick={() => setMostrarCrearDespacho((v) => !v)}>
            {mostrarCrearDespacho ? "✕ Cerrar" : `➕ Crear despacho${sinDespacho.length ? ` (${sinDespacho.length} lote(s) disponible(s))` : ""}`}
          </Btn>
          {mostrarCrearDespacho && (
            <div style={{ marginTop: 10, padding: 16, border: `1px solid ${C.border}`, borderRadius: 12, background: C.white }}>
              {!sinDespacho.length ? (
                <div style={{ fontSize: 13, color: C.slate, textAlign: "center", padding: 10 }}>No hay lotes aprobados sin despacho por ahora.</div>
              ) : (
                <>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <Field label="Transportador">
                        <select
                          value={transportadorNuevo}
                          onChange={(e) => setTransportadorNuevo(e.target.value)}
                          style={{ width: "100%", padding: "9px 10px", borderRadius: 8, border: `1.5px solid ${C.border}`, fontSize: 13, color: C.ink, background: C.white, fontFamily: "inherit" }}
                        >
                          <option value="">Selecciona...</option>
                          {[...transportadoras].sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "")).map((t) => (
                            <option key={t.id} value={t.nombre}>{t.nombre}</option>
                          ))}
                        </select>
                      </Field>
                      {!mostrarNuevaTransportadora ? (
                        <div onClick={() => setMostrarNuevaTransportadora(true)} style={{ marginTop: 6, fontSize: 11, color: C.violet, fontWeight: 700, cursor: "pointer" }}>+ Nueva transportadora</div>
                      ) : (
                        <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6 }}>
                          <div style={{ flex: 1 }}>
                            <FInput value={nombreTransportadoraNueva} onChange={setNombreTransportadoraNueva} placeholder="Nombre de la transportadora" />
                          </div>
                          <Btn variant="secondary" small onClick={agregarTransportadora} disabled={guardandoTransportadora || !nombreTransportadoraNueva.trim()}>
                            {guardandoTransportadora ? "..." : "Guardar"}
                          </Btn>
                          <span onClick={() => { setMostrarNuevaTransportadora(false); setNombreTransportadoraNueva(""); }} style={{ cursor: "pointer", color: C.red, fontSize: 16, fontWeight: 700 }}>✕</span>
                        </div>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <Field label="Número de Guía">
                        <FInput value={guiaNuevo} onChange={setGuiaNuevo} placeholder="Ej: 123456789" />
                      </Field>
                    </div>
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <Field label="N° de Remisión / Factura (opcional)">
                        <FInput value={facturaNuevo} onChange={setFacturaNuevo} placeholder="Si ya la tienes" />
                      </Field>
                    </div>
                  </div>
                  {clienteSeleccionado && (
                    <div style={{ fontSize: 12, color: C.violet, fontWeight: 700, marginBottom: 10 }}>
                      Armando despacho para {clienteSeleccionado} -- los lotes de otros clientes quedan bloqueados hasta que vacíes la selección.
                      <span onClick={() => setLoteSeleccionIds([])} style={{ marginLeft: 10, cursor: "pointer", color: C.red, fontWeight: 700 }}>✕ Vaciar selección</span>
                    </div>
                  )}
                  <div style={{ display: "flex", flexDirection: "column", gap: 14, maxHeight: 420, overflowY: "auto", paddingRight: 4 }}>
                    {[...gruposSinDespachoPorCliente.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([cliente, lotesCliente]) => {
                      const bloqueado = clienteSeleccionado && cliente !== clienteSeleccionado;
                      return (
                        <div key={cliente} style={{ opacity: bloqueado ? 0.4 : 1 }}>
                          <div style={{ fontSize: 12, fontWeight: 800, color: C.ink, marginBottom: 6 }}>{cliente} ({lotesCliente.length})</div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {lotesCliente.map((l) => (
                              <label key={l.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.ink, cursor: bloqueado ? "not-allowed" : "pointer", padding: "6px 10px", border: `1px solid ${C.border}`, borderRadius: 8, background: loteSeleccionIds.includes(l.id) ? C.violetBg : C.white }}>
                                <input type="checkbox" checked={loteSeleccionIds.includes(l.id)} disabled={bloqueado} onChange={() => alternarSeleccionLote(l.id)} />
                                <strong>Lote {l.numLote}</strong> — {l.referencia || "(sin referencia)"} · Cant. Cortada: {l.cantCortada ?? "—"} <EtapaContabilidadBadge lote={l} />
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <Btn variant="success" small onClick={crearDespachoConLotes} disabled={creandoDespacho || !loteSeleccionIds.length}>
                      {creandoDespacho ? "Creando..." : `Crear despacho con ${loteSeleccionIds.length} lote(s)`}
                    </Btn>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <Btn variant={vista === "porEnviar" ? "primary" : "secondary"} small onClick={() => setVista("porEnviar")}>
            📦 Por enviar ({porEnviar.length})
          </Btn>
          <Btn variant={vista === "enviados" ? "primary" : "secondary"} small onClick={() => setVista("enviados")}>
            🚚 Enviados ({enviados.length})
          </Btn>
          <Btn variant={vista === "recibidos" ? "primary" : "secondary"} small onClick={() => setVista("recibidos")}>
            🗄️ Historial ({recibidos.length})
          </Btn>
        </div>

        {vista === "porEnviar" &&
          (!gruposPorEnviar.length ? (
            <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>
              {sinDespacho.length ? 'No hay despachos organizados todavía -- usa "➕ Crear despacho" arriba.' : "No hay lotes aprobados esperando envío."}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {gruposPorEnviar.map(({ despacho, despachoId, lotesGrupo }) => (
                <div key={despachoId} style={{ border: `1.5px solid ${C.border}`, borderRadius: 12, padding: 12, background: C.white }}>
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10, paddingBottom: 8, borderBottom: `1px solid ${C.border}` }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 15, color: C.ink }}>{despacho?.codigo || "(despacho)"} — {despacho?.cliente || "(sin cliente)"}</div>
                      <div style={{ fontSize: 12, color: C.slate }}>
                        {despacho?.transportador || "—"} · Guía {despacho?.numeroGuia || "—"}
                        {despacho?.numeroFactura ? <> · Remisión / Factura {despacho.numeroFactura}</> : null}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                      <Btn variant="success" small onClick={() => marcarDespachoComoEnviado(despachoId)} disabled={guardandoId === despachoId}>
                        {guardandoId === despachoId ? "Guardando..." : "🚚 Marcar despacho como enviado"}
                      </Btn>
                      <Btn variant="ghost" small onClick={() => eliminarDespacho(despachoId)} disabled={guardandoId === despachoId}>
                        🗑️ Eliminar
                      </Btn>
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {lotesGrupo.map((l) => {
                      const datos = datosEnvioLote(l, formEnvio);
                      const cantCortada = Number(l.cantCortada) || 0;
                      const sumaCobros = (datos.cobros || []).reduce((s, c) => s + (Number(c.cantidad) || 0), 0);
                      const suma = (Number(datos.cantidadDespachadaBodega) || 0) + (Number(datos.sacrificios) || 0) + (Number(datos.segundas) || 0) + sumaCobros + (Number(datos.cobroPlanta) || 0);
                      const cuadra = !cantCortada || !suma || suma === cantCortada;
                      return (
                        <div key={l.id} style={{ padding: 12, border: `1px solid ${C.border}`, borderRadius: 10, background: C.canvas }}>
                          <div style={{ fontWeight: 700, fontSize: 13, color: C.ink }}>Lote {l.numLote} — {l.referencia || "(sin referencia)"} <EtapaContabilidadBadge lote={l} /></div>
                          <div style={{ fontSize: 12, color: C.slate, marginBottom: 10 }}>Cant. Cortada: <strong>{cantCortada}</strong></div>
                          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 4 }}>
                            <div style={{ width: 150 }}>
                              <Field label="Cant. Despachada">
                                <FInput type="number" value={datos.cantidadDespachadaBodega ?? ""} onChange={(v) => campoEnvio(l.id, "cantidadDespachadaBodega", v)} placeholder="0" />
                              </Field>
                            </div>
                            <div style={{ width: 150 }}>
                              <Field label="Sacrificios">
                                <FInput type="number" value={datos.sacrificios ?? ""} onChange={(v) => campoEnvio(l.id, "sacrificios", v)} placeholder="0" />
                              </Field>
                            </div>
                            <div style={{ width: 150 }}>
                              <Field label="Segundas">
                                <FInput type="number" value={datos.segundas ?? ""} onChange={(v) => campoEnvio(l.id, "segundas", v)} placeholder="0" />
                              </Field>
                            </div>
                            <div style={{ width: 150 }}>
                              <Field label="Cobro a Planta">
                                <FInput type="number" value={datos.cobroPlanta ?? ""} onChange={(v) => campoEnvio(l.id, "cobroPlanta", v)} placeholder="0" />
                              </Field>
                            </div>
                          </div>
                          {!cuadra && (
                            <div style={{ fontSize: 11, color: C.red, fontWeight: 700, marginBottom: 10 }}>
                              Despachada + Sacrificios + Segundas + Cobros + Cobro a Planta debe dar {cantCortada} (ahora suma {suma}).
                            </div>
                          )}
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 6 }}>
                              Cobros (opcional){datos.cobros.length > 0 ? ` — ${datos.cobros.length} agregado${datos.cobros.length === 1 ? "" : "s"}` : ""}
                            </div>
                            {(datos.cobros || []).map((c, idx) => (
                              <div key={idx} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
                                <select
                                  value={c.trabajadorId}
                                  onChange={(e) => actualizarCobro(l.id, idx, "trabajadorId", e.target.value)}
                                  style={{ padding: "7px 10px", borderRadius: 8, border: `1.5px solid ${C.border}`, fontSize: 13, color: C.ink, background: C.white, fontFamily: "inherit", minWidth: 180 }}
                                >
                                  <option value="">Trabajador...</option>
                                  {[...trabajadores].sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "")).map((t) => (
                                    <option key={t.id} value={t.id}>{t.nombre}</option>
                                  ))}
                                </select>
                                <div style={{ width: 200 }}>
                                  <FInput value={c.tipo} onChange={(v) => actualizarCobro(l.id, idx, "tipo", v)} placeholder="Motivo del cobro" />
                                </div>
                                <div style={{ width: 110 }}>
                                  <FInput type="number" value={c.cantidad} onChange={(v) => actualizarCobro(l.id, idx, "cantidad", v)} placeholder="Cantidad" />
                                </div>
                                <div style={{ width: 130 }}>
                                  <FInput type="number" value={c.valor} onChange={(v) => actualizarCobro(l.id, idx, "valor", v)} placeholder="Valor" />
                                </div>
                                {c.cobrado && <span style={{ fontSize: 11, color: C.green, fontWeight: 700 }}>✓ Ya cobrado en Nómina</span>}
                                <span onClick={() => quitarCobro(l.id, idx)} style={{ cursor: "pointer", color: C.red, fontSize: 12, fontWeight: 700 }}>✕ Quitar</span>
                              </div>
                            ))}
                            <Btn variant="ghost" small onClick={() => agregarCobro(l.id)}>+ Agregar cobro</Btn>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ))}

        {vista === "enviados" &&
          (!gruposEnviados.length ? (
            <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>No hay lotes enviados esperando llegar.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {gruposEnviados.map(({ despacho, despachoId, lotesGrupo }) => {
                const abierto = despachoAbiertoId === despachoId;
                return (
                  <div key={despachoId} style={{ border: `1.5px solid ${C.border}`, borderRadius: 12, padding: 12, background: C.white }}>
                    <div
                      onClick={() => setDespachoAbiertoId(abierto ? null : despachoId)}
                      style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, cursor: "pointer", paddingBottom: abierto ? 8 : 0, borderBottom: abierto ? `1px solid ${C.border}` : "none", marginBottom: abierto ? 10 : 0 }}
                    >
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 16, color: C.ink }}>🚚 Enviado el {lotesGrupo[0]?.fechaEnvio ? fmtFechaISO(lotesGrupo[0].fechaEnvio) : "—"}</div>
                        <div style={{ fontSize: 12, color: C.slate }}>{despacho?.codigo || "(despacho)"} — {despacho?.cliente || "(sin cliente)"} · {lotesGrupo.length} lote(s)</div>
                      </div>
                      <div style={{ fontSize: 16, color: C.slate, alignSelf: "center" }}>{abierto ? "▲" : "▼"}</div>
                    </div>
                    {abierto && (
                      <>
                        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 10 }}>
                          <div style={{ fontSize: 12, color: C.slate, alignSelf: "center" }}>
                            {despacho?.transportador || "—"} · Guía {despacho?.numeroGuia || "—"}
                            {despacho?.numeroFactura ? <> · Remisión / Factura {despacho.numeroFactura}</> : null}
                          </div>
                          <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                            <div style={{ minWidth: 150 }}>
                              <Field label="Fecha de llegada">
                                <FInput type="date" value={fechaRecepcionPorDespacho[despachoId] ?? today()} onChange={(v) => setFechaRecepcionPorDespacho((f) => ({ ...f, [despachoId]: v }))} />
                              </Field>
                            </div>
                            <Btn variant="success" small onClick={() => marcarDespachoComoRecibido(despachoId)} disabled={guardandoId === despachoId}>
                              {guardandoId === despachoId ? "Guardando..." : "✅ Marcar como recibido"}
                            </Btn>
                            <Btn variant="ghost" small onClick={() => eliminarDespacho(despachoId)} disabled={guardandoId === despachoId}>
                              🗑️ Eliminar
                            </Btn>
                          </div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          {lotesGrupo.map((l) => (
                            <div key={l.id} style={{ fontSize: 12, color: C.ink, padding: "8px 10px", border: `1px solid ${C.border}`, borderRadius: 8, background: C.canvas }}>
                              <strong>Lote {l.numLote}</strong> — {l.referencia || "(sin referencia)"}{" "}
                              <span style={{ padding: "2px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: C.blueBg, color: C.blue, whiteSpace: "nowrap" }}>⏳ Por recibir</span> · Despachada {l.cantidadDespachadaBodega || 0} · Sacrificios {l.sacrificios || 0} · Segundas {l.segundas || 0}
                              {!!l.cobroPlanta && <> · Cobro Planta {l.cobroPlanta}</>}
                              {!!(l.cobrosBodega || []).length && <> · Cobros: {l.cobrosBodega.map((c) => `${c.trabajadorNombre} (${c.tipo}): ${fmtMoney((Number(c.valor) || 0) * (Number(c.cantidad) || 1))}`).join(" / ")}</>}
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))}

        {vista === "recibidos" && (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 10, padding: "12px 14px", border: `1px solid ${C.border}`, borderRadius: 10, background: C.white, marginBottom: 12 }}>
              <div style={{ flex: 1, minWidth: 160 }}>
                <Field label="Buscar">
                  <FInput value={histBusqueda} onChange={(v) => { setHistBusqueda(v); setHistVisibles(50); }} placeholder="Número de lote, cliente, referencia o remisión..." />
                </Field>
              </div>
              <div style={{ width: 150 }}>
                <Field label="Desde">
                  <FInput type="date" value={histDesde} onChange={(v) => { setHistDesde(v); setHistRangoDias(0); setHistVisibles(50); }} />
                </Field>
              </div>
              <div style={{ width: 150 }}>
                <Field label="Hasta">
                  <FInput type="date" value={histHasta} onChange={(v) => { setHistHasta(v); setHistRangoDias(0); setHistVisibles(50); }} />
                </Field>
              </div>
              {(histBusqueda || histDesde || histHasta || histEstado !== "todos" || histRangoDias !== 30) && (
                <span
                  onClick={() => { setHistBusqueda(""); setHistDesde(""); setHistHasta(""); setHistEstado("todos"); setHistRangoDias(30); setHistVisibles(50); }}
                  style={{ cursor: "pointer", color: C.blue, fontSize: 12, fontWeight: 700, padding: "8px 4px" }}
                >
                  Limpiar
                </span>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <div style={{ display: "inline-flex", background: C.canvas, borderRadius: 10, padding: 3, gap: 2 }}>
                  {[{ d: 7, l: "Últimos 7 días" }, { d: 30, l: "Últimos 30 días" }, { d: 90, l: "Últimos 90 días" }, { d: 0, l: "Todo" }].map((op) => {
                    const activo = histRangoDias === op.d && !histDesde && !histHasta;
                    return (
                      <span
                        key={op.d}
                        onClick={() => { setHistRangoDias(op.d); setHistDesde(""); setHistHasta(""); setHistVisibles(50); }}
                        style={{ cursor: "pointer", padding: "6px 12px", borderRadius: 8, fontSize: 11.5, fontWeight: 700, background: activo ? C.white : "transparent", color: activo ? C.ink : C.slate, boxShadow: activo ? "0 1px 3px rgba(0,0,0,0.08)" : "none" }}
                      >
                        {op.l}
                      </span>
                    );
                  })}
                </div>
                <div style={{ display: "inline-flex", background: C.canvas, borderRadius: 10, padding: 3, gap: 2 }}>
                  {[
                    { key: "todos", label: `Todos (${recibidos.length})` },
                    { key: "enviado", label: `🚚 Enviados (${recibidos.filter((r) => r.estadoEnvio === "enviado").length})` },
                    { key: "recibido", label: `✅ Recibidos (${recibidos.filter((r) => r.estadoEnvio === "recibido").length})` },
                  ].map((op) => (
                    <span
                      key={op.key}
                      onClick={() => { setHistEstado(op.key); setHistVisibles(50); }}
                      style={{ cursor: "pointer", padding: "6px 12px", borderRadius: 8, fontSize: 11.5, fontWeight: 700, background: histEstado === op.key ? C.white : "transparent", color: histEstado === op.key ? C.ink : C.slate, boxShadow: histEstado === op.key ? "0 1px 3px rgba(0,0,0,0.08)" : "none" }}
                    >
                      {op.label}
                    </span>
                  ))}
                </div>
              </div>
              <span style={{ fontSize: 12, color: C.slate, fontWeight: 600 }}>
                Mostrando {recibidosVisibles.length} de {recibidosFiltrados.length}{recibidosFiltrados.length !== recibidos.length ? ` (de ${recibidos.length} en total)` : ""}
              </span>
            </div>
            <Tabla
              sortKey={histSortKey}
              sortDir={histSortDir}
              onSort={(key) => { setHistSortDir((d) => (histSortKey === key ? d * -1 : key === "numLote" ? 1 : -1)); setHistSortKey(key); }}
              vacio={recibidos.length ? "Ningún registro coincide con el filtro." : "Todavía no hay nada en el historial."}
              filas={recibidosVisibles}
              onRowClick={(l) => setLoteDetalle(l)}
              columnas={[
                { key: "numLote", label: "Lote", sortable: true, render: (l) => <strong>{l.numLote}</strong> },
                { key: "fecha", label: "Fecha", sortable: true, render: (l) => (l.fecha ? fmtFechaISO(l.fecha) : "—") },
                { key: "referencia", label: "Referencia", render: (l) => l.referencia || "—" },
                { key: "cliente", label: "Cliente", render: (l) => l.cliente || "—" },
                { key: "remision", label: "Remisión", render: (l) => remisionDeLote(l) || "—" },
                { key: "estadoEnvio", label: "Estado", render: (l) => <EstadoEnvioDot lote={l} /> },
                { key: "cantidadDespachadaBodega", label: "Despachada", align: "right", render: (l) => <CeldaNum valor={l.cantidadDespachadaBodega} /> },
                { key: "sacrificios", label: "Sacrificios", align: "right", render: (l) => <CeldaNum valor={l.sacrificios} resaltarSiHayValor /> },
                { key: "segundas", label: "Segundas", align: "right", render: (l) => <CeldaNum valor={l.segundas} /> },
                { key: "cobroPlanta", label: "Cobro Planta", align: "right", render: (l) => <CeldaNum valor={l.cobroPlanta} resaltarSiHayValor /> },
                { key: "llego", label: "Llegó", render: (l) => (l.fechaRecibido || l.fechaEnvio ? fmtFechaISO(l.fechaRecibido || l.fechaEnvio) : "—") },
              ]}
            />
            {recibidosVisibles.length < recibidosFiltrados.length && (
              <div style={{ display: "flex", justifyContent: "center", padding: 14 }}>
                <Btn variant="secondary" small onClick={() => setHistVisibles((v) => v + 50)}>
                  Cargar 50 más ({recibidosFiltrados.length - recibidosVisibles.length} restantes)
                </Btn>
              </div>
            )}
            {loteDetalle && (
              <Modal title={`Lote ${loteDetalle.numLote}`} onClose={() => setLoteDetalle(null)} width={520}>
                <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <span style={{ color: C.slate }}>{loteDetalle.referencia || "(sin referencia)"} — {loteDetalle.cliente || "—"}</span>
                    <EstadoEnvioDot lote={loteDetalle} />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 16px", padding: 12, background: C.canvas, borderRadius: 10 }}>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Fecha del lote</span><br /><strong>{loteDetalle.fecha ? fmtFechaISO(loteDetalle.fecha) : "—"}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Cant. Cortada</span><br /><strong>{loteDetalle.cantCortada ?? "—"}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Cant. Despachada</span><br /><strong>{loteDetalle.cantidadDespachadaBodega ?? loteDetalle.cantDespachada ?? 0}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Sacrificios</span><br /><strong style={{ color: (loteDetalle.sacrificios || 0) > 0 ? C.amber : C.ink }}>{loteDetalle.sacrificios || 0}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Segundas</span><br /><strong>{loteDetalle.segundas || 0}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Cobro a Planta</span><br /><strong style={{ color: (loteDetalle.cobroPlanta || 0) > 0 ? C.amber : C.ink }}>{loteDetalle.cobroPlanta || 0}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Código de despacho</span><br /><strong>{loteDetalle.despachoCodigo || "—"}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Transportador</span><br /><strong>{loteDetalle.transportador || "— (aún no existía este dato en ATLAS)"}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>N° Guía</span><br /><strong>{loteDetalle.numeroGuia || "—"}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Remisión / Factura</span><br /><strong>{remisionDeLote(loteDetalle) || "—"}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Enviado</span><br /><strong>{loteDetalle.fechaEnvio ? fmtFechaISO(loteDetalle.fechaEnvio) : "—"}</strong></div>
                    <div><span style={{ color: C.slate, fontSize: 11 }}>Recibido</span><br /><strong>{loteDetalle.fechaRecibido ? fmtFechaISO(loteDetalle.fechaRecibido) : "—"}</strong></div>
                  </div>
                  {!!(loteDetalle.cobrosBodega || []).length && (
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>Cobros</div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        {loteDetalle.cobrosBodega.map((c, i) => (
                          <div key={i} style={{ fontSize: 12, color: C.ink, padding: "6px 10px", background: C.canvas, borderRadius: 8 }}>
                            {c.trabajadorNombre} ({c.tipo}): {fmtMoney((Number(c.valor) || 0) * (Number(c.cantidad) || 1))}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {puedeRevertirDespacho && (loteDetalle.estadoEnvio === "recibido" || loteDetalle.estadoEnvio === "enviado") && (
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap", borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
                      {loteDetalle.estadoEnvio === "recibido" && (
                        <Btn variant="ghost" small onClick={() => revertirLoteAEnviado(loteDetalle)} disabled={revirtiendoLoteId === loteDetalle.id}>
                          {revirtiendoLoteId === loteDetalle.id ? "Revirtiendo..." : "↩️ Revertir a Enviado"}
                        </Btn>
                      )}
                      <Btn variant="ghost" small onClick={() => revertirLoteASinDespacho(loteDetalle)} disabled={revirtiendoLoteId === loteDetalle.id}>
                        {revirtiendoLoteId === loteDetalle.id ? "Revirtiendo..." : "↩️↩️ Devolver a Sin Despacho"}
                      </Btn>
                    </div>
                  )}
                </div>
              </Modal>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Despachos Generales: aca Contabilidad registra, apenas se sepa, lo
// que se despacho de un lote (Cant. Despachada, Sacrificios, Segundas y
// Cobros) -- ANTES de que Jesus organice el despacho fisico (transportador/
// guia) en Estado de Despacho. Escribe directo en el mismo documento de
// dado_por_cumplido_lotes que ya usan Dado por Cumplido y Estado de
// Despacho, asi que no duplica nada: cuando Jesus complete su parte
// (marcarDespachoComoEnviado, via datosEnvioLote), ambas partes quedan
// juntas en el mismo lote sin pisarse.
function DespachosGeneralesView({ onVolver, onLogout }) {
  const [lotes, setLotes] = useState([]);
  const [trabajadores, setTrabajadores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mostrarNuevo, setMostrarNuevo] = useState(false);
  const [busquedaLote, setBusquedaLote] = useState("");
  const [loteEncontrado, setLoteEncontrado] = useState(null);
  const [form, setForm] = useState({ cantidadDespachadaBodega: "", sacrificios: "", segundas: "", cobroPlanta: "", cobros: [] });
  const [guardando, setGuardando] = useState(false);
  const [guardadoOk, setGuardadoOk] = useState(false);
  // (2026-09-14, a pedido de Fredy) "Marcar como recibidos hasta una
  // fecha" -- para lotes viejos que se quedaron pegados en "Por enviar"
  // (o "Enviado" sin nunca marcarse "Recibido") y ya no vale la pena ir
  // uno por uno. Cierra de una vez todos los aprobados con fecha del lote
  // hasta la elegida, sin importar en que estadoEnvio esten hoy.
  const [fechaCorteRecibidos, setFechaCorteRecibidos] = useState(today());
  const [marcandoRecibidos, setMarcandoRecibidos] = useState(false);
  const [marcadosOkCantidad, setMarcadosOkCantidad] = useState(null);
  // (2026-09-14, a pedido de Fredy) Buscador + rango de fechas para "Ya
  // registrados" e "Historial" (ambas listas crecen sin parar), y las dos
  // secciones ahora se pueden colapsar para que la pantalla no se sienta
  // tan cargada.
  const [filtroDGBusqueda, setFiltroDGBusqueda] = useState("");
  const [filtroDGDesde, setFiltroDGDesde] = useState("");
  const [filtroDGHasta, setFiltroDGHasta] = useState("");
  const [abiertoRegistrados, setAbiertoRegistrados] = useState(true);
  const [abiertoHistorial, setAbiertoHistorial] = useState(false);

  useEffect(() => {
    const unsubLotes = onSnapshot(collection(db, "dado_por_cumplido_lotes"), (snap) => {
      setLotes(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      setLoading(false);
    });
    const unsubTrabajadores = onSnapshot(collection(db, "nomina_trabajadores"), (snap) => {
      setTrabajadores(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    return () => {
      unsubLotes();
      unsubTrabajadores();
    };
  }, []);

  // (2026-09-10, a pedido de Fredy) "Ya registrados" se estaba llenando
  // para siempre con TODO lo que Contabilidad hubiera escrito aca
  // (cantidadDespachadaBodega definido), aunque el lote ya llevara rato
  // despachado/recibido en Estado de Despacho. Se separa en dos: lo que
  // todavia sigue su curso (activo) y lo que ya quedo cerrado (historial).
  const registradosActivos = lotes
    .filter((l) => l.cantidadDespachadaBodega !== undefined && l.estadoEnvio !== "enviado" && l.estadoEnvio !== "recibido")
    .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  const registradosHistorial = lotes
    .filter((l) => l.cantidadDespachadaBodega !== undefined && (l.estadoEnvio === "enviado" || l.estadoEnvio === "recibido"))
    .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  function pasaFiltroDG(l) {
    if (filtroDGDesde && (l.fecha || "") < filtroDGDesde) return false;
    if (filtroDGHasta && (l.fecha || "") > filtroDGHasta) return false;
    if (filtroDGBusqueda.trim()) {
      const q = filtroDGBusqueda.trim().toLowerCase();
      const enLote = String(l.numLote || "").toLowerCase().includes(q);
      const enCliente = (l.cliente || "").toLowerCase().includes(q);
      const enReferencia = (l.referencia || "").toLowerCase().includes(q);
      if (!enLote && !enCliente && !enReferencia) return false;
    }
    return true;
  }
  const registradosActivosFiltrados = registradosActivos.filter(pasaFiltroDG);
  const registradosHistorialFiltrados = registradosHistorial.filter(pasaFiltroDG);

  function cargarLoteEnFormulario(l) {
    setLoteEncontrado(l);
    setForm({
      cantidadDespachadaBodega: l.cantidadDespachadaBodega ?? "",
      sacrificios: l.sacrificios ?? "",
      segundas: l.segundas ?? "",
      cobroPlanta: l.cobroPlanta ?? "",
      cobros: (l.cobrosBodega || []).map((c) => ({ ...c })),
    });
    setGuardadoOk(false);
  }

  function buscarLote() {
    const num = busquedaLote.trim();
    if (!num) return;
    const encontrado = lotes.find((l) => String(l.numLote || "").trim() === num);
    if (!encontrado) {
      alert(`No se encontró ningún lote con el número "${num}".`);
      return;
    }
    cargarLoteEnFormulario(encontrado);
  }

  function campoForm(campo, valor) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  function agregarCobroForm() {
    setForm((f) => ({ ...f, cobros: [...f.cobros, { trabajadorId: "", tipo: "", cantidad: "", valor: "" }] }));
  }

  function actualizarCobroForm(idx, campo, valor) {
    setForm((f) => ({ ...f, cobros: f.cobros.map((c, i) => (i === idx ? { ...c, [campo]: valor } : c)) }));
  }

  function quitarCobroForm(idx) {
    setForm((f) => ({ ...f, cobros: f.cobros.filter((_, i) => i !== idx) }));
  }

  async function guardar() {
    if (!loteEncontrado) return;
    setGuardando(true);
    try {
      const cobros = form.cobros
        .filter((c) => c.trabajadorId && Number(c.valor) > 0)
        .map((c) => ({
          trabajadorId: c.trabajadorId,
          trabajadorNombre: trabajadores.find((t) => t.id === c.trabajadorId)?.nombre || "",
          tipo: (c.tipo || "").trim(),
          cantidad: Number(c.cantidad) || 0,
          valor: Number(c.valor) || 0,
          fecha: c.fecha || today(),
          cobrado: c.cobrado === true,
          ...(c.periodoIdCobrado ? { periodoIdCobrado: c.periodoIdCobrado } : {}),
        }));
      await runTransaction(db, async (tx) => {
        const refLote = doc(db, "dado_por_cumplido_lotes", loteEncontrado.id);
        const snapLote = await tx.get(refLote);
        tx.set(refLote, {
          cantidadDespachadaBodega: Number(form.cantidadDespachadaBodega) || 0,
          sacrificios: Number(form.sacrificios) || 0,
          segundas: Number(form.segundas) || 0,
          cobroPlanta: Number(form.cobroPlanta) || 0,
          cobrosBodega: conservarMarcasCobrado(cobros, snapLote.data() ? snapLote.data().cobrosBodega || [] : []),
        }, { merge: true });
      });
      setGuardadoOk(true);
    } finally {
      setGuardando(false);
    }
  }

  async function marcarRecibidosHastaFecha() {
    if (!fechaCorteRecibidos) return;
    const candidatos = lotes.filter(
      (l) => l.estado === "aprobado" && !l.eliminado && l.estadoEnvio !== "recibido" && l.fecha && l.fecha <= fechaCorteRecibidos
    );
    if (!candidatos.length) {
      alert(`No hay lotes pendientes de Recibido con fecha ${fmtFechaISO(fechaCorteRecibidos)} o antes.`);
      return;
    }
    if (
      !window.confirm(
        `¿Marcar como Recibidos los ${candidatos.length} lote(s) con fecha ${fmtFechaISO(fechaCorteRecibidos)} o antes (estén "Por enviar" o "Enviados")? Esta acción no se puede deshacer lote por lote.`
      )
    )
      return;
    setMarcandoRecibidos(true);
    setMarcadosOkCantidad(null);
    try {
      const CHUNK = 450;
      for (let i = 0; i < candidatos.length; i += CHUNK) {
        const grupo = candidatos.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        grupo.forEach((l) => {
          batch.set(doc(db, "dado_por_cumplido_lotes", l.id), { estadoEnvio: "recibido", fechaRecibido: l.fechaEnvio || l.fecha }, { merge: true });
        });
        await batch.commit();
      }
      setMarcadosOkCantidad(candidatos.length);
    } finally {
      setMarcandoRecibidos(false);
    }
  }

  function nuevoRegistro() {
    setMostrarNuevo(true);
    setBusquedaLote("");
    setLoteEncontrado(null);
    setForm({ cantidadDespachadaBodega: "", sacrificios: "", segundas: "", cobroPlanta: "", cobros: [] });
    setGuardadoOk(false);
  }

  const cantCortada = Number(loteEncontrado?.cantCortada) || 0;
  const sumaCobros = (form.cobros || []).reduce((s, c) => s + (Number(c.cantidad) || 0), 0);
  const suma = (Number(form.cantidadDespachadaBodega) || 0) + (Number(form.sacrificios) || 0) + (Number(form.segundas) || 0) + sumaCobros + (Number(form.cobroPlanta) || 0);
  const cuadra = !cantCortada || !suma || suma === cantCortada;

  return (
    <div style={{ minHeight: "100vh", background: `linear-gradient(180deg, ${C.redBg} 0%, ${C.canvas} 260px)`, fontFamily: "'Inter',-apple-system,sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "28px 32px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 48, height: 48, borderRadius: 12, background: C.redBg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, flexShrink: 0 }}>📋</div>
            <div>
              <div style={{ fontSize: 22, fontWeight: 900, color: C.ink, marginBottom: 4 }}>Despachos Generales</div>
              <div style={{ fontSize: 13, color: C.slate, maxWidth: 680 }}>
                Registra lo que se despachó de un lote (Cant. Despachada, Sacrificios, Segundas y Cobros) apenas se sepa — no hace falta esperar a que Bodega organice el despacho físico.
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {onVolver && <Btn variant="secondary" small onClick={onVolver}>← Volver a Bodega</Btn>}
            {onLogout && <Btn variant="ghost" small onClick={onLogout}>⏏ Cerrar sesión</Btn>}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <Btn variant={mostrarNuevo ? "secondary" : "primary"} small onClick={() => (mostrarNuevo ? setMostrarNuevo(false) : nuevoRegistro())}>
            {mostrarNuevo ? "✕ Cerrar" : "+ Nuevo Despacho"}
          </Btn>
          {mostrarNuevo && (
            <div style={{ marginTop: 10, padding: 16, border: `1px solid ${C.border}`, borderRadius: 12, background: C.white }}>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 14 }}>
                <div style={{ flex: 1, maxWidth: 260 }}>
                  <Field label="🔍 Buscar Lote">
                    <FInput value={busquedaLote} onChange={setBusquedaLote} placeholder="Número de lote" onEnter={buscarLote} />
                  </Field>
                </div>
                <Btn variant="secondary" small onClick={buscarLote} disabled={!busquedaLote.trim()}>Buscar</Btn>
              </div>

              {loteEncontrado && (
                <>
                  <div style={{ padding: 12, border: `1px solid ${C.border}`, borderRadius: 10, background: C.canvas, marginBottom: 14 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: C.ink }}>Lote {loteEncontrado.numLote} — {loteEncontrado.referencia || "(sin referencia)"}</div>
                    <div style={{ fontSize: 12, color: C.slate }}>
                      Cliente: <strong>{loteEncontrado.cliente || "—"}</strong> · Cant. Cortada: <strong>{cantCortada || "—"}</strong>
                      <span style={{ marginLeft: 8 }}><EtapaContabilidadBadge lote={loteEncontrado} /></span>
                    </div>
                    {Number(loteEncontrado.faltante?.unidades) > 0 && (
                      <div style={{ marginTop: 6, fontSize: 12, fontWeight: 700, color: C.red }}>
                        ⚠ Faltante registrado por Contabilidad: {loteEncontrado.faltante.unidades} und · {loteEncontrado.faltante.motivo}{loteEncontrado.faltante.nota ? ` — ${loteEncontrado.faltante.nota}` : ""}
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 4 }}>
                    <div style={{ width: 150 }}>
                      <Field label="Cant. Despachada">
                        <FInput type="number" value={form.cantidadDespachadaBodega} onChange={(v) => campoForm("cantidadDespachadaBodega", v)} placeholder="0" />
                      </Field>
                    </div>
                    <div style={{ width: 150 }}>
                      <Field label="Sacrificios">
                        <FInput type="number" value={form.sacrificios} onChange={(v) => campoForm("sacrificios", v)} placeholder="0" />
                      </Field>
                    </div>
                    <div style={{ width: 150 }}>
                      <Field label="Segundas">
                        <FInput type="number" value={form.segundas} onChange={(v) => campoForm("segundas", v)} placeholder="0" />
                      </Field>
                    </div>
                    <div style={{ width: 150 }}>
                      <Field label="Cobro a Planta">
                        <FInput type="number" value={form.cobroPlanta} onChange={(v) => campoForm("cobroPlanta", v)} placeholder="0" />
                      </Field>
                    </div>
                  </div>
                  {!cuadra && (
                    <div style={{ fontSize: 11, color: C.red, fontWeight: 700, marginBottom: 10 }}>
                      Despachada + Sacrificios + Segundas + Cobros + Cobro a Planta debe dar {cantCortada} (ahora suma {suma}).
                    </div>
                  )}

                  <div style={{ marginTop: 6, marginBottom: 16 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 6 }}>
                      Cobros (opcional){form.cobros.length > 0 ? ` — ${form.cobros.length} agregado${form.cobros.length === 1 ? "" : "s"}` : ""}
                    </div>
                    {form.cobros.map((c, idx) => (
                      <div key={idx} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
                        <select
                          value={c.trabajadorId}
                          onChange={(e) => actualizarCobroForm(idx, "trabajadorId", e.target.value)}
                          style={{ padding: "7px 10px", borderRadius: 8, border: `1.5px solid ${C.border}`, fontSize: 13, color: C.ink, background: C.white, fontFamily: "inherit", minWidth: 180 }}
                        >
                          <option value="">Trabajador...</option>
                          {[...trabajadores].sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "")).map((t) => (
                            <option key={t.id} value={t.id}>{t.nombre}</option>
                          ))}
                        </select>
                        <div style={{ width: 200 }}>
                          <FInput value={c.tipo} onChange={(v) => actualizarCobroForm(idx, "tipo", v)} placeholder="Motivo del cobro" />
                        </div>
                        <div style={{ width: 110 }}>
                          <FInput type="number" value={c.cantidad} onChange={(v) => actualizarCobroForm(idx, "cantidad", v)} placeholder="Cantidad" />
                        </div>
                        <div style={{ width: 130 }}>
                          <FInput type="number" value={c.valor} onChange={(v) => actualizarCobroForm(idx, "valor", v)} placeholder="Valor" />
                        </div>
                        {c.cobrado && <span style={{ fontSize: 11, color: C.green, fontWeight: 700 }}>✓ Ya cobrado en Nómina</span>}
                        <span onClick={() => quitarCobroForm(idx)} style={{ cursor: "pointer", color: C.red, fontSize: 12, fontWeight: 700 }}>✕ Quitar</span>
                      </div>
                    ))}
                    <Btn variant="ghost" small onClick={agregarCobroForm}>+ Agregar cobro</Btn>
                  </div>

                  <Btn variant="success" small onClick={guardar} disabled={guardando}>
                    {guardando ? "Guardando..." : "💾 Guardar"}
                  </Btn>
                  {guardadoOk && <span style={{ marginLeft: 10, fontSize: 12, color: C.green, fontWeight: 700 }}>✅ Guardado.</span>}
                </>
              )}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 10, padding: "12px 14px", border: `1px solid ${C.border}`, borderRadius: 10, background: C.white, marginBottom: 14 }}>
          <div style={{ flex: 1, minWidth: 160 }}>
            <Field label="Buscar">
              <FInput value={filtroDGBusqueda} onChange={setFiltroDGBusqueda} placeholder="Número de lote, cliente o referencia..." />
            </Field>
          </div>
          <div style={{ width: 150 }}>
            <Field label="Desde">
              <FInput type="date" value={filtroDGDesde} onChange={setFiltroDGDesde} />
            </Field>
          </div>
          <div style={{ width: 150 }}>
            <Field label="Hasta">
              <FInput type="date" value={filtroDGHasta} onChange={setFiltroDGHasta} />
            </Field>
          </div>
          {(filtroDGBusqueda || filtroDGDesde || filtroDGHasta) && (
            <span
              onClick={() => { setFiltroDGBusqueda(""); setFiltroDGDesde(""); setFiltroDGHasta(""); }}
              style={{ cursor: "pointer", color: C.blue, fontSize: 12, fontWeight: 700, padding: "8px 4px" }}
            >
              Limpiar
            </span>
          )}
        </div>

        <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden", marginBottom: 10, background: C.white }}>
          <div
            onClick={() => setAbiertoRegistrados((v) => !v)}
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, padding: "12px 14px", cursor: "pointer", background: C.canvas }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 800, color: C.ink }}>
              <span style={{ display: "inline-block", transform: abiertoRegistrados ? "rotate(90deg)" : "none", color: C.slate, fontSize: 11 }}>▶</span>
              Ya registrados
              <span style={{ background: C.border, color: C.slate, fontWeight: 700, fontSize: 11, padding: "2px 8px", borderRadius: 20 }}>
                {registradosActivosFiltrados.length}{registradosActivosFiltrados.length !== registradosActivos.length ? ` / ${registradosActivos.length}` : ""}
              </span>
            </div>
            <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
              <div style={{ width: 150 }}>
                <Field label="Marcar recibidos hasta">
                  <FInput type="date" value={fechaCorteRecibidos} onChange={setFechaCorteRecibidos} />
                </Field>
              </div>
              <Btn variant="secondary" small onClick={marcarRecibidosHastaFecha} disabled={marcandoRecibidos}>
                {marcandoRecibidos ? "Marcando..." : "✅ Marcar como recibidos hasta esa fecha"}
              </Btn>
            </div>
          </div>
          {abiertoRegistrados && (
            <div style={{ padding: 12, borderTop: `1px solid ${C.border}` }}>
              {marcadosOkCantidad !== null && (
                <div style={{ fontSize: 12, color: C.green, fontWeight: 700, marginBottom: 10 }}>✅ {marcadosOkCantidad} lote(s) marcado(s) como Recibidos.</div>
              )}
              {loading ? (
                <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>Cargando...</div>
              ) : !registradosActivosFiltrados.length ? (
                <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>
                  {registradosActivos.length ? "Ningún lote coincide con el filtro." : "Todavía no se ha registrado ningún despacho aquí."}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {registradosActivosFiltrados.map((l) => (
                    <div
                      key={l.id}
                      onClick={() => { setMostrarNuevo(true); setBusquedaLote(String(l.numLote || "")); cargarLoteEnFormulario(l); }}
                      style={{ display: "flex", flexDirection: "column", gap: 6, padding: "12px 14px", border: `1px solid ${C.border}`, borderLeft: `4px solid ${colorEstadoEnvioLote(l)}`, borderRadius: 10, fontSize: 12, cursor: "pointer", background: C.white, boxShadow: "0 1px 2px rgba(26,26,46,0.05)" }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
                        <span>
                          <strong style={{ color: C.ink }}>Lote {l.numLote}</strong> <span style={{ color: C.slate }}>· {l.fecha ? fmtFechaISO(l.fecha) : "—"}</span>
                        </span>
                        <EtapaContabilidadBadge lote={l} />
                      </div>
                      <div style={{ color: C.slate }}>{l.referencia || "(sin referencia)"} — {l.cliente || "—"}</div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <ChipStat label="Despachada" value={l.cantidadDespachadaBodega || 0} />
                        <ChipStat label="Sacrificios" value={l.sacrificios || 0} />
                        <ChipStat label="Segundas" value={l.segundas || 0} />
                        {!!l.cobroPlanta && <ChipStat label="Cobro Planta" value={l.cobroPlanta} />}
                      </div>
                      {!!(l.cobrosBodega || []).length && (
                        <div style={{ fontSize: 11, color: C.slate, borderTop: `1px dashed ${C.border}`, paddingTop: 6 }}>
                          Cobros: {l.cobrosBodega.map((c) => `${c.trabajadorNombre} (${c.tipo}): ${fmtMoney((Number(c.valor) || 0) * (Number(c.cantidad) || 1))}`).join(" / ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden", background: C.white }}>
          <div
            onClick={() => setAbiertoHistorial((v) => !v)}
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, padding: "12px 14px", cursor: "pointer", background: C.canvas }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 800, color: C.ink }}>
              <span style={{ display: "inline-block", transform: abiertoHistorial ? "rotate(90deg)" : "none", color: C.slate, fontSize: 11 }}>▶</span>
              🗄️ Historial
              <span style={{ background: C.border, color: C.slate, fontWeight: 700, fontSize: 11, padding: "2px 8px", borderRadius: 20 }}>
                {registradosHistorialFiltrados.length}{registradosHistorialFiltrados.length !== registradosHistorial.length ? ` / ${registradosHistorial.length}` : ""}
              </span>
            </div>
          </div>
          {abiertoHistorial && (
            <div style={{ padding: 12, borderTop: `1px solid ${C.border}` }}>
              {!registradosHistorialFiltrados.length ? (
                <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>
                  {registradosHistorial.length ? "Ningún lote coincide con el filtro." : "Todavía no hay nada en el historial."}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {registradosHistorialFiltrados.map((l) => (
                    <div
                      key={l.id}
                      onClick={() => { setMostrarNuevo(true); setBusquedaLote(String(l.numLote || "")); cargarLoteEnFormulario(l); }}
                      style={{ display: "flex", flexDirection: "column", gap: 6, padding: "12px 14px", border: `1px solid ${C.border}`, borderLeft: `4px solid ${colorEstadoEnvioLote(l)}`, borderRadius: 10, fontSize: 12, cursor: "pointer", background: C.canvas }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
                        <span>
                          <strong style={{ color: C.ink }}>Lote {l.numLote}</strong> <span style={{ color: C.slate }}>· {l.fecha ? fmtFechaISO(l.fecha) : "—"}</span>
                        </span>
                        <EstadoEnvioBadge lote={l} />
                      </div>
                      <div style={{ color: C.slate }}>{l.referencia || "(sin referencia)"} — {l.cliente || "—"}</div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <ChipStat label="Despachada" value={l.cantidadDespachadaBodega || 0} />
                        <ChipStat label="Sacrificios" value={l.sacrificios || 0} />
                        <ChipStat label="Segundas" value={l.segundas || 0} />
                        {!!l.cobroPlanta && <ChipStat label="Cobro Planta" value={l.cobroPlanta} />}
                      </div>
                      {!!(l.cobrosBodega || []).length && (
                        <div style={{ fontSize: 11, color: C.slate, borderTop: `1px dashed ${C.border}`, paddingTop: 6 }}>
                          Cobros: {l.cobrosBodega.map((c) => `${c.trabajadorNombre} (${c.tipo}): ${fmtMoney((Number(c.valor) || 0) * (Number(c.cantidad) || 1))}`).join(" / ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
// ─── Control de Despacho: junta "Despachos Generales" (Contabilidad
// registra lo despachado) y "Estado de Despacho" (Jesus organiza
// transportador/guia/llegada) bajo una sola entrada del hub, con pestañas
// para pasar de una a otra -- a pedido de Fredy (2026-09-10), en vez de
// ser dos tarjetas separadas en el menu principal de Bodega.
function ControlDespachoView({ onVolver, onLogout, puedeRevertirDespacho }) {
  const [sub, setSub] = useState("generales"); // "generales" | "estado"
  return (
    <div style={{ background: C.canvas }}>
      <div style={{ maxWidth: 980, margin: "0 auto", padding: "20px 32px 0" }}>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn variant={sub === "generales" ? "primary" : "secondary"} small onClick={() => setSub("generales")}>
            📋 Despachos Generales
          </Btn>
          <Btn variant={sub === "estado" ? "primary" : "secondary"} small onClick={() => setSub("estado")}>
            🚚 Estado de Despacho
          </Btn>
        </div>
      </div>
      {sub === "generales" ? (
        <DespachosGeneralesView onVolver={onVolver} onLogout={onLogout} />
      ) : (
        <EstadoDespachoView onVolver={onVolver} onLogout={onLogout} puedeRevertirDespacho={puedeRevertirDespacho} />
      )}
    </div>
  );
}

// ─── Punto de entrada de Bodega: antes de caer en Despacho y Saldo (lo que
// ya existía) o en Estado de Despacho (nuevo), se elige uno de los dos --
// son dos flujos totalmente distintos (despachos a Venezuela/Dubo/Colombia
// con su saldo, vs. transportador/guía/llegada de los lotes locales de
// Dado por Cumplido) que no tiene sentido mezclar en un solo menú.
function BodegaHubView({ onSeleccionar, onVolver, onLogout, puedeVerControlDespacho, puedeDevoluciones, puedeDespachoSaldo }) {
  // (2026-09-10, a pedido de Fredy) El hub queda con solo 2 tarjetas --
  // "Control de Despacho" junta adentro (con pestañas) lo que antes eran
  // "Despachos Generales" y "Estado de Despacho" por separado, y las dos
  // tarjetas de conteo (Pendientes de facturar/despachar) se quitan.
  // (2026-09-10, a pedido de Fredy) "Control de Despacho" ahora es opcional
  // por rol -- solo aparece si puedeVerControlDespacho viene en true (permiso
  // "control_despacho" en Roles, o Administrador). Algunos roles deben ver
  // unicamente "Despacho y Saldo".
  const TARJETAS = [
    ...(puedeDespachoSaldo ? [{ tipo: "nav", id: "despacho_saldo", icon: "📦", label: "Despacho y Saldo", desc: "Abonos y saldos.", color: C.violet, bg: C.violetBg }] : []),
    ...(puedeVerControlDespacho ? [{ tipo: "nav", id: "control_despacho", icon: "🎛️", label: "Control de Despacho", desc: "Despachos Generales y Estado de Despacho.", color: C.green, bg: C.greenBg }] : []),
    // (2026-10-20, a pedido de Fredy) Devoluciones de clientes: Bodega marca "Recibida" cuando llega la mercancía y "Despachada de nuevo" cuando sale otra vez.
    ...(puedeDevoluciones ? [{ tipo: "nav", id: "devoluciones", icon: "↩️", label: "Devoluciones", desc: "Devoluciones de clientes: recibir y despachar de nuevo.", color: C.amber, bg: C.amberBg }] : []),
  ];

  return (
    <div style={{ minHeight: "100vh", background: C.canvas, fontFamily: "'Inter',-apple-system,sans-serif", padding: 24 }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      <div style={{ maxWidth: 1000, margin: "0 auto" }}>
        <div style={{ marginBottom: 28 }}>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>📦 Bodega</h2>
          <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>Lo que está pendiente ahora mismo</p>
        </div>

        {TARJETAS.length === 0 && (
          <div style={{ background: C.white, border: `1.5px solid ${C.border}`, borderRadius: 14, padding: 22, fontSize: 13.5, color: C.slate, lineHeight: 1.5, maxWidth: 520 }}>
            Tu rol todavía no tiene opciones activadas en Bodega. Pídele al administrador que las encienda en Administración → Roles → Módulos visibles → 📦 Bodega.
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: 16 }}>
          {TARJETAS.map((t) =>
            t.tipo === "nav" ? (
              <div
                key={t.id}
                onClick={() => onSeleccionar(t.id)}
                style={{ position: "relative", overflow: "hidden", background: C.white, borderRadius: 14, padding: 22, border: `1.5px solid ${C.border}`, cursor: "pointer", transition: "all 0.2s" }}
                onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.borderColor = t.color; }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = "none"; e.currentTarget.style.borderColor = C.border; }}
              >
                <div style={{ position: "absolute", top: -30, right: -30, width: 110, height: 110, borderRadius: "50%", background: t.bg, opacity: 0.6, pointerEvents: "none" }} />
                <div style={{ position: "relative", zIndex: 1 }}>
                  <div style={{ width: 46, height: 46, borderRadius: 12, background: t.bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, marginBottom: 14 }}>{t.icon}</div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: C.ink, marginBottom: 6 }}>{t.label}</div>
                  <div style={{ fontSize: 12, color: C.slate, lineHeight: 1.5, marginBottom: 12 }}>{t.desc}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: t.color }}>Entrar →</div>
                </div>
              </div>
            ) : (
              <div key={t.label} style={{ position: "relative", overflow: "hidden", background: C.white, borderRadius: 14, padding: 22, border: `1.5px solid ${C.border}` }}>
                <div style={{ position: "absolute", top: -30, right: -30, width: 110, height: 110, borderRadius: "50%", background: t.bg, opacity: 0.6, pointerEvents: "none" }} />
                <div style={{ position: "relative", zIndex: 1 }}>
                  <div style={{ width: 46, height: 46, borderRadius: 12, background: t.bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, marginBottom: 14 }}>{t.icon}</div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: C.ink, marginBottom: 6 }}>{t.label}</div>
                  <div style={{ fontSize: 12, color: C.slate, lineHeight: 1.5, marginBottom: 12 }}>{t.desc}</div>
                  <div style={{ background: t.bg, borderRadius: 10, padding: "10px 14px" }}>
                    <div style={{ fontSize: 26, fontWeight: 900, color: t.color, fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>{t.valor}</div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: t.color, opacity: 0.85 }}>{t.unidad}</div>
                  </div>
                </div>
              </div>
            )
          )}
        </div>

        <div style={{ display: "flex", gap: 16, marginTop: 28 }}>
          {onVolver && (
            <button onClick={onVolver} style={{ background: "none", border: "none", color: C.slate, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>
              ← Volver al Inicio
            </button>
          )}
          {onLogout && (
            <button onClick={onLogout} style={{ background: "none", border: "none", color: C.red, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>
              ⏏ Cerrar sesión
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// (2026-09-23, a pedido de Fredy) La Ficha de Recepción de Tela y la
// Bitácora de Telas que vivían acá como módulo aparte "Fichas de Tela" se
// repartieron en otros dos lugares: el ingreso/confirmación de tela ahora
// pasa dentro de cada Preorden (ver App.js, columna "Tela" en
// PreordenesView), y la Bitácora de Telas se mudó a Diseño -> Bitácoras
// (ver BitacorasView en App.js). sincronizarBitacoraTela sigue viviendo en
// App.js sin cambios -- solo cambió DÓNDE se ve ese catálogo.

export default function ModuloBodega({ currentUser, puedeAprobarDespacho, canAccessContabilidad, soloLecturaBodega, puedeVerControlDespacho, puedeVerDespachoSaldo, puedeVerDevoluciones, puedeRevertirDespacho, soloDevoluciones, puedeCambiarEstadoDev, onVolver, onLogout }) {
  // (2026-11-10, a pedido de Fredy) Rol con el permiso "bodega_solo_devoluciones": en Bodega solo ve Devoluciones (el administrador siempre ve todo).
  const soloDev = !currentUser?.isAdmin && !!soloDevoluciones && currentUser?.role !== "Cliente";
  const [vistaElegida, setVista] = useState(soloDev ? "devoluciones" : "hub");
  const vista = soloDev ? "devoluciones" : vistaElegida;
  // Administrador siempre ve "Control de Despacho" aunque el rol no tenga
  // el permiso "control_despacho" -- igual que el resto de banderas de
  // Bodega en este componente.
  const puedeControlDespacho = !!currentUser?.isAdmin || !!puedeVerControlDespacho;
  // (2026-11-23, a pedido de Fredy) Despacho y Saldo y Devoluciones también se activan por rol (Roles → Módulos visibles → 📦 Bodega). Administrador y Cliente (solo lectura, sus módulos van por usuario) mantienen lo de siempre.
  const esCliente = currentUser?.role === "Cliente";
  const puedeDespachoSaldo = !!currentUser?.isAdmin || esCliente || !!puedeVerDespachoSaldo;
  const puedeDevolucionesRol = !esCliente && (!!currentUser?.isAdmin || soloDev || !!puedeVerDevoluciones);
  // (2026-09-14) Igual que arriba, pero para los botones de revertir un
  // lote dentro de Estado de Despacho -- admin siempre los ve, o quien
  // tenga el permiso puntual "revertir_despacho" en su rol.
  const puedeRevertir = !!currentUser?.isAdmin || !!puedeRevertirDespacho;
  if (vista === "despacho_saldo" && puedeDespachoSaldo) {
    return (
      <DespachoYSaldoView
        currentUser={currentUser}
        puedeAprobarDespacho={puedeAprobarDespacho}
        canAccessContabilidad={canAccessContabilidad}
        soloLecturaBodega={soloLecturaBodega}
        onVolver={() => setVista("hub")}
        onLogout={onLogout}
      />
    );
  }
  if (vista === "control_despacho" && puedeControlDespacho) {
    return <ControlDespachoView onVolver={() => setVista("hub")} onLogout={onLogout} puedeRevertirDespacho={puedeRevertir} />;
  }
  if (vista === "devoluciones" && puedeDevolucionesRol) {
    return (
      <div style={{ minHeight: "100vh", background: C.canvas, fontFamily: "'Inter',-apple-system,sans-serif", padding: 24 }}>
        <div style={{ maxWidth: 1000, margin: "0 auto" }}>
          <button onClick={() => (soloDev ? onVolver() : setVista("hub"))} style={{ background: "none", border: "none", color: C.slate, fontSize: 12, cursor: "pointer", fontFamily: "inherit", marginBottom: 12 }}>{soloDev ? "← Volver al Inicio" : "← Volver a Bodega"}</button>
          <DevolucionesBodegaView db={db} currentUser={currentUser} puedeCambiarEstado={!!puedeCambiarEstadoDev} />
        </div>
      </div>
    );
  }
  return <BodegaHubView onSeleccionar={setVista} onVolver={onVolver} onLogout={onLogout} puedeVerControlDespacho={puedeControlDespacho} puedeDevoluciones={puedeDevolucionesRol} puedeDespachoSaldo={puedeDespachoSaldo} />;
}


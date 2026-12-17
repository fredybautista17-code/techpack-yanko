import { useState, useEffect, useRef, useMemo, Fragment, lazy, Suspense } from "react";
import { initializeApp, getApps } from "firebase/app";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { rangoMeses, rangoSugerido, gruposDesdeBusint, nombresConocidos } from "./compras-busint-traer";
import OrdenesCompraView from "./contabilidad-ordenes-compra";
const CostosMuestrasContabilidad = lazy(() => import("./costos-muestras-contabilidad")); // (2026-11-26) antes era la pestaña «💲 Costos» del Cronograma de Muestras
import { DevolucionesFacturacionView } from "./devoluciones-cliente";
import { precioVendidoDe, versionVendidaDe, redondeaPrecio, ivaDeCostos, revisarPrecioFacturado } from "./precio-vendido";
import DadoPorCumplidoTablero from "./dado-por-cumplido-tablero";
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
function ultimoDiaMes(mes) {
  const [y, m] = mes.split("-").map(Number);
  return new Date(y, m, 0).getDate();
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
function fmtNum(n) {
  return Number(n || 0).toLocaleString("es-CO");
}
function mesLabel(m, a) {
  return new Date(a, m - 1, 1).toLocaleDateString("es-CO", {
    month: "long",
    year: "numeric",
  });
}
// ─── UI ATOMS ─────────────────────────────────────────────────────────────────
function Btn({ children, onClick, variant = "primary", small, disabled }) {
  const S = {
    primary: { background: C.ink, color: C.white, border: "none" },
    secondary: {
      background: C.canvas,
      color: C.ink,
      border: `1px solid ${C.border}`,
    },
    success: { background: C.green, color: C.white, border: "none" },
    danger: { background: C.red, color: C.white, border: "none" },
    ghost: {
      background: "transparent",
      color: C.blue,
      border: `1.5px solid ${C.blue}`,
    },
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
function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label
        style={{
          display: "block",
          fontSize: 11,
          fontWeight: 700,
          color: C.slate,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          marginBottom: 6,
        }}
      >
        {label}
      </label>
      {children}
    </div>
  );
}
function FInput({ value, onChange, placeholder, type = "text", icon }) {
  const input = (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      style={{
        width: "100%",
        padding: icon ? "9px 12px 9px 32px" : "9px 12px",
        border: `1.5px solid ${C.border}`,
        borderRadius: 8,
        fontSize: 14,
        color: C.ink,
        background: C.white,
        outline: "none",
        fontFamily: "inherit",
      }}
    />
  );
  // (2026-09-26, a pedido de Fredy) `icon` opcional -- para el buscador de
  // Cuentas por Pagar se pasa "🔍" y se pinta a la izquierda, dentro del
  // cuadro. Sin `icon` queda igual que antes.
  if (!icon) return input;
  return (
    <div style={{ position: "relative" }}>
      <span style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontSize: 13, opacity: 0.55, pointerEvents: "none" }}>{icon}</span>
      {input}
    </div>
  );
}
function FSel({ value, onChange, options }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{
        width: "100%",
        padding: "9px 12px",
        border: `1.5px solid ${C.border}`,
        borderRadius: 8,
        fontSize: 14,
        color: C.ink,
        background: C.white,
        outline: "none",
        fontFamily: "inherit",
      }}
    >
      <option value="">— Seleccionar —</option>
      {options.map((o) => (
        <option key={o.value || o} value={o.value || o}>
          {o.label || o}
        </option>
      ))}
    </select>
  );
}
function Modal({ title, onClose, children, width = 560 }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(26,26,46,0.55)",
        zIndex: 200,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: C.white,
          borderRadius: 14,
          width: "100%",
          maxWidth: width,
          maxHeight: "90vh",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 24px 80px rgba(26,26,46,0.18)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: "18px 24px",
            borderBottom: `1px solid ${C.border}`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexShrink: 0,
          }}
        >
          <span style={{ fontWeight: 800, fontSize: 16, color: C.ink }}>
            {title}
          </span>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              fontSize: 22,
              cursor: "pointer",
              color: C.slate,
            }}
          >
            ×
          </button>
        </div>
        <div style={{ padding: 24, overflowY: "auto" }}>{children}</div>
      </div>
    </div>
  );
}
function KPI({ icon, label, value, color, bg, sub }) {
  return (
    <div
      style={{
        background: bg || C.canvas,
        borderRadius: 12,
        padding: "16px 18px",
        border: `1px solid ${color}22`,
      }}
    >
      <div style={{ fontSize: 22, marginBottom: 4 }}>{icon}</div>
      <div style={{ fontSize: 22, fontWeight: 900, color, lineHeight: 1 }}>
        {value}
      </div>
      <div
        style={{ fontSize: 11, color: C.slate, marginTop: 4, fontWeight: 600 }}
      >
        {label}
      </div>
      {sub && (
        <div style={{ fontSize: 11, color, fontWeight: 700, marginTop: 2 }}>
          {sub}
        </div>
      )}
    </div>
  );
}
// ─── CATEGORÍAS POR DEFECTO ───────────────────────────────────────────────────
const CATS_INGRESO = [
  "Anticipo Nómina",
  "Anticipo Insumos",
  "Anticipo Tela",
  "Anticipo Maquinaria",
];
const CATS_EGRESO = [
  "Nómina",
  "Materia prima",
  "Servicios públicos",
  "Arriendo",
  "Transporte",
  "Impuestos",
  "Préstamos pagados",
  "Gastos administrativos",
  "Otros egresos",
];
// ─── NUEVO MOVIMIENTO MODAL ───────────────────────────────────────────────────
function NuevoMovimientoModal({ tipo, onSave, onClose, clientesDiseno, rubros }) {
  const [form, setForm] = useState({
    fecha: today(),
    categoria: "",
    descripcion: "",
    valor: "",
    referencia: "",
    proveedor: "",
  });
  // Distribución del ingreso entre rubros (opcional). Lo que no se reparta
  // queda como "disponible" — caja libre, no comprometida a ningún gasto.
  const [distribucion, setDistribucion] = useState([]);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const cats = tipo === "ingreso" ? CATS_INGRESO : CATS_EGRESO;
  const esIngreso = tipo === "ingreso";
  const valorNum = parseFloat(form.valor) || 0;
  const distribuido = distribucion.reduce((s, d) => s + (parseFloat(d.monto) || 0), 0);
  const disponible = valorNum - distribuido;
  function agregarFilaDistribucion() {
    setDistribucion((d) => [...d, { codConcep: "", concepto: "", monto: "" }]);
  }
  function actualizarFilaDistribucion(i, patch) {
    setDistribucion((d) => d.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  }
  function quitarFilaDistribucion(i) {
    setDistribucion((d) => d.filter((_, idx) => idx !== i));
  }
  function save() {
    if (!form.fecha || !form.categoria || !form.valor) return;
    if (esIngreso && distribuido > valorNum) return;
    onSave({
      id: uid(),
      tipo,
      fecha: form.fecha,
      categoria: form.categoria,
      descripcion: form.descripcion,
      valor: valorNum,
      referencia: form.referencia,
      proveedor: form.proveedor,
      ...(esIngreso
        ? {
            cliente: form.proveedor,
            distribucion: distribucion
              .filter((d) => d.codConcep && (parseFloat(d.monto) || 0) > 0)
              .map((d) => ({ codConcep: d.codConcep, concepto: d.concepto, fecha: form.fecha, monto: parseFloat(d.monto) || 0 })),
          }
        : {}),
      creadoEn: new Date().toISOString(),
    });
    onClose();
  }
  return (
    <Modal
      title={esIngreso ? "Nuevo Ingreso" : "Nuevo Egreso"}
      onClose={onClose}
      width={500}
    >
      <div
        style={{
          padding: "10px 14px",
          background: esIngreso ? C.greenBg : C.redBg,
          borderRadius: 8,
          marginBottom: 20,
          fontSize: 13,
          fontWeight: 700,
          color: esIngreso ? C.green : C.red,
        }}
      >
        {esIngreso
          ? "💵 Registrar entrada de dinero"
          : "💸 Registrar salida de dinero"}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Fecha">
          <FInput type="date" value={form.fecha} onChange={set("fecha")} />
        </Field>
        <Field label="Valor $">
          <FInput
            type="number"
            value={form.valor}
            onChange={set("valor")}
            placeholder="Ej: 500000"
          />
        </Field>
      </div>
      <Field label="Categoría">
        <FSel
          value={form.categoria}
          onChange={set("categoria")}
          options={cats}
        />
      </Field>
      <Field label="Descripción">
        <FInput
          value={form.descripcion}
          onChange={set("descripcion")}
          placeholder="Descripción del movimiento"
        />
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label={esIngreso ? "Cliente" : "Proveedor / Destino"}>
          {esIngreso ? (
            <FSel
              value={form.proveedor}
              onChange={set("proveedor")}
              options={(clientesDiseno || []).map((c) => c.nombre)}
            />
          ) : (
            <FInput
              value={form.proveedor}
              onChange={set("proveedor")}
              placeholder="Nombre proveedor"
            />
          )}
        </Field>
        <Field label="N° Referencia / Factura">
          <FInput
            value={form.referencia}
            onChange={set("referencia")}
            placeholder="Ej: FAC-001"
          />
        </Field>
      </div>
      {esIngreso && (
        <div style={{ marginTop: 4, marginBottom: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <label
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: C.slate,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
              }}
            >
              Distribución por rubro (opcional)
            </label>
            <button
              onClick={agregarFilaDistribucion}
              style={{
                background: "none",
                border: `1px solid ${C.blue}`,
                borderRadius: 6,
                padding: "3px 10px",
                color: C.blue,
                fontWeight: 700,
                fontSize: 11,
                cursor: "pointer",
              }}
            >
              + Agregar rubro
            </button>
          </div>
          {distribucion.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
              {distribucion.map((row, i) => (
                <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <select
                    value={row.codConcep}
                    onChange={(e) => {
                      const r = (rubros || []).find((x) => x.codConcep === e.target.value);
                      actualizarFilaDistribucion(i, { codConcep: e.target.value, concepto: r?.concepto || "" });
                    }}
                    style={{
                      flex: 1,
                      padding: "7px 10px",
                      border: `1.5px solid ${C.border}`,
                      borderRadius: 8,
                      fontSize: 13,
                      color: C.ink,
                      background: C.white,
                      outline: "none",
                      fontFamily: "inherit",
                    }}
                  >
                    <option value="">— Rubro —</option>
                    {(rubros || []).map((r) => (
                      <option key={r.codConcep} value={r.codConcep}>
                        {r.concepto}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={row.monto}
                    onChange={(e) => actualizarFilaDistribucion(i, { monto: e.target.value })}
                    placeholder="Monto"
                    style={{
                      width: 140,
                      padding: "7px 10px",
                      border: `1.5px solid ${C.border}`,
                      borderRadius: 8,
                      fontSize: 13,
                      color: C.ink,
                      background: C.white,
                      outline: "none",
                      fontFamily: "inherit",
                    }}
                  />
                  <button
                    onClick={() => quitarFilaDistribucion(i)}
                    style={{
                      background: C.redBg,
                      border: "none",
                      borderRadius: 6,
                      padding: "6px 9px",
                      color: C.red,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "8px 12px",
              background: disponible < 0 ? C.redBg : C.greenBg,
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              color: disponible < 0 ? C.red : C.green,
            }}
          >
            <span>Disponible (sin asignar a rubro)</span>
            <span>{fmtCOP(disponible)}</span>
          </div>
        </div>
      )}
      <div
        style={{
          display: "flex",
          gap: 10,
          justifyContent: "flex-end",
          marginTop: 8,
        }}
      >
        <Btn variant="secondary" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn
          variant={esIngreso ? "success" : "danger"}
          onClick={save}
          disabled={!form.fecha || !form.categoria || !form.valor || (esIngreso && disponible < 0)}
        >
          {esIngreso ? "+ Registrar Ingreso" : "- Registrar Egreso"}
        </Btn>
      </div>
    </Modal>
  );
}
// ─── ASIGNAR POR RUBRO (POST-INGRESO) ─────────────────────────────────────────
// Permite, desde la tabla de Flujo de Caja, ir repartiendo un abono ya
// registrado entre los rubros donde efectivamente se gastó — sin tener que
// hacerlo todo en el momento de crear el ingreso. Cada línea lleva su propia
// fecha, siempre dentro del mes en que quedó registrado el abono.
function AsignarRubroModal({ movimiento, rubros, onUpdate, onClose }) {
  const mes = movimiento.fecha?.slice(0, 7) || today().slice(0, 7);
  const minFecha = `${mes}-01`;
  const maxFecha = `${mes}-${String(ultimoDiaMes(mes)).padStart(2, "0")}`;
  const [lineas, setLineas] = useState(
    (movimiento.distribucion || []).map((d) => ({
      codConcep: d.codConcep,
      concepto: d.concepto,
      fecha: d.fecha && d.fecha.slice(0, 7) === mes ? d.fecha : movimiento.fecha,
      monto: d.monto,
    }))
  );
  const asignado = lineas.reduce((s, l) => s + (parseFloat(l.monto) || 0), 0);
  const disponible = movimiento.valor - asignado;
  function agregarLinea() {
    setLineas((ls) => [...ls, { codConcep: "", concepto: "", fecha: movimiento.fecha, monto: "" }]);
  }
  function actualizarLinea(i, patch) {
    setLineas((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function quitarLinea(i) {
    setLineas((ls) => ls.filter((_, idx) => idx !== i));
  }
  function guardar() {
    const limpio = lineas
      .filter((l) => l.codConcep && (parseFloat(l.monto) || 0) > 0)
      .map((l) => ({ codConcep: l.codConcep, concepto: l.concepto, fecha: l.fecha || movimiento.fecha, monto: parseFloat(l.monto) || 0 }));
    onUpdate(movimiento.id, limpio);
    onClose();
  }
  async function exportarExcel() {
    const XLSX = await import("xlsx");
    const rows = [
      {
        Código: "",
        Concepto: "ABONO INICIAL",
        Fecha: movimiento.fecha,
        Valor: movimiento.valor,
      },
      ...lineas
        .filter((l) => l.codConcep)
        .map((l) => ({
          Código: l.codConcep,
          Concepto: l.concepto,
          Fecha: l.fecha,
          Valor: parseFloat(l.monto) || 0,
        })),
    ];
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Distribución");
    XLSX.writeFile(wb, `distribucion_${(movimiento.proveedor || "abono").replace(/\s+/g, "_")}_${mes}.xlsx`);
  }
  return (
    <Modal title="Asignar por rubro" onClose={onClose} width={700}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3,1fr)",
          gap: 10,
          padding: "12px 14px",
          background: C.blueBg,
          borderRadius: 8,
          marginBottom: 18,
          fontSize: 12,
          color: C.blue,
        }}
      >
        <div>
          <div style={{ fontWeight: 700 }}>Cliente</div>
          <div>{movimiento.proveedor || "—"}</div>
        </div>
        <div>
          <div style={{ fontWeight: 700 }}>Abono total</div>
          <div>{fmtCOP(movimiento.valor)}</div>
        </div>
        <div>
          <div style={{ fontWeight: 700 }}>Disponible</div>
          <div style={{ color: disponible < 0 ? C.red : C.blue, fontWeight: 700 }}>{fmtCOP(disponible)}</div>
        </div>
      </div>
      {lineas.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
          {lineas.map((l, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <select
                value={l.codConcep}
                onChange={(e) => {
                  const r = (rubros || []).find((x) => x.codConcep === e.target.value);
                  actualizarLinea(i, { codConcep: e.target.value, concepto: r?.concepto || "" });
                }}
                style={{
                  flex: 2,
                  padding: "7px 10px",
                  border: `1.5px solid ${C.border}`,
                  borderRadius: 8,
                  fontSize: 13,
                  color: C.ink,
                  background: C.white,
                  outline: "none",
                  fontFamily: "inherit",
                }}
              >
                <option value="">— Rubro —</option>
                {(rubros || []).map((r) => (
                  <option key={r.codConcep} value={r.codConcep}>
                    {r.concepto}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={l.fecha || ""}
                min={minFecha}
                max={maxFecha}
                onChange={(e) => actualizarLinea(i, { fecha: e.target.value })}
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  border: `1.5px solid ${C.border}`,
                  borderRadius: 8,
                  fontSize: 13,
                  color: C.ink,
                  background: C.white,
                  outline: "none",
                  fontFamily: "inherit",
                }}
              />
              <input
                type="number"
                value={l.monto}
                onChange={(e) => actualizarLinea(i, { monto: e.target.value })}
                placeholder="Monto"
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  border: `1.5px solid ${C.border}`,
                  borderRadius: 8,
                  fontSize: 13,
                  color: C.ink,
                  background: C.white,
                  outline: "none",
                  fontFamily: "inherit",
                }}
              />
              <button
                onClick={() => quitarLinea(i)}
                style={{
                  background: C.redBg,
                  border: "none",
                  borderRadius: 6,
                  padding: "6px 9px",
                  color: C.red,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      <button
        onClick={agregarLinea}
        style={{
          background: "none",
          border: `1px solid ${C.blue}`,
          borderRadius: 6,
          padding: "5px 12px",
          color: C.blue,
          fontWeight: 700,
          fontSize: 12,
          cursor: "pointer",
          marginBottom: 18,
        }}
      >
        + Agregar línea
      </button>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <button
          onClick={exportarExcel}
          disabled={!lineas.length}
          style={{
            background: C.canvas,
            border: `1px solid ${C.border}`,
            borderRadius: 8,
            padding: "8px 14px",
            color: C.ink,
            fontWeight: 700,
            fontSize: 12,
            cursor: lineas.length ? "pointer" : "not-allowed",
            opacity: lineas.length ? 1 : 0.5,
          }}
        >
          📤 Exportar a Excel
        </button>
        <div style={{ display: "flex", gap: 10 }}>
          <Btn variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <Btn variant="danger" onClick={guardar} disabled={disponible < 0}>
            Guardar
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
// ─── IMPORTAR EGRESOS DESDE EXCEL ─────────────────────────────────────────────
// Lee la primera hoja de un archivo .xlsx/.xls y detecta columnas por nombre
// de encabezado (Fecha, Categoría, Descripción, Valor, Proveedor, Referencia),
// sin importar mayúsculas/tildes ni el orden en que vengan. Filas sin valor,
// categoría ni descripción se descartan por vacías.
function normalizarEncabezado(k) {
  return String(k)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}
function excelValorAFecha(val) {
  if (typeof val === "number") {
    const d = new Date(Math.round((val - 25569) * 86400 * 1000));
    return d.toISOString().slice(0, 10);
  }
  const s = String(val || "").trim();
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) {
    let [, dd, mm, yy] = m;
    if (yy.length === 2) yy = "20" + yy;
    return `${yy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  return s;
}
function excelValorANumero(val) {
  if (typeof val === "number") return val;
  const s = String(val || "").replace(/[^\d,.-]/g, "");
  if (!s) return 0;
  const normalizado = s.includes(",") && s.lastIndexOf(",") > s.lastIndexOf(".")
    ? s.replace(/\./g, "").replace(",", ".")
    : s.replace(/,/g, "");
  return parseFloat(normalizado) || 0;
}
async function parseExcelEgresos(file) {
  const XLSX = await import("xlsx");
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });
  const out = [];
  rows.forEach((row) => {
    const map = {};
    Object.keys(row).forEach((k) => {
      map[normalizarEncabezado(k)] = row[k];
    });
    const fechaRaw = map["fecha"] ?? map["date"] ?? "";
    const categoria = map["categoria"] ?? map["concepto"] ?? map["tipo"] ?? "";
    const descripcion = map["descripcion"] ?? map["detalle"] ?? map["observacion"] ?? map["observaciones"] ?? "";
    const valorRaw = map["valor"] ?? map["monto"] ?? map["total"] ?? map["importe"] ?? "";
    const proveedor = map["proveedor"] ?? map["beneficiario"] ?? map["destino"] ?? map["tercero"] ?? "";
    const referencia = map["referencia"] ?? map["factura"] ?? map["no factura"] ?? map["numero"] ?? map["no"] ?? map["no."] ?? "";
    const valor = excelValorANumero(valorRaw);
    if (!valor && !categoria && !descripcion) return;
    out.push({
      fecha: excelValorAFecha(fechaRaw) || today(),
      categoria: String(categoria || "Otros egresos").trim(),
      descripcion: String(descripcion || "").trim(),
      valor,
      proveedor: String(proveedor || "").trim(),
      referencia: String(referencia || "").trim(),
      incluir: true,
    });
  });
  return out;
}
function ImportarExcelModal({ onSave, onClose }) {
  const [paso, setPaso] = useState(1);
  const [filas, setFilas] = useState([]);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  async function handleFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    setError("");
    setCargando(true);
    try {
      const parsed = await parseExcelEgresos(f);
      if (!parsed.length) {
        setError("No se encontraron filas válidas. Revisa que la primera fila tenga encabezados como Fecha, Valor, Categoría.");
      } else {
        setFilas(parsed);
        setPaso(2);
      }
    } catch (err) {
      setError("No se pudo leer el archivo. Verifica que sea un Excel válido (.xlsx o .xls).");
    }
    setCargando(false);
  }
  function toggleFila(i) {
    setFilas((fs) => fs.map((f, idx) => (idx === i ? { ...f, incluir: !f.incluir } : f)));
  }
  function confirmar() {
    filas.filter((f) => f.incluir).forEach((f) => {
      onSave({
        id: uid(),
        tipo: "egreso",
        fecha: f.fecha,
        categoria: f.categoria,
        descripcion: f.descripcion,
        valor: f.valor,
        referencia: f.referencia,
        proveedor: f.proveedor,
        creadoEn: new Date().toISOString(),
      });
    });
    onClose();
  }
  const seleccionadas = filas.filter((f) => f.incluir).length;
  return (
    <Modal title="Importar egresos desde Excel" onClose={onClose} width={760}>
      {paso === 1 && (
        <div>
          <div
            style={{
              padding: "12px 14px",
              background: C.blueBg,
              borderRadius: 8,
              marginBottom: 18,
              fontSize: 13,
              color: C.blue,
              lineHeight: 1.5,
            }}
          >
            Sube un archivo Excel (.xlsx o .xls) con tus egresos. La primera fila debe tener encabezados de columna — por ejemplo <strong>Fecha, Categoría, Descripción, Valor, Proveedor, Referencia</strong>. No importa el orden ni si faltan tildes; el sistema los detecta automáticamente.
          </div>
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={handleFile}
            disabled={cargando}
            style={{
              width: "100%",
              padding: "9px 12px",
              border: `1.5px solid ${C.border}`,
              borderRadius: 8,
              fontSize: 14,
              color: C.ink,
              background: C.white,
              fontFamily: "inherit",
            }}
          />
          {cargando && <div style={{ fontSize: 13, color: C.slate, marginTop: 10 }}>Leyendo archivo...</div>}
          {error && (
            <div
              style={{
                marginTop: 14,
                padding: "10px 14px",
                background: C.redBg,
                borderRadius: 8,
                fontSize: 13,
                color: C.red,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
            <Btn variant="secondary" onClick={onClose}>
              Cancelar
            </Btn>
          </div>
        </div>
      )}
      {paso === 2 && (
        <div>
          <div style={{ fontSize: 13, color: C.slate, marginBottom: 14 }}>
            Se encontraron <strong>{filas.length}</strong> fila{filas.length !== 1 ? "s" : ""}. Desmarca las que no quieras importar.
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
                  {["", "Fecha", "Categoría", "Descripción", "Proveedor", "Valor"].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: "8px 10px",
                        color: C.seam,
                        textAlign: "left",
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
                {filas.map((f, i) => (
                  <tr
                    key={i}
                    style={{
                      background: f.incluir ? C.white : C.canvas,
                      opacity: f.incluir ? 1 : 0.5,
                      borderBottom: `1px solid ${C.border}`,
                    }}
                  >
                    <td style={{ padding: "6px 10px" }}>
                      <input type="checkbox" checked={f.incluir} onChange={() => toggleFila(i)} />
                    </td>
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>{f.fecha}</td>
                    <td style={{ padding: "6px 10px" }}>{f.categoria}</td>
                    <td style={{ padding: "6px 10px" }}>{f.descripcion || "—"}</td>
                    <td style={{ padding: "6px 10px" }}>{f.proveedor || "—"}</td>
                    <td style={{ padding: "6px 10px", fontWeight: 700, color: C.red, whiteSpace: "nowrap" }}>
                      {fmtCOP(f.valor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <Btn variant="secondary" onClick={() => { setPaso(1); setFilas([]); }}>
              ← Volver
            </Btn>
            <Btn variant="danger" onClick={confirmar} disabled={!seleccionadas}>
              Importar {seleccionadas} egreso{seleccionadas !== 1 ? "s" : ""}
            </Btn>
          </div>
        </div>
      )}
    </Modal>
  );
}
// ─── IMPORTAR COMPRAS BUSINT (COMPARATIVO POR CONCEPTO) ───────────────────────
// A diferencia de los egresos manuales, un export de Busint trae MUCHAS filas
// (una por factura) repitiendo el mismo concepto varias veces dentro del mismo
// mes. Aquí se agrupan y se suman por Código de Concepto + Mes usando la
// columna Vbruto (valor bruto, antes de IVA/retenciones), que es la que pidió
// el usuario para el comparativo — no "Total".
function fmtMesLargo(mes) {
  if (!mes) return "";
  return new Date(mes + "-02").toLocaleDateString("es-CO", { month: "long", year: "numeric" });
}
function fmtMesCorto(mes) {
  if (!mes) return "";
  return new Date(mes + "-02").toLocaleDateString("es-CO", { month: "short", year: "2-digit" });
}
async function parseBusintCompras(file) {
  const XLSX = await import("xlsx");
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });
  const grupos = {};
  rows.forEach((row) => {
    const map = {};
    Object.keys(row).forEach((k) => {
      map[normalizarEncabezado(k)] = row[k];
    });
    const codConcep = String(map["codconcep"] ?? "").trim();
    const concepto = String(map["concepto"] ?? "").trim();
    if (!codConcep && !concepto) return;
    const fechaRaw = map["fechaini"] ?? map["fecha"] ?? "";
    const fecha = excelValorAFecha(fechaRaw);
    const mes = fecha ? fecha.slice(0, 7) : "";
    if (!mes) return;
    const vbruto = excelValorANumero(map["vbruto"] ?? "");
    const key = `${mes}__${codConcep}__${concepto}`;
    if (!grupos[key]) {
      grupos[key] = { mes, codConcep, concepto, valor: 0, entradas: 0 };
    }
    grupos[key].valor += vbruto;
    grupos[key].entradas += 1;
  });
  return Object.values(grupos).sort((a, b) => b.valor - a.valor);
}
function ImportarBusintModal({ comprasExistentes, onConfirm, onClose }) {
  const [paso, setPaso] = useState(1);
  const [grupos, setGrupos] = useState([]);
  const [reemplazar, setReemplazar] = useState({});
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  // (2026-11-10, a pedido de Fredy) «Traer de Busint»: lee las compras directo de la API en vez del Excel. Mismo paso 2 de revisión.
  const sugerido = rangoSugerido(comprasExistentes);
  const [desde, setDesde] = useState(sugerido.desde);
  const [hasta, setHasta] = useState(sugerido.hasta);
  const [origenBusint, setOrigenBusint] = useState(null);
  function mostrarGrupos(parsed) {
    setGrupos(parsed.map((g) => ({ ...g, incluir: true })));
    const mesesPresentes = [...new Set(parsed.map((g) => g.mes))];
    const init = {};
    mesesPresentes.forEach((m) => {
      init[m] = comprasExistentes.some((c) => c.mes === m);
    });
    setReemplazar(init);
    setPaso(2);
  }
  async function traerDeBusint() {
    const meses = rangoMeses(desde, hasta);
    if (!meses.length) {
      setError("Revisa los meses: «Desde» no puede ser posterior a «Hasta» y el rango máximo es de 12 meses.");
      return;
    }
    setError("");
    setCargando(true);
    try {
      const resp = (await httpsCallable(functionsClient, "getGastosMesBusint", { timeout: 330000 })({ meses })).data;
      if (!resp?.encontrada) {
        setError(resp?.diagnostico?.mensaje || "Busint no devolvió una tabla de compras con concepto, fecha y valor. Usa el Excel mientras se revisa.");
      } else {
        const parsed = gruposDesdeBusint(resp, nombresConocidos(comprasExistentes));
        if (!parsed.length) {
          const f = resp.fechasTabla || {};
          setError(`Busint no trae compras en ${meses.length === 1 ? "ese mes" : "esos meses"}${f.hasta ? ` (la tabla llega hasta ${f.hasta})` : ""}.`);
        } else {
          setOrigenBusint({ tabla: resp.tabla, valorEsTotal: !!resp.valorEsTotal, consultadoEn: resp.consultadoEn, meses });
          mostrarGrupos(parsed);
        }
      }
    } catch (err) {
      setError(`No se pudo traer de Busint: ${err?.message || err}`);
    }
    setCargando(false);
  }
  async function handleFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    setError("");
    setCargando(true);
    try {
      const parsed = await parseBusintCompras(f);
      if (!parsed.length) {
        setError("No se encontraron filas válidas. Verifica que el archivo tenga las columnas CodConcep, Concepto, Fechaini y Vbruto (export de Busint).");
      } else {
        setOrigenBusint(null);
        mostrarGrupos(parsed);
      }
    } catch (err) {
      setError("No se pudo leer el archivo. Verifica que sea un Excel válido (.xlsx o .xls) exportado de Busint.");
    }
    setCargando(false);
  }
  function toggleGrupo(i) {
    setGrupos((gs) => gs.map((g, idx) => (idx === i ? { ...g, incluir: !g.incluir } : g)));
  }
  const mesesPresentes = [...new Set(grupos.map((g) => g.mes))].sort();
  const seleccionados = grupos.filter((g) => g.incluir);
  const sinNombre = seleccionados.filter((g) => !g.concepto).length;
  const totalSeleccionado = seleccionados.reduce((s, g) => s + g.valor, 0);
  function confirmar() {
    onConfirm(
      seleccionados.map((g) => ({
        id: uid(),
        mes: g.mes,
        codConcep: g.codConcep,
        concepto: g.concepto,
        valor: g.valor,
        entradas: g.entradas,
        creadoEn: new Date().toISOString(),
      })),
      reemplazar
    );
    onClose();
  }
  return (
    <Modal title="Importar compras Busint" onClose={onClose} width={860}>
      {paso === 1 && (
        <div>
          <div
            style={{
              padding: "12px 14px",
              background: C.blueBg,
              borderRadius: 8,
              marginBottom: 18,
              fontSize: 13,
              color: C.blue,
              lineHeight: 1.5,
            }}
          >
            Sube el export de Busint del mes (.xlsx). El sistema agrupa automáticamente todas las filas repetidas por <strong>Código de Concepto</strong> y las suma usando la columna <strong>Vbruto</strong>, dentro del mes de cada fecha.
          </div>
          <div style={{ padding: "12px 14px", border: `1.5px solid ${C.border}`, borderRadius: 8, marginBottom: 14, background: C.white }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: C.ink, marginBottom: 8 }}>Traer directo de Busint (sin Excel)</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              {[["Desde", desde, setDesde], ["Hasta", hasta, setHasta]].map(([et, v, set]) => (
                <label key={et} style={{ fontSize: 11, fontWeight: 700, color: C.slate, display: "flex", flexDirection: "column", gap: 4 }}>
                  {et}
                  <input
                    type="month"
                    value={v}
                    onChange={(e) => set(e.target.value)}
                    disabled={cargando}
                    style={{ padding: "7px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, fontFamily: "inherit" }}
                  />
                </label>
              ))}
              <Btn variant="danger" onClick={traerDeBusint} disabled={cargando}>
                {cargando ? "Consultando Busint..." : "Traer de Busint"}
              </Btn>
            </div>
            <div style={{ fontSize: 11, color: C.slate, marginTop: 8, lineHeight: 1.45 }}>
              Sugerido: desde el mes siguiente al último cargado hasta el mes actual. Puede tardar un minuto. Antes de guardar vas a ver la tabla para revisarla y compararla con tu Excel.
            </div>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.slate, margin: "0 0 6px" }}>O sube el Excel:</div>
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={handleFile}
            disabled={cargando}
            style={{
              width: "100%",
              padding: "9px 12px",
              border: `1.5px solid ${C.border}`,
              borderRadius: 8,
              fontSize: 14,
              color: C.ink,
              background: C.white,
              fontFamily: "inherit",
            }}
          />
          {cargando && <div style={{ fontSize: 13, color: C.slate, marginTop: 10 }}>Leyendo archivo...</div>}
          {error && (
            <div
              style={{
                marginTop: 14,
                padding: "10px 14px",
                background: C.redBg,
                borderRadius: 8,
                fontSize: 13,
                color: C.red,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
            <Btn variant="secondary" onClick={onClose}>
              Cancelar
            </Btn>
          </div>
        </div>
      )}
      {paso === 2 && (
        <div>
          <div style={{ fontSize: 13, color: C.slate, marginBottom: 14 }}>
            Se agruparon en <strong>{grupos.length}</strong> conceptos. Desmarca los que no quieras importar.
          </div>
          {sinNombre > 0 && (
            <div style={{ padding: "10px 14px", borderRadius: 8, marginBottom: 12, fontSize: 12, lineHeight: 1.5, background: C.amberBg, color: C.amber, fontWeight: 600 }}>
              {sinNombre} concepto{sinNombre !== 1 ? "s" : ""} sin nombre (marcados en ámbar). Ese código no existe en tus meses cargados ni en el catálogo de Busint: si lo importas así, aparecerá solo con el código en el comparativo.
            </div>
          )}
          {origenBusint && (
            <div style={{ padding: "10px 14px", borderRadius: 8, marginBottom: 12, fontSize: 12, lineHeight: 1.5, background: origenBusint.valorEsTotal ? C.amberBg : C.blueBg, color: origenBusint.valorEsTotal ? C.amber : C.blue, fontWeight: 600 }}>
              Traído de Busint (tabla «{origenBusint.tabla}»){origenBusint.consultadoEn ? ` · ${new Date(origenBusint.consultadoEn).toLocaleString("es-CO")}` : ""}.
              {origenBusint.valorEsTotal
                ? " OJO: esta tabla solo trae el TOTAL de cada factura (incluye IVA), no el Vbruto del Excel. Compara el total de un mes con tu Excel antes de importar: puede salir mayor."
                : " Compara el total de un mes con tu Excel la primera vez, para confirmar que cuadra."}
            </div>
          )}
          {mesesPresentes.map((mes) => {
            const yaExiste = comprasExistentes.some((c) => c.mes === mes);
            return (
              <label
                key={mes}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 12px",
                  background: yaExiste ? C.amberBg : C.greenBg,
                  borderRadius: 8,
                  marginBottom: 8,
                  fontSize: 12,
                  color: yaExiste ? C.amber : C.green,
                  fontWeight: 600,
                  cursor: yaExiste ? "pointer" : "default",
                }}
              >
                {yaExiste && (
                  <input
                    type="checkbox"
                    checked={!!reemplazar[mes]}
                    onChange={(e) => setReemplazar((r) => ({ ...r, [mes]: e.target.checked }))}
                  />
                )}
                {fmtMesLargo(mes)} — {yaExiste ? "ya existen datos de este mes; marca para reemplazarlos" : "mes nuevo"}
              </label>
            );
          })}
          <div
            style={{
              maxHeight: 340,
              overflowY: "auto",
              border: `1px solid ${C.border}`,
              borderRadius: 10,
              margin: "10px 0 16px",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink, position: "sticky", top: 0 }}>
                  {["", "Mes", "Código", "Concepto", "Facturas", "Valor Bruto"].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: "8px 10px",
                        color: C.seam,
                        textAlign: "left",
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
                {grupos.map((g, i) => (
                  <tr
                    key={i}
                    style={{
                      background: g.incluir ? C.white : C.canvas,
                      opacity: g.incluir ? 1 : 0.5,
                      borderBottom: `1px solid ${C.border}`,
                    }}
                  >
                    <td style={{ padding: "6px 10px" }}>
                      <input type="checkbox" checked={g.incluir} onChange={() => toggleGrupo(i)} />
                    </td>
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>{fmtMesCorto(g.mes)}</td>
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>{g.codConcep}</td>
                    <td style={{ padding: "6px 10px", ...(g.concepto ? {} : { background: C.amberBg, color: C.amber, fontWeight: 700 }) }}>{g.concepto || "(sin nombre)"}</td>
                    <td style={{ padding: "6px 10px", textAlign: "center" }}>{g.entradas}</td>
                    <td style={{ padding: "6px 10px", fontWeight: 700, color: C.ink, whiteSpace: "nowrap" }}>
                      {fmtCOP(g.valor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Btn variant="secondary" onClick={() => { setPaso(1); setGrupos([]); }}>
              ← Volver
            </Btn>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.ink }}>
              Total seleccionado: {fmtCOP(totalSeleccionado)}
            </div>
            <Btn variant="danger" onClick={confirmar} disabled={!seleccionados.length}>
              Importar {seleccionados.length} concepto{seleccionados.length !== 1 ? "s" : ""}
            </Btn>
          </div>
        </div>
      )}
    </Modal>
  );
}
// ─── CUENTAS POR PAGAR (IMPORT TNS + MANUAL + CALENDARIO DE PAGO) ─────────────
// El reporte "Resumen de Cuentas por Pagar por Edades" de TNS agrupa por
// proveedor en franjas de antigüedad (Por vencer, 0-30, 31-60, 61-90, 91+),
// no trae facturas individuales con vencimiento. Se lee posicionalmente:
// nombre en la primera celda de cada fila, seguido de los valores numéricos
// de cada franja + el total — así evitamos depender de la alineación exacta
// de columnas del encabezado (que viene desalineada por celdas combinadas
// distintas entre encabezado y filas de datos en el export real de TNS).
async function parseCuentasPorPagar(file) {
  const XLSX = await import("xlsx");
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
  let fechaCorte = "";
  for (const row of rows) {
    for (const cell of row) {
      if (typeof cell !== "string") continue;
      const mFecha = cell.match(/fecha\s*:?\s*(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/i);
      if (mFecha) {
        fechaCorte = `${mFecha[3]}-${mFecha[1].padStart(2, "0")}-${mFecha[2].padStart(2, "0")}`;
        break;
      }
    }
    if (fechaCorte) break;
  }
  if (!fechaCorte) {
    for (const row of rows) {
      for (const cell of row) {
        if (typeof cell !== "string" || !/corte/i.test(cell)) continue;
        const m = cell.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
        if (m) {
          fechaCorte = `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
          break;
        }
      }
      if (fechaCorte) break;
    }
  }
  if (!fechaCorte) fechaCorte = today();
  const PALABRAS_ENCABEZADO = ["nombre", "totales", "total informe", "facturas por vencer", "facturas vencidas", "resumen", "fec. corte", "fecha"];
  const proveedores = [];
  rows.forEach((row) => {
    const nombreRaw = row[0];
    if (!nombreRaw || typeof nombreRaw !== "string") return;
    const nombre = nombreRaw.trim();
    if (!nombre) return;
    const nombreNorm = normalizarEncabezado(nombre);
    if (PALABRAS_ENCABEZADO.some((w) => nombreNorm.includes(w))) return;
    const numeros = row.slice(1).filter((v) => typeof v === "number");
    if (numeros.length < 5) return;
    const ultimos6 = numeros.length >= 6 ? numeros.slice(-6) : [...numeros, numeros.reduce((s, n) => s + n, 0)];
    const [porVencer, dias0a30, dias31a60, dias61a90, dias91mas, total] = ultimos6;
    proveedores.push({
      nombre,
      porVencer: porVencer || 0,
      dias0a30: dias0a30 || 0,
      dias31a60: dias31a60 || 0,
      dias61a90: dias61a90 || 0,
      dias91mas: dias91mas || 0,
      total: total || 0,
    });
  });
  return { fechaCorte, proveedores };
}
function ImportarCXPModal({ onConfirm, onClose }) {
  // (2026-11-05, a pedido de Fredy) El corte de TNS puede ser de Yanko o de Indutex (Busint solo trae Yanko).
  const [empresaImp, setEmpresaImp] = useState("yanko");
  const [paso, setPaso] = useState(1);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  async function handleFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    setError("");
    setCargando(true);
    try {
      const parsed = await parseCuentasPorPagar(f);
      if (!parsed.proveedores.length) {
        setError("No se encontraron proveedores válidos. Verifica que sea el reporte de Cuentas por Pagar por Edades de TNS.");
      } else {
        setDatos({ ...parsed, proveedores: parsed.proveedores.map((p) => ({ ...p, incluir: true })) });
        setPaso(2);
      }
    } catch (err) {
      setError("No se pudo leer el archivo. Verifica que sea un Excel válido (.xlsx o .xls).");
    }
    setCargando(false);
  }
  function toggleProveedor(i) {
    setDatos((d) => ({
      ...d,
      proveedores: d.proveedores.map((p, idx) => (idx === i ? { ...p, incluir: !p.incluir } : p)),
    }));
  }
  function confirmar() {
    const seleccionados = datos.proveedores.filter((p) => p.incluir).map(({ incluir, ...p }) => p);
    onConfirm({
      id: uid(),
      fechaCorte: datos.fechaCorte,
      empresa: empresaImp,
      proveedores: seleccionados,
      creadoEn: new Date().toISOString(),
    });
    onClose();
  }
  const seleccionados = datos ? datos.proveedores.filter((p) => p.incluir) : [];
  const total = seleccionados.reduce((s, p) => s + p.total, 0);
  return (
    <Modal title="Importar Cuentas por Pagar (TNS)" onClose={onClose} width={860}>
      {paso === 1 && (
        <div>
          <div
            style={{
              padding: "12px 14px",
              background: C.blueBg,
              borderRadius: 8,
              marginBottom: 18,
              fontSize: 13,
              color: C.blue,
              lineHeight: 1.5,
            }}
          >
            Sube el reporte "Resumen de Cuentas por Pagar por Edades" exportado desde TNS (.xlsx). Se agrupa automáticamente por proveedor y se guarda como un corte nuevo — no borra los cortes anteriores, así puedes ver el histórico.
          </div>
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={handleFile}
            disabled={cargando}
            style={{
              width: "100%",
              padding: "9px 12px",
              border: `1.5px solid ${C.border}`,
              borderRadius: 8,
              fontSize: 14,
              color: C.ink,
              background: C.white,
              fontFamily: "inherit",
            }}
          />
          {cargando && <div style={{ fontSize: 13, color: C.slate, marginTop: 10 }}>Leyendo archivo...</div>}
          {error && (
            <div
              style={{
                marginTop: 14,
                padding: "10px 14px",
                background: C.redBg,
                borderRadius: 8,
                fontSize: 13,
                color: C.red,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
            <Btn variant="secondary" onClick={onClose}>
              Cancelar
            </Btn>
          </div>
        </div>
      )}
      {paso === 2 && datos && (
        <div>
          <div style={{ marginBottom: 12 }}>
            <Field label="¿De qué empresa es este reporte de TNS?">
              <select value={empresaImp} onChange={(e) => setEmpresaImp(e.target.value)} style={{ padding: "8px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.ink, background: C.white, fontFamily: "inherit", fontWeight: 700 }}>
                <option value="yanko">Yanko</option>
                <option value="indutex">Indutex</option>
              </select>
            </Field>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 12 }}>
            <div style={{ fontSize: 13, color: C.slate }}>
              Se encontraron <strong>{datos.proveedores.length}</strong> proveedores. Desmarca los que no quieras incluir en este corte.
            </div>
            <div style={{ width: 200 }}>
              <Field label="Fecha de corte">
                <FInput type="date" value={datos.fechaCorte} onChange={(v) => setDatos((d) => ({ ...d, fechaCorte: v }))} />
              </Field>
            </div>
          </div>
          <div style={{ maxHeight: 340, overflowY: "auto", border: `1px solid ${C.border}`, borderRadius: 10, marginBottom: 16 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink, position: "sticky", top: 0 }}>
                  {["", "Proveedor", "Por vencer", "0-30", "31-60", "61-90", "91+", "Total"].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: "8px 10px",
                        color: C.seam,
                        textAlign: h === "Proveedor" || h === "" ? "left" : "right",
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
                {datos.proveedores.map((p, i) => (
                  <tr
                    key={i}
                    style={{
                      borderBottom: `1px solid ${C.border}`,
                      background: p.incluir ? (i % 2 === 0 ? C.canvas : C.white) : C.canvas,
                      opacity: p.incluir ? 1 : 0.45,
                    }}
                  >
                    <td style={{ padding: "6px 10px" }}>
                      <input type="checkbox" checked={p.incluir} onChange={() => toggleProveedor(i)} />
                    </td>
                    <td style={{ padding: "6px 10px" }}>{p.nombre}</td>
                    <td style={{ padding: "6px 10px", textAlign: "right" }}>{fmtCOP(p.porVencer)}</td>
                    <td style={{ padding: "6px 10px", textAlign: "right" }}>{fmtCOP(p.dias0a30)}</td>
                    <td style={{ padding: "6px 10px", textAlign: "right" }}>{fmtCOP(p.dias31a60)}</td>
                    <td style={{ padding: "6px 10px", textAlign: "right" }}>{fmtCOP(p.dias61a90)}</td>
                    <td style={{ padding: "6px 10px", textAlign: "right", color: p.dias91mas > 0 ? C.red : C.ink, fontWeight: p.dias91mas > 0 ? 700 : 400 }}>
                      {fmtCOP(p.dias91mas)}
                    </td>
                    <td style={{ padding: "6px 10px", textAlign: "right", fontWeight: 700 }}>{fmtCOP(p.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Btn variant="secondary" onClick={() => { setPaso(1); setDatos(null); }}>
              ← Volver
            </Btn>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.ink }}>
              {seleccionados.length} de {datos.proveedores.length} seleccionados — Total: {fmtCOP(total)}
            </div>
            <Btn variant="danger" onClick={confirmar} disabled={!seleccionados.length}>
              Guardar corte
            </Btn>
          </div>
        </div>
      )}
    </Modal>
  );
}
function AgregarProveedorCXPModal({ onSave, onClose }) {
  const [nombre, setNombre] = useState("");
  const [porVencer, setPorVencer] = useState("");
  const [dias0a30, setDias0a30] = useState("");
  const [dias31a60, setDias31a60] = useState("");
  const [dias61a90, setDias61a90] = useState("");
  const [dias91mas, setDias91mas] = useState("");
  // (2026-09-28, a pedido de Fredy) Fecha de vencimiento opcional -- a
  // diferencia de las facturas de Busint (que traen su fecha exacta), un
  // proveedor manual (ej. DIAN-IVA-2024, ICA) es un solo monto sin factura
  // detras, asi que se le puede poner UNA fecha para que la vista semanal de
  // "Vencimientos" en Financiera lo ubique en la semana correcta. Si se deja
  // en blanco (como quedan los que ya existian antes de este campo), esa
  // vista simplemente lo muestra aparte, en "sin fecha exacta".
  const [fechaVencimiento, setFechaVencimiento] = useState("");
  const [empresaMan, setEmpresaMan] = useState("yanko"); // (2026-11-05) Yanko o Indutex
  const total = [porVencer, dias0a30, dias31a60, dias61a90, dias91mas].reduce((s, v) => s + (parseFloat(v) || 0), 0);
  function guardar() {
    if (!nombre || total <= 0) return;
    onSave({
      id: uid(),
      nombre,
      porVencer: parseFloat(porVencer) || 0,
      dias0a30: parseFloat(dias0a30) || 0,
      dias31a60: parseFloat(dias31a60) || 0,
      dias61a90: parseFloat(dias61a90) || 0,
      dias91mas: parseFloat(dias91mas) || 0,
      total,
      fechaVencimiento: fechaVencimiento || null,
      empresa: empresaMan,
      creadoEn: new Date().toISOString(),
    });
    onClose();
  }
  return (
    <Modal title="Agregar proveedor manualmente" onClose={onClose} width={480}>
      <Field label="Proveedor">
        <FInput value={nombre} onChange={setNombre} placeholder="Nombre del proveedor" />
      </Field>
      <Field label="Empresa">
        <select value={empresaMan} onChange={(e) => setEmpresaMan(e.target.value)} style={{ padding: "8px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.ink, background: C.white, fontFamily: "inherit", fontWeight: 700 }}>
          <option value="yanko">Yanko</option>
          <option value="indutex">Indutex</option>
        </select>
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Por vencer">
          <FInput type="number" value={porVencer} onChange={setPorVencer} placeholder="0" />
        </Field>
        <Field label="0 - 30 días">
          <FInput type="number" value={dias0a30} onChange={setDias0a30} placeholder="0" />
        </Field>
        <Field label="31 - 60 días">
          <FInput type="number" value={dias31a60} onChange={setDias31a60} placeholder="0" />
        </Field>
        <Field label="61 - 90 días">
          <FInput type="number" value={dias61a90} onChange={setDias61a90} placeholder="0" />
        </Field>
        <Field label="91 o más días">
          <FInput type="number" value={dias91mas} onChange={setDias91mas} placeholder="0" />
        </Field>
      </div>
      <Field label="Fecha de vencimiento (opcional)">
        <FInput type="date" value={fechaVencimiento} onChange={setFechaVencimiento} />
      </Field>
      <div style={{ fontSize: 11, color: C.slate, marginBottom: 16, marginTop: -4 }}>
        Si la dejas en blanco, este proveedor va a aparecer en "Vencimientos" (Financiera) como sin fecha exacta.
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          padding: "8px 12px",
          background: C.violetBg,
          borderRadius: 8,
          fontSize: 13,
          fontWeight: 700,
          color: C.violet,
          marginBottom: 16,
        }}
      >
        <span>Total</span>
        <span>{fmtCOP(total)}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <Btn variant="secondary" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn variant="danger" onClick={guardar} disabled={!nombre || total <= 0}>
          Guardar
        </Btn>
      </div>
    </Modal>
  );
}
// ─── FLUJO DE CAJA VIEW ───────────────────────────────────────────────────────
function FlujoCajaView({ movimientos, onAdd, onDelete, onDeleteFecha, isAdmin, clientesDiseno, rubros, onUpdateDistribucion }) {
  const [showModal, setShowModal] = useState(null); // "ingreso" | "egreso" | "importar"
  const [fechaABorrar, setFechaABorrar] = useState("");
  const [asignandoId, setAsignandoId] = useState(null);
  const [mesFiltro, setMesFiltro] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [catFiltro, setCatFiltro] = useState("");
  const movMes = movimientos.filter((m) => m.fecha?.slice(0, 7) === mesFiltro);
  const movFiltrados = catFiltro
    ? movMes.filter((m) => m.categoria === catFiltro)
    : movMes;
  const totalIngresos = movMes
    .filter((m) => m.tipo === "ingreso")
    .reduce((s, m) => s + m.valor, 0);
  const totalEgresos = movMes
    .filter((m) => m.tipo === "egreso")
    .reduce((s, m) => s + m.valor, 0);
  const saldo = totalIngresos - totalEgresos;
  // Generar últimos 12 meses para selector
  const meses = [];
  const d = new Date();
  for (let i = 0; i < 12; i++) {
    const y = d.getFullYear(),
      mm = d.getMonth() + 1 - i;
    const real = mm <= 0 ? { y: y - 1, m: 12 + mm } : { y, m: mm };
    meses.push(`${real.y}-${String(real.m).padStart(2, "0")}`);
  }
  return (
    <div>
      {(showModal === "ingreso" || showModal === "egreso") && (
        <NuevoMovimientoModal
          tipo={showModal}
          onSave={(m) => onAdd(m)}
          onClose={() => setShowModal(null)}
          clientesDiseno={clientesDiseno}
          rubros={rubros}
        />
      )}
      {showModal === "importar" && (
        <ImportarExcelModal
          onSave={(m) => onAdd(m)}
          onClose={() => setShowModal(null)}
        />
      )}
      {asignandoId &&
        (() => {
          const m = movimientos.find((x) => x.id === asignandoId);
          if (!m) return null;
          return (
            <AsignarRubroModal
              movimiento={m}
              rubros={rubros}
              onUpdate={(id, distribucion) => onUpdateDistribucion && onUpdateDistribucion(id, distribucion)}
              onClose={() => setAsignandoId(null)}
            />
          );
        })()}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <div>
          <h2
            style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}
          >
            Flujo de Caja
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: C.slate }}>
            {new Date(mesFiltro + "-02").toLocaleDateString("es-CO", {
              month: "long",
              year: "numeric",
            })}
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <select
            value={mesFiltro}
            onChange={(e) => setMesFiltro(e.target.value)}
            style={{
              padding: "8px 12px",
              border: `1.5px solid ${C.border}`,
              borderRadius: 8,
              fontSize: 13,
              color: C.ink,
              background: C.white,
              outline: "none",
              fontFamily: "inherit",
            }}
          >
            {meses.map((m) => (
              <option key={m} value={m}>
                {new Date(m + "-02").toLocaleDateString("es-CO", {
                  month: "long",
                  year: "numeric",
                })}
              </option>
            ))}
          </select>
          <Btn variant="success" onClick={() => setShowModal("ingreso")}>
            + Ingreso
          </Btn>
          <Btn variant="danger" onClick={() => setShowModal("egreso")}>
            - Egreso
          </Btn>
          <Btn variant="secondary" onClick={() => setShowModal("importar")}>
            📥 Importar Excel
          </Btn>
        </div>
      </div>
      {/* KPIs */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3,1fr)",
          gap: 14,
          marginBottom: 24,
        }}
      >
        <KPI
          icon="💵"
          label="Total Ingresos"
          value={fmtCOP(totalIngresos)}
          color={C.green}
          bg={C.greenBg}
        />
        <KPI
          icon="💸"
          label="Total Egresos"
          value={fmtCOP(totalEgresos)}
          color={C.red}
          bg={C.redBg}
        />
        <KPI
          icon={saldo >= 0 ? "📈" : "📉"}
          label="Saldo del Mes"
          value={fmtCOP(saldo)}
          color={saldo >= 0 ? C.green : C.red}
          bg={saldo >= 0 ? C.greenBg : C.redBg}
          sub={saldo >= 0 ? "✓ Positivo" : "⚠ Negativo"}
        />
      </div>
      {/* Barra visual ingresos vs egresos */}
      {(totalIngresos > 0 || totalEgresos > 0) && (
        <div
          style={{
            background: C.white,
            borderRadius: 12,
            padding: 16,
            marginBottom: 20,
            border: `1px solid ${C.border}`,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 12,
              color: C.slate,
              marginBottom: 8,
            }}
          >
            <span style={{ color: C.green, fontWeight: 700 }}>
              Ingresos {fmtCOP(totalIngresos)}
            </span>
            <span style={{ color: C.red, fontWeight: 700 }}>
              Egresos {fmtCOP(totalEgresos)}
            </span>
          </div>
          <div
            style={{
              height: 12,
              borderRadius: 6,
              background: C.redBg,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${Math.min(
                  (totalIngresos /
                    (Math.max(totalIngresos, totalEgresos) || 1)) *
                    100,
                  100
                )}%`,
                background: C.green,
                borderRadius: 6,
              }}
            />
          </div>
        </div>
      )}
      {/* Filtro categoría */}
      <div
        style={{
          display: "flex",
          gap: 8,
          marginBottom: 16,
          alignItems: "center",
        }}
      >
        <span style={{ fontSize: 13, color: C.slate, fontWeight: 600 }}>
          Filtrar:
        </span>
        <select
          value={catFiltro}
          onChange={(e) => setCatFiltro(e.target.value)}
          style={{
            padding: "6px 10px",
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            fontSize: 12,
            color: C.ink,
            background: C.white,
            outline: "none",
            fontFamily: "inherit",
          }}
        >
          <option value="">Todas las categorías</option>
          {[...CATS_INGRESO, ...CATS_EGRESO].map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <span style={{ fontSize: 12, color: C.slate }}>
          {movFiltrados.length} movimiento{movFiltrados.length !== 1 ? "s" : ""}
        </span>
        {isAdmin && onDeleteFecha && (
          <>
            <span style={{ flex: 1 }} />
            <input
              type="date"
              value={fechaABorrar}
              onChange={(e) => setFechaABorrar(e.target.value)}
              style={{
                padding: "6px 10px",
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                fontSize: 12,
                color: C.ink,
                background: C.white,
                outline: "none",
                fontFamily: "inherit",
              }}
            />
            <button
              onClick={() => {
                if (!fechaABorrar) return;
                const cantidad = movimientos.filter((m) => m.fecha === fechaABorrar).length;
                if (!cantidad) return;
                if (window.confirm(`¿Borrar los ${cantidad} movimientos con fecha ${fechaABorrar}? Esta acción no se puede deshacer.`)) {
                  onDeleteFecha(fechaABorrar);
                  setFechaABorrar("");
                }
              }}
              style={{
                padding: "6px 12px",
                background: C.redBg,
                border: `1px solid ${C.red}44`,
                borderRadius: 6,
                color: C.red,
                fontWeight: 700,
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              🗑 Borrar todos de esa fecha
            </button>
          </>
        )}
      </div>
      {/* Tabla movimientos */}
      {!movFiltrados.length ? (
        <div
          style={{
            textAlign: "center",
            padding: 48,
            color: C.slate,
            fontSize: 14,
          }}
        >
          Sin movimientos en este período.
        </div>
      ) : (
        <div
          style={{
            background: C.white,
            borderRadius: 14,
            border: `1px solid ${C.border}`,
            overflow: "hidden",
          }}
        >
          <table
            style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}
          >
            <thead>
              <tr style={{ background: C.ink }}>
                {[
                  "Fecha",
                  "Tipo",
                  "Categoría",
                  "Descripción",
                  "Proveedor/Cliente",
                  "Valor",
                  "Disponible",
                  "",
                ].map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: "10px 12px",
                      color: C.seam,
                      textAlign: "left",
                      fontWeight: 700,
                      fontSize: 11,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {movFiltrados
                .sort((a, b) => b.fecha.localeCompare(a.fecha))
                .map((m, i) => (
                  <tr
                    key={m.id}
                    style={{
                      background: i % 2 === 0 ? C.canvas : C.white,
                      borderBottom: `1px solid ${C.border}`,
                    }}
                  >
                    <td
                      style={{
                        padding: "10px 12px",
                        color: C.slate,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {m.fecha}
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: 20,
                          fontSize: 11,
                          fontWeight: 700,
                          background:
                            m.tipo === "ingreso" ? C.greenBg : C.redBg,
                          color: m.tipo === "ingreso" ? C.green : C.red,
                        }}
                      >
                        {m.tipo === "ingreso" ? "↑ Ingreso" : "↓ Egreso"}
                      </span>
                    </td>
                    <td
                      style={{
                        padding: "10px 12px",
                        color: C.ink,
                        fontWeight: 600,
                      }}
                    >
                      {m.categoria}
                    </td>
                    <td style={{ padding: "10px 12px", color: C.slate }}>
                      {m.descripcion || "—"}
                    </td>
                    <td style={{ padding: "10px 12px", color: C.slate }}>
                      {m.proveedor || "—"}
                    </td>
                    <td
                      style={{
                        padding: "10px 12px",
                        fontWeight: 800,
                        color: m.tipo === "ingreso" ? C.green : C.red,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {m.tipo === "ingreso" ? "+" : "-"}
                      {fmtCOP(m.valor)}
                    </td>
                    <td style={{ padding: "10px 12px", whiteSpace: "nowrap" }}>
                      {m.tipo === "ingreso"
                        ? (() => {
                            const asignadoRow = (m.distribucion || []).reduce((s, dd) => s + (parseFloat(dd.monto) || 0), 0);
                            const dispRow = m.valor - asignadoRow;
                            return (
                              <span style={{ fontWeight: 700, color: dispRow < 0 ? C.red : dispRow === 0 ? C.slate : C.amber }}>
                                {fmtCOP(dispRow)}
                              </span>
                            );
                          })()
                        : "—"}
                    </td>
                    <td style={{ padding: "10px 8px", textAlign: "center", whiteSpace: "nowrap" }}>
                      {m.tipo === "ingreso" &&
                        onUpdateDistribucion &&
                        (() => {
                          const asignado = (m.distribucion || []).reduce((s, dd) => s + (parseFloat(dd.monto) || 0), 0);
                          const completo = asignado >= m.valor - 0.5;
                          return (
                            <button
                              onClick={() => setAsignandoId(m.id)}
                              style={{
                                background: completo ? C.greenBg : C.amberBg,
                                border: "none",
                                borderRadius: 6,
                                padding: "4px 8px",
                                color: completo ? C.green : C.amber,
                                fontWeight: 700,
                                fontSize: 10,
                                cursor: "pointer",
                                marginRight: 6,
                              }}
                            >
                              {completo ? "✓ Completo" : "Asignar rubro"}
                            </button>
                          );
                        })()}
                      {isAdmin && (
                        <button
                          onClick={() => onDelete(m.id)}
                          style={{
                            background: C.redBg,
                            border: "none",
                            borderRadius: 6,
                            padding: "4px 8px",
                            color: C.red,
                            fontWeight: 700,
                            fontSize: 11,
                            cursor: "pointer",
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
            <tfoot>
              <tr style={{ background: C.ink }}>
                <td
                  colSpan={5}
                  style={{
                    padding: "10px 12px",
                    color: C.seam,
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                >
                  SALDO DEL MES
                </td>
                <td
                  style={{
                    padding: "10px 12px",
                    fontWeight: 900,
                    fontSize: 15,
                    color: saldo >= 0 ? C.green : C.red,
                    whiteSpace: "nowrap",
                  }}
                >
                  {saldo >= 0 ? "+" : ""}
                  {fmtCOP(saldo)}
                </td>
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
// ─── COMPARATIVO POR CONCEPTO (MES A MES) ─────────────────────────────────────
function ComparativoConceptosView({ compras, onImportar, onDeleteMes, onUpdateCompra, isAdmin }) {
  const [showImport, setShowImport] = useState(false);
  const [cuadrando, setCuadrando] = useState(null); // { codConcep, concepto, mes } — celda que se está cuadrando
  const meses = [...new Set(compras.map((c) => c.mes))].sort();
  const filasMap = {};
  compras.forEach((c) => {
    const key = `${c.codConcep}__${c.concepto}`;
    if (!filasMap[key]) {
      filasMap[key] = { codConcep: c.codConcep, concepto: c.concepto, porMes: {}, total: 0 };
    }
    filasMap[key].porMes[c.mes] = (filasMap[key].porMes[c.mes] || 0) + c.valor;
    filasMap[key].total += c.valor;
  });
  const filas = Object.values(filasMap).sort((a, b) => b.total - a.total);
  const totalesPorMes = {};
  meses.forEach((m) => {
    totalesPorMes[m] = compras.filter((c) => c.mes === m).reduce((s, c) => s + c.valor, 0);
  });
  const mesMayor = meses.reduce((max, m) => (max === null || totalesPorMes[m] > totalesPorMes[max] ? m : max), null);
  const granTotal = Object.values(totalesPorMes).reduce((s, v) => s + v, 0);
  // Tendencia: compara el último mes cargado contra el penúltimo, por rubro.
  const [ultimoMes, penultimoMes] = [...meses].reverse();
  filas.forEach((f) => {
    const actual = ultimoMes ? f.porMes[ultimoMes] || 0 : 0;
    const anterior = penultimoMes ? f.porMes[penultimoMes] || 0 : 0;
    f.cambio = actual - anterior;
    f.cambioPct = anterior > 0 ? (f.cambio / anterior) * 100 : actual > 0 ? 100 : 0;
  });
  const conTendencia = penultimoMes ? filas.filter((f) => (f.porMes[ultimoMes] || 0) > 0 || (f.porMes[penultimoMes] || 0) > 0) : [];
  const subieron = [...conTendencia].filter((f) => f.cambio > 0).sort((a, b) => b.cambio - a.cambio).slice(0, 5);
  const bajaron = [...conTendencia].filter((f) => f.cambio < 0).sort((a, b) => a.cambio - b.cambio).slice(0, 5);
  // Celdas (mes + concepto) que ya tienen IVA/Retención cuadrados manualmente.
  const cuadradasSet = new Set(
    compras.filter((c) => c.iva !== undefined || c.retencion !== undefined).map((c) => `${c.mes}__${c.codConcep}__${c.concepto}`)
  );
  const registrosDeCelda = (codConcep, concepto, mes) =>
    compras.filter((c) => c.mes === mes && c.codConcep === codConcep && c.concepto === concepto);
  // (2026-11-10, a pedido de Fredy) Descarga el comparativo a Excel: hoja «Comparativo» (un mes por columna, total, cambio del último mes contra
  // el anterior y TOTAL MES) y, si hay celdas con IVA/retención cuadrados a mano, hoja «IVA y retención» con el neto a pagar. Valores numéricos.
  async function descargarExcel() {
    const XLSX = await import("xlsx");
    const encabezado = ["Código", "Concepto", ...meses.map((m) => fmtMesCorto(m)), "Total"];
    if (penultimoMes) encabezado.push(`Cambio ${fmtMesCorto(penultimoMes)} → ${fmtMesCorto(ultimoMes)} ($)`, "Cambio (%)");
    const hojaFilas = filas.map((f) => {
      const fila = [f.codConcep, f.concepto, ...meses.map((m) => Math.round(f.porMes[m] || 0)), Math.round(f.total)];
      if (penultimoMes) fila.push(Math.round(f.cambio), (f.porMes[penultimoMes] || 0) > 0 ? Math.round(f.cambioPct * 10) / 10 : (f.porMes[ultimoMes] || 0) > 0 ? "nuevo" : "");
      return fila;
    });
    const filaTotal = ["TOTAL MES", "", ...meses.map((m) => Math.round(totalesPorMes[m])), Math.round(granTotal)];
    if (penultimoMes) {
      const dif = (totalesPorMes[ultimoMes] || 0) - (totalesPorMes[penultimoMes] || 0);
      filaTotal.push(Math.round(dif), (totalesPorMes[penultimoMes] || 0) > 0 ? Math.round((dif / totalesPorMes[penultimoMes]) * 1000) / 10 : "");
    }
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([["COMPARATIVO POR CONCEPTO (valor bruto Busint)"], [], encabezado, ...hojaFilas, [], filaTotal]);
    ws["!cols"] = [{ wch: 10 }, { wch: 46 }, ...meses.map(() => ({ wch: 16 })), { wch: 18 }, ...(penultimoMes ? [{ wch: 24 }, { wch: 12 }] : [])];
    XLSX.utils.book_append_sheet(wb, ws, "Comparativo");
    // Celdas (mes + concepto) con IVA / retención cuadrados: neto a pagar = valor + IVA − retención.
    const celdas = new Map();
    compras.filter((c) => c.iva !== undefined || c.retencion !== undefined).forEach((c) => {
      const k = `${c.mes}__${c.codConcep}__${c.concepto}`;
      if (!celdas.has(k)) celdas.set(k, { mes: c.mes, codConcep: c.codConcep, concepto: c.concepto, valor: 0, iva: 0, ret: 0 });
      const x = celdas.get(k);
      x.valor += Number(c.valor) || 0; x.iva += Number(c.iva) || 0; x.ret += Number(c.retencion) || 0;
    });
    if (celdas.size) {
      const lista = [...celdas.values()].sort((a, b) => a.mes.localeCompare(b.mes) || b.valor - a.valor);
      const ws2 = XLSX.utils.aoa_to_sheet([
        ["IVA Y RETENCIÓN CUADRADOS"], [],
        ["Mes", "Código", "Concepto", "Valor bruto", "IVA", "Retención", "Neto a pagar"],
        ...lista.map((x) => [fmtMesCorto(x.mes), x.codConcep, x.concepto, Math.round(x.valor), Math.round(x.iva), Math.round(x.ret), Math.round(x.valor + x.iva - x.ret)]),
      ]);
      ws2["!cols"] = [{ wch: 10 }, { wch: 10 }, { wch: 46 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 16 }];
      XLSX.utils.book_append_sheet(wb, ws2, "IVA y retención");
    }
    XLSX.writeFile(wb, `Comparativo_por_Concepto_${new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" })}.xlsx`);
  }
  return (
    <div>
      {showImport && (
        <ImportarBusintModal
          comprasExistentes={compras}
          onConfirm={onImportar}
          onClose={() => setShowImport(false)}
        />
      )}
      {cuadrando && (
        <CuadrarPagoModal
          concepto={cuadrando.concepto}
          codConcep={cuadrando.codConcep}
          mes={cuadrando.mes}
          registros={registrosDeCelda(cuadrando.codConcep, cuadrando.concepto, cuadrando.mes)}
          onUpdateCompra={onUpdateCompra}
          onClose={() => setCuadrando(null)}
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
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>
            Comparativo por Concepto
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: C.slate }}>
            Gasto agrupado por concepto, mes a mes (Valor Bruto Busint). Haz clic en un valor para cuadrar IVA / Retención y ver el neto a pagar.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Btn variant="secondary" onClick={descargarExcel} disabled={!compras.length}>
            ⬇ Descargar Excel
          </Btn>
          <Btn variant="danger" onClick={() => setShowImport(true)}>
            📥 Importar Busint
          </Btn>
        </div>
      </div>
      {!compras.length ? (
        <div style={{ textAlign: "center", padding: 48, color: C.slate, fontSize: 14 }}>
          Aún no has importado ningún mes. Usa "Importar Busint" para subir el primer export.
        </div>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3,1fr)",
              gap: 14,
              marginBottom: 24,
            }}
          >
            <KPI icon="💰" label="Gasto total acumulado" value={fmtCOP(granTotal)} color={C.violet} bg={C.violetBg} />
            <KPI
              icon="📅"
              label="Mes de mayor gasto"
              value={mesMayor ? fmtMesLargo(mesMayor) : "—"}
              color={C.amber}
              bg={C.amberBg}
              sub={mesMayor ? fmtCOP(totalesPorMes[mesMayor]) : ""}
            />
            <KPI
              icon="🏷"
              label="Concepto de mayor peso"
              value={filas[0]?.concepto || "—"}
              color={C.red}
              bg={C.redBg}
              sub={filas[0] ? fmtCOP(filas[0].total) : ""}
            />
          </div>
          <div
            style={{
              background: C.white,
              borderRadius: 14,
              border: `1px solid ${C.border}`,
              overflow: "auto",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  <th style={{ padding: "10px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>
                    Código
                  </th>
                  <th style={{ padding: "10px 12px", color: C.seam, textAlign: "left", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>
                    Concepto
                  </th>
                  {meses.map((m) => (
                    <th
                      key={m}
                      style={{
                        padding: "10px 12px",
                        color: m === mesMayor ? C.white : C.seam,
                        background: m === mesMayor ? "rgba(200,184,162,0.15)" : "transparent",
                        textAlign: "right",
                        fontWeight: 700,
                        fontSize: 10,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {fmtMesCorto(m)}
                      {isAdmin && (
                        <button
                          onClick={() => onDeleteMes(m)}
                          title="Borrar este mes"
                          style={{
                            marginLeft: 6,
                            background: "none",
                            border: "none",
                            color: C.red,
                            cursor: "pointer",
                            fontSize: 11,
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </th>
                  ))}
                  <th style={{ padding: "10px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>
                    Total
                  </th>
                  {penultimoMes && (
                    <th style={{ padding: "10px 12px", color: C.seam, textAlign: "right", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>
                      Tendencia
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filas.map((f, i) => {
                  const mesMax = meses.reduce(
                    (max, m) => (max === null || (f.porMes[m] || 0) > (f.porMes[max] || 0) ? m : max),
                    null
                  );
                  return (
                    <tr
                      key={i}
                      style={{
                        background: i % 2 === 0 ? C.canvas : C.white,
                        borderBottom: `1px solid ${C.border}`,
                      }}
                    >
                      <td style={{ padding: "8px 12px", color: C.slate, whiteSpace: "nowrap" }}>{f.codConcep}</td>
                      <td style={{ padding: "8px 12px", color: C.ink, fontWeight: 600 }}>{f.concepto || f.codConcep || "Sin nombre"}</td>
                      {meses.map((m) => {
                        const tieneValor = !!f.porMes[m];
                        const cuadrada = cuadradasSet.has(`${m}__${f.codConcep}__${f.concepto}`);
                        return (
                          <td
                            key={m}
                            onClick={() => tieneValor && setCuadrando({ codConcep: f.codConcep, concepto: f.concepto, mes: m })}
                            title={tieneValor ? "Clic para cuadrar IVA / Retención" : ""}
                            style={{
                              padding: "8px 12px",
                              textAlign: "right",
                              whiteSpace: "nowrap",
                              fontWeight: m === mesMax && f.porMes[m] ? 800 : 500,
                              color: m === mesMax && f.porMes[m] ? C.red : C.slate,
                              background: m === mesMax && f.porMes[m] ? C.redBg : "transparent",
                              cursor: tieneValor ? "pointer" : "default",
                            }}
                          >
                            {tieneValor ? (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                {cuadrada && <span title="Cuadrado con IVA/Retención" style={{ fontSize: 10, color: C.green }}>●</span>}
                                {fmtCOP(f.porMes[m])}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                        );
                      })}
                      <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 800, color: C.ink, whiteSpace: "nowrap" }}>
                        {fmtCOP(f.total)}
                      </td>
                      {penultimoMes && (
                        <td style={{ padding: "8px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                          {(f.porMes[ultimoMes] || 0) > 0 || (f.porMes[penultimoMes] || 0) > 0 ? (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: f.cambio > 0 ? C.red : f.cambio < 0 ? C.green : C.slate,
                              }}
                            >
                              {f.cambio > 0 ? "↑" : f.cambio < 0 ? "↓" : "→"}{" "}
                              {Math.abs(f.cambioPct) >= 999 ? "nuevo" : `${Math.abs(Math.round(f.cambioPct))}%`}
                            </span>
                          ) : (
                            <span style={{ color: C.slate }}>—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: C.ink }}>
                  <td colSpan={2} style={{ padding: "10px 12px", color: C.seam, fontWeight: 700, fontSize: 12 }}>
                    TOTAL MES
                  </td>
                  {meses.map((m) => (
                    <td key={m} style={{ padding: "10px 12px", textAlign: "right", fontWeight: 900, color: C.white, whiteSpace: "nowrap" }}>
                      {fmtCOP(totalesPorMes[m])}
                    </td>
                  ))}
                  <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 900, color: C.white, whiteSpace: "nowrap" }}>
                    {fmtCOP(granTotal)}
                  </td>
                  {penultimoMes && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
          {penultimoMes && (subieron.length > 0 || bajaron.length > 0) && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 20 }}>
              <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, padding: 18 }}>
                <div style={{ fontWeight: 800, fontSize: 14, color: C.red, marginBottom: 10 }}>
                  📈 Rubros que más subieron ({fmtMesCorto(penultimoMes)} → {fmtMesCorto(ultimoMes)})
                </div>
                {subieron.length ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {subieron.map((f, i) => (
                      <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                        <span style={{ color: C.ink, fontWeight: 600 }}>{f.concepto || f.codConcep || "Sin nombre"}</span>
                        <span style={{ color: C.red, fontWeight: 700, whiteSpace: "nowrap" }}>
                          +{fmtCOP(f.cambio)} ({Math.abs(f.cambioPct) >= 999 ? "nuevo" : `${Math.round(f.cambioPct)}%`})
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: C.slate }}>Ningún rubro subió.</div>
                )}
              </div>
              <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, padding: 18 }}>
                <div style={{ fontWeight: 800, fontSize: 14, color: C.green, marginBottom: 10 }}>
                  📉 Rubros que más bajaron ({fmtMesCorto(penultimoMes)} → {fmtMesCorto(ultimoMes)})
                </div>
                {bajaron.length ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {bajaron.map((f, i) => (
                      <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                        <span style={{ color: C.ink, fontWeight: 600 }}>{f.concepto || f.codConcep || "Sin nombre"}</span>
                        <span style={{ color: C.green, fontWeight: 700, whiteSpace: "nowrap" }}>
                          {fmtCOP(f.cambio)} ({Math.round(f.cambioPct)}%)
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: C.slate }}>Ningún rubro bajó.</div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
// ─── CUADRE MANUAL DE IVA / RETENCIÓN (por celda mes + concepto) ─────────────
// El usuario escribe IVA y Retención a mano (no se calculan con %); el Valor
// Neto a Pagar = Vbruto (Busint) + IVA - Retención. Si la celda agrupa más de
// un registro (p. ej. se importó el mismo mes dos veces sin reemplazar), se
// edita cada registro por separado y también se muestra el total combinado.
function CuadrarPagoModal({ concepto, codConcep, mes, registros, onUpdateCompra, onClose }) {
  const [valores, setValores] = useState(() => {
    const init = {};
    registros.forEach((r) => {
      init[r.id] = { iva: r.iva ?? "", retencion: r.retencion ?? "" };
    });
    return init;
  });
  function setCampo(id, campo, val) {
    setValores((v) => ({ ...v, [id]: { ...v[id], [campo]: val } }));
  }
  function netoDe(r) {
    const iva = parseFloat(valores[r.id]?.iva) || 0;
    const retencion = parseFloat(valores[r.id]?.retencion) || 0;
    return r.valor + iva - retencion;
  }
  const totalBruto = registros.reduce((s, r) => s + r.valor, 0);
  const totalIva = registros.reduce((s, r) => s + (parseFloat(valores[r.id]?.iva) || 0), 0);
  const totalRetencion = registros.reduce((s, r) => s + (parseFloat(valores[r.id]?.retencion) || 0), 0);
  const totalNeto = totalBruto + totalIva - totalRetencion;
  async function guardar() {
    await Promise.all(
      registros.map((r) =>
        onUpdateCompra(r.id, {
          iva: parseFloat(valores[r.id]?.iva) || 0,
          retencion: parseFloat(valores[r.id]?.retencion) || 0,
        })
      )
    );
    onClose();
  }
  return (
    <Modal title={`Cuadrar pago — ${concepto}`} onClose={onClose} width={520}>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 16, lineHeight: 1.5 }}>
        {fmtMesLargo(mes)} · Código {codConcep}. El Valor Bruto viene del import de Busint (antes de IVA y retenciones). Escribe el IVA y la Retención de la factura para calcular el Valor Neto a Pagar y compararlo con lo que realmente pagaste.
      </div>
      {registros.map((r, i) => (
        <div
          key={r.id}
          style={{
            border: `1px solid ${C.border}`,
            borderRadius: 10,
            padding: 14,
            marginBottom: 14,
            background: C.canvas,
          }}
        >
          {registros.length > 1 && (
            <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, marginBottom: 8 }}>
              Registro {i + 1} de {registros.length} ({r.entradas} factura{r.entradas !== 1 ? "s" : ""} agrupadas)
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 10 }}>
            <span style={{ color: C.slate }}>Valor Bruto (Busint)</span>
            <span style={{ fontWeight: 800, color: C.ink }}>{fmtCOP(r.valor)}</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="IVA">
              <FInput type="number" value={valores[r.id]?.iva} onChange={(v) => setCampo(r.id, "iva", v)} placeholder="0" />
            </Field>
            <Field label="Retención">
              <FInput type="number" value={valores[r.id]?.retencion} onChange={(v) => setCampo(r.id, "retencion", v)} placeholder="0" />
            </Field>
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 13,
              paddingTop: 10,
              marginTop: 4,
              borderTop: `1px dashed ${C.border}`,
            }}
          >
            <span style={{ color: C.ink, fontWeight: 700 }}>Valor Neto a Pagar</span>
            <span style={{ fontWeight: 900, color: C.violet }}>{fmtCOP(netoDe(r))}</span>
          </div>
        </div>
      ))}
      {registros.length > 1 && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 13,
            padding: "10px 14px",
            background: C.violetBg,
            borderRadius: 8,
            marginBottom: 16,
          }}
        >
          <span style={{ color: C.violet, fontWeight: 800 }}>Total combinado (Neto)</span>
          <span style={{ color: C.violet, fontWeight: 900 }}>{fmtCOP(totalNeto)}</span>
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 8 }}>
        <Btn variant="secondary" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn onClick={guardar}>Guardar</Btn>
      </div>
    </Modal>
  );
}
// ─── PROYECCIÓN DE FLUJO DE CAJA (PRESUPUESTO POR MES) ────────────────────────
// El "promedio" de cada rubro se calcula en vivo a partir de los meses ya
// cargados en el Comparativo (contabilidad_compras). Un presupuesto guardado
// NO se recalcula solo al importar más meses — hay que pulsar "Recalcular"
// a propósito (p. ej. después de cuadrar IVA/Retención de una compra), para
// no cambiar cifras ya usadas sin que el usuario lo pida explícitamente.
function sumarMes(mes, n = 1) {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
// Promedio de gasto por rubro (codConcep+concepto), sobre todos los meses
// cargados en el Comparativo. Si una compra ya tiene IVA/Retención cuadrados
// manualmente, se usa su Valor Neto (Vbruto + IVA - Retención); si no, se usa
// el Vbruto de Busint tal cual. Se usa tanto al crear una Proyección nueva
// como al Recalcular una ya existente (botón "🔄 Recalcular" en la tarjeta).
// ─── PRESUPUESTO POR CLIENTE ───────────────────────────────────────────────────
// A diferencia del presupuesto por rubro (Proyección, calculado del histórico
// de compras), este lo define el usuario a mano: cuánto espera que cada
// cliente le abone ese mes, según los pedidos que tenga con él. Compara contra
// lo efectivamente abonado para saber quién va cumpliendo.
// (2026-08-27) Facturación Clientes: consulta EN VIVO a Busint (no lee
// Firestore, no depende de que alguien suba nada) cuánto se facturó por
// cliente en un rango de fechas, en $ y en unidades. Usa la misma fuente
// (ApiGen_FacturadoBusint) que ya está conectada en otros informes de la
// app (Pedidos Vigentes, Traslados, Documentos por Cliente) — junta
// facturas normales, traslados y devoluciones, y muestra el desglose por
// tipo para que quede claro qué compone cada total, en vez de decidir acá
// cuáles "cuentan".
function FacturacionClientesView() {
  const [fechaInicio, setFechaInicio] = useState(() => today().slice(0, 8) + "01");
  const [fechaFin, setFechaFin] = useState(() => today());
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [resultado, setResultado] = useState(null);
  const [clienteAbierto, setClienteAbierto] = useState(null);
  const [docAbierto, setDocAbierto] = useState(null);
  const [filtroTipoDoc, setFiltroTipoDoc] = useState("TODOS");
  // (2026-09-02, a pedido de Fredy) Clasificación de cada cliente --
  // Facturado o Consignación -- para poder sumar bien su "despachado"
  // total: un cliente que factura por Consignación se suma con Traslado
  // Externo pero NUNCA con Facturado, y viceversa (son excluyentes entre
  // sí); Traslado Externo sí se suma con cualquiera de los dos. Como los
  // clientes de esta pantalla no son una colección propia (vienen en vivo
  // de Busint), la clasificación se guarda aparte, por nombre/código de
  // cliente, en Firestore -- así queda fija sin importar qué rango de
  // fechas se consulte.
  const [tiposCliente, setTiposCliente] = useState({});
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "facturacion_tipo_cliente"), (snap) => {
      // (2026-09-02, corrección a pedido de Fredy) Un mismo cliente puede
      // venir identificado por su código de Busint en un rango de fechas
      // y solo por nombre en otro (Busint no siempre trae el código en
      // cada factura) -- se indexa por LAS DOS claves que traiga cada
      // documento guardado, para reconocerlo sin importar cuál de las
      // dos venga la próxima vez que se consulte.
      const m = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        if (data.codigoCliente) m[data.codigoCliente] = data.tipo;
        if (data.nombreCliente) m[data.nombreCliente] = data.tipo;
        if (data.clave && !(data.clave in m)) m[data.clave] = data.tipo; // docs guardados antes de este cambio
      });
      setTiposCliente(m);
    });
    return () => unsub();
  }, []);
  function claveDoc(clave) {
    return String(clave || "").trim().replace(/[/.#$[\]]/g, "_") || "sin_clave";
  }
  // (2026-09-02, corrección a pedido de Fredy) Se guarda en dos
  // documentos separados -- uno por código de cliente, otro por nombre
  // -- cuando Busint trae los dos, para que la clasificación se siga
  // encontrando sin importar cuál de las dos venga en un rango de
  // fechas distinto.
  async function guardarTipoCliente(codigoCliente, nombreCliente, tipo) {
    const cod = String(codigoCliente || "").trim();
    const nom = String(nombreCliente || "").trim();
    const writes = [];
    if (cod) writes.push(fsSave("facturacion_tipo_cliente", claveDoc(cod), { codigoCliente: cod, nombreCliente: nom, tipo }));
    if (nom) writes.push(fsSave("facturacion_tipo_cliente", claveDoc(nom), { codigoCliente: cod, nombreCliente: nom, tipo }));
    await Promise.all(writes);
  }
  function tipoDeCliente(c) {
    return tiposCliente[c.codigoCliente] || tiposCliente[c.nombreCliente] || "";
  }
  async function consultar() {
    if (!fechaInicio || !fechaFin) return;
    setCargando(true);
    setError("");
    setResultado(null);
    setClienteAbierto(null);
    setDocAbierto(null);
    try {
      const llamar = httpsCallable(functionsClient, "getFacturacionPorClienteBusint");
      const resp = await llamar({ fechaInicio, fechaFin });
      setResultado(resp.data);
    } catch (err) {
      setError(err?.message || "No se pudo consultar la facturación en Busint.");
    } finally {
      setCargando(false);
    }
  }
  useEffect(() => {
    consultar();
  }, []);
  // (2026-09-02, a pedido de Fredy) Totales para las tarjetas nuevas de
  // arriba -- "Unidades despachadas (total)" solo suma los clientes que
  // YA están clasificados (Facturado o Consignación); los que faltan por
  // clasificar no cuentan todavía, para no sumar mal por adivinar.
  const totalesDespachados = (resultado?.clientes || []).reduce((acc, c) => {
    const tipo = tipoDeCliente(c);
    if (tipo === "facturado") {
      return { monto: acc.monto + c.facturado.monto + c.trasladoExternoNeto.monto, unidades: acc.unidades + c.facturado.unidades + c.trasladoExternoNeto.unidades };
    }
    if (tipo === "consignacion") {
      return { monto: acc.monto + c.consignacionNeta.monto + c.trasladoExternoNeto.monto, unidades: acc.unidades + c.consignacionNeta.unidades + c.trasladoExternoNeto.unidades };
    }
    if (tipo === "traslado_externo") {
      return { monto: acc.monto + c.trasladoExternoNeto.monto, unidades: acc.unidades + c.trasladoExternoNeto.unidades };
    }
    return acc;
  }, { monto: 0, unidades: 0 });
  const clientesSinClasificar = (resultado?.clientes || []).filter((c) => !tipoDeCliente(c)).length;
  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 800, color: C.ink, marginBottom: 4 }}>
        🧾 Facturación Clientes
      </div>
      <div style={{ fontSize: 13, color: C.slate, marginBottom: 20 }}>
        Consulta en vivo a Busint. <b>Facturado</b> = FAC (venta real, para cruzar contra TNS). <b>Consignación</b> = TCO (lo que se despachó en consignación en el rango, sin restar devoluciones — el DTC se muestra aparte porque para varios clientes no es una devolución física, sino lo que ya se decidió facturar). <b>Traslado Externo</b> = TEX (despachos sin IVA), con DTE aparte igual.
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "end", marginBottom: 20, flexWrap: "wrap" }}>
        <Field label="Desde">
          <FInput type="date" value={fechaInicio} onChange={setFechaInicio} />
        </Field>
        <Field label="Hasta">
          <FInput type="date" value={fechaFin} onChange={setFechaFin} />
        </Field>
        <div style={{ marginBottom: 14 }}>
          <Btn onClick={consultar} disabled={cargando || !fechaInicio || !fechaFin}>
            {cargando ? "Consultando..." : "🔍 Consultar"}
          </Btn>
        </div>
      </div>
      {error && (
        <div style={{ padding: 12, borderRadius: 8, background: C.redBg, color: C.red, fontSize: 13, fontWeight: 600, marginBottom: 16 }}>
          ⚠ {error}
        </div>
      )}
      {cargando && (
        <div style={{ padding: 24, textAlign: "center", color: C.slate, fontSize: 13 }}>Consultando Busint...</div>
      )}
      {resultado && !cargando && (
        <>
          <div style={{ display: "flex", gap: 16, marginBottom: 20, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 220px", padding: 16, borderRadius: 10, background: C.white, border: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", marginBottom: 4 }}>Facturado (FAC)</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: C.green }}>{fmtCOP(resultado.totalFacturado)}</div>
              <div style={{ fontSize: 12, color: C.slate }}>{fmtNum(resultado.totalUnidadesFacturadas)} und.</div>
            </div>
            <div style={{ flex: "1 1 220px", padding: 16, borderRadius: 10, background: C.white, border: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", marginBottom: 4 }}>Consignación (despachado)</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: C.ink }}>{fmtCOP(resultado.totalConsignacionNeta)}</div>
              <div style={{ fontSize: 12, color: C.slate }}>{fmtNum(resultado.totalUnidadesConsignacion)} und.</div>
              {resultado.totalConsignacionDevuelta > 0 && (
                <div style={{ fontSize: 11, color: C.red, marginTop: 2 }}>de eso, {fmtCOP(resultado.totalConsignacionDevuelta)} ({fmtNum(resultado.totalUnidadesConsignacionDevueltas)} und.) ya se facturó (DTC)</div>
              )}
            </div>
            <div style={{ flex: "1 1 220px", padding: 16, borderRadius: 10, background: C.white, border: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", marginBottom: 4 }}>Traslado Externo (despachado)</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: C.ink }}>{fmtCOP(resultado.totalTrasladoExternoNeto)}</div>
              <div style={{ fontSize: 12, color: C.slate }}>{fmtNum(resultado.totalUnidadesTrasladoExterno)} und.</div>
              {resultado.totalTrasladoExternoDevuelto > 0 && (
                <div style={{ fontSize: 11, color: C.red, marginTop: 2 }}>de eso, {fmtCOP(resultado.totalTrasladoExternoDevuelto)} ({fmtNum(resultado.totalUnidadesTrasladoExternoDevueltas)} und.) devuelto (DTE)</div>
              )}
            </div>
            <div style={{ flex: "1 1 140px", padding: 16, borderRadius: 10, background: C.white, border: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", marginBottom: 4 }}>Clientes</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: C.ink }}>{resultado.totalClientes}</div>
            </div>
            <div style={{ flex: "1 1 200px", padding: 16, borderRadius: 10, background: C.white, border: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", marginBottom: 4 }}>Unidades facturadas</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: C.green }}>{fmtNum(resultado.totalUnidadesFacturadas)}</div>
            </div>
            <div style={{ flex: "1 1 220px", padding: 16, borderRadius: 10, background: C.white, border: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", marginBottom: 4 }}>Unidades despachadas (total)</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: C.violet }}>{fmtCOP(totalesDespachados.monto)}</div>
              <div style={{ fontSize: 12, color: C.slate }}>{fmtNum(totalesDespachados.unidades)} und.</div>
              {clientesSinClasificar > 0 && (
                <div style={{ fontSize: 11, color: C.amber, marginTop: 2 }}>⚠ {clientesSinClasificar} cliente(s) sin clasificar (Facturado/Consignación) -- no cuentan todavía en este total.</div>
              )}
            </div>
          </div>
          {resultado.devolucionesSinPrecio > 0 && (
            <div style={{ padding: 10, borderRadius: 8, background: "#FFF6E5", color: "#8A6100", fontSize: 12, fontWeight: 600, marginBottom: 16 }}>
              ⚠ {resultado.devolucionesSinPrecio} línea(s) de devolución no tenían precio real ni en la misma referencia/color/talla del cliente en este rango — quedaron valoradas en $0 (subestiman el neto). Prueba un rango de fechas más amplio si esto pesa mucho.
            </div>
          )}
          {resultado.columnasDisponibles && resultado.columnasDisponibles.length > 0 && (
            <details style={{ marginBottom: 16, fontSize: 12, color: C.slate }}>
              <summary style={{ cursor: "pointer", fontWeight: 700 }}>🔧 Ver columnas crudas que trae Busint (debug)</summary>
              <div style={{ marginTop: 8, padding: 10, background: C.white, borderRadius: 8, border: `1px solid ${C.border}` }}>
                <div style={{ marginBottom: 10 }}>
                  <b>Clientes cruzados por código:</b> {resultado.totalClientesCruzados} (de {resultado.totalClientes} clientes en el informe)
                </div>
                <div style={{ marginBottom: 6 }}><b>Columnas de ApiGen_FacturadoBusint:</b> {resultado.columnasDisponibles.join(", ")}</div>
                <pre style={{ fontSize: 11, overflowX: "auto", margin: "0 0 12px" }}>{JSON.stringify(resultado.primeraFilaCruda, null, 2)}</pre>
                <div style={{ marginBottom: 6 }}><b>Columnas de ApiGen_Clientes:</b> {(resultado.columnasClientesDisponibles || []).join(", ") || "—"}</div>
                <pre style={{ fontSize: 11, overflowX: "auto", margin: 0 }}>{JSON.stringify(resultado.primeraFilaClienteCruda, null, 2)}</pre>
              </div>
            </details>
          )}
          {resultado.clientes.length === 0 ? (
            <div style={{ padding: 24, textAlign: "center", color: C.slate, fontSize: 13 }}>No hay facturación registrada en ese rango de fechas.</div>
          ) : (
            <div style={{ background: C.white, borderRadius: 10, border: `1px solid ${C.border}`, overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${C.border}`, background: C.canvas }}>
                    <th style={{ textAlign: "left", padding: "10px 12px" }}>Cliente</th>
                    <th style={{ textAlign: "right", padding: "10px 12px" }}>Facturado (FAC)</th>
                    <th style={{ textAlign: "right", padding: "10px 12px" }}>Consignación (despachado)</th>
                    <th style={{ textAlign: "right", padding: "10px 12px" }}>Traslado Ext. (despachado)</th>
                    <th style={{ textAlign: "center", padding: "10px 12px" }}>Tipo</th>
                    <th style={{ textAlign: "right", padding: "10px 12px" }}>Total despachado</th>
                    <th style={{ textAlign: "right", padding: "10px 12px" }}># Docs</th>
                    <th style={{ textAlign: "center", padding: "10px 12px" }}></th>
                  </tr>
                </thead>
                <tbody>
                  {resultado.clientes.map((c, i) => {
                    const clave = c.codigoCliente || c.nombreCliente;
                    const abierto = clienteAbierto === clave;
                    const tipoCliente = tipoDeCliente(c);
                    const totalDespachadoMonto =
                      tipoCliente === "facturado" ? c.facturado.monto + c.trasladoExternoNeto.monto
                      : tipoCliente === "consignacion" ? c.consignacionNeta.monto + c.trasladoExternoNeto.monto
                      : tipoCliente === "traslado_externo" ? c.trasladoExternoNeto.monto
                      : null;
                    const totalDespachadoUnidades =
                      tipoCliente === "facturado" ? c.facturado.unidades + c.trasladoExternoNeto.unidades
                      : tipoCliente === "consignacion" ? c.consignacionNeta.unidades + c.trasladoExternoNeto.unidades
                      : tipoCliente === "traslado_externo" ? c.trasladoExternoNeto.unidades
                      : null;
                    return (
                      <Fragment key={clave}>
                        <tr
                          onClick={() => {
                            setClienteAbierto(abierto ? null : clave);
                            setFiltroTipoDoc("TODOS");
                            setDocAbierto(null);
                          }}
                          style={{ borderBottom: `1px solid ${C.border}`, cursor: "pointer", background: i % 2 ? C.canvas : C.white }}
                        >
                          <td style={{ padding: "10px 12px", fontWeight: 700, color: C.ink }}>{c.nombreCliente}</td>
                          <td style={{ padding: "10px 12px", textAlign: "right" }}>
                            <div style={{ fontWeight: 700, color: C.green }}>{fmtCOP(c.facturado.monto)}</div>
                            <div style={{ fontSize: 11, color: C.slate }}>{fmtNum(c.facturado.unidades)} und.</div>
                          </td>
                          <td style={{ padding: "10px 12px", textAlign: "right" }}>
                            <div style={{ fontWeight: 700 }}>{fmtCOP(c.consignacionNeta.monto)}</div>
                            <div style={{ fontSize: 11, color: C.slate }}>{fmtNum(c.consignacionNeta.unidades)} und.</div>
                          </td>
                          <td style={{ padding: "10px 12px", textAlign: "right" }}>
                            <div style={{ fontWeight: 700 }}>{fmtCOP(c.trasladoExternoNeto.monto)}</div>
                            <div style={{ fontSize: 11, color: C.slate }}>{fmtNum(c.trasladoExternoNeto.unidades)} und.</div>
                          </td>
                          <td style={{ padding: "10px 12px", textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                            <select
                              value={tipoCliente}
                              onChange={(e) => guardarTipoCliente(c.codigoCliente, c.nombreCliente, e.target.value)}
                              style={{ fontSize: 12, padding: "4px 6px", borderRadius: 6, border: `1px solid ${C.border}`, background: C.white, color: C.ink }}
                            >
                              <option value="">— elegir —</option>
                              <option value="facturado">Facturado</option>
                              <option value="consignacion">Consignación</option>
                              <option value="traslado_externo">Traslado externo</option>
                            </select>
                          </td>
                          <td style={{ padding: "10px 12px", textAlign: "right" }}>
                            {totalDespachadoMonto !== null ? (
                              <>
                                <div style={{ fontWeight: 700, color: C.violet }}>{fmtCOP(totalDespachadoMonto)}</div>
                                <div style={{ fontSize: 11, color: C.slate }}>{fmtNum(totalDespachadoUnidades)} und.</div>
                              </>
                            ) : (
                              <span style={{ fontSize: 11, color: C.amber }}>⚠ clasificar</span>
                            )}
                          </td>
                          <td style={{ padding: "10px 12px", textAlign: "right", color: C.slate }}>{c.totalDocumentos}</td>
                          <td style={{ padding: "10px 12px", textAlign: "center", color: C.slate }}>{abierto ? "▲" : "▼"}</td>
                        </tr>
                        {abierto && (
                          <tr style={{ background: C.canvas }}>
                            <td colSpan={8} style={{ padding: "8px 12px 14px 24px" }}>
                              <div style={{ display: "flex", gap: 20, flexWrap: "wrap", marginBottom: 12, fontSize: 12 }}>
                                <div><b>FAC:</b> {fmtCOP(c.facturado.monto)} ({fmtNum(c.facturado.unidades)} und.)</div>
                                <div><b>TCO despachado:</b> {fmtCOP(c.consignacionNeta.montoBruto)} ({fmtNum(c.consignacionNeta.unidadesBruto)} und.) · <b>DTC (ya facturado):</b> -{fmtCOP(c.consignacionNeta.montoDevuelto)} ({fmtNum(c.consignacionNeta.unidadesDevueltas)} und.) · si se restara, neto {fmtCOP(c.consignacionNeta.montoNeto)}</div>
                                <div><b>TEX despachado:</b> {fmtCOP(c.trasladoExternoNeto.montoBruto)} ({fmtNum(c.trasladoExternoNeto.unidadesBruto)} und.) · <b>DTE:</b> -{fmtCOP(c.trasladoExternoNeto.montoDevuelto)} ({fmtNum(c.trasladoExternoNeto.unidadesDevueltas)} und.) · si se restara, neto {fmtCOP(c.trasladoExternoNeto.montoNeto)}</div>
                                {c.otros && (
                                  <div style={{ color: C.red }}><b>Otros tipos sin clasificar ({c.otros.tipos.join(", ")}):</b> {fmtCOP(c.otros.monto)} ({fmtNum(c.otros.unidades)} und.)</div>
                                )}
                              </div>
                              {(() => {
                                const tiposEnCliente = [...new Set(c.documentos.map((d) => d.tipo))].sort();
                                const documentosFiltrados = filtroTipoDoc === "TODOS" ? c.documentos : c.documentos.filter((d) => d.tipo === filtroTipoDoc);
                                const unidadesFiltradas = documentosFiltrados.reduce((s, d) => s + d.unidades, 0);
                                const montoFiltrado = documentosFiltrados.reduce((s, d) => s + d.monto, 0);
                                return (
                                  <>
                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
                                      <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase" }}>
                                        Documentos ({documentosFiltrados.length}{filtroTipoDoc !== "TODOS" ? ` de ${c.documentos.length}` : ""})
                                      </div>
                                      <select
                                        value={filtroTipoDoc}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) => setFiltroTipoDoc(e.target.value)}
                                        style={{ fontSize: 12, padding: "4px 8px", borderRadius: 6, border: `1px solid ${C.border}`, background: C.white, color: C.ink }}
                                      >
                                        <option value="TODOS">Todos los tipos ({c.documentos.length})</option>
                                        {tiposEnCliente.map((t) => (
                                          <option key={t} value={t}>
                                            {t} ({c.documentos.filter((d) => d.tipo === t).length})
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 8, fontSize: 12, color: C.slate }}>
                                      <div>
                                        <b style={{ color: C.ink }}>{filtroTipoDoc === "TODOS" ? "Total mostrado" : `Total ${filtroTipoDoc}`}:</b>{" "}
                                        {fmtNum(unidadesFiltradas)} und. · {fmtCOP(montoFiltrado)}
                                      </div>
                                    </div>
                                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, background: C.white, borderRadius: 8, overflow: "hidden" }}>
                                      <thead>
                                        <tr style={{ borderBottom: `1px solid ${C.border}` }}>
                                          <th style={{ textAlign: "left", padding: "6px 8px" }}>Documento</th>
                                          <th style={{ textAlign: "left", padding: "6px 8px" }}>Tipo</th>
                                          <th style={{ textAlign: "left", padding: "6px 8px" }}>Fecha</th>
                                          <th style={{ textAlign: "right", padding: "6px 8px" }}>Unidades</th>
                                          <th style={{ textAlign: "right", padding: "6px 8px" }}>Monto</th>
                                          <th style={{ textAlign: "center", padding: "6px 8px" }}></th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {documentosFiltrados.map((d) => {
                                    const claveDoc = `${clave}|${d.numero}`;
                                    const docOpen = docAbierto === claveDoc;
                                    return (
                                      <Fragment key={claveDoc}>
                                        <tr onClick={() => setDocAbierto(docOpen ? null : claveDoc)} style={{ borderBottom: `1px solid ${C.border}`, cursor: "pointer" }}>
                                          <td style={{ padding: "6px 8px", fontWeight: 700 }}>{d.numero}</td>
                                          <td style={{ padding: "6px 8px" }}>
                                            <span style={{
                                              fontSize: 11, fontWeight: 700, padding: "2px 6px", borderRadius: 4,
                                              background: d.tipo === "FAC" ? C.greenBg : (d.tipo === "DTE" || d.tipo === "DTC") ? C.redBg : C.canvas,
                                              color: d.tipo === "FAC" ? C.green : (d.tipo === "DTE" || d.tipo === "DTC") ? C.red : C.slate,
                                            }}>
                                              {d.tipo}
                                            </span>
                                          </td>
                                          <td style={{ padding: "6px 8px", color: C.slate }}>{d.fecha || "—"}</td>
                                          <td style={{ padding: "6px 8px", textAlign: "right" }}>{fmtNum(d.unidades)}</td>
                                          <td style={{ padding: "6px 8px", textAlign: "right", fontWeight: 700 }}>{fmtCOP(d.monto)}</td>
                                          <td style={{ padding: "6px 8px", textAlign: "center", color: C.slate }}>{docOpen ? "▲" : "▼"}</td>
                                        </tr>
                                        {docOpen && (
                                          <tr>
                                            <td colSpan={6} style={{ padding: "6px 8px 12px 20px", background: C.canvas }}>
                                              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                                                <thead>
                                                  <tr style={{ borderBottom: `1px solid ${C.border}` }}>
                                                    <th style={{ textAlign: "left", padding: "4px 6px" }}>Referencia</th>
                                                    <th style={{ textAlign: "left", padding: "4px 6px" }}>Pinta</th>
                                                    <th style={{ textAlign: "left", padding: "4px 6px" }}>Color</th>
                                                    <th style={{ textAlign: "left", padding: "4px 6px" }}>Talla</th>
                                                    <th style={{ textAlign: "right", padding: "4px 6px" }}>Cant.</th>
                                                    <th style={{ textAlign: "right", padding: "4px 6px" }}>Precio</th>
                                                    <th style={{ textAlign: "right", padding: "4px 6px" }}>Monto</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {d.lineas.map((l, li) => (
                                                    <tr key={li} style={{ borderBottom: `1px solid ${C.border}` }}>
                                                      <td style={{ padding: "4px 6px", fontWeight: 700 }}>{l.ref}</td>
                                                      <td style={{ padding: "4px 6px" }}>{l.pinta || "—"}</td>
                                                      <td style={{ padding: "4px 6px" }}>{l.color || "—"}</td>
                                                      <td style={{ padding: "4px 6px" }}>{l.talla || "—"}</td>
                                                      <td style={{ padding: "4px 6px", textAlign: "right" }}>{fmtNum(l.cantidad)}</td>
                                                      <td style={{ padding: "4px 6px", textAlign: "right" }}>
                                                        {l.descPct > 0 ? (
                                                          <>
                                                            <span style={{ textDecoration: "line-through", color: C.slate, fontSize: 10 }}>{fmtCOP(l.precio)}</span>{" "}
                                                            {fmtCOP(l.precioNeto)}
                                                            <span title={`Busint trae ${l.descPct}% de descuento en esta línea (campo "desc") — ya se restó del precio.`} style={{ color: C.red, fontSize: 10 }}> -{l.descPct}%</span>
                                                          </>
                                                        ) : (
                                                          fmtCOP(l.precio)
                                                        )}
                                                        {l.precioEstimado ? <span title="Esta fila no traía precio (devolución) — se usó el precio de otra fila con la misma referencia/pinta/color/talla del mismo cliente en el rango." style={{ color: C.slate }}> *</span> : null}
                                                      </td>
                                                      <td style={{ padding: "4px 6px", textAlign: "right", fontWeight: 700 }}>{fmtCOP(l.monto)}</td>
                                                    </tr>
                                                  ))}
                                                </tbody>
                                              </table>
                                            </td>
                                          </tr>
                                        )}
                                      </Fragment>
                                    );
                                  })}
                                </tbody>
                              </table>
                                  </>
                                );
                              })()}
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
        </>
      )}
    </div>
  );
}
// ─── DADO POR CUMPLIDO ──────────────────────────────────────────────────────
// (2026-09-08, a pedido de Fredy) Paso 1: Contabilidad revisa, lote por
// lote, si dejó ganancia antes de darlo por aprobado -- reemplaza (más
// adelante, Paso 2) el Excel que hoy arman a mano. Cantidad cortada,
// cantidad despachada, cliente, fecha y precio de venta llegan solos desde
// Busint (ver sincronizarDadoPorCumplidoPendientes en functions/index.js);
// lo único que se escribe a mano es el Costo Real Total del lote (el mismo
// número que ya se busca hoy en la pantalla de Busint "Gerencia -
// Histórico de Lotes y Variación de Costos") y la categoría BASE. Todo lo
// demás (Costo T., Venta T., Ganancia, Total) se calcula solo, con las
// fórmulas exactas del Excel "DADO POR CUMPLIDO 2026".
//
// Los 2 porcentajes de la fórmula y los valores de cada categoría BASE
// quedan guardados en Firestore (config/dado_por_cumplido y
// dado_por_cumplido_bases) para que Fredy los edite él mismo cuando
// cambien, sin depender de un cambio de código cada vez.
//
// OJO (Paso 1): al aprobar un lote todavía NO se crea nada en la bitácora
// de despachos -- eso es el Paso 2, una vez se comparen estos números
// contra el Excel real y queden validados.
const DADO_POR_CUMPLIDO_BASES_SEMILLA = [
  { id: "indutex", nombre: "Indutex", valor: 1136.68 },
  { id: "sin_admi", nombre: "Sin Admi", valor: 2017.63 },
  { id: "sin_admi_sin_diseno", nombre: "Sin Admi Sin Diseño", valor: 1246.63 },
  { id: "sin_diseno", nombre: "Sin Diseño", valor: 2676.63 },
];
const DADO_POR_CUMPLIDO_PORCENTAJES_SEMILLA = { porcentajeSobreCosto: 2.859, porcentajeSobreVenta: 1.9125 };

function calcularDadoPorCumplidoPreview({ costoRealTotal, cantCortada, cantDespachada, precioVentaUnitario, baseValor, porcentajeSobreCosto, porcentajeSobreVenta, costoDefinitivoManual }) {
  const cortada = Number(cantCortada) || 0;
  const despachada = Number(cantDespachada) || 0;
  const precioVenta = Number(precioVentaUnitario) || 0;
  const base = Number(baseValor) || 0;
  const costoReal = Number(costoRealTotal) || 0;
  // Costo Definitivo = ROUND(VR.Real / Cant.Cortada) -- ver la misma nota en
  // functions/index.js, calcularDadoPorCumplido (verificado contra las 794
  // filas reales del Excel histórico: 77% coincide exacto; el resto se
  // corrige a mano con costoDefinitivoManual).
  const manualCD = Number(costoDefinitivoManual) || 0;
  const costoDefinitivo = manualCD > 0 ? manualCD : (cortada > 0 ? Math.round(costoReal / cortada) : 0);
  const costoTRef = costoDefinitivo + costoDefinitivo * (Number(porcentajeSobreCosto) / 100) + precioVenta * (Number(porcentajeSobreVenta) / 100) + base;
  const costoT = costoTRef * cortada;
  const ventaT = precioVenta * despachada;
  const ganancia = ventaT - costoT;
  const gananciaPctLote = ventaT !== 0 ? ganancia / ventaT : 0;
  const gananciaPctRef = precioVenta !== 0 ? (precioVenta - costoTRef) / precioVenta : 0;
  const total = base * cortada;
  return { costoDefinitivo, costoTRef, costoT, ventaT, ganancia, gananciaPctLote, gananciaPctRef, total };
}

// (2026-09-10, a pedido de Fredy) Cuando Bodega ya registro en "Despachos
// Generales" cuanto se despacho de verdad de este lote, ese numero manda
// sobre el que llega sincronizado de Busint -- ver bitacora del caso
// 7231/7235 (una sola factura de Busint junto dos lotes y le sumo el total
// combinado a uno solo). Mismo criterio en functions/index.js,
// despachadaEfectivaLote (aprobarDadoPorCumplido usa esa version server-side).
function despachadaEfectiva(l) {
  // (2026-10-27) Pedido adicional: se suma lo que salió a otro cliente (misma lógica que despachadaEfectivaLote del servidor).
  if (l?.estado === "aprobado" && l?.adicionalesIncluidosAlAprobar) return Number(l.cantDespachada) || 0;
  const base = l?.cantidadDespachadaBodega !== undefined ? (Number(l.cantidadDespachadaBodega) || 0) : (Number(l?.cantDespachada) || 0);
  return base + (Number(l?.cantDespachadaAdicional) || 0);
}

function fmtPesos(n) {
  return "$" + Math.round(Number(n) || 0).toLocaleString("es-CO");
}
function fmtPct(n) {
  return (Number(n) * 100 || 0).toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
}


// (2026-10-22, a pedido de Fredy) Editar un lote ya aprobado. El servidor
// (editarDadoPorCumplidoAprobado) vuelve a validar el permiso y recalcula;
// aquí solo se muestra el antes/después y se exige el motivo.
function EditarDadoPorCumplidoModal({ lote, bases, onClose, onGuardado }) {
  const [f, setF] = useState({
    costoRealTotal: String(lote.costoRealTotal ?? ""),
    cantCortada: String(lote.cantCortada ?? ""),
    cantDespachada: String(lote.cantDespachada ?? ""),
    precioVentaUnitario: String(lote.precioVentaUnitario ?? ""),
    categoriaBaseId: lote.categoriaBaseId || "",
    costoDefinitivo: lote.costoDefinitivoManual ? String(lote.costoDefinitivo ?? "") : "",
  });
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const baseValor = f.categoriaBaseId === (lote.categoriaBaseId || "")
    ? (Number(lote.baseValorUsado) || 0)
    : (Number(bases.find((b) => b.id === f.categoriaBaseId)?.valor) || 0);
  const nuevo = calcularDadoPorCumplidoPreview({
    costoRealTotal: f.costoRealTotal,
    cantCortada: f.cantCortada,
    cantDespachada: f.cantDespachada,
    precioVentaUnitario: f.precioVentaUnitario,
    baseValor,
    porcentajeSobreCosto: lote.porcentajeSobreCostoUsado ?? DADO_POR_CUMPLIDO_PORCENTAJES_SEMILLA.porcentajeSobreCosto,
    porcentajeSobreVenta: lote.porcentajeSobreVentaUsado ?? DADO_POR_CUMPLIDO_PORCENTAJES_SEMILLA.porcentajeSobreVenta,
    costoDefinitivoManual: f.costoDefinitivo !== "" ? f.costoDefinitivo : (lote.costoDefinitivoManual ? lote.costoDefinitivo : null),
  });
  const estiloInput = { width: "100%", padding: "7px 9px", border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 13, boxSizing: "border-box" };
  const campo = (k, etiqueta, ayuda) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, color: C.slate }}>
      {etiqueta}
      <input type="number" value={f[k]} onChange={(e) => set(k, e.target.value)} style={estiloInput} placeholder={ayuda || ""} />
    </label>
  );
  async function guardar() {
    if (motivo.trim().length < 5) { alert("Escribe el motivo del cambio."); return; }
    setGuardando(true);
    try {
      await httpsCallable(functionsClient, "editarDadoPorCumplidoAprobado")({
        id: lote.id,
        motivo: motivo.trim(),
        cambios: { ...f },
      });
      onGuardado && onGuardado();
      onClose();
    } catch (err) {
      alert("No se pudo guardar: " + (err?.message || err));
    } finally {
      setGuardando(false);
    }
  }
  return (
    <Modal title={`Editar Lote ${lote.numLote} (ya aprobado)`} onClose={onClose} width={560}>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>
        {lote.referencia} — {lote.cliente}. Los porcentajes quedan los que se usaron al aprobar. El cambio queda registrado con tu nombre, la fecha y el motivo.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
        {campo("costoRealTotal", "Costo Real Total")}
        {campo("precioVentaUnitario", "Precio Venta Unitario")}
        {campo("cantCortada", "Cant. Cortada")}
        {campo("cantDespachada", "Cant. Despachada")}
        {campo("costoDefinitivo", "Costo Definitivo (vacío = calculado)", "automático")}
        <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, color: C.slate }}>
          Categoría BASE
          <select value={f.categoriaBaseId} onChange={(e) => set("categoriaBaseId", e.target.value)} style={estiloInput}>
            {!bases.some((b) => b.id === f.categoriaBaseId) && <option value={f.categoriaBaseId}>{f.categoriaBaseId || "—"}</option>}
            {bases.map((b) => <option key={b.id} value={b.id}>{b.nombre} ({fmtPesos(b.valor)})</option>)}
          </select>
        </label>
      </div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", padding: "10px 12px", background: C.canvas, borderRadius: 8, fontSize: 12, marginBottom: 12 }}>
        <span>Antes: <strong style={{ color: lote.ganancia >= 0 ? C.green : C.red }}>{fmtPesos(lote.ganancia)} ({fmtPct(lote.gananciaPctLote)})</strong></span>
        <span>Después: <strong style={{ color: nuevo.ganancia >= 0 ? C.green : C.red }}>{fmtPesos(nuevo.ganancia)} ({fmtPct(nuevo.gananciaPctLote)})</strong></span>
        <span>Costo Def.: <strong>{fmtPesos(nuevo.costoDefinitivo)}</strong></span>
      </div>
      <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, color: C.slate, marginBottom: 16 }}>
        Motivo del cambio (obligatorio)
        <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} style={{ ...estiloInput, resize: "vertical" }} placeholder="Ej: la factura salió con otro valor / se corrigió la cantidad despachada" />
      </label>
      {Array.isArray(lote.ediciones) && lote.ediciones.length > 0 && (
        <div style={{ fontSize: 11, color: C.slate, marginBottom: 14 }}>
          Ediciones anteriores: {lote.ediciones.slice(-3).map((e) => `${String(e.fecha || "").slice(0, 10)} ${e.por} — ${e.motivo}`).join(" · ")}
        </div>
      )}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="secondary" onClick={onClose}>Cancelar</Btn>
        <Btn onClick={guardar} disabled={guardando}>{guardando ? "Guardando..." : "Guardar cambios"}</Btn>
      </div>
    </Modal>
  );
}

function DadoPorCumplidoView({ currentUser, puedeAdministrarBases, puedeSincronizar, puedeEditarAprobados }) {
  const isAdmin = currentUser?.isAdmin;
  // (2026-09-17, a pedido de Fredy) "puedeAdministrarBases": permiso puntual
  // (rol, ver App.js) para que alguien SIN admin total pueda crear y
  // configurar las Categorías BASE (y porcentajes de la fórmula) -- nada
  // más. Las acciones destructivas (vaciar historial completo, eliminar
  // lote histórico) siguen siendo exclusivas de isAdmin, sin cambios.
  const puedeConfigurarBases = isAdmin || !!puedeAdministrarBases;
  // (2026-09-24, a pedido de Fredy) "puedeSincronizar": mismo patrón --
  // permiso puntual (rol, ver App.js) para que alguien SIN admin total pueda
  // usar el botón "🔄 Buscar lotes nuevos".
  const puedeUsarSincronizar = isAdmin || !!puedeSincronizar;
  // (2026-10-22, a pedido de Fredy) permiso puntual (rol) para editar lotes ya aprobados; el servidor lo vuelve a validar.
  const puedeEditarAprobadosDPC = isAdmin || !!puedeEditarAprobados;
  const [editandoAprobado, setEditandoAprobado] = useState(null);
  const [lotes, setLotes] = useState([]);
  const [bases, setBases] = useState([]);
  const [config, setConfig] = useState(DADO_POR_CUMPLIDO_PORCENTAJES_SEMILLA);
  const [loading, setLoading] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [aprobandoId, setAprobandoId] = useState(null);
  const [preciosVendidos, setPreciosVendidos] = useState({}); // (2026-11-14) referencia normalizada -> precio vendido de su cotización (para avisar si Busint factura distinto)
  useEffect(() => {
    let vivo = true;
    getDocs(collection(db, "cotizaciones")).then((snap) => {
      if (!vivo) return;
      const m = {};
      snap.docs.forEach((d) => {
        const c = { ...d.data(), id: d.id };
        if (c.eliminado) return;
        const pv = precioVendidoDe(c);
        if (!pv || !(c.versiones || []).some((v) => v.estado === "aprobada")) return;
        [c.referencia, c.vinculo?.reference].map(normalizarRefComparacion).filter(Boolean).forEach((k) => { if (!m[k]) m[k] = { valor: pv.valor, version: pv.version, iva: ivaDeCostos(versionVendidaDe(c)?.v) }; });
      });
      setPreciosVendidos(m);
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const [guardandoDefId, setGuardandoDefId] = useState(null); // lote cuya cotización definitiva se está subiendo a Dropbox
  const [mostrarConfig, setMostrarConfig] = useState(false);
  const [vistaDadoPorCumplido, setVistaDadoPorCumplido] = useState("pendientes");
  const [busquedaDadoPorCumplido, setBusquedaDadoPorCumplido] = useState("");
  const [subVistaPendientes, setSubVistaPendientes] = useState("conFactura");
  const [vaciandoHistorico, setVaciandoHistorico] = useState(false);
  // (2026-10-02, a pedido de Fredy) Antes de aprobar un lote, valida que
  // Zona Calor y Control de Calidad no tengan ningun pendiente con ese
  // numero de lote (produccion sin registrar frente a Busint, entrada de
  // Busint sin registrar en Nomina, etc.) -- la misma auditoria que ya
  // corre sola todos los dias a las 7am (ver AuditoriaBusintNominaPanel en
  // modulo-planeacion.jsx), reutilizada aqui. Por defecto se muestra el
  // ultimo resultado guardado (de la corrida de las 7am, o de una corrida
  // manual de cualquier pantalla); el boton "🔍 Revisar" de cada lote
  // recalcula EN VIVO solo para ese lote, sin mandar ningun correo.
  const [auditoriaHistorial, setAuditoriaHistorial] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "centro_costo_auditoria_busint"), (snap) => {
      setAuditoriaHistorial(snap.docs.map((d) => d.data()));
    });
    return () => unsub();
  }, []);
  const AREAS_AUDITORIA_DADO_POR_CUMPLIDO = ["ZONA CALOR", "CONTROL DE CALIDAD"];
  const ultimaAuditoriaPorArea = AREAS_AUDITORIA_DADO_POR_CUMPLIDO.map((area) =>
    auditoriaHistorial.filter((h) => h.area === area).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""))[0] || null
  ).filter(Boolean);
  // revisionesLote: resultado de darle "🔍 Revisar" a un lote puntual --
  // mientras no se use el boton, se usa lo que ya haya guardado la ultima
  // corrida (diaria o manual, de cualquier pantalla); al usarlo, se
  // reemplaza por el resultado fresco de ESE momento para ese lote.
  const [revisionesLote, setRevisionesLote] = useState({});
  const [revisandoLoteId, setRevisandoLoteId] = useState(null);
  function discrepanciasDeLote(l) {
    const manual = revisionesLote[l.id];
    if (manual) return manual.discrepancias;
    const numLoteStr = String(l.numLote || "").trim();
    if (!numLoteStr) return [];
    return ultimaAuditoriaPorArea.flatMap((a) =>
      (a.discrepancias || []).filter((d) => d.numLote === numLoteStr).map((d) => ({ ...d, area: a.area }))
    );
  }
  async function revisarLote(l) {
    setRevisandoLoteId(l.id);
    try {
      const llamar = httpsCallable(functionsClient, "revisarAuditoriaLoteDadoPorCumplido");
      const resp = await llamar({ numLote: l.numLote });
      setRevisionesLote((r) => ({ ...r, [l.id]: { discrepancias: resp.data?.discrepanciasLote || [], revisadoEn: new Date().toISOString() } }));
    } catch (err) {
      alert(`No se pudo revisar el lote: ${err?.message || String(err)}`);
    } finally {
      setRevisandoLoteId(null);
    }
  }
  const ETIQUETAS_DISCREPANCIA_DADO_POR_CUMPLIDO = {
    falta_registrar: "Falta registrar en Nómina",
    sobre_registrado: "Registrado de más en Nómina",
    sin_entrada_busint: "Pagado en Nómina pero sin entrada en Busint",
    diferencia_valor: "La cantidad coincide pero el valor pagado no",
    fecha_no_coincide: "La fecha registrada no coincide con Busint",
  };
  // (2026-09-19, a pedido de Fredy) Un lote marcado "Con factura" puede ser
  // por una factura real de Busint, O por un Traslado en Consignación/
  // Externo (TCO/TEX) -- Busint todavía no emite la factura real hasta que
  // el cliente confirma la venta (ver sincronizarDadoPorCumplidoPendientes
  // en functions/index.js). Antes de aprobar uno de estos últimos, se pide
  // confirmación aparte porque el Costo Real Total todavía no se puede
  // sacar de una factura real.
  const [confirmAprobarTraslado, setConfirmAprobarTraslado] = useState(null);
  // (2026-09-21, a pedido de Fredy) Lote elegido para "marcar con factura a
  // mano" -- ver guardarFacturaManual mas abajo.
  const [confirmFacturaManual, setConfirmFacturaManual] = useState(null);

  // (2026-11-30, a pedido de Fredy: lote 7568 con 288 cortadas y solo 250 en BPT) Lotes con faltante.
  //  · «Agregar lote a mano»: la sincronización solo crea el lote cuando ya llegó el 90 % a BPT o hay factura/traslado; un lote con
  //    un faltante grande (ej. 38 de 288 = 86,8 %) quedaba invisible y Bodega no podía registrar su despacho. Se marca creadoManual
  //    para que la sincronización no lo oculte (enBpt) ni lo pise (cantCortadaManual).
  //  · «Faltante»: unidades que no llegaron a BPT, con su motivo, visibles en Contabilidad y en Despachos de Bodega.
  const MOTIVOS_FALTANTE = ["Daño en proceso", "Defecto de sublimación / bajada", "Extravío", "Aún por llegar a BPT", "Otro"];
  const [loteManual, setLoteManual] = useState(null);
  const [faltanteModal, setFaltanteModal] = useState(null);
  const [guardandoManual, setGuardandoManual] = useState(false);
  async function guardarLoteManual() {
    const f = loteManual || {};
    const num = String(f.numLote || "").trim();
    const cortada = parseFloat(f.cantCortada) || 0;
    const bpt = parseFloat(f.cantBpt) || 0;
    if (!/^\d+$/.test(num)) { alert("Escribe el número del lote (solo números)."); return; }
    if (!(cortada > 0)) { alert("Escribe la cantidad cortada del lote."); return; }
    if (bpt < 0 || bpt > cortada) { alert("Lo que llegó a BPT no puede ser mayor que lo cortado."); return; }
    if (lotes.some((l) => String(l.numLote || "").trim() === num)) { alert(`El lote ${num} ya existe en Dado por Cumplido (revisa también la Papelera).`); return; }
    const falta = Math.max(0, cortada - bpt);
    if (falta > 0 && !f.motivo) { alert("Elige el motivo del faltante."); return; }
    setGuardandoManual(true);
    try {
      const datos = {
        numLote: Number(num), numPedido: null, referencia: String(f.referencia || "").trim(), cliente: String(f.cliente || "").trim(), fecha: null,
        cantCortada: cortada, cantCortadaManual: true, cantBpt: bpt, cantDespachada: 0, precioVentaUnitario: 0,
        tieneFactura: false, enBpt: true, costoRealTotal: null, categoriaBaseId: "", estado: "pendiente",
        creadoManual: true, creadoPor: currentUser?.name || "", creadoEn: new Date().toISOString(),
      };
      if (falta > 0) datos.faltante = { unidades: falta, motivo: f.motivo, nota: String(f.nota || "").trim(), por: currentUser?.name || "", fecha: today() };
      await fsSave("dado_por_cumplido_lotes", `lote_${num}`, datos);
      setLoteManual(null);
      alert(`Listo — el lote ${num} ya aparece en Dado por Cumplido y Bodega puede registrar su despacho.`);
    } catch (err) {
      alert("No se pudo agregar el lote: " + (err?.message || err));
    } finally {
      setGuardandoManual(false);
    }
  }
  async function guardarFaltante() {
    const f = faltanteModal;
    if (!f) return;
    const unidades = parseFloat(f.unidades) || 0;
    setGuardandoManual(true);
    try {
      if (unidades > 0 && !f.motivo) { alert("Elige el motivo del faltante."); setGuardandoManual(false); return; }
      await fsSave("dado_por_cumplido_lotes", f.lote.id, {
        faltante: unidades > 0 ? { unidades, motivo: f.motivo, nota: String(f.nota || "").trim(), por: currentUser?.name || "", fecha: today() } : null,
      });
      setFaltanteModal(null);
    } catch (err) {
      alert("No se pudo guardar el faltante: " + (err?.message || err));
    } finally {
      setGuardandoManual(false);
    }
  }

  useEffect(() => {
    const unsubLotes = onSnapshot(collection(db, "dado_por_cumplido_lotes"), (snap) => {
      setLotes(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      setLoading(false);
    });
    const unsubBases = onSnapshot(collection(db, "dado_por_cumplido_bases"), (snap) => {
      setBases(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    });
    const unsubConfig = onSnapshot(doc(db, "config", "dado_por_cumplido"), (snap) => {
      if (snap.exists()) setConfig(snap.data());
    });
    return () => {
      unsubLotes();
      unsubBases();
      unsubConfig();
    };
  }, []);

  // Siembra inicial (solo admin, solo si no existe todavía) -- para que la
  // pantalla funcione desde el primer momento sin tener que ir a crear los
  // documentos a mano en Firestore.
  useEffect(() => {
    if (!isAdmin || loading) return;
    (async () => {
      const basesSnap = await getDocs(collection(db, "dado_por_cumplido_bases"));
      if (basesSnap.empty) {
        await Promise.all(DADO_POR_CUMPLIDO_BASES_SEMILLA.map((b) => fsSave("dado_por_cumplido_bases", b.id, { nombre: b.nombre, valor: b.valor })));
      }
      const configRef = doc(db, "config", "dado_por_cumplido");
      const configSnap = await getDocs(collection(db, "config"));
      const yaExiste = configSnap.docs.some((d) => d.id === "dado_por_cumplido");
      if (!yaExiste) {
        await setDoc(configRef, DADO_POR_CUMPLIDO_PORCENTAJES_SEMILLA, { merge: true });
      }
    })();
  }, [isAdmin, loading]);

  async function sincronizarAhora() {
    setSincronizando(true);
    try {
      const llamar = httpsCallable(functionsClient, "sincronizarDadoPorCumplidoPendientesAhora");
      const resp = await llamar();
      const d = resp.data || {};
      const porTraslado = (d.creadosPorTraslado || 0) + (d.actualizadosPorTraslado || 0);
      const corregidos = d.corregidosSinTraslado || 0;
      alert(`Listo — ${d.creados || 0} lote(s) nuevo(s), ${d.actualizados || 0} actualizado(s) (de ${d.totalLotesDetectados || 0} detectados en facturas recientes)${porTraslado ? `, ${porTraslado} lote(s) más con traslado en consignación/externo` : ""}${corregidos ? `, ${corregidos} lote(s) corregido(s) (traslado quitado por ya no aplicar)` : ""}.${d.pedidosAdicionalesPedidos ? ` Pedidos adicionales: ${d.pedidosAdicionalesAplicados || 0} de ${d.pedidosAdicionalesPedidos} lote(s) con pedido adicional aplicados.` : ""}`);
    } catch (err) {
      alert("No se pudo buscar lotes nuevos: " + (err?.message || err));
    } finally {
      setSincronizando(false);
    }
  }

  async function guardarCampo(id, campo, valor) {
    await fsSave("dado_por_cumplido_lotes", id, { [campo]: valor });
  }

  // (2026-10-27, a pedido de Fredy) Pedido adicional: unidades del mismo lote que salieron a OTRO cliente en un pedido
  // aparte (ej. lote 7263: 200 a Kamila en el pedido 1395 y 4 a Grupo Dubo en el 1840). Se guarda el número de pedido y
  // se corre la sincronización, que suma sus traslados/facturas de la misma referencia (ver sincronizarDadoPorCumplidoPendientes).
  const [pedidoAdicionalTxt, setPedidoAdicionalTxt] = useState({});
  const [guardandoAdicional, setGuardandoAdicional] = useState(null);
  async function cambiarPedidosAdicionales(l, nuevos) {
    setGuardandoAdicional(l.id);
    try {
      const datos = { pedidosAdicionales: nuevos };
      if (!nuevos.length) { datos.cantDespachadaAdicional = 0; datos.avisoPedidoAdicional = ""; }
      await fsSave("dado_por_cumplido_lotes", l.id, datos);
      if (puedeUsarSincronizar) await sincronizarAhora();
      else alert("Guardado. El pedido se sumará en la próxima revisión automática (cada 2 horas).");
    } catch (err) {
      alert("No se pudo guardar el pedido adicional: " + (err?.message || err));
    } finally {
      setGuardandoAdicional(null);
    }
  }
  async function agregarPedidoAdicional(l) {
    const n = String(pedidoAdicionalTxt[l.id] || "").replace(/\D/g, "");
    if (!n) return;
    const actuales = Array.isArray(l.pedidosAdicionales) ? l.pedidosAdicionales.map(String) : [];
    if (actuales.includes(n)) { alert(`El pedido ${n} ya está agregado a este lote.`); return; }
    setPedidoAdicionalTxt((p) => ({ ...p, [l.id]: "" }));
    await cambiarPedidosAdicionales(l, [...actuales, n]);
  }
  async function quitarPedidoAdicional(l, n) {
    const actuales = Array.isArray(l.pedidosAdicionales) ? l.pedidosAdicionales.map(String) : [];
    await cambiarPedidosAdicionales(l, actuales.filter((x) => x !== n));
  }

  // (2026-10-27, a pedido de Fredy) Sacar de un lote un documento de traslado que es de OTRO lote (ej. lote 7356 traía el
  // traslado 4267, de 285 u., que es del lote hermano). Se guarda en documentosExcluidos (la sincronización lo respeta) y
  // se recalcula de una vez el desglose, Cant. Despachada y Precio Venta U. con los documentos que quedan.
  const [quitandoDocumento, setQuitandoDocumento] = useState(null);
  function recalcularDesgloseLote(l, restantes) {
    const unidadesPorCliente = new Map();
    restantes.forEach((x) => { const c = x.cliente || "(sin cliente)"; unidadesPorCliente.set(c, (unidadesPorCliente.get(c) || 0) + (Number(x.unidades) || 0)); });
    const totU = restantes.reduce((s, x) => s + (Number(x.unidades) || 0), 0);
    const totM = restantes.reduce((s, x) => s + (Number(x.monto) || 0), 0);
    const principalU = restantes.filter((x) => !x.adicional).reduce((s, x) => s + (Number(x.unidades) || 0), 0);
    // Unidades del pedido adicional: se recalculan desde las filas que quedan para que quitar un documento NO las pierda.
    const adicionalU = restantes.filter((x) => x.adicional).reduce((s, x) => s + (Number(x.unidades) || 0), 0);
    const datos = {
      facturasDetalle: restantes,
      clienteDetalle: unidadesPorCliente.size > 1 ? [...unidadesPorCliente].map(([c, u]) => `${c} (${u})`).join(" / ") : "",
    };
    if (!l.precioVentaUnitarioManual && totU) datos.precioVentaUnitario = Math.round((totM / totU) * 100) / 100;
    if (!l.cantDespachadaManual) datos.cantDespachada = principalU;
    if (adicionalU > 0) datos.cantDespachadaAdicional = adicionalU;
    return datos;
  }
  async function quitarDocumentoDeLote(l, x) {
    const clave = `${String(x.tipo || "").toUpperCase()}|${String(x.nfact ?? "").trim()}`;
    if (!window.confirm(`¿Quitar ${x.tipo} ${x.nfact} (${Number(x.unidades).toLocaleString("es-CO")} u.) de este lote? Queda guardado y la revisión automática no lo vuelve a poner. Podrás restaurarlo.`)) return;
    setQuitandoDocumento(l.id);
    try {
      const excluidos = Array.isArray(l.documentosExcluidos) ? l.documentosExcluidos.map(String) : [];
      const restantes = (l.facturasDetalle || []).filter((f) => `${String(f.tipo || "").toUpperCase()}|${String(f.nfact ?? "").trim()}` !== clave || f.adicional);
      await fsSave("dado_por_cumplido_lotes", l.id, {
        documentosExcluidos: [...new Set([...excluidos, clave])],
        avisoDocumentosTraslado: "",
        ...recalcularDesgloseLote(l, restantes),
      });
    } catch (err) {
      alert("No se pudo quitar el documento: " + (err?.message || err));
    } finally {
      setQuitandoDocumento(null);
    }
  }
  async function restaurarDocumentoDeLote(l, clave) {
    setQuitandoDocumento(l.id);
    try {
      const excluidos = (Array.isArray(l.documentosExcluidos) ? l.documentosExcluidos.map(String) : []).filter((c) => c !== clave);
      await fsSave("dado_por_cumplido_lotes", l.id, { documentosExcluidos: excluidos });
      if (puedeUsarSincronizar) await sincronizarAhora();
      else alert("Restaurado. El documento volverá en la próxima revisión automática (cada 2 horas).");
    } catch (err) {
      alert("No se pudo restaurar el documento: " + (err?.message || err));
    } finally {
      setQuitandoDocumento(null);
    }
  }

  // Corrección manual de Cant. Cortada -- para lotes que Busint ya sacó de su
  // panel de flujo operacional (facturados hace tiempo) y donde por eso no
  // llega solo. Una vez se marca como manual, la sincronización automática
  // (cada 2 horas) ya no lo vuelve a pisar -- ver sincronizarDadoPorCumplidoPendientes.
  async function guardarCantCortadaManual(id, valor) {
    await fsSave("dado_por_cumplido_lotes", id, { cantCortada: parseFloat(valor) || 0, cantCortadaManual: true });
  }

  // Corrección manual de Cant. Despachada -- para cuando Busint todavía no
  // trae el número correcto de este lote (p.ej. juntó dos lotes en una sola
  // factura) y Bodega tampoco lo ha registrado aún en Despachos Generales.
  // En cuanto Bodega SÍ lo registre ahí, ese valor manda sobre este -- ver
  // despachadaEfectiva más arriba.
  async function guardarCantDespachadaManual(id, valor) {
    await fsSave("dado_por_cumplido_lotes", id, { cantDespachada: parseFloat(valor) || 0, cantDespachadaManual: true });
  }

  // Corrección manual de Costo Definitivo -- para el ~20% de lotes donde
  // Busint trae un número distinto al de la fórmula (VR.Real ÷ Cant.Cortada)
  // por algo propio de ese lote. Igual que cantCortadaManual, una vez
  // marcado como manual, aprobarDadoPorCumplido ya no lo recalcula.
  async function guardarCostoDefinitivoManual(id, valor) {
    await fsSave("dado_por_cumplido_lotes", id, { costoDefinitivo: parseFloat(valor) || 0, costoDefinitivoManual: true });
  }

  // Marcar "Con factura" a mano -- para cuando la persona que digita la
  // factura en Busint olvido escribir "LOTE <numero>" en el comentario y
  // por eso la sincronizacion automatica (loteDesdeComentarios, en
  // functions/index.js) nunca lo puede emparejar solo. Una vez marcado,
  // queda igual que un match real: se habilita Costo Real Total/Categoria
  // BASE y el boton Aprobar.
  async function guardarFacturaManual(id) {
    await fsSave("dado_por_cumplido_lotes", id, {
      tieneFactura: true,
      tieneFacturaManual: true,
      observacionesFactura: "Marcado a mano como facturado -- la factura de Busint no traia el numero de lote en el comentario.",
    });
  }

  // Corrección manual de Precio Venta Unitario -- necesario sobre todo para
  // los lotes marcados "con factura a mano" (ver guardarFacturaManual), que
  // nunca hicieron match automático y por eso llegan con precio en $0 (lo
  // que deja Venta T. y Ganancia mal calculados). Si más adelante sí llega
  // un match real de Busint, ese valor real pisa a este igual que siempre.
  async function guardarPrecioVentaManual(id, valor) {
    await fsSave("dado_por_cumplido_lotes", id, { precioVentaUnitario: parseFloat(valor) || 0, precioVentaUnitarioManual: true });
  }

  // (2026-10-27, a pedido de Fredy) "Descargar Excel": es EL MISMO archivo que se guarda en Dropbox (lo arma la función
  // exportarDadoPorCumplidoDescargar en la nube, con lo que está guardado en la base). Los lotes aún no aprobados salen
  // con los cálculos en blanco; se congelan al aprobar.
  const [descargandoExcel, setDescargandoExcel] = useState(false);
  async function exportarDadoPorCumplidoExcel() {
    setDescargandoExcel(true);
    try {
      const r = await httpsCallable(functionsClient, "exportarDadoPorCumplidoDescargar", { timeout: 120000 })();
      const bin = atob(r.data.archivoBase64 || "");
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `DADO POR CUMPLIDO ${today()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) {
      window.alert("No se pudo descargar el Excel: " + (e?.message || e));
    } finally {
      setDescargandoExcel(false);
    }
  }

  // Respaldo en Excel de lotes del historial -- se descarga automático justo
  // antes de mandarlos a la Papelera (eliminarLoteHistorico/
  // vaciarHistoricoCompleto más abajo), con toda la información del lote
  // (incluyendo factura, envío y bodega) para que quede una copia aparte
  // además de la que ya se puede restaurar desde la Papelera.
  async function descargarExcelLotes(lotesArr, nombreArchivo) {
    const XLSX = await import("xlsx");
    const filas = lotesArr.map((l) => ({
      "FECHA": l.fecha || "",
      "NRO LOTE": l.numLote,
      "REFERENCIA": l.referencia || "",
      "CLIENTE": l.cliente || "",
      "CANT. CORTADA": l.cantCortada ?? "",
      "CANT. DESPACHADA": l.cantDespachada ?? "",
      "VR. TEORICO": l.vrTeorico ?? "",
      "VR. REAL": l.costoRealTotal ?? "",
      "COSTO DEFINITIVO": l.costoDefinitivo ?? "",
      "COSTO T": l.costoT ?? "",
      "PRECIO VENTA U.": l.precioVentaUnitario ?? "",
      "VENTA T.": l.ventaT ?? "",
      "GANANCIA": l.ganancia ?? "",
      "% GANANCIA/LOTE": l.gananciaPctLote ?? "",
      "COSTO T. REF.": l.costoTRef ?? "",
      "% GANANCIA/REF.": l.gananciaPctRef ?? "",
      "BASE": l.baseValorUsado ?? "",
      "TRANSPORTE": l.transporte ?? "",
      "TOTAL": l.total ?? "",
      "OBSERVACIONES": l.observaciones || "",
      "OBSERVACIONES FACTURA": l.observacionesFactura || "",
      "ESTADO ENVÍO": l.estadoEnvio === "recibido" ? "Recibido" : l.estadoEnvio === "enviado" ? "Enviado" : "",
      "TRANSPORTADOR": l.transportador || "",
      "GUÍA": l.numeroGuia || "",
      "FECHA ENVÍO": l.fechaEnvio || "",
      "FECHA RECIBIDO": l.fechaRecibido || "",
      "DESPACHO": l.despachoCodigo || "",
      "CANT. DESPACHADA BODEGA": l.cantidadDespachadaBodega ?? "",
      "SACRIFICIOS": l.sacrificios ?? "",
      "SEGUNDAS": l.segundas ?? "",
      "COBRO PLANTA": l.cobroPlanta ?? "",
      "COBROS": (l.cobrosBodega || []).map((c) => `${c.trabajadorNombre} (${c.tipo}): ${c.valor}`).join(" / "),
      "OBSERVACIONES ENVÍO": l.observacionesEnvio || "",
    }));
    const ws2 = XLSX.utils.json_to_sheet(filas);
    const wb2 = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb2, ws2, "Respaldo");
    XLSX.writeFile(wb2, nombreArchivo);
  }

  // Borrado suave (Papelera): "eliminar" desde Históricos nunca borra el
  // lote de Firestore, solo lo marca con eliminado:true -- así queda
  // recuperable desde Administración → Papelera, y un error de más siempre
  // se puede deshacer desde ahí.
  async function eliminarLoteHistorico(l) {
    if (!window.confirm(`¿Eliminar el lote ${l.numLote} del historial? Se descarga un respaldo en Excel y queda en la Papelera (Administración) por si hay que restaurarlo. ¿Continuar?`)) return;
    await descargarExcelLotes([l], `Respaldo Lote ${l.numLote} ${today()}.xlsx`);
    await fsSave("dado_por_cumplido_lotes", l.id, {
      eliminado: true,
      eliminadoEn: new Date().toISOString(),
      eliminadoPor: currentUser?.name || "",
    });
  }

  // Vacía Históricos completo de una sola vez -- mismo mecanismo (respaldo +
  // Papelera), aplicado a todos los lotes aprobados visibles en ese momento.
  async function vaciarHistoricoCompleto() {
    if (!aprobados.length) return;
    if (!window.confirm(`Esto va a mover ${aprobados.length} lote(s) del historial completo a la Papelera (Administración) y descargar antes un respaldo en Excel con todos ellos. Quedan recuperables desde ahí. ¿Continuar?`)) return;
    setVaciandoHistorico(true);
    try {
      await descargarExcelLotes(aprobados, `Respaldo Historico Dado por Cumplido ${today()}.xlsx`);
      const eliminadoEn = new Date().toISOString();
      const eliminadoPor = currentUser?.name || "";
      for (let i = 0; i < aprobados.length; i += 450) {
        const grupo = aprobados.slice(i, i + 450);
        const batch = writeBatch(db);
        grupo.forEach((l) => {
          batch.set(doc(db, "dado_por_cumplido_lotes", l.id), { eliminado: true, eliminadoEn, eliminadoPor }, { merge: true });
        });
        await batch.commit();
      }
      alert(`Listo -- ${aprobados.length} lote(s) movido(s) a la Papelera.`);
    } catch (err) {
      alert("No se pudo vaciar el historial: " + (err?.message || err));
    }
    setVaciandoHistorico(false);
  }

  // (2026-10-16, a pedido de Fredy) Al aprobar el lote queda guardada la cotización DEFINITIVA de su
  // referencia en Dropbox: carpeta COTIZACIONES APROBADAS, un libro {REF}.xlsx con una hoja por cada versión
  // aprobada y la última marcada como DEFINITIVA (con el # de lote y la fecha). La cotización se busca por la
  // referencia del lote (la de la cotización o la del prototipo/referencia vinculado). Devuelve { ok, mensaje }.
  async function guardarCotizacionDefinitiva(lote, fechaIso) {
    const refN = normalizarRefComparacion(lote.referencia);
    if (!refN) return { ok: false, mensaje: "el lote no tiene referencia" };
    const snap = await getDocs(collection(db, "cotizaciones"));
    const ultimaDecision = (c) => (c.versiones || []).filter((v) => v.estado === "aprobada").map((v) => String(v.decision?.fecha || v.fecha || "")).sort().pop() || "";
    const candidatas = snap.docs
      .map((d) => ({ ...d.data(), id: d.id }))
      .filter((c) => !c.eliminado && (c.versiones || []).some((v) => v.estado === "aprobada") &&
        [c.referencia, c.vinculo?.reference].map(normalizarRefComparacion).filter(Boolean).includes(refN))
      .sort((a, b) => ultimaDecision(b).localeCompare(ultimaDecision(a)));
    const cot = candidatas[0];
    if (!cot) return { ok: false, mensaje: `no encontré una cotización aprobada para la referencia ${lote.referencia}` };
    const aprobadas = (cot.versiones || []).filter((v) => v.estado === "aprobada");
    // (2026-11-14, a pedido de Fredy) La definitiva es la versión que tiene el PRECIO VENDIDO (no «la última aprobada»): una versión
    // posterior con otro precio no la reemplaza si ese cambio no se autorizó con código.
    const ver = versionVendidaDe(cot) || aprobadas.reduce((a, b) => (b.numero > a.numero ? b : a));
    const m = await import("./cotizador-excel");
    const fecha = fechaIso || new Date().toISOString();
    // (2026-11-02, a pedido de Fredy) El libro de COTIZACIONES APROBADAS acumula una definitiva POR LOTE: hoja
    // "V3 DEFINITIVA lote 7431", luego "V4 DEFINITIVA lote 7880"..., cada una con la versión y los costos reales
    // tal como estaban ese día, y el Resumen sigue creciendo. Se guarda la lista en la cotización (`definitivas`)
    // y el libro se arma completo desde ella, sin leer lo que ya hay en Dropbox.
    const limpio = (o) => JSON.parse(JSON.stringify(o || null));
    const foto = (v) => limpio({ numero: v.numero, estado: v.estado || "aprobada", fecha: v.fecha || "", nota: v.nota || "", precio: v.precio || 0, v: v.v || {}, real: v.real || null, decision: v.decision || null });
    const claveLote = String(lote.numLote || lote.id || "");
    let previas = Array.isArray(cot.definitivas) ? [...cot.definitivas] : [];
    // Lotes aprobados antes de este cambio: la última definitiva marcada se reconstruye con la versión guardada.
    const marcaPrev = cot.definitiva;
    if (marcaPrev && marcaPrev.lote && !previas.some((e) => String(e.lote) === String(marcaPrev.lote))) {
      const verPrev = (cot.versiones || []).find((v) => Number(v.numero) === Number(marcaPrev.version));
      if (verPrev) previas.push({ lote: String(marcaPrev.lote), version: verPrev.numero, fecha: marcaPrev.fecha || "", por: marcaPrev.por || "", reconstruida: true, ver: foto(verPrev) });
    }
    previas = previas.filter((e) => String(e.lote) !== claveLote);
    const entradaNueva = { lote: claveLote, version: ver.numero, fecha, por: currentUser?.name || "", ver: foto(ver) };
    const historial = [...previas, entradaNueva];
    const archivoBase64 = await m.excelLibroBase64(cot, null, { numero: ver.numero, lote: lote.numLote, fecha, historial });
    const refCot = String(cot.referencia || "").trim();
    const nombre = m.nombreLibroDropbox(cot, refCot && refCot !== "-" ? refCot : lote.referencia);
    const r = await httpsCallable(functionsClient, "subirCotizacionADropbox")({ destino: "definitiva", carpeta: nombre, archivoBase64 });
    const ruta = r.data?.ruta || "";
    const marca = { ruta, fecha: new Date().toISOString(), version: ver.numero, lote: lote.numLote || "", por: currentUser?.name || "" };
    await fsSave("cotizaciones", cot.id, { definitiva: marca, definitivas: historial });
    await fsSave("dado_por_cumplido_lotes", lote.id, { cotizacionDropbox: { ruta, version: ver.numero, fecha: marca.fecha } });
    return { ok: true, mensaje: `V${ver.numero} de la cotización de ${nombre} guardada como definitiva del lote ${lote.numLote || ""} en Dropbox (${ruta}); el libro ya tiene ${historial.length} definitiva(s)` };
  }
  async function reintentarCotizacionDefinitiva(lote) {
    setGuardandoDefId(lote.id);
    try {
      const fa = lote.fechaAprobacion;
      const fechaIso = fa && typeof fa.toDate === "function" ? fa.toDate().toISOString() : undefined;
      const r = await guardarCotizacionDefinitiva(lote, fechaIso);
      alert(r.ok ? `Listo: ${r.mensaje}` : `No se guardó la cotización definitiva: ${r.mensaje}.`);
    } catch (err) {
      alert("No se pudo guardar la cotización definitiva en Dropbox: " + (err?.message || err));
    } finally {
      setGuardandoDefId(null);
    }
  }

  async function aprobar(id) {
    setAprobandoId(id);
    let aprobado = false;
    try {
      const llamar = httpsCallable(functionsClient, "aprobarDadoPorCumplido");
      await llamar({ id });
      aprobado = true;
    } catch (err) {
      alert("No se pudo aprobar: " + (err?.message || err));
    } finally {
      setAprobandoId(null);
    }
    if (!aprobado) return;
    // Con el lote ya aprobado, la cotización definitiva de su referencia se guarda en Dropbox.
    // Si algo falla, el lote queda aprobado igual y se puede reintentar desde el Histórico.
    const lote = lotes.find((l) => l.id === id);
    if (!lote) return;
    setGuardandoDefId(id);
    try {
      const r = await guardarCotizacionDefinitiva(lote);
      alert(r.ok ? `Lote aprobado. ${r.mensaje}.` : `Lote aprobado. No se guardó la cotización definitiva en Dropbox: ${r.mensaje}.`);
    } catch (err) {
      alert("Lote aprobado, pero no se pudo guardar la cotización definitiva en Dropbox: " + (err?.message || err) + "\nPuedes reintentarlo desde el Histórico con el botón «☁ Cotización».");
    } finally {
      setGuardandoDefId(null);
    }
  }

  async function guardarConfig(campo, valor) {
    await setDoc(doc(db, "config", "dado_por_cumplido"), { [campo]: valor }, { merge: true });
  }
  async function guardarBase(id, campo, valor) {
    await fsSave("dado_por_cumplido_bases", id, { [campo]: valor });
  }
  async function agregarBase() {
    const nombre = prompt("Nombre de la nueva categoría BASE:");
    if (!nombre || !nombre.trim()) return;
    const id = nombre.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || uid();
    await fsSave("dado_por_cumplido_bases", id, { nombre: nombre.trim(), valor: 0 });
  }
  async function eliminarBase(id) {
    if (!window.confirm("¿Eliminar esta categoría BASE?")) return;
    await fsDelete("dado_por_cumplido_bases", id);
  }

  // (2026-09-24, a pedido de Fredy) Si Busint ya reporto que el lote regreso a
  // una etapa anterior a BPT (Bodega de Producto Terminado), no debe seguir
  // apareciendo aqui como pendiente -- salvo que ya tenga factura real o
  // traslado confirmado, esos siempre quedan con enBpt=true. Los lotes viejos
  // sin este campo (de antes de este cambio) se siguen mostrando igual.
  const pendientes = lotes.filter((l) => l.estado !== "aprobado" && l.enBpt !== false).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  const aprobados = lotes.filter((l) => l.estado === "aprobado" && !l.eliminado).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  const filtroDadoPorCumplido = busquedaDadoPorCumplido.trim().toLowerCase();
  // (2026-10-03, a pedido de Fredy) La referencia tambien se compara sin
  // guiones, para que "978002" y "97-8002" encuentren lo mismo.
  const filtroDadoPorCumplidoRefNorm = normalizarRefComparacion(busquedaDadoPorCumplido);
  const coincideBusquedaDadoPorCumplido = (l) =>
    !filtroDadoPorCumplido ||
    String(l.numLote || "").toLowerCase().includes(filtroDadoPorCumplido) ||
    String(l.referencia || "").toLowerCase().includes(filtroDadoPorCumplido) ||
    String(l.cliente || "").toLowerCase().includes(filtroDadoPorCumplido) ||
    (filtroDadoPorCumplidoRefNorm && normalizarRefComparacion(l.referencia).includes(filtroDadoPorCumplidoRefNorm));
  const pendientesFiltrados = pendientes.filter(coincideBusquedaDadoPorCumplido);
  const aprobadosFiltrados = aprobados.filter(coincideBusquedaDadoPorCumplido);
  const pendientesConFactura = pendientesFiltrados.filter((l) => l.tieneFactura !== false);
  const pendientesSinFactura = pendientesFiltrados.filter((l) => l.tieneFactura === false);
  const pendientesOrdenados = [...pendientesConFactura, ...pendientesSinFactura];

  if (loading) {
    return <div style={{ padding: 30, textAlign: "center", color: C.slate }}>Cargando...</div>;
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 4 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, color: C.ink, marginBottom: 4 }}>✅ Dado por Cumplido</div>
          <div style={{ fontSize: 13, color: C.slate, maxWidth: 640 }}>
            Cada vez que se factura un lote en Busint, aparece aquí solo (revisa las facturas cada 2 horas). Escribe el Costo Real Total (el mismo número que ya buscas en Busint) y elige la categoría BASE — el resto se calcula solo.
          </div>
        </div>
        {(puedeConfigurarBases || isAdmin || puedeUsarSincronizar) && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {puedeConfigurarBases && (
              <Btn variant="ghost" small onClick={() => setMostrarConfig((v) => !v)}>⚙️ Configuración</Btn>
            )}
            {puedeUsarSincronizar && (
              <Btn variant="secondary" small onClick={sincronizarAhora} disabled={sincronizando}>
                {sincronizando ? "Buscando..." : "🔄 Buscar lotes nuevos"}
              </Btn>
            )}
            {puedeUsarSincronizar && (
              <Btn variant="secondary" small onClick={() => setLoteManual({ numLote: "", referencia: "", cliente: "", cantCortada: "", cantBpt: "", motivo: "", nota: "" })}>
                ➕ Agregar lote a mano
              </Btn>
            )}
            {isAdmin && (
              <Btn variant="ghost" small onClick={exportarDadoPorCumplidoExcel} disabled={descargandoExcel}>{descargandoExcel ? "Preparando Excel…" : "📥 Descargar Excel"}</Btn>
            )}
          </div>
        )}
      </div>

      {mostrarConfig && puedeConfigurarBases && (
        <div style={{ margin: "16px 0", padding: 16, border: `1px solid ${C.border}`, borderRadius: 12, background: C.canvas }}>
          <div style={{ fontWeight: 700, fontSize: 13, color: C.ink, marginBottom: 10 }}>Porcentajes de la fórmula</div>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 18 }}>
            <Field label="% sobre el Costo Definitivo">
              <FInput type="number" value={config.porcentajeSobreCosto ?? ""} onChange={(v) => guardarConfig("porcentajeSobreCosto", parseFloat(v) || 0)} />
            </Field>
            <Field label="% sobre el Precio de Venta">
              <FInput type="number" value={config.porcentajeSobreVenta ?? ""} onChange={(v) => guardarConfig("porcentajeSobreVenta", parseFloat(v) || 0)} />
            </Field>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 13, color: C.ink }}>Categorías BASE</div>
            <Btn variant="ghost" small onClick={agregarBase}>+ Agregar categoría</Btn>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {bases.map((b) => (
              <div key={b.id} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <div style={{ flex: 1 }}>
                  <FInput value={b.nombre || ""} onChange={(v) => guardarBase(b.id, "nombre", v)} />
                </div>
                <div style={{ width: 140 }}>
                  <FInput type="number" value={b.valor ?? ""} onChange={(v) => guardarBase(b.id, "valor", parseFloat(v) || 0)} />
                </div>
                <Btn variant="ghost" small onClick={() => eliminarBase(b.id)}>🗑</Btn>
              </div>
            ))}
            {!bases.length && <div style={{ fontSize: 12, color: C.slate }}>Sin categorías todavía.</div>}
          </div>
        </div>
      )}

      <div style={{ height: 1, background: C.border, margin: "18px 0" }} />

      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <Btn variant={vistaDadoPorCumplido === "pendientes" ? "primary" : "secondary"} small onClick={() => setVistaDadoPorCumplido("pendientes")}>
          Pendientes ({pendientes.length})
        </Btn>
        <Btn variant={vistaDadoPorCumplido === "historicos" ? "primary" : "secondary"} small onClick={() => setVistaDadoPorCumplido("historicos")}>
          Históricos ({aprobados.length})
        </Btn>
        <Btn variant={vistaDadoPorCumplido === "tablero" ? "primary" : "secondary"} small onClick={() => setVistaDadoPorCumplido("tablero")}>
          📊 Tablero
        </Btn>
      </div>

      {vistaDadoPorCumplido !== "tablero" && (
      <div style={{ maxWidth: 360, marginBottom: 20 }}>
        <FInput value={busquedaDadoPorCumplido} onChange={setBusquedaDadoPorCumplido} placeholder="🔎 Buscar por lote, referencia o cliente..." />
      </div>
      )}

      {vistaDadoPorCumplido === "pendientes" ? (
        <>
          <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
            <Btn variant={subVistaPendientes === "conFactura" ? "primary" : "secondary"} small onClick={() => setSubVistaPendientes("conFactura")}>
              🧾 Con factura ({pendientesConFactura.length})
            </Btn>
            <Btn variant={subVistaPendientes === "sinFactura" ? "primary" : "secondary"} small onClick={() => setSubVistaPendientes("sinFactura")}>
              ⏳ Sin factura ({pendientesSinFactura.length})
            </Btn>
          </div>
          {!(subVistaPendientes === "conFactura" ? pendientesConFactura : pendientesSinFactura).length ? (
            <div style={{ padding: 30, textAlign: "center", color: C.slate, fontSize: 13 }}>
              {filtroDadoPorCumplido
                ? "Ningún pendiente coincide con la búsqueda."
                : subVistaPendientes === "conFactura"
                ? "No hay lotes con factura por revisar."
                : "No hay lotes sin factura por ahora."}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {(subVistaPendientes === "conFactura" ? pendientesConFactura : pendientesSinFactura).map((l) => {
                const baseElegida = bases.find((b) => b.id === l.categoriaBaseId);
                const tieneDespachadaBodega = l.cantidadDespachadaBodega !== undefined;
                const despachadaMostrada = despachadaEfectiva(l);
                const despachadaSospechosa = !tieneDespachadaBodega && Number(l.cantCortada) > 0 && despachadaMostrada > Number(l.cantCortada);
                const preview = calcularDadoPorCumplidoPreview({
                  costoRealTotal: l.costoRealTotal,
                  cantCortada: l.cantCortada,
                  cantDespachada: despachadaMostrada,
                  precioVentaUnitario: l.precioVentaUnitario,
                  baseValor: baseElegida?.valor,
                  porcentajeSobreCosto: config.porcentajeSobreCosto,
                  porcentajeSobreVenta: config.porcentajeSobreVenta,
                  costoDefinitivoManual: l.costoDefinitivoManual ? l.costoDefinitivo : null,
                });
                const sinFactura = l.tieneFactura === false;
                const discrepanciasLote = discrepanciasDeLote(l);
                const tienePendienteAuditoria = discrepanciasLote.length > 0;
                const revisionLote = revisionesLote[l.id];
                const listoParaAprobar = Number(l.costoRealTotal) > 0 && !!l.categoriaBaseId && !sinFactura && !tienePendienteAuditoria;
                // (2026-09-19, a pedido de Fredy) "Con factura" en este
                // sistema junta 2 casos que en Busint son MUY distintos:
                // una factura real (FAC), o un Traslado en Consignación/
                // Externo (TCO/TEX) que todavía no tiene factura real --
                // ver comentario junto a confirmAprobarTraslado más arriba.
                // Antes esto no se distinguía en pantalla y parecía que el
                // lote ya estaba facturado en Busint cuando en realidad no.
                const esTraslado = String(l.observacionesFactura || "").startsWith("Traslado");
                return (
                  <div key={l.id} style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, background: C.white }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 15, color: C.ink }}>Lote {l.numLote} — {l.referencia || "(sin referencia)"}</div>
                        <div style={{ fontSize: 12, color: C.slate }}>{l.clienteDetalle || l.cliente || "(sin cliente)"} · {l.fecha || "(sin fecha)"}</div>
                        {l.observacionesFactura && (
                          <div style={{ fontSize: 11, fontWeight: 700, marginTop: 4, color: esTraslado ? C.amber : C.green }}>
                            {esTraslado ? "🔄 " : "🧾 "}{l.observacionesFactura}
                          </div>
                        )}
                        {Array.isArray(l.facturasDetalle) && l.facturasDetalle.length > 1 && (() => {
                          const totU = l.facturasDetalle.reduce((s, x) => s + (Number(x.unidades) || 0), 0);
                          const totM = l.facturasDetalle.reduce((s, x) => s + (Number(x.monto) || 0), 0);
                          const celdaF = { padding: "3px 10px", borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap", textAlign: "right" };
                          return (
                            <details style={{ marginTop: 6, fontSize: 12 }}>
                              <summary style={{ cursor: "pointer", fontWeight: 700, color: C.ink }}>🧾 {l.facturasDetalle.length} documentos{l.clienteDetalle ? " · varios clientes" : ""} — ver desglose</summary>
                              <div style={{ overflowX: "auto", marginTop: 6 }}>
                                <table style={{ borderCollapse: "collapse", fontSize: 12 }}>
                                  <thead>
                                    <tr>{["Documento", "Pedido", "Fecha", "Cliente", "Unidades", "Precio U.", "Valor", ""].map((h, i) => <th key={h + i} style={{ ...celdaF, textAlign: i < 4 ? "left" : "right", color: C.slate, fontWeight: 700 }}>{h}</th>)}</tr>
                                  </thead>
                                  <tbody>
                                    {l.facturasDetalle.map((x, i) => (
                                      <tr key={`${x.nfact}-${i}`}>
                                        <td style={{ ...celdaF, textAlign: "left", fontWeight: 700 }}>{({ FAC: "Factura", TCO: "Traslado consignación", TEX: "Traslado externo", DTC: "Devolución traslado", DTE: "Devolución traslado" })[x.tipo] || "Factura"} {x.nfact}</td>
                                        <td style={{ ...celdaF, textAlign: "left" }}>{x.pedido || "—"}{x.adicional ? " (adicional)" : ""}</td>
                                        <td style={{ ...celdaF, textAlign: "left" }}>{x.fecha || "—"}</td>
                                        <td style={{ ...celdaF, textAlign: "left" }}>{x.cliente || "(sin cliente)"}</td>
                                        <td style={celdaF}>{Number(x.unidades).toLocaleString("es-CO")}</td>
                                        <td style={celdaF}>{fmtPesos(x.precio)}</td>
                                        <td style={celdaF}>{fmtPesos(x.monto)}</td>
                                        <td style={celdaF}>
                                          {["TCO", "TEX"].includes(String(x.tipo || "").toUpperCase()) && !x.adicional && x.nfact && l.estado !== "aprobado" && l.facturasDetalle.length > 1 && (
                                            <button type="button" title="Este documento no es de este lote: quitarlo" disabled={quitandoDocumento === l.id} onClick={() => quitarDocumentoDeLote(l, x)} style={{ border: "none", background: "transparent", cursor: "pointer", color: C.red, fontWeight: 800, padding: 0 }}>✕</button>
                                          )}
                                        </td>
                                      </tr>
                                    ))}
                                    <tr>
                                      <td style={{ ...celdaF, textAlign: "left", fontWeight: 800 }} colSpan={4}>Total (precio promedio {fmtPesos(totU ? totM / totU : 0)})</td>
                                      <td style={{ ...celdaF, fontWeight: 800 }}>{totU.toLocaleString("es-CO")}</td>
                                      <td style={celdaF}></td>
                                      <td style={{ ...celdaF, fontWeight: 800 }}>{fmtPesos(totM)}</td>
                                      <td style={celdaF}></td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                            </details>
                          );
                        })()}
                        {!sinFactura && (
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 6, fontSize: 11 }}>
                            <span title="Si parte de este lote se facturó o trasladó a OTRO cliente en un pedido aparte (misma referencia), escribe aquí ese número de pedido: sus unidades y su valor se suman al lote." style={{ fontWeight: 700, color: C.slate }}>➕ Pedido adicional (otro cliente):</span>
                            {(Array.isArray(l.pedidosAdicionales) ? l.pedidosAdicionales : []).map((n) => (
                              <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 999, background: C.canvas, border: `1px solid ${C.border}`, fontWeight: 700, color: C.ink }}>
                                {n}
                                <button type="button" title="Quitar este pedido adicional" disabled={guardandoAdicional === l.id} onClick={() => quitarPedidoAdicional(l, String(n))} style={{ border: "none", background: "transparent", cursor: "pointer", color: C.red, fontWeight: 800, padding: 0 }}>✕</button>
                              </span>
                            ))}
                            <input
                              type="text"
                              inputMode="numeric"
                              placeholder="Ej: 1840"
                              value={pedidoAdicionalTxt[l.id] || ""}
                              onChange={(e) => setPedidoAdicionalTxt((p) => ({ ...p, [l.id]: e.target.value }))}
                              onKeyDown={(e) => { if (e.key === "Enter") agregarPedidoAdicional(l); }}
                              style={{ width: 90, padding: "2px 6px", border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, fontFamily: "inherit" }}
                            />
                            <Btn small variant="ghost" onClick={() => agregarPedidoAdicional(l)} disabled={guardandoAdicional === l.id || !String(pedidoAdicionalTxt[l.id] || "").trim()}>{guardandoAdicional === l.id ? "Guardando..." : "Agregar"}</Btn>
                          </div>
                        )}
                        {l.avisoPedidoAdicional && (
                          <div style={{ fontSize: 11, fontWeight: 700, marginTop: 4, color: C.amber }}>⚠ {l.avisoPedidoAdicional}</div>
                        )}
                        {l.avisoDocumentosTraslado && (
                          <div style={{ fontSize: 11, fontWeight: 700, marginTop: 4, color: C.amber }}>⚠ {l.avisoDocumentosTraslado}</div>
                        )}
                        {Array.isArray(l.documentosExcluidos) && l.documentosExcluidos.length > 0 && (
                          <div style={{ fontSize: 11, marginTop: 4, color: C.slate }}>
                            Documentos quitados de este lote:{" "}
                            {l.documentosExcluidos.map((c) => (
                              <span key={c} style={{ marginRight: 8, fontWeight: 700 }}>
                                {String(c).replace("|", " ")}{" "}
                                <button type="button" title="Volver a incluirlo en este lote" disabled={quitandoDocumento === l.id} onClick={() => restaurarDocumentoDeLote(l, c)} style={{ border: "none", background: "transparent", cursor: "pointer", color: C.violet, fontWeight: 700, padding: 0 }}>↩ restaurar</button>
                              </span>
                            ))}
                          </div>
                        )}
                        {sinFactura && (
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                            <span style={{ fontSize: 11, fontWeight: 700, color: C.red }}>🚫 Sin factura de Busint (no se encontró el número de lote en ningún comentario)</span>
                            <Btn small variant="secondary" onClick={() => setConfirmFacturaManual(l)}>📝 Marcar con factura a mano</Btn>
                          </div>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: 18, fontSize: 12, color: C.slate, flexWrap: "wrap" }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          Cant. Cortada:
                          <input
                            type="number"
                            value={l.cantCortada ?? ""}
                            onChange={(e) => guardarCantCortadaManual(l.id, e.target.value)}
                            title={l.cantCortadaManual ? "Corregido a mano -- ya no se sobreescribe con Busint." : "Si Busint ya no trae este dato (lote facturado hace tiempo), corrígelo aquí usando el reporte \"Seguimiento a Lotes\" de Busint (línea \"Cortado\", columna Entradas)."}
                            style={{ width: 72, padding: "2px 6px", border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, fontFamily: "inherit", fontWeight: 700, color: C.ink }}
                          />
                          {l.cantCortadaManual && <span title="Corregido a mano">✍️</span>}
                        </span>
                        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          Cant. Despachada:
                          {tieneDespachadaBodega ? (
                            <>
                              <strong style={{ color: C.ink }}>{fmtNum(despachadaMostrada)}</strong>
                              <span title="Viene de lo que Bodega ya registró en Despachos Generales (validado contra Sacrificios + Segundas)." style={{ fontSize: 10, color: C.green, fontWeight: 700 }}>📦 Desp. Generales</span>
                            </>
                          ) : (
                            <>
                              <input
                                type="number"
                                value={l.cantDespachada ?? ""}
                                onChange={(e) => guardarCantDespachadaManual(l.id, e.target.value)}
                                title={l.cantDespachadaManual ? "Corregido a mano -- ya no se sobreescribe con Busint." : "Estimado automático de Busint -- Bodega todavía no lo registra en Despachos Generales. Si Busint juntó varios lotes en una sola factura, corrígelo aquí."}
                                style={{ width: 72, padding: "2px 6px", border: `1px solid ${despachadaSospechosa ? C.red : C.border}`, borderRadius: 6, fontSize: 12, fontFamily: "inherit", fontWeight: 700, color: C.ink }}
                              />
                              {l.cantDespachadaManual && <span title="Corregido a mano">✍️</span>}
                            </>
                          )}
                          {Number(l.cantDespachadaAdicional) > 0 && (
                            <span title="Unidades de este lote que salieron a otro cliente en un pedido adicional (ver el desglose)." style={{ fontSize: 10, color: C.green, fontWeight: 700 }}>+ {fmtNum(l.cantDespachadaAdicional)} pedido adicional = {fmtNum(despachadaMostrada)}</span>
                          )}
                        </span>
                        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          Precio Venta U.:
                          <input
                            type="number"
                            value={l.precioVentaUnitario ?? ""}
                            onChange={(e) => guardarPrecioVentaManual(l.id, e.target.value)}
                            title={l.precioVentaUnitarioManual ? "Corregido a mano -- ya no se sobreescribe salvo que llegue una factura real de Busint." : "Viene de Busint (factura real o traslado). Si el lote se marcó \"con factura a mano\", complétalo aquí con el valor real de la factura."}
                            style={{ width: 90, padding: "2px 6px", border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, fontFamily: "inherit", fontWeight: 700, color: C.ink }}
                          />
                          {l.precioVentaUnitarioManual && <span title="Corregido a mano">✍️</span>}
                        </span>
                      </div>
                    </div>
                    {(() => {
                      // (2026-12-01, a pedido de Fredy) El precio de la cotización se guarda CON IVA y el de la factura de Busint viene SIN IVA:
                      // se compara contra el de la cotización sin IVA (con la tasa de IVA de su ficha; 0 % = cliente sin IVA).
                      const pvc = preciosVendidos[normalizarRefComparacion(l.referencia)];
                      const pb = Number(l.precioVentaUnitario) || 0;
                      const rev = pvc && pb > 0 ? revisarPrecioFacturado({ vendidoConIva: pvc.valor, iva: pvc.iva, facturado: pb }) : null;
                      if (!rev || rev.estado === "ok") return null;
                      const money = (n) => `$${redondeaPrecio(n).toLocaleString("es-CO")}`;
                      if (rev.estado === "con_iva_como_sin_iva") {
                        const aCorrecto = calcularDadoPorCumplidoPreview({
                          costoRealTotal: l.costoRealTotal, cantCortada: l.cantCortada, cantDespachada: despachadaMostrada, precioVentaUnitario: rev.esperadoSinIva,
                          baseValor: baseElegida?.valor, porcentajeSobreCosto: config.porcentajeSobreCosto, porcentajeSobreVenta: config.porcentajeSobreVenta,
                          costoDefinitivoManual: l.costoDefinitivoManual ? l.costoDefinitivo : null,
                        });
                        const sinIvaFacturado = (pb - rev.esperadoSinIva) * despachadaMostrada;
                        return (
                          <div style={{ fontSize: 11, color: C.red, fontWeight: 700, marginBottom: 10, lineHeight: 1.5 }}>
                            ⚠ Se facturó {money(pb)} sin IVA, que es el precio CON IVA de la cotización (V{pvc.version}). Debía ser {money(rev.esperadoSinIva)} + IVA ({Math.round(rev.iva * 100)} %): los {money(pb - rev.esperadoSinIva)} por prenda serían IVA sin facturar ({money(sinIvaFacturado)} en el lote). A {money(rev.esperadoSinIva)} la ganancia de este lote sería {money(aCorrecto.ganancia)} ({(aCorrecto.gananciaPctLote * 100).toFixed(2).replace(".", ",")} %). Si a este cliente no se le cobra IVA, ponle IVA 0 % en su ficha del Cotizador.
                          </div>
                        );
                      }
                      return (
                        <div style={{ fontSize: 11, color: C.amber, fontWeight: 700, marginBottom: 10 }}>
                          🔒 El precio vendido de la cotización (V{pvc.version}) es {money(rev.vendidoConIva)} con IVA ({money(rev.esperadoSinIva)} sin IVA) y aquí el Precio Venta U. es {money(pb)}. Revisa si se facturó mal o si hubo un acuerdo con el cliente sin código de autorización.
                        </div>
                      );
                    })()}
                    {(Number(l.faltante?.unidades) > 0 || puedeUsarSincronizar) && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10, fontSize: 12 }}>
                        {Number(l.faltante?.unidades) > 0 ? (
                          <span style={{ fontWeight: 700, color: C.red }}>
                            ⚠ Faltante: {fmtNum(l.faltante.unidades)} und · {l.faltante.motivo}{l.faltante.nota ? ` — ${l.faltante.nota}` : ""}
                          </span>
                        ) : null}
                        {puedeUsarSincronizar && (
                          <Btn small variant="ghost" onClick={() => setFaltanteModal({ lote: l, unidades: l.faltante?.unidades ?? "", motivo: l.faltante?.motivo || "", nota: l.faltante?.nota || "" })}>
                            {Number(l.faltante?.unidades) > 0 ? "✏️ Editar faltante" : "➕ Registrar faltante"}
                          </Btn>
                        )}
                      </div>
                    )}
                    {despachadaSospechosa && (
                      <div style={{ fontSize: 11, color: C.red, fontWeight: 700, marginBottom: 10 }}>
                        ⚠ Cant. Despachada ({fmtNum(despachadaMostrada)}) es mayor que Cant. Cortada ({fmtNum(l.cantCortada)}) — puede que Busint haya juntado varios lotes en una sola factura. Corrígela arriba, o espera a que Bodega la registre en Despachos Generales.
                      </div>
                    )}
                    {/* (2026-10-02, a pedido de Fredy) Valida contra la auditoría de Zona
                        Calor/Control de Calidad antes de dejar aprobar el lote -- si hay
                        algún pendiente, bloquea "Aprobar" (ver listoParaAprobar arriba) hasta
                        que se resuelva o se vuelva a revisar y ya no aparezca. */}
                    <div style={{ marginBottom: 10, padding: "10px 12px", borderRadius: 8, background: tienePendienteAuditoria ? C.redBg : C.greenBg, display: "flex", flexDirection: "column", gap: 6 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: tienePendienteAuditoria ? C.red : C.green }}>
                          {tienePendienteAuditoria
                            ? `🚫 Zona Calor/Control de Calidad tienen ${discrepanciasLote.length} pendiente(s) con este lote — no se puede aprobar hasta resolverlo.`
                            : "✅ Zona Calor y Control de Calidad sin pendientes con este lote."}
                        </span>
                        <Btn small variant="ghost" onClick={() => revisarLote(l)} disabled={revisandoLoteId === l.id}>
                          {revisandoLoteId === l.id ? "Revisando..." : "🔍 Revisar ahora"}
                        </Btn>
                      </div>
                      {revisionLote && (
                        <div style={{ fontSize: 10, color: C.slate }}>Última revisión en vivo: {new Date(revisionLote.revisadoEn).toLocaleString("es-CO")}</div>
                      )}
                      {tienePendienteAuditoria && (
                        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11, color: C.ink }}>
                          {discrepanciasLote.map((d, di) => (
                            <li key={di}>
                              <strong>{d.area}</strong> — {d.proceso}: {ETIQUETAS_DISCREPANCIA_DADO_POR_CUMPLIDO[d.tipo] || d.tipo}
                              {d.tipo !== "fecha_no_coincide" ? ` (Busint: ${fmtNum(d.entradaBusint)}, Nómina: ${fmtNum(d.registradoNomina)})` : ` (${d.ultimaEntrada})`}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "end", marginBottom: 12 }}>
                      <Field label="Costo Real Total (de Busint)">
                        <FInput type="number" value={l.costoRealTotal ?? ""} onChange={(v) => guardarCampo(l.id, "costoRealTotal", parseFloat(v) || null)} placeholder="Ej: 4841270" />
                      </Field>
                      <Field label="VR. Teórico">
                        <FInput type="number" value={l.vrTeorico ?? ""} onChange={(v) => guardarCampo(l.id, "vrTeorico", parseFloat(v) || null)} placeholder="Ej: 3057754" />
                      </Field>
                      <Field label="Transporte">
                        <FInput type="number" value={l.transporte ?? ""} onChange={(v) => guardarCampo(l.id, "transporte", parseFloat(v) || null)} placeholder="Ej: 220" />
                      </Field>
                      <Field label="Observaciones">
                        <FInput value={l.observaciones ?? ""} onChange={(v) => guardarCampo(l.id, "observaciones", v)} placeholder="Opcional" />
                      </Field>
                      <Field label="Categoría BASE">
                        <select
                          value={l.categoriaBaseId || ""}
                          onChange={(e) => guardarCampo(l.id, "categoriaBaseId", e.target.value)}
                          style={{ padding: "8px 12px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13, fontFamily: "inherit", minWidth: 200 }}
                        >
                          <option value="">Elegir...</option>
                          {bases.map((b) => (
                            <option key={b.id} value={b.id}>{b.nombre} ({fmtPesos(b.valor)})</option>
                          ))}
                        </select>
                      </Field>
                      <Btn onClick={() => (esTraslado ? setConfirmAprobarTraslado(l) : aprobar(l.id))} disabled={!listoParaAprobar || aprobandoId === l.id}>
                        {aprobandoId === l.id ? "Aprobando..." : "✅ Aprobar"}
                      </Btn>
                    </div>
                    {listoParaAprobar && (
                      <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "center", padding: 12, background: C.canvas, borderRadius: 8, fontSize: 12, color: C.slate }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          Costo Definitivo:
                          <input
                            type="number"
                            value={preview.costoDefinitivo ?? ""}
                            onChange={(e) => guardarCostoDefinitivoManual(l.id, e.target.value)}
                            title={l.costoDefinitivoManual ? "Corregido a mano -- ya no se recalcula solo." : "Se calcula solo (VR.Real ÷ Cant.Cortada). Si Busint trae un número distinto para este lote en particular, corrígelo aquí."}
                            style={{ width: 72, padding: "2px 6px", border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, fontFamily: "inherit", fontWeight: 700, color: C.ink, background: C.white }}
                          />
                          {l.costoDefinitivoManual && <span title="Corregido a mano">✍️</span>}
                        </span>
                        <span>Costo T.: <strong style={{ color: C.ink }}>{fmtPesos(preview.costoT)}</strong></span>
                        <span>Venta T.: <strong style={{ color: C.ink }}>{fmtPesos(preview.ventaT)}</strong></span>
                        <span>Ganancia: <strong style={{ color: preview.ganancia >= 0 ? C.green : C.red }}>{fmtPesos(preview.ganancia)} ({fmtPct(preview.gananciaPctLote)})</strong></span>
                        <span>% Ganancia/Ref.: <strong style={{ color: C.ink }}>{fmtPct(preview.gananciaPctRef)}</strong></span>
                        <span>Total BASE: <strong style={{ color: C.ink }}>{fmtPesos(preview.total)}</strong></span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : vistaDadoPorCumplido === "tablero" ? (
        // (2026-11-16, a pedido de Fredy) Tablero: dinero recaudado con las bases (unidades despachadas × base) por mes, total / por base / por cliente, contra presupuesto.
        <DadoPorCumplidoTablero lotes={lotes} bases={bases} db={db} isAdmin={isAdmin} currentUser={currentUser} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {isAdmin && aprobados.length > 0 && (
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 4 }}>
              <Btn variant="danger" small onClick={vaciarHistoricoCompleto} disabled={vaciandoHistorico}>
                {vaciandoHistorico ? "Vaciando..." : "🗑 Vaciar historial completo"}
              </Btn>
            </div>
          )}
          {aprobadosFiltrados.map((l) => (
            <div key={l.id} style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, padding: "10px 14px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }}>
              <span><strong style={{ color: C.ink }}>Lote {l.numLote}</strong> — {l.referencia} — {l.cliente} — {l.fecha}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <span style={{ color: l.ganancia >= 0 ? C.green : C.red, fontWeight: 700 }}>{fmtPesos(l.ganancia)} ({fmtPct(l.gananciaPctLote)})</span>
                {l.cotizacionDropbox ? (
                  <span title={l.cotizacionDropbox.ruta} style={{ color: C.green, fontWeight: 700 }}>☁ Cotización definitiva V{l.cotizacionDropbox.version}</span>
                ) : l.fechaAprobacion ? (
                  <Btn variant="ghost" small onClick={() => reintentarCotizacionDefinitiva(l)} disabled={guardandoDefId === l.id}>{guardandoDefId === l.id ? "Subiendo..." : "☁ Cotización"}</Btn>
                ) : null}
                {l.editado && <span title={l.ultimaEdicion ? `${String(l.ultimaEdicion.fecha || "").slice(0, 10)} — ${l.ultimaEdicion.por}: ${l.ultimaEdicion.motivo}` : ""} style={{ color: C.slate, fontWeight: 700 }}>✎ Editado</span>}
                {puedeEditarAprobadosDPC && (
                  <Btn variant="ghost" small onClick={() => setEditandoAprobado(l)}>✎ Editar</Btn>
                )}
                {isAdmin && (
                  <Btn variant="ghost" small onClick={() => eliminarLoteHistorico(l)}>🗑</Btn>
                )}
              </div>
            </div>
          ))}
          {!aprobadosFiltrados.length && (
            <div style={{ fontSize: 12, color: C.slate }}>
              {filtroDadoPorCumplido ? "Ningún histórico coincide con la búsqueda." : "Todavía no hay lotes históricos."}
            </div>
          )}
        </div>
      )}

      {editandoAprobado && (
        <EditarDadoPorCumplidoModal lote={editandoAprobado} bases={bases} onClose={() => setEditandoAprobado(null)} />
      )}
      {confirmAprobarTraslado && (
        <Modal title="Confirmar aprobación sin factura real" onClose={() => setConfirmAprobarTraslado(null)} width={480}>
          <div style={{ fontSize: 14, color: C.ink, marginBottom: 20 }}>
            El Lote <strong>{confirmAprobarTraslado.numLote}</strong> ({confirmAprobarTraslado.cliente || "sin cliente"}) todavía NO tiene una factura real en Busint — lo que hay es un <strong>Traslado en Consignación/Externo</strong>, que Busint registra antes de que el cliente confirme la venta.
            <div style={{ marginTop: 10, color: C.slate, fontSize: 13 }}>
              El Costo Real Total que escribiste no viene de una factura de Busint todavía, así que puede quedar corto o largo si Busint factura después con un número distinto. ¿Apruebas este lote de todas formas?
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setConfirmAprobarTraslado(null)}>Cancelar</Btn>
            <Btn onClick={() => { aprobar(confirmAprobarTraslado.id); setConfirmAprobarTraslado(null); }}>Sí, aprobar de todas formas</Btn>
          </div>
        </Modal>
      )}
      {loteManual && (
        <Modal title="Agregar lote a mano" onClose={() => setLoteManual(null)} width={520}>
          <div style={{ fontSize: 13, color: C.slate, marginBottom: 14 }}>
            Para un lote que no llegó al 90 % a BPT (faltan unidades) y por eso no aparece solo. Al guardarlo, Bodega ya puede registrar su despacho en Despachos.
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ width: 130 }}><Field label="N.º de lote"><FInput value={loteManual.numLote} onChange={(v) => setLoteManual((x) => ({ ...x, numLote: v }))} placeholder="7568" /></Field></div>
            <div style={{ flex: 1, minWidth: 180 }}><Field label="Referencia"><FInput value={loteManual.referencia} onChange={(v) => setLoteManual((x) => ({ ...x, referencia: v }))} placeholder="975102 · CAMISETA" /></Field></div>
          </div>
          <div style={{ marginBottom: 12 }}><Field label="Cliente"><FInput value={loteManual.cliente} onChange={(v) => setLoteManual((x) => ({ ...x, cliente: v }))} placeholder="KAMILA GROUP SAS-KAMILA COLOMBIA" /></Field></div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ width: 150 }}><Field label="Cant. cortada"><FInput type="number" value={loteManual.cantCortada} onChange={(v) => setLoteManual((x) => ({ ...x, cantCortada: v }))} placeholder="288" /></Field></div>
            <div style={{ width: 150 }}><Field label="Llegó a BPT"><FInput type="number" value={loteManual.cantBpt} onChange={(v) => setLoteManual((x) => ({ ...x, cantBpt: v }))} placeholder="250" /></Field></div>
            <div style={{ alignSelf: "flex-end", fontSize: 13, fontWeight: 700, color: C.red, paddingBottom: 10 }}>
              {(parseFloat(loteManual.cantCortada) || 0) - (parseFloat(loteManual.cantBpt) || 0) > 0 ? `Faltante: ${(parseFloat(loteManual.cantCortada) || 0) - (parseFloat(loteManual.cantBpt) || 0)} und` : ""}
            </div>
          </div>
          {(parseFloat(loteManual.cantCortada) || 0) - (parseFloat(loteManual.cantBpt) || 0) > 0 && (
            <>
              <div style={{ marginBottom: 12 }}><Field label="Motivo del faltante"><FSel value={loteManual.motivo} onChange={(v) => setLoteManual((x) => ({ ...x, motivo: v }))} options={MOTIVOS_FALTANTE} /></Field></div>
              <div style={{ marginBottom: 12 }}><Field label="Nota (opcional)"><FInput value={loteManual.nota} onChange={(v) => setLoteManual((x) => ({ ...x, nota: v }))} placeholder="Ej.: se perdieron en Bajada de vinilo" /></Field></div>
            </>
          )}
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 16 }}>
            <Btn variant="secondary" onClick={() => setLoteManual(null)}>Cancelar</Btn>
            <Btn onClick={guardarLoteManual} disabled={guardandoManual}>{guardandoManual ? "Guardando…" : "Agregar lote"}</Btn>
          </div>
        </Modal>
      )}
      {faltanteModal && (
        <Modal title={`Faltante del lote ${faltanteModal.lote.numLote}`} onClose={() => setFaltanteModal(null)} width={480}>
          <div style={{ fontSize: 13, color: C.slate, marginBottom: 14 }}>
            Unidades que se cortaron y no llegaron a BPT (Cant. cortada: <strong>{fmtNum(faltanteModal.lote.cantCortada)}</strong>). Déjalo en 0 para quitar el faltante.
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ width: 150 }}><Field label="Unidades faltantes"><FInput type="number" value={faltanteModal.unidades} onChange={(v) => setFaltanteModal((x) => ({ ...x, unidades: v }))} placeholder="0" /></Field></div>
            <div style={{ flex: 1, minWidth: 200 }}><Field label="Motivo"><FSel value={faltanteModal.motivo} onChange={(v) => setFaltanteModal((x) => ({ ...x, motivo: v }))} options={MOTIVOS_FALTANTE} /></Field></div>
          </div>
          <div style={{ marginBottom: 12 }}><Field label="Nota (opcional)"><FInput value={faltanteModal.nota} onChange={(v) => setFaltanteModal((x) => ({ ...x, nota: v }))} placeholder="Ej.: se perdieron en Bajada de vinilo" /></Field></div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 16 }}>
            <Btn variant="secondary" onClick={() => setFaltanteModal(null)}>Cancelar</Btn>
            <Btn onClick={guardarFaltante} disabled={guardandoManual}>{guardandoManual ? "Guardando…" : "Guardar faltante"}</Btn>
          </div>
        </Modal>
      )}
      {confirmFacturaManual && (
        <Modal title="Marcar con factura a mano" onClose={() => setConfirmFacturaManual(null)} width={480}>
          <div style={{ fontSize: 14, color: C.ink, marginBottom: 20 }}>
            El Lote <strong>{confirmFacturaManual.numLote}</strong> ({confirmFacturaManual.cliente || "sin cliente"}) va a quedar marcado como <strong>facturado</strong> sin que el sistema haya encontrado la factura sola en Busint.
            <div style={{ marginTop: 10, color: C.slate, fontSize: 13 }}>
              Úsalo solo cuando ya verificaste que la factura sí existe en Busint (usualmente porque a quien la digitó se le olvidó escribir "LOTE {confirmFacturaManual.numLote}" en el comentario). Después de marcarlo, completa Costo Real Total y Categoría BASE para poder aprobarlo.
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="secondary" onClick={() => setConfirmFacturaManual(null)}>Cancelar</Btn>
            <Btn onClick={() => { guardarFacturaManual(confirmFacturaManual.id); setConfirmFacturaManual(null); }}>Sí, marcar como facturado</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

// Sección de Administración -- tareas de una sola vez o poco frecuentes que
// no hacen parte del flujo diario de Dado por Cumplido (por ahora solo la
// importación del histórico; es el lugar natural para tareas parecidas
// en el futuro).
function AdministracionView({ currentUser, categoriasCxpLista, categoriasCxp, categoriasPorConcepto, conceptosCxpVistos, nombresConcepto, onAgregarCategoriaLista, onEliminarCategoriaLista, onGuardarCategoriaConcepto }) {
  const isAdmin = currentUser?.isAdmin;
  const [importandoHistorico, setImportandoHistorico] = useState(false);
  // (2026-09-27, a pedido de Fredy) Categorías de Cuentas por Pagar --
  // dejaron de estar fijas en el código, ahora se administran aquí.
  const [nuevaCategoriaCxp, setNuevaCategoriaCxp] = useState("");
  const [cargandoSugeridas, setCargandoSugeridas] = useState(false);
  const CATEGORIAS_CXP_SUGERIDAS = ["Telas y Proveedores", "Pagos de Servicios", "Pagos Insumos", "Pago de Plantas de Confección", "Préstamos"];
  async function agregarCategoriaCxp() {
    const label = nuevaCategoriaCxp.trim();
    if (!label) return;
    await onAgregarCategoriaLista(label);
    setNuevaCategoriaCxp("");
  }
  async function cargarCategoriasCxpSugeridas() {
    setCargandoSugeridas(true);
    try {
      await Promise.all(CATEGORIAS_CXP_SUGERIDAS.map((label) => onAgregarCategoriaLista(label)));
    } finally {
      setCargandoSugeridas(false);
    }
  }
  const importInputRef = useRef(null);
  const [migrandoEnvios, setMigrandoEnvios] = useState(false);
  const [resultadoMigracionEnvios, setResultadoMigracionEnvios] = useState(null);
  const [lotesEliminados, setLotesEliminados] = useState([]);
  const [confirmPurgaLote, setConfirmPurgaLote] = useState(null);
  const [confirmPurgaTodo, setConfirmPurgaTodo] = useState(false);
  const [purgandoTodo, setPurgandoTodo] = useState(false);

  // Papelera de Históricos (Dado por Cumplido) -- lotes marcados con
  // eliminado:true desde Históricos (ver eliminarLoteHistorico/
  // vaciarHistoricoCompleto en DadoPorCumplidoView). Nunca se borran de
  // Firestore al "eliminarlos" desde ahí, solo se esconden de esa vista --
  // acá se restauran, o sí se borran para siempre (irreversible).
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "dado_por_cumplido_lotes"), (snap) => {
      setLotesEliminados(
        snap.docs
          .map((d) => ({ ...d.data(), id: d.id }))
          .filter((l) => l.eliminado)
          .sort((a, b) => (b.eliminadoEn || "").localeCompare(a.eliminadoEn || ""))
      );
    });
    return () => unsub();
  }, []);

  async function restaurarLoteHistorico(id) {
    await fsSave("dado_por_cumplido_lotes", id, { eliminado: false });
  }

  async function purgarLoteHistoricoDefinitivo() {
    if (!confirmPurgaLote) return;
    await fsDelete("dado_por_cumplido_lotes", confirmPurgaLote.id);
    setConfirmPurgaLote(null);
  }

  // Respaldo en Excel de los lotes de la Papelera -- se descarga antes de
  // purgarlos todos de una sola vez (ver purgarTodoHistoricoDefinitivo mas
  // abajo), para no perder esta informacion al borrarla para siempre.
  async function descargarExcelLotesPapelera(lotesArr) {
    const XLSX = await import("xlsx");
    const filas = lotesArr.map((l) => ({
      "FECHA": l.fecha || "",
      "NRO LOTE": l.numLote,
      "REFERENCIA": l.referencia || "",
      "CLIENTE": l.cliente || "",
      "CANT. CORTADA": l.cantCortada ?? "",
      "CANT. DESPACHADA": l.cantDespachada ?? "",
      "COSTO DEFINITIVO": l.costoDefinitivo ?? "",
      "PRECIO VENTA U.": l.precioVentaUnitario ?? "",
      "VENTA T.": l.ventaT ?? "",
      "GANANCIA": l.ganancia ?? "",
      "OBSERVACIONES": l.observaciones || "",
      "ELIMINADO EN": l.eliminadoEn ? new Date(l.eliminadoEn).toLocaleString("es-CO") : "",
      "ELIMINADO POR": l.eliminadoPor || "",
    }));
    const ws = XLSX.utils.json_to_sheet(filas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Papelera");
    XLSX.writeFile(wb, `Respaldo Papelera Dado por Cumplido ${today()}.xlsx`);
  }

  // Purga TODA la Papelera de una sola vez (irreversible) -- descarga
  // primero un respaldo en Excel con todos los lotes, y despues los borra
  // de Firestore en bloques de 450 (limite de un writeBatch). A pedido de
  // Fredy (2026-09-10): antes solo se podia purgar lote por lote, y con
  // cientos de lotes acumulados en la Papelera eso no era viable.
  async function purgarTodoHistoricoDefinitivo() {
    if (!lotesEliminados.length) return;
    setPurgandoTodo(true);
    try {
      await descargarExcelLotesPapelera(lotesEliminados);
      for (let i = 0; i < lotesEliminados.length; i += 450) {
        const grupo = lotesEliminados.slice(i, i + 450);
        const batch = writeBatch(db);
        grupo.forEach((l) => {
          batch.delete(doc(db, "dado_por_cumplido_lotes", l.id));
        });
        await batch.commit();
      }
      setConfirmPurgaTodo(false);
      alert(`Listo -- se borraron ${lotesEliminados.length} lote(s) de la Papelera para siempre.`);
    } catch (err) {
      alert("No se pudo vaciar la Papelera: " + (err?.message || err));
    }
    setPurgandoTodo(false);
  }
  // Importa el Excel histórico "Dado por cumplido" -- crea/actualiza cada
  // lote (identificado por NRO LOTE) ya como aprobado, con los valores tal
  // cual vienen en el archivo (no se recalculan). Pensado para correrse una
  // vez y dejar el histórico completo en el sistema.
  async function importarHistoricoExcel(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!window.confirm('Esto va a crear o actualizar lotes como APROBADOS a partir de este Excel (usando el número de lote como identificador -- si ya existe, se reemplaza). ¿Continuar?')) return;
    setImportandoHistorico(true);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array", cellDates: true });
      const hoja = wb.Sheets["Dado por cumplido"];
      if (!hoja) throw new Error('No se encontró la hoja "Dado por cumplido" en el archivo.');
      const filas = XLSX.utils.sheet_to_json(hoja, { header: 1, raw: true, defval: null });
      const num = (v) => (typeof v === "number" ? v : parseFloat(v)) || 0;
      const fechaISO = (v) => (v instanceof Date && !isNaN(v) ? v.toISOString().slice(0, 10) : null);

      const filasLimpias = [];
      for (let i = 1; i < filas.length; i++) {
        const r = filas[i] || [];
        const numLote = Math.round(num(r[1]));
        if (!numLote) continue;
        const cantCortada = num(r[3]);
        const baseValorUsado = num(r[18]);
        filasLimpias.push({
          numLote,
          fecha: fechaISO(r[0]),
          referencia: String(r[2] || "").trim(),
          cantCortada,
          cantDespachada: num(r[4]),
          vrTeorico: num(r[5]) || null,
          costoRealTotal: num(r[6]) || null,
          costoDefinitivo: num(r[7]),
          costoT: num(r[8]),
          precioVentaUnitario: num(r[9]),
          ventaT: num(r[10]),
          ganancia: num(r[11]),
          gananciaPctLote: num(r[12]),
          costoTRef: num(r[13]),
          gananciaPctRef: num(r[14]),
          cliente: String(r[15] || "").trim(),
          observaciones: String(r[17] || "").trim(),
          baseValorUsado,
          transporte: num(r[19]) || null,
          total: baseValorUsado * cantCortada,
        });
      }
      if (!filasLimpias.length) throw new Error("No se encontraron filas con número de lote en el archivo.");

      let escritos = 0;
      for (let i = 0; i < filasLimpias.length; i += 450) {
        const grupo = filasLimpias.slice(i, i + 450);
        const batch = writeBatch(db);
        grupo.forEach((f) => {
          const ref = doc(db, "dado_por_cumplido_lotes", `lote_${f.numLote}`);
          batch.set(ref, {
            numLote: f.numLote,
            numPedido: null,
            referencia: f.referencia,
            cliente: f.cliente,
            fecha: f.fecha,
            cantCortada: f.cantCortada,
            cantDespachada: f.cantDespachada,
            vrTeorico: f.vrTeorico,
            costoRealTotal: f.costoRealTotal,
            costoDefinitivo: f.costoDefinitivo,
            costoDefinitivoManual: true,
            costoTRef: f.costoTRef,
            costoT: f.costoT,
            precioVentaUnitario: f.precioVentaUnitario,
            ventaT: f.ventaT,
            ganancia: f.ganancia,
            gananciaPctLote: f.gananciaPctLote,
            gananciaPctRef: f.gananciaPctRef,
            observaciones: f.observaciones,
            baseValorUsado: f.baseValorUsado,
            transporte: f.transporte,
            total: f.total,
            categoriaBaseId: "",
            estado: "aprobado",
            aprobadoPor: "importación histórica",
            origenImportacion: true,
            creadoEn: serverTimestamp(),
            fechaAprobacion: serverTimestamp(),
          });
          escritos++;
        });
        await batch.commit();
      }
      alert(`Listo -- se importaron/actualizaron ${escritos} lote(s) histórico(s) como aprobados.`);
    } catch (err) {
      alert("No se pudo importar: " + (err?.message || err));
    } finally {
      setImportandoHistorico(false);
    }
  }

  async function marcarHistoricosComoEnviados() {
    const excluirRaw = window.prompt('¿Hay algún lote que NO se deba marcar como "Enviado" (por ejemplo, uno que ya vas a procesar por Estado de Despacho)? Escribe el/los número(s) de lote separados por coma, o déjalo vacío si ninguno.', '');
    if (excluirRaw === null) return;
    const excluirSet = new Set(
      excluirRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );
    if (
      !window.confirm(
        'Esto va a marcar como "Enviado" todos los lotes que ya estaban Aprobados y que todavía no tienen estado de envío (los de antes de que existiera Estado de Despacho en Bodega)' +
          (excluirSet.size ? `, EXCEPTO el/los lote(s) ${[...excluirSet].join(", ")}` : "") +
          '. No hace falta repetirlo -- una vez que un lote queda marcado, esta acción ya no lo vuelve a tocar. ¿Continuar?'
      )
    )
      return;
    setMigrandoEnvios(true);
    setResultadoMigracionEnvios(null);
    try {
      const snap = await getDocs(collection(db, "dado_por_cumplido_lotes"));
      const pendientes = snap.docs.filter((d) => {
        const data = d.data();
        return data.estado === "aprobado" && !data.estadoEnvio && !excluirSet.has(String(data.numLote || "").trim());
      });
      let marcados = 0;
      for (let i = 0; i < pendientes.length; i += 450) {
        const grupo = pendientes.slice(i, i + 450);
        const batch = writeBatch(db);
        grupo.forEach((d) => {
          batch.set(
            d.ref,
            {
              estadoEnvio: "enviado",
              fechaEnvio: d.data().fecha || null,
              observacionesEnvio: "Marcado automáticamente como enviado (lote aprobado antes de activar Estado de Despacho).",
            },
            { merge: true }
          );
          marcados++;
        });
        await batch.commit();
      }
      setResultadoMigracionEnvios({ marcados });
    } catch (err) {
      setResultadoMigracionEnvios({ error: err?.message || String(err) });
    }
    setMigrandoEnvios(false);
  }

  if (!isAdmin) {
    return <div style={{ padding: 30, textAlign: "center", color: C.slate }}>Esta sección es solo para administradores.</div>;
  }

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 22, fontWeight: 800, color: C.ink, marginBottom: 4 }}>🗂️ Administración</div>
        <div style={{ fontSize: 13, color: C.slate, maxWidth: 640 }}>
          Tareas administrativas de Contabilidad -- cargas iniciales o de una sola vez que no hacen parte del trabajo diario.
        </div>
      </div>
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, background: C.white, maxWidth: 460 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 4 }}>📤 Importar histórico de Dado por Cumplido</div>
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>
          Sube el Excel histórico de "Dado por cumplido" -- crea o actualiza cada lote (por número de lote) ya como aprobado, con los valores tal cual vienen en el archivo.
        </div>
        <input ref={importInputRef} type="file" accept=".xlsx,.xls" onChange={importarHistoricoExcel} style={{ display: "none" }} />
        <Btn variant="secondary" small onClick={() => importInputRef.current?.click()} disabled={importandoHistorico}>
          {importandoHistorico ? "Importando..." : "📤 Importar histórico"}
        </Btn>
      </div>
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, background: C.white, maxWidth: 460, marginTop: 14 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 4 }}>🚚 Marcar históricos como Enviados</div>
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>
          Los lotes que ya estaban Aprobados antes de que existiera "Estado de Despacho" en Bodega no tienen transportador ni guía -- ya se despacharon hace tiempo. Esta acción los marca como "Enviados" de una sola vez, para que solo los lotes nuevos entren a la cola de "Por enviar".
        </div>
        <Btn variant="secondary" small onClick={marcarHistoricosComoEnviados} disabled={migrandoEnvios}>
          {migrandoEnvios ? "Marcando..." : "🚚 Marcar históricos como Enviados"}
        </Btn>
        {resultadoMigracionEnvios && (
          <div style={{ marginTop: 10, fontSize: 12, color: resultadoMigracionEnvios.error ? C.red : C.green, fontWeight: 700 }}>
            {resultadoMigracionEnvios.error ? `Error: ${resultadoMigracionEnvios.error}` : `Listo -- ${resultadoMigracionEnvios.marcados} lote(s) marcado(s) como Enviado.`}
          </div>
        )}
      </div>
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, background: C.white, maxWidth: 640, marginTop: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8, marginBottom: 4 }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: C.ink }}>🗑 Papelera -- Históricos eliminados ({lotesEliminados.length})</div>
          {!!lotesEliminados.length && (
            <Btn variant="danger" small onClick={() => setConfirmPurgaTodo(true)}>🗑 Eliminar todos definitivamente ({lotesEliminados.length})</Btn>
          )}
        </div>
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>
          Lotes que se eliminaron desde Históricos (Dado por Cumplido). Quedan aquí recuperables -- restáuralos o bórralos para siempre.
        </div>
        {!lotesEliminados.length ? (
          <div style={{ fontSize: 12, color: C.slate }}>La papelera está vacía.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {lotesEliminados.map((l) => (
              <div key={l.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "10px 14px", background: C.canvas, borderRadius: 8, border: `1px solid ${C.border}` }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: C.ink }}>Lote {l.numLote} — {l.referencia || "(sin referencia)"}</div>
                  <div style={{ fontSize: 11.5, color: C.slate, marginTop: 2 }}>
                    {l.cliente || ""} · Eliminado {l.eliminadoEn ? new Date(l.eliminadoEn).toLocaleString("es-CO") : "—"}{l.eliminadoPor ? ` por ${l.eliminadoPor}` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <Btn variant="success" small onClick={() => restaurarLoteHistorico(l.id)}>↩ Restaurar</Btn>
                  <Btn variant="danger" small onClick={() => setConfirmPurgaLote({ id: l.id, numLote: l.numLote })}>🗑 Eliminar definitivamente</Btn>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, background: C.white, maxWidth: 460, marginTop: 14 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 4 }}>🏷️ Categorías de Cuentas por Pagar</div>
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>
          Para agrupar la tabla de Cuentas por Pagar (ej. Telas y Proveedores, Pagos de Servicios). Agrega o borra las que necesites -- si borras una, los proveedores que la tenían asignada vuelven a "Sin categoría", nada se pierde.
        </div>
        {!categoriasCxpLista.length ? (
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 12, color: C.slate, marginBottom: 8 }}>Aún no hay ninguna categoría creada.</div>
            <Btn variant="secondary" small onClick={cargarCategoriasCxpSugeridas} disabled={cargandoSugeridas}>
              {cargandoSugeridas ? "Creando..." : "+ Usar las 5 sugeridas"}
            </Btn>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
            {categoriasCxpLista.map((c) => {
              const enUso = categoriasCxp.filter((x) => x.categoria === c.id).length;
              return (
                <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: C.canvas, borderRadius: 8 }}>
                  <span style={{ fontSize: 13, color: C.ink, fontWeight: 600 }}>
                    {c.label} <span style={{ fontWeight: 400, color: C.slate, fontSize: 11 }}>({enUso} proveedor{enUso !== 1 ? "es" : ""})</span>
                  </span>
                  <button
                    onClick={() => onEliminarCategoriaLista(c.id)}
                    title="Eliminar categoría"
                    style={{ background: "none", border: "none", cursor: "pointer", color: C.red, fontWeight: 700, fontSize: 12 }}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ flex: 1 }}>
            <FInput value={nuevaCategoriaCxp} onChange={setNuevaCategoriaCxp} placeholder="Nombre de la categoría nueva" />
          </div>
          <Btn small onClick={agregarCategoriaCxp} disabled={!nuevaCategoriaCxp.trim()}>+ Agregar</Btn>
        </div>
      </div>
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, background: C.white, maxWidth: 460, marginTop: 14 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 4 }}>🔗 Categoría automática por Concepto de Obligación</div>
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>
          Asigna categoría una sola vez por Concepto de Obligación (el código que trae Busint, ej. "SCONF") y aplica automático a todo proveedor -- nuevo o viejo -- que lo tenga como concepto principal. Si un proveedor tiene categoría manual asignada (🏷️ en Cuentas por Pagar), esa manda sobre esto.
        </div>
        {!conceptosCxpVistos.length ? (
          <div style={{ fontSize: 12, color: C.slate }}>
            Todavía no hay conceptos disponibles -- trae un corte con "🔄 Traer desde Busint" en Cuentas por Pagar para verlos aquí.
          </div>
        ) : !categoriasCxpLista.length ? (
          <div style={{ fontSize: 12, color: C.slate }}>Crea primero al menos una categoría arriba.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {conceptosCxpVistos.map((c) => {
              const actual = categoriasPorConcepto.find((x) => x.concepto === c.codigo)?.categoria || "";
              return (
                <div key={c.codigo} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "8px 12px", background: C.canvas, borderRadius: 8 }}>
                  <span style={{ fontSize: 13, color: C.ink, fontWeight: 600 }}>
                    {nombresConcepto?.[c.codigo] || c.codigo} <span style={{ fontWeight: 400, color: C.slate, fontSize: 11 }}>({c.count} proveedor{c.count !== 1 ? "es" : ""})</span>
                  </span>
                  <select
                    value={actual}
                    onChange={(e) => onGuardarCategoriaConcepto(c.codigo, e.target.value || null)}
                    style={{ padding: "6px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 12, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit" }}
                  >
                    <option value="">Sin categoría</option>
                    {categoriasCxpLista.map((cat) => (
                      <option key={cat.id} value={cat.id}>{cat.label}</option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {confirmPurgaLote && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.55)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: C.white, borderRadius: 14, padding: 32, maxWidth: 400, width: "100%", boxShadow: "0 24px 80px rgba(26,26,46,0.18)" }}>
            <div style={{ fontWeight: 800, fontSize: 16, color: C.red, marginBottom: 12 }}>⚠ Eliminar definitivamente</div>
            <div style={{ fontSize: 14, color: C.ink, marginBottom: 24 }}>¿Eliminar el lote <strong>{confirmPurgaLote.numLote}</strong> para siempre? Esta vez sí es irreversible -- ya no queda en la Papelera.</div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <Btn variant="secondary" onClick={() => setConfirmPurgaLote(null)}>Cancelar</Btn>
              <Btn variant="danger" onClick={purgarLoteHistoricoDefinitivo}>Sí, eliminar para siempre</Btn>
            </div>
          </div>
        </div>
      )}
      {confirmPurgaTodo && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.55)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: C.white, borderRadius: 14, padding: 32, maxWidth: 420, width: "100%", boxShadow: "0 24px 80px rgba(26,26,46,0.18)" }}>
            <div style={{ fontWeight: 800, fontSize: 16, color: C.red, marginBottom: 12 }}>⚠ Eliminar TODA la Papelera</div>
            <div style={{ fontSize: 14, color: C.ink, marginBottom: 24 }}>
              ¿Eliminar los <strong>{lotesEliminados.length}</strong> lote(s) de la Papelera para siempre? Antes se descarga un respaldo en Excel con todos. Esta vez sí es irreversible -- ya no quedan en la Papelera.
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <Btn variant="secondary" onClick={() => setConfirmPurgaTodo(false)} disabled={purgandoTodo}>Cancelar</Btn>
              <Btn variant="danger" onClick={purgarTodoHistoricoDefinitivo} disabled={purgandoTodo}>
                {purgandoTodo ? "Borrando..." : `Sí, eliminar los ${lotesEliminados.length} para siempre`}
              </Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
// ─── CUENTAS POR PAGAR VIEW ─────────────────────────────────────────────────────
// Proyecta cómo baja el saldo total de la deuda mes a mes, a partir de lo que
// ya se dejó programado en el calendario de pago por proveedor. Es una lectura
// hacia adelante (no depende del histórico de cortes) — si un mes no tiene
// nada programado, el saldo simplemente no baja ese mes.
// Gráfica de línea/área SVG (sin librerías externas) para mostrar la
// evolución proyectada del saldo mes a mes de forma más visual que una
// lista de barras de progreso.
function EvolucionSaldoChart({ filas, totalAdeudado }) {
  const W = 900, H = 300, padL = 90, padR = 24, padT = 20, padB = 40;
  const chartW = W - padL - padR, chartH = H - padT - padB;
  const n = filas.length;
  const maxY = Math.max(totalAdeudado, ...filas.map((f) => Math.max(f.saldoRestante, 0)), 1);
  const xAt = (i) => padL + (n > 1 ? (i * chartW) / (n - 1) : 0);
  const yAt = (v) => padT + chartH - (Math.max(v, 0) / maxY) * chartH;
  const puntos = filas.map((f, i) => ({ x: xAt(i), y: yAt(f.saldoRestante), ...f }));
  const linePath = puntos.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
  const areaPath = `${linePath} L ${puntos[puntos.length - 1].x},${padT + chartH} L ${puntos[0].x},${padT + chartH} Z`;
  const gridFracs = [0, 0.25, 0.5, 0.75, 1];
  const idxCubierto = filas.findIndex((f) => f.saldoRestante <= 0);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
      <defs>
        <linearGradient id="cxpAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={C.violet} stopOpacity="0.35" />
          <stop offset="100%" stopColor={C.violet} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {gridFracs.map((fr) => {
        const y = padT + chartH - fr * chartH;
        return (
          <g key={fr}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke={C.border} strokeWidth="1" />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill={C.slate}>
              {fmtCOP(maxY * fr)}
            </text>
          </g>
        );
      })}
      {idxCubierto >= 0 && (
        <g>
          <line
            x1={puntos[idxCubierto].x}
            y1={padT}
            x2={puntos[idxCubierto].x}
            y2={padT + chartH}
            stroke={C.green}
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          <text x={puntos[idxCubierto].x} y={padT - 6} textAnchor="middle" fontSize="10" fontWeight="700" fill={C.green}>
            Cubierto: {fmtMesCorto(filas[idxCubierto].mes)}
          </text>
        </g>
      )}
      <path d={areaPath} fill="url(#cxpAreaGrad)" stroke="none" />
      <path d={linePath} fill="none" stroke={C.violet} strokeWidth="2.5" />
      {puntos.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={i === 0 || i === n - 1 ? 3.5 : 2.5} fill={p.saldoRestante <= 0 ? C.green : C.violet}>
          <title>
            {fmtMesLargo(p.mes)} — Saldo: {fmtCOP(Math.max(p.saldoRestante, 0))}
            {p.programado > 0 ? ` (pagado ese mes: ${fmtCOP(p.programado)})` : ""}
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
function EstadisticaCxpView({ totalAdeudado, calendario }) {
  const meses = proximosMeses(24);
  let saldo = totalAdeudado;
  const filas = meses.map((m) => {
    const programado = calendario.filter((c) => c.mes === m).reduce((s, c) => s + c.monto, 0);
    saldo = saldo - programado;
    return { mes: m, programado, saldoRestante: saldo };
  });
  const totalProgramado24 = filas.reduce((s, f) => s + f.programado, 0);
  const saldoFinal = filas.length ? filas[filas.length - 1].saldoRestante : totalAdeudado;
  const pctReduccion = totalAdeudado > 0 ? Math.min(((totalAdeudado - Math.max(saldoFinal, 0)) / totalAdeudado) * 100, 100) : 0;
  const sinProgramar = Math.max(saldoFinal, 0);
  return (
    <div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3,1fr)",
          gap: 14,
          marginBottom: 20,
        }}
      >
        <KPI icon="🧾" label="Deuda actual" value={fmtCOP(totalAdeudado)} color={C.violet} bg={C.violetBg} />
        <KPI icon="📅" label="Programado en 24 meses" value={fmtCOP(totalProgramado24)} color={C.blue} bg={C.blueBg} />
        <KPI
          icon={sinProgramar > 0 ? "⚠" : "✓"}
          label="Saldo sin programar al mes 24"
          value={fmtCOP(sinProgramar)}
          color={sinProgramar > 0 ? C.red : C.green}
          bg={sinProgramar > 0 ? C.redBg : C.greenBg}
          sub={`${Math.round(pctReduccion)}% de la deuda quedaría cubierta`}
        />
      </div>
      {totalAdeudado <= 0 ? (
        <div style={{ textAlign: "center", padding: 48, color: C.slate, fontSize: 14 }}>
          No hay deuda registrada todavía.
        </div>
      ) : (
        <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, padding: 20 }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, marginBottom: 4 }}>Evolución proyectada del saldo</div>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 16 }}>
            Parte del saldo actual y va restando lo que dejaste programado por mes en "Programar pago" de cada proveedor.
          </div>
          <EvolucionSaldoChart filas={filas} totalAdeudado={totalAdeudado} />
        </div>
      )}
    </div>
  );
}
// Gráfica SVG (sin librerías externas) del saldo neto acumulado proyectado:
// a diferencia de EvolucionSaldoChart (que solo baja hacia 0), esta puede
// mostrar valores negativos (déficit) con una línea base en cero.
// (2026-09-26, a pedido de Fredy) Usado por el buscador de Cuentas por
// Pagar -- quita acentos y pasa a minusculas para que "tintatex" encuentre
// "TINTATEX S.A." sin importar como se escriba.
function normalizarTexto(s) {
  return (s || "").toString().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
// (2026-09-29, a pedido de Fredy) "Traer desde Busint" se puede usar varias
// veces el mismo dia (cada corte queda guardado como historico, nunca se
// reemplaza) -- como antes se ordenaban los cortes SOLO por `fechaCorte`
// (dia, sin hora), varios cortes del mismo dia empataban y cual quedaba de
// "mas reciente" (para mostrarlo por defecto) dependia del orden arbitrario
// en que Firestore devuelve los documentos (esta colección no tiene
// `orderBy`) -- pudiendo mostrar por defecto un corte VIEJO de hoy mismo en
// vez del ultimo que se trajo. Causa real detrás de que la factura de
// Comercializadora Idea Innova pareciera no aparecer, aun cuando el cálculo
// del backend ya estaba corregido (confirmado con getCuentasPorPagarBusintGen
// -- ver depurarFacturaCxp y el log "CXP: corte generado" en
// functions/index.js). Se ordena por `creadoEn` (fecha+hora real de
// creación, ya lo guardaba ImportarCXPModal pero "Traer desde Busint" no)
// cuando existe; los cortes viejos sin ese campo siguen usando `fechaCorte`.
function claveOrdenCorte(c) {
  return c.creadoEn || c.fechaCorte;
}
// (2026-09-27, a pedido de Fredy) Modal chiquito para ponerle nombre legible
// a un codigo crudo de "Concepto de Obligacion" (campo FCBI de Busint, ej.
// "SCONF"). Mismo mecanismo pensado para los codigos de proveedor sin
// nombre (16, 26, 27, 33, 1004, etc.).
function RenombrarConceptoCXPModal({ codigo, nombreActual, onSave, onClose }) {
  const [nombre, setNombre] = useState(nombreActual || "");
  function guardar() {
    if (!nombre.trim()) return;
    onSave(nombre.trim());
    onClose();
  }
  return (
    <Modal title={`Nombre para el concepto "${codigo}"`} onClose={onClose} width={420}>
      <Field label="Nombre legible">
        <FInput value={nombre} onChange={setNombre} placeholder="Ej. SERVICIO DE CONFECCION" />
      </Field>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
        <Btn variant="secondary" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn onClick={guardar} disabled={!nombre.trim()}>
          Guardar
        </Btn>
      </div>
    </Modal>
  );
}
// (2026-09-27, a pedido de Fredy) Igual a RenombrarConceptoCXPModal pero
// para el nombre real de un codigo de proveedor sin nombre en Busint.
function RenombrarProveedorCXPModal({ codigo, nombreActual, onSave, onClose }) {
  const [nombre, setNombre] = useState(nombreActual || "");
  function guardar() {
    if (!nombre.trim()) return;
    onSave(nombre.trim());
    onClose();
  }
  return (
    <Modal title={`Nombre real del proveedor ${codigo}`} onClose={onClose} width={420}>
      <Field label="Nombre real">
        <FInput value={nombre} onChange={setNombre} placeholder="Ej. INDUSTRIAS YANKO MODULO CENTRO" />
      </Field>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
        <Btn variant="secondary" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn onClick={guardar} disabled={!nombre.trim()}>
          Guardar
        </Btn>
      </div>
    </Modal>
  );
}
// (2026-09-27, a pedido de Fredy) Categorías para agrupar Cuentas por Pagar
// -- ya no son fijas, se administran desde Administración (ver
// AdministracionView, categoriasCxpLista); `categoriasLista` llega por
// prop desde ahí. "Sin categoría" no está en esa lista -- se agrega aparte,
// al final, para lo que aún no se ha clasificado.
//
// Este modal solo asigna la categoría MANUAL de un proveedor puntual. Desde
// que existe la categoría automática por Concepto de Obligación (ver
// categoriaPorConceptoDeProveedor / Administración), la mayoría de
// proveedores nuevos ya salen categorizados solos y no necesitan pasar por
// acá -- este modal queda para excepciones o para forzar una categoría
// manual distinta a la automática.
function CategorizarProveedorCXPModal({ nombre, categoriaActual, categoriaAutomaticaLabel, categoriasLista, onSave, onClose }) {
  const [categoria, setCategoria] = useState(categoriaActual || "");
  return (
    <Modal title={`Categoría de ${nombre}`} onClose={onClose} width={420}>
      <Field label="Categoría manual (opcional)">
        <select
          value={categoria}
          onChange={(e) => setCategoria(e.target.value)}
          style={{ width: "100%", padding: "8px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.ink, background: C.white, outline: "none", fontFamily: "inherit" }}
        >
          <option value="">{categoriaAutomaticaLabel ? `Sin manual (usa automática: ${categoriaAutomaticaLabel})` : "Sin categoría"}</option>
          {categoriasLista.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </Field>
      {categoriaAutomaticaLabel && (
        <div style={{ fontSize: 11.5, color: C.slate, marginTop: -8, marginBottom: 4 }}>
          Este proveedor ya tiene categoría automática por su Concepto de Obligación: <strong>{categoriaAutomaticaLabel}</strong>. Solo elige una manual arriba si quieres que este proveedor puntual no la use.
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
        <Btn variant="secondary" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn
          onClick={() => {
            onSave(categoria || null);
            onClose();
          }}
        >
          Guardar
        </Btn>
      </div>
    </Modal>
  );
}
// (2026-10-27, a pedido de Fredy) Cuentas por pagar: vista "Comparar" Busint contra TNS, con vencimientos.
// Lo que se debe según TNS = cuenta 2205 (proveedores nacionales) + 2335 (costos y gastos por pagar) − 1330 (anticipos
// a proveedores). El cruce con Busint es por NIT; si un proveedor no trae NIT (ej. "Proveedor 16", que no existe en el
// maestro de Busint) se cruza por nombre o se asocia a mano una sola vez (contabilidad_cxp_enlaces). Los vencimientos
// salen de Busint (TNS no entrega vencimiento por factura): por semana desde el corte guardado y, por proveedor, con las
// facturas abiertas guardadas en contabilidad_cxp_facturas. Cada cuadre se puede guardar (contabilidad_cxp_cuadres).
const baseNitCxp = (v) => String(v || "").split("-")[0].replace(/\D/g, "");
const netoTnsCxp = (p) => (p.c2205 || 0) + (p.c2335 || 0) - (p.a1330 || 0);
const claveDocCxp = (n) => String(n || "").replace(/[./\s]/g, "_");
function claveNombreCxpTns(nombre) {
  return normalizarTexto(nombre)
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["sas", "s", "a", "sa", "ltda", "y", "cia", "e", "de", "la", "el"].includes(w))
    .join(" ");
}
function sumarDiasISOCxp(iso, dias) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
function lunesDeISOCxp(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  return sumarDiasISOCxp(iso, -dow);
}
const fmtMillCxp = (n) => `${n < 0 ? "-" : ""}$${(Math.abs(n) / 1e6).toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M`;
// Qué vence y cuándo, según las fechas de Busint (vencimientosPorSemana viene guardado en cada proveedor del corte).
function FranjaVencimientosCxp({ proveedores, fechaCorte, nPlazo, nTotal }) {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(String(fechaCorte || "")) ? lunesDeISOCxp(fechaCorte) : null;
  if (!base) return null;
  const casillas = { vencido: 0, s1: 0, s2: 0, s3: 0, despues: 0, sinFecha: 0 };
  (proveedores || []).forEach((p) => {
    Object.entries(p.vencimientosPorSemana || {}).forEach(([k, v]) => {
      const m = Number(v) || 0;
      if (k === "vencido") casillas.vencido += m;
      else if (k === "sinFecha") casillas.sinFecha += m;
      else if (k < base) casillas.vencido += m;
      else if (k === base) casillas.s1 += m;
      else if (k === sumarDiasISOCxp(base, 7)) casillas.s2 += m;
      else if (k === sumarDiasISOCxp(base, 14)) casillas.s3 += m;
      else casillas.despues += m;
    });
  });
  const hay = Object.values(casillas).some((v) => v);
  if (!hay) return null;
  const lista = [
    ["Ya vencido", casillas.vencido, C.red, C.redBg],
    ["Esta semana", casillas.s1, C.amber, C.amberBg],
    ["Semana 2", casillas.s2, C.slate, C.canvas],
    ["Semana 3", casillas.s3, C.slate, C.canvas],
    ["Después", casillas.despues, C.slate, C.canvas],
  ];
  if (casillas.sinFecha) lista.push(["Sin fecha", casillas.sinFecha, C.slate, C.canvas]);
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 12, color: C.slate, fontWeight: 600, marginBottom: 6 }}>Lo que vence (semanas desde el lunes {base}) · {nPlazo ? `emisión + plazo en ${nPlazo}${nTotal ? ` de ${nTotal}` : ""} proveedores, fechas de Busint en el resto` : "según las fechas de Busint (define plazos en ⏱ Plazos de pago)"}</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${lista.length},minmax(0,1fr))`, gap: 8 }}>
        {lista.map(([label, v, color, bg]) => (
          <div key={label} style={{ background: bg, border: `1px solid ${color}33`, borderRadius: 10, padding: "8px 10px" }}>
            <div style={{ fontSize: 11, color, fontWeight: 700 }}>{label}</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.ink }}>{fmtMillCxp(v)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
// (2026-10-27, a pedido de Fredy) Plazo de pago POR PROVEEDOR. Busint registra la factura cuando llega la mercancía, no cuando
// la emite el proveedor (TNS sí la ingresa el día de la emisión), así que el vencimiento real es: fecha de emisión + el plazo
// que ese proveedor da (cada uno es distinto). Los plazos se guardan en contabilidad_cxp_plazos/main { plazos: { <clave>: días } },
// con la clave = nombre del proveedor en Busint (claveDocCxp). Los proveedores SIN plazo definido siguen con las fechas de Busint.
// (2026-11-17, a pedido de Fredy) Estado de cuenta de un proveedor (Excel y PDF) y pronto pago. El descuento de cada factura sale de las
// notas de descuento de Busint (ya restado del saldo); «pronto pago hasta» = emisión + los días de pronto pago que se escriban por proveedor
// (contabilidad_cxp_plazos/main → prontoPago: { <clave>: días }).
const escHtmlCxp = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function abrirImpresionCxp(html, titulo) {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.open();
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escHtmlCxp(titulo)}</title><style>
    *{box-sizing:border-box}body{margin:0;padding:28px 34px;font-family:"Segoe UI",Helvetica,Arial,sans-serif;color:#1A1A2E;font-size:12px}
    h1{font-size:18px;margin:0 0 4px}.meta{display:flex;justify-content:space-between;gap:12px;color:#555;border-bottom:2px solid #1A1A2E;padding-bottom:8px;margin-bottom:12px}
    table{width:100%;border-collapse:collapse;font-size:11px}th{background:#1A1A2E;color:#fff;padding:7px 8px;text-align:right}td{padding:6px 8px;text-align:right;border-top:1px solid #e3dfd7}
    th:first-child,td:first-child{text-align:left}tr:nth-child(even) td{background:#f7f4ee}tfoot td{font-weight:700;background:#efebe4!important;border-top:2px solid #1A1A2E}
    .tot{display:flex;gap:26px;justify-content:flex-end;margin-top:14px}.tot b{display:block;font-size:14px}.pie{font-size:10px;color:#777;margin-top:16px;border-top:1px solid #e3dfd7;padding-top:6px}
    @media print{body{padding:12mm}}
  </style></head><body>${html}</body></html>`);
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch (e) { /* el usuario puede imprimir a mano */ } }, 400);
  return true;
}
function estadoCuentaHTMLCxp({ proveedor, nit, corte, hoy, filas, resumen, conPronto }) {
  const cols = conPronto ? 8 : 7;
  const trs = filas.map((f) => `<tr><td>${escHtmlCxp(f.nfact)}</td><td>${escHtmlCxp(f.emision || "—")}</td><td>${escHtmlCxp(f.vence || "—")}</td><td>${f.diasVenc > 0 ? f.diasVenc : "—"}</td><td>${fmtCOP(f.valor)}</td><td>${f.descuento > 0 ? fmtCOP(f.descuento) : "—"}</td>${conPronto ? `<td>${escHtmlCxp(f.proHasta || "—")}</td>` : ""}<td><b>${fmtCOP(f.saldo)}</b></td></tr>`).join("");
  return `<h1>Estado de cuenta del proveedor</h1>
    <div class="meta"><span><b>Proveedor:</b> ${escHtmlCxp(proveedor)}${nit ? ` · NIT ${escHtmlCxp(nit)}` : ""}</span><span>Corte Busint: ${escHtmlCxp(corte || hoy)} · Generado el ${escHtmlCxp(hoy)} por ATLAS</span></div>
    <table><thead><tr><th>Factura</th><th>Emitida</th><th>Vence</th><th>Días venc.</th><th>Valor</th><th>Descuento</th>${conPronto ? "<th>Pronto pago hasta</th>" : ""}<th>Saldo</th></tr></thead>
    <tbody>${trs || `<tr><td colspan="${cols}" style="text-align:center">Sin facturas abiertas.</td></tr>`}</tbody>
    <tfoot><tr><td>Total</td><td></td><td></td><td></td><td>${fmtCOP(resumen.valor)}</td><td>${fmtCOP(resumen.desc)}</td>${conPronto ? "<td></td>" : ""}<td>${fmtCOP(resumen.saldo)}</td></tr></tfoot></table>
    <div class="tot"><div>Valor facturas<b>${fmtCOP(resumen.valor)}</b></div><div>Descuentos<b>${fmtCOP(resumen.desc)}</b></div><div>Saldo<b>${fmtCOP(resumen.saldo)}</b></div><div>Vencido<b>${fmtCOP(resumen.vencido)}</b></div></div>
    <div class="pie">Incluye solo las facturas abiertas según Busint. El descuento es el registrado en Busint (pronto pago y otros) y ya está restado del saldo.</div>`;
}
const difDiasISOCxp = (aISO, bISO) => Math.round((new Date(`${bISO}T00:00:00Z`) - new Date(`${aISO}T00:00:00Z`)) / 86400000);
const plazoDeProveedorCxp = (plazos, nombreBusint) => {
  const v = Number(plazos?.[claveDocCxp(nombreBusint)]);
  return v > 0 ? v : 0;
};
const bucketEdadCxp = (dias) => (dias <= 0 ? "porVencer" : dias <= 30 ? "dias0a30" : dias <= 60 ? "dias31a60" : dias <= 90 ? "dias61a90" : "dias91mas");
// Recalcula las edades y las semanas de vencimiento de UN proveedor con emisión + plazo. Si una factura no trae fecha de
// emisión conserva la fecha de vencimiento de Busint. Devuelve el proveedor tal cual si no hay plazo o facturas del mismo corte.
function aplicarPlazoCxp(p, g, plazo, fechaCorte, corteId) {
  if (!(plazo > 0) || !g || g.corteId !== corteId || !Array.isArray(g.facturas) || !g.facturas.length) return p;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fechaCorte || ""))) return p;
  const inicioSemana = lunesDeISOCxp(fechaCorte);
  const edades = { porVencer: 0, dias0a30: 0, dias31a60: 0, dias61a90: 0, dias91mas: 0 };
  const semanas = {};
  let conEmision = 0;
  g.facturas.forEach((f) => {
    const saldo = Number(f.saldo) || 0;
    let dias;
    let clave;
    if (f.fechaEmisionISO) {
      const vence = sumarDiasISOCxp(f.fechaEmisionISO, plazo);
      dias = difDiasISOCxp(vence, fechaCorte);
      const lunes = lunesDeISOCxp(vence);
      clave = lunes < inicioSemana ? "vencido" : lunes;
      conEmision += saldo;
    } else {
      dias = Number(f.diasVencido) || 0;
      clave = !f.fechaVctoISO ? "sinFecha" : lunesDeISOCxp(f.fechaVctoISO) < inicioSemana ? "vencido" : lunesDeISOCxp(f.fechaVctoISO);
    }
    edades[bucketEdadCxp(dias)] += saldo;
    semanas[clave] = (semanas[clave] || 0) + saldo;
  });
  if (!conEmision) return p;
  return { ...p, ...edades, vencimientosPorSemana: semanas, plazoAplicado: plazo };
}
function PlazosPagoCxp({ proveedores, plazos, facturasGuardadas, corteId, onGuardar, onCerrar }) {
  const [busqueda, setBusqueda] = useState("");
  const [soloSinPlazo, setSoloSinPlazo] = useState(false);
  const lista = (proveedores || []).filter((p) => (Number(p.total) || 0) > 0).sort((a, b) => b.total - a.total);
  const conPlazo = lista.filter((p) => plazoDeProveedorCxp(plazos, p.nombre) > 0);
  const saldoTotal = lista.reduce((t, p) => t + (Number(p.total) || 0), 0);
  const saldoConPlazo = conPlazo.reduce((t, p) => t + (Number(p.total) || 0), 0);
  const q = normalizarTexto(busqueda);
  const visibles = lista.filter((p) => (!q || normalizarTexto(p.nombreMostrado || p.nombre).includes(q)) && (!soloSinPlazo || !plazoDeProveedorCxp(plazos, p.nombre)));
  const th = { textAlign: "right", padding: "8px 10px", fontSize: 11, color: C.slate, fontWeight: 700, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const td = { textAlign: "right", padding: "7px 10px", fontSize: 12.5, borderBottom: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums" };
  return (
    <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, marginBottom: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: C.ink, flex: 1 }}>⏱ Plazos de pago por proveedor</div>
        <Btn small variant="secondary" onClick={onCerrar}>Cerrar</Btn>
      </div>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 10, lineHeight: 1.5 }}>
        Días que da cada proveedor desde la fecha de emisión de su factura. Con el plazo definido, el vencimiento se calcula como <b>emisión + plazo</b> (no con la fecha en que la factura entró a Busint) y alimenta las edades, las tarjetas y las semanas de vencimiento. Un proveedor sin plazo sigue con las fechas de Busint.
        <br />
        <b style={{ color: C.ink }}>{conPlazo.length} de {lista.length} proveedores con plazo · {saldoTotal ? Math.round((saldoConPlazo / saldoTotal) * 100) : 0}% del saldo</b>
        {" "}— la emisión de cada factura llega con "Traer desde Busint" / "Actualizar ambos".
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ width: 240 }}><FInput value={busqueda} onChange={setBusqueda} placeholder="Buscar proveedor..." icon="🔍" /></div>
        <label style={{ fontSize: 12, color: C.slate }}>
          <input type="checkbox" checked={soloSinPlazo} onChange={(e) => setSoloSinPlazo(e.target.checked)} /> Solo los que faltan
        </label>
      </div>
      <div style={{ overflowX: "auto", maxHeight: 380, overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: "left" }}>Proveedor</th>
              <th style={th}>Saldo</th>
              <th style={th}>Facturas con emisión</th>
              <th style={th}>Plazo (días)</th>
              <th style={{ ...th, textAlign: "left" }}>Estado</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((p) => {
              const plazo = plazoDeProveedorCxp(plazos, p.nombre);
              const g = facturasGuardadas?.[claveDocCxp(p.nombre)];
              const delCorte = g && g.corteId === corteId && Array.isArray(g.facturas) ? g.facturas : [];
              const conEm = delCorte.filter((f) => f.fechaEmisionISO).length;
              return (
                <tr key={p.nombre}>
                  <td style={{ ...td, textAlign: "left", fontWeight: 600 }}>{p.nombreMostrado || p.nombre}</td>
                  <td style={td}>{fmtCOP(p.total)}</td>
                  <td style={{ ...td, color: C.slate }}>{delCorte.length ? `${conEm} de ${delCorte.length}` : "—"}</td>
                  <td style={td}>
                    <input
                      key={`${p.nombre}-${plazo}`}
                      type="number"
                      min="0"
                      max="365"
                      defaultValue={plazo || ""}
                      placeholder="—"
                      onBlur={(e) => {
                        const n = Math.max(0, Math.min(365, Math.round(Number(e.target.value) || 0)));
                        if (n !== plazo) onGuardar(p.nombre, n);
                      }}
                      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                      style={{ width: 64, padding: "4px 6px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 12, fontFamily: "inherit", textAlign: "right" }}
                    />
                  </td>
                  <td style={{ ...td, textAlign: "left" }}>
                    {plazo > 0 ? (
                      <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, color: C.green, background: C.greenBg }}>puesto por ti</span>
                    ) : (
                      <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, color: C.amber, background: C.amberBg }}>sin definir · usa fechas de Busint</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
// (2026-11-24, a pedido de Fredy) Cruce de Cuentas por pagar Busint contra TNS, sacado de CuadreCxpView para que lo use también
// el Mi Día de Tesorería. Devuelve una fila por proveedor con { busint, tns, dif, estado: cuadra | revisar | solotns | solobusint | taller }.
export function calcularCuadreCxp({ proveedoresBusint, tnsProveedores, enlaces, sinTns }) {
  const mapa = new Map();
  const porNit = new Map();
  const porNombre = new Map();
  (proveedoresBusint || []).forEach((p) => {
    const nitProp = baseNitCxp(p.nit);
    const nitEnl = baseNitCxp(enlaces[claveDocCxp(p.nombre)]);
    const nit = nitProp || nitEnl;
    const nk = claveNombreCxpTns(p.nombre);
    const key = nit ? `n:${nit}` : `m:${nk}`;
    if (!mapa.has(key)) mapa.set(key, { clave: key, nombre: p.nombreMostrado || p.nombre, nombreBusint: p.nombre, nombreTns: "", nit, busint: 0, vencido: 0, tns: 0, enBusint: true, enTns: false, porEnlace: !nitProp && !!nitEnl, sinTns: false, facturasBusint: 0, anticipoBusint: 0, anticipoTns: 0, anticiposDe: [] });
    const r = mapa.get(key);
    r.facturasBusint += Number(p.total) || 0;
    r.anticipoBusint += Number(p.anticiposTotal) || 0;
    if ((Number(p.anticiposTotal) || 0) > 0) r.anticiposDe.push({ codigo: p.codigoAnticipo || "", lista: p.anticipos || [] });
    if (sinTns[claveDocCxp(p.nombre)]) r.sinTns = true;
    r.busint += (Number(p.total) || 0) - (Number(p.anticiposTotal) || 0); // (2026-10-29) neto de anticipos a proveedores, como el "Gran TOTAL" de Busint
    r.vencido += (Number(p.dias0a30) || 0) + (Number(p.dias31a60) || 0) + (Number(p.dias61a90) || 0) + (Number(p.dias91mas) || 0);
    if (nit) porNit.set(nit, key);
    if (nk && !porNombre.has(nk)) porNombre.set(nk, key);
  });
  (tnsProveedores || []).forEach((p) => {
    const nit = baseNitCxp(p.nit);
    const nk = claveNombreCxpTns(p.nombre);
    const key = (nit && porNit.get(nit)) || porNombre.get(nk) || (nit ? `n:${nit}` : `m:${nk}`);
    if (!mapa.has(key)) mapa.set(key, { clave: key, nombre: p.nombre, nombreBusint: "", nombreTns: p.nombre, nit, busint: 0, vencido: 0, tns: 0, enBusint: false, enTns: false, facturasBusint: 0, anticipoBusint: 0, anticipoTns: 0, anticiposDe: [] });
    const r = mapa.get(key);
    r.tns += netoTnsCxp(p);
    r.c2205Tns = (r.c2205Tns || 0) + (p.c2205 || 0);
    r.c2335Tns = (r.c2335Tns || 0) + (p.c2335 || 0);
    r.anticipoTns += p.a1330 || 0;
    r.enTns = true;
    r.nombreTns = p.nombre;
    if (!r.nit) r.nit = nit;
  });
  const todas = [...mapa.values()].map((r) => {
    const dif = r.tns - r.busint;
    let estado;
    if (r.enBusint && r.enTns) estado = Math.abs(dif) < 1000 ? "cuadra" : "revisar";
    else if (r.enTns) estado = "solotns";
    else estado = r.sinTns ? "taller" : "solobusint";
    return { ...r, dif, estado };
  }).filter((r) => (r.estado === "solotns" ? Math.abs(r.tns) >= 1000 : r.estado === "solobusint" || r.estado === "taller" ? Math.abs(r.busint) >= 1 : true));
  return todas;
}
// (2026-11-24, a pedido de Fredy) Diagnóstico de cuentas por pagar (Indutex): lista, por tercero, TODAS las cuentas de pasivo de TNS
// (2100–2899) y los anticipos 1330, separando lo que ATLAS ya suma (2205 + 2335 − 1330) de lo que NO suma. Se puede cargar el informe
// «Cuentas por pagar edades» de TNS (xls/xlsx) para ponerlo al lado. Solo lee; no cambia ningún saldo de ATLAS.
function leerInformeEdadesCxp(filas) {
  // Cada fila del informe: nombre del tercero (primer texto que no es número ni fecha) y total (último número de la fila).
  const mapa = {};
  (filas || []).forEach((fila) => {
    const celdas = Array.isArray(fila) ? fila : [];
    const nombre = celdas.find((c) => typeof c === "string" && /[A-Za-zÁÉÍÓÚÑáéíóúñ]{3,}/.test(c) && !/^\s*(total|nit|tercero|nombre|fecha|corte)/i.test(c));
    const nums = celdas.map((c) => (typeof c === "number" ? c : NaN)).filter((n) => !Number.isNaN(n));
    if (!nombre || !nums.length) return;
    mapa[claveNombreCxpTns(nombre)] = { nombre: String(nombre).trim(), total: nums[nums.length - 1] };
  });
  return mapa;
}
function DiagnosticoCuentasCxp({ empresa, onCerrar }) {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);
  const [informe, setInforme] = useState(null); // { archivo, mapa }
  const [soloDif, setSoloDif] = useState(true);
  const [abiertoNit, setAbiertoNit] = useState(null);
  // (2026-11-24) Exploración del swagger de TNS: ¿existe el informe «Cuentas por pagar edades» como consulta? (solo lee)
  const [rutas, setRutas] = useState(null);
  const [buscandoRutas, setBuscandoRutas] = useState(false);
  const [palabrasRutas, setPalabrasRutas] = useState("pagar edad proveedor acreedor cxp compra");
  async function buscarRutas() {
    setBuscandoRutas(true);
    setError("");
    try {
      const r = await httpsCallable(functionsClient, "explorarRutasTNS", { timeout: 120000 })({ empresa, buscar: palabrasRutas });
      setRutas(r.data);
    } catch (err) {
      setError(err?.message || "No se pudo explorar el swagger de TNS.");
    } finally {
      setBuscandoRutas(false);
    }
  }
  async function traer() {
    setCargando(true);
    setError("");
    try {
      const r = await httpsCallable(functionsClient, "diagnosticarCuentasPorPagarTNS", { timeout: 300000 })({ empresa });
      setData(r.data);
    } catch (err) {
      setError(err?.message || "No se pudo traer el diagnóstico de cuentas.");
    } finally {
      setCargando(false);
    }
  }
  async function cargarInforme(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const filas = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
      const mapa = leerInformeEdadesCxp(filas);
      if (!Object.keys(mapa).length) { setError("No se reconoció ningún proveedor con valores en ese archivo."); return; }
      setError("");
      setInforme({ archivo: f.name, mapa });
    } catch (err) {
      setError(err?.message || "No se pudo leer el archivo.");
    }
  }
  const th = { textAlign: "right", padding: "8px 10px", fontSize: 11, color: C.slate, fontWeight: 700, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const td = { textAlign: "right", padding: "7px 10px", fontSize: 12.5, borderBottom: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums" };
  const filas = useMemo(() => {
    if (!data) return [];
    const usados = new Set();
    const lista = (data.terceros || []).map((t) => {
      const k = claveNombreCxpTns(t.nombre);
      const inf = informe?.mapa?.[k];
      if (inf) usados.add(k);
      return { ...t, informe: inf ? inf.total : null };
    });
    const sinTns = informe ? Object.entries(informe.mapa).filter(([k]) => !usados.has(k)).map(([k, v]) => ({ nit: "", nombre: v.nombre, netoAtlas: 0, otras: 0, total: 0, cuentas: [], informe: v.total, soloInforme: true })) : [];
    return [...lista, ...sinTns];
  }, [data, informe]);
  const visibles = filas.filter((t) => {
    if (!soloDif) return true;
    if (t.soloInforme) return Math.abs(t.informe || 0) >= 1000;
    return Math.abs(t.otras) >= 1000 || (t.informe !== null && Math.abs(t.informe - t.netoAtlas) >= 1000);
  });
  return (
    <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, padding: 14, marginBottom: 16 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: C.ink, flex: 1 }}>🔬 Diagnóstico de cuentas · {empresa === "indutex" ? "Indutex" : "Yanko"}</div>
        <Btn small onClick={traer} disabled={cargando}>{cargando ? "Consultando TNS..." : data ? "Volver a consultar" : "Consultar cuentas de TNS"}</Btn>
        <label style={{ display: "inline-block" }}>
          <input type="file" accept=".xls,.xlsx" onChange={cargarInforme} style={{ display: "none" }} />
          <span style={{ display: "inline-block", cursor: "pointer", fontSize: 12, fontWeight: 600, padding: "6px 12px", borderRadius: 8, border: `1px solid ${C.border}`, color: C.ink, background: C.white }}>
            📎 {informe ? "Cambiar informe de edades" : "Cargar informe de edades (opcional)"}
          </span>
        </label>
        <Btn small variant="secondary" onClick={onCerrar}>Cerrar</Btn>
      </div>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 10 }}>
        ATLAS suma solo las cuentas 2205, 2335 y los anticipos 1330. Aquí ves el saldo de TODAS las cuentas de pasivo por tercero para encontrar de qué cuenta sale lo que ATLAS no muestra. No cambia ningún saldo.
      </div>
      {error && <div style={{ padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12.5, fontWeight: 600, marginBottom: 10 }}>⚠ {error}</div>}
      <div style={{ border: `1px dashed ${C.border}`, borderRadius: 10, padding: "8px 12px", marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.ink }}>Buscar el informe de edades en TNS</div>
          <div style={{ flex: "1 1 220px" }}><FInput value={palabrasRutas} onChange={setPalabrasRutas} placeholder="Palabras: pagar, edad, proveedor…" /></div>
          <Btn small variant="secondary" onClick={buscarRutas} disabled={buscandoRutas}>{buscandoRutas ? "Buscando..." : "Buscar en TNS"}</Btn>
        </div>
        {rutas && (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 6 }}>
              {rutas.totalRutas} rutas en el API de TNS · {(rutas.rutas || []).length} coinciden con «{(rutas.palabras || []).join(" ")}»{(rutas.rutas || []).length === 0 ? ". Prueba con otras palabras (ej. «cartera», «vencimiento», «tercero»)." : "."}
            </div>
            <div style={{ maxHeight: 260, overflow: "auto", fontSize: 12 }}>
              {(rutas.rutas || []).map((r) => (
                <div key={r.ruta} style={{ padding: "4px 0", borderBottom: `1px solid ${C.border}` }}>
                  <div style={{ fontFamily: "monospace", fontWeight: 700, color: C.ink, wordBreak: "break-all" }}>{r.ruta}</div>
                  {r.metodos.map((m, i) => (
                    <div key={i} style={{ color: C.slate }}>
                      <b>{m.metodo}</b>{m.resumen ? ` · ${m.resumen}` : ""}{m.query.length ? ` · parámetros: ${m.query.join(", ")}` : ""}{m.cuerpo.length ? ` · cuerpo: ${m.cuerpo.join(", ")}` : ""}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            {(rutas.reportes || []).length > 0 && (
              <details style={{ marginTop: 8 }}>
                <summary style={{ fontSize: 12, fontWeight: 700, color: C.ink, cursor: "pointer" }}>Todos los reportes del API ({rutas.reportes.length})</summary>
                <div style={{ fontFamily: "monospace", fontSize: 11.5, color: C.slate, maxHeight: 200, overflow: "auto", marginTop: 4 }}>
                  {rutas.reportes.map((x) => <div key={x}>{x}</div>)}
                </div>
              </details>
            )}
          </div>
        )}
      </div>
      {data && (data.errores || []).length > 0 && (
        <div style={{ padding: "8px 12px", background: C.amberBg, color: C.ink, borderRadius: 8, fontSize: 12, marginBottom: 10 }}>
          <b>TNS no respondió algunos rangos</b> (los resultados pueden estar incompletos):
          {(data.errores || []).slice(0, 5).map((x, i) => <div key={i} style={{ color: C.slate }}>• {x}</div>)}
        </div>
      )}
      {informe && <div style={{ fontSize: 12, color: C.slate, marginBottom: 8 }}>Informe cargado: <b>{informe.archivo}</b> · {Object.keys(informe.mapa).length} terceros reconocidos (cruce por nombre).</div>}
      {data && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10, marginBottom: 12 }}>
            <KPI icon="📒" label="Lo que ATLAS suma (2205 + 2335 − 1330)" value={fmtMillCxp(data.totales?.netoAtlas || 0)} color={C.blue} bg={C.blueBg} />
            <KPI icon="❓" label="Otras cuentas de pasivo (ATLAS no las suma)" value={fmtMillCxp(data.totales?.otras || 0)} color={Math.abs(data.totales?.otras || 0) < 1000 ? C.green : C.amber} bg={Math.abs(data.totales?.otras || 0) < 1000 ? C.greenBg : C.amberBg} />
            <KPI icon="Σ" label="Total pasivos con terceros" value={fmtMillCxp(data.totales?.total || 0)} color={C.slate} bg={C.canvas} />
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.ink, marginBottom: 6 }}>Cuentas encontradas (corte {data.corte})</div>
          <div style={{ overflowX: "auto", marginBottom: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 520 }}>
              <thead>
                <tr style={{ background: C.canvas }}>
                  <th style={{ ...th, textAlign: "left" }}>Cuenta</th>
                  <th style={{ ...th, textAlign: "left" }}>¿ATLAS la suma?</th>
                  <th style={th}>Terceros</th>
                  <th style={th}>Saldo (se debe)</th>
                </tr>
              </thead>
              <tbody>
                {(data.cuentas || []).map((c) => (
                  <tr key={c.codigo} style={{ background: c.enAtlas ? undefined : C.amberBg }}>
                    <td style={{ ...td, textAlign: "left" }}><b>{c.codigo}</b> <span style={{ color: C.slate }}>{c.nombre}</span></td>
                    <td style={{ ...td, textAlign: "left", fontWeight: 700, color: c.enAtlas ? C.green : C.amber }}>{c.enAtlas ? "Sí" : "No"}</td>
                    <td style={td}>{c.terceros}</td>
                    <td style={{ ...td, fontWeight: 700 }}>{fmtCOP(c.total)}</td>
                  </tr>
                ))}
                {(data.cuentas || []).length === 0 && <tr><td colSpan={4} style={{ ...td, textAlign: "center", color: C.slate, padding: 20 }}>TNS no devolvió cuentas de pasivo con saldo.</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: C.ink, flex: 1 }}>Por tercero</div>
            <label style={{ fontSize: 12, color: C.slate }}>
              <input type="checkbox" checked={soloDif} onChange={(e) => setSoloDif(e.target.checked)} /> Solo con diferencia
            </label>
          </div>
          <div style={{ overflow: "auto", maxHeight: 460 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: informe ? 760 : 620 }}>
              <thead>
                <tr style={{ background: C.canvas }}>
                  <th style={{ ...th, textAlign: "left" }}>Tercero</th>
                  <th style={th}>ATLAS (2205+2335−1330)</th>
                  <th style={th}>Otras cuentas</th>
                  <th style={th}>Total TNS</th>
                  {informe && <th style={th}>Informe de edades</th>}
                  {informe && <th style={th}>Informe − ATLAS</th>}
                </tr>
              </thead>
              <tbody>
                {visibles.length === 0 && <tr><td colSpan={informe ? 6 : 4} style={{ ...td, textAlign: "center", color: C.slate, padding: 24 }}>{filas.length ? "Ningún tercero tiene diferencia." : "Sin terceros."}</td></tr>}
                {visibles.slice(0, 300).map((t, i) => {
                  const k = `${t.nit}|${t.nombre}|${i}`;
                  const ab = abiertoNit === k;
                  const dif = t.informe !== null && t.informe !== undefined ? t.informe - t.netoAtlas : null;
                  return (
                    <Fragment key={k}>
                      <tr onClick={() => t.cuentas.length && setAbiertoNit(ab ? null : k)} style={{ cursor: t.cuentas.length ? "pointer" : "default", background: ab ? C.canvas : undefined }}>
                        <td style={{ ...td, textAlign: "left", fontWeight: 600, color: C.ink }}>
                          {t.cuentas.length > 0 && <span style={{ display: "inline-block", transition: "transform 0.15s", transform: ab ? "rotate(90deg)" : "none", fontSize: 11, marginRight: 6, color: C.slate }}>›</span>}
                          {t.nombre || "(sin nombre)"}
                          {t.nit ? <span style={{ color: C.slate, fontSize: 11, fontWeight: 400 }}> · {t.nit}</span> : null}
                          {t.soloInforme && <span style={{ color: C.red, fontSize: 11, fontWeight: 600 }}> · solo en el informe</span>}
                        </td>
                        <td style={td}>{fmtCOP(t.netoAtlas)}</td>
                        <td style={{ ...td, fontWeight: 700, color: Math.abs(t.otras) >= 1000 ? C.amber : C.slate }}>{fmtCOP(t.otras)}</td>
                        <td style={td}>{fmtCOP(t.total)}</td>
                        {informe && <td style={td}>{t.informe !== null && t.informe !== undefined ? fmtCOP(t.informe) : "—"}</td>}
                        {informe && <td style={{ ...td, fontWeight: 700, color: dif === null ? C.slate : Math.abs(dif) < 1000 ? C.green : C.red }}>{dif === null ? "" : Math.abs(dif) < 1000 ? "cuadra" : fmtCOP(dif)}</td>}
                      </tr>
                      {ab && (
                        <tr>
                          <td colSpan={informe ? 6 : 4} style={{ padding: "6px 14px 12px", background: C.canvas, borderBottom: `1px solid ${C.border}` }}>
                            {t.cuentas.map((c) => (
                              <div key={c.codigo} style={{ display: "flex", gap: 10, fontSize: 12, padding: "2px 0" }}>
                                <span style={{ width: 70, fontWeight: 700, color: c.enAtlas ? C.green : C.amber }}>{c.codigo}</span>
                                <span style={{ flex: 1, color: C.slate }}>{c.nombre} · {c.enAtlas ? "ATLAS la suma" : "ATLAS NO la suma"}</span>
                                <span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{fmtCOP(c.aporte)}</span>
                              </div>
                            ))}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 11, color: C.slate, marginTop: 8 }}>
            Valores positivos = se le debe al tercero; negativos = saldo a favor nuestro (anticipos o pasivos con saldo débito). Si el informe de edades de TNS coincide con «Total TNS» y no con «ATLAS», la diferencia está en las cuentas marcadas «ATLAS NO la suma».
          </div>
        </>
      )}
      {!data && !cargando && !error && <div style={{ fontSize: 12, color: C.slate }}>Pulsa «Consultar cuentas de TNS» para traer las cuentas de pasivo de este corte.</div>}
    </div>
  );
}
function CuadreCxpView({ proveedoresBusint: proveedoresBusintProp, corteActivo, detalleFacturas, facturasGuardadas, onTraerBusint, cargandoBusint, plazos, onGuardarPlazo, prontoDias, onGuardarPronto, empresa, setEmpresa }) {
  // (2026-11-05, a pedido de Fredy) La empresa la elige el selector de la pantalla. Busint solo trae a Yanko: para Indutex
  // no hay con qué cruzar, así que se muestra solo lo que dice TNS (sin "Solo Busint", sin diferencia).
  const soloTns = empresa === "indutex";
  const proveedoresBusint = soloTns ? [] : proveedoresBusintProp;
  const [datos, setDatos] = useState({});
  const [cargando, setCargando] = useState("");
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [filtro, setFiltro] = useState("revisar");
  const [busqueda, setBusqueda] = useState("");
  const [enlaces, setEnlaces] = useState({});
  // Proveedores que NO se registran en TNS (talleres y personas): { claveDocCxp(nombre Busint): true }.
  const [sinTns, setSinTns] = useState({});
  const [historial, setHistorial] = useState([]);
  const [abierto, setAbierto] = useState(null); // clave de la fila con el detalle abierto
  const [movs, setMovs] = useState({}); // clave -> { cargando, error, data }
  const [soloCreditos, setSoloCreditos] = useState(true);
  const [verDiag, setVerDiag] = useState(false);
  // (2026-10-30) Revisión de anticipos de un proveedor (admin): clave de la fila -> { cargando, error, data }.
  const [revAnt, setRevAnt] = useState({});
  async function revisarAnticipos(fila) {
    const k = fila.clave;
    const lista = (fila.anticiposDe || []).flatMap((a) => a.lista || []);
    const codigo = (fila.anticiposDe || []).map((a) => a.codigo).find(Boolean);
    if (!codigo) { setRevAnt((m) => ({ ...m, [k]: { cargando: false, error: "Este corte no trae el código del proveedor: pulsa «Actualizar ambos» y vuelve a intentar.", data: null } })); return; }
    setRevAnt((m) => ({ ...m, [k]: { cargando: true, error: "", data: null } }));
    try {
      const r = await httpsCallable(functionsClient, "buscarAnticiposProveedorBusint", { timeout: 540000 })({
        codigo, detalleProveedor: true, max: 25,
        numeros: lista.map((a) => String(a.numero || "")).filter(Boolean),
        valores: lista.map((a) => Math.abs(Number(a.valor) || 0)).filter((v) => v > 0),
      });
      setRevAnt((m) => ({ ...m, [k]: { cargando: false, error: "", data: r.data } }));
    } catch (err) {
      setRevAnt((m) => ({ ...m, [k]: { cargando: false, error: err?.message || "No se pudo revisar.", data: null } }));
    }
  }
  useEffect(() => {
    const u1 = onSnapshot(doc(db, "contabilidad_cxp_enlaces", "main"), (snap) => { setEnlaces(snap.exists() ? snap.data()?.enlaces || {} : {}); setSinTns(snap.exists() ? snap.data()?.sinTns || {} : {}); }, () => {});
    const u2 = onSnapshot(collection(db, "contabilidad_cxp_cuadres"), (snap) => setHistorial(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), () => {});
    return () => {
      u1();
      u2();
    };
  }, []);
  async function traerTns(emp) {
    setCargando(emp);
    setError("");
    setMensaje("");
    try {
      const resp = await httpsCallable(functionsClient, "getCuentasPorPagarTNS", { timeout: 300000 })({ empresa: emp, acumulado: true });
      setDatos((d) => ({ ...d, [emp]: resp.data }));
      setEmpresa(emp);
    } catch (err) {
      setError(err?.message || "No se pudo traer las cuentas por pagar de TNS.");
    } finally {
      setCargando("");
    }
  }
  async function actualizarAmbos() {
    setError("");
    if (!soloTns) {
      try {
        await onTraerBusint();
      } catch (err) {
        /* el error de Busint ya se muestra arriba */
      }
    }
    await traerTns(empresa);
  }
  async function asociar(nombreBusint, nit) {
    await fsSave("contabilidad_cxp_enlaces", "main", { enlaces: { [claveDocCxp(nombreBusint)]: nit || "" } });
  }
  // Marca (o desmarca) proveedores como "no se registra en TNS" (talleres / personas). Se guarda una vez y vale para los próximos cortes.
  async function marcarSinTns(nombres, valor) {
    const mapa = {};
    nombres.forEach((n) => { mapa[claveDocCxp(n)] = !!valor; });
    await fsSave("contabilidad_cxp_enlaces", "main", { sinTns: mapa });
  }
  async function traerMovimientos(fila) {
    const k = fila.clave;
    setMovs((m) => ({ ...m, [k]: { cargando: true, error: "", data: null } }));
    try {
      const resp = await httpsCallable(functionsClient, "getMovimientosProveedorTNS", { timeout: 300000 })({ empresa, nit: fila.nit });
      setMovs((m) => ({ ...m, [k]: { cargando: false, error: "", data: resp.data } }));
    } catch (err) {
      setMovs((m) => ({ ...m, [k]: { cargando: false, error: err?.message || "No se pudieron traer los movimientos.", data: null } }));
    }
  }
  const d = datos[empresa];
  const conNit = (proveedoresBusint || []).filter((p) => baseNitCxp(p.nit)).length;
  // ---- cruce Busint / TNS ----
  let todas = [];
  let resumen = null;
  if (d) {
    todas = calcularCuadreCxp({ proveedoresBusint, tnsProveedores: d.proveedores, enlaces, sinTns });
    const suma = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
    const por = (e) => todas.filter((r) => r.estado === e);
    resumen = {
      totalTns: suma(todas, (r) => r.tns),
      // "Debe según Busint" NO incluye a los talleres/personas que no se registran en TNS: así la diferencia compara lo mismo.
      totalBusint: suma(todas.filter((r) => r.estado !== "taller"), (r) => r.busint),
      talleres: suma(por("taller"), (r) => r.busint),
      vencido: suma(todas, (r) => r.vencido),
      soloTns: suma(por("solotns"), (r) => r.tns),
      soloBusint: suma(por("solobusint"), (r) => r.busint),
      ambosDif: suma(por("revisar"), (r) => r.dif),
      n: { todos: todas.length, revisar: por("revisar").length, cuadra: por("cuadra").length, solotns: por("solotns").length, solobusint: por("solobusint").length, taller: por("taller").length },
      soloTnsLista: por("solotns").filter((r) => r.nit).sort((a, b) => b.tns - a.tns),
    };
    resumen.dif = resumen.totalTns - resumen.totalBusint;
  }
  let filas = todas;
  if (!soloTns && filtro !== "todos") filas = filas.filter((r) => r.estado === filtro);
  if (busqueda.trim()) {
    const q = normalizarTexto(busqueda);
    filas = filas.filter((x) => normalizarTexto(x.nombre).includes(q) || normalizarTexto(x.nombreTns).includes(q));
  }
  filas = [...filas].sort((a, b) => (soloTns ? b.tns - a.tns : Math.abs(b.dif) - Math.abs(a.dif) || b.busint - a.busint));
  async function guardarCuadre() {
    if (!d || !resumen || soloTns) return;
    const ahora = new Date();
    await fsSave("contabilidad_cxp_cuadres", `${empresa}_${ahora.getTime()}`, {
      empresa,
      traidoEn: ahora.toISOString(),
      corteTns: d.corte,
      corteBusint: corteActivo?.fechaCorte || "",
      totalTns: Math.round(resumen.totalTns),
      totalBusint: Math.round(resumen.totalBusint),
      diferencia: Math.round(resumen.dif),
      soloTns: Math.round(resumen.soloTns),
      soloBusint: Math.round(resumen.soloBusint),
      talleresNoTns: Math.round(resumen.talleres),
      ambosDif: Math.round(resumen.ambosDif),
      proveedoresConDiferencia: resumen.n.revisar + resumen.n.solotns + resumen.n.solobusint,
    });
    setMensaje("Cuadre guardado en el historial.");
  }
  const hist = historial.filter((h) => h.empresa === empresa).sort((a, b) => String(b.traidoEn).localeCompare(String(a.traidoEn))).slice(0, 6);
  const th = { textAlign: "right", padding: "8px 10px", fontSize: 11, color: C.slate, fontWeight: 700, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const td = { textAlign: "right", padding: "8px 10px", fontSize: 12.5, borderBottom: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums" };
  const selStyle = { padding: "6px 10px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 12, fontFamily: "inherit", background: C.white, color: C.ink };
  const chipEstado = {
    cuadra: ["Cuadra", C.green, C.greenBg],
    revisar: ["Revisar", C.amber, C.amberBg],
    solotns: ["Solo en TNS", C.blue, C.blueBg],
    solobusint: ["Solo en Busint", C.violet, C.violetBg],
    taller: ["Taller · no va en TNS", C.slate, C.canvas],
  };
  const chip = (texto, color, bg) => <span style={{ display: "inline-block", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, color, background: bg, whiteSpace: "nowrap" }}>{texto}</span>;
  function detalleDe(fila) {
    const g = facturasGuardadas?.[claveDocCxp(fila.nombreBusint)];
    const guardadas = g && g.corteId === corteActivo?.id ? g.facturas : null;
    const lista = guardadas || (detalleFacturas || {})[fila.nombreBusint] || null;
    const m = movs[fila.clave];
    const hoyISO = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
    const diasEntre = (aISO, bISO) => Math.round((new Date(`${bISO}T00:00:00Z`) - new Date(`${aISO}T00:00:00Z`)) / 86400000);
    // Plazo propio de este proveedor (días desde la emisión); 0 = sin definir.
    const plazo = plazoDeProveedorCxp(plazos, fila.nombreBusint);
    const venceTns = (f) => (plazo > 0 && f.fechaEmisionISO ? sumarDiasISOCxp(f.fechaEmisionISO, plazo) : null);
    // Pronto pago: días desde la emisión durante los que el proveedor respeta el descuento (0 = sin definir).
    const ppDias = Math.max(0, Number(prontoDias?.[claveDocCxp(fila.nombreBusint)]) || 0);
    const ppInfo = (f) => {
      if (!(ppDias > 0) || !(Number(f.descuento) > 0) || !f.fechaEmisionISO) return null;
      const hasta = sumarDiasISOCxp(f.fechaEmisionISO, ppDias);
      return { hasta, resta: difDiasISOCxp(hoyISO, hasta) };
    };
    const chipDias = (dias) => (dias > 0
      ? chip(`${dias} d vencida`, dias > 60 ? C.red : C.amber, dias > 60 ? C.redBg : C.amberBg)
      : <span style={{ color: C.slate, fontSize: 11 }}>{dias === 0 ? "vence hoy" : `en ${Math.abs(dias)} d`}</span>);
    let resumenF = null;
    if (lista && lista.length) {
      const sum = (f) => lista.reduce((t, x) => t + (Number(f(x)) || 0), 0);
      resumenF = {
        valor: sum((x) => x.facTotal),
        desc: sum((x) => x.descuento),
        saldo: sum((x) => x.saldo),
        vencBusint: lista.filter((x) => x.diasVencido > 0).reduce((t, x) => t + (Number(x.saldo) || 0), 0),
        vencPlazo: lista.filter((x) => venceTns(x) && venceTns(x) < hoyISO).reduce((t, x) => t + (Number(x.saldo) || 0), 0),
        hayEmision: lista.some((x) => x.fechaEmisionISO),
        hayValor: lista.some((x) => x.facTotal !== undefined),
        ppTiempo: lista.filter((x) => ppInfo(x) && ppInfo(x).resta >= 0).reduce((t, x) => t + (Number(x.descuento) || 0), 0),
        ppNTiempo: lista.filter((x) => ppInfo(x) && ppInfo(x).resta >= 0).length,
        ppPerdido: lista.filter((x) => ppInfo(x) && ppInfo(x).resta < 0).reduce((t, x) => t + (Number(x.descuento) || 0), 0),
        ppNPerdido: lista.filter((x) => ppInfo(x) && ppInfo(x).resta < 0).length,
      };
    }
    // Para marcar, entre los movimientos de TNS, cuáles son facturas que Busint tiene abiertas (se cruzan por los dígitos del número).
    const digitos = (v) => String(v || "").replace(/\D/g, "");
    const abiertasBusint = (lista || []).map((x) => digitos(x.nfact)).filter((x) => x.length >= 6);
    const enBusint = (f) => {
      const dd = digitos(`${f.documento} ${f.detalle || ""}`);
      return abiertasBusint.some((b) => dd.includes(b));
    };
    const resumenMov = !!m?.data?.resumenMensual;
    const filasMov = (m?.data?.filas || []).filter((f) => resumenMov || !soloCreditos || f.credito);
    // Facturas que TNS ya tiene (crédito) y Busint todavía no: la mercancía no se ha ingresado a inventario en Busint.
    // Se descartan las que ya tienen un pago (débito) por el mismo valor y las de hace más de 120 días.
    const isoTns = (t) => {
      const x = String(t || "");
      if (/^\d{4}-\d{2}-\d{2}/.test(x)) return x.slice(0, 10);
      const mm = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(x);
      return mm ? `${mm[3]}-${mm[2]}-${mm[1]}` : null;
    };
    const debitosLibres = (m?.data?.filas || []).filter((f) => f.debito > 0).map((f) => Math.round(f.debito));
    const pendientesTns = (resumenMov ? [] : (m?.data?.filas || [])).filter((f) => {
      if (!(f.credito > 0) || enBusint(f)) return false;
      const iso = isoTns(f.fecha);
      if (!iso || difDiasISOCxp(iso, hoyISO) > 120) return false;
      const k = debitosLibres.findIndex((v) => Math.abs(v - Math.round(f.credito)) <= 1);
      if (k >= 0) { debitosLibres.splice(k, 1); return false; }
      return true;
    }).map((f) => ({ ...f, iso: isoTns(f.fecha) }));
    const valorPendientesTns = pendientesTns.reduce((t, f) => t + f.credito, 0);
    // Estado de cuenta del proveedor (Excel y PDF): solo facturas abiertas de Busint, más los movimientos de TNS si ya se trajeron.
    const filasEstado = [...(lista || [])].sort((a, b) => (b.diasVencido || 0) - (a.diasVencido || 0)).map((f) => {
      const pi = ppInfo(f);
      return { nfact: f.nfact, emision: f.fechaEmisionISO || "", vence: f.fechaVctoISO || "", diasVenc: f.diasVencido || 0, valor: Number(f.facTotal) || 0, descuento: Number(f.descuento) || 0, saldo: Number(f.saldo) || 0, proHasta: pi ? pi.hasta : "", proEstado: pi ? (pi.resta >= 0 ? `faltan ${pi.resta} d` : `perdido hace ${-pi.resta} d`) : "" };
    });
    const resumenEstado = { valor: resumenF?.valor || 0, desc: resumenF?.desc || 0, saldo: resumenF?.saldo || 0, vencido: resumenF?.vencBusint || 0 };
    const nombreArchivoEstado = String(fila.nombreBusint || fila.nombre || "proveedor").replace(/[^A-Za-z0-9áéíóúñÁÉÍÓÚÑ]+/g, "_").slice(0, 40);
    async function descargarEstadoExcel() {
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();
      const cab = ["Factura", "Emitida", "Vence (Busint)", "Días vencida", "Valor", "Descuento", "% descuento", ...(ppDias > 0 ? ["Pronto pago hasta", "Estado pronto pago"] : []), "Saldo"];
      const aoa = [
        [`Estado de cuenta · ${fila.nombreBusint || fila.nombre}${fila.nit ? ` · NIT ${fila.nit}` : ""}`],
        [`Corte Busint: ${corteActivo?.fechaCorte || hoyISO} · Generado: ${hoyISO}`],
        [],
        cab,
        ...filasEstado.map((f) => [f.nfact, f.emision, f.vence, f.diasVenc > 0 ? f.diasVenc : 0, f.valor, f.descuento, f.valor > 0 && f.descuento > 0 ? Math.round((f.descuento / f.valor) * 10000) / 100 : 0, ...(ppDias > 0 ? [f.proHasta, f.proEstado] : []), f.saldo]),
        [],
        ["TOTAL", "", "", "", resumenEstado.valor, resumenEstado.desc, resumenEstado.valor > 0 ? Math.round((resumenEstado.desc / resumenEstado.valor) * 10000) / 100 : 0, ...(ppDias > 0 ? ["", ""] : []), resumenEstado.saldo],
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Facturas");
      const res = [
        ["Concepto", "Valor"],
        ["Valor de las facturas", resumenEstado.valor],
        ["Descuentos registrados en Busint (pronto pago y otros)", resumenEstado.desc],
        ["Saldo a pagar", resumenEstado.saldo],
        ["Vencido según Busint", resumenEstado.vencido],
        ...(ppDias > 0 ? [[`Pronto pago (${ppDias} días desde la emisión): aún a tiempo`, resumenF?.ppTiempo || 0], ["Pronto pago ya perdido", resumenF?.ppPerdido || 0]] : []),
        ...(plazo > 0 ? [[`Vencido según emisión + ${plazo} d`, resumenF?.vencPlazo || 0]] : []),
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(res), "Resumen");
      const movTns = (m?.data?.filas || []);
      if (movTns.length) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Fecha", "Documento", "Detalle", "Débito", "Crédito"], ...movTns.map((f) => [f.fecha, f.documento, f.detalle, Number(f.debito) || 0, Number(f.credito) || 0])]), "Movimientos TNS");
      }
      XLSX.writeFile(wb, `Estado_de_cuenta_${nombreArchivoEstado}_${hoyISO}.xlsx`);
    }
    function descargarEstadoPdf() {
      const ok = abrirImpresionCxp(estadoCuentaHTMLCxp({ proveedor: fila.nombreBusint || fila.nombre, nit: fila.nit, corte: corteActivo?.fechaCorte, hoy: hoyISO, filas: filasEstado, resumen: resumenEstado, conPronto: ppDias > 0 }), `Estado de cuenta ${fila.nombreBusint || fila.nombre}`);
      if (!ok) alert("El navegador bloqueó la ventana. Permite las ventanas emergentes para este sitio e inténtalo de nuevo.");
    }
    const ra = revAnt[fila.clave];
    const hayAnticipos = (fila.anticipoBusint || 0) > 0 || (fila.anticipoTns || 0) > 0;
    const pp = ra?.data?.porProveedor1330;
    return (
      <tr>
        <td colSpan={6} style={{ padding: "0 10px 14px", background: C.canvas, borderBottom: `1px solid ${C.border}` }}>
          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, display: "grid", gridTemplateColumns: "1fr", gap: 16 }}>
            {hayAnticipos && (
              <div style={{ border: `1px solid ${Math.abs((fila.anticipoBusint || 0) - (fila.anticipoTns || 0)) < 1000 ? C.green : C.red}55`, borderRadius: 10, padding: 10, background: C.canvas }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.ink, marginBottom: 4 }}>💸 Anticipos a proveedor (cuenta 1330)</div>
                <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 12, color: C.slate }}>
                  <span>Anticipos según Busint <b style={{ color: C.ink }}>{fmtCOP(fila.anticipoBusint || 0)}</b></span>
                  <span>Anticipos según TNS (1330) <b style={{ color: C.ink }}>{fmtCOP(fila.anticipoTns || 0)}</b></span>
                  <span>Diferencia <b style={{ color: Math.abs((fila.anticipoBusint || 0) - (fila.anticipoTns || 0)) < 1000 ? C.green : C.red }}>{fmtCOP((fila.anticipoBusint || 0) - (fila.anticipoTns || 0))}</b></span>
                </div>
                <div style={{ fontSize: 11, color: C.slate, marginTop: 4 }}>
                  Busint: facturas {fmtCOP(fila.facturasBusint || 0)} − anticipos {fmtCOP(fila.anticipoBusint || 0)} · TNS: 2205 {fmtCOP(fila.c2205Tns || 0)} + 2335 {fmtCOP(fila.c2335Tns || 0)} − 1330 {fmtCOP(fila.anticipoTns || 0)}
                </div>
                {(fila.anticipoBusint || 0) > 0 && (
                  <div style={{ marginTop: 6, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <button type="button" disabled={ra?.cargando} onClick={() => revisarAnticipos(fila)} style={{ padding: "5px 11px", borderRadius: 8, border: `1.5px solid ${C.blue}`, background: C.blueBg, color: C.blue, fontWeight: 700, fontSize: 11, cursor: ra?.cargando ? "wait" : "pointer", fontFamily: "inherit" }}>
                      {ra?.cargando ? "Revisando en Busint… (puede tardar un par de minutos)" : "🔎 Revisar anticipos de este proveedor"}
                    </button>
                    {ra?.data && (
                      <button type="button" onClick={() => { try { navigator.clipboard.writeText(JSON.stringify(ra.data, null, 1)); } catch (e) { /* sin portapapeles */ } }} style={{ background: "none", border: "none", color: C.blue, cursor: "pointer", fontSize: 11, fontWeight: 700, fontFamily: "inherit" }}>Copiar resultado</button>
                    )}
                  </div>
                )}
                {ra?.error && <div style={{ marginTop: 6, fontSize: 12, color: C.red, fontWeight: 600 }}>⚠ {ra.error}</div>}
                {ra?.data && (
                  <div style={{ marginTop: 8 }}>
                    {pp && (
                      <div style={{ fontSize: 12, color: C.slate, marginBottom: 6 }}>
                        En Busint, la cuenta 1330 de este proveedor tiene {fmtNum(pp.totalFilas1330)} fila(s) y su saldo neto (débito − crédito) es <b style={{ color: C.ink }}>{fmtCOP(pp.netoTotal1330)}</b>.
                        Pagos con saldo en 1330: {(pp.netoPorPago || []).slice(0, 12).map((x) => `${x.npago} · ${x.fecha || "s/f"} · ${fmtCOP(x.neto)}`).join("  |  ") || "ninguno"}.
                      </div>
                    )}
                    <div style={{ fontSize: 12, color: C.slate, marginBottom: 6 }}>
                      Tablas con coincidencias: {(ra.data.resultados || []).filter((t) => t.coincidencias > 0).map((t) => `${t.tabla} (${t.coincidencias})`).join(" · ") || "ninguna"}
                    </div>
                    {ra.data.documentosRelacionados && (
                      <div style={{ fontSize: 12, color: C.slate, marginBottom: 6 }}>
                        Documentos de pago que mencionan estos anticipos: {["cxp-pagos detalles", "cxp-pagosotros detalles", "cxp-pagos detallesesp", "cxp-pagos"].map((t) => `${t} (${ra.data.documentosRelacionados[t]?.coincidencias ?? 0})`).join(" · ")}
                      </div>
                    )}
                    <pre style={{ maxHeight: 280, overflow: "auto", background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, fontSize: 10 }}>{JSON.stringify(ra.data, null, 1)}</pre>
                  </div>
                )}
              </div>
            )}
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.ink }}>Facturas abiertas en Busint, con emisión y vencimiento</div>
                {fila.enBusint && onGuardarPlazo && (
                  <label style={{ fontSize: 12, color: C.slate, display: "inline-flex", alignItems: "center", gap: 4 }} title="Días que este proveedor da desde la emisión. Con el plazo, el vencimiento de sus facturas se calcula como emisión + plazo.">
                    Plazo de este proveedor
                    <input
                      key={`${fila.nombreBusint}-${plazo}`}
                      type="number"
                      min="0"
                      max="365"
                      defaultValue={plazo || ""}
                      placeholder="—"
                      onBlur={(e) => {
                        const n = Math.max(0, Math.min(365, Math.round(Number(e.target.value) || 0)));
                        if (n !== plazo) onGuardarPlazo(fila.nombreBusint, n);
                      }}
                      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                      style={{ ...selStyle, width: 58, padding: "4px 6px" }}
                    />
                    días
                  </label>
                )}
                {fila.enBusint && onGuardarPronto && (
                  <label style={{ fontSize: 12, color: C.slate, display: "inline-flex", alignItems: "center", gap: 4 }} title="Días desde la emisión durante los que el proveedor respeta el descuento de pronto pago. Con eso se ve hasta cuándo conviene pagar cada factura.">
                    Pronto pago: pagar en
                    <input
                      key={`pp-${fila.nombreBusint}-${ppDias}`}
                      type="number"
                      min="0"
                      max="365"
                      defaultValue={ppDias || ""}
                      placeholder="—"
                      onBlur={(e) => {
                        const n = Math.max(0, Math.min(365, Math.round(Number(e.target.value) || 0)));
                        if (n !== ppDias) onGuardarPronto(fila.nombreBusint, n);
                      }}
                      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                      style={{ ...selStyle, width: 58, padding: "4px 6px" }}
                    />
                    días de la emisión
                  </label>
                )}
                {fila.enBusint && lista && lista.length > 0 && (
                  <span style={{ display: "inline-flex", gap: 8, marginLeft: "auto" }}>
                    <Btn small onClick={descargarEstadoExcel}>⬇ Estado de cuenta (Excel)</Btn>
                    <Btn small variant="secondary" onClick={descargarEstadoPdf}>⬇ Estado de cuenta (PDF)</Btn>
                  </span>
                )}
              </div>
              {!fila.enBusint ? (
                <div style={{ fontSize: 12, color: C.slate }}>Este proveedor no está en el corte de Busint.</div>
              ) : !lista ? (
                <div style={{ fontSize: 12, color: C.slate }}>Todavía no hay facturas guardadas de este corte. Pulsa "Actualizar ambos" para traerlas.</div>
              ) : lista.length === 0 ? (
                <div style={{ fontSize: 12, color: C.slate }}>Sin facturas abiertas.</div>
              ) : (
                <>
                  {resumenF && (
                    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: C.slate, marginBottom: 8 }}>
                      {resumenF.hayValor && <span>Valor de las facturas <b style={{ color: C.ink }}>{fmtCOP(resumenF.valor)}</b></span>}
                      {resumenF.hayValor && <span>Descuentos (pronto pago y otros) <b style={{ color: C.green }}>{fmtCOP(resumenF.desc)}</b>{resumenF.valor > 0 && resumenF.desc > 0 ? <span> · {((resumenF.desc / resumenF.valor) * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })} % del valor</span> : null}</span>}
                      {resumenF.desc > 0 && ppDias > 0 && <span>Pronto pago aún a tiempo <b style={{ color: C.amber }}>{fmtCOP(resumenF.ppTiempo)}</b> ({resumenF.ppNTiempo})</span>}
                      {resumenF.desc > 0 && ppDias > 0 && <span>Pronto pago ya perdido <b style={{ color: C.red }}>{fmtCOP(resumenF.ppPerdido)}</b> ({resumenF.ppNPerdido})</span>}
                      {resumenF.desc > 0 && !(ppDias > 0) && fila.enBusint && onGuardarPronto && <span style={{ fontStyle: "italic" }}>Escribe los días de pronto pago de este proveedor para ver hasta cuándo conviene pagar.</span>}
                      <span>Saldo <b style={{ color: C.ink }}>{fmtCOP(resumenF.saldo)}</b></span>
                      <span>Vencido según Busint <b style={{ color: C.red }}>{fmtCOP(resumenF.vencBusint)}</b></span>
                      {resumenF.hayEmision && plazo > 0 && <span>Vencido según emisión + {plazo} d <b style={{ color: C.red }}>{fmtCOP(resumenF.vencPlazo)}</b></span>}
                    </div>
                  )}
                  <div style={{ overflowX: "auto", maxHeight: 300, overflowY: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 860 }}>
                      <thead>
                        <tr>
                          <th style={{ ...th, textAlign: "left" }}>Factura</th>
                          <th style={th}>Emitida</th>
                          <th style={th}>Vence (Busint)</th>
                          <th style={th}>{plazo > 0 ? `Vence (emisión + ${plazo} d)` : "Vence (plazo sin definir)"}</th>
                          <th style={th}>Valor</th>
                          <th style={th}>Descuento</th>
                          <th style={th}>% desc.</th>
                          {ppDias > 0 && <th style={th}>{`Pronto pago hasta (${ppDias} d)`}</th>}
                          <th style={th}>Saldo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...lista].sort((a, b) => (b.diasVencido || 0) - (a.diasVencido || 0)).map((f, i) => {
                          const vt = venceTns(f);
                          return (
                            <tr key={i}>
                              <td style={{ ...td, textAlign: "left" }}>{f.nfact}</td>
                              <td style={td}>{f.fechaEmisionISO || "—"}</td>
                              <td style={td}>
                                <div>{f.fechaVctoISO || "—"}</div>
                                {f.fechaVctoISO && chipDias(f.diasVencido || 0)}
                              </td>
                              <td style={td}>
                                <div>{vt || "—"}</div>
                                {vt && chipDias(diasEntre(vt, hoyISO))}
                              </td>
                              <td style={td}>{f.facTotal !== undefined ? fmtCOP(f.facTotal) : "—"}</td>
                              <td style={{ ...td, color: f.descuento > 0 ? C.green : C.slate }}>{f.descuento > 0 ? fmtCOP(f.descuento) : "—"}</td>
                              <td style={{ ...td, color: C.slate }}>{f.descuento > 0 && f.facTotal > 0 ? `${((f.descuento / f.facTotal) * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })} %` : "—"}</td>
                              {ppDias > 0 && (() => {
                                const pi = ppInfo(f);
                                return (
                                  <td style={td}>
                                    {pi ? (
                                      <>
                                        <div>{pi.hasta}</div>
                                        {pi.resta >= 0 ? chip(pi.resta === 0 ? "vence hoy" : `faltan ${pi.resta} d`, pi.resta <= 3 ? C.amber : C.green, pi.resta <= 3 ? C.amberBg : C.greenBg) : chip(`perdido hace ${-pi.resta} d`, C.red, C.redBg)}
                                      </>
                                    ) : "—"}
                                  </td>
                                );
                              })()}
                              <td style={{ ...td, fontWeight: 700 }}>{fmtCOP(f.saldo)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {!resumenF.hayEmision && <div style={{ fontSize: 11, color: C.slate, marginTop: 6 }}>Las fechas de emisión llegan con el próximo "Actualizar ambos".</div>}
                </>
              )}
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.ink, flex: 1 }}>Movimientos en TNS (este año)</div>
                {m?.data && (m.data.filas || []).length > 0 && !resumenMov && (
                  <label style={{ fontSize: 12, color: C.slate }}>
                    <input type="checkbox" checked={soloCreditos} onChange={(e) => setSoloCreditos(e.target.checked)} /> Solo facturas (créditos)
                  </label>
                )}
                {fila.enTns && baseNitCxp(fila.nit) && (
                  <Btn small variant="secondary" onClick={() => traerMovimientos(fila)} disabled={!!m?.cargando}>
                    {m?.cargando ? "Consultando..." : m?.data ? "Actualizar" : "Traer movimientos"}
                  </Btn>
                )}
              </div>
              {!fila.enTns && <div style={{ fontSize: 12, color: C.slate }}>Este proveedor no tiene saldo en TNS.</div>}
              {m?.error && <div style={{ fontSize: 12, color: C.red, fontWeight: 600 }}>⚠ {m.error}</div>}
              {m?.data && resumenMov && (
                <div style={{ background: C.amberBg, border: `1px solid ${C.amber}55`, borderRadius: 10, padding: "8px 12px", marginBottom: 10, fontSize: 12, color: C.ink }}>
                  El Libro Auxiliar de TNS no respondió, así que aquí ves un <b>resumen por mes</b> (débitos, créditos y saldo de cada cuenta) sacado del Balance de Comprobación. No son facturas sueltas: sirve para ver en qué mes se movió el saldo.
                </div>
              )}
              {m?.data && !resumenMov && (m.data.filas || []).length > 0 && (
                <div style={{ background: pendientesTns.length ? C.amberBg : C.canvas, border: `1px solid ${pendientesTns.length ? C.amber : C.border}55`, borderRadius: 10, padding: "8px 12px", marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: C.ink }}>
                    {pendientesTns.length
                      ? `Facturas que TNS tiene y Busint aún no: ${pendientesTns.length} · ${fmtCOP(valorPendientesTns)}`
                      : "No hay facturas recientes de TNS sin ingresar a Busint (últimos 120 días)."}
                  </div>
                  {pendientesTns.length > 0 && (
                    <>
                      <div style={{ overflowX: "auto", marginTop: 6 }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 460 }}>
                          <thead>
                            <tr>
                              <th style={{ ...th, textAlign: "left" }}>Emisión en TNS</th>
                              <th style={{ ...th, textAlign: "left" }}>Documento</th>
                              <th style={th}>Valor</th>
                              <th style={th}>Esperando en Busint</th>
                              {plazo > 0 && <th style={th}>{`Vence (emisión + ${plazo} d)`}</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {pendientesTns.map((f, i) => (
                              <tr key={i}>
                                <td style={{ ...td, textAlign: "left" }}>{f.iso}</td>
                                <td style={{ ...td, textAlign: "left" }}>{f.documento}</td>
                                <td style={{ ...td, fontWeight: 700 }}>{fmtCOP(f.credito)}</td>
                                <td style={{ ...td, color: difDiasISOCxp(f.iso, hoyISO) > 15 ? C.red : C.slate }}>{difDiasISOCxp(f.iso, hoyISO)} días</td>
                                {plazo > 0 && <td style={td}>{sumarDiasISOCxp(f.iso, plazo)}</td>}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div style={{ fontSize: 11, color: C.slate, marginTop: 6 }}>
                        Son créditos de TNS que no aparecen entre las facturas abiertas de Busint y no tienen un pago por el mismo valor. Normalmente es mercancía que aún no se ha ingresado a Busint; si no, revisa si la factura se pagó o se registró con otro número.
                      </div>
                    </>
                  )}
                </div>
              )}
              {m?.data && (m.data.filas || []).length > 0 && (
                <div style={{ overflowX: "auto", maxHeight: 300, overflowY: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
                    <thead>
                      <tr>
                        <th style={{ ...th, textAlign: "left" }}>Fecha</th>
                        <th style={{ ...th, textAlign: "left" }}>Documento</th>
                        <th style={{ ...th, textAlign: "left" }}>Detalle</th>
                        <th style={th}>Débito</th>
                        <th style={th}>Crédito</th>
                        <th style={{ ...th, textAlign: "center" }} title="Si es una factura que Busint tiene abierta">En Busint</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filasMov.map((f, i) => (
                        <tr key={i} title={f.cuenta} style={f.esSaldoInicial ? { background: C.greenBg } : undefined}>
                          <td style={{ ...td, textAlign: "left" }}>{f.fecha}</td>
                          <td style={{ ...td, textAlign: "left", fontWeight: f.esSaldoInicial ? 700 : undefined }}>{f.documento}</td>
                          <td style={{ ...td, textAlign: "left", maxWidth: 260, whiteSpace: "normal", color: C.slate }}>{f.detalle}</td>
                          <td style={td}>{f.debito ? fmtCOP(f.debito) : ""}</td>
                          <td style={td}>{f.credito ? fmtCOP(f.credito) : ""}</td>
                          <td style={{ ...td, textAlign: "center" }}>{f.credito && !resumenMov ? (enBusint(f) ? <span style={{ color: C.green, fontWeight: 700 }}>✓ abierta</span> : <span style={{ color: C.slate }}>—</span>) : ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div style={{ fontSize: 11, color: C.slate, marginTop: 6 }}>
                    Una factura de TNS con "—" puede estar ya pagada en los dos sistemas, o pagada en uno y abierta en el otro: mira si tiene un pago (débito) por el mismo valor.
                  </div>
                </div>
              )}
              {m?.data && resumenMov && (() => {
                // Cuadre del resumen de TNS contra Busint (2026-12-14): saldo al 1 de enero + créditos − débitos = lo que TNS dice que se debe hoy.
                const filasRes = m.data.filas || [];
                const ultimaPorCuenta = new Map();
                filasRes.forEach((f) => { const k = `${f.sucursal}|${f.cuenta}`; if (!f.esSaldoInicial && !ultimaPorCuenta.has(k)) ultimaPorCuenta.set(k, f); });
                const seDebeTns = -[...ultimaPorCuenta.values()].reduce((t, f) => t + (Number(f.saldo) || 0), 0);
                const creditos = filasRes.filter((f) => !f.esSaldoInicial).reduce((t, f) => t + (Number(f.credito) || 0), 0);
                const debitos = filasRes.filter((f) => !f.esSaldoInicial).reduce((t, f) => t + (Number(f.debito) || 0), 0);
                const si = m.data.saldoInicial;
                const detTec = si ? (
                  <div style={{ padding: "6px 12px", fontSize: 10.5, color: C.slate, lineHeight: 1.5, borderTop: `1px solid ${C.border}`, fontFamily: "monospace", wordBreak: "break-word" }}>
                    Detalle técnico · función {si.version ? `v${si.version}` : "versión anterior (falta publicar la función getMovimientosProveedorTNS)"}
                    {(Array.isArray(si.diagnostico) ? si.diagnostico : []).map((x, i) => <div key={i}>{x}</div>)}
                  </div>
                ) : null;
                const busint = resumenF ? resumenF.saldo : null;
                const hayBusint = busint !== null && busint !== undefined;
                const dif = hayBusint ? busint - seDebeTns : 0;
                const cuadra = hayBusint && Math.abs(dif) <= 1;
                const filaCuadre = (txt, val, extra) => (
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 12px", borderBottom: `1px solid ${C.border}`, ...extra }}>
                    <span>{txt}</span><span style={{ fontWeight: 700 }}>{val}</span>
                  </div>
                );
                if (si && si.disponible) {
                  return (
                    <div style={{ marginTop: 10, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", fontSize: 12, color: C.ink }}>
                      {filaCuadre(si.sinHallazgo ? "Saldo al 1 de enero (TNS no trajo a este proveedor)" : "Saldo al 1 de enero (lo que ya se debía)", fmtCOP(si.seDebe), si.sinHallazgo ? { background: C.amberBg, color: C.amber } : undefined)}
                      {filaCuadre("+ Créditos del año (facturas)", fmtCOP(creditos))}
                      {filaCuadre("− Débitos del año (pagos)", `−${fmtCOP(debitos)}`)}
                      {filaCuadre("Se debe hoy según TNS", fmtCOP(seDebeTns), { background: C.canvas, fontWeight: 800 })}
                      {hayBusint && (cuadra
                        ? filaCuadre(`✓ Cuadra con Busint (${fmtCOP(busint)})`, "Diferencia $0", { background: C.greenBg, color: C.green, borderBottom: "none", fontWeight: 800 })
                        : filaCuadre(`Busint dice ${fmtCOP(busint)}`, `Diferencia ${fmtCOP(Math.abs(dif))}`, { background: C.amberBg, color: C.amber, borderBottom: "none", fontWeight: 800 }))}
                      {si.origen === "acumulado" && (
                        <div style={{ padding: "6px 12px", fontSize: 11, color: C.slate, lineHeight: 1.5, borderTop: `1px solid ${C.border}` }}>
                          <b>Saldo al 1 de enero calculado con el acumulado de TNS:</b> el cierre del año anterior llegó en $0, así que se tomó el saldo de hoy según TNS y se le quitó lo movido este año. Si no cuadra con Busint, la diferencia viene de la contabilidad anterior a este año.
                        </div>
                      )}
                      {si.sinHallazgo && (
                        <div style={{ padding: "6px 12px", fontSize: 11, color: C.slate, lineHeight: 1.5, borderTop: `1px solid ${C.border}` }}>
                          <b>Ojo:</b> TNS respondió el balance del año anterior pero sin este proveedor (se probó con 5 años y con solo el año anterior). Si de verdad se le debía algo al empezar el año, ese saldo no llegó y el $0 de arriba no es real: compáralo con el Libro Auxiliar de TNS.
                        </div>
                      )}
                      {detTec}
                    </div>
                  );
                }
                // El saldo del año anterior no se pudo traer: se dice por qué (lo que respondió TNS) para no quedarse adivinando.
                const motivos = (si && Array.isArray(si.motivos)) ? si.motivos : [];
                const avisoMotivo = si ? (
                  <div style={{ marginTop: 6, fontSize: 11, color: C.slate, lineHeight: 1.5 }}>
                    <b>Por qué no se pudo:</b> {motivos.length ? "TNS no devolvió el saldo del año anterior." : "TNS no devolvió el saldo del año anterior (sin mensaje de error)."}
                    {motivos.map((x, i) => <div key={i} style={{ fontFamily: "monospace", wordBreak: "break-word" }}>{x}</div>)}
                    {detTec}
                  </div>
                ) : null;
                if (!hayBusint) return si ? <div style={{ marginTop: 10, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 12px", fontSize: 12, color: C.ink }}><b>Sin el saldo al 1 de enero.</b> Los saldos de arriba empiezan en cero porque TNS no entregó lo que ya se debía al empezar el año.{avisoMotivo}</div> : null;
                const debitoIgual = !cuadra ? filasRes.find((f) => !f.esSaldoInicial && f.debito > 0 && Math.abs(f.debito - Math.abs(dif)) <= 1) : null;
                return (
                  <div style={{ marginTop: 10, background: cuadra ? C.greenBg : C.canvas, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 12px", fontSize: 12, color: C.ink, lineHeight: 1.55 }}>
                    <b>TNS no entregó el saldo al 1 de enero.</b>{" "}
                    {cuadra
                      ? "El resumen cuadra con Busint."
                      : <>Por eso el total de este resumen ({fmtCOP(seDebeTns)}) no se puede comparar directo con Busint ({fmtCOP(busint)}). Diferencia: <b>{fmtCOP(Math.abs(dif))}</b>.{" "}
                        {debitoIgual
                          ? <>Es igual al débito del {debitoIgual.fecha}: es muy probable que ese pago haya cubierto facturas del año anterior que ya se debían al empezar el año. Para confirmarlo, revisa en Busint «Movimientos del proveedor» → Abonos.</>
                          : "No coincide con un solo débito: puede ser varios pagos o facturas que un sistema tiene y el otro no."}</>}
                    {avisoMotivo}
                  </div>
                );
              })()}
              {m?.data && (m.data.filas || []).length === 0 && (
                <div style={{ fontSize: 12, color: C.slate }}>
                  TNS respondió pero no se reconocieron movimientos. Esto es lo que contestó (mándame una captura):
                  <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, maxHeight: 160, overflow: "auto" }}>
                    {`Campos que pide TNS: ${(m.data.esquema?.campos || []).join(", ") || "(no se pudo leer)"}\nEnviado: ${JSON.stringify(m.data.enviado)}\n${m.data.muestraCruda || ""}`}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </td>
      </tr>
    );
  }
  const fechaBusint = corteActivo ? `${corteActivo.fechaCorte}${corteActivo.creadoEn ? ` · ${new Date(corteActivo.creadoEn).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}` : ""}` : "";
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <Btn onClick={actualizarAmbos} disabled={!!cargando || !!cargandoBusint}>
          {cargando || cargandoBusint ? "Actualizando..." : soloTns ? "🔄 Actualizar TNS" : "🔄 Actualizar ambos"}
        </Btn>
        <Btn small variant={empresa === "yanko" ? "primary" : "secondary"} onClick={() => (datos.yanko ? setEmpresa("yanko") : traerTns("yanko"))} disabled={!!cargando}>
          {cargando === "yanko" ? "Consultando TNS..." : "Yanko"}
        </Btn>
        <Btn small variant={empresa === "indutex" ? "primary" : "secondary"} onClick={() => (datos.indutex ? setEmpresa("indutex") : traerTns("indutex"))} disabled={!!cargando}>
          {cargando === "indutex" ? "Consultando TNS..." : "Indutex"}
        </Btn>
        {d && <Btn small variant="secondary" onClick={() => traerTns(empresa)} disabled={!!cargando}>Volver a traer TNS</Btn>}
        {soloTns && <Btn small variant={verDiag ? "primary" : "secondary"} onClick={() => setVerDiag((v) => !v)}>🔬 Diagnóstico de cuentas</Btn>}
        <span style={{ fontSize: 12, color: C.slate }}>
          {soloTns ? "Indutex · solo TNS (no tiene Busint)" : `Busint ${fechaBusint || "sin corte"}`}{d ? ` · TNS ${d.corte} (sucursales ${(d.sucursales || []).join(", ")})` : ""}
        </span>
      </div>
      {soloTns && (
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 12 }}>
          Indutex se maneja solo en TNS: aquí ves lo que Indutex debe por proveedor (2205 + 2335 − anticipos 1330). No hay Busint de Indutex, así que no hay cuadre ni diferencia.
        </div>
      )}
      <div style={{ display: soloTns ? "none" : undefined, fontSize: 12, color: conNit ? C.slate : C.red, marginBottom: 12 }}>
        {conNit
          ? `${conNit} de ${(proveedoresBusint || []).length} proveedores del corte de Busint traen NIT${corteActivo?.campoNit ? ` (columna ${corteActivo.campoNit})` : ""}; los demás se cruzan por nombre o se asocian a mano.`
          : "Este corte de Busint no trae NIT de proveedores (se cruza solo por nombre). Pulsa \"Actualizar ambos\" para actualizarlo."}
        {corteActivo?.campoEmision ? ` Fecha de emisión tomada de la columna ${corteActivo.campoEmision} de Busint.` : ""}
        {` Vencimiento = emisión + plazo del proveedor en ${(proveedoresBusint || []).filter((p) => p.plazoAplicado).length} proveedores; el resto usa las fechas de Busint (plazos en "⏱ Plazos de pago").`}
      </div>
      {soloTns && verDiag && <DiagnosticoCuentasCxp empresa={empresa} onCerrar={() => setVerDiag(false)} />}
      {error && <div style={{ padding: "10px 14px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>⚠ {error}</div>}
      {d && d.acumuladoPedido && !d.acumulado && (
        <div style={{ padding: "8px 12px", background: C.amberBg, border: `1px solid ${C.amber}55`, color: C.ink, borderRadius: 8, fontSize: 12, marginBottom: 12 }}>
          <b>Saldos solo de este año.</b> TNS no entregó el acumulado de años anteriores, así que estos saldos empiezan el 1 de enero y pueden no incluir lo que ya se debía al empezar el año.
          {d.motivoAcumulado ? <span style={{ color: C.slate }}> Respuesta de TNS: {d.motivoAcumulado}</span> : null}
        </div>
      )}
      {mensaje && <div style={{ color: C.green, fontSize: 13, fontWeight: 600, marginBottom: 10 }}>✓ {mensaje}</div>}
      {!d ? (
        <div style={{ textAlign: "center", padding: 40, color: C.slate, fontSize: 14 }}>
          Pulsa "Actualizar ambos" (o elige Yanko o Indutex) para traer lo que debe TNS y compararlo con el corte de Busint.
        </div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 18 }}>
            {!soloTns && <KPI icon="🧾" label="Debe según Busint" value={fmtMillCxp(resumen.totalBusint)} color={C.violet} bg={C.violetBg} />}
            <KPI icon="📒" label={`Debe según TNS (2205 + 2335 − anticipos 1330)`} value={fmtMillCxp(resumen.totalTns)} color={C.blue} bg={C.blueBg} />
            {!soloTns && <KPI icon="⚖" label="Diferencia (TNS − Busint)" value={fmtMillCxp(resumen.dif)} color={Math.abs(resumen.dif) < 1000 ? C.green : C.red} bg={Math.abs(resumen.dif) < 1000 ? C.greenBg : C.redBg} sub={`Solo TNS ${fmtMillCxp(resumen.soloTns)} · solo Busint ${fmtMillCxp(-resumen.soloBusint)} · ambos ${fmtMillCxp(resumen.ambosDif)}`} />}
            {resumen.n.taller > 0 && <KPI icon="🧵" label="Talleres y personas (no van en TNS)" value={fmtMillCxp(resumen.talleres)} color={C.slate} bg={C.canvas} sub={`${resumen.n.taller} proveedores, fuera de la diferencia`} />}
            {soloTns && <KPI icon="🏢" label="Proveedores con saldo en TNS" value={String(resumen.n.todos)} color={C.slate} bg={C.canvas} />}
            {!soloTns && <KPI icon="⚠" label="Vencido (con plazo propio donde hay)" value={fmtMillCxp(resumen.vencido)} color={C.amber} bg={C.amberBg} />}
          </div>
          <FranjaVencimientosCxp proveedores={proveedoresBusint} fechaCorte={corteActivo?.fechaCorte} nPlazo={(proveedoresBusint || []).filter((p) => p.plazoAplicado).length} nTotal={(proveedoresBusint || []).length} />
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
            <div style={{ width: 220 }}>
              <FInput value={busqueda} onChange={setBusqueda} placeholder="Buscar proveedor..." icon="🔍" />
            </div>
            {[["todos", `Todos ${resumen.n.todos}`], ["revisar", `Revisar ${resumen.n.revisar}`], ["cuadra", `Cuadran ${resumen.n.cuadra}`], ["solotns", `Solo TNS ${resumen.n.solotns}`], ["solobusint", `Solo Busint ${resumen.n.solobusint}`], ["taller", `Talleres ${resumen.n.taller}`]].filter(([k]) => !soloTns || k === "todos").map(([k, label]) => (
              <Btn key={k} small variant={filtro === k ? "primary" : "secondary"} onClick={() => setFiltro(k)}>{label}</Btn>
            ))}
            <div style={{ flex: 1 }} />
            {filtro === "solobusint" && filas.length > 0 && (
              <Btn
                small
                variant="secondary"
                onClick={() => {
                  if (window.confirm(`¿Marcar los ${filas.length} proveedores visibles como talleres/personas que no se registran en TNS? Podrás desmarcarlos uno por uno.`)) marcarSinTns(filas.map((x) => x.nombreBusint), true);
                }}
                title="Marca como taller todos los de esta lista (usa el buscador para acotarla)"
              >
                🧵 Marcar los {filas.length} visibles como talleres
              </Btn>
            )}
            {!soloTns && <Btn small variant="secondary" onClick={guardarCuadre}>💾 Guardar este cuadre</Btn>}
          </div>
          <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
              <thead>
                <tr style={{ background: C.canvas }}>
                  <th style={{ ...th, textAlign: "left" }}>Proveedor</th>
                  {soloTns ? (
                    <>
                      <th style={th}>2205</th>
                      <th style={th}>2335</th>
                      <th style={th}>Anticipos (1330)</th>
                      <th style={th}>Debe (TNS)</th>
                    </>
                  ) : (
                    <>
                      <th style={th}>Busint</th>
                      <th style={th}>Vencido</th>
                      <th style={th}>TNS</th>
                      <th style={th}>Diferencia</th>
                      <th style={{ ...th, textAlign: "left" }}>Estado</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {filas.length === 0 && (
                  <tr><td colSpan={6} style={{ ...td, textAlign: "center", color: C.slate, padding: 28 }}>No hay proveedores para este filtro.</td></tr>
                )}
                {filas.slice(0, 300).map((x) => {
                  const [txt, col, bg] = chipEstado[x.estado];
                  const abiertoFila = abierto === x.clave;
                  return (
                    <Fragment key={x.clave}>
                      <tr onClick={() => setAbierto(abiertoFila ? null : x.clave)} style={{ cursor: "pointer", background: abiertoFila ? C.canvas : undefined }}>
                        <td style={{ ...td, textAlign: "left", fontWeight: 600, color: C.ink }}>
                          <span style={{ display: "inline-block", transition: "transform 0.15s", transform: abiertoFila ? "rotate(90deg)" : "none", fontSize: 11, marginRight: 6, color: C.slate }}>›</span>
                          {x.nombre}
                          {x.nombreTns && x.nombreBusint && claveNombreCxpTns(x.nombreTns) !== claveNombreCxpTns(x.nombreBusint) ? <span style={{ color: C.slate, fontSize: 11, fontWeight: 400 }}> · en TNS: {x.nombreTns}</span> : null}
                        </td>
                        {soloTns ? (
                          <>
                            <td style={td}>{fmtCOP(x.c2205Tns || 0)}</td>
                            <td style={td}>{fmtCOP(x.c2335Tns || 0)}</td>
                            <td style={td}>{fmtCOP(x.anticipoTns || 0)}</td>
                            <td style={{ ...td, fontWeight: 700 }}>{fmtCOP(x.tns)}</td>
                          </>
                        ) : (
                          <>
                        <td style={td}>{fmtCOP(x.busint)}</td>
                        <td style={{ ...td, color: x.vencido > 0 ? C.red : C.slate }}>{fmtCOP(x.vencido)}</td>
                        <td style={td}>{fmtCOP(x.tns)}</td>
                        <td style={{ ...td, fontWeight: 700, color: Math.abs(x.dif) >= 1000 ? C.red : C.slate }}>{fmtCOP(x.dif)}</td>
                        <td style={{ ...td, textAlign: "left" }} onClick={(e) => e.stopPropagation()}>
                          {chip(txt, col, bg)}
                          {x.porEnlace && (
                            <button type="button" title="Quitar la asociación a mano" onClick={() => asociar(x.nombreBusint, "")} style={{ border: "none", background: "none", cursor: "pointer", color: C.red, marginLeft: 4, fontSize: 11 }}>✕</button>
                          )}
                          {x.estado === "taller" && (
                            <button type="button" title="Quitar la marca de taller" onClick={() => marcarSinTns([x.nombreBusint], false)} style={{ border: "none", background: "none", cursor: "pointer", color: C.red, marginLeft: 4, fontSize: 11 }}>✕</button>
                          )}
                          {x.estado === "solobusint" && (
                            <select
                              value=""
                              onChange={(e) => { if (e.target.value === "__sinTns") marcarSinTns([x.nombreBusint], true); else if (e.target.value) asociar(x.nombreBusint, e.target.value); }}
                              style={{ ...selStyle, marginLeft: 6, padding: "2px 6px", fontSize: 11, maxWidth: 170 }}
                              title="Asócialo al proveedor de TNS que es el mismo"
                            >
                              <option value="">asociar a…</option>
                              <option value="__sinTns">🧵 No se registra en TNS (taller / persona)</option>
                              {resumen.soloTnsLista.map((t) => (
                                <option key={t.clave} value={t.nit}>{t.nombre} · {fmtCOP(t.tns)}</option>
                              ))}
                            </select>
                          )}
                        </td>
                          </>
                        )}
                      </tr>
                      {abiertoFila && detalleDe(x)}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filas.length > 300 && <div style={{ fontSize: 12, color: C.slate, marginTop: 6 }}>Mostrando los 300 con mayor diferencia.</div>}
          {hist.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: C.slate, marginBottom: 4 }}>Historial de cuadres guardados ({empresa === "yanko" ? "Yanko" : "Indutex"})</div>
              <table style={{ borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ ...th, textAlign: "left" }}>Fecha</th>
                    <th style={th}>TNS</th>
                    <th style={th}>Busint</th>
                    <th style={th}>Diferencia</th>
                  </tr>
                </thead>
                <tbody>
                  {hist.map((h) => (
                    <tr key={h.id}>
                      <td style={{ ...td, textAlign: "left" }}>{new Date(h.traidoEn).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })}</td>
                      <td style={td}>{fmtCOP(h.totalTns)}</td>
                      <td style={td}>{fmtCOP(h.totalBusint)}</td>
                      <td style={{ ...td, color: Math.abs(h.diferencia) < 1000 ? C.green : C.red }}>{fmtCOP(h.diferencia)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
// (2026-10-29) Chequeo de anticipos (solo admin, solo cuando NO se encontró ninguno): dice si el servidor respondió con la versión nueva y
// muestra lo que llegó de Busint para MUNDO HBC SAS, para ubicar dónde están sus anticipos. "Copiar" deja todo en el portapapeles.
function ChequeoAnticiposCxp({ chequeo }) {
  const [abierto, setAbierto] = useState(true);
  const [copiado, setCopiado] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [busqueda, setBusqueda] = useState(null);
  const [errorBusqueda, setErrorBusqueda] = useState("");
  const [copiadoBusq, setCopiadoBusq] = useState(false);
  const diag = chequeo?.diag || null;
  async function buscarOtrasTablas() {
    setBuscando(true); setErrorBusqueda(""); setBusqueda(null);
    try {
      const r = await httpsCallable(functionsClient, "buscarAnticiposProveedorBusint", { timeout: 540000 })({ codigo: "2448" });
      setBusqueda(r.data);
    } catch (err) { setErrorBusqueda(err?.message || "No se pudo hacer la búsqueda."); }
    setBuscando(false);
  }
  async function copiarBusqueda() {
    try { await navigator.clipboard.writeText(JSON.stringify(busqueda, null, 1)); setCopiadoBusq(true); setTimeout(() => setCopiadoBusq(false), 2500); } catch (e) { /* sin portapapeles */ }
  }
  let estado = "Pulsa «🔄 Traer desde Busint» para ejecutar el chequeo de anticipos.";
  let color = C.slate;
  if (chequeo?.recibida && !diag) { estado = "El servidor respondió con la versión ANTERIOR (sin anticipos): falta publicar la función getCuentasPorPagarBusintGen (firebase deploy --only functions:getCuentasPorPagarBusintGen)."; color = C.red; }
  else if (diag) { estado = `No se encontró ningún anticipo. Pagos sin factura: ${diag.filasSinFactura ?? 0} · Mundo HBC (códigos ${(diag.codigosBuscados || []).join(", ")}): ${diag.filasMundoHbcEnPagos ?? 0} fila(s) en pagos y ${diag.filasMundoHbcEnPagosOtros ?? 0} en pagos-otros.`; color = C.amber; }
  async function copiar() {
    try { await navigator.clipboard.writeText(JSON.stringify(diag, null, 1)); setCopiado(true); setTimeout(() => setCopiado(false), 2500); } catch (e) { /* sin portapapeles */ }
  }
  return (
    <div style={{ border: `1.5px solid ${color}55`, borderRadius: 12, marginBottom: 16, background: C.white, padding: "10px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <span style={{ fontWeight: 700, fontSize: 12, color }}>💸 Chequeo de anticipos: {estado}</span>
        {diag && (
          <span style={{ display: "inline-flex", gap: 10, flexShrink: 0 }}>
            <button type="button" onClick={() => setAbierto((v) => !v)} style={{ background: "none", border: "none", color: C.blue, cursor: "pointer", fontSize: 11, fontWeight: 700, fontFamily: "inherit" }}>{abierto ? "Ocultar" : "Ver"} datos</button>
            <button type="button" onClick={copiar} style={{ background: "none", border: "none", color: C.blue, cursor: "pointer", fontSize: 11, fontWeight: 700, fontFamily: "inherit" }}>{copiado ? "✓ Copiado" : "Copiar chequeo"}</button>
          </span>
        )}
      </div>
      {diag && abierto && <pre style={{ marginTop: 8, maxHeight: 260, overflow: "auto", background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, fontSize: 10 }}>{JSON.stringify(diag, null, 1)}</pre>}
      <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" disabled={buscando} onClick={buscarOtrasTablas} style={{ padding: "6px 12px", borderRadius: 8, border: `1.5px solid ${C.blue}`, background: C.blueBg, color: C.blue, fontWeight: 700, fontSize: 12, cursor: buscando ? "wait" : "pointer", fontFamily: "inherit" }}>{buscando ? "Buscando en las tablas de Busint… (puede tardar un par de minutos)" : "🔎 Buscar anticipos de Mundo HBC en otras tablas"}</button>
        {busqueda && <button type="button" onClick={copiarBusqueda} style={{ background: "none", border: "none", color: C.blue, cursor: "pointer", fontSize: 11, fontWeight: 700, fontFamily: "inherit" }}>{copiadoBusq ? "✓ Copiado" : "Copiar resultado"}</button>}
      </div>
      {errorBusqueda && <div style={{ marginTop: 8, fontSize: 12, color: C.red, fontWeight: 600 }}>⚠ {errorBusqueda}</div>}
      {busqueda && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 6 }}>
            {busqueda.resultados.filter((t) => t.coincidencias > 0).length} de {busqueda.resultados.length} tablas con coincidencias: {busqueda.resultados.map((t) => `${t.tabla} (${t.error ? "error" : t.coincidencias})`).join(" · ")}
          </div>
          <pre style={{ maxHeight: 320, overflow: "auto", background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, fontSize: 10 }}>{JSON.stringify(busqueda, null, 1)}</pre>
        </div>
      )}
    </div>
  );
}
// (2026-10-29, a pedido de Fredy) Anticipos a proveedores: pagos hechos sin factura (Busint los muestra como "Ant" y deja al
// proveedor con "Por pagar" negativo). Se muestran aparte de la deuda para que no se confundan con facturas.
function AnticiposCxpPanel({ filas, total, diag }) {
  const [abierto, setAbierto] = useState(false);
  const [verCrudo, setVerCrudo] = useState(false);
  return (
    <div style={{ border: `1.5px solid ${C.green}55`, borderRadius: 12, marginBottom: 16, overflow: "hidden", background: C.white }}>
      <button type="button" onClick={() => setAbierto((v) => !v)} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: C.greenBg, border: "none", cursor: "pointer", fontFamily: "inherit" }}>
        <span style={{ fontWeight: 800, fontSize: 13, color: C.green }}>💸 Anticipos a proveedores · {filas.length} proveedor{filas.length !== 1 ? "es" : ""} · −{fmtCOP(total)}</span>
        <span style={{ color: C.green, fontSize: 12 }}>{abierto ? "▲" : "▼"}</span>
      </button>
      {abierto && (
        <div style={{ padding: 14 }}>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 10 }}>Pagos hechos al proveedor que todavía no se aplican a ninguna factura. Descuentan lo que se le debe: Neto por pagar = Total adeudado − anticipos. Los que ya se cruzaron contra una factura no se cuentan.</div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  {["Proveedor", "Anticipos (n° · fecha · valor)", "Ya cruzado", "A favor", "Debe en facturas", "Neto"].map((h, i) => (
                    <th key={h} style={{ padding: "8px 10px", color: C.seam, textAlign: i === 0 || i === 1 ? "left" : "right", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filas.map((f, i) => (
                  <tr key={f.nombre} style={{ background: i % 2 ? C.canvas : C.white, borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "7px 10px", fontWeight: 700, color: C.ink }}>{f.nombreMostrado || f.nombre}</td>
                    <td style={{ padding: "7px 10px", color: C.slate }}>
                      {(f.anticipos || []).map((a, k) => <div key={k}>{a.numero || "s/n"} · {a.fecha || "sin fecha"} · {fmtCOP(a.valor)}</div>)}
                    </td>
                    <td style={{ padding: "7px 10px", textAlign: "right", color: C.slate }}>{fmtCOP(f.anticiposCruzado || 0)}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 800, color: C.green }}>−{fmtCOP(f.anticiposTotal)}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right", color: C.slate }}>{fmtCOP(f.total || 0)}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 800, color: (f.total || 0) - f.anticiposTotal < 0 ? C.green : C.ink }}>{(f.total || 0) - f.anticiposTotal < 0 ? "−" : ""}{fmtCOP(Math.abs((f.total || 0) - f.anticiposTotal))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {diag && (
            <div style={{ marginTop: 10 }}>
              <button type="button" onClick={() => setVerCrudo((v) => !v)} style={{ background: "none", border: "none", color: C.blue, cursor: "pointer", fontSize: 11, fontWeight: 700, padding: 0, fontFamily: "inherit" }}>{verCrudo ? "Ocultar" : "Ver"} chequeo técnico (admin)</button>
              {verCrudo && <pre style={{ marginTop: 6, maxHeight: 220, overflow: "auto", background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, fontSize: 10 }}>{JSON.stringify(diag, null, 1)}</pre>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
// (2026-11-05, a pedido de Fredy) «A pagar (30 días)»: todo lo que ya está vencido o vence en los próximos 30 días, para decidir qué pagar.
// YANKO: sale de las facturas abiertas del último corte de Busint (contabilidad_cxp_facturas); vencimiento = emisión + plazo del
// proveedor (⏱ Plazos de pago) y, si el proveedor no tiene plazo, la fecha de Busint. INDUTEX: no tiene Busint; sale de los cortes
// importados desde TNS (edades: ya vencido / por vencer, sin fecha por factura) y de los proveedores manuales (con su fecha si la tienen).
// Lo que se marca para pagar NO se guarda: es solo una suma para planear.
const VENTANA_PAGO_DIAS = 30;
const hoyBogotaCxp = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
function claseVencimientoCxp(dias) {
  if (dias === null || dias === undefined) return "sinFecha";
  if (dias < 0) return "vencido";
  if (dias <= VENTANA_PAGO_DIAS) return "dentro";
  return "despues";
}
// Arma, por proveedor, los renglones pagables: [{ key, concepto, vence, dias, clase, monto }]
function construirPagosCxp({ empresa, filasCorte, corte, facturasGuardadas, plazos, manuales, hoy }) {
  const salida = [];
  const itemAgregado = (clave, p, suf) => {
    const vencido = (Number(p.dias0a30) || 0) + (Number(p.dias31a60) || 0) + (Number(p.dias61a90) || 0) + (Number(p.dias91mas) || 0);
    const items = [];
    if (vencido > 0) items.push({ key: `${clave}|venc`, concepto: `Vencido (edades${suf})`, vence: null, dias: -1, clase: "vencido", monto: vencido });
    if ((Number(p.porVencer) || 0) > 0) items.push({ key: `${clave}|por`, concepto: `Por vencer (sin fecha exacta${suf})`, vence: null, dias: null, clase: "sinFecha", monto: Number(p.porVencer) || 0 });
    return items;
  };
  (filasCorte || []).forEach((p) => {
    if (p.soloAnticipos) return;
    const clave = `${empresa}|c|${p.nombre}`;
    const g = facturasGuardadas?.[claveDocCxp(p.nombre)];
    const plazo = empresa === "yanko" ? plazoDeProveedorCxp(plazos, p.nombre) : 0;
    let items = [];
    let conDetalle = false;
    if (empresa === "yanko" && g && corte && g.corteId === corte.id && Array.isArray(g.facturas) && g.facturas.length) {
      conDetalle = true;
      g.facturas.forEach((f, i) => {
        const saldo = Number(f.saldo) || 0;
        if (saldo <= 0) return;
        const vence = plazo > 0 && f.fechaEmisionISO ? sumarDiasISOCxp(f.fechaEmisionISO, plazo) : f.fechaVctoISO || null;
        const dias = vence ? difDiasISOCxp(hoy, vence) : null;
        items.push({ key: `${clave}|${f.nfact || i}`, concepto: `Factura ${f.nfact || "s/n"}`, emision: f.fechaEmisionISO || "", vence, dias, clase: claseVencimientoCxp(dias), monto: saldo, porPlazo: plazo > 0 && !!f.fechaEmisionISO });
      });
    } else {
      items = itemAgregado(clave, p, "");
    }
    if (items.length) salida.push({ clave, empresa, nombre: p.nombreMostrado || p.nombre, items, conDetalle, plazo, anticipos: Number(p.anticiposTotal) || 0, origen: "corte" });
  });
  (manuales || []).forEach((p) => {
    const clave = `${empresa}|m|${p.id}`;
    let items = [];
    if (p.fechaVencimiento) {
      const dias = difDiasISOCxp(hoy, p.fechaVencimiento);
      items = [{ key: `${clave}|f`, concepto: "Monto manual", vence: p.fechaVencimiento, dias, clase: claseVencimientoCxp(dias), monto: Number(p.total) || 0 }];
    } else {
      items = itemAgregado(clave, p, "");
    }
    items = items.filter((x) => x.monto > 0);
    if (items.length) salida.push({ clave, empresa, nombre: `${p.nombreMostrado || p.nombre} (manual)`, items, conDetalle: false, plazo: 0, anticipos: 0, origen: "manual" });
  });
  return salida;
}
const sumaItemsCxp = (items, fn) => items.filter(fn).reduce((s, x) => s + x.monto, 0);

function PagarTreintaDiasView({ empresaCxp, corteYanko, filasYanko, corteIndutex, filasIndutex, manuales, facturasGuardadas, plazos }) {
  const hoy = hoyBogotaCxp();
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("pagar"); // pagar (vencido + 30 días) | vencido | dentro | todo
  const [abiertos, setAbiertos] = useState({});
  const [marcados, setMarcados] = useState({}); // key de renglón -> true

  const verYanko = empresaCxp !== "indutex";
  const verIndutex = empresaCxp !== "yanko";
  const proveedores = useMemo(() => {
    const lista = [];
    if (verYanko) lista.push(...construirPagosCxp({ empresa: "yanko", filasCorte: filasYanko, corte: corteYanko, facturasGuardadas, plazos, manuales: (manuales || []).filter((m) => m.empresa !== "indutex"), hoy }));
    if (verIndutex) lista.push(...construirPagosCxp({ empresa: "indutex", filasCorte: filasIndutex, corte: corteIndutex, facturasGuardadas: {}, plazos: {}, manuales: (manuales || []).filter((m) => m.empresa === "indutex"), hoy }));
    return lista;
  }, [verYanko, verIndutex, filasYanko, corteYanko, filasIndutex, corteIndutex, manuales, facturasGuardadas, plazos, hoy]);

  const esPagable = (x) => x.clase === "vencido" || x.clase === "dentro";
  const totalesDe = (lista) => {
    const todos = lista.flatMap((p) => p.items);
    return {
      vencido: sumaItemsCxp(todos, (x) => x.clase === "vencido"),
      dentro: sumaItemsCxp(todos, (x) => x.clase === "dentro"),
      despues: sumaItemsCxp(todos, (x) => x.clase === "despues"),
      sinFecha: sumaItemsCxp(todos, (x) => x.clase === "sinFecha"),
    };
  };
  const tot = totalesDe(proveedores);
  const totYanko = totalesDe(proveedores.filter((p) => p.empresa === "yanko"));
  const totIndutex = totalesDe(proveedores.filter((p) => p.empresa === "indutex"));
  const aPagar = tot.vencido + tot.dentro;
  const todosItems = proveedores.flatMap((p) => p.items);
  // Cuatro ventanas dentro de los 30 días (solo renglones con fecha exacta; lo vencido va aparte).
  const ventanas = [["Hoy a 7 días", 0, 7], ["8 a 14 días", 8, 14], ["15 a 21 días", 15, 21], ["22 a 30 días", 22, 30]].map(([label, a, b]) => ({
    label,
    monto: sumaItemsCxp(todosItems, (x) => x.clase === "dentro" && x.dias >= a && x.dias <= b),
  }));
  const nSinFechaFacturas = proveedores.reduce((n, p) => n + p.items.filter((x) => x.clase === "sinFecha").length, 0);
  const nSinPlazo = verYanko ? filasYanko.filter((p) => !p.soloAnticipos && !(plazoDeProveedorCxp(plazos, p.nombre) > 0)).length : 0;
  const nYankoSinDetalle = proveedores.filter((p) => p.empresa === "yanko" && p.origen === "corte" && !p.conDetalle).length;
  const totalAnticipos = proveedores.reduce((s, p) => s + p.anticipos, 0);

  const q = normalizarTexto(busqueda);
  const filtrados = proveedores
    .map((p) => {
      const items = p.items.filter((x) => (filtro === "pagar" ? esPagable(x) : filtro === "vencido" ? x.clase === "vencido" : filtro === "dentro" ? x.clase === "dentro" : true));
      return { ...p, itemsVista: items };
    })
    .filter((p) => p.itemsVista.length > 0 && (!q || normalizarTexto(p.nombre).includes(q)))
    .map((p) => ({
      ...p,
      vencido: sumaItemsCxp(p.items, (x) => x.clase === "vencido"),
      dentro: sumaItemsCxp(p.items, (x) => x.clase === "dentro"),
      primera: p.items.filter((x) => x.vence && esPagable(x)).map((x) => x.vence).sort()[0] || "",
    }))
    .sort((a, b) => (b.vencido + b.dentro) - (a.vencido + a.dentro));

  const marcadosLista = todosItems.filter((x) => marcados[x.key]);
  const totalMarcado = marcadosLista.reduce((s, x) => s + x.monto, 0);
  function alternarItems(items) {
    const todosOn = items.every((x) => marcados[x.key]);
    setMarcados((m) => {
      const n = { ...m };
      items.forEach((x) => { if (todosOn) delete n[x.key]; else n[x.key] = true; });
      return n;
    });
  }
  function marcarClase(fn) {
    const n = {};
    todosItems.filter(fn).forEach((x) => { n[x.key] = true; });
    setMarcados(n);
  }

  const th = { textAlign: "right", padding: "8px 10px", fontSize: 11, color: C.slate, fontWeight: 700, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const td = { textAlign: "right", padding: "8px 10px", fontSize: 12.5, borderBottom: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums" };
  const insignia = (e) => (
    <span style={{ display: "inline-block", marginLeft: 6, fontSize: 10, fontWeight: 800, padding: "1px 7px", borderRadius: 999, color: e === "indutex" ? C.blue : C.violet, background: e === "indutex" ? C.blueBg : C.violetBg }}>
      {e === "indutex" ? "INDUTEX" : "YANKO"}
    </span>
  );
  const fechaCorteTxt = corteYanko?.fechaCorte;
  const corteViejo = verYanko && fechaCorteTxt && /^\d{4}-\d{2}-\d{2}$/.test(fechaCorteTxt) && difDiasISOCxp(fechaCorteTxt, hoy) >= 3;

  if (!proveedores.length) {
    return (
      <div style={{ textAlign: "center", padding: 40, color: C.slate, fontSize: 14 }}>
        {verYanko ? "No hay facturas abiertas guardadas. Pulsa «Traer desde Busint» para cargar el corte de Yanko." : ""}
        {verYanko && verIndutex ? " " : ""}
        {verIndutex ? "Para Indutex no hay un corte importado de TNS ni proveedores manuales: usa «Importar TNS» y elige Indutex." : ""}
      </div>
    );
  }
  return (
    <div>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 12, lineHeight: 1.5 }}>
        Hoy {hoy}. {verYanko && `Yanko: facturas abiertas del corte de Busint ${fechaCorteTxt || "—"}; vence = emisión + plazo del proveedor (${proveedores.filter((p) => p.empresa === "yanko" && p.plazo > 0).length} con plazo propio), y sin plazo usa la fecha de Busint. `}
        {verIndutex && "Indutex: sale de los cortes de TNS importados (edades, sin fecha por factura) y de proveedores manuales."}
      </div>
      {corteViejo && (
        <div style={{ padding: "10px 14px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
          El corte de Busint es de hace {difDiasISOCxp(fechaCorteTxt, hoy)} días. Pulsa «Traer desde Busint» para que esto refleje lo que se pagó desde entonces.
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, marginBottom: 14 }}>
        <KPI icon="💸" label={`Total a pagar (vencido + ${VENTANA_PAGO_DIAS} días)`} value={fmtMillCxp(aPagar)} color={C.violet} bg={C.violetBg} />
        <KPI icon="⚠" label="Ya vencido" value={fmtMillCxp(tot.vencido)} color={C.red} bg={C.redBg} />
        <KPI icon="🗓" label={`Vence en los próximos ${VENTANA_PAGO_DIAS} días`} value={fmtMillCxp(tot.dentro)} color={C.amber} bg={C.amberBg} />
        <KPI icon="⏭" label={`Después de ${VENTANA_PAGO_DIAS} días`} value={fmtMillCxp(tot.despues)} color={C.slate} bg={C.canvas} sub={tot.sinFecha > 0 ? `Sin fecha exacta: ${fmtMillCxp(tot.sinFecha)} (${nSinFechaFacturas} renglones)` : undefined} />
      </div>
      {empresaCxp === "ambas" && (
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "auto", marginBottom: 14 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 520 }}>
            <thead>
              <tr style={{ background: C.canvas }}>
                <th style={{ ...th, textAlign: "left" }}>Empresa</th>
                <th style={th}>Ya vencido</th>
                <th style={th}>Próx. {VENTANA_PAGO_DIAS} días</th>
                <th style={th}>A pagar</th>
                <th style={th}>Después</th>
                <th style={th}>Sin fecha</th>
              </tr>
            </thead>
            <tbody>
              {[["Yanko", totYanko, "yanko"], ["Indutex", totIndutex, "indutex"]].map(([nom, t, e]) => (
                <tr key={nom}>
                  <td style={{ ...td, textAlign: "left", fontWeight: 700, color: C.ink }}>{nom}{insignia(e)}</td>
                  <td style={{ ...td, color: C.red }}>{fmtCOP(t.vencido)}</td>
                  <td style={td}>{fmtCOP(t.dentro)}</td>
                  <td style={{ ...td, fontWeight: 800, color: C.violet }}>{fmtCOP(t.vencido + t.dentro)}</td>
                  <td style={td}>{fmtCOP(t.despues)}</td>
                  <td style={td}>{fmtCOP(t.sinFecha)}</td>
                </tr>
              ))}
              <tr style={{ background: C.canvas }}>
                <td style={{ ...td, textAlign: "left", fontWeight: 800 }}>Total</td>
                <td style={{ ...td, fontWeight: 800, color: C.red }}>{fmtCOP(tot.vencido)}</td>
                <td style={{ ...td, fontWeight: 800 }}>{fmtCOP(tot.dentro)}</td>
                <td style={{ ...td, fontWeight: 900, color: C.violet }}>{fmtCOP(aPagar)}</td>
                <td style={{ ...td, fontWeight: 800 }}>{fmtCOP(tot.despues)}</td>
                <td style={{ ...td, fontWeight: 800 }}>{fmtCOP(tot.sinFecha)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize: 12, color: C.slate, fontWeight: 600, marginBottom: 6 }}>Lo que vence dentro de los próximos {VENTANA_PAGO_DIAS} días (lo ya vencido va aparte)</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 8, marginBottom: 14 }}>
        {ventanas.map((v) => (
          <div key={v.label} style={{ background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 10px" }}>
            <div style={{ fontSize: 11, color: C.slate, fontWeight: 700 }}>{v.label}</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.ink }}>{fmtMillCxp(v.monto)}</div>
          </div>
        ))}
      </div>
      {(nSinPlazo > 0 || nYankoSinDetalle > 0 || totalAnticipos > 0 || nSinFechaFacturas > 0) && (
        <div style={{ padding: "10px 14px", background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, color: C.slate, lineHeight: 1.6, marginBottom: 14 }}>
          {nSinPlazo > 0 && <div>⏱ {nSinPlazo} proveedores de Yanko no tienen plazo definido: su vencimiento es el de Busint (que es la fecha de ingreso de la mercancía). Defínelos en «⏱ Plazos de pago».</div>}
          {nYankoSinDetalle > 0 && <div>🧾 {nYankoSinDetalle} proveedores de Yanko no tienen el detalle de facturas guardado: se muestran con las edades del corte. Pulsa «Traer desde Busint» para cargarlo.</div>}
          {nSinFechaFacturas > 0 && <div>❔ {nSinFechaFacturas} renglones no tienen fecha de vencimiento exacta: no entran en «a pagar» (aparecen en «Todo»).</div>}
          {totalAnticipos > 0 && <div>💳 Hay {fmtMillCxp(totalAnticipos)} de anticipos a proveedores de Yanko que NO se restan aquí; revísalos antes de pagar.</div>}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ width: 220 }}>
          <FInput value={busqueda} onChange={setBusqueda} placeholder="Buscar proveedor..." icon="🔍" />
        </div>
        {[["pagar", "A pagar"], ["vencido", "Solo vencido"], ["dentro", `Solo próx. ${VENTANA_PAGO_DIAS} días`], ["todo", "Todo"]].map(([k, label]) => (
          <Btn key={k} small variant={filtro === k ? "primary" : "secondary"} onClick={() => setFiltro(k)}>{label}</Btn>
        ))}
        <div style={{ flex: 1 }} />
        <Btn small variant="secondary" onClick={() => marcarClase((x) => x.clase === "vencido")}>Marcar lo vencido</Btn>
        <Btn small variant="secondary" onClick={() => marcarClase(esPagable)}>Marcar todo lo que toca pagar</Btn>
        <Btn small variant="secondary" onClick={() => setMarcados({})} disabled={!marcadosLista.length}>Limpiar</Btn>
      </div>
      <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 720 }}>
          <thead>
            <tr style={{ background: C.canvas }}>
              <th style={{ ...th, width: 34 }}></th>
              <th style={{ ...th, textAlign: "left" }}>Proveedor</th>
              <th style={th}>Ya vencido</th>
              <th style={th}>Próx. {VENTANA_PAGO_DIAS} días</th>
              <th style={th}>A pagar</th>
              <th style={th}>Primer vencimiento</th>
            </tr>
          </thead>
          <tbody>
            {filtrados.length === 0 && <tr><td colSpan={6} style={{ ...td, textAlign: "center", color: C.slate, padding: 28 }}>No hay proveedores para este filtro.</td></tr>}
            {filtrados.slice(0, 400).map((p) => {
              const abierto = !!abiertos[p.clave];
              const pagables = p.itemsVista.filter(esPagable);
              const todosOn = pagables.length > 0 && pagables.every((x) => marcados[x.key]);
              return (
                <Fragment key={p.clave}>
                  <tr style={{ background: abierto ? C.canvas : undefined }}>
                    <td style={{ ...td, textAlign: "center" }}>
                      <input type="checkbox" checked={todosOn} disabled={!pagables.length} onChange={() => alternarItems(pagables)} title="Marcar todo lo que toca pagar de este proveedor" />
                    </td>
                    <td onClick={() => setAbiertos((a) => ({ ...a, [p.clave]: !a[p.clave] }))} style={{ ...td, textAlign: "left", fontWeight: 600, color: C.ink, cursor: "pointer" }}>
                      <span style={{ display: "inline-block", transition: "transform 0.15s", transform: abierto ? "rotate(90deg)" : "none", fontSize: 11, marginRight: 6, color: C.slate }}>›</span>
                      {p.nombre}
                      {empresaCxp === "ambas" && insignia(p.empresa)}
                    </td>
                    <td style={{ ...td, color: p.vencido > 0 ? C.red : C.slate }}>{fmtCOP(p.vencido)}</td>
                    <td style={td}>{fmtCOP(p.dentro)}</td>
                    <td style={{ ...td, fontWeight: 800, color: C.violet }}>{fmtCOP(p.vencido + p.dentro)}</td>
                    <td style={{ ...td, color: C.slate }}>{p.primera || "—"}</td>
                  </tr>
                  {abierto && (
                    <tr>
                      <td colSpan={6} style={{ padding: 0, background: C.canvas }}>
                        <table style={{ width: "100%", borderCollapse: "collapse" }}>
                          <thead>
                            <tr>
                              <th style={{ ...th, width: 34 }}></th>
                              <th style={{ ...th, textAlign: "left" }}>Detalle</th>
                              <th style={th}>Emisión</th>
                              <th style={th}>Vence</th>
                              <th style={th}>Días</th>
                              <th style={th}>Saldo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {p.itemsVista.sort((a, b) => (a.vence || "9999").localeCompare(b.vence || "9999")).map((x) => (
                              <tr key={x.key}>
                                <td style={{ ...td, textAlign: "center" }}>
                                  <input type="checkbox" checked={!!marcados[x.key]} disabled={!esPagable(x)} onChange={() => alternarItems([x])} />
                                </td>
                                <td style={{ ...td, textAlign: "left" }}>{x.concepto}{x.porPlazo ? <span style={{ color: C.slate, fontSize: 11 }}> · emisión + plazo</span> : null}</td>
                                <td style={td}>{x.emision || "—"}</td>
                                <td style={td}>{x.vence || "—"}</td>
                                <td style={{ ...td, color: x.clase === "vencido" ? C.red : x.clase === "dentro" ? C.amber : C.slate }}>
                                  {x.clase === "sinFecha" ? "sin fecha" : x.dias === null ? "—" : x.dias < 0 ? (x.vence ? `${Math.abs(x.dias)} d vencida` : "vencido") : x.dias === 0 ? "vence hoy" : `en ${x.dias} d`}
                                </td>
                                <td style={td}>{fmtCOP(x.monto)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {filtrados.length > 400 && <div style={{ fontSize: 12, color: C.slate, marginTop: 6 }}>Mostrando los 400 con mayor monto.</div>}
      <div style={{ position: "sticky", bottom: 0, marginTop: 12, padding: "12px 16px", background: C.ink, color: C.white, borderRadius: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>Voy a pagar ({marcadosLista.length} {marcadosLista.length === 1 ? "renglón" : "renglones"}; no se guarda)</div>
        <div style={{ fontSize: 18, fontWeight: 900 }}>{fmtCOP(totalMarcado)}</div>
      </div>
    </div>
  );
}

function CuentasPorPagarView({ cortes, manuales, calendario, nombresConcepto, nombresProveedor, categoriasCxp, categoriasLista, categoriasPorConcepto, onImportarCorte, onDeleteCorte, onAddManual, onDeleteManual, onDeleteProveedorCorte, onGuardarNombreConcepto, onGuardarNombreProveedor, onGuardarCategoria, isAdmin, puedeTraerBusint }) {
  const [showImport, setShowImport] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [orden, setOrden] = useState("total");
  // (2026-09-26, a pedido de Fredy) Buscador por nombre de proveedor, para
  // encontrar mas rapido uno puntual (ej. Tintatex) en vez de tener que
  // recorrer toda la tabla -- sin distinguir mayusculas/minusculas ni
  // acentos.
  const [busquedaProveedor, setBusquedaProveedor] = useState("");
  // (2026-09-27, a pedido de Fredy) Filtro Todas/Busint/Manual -- para ver
  // solo lo que el trajo del corte de Busint o solo lo que el agrego a
  // mano. Se aplica ANTES de calcular los totales de mas abajo (Total
  // adeudado, Total vencido, 0-30/31-60/61-90/91+ y el monto junto a
  // "Ordenar por"), asi que esos totales tambien quedan sumando solo la
  // seleccion elegida.
  const [origenFiltro, setOrigenFiltro] = useState("");
  const [corteSeleccionado, setCorteSeleccionado] = useState(null);
  const [vista, setVista] = useState("tabla");
  // (2026-10-27, a pedido de Fredy) "busint" = la tabla de siempre; "comparar" = cuadre Busint vs TNS con vencimientos.
  const [vistaDatos, setVistaDatos] = useState("busint");
  // (2026-11-05, a pedido de Fredy) Yanko / Indutex / Ambas. Busint solo trae a Yanko; los cortes importados de TNS y los
  // proveedores manuales llevan su empresa (los que no la tienen son de Yanko).
  const [empresaCxp, setEmpresaCxp] = useState("yanko");
  // Facturas abiertas de cada proveedor del ultimo corte (guardadas aparte porque en el corte no caben: limite de 1MB).
  const [facturasGuardadas, setFacturasGuardadas] = useState({});
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "contabilidad_cxp_facturas"), (snap) => {
      const m = {};
      snap.docs.forEach((d) => { m[d.id] = d.data(); });
      setFacturasGuardadas(m);
    }, () => {});
    return unsub;
  }, []);
  // Plazo de pago de cada proveedor (días desde la emisión) -- ver aplicarPlazoCxp.
  const [plazos, setPlazos] = useState({});
  const [prontoDias, setProntoDias] = useState({}); // pronto pago: días desde la emisión por proveedor
  const [showPlazos, setShowPlazos] = useState(false);
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "contabilidad_cxp_plazos", "main"), (snap) => { setPlazos(snap.exists() ? snap.data()?.plazos || {} : {}); setProntoDias(snap.exists() ? snap.data()?.prontoPago || {} : {}); }, () => {});
    return unsub;
  }, []);
  async function guardarPlazo(nombreBusint, dias) {
    try {
      await setDoc(doc(db, "contabilidad_cxp_plazos", "main"), { plazos: { [claveDocCxp(nombreBusint)]: dias > 0 ? dias : null } }, { merge: true });
    } catch (e) {
      alert("No se pudo guardar el plazo: " + (e?.message || e));
    }
  }
  async function guardarProntoPago(nombreBusint, dias) {
    try {
      await setDoc(doc(db, "contabilidad_cxp_plazos", "main"), { prontoPago: { [claveDocCxp(nombreBusint)]: dias > 0 ? dias : null } }, { merge: true });
    } catch (e) {
      alert("No se pudo guardar los días de pronto pago: " + (e?.message || e));
    }
  }
  const [cargandoBusint, setCargandoBusint] = useState(false);
  const [errorBusint, setErrorBusint] = useState("");
  // (2026-09-26, a pedido de Fredy) Detalle de facturas por proveedor de la
  // última llamada en vivo a getCuentasPorPagarBusintGen -- SOLO en memoria
  // (nunca se guarda en Firestore, para no volver a pegar contra el límite
  // de 1MB por documento que ya rompió el corte una vez, ver commit
  // 8f53690). Se pierde al recargar la página; hay que volver a traer el
  // corte desde Busint para verlo de nuevo. Sirve para investigar residuos
  // de saldo (ej. Cheviotto) sin tener que exportar nada a mano.
  const [detalleFacturasPorProveedor, setDetalleFacturasPorProveedor] = useState({});
  const [verFacturasDe, setVerFacturasDe] = useState(null);
  // (2026-10-29) Chequeo de anticipos de la ultima llamada a Busint (solo en memoria).
  const [diagAnticipos, setDiagAnticipos] = useState(null);
  // (2026-09-27, a pedido de Fredy) Modal para ponerle nombre legible a un
  // codigo de "Concepto de Obligacion" crudo de Busint (ej. "SCONF").
  const [renombrandoConcepto, setRenombrandoConcepto] = useState(null);
  // (2026-09-27, a pedido de Fredy) Modal para ponerle nombre real a un
  // codigo de proveedor que Busint no tiene en su catalogo (ej. "16").
  const [renombrandoProveedor, setRenombrandoProveedor] = useState(null);
  // (2026-09-27, a pedido de Fredy) Modal para asignarle categoría a un
  // proveedor (Telas y Proveedores, Pagos de Servicios, etc.), para agrupar
  // la tabla de abajo.
  const [categorizando, setCategorizando] = useState(null);
  // (2026-09-27, a pedido de Fredy) Cada bloque de categoría arranca
  // cerrado (como las tarjetas de mes en Proyección) -- se abre con clic en
  // el encabezado del bloque para ver los proveedores de esa categoría.
  const [categoriasAbiertas, setCategoriasAbiertas] = useState(new Set());
  function toggleCategoriaAbierta(id) {
    setCategoriasAbiertas((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function categoriaManualDeProveedor(nombre) {
    const cat = categoriasCxp.find((c) => c.proveedor === nombre)?.categoria || "";
    return categoriasLista.some((c) => c.id === cat) ? cat : "";
  }
  // (2026-09-27, a pedido de Fredy) Si el proveedor no tiene categoría
  // manual, se usa la categoría del Concepto de Obligación que más saldo le
  // acumula (`conceptoPrincipal`, calculado en getCuentasPorPagarBusintGen)
  // -- así se categoriza una sola vez por concepto (ver Administración) y
  // aplica solo, incluso a proveedores nuevos. Los manuales (agregados a
  // mano en esta pantalla, sin corte) no tienen `conceptoPrincipal`, así que
  // siguen dependiendo 100% de la categoría manual, como antes.
  function categoriaPorConceptoDeProveedor(nombre) {
    const concepto = filas.find((f) => f.nombre === nombre)?.conceptoPrincipal;
    if (!concepto) return "";
    const cat = categoriasPorConcepto.find((c) => c.concepto === concepto)?.categoria || "";
    return categoriasLista.some((c) => c.id === cat) ? cat : "";
  }
  function categoriaDeProveedor(nombre) {
    return categoriaManualDeProveedor(nombre) || categoriaPorConceptoDeProveedor(nombre);
  }
  // (2026-09-25) Trae el corte de cuentas por pagar EN VIVO desde Busint
  // (cruzando facturas + pagos + maestro de proveedores en el backend) en
  // vez de tener que exportar y subir el Excel a mano -- ver
  // getCuentasPorPagarBusintGen en functions/index.js para la lógica del
  // cruce. El resultado tiene la misma forma que ya espera onImportarCorte,
  // así que el resto de esta pantalla (ordenar, programar pagos, ver en
  // Proyección) no necesita ningún cambio.
  async function traerCorteDesdeBusint() {
    setCargandoBusint(true);
    setErrorBusint("");
    try {
      const llamar = httpsCallable(functionsClient, "getCuentasPorPagarBusintGen");
      const resp = await llamar();
      // (2026-09-25) NO guardar el detalle de `facturas` por proveedor en
      // Firestore -- esta pantalla todavía no lo usa (solo lee nombre +
      // totales por franja), y guardar el corte completo con ese detalle
      // superaba el límite de 1MB por documento de Firestore apenas se le
      // agregó el campo `descuento` (ver getCuentasPorPagarBusintGen). El
      // detalle sigue viniendo en `resp.data` para quien lo necesite en la
      // misma sesión; cuando se construya la vista de "próximos
      // vencimientos" que sí necesita ese detalle, se debe guardar aparte
      // (ej. una subcolección), no en este mismo documento.
      const proveedoresSinDetalle = (resp.data.proveedores || []).map(({ facturas, ...resto }) => resto);
      const detalle = {};
      (resp.data.proveedores || []).forEach((p) => { detalle[p.nombre] = p.facturas || []; });
      setDetalleFacturasPorProveedor(detalle);
      setDiagAnticipos({ recibida: true, diag: resp.data.diagnosticoAnticipos || null });
      setVerFacturasDe(null);
      const corteId = uid();
      // Las facturas abiertas de cada proveedor se guardan APARTE (un documento por proveedor, el ultimo corte) para ver
      // sus vencimientos en la vista Comparar sin volver a consultar Busint.
      try {
        const lote = writeBatch(db);
        (resp.data.proveedores || []).forEach((p) => {
          lote.set(doc(db, "contabilidad_cxp_facturas", claveDocCxp(p.nombre)), {
            nombre: p.nombre,
            corteId,
            fechaCorte: resp.data.fechaCorte,
            facturas: (p.facturas || []).map((f) => ({ nfact: f.nfact, facTotal: Math.round(f.facTotal || 0), pagado: Math.round(f.pagado || 0), descuento: Math.round(f.descuento || 0), devolucion: Math.round(f.devolucion || 0), saldo: Math.round(f.saldo || 0), fechaEmisionISO: f.fechaEmisionISO || null, fechaVctoISO: f.fechaVctoISO || null, diasVencido: f.diasVencido || 0 })),
          });
        });
        await lote.commit();
      } catch (e) {
        console.warn("No se pudieron guardar las facturas del corte", e);
      }
      await onImportarCorte({
        id: corteId,
        fechaCorte: resp.data.fechaCorte,
        campoNit: resp.data.campoNit || "",
        campoEmision: resp.data.campoEmision || "",
        empresa: "yanko", // Busint solo trae a Yanko
        proveedores: proveedoresSinDetalle,
        creadoEn: new Date().toISOString(),
      });
    } catch (err) {
      setErrorBusint(err?.message || "No se pudo traer el corte desde Busint.");
    } finally {
      setCargandoBusint(false);
    }
  }
  const empresaDeCxp = (x) => (x && x.empresa === "indutex" ? "indutex" : "yanko");
  const cortesTodos = [...cortes].sort((a, b) => claveOrdenCorte(b).localeCompare(claveOrdenCorte(a)));
  const empresaCorte = empresaCxp === "ambas" ? "yanko" : empresaCxp;
  const cortesOrdenados = cortesTodos.filter((c) => empresaDeCxp(c) === empresaCorte);
  // En "Ambas" se suma además el último corte de Indutex (el selector de corte elige el de Yanko).
  const corteIndutexAmbas = empresaCxp === "ambas" ? cortesTodos.find((c) => empresaDeCxp(c) === "indutex") || null : null;
  const corteActivo = corteSeleccionado
    ? cortesOrdenados.find((c) => c.id === corteSeleccionado) || cortesOrdenados[0]
    : cortesOrdenados[0];
  // (2026-09-27, a pedido de Fredy) Codigos de proveedor que Busint no
  // tiene en "maestro de proveedores" salen como "Proveedor <codigo>" (ver
  // getCuentasPorPagarBusintGen) -- si hay un nombre manual guardado para
  // ese codigo, se usa como `nombreMostrado` SOLO para lo que se ve en
  // pantalla. `nombre` se deja intacto (el crudo de Busint) porque es la
  // llave que usan `onDeleteProveedorCorte`, `calendarioDe` y "Programar
  // pago" -- cambiarlo rompería el cruce con lo ya guardado en Firestore.
  function conNombreMostrado(p) {
    const m = /^Proveedor (\d+)$/.exec(p.nombre || "");
    const codigoSinNombre = m ? m[1] : null;
    const nombreMostrado = (codigoSinNombre && nombresProveedor?.[codigoSinNombre]) || p.nombre;
    return { ...p, codigoSinNombre, nombreMostrado };
  }
  const filasCorteBase = (corteActivo?.proveedores || []).map((p) => conNombreMostrado({ ...p, origen: "corte", empresa: empresaCorte, corteId: corteActivo?.id }));
  // Con plazo definido, las edades y semanas de vencimiento salen de emisión + plazo (si el corte trae las facturas guardadas).
  const filasCorte = filasCorteBase.map((p) => aplicarPlazoCxp(p, facturasGuardadas[claveDocCxp(p.nombre)], plazoDeProveedorCxp(plazos, p.nombre), corteActivo?.fechaCorte, corteActivo?.id));
  const nPlazoAplicado = filasCorte.filter((p) => p.plazoAplicado).length;
  const filasCorteIndutexAmbas = (corteIndutexAmbas?.proveedores || []).map((p) => conNombreMostrado({ ...p, origen: "corte", empresa: "indutex", corteId: corteIndutexAmbas.id }));
  const manualesEmpresa = manuales.filter((m) => empresaCxp === "ambas" || empresaDeCxp(m) === empresaCxp);
  const filasManual = manualesEmpresa.map((p) => conNombreMostrado({ ...p, origen: "manual", empresa: empresaDeCxp(p) }));
  // (2026-09-28, a pedido de Fredy) Antes se usaba `!filas.length` para decidir
  // si mostrar el mensaje de "no has importado ningun corte" -- pero `filas`
  // ya viene filtrada por busqueda/origen, asi que en cuanto el texto buscado
  // no coincidia con nada (o el filtro Busint/Manual dejaba todo afuera),
  // desaparecia TODA la pantalla -- incluido el cuadro de busqueda donde el
  // usuario seguia escribiendo -- y se mostraba ese mensaje aunque si hubiera
  // datos importados ("me saca" reportado por Fredy). `hayProveedores` mira
  // los datos SIN filtrar para separar "no hay nada importado" de "el filtro
  // no encontro nada".
  const hayProveedores = filasCorte.length + filasCorteIndutexAmbas.length + filasManual.length > 0;
  let filas = [...filasCorte, ...filasCorteIndutexAmbas, ...filasManual];
  if (busquedaProveedor.trim()) {
    const q = normalizarTexto(busquedaProveedor);
    filas = filas.filter((f) => normalizarTexto(f.nombre).includes(q) || normalizarTexto(f.nombreMostrado).includes(q));
  }
  if (origenFiltro) {
    filas = filas.filter((f) => f.origen === origenFiltro);
  }
  // (2026-10-29) Los proveedores que solo tienen anticipos (sin facturas abiertas) no van en esta tabla: salen en el panel de anticipos.
  filas = filas.filter((f) => !f.soloAnticipos);
  const filasAnticipos = filasCorte.filter((f) => (f.anticiposTotal || 0) > 0).sort((a, b) => (b.anticiposTotal || 0) - (a.anticiposTotal || 0));
  const totalAnticipos = filasAnticipos.reduce((t, f) => t + (f.anticiposTotal || 0), 0);
  filas = [...filas].sort((a, b) => {
    if (orden === "total") return b.total - a.total;
    if (orden === "0-30") return b.dias0a30 - a.dias0a30;
    if (orden === "31-60") return b.dias31a60 - a.dias31a60;
    if (orden === "61-90") return b.dias61a90 - a.dias61a90;
    if (orden === "91") return b.dias91mas - a.dias91mas;
    return a.nombreMostrado.localeCompare(b.nombreMostrado);
  });
  // Agrupa las filas (ya filtradas y ordenadas arriba) por categoría, en el
  // orden en que se crearon en Administración y con "Sin categoría" al
  // final -- como `filas` ya viene ordenada por `orden` y el filtro
  // preserva el orden relativo, cada grupo queda ordenado igual que la
  // tabla sin agrupar.
  const grupos = [...categoriasLista.map((c) => c.id), ""]
    .map((catId) => {
      const filasGrupo = filas.filter((f) => (categoriaDeProveedor(f.nombre) || "") === catId);
      const label = catId ? categoriasLista.find((c) => c.id === catId)?.label || "" : "Sin categoría";
      const subtotal = filasGrupo.reduce((s, f) => s + f.total, 0);
      return { id: catId || "sin_categoria", label, filas: filasGrupo, subtotal };
    })
    .filter((g) => g.filas.length > 0);
  const totalAdeudado = filas.reduce((s, f) => s + f.total, 0);
  const totalVencido = filas.reduce((s, f) => s + f.dias0a30 + f.dias31a60 + f.dias61a90 + f.dias91mas, 0);
  const total0a30 = filas.reduce((s, f) => s + f.dias0a30, 0);
  const total31a60 = filas.reduce((s, f) => s + f.dias31a60, 0);
  const total61a90 = filas.reduce((s, f) => s + f.dias61a90, 0);
  const total91 = filas.reduce((s, f) => s + f.dias91mas, 0);
  // Monto correspondiente a lo que esté elegido en "Ordenar por" — así al
  // seleccionar una franja de vencimiento (30/60/90/91+) se ve de una vez
  // cuánto suma esa franja entre todos los proveedores, sin tener que ir a
  // buscarlo en la tabla.
  const ORDEN_INFO = {
    total: { label: "Total adeudado", monto: totalAdeudado, color: C.violet },
    "0-30": { label: "0-30 días", monto: total0a30, color: C.amber },
    "31-60": { label: "31-60 días", monto: total31a60, color: C.amber },
    "61-90": { label: "61-90 días", monto: total61a90, color: C.red },
    "91": { label: "91+ días (más urgente)", monto: total91, color: C.red },
    nombre: { label: "Total adeudado", monto: totalAdeudado, color: C.violet },
  };
  function calendarioDe(nombre) {
    return calendario.filter((c) => c.proveedor === nombre);
  }
  return (
    <div>
      {showImport && <ImportarCXPModal onConfirm={onImportarCorte} onClose={() => setShowImport(false)} />}
      {showManual && <AgregarProveedorCXPModal onSave={onAddManual} onClose={() => setShowManual(false)} />}
      {renombrandoConcepto && (
        <RenombrarConceptoCXPModal
          codigo={renombrandoConcepto}
          nombreActual={nombresConcepto?.[renombrandoConcepto] || ""}
          onSave={(nombre) => onGuardarNombreConcepto(renombrandoConcepto, nombre)}
          onClose={() => setRenombrandoConcepto(null)}
        />
      )}
      {renombrandoProveedor && (
        <RenombrarProveedorCXPModal
          codigo={renombrandoProveedor}
          nombreActual={nombresProveedor?.[renombrandoProveedor] || ""}
          onSave={(nombre) => onGuardarNombreProveedor(renombrandoProveedor, nombre)}
          onClose={() => setRenombrandoProveedor(null)}
        />
      )}
      {categorizando && (
        <CategorizarProveedorCXPModal
          nombre={filas.find((f) => f.nombre === categorizando)?.nombreMostrado || categorizando}
          categoriaActual={categoriaManualDeProveedor(categorizando)}
          categoriaAutomaticaLabel={categoriasLista.find((c) => c.id === categoriaPorConceptoDeProveedor(categorizando))?.label || ""}
          categoriasLista={categoriasLista}
          onSave={(categoria) => onGuardarCategoria(categorizando, categoria)}
          onClose={() => setCategorizando(null)}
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
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.ink }}>Cuentas por Pagar</h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: C.slate }}>
            {corteActivo
              ? `Corte al ${corteActivo.fechaCorte}${corteActivo.creadoEn ? ` \u00b7 ${new Date(corteActivo.creadoEn).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}` : ""}`
              : "Sin cortes importados aún"}
          </p>
          <div style={{ display: "inline-flex", border: `1.5px solid ${C.border}`, borderRadius: 8, overflow: "hidden", marginTop: 8 }}>
            {[["yanko", "Yanko"], ["indutex", "Indutex"], ["ambas", "Ambas"]].filter(([k]) => !(k === "ambas" && vistaDatos === "comparar")).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setEmpresaCxp(k)}
                style={{ padding: "6px 14px", border: "none", cursor: "pointer", fontSize: 13, fontFamily: "inherit", fontWeight: empresaCxp === k ? 800 : 500, background: empresaCxp === k ? C.violet : C.white, color: empresaCxp === k ? C.white : C.slate }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {cortesOrdenados.length > 1 && (
            <select
              value={corteActivo?.id || ""}
              onChange={(e) => setCorteSeleccionado(e.target.value)}
              style={{
                padding: "8px 12px",
                border: `1.5px solid ${C.border}`,
                borderRadius: 8,
                fontSize: 13,
                color: C.ink,
                background: C.white,
                outline: "none",
                fontFamily: "inherit",
              }}
            >
              {cortesOrdenados.map((c) => (
                <option key={c.id} value={c.id}>
                  Corte {c.fechaCorte}
                  {c.creadoEn ? ` \u00b7 ${new Date(c.creadoEn).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}` : ""}
                </option>
              ))}
            </select>
          )}
          {/* (2026-12-11, a pedido de Fredy) Las tres vistas (Busint / Comparar con TNS / A pagar 30 días) las ve el administrador o quien tenga el permiso de traer el corte. */}
          {puedeTraerBusint && vista === "tabla" && (
            <div style={{ display: "inline-flex", border: `1.5px solid ${C.border}`, borderRadius: 8, overflow: "hidden" }}>
              {[["busint", "Busint"], ["comparar", "Comparar con TNS"], ["pagar30", "A pagar (30 días)"]].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { setVistaDatos(k); if (k === "comparar" && empresaCxp === "ambas") setEmpresaCxp("yanko"); }}
                  style={{ padding: "8px 14px", border: "none", cursor: "pointer", fontSize: 13, fontFamily: "inherit", fontWeight: vistaDatos === k ? 800 : 500, background: vistaDatos === k ? C.ink : C.white, color: vistaDatos === k ? C.white : C.slate }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <Btn variant="secondary" onClick={() => setVista(vista === "tabla" ? "estadistica" : "tabla")}>
            {vista === "tabla" ? "📊 Estadística" : "📋 Ver tabla"}
          </Btn>
          {isAdmin && (
            <>
              <Btn variant="secondary" onClick={() => setShowManual(true)}>
                + Agregar manual
              </Btn>
              <Btn variant="danger" onClick={() => setShowImport(true)}>
                📥 Importar TNS
              </Btn>
              <Btn variant="secondary" onClick={() => setShowPlazos((v) => !v)} title="Días de plazo que da cada proveedor, para calcular vencimientos desde la emisión">
                ⏱ Plazos de pago
              </Btn>
            </>
          )}
          {/* (2026-12-10, a pedido de Fredy) El botón de traer el corte lo ve el administrador o quien tenga el permiso «contabilidad_cxp_traer_busint»; lo demás de arriba sigue solo para el administrador. */}
          {puedeTraerBusint && (
            <Btn onClick={traerCorteDesdeBusint} disabled={cargandoBusint} title="Trae el corte actual cruzando facturas y pagos de Busint, en vivo -- sin exportar ni subir Excel">
              {cargandoBusint ? "Consultando Busint..." : "🔄 Traer desde Busint"}
            </Btn>
          )}
        </div>
      </div>
      {errorBusint && (
        <div style={{ padding: "10px 14px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 16 }}>
          ⚠ {errorBusint}
        </div>
      )}
      {isAdmin && showPlazos && vista !== "estadistica" && (
        <PlazosPagoCxp proveedores={filasCorteBase} plazos={plazos} facturasGuardadas={facturasGuardadas} corteId={corteActivo?.id} onGuardar={guardarPlazo} onCerrar={() => setShowPlazos(false)} />
      )}
      {vista === "estadistica" ? (
        <EstadisticaCxpView totalAdeudado={totalAdeudado} calendario={calendario} />
      ) : puedeTraerBusint && vistaDatos === "pagar30" ? (
        <PagarTreintaDiasView
          empresaCxp={empresaCxp}
          corteYanko={empresaCxp === "indutex" ? null : corteActivo}
          filasYanko={empresaCxp === "indutex" ? [] : filasCorteBase}
          corteIndutex={empresaCxp === "indutex" ? corteActivo : corteIndutexAmbas}
          filasIndutex={empresaCxp === "indutex" ? filasCorteBase : filasCorteIndutexAmbas}
          manuales={manualesEmpresa}
          facturasGuardadas={facturasGuardadas}
          plazos={plazos}
        />
      ) : puedeTraerBusint && vistaDatos === "comparar" ? (
        <CuadreCxpView
          empresa={empresaCorte}
          setEmpresa={setEmpresaCxp}
          proveedoresBusint={filasCorte}
          corteActivo={corteActivo}
          detalleFacturas={detalleFacturasPorProveedor}
          facturasGuardadas={facturasGuardadas}
          plazos={plazos}
          onGuardarPlazo={guardarPlazo}
          prontoDias={prontoDias}
          onGuardarPronto={guardarProntoPago}
          onTraerBusint={traerCorteDesdeBusint}
          cargandoBusint={cargandoBusint}
        />
      ) : !hayProveedores ? (
        <div style={{ textAlign: "center", padding: 48, color: C.slate, fontSize: 14 }}>
          Aún no has importado ningún corte de Cuentas por Pagar. Usa "Importar TNS" para subir el primero.
        </div>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${totalAnticipos > 0 ? 5 : 3},1fr)`,
              gap: 14,
              marginBottom: 20,
            }}
          >
            <KPI icon="🧾" label="Total adeudado" value={fmtCOP(totalAdeudado)} color={C.violet} bg={C.violetBg} />
            {totalAnticipos > 0 && <KPI icon="💸" label="Anticipos a proveedores (a favor)" value={`−${fmtCOP(totalAnticipos)}`} color={C.green} bg={C.greenBg} />}
            {totalAnticipos > 0 && <KPI icon="⚖" label="Neto por pagar" value={fmtCOP(totalAdeudado - totalAnticipos)} color={C.blue} bg={C.blueBg} />}
            <KPI icon="⚠" label="Total vencido" value={fmtCOP(totalVencido)} color={C.amber} bg={C.amberBg} />
            <KPI icon="🔴" label="91+ días (más urgente)" value={fmtCOP(total91)} color={C.red} bg={C.redBg} />
          </div>
          <FranjaVencimientosCxp proveedores={filasCorte} fechaCorte={corteActivo?.fechaCorte} nPlazo={nPlazoAplicado} nTotal={filasCorte.length} />
          {isAdmin && filasAnticipos.length === 0 && <ChequeoAnticiposCxp chequeo={diagAnticipos} />}
          {filasAnticipos.length > 0 && <AnticiposCxpPanel filas={filasAnticipos} total={totalAnticipos} diag={isAdmin ? diagAnticipos?.diag || null : null} />}
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 14, flexWrap: "wrap" }}>
            <div style={{ width: 240 }}>
              <FInput value={busquedaProveedor} onChange={setBusquedaProveedor} placeholder="Buscar proveedor..." icon="🔍" />
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <Btn small variant={!origenFiltro ? "primary" : "secondary"} onClick={() => setOrigenFiltro("")}>Todas</Btn>
              <Btn small variant={origenFiltro === "corte" ? "primary" : "secondary"} onClick={() => setOrigenFiltro("corte")}>Busint</Btn>
              <Btn small variant={origenFiltro === "manual" ? "primary" : "secondary"} onClick={() => setOrigenFiltro("manual")}>Manual</Btn>
            </div>
            <span style={{ fontSize: 12, color: C.slate, fontWeight: 600 }}>Ordenar por:</span>
            <select
              value={orden}
              onChange={(e) => setOrden(e.target.value)}
              style={{
                padding: "6px 10px",
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                fontSize: 12,
                color: C.ink,
                background: C.white,
                outline: "none",
                fontFamily: "inherit",
              }}
            >
              <option value="total">Total (mayor a menor)</option>
              <option value="0-30">0-30 días</option>
              <option value="31-60">31-60 días</option>
              <option value="61-90">61-90 días</option>
              <option value="91">Más atrasado (91+ días)</option>
              <option value="nombre">Nombre</option>
            </select>
            <span style={{ fontSize: 13, fontWeight: 800, color: ORDEN_INFO[orden]?.color || C.ink }}>
              {fmtCOP(ORDEN_INFO[orden]?.monto || 0)}
            </span>
            <span style={{ fontSize: 11, color: C.slate, fontWeight: 600 }}>
              {ORDEN_INFO[orden]?.label}
            </span>
          </div>
          {filas.length === 0 ? (
            <div style={{ textAlign: "center", padding: 48, color: C.slate, fontSize: 14 }}>
              {busquedaProveedor.trim()
                ? `No se encontraron proveedores que coincidan con "${busquedaProveedor.trim()}".`
                : "No hay proveedores para el filtro seleccionado."}
            </div>
          ) : (
          <div style={{ background: C.white, borderRadius: 14, border: `1px solid ${C.border}`, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink }}>
                  {["Proveedor", "Por vencer", "0-30", "31-60", "61-90", "91+", "Total", ""].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: "10px 12px",
                        color: C.seam,
                        textAlign: h === "Proveedor" ? "left" : "right",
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
                {grupos.map((g) => {
                  const abierta = categoriasAbiertas.has(g.id);
                  return (
                  <Fragment key={g.id}>
                    <tr
                      onClick={() => toggleCategoriaAbierta(g.id)}
                      style={{ background: C.canvas, cursor: "pointer" }}
                    >
                      <td colSpan={8} style={{ padding: "8px 12px", borderTop: `2px solid ${C.border}`, borderBottom: `1px solid ${C.border}` }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                          <span style={{ fontWeight: 800, fontSize: 11, color: C.slate, textTransform: "uppercase", letterSpacing: "0.03em", display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <span style={{ display: "inline-block", transition: "transform 0.15s", transform: abierta ? "rotate(90deg)" : "none", fontSize: 10 }}>
                              ›
                            </span>
                            {g.label} <span style={{ fontWeight: 500, textTransform: "none" }}>({g.filas.length})</span>
                          </span>
                          <span style={{ fontWeight: 800, fontSize: 12, color: C.ink }}>{fmtCOP(g.subtotal)}</span>
                        </div>
                      </td>
                    </tr>
                    {abierta && g.filas.map((f, i) => {
                      const facturasDetalle = detalleFacturasPorProveedor[f.nombre];
                      const expandido = verFacturasDe === f.nombre;
                      const categoriaManual = categoriaManualDeProveedor(f.nombre);
                      const categoriaActual = categoriaManual || categoriaPorConceptoDeProveedor(f.nombre);
                      return (
                        <Fragment key={`${f.origen}-${f.id || i}`}>
                        <tr
                          style={{
                            background: f.dias91mas > 0 ? C.redBg : i % 2 === 0 ? C.canvas : C.white,
                            borderBottom: `1px solid ${C.border}`,
                          }}
                        >
                          <td style={{ padding: "8px 12px", fontWeight: 600, color: C.ink }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                              {f.nombreMostrado}
                              {f.codigoSinNombre && (
                                <button
                                  onClick={() => setRenombrandoProveedor(f.codigoSinNombre)}
                                  title="Ponerle nombre real a este proveedor"
                                  style={{ background: "none", border: "none", cursor: "pointer", fontSize: 10, opacity: 0.55, padding: 0 }}
                                >
                                  ✏️
                                </button>
                              )}
                              <button
                                onClick={() => setCategorizando(f.nombre)}
                                title={categoriaActual ? `Categoría${categoriaManual ? "" : " (automática por concepto)"}: ${categoriasLista.find((c) => c.id === categoriaActual)?.label || categoriaActual}` : "Asignar categoría"}
                                style={{ background: "none", border: "none", cursor: "pointer", fontSize: 10, opacity: categoriaActual ? 0.85 : 0.35, padding: 0 }}
                              >
                                🏷️
                              </button>
                            </span>{" "}
                            {f.origen === "manual" && <span style={{ fontSize: 10, color: C.slate, fontWeight: 400 }}>(manual)</span>}
                            {(f.anticiposTotal || 0) > 0 && <span title="Anticipo a favor ya pagado a este proveedor y sin cruzar con facturas" style={{ marginLeft: 6, fontSize: 10, color: C.green, fontWeight: 700 }}>anticipo −{fmtCOP(f.anticiposTotal)}</span>}
                          </td>
                          <td style={{ padding: "8px 12px", textAlign: "right", color: C.slate }}>{fmtCOP(f.porVencer)}</td>
                          <td style={{ padding: "8px 12px", textAlign: "right", color: C.slate }}>{fmtCOP(f.dias0a30)}</td>
                          <td style={{ padding: "8px 12px", textAlign: "right", color: C.slate }}>{fmtCOP(f.dias31a60)}</td>
                          <td style={{ padding: "8px 12px", textAlign: "right", color: C.slate }}>{fmtCOP(f.dias61a90)}</td>
                          <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: f.dias91mas > 0 ? 800 : 500, color: f.dias91mas > 0 ? C.red : C.slate }}>
                            {fmtCOP(f.dias91mas)}
                          </td>
                          <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 800, color: C.ink }}>{fmtCOP(f.total)}</td>
                          <td style={{ padding: "8px 8px", textAlign: "center", whiteSpace: "nowrap" }}>
                            {facturasDetalle && (
                              <button
                                onClick={() => setVerFacturasDe(expandido ? null : f.nombre)}
                                title="Ver el detalle de facturas de este proveedor (de la última consulta en vivo a Busint)"
                                style={{
                                  background: C.violetBg || C.canvas,
                                  border: "none",
                                  borderRadius: 6,
                                  padding: "4px 8px",
                                  color: C.violet || C.ink,
                                  fontWeight: 700,
                                  fontSize: 10,
                                  cursor: "pointer",
                                  marginRight: 6,
                                }}
                              >
                                {expandido ? "▲ Ocultar facturas" : "🔍 Ver facturas"}
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                onClick={() =>
                                  f.origen === "manual"
                                    ? onDeleteManual(f.id)
                                    : onDeleteProveedorCorte(f.corteId || corteActivo.id, f.nombre)
                                }
                                title="Eliminar proveedor"
                                style={{
                                  background: C.redBg,
                                  border: "none",
                                  borderRadius: 6,
                                  padding: "4px 8px",
                                  color: C.red,
                                  fontWeight: 700,
                                  fontSize: 11,
                                  cursor: "pointer",
                                }}
                              >
                                ✕
                              </button>
                            )}
                          </td>
                        </tr>
                        {expandido && facturasDetalle && (
                          <tr>
                            <td colSpan={8} style={{ padding: "0 12px 14px", background: i % 2 === 0 ? C.canvas : C.white }}>
                              <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden" }}>
                                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                                  <thead>
                                    <tr style={{ background: C.canvas }}>
                                      {["N° Factura", "Concepto", "Emitida", "Vence", "Días vencido", "Fac. Total", "Pagado", "Descuento", "Devolución", "Saldo"].map((h) => (
                                        <th key={h} style={{ padding: "6px 10px", color: C.slate, textAlign: h === "N° Factura" || h === "Concepto" ? "left" : "right", fontWeight: 700, fontSize: 9.5, textTransform: "uppercase", whiteSpace: "nowrap" }}>{h}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {[...facturasDetalle].sort((a, b) => b.saldo - a.saldo).map((fac, j) => (
                                      <tr key={fac.nfact || j} style={{ borderTop: `1px solid ${C.border}` }}>
                                        <td style={{ padding: "6px 10px", fontWeight: 700, color: C.ink }}>{fac.nfact}</td>
                                        <td style={{ padding: "6px 10px", color: C.slate }}>
                                          {fac.concepto ? (
                                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                              {nombresConcepto?.[fac.concepto] || fac.concepto}
                                              <button
                                                onClick={() => setRenombrandoConcepto(fac.concepto)}
                                                title="Ponerle nombre a este código de concepto"
                                                style={{ background: "none", border: "none", cursor: "pointer", fontSize: 10, opacity: 0.55, padding: 0 }}
                                              >
                                                ✏️
                                              </button>
                                            </span>
                                          ) : (
                                            "—"
                                          )}
                                        </td>
                                        <td style={{ padding: "6px 10px", textAlign: "right", color: C.slate }}>{fac.fechaEmisionISO || "—"}</td>
                                        <td style={{ padding: "6px 10px", textAlign: "right", color: C.slate }}>{fac.fechaVctoISO || "—"}</td>
                                        <td style={{ padding: "6px 10px", textAlign: "right", color: fac.diasVencido > 90 ? C.red : C.slate }}>{fac.diasVencido}</td>
                                        <td style={{ padding: "6px 10px", textAlign: "right", color: C.slate }}>{fmtCOP(fac.facTotal)}</td>
                                        <td style={{ padding: "6px 10px", textAlign: "right", color: C.slate }}>{fmtCOP(fac.pagado)}</td>
                                        <td style={{ padding: "6px 10px", textAlign: "right", color: fac.descuento > 0 ? (C.green || C.slate) : C.slate }}>{fac.descuento > 0 ? fmtCOP(fac.descuento) : "—"}</td>
                                        <td style={{ padding: "6px 10px", textAlign: "right", color: fac.devolucion > 0 ? (C.green || C.slate) : C.slate }}>{fac.devolucion > 0 ? fmtCOP(fac.devolucion) : "—"}</td>
                                        <td style={{ padding: "6px 10px", textAlign: "right", fontWeight: 800, color: C.ink }}>{fmtCOP(fac.saldo)}</td>
                                      </tr>
                                    ))}
                                    {!facturasDetalle.length && (
                                      <tr><td colSpan={10} style={{ padding: "8px 10px", color: C.slate, fontStyle: "italic" }}>Sin facturas con saldo pendiente para este proveedor.</td></tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
          {isAdmin && corteActivo && (
            <div style={{ marginTop: 14, textAlign: "right" }}>
              <button
                onClick={() => onDeleteCorte(corteActivo.id)}
                style={{ background: "none", border: "none", color: C.red, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
              >
                🗑 Eliminar este corte
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
// ─── HOME CONTABILIDAD ────────────────────────────────────────────────────────
// (2026-10-05, a pedido de Fredy) Un solo botón del menú, "Cartera Clientes", que
// agrupa Saldos de clientes, Cuadre por cliente y Valorización por marca.
// Cada pestaña se monta la primera vez que se abre y luego se queda oculta (no
// vuelve a consultar Busint al cambiar de pestaña).
const PESTANAS_CARTERA = [
  { id: "saldos", icon: "💳", label: "Saldos de clientes" },
  { id: "cuadre", icon: "⚖️", label: "Cuadre por cliente" },
  { id: "valorizacion", icon: "💲", label: "Valorización por marca" },
];
const CLAVE_PESTANA_CARTERA = "contabilidad_cartera_clientes_pestana";
function CarteraClientesView({ currentUser, pedidos }) {
  const [pestana, setPestana] = useState(() => {
    try {
      const guardada = window.localStorage.getItem(CLAVE_PESTANA_CARTERA);
      return PESTANAS_CARTERA.some((t) => t.id === guardada) ? guardada : PESTANAS_CARTERA[0].id;
    } catch (e) {
      return PESTANAS_CARTERA[0].id;
    }
  });
  const [visitadas, setVisitadas] = useState(() => ({ [pestana]: true }));
  function elegir(id) {
    setPestana(id);
    setVisitadas((v) => ({ ...v, [id]: true }));
    try {
      window.localStorage.setItem(CLAVE_PESTANA_CARTERA, id);
    } catch (e) {
      // sin almacenamiento: solo no se recuerda la pestaña
    }
  }
  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 800, color: C.ink, marginBottom: 12 }}>🏷️ Cartera Clientes</div>
      <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        {PESTANAS_CARTERA.map((t) => (
          <span key={t.id} onClick={() => elegir(t.id)} style={{ padding: "8px 16px", borderRadius: 999, fontSize: 13, fontWeight: 700, cursor: "pointer", background: t.id === pestana ? C.ink : C.white, color: t.id === pestana ? C.white : C.slate, border: `1px solid ${t.id === pestana ? C.ink : C.border}` }}>
            {t.icon} {t.label}
          </span>
        ))}
      </div>
      {visitadas.saldos && <div style={{ display: pestana === "saldos" ? "block" : "none" }}><SaldosClientesView currentUser={currentUser} /></div>}
      {visitadas.cuadre && <div style={{ display: pestana === "cuadre" ? "block" : "none" }}><CuadrePorClienteView currentUser={currentUser} pedidos={pedidos} /></div>}
      {visitadas.valorizacion && <div style={{ display: pestana === "valorizacion" ? "block" : "none" }}><ValorizacionPorMarcaView pedidos={pedidos} /></div>}
    </div>
  );
}
function HomeContabilidad({ onGoModulo }) {
  const MODULOS = [
    {
      id: "flujo_caja",
      icon: "💰",
      label: "Flujo de Caja",
      desc: "Ingresos, egresos y saldo mensual",
      color: C.green,
      bg: C.greenBg,
      activo: true,
    },
    {
      id: "informes",
      icon: "📊",
      label: "Informes",
      desc: "Reportes financieros y análisis",
      color: C.blue,
      bg: C.blueBg,
      activo: false,
    },
    {
      id: "cuentas",
      icon: "📋",
      label: "Cuentas por Cobrar",
      desc: "Seguimiento de cartera",
      color: C.violet,
      bg: C.violetBg,
      activo: false,
    },
    {
      id: "presupuesto",
      icon: "📅",
      label: "Presupuesto",
      desc: "Planificación financiera",
      color: C.amber,
      bg: C.amberBg,
      activo: false,
    },
  ];
  return (
    <div>
      <div style={{ marginBottom: 28 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: C.ink }}>
          💰 Contabilidad
        </h2>
        <p style={{ margin: "6px 0 0", fontSize: 14, color: C.slate }}>
          Gestión financiera de Industrias Yanko
        </p>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))",
          gap: 16,
        }}
      >
        {MODULOS.map((m) => (
          <div
            key={m.id}
            onClick={m.activo ? () => onGoModulo(m.id) : undefined}
            style={{
              background: C.white,
              borderRadius: 14,
              padding: 22,
              border: `1.5px solid ${m.activo ? C.border : "#EDEDF2"}`,
              cursor: m.activo ? "pointer" : "default",
              opacity: m.activo ? 1 : 0.6,
              transition: "all 0.2s",
              position: "relative",
            }}
            onMouseEnter={(e) => {
              if (m.activo) {
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.borderColor = m.color;
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "none";
              e.currentTarget.style.borderColor = m.activo
                ? C.border
                : "#EDEDF2";
            }}
          >
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: 12,
                background: m.bg,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 24,
                marginBottom: 14,
              }}
            >
              {m.icon}
            </div>
            <div
              style={{
                fontWeight: 800,
                fontSize: 15,
                color: C.ink,
                marginBottom: 6,
              }}
            >
              {m.label}
            </div>
            <div
              style={{
                fontSize: 12,
                color: C.slate,
                lineHeight: 1.5,
                marginBottom: 12,
              }}
            >
              {m.desc}
            </div>
            {m.activo ? (
              <div style={{ fontSize: 12, fontWeight: 700, color: m.color }}>
                Entrar →
              </div>
            ) : (
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: C.slate,
                  background: "#EDEDF2",
                  padding: "3px 10px",
                  borderRadius: 20,
                  display: "inline-block",
                }}
              >
                Próximamente
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
// ─── ROOT MÓDULO CONTABILIDAD ─────────────────────────────────────────────────
// ─── VALORIZACIÓN POR MARCA ──────────────────────────────────────────────────
// (2026-10-05, a pedido de Fredy) Cuánto vale lo que hay hoy en el tubo
// productivo, por marca (= cliente): prendas de cada etapa × precio
// matriculado (precioPM) de cada referencia en Busint. Etapas: Inventario en
// Corte, Bodega Materia Prima, En Planta, Semiterminado y Producto
// Terminado. NO se usa "Cortado total" (cantCortada) como etapa porque es un
// acumulado histórico -- sumarlo duplicaría lo que ya está en las demás
// etapas. Opcional (botón, apagado por defecto): "Sin cortar" = lo que los
// pedidos abiertos de Atlas piden menos lo ya cortado en Busint, misma
// cuenta que la pantalla Producción.
const ETAPAS_VALORIZACION = [
  { id: "corte", label: "Inventario en Corte", corto: "Corte", color: C.red, bg: C.redBg },
  { id: "matPrima", label: "Bodega Materia Prima", corto: "Mat. Prima", color: C.amber, bg: C.amberBg },
  { id: "planta", label: "En Planta", corto: "Planta", color: C.blue, bg: C.blueBg },
  { id: "semi", label: "Semiterminado", corto: "Semiterm.", color: C.violet, bg: C.violetBg },
  { id: "pt", label: "Producto Terminado", corto: "Prod. Terminado", color: C.green, bg: C.greenBg },
];
const CLIENTE_SIN_ASOCIAR = "__SIN_CLIENTE_ASOCIADO__";
function agruparClienteBusintValorizacion(nombre) {
  // Misma regla de Kamila que usa Planeación (clienteAgrupado).
  return nombre === "KAMILA GROUP SAS-KAMILA COLOMBIA" || nombre === "KAMILA VENEZUELA-KAMILA VENEZUELA"
    ? "KAMILA (COLOMBIA + VENEZUELA)"
    : nombre;
}
function normalizarNombreCliente(s) {
  return String(s || "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t && !["SAS", "LTDA", "SA", "CIA", "LIMITADA", "S", "A"].includes(t))
    .join(" ");
}
// Empareja el nombre de cliente de un pedido de Atlas con UNO de los nombres
// crudos de Busint: igual > el más corto que lo contiene > el más largo que
// está contenido en él. Siempre devuelve a lo sumo uno (así un pedido nunca
// se cuenta dos veces) o null si no hay con qué emparejar.
function emparejarClientePedido(nombrePedido, nombresBusint) {
  const a = normalizarNombreCliente(nombrePedido);
  if (a.length < 3) return null;
  const candidatos = nombresBusint.map((n) => ({ n, b: normalizarNombreCliente(n) })).filter((x) => x.b.length >= 3);
  const igual = candidatos.find((x) => x.b === a);
  if (igual) return igual.n;
  const contienen = candidatos.filter((x) => x.b.includes(a)).sort((x, y) => x.b.length - y.b.length || x.n.localeCompare(y.n));
  if (contienen.length) return contienen[0].n;
  const contenidos = candidatos.filter((x) => a.includes(x.b)).sort((x, y) => y.b.length - x.b.length || x.n.localeCompare(y.n));
  return contenidos.length ? contenidos[0].n : null;
}
function calcularValorizacion({ lotes, precios, pedidos, incluirSinCortar, sinCortarBusint }) {
  const clientes = new Map();
  const precioDe = (ref) => Number(precios?.[normalizarRefComparacion(ref)]) || 0;
  function getCliente(nombre) {
    if (!clientes.has(nombre)) clientes.set(nombre, { cliente: nombre, filas: new Map() });
    return clientes.get(nombre);
  }
  function getFila(c, ref, categoria) {
    if (!c.filas.has(ref)) {
      c.filas.set(ref, { ref, categoria: "", precio: precioDe(ref), unid: { corte: 0, matPrima: 0, planta: 0, semi: 0, pt: 0 }, cortado: 0, pedidoTotal: 0, sinCortar: 0 });
    }
    const f = c.filas.get(ref);
    if (!f.categoria && categoria) f.categoria = categoria;
    return f;
  }
  const nombresBusint = [];
  (lotes || []).forEach((l) => {
    const ref = String(l.referencia || "").trim().toUpperCase();
    if (!ref) return;
    const crudo = String(l.nombreCliente || "(Sin cliente)");
    if (!nombresBusint.includes(crudo)) nombresBusint.push(crudo);
    const c = getCliente(agruparClienteBusintValorizacion(crudo));
    const f = getFila(c, ref, l.categoria);
    f.cortado += Number(l.cantCortada) || 0;
    f.unid.corte += Number(l.invCorte) || 0;
    f.unid.matPrima += Number(l.invBMP) || 0;
    f.unid.planta += Number(l.invPlanta) || 0;
    // Mismo criterio que construirLotesDesdeBusintGen (Planeación): Semiterminado
    // = bodega de semiterminado + inventario en proceso; si ambos números son
    // idénticos se cuenta una sola vez (Busint reporta el mismo trabajo dos veces).
    const semiRaw = Number(l.invSemiterminado) || 0;
    const procRaw = Number(l.invProceso) || 0;
    f.unid.semi += semiRaw === procRaw ? semiRaw : semiRaw + procRaw;
    f.unid.pt += Number(l.invBPT) || 0;
  });
  const nombresSinAsociar = new Set();
  if (incluirSinCortar && Array.isArray(sinCortarBusint)) {
    // (2026-10, a pedido de Fredy) "Sin cortar" calculado pedido por pedido en el
    // servidor (getDisponibleParaDespachar): pedido de Busint - lo ya despachado -
    // lo que está en etapas (corte, planta, semiterminado, BPT). Así un pedido viejo
    // que sigue "activo" en Atlas pero ya se despachó en Busint deja de contar.
    sinCortarBusint.forEach((it) => {
      const ref = String(it.ref || "").trim().toUpperCase();
      const unid = Number(it.unid) || 0;
      if (!ref || unid <= 0) return;
      const crudo = emparejarClientePedido(it.cliente, nombresBusint);
      const c = getCliente(agruparClienteBusintValorizacion(crudo || String(it.cliente || "(Sin cliente)")));
      const f = getFila(c, ref, "");
      f.sinCortar += unid;
      if (!f.pedidosSinCortar) f.pedidosSinCortar = [];
      f.pedidosSinCortar.push({ numPed: it.numPed, unid });
    });
  } else if (incluirSinCortar) {
    (pedidos || []).filter((p) => p && p.estado !== "cerrado").forEach((p) => {
      const crudo = emparejarClientePedido(p.cliente, nombresBusint);
      const nombre = crudo ? agruparClienteBusintValorizacion(crudo) : CLIENTE_SIN_ASOCIAR;
      if (!crudo && p.cliente) nombresSinAsociar.add(String(p.cliente));
      const c = getCliente(nombre);
      (p.referencias || []).forEach((r) => {
        const ref = String(r.ref || "").trim().toUpperCase();
        if (!ref) return;
        getFila(c, ref, "").pedidoTotal += Number(r.total) || 0;
      });
    });
    clientes.forEach((c) => {
      c.filas.forEach((f) => {
        // Sin cliente asociado no se puede restar lo cortado: se cuenta el pedido completo.
        f.sinCortar = Math.max(0, f.pedidoTotal - f.cortado);
      });
    });
  }
  const totalEtapa = () => ({ valor: 0, unid: 0 });
  const totales = { sinCortar: totalEtapa(), corte: totalEtapa(), matPrima: totalEtapa(), planta: totalEtapa(), semi: totalEtapa(), pt: totalEtapa(), valor: 0, unid: 0, unidValoradas: 0 };
  const sinPrecio = new Map();
  const lista = [];
  clientes.forEach((c) => {
    const r = { cliente: c.cliente, esSinAsociar: c.cliente === CLIENTE_SIN_ASOCIAR, etapas: { sinCortar: totalEtapa(), corte: totalEtapa(), matPrima: totalEtapa(), planta: totalEtapa(), semi: totalEtapa(), pt: totalEtapa() }, valor: 0, unid: 0, filas: [] };
    c.filas.forEach((f) => {
      const u = { ...f.unid, sinCortar: f.sinCortar };
      let unidFila = 0;
      Object.keys(u).forEach((k) => {
        const n = u[k] || 0;
        if (!n) return;
        unidFila += n;
        const valor = f.precio > 0 ? n * f.precio : 0;
        r.etapas[k].unid += n;
        r.etapas[k].valor += valor;
        totales[k].unid += n;
        totales[k].valor += valor;
      });
      if (!unidFila) return;
      const valorFila = f.precio > 0 ? unidFila * f.precio : 0;
      r.valor += valorFila;
      r.unid += unidFila;
      totales.valor += valorFila;
      totales.unid += unidFila;
      if (f.precio > 0) totales.unidValoradas += unidFila;
      else {
        const sp = sinPrecio.get(f.ref) || { ref: f.ref, categoria: f.categoria, unid: 0, clientes: new Set() };
        sp.unid += unidFila;
        if (!sp.categoria && f.categoria) sp.categoria = f.categoria;
        sp.clientes.add(r.esSinAsociar ? "Pedidos sin cliente asociado" : c.cliente);
        sinPrecio.set(f.ref, sp);
      }
      r.filas.push({ ref: f.ref, categoria: f.categoria, precio: f.precio, unid: unidFila, valor: valorFila, etapas: u, pedidosSinCortar: f.pedidosSinCortar || [] });
    });
    if (r.unid > 0) {
      r.filas.sort((x, y) => y.valor - x.valor || y.unid - x.unid);
      lista.push(r);
    }
  });
  lista.sort((a, b) => (a.esSinAsociar ? 1 : 0) - (b.esSinAsociar ? 1 : 0) || b.valor - a.valor || b.unid - a.unid);
  const listaSinPrecio = [...sinPrecio.values()].sort((a, b) => b.unid - a.unid);
  const unidSinPrecio = listaSinPrecio.reduce((s, x) => s + x.unid, 0);
  return { clientes: lista, totales, listaSinPrecio, unidSinPrecio, nombresSinAsociar: [...nombresSinAsociar].sort() };
}
// Trae del servidor lo que falta por cortar, pedido por pedido (misma función que
// el reporte "Disponible para despachar"; puede tardar cerca de un minuto).
async function traerSinCortarBusint() {
  const resp = await httpsCallable(functionsClient, "getDisponibleParaDespachar", { timeout: 540000 })({});
  const items = [];
  (resp.data?.porCliente || []).forEach((g) => (g.filas || []).forEach((f) => {
    if (f.esPreorden || !(Number(f.etSinCortar) > 0)) return;
    items.push({ cliente: g.cliente, ref: f.ref, numPed: f.numPed, unid: Number(f.etSinCortar) || 0 });
  }));
  return items;
}
function ValorizacionPorMarcaView({ pedidos }) {
  const [lotes, setLotes] = useState(null);
  const [precios, setPrecios] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [actualizadoEn, setActualizadoEn] = useState(null);
  const [incluirSinCortar, setIncluirSinCortar] = useState(false);
  const [sinCortarBusint, setSinCortarBusint] = useState(null);
  const [cargandoSinCortar, setCargandoSinCortar] = useState(false);
  const [errorSinCortar, setErrorSinCortar] = useState("");
  const [clienteAbierto, setClienteAbierto] = useState(null);
  const [detalleGrande, setDetalleGrande] = useState(false);
  const [refAbierta, setRefAbierta] = useState(null);
  const [verSinPrecio, setVerSinPrecio] = useState(false);
  useEffect(() => {
    if (!clienteAbierto) return undefined;
    const alTeclear = (ev) => { if (ev.key === "Escape") setClienteAbierto(null); };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [clienteAbierto]);
  async function cargarSinCortar() {
    setCargandoSinCortar(true);
    setErrorSinCortar("");
    try {
      setSinCortarBusint(await traerSinCortarBusint());
    } catch (err) {
      setErrorSinCortar(err?.message || "No se pudo calcular lo que falta por cortar desde Busint.");
    } finally {
      setCargandoSinCortar(false);
    }
  }
  useEffect(() => {
    if (incluirSinCortar && sinCortarBusint === null && !cargandoSinCortar && !errorSinCortar) cargarSinCortar();
  }, [incluirSinCortar]);
  async function cargar() {
    setCargando(true);
    setError("");
    if (incluirSinCortar) cargarSinCortar();
    try {
      const [respLotes, respPrecios] = await Promise.all([
        httpsCallable(functionsClient, "getCargaPlaneacionDesdeBusintGen", { timeout: 300000 })(),
        httpsCallable(functionsClient, "getPreciosMatriculadosBusint", { timeout: 120000 })(),
      ]);
      setLotes(respLotes.data?.lotes || []);
      setPrecios(respPrecios.data?.precios || {});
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
  const datos = useMemo(
    () => (lotes && precios ? calcularValorizacion({
      lotes, precios, pedidos,
      // Mientras llega el cálculo de Busint no se muestra "sin cortar"; si falla, se usa el cálculo viejo con los pedidos de Atlas.
      incluirSinCortar: incluirSinCortar && (Array.isArray(sinCortarBusint) || !!errorSinCortar),
      sinCortarBusint,
    }) : null),
    [lotes, precios, pedidos, incluirSinCortar, sinCortarBusint, errorSinCortar]
  );
  const etapasVisibles = incluirSinCortar
    ? [{ id: "sinCortar", label: "Pedidos sin cortar", corto: "Sin cortar", color: C.ink, bg: C.canvas }, ...ETAPAS_VALORIZACION]
    : ETAPAS_VALORIZACION;
  const nombreVisible = (r) => (r.esSinAsociar ? "Pedidos sin cliente asociado" : r.cliente);
  const clienteDetalle = datos && clienteAbierto ? datos.clientes.find((c) => c.cliente === clienteAbierto) : null;
  async function exportarExcel() {
    if (!datos) return;
    const XLSX = await import("xlsx");
    const porCliente = datos.clientes.map((r) => {
      const fila = { Cliente: nombreVisible(r) };
      etapasVisibles.forEach((e) => {
        fila[`${e.corto} ($)`] = Math.round(r.etapas[e.id].valor);
        fila[`${e.corto} (prendas)`] = r.etapas[e.id].unid;
      });
      fila["Total ($)"] = Math.round(r.valor);
      fila["Total (prendas)"] = r.unid;
      fila["% del total"] = datos.totales.valor > 0 ? Math.round((r.valor / datos.totales.valor) * 1000) / 10 : 0;
      return fila;
    });
    const detalle = [];
    datos.clientes.forEach((r) =>
      r.filas.forEach((f) => {
        const fila = { Cliente: nombreVisible(r), Referencia: f.ref, Categoría: f.categoria, "Precio matriculado": f.precio > 0 ? f.precio : "SIN PRECIO EN BUSINT" };
        etapasVisibles.forEach((e) => {
          fila[`${e.corto} (prendas)`] = f.etapas[e.id] || 0;
        });
        fila["Total prendas"] = f.unid;
        fila["Valor ($)"] = f.precio > 0 ? Math.round(f.valor) : "no valorizada";
        detalle.push(fila);
      })
    );
    const sinPrecio = datos.listaSinPrecio.map((x) => ({ Referencia: x.ref, Categoría: x.categoria, Prendas: x.unid, Clientes: [...x.clientes].join(", ") }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(porCliente), "Por cliente");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detalle), "Detalle por referencia");
    if (sinPrecio.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sinPrecio), "Sin precio en Busint");
    XLSX.writeFile(wb, `valorizacion_por_marca_${today()}${incluirSinCortar ? "_con_sin_cortar" : ""}.xlsx`);
  }
  async function exportarDetalleCliente(r) {
    const XLSX = await import("xlsx");
    const filas = r.filas.map((f) => {
      const fila = { Referencia: f.ref, Categoría: f.categoria || "", "Precio matriculado": f.precio > 0 ? f.precio : "SIN PRECIO EN BUSINT" };
      etapasVisibles.forEach((e) => {
        fila[`${e.corto} (prendas)`] = f.etapas[e.id] || 0;
      });
      fila["Total prendas"] = f.unid;
      fila["Valor ($)"] = f.precio > 0 ? Math.round(f.valor) : "no valorizada";
      return fila;
    });
    const total = { Referencia: "TOTAL", Categoría: "", "Precio matriculado": "" };
    etapasVisibles.forEach((e) => {
      total[`${e.corto} (prendas)`] = r.etapas[e.id].unid;
    });
    total["Total prendas"] = r.unid;
    total["Valor ($)"] = Math.round(r.valor);
    filas.push(total);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), "Detalle");
    const nombreArchivo = nombreVisible(r).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase();
    XLSX.writeFile(wb, `valorizacion_${nombreArchivo}_${today()}${incluirSinCortar ? "_con_sin_cortar" : ""}.xlsx`);
  }
  const celdaValor = (e) => (
    <>
      {fmtCOP(e.valor)}
      <span style={{ display: "block", fontSize: 10, color: C.slate, fontWeight: 600 }}>{fmtNum(e.unid)} un.</span>
    </>
  );
  const thStyle = { background: C.ink, color: C.seam, fontSize: 10, fontWeight: 700, padding: "9px 12px", textAlign: "right", whiteSpace: "nowrap" };
  const tdStyle = { padding: "9px 12px", textAlign: "right", borderBottom: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums", fontSize: 12.5 };
  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 800, color: C.ink, marginBottom: 4 }}>💲 Valorización por marca</div>
      <div style={{ fontSize: 13, color: C.slate, marginBottom: 16, maxWidth: 820, lineHeight: 1.55 }}>
        Cada cliente con lo que tiene hoy en el tubo productivo (Corte, Bodega de Materia Prima, Planta, Semiterminado y Producto Terminado), multiplicado por el precio matriculado de cada referencia en Busint.
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <span style={{ fontSize: 12, color: C.slate }}>
          {cargando ? "Consultando Busint..." : actualizadoEn ? `En vivo desde Busint · Actualizado ${actualizadoEn.toLocaleTimeString("es-CO")}` : ""}
          {incluirSinCortar && cargandoSinCortar ? " · Calculando lo que falta por cortar pedido por pedido (puede tardar cerca de un minuto)..." : ""}
          {incluirSinCortar && errorSinCortar ? ` · No se pudo calcular desde Busint (${errorSinCortar}); se usa el cálculo con los pedidos de ATLAS.` : ""}
        </span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Btn small variant={incluirSinCortar ? "primary" : "secondary"} onClick={() => { setIncluirSinCortar((v) => !v); setClienteAbierto(null); }}>
            {incluirSinCortar ? "✔ Incluyendo lo que falta por cortar" : "Incluir lo que falta por cortar"}
          </Btn>
          <Btn small variant="success" onClick={exportarExcel} disabled={!datos}>📥 Exportar a Excel</Btn>
          <Btn small variant="secondary" onClick={cargar} disabled={cargando}>🔄 Actualizar</Btn>
        </div>
      </div>
      {error && (
        <div style={{ padding: 12, borderRadius: 8, background: C.redBg, color: C.red, fontSize: 13, fontWeight: 600, marginBottom: 16 }}>⚠ {error}</div>
      )}
      {cargando && !datos && <div style={{ padding: 24, textAlign: "center", color: C.slate, fontSize: 13 }}>Consultando Busint...</div>}
      {datos && (
        <>
          <div style={{ background: C.ink, color: C.white, borderRadius: 14, padding: "18px 22px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: C.seam, fontWeight: 700 }}>
                Total valorizado del tubo productivo{incluirSinCortar ? " + pedidos sin cortar" : ""}
              </div>
              <div style={{ fontSize: 30, fontWeight: 800, marginTop: 2 }}>{fmtCOP(datos.totales.valor)}</div>
            </div>
            <div style={{ fontSize: 12, color: C.seam, textAlign: "right" }}>
              {fmtNum(datos.totales.unid)} prendas · {fmtNum(datos.totales.unidValoradas)} valorizadas · {datos.clientes.filter((c) => !c.esSinAsociar).length} clientes
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
            {etapasVisibles.map((e) => (
              <div key={e.id} style={{ flex: 1, minWidth: 150, borderRadius: 11, padding: "11px 14px", background: e.bg, color: e.color, border: e.id === "sinCortar" ? `1px solid ${C.border}` : "none" }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, textTransform: "uppercase" }}>{e.label}</div>
                <div style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>{fmtCOP(datos.totales[e.id].valor)}</div>
                <div style={{ fontSize: 10.5, opacity: 0.8, fontWeight: 600 }}>{fmtNum(datos.totales[e.id].unid)} prendas</div>
              </div>
            ))}
          </div>
          {datos.listaSinPrecio.length > 0 && (
            <div style={{ background: C.amberBg, border: "1px solid #f0ddbb", borderLeft: `4px solid ${C.amber}`, borderRadius: 10, padding: "11px 14px", fontSize: 12.5, marginBottom: 14, lineHeight: 1.5, color: C.ink }}>
              ⚠️ <b>{fmtNum(datos.listaSinPrecio.length)} referencias no tienen precio matriculado en Busint</b> — {fmtNum(datos.unidSinPrecio)} prendas quedaron sin valorizar (no se contaron como $0 en silencio).{" "}
              <span style={{ cursor: "pointer", color: C.amber, fontWeight: 700, textDecoration: "underline" }} onClick={() => setVerSinPrecio(true)}>Ver cuáles ›</span>
            </div>
          )}
          {incluirSinCortar && datos.nombresSinAsociar.length > 0 && (
            <div style={{ background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 10, padding: "11px 14px", fontSize: 12, marginBottom: 14, lineHeight: 1.5, color: C.slate }}>
              <b style={{ color: C.ink }}>Pedidos sin cliente asociado:</b> no se pudo emparejar con un cliente de Busint el nombre {datos.nombresSinAsociar.map((n) => `"${n}"`).join(", ")}. Su valor aparece en una fila aparte y cuenta el pedido completo (no se pudo restar lo ya cortado).
            </div>
          )}
          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, textAlign: "left" }}>Marca (cliente)</th>
                  {etapasVisibles.map((e) => <th key={e.id} style={thStyle}>{e.corto}</th>)}
                  <th style={thStyle}>Total</th>
                  <th style={thStyle}>% del total</th>
                </tr>
              </thead>
              <tbody>
                {datos.clientes.map((r, i) => {
                  const pct = datos.totales.valor > 0 ? (r.valor / datos.totales.valor) * 100 : 0;
                  const sel = clienteAbierto === r.cliente;
                  return (
                    <tr key={r.cliente} onClick={() => setClienteAbierto(sel ? null : r.cliente)} style={{ cursor: "pointer", background: sel ? "#e9eef6" : i % 2 ? C.white : C.canvas }}>
                      <td style={{ ...tdStyle, textAlign: "left", fontWeight: 800, color: r.esSinAsociar ? C.amber : C.ink }}>{nombreVisible(r)}</td>
                      {etapasVisibles.map((e) => <td key={e.id} style={tdStyle}>{celdaValor(r.etapas[e.id])}</td>)}
                      <td style={{ ...tdStyle, fontWeight: 800 }}>{fmtCOP(r.valor)}<span style={{ display: "block", fontSize: 10, color: C.slate, fontWeight: 600 }}>{fmtNum(r.unid)} un.</span></td>
                      <td style={tdStyle}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-end" }}>
                          {pct.toFixed(1)}%
                          <div style={{ width: 70, height: 8, background: C.border, borderRadius: 4, overflow: "hidden" }}>
                            <div style={{ width: `${Math.min(100, pct)}%`, height: "100%", background: C.blue, borderRadius: 4 }} />
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td style={{ ...tdStyle, textAlign: "left", fontWeight: 800, background: "#efe9e1" }}>Total</td>
                  {etapasVisibles.map((e) => <td key={e.id} style={{ ...tdStyle, fontWeight: 800, background: "#efe9e1" }}>{fmtCOP(datos.totales[e.id].valor)}</td>)}
                  <td style={{ ...tdStyle, fontWeight: 800, background: "#efe9e1" }}>{fmtCOP(datos.totales.valor)}</td>
                  <td style={{ ...tdStyle, fontWeight: 800, background: "#efe9e1" }}>100%</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8, lineHeight: 1.5 }}>
            Cada cifra = prendas × precio matriculado de esa referencia, sumado. Debajo, en gris, las prendas. Clic en un cliente para abrir su detalle por referencia en una ventana.
          </div>
          {clienteDetalle && (() => {
            const filasOrdenadas = [...clienteDetalle.filas].sort((a, b) => (a.precio > 0 ? 1 : 0) - (b.precio > 0 ? 1 : 0));
            const nSinPrecio = clienteDetalle.filas.filter((f) => !(f.precio > 0)).length;
            return (
              <div
                onClick={() => setClienteAbierto(null)}
                style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.55)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: detalleGrande ? 8 : 20 }}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{ background: C.white, borderRadius: 14, width: "100%", maxWidth: detalleGrande ? "none" : 880, height: detalleGrande ? "100%" : "auto", maxHeight: detalleGrande ? "100%" : "88vh", overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 24px 80px rgba(26,26,46,0.18)" }}
                >
                  <div style={{ padding: "12px 16px", background: C.canvas, borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", color: C.ink }}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ fontWeight: 800, fontSize: 14 }}>{nombreVisible(clienteDetalle)} — detalle por referencia</div>
                      <div style={{ color: C.slate, fontWeight: 600, fontSize: 12, marginTop: 2 }}>
                        {fmtCOP(clienteDetalle.valor)} · {fmtNum(clienteDetalle.unid)} prendas · {clienteDetalle.filas.length} referencias
                        {nSinPrecio > 0 && <span style={{ marginLeft: 8, background: C.amberBg, color: C.amber, fontWeight: 800, fontSize: 10.5, padding: "2px 8px", borderRadius: 10 }}>{nSinPrecio} sin precio</span>}
                      </div>
                    </div>
                    <Btn small variant="secondary" onClick={() => exportarDetalleCliente(clienteDetalle)}>📥 Descargar Excel</Btn>
                    <Btn small variant="secondary" onClick={() => setDetalleGrande((g) => !g)}>{detalleGrande ? "⤡ Reducir" : "⤢ Agrandar"}</Btn>
                    <Btn small variant="secondary" onClick={() => setClienteAbierto(null)}>✕ Cerrar</Btn>
                  </div>
                  <div style={{ overflow: "auto", flex: 1 }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr>
                          <th style={{ ...thStyle, textAlign: "left", position: "sticky", top: 0 }}>Referencia</th>
                          <th style={{ ...thStyle, textAlign: "left", position: "sticky", top: 0 }}>Categoría</th>
                          <th style={{ ...thStyle, position: "sticky", top: 0 }}>Precio matric.</th>
                          <th style={{ ...thStyle, position: "sticky", top: 0 }}>Prendas</th>
                          <th style={{ ...thStyle, position: "sticky", top: 0 }}>Valor</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filasOrdenadas.map((f) => {
                          const claveRef = `${clienteDetalle.cliente}|${f.ref}`;
                          const abierta = refAbierta === claveRef;
                          return (
                            <Fragment key={f.ref}>
                              <tr onClick={() => setRefAbierta(abierta ? null : claveRef)} style={{ cursor: "pointer", background: abierta ? "#e9eef6" : f.precio > 0 ? undefined : C.amberBg }}>
                                <td style={{ ...tdStyle, textAlign: "left", fontWeight: 800 }}><span style={{ color: C.blue, marginRight: 6 }}>{abierta ? "▾" : "▸"}</span>{f.ref}</td>
                                <td style={{ ...tdStyle, textAlign: "left", fontWeight: 600 }}>{f.categoria || "—"}</td>
                                <td style={tdStyle}>
                                  {f.precio > 0 ? fmtCOP(f.precio) : <span style={{ background: C.white, color: C.amber, fontWeight: 800, fontSize: 10, padding: "2px 8px", borderRadius: 10 }}>sin precio en Busint</span>}
                                </td>
                                <td style={tdStyle}>{fmtNum(f.unid)}</td>
                                <td style={{ ...tdStyle, fontWeight: 800, color: f.precio > 0 ? C.ink : C.amber }}>{f.precio > 0 ? fmtCOP(f.valor) : "no valorizada"}</td>
                              </tr>
                              {abierta && (
                                <tr>
                                  <td colSpan={5} style={{ background: C.canvas, padding: "12px 16px", borderBottom: `1px solid ${C.border}` }}>
                                    <div style={{ fontSize: 11, color: C.slate, marginBottom: 8, fontWeight: 700, textTransform: "uppercase" }}>¿Dónde está {f.ref}? ({fmtNum(f.unid)} prendas)</div>
                                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                      {etapasVisibles.map((e) => {
                                        const n = f.etapas[e.id] || 0;
                                        return (
                                          <div key={e.id} style={{ minWidth: 118, borderRadius: 10, padding: "8px 12px", background: n > 0 ? C.violetBg : C.white, border: n > 0 ? `2px solid ${C.violet}` : `1px solid ${C.border}`, opacity: n > 0 ? 1 : 0.45 }}>
                                            <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", color: C.slate }}>{e.corto}</div>
                                            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>{fmtNum(n)} un.</div>
                                            <div style={{ fontSize: 11, color: C.slate }}>{f.precio > 0 ? fmtCOP(n * f.precio) : "sin precio"}</div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                    {incluirSinCortar && (f.pedidosSinCortar || []).length > 0 && (
                                      <div style={{ fontSize: 11, color: C.slate, marginTop: 8 }}>
                                        <b>Sin cortar viene de:</b> {f.pedidosSinCortar.map((x) => `#${x.numPed} (${fmtNum(x.unid)} un.)`).join(" · ")}
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}
        </>
      )}
      {verSinPrecio && datos && (
        <Modal title="Referencias sin precio matriculado en Busint" onClose={() => setVerSinPrecio(false)} width={640}>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 10, lineHeight: 1.5 }}>
            Completa el precio matriculado de estas referencias en Busint y pulsa “Actualizar”. Mientras tanto no suman al valor total.
          </div>
          <div style={{ overflow: "auto", maxHeight: "55vh" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, textAlign: "left" }}>Referencia</th>
                  <th style={{ ...thStyle, textAlign: "left" }}>Categoría</th>
                  <th style={thStyle}>Prendas</th>
                  <th style={{ ...thStyle, textAlign: "left" }}>Cliente(s)</th>
                </tr>
              </thead>
              <tbody>
                {datos.listaSinPrecio.map((x) => (
                  <tr key={x.ref}>
                    <td style={{ ...tdStyle, textAlign: "left", fontWeight: 800 }}>{x.ref}</td>
                    <td style={{ ...tdStyle, textAlign: "left" }}>{x.categoria || "—"}</td>
                    <td style={tdStyle}>{fmtNum(x.unid)}</td>
                    <td style={{ ...tdStyle, textAlign: "left", fontSize: 11.5 }}>{[...x.clientes].join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── SALDOS DE CLIENTES (Busint + TNS Industrias Yanko + TNS Indutex) ────────
// (2026-10-05, a pedido de Fredy) Junta lado a lado el saldo de cada cliente
// en tres fuentes: la cartera de Busint (en vivo, tabla ia_carteracxc_data, ver
// getResumenCarteraClientesBusintBD en functions/index.js) y el reporte
// "Cartera pendiente por edades" de TNS, uno por empresa (Industrias Yanko e
// Indutex), que se sube como Excel y se guarda en Firestore
// (contabilidad_saldos_tns/{yanko|indutex}). Por cliente se elige dónde debe
// vivir su saldo (Solo TNS / Solo Busint / Ambos) -- guardado en
// contabilidad_saldos_config/main -- y de ahí sale el estado: un cliente "Solo
// TNS" debe tener Busint en cero (si no, alerta), uno "Solo Busint" (ej. Gilcar,
// traslado externo que nunca se factura por TNS) no debe tener saldo en TNS.
// OJO con el Excel de TNS: el anticipo viene con "Saldo" = 0 y el valor real
// (negativo) en las columnas de edades ("Por vencer", "0 - 30"...), así que el
// saldo de un cliente = suma de TODAS las columnas de edades, NO la columna "Saldo".
const EMPRESAS_TNS = [
  { id: "yanko", nombre: "Industrias Yanko" },
  { id: "indutex", nombre: "Indutex" },
];
const COLUMNAS_EDADES_TNS = ["Por vencer", "0 - 30", "31 - 60", "61 - 90", "91 - 120", "121 - 180", "181 - 360", "360+"];
const DONDE_SALDO = [
  { id: "definir", label: "Por definir" },
  { id: "tns", label: "Solo TNS" },
  { id: "busint", label: "Solo Busint" },
  { id: "ambos", label: "Ambos" },
];
const SIN_PAREJA_BUSINT = "NINGUNO";
function fmtSaldo(n) {
  const v = Math.round(Number(n) || 0);
  return `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("es-CO")}`;
}
function claveCampoSaldos(s) {
  return String(s || "").replace(/[./\s]/g, "_");
}
function corteDesdeNombreArchivo(nombre) {
  const m = String(nombre || "").match(/(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}${m[4] ? ` ${m[4]}:${m[5] || "00"}` : ""}`;
}
async function leerCarteraTNS(file) {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const hoja = wb.Sheets[wb.SheetNames[0]];
  const filas = XLSX.utils.sheet_to_json(hoja, { defval: null });
  if (!filas.length) throw new Error("El archivo está vacío.");
  const cols = Object.keys(filas[0]);
  const faltan = ["Nombre"].concat(cols.includes("NIT Tercero") ? [] : cols.includes("Código Tercero") ? [] : ["NIT Tercero"]).filter((c) => !cols.includes(c));
  const columnasEdades = COLUMNAS_EDADES_TNS.filter((c) => cols.includes(c));
  if (faltan.length || (!columnasEdades.length && !cols.includes("Saldo"))) {
    throw new Error('No parece el reporte "Cartera pendiente por edades" de TNS (faltan columnas como Nombre, NIT Tercero o las de edades).');
  }
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const porCliente = new Map();
  const detalle = [];
  filas.forEach((f) => {
    const nit = String(f["NIT Tercero"] || f["Código Tercero"] || "").trim();
    const nombre = String(f["Nombre"] || "").trim();
    const clave = nit || nombre;
    if (!clave) return;
    if (!porCliente.has(clave)) porCliente.set(clave, { nit: nit || clave, nombre, saldo: 0, vencido: 0, filas: 0 });
    const c = porCliente.get(clave);
    const saldoFila = columnasEdades.length ? columnasEdades.reduce((s, k) => s + num(f[k]), 0) : num(f["Saldo"]);
    c.saldo += saldoFila;
    // (2026-10-05, a pedido de Fredy) Detalle por factura/anticipo, solo de los
    // clientes de "Cuadre por cliente" (para no guardar toda la cartera en
    // Firestore): alimenta las ventanas "ver detalle" de esa pantalla.
    if (CLIENTES_CUADRE.some((cl) => coincideClienteCuadre(cl, nit, nombre))) {
      detalle.push({
        nit: nit || clave,
        nombre,
        numero: String(f["Número"] ?? "").trim(),
        emision: fechaTNSaISO(f["Fecha Emisión"]),
        vence: fechaTNSaISO(f["Fecha Vencimiento"]),
        dias: f["Días Vencimiento"] === null || f["Días Vencimiento"] === undefined || f["Días Vencimiento"] === "" ? null : num(f["Días Vencimiento"]),
        valorInicial: num(f["Valor Inicial"]),
        abonado: num(f["Valor Abonado"]),
        saldo: Math.round(saldoFila * 100) / 100,
      });
    }
    if (columnasEdades.length) c.vencido += columnasEdades.filter((k) => k !== "Por vencer").reduce((s, k) => s + num(f[k]), 0);
    c.filas += 1;
  });
  const clientes = [...porCliente.values()].map((c) => ({ ...c, saldo: Math.round(c.saldo * 100) / 100, vencido: Math.round(c.vencido * 100) / 100 }));
  return { clientes, detalle, totalFilas: filas.length };
}
// (2026-10-14, a pedido de Fredy) Busint solo maneja los saldos de Industrias
// Yanko: NO maneja los de Indutex. Por eso Busint se compara SOLO contra TNS
// Yanko; el saldo con Indutex se muestra aparte y no entra en esta comparación.
// Diferencias de hasta $50 (redondeos / centavos del Balance) se toman como cero.
export const TOLERANCIA_SALDO = 50;
// (2026-10-14) En "Ambos" se compara el saldo TOTAL de Busint (facturas + traslado externo) contra TNS
// Yanko: el saldo debe estar igual en los dos lados. `tieneTraslado` solo sirve para explicar la diferencia.
function estadoSaldoCliente(donde, busint, tnsYanko, hayTnsYanko, tieneTraslado) {
  const cero = (n) => Math.abs(Number(n) || 0) < TOLERANCIA_SALDO;
  if (donde === "tns") {
    return cero(busint)
      ? { tipo: "ok", texto: "✓ Cuadra: Busint en cero" }
      : { tipo: "alerta", texto: "⚠ Busint debería estar en cero" };
  }
  if (donde === "busint") {
    if (hayTnsYanko && !cero(tnsYanko)) return { tipo: "alerta", texto: "⚠ Tiene saldo en TNS Yanko" };
    return cero(busint) ? { tipo: "pend", texto: "Sin saldo en Busint" } : { tipo: "ok", texto: "✓ Saldo en Busint" };
  }
  if (donde === "ambos") {
    if (hayTnsYanko) {
      const dif = (Number(busint) || 0) - (Number(tnsYanko) || 0);
      if (Math.abs(dif) < TOLERANCIA_SALDO) return { tipo: "ok", texto: "✓ Cuadran Busint y TNS Yanko" };
      return { tipo: "pend", texto: `Por revisar · difiere ${fmtSaldo(Math.abs(dif))}${tieneTraslado ? " · incluye traslado externo" : ""}` };
    }
    return { tipo: "pend", texto: "Por revisar" };
  }
  return { tipo: "pend", texto: "Por definir" };
}
// (2026-10-13, a pedido de Fredy) Saldos de cartera que se traen en vivo de TNS
// (Balance de Comprobación: cuenta de clientes 1305 + anticipos 2805) se guardan
// aparte, en el mismo grupo de documentos, con id "<empresa>_vivo". Si el corte
// en vivo es más reciente que el último Excel subido, manda para el SALDO por
// cliente; el detalle por factura (edades/vencimientos) sigue viniendo del Excel.
export function mezclarCarteraTns(docs) {
  const excel = {};
  const vivo = {};
  docs.forEach((d) => {
    if (d.id.endsWith("_vivo")) vivo[d.id.slice(0, -5)] = d.data();
    else excel[d.id] = d.data();
  });
  const out = { ...excel };
  Object.keys(vivo).forEach((emp) => {
    const v = vivo[emp];
    const x = excel[emp];
    if (!x || String(v.traidoEn || "") > String(x.cargadoEn || "")) {
      out[emp] = { ...(x || {}), ...v, detalle: x?.detalle || [], nombreArchivo: "TNS en vivo (Balance de Comprobación)", enVivo: true, excelClientes: x?.clientes || null, excelCorte: x?.corte || null };
    }
  });
  return out;
}
// (2026-11-24, a pedido de Fredy) Nombre real, puesto a mano, de un cliente de
// Busint que llega sin nombre («Cliente 131»). Se guarda por código en
// contabilidad_nombres_cliente_busint y lo usan Saldos de clientes, Cuadre
// por cliente e Ingresos de clientes. Si se deja en blanco, vuelve al de Busint.
const COL_NOMBRES_CLIENTE_BUSINT = "contabilidad_nombres_cliente_busint";
function useNombresClienteBusint() {
  const [nombres, setNombres] = useState({});
  useEffect(() => {
    const unsub = onSnapshot(collection(db, COL_NOMBRES_CLIENTE_BUSINT), (snap) => {
      const m = {};
      snap.docs.forEach((d) => {
        const n = String(d.data().nombre || "").trim();
        if (n) m[d.id] = n;
      });
      setNombres(m);
    });
    return () => unsub();
  }, []);
  return nombres;
}
async function guardarNombreClienteBusint(codigo, nombre, usuario) {
  const cod = String(codigo || "").trim();
  if (!cod) return;
  const limpio = String(nombre || "").trim();
  if (!limpio) {
    await fsDelete(COL_NOMBRES_CLIENTE_BUSINT, cod);
    return;
  }
  await fsSave(COL_NOMBRES_CLIENTE_BUSINT, cod, { codigo: cod, nombre: limpio, actualizadoEn: new Date().toISOString(), actualizadoPor: usuario || "" });
}
function RenombrarClienteBusintModal({ codigo, nombreBusint, nombreActual, onSave, onClose }) {
  const [nombre, setNombre] = useState(nombreActual || "");
  function guardar() {
    onSave(nombre.trim());
    onClose();
  }
  return (
    <Modal title={`Nombre del cliente ${codigo} (Busint)`} onClose={onClose} width={440}>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 12, lineHeight: 1.5 }}>
        Busint lo trae como «{nombreBusint || `Cliente ${codigo}`}». El nombre que escribas aquí queda guardado por código y se usa en Saldos, Cuadre e Ingresos de clientes.
      </div>
      <Field label="Nombre real">
        <FInput value={nombre} onChange={setNombre} placeholder="Ej. KAMILA VENEZUELA" />
      </Field>
      <div style={{ fontSize: 11, color: C.slate, marginBottom: 12 }}>Déjalo vacío y guarda para volver al nombre de Busint.</div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <Btn variant="secondary" onClick={onClose}>Cancelar</Btn>
        <Btn onClick={guardar}>Guardar</Btn>
      </div>
    </Modal>
  );
}
// (2026-11-24, a pedido de Fredy) Cruce de Saldos de clientes (Busint, TNS y traslado externo), sacado de SaldosClientesView para que lo
// use también el Mi Día de Tesorería. Devuelve null si aún no hay datos de Busint.
export function calcularFilasSaldosClientes({ busintN, tns, config, traslados, nombresManual }) {
  if (!busintN) return null;
  const porCodigo = new Map();
  const nombresBusint = [];
  const codigoPorNombre = {};
  busintN.forEach((c) => {
    const nombre = String(c.nombre || "").trim();
    porCodigo.set(String(c.codigo), { clave: `b:${c.codigo}`, nombre, codigo: c.codigo, busint: c.total, busintCartera: c.total, traslado: null, tnsPorEmpresa: { yanko: null, indutex: null }, tnsItems: [], facturaMasReciente: c.facturaMasReciente });
    if (nombre && !(nombre in codigoPorNombre)) {
      codigoPorNombre[nombre] = String(c.codigo);
      nombresBusint.push(nombre);
    }
  });
  // Traslado externo: se suma al saldo Busint del cliente (o se crea la fila si el
  // cliente no tiene facturas en la cartera, ej. Kamila Venezuela).
  (traslados?.clientes || []).forEach((t) => {
    if (Math.abs(t.saldo) < 1) return;
    const cod = String(t.codigo);
    let fila = porCodigo.get(cod);
    if (!fila) {
      fila = { clave: `b:${cod}`, nombre: nombresManual[cod] || t.nombre, codigo: cod, busint: 0, busintCartera: 0, traslado: null, tnsPorEmpresa: { yanko: null, indutex: null }, tnsItems: [], facturaMasReciente: t.ultimoTraslado };
      porCodigo.set(cod, fila);
      const nom = String(nombresManual[cod] || t.nombre || "").trim();
      if (nom && !(nom in codigoPorNombre)) {
        codigoPorNombre[nom] = cod;
        nombresBusint.push(nom);
      }
    }
    fila.traslado = t;
    fila.busint = (fila.busint || 0) + t.saldo;
  });
  const solas = [];
  EMPRESAS_TNS.forEach((emp) => {
    (tns[emp.id]?.clientes || []).forEach((t) => {
      const manual = config.enlaces[claveCampoSaldos(t.nit)];
      let codigo = null;
      if (manual !== undefined) codigo = manual === SIN_PAREJA_BUSINT ? null : String(manual);
      else {
        const n = emparejarClientePedido(t.nombre, nombresBusint);
        codigo = n ? codigoPorNombre[n] : null;
      }
      let fila = codigo ? porCodigo.get(codigo) : null;
      if (!fila) {
        fila = solas.find((x) => x.clave === `t:${t.nit}`);
        if (!fila) {
          fila = { clave: `t:${t.nit}`, nombre: t.nombre, codigo: null, busint: null, tnsPorEmpresa: { yanko: null, indutex: null }, tnsItems: [], facturaMasReciente: null };
          solas.push(fila);
        }
      }
      fila.tnsPorEmpresa[emp.id] = (fila.tnsPorEmpresa[emp.id] || 0) + t.saldo;
      fila.tnsItems.push({ empresa: emp.id, nit: t.nit, nombre: t.nombre, manual: manual !== undefined });
    });
  });
  return [...porCodigo.values(), ...solas].map((f) => {
    const donde = config.donde[claveCampoSaldos(f.clave)] || "definir";
    return { ...f, donde, estado: estadoSaldoCliente(donde, f.busint, f.tnsPorEmpresa.yanko || 0, f.tnsPorEmpresa.yanko !== null, !!f.traslado), magnitud: Math.max(Math.abs(f.busint || 0), Math.abs(f.tnsPorEmpresa.yanko || 0), Math.abs(f.tnsPorEmpresa.indutex || 0)) };
  });
}
// (2026-12-11, a pedido de Fredy) Detalle por factura de un cliente, al estilo del reporte de Busint (Facturación / Devolución / Recaudos /
// Por pagar). Solo consulta cuando se pulsa el botón (una llamada por cliente). Ver getDetalleCarteraClienteBusint en functions/index.js.
function DetalleFacturasBusintPanel({ codigo }) {
  const [estado, setEstado] = useState("quieto"); // quieto | cargando | listo | error
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  async function cargar() {
    setEstado("cargando");
    setError("");
    try {
      const resp = await httpsCallable(functionsClient, "getDetalleCarteraClienteBusint", { timeout: 330000 })({ codigo: String(codigo) });
      setDatos(resp.data);
      setEstado("listo");
    } catch (e) {
      setError(e?.message || "No se pudo consultar el detalle.");
      setEstado("error");
    }
  }
  const m = (v) => (Math.abs(Number(v) || 0) < 0.5 ? "—" : fmtSaldo(v));
  const th = { padding: "6px 8px", textAlign: "right", whiteSpace: "nowrap" };
  const td = { padding: "5px 8px", textAlign: "right", whiteSpace: "nowrap" };
  if (estado === "quieto" || estado === "cargando" || estado === "error") {
    return (
      <div style={{ marginTop: 14 }}>
        <Btn variant="secondary" onClick={cargar} disabled={estado === "cargando"}>
          {estado === "cargando" ? "Consultando Busint..." : "🔎 Ver detalle por factura"}
        </Btn>
        <span style={{ fontSize: 11.5, color: C.slate, marginLeft: 10 }}>Facturación, devoluciones y recaudos de cada factura (puede tardar unos segundos).</span>
        {estado === "error" && <div style={{ marginTop: 8, padding: "8px 10px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>⚠ {error}</div>}
      </div>
    );
  }
  const t = datos.totales;
  const cuadra = Math.abs(t.sinExplicar) < 1;
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: C.ink, marginBottom: 6 }}>
        Detalle por factura ({datos.filasMostradas}{datos.filasRelevantes > datos.filasMostradas ? ` de ${datos.filasRelevantes}` : ""}; el cliente tiene {datos.facturasTotales} en total)
      </div>
      <div style={{ overflow: "auto", border: `1px solid ${C.border}`, borderRadius: 8, maxHeight: 320 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ background: C.canvas }}>
              <th style={{ ...th, textAlign: "left" }}>Factura</th>
              <th style={{ ...th, textAlign: "left" }}>Fecha</th>
              <th style={th}>Facturación</th>
              <th style={th}>Devolución</th>
              <th style={th}>Recaudos</th>
              <th style={th}>Descuentos / retenciones</th>
              <th style={th}>Por pagar</th>
              <th style={th} title="Facturación − devolución − recaudos − descuentos − por pagar. Lo que no se pudo cruzar (notas de contabilidad, ajustes...).">Sin explicar</th>
            </tr>
          </thead>
          <tbody>
            {datos.filas.map((f, i) => {
              const raro = Math.abs(f.sinExplicar) >= 1;
              return (
                <tr key={`${f.nfact}-${i}`} style={{ borderTop: `1px solid ${C.border}`, background: raro ? C.amberBg : "transparent" }}>
                  <td style={{ ...td, textAlign: "left" }}>{f.serie ? `${f.serie} · ` : ""}{f.nfact || "—"}</td>
                  <td style={{ ...td, textAlign: "left" }}>{fmtFechaISO(f.fecha)}</td>
                  <td style={td}>{m(f.facturacion)}</td>
                  <td style={td}>{m(f.devolucion)}</td>
                  <td style={td}>{m(f.recaudos)}</td>
                  <td style={td}>{m(f.ajustes)}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{Math.abs(f.porPagar) < 0.5 ? "$0" : fmtSaldo(f.porPagar)}</td>
                  <td style={{ ...td, color: raro ? C.amber : C.slate, fontWeight: raro ? 800 : 400 }}>{m(f.sinExplicar)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ borderTop: `2px solid ${C.border}`, background: C.canvas, fontWeight: 800 }}>
              <td style={{ ...td, textAlign: "left" }} colSpan={2}>Total del cliente</td>
              <td style={td}>{m(t.facturacion)}</td>
              <td style={td}>{m(t.devolucion)}</td>
              <td style={td}>{m(t.recaudos)}</td>
              <td style={td}>{m(t.ajustes)}</td>
              <td style={td}>{Math.abs(t.porPagar) < 0.5 ? "$0" : fmtSaldo(t.porPagar)}</td>
              <td style={td}>{m(t.sinExplicar)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 8, fontSize: 12, lineHeight: 1.5, fontWeight: 600, background: cuadra ? C.greenBg : C.amberBg, color: cuadra ? C.green : C.amber }}>
        {cuadra
          ? "✓ Facturación − devoluciones − recaudos cuadra con el saldo que trae Busint."
          : `⚠ No cuadra: quedan ${fmtSaldo(t.sinExplicar)} sin explicar (puede ser una nota de contabilidad o un ajuste que este detalle no cruza). El saldo que vale es el de «Por pagar», el mismo que muestra ATLAS.`}
      </div>
      {datos.devoluciones.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 11.5, color: C.slate, lineHeight: 1.6 }}>
          <b>Devoluciones</b>: {datos.devoluciones.slice(0, 8).map((d) => `doc ${d.numero || "?"} sobre factura ${d.nfact} (${fmtFechaISO(d.fecha)}) ${fmtSaldo(d.valor)}`).join(" · ")}
        </div>
      )}
      {datos.avisos.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 11.5, color: C.amber, lineHeight: 1.5 }}>{datos.avisos.map((a, i) => <div key={i}>⚠ {a}</div>)}</div>
      )}
    </div>
  );
}
function SaldosClientesView({ currentUser }) {
  const [busint, setBusint] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [actualizadoEn, setActualizadoEn] = useState(null);
  const [tns, setTns] = useState({});
  const [config, setConfig] = useState({ donde: {}, enlaces: {} });
  const [subiendo, setSubiendo] = useState("");
  const [trayendo, setTrayendo] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [filtro, setFiltro] = useState("");
  const [soloConSaldo, setSoloConSaldo] = useState(true);
  const [traslados, setTraslados] = useState(null); // null | { ok, clientes, ... } | { error }
  const [trasladoSel, setTrasladoSel] = useState(null);
  const [cargandoTraslados, setCargandoTraslados] = useState(false);
  const [diagTexto, setDiagTexto] = useState("");
  const [diagCargando, setDiagCargando] = useState(false);
  const [diagRes, setDiagRes] = useState(null); // null | { ok, ... } | { error }
  async function diagnosticarCliente() {
    if (diagTexto.trim().length < 3) return;
    setDiagCargando(true);
    setDiagRes(null);
    try {
      const resp = await httpsCallable(functionsClient, "diagnosticarClienteBusint", { timeout: 300000 })({ texto: diagTexto.trim() });
      setDiagRes(resp.data);
    } catch (err) {
      setDiagRes({ error: err?.message || "No se pudo hacer el diagnóstico." });
    } finally {
      setDiagCargando(false);
    }
  }
  const [enlazarFila, setEnlazarFila] = useState(null);
  const [renombrarFila, setRenombrarFila] = useState(null);
  const nombresManual = useNombresClienteBusint();
  const busintN = useMemo(
    () => (busint ? busint.map((c) => (nombresManual[String(c.codigo)] ? { ...c, nombre: nombresManual[String(c.codigo)] } : c)) : null),
    [busint, nombresManual]
  );
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "contabilidad_saldos_tns"), (snap) => {
      setTns(mezclarCarteraTns(snap.docs));
    });
    return () => unsub();
  }, []);
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "contabilidad_saldos_config", "main"), (snap) => {
      const d = snap.exists() ? snap.data() : {};
      setConfig({ donde: d.donde || {}, enlaces: d.enlaces || {} });
    });
    return () => unsub();
  }, []);
  // (2026-10-14, a pedido de Fredy) Saldo de traslado externo (TEX): no sale en la
  // cartera en vivo de Busint, se calcula con traslados - pagos (ver
  // getSaldoTrasladosExternosBusint). Si falla, la pantalla sigue con la cartera normal.
  async function cargarTraslados() {
    setCargandoTraslados(true);
    try {
      const resp = await httpsCallable(functionsClient, "getSaldoTrasladosExternosBusint", { timeout: 300000 })({});
      setTraslados(resp.data);
    } catch (err) {
      setTraslados({ error: err?.message || "No se pudo calcular el traslado externo." });
    } finally {
      setCargandoTraslados(false);
    }
  }
  async function cargarBusint() {
    cargarTraslados();
    setCargando(true);
    setError("");
    try {
      const resp = await httpsCallable(functionsClient, "getResumenCarteraClientesBusintBD", { timeout: 300000 })({});
      setBusint(resp.data?.clientes || []);
      setActualizadoEn(new Date());
    } catch (err) {
      setError(err?.message || "No se pudo consultar la cartera de Busint.");
    } finally {
      setCargando(false);
    }
  }
  useEffect(() => {
    cargarBusint();
  }, []);
  async function subirExcel(empresaId, file) {
    if (!file) return;
    setSubiendo(empresaId);
    setError("");
    setMensaje("");
    try {
      const { clientes, detalle, totalFilas } = await leerCarteraTNS(file);
      await fsSave("contabilidad_saldos_tns", empresaId, {
        empresa: empresaId,
        nombreArchivo: file.name,
        corte: corteDesdeNombreArchivo(file.name),
        cargadoEn: new Date().toISOString(),
        cargadoPor: currentUser?.email || currentUser?.nombre || currentUser?.name || "",
        totalFilas,
        clientes,
        detalle,
      });
      setMensaje(`Se cargó el corte de TNS (${EMPRESAS_TNS.find((e) => e.id === empresaId)?.nombre}): ${clientes.length} clientes, ${totalFilas} filas.`);
    } catch (err) {
      setError(err?.message || "No se pudo leer el Excel de TNS.");
    } finally {
      setSubiendo("");
    }
  }
  async function traerDeTns(empresaId) {
    setTrayendo(empresaId);
    setError("");
    setMensaje("");
    try {
      const resp = await httpsCallable(functionsClient, "getCarteraTNS", { timeout: 300000 })({ empresa: empresaId });
      const r = resp.data || {};
      const ahora = new Date();
      await fsSave("contabilidad_saldos_tns", `${empresaId}_vivo`, {
        empresa: empresaId,
        corte: `${r.corte} ${ahora.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hour12: false })}`,
        traidoEn: ahora.toISOString(),
        traidoPor: currentUser?.email || currentUser?.nombre || currentUser?.name || "",
        fuente: "tns_balance_1305_2805",
        totalFilas: (r.clientes || []).length,
        clientes: r.clientes || [],
      });
      // Comparación rápida contra el último Excel subido (si hay), para detectar
      // facturas que TNS aún no tiene contabilizadas.
      let aviso = "";
      const previo = tns[empresaId];
      const excelCl = previo ? (previo.enVivo ? previo.excelClientes : previo.clientes) : null;
      if (Array.isArray(excelCl) && excelCl.length) {
        const base = (nit) => String(nit || "").split("-")[0].replace(/\D/g, "");
        const exMap = new Map(excelCl.map((c) => [base(c.nit) || c.nombre, Number(c.saldo) || 0]));
        const tnMap = new Map((r.clientes || []).map((c) => [base(c.nit) || c.nombre, Number(c.saldo) || 0]));
        const claves = new Set([...exMap.keys(), ...tnMap.keys()]);
        let dif = 0;
        claves.forEach((k) => { if (Math.abs((tnMap.get(k) || 0) - (exMap.get(k) || 0)) >= 10) dif += 1; });
        const totEx = [...exMap.values()].reduce((t, v) => t + v, 0);
        const totTn = [...tnMap.values()].reduce((t, v) => t + v, 0);
        if (dif > 0) {
          const f = (n) => Math.round(n).toLocaleString("es-CO");
          aviso = ` OJO: contra el último Excel (${previo.enVivo ? previo.excelCorte || "sin fecha" : previo.corte || "sin fecha"}) hay ${dif} cliente(s) con diferencia (TNS $${f(totTn)} · Excel $${f(totEx)}). Puede ser porque el Excel es de otra fecha o porque TNS aún no tiene contabilizadas algunas facturas. Si prefieres el Excel, súbelo de nuevo y manda sobre este corte.`;
        }
      }
      setMensaje(`Se trajo la cartera de TNS (${EMPRESAS_TNS.find((e) => e.id === empresaId)?.nombre}): ${(r.clientes || []).length} clientes con saldo. No incluye edades ni vencimientos por factura.${aviso}`);
    } catch (err) {
      setError(err?.message || "No se pudo traer la cartera de TNS.");
    } finally {
      setTrayendo("");
    }
  }
  async function guardarDonde(clave, valor) {
    await fsSave("contabilidad_saldos_config", "main", { donde: { [claveCampoSaldos(clave)]: valor } });
  }
  async function guardarEnlace(nit, valor) {
    await fsSave("contabilidad_saldos_config", "main", { enlaces: { [claveCampoSaldos(nit)]: valor } });
  }
  const filas = useMemo(() => {
    return calcularFilasSaldosClientes({ busintN, tns, config, traslados, nombresManual });
  }, [busintN, tns, config, traslados, nombresManual]);
  const visibles = (filas || [])
    .filter((f) => {
      if (soloConSaldo && f.magnitud < 1 && f.donde === "definir") return false;
      const q = filtro.trim().toLowerCase();
      if (!q) return true;
      return f.nombre.toLowerCase().includes(q) || f.tnsItems.some((t) => t.nombre.toLowerCase().includes(q));
    })
    .sort((a, b) => b.magnitud - a.magnitud);
  const alertas = (filas || []).filter((f) => f.estado.tipo === "alerta").length;
  const sinPareja = (filas || []).filter((f) => f.codigo === null).length;
  const thStyle = { background: C.ink, color: C.seam, fontSize: 10, fontWeight: 700, padding: "9px 12px", textAlign: "right", whiteSpace: "nowrap" };
  const tdStyle = { padding: "9px 12px", textAlign: "right", borderBottom: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums", fontSize: 12.5 };
  const colorEstado = { ok: [C.greenBg, C.green], alerta: [C.redBg, C.red], pend: [C.amberBg, C.amber] };
  const celdaSaldo = (v) =>
    v === null || v === undefined ? <span style={{ color: "#b9b0a4" }}>—</span> : <span style={{ color: v < 0 ? C.violet : C.ink, fontWeight: v < 0 ? 700 : 400 }}>{fmtSaldo(v)}</span>;
  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 800, color: C.ink, marginBottom: 4 }}>💳 Saldos de clientes</div>
      <div style={{ fontSize: 13, color: C.slate, marginBottom: 16, maxWidth: 840, lineHeight: 1.55 }}>
        Cada cliente con su saldo en tres fuentes: Busint (en vivo), TNS Industrias Yanko y TNS Indutex. Un valor negativo (morado) es saldo a favor del cliente. Busint solo maneja Industrias Yanko: la comparación con Busint se hace contra TNS Yanko, y el saldo con Indutex se muestra aparte para que veas cómo estás con esos clientes en Indutex. Por cada cliente eliges dónde debe vivir su saldo y la pantalla te avisa si no cuadra.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 10, marginBottom: 14 }}>
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderLeft: `4px solid ${busint ? C.green : C.amber}`, borderRadius: 12, padding: "12px 14px" }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", color: C.slate }}>Busint · Industrias Yanko</div>
          <div style={{ fontSize: 14, fontWeight: 800, margin: "3px 0" }}>{cargando ? "Consultando..." : busint ? "En vivo" : "Sin datos"}</div>
          <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 6 }}>{actualizadoEn ? `Actualizado ${actualizadoEn.toLocaleTimeString("es-CO")}` : ""}</div>
          {cargandoTraslados && (
            <div style={{ fontSize: 11.5, color: C.amber, fontWeight: 700, marginBottom: 6, lineHeight: 1.4 }}>
              ⏳ Calculando traslado externo (1–2 min)... los saldos de clientes como Kamila Venezuela aún no son los finales.
            </div>
          )}
          <Btn small variant="secondary" onClick={cargarBusint} disabled={cargando}>🔄 Actualizar</Btn>
        </div>
        {EMPRESAS_TNS.map((emp) => {
          const d = tns[emp.id];
          return (
            <div key={emp.id} style={{ background: d ? C.white : C.amberBg, border: `1px solid ${d ? C.border : "#f0ddbb"}`, borderLeft: `4px solid ${d ? C.green : C.amber}`, borderRadius: 12, padding: "12px 14px" }}>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", color: C.slate }}>TNS · {emp.nombre}</div>
              <div style={{ fontSize: 14, fontWeight: 800, margin: "3px 0" }}>{d ? (d.corte ? `Corte ${d.corte}` : "Excel cargado") : "Sin cargar"}</div>
              <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 6 }}>
                {d ? `${(d.clientes || []).length} clientes · ${d.nombreArchivo || ""}` : `Sube el Excel de cartera de ${emp.nombre}`}
              </div>
              <label style={{ display: "inline-block", background: d ? C.canvas : C.ink, color: d ? C.ink : C.white, border: d ? `1px solid ${C.border}` : "none", borderRadius: 8, padding: "5px 10px", fontWeight: 700, fontSize: 12, cursor: subiendo ? "not-allowed" : "pointer" }}>
                {subiendo === emp.id ? "Cargando..." : d ? "📤 Subir otro corte" : "📤 Subir Excel"}
                <input type="file" accept=".xlsx,.xls" disabled={!!subiendo} style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; subirExcel(emp.id, f); }} />
              </label>
              <div style={{ marginTop: 6 }}>
                <Btn small variant="secondary" onClick={() => traerDeTns(emp.id)} disabled={!!trayendo || !!subiendo}>
                  {trayendo === emp.id ? "Trayendo de TNS..." : "🔌 Traer saldos de TNS"}
                </Btn>
              </div>
            </div>
          );
        })}
      </div>
      {error && <div style={{ padding: 12, borderRadius: 8, background: C.redBg, color: C.red, fontSize: 13, fontWeight: 600, marginBottom: 14 }}>⚠ {error}</div>}
      {mensaje && <div style={{ padding: 12, borderRadius: 8, background: C.greenBg, color: C.green, fontSize: 13, fontWeight: 600, marginBottom: 14 }}>✓ {mensaje}</div>}
      <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 14px", marginBottom: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: C.ink, marginBottom: 4 }}>🔎 ¿Dónde está este cliente en Busint?</div>
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 8, maxWidth: 760, lineHeight: 1.5 }}>
          Escribe parte del nombre (ej. gilcar, kamila). Te muestra si existe en el maestro de clientes de Busint, qué cartera tiene hoy y qué facturó o despachó en los últimos 12 meses por tipo de documento (FAC factura, TCO consignación, TEX traslado externo, DTC/DTE devoluciones). Solo consulta, no cambia nada.
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ width: 260 }}>
            <FInput value={diagTexto} onChange={setDiagTexto} placeholder="Nombre del cliente..." />
          </div>
          <Btn small variant="secondary" onClick={diagnosticarCliente} disabled={diagCargando || diagTexto.trim().length < 3}>
            {diagCargando ? "Buscando en Busint..." : "Buscar"}
          </Btn>
        </div>
        {diagRes && diagRes.error && <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: C.redBg, color: C.red, fontSize: 12.5, fontWeight: 600 }}>⚠ {diagRes.error}</div>}
        {diagRes && diagRes.ok && (
          <div style={{ marginTop: 12, fontSize: 12.5 }}>
            {(diagRes.avisos || []).map((a, i) => <div key={i} style={{ color: C.amber, marginBottom: 4 }}>⚠ {a}</div>)}
            <div style={{ color: C.slate, marginBottom: 8 }}>
              Maestro de clientes: {diagRes.maestro?.total ?? 0} clientes en Busint · {(diagRes.maestro?.coincidencias || []).length} coincidencia(s) por nombre · {diagRes.totalFilasCartera} documentos en la cartera de hoy · facturado del {diagRes.desde} al {diagRes.hasta}.
            </div>
            {(diagRes.coincidencias || []).length === 0 && (
              <div style={{ padding: 10, borderRadius: 8, background: C.amberBg, color: C.amber, fontWeight: 600 }}>
                No se encontró ningún cliente con ese nombre en el maestro, ni en la cartera, ni en lo facturado. Prueba con otra parte del nombre.
              </div>
            )}
            {(diagRes.coincidencias || []).map((c) => (
              <div key={c.codigo} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", marginBottom: 8 }}>
                <div style={{ fontWeight: 800, color: C.ink }}>{c.nombre || "(sin nombre)"} <span style={{ color: C.slate, fontWeight: 600 }}>· código {c.codigo}</span></div>
                <div style={{ marginTop: 4 }}>
                  Cartera hoy:{" "}
                  {c.cartera ? <b>{c.cartera.documentos} documento(s) · saldo {fmtSaldo(c.cartera.total)}</b> : <span style={{ color: C.amber, fontWeight: 700 }}>sin documentos en la cartera (por eso no sale en Saldos de clientes)</span>}
                </div>
                <div style={{ marginTop: 4 }}>
                  Facturado / despachado (12 meses):{" "}
                  {c.facturado.length === 0 ? <span style={{ color: C.slate }}>nada</span> : c.facturado.map((f) => (
                    <span key={f.tipo} style={{ display: "inline-block", marginRight: 12 }}><b>{f.tipo}</b> {f.documentos} doc · {Math.round(f.unidades).toLocaleString("es-CO")} und · {fmtSaldo(f.monto)}</span>
                  ))}
                </div>
              </div>
            ))}
            {(diagRes.maestro?.coincidencias || []).length > 0 && (
              <details style={{ marginBottom: 8 }}>
                <summary style={{ cursor: "pointer", color: C.slate, fontWeight: 700 }}>Ver los datos del maestro de clientes (campos que trae Busint)</summary>
                <pre style={{ background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, fontSize: 11, maxHeight: 240, overflow: "auto", whiteSpace: "pre-wrap" }}>{JSON.stringify(diagRes.maestro.coincidencias, null, 2)}</pre>
              </details>
            )}
            {(diagRes.codigosCarteraSinNombre || []).length > 0 && (
              <details>
                <summary style={{ cursor: "pointer", color: C.slate, fontWeight: 700 }}>Códigos con saldo en la cartera que siguen SIN nombre ({diagRes.codigosCarteraSinNombre.length} mayores)</summary>
                <div style={{ marginTop: 6 }}>
                  {diagRes.codigosCarteraSinNombre.map((c) => <div key={c.codigo}>Cliente {c.codigo} · {c.documentos} doc · {fmtSaldo(c.total)}</div>)}
                </div>
              </details>
            )}
          </div>
        )}
      </div>
      {cargando && !busint && <div style={{ padding: 24, textAlign: "center", color: C.slate, fontSize: 13 }}>Consultando la cartera de Busint...</div>}
      {filas && (
        <>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ width: 280 }}>
              <FInput value={filtro} onChange={setFiltro} placeholder="Buscar cliente..." />
            </div>
            <label style={{ fontSize: 12.5, color: C.slate, display: "flex", gap: 6, alignItems: "center", marginBottom: 14, cursor: "pointer" }}>
              <input type="checkbox" checked={soloConSaldo} onChange={(e) => setSoloConSaldo(e.target.checked)} />
              Solo clientes con saldo (o ya clasificados)
            </label>
            <span style={{ fontSize: 12, color: C.slate, marginBottom: 14 }}>
              {visibles.length} de {filas.length} clientes{alertas ? ` · ${alertas} con alerta` : ""}{sinPareja && (tns.yanko || tns.indutex) ? ` · ${filas.filter((f) => f.codigo === null).length} de TNS sin pareja en Busint` : ""}
            </span>
          </div>
          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, textAlign: "left" }}>Cliente</th>
                  <th style={thStyle}>¿Dónde debe estar el saldo?</th>
                  <th style={thStyle}>Saldo Busint</th>
                  <th style={thStyle}>Saldo TNS Yanko</th>
                  <th style={thStyle}>Saldo TNS Indutex</th>
                  <th style={thStyle}>Estado</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((f, i) => {
                  const [bg, fg] = colorEstado[f.estado.tipo];
                  return (
                    <tr key={f.clave} style={{ background: i % 2 ? C.white : C.canvas }}>
                      <td style={{ ...tdStyle, textAlign: "left" }}>
                        <div style={{ fontWeight: 800, color: C.ink }}>{f.nombre}</div>
                        {f.tnsItems.some((t) => normalizarNombreCliente(t.nombre) !== normalizarNombreCliente(f.nombre)) && (
                          <div style={{ fontSize: 10.5, color: C.slate, fontWeight: 600 }}>TNS: {[...new Set(f.tnsItems.map((t) => t.nombre))].join(" / ")}</div>
                        )}
                        {f.codigo === null && <div style={{ fontSize: 10.5, color: C.amber, fontWeight: 700 }}>Sin pareja en Busint</div>}
                        {f.codigo !== null && f.codigo !== undefined && (
                          <div style={{ fontSize: 10.5, fontWeight: 700 }}>
                            <span style={{ color: C.slate }}>Código {f.codigo}{nombresManual[String(f.codigo)] ? " · nombre puesto a mano" : ""} </span>
                            <span style={{ color: C.blue, cursor: "pointer", textDecoration: "underline" }} onClick={() => setRenombrarFila(f)}>renombrar ›</span>
                          </div>
                        )}
                        {f.tnsItems.length > 0 && (
                          <span style={{ fontSize: 10.5, color: C.blue, fontWeight: 700, cursor: "pointer", textDecoration: "underline" }} onClick={() => setEnlazarFila(f)}>enlazar con Busint ›</span>
                        )}
                      </td>
                      <td style={tdStyle}>
                        <select value={f.donde} onChange={(e) => guardarDonde(f.clave, e.target.value)} style={{ background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 6, padding: "3px 6px", fontSize: 11, fontWeight: 700, color: C.ink }}>
                          {DONDE_SALDO.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                        </select>
                      </td>
                      <td style={tdStyle}>
                        {f.traslado ? (
                          <span onClick={() => setTrasladoSel(f)} style={{ cursor: "pointer", textDecoration: "underline dotted" }} title="Ver detalle del traslado externo">
                            {celdaSaldo(f.busint)}
                            <div style={{ fontSize: 10, color: C.blue, fontWeight: 700 }}>incluye traslado externo ›</div>
                          </span>
                        ) : celdaSaldo(f.busint)}
                      </td>
                      <td style={tdStyle}>{celdaSaldo(f.tnsPorEmpresa.yanko)}</td>
                      <td style={tdStyle}>{celdaSaldo(f.tnsPorEmpresa.indutex)}</td>
                      <td style={tdStyle}><span style={{ background: bg, color: fg, fontSize: 10.5, fontWeight: 800, padding: "3px 9px", borderRadius: 10, whiteSpace: "nowrap" }}>{f.estado.texto}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8, lineHeight: 1.5 }}>
            <b>Solo TNS</b>: Busint debe estar en cero, si no sale alerta. <b>Solo Busint</b>: el saldo vive en Busint (ej. traslado externo que nunca se factura por TNS) y no debe haber saldo en TNS. <b>Ambos</b>: se muestran los dos para revisarlos. El saldo de TNS es la suma de todas las columnas de edades del reporte (incluye anticipos a favor).
          </div>
        </>
      )}
      {traslados?.error && (
        <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: C.amberBg, color: C.amber, fontSize: 12.5, fontWeight: 600 }}>
          ⚠ No se pudo calcular el saldo de traslado externo (los clientes como Kamila Venezuela saldrán sin él): {traslados.error}
        </div>
      )}
      {trasladoSel && (() => {
        const t = trasladoSel.traslado;
        const m = (v) => fmtSaldo(v);
        return (
          <Modal title={`Saldo Busint — ${trasladoSel.nombre}`} onClose={() => setTrasladoSel(null)} width={720}>
            <div style={{ fontSize: 12.5, lineHeight: 1.7, marginBottom: 12 }}>
              <div>Facturas en cartera: <b>{m(trasladoSel.busintCartera || 0)}</b></div>
              <div>Traslado externo (traslados − pagos): <b>{m(t.saldo)}</b></div>
              <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 4, paddingTop: 4 }}>Saldo Busint total: <b>{m(trasladoSel.busint)}</b></div>
            </div>
            <div style={{ fontSize: 12, color: C.slate, marginBottom: 10, lineHeight: 1.6, background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10 }}>
              <b>Traslado externo</b> · {t.documentos} documentos en "{traslados?.tablaTraslados}" por {m(t.traslados)}{t.ultimoTraslado ? ` (último ${fmtFechaISO(t.ultimoTraslado)})` : ""}.<br />
              {Math.abs(t.devoluciones || 0) >= 1 && <>Devoluciones ("{traslados?.tablaDevoluciones}"): {m(t.devoluciones)}.<br /></>}
              {t.tieneFacturas && Math.abs(t.notasOmitidas || 0) >= 1 && <><b>Este cliente también tiene facturas:</b> {m(t.notasOmitidas)} de notas de contabilidad no se sumaron al traslado porque pueden ser de facturas; las notas crédito de traslados se toman de "notastras detalles".<br /></>}
              {Math.abs(t.notas || 0) >= 1 && <>Notas de contabilidad ("{traslados?.tablaNotas}"): {m(t.notas)} (positivo = el cliente debe más).<br /></>}
              Pagos en "{traslados?.tablaPagos}": {m(t.pagosValor)} en valor{Math.abs(t.pagosAjustes) >= 1 ? ` + ${m(t.pagosAjustes)} en descuentos/retenciones` : ""}.<br />
              {Math.abs(t.pagosAjustes) >= 1 && <>Si solo se cuenta el valor pagado, el saldo sería <b>{m(t.saldoSoloValor)}</b>. </>}
              {Math.abs(t.pagosSinDocumento) >= 1 && <>Pagos sin factura identificada: {m(t.pagosSinDocumento)}. </>}
              {traslados?.pagosSinCliente?.filas > 0 && <>Hay {traslados.pagosSinCliente.filas} pago(s) sin cliente ({m(traslados.pagosSinCliente.valor)}) que no se asignaron a nadie.</>}
            </div>
            {traslados?.diagnosticoGlobal?.length > 0 && (
              <details style={{ marginBottom: 10, fontSize: 11, color: C.slate }}>
                <summary style={{ cursor: "pointer", fontWeight: 700 }}>Diagnóstico: notas de traslados (para revisión)</summary>
                <div style={{ marginTop: 6, lineHeight: 1.5, whiteSpace: "pre-wrap", wordBreak: "break-word", background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, padding: 8 }}>
                  {traslados.diagnosticoGlobal.map((l, i) => <div key={i}>{l}</div>)}
                </div>
              </details>
            )}
            {t.diagnostico && t.diagnostico.length > 0 && (
              <details style={{ marginBottom: 10, fontSize: 11.5, color: C.slate }}>
                <summary style={{ cursor: "pointer", fontWeight: 700 }}>Diagnóstico de notas (para revisión)</summary>
                <div style={{ marginTop: 6, lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word", background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 8, padding: 8 }}>
                  {t.diagnostico.map((l, i) => <div key={i}>{l}</div>)}
                </div>
              </details>
            )}
            <DetalleFacturasBusintPanel key={trasladoSel.codigo} codigo={trasladoSel.codigo} />
            <div style={{ fontSize: 12, fontWeight: 800, color: C.ink, marginBottom: 6 }}>Documentos con saldo ({t.documentosPendientes}{t.documentosPendientes > t.pendientes.length ? `, se muestran los últimos ${t.pendientes.length}` : ""})</div>
            <div style={{ maxHeight: 280, overflow: "auto", border: `1px solid ${C.border}`, borderRadius: 8 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr style={{ background: C.canvas }}>
                    <th style={{ textAlign: "left", padding: "6px 10px" }}>Traslado</th>
                    <th style={{ textAlign: "left", padding: "6px 10px" }}>Fecha</th>
                    <th style={{ textAlign: "right", padding: "6px 10px" }}>Valor</th>
                    <th style={{ textAlign: "right", padding: "6px 10px" }}>Pagado / devuelto</th>
                    <th style={{ textAlign: "right", padding: "6px 10px" }}>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {t.pendientes.map((d, i) => (
                    <tr key={`${d.nfact}-${i}`} style={{ borderTop: `1px solid ${C.border}` }}>
                      <td style={{ padding: "5px 10px" }}>{d.nfact || "—"}</td>
                      <td style={{ padding: "5px 10px" }}>{fmtFechaISO(d.fecha)}</td>
                      <td style={{ padding: "5px 10px", textAlign: "right" }}>{m(d.valor)}</td>
                      <td style={{ padding: "5px 10px", textAlign: "right" }}>{m(d.pagado)}</td>
                      <td style={{ padding: "5px 10px", textAlign: "right", fontWeight: 700 }}>{m(d.saldo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Modal>
        );
      })()}
      {renombrarFila && (
        <RenombrarClienteBusintModal
          codigo={renombrarFila.codigo}
          nombreBusint={(busint || []).find((c) => String(c.codigo) === String(renombrarFila.codigo))?.nombre || (traslados?.clientes || []).find((t) => String(t.codigo) === String(renombrarFila.codigo))?.nombre || ""}
          nombreActual={nombresManual[String(renombrarFila.codigo)] || ""}
          onSave={(nombre) => guardarNombreClienteBusint(renombrarFila.codigo, nombre, currentUser?.name || currentUser?.username || currentUser?.email || "")}
          onClose={() => setRenombrarFila(null)}
        />
      )}
      {enlazarFila && (
        <Modal title={`Enlazar con Busint — ${enlazarFila.nombre}`} onClose={() => setEnlazarFila(null)} width={560}>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 12, lineHeight: 1.5 }}>
            Elige a qué cliente de Busint corresponde cada cliente de TNS. Queda guardado para los próximos cortes.
          </div>
          {enlazarFila.tnsItems.map((t) => {
            const actual = config.enlaces[claveCampoSaldos(t.nit)];
            return (
              <div key={`${t.empresa}-${t.nit}`} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.ink, marginBottom: 4 }}>
                  {t.nombre} <span style={{ color: C.slate, fontWeight: 600 }}>· {EMPRESAS_TNS.find((e) => e.id === t.empresa)?.nombre} · {t.nit}</span>
                </div>
                <select
                  value={actual === undefined ? "__auto__" : String(actual)}
                  onChange={(e) => {
                    guardarEnlace(t.nit, e.target.value);
                    setEnlazarFila(null);
                  }}
                  style={{ width: "100%", padding: "7px 8px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 12.5 }}
                >
                  <option value="__auto__" disabled>Automático por nombre</option>
                  <option value={SIN_PAREJA_BUSINT}>Sin cliente en Busint (solo existe en TNS)</option>
                  {[...(busintN || [])].sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))).map((c) => (
                    <option key={c.codigo} value={String(c.codigo)}>{c.nombre} ({c.codigo})</option>
                  ))}
                </select>
              </div>
            );
          })}
        </Modal>
      )}
    </div>
  );
}

// ─── CUADRE POR CLIENTE (saldo + remisionado, por empresa) ───────────────────
// (2026-10-05, a pedido de Fredy) Para los clientes con cuadres especiales
// (Conbot, Surtiexport, Kamila): por cada empresa (Industrias Yanko e Indutex)
// el saldo de cartera de TNS (mismo Excel que "Saldos de clientes", colección
// contabilidad_saldos_tns) y lo remisionado / facturado / pendiente de TNS
// (Excel "Remisiones", colección contabilidad_remisiones_tns, uno por empresa),
// más el saldo de cartera de Busint. Total del cliente = saldo Yanko + saldo
// Indutex + valor de lo remisionado sin facturar (con IVA, como sale en TNS);
// positivo = el cliente debe, negativo = saldo a favor del cliente. El saldo de
// Busint se muestra aparte y NO entra en el total (para no duplicar lo que ya
// está en TNS). Un cliente que no aparece en el corte de cartera de TNS se
// muestra con $0 (el reporte solo lista lo pendiente).
const CLIENTES_CUADRE = [
  { id: "conbot", nombre: "Inversiones Conbot", nits: ["901441148-1"], palabras: ["CONBOT"] },
  { id: "surtiexport", nombre: "Surtiexport", nits: ["9013935922-2"], palabras: ["SURTIEXPORT"] },
  { id: "kamila", nombre: "Kamila Group", nits: [], palabras: ["KAMILA"] },
];
const IVA_REMISIONES = 1.19;
function coincideClienteCuadre(cli, nit, nombre) {
  const n = normalizarNombreCliente(nombre);
  return cli.nits.includes(String(nit || "").trim()) || cli.palabras.some((p) => n.includes(p));
}
function fechaTNSaISO(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}
function fmtFechaISO(iso) {
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—";
}
async function leerRemisionesTNS(file) {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const nombreResumen = wb.SheetNames.find((n) => !/no facturadas/i.test(n));
  const nombreDetalle = wb.SheetNames.find((n) => /no facturadas/i.test(n));
  const filas = XLSX.utils.sheet_to_json(wb.Sheets[nombreResumen], { defval: null });
  const cols = filas.length ? Object.keys(filas[0]) : [];
  if (!["PREFIJO", "NUMERO", "CLIENTE", "REMISIONADO", "PENDIENTE"].every((c) => cols.includes(c))) {
    throw new Error('No parece el reporte "Remisiones" de TNS (faltan columnas como PREFIJO, NUMERO, CLIENTE, REMISIONADO, PENDIENTE).');
  }
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const porCliente = new Map();
  filas.forEach((f) => {
    const nit = String(f["CODIGO"] || "").trim();
    const nombre = String(f["CLIENTE"] || "").trim();
    const clave = nit || nombre;
    if (!clave) return;
    if (!porCliente.has(clave)) porCliente.set(clave, { nit: nit || clave, nombre, nRemisiones: 0, remisionado: 0, facturado: 0, pendiente: 0, valorPendiente: 0, pendientes: [] });
    const c = porCliente.get(clave);
    const remisionado = num(f["REMISIONADO"]);
    const pendiente = num(f["PENDIENTE"]);
    const neto = num(f["NETO"]);
    c.nRemisiones += 1;
    c.remisionado += remisionado;
    c.facturado += num(f["FACTURADO"]);
    c.pendiente += pendiente;
    if (pendiente > 0) {
      const valorPend = remisionado > 0 ? (neto * pendiente) / remisionado : neto;
      c.valorPendiente += valorPend;
      c.pendientes.push({
        ref: `${String(f["PREFIJO"] ?? "").padStart(2, "0")}-${String(f["NUMERO"] ?? "").padStart(3, "0")}`,
        fecha: fechaTNSaISO(f["FECHA"]),
        remisionado,
        pendiente,
        neto: Math.round(neto),
        valorPend: Math.round(valorPend),
      });
    }
  });
  const detalleMap = new Map();
  if (nombreDetalle) {
    XLSX.utils.sheet_to_json(wb.Sheets[nombreDetalle], { defval: null }).forEach((f) => {
      const remision = String(f["N° REMISIÓN"] || "").trim();
      if (!remision) return;
      if (!detalleMap.has(remision)) detalleMap.set(remision, { remision, nit: String(f["CÓDIGO"] || "").trim(), nombre: String(f["NOMBRE"] || "").trim(), fecha: fechaTNSaISO(f["FECHA"]), pendiente: 0, valorSinIva: 0 });
      const d = detalleMap.get(remision);
      d.pendiente += num(f["PENDIENTE"]);
      d.valorSinIva += num(f["TOTAL PRECIO DE VENTA"]);
    });
  }
  const clientes = [...porCliente.values()].map((c) => ({ ...c, valorPendiente: Math.round(c.valorPendiente) }));
  const detalle = [...detalleMap.values()].map((d) => ({ ...d, valorSinIva: Math.round(d.valorSinIva) }));
  return { clientes, detalle, tieneDetalle: !!nombreDetalle, totalFilas: filas.length };
}
function CuadrePorClienteView({ currentUser, pedidos }) {
  const [clienteId, setClienteId] = useState(CLIENTES_CUADRE[0].id);
  // (2026-10-05, a pedido de Fredy) Valorización del cliente (misma cuenta de
  // "Valorización por marca") para descontarla del saldo total y ver si cuadra.
  const [valLotes, setValLotes] = useState(null);
  const [valPrecios, setValPrecios] = useState(null);
  const [valSinCortar, setValSinCortar] = useState(null); // null = cargando, array = listo, false = falló
  const [cargandoVal, setCargandoVal] = useState(false);
  const [errorVal, setErrorVal] = useState("");
  const [etapasValOff, setEtapasValOff] = useState({ sinCortar: true });
  const [valConIva, setValConIva] = useState(false);
  const [tnsCartera, setTnsCartera] = useState({});
  const [tnsRemisiones, setTnsRemisiones] = useState({});
  const [busint, setBusint] = useState(null);
  const nombresManualCuadre = useNombresClienteBusint();
  const [cargandoBusint, setCargandoBusint] = useState(false);
  const [subiendo, setSubiendo] = useState("");
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [detalleAbierto, setDetalleAbierto] = useState(null);
  // (2026-10-05, a pedido de Fredy) Remisiones "quitadas" a mano (ej. una
  // duplicada): no se borran de TNS, solo dejan de contarse en esta pantalla.
  // Se guardan por empresa + número de remisión (contabilidad_cuadre_config/main,
  // campo quitadas: { "yanko__09-002": true|false }) para que sigan quitadas
  // aunque se suba un Excel nuevo. false = restaurada.
  const [quitadasCfg, setQuitadasCfg] = useState({});
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "contabilidad_cuadre_config", "main"), (snap) => {
      setQuitadasCfg(snap.exists() ? snap.data().quitadas || {} : {});
    });
    return () => unsub();
  }, []);
  async function cambiarQuitada(clave, quitada) {
    try {
      await fsSave("contabilidad_cuadre_config", "main", { quitadas: { [clave]: quitada } });
    } catch (err) {
      setError(err?.message || "No se pudo guardar el cambio.");
    }
  }
  useEffect(() => {
    const u1 = onSnapshot(collection(db, "contabilidad_saldos_tns"), (snap) => {
      setTnsCartera(mezclarCarteraTns(snap.docs));
    });
    const u2 = onSnapshot(collection(db, "contabilidad_remisiones_tns"), (snap) => {
      const m = {};
      snap.docs.forEach((d) => { m[d.id] = d.data(); });
      setTnsRemisiones(m);
    });
    return () => { u1(); u2(); };
  }, []);
  async function cargarBusint() {
    setCargandoBusint(true);
    try {
      const resp = await httpsCallable(functionsClient, "getResumenCarteraClientesBusintBD", { timeout: 300000 })({});
      setBusint(resp.data?.clientes || []);
    } catch (err) {
      setError(err?.message || "No se pudo consultar la cartera de Busint.");
    } finally {
      setCargandoBusint(false);
    }
  }
  useEffect(() => {
    cargarBusint();
  }, []);
  async function cargarValorizacion() {
    setCargandoVal(true);
    setErrorVal("");
    try {
      const [respLotes, respPrecios] = await Promise.all([
        httpsCallable(functionsClient, "getCargaPlaneacionDesdeBusintGen", { timeout: 300000 })(),
        httpsCallable(functionsClient, "getPreciosMatriculadosBusint", { timeout: 120000 })(),
      ]);
      setValLotes(respLotes.data?.lotes || []);
      setValPrecios(respPrecios.data?.precios || {});
      // "Sin cortar" pedido por pedido desde Busint, en segundo plano (tarda cerca de un minuto).
      traerSinCortarBusint().then(setValSinCortar).catch(() => setValSinCortar(false));
    } catch (err) {
      setErrorVal(err?.message || "No se pudo consultar Busint para la valorización.");
    } finally {
      setCargandoVal(false);
    }
  }
  useEffect(() => {
    cargarValorizacion();
  }, []);
  async function subirRemisiones(empresaId, file) {
    if (!file) return;
    setSubiendo(empresaId);
    setError("");
    setMensaje("");
    try {
      const { clientes, detalle, tieneDetalle, totalFilas } = await leerRemisionesTNS(file);
      await fsSave("contabilidad_remisiones_tns", empresaId, {
        empresa: empresaId,
        nombreArchivo: file.name,
        corte: corteDesdeNombreArchivo(file.name),
        cargadoEn: new Date().toISOString(),
        cargadoPor: currentUser?.email || currentUser?.nombre || currentUser?.name || "",
        totalFilas,
        tieneDetalle,
        clientes,
        detalle,
      });
      setMensaje(`Se cargaron las remisiones de TNS (${EMPRESAS_TNS.find((e) => e.id === empresaId)?.nombre}): ${totalFilas} remisiones, ${clientes.length} clientes.`);
    } catch (err) {
      setError(err?.message || "No se pudo leer el Excel de remisiones.");
    } finally {
      setSubiendo("");
    }
  }
  const cli = CLIENTES_CUADRE.find((c) => c.id === clienteId) || CLIENTES_CUADRE[0];
  const datos = useMemo(() => {
    const porEmpresa = {};
    const avisos = [];
    EMPRESAS_TNS.forEach((emp) => {
      const dc = tnsCartera[emp.id];
      const dr = tnsRemisiones[emp.id];
      const cartera = dc
        ? {
            saldo: (dc.clientes || []).filter((t) => coincideClienteCuadre(cli, t.nit, t.nombre)).reduce((s, t) => s + (Number(t.saldo) || 0), 0),
            tieneDetalle: Array.isArray(dc.detalle),
            detalle: (dc.detalle || []).filter((t) => coincideClienteCuadre(cli, t.nit, t.nombre)).sort((a, b) => String(a.emision || "").localeCompare(String(b.emision || ""))),
          }
        : null;
      let remis = null;
      if (dr) {
        const mios = (dr.clientes || []).filter((t) => coincideClienteCuadre(cli, t.nit, t.nombre));
        remis = { nRemisiones: 0, remisionado: 0, facturado: 0, pendiente: 0, valorPendiente: 0, pendientes: [], quitadas: [], extras: [] };
        mios.forEach((t) => {
          remis.nRemisiones += t.nRemisiones || 0;
          remis.remisionado += t.remisionado || 0;
          remis.facturado += t.facturado || 0;
          remis.pendiente += t.pendiente || 0;
          remis.valorPendiente += t.valorPendiente || 0;
          (t.pendientes || []).forEach((p) => remis.pendientes.push({ ...p }));
        });
        // Las quitadas a mano salen de los números (y de la comparación de duplicadas).
        const todasPend = remis.pendientes;
        remis.pendientes = [];
        todasPend.forEach((p) => {
          p.clave = `${emp.id}__${p.ref}`;
          p.empresa = emp.id;
          if (quitadasCfg[p.clave]) {
            remis.quitadas.push(p);
            remis.nRemisiones -= 1;
            remis.remisionado -= p.remisionado;
            remis.facturado -= p.remisionado - p.pendiente;
            remis.pendiente -= p.pendiente;
            remis.valorPendiente -= p.valorPend;
          } else {
            remis.pendientes.push(p);
          }
        });
        const grupos = {};
        remis.pendientes.forEach((p) => {
          const k = `${p.fecha}|${p.remisionado}|${p.neto}`;
          (grupos[k] = grupos[k] || []).push(p);
        });
        const enDetalle = new Set();
        (dr.detalle || []).forEach((d) => {
          const m = String(d.remision).match(/^RS(\d{2})(\d+)$/);
          if (m) enDetalle.add(`${m[1]}-${m[2]}`);
        });
        remis.pendientes.forEach((p) => {
          p.empresa = emp.id;
          const g = grupos[`${p.fecha}|${p.remisionado}|${p.neto}`];
          const otras = g.filter((x) => x.ref !== p.ref).map((x) => x.ref);
          const flags = [];
          if (otras.length) flags.push(`Posible duplicada de ${otras.join(", ")}`);
          if (dr.tieneDetalle && !enDetalle.has(p.ref)) flags.push("No aparece en el detalle por referencia");
          p.flags = flags;
        });
        const refsPend = new Set(remis.pendientes.concat(remis.quitadas).map((p) => p.ref));
        (dr.detalle || []).filter((d) => d.pendiente > 0 && coincideClienteCuadre(cli, d.nit, d.nombre)).forEach((d) => {
          const m = String(d.remision).match(/^RS(\d{2})(\d+)$/);
          if (m && refsPend.has(`${m[1]}-${m[2]}`)) return;
          remis.extras.push({ ...d, empresa: emp.id });
        });
      }
      porEmpresa[emp.id] = { cartera, remis };
    });
    Object.values(porEmpresa).forEach((x) => {
      (x.remis?.pendientes || []).forEach((p) => p.flags.forEach((f) => avisos.push(`${p.ref}: ${f}`)));
      (x.remis?.extras || []).forEach((e) => avisos.push(`${e.remision}: pendiente en el detalle pero no en el resumen de remisiones (suele ser de un periodo anterior al del reporte)`));
    });
    const bus = busint ? busint.map((b) => (nombresManualCuadre[String(b.codigo)] ? { ...b, nombre: nombresManualCuadre[String(b.codigo)] } : b)).filter((b) => cli.palabras.some((p) => normalizarNombreCliente(b.nombre).includes(p))) : null;
    const saldoBusint = bus ? bus.reduce((s, b) => s + (Number(b.total) || 0), 0) : null;
    const total = EMPRESAS_TNS.reduce((s, emp) => s + (porEmpresa[emp.id].cartera?.saldo || 0) + (porEmpresa[emp.id].remis?.valorPendiente || 0), 0);
    return { porEmpresa, avisos, saldoBusint, nombresBusint: bus ? bus.map((b) => b.nombre) : [], total };
  }, [tnsCartera, tnsRemisiones, busint, cli, quitadasCfg, nombresManualCuadre]);
  const pendientesTodas = EMPRESAS_TNS.flatMap((emp) => datos.porEmpresa[emp.id].remis?.pendientes || []);
  const extrasTodas = EMPRESAS_TNS.flatMap((emp) => datos.porEmpresa[emp.id].remis?.extras || []);
  const valCliente = useMemo(() => {
    if (!valLotes || !valPrecios) return null;
    const calc = calcularValorizacion({
      lotes: valLotes, precios: valPrecios, pedidos,
      incluirSinCortar: valSinCortar !== null,
      sinCortarBusint: Array.isArray(valSinCortar) ? valSinCortar : null,
    });
    const etapas = {};
    ["sinCortar", "corte", "matPrima", "planta", "semi", "pt"].forEach((k) => { etapas[k] = { valor: 0, unid: 0 }; });
    const nombres = [];
    const sinPrecio = [];
    calc.clientes
      .filter((c) => !c.esSinAsociar && coincideClienteCuadre(cli, "", c.cliente))
      .forEach((c) => {
        nombres.push(c.cliente);
        c.filas.filter((f) => !(f.precio > 0)).forEach((f) => sinPrecio.push({ ref: f.ref, etapas: f.etapas }));
        Object.keys(etapas).forEach((k) => {
          etapas[k].valor += c.etapas[k]?.valor || 0;
          etapas[k].unid += c.etapas[k]?.unid || 0;
        });
      });
    return { etapas, nombres, sinPrecio };
  }, [valLotes, valPrecios, valSinCortar, pedidos, cli]);
  const quitadasTodas = EMPRESAS_TNS.flatMap((emp) => datos.porEmpresa[emp.id].remis?.quitadas || []);
  const totalesPendientes = EMPRESAS_TNS.filter((emp) => datos.porEmpresa[emp.id].remis).map((emp) => {
    const lista = datos.porEmpresa[emp.id].remis.pendientes;
    return { id: emp.id, nombre: emp.nombre, n: lista.length, unidades: lista.reduce((s, p) => s + p.pendiente, 0), conIva: lista.reduce((s, p) => s + p.valorPend, 0) };
  });
  const totalGeneral = totalesPendientes.reduce((a, t) => ({ n: a.n + t.n, unidades: a.unidades + t.unidades, conIva: a.conIva + t.conIva }), { n: 0, unidades: 0, conIva: 0 });
  const nombreEmpresa = (id) => EMPRESAS_TNS.find((e) => e.id === id)?.nombre || id;
  const thStyle = { background: C.ink, color: C.seam, fontSize: 10, fontWeight: 700, padding: "9px 12px", textAlign: "right", whiteSpace: "nowrap" };
  const tdStyle = { padding: "9px 12px", textAlign: "right", borderBottom: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums", fontSize: 12.5 };
  const colorSaldo = (v) => (v < 0 ? C.violet : C.ink);
  const sinDato = <span style={{ color: "#b9b0a4" }}>Sin Excel cargado</span>;
  const caja = (titulo, valor, detalle, color, onClick) => (
    <div onClick={onClick} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "13px 15px", cursor: onClick ? "pointer" : "default" }}>
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", color: C.slate }}>{titulo}</div>
      <div style={{ fontSize: 20, fontWeight: 800, marginTop: 3, color: color || C.ink }}>{valor}</div>
      <div style={{ fontSize: 11.5, color: C.slate, marginTop: 3, lineHeight: 1.45 }}>{detalle}</div>
      {onClick && <div style={{ fontSize: 11, color: C.blue, fontWeight: 700, marginTop: 6 }}>ver detalle ›</div>}
    </div>
  );
  const fila = (etq, val) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "6px 0", borderBottom: `1px solid ${C.border}`, gap: 10 }}>
      <span>{etq}</span>
      <b style={{ fontVariantNumeric: "tabular-nums" }}>{val}</b>
    </div>
  );
  const pillAviso = { fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 10, background: C.amberBg, color: C.amber, whiteSpace: "nowrap" };
  const ind = datos.porEmpresa.indutex;
  const yan = datos.porEmpresa.yanko;
  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 800, color: C.ink, marginBottom: 4 }}>⚖️ Cuadre por cliente</div>
      <div style={{ fontSize: 13, color: C.slate, marginBottom: 16, maxWidth: 840, lineHeight: 1.55 }}>
        Para cada cliente con cuadre especial: cuánto te debe (saldo de cartera) y cuánto está remisionado sin facturar, por cada empresa, y el total que juntan. La cartera de TNS se sube en <b>Saldos de clientes</b>; las remisiones se suben aquí abajo.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 10, marginBottom: 14 }}>
        {EMPRESAS_TNS.map((emp) => {
          const d = tnsRemisiones[emp.id];
          return (
            <div key={emp.id} style={{ background: d ? C.white : C.amberBg, border: `1px solid ${d ? C.border : "#f0ddbb"}`, borderLeft: `4px solid ${d ? C.green : C.amber}`, borderRadius: 12, padding: "12px 14px" }}>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", color: C.slate }}>Remisiones TNS · {emp.nombre}</div>
              <div style={{ fontSize: 14, fontWeight: 800, margin: "3px 0" }}>{d ? (d.corte ? `Corte ${d.corte}` : "Excel cargado") : "Sin cargar"}</div>
              <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 6 }}>
                {d ? `${d.totalFilas} remisiones · ${d.nombreArchivo || ""}` : `Sube el Excel "Remisiones" de ${emp.nombre}`}
                {` · Cartera: ${tnsCartera[emp.id] ? (tnsCartera[emp.id].corte ? `corte ${tnsCartera[emp.id].corte}` : "cargada") : "sin cargar"}`}
              </div>
              <label style={{ display: "inline-block", background: d ? C.canvas : C.ink, color: d ? C.ink : C.white, border: d ? `1px solid ${C.border}` : "none", borderRadius: 8, padding: "5px 10px", fontWeight: 700, fontSize: 12, cursor: subiendo ? "not-allowed" : "pointer" }}>
                {subiendo === emp.id ? "Cargando..." : d ? "📤 Subir otro corte" : "📤 Subir Excel"}
                <input type="file" accept=".xlsx,.xls" disabled={!!subiendo} style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; subirRemisiones(emp.id, f); }} />
              </label>
            </div>
          );
        })}
      </div>
      {error && <div style={{ padding: 12, borderRadius: 8, background: C.redBg, color: C.red, fontSize: 13, fontWeight: 600, marginBottom: 14 }}>⚠ {error}</div>}
      {mensaje && <div style={{ padding: 12, borderRadius: 8, background: C.greenBg, color: C.green, fontSize: 13, fontWeight: 600, marginBottom: 14 }}>✓ {mensaje}</div>}
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {CLIENTES_CUADRE.map((c) => (
          <span key={c.id} onClick={() => setClienteId(c.id)} style={{ padding: "8px 16px", borderRadius: 999, fontSize: 13, fontWeight: 700, cursor: "pointer", background: c.id === clienteId ? C.ink : C.white, color: c.id === clienteId ? C.white : C.slate, border: `1px solid ${c.id === clienteId ? C.ink : C.border}` }}>{c.nombre}</span>
        ))}
      </div>
      {datos.avisos.length > 0 && (
        <div style={{ background: C.redBg, border: "1px solid #f4cfc9", borderLeft: `4px solid ${C.red}`, borderRadius: 10, padding: "11px 14px", fontSize: 12.5, marginBottom: 14, lineHeight: 1.6, color: C.ink }}>
          ⚠️ <b>Conviene revisar estas remisiones en TNS antes de dar por bueno el pendiente:</b>
          {datos.avisos.map((a, i) => <div key={i}>• {a}</div>)}
        </div>
      )}
      <div style={{ background: C.ink, color: C.white, borderRadius: 14, padding: "18px 22px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: C.seam, fontWeight: 700 }}>Saldo total de {cli.nombre} (+ debe · − a favor del cliente)</div>
          <div style={{ fontSize: 30, fontWeight: 800, marginTop: 2 }}>{fmtSaldo(datos.total)}</div>
        </div>
        <div style={{ fontSize: 12, color: C.seam, maxWidth: 360, textAlign: "right", lineHeight: 1.5 }}>
          = saldo Industrias Yanko + saldo Indutex + remisiones de las dos empresas sin facturar (con IVA). El saldo de Busint se muestra aparte y no entra en este total.
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 10, marginBottom: 12 }}>
        {caja("Saldo Industrias Yanko (TNS)", yan.cartera ? fmtSaldo(yan.cartera.saldo) : sinDato, yan.cartera ? (yan.cartera.saldo === 0 ? "No aparece en el corte de cartera." : `Corte ${tnsCartera.yanko?.corte || ""}`) : "Sube la cartera en Saldos de clientes.", yan.cartera ? colorSaldo(yan.cartera.saldo) : undefined, () => setDetalleAbierto({ tipo: "saldo", empresa: "yanko" }))}
        {caja("Saldo Indutex (TNS)", ind.cartera ? fmtSaldo(ind.cartera.saldo) : sinDato, ind.cartera ? (ind.cartera.saldo === 0 ? "No aparece en el corte de cartera." : `Corte ${tnsCartera.indutex?.corte || ""}`) : "Sube la cartera en Saldos de clientes.", ind.cartera ? colorSaldo(ind.cartera.saldo) : undefined, () => setDetalleAbierto({ tipo: "saldo", empresa: "indutex" }))}
        {caja(
          "Remisiones Industrias Yanko",
          yan.remis ? fmtSaldo(yan.remis.valorPendiente) : sinDato,
          yan.remis ? `${yan.remis.pendiente.toLocaleString("es-CO")} unidades por facturar · ${fmtSaldo(yan.remis.valorPendiente / IVA_REMISIONES)} aprox. sin IVA` : "Sube las remisiones de Industrias Yanko.",
          C.amber,
          () => setDetalleAbierto({ tipo: "remis", empresa: "yanko" })
        )}
        {caja(
          "Remisiones Indutex",
          ind.remis ? fmtSaldo(ind.remis.valorPendiente) : sinDato,
          ind.remis ? `${ind.remis.pendiente.toLocaleString("es-CO")} unidades por facturar · ${fmtSaldo(ind.remis.valorPendiente / IVA_REMISIONES)} aprox. sin IVA` : "Sube las remisiones de Indutex.",
          C.amber,
          () => setDetalleAbierto({ tipo: "remis", empresa: "indutex" })
        )}
      </div>
      <div style={{ background: C.white, border: `2px solid ${C.blue}`, borderRadius: 14, padding: "16px 18px", marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
          <div style={{ fontSize: 14, fontWeight: 800 }}>💲 Valorización de {cli.nombre}</div>
          <Btn small variant="secondary" onClick={cargarValorizacion} disabled={cargandoVal}>{cargandoVal ? "Consultando Busint..." : "🔄 Actualizar"}</Btn>
        </div>
        <div style={{ fontSize: 12, color: C.slate, marginBottom: 12, lineHeight: 1.5 }}>
          Lo que tienes hecho o en proceso para este cliente, a precio matriculado (lo mismo de Valorización por marca). Marca o desmarca las etapas que quieres descontar del saldo.
        </div>
        {errorVal && <div style={{ padding: 10, borderRadius: 8, background: C.redBg, color: C.red, fontSize: 12.5, fontWeight: 600, marginBottom: 10 }}>⚠ {errorVal}</div>}
        {!valCliente ? (
          <div style={{ fontSize: 13, color: C.slate }}>{cargandoVal ? "Consultando pedidos y precios en Busint..." : "Sin datos de valorización todavía."}</div>
        ) : valCliente.nombres.length === 0 ? (
          <div style={{ fontSize: 13, color: C.slate }}>No hay pedidos de {cli.nombre} con prendas hechas o en proceso.</div>
        ) : (
          (() => {
            const lista = [
              { id: "corte", label: "Corte" },
              { id: "matPrima", label: "Mat. Prima" },
              { id: "planta", label: "Planta" },
              { id: "semi", label: "Semiterm." },
              { id: "pt", label: "Prod. Terminado" },
              { id: "sinCortar", label: "Sin cortar" },
            ];
            const factor = valConIva ? IVA_REMISIONES : 1;
            const valorMarcado = lista.reduce((sum, e) => sum + (etapasValOff[e.id] ? 0 : valCliente.etapas[e.id].valor), 0) * factor;
            const resultado = datos.total + valorMarcado;
            const unidSinPrecio = valCliente.sinPrecio.reduce((a, f) => a + lista.reduce((x, e) => x + (etapasValOff[e.id] ? 0 : f.etapas[e.id] || 0), 0), 0);
            const refsSinPrecio = valCliente.sinPrecio.filter((f) => lista.some((e) => !etapasValOff[e.id] && (f.etapas[e.id] || 0) > 0)).length;
            return (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 8, marginBottom: 12 }}>
                  {lista.map((e) => {
                    const off = !!etapasValOff[e.id];
                    return (
                      <div key={e.id} onClick={() => setEtapasValOff((prev) => ({ ...prev, [e.id]: !prev[e.id] }))} style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: "9px 11px", cursor: "pointer", opacity: off ? 0.5 : 1, background: off ? C.canvas : C.white }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, fontWeight: 700, textTransform: "uppercase", color: C.slate }}>
                          <span style={{ width: 13, height: 13, borderRadius: 3, border: `1.5px solid ${off ? C.seam : C.ink}`, background: off ? C.white : C.ink, display: "inline-block" }} />
                          {e.label}
                        </div>
                        <div style={{ fontSize: 15, fontWeight: 800, marginTop: 4 }}>{fmtSaldo(valCliente.etapas[e.id].valor * factor)}</div>
                        <div style={{ fontSize: 11, color: C.slate }}>{valCliente.etapas[e.id].unid.toLocaleString("es-CO")} un.</div>
                      </div>
                    );
                  })}
                </div>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: C.slate, marginBottom: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={valConIva} onChange={(e) => setValConIva(e.target.checked)} />
                  Sumar IVA 19% a la valorización (las remisiones del total ya van con IVA)
                </label>
                <div style={{ border: `2px solid ${C.ink}`, borderRadius: 12, padding: "14px 18px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "5px 0" }}><span>Saldo total de {cli.nombre}</span><b>{fmtSaldo(datos.total)}</b></div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "5px 0" }}><span>+ Valorización (etapas marcadas{valConIva ? ", con IVA" : ", sin IVA"})</span><b>{fmtSaldo(valorMarcado)}</b></div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, fontWeight: 800, borderTop: `2px solid ${C.ink}`, marginTop: 6, paddingTop: 10 }}>
                    <span>{resultado < 0 ? "Queda a favor del cliente sin producir" : "El cliente debe (producido de más)"}</span>
                    <b style={{ color: colorSaldo(resultado) }}>{fmtSaldo(resultado)}</b>
                  </div>
                </div>
                <div style={{ fontSize: 11, color: C.slate, marginTop: 8, lineHeight: 1.5 }}>
                  Pedidos incluidos: {valCliente.nombres.join(" + ")}.{unidSinPrecio > 0 ? ` Ojo: ${unidSinPrecio.toLocaleString("es-CO")} prendas de este cliente (${refsSinPrecio} referencias, en las etapas marcadas) no tienen precio matriculado y no suman.` : ""}
                </div>
              </>
            );
          })()
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 10, marginBottom: 12 }}>
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, padding: "15px 17px" }}>
          <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>🏭 Lado Industrias Yanko</div>
          {fila("Saldo de cartera (TNS)", yan.cartera ? fmtSaldo(yan.cartera.saldo) : sinDato)}
          {fila("Unidades remisionadas (TNS)", yan.remis ? yan.remis.remisionado.toLocaleString("es-CO") : sinDato)}
          {fila("Unidades pendientes por facturar", yan.remis ? yan.remis.pendiente.toLocaleString("es-CO") : sinDato)}
          {fila("Saldo en Busint", cargandoBusint ? "Consultando..." : datos.saldoBusint === null ? "—" : fmtSaldo(datos.saldoBusint))}
          {datos.nombresBusint.length > 0 && <div style={{ fontSize: 10.5, color: C.slate, marginTop: 6 }}>Busint: {datos.nombresBusint.join(" / ")}</div>}
        </div>
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, padding: "15px 17px" }}>
          <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>🧵 Lado Indutex</div>
          {fila("Saldo de cartera (TNS)", ind.cartera ? fmtSaldo(ind.cartera.saldo) : sinDato)}
          {fila("Unidades remisionadas", ind.remis ? ind.remis.remisionado.toLocaleString("es-CO") : sinDato)}
          {fila("Unidades facturadas", ind.remis ? ind.remis.facturado.toLocaleString("es-CO") : sinDato)}
          {fila("Unidades pendientes por facturar", ind.remis ? <span style={{ color: C.amber }}>{ind.remis.pendiente.toLocaleString("es-CO")}</span> : sinDato)}
          {ind.remis && ind.remis.remisionado > 0 && (
            <>
              <div style={{ height: 9, background: C.border, borderRadius: 5, overflow: "hidden", margin: "10px 0 4px" }}>
                <div style={{ width: `${Math.min(100, (ind.remis.facturado / ind.remis.remisionado) * 100)}%`, height: "100%", background: C.green }} />
              </div>
              <div style={{ fontSize: 11, color: C.slate }}>{((ind.remis.facturado / ind.remis.remisionado) * 100).toFixed(1)}% de lo remisionado ya está facturado · {ind.remis.nRemisiones} remisiones</div>
            </>
          )}
        </div>
      </div>
      <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: C.slate, margin: "20px 0 10px" }}>Remisiones pendientes de facturar</div>
      {pendientesTodas.length === 0 && extrasTodas.length === 0 ? (
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, fontSize: 13, color: C.slate }}>
          {tnsRemisiones.yanko || tnsRemisiones.indutex ? "No hay remisiones pendientes de facturar para este cliente." : "Sube el Excel de remisiones para ver el detalle."}
        </div>
      ) : (
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, textAlign: "left" }}>Remisión</th>
                <th style={{ ...thStyle, textAlign: "left" }}>Empresa</th>
                <th style={thStyle}>Fecha</th>
                <th style={thStyle}>Unidades</th>
                <th style={thStyle}>Valor (con IVA)</th>
                <th style={thStyle}>Valor (sin IVA)</th>
                <th style={{ ...thStyle, textAlign: "left" }}>Aviso</th>
                <th style={thStyle}></th>
              </tr>
            </thead>
            <tbody>
              {pendientesTodas.map((p) => (
                <tr key={`${p.empresa}-${p.ref}`}>
                  <td style={{ ...tdStyle, textAlign: "left", fontWeight: 800 }}>{p.ref}</td>
                  <td style={{ ...tdStyle, textAlign: "left" }}>{nombreEmpresa(p.empresa)}</td>
                  <td style={tdStyle}>{fmtFechaISO(p.fecha)}</td>
                  <td style={tdStyle}>{p.pendiente.toLocaleString("es-CO")}</td>
                  <td style={tdStyle}>{fmtSaldo(p.valorPend)}</td>
                  <td style={tdStyle}>{fmtSaldo(p.valorPend / IVA_REMISIONES)}</td>
                  <td style={{ ...tdStyle, textAlign: "left" }}>{p.flags.map((f) => <span key={f} style={{ ...pillAviso, marginRight: 4 }}>{f}</span>)}</td>
                  <td style={tdStyle}><Btn small variant="secondary" onClick={() => cambiarQuitada(p.clave, true)}>Quitar</Btn></td>
                </tr>
              ))}
              {extrasTodas.map((e) => (
                <tr key={`x-${e.empresa}-${e.remision}`}>
                  <td style={{ ...tdStyle, textAlign: "left", fontWeight: 800 }}>{e.remision}</td>
                  <td style={{ ...tdStyle, textAlign: "left" }}>{nombreEmpresa(e.empresa)}</td>
                  <td style={tdStyle}>{fmtFechaISO(e.fecha)}</td>
                  <td style={tdStyle}>{e.pendiente.toLocaleString("es-CO")}</td>
                  <td style={tdStyle}>—</td>
                  <td style={tdStyle}>{fmtSaldo(e.valorSinIva)}</td>
                  <td style={{ ...tdStyle, textAlign: "left" }}><span style={pillAviso}>Solo en el detalle · no suma al total</span></td>
                  <td style={tdStyle}></td>
                </tr>
              ))}
            </tbody>
            {totalesPendientes.length > 0 && (
              <tfoot>
                {totalesPendientes.map((t) => (
                  <tr key={`tot-${t.id}`}>
                    <td colSpan={3} style={{ ...tdStyle, textAlign: "left", fontWeight: 800, background: "#efe9e1" }}>Total {t.nombre} ({t.n} remisiones)</td>
                    <td style={{ ...tdStyle, fontWeight: 800, background: "#efe9e1" }}>{t.unidades.toLocaleString("es-CO")}</td>
                    <td style={{ ...tdStyle, fontWeight: 800, background: "#efe9e1" }}>{fmtSaldo(t.conIva)}</td>
                    <td style={{ ...tdStyle, fontWeight: 800, background: "#efe9e1" }}>{fmtSaldo(t.conIva / IVA_REMISIONES)}</td>
                    <td colSpan={2} style={{ ...tdStyle, background: "#efe9e1" }}></td>
                  </tr>
                ))}
                {totalesPendientes.length > 1 && (
                  <tr>
                    <td colSpan={3} style={{ ...tdStyle, textAlign: "left", fontWeight: 800, background: C.ink, color: C.white }}>Total general ({totalGeneral.n} remisiones)</td>
                    <td style={{ ...tdStyle, fontWeight: 800, background: C.ink, color: C.white }}>{totalGeneral.unidades.toLocaleString("es-CO")}</td>
                    <td style={{ ...tdStyle, fontWeight: 800, background: C.ink, color: C.white }}>{fmtSaldo(totalGeneral.conIva)}</td>
                    <td style={{ ...tdStyle, fontWeight: 800, background: C.ink, color: C.white }}>{fmtSaldo(totalGeneral.conIva / IVA_REMISIONES)}</td>
                    <td colSpan={2} style={{ ...tdStyle, background: C.ink }}></td>
                  </tr>
                )}
              </tfoot>
            )}
          </table>
        </div>
      )}
      {quitadasTodas.length > 0 && (
        <div style={{ background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 12, padding: "11px 14px", marginTop: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.slate, marginBottom: 6 }}>Quitadas ({quitadasTodas.length}) — no suman en ningún total</div>
          {quitadasTodas.map((p) => (
            <div key={p.clave} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 12.5, padding: "4px 0", flexWrap: "wrap" }}>
              <span style={{ textDecoration: "line-through", color: C.slate }}>
                <b>{p.ref}</b> · {nombreEmpresa(p.empresa)} · {fmtFechaISO(p.fecha)} · {p.pendiente.toLocaleString("es-CO")} un. · {fmtSaldo(p.valorPend)}
              </span>
              <Btn small variant="ghost" onClick={() => cambiarQuitada(p.clave, false)}>Restaurar</Btn>
            </div>
          ))}
        </div>
      )}
      <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8, lineHeight: 1.5 }}>
        Los avisos de remisiones sospechosas se calculan solos: dos remisiones idénticas el mismo día, una pendiente que no aparece en el detalle por referencia, o una pendiente solo en el detalle (fuera del periodo del reporte). Lo despachado en Busint (traslados y consignación) todavía no está en esta pantalla.
      </div>
      {detalleAbierto && (() => {
        const emp = detalleAbierto.empresa;
        const nomEmp = nombreEmpresa(emp);
        const resBox = (etq, val, color) => (
          <div style={{ background: C.canvas, border: `1px solid ${C.border}`, borderRadius: 9, padding: "7px 11px" }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", color: C.slate }}>{etq}</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: color || C.ink }}>{val}</div>
          </div>
        );
        if (detalleAbierto.tipo === "saldo") {
          const cart = datos.porEmpresa[emp].cartera;
          const filasDet = cart?.detalle || [];
          const esAnticipo = (f) => /anticipo/i.test(f.numero) || (f.valorInicial === 0 && f.saldo < 0);
          const sumFact = filasDet.filter((f) => !esAnticipo(f)).reduce((s, f) => s + f.saldo, 0);
          const sumAnt = filasDet.filter(esAnticipo).reduce((s, f) => s + f.saldo, 0);
          return (
            <Modal title={`Saldo ${nomEmp} — ${cli.nombre}`} onClose={() => setDetalleAbierto(null)} width={820}>
              {!cart ? (
                <div style={{ fontSize: 13, color: C.slate }}>Todavía no hay cartera de TNS cargada para {nomEmp}. Súbela en Saldos de clientes.</div>
              ) : !cart.tieneDetalle ? (
                <div style={{ fontSize: 13, color: C.slate, lineHeight: 1.5 }}>Este corte se subió antes de que existiera el detalle por factura. Vuelve a subir el Excel de cartera de {nomEmp} en <b>Saldos de clientes</b> para verlo aquí.</div>
              ) : filasDet.length === 0 ? (
                <div style={{ fontSize: 13, color: C.slate }}>{cli.nombre} no aparece en el corte de cartera de {nomEmp} (saldo $0).</div>
              ) : (
                <>
                  <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                    {resBox("Saldo", fmtSaldo(cart.saldo), colorSaldo(cart.saldo))}
                    {resBox("Facturas", fmtSaldo(sumFact))}
                    {resBox("Anticipos / a favor", fmtSaldo(sumAnt), C.violet)}
                  </div>
                  <div style={{ overflow: "auto", maxHeight: "55vh" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr>
                          <th style={{ ...thStyle, textAlign: "left" }}>Documento</th>
                          <th style={thStyle}>Emisión</th>
                          <th style={thStyle}>Vence</th>
                          <th style={thStyle}>Días</th>
                          <th style={thStyle}>Valor</th>
                          <th style={thStyle}>Abonado</th>
                          <th style={thStyle}>Saldo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filasDet.map((f, i) => (
                          <tr key={`${f.numero}-${i}`}>
                            <td style={{ ...tdStyle, textAlign: "left", fontWeight: 800 }}>{f.numero || "—"}</td>
                            <td style={tdStyle}>{fmtFechaISO(f.emision)}</td>
                            <td style={tdStyle}>{fmtFechaISO(f.vence)}</td>
                            <td style={tdStyle}>{f.dias === null ? "—" : f.dias}</td>
                            <td style={tdStyle}>{f.valorInicial ? fmtSaldo(f.valorInicial) : "—"}</td>
                            <td style={tdStyle}>{f.abonado ? fmtSaldo(f.abonado) : "—"}</td>
                            <td style={{ ...tdStyle, fontWeight: 800, color: colorSaldo(f.saldo) }}>{fmtSaldo(f.saldo)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </Modal>
          );
        }
        const rem = datos.porEmpresa[emp].remis;
        return (
          <Modal title={`Remisiones ${nomEmp} — ${cli.nombre}`} onClose={() => setDetalleAbierto(null)} width={820}>
            {!rem ? (
              <div style={{ fontSize: 13, color: C.slate }}>Todavía no hay remisiones de TNS cargadas para {nomEmp}. Súbelas con el botón de arriba.</div>
            ) : (
              <>
                <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                  {resBox("Remisionadas", `${rem.remisionado.toLocaleString("es-CO")} un.`)}
                  {resBox("Facturadas", `${rem.facturado.toLocaleString("es-CO")} un.`)}
                  {resBox("Pendientes", `${rem.pendiente.toLocaleString("es-CO")} un.`, C.amber)}
                  {resBox("Valor pendiente", fmtSaldo(rem.valorPendiente), C.amber)}
                </div>
                {rem.pendientes.length === 0 && rem.extras.length === 0 ? (
                  <div style={{ fontSize: 13, color: C.slate }}>No hay remisiones pendientes de facturar para este cliente en {nomEmp}.</div>
                ) : (
                  <div style={{ overflow: "auto", maxHeight: "50vh" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr>
                          <th style={{ ...thStyle, textAlign: "left" }}>Remisión</th>
                          <th style={thStyle}>Fecha</th>
                          <th style={thStyle}>Unidades</th>
                          <th style={thStyle}>Con IVA</th>
                          <th style={thStyle}>Sin IVA</th>
                          <th style={{ ...thStyle, textAlign: "left" }}>Aviso</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rem.pendientes.map((p) => (
                          <tr key={p.ref}>
                            <td style={{ ...tdStyle, textAlign: "left", fontWeight: 800 }}>{p.ref}</td>
                            <td style={tdStyle}>{fmtFechaISO(p.fecha)}</td>
                            <td style={tdStyle}>{p.pendiente.toLocaleString("es-CO")}</td>
                            <td style={tdStyle}>{fmtSaldo(p.valorPend)}</td>
                            <td style={tdStyle}>{fmtSaldo(p.valorPend / IVA_REMISIONES)}</td>
                            <td style={{ ...tdStyle, textAlign: "left" }}>{p.flags.map((f) => <span key={f} style={{ ...pillAviso, marginRight: 4 }}>{f}</span>)}</td>
                          </tr>
                        ))}
                        {rem.extras.map((e) => (
                          <tr key={`x-${e.remision}`}>
                            <td style={{ ...tdStyle, textAlign: "left", fontWeight: 800 }}>{e.remision}</td>
                            <td style={tdStyle}>{fmtFechaISO(e.fecha)}</td>
                            <td style={tdStyle}>{e.pendiente.toLocaleString("es-CO")}</td>
                            <td style={tdStyle}>—</td>
                            <td style={tdStyle}>{fmtSaldo(e.valorSinIva)}</td>
                            <td style={{ ...tdStyle, textAlign: "left" }}><span style={pillAviso}>Solo en el detalle · no suma al total</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </Modal>
        );
      })()}
    </div>
  );
}

export default function ModuloContabilidad({ currentUser, onVolver, onLogout, puedeAdministrarBasesDadoPorCumplido, puedeSincronizarDadoPorCumplido, puedeEditarAprobadosDadoPorCumplido, puedeVerOrdenesCompra, puedeTraerCxpBusint, soloOrdenesCompra, puedeVerCostosMuestras, pedidos }) {
  const [subView, setSubView] = useState(soloOrdenesCompra ? "ordenes_compra" : "home");
  const [movimientos, setMovimientos] = useState([]);
  const [compras, setCompras] = useState([]);
  const [presupuestos, setPresupuestos] = useState([]);
  const [presupuestosCliente, setPresupuestosCliente] = useState([]);
  const [cortesCxp, setCortesCxp] = useState([]);
  const [manualCxp, setManualCxp] = useState([]);
  const [calendarioCxp, setCalendarioCxp] = useState([]);
  // (2026-09-27, a pedido de Fredy) Mapeo manual codigo->nombre del
  // "Concepto de Obligacion" crudo que trae Busint (campo FCBI de "cartera
  // cxp-fact", ej. "SCONF"), para mostrar un nombre legible sin depender de
  // ninguna tabla catalogo de Busint (se buscaron varias y ninguna existe;
  // la traduccion parece vivir solo dentro del programa de Busint).
  const [nombresConceptoCxp, setNombresConceptoCxp] = useState({});
  // (2026-09-27, a pedido de Fredy) Mapeo manual codigo de proveedor ->
  // nombre real, para los codigos que Busint no tiene en "maestro de
  // proveedores" (confirmado que son plantas externas/talleres: 16, 26, 27,
  // 33, 1004, etc. -- ver getCuentasPorPagarBusintGen, que hoy los deja
  // como "Proveedor <codigo>").
  const [nombresProveedorCxp, setNombresProveedorCxp] = useState({});
  // (2026-09-27, a pedido de Fredy) Categoria manual por proveedor (Telas y
  // Proveedores, Pagos de Servicios, Pagos Insumos, Pago de Plantas de
  // Confeccion, Prestamos), para agrupar Cuentas por Pagar. Se guarda como
  // lista con proveedor + categoria (mismo patron que calendarioCxp) en vez
  // de usar el nombre del proveedor como id de documento, porque un nombre
  // real puede traer caracteres que Firestore no acepta como id.
  const [categoriasCxp, setCategoriasCxp] = useState([]);
  // (2026-09-27, a pedido de Fredy) Lista de categorías de Cuentas por
  // Pagar administrables desde Administración -- ya no son fijas en el
  // código, Fredy agrega y borra las que necesite.
  const [categoriasCxpLista, setCategoriasCxpLista] = useState([]);
  // (2026-09-27, a pedido de Fredy) Categoría automática por Concepto de
  // Obligación (ej. "SCONF" -> Telas y Proveedores): se categoriza una sola
  // vez por concepto y aplica a todo proveedor (nuevo o viejo) que use ese
  // concepto como principal -- ver conceptoPrincipal en
  // getCuentasPorPagarBusintGen y categoriaDeProveedor más abajo. La
  // categoría manual por proveedor (categoriasCxp) sigue existiendo y
  // siempre tiene prioridad sobre esta.
  const [categoriasPorConcepto, setCategoriasPorConcepto] = useState([]);
  const [clientesDiseno, setClientesDiseno] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, "contabilidad_movimientos"),
      (snap) => {
        setMovimientos(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
        setLoading(false);
      }
    );
    const unsubCompras = onSnapshot(
      collection(db, "contabilidad_compras"),
      (snap) => {
        setCompras(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      }
    );
    const unsubPresupuestos = onSnapshot(
      collection(db, "contabilidad_presupuestos"),
      (snap) => {
        setPresupuestos(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      }
    );
    // Presupuesto por cliente: definido a mano por el usuario, mes a mes,
    // según los pedidos que tenga con cada cliente.
    const unsubPresupuestosCliente = onSnapshot(
      collection(db, "contabilidad_presupuestos_cliente"),
      (snap) => {
        setPresupuestosCliente(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      }
    );
    // Cuentas por pagar: cada import de TNS se guarda como un "corte" nuevo
    // (histórico, nunca se sobreescribe), más una lista de proveedores
    // agregados a mano, más el calendario de pago programado por proveedor.
    const unsubCortesCxp = onSnapshot(
      collection(db, "contabilidad_cxp_cortes"),
      (snap) => {
        setCortesCxp(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      }
    );
    const unsubManualCxp = onSnapshot(
      collection(db, "contabilidad_cxp_manual"),
      (snap) => {
        setManualCxp(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      }
    );
    const unsubCalendarioCxp = onSnapshot(
      collection(db, "contabilidad_cxp_calendario"),
      (snap) => {
        setCalendarioCxp(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      }
    );
    // Mapeo manual codigo de concepto -> nombre legible (doc id = codigo
    // crudo, ej. "SCONF"; campo `nombre` = texto que escribe el usuario).
    const unsubNombresConceptoCxp = onSnapshot(
      collection(db, "contabilidad_cxp_nombres_concepto"),
      (snap) => {
        const mapa = {};
        snap.docs.forEach((d) => { mapa[d.id] = d.data()?.nombre || ""; });
        setNombresConceptoCxp(mapa);
      }
    );
    // Mapeo manual codigo de proveedor -> nombre real (doc id = codigo,
    // ej. "16"; campo `nombre` = texto que escribe el usuario).
    const unsubNombresProveedorCxp = onSnapshot(
      collection(db, "contabilidad_cxp_nombres_proveedor"),
      (snap) => {
        const mapa = {};
        snap.docs.forEach((d) => { mapa[d.id] = d.data()?.nombre || ""; });
        setNombresProveedorCxp(mapa);
      }
    );
    const unsubCategoriasCxp = onSnapshot(
      collection(db, "contabilidad_cxp_categorias"),
      (snap) => {
        setCategoriasCxp(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      }
    );
    const unsubCategoriasCxpLista = onSnapshot(
      collection(db, "contabilidad_cxp_categorias_lista"),
      (snap) => {
        setCategoriasCxpLista(
          snap.docs
            .map((d) => ({ ...d.data(), id: d.id }))
            .sort((a, b) => (a.creadoEn || "").localeCompare(b.creadoEn || ""))
        );
      }
    );
    // Categoría automática por Concepto de Obligación (doc id = concepto
    // crudo, ej. "SCONF"; campo `categoria` = id de categoriasCxpLista).
    const unsubCategoriasPorConcepto = onSnapshot(
      collection(db, "contabilidad_cxp_categorias_concepto"),
      (snap) => {
        setCategoriasPorConcepto(snap.docs.map((d) => ({ ...d.data(), concepto: d.id })));
      }
    );
    // Clientes: se leen en vivo del mismo documento de configuración que usa
    // Diseño (Admin → Clientes). Solo lectura desde Contabilidad — agregar o
    // borrar clientes se sigue haciendo únicamente desde Diseño.
    const unsubClientes = onSnapshot(doc(db, "config", "main"), (snap) => {
      setClientesDiseno(snap.exists() ? snap.data()?.clientes || [] : []);
    });
    return () => {
      unsub();
      unsubCompras();
      unsubPresupuestos();
      unsubPresupuestosCliente();
      unsubCortesCxp();
      unsubManualCxp();
      unsubCalendarioCxp();
      unsubNombresConceptoCxp();
      unsubNombresProveedorCxp();
      unsubCategoriasCxp();
      unsubCategoriasCxpLista();
      unsubCategoriasPorConcepto();
      unsubClientes();
    };
  }, []);
  async function addMovimiento(m) {
    setMovimientos((ms) => [...ms, m]);
    await fsSave("contabilidad_movimientos", m.id, m);
  }
  async function deleteMovimiento(id) {
    setMovimientos((ms) => ms.filter((m) => m.id !== id));
    await fsDelete("contabilidad_movimientos", id);
  }
  // Limpieza rápida para cuando se importó por el botón equivocado (ej. un
  // export de Busint importado como egresos genéricos): borra de un golpe
  // todos los movimientos que quedaron con una fecha específica.
  async function deleteMovimientosDeFecha(fecha) {
    const aBorrar = movimientos.filter((m) => m.fecha === fecha).map((m) => m.id);
    setMovimientos((ms) => ms.filter((m) => m.fecha !== fecha));
    await Promise.all(aBorrar.map((id) => fsDelete("contabilidad_movimientos", id)));
  }
  // Actualiza solo la distribución por rubro de un ingreso ya registrado —
  // usado por "Asignar por rubro" en la tabla de Flujo de Caja.
  async function updateDistribucion(id, distribucion) {
    setMovimientos((ms) => ms.map((m) => (m.id === id ? { ...m, distribucion } : m)));
    await fsSave("contabilidad_movimientos", id, { distribucion });
  }
  async function addComprasBatch(items) {
    setCompras((cs) => [...cs, ...items]);
    await Promise.all(items.map((c) => fsSave("contabilidad_compras", c.id, c)));
  }
  async function deleteComprasDeMes(mes) {
    const aBorrar = compras.filter((c) => c.mes === mes).map((c) => c.id);
    setCompras((cs) => cs.filter((c) => c.mes !== mes));
    await Promise.all(aBorrar.map((id) => fsDelete("contabilidad_compras", id)));
  }
  async function deleteCompra(id) {
    setCompras((cs) => cs.filter((c) => c.id !== id));
    await fsDelete("contabilidad_compras", id);
  }
  // Cuadre manual de IVA/Retención sobre un registro ya importado de Busint
  // (Comparativo por Concepto). El usuario escribe los valores a mano; el
  // Valor Neto a Pagar se calcula como Vbruto + IVA - Retención.
  async function updateCompra(id, patch) {
    setCompras((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    await fsSave("contabilidad_compras", id, patch);
  }
  // Antes de agregar los grupos nuevos, borra los meses que el usuario marcó
  // para reemplazar (evita duplicar totales si se reimporta el mismo mes).
  async function onImportarCompras(nuevos, reemplazarMap) {
    const mesesAReemplazar = Object.keys(reemplazarMap).filter((m) => reemplazarMap[m]);
    for (const mes of mesesAReemplazar) {
      await deleteComprasDeMes(mes);
    }
    await addComprasBatch(nuevos);
  }
  async function addCorteCxp(corte) {
    setCortesCxp((cs) => [...cs, corte]);
    await fsSave("contabilidad_cxp_cortes", corte.id, corte);
  }
  async function deleteCorteCxp(id) {
    setCortesCxp((cs) => cs.filter((c) => c.id !== id));
    await fsDelete("contabilidad_cxp_cortes", id);
  }
  // Borra un solo proveedor dentro de un corte ya importado (a diferencia de
  // deleteCorteCxp, que borra el corte completo). Reescribe el corte sin ese
  // proveedor y lo guarda de nuevo en Firestore.
  async function eliminarProveedorDeCorte(corteId, nombreProveedor) {
    const corte = cortesCxp.find((c) => c.id === corteId);
    if (!corte) return;
    const actualizado = { ...corte, proveedores: (corte.proveedores || []).filter((p) => p.nombre !== nombreProveedor) };
    setCortesCxp((cs) => cs.map((c) => (c.id === corteId ? actualizado : c)));
    await fsSave("contabilidad_cxp_cortes", corteId, actualizado);
  }
  async function addManualCxp(item) {
    setManualCxp((ms) => [...ms, item]);
    await fsSave("contabilidad_cxp_manual", item.id, item);
  }
  async function deleteManualCxp(id) {
    setManualCxp((ms) => ms.filter((m) => m.id !== id));
    await fsDelete("contabilidad_cxp_manual", id);
  }
  // Guarda/renombra el nombre legible de un codigo de concepto crudo de
  // Busint (ej. "SCONF" -> "SERVICIO DE CONFECCION"). El id del documento es
  // el codigo mismo, asi que volver a guardar el mismo codigo simplemente
  // actualiza el nombre.
  async function guardarNombreConceptoCxp(codigo, nombre) {
    if (!codigo) return;
    setNombresConceptoCxp((m) => ({ ...m, [codigo]: nombre }));
    await fsSave("contabilidad_cxp_nombres_concepto", codigo, { nombre, actualizadoEn: new Date().toISOString() });
  }
  // Guarda/renombra el nombre real de un codigo de proveedor que Busint no
  // tiene en su catalogo (ej. "16" -> "INDUSTRIAS YANKO MODULO CENTRO").
  async function guardarNombreProveedorCxp(codigo, nombre) {
    if (!codigo) return;
    setNombresProveedorCxp((m) => ({ ...m, [codigo]: nombre }));
    await fsSave("contabilidad_cxp_nombres_proveedor", codigo, { nombre, actualizadoEn: new Date().toISOString() });
  }
  // Reemplaza la categoría de un proveedor (borra la anterior si había y
  // guarda la nueva) -- mismo patrón que guardarCalendarioProveedor, para
  // no depender del nombre del proveedor como id de documento.
  async function guardarCategoriaProveedorCxp(proveedor, categoria) {
    const existentes = categoriasCxp.filter((c) => c.proveedor === proveedor);
    setCategoriasCxp((cs) => {
      const sinViejo = cs.filter((c) => c.proveedor !== proveedor);
      return categoria ? [...sinViejo, { id: uid(), proveedor, categoria, actualizadoEn: new Date().toISOString() }] : sinViejo;
    });
    await Promise.all(existentes.map((e) => fsDelete("contabilidad_cxp_categorias", e.id)));
    if (categoria) {
      const nuevo = { id: uid(), proveedor, categoria, actualizadoEn: new Date().toISOString() };
      await fsSave("contabilidad_cxp_categorias", nuevo.id, nuevo);
    }
  }
  // Agrega una categoría nueva a la lista administrable de Cuentas por
  // Pagar (ver Administración).
  async function agregarCategoriaCxpLista(label) {
    const limpio = (label || "").trim();
    if (!limpio) return;
    const nueva = { id: uid(), label: limpio, creadoEn: new Date().toISOString() };
    setCategoriasCxpLista((cs) => [...cs, nueva]);
    await fsSave("contabilidad_cxp_categorias_lista", nueva.id, nueva);
  }
  // Borra una categoría de la lista -- los proveedores que la tenían
  // asignada no se tocan, simplemente dejan de encontrarla (ver
  // categoriaDeProveedor en CuentasPorPagarView) y vuelven a aparecer en
  // "Sin categoría".
  async function eliminarCategoriaCxpLista(id) {
    setCategoriasCxpLista((cs) => cs.filter((c) => c.id !== id));
    await fsDelete("contabilidad_cxp_categorias_lista", id);
  }
  // Asigna (o quita, si categoria es null) la categoría automática de un
  // Concepto de Obligación. El id del documento es el concepto mismo (ej.
  // "SCONF"), así que volver a guardar el mismo concepto simplemente
  // actualiza la categoría -- no hay que borrar y recrear como con
  // categoriasCxp (ahí el nombre del proveedor no era seguro como id).
  async function guardarCategoriaConcepto(concepto, categoria) {
    if (!concepto) return;
    setCategoriasPorConcepto((cs) => {
      const sinViejo = cs.filter((c) => c.concepto !== concepto);
      return categoria ? [...sinViejo, { concepto, categoria, actualizadoEn: new Date().toISOString() }] : sinViejo;
    });
    if (categoria) {
      await fsSave("contabilidad_cxp_categorias_concepto", concepto, { categoria, actualizadoEn: new Date().toISOString() });
    } else {
      await fsDelete("contabilidad_cxp_categorias_concepto", concepto);
    }
  }
  // Conceptos de Obligación vistos en el corte de Cuentas por Pagar más
  // reciente (con cuántos proveedores lo tienen como concepto principal),
  // para poder asignarles categoría desde Administración sin depender de
  // volver a traer el corte desde Busint.
  const cortesCxpOrdenados = [...cortesCxp].filter((c) => c.empresa !== "indutex").sort((a, b) => claveOrdenCorte(b).localeCompare(claveOrdenCorte(a)));
  const conteoConceptosCxp = {};
  (cortesCxpOrdenados[0]?.proveedores || []).forEach((p) => {
    if (p.conceptoPrincipal) conteoConceptosCxp[p.conceptoPrincipal] = (conteoConceptosCxp[p.conceptoPrincipal] || 0) + 1;
  });
  const conceptosCxpVistos = Object.entries(conteoConceptosCxp)
    .map(([codigo, count]) => ({ codigo, count }))
    .sort((a, b) => b.count - a.count);
  // Lista única de rubros históricos (código + nombre), para el selector de
  // distribución de ingresos y para calcular el avance por rubro en Proyección.
  const rubros = (() => {
    const map = {};
    compras.forEach((c) => {
      const key = `${c.codConcep}__${c.concepto}`;
      if (!map[key]) map[key] = { codConcep: c.codConcep, concepto: c.concepto };
    });
    return Object.values(map).sort((a, b) => a.concepto.localeCompare(b.concepto));
  })();
  const isAdmin = currentUser?.isAdmin;
  const NAV = soloOrdenesCompra && !isAdmin ? [{ id: "ordenes_compra", icon: "🛒", label: "Órdenes de compra" }] : [
    { id: "home", icon: "◉", label: "Inicio" },
    { id: "flujo_caja", icon: "💰", label: "Flujo de Caja" },
    { id: "comparativo", icon: "📊", label: "Comparativo por Concepto" },
    { id: "facturacion_clientes", icon: "🧾", label: "Facturación Clientes" },
    { id: "cartera_clientes", icon: "🏷️", label: "Cartera Clientes" },
    { id: "dado_por_cumplido", icon: "✅", label: "Dado por Cumplido" },
    { id: "devoluciones_facturar", icon: "🔁", label: "Devoluciones por facturar" },
    { id: "cxp", icon: "🧾", label: "Cuentas por Pagar" },
    ...(isAdmin || puedeVerCostosMuestras ? [{ id: "costos_muestras", icon: "💲", label: "Costos de muestras" }] : []),
    ...(isAdmin || puedeVerOrdenesCompra ? [{ id: "ordenes_compra", icon: "🛒", label: "Órdenes de compra" }] : []),
    { id: "administracion", icon: "🗂️", label: "Administración" },
  ];
  if (loading)
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: C.canvas,
        }}
      >
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>💰</div>
          <div style={{ color: C.slate }}>Cargando Contabilidad...</div>
        </div>
      </div>
    );
  return (
    <div
      style={{
        minHeight: "100vh",
        background: C.canvas,
        fontFamily: "'Inter',-apple-system,sans-serif",
        display: "flex",
      }}
    >
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');*{box-sizing:border-box;}`}</style>
      {/* Sidebar */}
      <div
        style={{
          width: 220,
          background: C.ink,
          padding: "24px 14px",
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
        }}
      >
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: C.white }}>
            💰 Contabilidad
          </div>
          <div
            style={{
              fontSize: 10,
              color: C.seam,
              marginTop: 2,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
            }}
          >
            Industrias Yanko
          </div>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 12px",
            background: "#2A2A45",
            borderRadius: 10,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              background: `linear-gradient(135deg,${C.seam},#9E8870)`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 12,
              fontWeight: 800,
              color: C.ink,
              flexShrink: 0,
            }}
          >
            {(currentUser?.name || "U")
              .split(" ")
              .map((w) => w[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: C.white,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {currentUser?.name}
            </div>
            <div style={{ fontSize: 10, color: C.seam }}>
              {currentUser?.role}
            </div>
          </div>
        </div>
        <nav
          style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}
        >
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
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                width: "100%",
                padding: "9px 12px",
                border: "none",
                borderRadius: 8,
                cursor: "pointer",
                background: "transparent",
                color: "rgba(200,184,162,0.5)",
                fontWeight: 500,
                fontSize: 12,
                textAlign: "left",
                marginTop: 8,
              }}
            >
              ← Volver al Inicio
            </button>
          )}
          {onLogout && (
            <button
              onClick={onLogout}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                width: "100%",
                padding: "9px 12px",
                border: "none",
                borderRadius: 8,
                cursor: "pointer",
                background: "transparent",
                color: "rgba(232,93,74,0.85)",
                fontWeight: 700,
                fontSize: 12,
                textAlign: "left",
                marginTop: onVolver ? 2 : 8,
              }}
            >
              ⏏ Cerrar sesión
            </button>
          )}
        </nav>
      </div>
      {/* Main */}
      <div style={{ flex: 1, padding: "28px 32px", overflow: "auto" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          {subView === "home" && (
            <HomeContabilidad onGoModulo={(id) => setSubView(id)} />
          )}
          {subView === "flujo_caja" && (
            <FlujoCajaView
              movimientos={movimientos}
              onAdd={addMovimiento}
              onDelete={deleteMovimiento}
              onDeleteFecha={deleteMovimientosDeFecha}
              isAdmin={isAdmin}
              clientesDiseno={clientesDiseno}
              rubros={rubros}
              onUpdateDistribucion={updateDistribucion}
            />
          )}
          {subView === "comparativo" && (
            <ComparativoConceptosView
              compras={compras}
              onImportar={onImportarCompras}
              onDeleteMes={deleteComprasDeMes}
              onUpdateCompra={updateCompra}
              isAdmin={isAdmin}
            />
          )}
          {subView === "facturacion_clientes" && <FacturacionClientesView />}
          {subView === "cartera_clientes" && <CarteraClientesView currentUser={currentUser} pedidos={pedidos} />}
          {subView === "costos_muestras" && (isAdmin || puedeVerCostosMuestras) && <Suspense fallback={<div style={{ padding: 20, color: C.slate }}>Cargando…</div>}><CostosMuestrasContabilidad db={db} currentUser={currentUser} /></Suspense>}
          {subView === "devoluciones_facturar" && <DevolucionesFacturacionView db={db} currentUser={currentUser} />}
          {subView === "dado_por_cumplido" && <DadoPorCumplidoView currentUser={currentUser} puedeAdministrarBases={puedeAdministrarBasesDadoPorCumplido} puedeSincronizar={puedeSincronizarDadoPorCumplido} puedeEditarAprobados={puedeEditarAprobadosDadoPorCumplido} />}
          {subView === "ordenes_compra" && (isAdmin || puedeVerOrdenesCompra) && <OrdenesCompraView db={db} functionsClient={functionsClient} currentUser={currentUser} C={C} Btn={Btn} />}
          {subView === "cxp" && (
            <CuentasPorPagarView
              cortes={cortesCxp}
              manuales={manualCxp}
              calendario={calendarioCxp}
              nombresConcepto={nombresConceptoCxp}
              nombresProveedor={nombresProveedorCxp}
              categoriasCxp={categoriasCxp}
              categoriasLista={categoriasCxpLista}
              categoriasPorConcepto={categoriasPorConcepto}
              onImportarCorte={addCorteCxp}
              onDeleteCorte={deleteCorteCxp}
              onAddManual={addManualCxp}
              onDeleteManual={deleteManualCxp}
              onDeleteProveedorCorte={eliminarProveedorDeCorte}
              onGuardarNombreConcepto={guardarNombreConceptoCxp}
              onGuardarNombreProveedor={guardarNombreProveedorCxp}
              onGuardarCategoria={guardarCategoriaProveedorCxp}
              isAdmin={isAdmin}
              puedeTraerBusint={isAdmin || !!puedeTraerCxpBusint}
            />
          )}
          {subView === "administracion" && (
            <AdministracionView
              currentUser={currentUser}
              categoriasCxpLista={categoriasCxpLista}
              categoriasCxp={categoriasCxp}
              categoriasPorConcepto={categoriasPorConcepto}
              conceptosCxpVistos={conceptosCxpVistos}
              nombresConcepto={nombresConceptoCxp}
              onAgregarCategoriaLista={agregarCategoriaCxpLista}
              onEliminarCategoriaLista={eliminarCategoriaCxpLista}
              onGuardarCategoriaConcepto={guardarCategoriaConcepto}
            />
          )}
        </div>
      </div>
    </div>
  );
}

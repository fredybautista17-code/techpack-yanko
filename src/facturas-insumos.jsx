// ─── FACTURAS DE INSUMOS · ZONA CALOR (Sublimación / DTF) ─────────────────────────────────────────────────────────
// (2026-11-29, a pedido de Fredy) Se sube el PDF de la factura del proveedor; ATLAS lee sus líneas (función leerFacturaInsumosPdf),
// las clasifica (papel, tintas, papel protector, PET film → Sublimación o DTF) y calcula el costo SIN IVA y neto de descuento, por metro o
// por litro. Fredy revisa y confirma antes de guardar. Funciones de cálculo en insumos-factura.js (puras, con pruebas).
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { getApps } from "firebase/app";
import { getFunctions, httpsCallable } from "firebase/functions";
import { TIPOS_INSUMO, prepararLineas, cuadre, resumenPorTipo } from "./insumos-factura";

const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE",
  blue: "#3D6B9E", blueBg: "#EBF1F7", amber: "#C47C1A", amberBg: "#FDF5E6", violet: "#7A55B3", violetBg: "#F0EAF8",
};
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("es-CO");
const fmt1 = (n) => (Number(n) || 0).toLocaleString("es-CO", { maximumFractionDigits: 1 });
const pill = (bg, color) => ({ display: "inline-block", padding: "2px 9px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: bg, color });
const btn = (variante, deshabilitado) => ({
  padding: "9px 16px", borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: deshabilitado ? "not-allowed" : "pointer", opacity: deshabilitado ? 0.6 : 1,
  border: variante === "primary" ? "none" : `1px solid ${C.border}`, background: variante === "primary" ? C.ink : C.white, color: variante === "primary" ? "#fff" : C.ink,
});
const COLOR_PROCESO = { SUBLIMACION: [C.violetBg, C.violet], DTF: [C.blueBg, C.blue], "SIN PROCESO": [C.amberBg, C.amber] };
const NOMBRE_PROCESO = { SUBLIMACION: "Sublimación", DTF: "DTF", "SIN PROCESO": "Sin clasificar" };

function archivoABase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(new Error("No se pudo abrir el archivo."));
    r.readAsDataURL(file);
  });
}

export default function FacturasInsumos({ onGuardadas }) {
  const fx = useMemo(() => getFunctions(getApps()[0]), []);
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [factura, setFactura] = useState(null); // lo que leyó la IA (sin tocar)
  const [ajustes, setAjustes] = useState({}); // índice de línea -> { tipo, porUnidad }
  const [baseBusint, setBaseBusint] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [yaExiste, setYaExiste] = useState(false);
  const [guardadas, setGuardadas] = useState(null);
  // (2026-11-30) Comparación de una factura contra TNS y Busint: origen = "actual" (la que se está revisando) o el id de una guardada.
  const [comparacion, setComparacion] = useState(null); // { origen, cargando, datos, error }

  const onGuardadasRef = useRef(onGuardadas); // (2026-11-30) avisa a Zona Calor cuando cambia la lista, para que el costo real use la factura nueva
  onGuardadasRef.current = onGuardadas;
  const cargarGuardadas = useCallback(async () => {
    try {
      const r = await httpsCallable(fx, "listarFacturasInsumos")({});
      setGuardadas(r.data?.facturas || []);
      if (onGuardadasRef.current) onGuardadasRef.current(r.data?.facturas || [], r.data?.inicios || []);
    } catch (e) {
      setGuardadas([]);
      setError(e?.message || "No se pudieron traer las facturas guardadas.");
    }
  }, [fx]);
  useEffect(() => { cargarGuardadas(); }, [cargarGuardadas]);

  const lineas = useMemo(() => {
    if (!factura) return [];
    return prepararLineas(factura.lineas.map((l, i) => {
      const a = ajustes[i] || {};
      return { ...l, tipo: a.tipo, medida: a.porUnidad ? { unidad: a.tipo === "tinta" ? "L" : "m", porUnidad: a.porUnidad } : undefined };
    }));
  }, [factura, ajustes]);
  const subtotal = factura?.totales?.subtotal || 0;
  const cuadreFactura = useMemo(() => cuadre(lineas, subtotal), [lineas, subtotal]);
  const baseNum = Number(String(baseBusint).replace(/[^0-9.]/g, "")) || 0;
  const cuadreBusint = useMemo(() => (baseNum ? cuadre(lineas, baseNum) : null), [lineas, baseNum]);
  const resumen = useMemo(() => resumenPorTipo(lineas), [lineas]);

  async function subir(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(""); setAviso(""); setFactura(null); setAjustes({}); setYaExiste(false); setBaseBusint("");
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") { setError("Sube el PDF de la factura."); return; }
    if (file.size > 6 * 1024 * 1024) { setError("El PDF pesa más de 6 MB. Súbelo comprimido."); return; }
    setLeyendo(true);
    try {
      const pdfBase64 = await archivoABase64(file);
      const r = await httpsCallable(fx, "leerFacturaInsumosPdf")({ pdfBase64 });
      setFactura(r.data.factura);
    } catch (err) {
      setError(err?.message || "No se pudo leer la factura.");
    } finally {
      setLeyendo(false);
    }
  }

  async function guardar(reemplazar) {
    setGuardando(true); setError(""); setAviso("");
    try {
      const r = await httpsCallable(fx, "guardarFacturaInsumos")({
        factura: { ...factura, lineas },
        sumaLineas: cuadreFactura.sumaLineas,
        cuadra: cuadreFactura.cuadra,
        baseBusint: baseNum,
        reemplazar: !!reemplazar,
      });
      if (r.data?.guardada) {
        setAviso(`Factura ${factura.numeroFactura} guardada.`);
        setFactura(null); setAjustes({}); setYaExiste(false);
        cargarGuardadas();
      } else if (r.data?.existe) {
        setYaExiste(true);
        setAviso(r.data.mensaje || "Esa factura ya estaba guardada.");
      }
    } catch (err) {
      setError(err?.message || "No se pudo guardar la factura.");
    } finally {
      setGuardando(false);
    }
  }

  async function comparar(origen, facturaObj) {
    setComparacion({ origen, cargando: true, datos: null, error: "" });
    try {
      const r = await httpsCallable(fx, "compararFacturaInsumos")({
        factura: {
          proveedor: facturaObj.proveedor, nit: facturaObj.nit, numeroFactura: facturaObj.numeroFactura, fecha: facturaObj.fecha, totales: facturaObj.totales,
          lineas: (facturaObj.lineas || []).map((l) => ({ referencia: l.referencia, tipo: l.tipo, cantidad: l.cantidad, medida: l.medida || null })),
        },
      });
      setComparacion({ origen, cargando: false, datos: r.data, error: "" });
    } catch (err) {
      setComparacion({ origen, cargando: false, datos: null, error: err?.message || "No se pudo comparar la factura." });
    }
  }
  const panelComparacion = (origen) => (comparacion && comparacion.origen === origen ? <PanelComparacion c={comparacion} /> : null);

  const puedeGuardar = factura && lineas.length > 0 && factura.numeroFactura && factura.fecha && !guardando;
  const sinClasificar = lineas.filter((l) => l.tipo === "otro").length;

  return (
    <div>
      <div style={{ fontWeight: 700, fontSize: 15, color: C.ink, marginBottom: 6 }}>Facturas de insumos · Zona Calor (Sublimación / DTF)</div>
      <div style={{ fontSize: 13, color: C.slate, marginBottom: 14 }}>
        Sube el PDF de la factura del proveedor. ATLAS lee cada línea, la clasifica en papel, tintas, papel protector o PET film, y calcula el costo <b>sin IVA y neto de descuento</b> por metro o por litro. Tú revisas y confirmas antes de guardar.
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        <label style={{ ...btn("primary", leyendo), display: "inline-block" }}>
          {leyendo ? "Leyendo la factura… (puede tardar un minuto)" : "📄 Subir factura (PDF)"}
          <input type="file" accept="application/pdf,.pdf" onChange={subir} disabled={leyendo} style={{ display: "none" }} />
        </label>
        <span style={{ fontSize: 12, color: C.slate }}>Usa el PDF original del proveedor, no una foto.</span>
      </div>

      {error && <div style={{ padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{error}</div>}
      {aviso && <div style={{ padding: "8px 12px", background: C.greenBg, color: C.green, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{aviso}</div>}

      {factura && (
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, marginBottom: 18 }}>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap", fontSize: 13, color: C.slate, marginBottom: 12 }}>
            <span>Proveedor <b style={{ color: C.ink }}>{factura.proveedor || "—"}</b>{factura.nit ? ` · NIT ${factura.nit}` : ""}</span>
            <span>Factura <b style={{ color: C.ink }}>{factura.numeroFactura || "—"}</b></span>
            <span>Fecha <b style={{ color: C.ink }}>{factura.fecha || "—"}</b></span>
            <span>Subtotal (sin IVA) <b style={{ color: C.ink }}>${fmt(subtotal)}</b></span>
            <span>IVA <b style={{ color: C.ink }}>${fmt(factura.totales?.iva)}</b></span>
            <span>Total <b style={{ color: C.ink }}>${fmt(factura.totales?.total)}</b></span>
          </div>

          <div style={{ overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: 10 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 980 }}>
              <thead>
                <tr style={{ background: C.ink, color: "#E8E2DA" }}>
                  {["Referencia · descripción", "Cant.", "V. unitario", "Dto %", "Neto sin IVA", "Insumo", "Proceso", "Por unidad", "Total m / L", "Costo por m / L"].map((h, i) => (
                    <th key={h} style={{ padding: "9px 10px", textAlign: i === 0 || i === 5 || i === 6 ? "left" : "right", whiteSpace: "nowrap", fontSize: 11.5 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lineas.map((l, i) => {
                  const [bg, col] = COLOR_PROCESO[l.proceso || "SIN PROCESO"];
                  const u = l.medida?.unidad || (l.tipo === "tinta" ? "L" : "m");
                  return (
                    <tr key={i} style={{ borderTop: `1px solid ${C.border}` }}>
                      <td style={{ padding: "8px 10px", maxWidth: 300 }}><b>{l.referencia}</b><div style={{ color: C.slate, fontSize: 11.5 }}>{l.descripcion}</div></td>
                      <td style={{ padding: "8px 10px", textAlign: "right" }}>{fmt1(l.cantidad)}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right" }}>${fmt(l.valorUnitario)}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}>{l.descuentoPct ? `${l.descuentoPct.toLocaleString("es-CO", { maximumFractionDigits: 2 })} %` : "—"}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700 }}>${fmt(l.neto)}</td>
                      <td style={{ padding: "8px 10px" }}>
                        <select value={l.tipo} onChange={(e) => setAjustes((a) => ({ ...a, [i]: { ...(a[i] || {}), tipo: e.target.value, porUnidad: undefined } }))} style={{ padding: "5px 8px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 12.5, background: l.tipo === "otro" ? C.amberBg : C.white }}>
                          {Object.entries(TIPOS_INSUMO).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}
                        </select>
                      </td>
                      <td style={{ padding: "8px 10px" }}><span style={pill(bg, col)}>{NOMBRE_PROCESO[l.proceso || "SIN PROCESO"]}</span></td>
                      <td style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <input type="number" min="0" step="any" value={l.medida?.porUnidad ?? ""} placeholder="—" onChange={(e) => setAjustes((a) => ({ ...a, [i]: { ...(a[i] || {}), tipo: l.tipo, porUnidad: Number(e.target.value) || undefined } }))} style={{ width: 70, padding: "5px 6px", borderRadius: 8, border: `1px solid ${C.border}`, textAlign: "right", fontSize: 12.5 }} /> {u}
                      </td>
                      <td style={{ padding: "8px 10px", textAlign: "right" }}>{l.totalMedida ? `${fmt1(l.totalMedida)} ${u}` : "—"}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700 }}>{l.costoPorMedida ? `$${fmt1(l.costoPorMedida)}` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", margin: "12px 0" }}>
            <span style={cuadreFactura.cuadra ? pill(C.greenBg, C.green) : pill(C.redBg, C.red)}>
              {cuadreFactura.cuadra ? "✔ Las líneas cuadran con el subtotal de la factura" : `✖ Las líneas no cuadran con el subtotal (${cuadreFactura.diferencia >= 0 ? "+" : "−"}$${fmt(Math.abs(cuadreFactura.diferencia))})`}
            </span>
            <span style={{ fontSize: 12, color: C.slate }}>Suma de líneas ${fmt(cuadreFactura.sumaLineas)} · subtotal de la factura ${fmt(subtotal)}</span>
            {sinClasificar > 0 && <span style={pill(C.amberBg, C.amber)}>{sinClasificar} línea(s) sin clasificar</span>}
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14, fontSize: 12.5, color: C.slate }}>
            <label>Base de IVA en Busint (entrada proveedor especial), opcional:&nbsp;
              <input value={baseBusint} onChange={(e) => setBaseBusint(e.target.value)} placeholder="Ej: 8829729" style={{ width: 130, padding: "5px 8px", borderRadius: 8, border: `1px solid ${C.border}`, textAlign: "right" }} />
            </label>
            {cuadreBusint && <span style={cuadreBusint.cuadra ? pill(C.greenBg, C.green) : pill(C.redBg, C.red)}>{cuadreBusint.cuadra ? "✔ Cuadra con Busint" : `✖ Difiere de Busint en $${fmt(Math.abs(cuadreBusint.diferencia))}`}</span>}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10, marginBottom: 14 }}>
            {Object.entries(resumen.porProceso).map(([p, v]) => {
              const [bg, col] = COLOR_PROCESO[p] || COLOR_PROCESO["SIN PROCESO"];
              return (
                <div key={p} style={{ background: bg, borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: col, textTransform: "uppercase", letterSpacing: 0.3 }}>{NOMBRE_PROCESO[p] || p}</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: C.ink }}>${fmt(v)}</div>
                  <div style={{ fontSize: 11.5, color: C.slate }}>sin IVA, neto de descuento</div>
                </div>
              );
            })}
            {Object.values(resumen.porTipo).filter((t) => t.costoPorMedida).map((t) => (
              <div key={t.tipo} style={{ background: C.canvas, borderRadius: 10, padding: "10px 12px" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3 }}>{t.nombre}</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: C.ink }}>${fmt1(t.costoPorMedida)} <span style={{ fontSize: 12, fontWeight: 600, color: C.slate }}>por {t.unidadMedida}</span></div>
                <div style={{ fontSize: 11.5, color: C.slate }}>{fmt1(t.totalMedida)} {t.unidadMedida} comprados</div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {!yaExiste && <button style={btn("primary", !puedeGuardar)} disabled={!puedeGuardar} onClick={() => guardar(false)}>{guardando ? "Guardando…" : "✔ Confirmar y guardar"}</button>}
            {yaExiste && <button style={btn("primary", guardando)} disabled={guardando} onClick={() => guardar(true)}>Reemplazar la guardada</button>}
            <button style={btn("secondary", comparacion?.cargando)} disabled={!!comparacion?.cargando} onClick={() => comparar("actual", { ...factura, lineas })}>{comparacion?.cargando && comparacion.origen === "actual" ? "Comparando…" : "🔍 Comparar con TNS y Busint"}</button>
            <button style={btn("secondary", false)} onClick={() => { setFactura(null); setAjustes({}); setYaExiste(false); setAviso(""); }}>Descartar</button>
          </div>
          {panelComparacion("actual")}
        </div>
      )}

      <div style={{ fontWeight: 700, fontSize: 13, color: C.ink, margin: "6px 0 8px" }}>Facturas guardadas</div>
      {guardadas === null ? <div style={{ fontSize: 12.5, color: C.slate }}>Cargando…</div> : guardadas.length === 0 ? (
        <div style={{ fontSize: 12.5, color: C.slate }}>Todavía no hay facturas guardadas.</div>
      ) : (
        <div style={{ overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: 10, background: C.white }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 700 }}>
            <thead><tr style={{ background: C.canvas, color: C.slate }}>
              {["Fecha", "Proveedor", "Factura", "Sublimación", "DTF", "Subtotal", "Cuadre", "Guardó", ""].map((h, i) => <th key={h} style={{ padding: "8px 10px", textAlign: i >= 3 && i <= 5 ? "right" : "left", fontSize: 11.5 }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {guardadas.map((f) => {
                const r = resumenPorTipo(prepararLineas(f.lineas || [])).porProceso; // (2026-11-30) lo guardado no trae el proceso: se calcula igual que al revisar
                return (
                  <tr key={f.id} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "8px 10px" }}>{f.fecha}</td>
                    <td style={{ padding: "8px 10px" }}>{f.proveedor}</td>
                    <td style={{ padding: "8px 10px", fontWeight: 700 }}>{f.numeroFactura}</td>
                    <td style={{ padding: "8px 10px", textAlign: "right" }}>${fmt(r.SUBLIMACION)}</td>
                    <td style={{ padding: "8px 10px", textAlign: "right" }}>${fmt(r.DTF)}</td>
                    <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700 }}>${fmt(f.totales?.subtotal)}</td>
                    <td style={{ padding: "8px 10px" }}><span style={f.cuadra ? pill(C.greenBg, C.green) : pill(C.redBg, C.red)}>{f.cuadra ? "Cuadra" : "No cuadra"}</span></td>
                    <td style={{ padding: "8px 10px", color: C.slate }}>{f.guardadoPor}</td>
                    <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}><button style={{ ...btn("secondary", !!comparacion?.cargando), padding: "5px 10px", fontSize: 12 }} disabled={!!comparacion?.cargando} onClick={() => comparar(f.id, f)}>{comparacion?.cargando && comparacion.origen === f.id ? "Comparando…" : "🔍 Comparar"}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {comparacion && comparacion.origen !== "actual" && <PanelComparacion c={comparacion} />}
    </div>
  );
}

// Semáforo de la comparación: cada cruce (TNS, metros en Busint, valor en Busint) con su estado y las cifras que lo explican.
const ESTADO_COMP = {
  ok: ["✔ Cuadra", C.greenBg, C.green],
  diferencia: ["✖ No cuadra", C.redBg, C.red],
  parcial: ["⚠ Cuadra lo que se encontró", C.amberBg, C.amber],
  noEncontrada: ["⚠ No encontrada", C.amberBg, C.amber],
  sinDatos: ["— Sin datos", C.canvas, C.slate],
  error: ["✖ Error al consultar", C.redBg, C.red],
};
function Fila({ it, dec }) {
  const f = (n) => (dec ? fmt1(n) : fmt(n));
  return (
    <tr style={{ borderTop: `1px solid ${C.border}` }}>
      <td style={{ padding: "6px 10px" }}>{it.campo}{it.nota ? <div style={{ fontSize: 11, color: C.slate }}>{it.nota}</div> : null}</td>
      <td style={{ padding: "6px 10px", textAlign: "right" }}>{f(it.pdf)}</td>
      <td style={{ padding: "6px 10px", textAlign: "right" }}>{f(it.otro)}</td>
      <td style={{ padding: "6px 10px", textAlign: "right", color: it.ok ? C.green : C.red, fontWeight: 700 }}>{it.ok ? "✔" : `${it.diferencia > 0 ? "+" : "−"}${f(Math.abs(it.diferencia))}`}</td>
    </tr>
  );
}
function Bloque({ titulo, parte, children }) {
  const [txt, bg, col] = ESTADO_COMP[parte?.estado] || ESTADO_COMP.sinDatos;
  return (
    <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", marginBottom: 8 }}>
        <b style={{ fontSize: 13, color: C.ink }}>{titulo}</b>
        <span style={pill(bg, col)}>{txt}</span>
      </div>
      {parte?.mensaje && <div style={{ fontSize: 12.5, color: C.slate }}>{parte.mensaje}</div>}
      {children}
    </div>
  );
}
const TablaItems = ({ items, dec, cabecera }) => (!items || !items.length ? null : (
  <div style={{ overflowX: "auto" }}>
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
      <thead><tr style={{ color: C.slate, fontSize: 11.5 }}>
        <th style={{ textAlign: "left", padding: "4px 10px" }}>Concepto</th><th style={{ textAlign: "right", padding: "4px 10px" }}>PDF</th><th style={{ textAlign: "right", padding: "4px 10px" }}>{cabecera}</th><th style={{ textAlign: "right", padding: "4px 10px" }}>Diferencia</th>
      </tr></thead>
      <tbody>{items.map((it) => <Fila key={it.campo} it={it} dec={dec} />)}</tbody>
    </table>
  </div>
));
function PanelComparacion({ c }) {
  if (c.cargando) return <div style={{ marginTop: 12, fontSize: 13, color: C.slate }}>Comparando con TNS y Busint… (puede tardar hasta un minuto)</div>;
  if (c.error) return <div style={{ marginTop: 12, padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600 }}>{c.error}</div>;
  const d = c.datos;
  if (!d) return null;
  const [txt, bg, col] = ESTADO_COMP[d.general] || ESTADO_COMP.sinDatos;
  const v = d.busintValor || {};
  return (
    <div style={{ marginTop: 14, background: C.canvas, borderRadius: 12, padding: 14 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <b style={{ fontSize: 14, color: C.ink }}>Comparación de la factura {d.factura?.numeroFactura}</b>
        <span style={pill(bg, col)}>{txt}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 10 }}>
        <Bloque titulo="TNS · valor de la factura" parte={d.tns}>
          <TablaItems items={d.tns?.items} cabecera="TNS" />
          {d.tns?.centroCostos ? <div style={{ fontSize: 12, color: C.slate, marginTop: 6 }}>Centro de costos en TNS: <b>{d.tns.centroCostos}</b></div> : null}
          {d.tns?.soloUnaLineaGenerica ? <div style={{ fontSize: 12, color: C.slate, marginTop: 4 }}>TNS la tiene en una sola línea («{(d.tns.articulosEnTns || [])[0]}»), sin el detalle de ítems.</div> : null}
        </Bloque>
        <Bloque titulo="Busint · metros recibidos" parte={d.busintMetros}>
          <TablaItems items={d.busintMetros?.items} dec cabecera="Busint" />
          {d.busintMetros?.entradas?.length ? <div style={{ fontSize: 12, color: C.slate, marginTop: 6 }}>Entrada(s) de proveedor: {d.busintMetros.entradas.join(", ")}</div> : null}
          {d.busintMetros?.nota ? <div style={{ fontSize: 12, color: C.slate, marginTop: 4 }}>{d.busintMetros.nota}</div> : null}
        </Bloque>
        <Bloque titulo="Busint · valor cargado" parte={v}>
          {v.cxp && <div style={{ fontSize: 12.5, color: C.ink }}>Cuentas por pagar, concepto <b>{v.cxp.concepto || "—"}</b>: ${fmt(v.cxp.valor)} {v.cxp.ok ? <span style={{ color: C.green, fontWeight: 700 }}>✔ ({v.cxp.cuadraCon})</span> : <span style={{ color: C.red, fontWeight: 700 }}>✖ no iguala ningún valor de la factura</span>}</div>}
          {v.entradaEspecial && <div style={{ fontSize: 12.5, color: C.ink, marginTop: 4 }}>Entrada de proveedor especial: {v.entradaEspecial.ok ? <span>${fmt(v.entradaEspecial.valor)} <span style={{ color: C.green, fontWeight: 700 }}>✔ ({v.entradaEspecial.cuadraCon})</span></span> : <span style={{ color: C.red, fontWeight: 700 }}>✖ {v.entradaEspecial.mensaje}</span>}</div>}
        </Bloque>
      </div>
      {(d.advertencias || []).length > 0 && <div style={{ marginTop: 10, fontSize: 12, color: C.amber }}>⚠ {(d.advertencias || []).join(" · ")}</div>}
    </div>
  );
}

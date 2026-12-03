import { useState, useMemo } from "react";
import { collection, getDocs, doc, setDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { analizarPreciosCorte, planActualizarPreciosCorte, refsDeBusqueda, claveBusquedaRef } from "./corte-precios-revision-calculo";

// (2026-12-03, a pedido de Fredy) Botón + ventana «Revisar precios de corte»:
// muestra, por referencia, con qué precio quedaron guardados los cortes frente
// al precio de hoy (Busint en vivo > archivo de Precios Corte) y deja
// actualizar SOLO las referencias marcadas (no toca el resto de pedidos).
const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", blue: "#3D6B9E", blueBg: "#EBF1F7",
  amber: "#C47C1A", amberBg: "#FDF5E6",
};
const fmtNum = (n) => Number(n || 0).toLocaleString("es-CO");
const fmtCOP = (n) => `${n < 0 ? "-" : ""}$${fmtNum(Math.abs(Math.round(n || 0)))}`;

export default function RevisionPreciosCorte({ pedidos, db, functionsClient, puedeEditar = false }) {
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [busint, setBusint] = useState(null); // Map | null
  const [archivo, setArchivo] = useState(null); // Map | null
  const [fechaArchivo, setFechaArchivo] = useState("");
  const [texto, setTexto] = useState("");
  const [soloDiferencias, setSoloDiferencias] = useState(true);
  const [marcadas, setMarcadas] = useState(() => new Set());
  const [guardando, setGuardando] = useState(false);
  const [resultado, setResultado] = useState(null);

  async function abrir() {
    setAbierto(true);
    setResultado(null);
    setAviso("");
    setCargando(true);
    let mb = new Map();
    let ma = new Map();
    const avisos = [];
    try {
      const resp = await httpsCallable(functionsClient, "getPreciosCorteBusint")({});
      (resp.data?.precios || []).forEach((p) => { if (Number(p.precio) > 0) mb.set(String(p.ref).trim(), Number(p.precio)); });
    } catch (err) {
      avisos.push("No se pudo consultar Busint en vivo: se muestra solo el archivo.");
    }
    try {
      const snap = await getDocs(collection(db, "precios_corte_cargas"));
      const cargas = snap.docs.map((d) => d.data()).sort((a, b) => (b.creadoTs || 0) - (a.creadoTs || 0));
      const ult = cargas[0];
      if (ult) {
        (ult.precios || []).forEach((p) => { if (Number(p.precio) > 0) ma.set(String(p.ref).trim(), Number(p.precio)); });
        setFechaArchivo(String(ult.creadoEn || "").slice(0, 10));
      }
    } catch (err) {
      avisos.push("No se pudo leer el archivo de Precios Corte.");
    }
    setBusint(mb);
    setArchivo(ma);
    setAviso(avisos.join(" "));
    setCargando(false);
  }

  const filas = useMemo(() => (busint && archivo ? analizarPreciosCorte({ pedidos, precioBusint: busint, precioArchivo: archivo }) : []), [pedidos, busint, archivo]);
  const claves = useMemo(() => refsDeBusqueda(texto), [texto]);
  const visibles = useMemo(
    () => filas.filter((f) => (claves.length ? claves.some((k) => claveBusquedaRef(f.ref).includes(k)) : true) && (!soloDiferencias || f.estado !== "al_dia" || claves.length > 0)),
    [filas, claves, soloDiferencias]
  );
  const actualizables = visibles.filter((f) => f.estado === "actualizar");
  const marcadasValidas = actualizables.filter((f) => marcadas.has(f.ref));
  const impactoMarcado = marcadasValidas.reduce((s, f) => s + f.impacto, 0);

  function alternar(ref) {
    setMarcadas((m) => {
      const n = new Set(m);
      if (n.has(ref)) n.delete(ref); else n.add(ref);
      return n;
    });
  }
  function marcarTodas() {
    setMarcadas((m) => {
      const n = new Set(m);
      const todas = actualizables.every((f) => n.has(f.ref));
      actualizables.forEach((f) => (todas ? n.delete(f.ref) : n.add(f.ref)));
      return n;
    });
  }
  async function actualizar() {
    if (!puedeEditar || !marcadasValidas.length) return;
    const refs = new Set(marcadasValidas.map((f) => f.ref));
    const nuevos = new Map(marcadasValidas.map((f) => [f.ref, f.precioNuevo]));
    const plan = planActualizarPreciosCorte({ pedidos, refsMarcadas: refs, precioNuevoPorRef: nuevos });
    if (!plan.cortesActualizados) return;
    const lista = marcadasValidas.map((f) => `${f.ref} → ${fmtCOP(f.precioNuevo)}`).join(", ");
    if (!window.confirm(`Se actualizarán ${plan.refsActualizadas} línea(s) de ${plan.cortesActualizados} corte(s) en ${plan.pedidosActualizados} pedido(s): ${lista}.\n\nEl ingreso de corte cambia en ${fmtCOP(plan.deltaIngreso)}. ¿Continuar?`)) return;
    setGuardando(true);
    try {
      for (const c of plan.cambios) {
        await setDoc(doc(db, "pedidos_activos", c.pedidoId), { cortesRealizados: c.cortesRealizados }, { merge: true });
      }
      setResultado(plan);
      setMarcadas(new Set());
    } catch (err) {
      setAviso(`No se pudo guardar: ${err?.message || err}`);
    } finally {
      setGuardando(false);
    }
  }

  const th = { padding: "8px 8px", textAlign: "left", fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.3, whiteSpace: "nowrap", borderBottom: `2px solid ${C.border}` };
  const td = { padding: "9px 8px", fontSize: 13, color: C.ink, borderBottom: `1px solid ${C.border}`, verticalAlign: "top" };

  return (
    <>
      <button
        onClick={abrir}
        title="Compara el precio con que quedaron guardados los cortes contra el precio de hoy en Busint, por referencia"
        style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${C.blue}`, background: C.white, color: C.blue, fontWeight: 700, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}
      >
        🔎 Revisar precios de corte
      </button>
      {abierto && (
        <div role="dialog" aria-modal="true" aria-label="Revisar precios de corte" style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.55)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={() => setAbierto(false)}>
          <div style={{ background: C.white, borderRadius: 14, width: "min(1040px, 100%)", maxHeight: "90vh", display: "flex", flexDirection: "column", boxShadow: "0 12px 40px rgba(0,0,0,0.25)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: "16px 20px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 17, fontWeight: 900, color: C.ink }}>🔎 Revisar precios de corte</div>
                <div style={{ fontSize: 12.5, color: C.slate, marginTop: 4, maxWidth: 760 }}>
                  Cada corte guarda congelado el precio por prenda con que se registró. Aquí se compara contra el precio de hoy (Busint en vivo; si Busint no trae la referencia, el archivo de Precios Corte{fechaArchivo ? ` del ${fechaArchivo}` : ""}). No cambia nada hasta que marques referencias y pulses «Actualizar».
                </div>
              </div>
              <button onClick={() => setAbierto(false)} aria-label="Cerrar" style={{ border: "none", background: "transparent", fontSize: 22, cursor: "pointer", color: C.slate }}>×</button>
            </div>
            <div style={{ padding: "12px 20px", display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", borderBottom: `1px solid ${C.border}` }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: C.slate }}>
                Referencia(s)
                <input
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="Ej: 98-1182, 98-4535"
                  style={{ display: "block", marginTop: 3, padding: "7px 10px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 13, width: 260 }}
                />
              </label>
              <label style={{ fontSize: 12.5, color: C.ink, display: "flex", gap: 6, alignItems: "center" }}>
                <input type="checkbox" checked={soloDiferencias} onChange={(e) => setSoloDiferencias(e.target.checked)} /> Solo las que tienen diferencia
              </label>
              <span style={{ fontSize: 12, color: C.slate }}>{cargando ? "Consultando Busint…" : `${visibles.length} referencia(s)`}</span>
            </div>
            {aviso && <div style={{ margin: "10px 20px 0", padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>{aviso}</div>}
            {resultado && (
              <div style={{ margin: "10px 20px 0", padding: "8px 12px", background: C.greenBg, color: C.green, borderRadius: 8, fontSize: 12.5, fontWeight: 700 }}>
                ✓ Se actualizaron {resultado.refsActualizadas} línea(s) en {resultado.cortesActualizados} corte(s) de {resultado.pedidosActualizados} pedido(s). El ingreso de corte cambió en {fmtCOP(resultado.deltaIngreso)}.
              </div>
            )}
            <div style={{ overflow: "auto", padding: "8px 20px 0", flex: 1 }}>
              {!cargando && !visibles.length ? (
                <div style={{ padding: 24, color: C.slate, fontSize: 13 }}>
                  {claves.length ? "Ninguna referencia cortada coincide con lo que escribiste." : "Todos los cortes están al día con el precio actual."}
                </div>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
                  <thead>
                    <tr>
                      <th style={th}><input type="checkbox" aria-label="Marcar todas" onChange={marcarTodas} checked={actualizables.length > 0 && actualizables.every((f) => marcadas.has(f.ref))} disabled={!actualizables.length || !puedeEditar} /></th>
                      <th style={th}>Referencia</th>
                      <th style={{ ...th, textAlign: "right" }}>Unidades</th>
                      <th style={th}>Precio guardado en los cortes</th>
                      <th style={{ ...th, textAlign: "right" }}>Busint hoy</th>
                      <th style={{ ...th, textAlign: "right" }}>Archivo</th>
                      <th style={{ ...th, textAlign: "right" }}>Cambio en ingreso</th>
                      <th style={th}>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((f) => (
                      <tr key={f.ref}>
                        <td style={td}><input type="checkbox" aria-label={`Marcar ${f.ref}`} checked={marcadas.has(f.ref)} onChange={() => alternar(f.ref)} disabled={f.estado !== "actualizar" || !puedeEditar} /></td>
                        <td style={{ ...td, fontWeight: 800 }}>
                          {f.ref}
                          <div style={{ fontSize: 11, fontWeight: 500, color: C.slate }}>{f.cortes} corte(s) · pedido {f.pedidos.slice(0, 4).join(", ")}{f.pedidos.length > 4 ? "…" : ""}</div>
                        </td>
                        <td style={{ ...td, textAlign: "right" }}>{fmtNum(f.unidades)}</td>
                        <td style={td}>
                          {f.precios.map((x) => (
                            <div key={x.precio} style={{ color: f.precioNuevo && x.precio !== f.precioNuevo ? C.red : C.ink, fontWeight: f.precioNuevo && x.precio !== f.precioNuevo ? 700 : 400 }}>
                              {fmtCOP(x.precio)} × {fmtNum(x.unidades)}
                            </div>
                          ))}
                          <div style={{ fontSize: 11, color: C.slate }}>promedio {fmtCOP(f.promedio)}</div>
                        </td>
                        <td style={{ ...td, textAlign: "right" }}>{f.precioBusint ? fmtCOP(f.precioBusint) : "—"}</td>
                        <td style={{ ...td, textAlign: "right" }}>{f.precioArchivo ? fmtCOP(f.precioArchivo) : "—"}</td>
                        <td style={{ ...td, textAlign: "right", fontWeight: 700, color: f.impacto > 0 ? C.green : f.impacto < 0 ? C.red : C.slate }}>{f.estado === "actualizar" ? fmtCOP(f.impacto) : "—"}</td>
                        <td style={td}>
                          {f.estado === "actualizar" && <span style={{ color: C.amber, fontWeight: 700 }}>Pasaría a {fmtCOP(f.precioNuevo)} ({f.fuenteNuevo})</span>}
                          {f.estado === "al_dia" && <span style={{ color: C.green, fontWeight: 700 }}>Al día</span>}
                          {f.estado === "sin_precio" && <span style={{ color: C.red, fontWeight: 700 }}>Sin precio en Busint ni archivo</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div style={{ padding: "12px 20px", borderTop: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12.5, color: C.slate }}>
                {puedeEditar ? `${marcadasValidas.length} marcada(s) · cambio en ingreso ${fmtCOP(impactoMarcado)}` : "Solo el administrador puede actualizar los precios."}
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => setAbierto(false)} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.white, color: C.ink, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>Cerrar</button>
                {puedeEditar && (
                  <button onClick={actualizar} disabled={!marcadasValidas.length || guardando} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: marcadasValidas.length && !guardando ? C.ink : C.border, color: C.white, fontWeight: 800, fontSize: 13, cursor: marcadasValidas.length && !guardando ? "pointer" : "default" }}>
                    {guardando ? "Guardando…" : "Actualizar marcadas"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

import { useState, useMemo } from "react";
import { collection, getDocs, doc, setDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { analizarPreciosCorte, planActualizarPreciosCorte, refsDeBusqueda, claveBusquedaRef, analizarIngresosDesfasados, planCorregirIngresosCorte, aplicarCambiosAPedidos, fusionarCambios } from "./corte-precios-revision-calculo";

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
  const [marcadasCortes, setMarcadasCortes] = useState(() => new Set());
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
  // Cortes cuyo ingreso guardado no cuadra con unidades × precio (corregir cantidades dejaba el ingreso viejo).
  const desfasados = useMemo(() => analizarIngresosDesfasados({ pedidos }), [pedidos]);
  const desfasadosVisibles = useMemo(
    () => desfasados.filter((d) => (claves.length ? d.refs.some((r) => claves.some((k) => claveBusquedaRef(r).includes(k))) : true)),
    [desfasados, claves]
  );
  const corregibles = desfasadosVisibles.filter((d) => d.estado === "corregible");
  const cortesMarcados = corregibles.filter((d) => marcadasCortes.has(d.clave));
  const impactoCortes = cortesMarcados.reduce((s, d) => s + d.diferencia, 0);
  const totalMarcadas = marcadasValidas.length + cortesMarcados.length;

  function alternar(ref) {
    setMarcadas((m) => {
      const n = new Set(m);
      if (n.has(ref)) n.delete(ref); else n.add(ref);
      return n;
    });
  }
  function alternarCorte(clave) {
    setMarcadasCortes((m) => {
      const n = new Set(m);
      if (n.has(clave)) n.delete(clave); else n.add(clave);
      return n;
    });
  }
  function marcarTodosCortes() {
    setMarcadasCortes((m) => {
      const n = new Set(m);
      const todos = corregibles.every((d) => n.has(d.clave));
      corregibles.forEach((d) => (todos ? n.delete(d.clave) : n.add(d.clave)));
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
    if (!puedeEditar || !totalMarcadas) return;
    // 1) precios por referencia; 2) ingresos desfasados sobre el resultado del paso 1 (no se pisan entre sí).
    const refs = new Set(marcadasValidas.map((f) => f.ref));
    const nuevos = new Map(marcadasValidas.map((f) => [f.ref, f.precioNuevo]));
    const plan1 = planActualizarPreciosCorte({ pedidos, refsMarcadas: refs, precioNuevoPorRef: nuevos });
    const plan2 = planCorregirIngresosCorte({ pedidos: aplicarCambiosAPedidos(pedidos, plan1.cambios), clavesMarcadas: new Set(cortesMarcados.map((d) => d.clave)) });
    const cambios = fusionarCambios(plan1.cambios, plan2.cambios);
    if (!cambios.length) return;
    const plan = {
      cambios,
      pedidosActualizados: cambios.length,
      cortesActualizados: plan1.cortesActualizados + plan2.cortesActualizados,
      refsActualizadas: plan1.refsActualizadas,
      cortesIngresoCorregido: plan2.cortesActualizados,
      deltaIngreso: plan1.deltaIngreso + plan2.deltaIngreso,
    };
    const partes = [];
    if (plan1.cortesActualizados) partes.push(`precio de ${marcadasValidas.map((f) => `${f.ref} → ${fmtCOP(f.precioNuevo)}`).join(", ")} (${plan1.cortesActualizados} corte(s))`);
    if (plan2.cortesActualizados) partes.push(`ingreso de ${plan2.cortesActualizados} corte(s) desfasado(s)`);
    if (!window.confirm(`Se va a corregir: ${partes.join(" y ")}, en ${cambios.length} pedido(s).\n\nEl ingreso de corte cambia en ${fmtCOP(plan.deltaIngreso)}. ¿Continuar?`)) return;
    setGuardando(true);
    try {
      for (const c of cambios) {
        await setDoc(doc(db, "pedidos_activos", c.pedidoId), { cortesRealizados: c.cortesRealizados }, { merge: true });
      }
      setResultado(plan);
      setMarcadas(new Set());
      setMarcadasCortes(new Set());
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
                ✓ Se corrigieron {resultado.cortesActualizados} corte(s) en {resultado.pedidosActualizados} pedido(s). El ingreso de corte cambió en {fmtCOP(resultado.deltaIngreso)}.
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
              {desfasadosVisibles.length > 0 && (
                <div style={{ margin: "18px 0 10px" }}>
                  <div style={{ fontSize: 14, fontWeight: 900, color: C.ink }}>Cortes con ingreso desfasado ({desfasadosVisibles.length})</div>
                  <div style={{ fontSize: 12, color: C.slate, margin: "3px 0 8px", maxWidth: 780 }}>
                    El ingreso guardado de estos cortes no es igual a unidades × precio de sus líneas (pasa cuando se corrigieron cantidades después de registrar el corte). Por eso el Precio/prenda promedio sale distinto al de la ficha.
                  </div>
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
                    <thead>
                      <tr>
                        <th style={th}><input type="checkbox" aria-label="Marcar todos los cortes" onChange={marcarTodosCortes} checked={corregibles.length > 0 && corregibles.every((d) => marcadasCortes.has(d.clave))} disabled={!corregibles.length || !puedeEditar} /></th>
                        <th style={th}>Pedido</th>
                        <th style={th}>Referencia</th>
                        <th style={th}>Fecha · lote</th>
                        <th style={{ ...th, textAlign: "right" }}>Unidades</th>
                        <th style={{ ...th, textAlign: "right" }}>Ingreso guardado</th>
                        <th style={{ ...th, textAlign: "right" }}>Ingreso correcto</th>
                        <th style={{ ...th, textAlign: "right" }}>Diferencia</th>
                        <th style={th}>Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {desfasadosVisibles.map((d) => (
                        <tr key={d.clave}>
                          <td style={td}><input type="checkbox" aria-label={`Marcar corte ${d.pedido} ${d.fecha}`} checked={marcadasCortes.has(d.clave)} onChange={() => alternarCorte(d.clave)} disabled={d.estado !== "corregible" || !puedeEditar} /></td>
                          <td style={{ ...td, fontWeight: 800 }}>{d.pedido}</td>
                          <td style={td}>{d.refs.join(", ") || "—"}</td>
                          <td style={td}>{d.fecha || "—"}{d.lote ? ` · lote ${d.lote}` : ""}</td>
                          <td style={{ ...td, textAlign: "right" }}>{fmtNum(d.unidadesLineas)}</td>
                          <td style={{ ...td, textAlign: "right" }}>{fmtCOP(d.ingresoGuardado)}</td>
                          <td style={{ ...td, textAlign: "right" }}>{fmtCOP(d.ingresoCalculado)}</td>
                          <td style={{ ...td, textAlign: "right", fontWeight: 700, color: d.diferencia > 0 ? C.green : C.red }}>{fmtCOP(d.diferencia)}</td>
                          <td style={td}>
                            {d.estado === "corregible" ? <span style={{ color: C.amber, fontWeight: 700 }}>Se recalcula</span> : <span style={{ color: C.red, fontWeight: 700 }} title={`El corte dice ${fmtNum(d.totalUnidades)} unidades pero sus líneas suman ${fmtNum(d.unidadesLineas)}`}>Revisar a mano ({fmtNum(d.totalUnidades)} vs {fmtNum(d.unidadesLineas)} uds)</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div style={{ padding: "12px 20px", borderTop: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12.5, color: C.slate }}>
                {puedeEditar ? `${totalMarcadas} marcada(s) · cambio en ingreso ${fmtCOP(impactoMarcado + impactoCortes)}` : "Solo el administrador puede actualizar los precios."}
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => setAbierto(false)} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.white, color: C.ink, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>Cerrar</button>
                {puedeEditar && (
                  <button onClick={actualizar} disabled={!totalMarcadas || guardando} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: totalMarcadas && !guardando ? C.ink : C.border, color: C.white, fontWeight: 800, fontSize: 13, cursor: totalMarcadas && !guardando ? "pointer" : "default" }}>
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

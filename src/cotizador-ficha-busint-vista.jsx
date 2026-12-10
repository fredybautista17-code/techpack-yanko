import { useEffect, useMemo, useState } from "react";
import { proponerFicha } from "./cotizador-ficha-busint";

// (2026-12-10, a pedido de Fredy) Ventana «Traer ficha de Busint» del Cotizador. Consulta la ficha de materiales de la
// referencia, la compara con lo que ya hay en la versión y deja marcar, línea por línea, lo que se llena. Solo llena lo que
// falta: lo que ya está escrito no se toca. Nada se guarda hasta pulsar «Guardar versión» en el Cotizador.
// Props: pedirFicha(ref) → ficha de Busint · cargarTelas() → inventario de telas (precio por kilo) · onAplicar(propuesta, elegidas).
const C = {
  ink: "#1A1A2E", slate: "#6B6B88", border: "#E9E3DB", canvas: "#F6F3EF", white: "#FFFFFF", field: "#FAF8F5",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", blue: "#3D6B9E", blueBg: "#EBF1F7", amber: "#C47C1A", amberBg: "#FDF5E6",
};
const dec = (n, d = 2) => (Number(n) || 0).toLocaleString("es-CO", { minimumFractionDigits: 0, maximumFractionDigits: d });
const pesos = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("es-CO");
const btn = (bg, color, border) => ({ padding: "8px 14px", background: bg, color, border: `1.5px solid ${border || bg}`, borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" });
const th = { textAlign: "left", fontSize: 11, color: C.slate, fontWeight: 700, padding: "6px 6px", textTransform: "uppercase", letterSpacing: 0.4 };
const thR = { ...th, textAlign: "right" };
const td = { padding: "7px 6px", verticalAlign: "top", fontSize: 13 };
const tdR = { ...td, textAlign: "right", whiteSpace: "nowrap" };
const pastilla = (bg, color) => ({ display: "inline-block", padding: "2px 8px", borderRadius: 10, background: bg, color, fontSize: 11, fontWeight: 700 });

function Estado({ x }) {
  if (x.yaEsta) return <span style={pastilla(C.blueBg, C.blue)}>Ya está</span>;
  if (x.avisos.length) return <span style={pastilla(C.amberBg, C.amber)}>Revisar</span>;
  return <span style={pastilla(C.greenBg, C.green)}>Nuevo</span>;
}
function Avisos({ x }) {
  if (!x.avisos.length) return null;
  return <div style={{ fontSize: 11, color: C.amber, marginTop: 2, lineHeight: 1.35 }}>{x.avisos.join(" ")}</div>;
}

export default function TraerFichaBusintModal({ referencia, version, pedirFicha, cargarTelas, onAplicar, onClose }) {
  const [ref, setRef] = useState(String(referencia || "").trim());
  const [refBuscada, setRefBuscada] = useState(String(referencia || "").trim());
  const [consulta, setConsulta] = useState(0); // al subir, vuelve a pedir la ficha
  const buscar = () => { setRefBuscada(ref.trim()); setConsulta((n) => n + 1); };
  const [estado, setEstado] = useState("cargando"); // cargando | listo | error
  const [error, setError] = useState("");
  const [ficha, setFicha] = useState(null);
  const [catalogo, setCatalogo] = useState([]);
  const [elegidas, setElegidas] = useState(() => new Set());
  const [aparte, setAparte] = useState(false);

  useEffect(() => {
    let vivo = true;
    if (!refBuscada) { setEstado("error"); setError("Escribe la referencia para buscar su ficha."); return () => { vivo = false; }; }
    setEstado("cargando");
    setError("");
    (async () => {
      try {
        const [f, cat] = await Promise.all([pedirFicha(refBuscada), Promise.resolve(cargarTelas()).catch(() => [])]);
        if (!vivo) return;
        setFicha(f);
        setCatalogo(cat || []);
        setEstado("listo");
      } catch (e) {
        if (!vivo) return;
        setError(e?.message || "No se pudo consultar Busint");
        setEstado("error");
      }
    })();
    return () => { vivo = false; };
  }, [refBuscada, consulta, pedirFicha, cargarTelas]);

  const propuesta = useMemo(() => (ficha ? proponerFicha(ficha, version, catalogo) : null), [ficha, version, catalogo]);
  useEffect(() => { if (propuesta) setElegidas(new Set(propuesta.marcadas)); }, [propuesta]);

  const alternar = (key) => setElegidas((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const aplicables = propuesta ? [...propuesta.telas, ...propuesta.insumos.filter((x) => x.material)] : [];
  const nElegidas = aplicables.filter((x) => elegidas.has(x.key)).length;
  const otros = propuesta ? propuesta.insumos.filter((x) => !x.material) : [];

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,.55)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.white, borderRadius: 14, width: "min(900px, 100%)", maxHeight: "90vh", display: "flex", flexDirection: "column", color: C.ink }}>
        <div style={{ padding: "16px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>⬇ Ficha de la referencia en Busint</div>
          <div style={{ fontSize: 12, color: C.slate, margin: "2px 0 10px" }}>Solo se llena lo que falta: lo que ya escribiste no se cambia. Marca o quita cada línea antes de aplicar.</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input value={ref} onChange={(e) => setRef(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") buscar(); }} placeholder="Referencia" style={{ padding: "8px 10px", border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, background: C.field, color: C.ink, width: 160, fontFamily: "inherit" }} />
            <button onClick={buscar} disabled={estado === "cargando"} style={{ ...btn(C.white, C.blue, C.blue), opacity: estado === "cargando" ? 0.6 : 1 }}>Buscar de nuevo</button>
            {propuesta?.refLiteral && <span style={{ fontSize: 12, color: C.slate }}>En Busint: <b>{propuesta.refLiteral}</b></span>}
          </div>
        </div>

        <div style={{ overflowY: "auto", padding: "8px 18px 14px" }}>
          {estado === "cargando" && <div style={{ padding: 28, textAlign: "center", color: C.slate, fontSize: 13 }}>Consultando Busint… puede tardar unos segundos.</div>}
          {estado === "error" && <div style={{ padding: 14, background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, marginTop: 8 }}>{error}</div>}
          {estado === "listo" && propuesta?.sinFicha && (
            <div style={{ padding: 20, textAlign: "center", color: C.slate, fontSize: 13 }}>Busint no tiene telas ni insumos registrados para la referencia <b>{refBuscada}</b>. Revisa cómo está escrita (con o sin guion) y busca de nuevo.</div>
          )}

          {estado === "listo" && propuesta && !propuesta.sinFicha && (
            <>
              <div style={{ fontWeight: 800, fontSize: 14, margin: "10px 0 4px" }}>Telas</div>
              {propuesta.telas.length === 0 ? (
                <div style={{ fontSize: 12, color: C.slate, padding: "4px 0 8px" }}>La ficha no trae telas.</div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
                    <thead><tr><th style={th} /><th style={th}>Material</th><th style={thR}>Consumo m</th><th style={thR}>$ / kg</th><th style={thR}>Ancho</th><th style={th}>Estado</th></tr></thead>
                    <tbody>
                      {propuesta.telas.map((t) => (
                        <tr key={t.key} style={{ borderTop: `1px solid ${C.border}`, opacity: t.yaEsta ? 0.6 : 1 }}>
                          <td style={td}><input type="checkbox" checked={elegidas.has(t.key)} onChange={() => alternar(t.key)} aria-label={`Llenar ${t.material}`} /></td>
                          <td style={td}><div style={{ fontWeight: 700 }}>{t.material}</div>{t.codcomp && <div style={{ fontSize: 11, color: C.slate }}>Cód. {t.codcomp}</div>}<Avisos x={t} /></td>
                          <td style={tdR}>{t.consumo > 0 ? dec(t.consumo, 4) : "—"}</td>
                          <td style={tdR}>{t.precioKg != null ? pesos(t.precioKg) : <span style={{ color: C.amber }}>sin precio</span>}{t.precioDe && <div style={{ fontSize: 10, color: C.slate }}>{t.precioDe === "costo" ? "costo" : "promedio"}</div>}</td>
                          <td style={tdR}>{t.ancho ? dec(t.ancho) : "—"}</td>
                          <td style={td}><Estado x={t} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div style={{ fontWeight: 800, fontSize: 14, margin: "14px 0 4px" }}>Insumos</div>
              {propuesta.insumos.filter((x) => x.material).length === 0 ? (
                <div style={{ fontSize: 12, color: C.slate, padding: "4px 0 8px" }}>La ficha no trae insumos que estén en el inventario de Busint.</div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
                    <thead><tr><th style={th} /><th style={th}>Cód.</th><th style={th}>Insumo</th><th style={thR}>Consumo</th><th style={thR}>Precio</th><th style={th}>Estado</th></tr></thead>
                    <tbody>
                      {propuesta.insumos.filter((x) => x.material).map((x) => (
                        <tr key={x.key} style={{ borderTop: `1px solid ${C.border}`, opacity: x.yaEsta ? 0.6 : 1 }}>
                          <td style={td}><input type="checkbox" checked={elegidas.has(x.key)} onChange={() => alternar(x.key)} aria-label={`Llenar ${x.nombre}`} /></td>
                          <td style={{ ...td, color: C.slate }}>{x.codigo || "—"}</td>
                          <td style={td}><div style={{ fontWeight: 700 }}>{x.nombre}</div><Avisos x={x} /></td>
                          <td style={tdR}>{x.consumo > 0 ? dec(x.consumo, 4) : "—"}{x.unidad && <div style={{ fontSize: 10, color: C.slate }}>{x.unidad}</div>}</td>
                          <td style={tdR}>{x.precio != null ? "$" + dec(x.precio) : <span style={{ color: C.amber }}>sin precio</span>}</td>
                          <td style={td}><Estado x={x} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {otros.length > 0 && (
                <div style={{ marginTop: 14, background: C.canvas, borderRadius: 10, padding: "8px 12px" }}>
                  <button onClick={() => setAparte((a) => !a)} style={{ background: "none", border: 0, padding: 0, cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 700, color: C.slate }}>
                    {aparte ? "▾" : "▸"} {otros.length} línea{otros.length === 1 ? "" : "s"} de la ficha que no se traen (procesos o sin inventario en Busint)
                  </button>
                  {aparte && (
                    <div style={{ marginTop: 6, fontSize: 12, color: C.slate, lineHeight: 1.6 }}>
                      {otros.map((x) => <div key={x.key}>{x.nombre}{x.consumo ? ` · ${dec(x.consumo, 4)}` : ""}</div>)}
                      <div style={{ marginTop: 4, fontSize: 11 }}>Suelen ser procesos de mano de obra (corte, confección…). Se escriben en la sección de procesos.</div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div style={{ padding: 12, borderTop: `1px solid ${C.border}`, display: "flex", gap: 10, alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
          {estado === "listo" && propuesta && !propuesta.sinFicha && <span style={{ fontSize: 12, color: C.slate, marginRight: "auto" }}>{nElegidas} línea{nElegidas === 1 ? "" : "s"} marcada{nElegidas === 1 ? "" : "s"}. Queda como cambio sin guardar.</span>}
          <button onClick={onClose} style={btn(C.white, C.slate, C.border)}>Cancelar</button>
          <button onClick={() => onAplicar(propuesta, elegidas)} disabled={!propuesta || nElegidas === 0} style={{ ...btn(C.green, C.white), opacity: !propuesta || nElegidas === 0 ? 0.5 : 1 }}>Llenar {nElegidas || ""} línea{nElegidas === 1 ? "" : "s"}</button>
        </div>
      </div>
    </div>
  );
}

// ─── CIERRE DE FIN DE AÑO (Planeación) ───────────────────────────────────────
// (2026-12-10, a pedido de Fredy) Lista de pendientes para cerrar el año, por áreas que el administrador crea
// (Mantenimiento, Limpieza, Inventarios, Nómina, Contable…). Se agregan items, se marcan como hechos y al final el
// administrador cierra el año (con nota si quedan pendientes). Cada año tiene su lista en `cierre_fin_anio/{año}`.
// El cálculo vive en cierre-fin-anio-calculo.js. Un líder solo marca y edita los items donde él es el responsable.
import React, { useState, useEffect, useMemo } from "react";
import { collection, doc, onSnapshot, runTransaction } from "firebase/firestore";
import {
  COLECCION_CIERRE, docVacio, normalizar, agregarArea, renombrarArea, quitarArea, agregarTarea, editarTarea, quitarTarea, marcarTarea,
  puedeEditarTarea, puedeAdministrar, nombreUsuario, estadoFecha, resumen, ordenarPendientes, ordenarHechas, cerrarAnio, reabrirAnio, copiarDelAnterior, AREAS_INICIALES,
} from "./cierre-fin-anio-calculo";

const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", soft: "#FAF8F5", hover: "#F1EEE8", white: "#FFFFFF",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#C8352B", redBg: "#FDF0EE", amber: "#9A6200", amberBg: "#FDF5E6",
};
const COLORES_AREA = ["#6B4FB8", "#D2691E", "#1F7A8C", "#B5446E", "#4C7A34", "#8A6D1D", "#3E5C9A", "#7A4E2D"];
const MES = ["", "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const hoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const ahora = () => new Date().toISOString();
const fmtDia = (iso) => (iso ? `${iso.slice(8, 10)} ${MES[Number(iso.slice(5, 7))]}` : "—");
const fmtCuando = (iso) => (iso ? fmtDia(new Date(new Date(iso).getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10)) : "");
const iniciales = (n) => String(n || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

const CSS = `
.cfa-wrap *{box-sizing:border-box}
.cfa-wrap input,.cfa-wrap select,.cfa-wrap button{font-family:inherit}
.cfa-cab{display:grid;grid-template-columns:1fr auto;gap:18px;align-items:center}
.cfa-cuerpo{display:grid;grid-template-columns:260px minmax(0,1fr);gap:14px;align-items:start}
.cfa-agregar{display:grid;grid-template-columns:minmax(0,1fr) 150px 150px 150px auto;gap:8px}
.cfa-agregar.sin-area{grid-template-columns:minmax(0,1fr) 150px 150px auto}
.cfa-fila{display:grid;grid-template-columns:24px minmax(0,1fr) auto auto auto;gap:12px;align-items:center;padding:11px 8px;border-bottom:1px solid ${C.border}}
.cfa-fila:last-child{border-bottom:none}
.cfa-acc{opacity:0}.cfa-fila:hover .cfa-acc,.cfa-fila:focus-within .cfa-acc{opacity:1}
.cfa-area:hover{background:${C.hover}}
.cfa-wrap button:focus-visible,.cfa-wrap input:focus-visible,.cfa-wrap select:focus-visible{outline:3px solid ${C.ink};outline-offset:2px}
@media(hover:none){.cfa-acc{opacity:1}}
@media(max-width:860px){
 .cfa-cab{grid-template-columns:1fr}.cfa-cuerpo{grid-template-columns:1fr}
 .cfa-riel{flex-direction:row!important;overflow-x:auto}.cfa-riel .cfa-solo-escritorio{display:none!important}.cfa-area{min-width:170px}.cfa-area-fila{flex:0 0 auto}.cfa-edita{flex:0 0 auto;min-width:250px}
 .cfa-agregar,.cfa-agregar.sin-area{grid-template-columns:1fr 1fr}.cfa-agregar>input:first-child{grid-column:1/-1}
 .cfa-fila{grid-template-columns:24px minmax(0,1fr) auto}.cfa-fila .cfa-avatar,.cfa-fila .cfa-acc{display:none}
}`;

const campo = { padding: "8px 10px", borderRadius: 9, border: `1px solid ${C.border}`, background: C.white, color: C.ink, fontSize: 13, minWidth: 0 };
function Btn({ children, onClick, disabled, pri, title, small, ...r }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} {...r}
      style={{ padding: small ? "4px 10px" : "8px 15px", borderRadius: 10, fontSize: small ? 12 : 13, fontWeight: 700, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.45 : 1, border: pri ? "none" : `1px solid ${C.border}`, background: pri ? C.ink : C.white, color: pri ? C.white : C.ink }}>
      {children}
    </button>
  );
}
function Icono({ children, onClick, disabled, title, label }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} aria-label={label || title}
      style={{ border: "none", background: "transparent", color: C.slate, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.3 : 1, borderRadius: 8, width: 30, height: 30, fontSize: 14 }}>
      {children}
    </button>
  );
}

export default function CierreFinAnioView({ db, currentUser }) {
  const [docs, setDocs] = useState({}); // { "2026": {...} }
  const [cargando, setCargando] = useState(true);
  const [usuarios, setUsuarios] = useState([]);
  const anioHoy = Number(hoyBogota().slice(0, 4));
  const [anio, setAnio] = useState(anioHoy);
  const [sel, setSel] = useState(""); // área elegida ("" = todas)
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState({});
  const [renombrando, setRenombrando] = useState(null);
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [nuevaArea, setNuevaArea] = useState("");
  const [nuevo, setNuevo] = useState({ titulo: "", resp: "", fecha: "", area: "" });
  const [verHechas, setVerHechas] = useState({});
  const [notaCierre, setNotaCierre] = useState("");
  const [notaReabrir, setNotaReabrir] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const adm = puedeAdministrar(currentUser);
  const yo = nombreUsuario(currentUser);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, COLECCION_CIERRE), (snap) => {
      const m = {};
      snap.docs.forEach((d) => { m[d.id] = d.data(); });
      setDocs(m); setCargando(false);
    }, (e) => { console.error(e); setError("No se pudo leer el cierre. Revisa tu conexión."); setCargando(false); });
    return () => unsub();
  }, [db]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "users"), (snap) => setUsuarios(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {});
    return () => unsub();
  }, [db]);

  const personas = useMemo(() => {
    const s = new Set(usuarios.map((u) => nombreUsuario(u)).filter(Boolean));
    if (yo) s.add(yo);
    return [...s].sort((a, b) => a.localeCompare(b, "es"));
  }, [usuarios, yo]);

  const anios = useMemo(() => {
    const s = new Set([anioHoy, anioHoy + 1, ...Object.keys(docs).map(Number).filter(Number.isFinite)]);
    return [...s].sort((a, b) => a - b);
  }, [docs, anioHoy]);
  const d = useMemo(() => normalizar(docs[String(anio)] || docVacio(anio), anio), [docs, anio]);
  const dAnterior = docs[String(anio - 1)] ? normalizar(docs[String(anio - 1)], anio - 1) : null;
  const hoy = hoyBogota();
  const r = resumen(d, hoy);
  const vacio = !d.areas.length && !d.tareas.length;
  const areaSel = d.areas.includes(sel) ? sel : "";
  const colorArea = (a) => COLORES_AREA[Math.max(0, d.areas.indexOf(a)) % COLORES_AREA.length];

  // Toda escritura corre dentro de una transacción sobre lo último guardado: si dos personas marcan a la vez, no se pisan.
  async function aplicar(fn, anioDoc = anio) {
    setError(""); setOcupado(true);
    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, COLECCION_CIERRE, String(anioDoc));
        const snap = await tx.get(ref);
        const base = normalizar(snap.exists() ? snap.data() : docVacio(anioDoc), anioDoc);
        const res = fn(base);
        if (!res.ok) throw new Error(res.error);
        tx.set(ref, { ...res.doc, actualizado: { por: yo, cuando: ahora() } });
      });
      return true;
    } catch (e) {
      console.error(e);
      setError(e && e.message && !/firestore|transaction|permission/i.test(e.message) ? e.message : "No se pudo guardar. Revisa tu conexión e inténtalo otra vez.");
      return false;
    } finally { setOcupado(false); }
  }

  const agregarItem = async () => {
    const area = areaSel || nuevo.area || d.areas[0];
    if (!nuevo.titulo.trim()) return;
    const ok = await aplicar((b) => agregarTarea(b, { titulo: nuevo.titulo, area, resp: nuevo.resp || yo, fecha: nuevo.fecha || d.lim }, yo, ahora()));
    if (ok) setNuevo((x) => ({ ...x, titulo: "" }));
  };
  const crearArea = async () => { if (!nuevaArea.trim()) return; const n = nuevaArea.trim(); if (await aplicar((b) => agregarArea(b, n))) { setNuevaArea(""); setSel(n); } };
  const guardarEdicion = async () => { if (await aplicar((b) => editarTarea(b, editId, form))) setEditId(null); };
  const guardarNombreArea = async () => { const n = nombreNuevo.trim(); if (await aplicar((b) => renombrarArea(b, renombrando, n))) { setSel(n); setRenombrando(null); } };

  if (cargando) return <div style={{ padding: 30, color: C.slate }}>Cargando el cierre de fin de año…</div>;

  const visibles = d.tareas.filter((t) => !areaSel || t.area === areaSel);
  const pend = ordenarPendientes(visibles), hechas = ordenarHechas(visibles);
  const rv = resumen({ ...d, tareas: visibles }, hoy);
  const cc = areaSel ? colorArea(areaSel) : C.ink;
  const claveHechas = areaSel || "_todas";

  const fila = (t) => {
    const est = estadoFecha(t, hoy);
    const puede = !d.cerrado && puedeEditarTarea(t, currentUser);
    if (editId === t.id && !d.cerrado) {
      return (
        <div key={t.id} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8, padding: 10, background: C.soft, borderRadius: 12, margin: "4px 0" }}>
          <input value={form.titulo || ""} onChange={(e) => setForm({ ...form, titulo: e.target.value })} style={{ ...campo, gridColumn: "1 / -1" }} aria-label="Item" />
          <select value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} style={campo} aria-label="Área" disabled={!adm}>{d.areas.map((a) => <option key={a}>{a}</option>)}</select>
          <select value={form.resp} onChange={(e) => setForm({ ...form, resp: e.target.value })} style={campo} aria-label="Responsable" disabled={!adm}>{[...new Set([form.resp, ...personas].filter(Boolean))].map((p) => <option key={p}>{p}</option>)}</select>
          <input type="date" value={form.fecha || ""} onChange={(e) => setForm({ ...form, fecha: e.target.value })} style={campo} aria-label="Fecha límite" />
          <input value={form.nota || ""} onChange={(e) => setForm({ ...form, nota: e.target.value })} placeholder="Nota (opcional)" style={{ ...campo, gridColumn: "1 / -1" }} aria-label="Nota" />
          <div style={{ display: "flex", gap: 8 }}><Btn pri onClick={guardarEdicion} disabled={ocupado}>Guardar</Btn><Btn onClick={() => setEditId(null)}>Cancelar</Btn></div>
        </div>
      );
    }
    const chip = est === "hecha" ? { bg: C.greenBg, fg: C.green, txt: "Hecha" } : est === "vencida" ? { bg: C.redBg, fg: C.red, txt: `Vencida · ${fmtDia(t.fecha)}` } : est === "pronto" ? { bg: C.amberBg, fg: C.amber, txt: fmtDia(t.fecha) } : { bg: C.soft, fg: C.ink, txt: fmtDia(t.fecha) };
    return (
      <div key={t.id} className="cfa-fila">
        <input type="checkbox" checked={!!t.hecha} disabled={!puede || ocupado} aria-label={`Marcar hecho: ${t.titulo}`} style={{ width: 20, height: 20, accentColor: C.ink }}
          onChange={(e) => { const marcado = e.target.checked; aplicar((b) => marcarTarea(b, t.id, marcado, yo, ahora())); }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: t.hecha ? 500 : 650, textDecoration: t.hecha ? "line-through" : "none", color: t.hecha ? C.slate : C.ink }}>{t.titulo}</div>
          <div style={{ fontSize: 12, color: C.slate }}>
            {areaSel ? null : <span style={{ color: colorArea(t.area), fontWeight: 700 }}>● {t.area} · </span>}
            {t.hecha ? `✓ ${t.hecha.por} · ${fmtCuando(t.hecha.cuando)}` : (t.resp || "Sin responsable")}{t.nota ? ` · ${t.nota}` : ""}
          </div>
        </div>
        <span className="cfa-avatar" title={t.resp || "Sin responsable"} style={{ width: 28, height: 28, borderRadius: "50%", background: C.soft, border: `1px solid ${C.border}`, display: "grid", placeItems: "center", fontSize: 11, fontWeight: 800 }}>{iniciales(t.resp)}</span>
        <span style={{ fontSize: 12, fontWeight: 700, borderRadius: 20, padding: "2px 10px", background: chip.bg, color: chip.fg, whiteSpace: "nowrap" }}>{chip.txt}</span>
        <span className="cfa-acc">
          {d.cerrado ? null : (<>
            <Icono label="Editar item" title="Editar" disabled={!puede} onClick={() => { setEditId(t.id); setForm({ titulo: t.titulo, area: t.area, resp: t.resp, fecha: t.fecha, nota: t.nota }); }}>✎</Icono>
            <Icono label="Quitar item" title={adm ? "Quitar" : "Solo el administrador quita items"} disabled={!adm || ocupado} onClick={() => { if (window.confirm(`¿Quitar «${t.titulo}»?`)) aplicar((b) => quitarTarea(b, t.id)); }}>🗑</Icono>
          </>)}
        </span>
      </div>
    );
  };

  return (
    <div className="cfa-wrap" style={{ display: "flex", flexDirection: "column", gap: 14, fontFamily: "inherit", color: C.ink }}>
      <style>{CSS}</style>
      {/* cabecera */}
      <header className="cfa-cab" style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 16, padding: "20px 22px" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>Cierre de fin de año {anio}
            <span style={{ marginLeft: 8, fontSize: 11.5, fontWeight: 800, borderRadius: 20, padding: "2px 10px", verticalAlign: "middle", background: d.cerrado || r.todoHecho ? C.greenBg : r.total ? C.amberBg : C.soft, color: d.cerrado || r.todoHecho ? C.green : r.total ? C.amber : C.slate }}>
              {d.cerrado ? "🔒 Cerrado" : r.todoHecho ? "Todo hecho" : r.total ? "En curso" : "Sin items"}
            </span>
          </h1>
          <div style={{ fontSize: 12.5, color: C.slate, marginTop: 4 }}>Fecha límite {fmtDia(d.lim)} {d.lim.slice(0, 4)} · {d.areas.length} áreas · {r.total} items</div>
          <div role="group" aria-label="Año" style={{ display: "inline-flex", background: C.soft, border: `1px solid ${C.border}`, borderRadius: 20, padding: 3, marginTop: 10, gap: 2 }}>
            {anios.map((a) => (
              <button key={a} type="button" aria-pressed={a === anio} onClick={() => { setAnio(a); setSel(""); setEditId(null); setError(""); }}
                style={{ border: "none", cursor: "pointer", fontWeight: 700, fontSize: 13, padding: "4px 16px", borderRadius: 16, background: a === anio ? C.ink : "transparent", color: a === anio ? C.white : C.slate }}>{a}</button>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", gap: 22, alignItems: "center", flexWrap: "wrap" }}>
          <div role="img" aria-label={`${r.pct}% completo`} style={{ width: 74, height: 74, borderRadius: "50%", display: "grid", placeItems: "center", background: `conic-gradient(${C.green} ${r.pct * 3.6}deg, ${C.soft} 0)` }}>
            <span style={{ width: 56, height: 56, borderRadius: "50%", background: C.white, display: "grid", placeItems: "center", fontWeight: 800, fontSize: 15 }}>{r.pct}%</span>
          </div>
          {[["hechas", r.hechas, C.ink], ["pendientes", r.pendientes, C.ink], ["vencidas", r.vencidas, r.vencidas ? C.red : C.ink]].map(([t, v, c]) => (
            <div key={t}><b style={{ display: "block", fontSize: 24, lineHeight: 1.1, color: c }}>{v}</b><span style={{ fontSize: 12, color: C.slate }}>{t}</span></div>
          ))}
        </div>
      </header>

      {error ? <div role="alert" style={{ background: C.redBg, color: C.red, borderRadius: 10, padding: "9px 13px", fontSize: 13, fontWeight: 700 }}>{error}</div> : null}

      {d.cerrado ? (
        <div style={{ background: C.greenBg, color: C.green, borderRadius: 16, padding: "14px 20px", display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontWeight: 700 }}>
            🔒 Cierre {anio} cerrado por {d.cierre && d.cierre.por}{d.cierre && d.cierre.cuando ? ` el ${fmtCuando(d.cierre.cuando)}` : ""}. La lista está bloqueada.
            {d.cierre && d.cierre.conPendientes ? <div style={{ fontWeight: 500, fontSize: 12.5 }}>Se cerró con {d.cierre.conPendientes} pendientes: «{d.cierre.nota}»</div> : null}
          </div>
          {adm ? (
            <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
              <input value={notaReabrir} onChange={(e) => setNotaReabrir(e.target.value)} placeholder="Nota: por qué se reabre" style={{ ...campo, minWidth: 230 }} aria-label="Nota para reabrir" />
              <Btn disabled={ocupado} onClick={async () => { if (await aplicar((b) => reabrirAnio(b, notaReabrir, yo, ahora()))) setNotaReabrir(""); }}>Reabrir con nota</Btn>
            </span>
          ) : <span style={{ fontSize: 12.5 }}>Solo el administrador puede reabrir.</span>}
        </div>
      ) : null}

      {vacio ? (
        <div style={{ background: C.white, border: `1px dashed ${C.border}`, borderRadius: 16, padding: 26, textAlign: "center", display: "flex", flexDirection: "column", gap: 12, alignItems: "center" }}>
          <b style={{ fontSize: 16 }}>La lista de {anio} está vacía</b>
          {adm ? (
            <>
              <span style={{ fontSize: 12.5, color: C.slate }}>Copia las áreas y los items de {anio - 1} (quedan sin marcar y con las fechas pasadas a {anio}), usa las áreas sugeridas o crea las tuyas.</span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                {dAnterior ? <Btn pri disabled={ocupado} onClick={() => aplicar(() => copiarDelAnterior(dAnterior, anio, yo, ahora()))}>Copiar {dAnterior.tareas.length} items de {anio - 1}</Btn> : null}
                <Btn disabled={ocupado} onClick={() => aplicar((b) => ({ ok: true, error: "", doc: { ...b, areas: [...AREAS_INICIALES] } }))}>Usar áreas sugeridas</Btn>
              </div>
              <span style={{ display: "inline-flex", gap: 6 }}>
                <input value={nuevaArea} onChange={(e) => setNuevaArea(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") crearArea(); }} placeholder="o escribe tu primera área" style={campo} aria-label="Primera área" />
                <Btn disabled={ocupado} onClick={crearArea}>Crear área</Btn>
              </span>
            </>
          ) : <span style={{ fontSize: 12.5, color: C.slate }}>El administrador todavía no la ha armado.</span>}
        </div>
      ) : (
        <div className="cfa-cuerpo">
          <nav className="cfa-riel" aria-label="Áreas" style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 16, padding: 12, display: "flex", flexDirection: "column", gap: 2 }}>
            <div className="cfa-solo-escritorio" style={{ fontSize: 11.5, letterSpacing: "0.06em", textTransform: "uppercase", color: C.slate, margin: "4px 8px 8px", fontWeight: 800 }}>Áreas</div>
            {[{ nombre: "", etiqueta: "Todas", color: C.ink, n: r.hechas, t: r.total, pct: r.pct }, ...d.areas.map((a) => ({ nombre: a, etiqueta: a, color: colorArea(a), n: r.porArea[a].hechas, t: r.porArea[a].total, pct: r.porArea[a].pct }))].map((a) => {
              if (a.nombre && renombrando === a.nombre) {
                return (
                  <div key={a.nombre} className="cfa-edita" style={{ display: "flex", gap: 4, alignItems: "center", padding: "6px 6px", borderRadius: 11, background: C.hover, boxShadow: `inset 0 0 0 1.5px ${C.ink}` }}>
                    <span style={{ width: 12, height: 12, borderRadius: "50%", background: a.color, flex: "none", marginLeft: 4 }} />
                    <input autoFocus value={nombreNuevo} onChange={(e) => setNombreNuevo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") guardarNombreArea(); if (e.key === "Escape") setRenombrando(null); }} style={{ ...campo, flex: 1, minWidth: 0 }} aria-label="Nuevo nombre del área" />
                    <Icono label="Guardar el nombre" title="Guardar (Enter)" disabled={ocupado} onClick={guardarNombreArea}>✓</Icono>
                    <Icono label="Cancelar" title="Cancelar (Esc)" onClick={() => setRenombrando(null)}>✕</Icono>
                  </div>
                );
              }
              return (
                <div key={a.nombre || "todas"} className="cfa-area-fila" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto auto", alignItems: "center", gap: 0 }}>
                  <button type="button" className="cfa-area" aria-current={areaSel === a.nombre} onClick={() => { setSel(a.nombre); setEditId(null); setRenombrando(null); }}
                    style={{ display: "grid", gridTemplateColumns: "12px minmax(0,1fr) auto", gap: 10, alignItems: "center", padding: "9px 10px", borderRadius: 11, cursor: "pointer", border: "none", textAlign: "left", fontSize: 14, color: C.ink, width: "100%", background: areaSel === a.nombre ? C.hover : "transparent", boxShadow: areaSel === a.nombre ? `inset 0 0 0 1.5px ${C.ink}` : "none" }}>
                    <span style={{ width: 12, height: 12, borderRadius: "50%", background: a.color }} />
                    <b style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.etiqueta}</b>
                    <small style={{ color: C.slate }}>{a.n}/{a.t}</small>
                    <span style={{ gridColumn: "2 / 4", height: 4, borderRadius: 4, background: C.soft, overflow: "hidden", marginTop: -3 }}><i style={{ display: "block", height: "100%", width: `${a.pct}%`, background: a.color, borderRadius: 4 }} /></span>
                  </button>
                  {a.nombre && !d.cerrado ? (
                    <Icono label={`Renombrar ${a.nombre}`} title={adm ? "Cambiar el nombre del área" : "Solo el administrador cambia el nombre"} disabled={!adm || ocupado} onClick={() => { setSel(a.nombre); setEditId(null); setRenombrando(a.nombre); setNombreNuevo(a.nombre); }}>✎</Icono>
                  ) : null}
                  {a.nombre && !d.cerrado && a.t === 0 ? (
                    <Icono label={`Quitar ${a.nombre}`} title={adm ? "Quitar el área (está vacía)" : "Solo el administrador quita áreas"} disabled={!adm || ocupado} onClick={async () => { if (await aplicar((b) => quitarArea(b, a.nombre))) { if (areaSel === a.nombre) setSel(""); } }}>🗑</Icono>
                  ) : null}
                </div>
              );
            })}
            {!d.cerrado ? (
              <div className="cfa-solo-escritorio" style={{ display: "flex", gap: 6, margin: "8px 4px 2px", paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                <input value={nuevaArea} onChange={(e) => setNuevaArea(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") crearArea(); }} placeholder="Nueva área" disabled={!adm} style={{ ...campo, flex: 1 }} aria-label="Nueva área" />
                <Btn pri disabled={!adm || ocupado} onClick={crearArea} title={adm ? "Crear área" : "Solo el administrador crea áreas"}>＋</Btn>
              </div>
            ) : null}
          </nav>

          <section style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 16, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
              <h2 style={{ margin: 0, fontSize: 18, display: "flex", gap: 10, alignItems: "center" }}><span style={{ width: 14, height: 14, borderRadius: "50%", background: cc }} />{areaSel || "Todas las áreas"}</h2>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <span style={{ fontSize: 12.5, color: C.slate }}>{rv.hechas} de {rv.total} hechas</span>
                <span style={{ height: 6, width: 160, borderRadius: 6, background: C.soft, overflow: "hidden" }}><i style={{ display: "block", height: "100%", width: `${rv.pct}%`, background: cc, borderRadius: 6 }} /></span>
                {areaSel && !d.cerrado ? (<>
                  <Icono label="Renombrar área" title={adm ? "Renombrar área" : "Solo el administrador"} disabled={!adm} onClick={() => { setRenombrando(areaSel); setNombreNuevo(areaSel); }}>✎</Icono>
                  <Icono label="Quitar área" title={rv.total ? "Tiene items: muévelos o quítalos primero" : "Quitar área"} disabled={!adm || rv.total > 0 || ocupado} onClick={async () => { if (await aplicar((b) => quitarArea(b, areaSel))) setSel(""); }}>🗑</Icono>
                </>) : null}
              </div>
            </div>
            {!d.cerrado ? (
              <div className={`cfa-agregar${areaSel ? " sin-area" : ""}`} style={{ background: C.soft, border: `1px dashed ${C.border}`, borderRadius: 12, padding: 10 }}>
                <input value={nuevo.titulo} onChange={(e) => setNuevo({ ...nuevo, titulo: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") agregarItem(); }}
                  placeholder={areaSel ? `Agregar un item a ${areaSel}…` : "Agregar un item…"} aria-label="Nuevo item" style={campo} />
                {areaSel ? null : <select value={nuevo.area || d.areas[0]} onChange={(e) => setNuevo({ ...nuevo, area: e.target.value })} style={campo} aria-label="Área">{d.areas.map((a) => <option key={a}>{a}</option>)}</select>}
                <select value={nuevo.resp || yo} onChange={(e) => setNuevo({ ...nuevo, resp: e.target.value })} style={campo} aria-label="Responsable" disabled={!adm}>{[...new Set([yo, ...personas].filter(Boolean))].map((p) => <option key={p}>{p}</option>)}</select>
                <input type="date" value={nuevo.fecha || d.lim} onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })} style={campo} aria-label="Fecha límite" />
                <Btn pri disabled={ocupado || !d.areas.length} onClick={agregarItem}>Agregar</Btn>
              </div>
            ) : null}

            <div>
              <div style={{ fontSize: 11.5, letterSpacing: "0.06em", textTransform: "uppercase", color: C.slate, fontWeight: 800, marginBottom: 4 }}>Pendientes · {pend.length}</div>
              {pend.length ? pend.map(fila) : <div style={{ textAlign: "center", color: C.slate, padding: "24px 10px", border: `1px dashed ${C.border}`, borderRadius: 12 }}>{visibles.length ? "✓ No queda nada pendiente aquí." : "Aún no hay items. Escribe el primero arriba."}</div>}
            </div>
            {hechas.length ? (
              <div>
                <div style={{ fontSize: 11.5, letterSpacing: "0.06em", textTransform: "uppercase", color: C.slate, fontWeight: 800, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>Hechas · {hechas.length}</span>
                  <button type="button" onClick={() => setVerHechas({ ...verHechas, [claveHechas]: !verHechas[claveHechas] })} style={{ border: "none", background: "transparent", color: C.slate, fontWeight: 700, cursor: "pointer", fontSize: 12.5 }}>{verHechas[claveHechas] ? "Ocultar" : "Ver"}</button>
                </div>
                {verHechas[claveHechas] ? hechas.map(fila) : null}
              </div>
            ) : null}
          </section>
        </div>
      )}

      {!d.cerrado && !vacio && adm ? (
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 16, padding: "16px 20px", display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <div><b>Cerrar el año {anio}</b><div style={{ fontSize: 12.5, color: C.slate }}>{r.todoHecho ? "Todos los items están hechos." : `Quedan ${r.pendientes} items sin marcar.`} Solo el administrador cierra.</div></div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {!r.todoHecho ? <input value={notaCierre} onChange={(e) => setNotaCierre(e.target.value)} placeholder="Nota: por qué se cierra con pendientes" style={{ ...campo, minWidth: 260 }} aria-label="Nota para cerrar con pendientes" /> : null}
            <Btn pri disabled={ocupado || !r.total || (!r.todoHecho && !notaCierre.trim())} onClick={async () => { if (await aplicar((b) => cerrarAnio(b, notaCierre, yo, ahora()))) setNotaCierre(""); }}>{r.todoHecho ? "Cerrar el año" : "Cerrar con pendientes"}</Btn>
          </div>
        </div>
      ) : null}
    </div>
  );
}

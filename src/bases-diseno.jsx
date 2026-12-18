import React, { useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { VisorFoto } from "./visor-foto";
import {
  COL_BASES, PUNTOS_SUGERIDOS, existeBase, nombreBase, limpiarTallas, agregarSilueta, nuevaBase, validarBase, prepararParaGuardar,
  hayCambios, resumenBase, agruparPorCategoria, nuevoId, normaliza,
} from "./bases-diseno-calculo";

// (2026-12-18, a pedido de Fredy) Diseño → «Bases»: una base por categoría + silueta (ej. Camiseta · Regularfit) con medidas base por talla,
// tolerancias y fotos de la silueta y de las medidas. Las siluetas son las de config.siluetas (las mismas del prototipo); aquí se pueden crear más.
const limpio = (o) => JSON.parse(JSON.stringify(o));
const nowISO = () => new Date().toISOString();
const fmtFecha = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
};
function comprimirFoto(file, max = 1400) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let w = img.width, h = img.height;
      if (w > max || h > max) { if (w > h) { h = Math.round((h * max) / w); w = max; } else { w = Math.round((w * max) / h); h = max; } }
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.78));
    };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

export function BasesDisenoView({ db, T, config, onUpdateConfig, usuario, puedeEditar, subirImagen }) {
  const B = T.border || "#E8E2DB";
  const [bases, setBases] = useState(null);
  const [error, setError] = useState("");
  const [abierta, setAbierta] = useState(null);
  const [modalNueva, setModalNueva] = useState(null); // { copiarDe }
  const [q, setQ] = useState("");
  const [fCat, setFCat] = useState("");
  const [fSil, setFSil] = useState("");
  const [verOff, setVerOff] = useState(false);
  const [visor, setVisor] = useState(null); // { fotos, i, titulo }
  const ultima = useRef(null);

  useEffect(() => onSnapshot(collection(db, COL_BASES), (snap) => setBases(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), (e) => setError(e?.message || "No se pudieron leer las bases.")), [db]);
  useEffect(() => {
    if (abierta) { ultima.current = abierta; const el = document.getElementById("base-pantalla"); if (el && el.scrollIntoView) el.scrollIntoView({ block: "start" }); }
    else if (ultima.current) { const el = document.getElementById(`base-${ultima.current}`); ultima.current = null; if (el && el.scrollIntoView) el.scrollIntoView({ block: "center" }); }
  }, [abierta]);

  const btn = (tipo) => ({ border: `1px solid ${tipo === "p" ? T.ink : tipo === "rojo" ? T.coral : B}`, background: tipo === "p" ? T.ink : tipo === "rojo" ? T.coralBg : T.white, color: tipo === "p" ? "#fff" : tipo === "rojo" ? T.coral : T.ink, borderRadius: 9, padding: "8px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" });
  const campo = { border: `1.5px solid ${B}`, borderRadius: 9, padding: "8px 10px", fontSize: 13, fontFamily: "inherit", background: T.white, color: T.ink, minWidth: 0, boxSizing: "border-box" };

  async function guardar(base, cambios, accion) {
    const f = nowISO();
    const nuevo = limpio({ ...base, ...cambios, actualizadoPor: usuario || "", actualizadoEn: f, historial: [...(base.historial || []), { fecha: f, por: usuario || "", accion }].slice(-200) });
    await setDoc(doc(db, COL_BASES, base.id), nuevo, { merge: true });
  }
  async function crear({ categoria, silueta, siluetaNueva, copiarDe }) {
    if (siluetaNueva) {
      const r = agregarSilueta(config?.siluetas || [], siluetaNueva);
      if (r.lista) await onUpdateConfig({ siluetas: r.lista });
    }
    const base = nuevaBase({ categoria, silueta, usuario, copiarDe });
    await setDoc(doc(db, COL_BASES, base.id), limpio(base));
    setModalNueva(null);
    setAbierta(base.id);
  }

  const lista = bases || [];
  const baseAbierta = abierta ? lista.find((b) => b.id === abierta) : null;
  const siluetas = config?.siluetas || [];
  const categorias = config?.categorias || [];
  const visibles = useMemo(() => lista.filter((b) => {
    if (!verOff && b.activa === false) return false;
    if (fCat && b.categoria !== fCat) return false;
    if (fSil && b.silueta !== fSil) return false;
    const t = normaliza(q);
    if (t && !normaliza(`${b.categoria} ${b.silueta} ${(b.puntos || []).map((p) => p.nombre).join(" ")}`).includes(t)) return false;
    return true;
  }), [lista, verOff, fCat, fSil, q]);
  const grupos = agruparPorCategoria(visibles);
  const sinMedidas = lista.filter((b) => b.activa !== false && !(b.puntos || []).length).length;

  const visorEl = visor ? <VisorFoto fotos={visor.fotos} indice={visor.i} titulo={visor.titulo} onCambiar={(i) => setVisor({ ...visor, i })} onCerrar={() => setVisor(null)} /> : null;
  const modalEl = modalNueva ? (
    <ModalNuevaBase T={T} B={B} campo={campo} btn={btn} bases={lista} categorias={categorias} siluetas={siluetas} copiarDe={modalNueva.copiarDe}
      onCrear={crear} onAbrirExistente={(id) => { setModalNueva(null); setAbierta(id); }} onCerrar={() => setModalNueva(null)} />
  ) : null;

  if (baseAbierta) {
    return (
      <div id="base-pantalla" style={{ maxWidth: 1000, paddingBottom: 60 }}>
        <BaseDetalle key={baseAbierta.id} T={T} B={B} campo={campo} btn={btn} base={baseAbierta} puedeEditar={puedeEditar} subirImagen={subirImagen}
          onVolver={() => setAbierta(null)}
          onGuardar={(draft) => guardar(baseAbierta, prepararParaGuardar(draft), "Guardó las medidas y notas")}
          onFotos={(campoFotos, fotos, accion) => guardar(baseAbierta, { [campoFotos]: fotos }, accion)}
          onActivar={(activa) => guardar(baseAbierta, { activa }, activa ? "Reactivó la base" : "Desactivó la base")}
          onDuplicar={() => setModalNueva({ copiarDe: baseAbierta })}
          onAmpliar={(fotos, i, titulo) => setVisor({ fotos, i, titulo })} />
        {visorEl}{modalEl}
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1000 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
        <div style={{ fontSize: 20, fontWeight: 800, color: T.ink }}>📐 Bases</div>
        <span style={{ flex: 1 }} />
        {puedeEditar && <button onClick={() => setModalNueva({ copiarDe: null })} style={btn("p")}>＋ Nueva base</button>}
      </div>
      <div style={{ fontSize: 13, color: T.slate, marginBottom: 12 }}>Una base por categoría y silueta (ej. Camiseta · Regularfit), con sus medidas por talla, tolerancias y fotos. Sirve de referencia para diseñar, cortar y revisar la muestra.</div>
      {error && <div style={{ color: T.coral, fontSize: 13, marginBottom: 8 }}>{error}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12, alignItems: "center" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔎 Buscar por categoría, silueta o medida" style={{ ...campo, flex: "1 1 240px", height: 38 }} />
        <select value={fCat} onChange={(e) => setFCat(e.target.value)} aria-label="Filtrar por categoría" style={{ ...campo, height: 38 }}>
          <option value="">Todas las categorías</option>
          {[...new Set(lista.map((b) => b.categoria))].sort().map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={fSil} onChange={(e) => setFSil(e.target.value)} aria-label="Filtrar por silueta" style={{ ...campo, height: 38 }}>
          <option value="">Todas las siluetas</option>
          {siluetas.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <label style={{ fontSize: 12.5, color: T.slate, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={verOff} onChange={(e) => setVerOff(e.target.checked)} /> Ver desactivadas</label>
      </div>
      {bases === null ? <div style={{ fontSize: 13, color: T.slate }}>Cargando…</div>
        : !lista.length ? (
          <div style={{ background: T.white, border: `1px solid ${B}`, borderRadius: 14, padding: "18px 20px", fontSize: 13.5, color: T.slate }}>
            Aún no hay bases. {puedeEditar ? "Crea la primera con «＋ Nueva base»." : "Quien tenga permiso de edición puede crearlas."}
            <div style={{ marginTop: 8 }}>Siluetas disponibles: {siluetas.join(" · ") || "—"}</div>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 12.5, color: T.slate, marginBottom: 10 }}>{lista.filter((b) => b.activa !== false).length} bases{sinMedidas ? ` · ${sinMedidas} sin medidas todavía` : ""}</div>
            {!visibles.length && <div style={{ fontSize: 13, color: T.slate }}>Ninguna base coincide con la búsqueda.</div>}
            {grupos.map(([cat, items]) => (
              <div key={cat} style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.05em", color: T.slate, textTransform: "uppercase", marginBottom: 6 }}>{cat} <span style={{ fontWeight: 600 }}>· {items.length}</span></div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
                  {items.map((b) => {
                    const r = resumenBase(b);
                    return (
                      <button key={b.id} id={`base-${b.id}`} onClick={() => setAbierta(b.id)} aria-label={`Abrir base ${nombreBase(b)}`}
                        style={{ textAlign: "left", fontFamily: "inherit", cursor: "pointer", background: T.white, border: `1px solid ${B}`, borderRadius: 14, padding: 0, overflow: "hidden", opacity: b.activa === false ? 0.6 : 1 }}>
                        <div style={{ height: 120, background: T.canvas, display: "flex", alignItems: "center", justifyContent: "center", color: T.slate, fontSize: 12 }}>
                          {(b.fotosSilueta || [])[0] ? <img src={b.fotosSilueta[0]} alt="" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} /> : "Sin foto de la silueta"}
                        </div>
                        <div style={{ padding: "10px 12px" }}>
                          <div style={{ fontWeight: 800, fontSize: 14, color: T.ink }}>{b.silueta}</div>
                          <div style={{ fontSize: 12, color: T.slate }}>{b.categoria}</div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6, fontSize: 11.5 }}>
                            {r.puntos ? <span style={{ background: T.denimBg, color: T.denim, borderRadius: 999, padding: "2px 8px", fontWeight: 700 }}>{r.puntos} medidas · {(b.tallas || []).join(", ")}</span>
                              : <span style={{ background: T.amberBg, color: T.amber, borderRadius: 999, padding: "2px 8px", fontWeight: 700 }}>Sin medidas</span>}
                            {b.activa === false && <span style={{ background: T.canvas, color: T.slate, borderRadius: 999, padding: "2px 8px", fontWeight: 700 }}>Desactivada</span>}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </>
        )}
      {visorEl}{modalEl}
    </div>
  );
}

function FotosBase({ T, B, btn, titulo, ayuda, fotos, puedeEditar, subiendo, onSubir, onQuitar, onAmpliar }) {
  const inputRef = useRef(null);
  const [quitando, setQuitando] = useState(-1);
  return (
    <div style={{ background: T.white, border: `1px solid ${B}`, borderRadius: 14, padding: "14px 18px", marginTop: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: T.ink }}>{titulo}</div>
        <span style={{ fontSize: 12, color: T.slate }}>{fotos.length ? `${fotos.length} foto${fotos.length === 1 ? "" : "s"}` : "Sin fotos"}</span>
        <span style={{ flex: 1 }} />
        {puedeEditar && (
          <>
            <input ref={inputRef} type="file" accept="image/*" multiple style={{ display: "none" }} aria-label={`Elegir fotos: ${titulo}`}
              onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ""; if (fs.length) onSubir(fs); }} />
            <button disabled={!!subiendo} onClick={() => inputRef.current && inputRef.current.click()} style={btn()}>{subiendo ? "Subiendo…" : "📷 Agregar fotos"}</button>
          </>
        )}
      </div>
      <div style={{ fontSize: 12, color: T.slate, margin: "4px 0 8px" }}>{ayuda} Toca una foto para verla grande.</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {fotos.map((u, i) => (
          <div key={u + i} style={{ position: "relative" }}>
            <img src={u} alt={`${titulo} ${i + 1}`} onClick={() => onAmpliar(fotos, i, titulo)} style={{ width: 120, height: 120, objectFit: "cover", borderRadius: 10, border: `1px solid ${B}`, cursor: "zoom-in", background: T.canvas }} />
            {puedeEditar && (quitando === i ? (
              <div style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,0.94)", borderRadius: 10, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 12, fontWeight: 700 }}>
                ¿Quitar?
                <span style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => { setQuitando(-1); onQuitar(i); }} style={{ ...btn("rojo"), padding: "4px 10px" }}>Sí</button>
                  <button onClick={() => setQuitando(-1)} style={{ ...btn(), padding: "4px 10px" }}>No</button>
                </span>
              </div>
            ) : (
              <button aria-label={`Quitar foto ${i + 1}`} onClick={() => setQuitando(i)} style={{ position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: "50%", border: "none", background: "rgba(26,26,46,0.75)", color: "#fff", fontWeight: 800, cursor: "pointer" }}>×</button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function BaseDetalle({ T, B, campo, btn, base, puedeEditar, subirImagen, onVolver, onGuardar, onFotos, onActivar, onDuplicar, onAmpliar }) {
  const [draft, setDraft] = useState(() => limpio({ tallas: base.tallas || [], puntos: base.puntos || [], notas: base.notas || "" }));
  const [errores, setErrores] = useState([]);
  const [guardando, setGuardando] = useState(false);
  const [subiendo, setSubiendo] = useState("");
  const [msg, setMsg] = useState("");
  const [pideSalir, setPideSalir] = useState(false);
  const [confirmaOff, setConfirmaOff] = useState(false);
  const [nuevaTalla, setNuevaTalla] = useState("");
  const sucio = hayCambios(draft, base);
  const r = resumenBase(base);
  const th = { padding: "6px 8px", fontSize: 12, color: T.slate, textAlign: "center", fontWeight: 800, borderBottom: `1px solid ${B}`, whiteSpace: "nowrap" };
  const inp = { ...campo, width: 74, textAlign: "center", padding: "6px 4px" };

  function cambiarPunto(id, parche) { setDraft((d) => ({ ...d, puntos: d.puntos.map((p) => (p.id === id ? { ...p, ...parche } : p)) })); setErrores([]); }
  function cambiarValor(id, talla, v) { setDraft((d) => ({ ...d, puntos: d.puntos.map((p) => (p.id === id ? { ...p, valores: { ...(p.valores || {}), [talla]: v } } : p)) })); setErrores([]); }
  function agregarPunto(nombre = "") { setDraft((d) => ({ ...d, puntos: [...d.puntos, { id: nuevoId(), nombre, tol: 1, valores: {} }] })); }
  function agregarSugeridos() {
    setDraft((d) => {
      const ya = new Set(d.puntos.map((p) => normaliza(p.nombre)));
      return { ...d, puntos: [...d.puntos, ...PUNTOS_SUGERIDOS.filter((n) => !ya.has(normaliza(n))).map((n) => ({ id: nuevoId(), nombre: n, tol: 1, valores: {} }))] };
    });
  }
  function agregarTalla() {
    const nuevas = limpiarTallas(nuevaTalla).filter((t) => !draft.tallas.includes(t));
    if (nuevas.length) setDraft((d) => ({ ...d, tallas: [...d.tallas, ...nuevas] }));
    setNuevaTalla("");
  }
  async function guardar() {
    const errs = validarBase(draft);
    if (errs.length) { setErrores(errs); return false; }
    setGuardando(true); setMsg("");
    try { await onGuardar(draft); setErrores([]); return true; } catch (e) { setMsg(`No se pudo guardar: ${e?.message || e}`); return false; } finally { setGuardando(false); }
  }
  async function subir(campoFotos, files) {
    setSubiendo(campoFotos); setMsg("");
    try {
      const urls = [];
      for (const f of files) { const dataUrl = await comprimirFoto(f); urls.push(await subirImagen(dataUrl)); }
      await onFotos(campoFotos, [...(base[campoFotos] || []), ...urls], `Agregó ${urls.length} foto${urls.length === 1 ? "" : "s"} (${campoFotos === "fotosSilueta" ? "silueta" : "medidas"})`);
    } catch (e) {
      setMsg(`No se pudo subir la foto. Revisa tu conexión e inténtalo de nuevo. (${e?.message || e})`);
    } finally { setSubiendo(""); }
  }
  function salir() { if (sucio) setPideSalir(true); else onVolver(); }

  return (
    <div>
      <div style={{ position: "sticky", top: 0, zIndex: 5, background: T.canvas, padding: "8px 0", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button onClick={salir} style={btn()}>← Volver a las bases</button>
        {sucio && <span style={{ fontSize: 12, fontWeight: 700, color: T.amber }}>● Cambios sin guardar</span>}
      </div>
      {pideSalir && (
        <div style={{ background: T.amberBg, color: T.amber, borderRadius: 10, padding: "10px 14px", fontSize: 13, fontWeight: 600, margin: "6px 0", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          Tienes cambios sin guardar.
          <button onClick={async () => { if (await guardar()) onVolver(); else setPideSalir(false); }} style={btn("p")}>Guardar y volver</button>
          <button onClick={onVolver} style={btn("rojo")}>Salir sin guardar</button>
          <button onClick={() => setPideSalir(false)} style={btn()}>Seguir editando</button>
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
        <span style={{ fontSize: 20, fontWeight: 800, color: T.ink }}>{base.categoria} · {base.silueta}</span>
        <span style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: "3px 10px", background: base.activa === false ? T.canvas : T.jadeBg, color: base.activa === false ? T.slate : T.jade }}>{base.activa === false ? "Desactivada" : "Activa"}</span>
        <span style={{ flex: 1 }} />
        {puedeEditar && <button onClick={onDuplicar} style={btn()}>⧉ Duplicar para otra silueta</button>}
        {puedeEditar && (confirmaOff
          ? <span style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5 }}>{base.activa === false ? "¿Reactivar?" : "¿Desactivar?"} <button onClick={() => { setConfirmaOff(false); onActivar(base.activa === false); }} style={btn("p")}>Sí</button><button onClick={() => setConfirmaOff(false)} style={btn()}>No</button></span>
          : <button onClick={() => setConfirmaOff(true)} style={btn()}>{base.activa === false ? "Reactivar" : "Desactivar"}</button>)}
      </div>
      <div style={{ fontSize: 12.5, color: T.slate, margin: "4px 0 0" }}>Creada por {base.creadoPor || "—"} el {fmtFecha(base.creadoEn)} · última edición: {base.actualizadoPor || "—"}, {fmtFecha(base.actualizadoEn)}</div>
      {msg && <div style={{ color: T.coral, fontSize: 13, marginTop: 8 }}>{msg}</div>}

      <FotosBase T={T} B={B} btn={btn} titulo="Fotos de la silueta" ayuda="Cómo se ve esta silueta (frente, espalda, perfil)." fotos={base.fotosSilueta || []} puedeEditar={puedeEditar} subiendo={subiendo === "fotosSilueta"}
        onSubir={(fs) => subir("fotosSilueta", fs)} onQuitar={(i) => onFotos("fotosSilueta", (base.fotosSilueta || []).filter((_, k) => k !== i), "Quitó una foto (silueta)")} onAmpliar={onAmpliar} />

      <div style={{ background: T.white, border: `1px solid ${B}`, borderRadius: 14, padding: "14px 18px", marginTop: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: T.ink }}>Medidas base (cm)</div>
          <span style={{ fontSize: 12, color: T.slate }}>{r.puntos ? `${r.llenas} de ${r.total} medidas escritas` : "Aún sin medidas"}</span>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", minWidth: 480, width: "100%" }}>
            <thead>
              <tr>
                <th style={{ ...th, textAlign: "left" }}>Punto de medida</th>
                {draft.tallas.map((t) => (
                  <th key={t} style={th}>{t}{puedeEditar && <button aria-label={`Quitar talla ${t}`} onClick={() => setDraft((d) => ({ ...d, tallas: d.tallas.filter((x) => x !== t) }))} style={{ border: "none", background: "none", color: T.slate, cursor: "pointer", fontWeight: 800 }}>×</button>}</th>
                ))}
                <th style={th}>Tolerancia ± cm</th>
                {puedeEditar && <th style={th} />}
              </tr>
            </thead>
            <tbody>
              {draft.puntos.map((p) => (
                <tr key={p.id}>
                  <td style={{ padding: "4px 8px" }}><input value={p.nombre} disabled={!puedeEditar} onChange={(e) => cambiarPunto(p.id, { nombre: e.target.value })} aria-label="Nombre del punto de medida" placeholder="Ej. Contorno de pecho" style={{ ...campo, width: "100%", minWidth: 150 }} /></td>
                  {draft.tallas.map((t) => (
                    <td key={t} style={{ padding: "4px 4px", textAlign: "center" }}><input value={p.valores?.[t] ?? ""} disabled={!puedeEditar} inputMode="decimal" onChange={(e) => cambiarValor(p.id, t, e.target.value)} aria-label={`${p.nombre || "Medida"} talla ${t}`} style={inp} /></td>
                  ))}
                  <td style={{ padding: "4px 4px", textAlign: "center" }}><input value={p.tol ?? ""} disabled={!puedeEditar} inputMode="decimal" onChange={(e) => cambiarPunto(p.id, { tol: e.target.value })} aria-label={`Tolerancia de ${p.nombre || "la medida"}`} style={inp} /></td>
                  {puedeEditar && <td style={{ padding: "4px 4px" }}><button aria-label={`Quitar ${p.nombre || "punto"}`} onClick={() => setDraft((d) => ({ ...d, puntos: d.puntos.filter((x) => x.id !== p.id) }))} style={{ border: "none", background: "none", color: T.coral, fontWeight: 800, cursor: "pointer" }}>✕</button></td>}
                </tr>
              ))}
              {!draft.puntos.length && <tr><td colSpan={draft.tallas.length + 3} style={{ padding: "12px 8px", fontSize: 13, color: T.slate }}>Todavía no hay puntos de medida.{puedeEditar ? " Agrega los tuyos o usa los sugeridos." : ""}</td></tr>}
            </tbody>
          </table>
        </div>
        {puedeEditar && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, alignItems: "center" }}>
            <button onClick={() => agregarPunto()} style={btn()}>＋ Punto de medida</button>
            <button onClick={agregarSugeridos} style={btn()}>＋ Poner los sugeridos</button>
            <span style={{ flex: 1 }} />
            <input value={nuevaTalla} onChange={(e) => setNuevaTalla(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") agregarTalla(); }} placeholder="Nueva talla (ej. 2XL)" aria-label="Nueva talla" style={{ ...campo, width: 150 }} />
            <button onClick={agregarTalla} style={btn()}>＋ Talla</button>
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: T.slate, marginBottom: 4 }}>NOTAS DE LA BASE</div>
          <textarea value={draft.notas} disabled={!puedeEditar} onChange={(e) => setDraft((d) => ({ ...d, notas: e.target.value }))} rows={3} placeholder="Cómo debe caer, de qué patrón sale, observaciones…" style={{ ...campo, width: "100%", resize: "vertical" }} />
        </div>
        {errores.length > 0 && <div style={{ marginTop: 10, background: T.coralBg, color: T.coral, borderRadius: 10, padding: "8px 12px", fontSize: 13, fontWeight: 600 }}>{errores.map((e) => <div key={e}>• {e}</div>)}</div>}
        {puedeEditar && (
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button disabled={!sucio || guardando} onClick={guardar} style={{ ...btn("p"), opacity: !sucio || guardando ? 0.45 : 1 }}>{guardando ? "Guardando…" : "Guardar cambios"}</button>
            <button disabled={!sucio || guardando} onClick={() => { setDraft(limpio({ tallas: base.tallas || [], puntos: base.puntos || [], notas: base.notas || "" })); setErrores([]); }} style={{ ...btn(), opacity: !sucio ? 0.45 : 1 }}>Descartar cambios</button>
          </div>
        )}
      </div>

      <FotosBase T={T} B={B} btn={btn} titulo="Fotos de las medidas" ayuda="Foto de la tabla de medidas, del patrón medido o de cómo se toma cada medida." fotos={base.fotosMedidas || []} puedeEditar={puedeEditar} subiendo={subiendo === "fotosMedidas"}
        onSubir={(fs) => subir("fotosMedidas", fs)} onQuitar={(i) => onFotos("fotosMedidas", (base.fotosMedidas || []).filter((_, k) => k !== i), "Quitó una foto (medidas)")} onAmpliar={onAmpliar} />

      <details style={{ background: T.white, border: `1px solid ${B}`, borderRadius: 14, padding: "12px 18px", marginTop: 12 }}>
        <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: 14, color: T.ink }}>Historial de la base</summary>
        <div style={{ marginTop: 8, fontSize: 13, display: "flex", flexDirection: "column", gap: 4 }}>
          {[...(base.historial || [])].reverse().map((h, i) => <div key={i}><b>{fmtFecha(h.fecha)}</b> · {h.por || "—"} · {h.accion}</div>)}
        </div>
      </details>
    </div>
  );
}

function ModalNuevaBase({ T, B, campo, btn, bases, categorias, siluetas, copiarDe, onCrear, onAbrirExistente, onCerrar }) {
  const [cat, setCat] = useState(copiarDe?.categoria || "");
  const [sil, setSil] = useState("");
  const [silNueva, setSilNueva] = useState("");
  const [origen, setOrigen] = useState(copiarDe?.id || "");
  const [error, setError] = useState("");
  const [existente, setExistente] = useState(null);
  const [trabajando, setTrabajando] = useState(false);
  const esNueva = sil === "__nueva__";
  async function crear() {
    setError(""); setExistente(null);
    if (!cat) { setError("Elige la categoría."); return; }
    let silueta = sil;
    let siluetaNueva = "";
    if (!sil) { setError("Elige la silueta."); return; }
    if (esNueva) {
      const r = agregarSilueta(siluetas, silNueva);
      if (r.error) { setError(r.error); return; }
      silueta = r.nombre; siluetaNueva = r.nombre;
    }
    const ya = existeBase(bases, cat, silueta);
    if (ya) { setExistente(ya); setError(`Ya existe la base ${nombreBase(ya)}.`); return; }
    setTrabajando(true);
    try { await onCrear({ categoria: cat, silueta, siluetaNueva, copiarDe: bases.find((b) => b.id === origen) || null }); }
    catch (e) { setError(`No se pudo crear: ${e?.message || e}`); setTrabajando(false); }
  }
  const campoW = { ...campo, width: "100%" };
  const rot = { fontSize: 12, fontWeight: 700, color: T.slate, margin: "10px 0 4px" };
  return (
    <div role="dialog" aria-label="Nueva base" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }} style={{ position: "fixed", inset: 0, zIndex: 1500, background: "rgba(26,26,46,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ background: T.white, borderRadius: 14, padding: 22, width: "100%", maxWidth: 460, boxShadow: "0 24px 80px rgba(26,26,46,0.25)" }}>
        <div style={{ fontWeight: 800, fontSize: 17, color: T.ink }}>{copiarDe ? `Duplicar ${nombreBase(copiarDe)}` : "Nueva base"}</div>
        <div style={rot}>CATEGORÍA</div>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoría de la base" style={campoW}>
          <option value="">— Seleccionar —</option>
          {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {!categorias.length && <div style={{ fontSize: 12, color: T.amber, marginTop: 4 }}>No hay categorías. Créalas en Administración → Categorías.</div>}
        <div style={rot}>SILUETA</div>
        <select value={sil} onChange={(e) => setSil(e.target.value)} aria-label="Silueta de la base" style={campoW}>
          <option value="">— Seleccionar —</option>
          {siluetas.map((s) => <option key={s} value={s}>{s}</option>)}
          <option value="__nueva__">＋ Crear una silueta nueva…</option>
        </select>
        {esNueva && <input value={silNueva} onChange={(e) => setSilNueva(e.target.value)} placeholder="Nombre de la silueta nueva (ej. Boxy)" aria-label="Nombre de la silueta nueva" style={{ ...campoW, marginTop: 8 }} />}
        <div style={rot}>COPIAR LAS MEDIDAS DE (opcional)</div>
        <select value={origen} onChange={(e) => setOrigen(e.target.value)} aria-label="Copiar medidas de otra base" style={campoW}>
          <option value="">No copiar: empezar vacía</option>
          {bases.map((b) => <option key={b.id} value={b.id}>{nombreBase(b)}</option>)}
        </select>
        {error && <div style={{ marginTop: 10, background: T.coralBg, color: T.coral, borderRadius: 10, padding: "8px 12px", fontSize: 13, fontWeight: 600 }}>{error}{existente && <> <button onClick={() => onAbrirExistente(existente.id)} style={{ ...btn(), marginLeft: 6, padding: "3px 10px" }}>Abrirla</button></>}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button onClick={onCerrar} style={btn()}>Cancelar</button>
          <button disabled={trabajando} onClick={crear} style={{ ...btn("p"), opacity: trabajando ? 0.5 : 1 }}>{trabajando ? "Creando…" : "Crear base"}</button>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { VisorFoto } from "./visor-foto";
import {
  COL_BASES, PUNTOS_SUGERIDOS, existeBase, nombreBase, limpiarTallas, agregarSilueta, nuevaBase, validarBase, prepararParaGuardar,
  hayCambios, resumenBase, agruparPorCategoria, nuevoId, normaliza,
} from "./bases-diseno-calculo";

// (2026-12-18, a pedido de Fredy) Diseño → «Bases»: una base por categoría + silueta (ej. Camiseta · Regularfit) con medidas base por talla,
// tolerancias y fotos de la silueta y de las medidas. (2026-12-18, simplificado) Lo principal: categoría + silueta + imagen con las medidas; la tabla por talla es opcional y va plegada. Las siluetas son las de config.siluetas (las mismas del prototipo); aquí se pueden crear más.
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
  const [modalNueva, setModalNueva] = useState(null); // { copiarDe, inicial }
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
  async function crear({ categoria, silueta, siluetaNueva, copiarDe, fotosMedidas }) {
    if (siluetaNueva) {
      const r = agregarSilueta(config?.siluetas || [], siluetaNueva);
      if (r.lista) await onUpdateConfig({ siluetas: r.lista });
    }
    const base = nuevaBase({ categoria, silueta, usuario, copiarDe, fotosMedidas });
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
  const sinImagen = lista.filter((b) => b.activa !== false && !(b.fotosMedidas || []).length).length;
  const hayFiltro = !!(fCat || fSil || q.trim());
  const limpiarFiltros = () => { setFCat(""); setFSil(""); setQ(""); };

  const visorEl = visor ? <VisorFoto fotos={visor.fotos} indice={visor.i} titulo={visor.titulo} onCambiar={(i) => setVisor({ ...visor, i })} onCerrar={() => setVisor(null)} /> : null;
  const modalEl = modalNueva ? (
    <ModalNuevaBase T={T} B={B} campo={campo} btn={btn} bases={lista} categorias={categorias} siluetas={siluetas} copiarDe={modalNueva.copiarDe} inicial={modalNueva.inicial} subirImagen={subirImagen}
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
          onDuplicar={() => setModalNueva({ copiarDe: baseAbierta, inicial: null })}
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
        {puedeEditar && <button onClick={() => setModalNueva({ copiarDe: null, inicial: null })} style={btn("p")}>＋ Nueva base</button>}
      </div>
      <div style={{ fontSize: 13, color: T.slate, marginBottom: 12 }}>Una base por categoría y silueta (ej. Camiseta · Regularfit), con la imagen de sus medidas. Sirve de referencia para diseñar, cortar y revisar la muestra.</div>
      {error && <div style={{ color: T.coral, fontSize: 13, marginBottom: 8 }}>{error}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12, alignItems: "center" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔎 Buscar por categoría, silueta o medida" style={{ ...campo, flex: "1 1 240px", height: 38 }} />
        <select value={fCat} onChange={(e) => setFCat(e.target.value)} aria-label="Filtrar por categoría" style={{ ...campo, height: 38 }}>
          <option value="">Todas las categorías</option>
          {[...new Set([...categorias, ...lista.map((b) => b.categoria)])].sort().map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={fSil} onChange={(e) => setFSil(e.target.value)} aria-label="Filtrar por silueta" style={{ ...campo, height: 38 }}>
          <option value="">Todas las siluetas</option>
          {siluetas.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <label style={{ fontSize: 12.5, color: T.slate, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={verOff} onChange={(e) => setVerOff(e.target.checked)} /> Ver desactivadas</label>
      </div>
      {bases === null ? <div style={{ fontSize: 13, color: T.slate }}>Cargando…</div>
        : !lista.length && !hayFiltro ? (
          <div style={{ background: T.white, border: `1px solid ${B}`, borderRadius: 14, padding: "18px 20px", fontSize: 13.5, color: T.slate }}>
            Aún no hay bases. {puedeEditar ? "Crea la primera con «＋ Nueva base»: escoges la categoría, la silueta y subes la imagen con las medidas." : "Quien tenga permiso de edición puede crearlas."}
            <div style={{ marginTop: 8 }}>Siluetas disponibles: {siluetas.join(" · ") || "—"}</div>
          </div>
        ) : (
          <>
            {lista.length > 0 && <div style={{ fontSize: 12.5, color: T.slate, marginBottom: 10 }}>{lista.filter((b) => b.activa !== false).length === 1 ? "1 base" : `${lista.filter((b) => b.activa !== false).length} bases`}{sinImagen ? ` · ${sinImagen} sin imagen de medidas todavía` : ""}</div>}
            {!visibles.length && (
              <div style={{ background: T.white, border: `1px solid ${B}`, borderRadius: 14, padding: "18px 20px", fontSize: 13.5, color: T.slate }}>
                <b style={{ color: T.ink }}>No hay bases con ese filtro.</b> Puedes limpiar los filtros{puedeEditar ? " o crear la base que falta" : ""}.
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                  <button onClick={limpiarFiltros} style={btn()}>Limpiar filtros</button>
                  {puedeEditar && <button onClick={() => setModalNueva({ copiarDe: null, inicial: { categoria: fCat, silueta: fSil } })} style={btn("p")}>＋ Crear una base</button>}
                </div>
              </div>
            )}
            {grupos.map(([cat, items]) => (
              <div key={cat} style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.05em", color: T.slate, textTransform: "uppercase", marginBottom: 6 }}>{cat} <span style={{ fontWeight: 600 }}>· {items.length}</span></div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
                  {items.map((b) => {
                    const r = resumenBase(b);
                    const imgs = b.fotosMedidas || [];
                    return (
                      <div key={b.id} id={`base-${b.id}`} style={{ display: "flex", flexDirection: "column", background: T.white, border: `1px solid ${B}`, borderRadius: 14, overflow: "hidden", opacity: b.activa === false ? 0.6 : 1 }}>
                        {imgs[0] ? (
                          <button onClick={() => setVisor({ fotos: imgs, i: 0, titulo: nombreBase(b) })} aria-label={`Ampliar la imagen de medidas de ${nombreBase(b)}`}
                            style={{ position: "relative", height: 150, border: "none", padding: 0, background: T.canvas, cursor: "zoom-in" }}>
                            <img src={imgs[0]} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
                            <span style={{ position: "absolute", right: 8, bottom: 8, background: "rgba(26,26,46,0.85)", color: "#fff", borderRadius: 999, fontSize: 11.5, fontWeight: 700, padding: "2px 9px" }}>🔍 {imgs.length} {imgs.length === 1 ? "imagen" : "imágenes"}</span>
                          </button>
                        ) : (
                          <div style={{ height: 150, background: T.canvas, display: "flex", alignItems: "center", justifyContent: "center", color: T.slate, fontSize: 12 }}>Sin imagen de medidas</div>
                        )}
                        <button onClick={() => setAbierta(b.id)} aria-label={`Abrir base ${nombreBase(b)}`} style={{ textAlign: "left", fontFamily: "inherit", cursor: "pointer", border: "none", background: "transparent", padding: "10px 12px" }}>
                          <div style={{ fontWeight: 800, fontSize: 14, color: T.ink }}>{b.silueta}</div>
                          <div style={{ fontSize: 12, color: T.slate }}>{b.categoria}</div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6, fontSize: 11.5 }}>
                            {!imgs.length && <span style={{ background: T.amberBg, color: T.amber, borderRadius: 999, padding: "2px 8px", fontWeight: 700 }}>Sin imagen de medidas</span>}
                            {r.puntos > 0 && <span style={{ background: T.denimBg, color: T.denim, borderRadius: 999, padding: "2px 8px", fontWeight: 700 }}>{r.puntos} medidas escritas</span>}
                            {b.activa === false && <span style={{ background: T.canvas, color: T.slate, borderRadius: 999, padding: "2px 8px", fontWeight: 700 }}>Desactivada</span>}
                          </div>
                        </button>
                      </div>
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

function FotosBase({ T, B, btn, titulo, ayuda, fotos, puedeEditar, subiendo, onSubir, onQuitar, onAmpliar, grande, textoBoton }) {
  const inputRef = useRef(null);
  const [quitando, setQuitando] = useState(-1);
  return (
    <div style={{ background: T.white, border: `1px solid ${B}`, borderRadius: 14, padding: "14px 18px", marginTop: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: T.ink }}>{titulo}</div>
        <span style={{ fontSize: 12, color: T.slate }}>{fotos.length ? `${fotos.length} ${fotos.length === 1 ? "imagen" : "imágenes"}` : "Sin imágenes"}</span>
        <span style={{ flex: 1 }} />
        {puedeEditar && (
          <>
            <input ref={inputRef} type="file" accept="image/*" multiple style={{ display: "none" }} aria-label={`Elegir fotos: ${titulo}`}
              onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ""; if (fs.length) onSubir(fs); }} />
            <button disabled={!!subiendo} onClick={() => inputRef.current && inputRef.current.click()} style={btn()}>{subiendo ? "Subiendo…" : (textoBoton || "📷 Agregar fotos")}</button>
          </>
        )}
      </div>
      <div style={{ fontSize: 12, color: T.slate, margin: "4px 0 8px" }}>{ayuda} Toca una imagen para verla grande.</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {fotos.map((u, i) => (
          <div key={u + i} style={{ position: "relative" }}>
            <img src={u} alt={`${titulo} ${i + 1}`} onClick={() => onAmpliar(fotos, i, titulo)} style={{ width: grande ? 220 : 120, height: grande ? 165 : 120, objectFit: grande ? "contain" : "cover", borderRadius: 10, border: `1px solid ${B}`, cursor: "zoom-in", background: T.canvas }} />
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
  const [abiertoMed, setAbiertoMed] = useState(false);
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
    if (errs.length) { setErrores(errs); setAbiertoMed(true); return false; }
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

      <FotosBase T={T} B={B} btn={btn} titulo="🖼️ Imágenes con las medidas" textoBoton="＋ Agregar imagen" grande ayuda="La imagen o captura con las medidas de esta base (tabla, patrón medido o cómo se toma cada medida)." fotos={base.fotosMedidas || []} puedeEditar={puedeEditar} subiendo={subiendo === "fotosMedidas"}
        onSubir={(fs) => subir("fotosMedidas", fs)} onQuitar={(i) => onFotos("fotosMedidas", (base.fotosMedidas || []).filter((_, k) => k !== i), "Quitó una foto (medidas)")} onAmpliar={onAmpliar} />

      <FotosBase T={T} B={B} btn={btn} titulo="Foto de la silueta (opcional)" ayuda="Cómo se ve la silueta puesta (frente, espalda, perfil)." fotos={base.fotosSilueta || []} puedeEditar={puedeEditar} subiendo={subiendo === "fotosSilueta"}
        onSubir={(fs) => subir("fotosSilueta", fs)} onQuitar={(i) => onFotos("fotosSilueta", (base.fotosSilueta || []).filter((_, k) => k !== i), "Quitó una foto (silueta)")} onAmpliar={onAmpliar} />

      <details open={abiertoMed} onToggle={(e) => setAbiertoMed(e.currentTarget.open)} style={{ background: T.white, border: `1px solid ${B}`, borderRadius: 14, padding: "14px 18px", marginTop: 12 }}>
        <summary style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: abiertoMed ? 6 : 0 }}>
          <span style={{ fontWeight: 800, fontSize: 14, color: T.ink }}>📏 Medidas por talla y notas (opcional)</span>
          <span style={{ fontSize: 12, color: T.slate }}>{r.puntos ? `${r.llenas} de ${r.total} medidas escritas` : "Solo si quieres dejarlas escritas además de la imagen"}</span>
        </summary>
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
      </details>

      <details style={{ background: T.white, border: `1px solid ${B}`, borderRadius: 14, padding: "12px 18px", marginTop: 12 }}>
        <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: 14, color: T.ink }}>Historial de la base</summary>
        <div style={{ marginTop: 8, fontSize: 13, display: "flex", flexDirection: "column", gap: 4 }}>
          {[...(base.historial || [])].reverse().map((h, i) => <div key={i}><b>{fmtFecha(h.fecha)}</b> · {h.por || "—"} · {h.accion}</div>)}
        </div>
      </details>
    </div>
  );
}

function ModalNuevaBase({ T, B, campo, btn, bases, categorias, siluetas, copiarDe, inicial, subirImagen, onCrear, onAbrirExistente, onCerrar }) {
  const [cat, setCat] = useState(copiarDe?.categoria || inicial?.categoria || "");
  const [sil, setSil] = useState(inicial?.silueta || "");
  const [silNueva, setSilNueva] = useState("");
  const [imgs, setImgs] = useState([]); // vistas previas ya comprimidas; se suben al guardar
  const [leyendo, setLeyendo] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [error, setError] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const inputRef = useRef(null);
  const esNueva = sil === "__nueva__";
  const silElegida = esNueva ? silNueva.trim() : sil;
  const yaExiste = cat && silElegida ? existeBase(bases, cat, silElegida) : null;
  const completo = !!(cat && silElegida && (copiarDe || imgs.length) && !yaExiste);

  async function agregar(files) {
    const fs = Array.from(files || []).filter((f) => f && /^image\//.test(f.type));
    if (!fs.length) { setError("Solo se pueden subir imágenes."); return; }
    setError(""); setLeyendo(true);
    try {
      const urls = [];
      for (const f of fs) urls.push(await comprimirFoto(f));
      setImgs((a) => [...a, ...urls]);
    } catch (e) { setError("No se pudo leer una de las imágenes. Prueba con otra."); }
    finally { setLeyendo(false); }
  }
  // Pegar una captura (Ctrl+V) mientras la ventana está abierta.
  useEffect(() => {
    const alPegar = (e) => { const fs = Array.from(e.clipboardData?.files || []); if (fs.length) { e.preventDefault(); agregar(fs); } };
    document.addEventListener("paste", alPegar);
    return () => document.removeEventListener("paste", alPegar);
  });

  async function crear() {
    setError("");
    if (!cat) { setError("Elige la categoría."); return; }
    if (!sil) { setError("Elige la silueta."); return; }
    let silueta = sil;
    let siluetaNueva = "";
    if (esNueva) {
      const r = agregarSilueta(siluetas, silNueva);
      if (r.error) { setError(r.error); return; }
      silueta = r.nombre; siluetaNueva = r.nombre;
    }
    if (existeBase(bases, cat, silueta)) { setError(`Ya existe la base ${cat} · ${silueta}.`); return; }
    if (!copiarDe && !imgs.length) { setError("Sube al menos una imagen con las medidas."); return; }
    setTrabajando(true);
    try {
      const urls = [];
      for (const d of imgs) urls.push(await subirImagen(d));
      await onCrear({ categoria: cat, silueta, siluetaNueva, copiarDe: copiarDe || null, fotosMedidas: urls });
    } catch (e) { setError(`No se pudo crear la base. Revisa tu conexión e inténtalo de nuevo. (${e?.message || e})`); setTrabajando(false); }
  }
  const campoW = { ...campo, width: "100%" };
  const rot = { fontSize: 12, fontWeight: 700, color: T.slate, margin: "12px 0 4px" };
  return (
    <div role="dialog" aria-label="Nueva base" onClick={(e) => { if (e.target === e.currentTarget && !trabajando) onCerrar(); }} style={{ position: "fixed", inset: 0, zIndex: 1500, background: "rgba(26,26,46,0.55)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 16, overflowY: "auto" }}>
      <div style={{ background: T.white, borderRadius: 14, padding: 22, width: "100%", maxWidth: 520, boxShadow: "0 24px 80px rgba(26,26,46,0.25)", margin: "auto 0" }}>
        <div style={{ fontWeight: 800, fontSize: 17, color: T.ink }}>{copiarDe ? `Duplicar ${nombreBase(copiarDe)}` : "Nueva base"}</div>
        {copiarDe && <div style={{ fontSize: 12.5, color: T.slate, marginTop: 2 }}>Se copian las medidas escritas y las notas. Las imágenes de esta base nueva las puedes subir ahora o después.</div>}
        <div style={rot}>1. CATEGORÍA</div>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoría de la base" style={campoW}>
          <option value="">— Escoge la categoría —</option>
          {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {!categorias.length && <div style={{ fontSize: 12, color: T.amber, marginTop: 4 }}>No hay categorías. Créalas en Administración → Categorías.</div>}
        <div style={rot}>2. SILUETA</div>
        <select value={sil} onChange={(e) => setSil(e.target.value)} aria-label="Silueta de la base" style={campoW}>
          <option value="">— Escoge la silueta —</option>
          {siluetas.map((s) => <option key={s} value={s}>{s}</option>)}
          <option value="__nueva__">＋ Crear una silueta nueva…</option>
        </select>
        {esNueva && <input value={silNueva} onChange={(e) => setSilNueva(e.target.value)} placeholder="Nombre de la silueta nueva (ej. Boxy)" aria-label="Nombre de la silueta nueva" style={{ ...campoW, marginTop: 8 }} />}
        {yaExiste && (
          <div style={{ marginTop: 10, background: T.amberBg, color: T.amber, borderRadius: 10, padding: "8px 12px", fontSize: 13, fontWeight: 600 }}>
            Ya existe la base {nombreBase(yaExiste)}. Ábrela para agregarle imágenes. <button onClick={() => onAbrirExistente(yaExiste.id)} style={{ ...btn(), marginLeft: 6, padding: "3px 10px" }}>Abrirla</button>
          </div>
        )}
        <div style={rot}>3. IMAGEN CON LAS MEDIDAS{copiarDe ? " (opcional)" : ""}</div>
        <input ref={inputRef} type="file" accept="image/*" multiple style={{ display: "none" }} aria-label="Elegir imágenes con las medidas"
          onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ""; if (fs.length) agregar(fs); }} />
        <div role="button" tabIndex={0} aria-label="Subir imagen con las medidas"
          onClick={() => inputRef.current && inputRef.current.click()}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current && inputRef.current.click(); } }}
          onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }} onDragLeave={() => setArrastrando(false)}
          onDrop={(e) => { e.preventDefault(); setArrastrando(false); agregar(e.dataTransfer.files); }}
          style={{ border: `2px dashed ${arrastrando ? T.ink : "#b9b2a6"}`, background: arrastrando ? T.canvas : "#faf8f4", borderRadius: 12, padding: "20px 12px", textAlign: "center", color: T.slate, cursor: "pointer", fontSize: 13 }}>
          <div style={{ fontSize: 26 }}>{leyendo ? "⏳" : "📤"}</div>
          {leyendo ? "Preparando la imagen…" : <><b style={{ color: T.ink }}>Toca para subir</b>, arrastra o pega la imagen<br /><span style={{ fontSize: 12 }}>Puedes subir varias</span></>}
        </div>
        {imgs.length > 0 && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            {imgs.map((u, i) => (
              <div key={i} style={{ position: "relative" }}>
                <img src={u} alt={`Imagen ${i + 1}`} style={{ width: 100, height: 100, objectFit: "cover", borderRadius: 10, border: `1px solid ${B}`, background: T.canvas }} />
                <button aria-label={`Quitar imagen ${i + 1}`} onClick={() => setImgs((a) => a.filter((_, k) => k !== i))} style={{ position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: "50%", border: "none", background: "rgba(26,26,46,0.75)", color: "#fff", fontWeight: 800, cursor: "pointer" }}>×</button>
              </div>
            ))}
          </div>
        )}
        {error && <div style={{ marginTop: 10, background: T.coralBg, color: T.coral, borderRadius: 10, padding: "8px 12px", fontSize: 13, fontWeight: 600 }}>{error}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button onClick={onCerrar} disabled={trabajando} style={btn()}>Cancelar</button>
          <button disabled={!completo || trabajando || leyendo} onClick={crear} style={{ ...btn("p"), opacity: !completo || trabajando || leyendo ? 0.4 : 1 }}>{trabajando ? "Guardando…" : "Guardar base"}</button>
        </div>
      </div>
    </div>
  );
}

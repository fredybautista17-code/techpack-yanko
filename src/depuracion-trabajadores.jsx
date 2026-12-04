// ─── DEPURACIÓN DE TRABAJADORES ────────────────────────────────────────────────────────────────────────────────────
// (2026-12-04, a pedido de Fredy) Historial laboral por año y empresa (Indutex / Industrias Yanko) para certificaciones laborales.
// La persona que depura (p. ej. Xiomara) ve SOLO esta pantalla: confirma o corrige ingreso y retiro de cada período con su evidencia.
// El administrador sube la base de Contabilidad (Excel) y trae a los de ATLAS. Nunca se pisa lo que ya se confirmó. Lógica en depuracion-trabajadores-calculo.js.
// No muestra sueldos ni datos de contacto. Colección con prefijo nomina_ (las reglas de Firestore ya la bloquean al rol Cliente).
import React, { useState, useEffect, useMemo, useRef } from "react";
import { getFirestore, collection, onSnapshot, doc, setDoc, deleteDoc, writeBatch } from "firebase/firestore";
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import fbApp from "./firebase-init";
import { hoyBogotaISO } from "./talento-humano-calculo";
import {
  nombreEmpresa, normEmpresa, idPersona, aISO, fmtFecha, periodosDesdeFilas, revisarDesdeFilas, armarPersonas, planCarga, personasNuevasDesdeAtlas, indexarAtlas,
  fechasVigentes, aplicarRevision, confirmarPersona, resolverAviso, estadoPersona, ROTULO_ESTADO, filtrarPersonas, aniosDisponibles, lineaDeTiempo, traslados,
  filasHistorial, filasPorAnio, validarSoporte, rutaSoporte, escalaImagen, soportesDePeriodo, fmtTamano,
} from "./depuracion-trabajadores-calculo";

const db = getFirestore(fbApp);
const storage = getStorage(fbApp);
const COL = "nomina_depuracion_personas";
const COL_SOPORTES = "nomina_depuracion_soportes"; // un documento por foto/PDF adjunto (personaId + periodoClave); no lo toca ninguna recarga de la base
const COL_CARGAS = "nomina_depuracion_cargas";
const ANIO_ATLAS = 2026;
const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF", seam: "#C8B8A2",
  red: "#B23A48", redBg: "#FBE5E7", amber: "#8A6100", amberBg: "#FFF3CD", green: "#1D7A50", greenBg: "#E3F4EA", gris: "#EEEEF3",
  indutex: "#4B3A8C", indutexBg: "#EFEAF7", indutexBorde: "#CFC4EA", yanko: "#9A5B10", yankoBg: "#FBEFE3", yankoBorde: "#F0D3AC",
};
const campo = { height: 34, padding: "0 10px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 13, background: C.white, color: C.ink, boxSizing: "border-box", fontFamily: "inherit", width: "100%" };
const boton = (tipo) => ({ height: 34, padding: "0 14px", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", border: tipo === "claro" ? `1px solid ${C.border}` : "none", background: tipo === "verde" ? C.green : tipo === "oscuro" ? C.ink : C.white, color: tipo === "claro" ? C.ink : C.white });
const th = { padding: "7px 8px", fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.4, textAlign: "left", borderBottom: `2px solid ${C.border}` };
const td = { padding: "8px", fontSize: 13, color: C.ink, borderBottom: `1px solid ${C.border}`, verticalAlign: "top" };
const tarjeta = { background: C.white, border: `1px solid ${C.border}`, borderRadius: 12 };
const PILL = {
  por_revisar: { bg: C.redBg, fg: C.red }, pendiente: { bg: C.amberBg, fg: C.amber }, confirmado: { bg: C.greenBg, fg: C.green }, no_confirmado: { bg: C.gris, fg: C.slate },
};
const colorEmpresa = (e) => (e === "INDUTEX" ? { bg: C.indutexBg, fg: C.indutex, borde: C.indutexBorde } : { bg: C.yankoBg, fg: C.yanko, borde: C.yankoBorde });

function Pill({ est, texto }) {
  const c = PILL[est] || PILL.pendiente;
  return <span style={{ display: "inline-block", padding: "2px 9px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: c.bg, color: c.fg, whiteSpace: "nowrap", alignSelf: "center" }}>{texto || ROTULO_ESTADO[est]}</span>;
}

function useColeccion(nombre) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => onSnapshot(collection(db, nombre),
    (s) => { setLista(s.docs.map((d) => ({ id: d.id, ...d.data() }))); setError(""); },
    (e) => { console.error(`No se pudo leer ${nombre}:`, e); setLista([]); setError("No se pudo cargar la información. Revisa tu conexión y recarga la página."); }), [nombre]);
  return { lista, error };
}

// Reduce una foto (lado mayor 1800 px, JPEG) antes de subirla; el PDF y cualquier fallo dejan el archivo tal cual.
async function prepararArchivo(file) {
  const original = { blob: file, tipo: file.type || "application/octet-stream", nombre: file.name };
  if (!String(file.type).startsWith("image/")) return original;
  try {
    const bmp = await window.createImageBitmap(file);
    const { w, h } = escalaImagen(bmp.width, bmp.height, 1800);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d").drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.82));
    if (blob && blob.size < file.size) return { blob, tipo: "image/jpeg", nombre: String(file.name).replace(/\.\w+$/, "") + ".jpg" };
  } catch (e) { /* se sube el original */ }
  return original;
}

// Un período: lo que dice Contabilidad, lo que dice ATLAS y el dato correcto que escribe quien depura.
function EditorPeriodo({ p, atlas, ocupado, onGuardar, soportes = [], subiendo = false, onSubir, onQuitar }) {
  const [quitando, setQuitando] = useState("");
  const v = fechasVigentes(p);
  const r = p.revision || {};
  const [ingreso, setIngreso] = useState(v.ingreso);
  const [retiro, setRetiro] = useState(v.retiro);
  const [evidencia, setEvidencia] = useState(r.evidencia || "");
  const [nota, setNota] = useState(r.nota || "");
  const est = r.estado || "Pendiente";
  const hayAtlas = !!atlas && normEmpresa(atlas.empleador) === p.empresa;
  const deAtlas = String(p.fuentes || "").startsWith("ATLAS"); // período creado desde la ficha de ATLAS: no hay dato de Contabilidad
  const datos = (estado) => ({ estado, ingresoOk: ingreso, retiroOk: retiro, evidencia, nota });
  const ce = colorEmpresa(p.empresa);
  return (
    <div style={{ ...tarjeta, padding: 14, marginTop: 12, borderLeft: `4px solid ${ce.fg}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink }}>{nombreEmpresa(p.empresa)} · {p.primerAnio === p.ultimoAnio ? p.primerAnio : `${p.primerAnio} – ${p.ultimoAnio}`}</div>
        <Pill est={est === "Pendiente" ? "pendiente" : est === "No se pudo confirmar" ? "no_confirmado" : "confirmado"} texto={est} />
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
          <thead><tr><th style={th}>Dato</th><th style={th}>Contabilidad</th><th style={th}>ATLAS</th><th style={th}>Dato correcto</th></tr></thead>
          <tbody>
            <tr>
              <td style={td}>Ingreso</td>
              <td style={td}>{deAtlas ? "—" : fmtFecha(p.ingreso)}</td>
              <td style={td}>{hayAtlas ? fmtFecha(aISO(atlas.fechaIngreso)) : "—"}</td>
              <td style={td}><input type="date" value={ingreso} onChange={(e) => setIngreso(e.target.value)} style={{ ...campo, maxWidth: 160 }} aria-label="Fecha de ingreso correcta" /></td>
            </tr>
            <tr>
              <td style={td}>Retiro</td>
              <td style={td}>{deAtlas ? "—" : fmtFecha(p.retiro)}</td>
              <td style={td}>{hayAtlas ? fmtFecha(aISO(atlas.fechaRetiro)) : "—"}</td>
              <td style={td}><input type="date" value={retiro} onChange={(e) => setRetiro(e.target.value)} style={{ ...campo, maxWidth: 160 }} aria-label="Fecha de retiro correcta" /><div style={{ fontSize: 11, color: C.slate, marginTop: 3 }}>Déjalo vacío si sigue vinculado o no hay retiro.</div></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 12, color: C.slate, marginTop: 6 }}>
        {[p.formaPago && `Forma de pago: ${p.formaPago}`, p.area && `Área: ${p.area}`, p.cargo && `Cargo: ${p.cargo}`, p.fuentes && `Fuente: ${p.fuentes}`].filter(Boolean).join(" · ")}
        {p.observaciones ? <div style={{ marginTop: 2 }}>Nota de la base: {p.observaciones}</div> : null}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <input value={evidencia} onChange={(e) => setEvidencia(e.target.value)} placeholder="Fuente o evidencia (contrato, liquidación, planilla…)" style={{ ...campo, flex: "1 1 240px", width: "auto" }} />
        <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (obligatoria si no se pudo confirmar)" style={{ ...campo, flex: "1 1 240px", width: "auto" }} />
      </div>
      <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px dashed ${C.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <b style={{ fontSize: 12.5, color: C.ink }}>📎 Liquidaciones y soportes de este período ({soportes.length})</b>
          <label style={{ ...boton("claro"), display: "inline-flex", alignItems: "center", opacity: subiendo ? 0.6 : 1, cursor: subiendo ? "wait" : "pointer" }}>
            {subiendo ? "Subiendo…" : "Adjuntar liquidación (foto o PDF)"}
            <input type="file" accept="image/*,application/pdf" multiple hidden disabled={subiendo} onChange={(e) => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) onSubir(p, fs); }} />
          </label>
        </div>
        {soportes.map((s) => (
          <div key={s.id} style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8, fontSize: 12.5, color: C.slate, flexWrap: "wrap" }}>
            {String(s.tipo).startsWith("image/")
              ? <a href={s.url} target="_blank" rel="noopener noreferrer"><img src={s.url} alt={s.nombre} style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} /></a>
              : <span style={{ width: 44, height: 44, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6, background: C.canvas, fontSize: 20 }}>📄</span>}
            <span style={{ flex: "1 1 200px", minWidth: 0 }}>
              <a href={s.url} target="_blank" rel="noopener noreferrer" style={{ color: C.ink, fontWeight: 700, wordBreak: "break-all" }}>{s.nombre}</a>
              <div>{fmtTamano(s.tam)} · lo subió {s.subidoPor || "—"}{s.subidoEn ? ` el ${fmtFecha(String(s.subidoEn).slice(0, 10))}` : ""}</div>
            </span>
            {quitando === s.id
              ? <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                  <button type="button" style={{ ...boton("claro"), height: 28, fontSize: 12, color: C.red }} onClick={() => { setQuitando(""); onQuitar(s); }}>Sí, quitar</button>
                  <button type="button" style={{ ...boton("claro"), height: 28, fontSize: 12 }} onClick={() => setQuitando("")}>No</button>
                </span>
              : <button type="button" style={{ ...boton("claro"), height: 28, fontSize: 12 }} onClick={() => setQuitando(s.id)}>Quitar</button>}
          </div>
        ))}
        {!soportes.length && <div style={{ fontSize: 12, color: C.slate, marginTop: 6 }}>Sin adjuntos. Sube la foto o el PDF de la liquidación de este período; queda guardado aquí como evidencia.</div>}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, alignItems: "center" }}>
        <button type="button" disabled={ocupado} style={boton("verde")} onClick={() => onGuardar(p.clave, datos("Confirmado"))}>Confirmar período</button>
        <button type="button" disabled={ocupado} style={boton("claro")} onClick={() => onGuardar(p.clave, datos("Corregido"))}>Guardar corrección</button>
        <button type="button" disabled={ocupado} style={boton("claro")} onClick={() => onGuardar(p.clave, datos("No se pudo confirmar"))}>Marcar «no se pudo confirmar»</button>
        {r.por ? <span style={{ fontSize: 11.5, color: C.slate }}>Último cambio: {r.por}{r.cuando ? ` · ${fmtFecha(String(r.cuando).slice(0, 10))}` : ""}</span> : null}
      </div>
    </div>
  );
}

function Detalle({ d, atlas, ocupado, error, onGuardarPeriodo, onConfirmarPersona, onResolver, soportes = [], subiendoClave = "", onSubir, onQuitar }) {
  const linea = lineaDeTiempo(d);
  const tras = traslados(d);
  const est = estadoPersona(d);
  const avisos = (d.revisar || []).filter((r) => r.estado !== "Resuelto");
  const empresas = [...new Set((d.periodos || []).map((p) => p.empresa))];
  return (
    <div style={{ ...tarjeta, padding: "18px 20px", flex: "1 1 460px", minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ fontSize: 19, fontWeight: 800, color: C.ink }}>{d.nombre || "(sin nombre)"}</div>
        <Pill est={est} />
      </div>
      <div style={{ color: C.slate, fontSize: 12.5, margin: "2px 0 12px" }}>
        Cédula {d.cedula} · {empresas.length} {empresas.length === 1 ? "empresa" : "empresas"}
        {tras.map((t) => ` · traslado de ${nombreEmpresa(t.de)} a ${nombreEmpresa(t.a)} en ${t.anio}`).join("")}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {linea.map((x) => {
          const c = colorEmpresa(x.empresas[0]);
          const esAtlas = x.anio === ANIO_ATLAS && !!atlas;
          return (
            <div key={x.anio} style={{ minWidth: 86, flex: "1 1 86px", maxWidth: 150, borderRadius: 8, padding: "7px 6px", textAlign: "center", fontSize: 11.5, background: x.empresas.length ? c.bg : "#FAF8F5", color: x.empresas.length ? c.fg : "#8A8A9A", border: `1px ${esAtlas ? "dashed" : "solid"} ${x.empresas.length ? c.borde : C.border}` }}>
              <b style={{ display: "block", fontSize: 12.5 }}>{x.anio}</b>{x.empresas.length ? x.empresas.map(nombreEmpresa).join(" + ") : "Sin dato"}{esAtlas ? " · ATLAS" : ""}
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 11.5, color: C.slate, margin: "6px 0 10px" }}>Morado = Indutex · Naranja = Industrias Yanko · Borde punteado = el año 2026 también está en ATLAS</div>
      {atlas && (
        <div style={{ fontSize: 12.5, color: C.slate, background: C.canvas, borderRadius: 8, padding: "7px 10px", marginBottom: 10 }}>
          En ATLAS: {nombreEmpresa(normEmpresa(atlas.empleador))} · ingreso {fmtFecha(aISO(atlas.fechaIngreso))} · retiro {fmtFecha(aISO(atlas.fechaRetiro))}{atlas.tipoNomina ? ` · ${atlas.tipoNomina}` : ""}
          {atlas.continuaContrato && atlas.fechaInicioContinuidad ? ` · continuidad de contrato desde ${fmtFecha(aISO(atlas.fechaInicioContinuidad))}` : ""}
        </div>
      )}
      {avisos.map((r) => (
        <div key={r.id} style={{ background: C.amberBg, borderRadius: 8, padding: "8px 10px", margin: "8px 0", fontSize: 12.5, color: C.amber, display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span><b>Por revisar{r.anio ? ` (${r.anio}${r.empresa ? ` · ${nombreEmpresa(r.empresa)}` : ""})` : ""}:</b> {r.texto}</span>
          <button type="button" disabled={ocupado} style={{ ...boton("claro"), height: 28, fontSize: 12 }} onClick={() => onResolver(r.id)}>Ya lo revisé</button>
        </div>
      ))}
      {(d.periodos || []).map((p) => <EditorPeriodo key={`${d.id}|${p.clave}|${(p.revision && p.revision.cuando) || ""}|${(p.revision && p.revision.estado) || ""}`} p={p} atlas={atlas} ocupado={ocupado} onGuardar={onGuardarPeriodo} soportes={soportesDePeriodo(soportes, d.id, p.clave)} subiendo={subiendoClave === p.clave} onSubir={onSubir} onQuitar={onQuitar} />)}
      {error ? <div style={{ marginTop: 10, color: C.red, fontSize: 13, fontWeight: 700 }}>{error}</div> : null}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
        <button type="button" disabled={ocupado} style={boton("verde")} onClick={onConfirmarPersona}>Confirmar persona (todos los períodos)</button>
      </div>
      <div style={{ marginTop: 18, paddingTop: 12, borderTop: `1px solid ${C.border}`, fontSize: 12.5, color: C.slate }}>
        <b style={{ color: C.ink }}>Liquidaciones y soportes</b><br />
        Las liquidaciones de 2026 ya están en ATLAS (Nómina → Liquidación de Trabajador). Las liquidaciones antiguas (foto o PDF) se adjuntan dentro de cada período, con el botón «Adjuntar liquidación».
      </div>
    </div>
  );
}

export default function DepuracionTrabajadores({ currentUser, esAdmin = false, onVolver, onLogout }) {
  const { lista: personasRaw, error: errP } = useColeccion(COL);
  const { lista: trabajadores } = useColeccion("nomina_trabajadores");
  const { lista: soportes } = useColeccion(COL_SOPORTES);
  const [subiendoClave, setSubiendoClave] = useState("");
  const [filtros, setFiltros] = useState({ texto: "", anio: "", empresa: "", estado: "" });
  const [selId, setSelId] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [preview, setPreview] = useState(null); // { tipo, archivo, plan }
  const fileRef = useRef(null);
  const quien = currentUser?.name || currentUser?.username || "";

  const docs = useMemo(() => (personasRaw || []).filter((d) => d.periodos), [personasRaw]);
  const mapaDocs = useMemo(() => { const m = {}; docs.forEach((d) => { m[d.id] = d; }); return m; }, [docs]);
  const atlasPorId = useMemo(() => indexarAtlas(trabajadores || []), [trabajadores]);
  const lista = useMemo(() => filtrarPersonas(docs, filtros), [docs, filtros]);
  const anios = useMemo(() => aniosDisponibles(docs), [docs]);
  const conteo = useMemo(() => { const c = { por_revisar: 0, pendiente: 0, no_confirmado: 0, confirmado: 0 }; docs.forEach((d) => { c[estadoPersona(d)]++; }); return c; }, [docs]);
  const sel = mapaDocs[selId] || null;

  async function guardar(id, docObj) {
    setOcupado(true); setError("");
    try {
      const { id: _omitir, ...datos } = docObj;
      await setDoc(doc(db, COL, id), { ...datos, actualizadoPor: quien, actualizadoEn: new Date().toISOString() });
    } catch (e) {
      console.error(e); setError("No se pudo guardar. Revisa tu conexión e inténtalo otra vez.");
    }
    setOcupado(false);
  }
  const ahora = () => new Date().toISOString();
  // Adjuntar fotos / PDF de liquidaciones a un período (Storage + un documento por archivo).
  async function subirSoportes(periodo, archivos) {
    if (!sel) return;
    setSubiendoClave(periodo.clave); setError("");
    const fallos = [];
    for (const f of archivos) {
      const v = validarSoporte(f);
      if (!v.ok) { fallos.push(v.error); continue; }
      try {
        const prep = await prepararArchivo(f);
        const ruta = rutaSoporte(sel.cedula, prep.nombre, Date.now());
        const r = storageRef(storage, ruta);
        await uploadBytes(r, prep.blob, { contentType: prep.tipo });
        const url = await getDownloadURL(r);
        await setDoc(doc(collection(db, COL_SOPORTES)), {
          personaId: sel.id, cedula: sel.cedula, periodoClave: periodo.clave, empresa: periodo.empresa,
          nombre: f.name, tipo: prep.tipo, tam: prep.blob.size, ruta, url, subidoPor: quien, subidoEn: ahora(),
        });
      } catch (e) {
        console.error(e);
        fallos.push(`No se pudo subir «${f.name}». Revisa tu conexión; si sigue fallando, avisa al administrador (puede ser el permiso de Storage).`);
      }
    }
    if (fallos.length) setError(fallos.join(" "));
    setSubiendoClave("");
  }
  async function quitarSoporte(s) {
    setError("");
    try {
      try { await deleteObject(storageRef(storage, s.ruta)); } catch (e) { /* si el archivo ya no está, igual se quita el registro */ }
      await deleteDoc(doc(db, COL_SOPORTES, s.id));
    } catch (e) {
      console.error(e); setError("No se pudo quitar el adjunto. Inténtalo otra vez.");
    }
  }
  function guardarPeriodo(clave, datos) {
    const r = aplicarRevision(sel, clave, datos, quien, ahora());
    if (!r.ok) { setError(r.error); return; }
    guardar(sel.id, r.doc);
  }
  function confirmarTodo() {
    const r = confirmarPersona(sel, quien, ahora());
    if (!r.ok) { setError(r.error); return; }
    guardar(sel.id, r.doc);
  }
  const resolver = (idAviso) => guardar(sel.id, resolverAviso(sel, idAviso));

  async function leerExcel(e) {
    const archivo = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!archivo) return;
    setOcupado(true); setError(""); setAviso("");
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await archivo.arrayBuffer(), { type: "array", cellDates: false });
      const hoja = (...nombres) => { const n = wb.SheetNames.find((x) => nombres.includes(x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim())); return n ? XLSX.utils.sheet_to_json(wb.Sheets[n], { raw: true, defval: "" }) : null; };
      const filasP = hoja("periodos");
      if (!filasP) throw new Error("El archivo no tiene la hoja «Períodos». Sube el Excel «Base de trabajadores por período».");
      const periodos = periodosDesdeFilas(filasP);
      if (!periodos.length) throw new Error("La hoja «Períodos» no tiene filas con cédula, empresa y primer año.");
      const revisar = revisarDesdeFilas(hoja("por revisar") || []);
      setPreview({ tipo: "excel", archivo: archivo.name, plan: planCarga(mapaDocs, armarPersonas(periodos, revisar)) });
    } catch (err) {
      setError(err.message || String(err));
    }
    setOcupado(false);
  }
  function verAtlas() {
    setError(""); setAviso("");
    const nuevas = personasNuevasDesdeAtlas(trabajadores || [], ANIO_ATLAS, mapaDocs);
    const plan = planCarga(mapaDocs, nuevas);
    if (!plan.escribir.length) { setAviso(`Todos los trabajadores de ${ANIO_ATLAS} que hay en ATLAS ya están en la base.`); return; }
    setPreview({ tipo: "atlas", archivo: "", plan });
  }
  async function aplicarCarga() {
    if (!preview) return;
    setOcupado(true); setError("");
    try {
      const { escribir, resumen } = preview.plan;
      const meta = { actualizadoPor: quien, actualizadoEn: ahora() };
      for (let i = 0; i < escribir.length; i += 400) {
        const lote = writeBatch(db);
        escribir.slice(i, i + 400).forEach(({ id, doc: d }) => lote.set(doc(db, COL, id), { ...d, ...meta }));
        await lote.commit();
      }
      await setDoc(doc(collection(db, COL_CARGAS)), { tipo: preview.tipo, archivo: preview.archivo, por: quien, en: ahora(), resumen });
      setAviso(preview.tipo === "excel" ? `Base cargada: ${escribir.length} personas actualizadas.` : `Se agregaron ${escribir.length} trabajadores de ${ANIO_ATLAS} desde ATLAS.`);
      setPreview(null);
    } catch (err) {
      console.error(err); setError("No se pudo guardar la carga. No se cambió nada a medias que no se pueda repetir: vuelve a subir el archivo.");
    }
    setOcupado(false);
  }

  async function descargarExcel() {
    const XLSX = await import("xlsx-js-style");
    const cab = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { patternType: "solid", fgColor: { rgb: "1A1A2E" } }, alignment: { horizontal: "center" } };
    const hoja = (titulos, filas, anchos) => {
      const ws = XLSX.utils.aoa_to_sheet([titulos, ...filas]);
      titulos.forEach((_, c) => { ws[XLSX.utils.encode_cell({ r: 0, c })].s = cab; });
      ws["!cols"] = anchos.map((w) => ({ wch: w }));
      return ws;
    };
    const f = (iso) => (iso ? fmtFecha(iso) : "");
    const h = filasHistorial(docs).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)) || a.primerAnio - b.primerAnio);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, hoja(
      ["Cédula", "Nombre", "Empresa", "Primer año", "Último año", "Ingreso", "Retiro", "Estado de revisión", "Fuente o evidencia", "Nota", "Revisado por", "Fecha de revisión", "Fuentes de la base"],
      h.map((x) => [x.cedula, x.nombre, x.empresa, x.primerAnio, x.ultimoAnio, f(x.ingreso), f(x.retiro), x.estado, x.evidencia, x.nota, x.por, x.cuando ? fmtFecha(String(x.cuando).slice(0, 10)) : "", x.fuentes]),
      [14, 38, 18, 11, 11, 12, 12, 20, 30, 30, 18, 14, 40]), "Historial");
    XLSX.utils.book_append_sheet(wb, hoja(
      ["Año", "Empresa", "Cédula", "Nombre", "Ingreso", "Retiro", "Estado de revisión"],
      filasPorAnio(docs).map((x) => [x.anio, x.empresa, x.cedula, x.nombre, f(x.ingreso), f(x.retiro), x.estado]),
      [8, 18, 14, 38, 12, 12, 20]), "Por año");
    XLSX.writeFile(wb, `Historial_laboral_${hoyBogotaISO()}.xlsx`);
  }

  const iniciales = String(currentUser?.name || "U").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const chip = (est) => (
    <button key={est} type="button" onClick={() => setFiltros((f) => ({ ...f, estado: f.estado === est ? "" : est }))} style={{ border: `1px solid ${filtros.estado === est ? PILL[est].fg : C.border}`, background: filtros.estado === est ? PILL[est].bg : C.white, color: PILL[est].fg, borderRadius: 20, padding: "4px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
      {ROTULO_ESTADO[est]} · {conteo[est]}
    </button>
  );

  return (
    <div style={{ minHeight: "100vh", background: C.canvas, fontFamily: "'DM Sans', system-ui, sans-serif", color: C.ink }}>
      <div style={{ background: C.ink, color: C.white, padding: "12px 22px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 16 }}>🧹 Depuración de trabajadores</div>
          <div style={{ color: C.seam, fontSize: 12 }}>Historial laboral por año y empresa · para certificaciones laborales</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ width: 30, height: 30, borderRadius: "50%", background: C.seam, color: C.ink, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 800 }}>{iniciales}</span>
          <span style={{ fontSize: 12, fontWeight: 700 }}>{currentUser?.name}</span>
          {onVolver && <button type="button" onClick={onVolver} style={{ ...boton("claro"), background: "transparent", color: C.seam, border: `1px solid ${C.seam}`, height: 30 }}>← Volver</button>}
          {onLogout && <button type="button" onClick={onLogout} style={{ ...boton("claro"), background: "transparent", color: "#F2A39A", border: "1px solid #F2A39A", height: 30 }}>Cerrar sesión</button>}
        </div>
      </div>

      <div style={{ padding: "16px 22px" }}>
        {errP ? <div style={{ color: C.red, fontWeight: 700, marginBottom: 10 }}>{errP}</div> : null}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
          {["por_revisar", "pendiente", "no_confirmado", "confirmado"].map(chip)}
          <span style={{ flex: 1 }} />
          {esAdmin && <button type="button" disabled={ocupado} style={boton("oscuro")} onClick={() => fileRef.current && fileRef.current.click()}>📤 Subir base (Excel)</button>}
          {esAdmin && <button type="button" disabled={ocupado || trabajadores === null} style={boton("claro")} onClick={verAtlas}>Traer {ANIO_ATLAS} desde ATLAS</button>}
          <button type="button" disabled={!docs.length} style={boton("claro")} onClick={descargarExcel}>📥 Descargar Excel del historial</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" onChange={leerExcel} style={{ display: "none" }} />
        </div>
        {aviso ? <div style={{ background: C.greenBg, color: C.green, borderRadius: 8, padding: "8px 12px", fontSize: 13, fontWeight: 700, marginBottom: 12 }}>{aviso}</div> : null}
        {!sel && error ? <div style={{ color: C.red, fontSize: 13, fontWeight: 700, marginBottom: 10 }}>{error}</div> : null}

        {personasRaw !== null && !docs.length ? (
          <div style={{ ...tarjeta, padding: 24, textAlign: "center", color: C.slate }}>
            Todavía no hay personas cargadas.{esAdmin ? " Usa «Subir base (Excel)» con el archivo «Base de trabajadores por período», o «Traer 2026 desde ATLAS»." : " Pídele al administrador que cargue la base."}
          </div>
        ) : (
          <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
            <div style={{ ...tarjeta, flex: "0 0 340px", maxWidth: "100%" }}>
              <div style={{ padding: 12, display: "grid", gap: 8, borderBottom: `1px solid ${C.border}` }}>
                <input value={filtros.texto} onChange={(e) => setFiltros((f) => ({ ...f, texto: e.target.value }))} placeholder="Buscar por nombre o cédula" style={campo} aria-label="Buscar" />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <select value={filtros.anio} onChange={(e) => setFiltros((f) => ({ ...f, anio: e.target.value }))} style={campo} aria-label="Año"><option value="">Año: todos</option>{anios.map((a) => <option key={a} value={a}>{a}</option>)}</select>
                  <select value={filtros.empresa} onChange={(e) => setFiltros((f) => ({ ...f, empresa: e.target.value }))} style={campo} aria-label="Empresa"><option value="">Empresa: todas</option><option value="INDUTEX">Indutex</option><option value="YANKO">Industrias Yanko</option></select>
                </div>
                <div style={{ fontSize: 11.5, color: C.slate }}>{lista.length} de {docs.length} personas · primero las que hay que revisar</div>
              </div>
              <div style={{ maxHeight: 620, overflow: "auto" }}>
                {personasRaw === null ? <div style={{ padding: 14, color: C.slate }}>Cargando…</div> : null}
                {lista.map((d) => {
                  const est = estadoPersona(d);
                  const emp = [...new Set((d.periodos || []).map((p) => p.empresa))];
                  return (
                    <div key={d.id} onClick={() => { setSelId(d.id); setError(""); }} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") { setSelId(d.id); setError(""); } }}
                      style={{ padding: "10px 12px", borderBottom: `1px solid ${C.border}`, cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 8, background: d.id === selId ? "#EFEAF7" : C.white }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{d.nombre}</div>
                        <div style={{ color: C.slate, fontSize: 11.5, marginTop: 2 }}>{d.cedula} · {emp.map((e) => nombreEmpresa(e).replace("Industrias ", "")).join(" → ")} · {d.anioMin === d.anioMax ? d.anioMin : `${d.anioMin}–${d.anioMax}`}</div>
                      </div>
                      <Pill est={est} />
                    </div>
                  );
                })}
                {personasRaw !== null && !lista.length && docs.length ? <div style={{ padding: 14, color: C.slate, fontSize: 13 }}>Nadie coincide con esos filtros.</div> : null}
              </div>
            </div>
            {sel ? (
              <Detalle d={sel} atlas={atlasPorId[idPersona(sel.cedula)]} ocupado={ocupado} error={error} onGuardarPeriodo={guardarPeriodo} onConfirmarPersona={confirmarTodo} onResolver={resolver} soportes={soportes || []} subiendoClave={subiendoClave} onSubir={subirSoportes} onQuitar={quitarSoporte} />
            ) : (
              <div style={{ ...tarjeta, padding: 24, color: C.slate, flex: "1 1 460px" }}>Elige una persona de la lista para ver su historial por año y empresa.</div>
            )}
          </div>
        )}
      </div>

      {preview && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.55)", display: "grid", placeItems: "center", padding: 16, zIndex: 50 }}>
          <div style={{ ...tarjeta, padding: 22, maxWidth: 460, width: "100%" }}>
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 8 }}>{preview.tipo === "excel" ? "Subir base de Contabilidad" : `Traer ${ANIO_ATLAS} desde ATLAS`}</div>
            {preview.archivo ? <div style={{ fontSize: 12, color: C.slate, marginBottom: 8 }}>{preview.archivo}</div> : null}
            <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>
              Personas en el archivo: <b>{preview.plan.resumen.personas}</b><br />
              Personas nuevas: <b>{preview.plan.resumen.personasNuevas}</b><br />
              Personas con cambios: <b>{preview.plan.resumen.personasConCambios}</b> · sin cambios: <b>{preview.plan.resumen.sinCambios}</b><br />
              Períodos nuevos: <b>{preview.plan.resumen.periodosNuevos}</b> · actualizados: <b>{preview.plan.resumen.periodosActualizados}</b><br />
              Avisos «por revisar» nuevos: <b>{preview.plan.resumen.revisarNuevos}</b>
            </div>
            <div style={{ fontSize: 12, color: C.green, background: C.greenBg, borderRadius: 8, padding: "7px 10px", marginTop: 10 }}>Lo que ya se confirmó o corrigió no se toca: solo se actualizan los datos de la base y se agregan los nuevos.</div>
            {error ? <div style={{ color: C.red, fontSize: 13, fontWeight: 700, marginTop: 8 }}>{error}</div> : null}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
              <button type="button" disabled={ocupado} style={boton("claro")} onClick={() => setPreview(null)}>Cancelar</button>
              <button type="button" disabled={ocupado || !preview.plan.escribir.length} style={boton("verde")} onClick={aplicarCarga}>{ocupado ? "Guardando…" : "Confirmar carga"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── DEPURACIÓN DE TRABAJADORES ────────────────────────────────────────────────────────────────────────────────────
// (2026-12-04, a pedido de Fredy) Historial laboral por año y empresa (Indutex / Industrias Yanko) para certificaciones laborales.
// La persona que depura (p. ej. Xiomara) ve SOLO esta pantalla: confirma o corrige ingreso y retiro de cada período con su evidencia.
// El administrador sube la base de Contabilidad (Excel) y trae a los de ATLAS. Nunca se pisa lo que ya se confirmó. Lógica en depuracion-trabajadores-calculo.js.
// (2026-12-07) Además: agregar y separar períodos a mano, tipo de nómina por período (Fiscal / Fiscal Destajo / Destajo) y «Aprobar trabajador» (depuración terminada, bloqueada).
// (2026-12-07) La empresa y los años también se corrigen, SIN dañar la base: la corrección va en campos aparte (empresaOk, años derivados de las fechas), cada cambio queda en un registro
// y «↩ Volver al dato de la base» deshace solo esa corrección. Las tarjetas de año de arriba se pueden pulsar para ver solo los períodos de ese año.
// (2026-12-09) Avisos de fechas que no concuerdan (retiro antes del ingreso, períodos cruzados, hueco largo…): se calculan al leer, no cambian ningún dato; «Es correcto» queda registrado.
// (2026-12-09) Una persona con varias cédulas (ej. cédula y PPT): el sistema sugiere «¿es la misma persona?» y Xiomara las agrupa. Solo se agrupa la VISTA: cada cédula conserva sus períodos, adjuntos y aprobación.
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
  TIPOS_NOMINA, TIPO_SIN_DEFINIR, tipoVigente, cargoVigente, areaVigente, origenPeriodo, agregarPeriodo, separarPeriodo, quitarPeriodo, crucesPeriodo, etiquetaPeriodo,
  aprobarPersona, reabrirPersona, motivosSinAprobar, estaBloqueada, filasPorTipo,
  VINCULACIONES, VINCULO_APRENDIZ, vinculoMarcado, vinculoSugerido, vinculoVigente, esAprendiz, aprendizajeDe, tuvoAprendizaje, filasAprendices,
  EMPRESAS, tipoNominaDesdeTexto, empresaVigente, empresaCorregida, datoBase, tieneCorreccion, periodosConCorreccion, periodosDelAnio, aniosQueQuedanSinPeriodo, fechasDelAnio, revisarDelAnio, pendientesPorAnio, filasCambios,
  duracionTexto, textoArchivos, resumenConfirmado, cambiarEmpresaPeriodo, siguientePeriodoPendiente,
  inconsistenciasPersona, resumenFechas, etiquetasPorPeriodo, marcarFechaCorrecta, quitarMarcaFecha,
  estadoGrupo, principalDe, avisosDeMiembro, filasLista, candidatosMismaPersona, miembrosDeGrupo, docCombinado, agruparPersonas, desagruparPersonas, descartarSugerencia, marcarFechaGrupo, quitarMarcaGrupo, liquidacionesPorAnio, aniosQueFaltan,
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
  sena: "#0F6E6E", senaBg: "#DDF1EF", senaBorde: "#A9D9D4", blue: "#1F5FBF",
};
const campo = { height: 34, padding: "0 10px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 13, background: C.white, color: C.ink, boxSizing: "border-box", fontFamily: "inherit", width: "100%" };
const boton = (tipo) => ({ height: 34, padding: "0 14px", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", border: tipo === "claro" ? `1px solid ${C.border}` : "none", background: tipo === "verde" ? C.green : tipo === "oscuro" ? C.ink : C.white, color: tipo === "claro" ? C.ink : C.white });
const th = { padding: "7px 8px", fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.4, textAlign: "left", borderBottom: `2px solid ${C.border}` };
const td = { padding: "8px", fontSize: 13, color: C.ink, borderBottom: `1px solid ${C.border}`, verticalAlign: "top" };
const tarjeta = { background: C.white, border: `1px solid ${C.border}`, borderRadius: 12 };
const PILL = {
  por_revisar: { bg: C.redBg, fg: C.red }, pendiente: { bg: C.amberBg, fg: C.amber }, confirmado: { bg: C.greenBg, fg: C.green }, no_confirmado: { bg: C.gris, fg: C.slate },
  aprobado: { bg: "#BFE6D0", fg: "#0F5E3B" },
};
const COLOR_TIPO = {
  "Fiscal": { bg: "#E7EEFB", fg: "#2F5FB0" }, "Fiscal Destajo": { bg: "#DFF3F4", fg: "#0F7F86" }, "Destajo": { bg: "#F2E8F8", fg: "#8A4FA8" },
  "Prestación de Servicios": { bg: "#EEEEF3", fg: "#5A5A7A" }, "": { bg: C.redBg, fg: C.red },
};
// «Aprendiz SENA · ÁREA» (2026-12-12): marca de vinculación + el área donde estaba. `sugerido` = viene solo del cargo, falta confirmarlo.
function AprendizTag({ areas = [], sugerido = false, luegoEmpleado = false, titulo = "" }) {
  return (
    <span title={titulo || (sugerido ? "Sugerido porque el cargo dice «aprendiz» o «SENA»: se confirma al guardar el período" : "Fue aprendiz SENA")} style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "1px 8px", borderRadius: 8, fontSize: 11, fontWeight: 800, background: C.senaBg, color: C.sena, border: `1px solid ${C.senaBorde}`, whiteSpace: "nowrap" }}>
      Aprendiz SENA{sugerido ? " (sugerido)" : ""}
      {areas.map((a) => <span key={a} style={{ background: C.sena, color: "#fff", borderRadius: 5, padding: "0 6px", fontSize: 10.5 }}>{a}</span>)}
      {luegoEmpleado ? <span style={{ fontWeight: 600, color: C.slate }}>→ luego empleado</span> : null}
    </span>
  );
}
function TipoTag({ tipo }) {
  const c = COLOR_TIPO[tipo] || COLOR_TIPO[""];
  return <span style={{ display: "inline-block", padding: "1px 8px", borderRadius: 6, fontSize: 11, fontWeight: 800, background: c.bg, color: c.fg, whiteSpace: "nowrap" }}>{tipo || "Sin definir"}</span>;
}
const tiposDe = (d) => [...new Set((d.periodos || []).map((p) => tipoVigente(p)))].sort((a, b) => (TIPOS_NOMINA.indexOf(a) + 1 || 99) - (TIPOS_NOMINA.indexOf(b) + 1 || 99));
const colorEmpresa = (e) => (e === "INDUTEX" ? { bg: C.indutexBg, fg: C.indutex, borde: C.indutexBorde } : { bg: C.yankoBg, fg: C.yanko, borde: C.yankoBorde });

function Pill({ est, texto }) {
  const c = PILL[est] || PILL.pendiente;
  return <span style={{ display: "inline-block", padding: "2px 9px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: c.bg, color: c.fg, whiteSpace: "nowrap", alignSelf: "center" }}>{texto || (est === "aprobado" ? "✓ " : "") + ROTULO_ESTADO[est]}</span>;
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

// Un período. (2026-12-09, a pedido de Xiomara) El título muestra la empresa y las fechas que valen (no los años de los archivos de Contabilidad).
// Pendiente: tabla para confirmar (dice Contabilidad / dice ATLAS / dato correcto). Confirmado o aprobado: ficha limpia con solo los datos confirmados;
// «Ver de dónde salió cada dato» abre la comparación con Contabilidad y ATLAS.
function EditorPeriodo({ p, atlas, ocupado, onGuardar, soportes = [], subiendo = false, onSubir, onQuitar, bloqueado = false, onSeparar, onQuitarPeriodo, onCambiarEmpresa, etiquetas = [], cedula = "", aniosPerdidos = null, onAgregarSiguiente = null }) {
  const [quitando, setQuitando] = useState("");
  const [quitandoPeriodo, setQuitandoPeriodo] = useState(false);
  const [editando, setEditando] = useState(false);
  const [verOrigen, setVerOrigen] = useState(false);
  const [cambiandoEmpresa, setCambiandoEmpresa] = useState(false);
  const [empresaNueva, setEmpresaNueva] = useState(empresaVigente(p));
  const [empresa, setEmpresa] = useState(empresaVigente(p));
  const [tipo, setTipo] = useState(tipoVigente(p));
  const [area, setArea] = useState(areaVigente(p));
  const [cargo, setCargo] = useState(cargoVigente(p));
  // Vinculación: lo marcado; si no hay marca y el cargo dice «aprendiz»/«SENA», parte sugerida como «Aprendiz SENA» (se confirma al guardar).
  const [vinculo, setVinculo] = useState(vinculoMarcado(p) || (vinculoSugerido(p) ? VINCULO_APRENDIZ : ""));
  const v = fechasVigentes(p);
  const r = p.revision || {};
  const [ingreso, setIngreso] = useState(v.ingreso);
  const [retiro, setRetiro] = useState(v.retiro);
  const [evidencia, setEvidencia] = useState(r.evidencia || "");
  const [nota, setNota] = useState(r.nota || "");
  const est = r.estado || "Pendiente";
  const confirmado = est === "Confirmado" || est === "Corregido";
  const verFicha = confirmado && !editando;
  const hayAtlas = !!atlas && normEmpresa(atlas.empleador) === empresaVigente(p);
  const bs = datoBase(p); // lo que dijo Contabilidad (si el período se separó, la copia guardada): nunca se modifica
  const deAtlas = String(p.fuentes || "").startsWith("ATLAS") || (!!p.origen && !p.baseOriginal); // período creado desde ATLAS, agregado o separado a mano: no hay dato de Contabilidad
  const esBase = !p.origen || !!p.baseOriginal; // solo estos se comparan contra la base para marcar lo corregido
  const corrEmpresa = esBase && empresaCorregida(p);
  const corrTipo = esBase && tipoVigente(p) !== tipoNominaDesdeTexto(bs.formaPago);
  const corrArea = esBase && areaVigente(p) !== String(bs.area || "").trim();
  const corrCargo = esBase && cargoVigente(p) !== String(bs.cargo || "").trim();
  const log = p.historialCambios || [];
  const datos = (estado) => ({ estado, ingresoOk: ingreso, retiroOk: retiro, evidencia, nota, empresa, tipoNomina: tipo, area, cargo, vinculo });
  // «↩ Volver al dato de la base»: guarda lo ya guardado tal cual, salvo ese campo, que vuelve a lo que dijo Contabilidad (y queda en el registro).
  const volverBase = (campoClave, valor) => onGuardar(p.clave, { estado: est, ingresoOk: v.ingreso, retiroOk: v.retiro, evidencia: r.evidencia || "", nota: r.nota || "", empresa: empresaVigente(p), tipoNomina: tipoVigente(p), area: areaVigente(p), cargo: cargoVigente(p), [campoClave]: valor });
  const botonVolver = (campoClave, valor) => {
    if (campoClave !== "empresa" && est === "Pendiente") return null;
    const accion = campoClave === "empresa" ? () => onCambiarEmpresa(p.clave, "") : () => volverBase(campoClave, valor);
    return (
      <button type="button" disabled={ocupado || bloqueado} onClick={accion} title="Borra solo esta corrección; el período recupera lo que dice Contabilidad" style={{ display: "block", marginTop: 4, border: `1px dashed ${C.indutex}`, background: "transparent", color: C.indutex, borderRadius: 7, padding: "2px 8px", fontSize: 11.5, fontWeight: 700, cursor: ocupado || bloqueado ? "not-allowed" : "pointer", fontFamily: "inherit" }}>↩ Volver al dato de la base</button>
    );
  };
  const celdaCorr = (corr) => (corr ? { ...td, background: C.amberBg } : td);
  const tachado = (corr, txtV) => (corr ? <span style={{ textDecoration: "line-through", color: C.slate }}>{txtV}</span> : txtV);
  const deshabilitado = ocupado || bloqueado;
  const guardar = (estado) => onGuardar(p.clave, datos(estado));
  // Mientras se edita: si lo escrito dejaría años sin ningún período, una línea lo dice (no bloquea; al guardar queda anotado en el registro de cambios).
  const perdidosVivo = !verFicha && !bloqueado && aniosPerdidos ? aniosPerdidos(datos("Confirmado")) : [];
  const listaAnios = (a) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} y ${a[a.length - 1]}` : String(a[0]));
  const origen = origenPeriodo(p);
  const ce = colorEmpresa(empresaVigente(p));
  const ingresoV = v.ingreso, retiroV = v.retiro;
  const duracion = confirmado && ingresoV ? duracionTexto(ingresoV, retiroV || hoyBogotaISO()) : "";
  const fechasTitulo = ingresoV
    ? `${fmtFecha(ingresoV)} → ${retiroV ? fmtFecha(retiroV) : (verFicha ? "Sigue vinculado" : "sin retiro")}`
    : `Sin fecha de ingreso${retiroV ? ` → ${fmtFecha(retiroV)}` : ""}`;
  const lineaGris = p.origen ? origen : (String(p.fuentes || "").startsWith("ATLAS") ? "Viene de ATLAS (ficha del trabajador)" : textoArchivos(p));
  const cajas = [
    { t: "Empresa", v: nombreEmpresa(empresaVigente(p)), nota: corrEmpresa ? `La base decía ${nombreEmpresa(bs.empresa)}` : "" },
    { t: "Ingreso", v: ingresoV ? fmtFecha(ingresoV) : "Sin fecha", nota: esBase && ingresoV !== (bs.ingreso || "") ? (bs.ingreso ? `La base decía ${fmtFecha(bs.ingreso)}` : "La base no tenía fecha") : "" },
    { t: "Retiro", v: retiroV ? fmtFecha(retiroV) : "Sigue vinculado", nota: esBase && retiroV !== (bs.retiro || "") ? (bs.retiro ? `La base decía ${fmtFecha(bs.retiro)}` : "La base no tenía retiro") : "" },
    { t: "Tipo de nómina", v: tipoVigente(p) || "Sin definir", nota: corrTipo ? `La base decía ${bs.formaPago || "—"}` : "" },
    { t: "Vinculación", v: vinculoVigente(p), nota: vinculoSugerido(p) ? "Sugerido por el cargo: confírmalo al guardar" : "" },
    { t: "Área", v: areaVigente(p) || "—", nota: corrArea ? `La base decía ${bs.area || "—"}` : "" },
    { t: "Cargo", v: cargoVigente(p) || "—", nota: corrCargo ? `La base decía ${bs.cargo || "—"}` : "" },
  ];
  const filasOrigen = [
    ["Empresa", deAtlas ? "—" : nombreEmpresa(bs.empresa), atlas ? nombreEmpresa(normEmpresa(atlas.empleador)) : "—", nombreEmpresa(empresaVigente(p))],
    ["Ingreso", deAtlas ? "—" : fmtFecha(bs.ingreso), hayAtlas ? fmtFecha(aISO(atlas.fechaIngreso)) : "—", ingresoV ? fmtFecha(ingresoV) : "—"],
    ["Retiro", deAtlas ? "—" : fmtFecha(bs.retiro), hayAtlas ? fmtFecha(aISO(atlas.fechaRetiro)) : "—", retiroV ? fmtFecha(retiroV) : "Sigue vinculado"],
    ["Tipo de nómina", deAtlas ? "—" : (bs.formaPago || "—"), hayAtlas ? (atlas.tipoNomina || "—") : "—", tipoVigente(p) || "Sin definir"],
    ["Vinculación", "—", "—", vinculoVigente(p)],
    ["Área", deAtlas ? "—" : (bs.area || "—"), hayAtlas ? (atlas.area || "—") : "—", areaVigente(p) || "—"],
    ["Cargo", deAtlas ? "—" : (bs.cargo || "—"), hayAtlas ? (atlas.zona || atlas.cargo || "—") : "—", cargoVigente(p) || "—"],
  ];
  return (
    <div style={{ ...tarjeta, padding: 14, marginTop: 12, borderLeft: `4px solid ${ce.fg}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: C.ink, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ background: ce.bg, color: ce.fg, borderRadius: 8, padding: "3px 11px", fontSize: 14, fontWeight: 800 }}>{nombreEmpresa(empresaVigente(p))}</span>
          <span style={{ fontSize: 15, fontWeight: 700 }}>{fechasTitulo}</span>
          {duracion ? <span style={{ fontSize: 12.5, color: C.slate, fontWeight: 400 }}>· {duracion}</span> : null}
          {verFicha ? <TipoTag tipo={tipoVigente(p)} /> : null}
          {esAprendiz(p) ? <AprendizTag areas={areaVigente(p) ? [areaVigente(p)] : []} sugerido={vinculoSugerido(p)} /> : null}
          {corrEmpresa ? <span style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 10px", borderRadius: 20, background: C.yankoBg, color: C.yanko }}>Empresa corregida</span> : null}
          {p.origen ? <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 8px", borderRadius: 20, background: C.indutexBg, color: C.indutex }}>{origen}</span> : null}
          {cedula ? <span title="Cédula a la que pertenece este período" style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 9px", borderRadius: 6, border: `1px solid ${C.border}`, background: C.canvas, color: C.ink }}>cédula {cedula}</span> : null}
          {etiquetas.map((e) => <span key={e.texto} title="Aviso de fechas: mira el cuadro «Fechas que no concuerdan» arriba" style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 10px", borderRadius: 20, background: e.gravedad === "error" ? C.redBg : C.amberBg, color: e.gravedad === "error" ? C.red : C.amber }}>⚠ {e.texto}</span>)}
          {!verFicha && !confirmado && !bloqueado ? (
            <button type="button" disabled={ocupado} onClick={() => { setEmpresaNueva(empresaVigente(p)); setCambiandoEmpresa((x) => !x); }} style={{ border: `1px dashed ${C.indutex}`, background: "transparent", color: C.indutex, borderRadius: 7, padding: "2px 9px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>¿No es esta empresa? Cambiar</button>
          ) : null}
        </div>
        <Pill est={confirmado ? "confirmado" : est === "No se pudo confirmar" ? "no_confirmado" : ingresoV ? "pendiente" : "por_revisar"} texto={confirmado ? est : est === "No se pudo confirmar" ? est : ingresoV ? "Pendiente por confirmar" : "Falta el ingreso"} />
      </div>
      {cambiandoEmpresa ? (
        <div style={{ ...tarjeta, padding: "12px 14px", marginTop: 8, maxWidth: 420, boxShadow: "0 6px 18px rgba(0,0,0,0.14)" }} role="dialog" aria-label="Cambiar empresa">
          <b style={{ fontSize: 13, color: C.ink }}>¿En qué empresa trabajó en este período?</b>
          {Object.keys(EMPRESAS).map((k) => (
            <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", padding: "5px 0", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              <input type="radio" name={`emp-${p.clave}`} checked={empresaNueva === k} onChange={() => setEmpresaNueva(k)} />
              {EMPRESAS[k]}{!deAtlas && k === bs.empresa ? <span style={{ fontWeight: 400, color: C.slate }}> (dice Contabilidad)</span> : null}
            </label>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" disabled={ocupado} style={boton("oscuro")} onClick={() => { setCambiandoEmpresa(false); onCambiarEmpresa(p.clave, empresaNueva); }}>Cambiar empresa</button>
            <button type="button" style={boton("claro")} onClick={() => setCambiandoEmpresa(false)}>Cancelar</button>
          </div>
        </div>
      ) : null}
      {!verFicha && lineaGris ? <div style={{ fontSize: 12, color: C.slate, marginTop: 5, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>{lineaGris}{!confirmado ? <TipoTag tipo={tipoVigente(p)} /> : null}</div> : null}
      {!verFicha && corrEmpresa ? (
        <div style={{ fontSize: 12, color: C.slate, marginTop: 4 }}>
          Contabilidad decía: {nombreEmpresa(bs.empresa)} · <button type="button" disabled={deshabilitado} onClick={() => onCambiarEmpresa(p.clave, "")} style={{ border: "none", background: "transparent", color: C.indutex, fontWeight: 700, textDecoration: "underline", cursor: deshabilitado ? "not-allowed" : "pointer", fontFamily: "inherit", fontSize: 12, padding: 0 }}>↩ Volver a lo que decía Contabilidad</button>
        </div>
      ) : null}
      {verFicha ? (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, marginTop: 12 }}>
            {cajas.map((c) => (
              <div key={c.t} style={{ background: C.canvas, borderRadius: 9, padding: "8px 12px", fontSize: 14, fontWeight: 700 }}>
                <span style={{ display: "block", fontSize: 10.5, fontWeight: 700, color: C.slate, textTransform: "uppercase", letterSpacing: 0.5 }}>{c.t}</span>
                {c.v} <span style={{ color: C.green }}>✓</span>
                {c.nota ? <div style={{ fontSize: 11.5, fontWeight: 400, color: C.amber, marginTop: 2 }}>{c.nota}</div> : null}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginTop: 12, fontSize: 12.5, color: C.slate }}>
            <span>Evidencia: <b style={{ color: C.ink }}>{r.evidencia || "—"}</b></span>
            {r.nota ? <span>Nota: <b style={{ color: C.ink }}>{r.nota}</b></span> : null}
            {r.por ? <span>{est} por {r.por}{r.cuando ? ` · ${fmtFecha(String(r.cuando).slice(0, 10))}` : ""}</span> : null}
            <span>📎 {soportes.length} {soportes.length === 1 ? "adjunto" : "adjuntos"}</span>
            <span>🕘 {log.length} {log.length === 1 ? "cambio" : "cambios"}</span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12, alignItems: "center" }}>
            {!bloqueado ? <button type="button" disabled={ocupado} style={boton("claro")} onClick={() => setEditando(true)}>✏ Corregir este período</button> : <span style={{ fontSize: 12.5, color: C.slate }}>🔒 Bloqueado: el trabajador está aprobado.</span>}
            {!bloqueado ? <button type="button" disabled={ocupado} style={boton("claro")} onClick={() => onSeparar(p)} title="Úsalo cuando la base juntó dos ingresos en un solo período">✂ Separar en dos períodos</button> : null}
            <button type="button" onClick={() => setVerOrigen((x) => !x)} style={{ border: "none", background: "transparent", color: C.indutex, fontWeight: 700, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>{verOrigen ? "Ocultar de dónde salió cada dato" : "Ver de dónde salió cada dato"}</button>
          </div>
          {verOrigen ? (
            <div style={{ marginTop: 10, border: `1px dashed ${C.border}`, borderRadius: 10, padding: "10px 12px", background: C.canvas }}>
              <b style={{ fontSize: 12.5, color: C.ink }}>De dónde salió cada dato</b>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 4 }}>
                  <thead><tr><th style={th}>Dato</th><th style={th}>Lo que decía Contabilidad</th><th style={th}>Lo que dice ATLAS</th><th style={th}>Dato confirmado</th></tr></thead>
                  <tbody>{filasOrigen.map((f) => <tr key={f[0]}><td style={td}>{f[0]}</td><td style={td}>{f[1]}</td><td style={td}>{f[2]}</td><td style={td}><b>{f[3]}</b></td></tr>)}</tbody>
                </table>
              </div>
              <div style={{ fontSize: 11.5, color: C.slate, marginTop: 4 }}>Es solo para consultar. La base de Contabilidad nunca se modifica.</div>
            </div>
          ) : null}
        </>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
            <thead><tr><th style={th}>Dato</th><th style={th}>Dice Contabilidad</th><th style={th}>Dice ATLAS</th><th style={th}>Escribe el dato correcto</th></tr></thead>
            <tbody>
              <tr>
                <td style={td}>Empresa</td>
                <td style={td}>{deAtlas ? "—" : tachado(corrEmpresa, nombreEmpresa(bs.empresa))}</td>
                <td style={td}>{atlas ? nombreEmpresa(normEmpresa(atlas.empleador)) : "—"}</td>
                <td style={celdaCorr(corrEmpresa)}>
                  <select value={empresa} disabled={bloqueado} onChange={(e) => setEmpresa(e.target.value)} style={{ ...campo, maxWidth: 220 }} aria-label="Empresa correcta">
                    {Object.keys(EMPRESAS).map((k) => <option key={k} value={k}>{EMPRESAS[k]}</option>)}
                  </select>
                  {corrEmpresa ? botonVolver("empresa", "") : null}
                </td>
              </tr>
              <tr>
                <td style={td}>Ingreso</td>
                <td style={td}>{deAtlas ? "—" : fmtFecha(bs.ingreso)}</td>
                <td style={td}>{hayAtlas ? fmtFecha(aISO(atlas.fechaIngreso)) : "—"}</td>
                <td style={td}><input type="date" value={ingreso} onChange={(e) => setIngreso(e.target.value)} style={{ ...campo, maxWidth: 160 }} aria-label="Fecha de ingreso correcta" disabled={bloqueado} /></td>
              </tr>
              <tr>
                <td style={td}>Retiro</td>
                <td style={td}>{deAtlas ? "—" : fmtFecha(bs.retiro)}</td>
                <td style={td}>{hayAtlas ? fmtFecha(aISO(atlas.fechaRetiro)) : "—"}</td>
                <td style={td}><input type="date" value={retiro} onChange={(e) => setRetiro(e.target.value)} style={{ ...campo, maxWidth: 160 }} aria-label="Fecha de retiro correcta" disabled={bloqueado} /><div style={{ fontSize: 11, color: C.slate, marginTop: 3 }}>Déjalo vacío si tiene contrato indefinido: sigue vinculado y se cuenta año tras año.</div></td>
              </tr>
              <tr>
                <td style={td}>Tipo de nómina</td>
                <td style={td}>{deAtlas ? "—" : (bs.formaPago || "—")}</td>
                <td style={td}>{hayAtlas ? (atlas.tipoNomina || "—") : "—"}</td>
                <td style={celdaCorr(corrTipo)}>
                  <select value={tipo} disabled={bloqueado} onChange={(e) => setTipo(e.target.value)} style={{ ...campo, maxWidth: 220 }} aria-label="Tipo de nómina correcto">
                    <option value="">Sin definir</option>
                    {TIPOS_NOMINA.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  {corrTipo ? botonVolver("tipoNomina", "") : null}
                </td>
              </tr>
              <tr>
                <td style={td}><b>Vinculación</b></td>
                <td style={td}>—</td>
                <td style={td}>—</td>
                <td style={{ ...td, background: vinculo === VINCULO_APRENDIZ ? C.senaBg : undefined }}>
                  <select value={vinculo} disabled={bloqueado} onChange={(e) => setVinculo(e.target.value)} style={{ ...campo, maxWidth: 220 }} aria-label="Vinculación correcta">
                    <option value="">Sin marcar (empleado)</option>
                    {VINCULACIONES.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                  {vinculoSugerido(p) && vinculo === VINCULO_APRENDIZ ? <div style={{ fontSize: 11.5, color: C.sena, marginTop: 4 }}>💡 Sugerido porque el cargo dice «aprendiz» o «SENA». Confírmalo o cámbialo.</div> : null}
                  {vinculo === VINCULO_APRENDIZ && !String(area || "").trim() ? <div style={{ fontSize: 11.5, color: C.red, fontWeight: 700, marginTop: 4 }}>Escribe abajo el área donde estaba.</div> : null}
                </td>
              </tr>
              <tr>
                <td style={td}>Área</td>
                <td style={td}>{deAtlas ? "—" : (bs.area || "—")}</td>
                <td style={td}>{hayAtlas ? (atlas.area || "—") : "—"}</td>
                <td style={celdaCorr(corrArea)}><input value={area} disabled={bloqueado} onChange={(e) => setArea(e.target.value)} style={{ ...campo, maxWidth: 260 }} aria-label="Área correcta" />{corrArea ? botonVolver("area", null) : null}</td>
              </tr>
              <tr>
                <td style={td}>Cargo</td>
                <td style={td}>{deAtlas ? "—" : (bs.cargo || "—")}</td>
                <td style={td}>{hayAtlas ? (atlas.zona || atlas.cargo || "—") : "—"}</td>
                <td style={celdaCorr(corrCargo)}><input value={cargo} disabled={bloqueado} onChange={(e) => setCargo(e.target.value)} style={{ ...campo, maxWidth: 260 }} aria-label="Cargo correcto" />{corrCargo ? botonVolver("cargo", null) : null}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {!verFicha ? (
        <div style={{ fontSize: 12, color: C.slate, marginTop: 6 }}>
          {[p.fuentes && `Fuente: ${p.fuentes}`].filter(Boolean).join(" · ")}
          {p.observaciones ? <div style={{ marginTop: 2 }}>Nota de la base: {p.observaciones}</div> : null}
        </div>
      ) : null}
      {!verFicha ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          <input value={evidencia} disabled={bloqueado} onChange={(e) => setEvidencia(e.target.value)} placeholder="Fuente o evidencia (contrato, liquidación, planilla…)" style={{ ...campo, flex: "1 1 240px", width: "auto" }} />
          <input value={nota} disabled={bloqueado} onChange={(e) => setNota(e.target.value)} placeholder="Nota (obligatoria si no se pudo confirmar)" style={{ ...campo, flex: "1 1 240px", width: "auto" }} />
        </div>
      ) : null}
      {log.length ? (
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer", fontSize: 12.5, fontWeight: 700, color: C.ink }}>🕘 Registro de cambios de este período ({log.length})</summary>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 6 }}>
              <thead><tr><th style={th}>Cuándo</th><th style={th}>Quién</th><th style={th}>Campo</th><th style={th}>Antes</th><th style={th}>Después</th></tr></thead>
              <tbody>
                {[...log].reverse().map((c, i) => (
                  <tr key={`${c.cuando}|${c.campo}|${i}`}>
                    <td style={{ ...td, whiteSpace: "nowrap", color: C.slate }}>{c.cuando ? `${fmtFecha(String(c.cuando).slice(0, 10))} ${String(c.cuando).slice(11, 16)}`.trim() : "—"}</td>
                    <td style={td}>{c.por || "—"}</td>
                    <td style={td}>{c.campo}</td>
                    <td style={td}>{c.antes}</td>
                    <td style={td}><b>{c.despues}</b>{c.marca ? <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 20, background: C.amberBg, color: C.amber, whiteSpace: "nowrap" }}>{c.marca}</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ fontSize: 11, color: C.slate, marginTop: 4 }}>El registro solo se agrega: no se borra ni se edita.</div>
          </div>
        </details>
      ) : null}
      <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px dashed ${C.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <b style={{ fontSize: 12.5, color: C.ink }}>📎 Liquidaciones y soportes de este período ({soportes.length})</b>
          <label style={{ ...boton("claro"), display: "inline-flex", alignItems: "center", opacity: subiendo || bloqueado ? 0.6 : 1, cursor: subiendo ? "wait" : bloqueado ? "not-allowed" : "pointer" }}>
            {subiendo ? "Subiendo…" : "Adjuntar liquidación (foto o PDF)"}
            <input type="file" accept="image/*,application/pdf" multiple hidden disabled={subiendo || bloqueado} onChange={(e) => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) onSubir(p, fs); }} />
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
              : <button type="button" disabled={bloqueado} style={{ ...boton("claro"), height: 28, fontSize: 12 }} onClick={() => setQuitando(s.id)}>Quitar</button>}
          </div>
        ))}
        {!soportes.length && <div style={{ fontSize: 12, color: C.slate, marginTop: 6 }}>Sin adjuntos. Sube la foto o el PDF de la liquidación de este período; queda guardado aquí como evidencia.</div>}
      </div>
      {perdidosVivo.length ? (
        <div role="status" style={{ background: C.amberBg, color: C.amber, borderRadius: 10, padding: "9px 12px", marginTop: 10, fontSize: 13, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <span>Con este cambio quedan <b>sin período {listaAnios(perdidosVivo)}</b>. Si el trabajador volvió a entrar, agrega el siguiente período. Si de verdad se retiró, confirma: queda anotado en el registro de cambios.</span>
          {onAgregarSiguiente ? <button type="button" disabled={deshabilitado} style={boton("claro")} onClick={() => onAgregarSiguiente({ empresa, tipoNomina: TIPOS_NOMINA.includes(tipo) ? tipo : "" })}>➕ Agregar el siguiente período</button> : null}
        </div>
      ) : null}
      {!verFicha ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, alignItems: "center" }}>
          <button type="button" disabled={deshabilitado} style={boton("verde")} onClick={() => guardar("Confirmado")}>Confirmar período</button>
          <button type="button" disabled={deshabilitado} style={boton("claro")} onClick={() => guardar("Corregido")}>Guardar corrección</button>
          <button type="button" disabled={deshabilitado} style={boton("claro")} onClick={() => onGuardar(p.clave, datos("No se pudo confirmar"))}>Marcar «no se pudo confirmar»</button>
          <button type="button" disabled={deshabilitado} style={boton("claro")} onClick={() => onSeparar(p)} title="Úsalo cuando la base juntó dos ingresos en un solo período">✂ Separar en dos períodos</button>
          {editando ? <button type="button" style={boton("claro")} onClick={() => setEditando(false)}>Cancelar</button> : null}
          {p.creado ? (quitandoPeriodo
            ? <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                <button type="button" disabled={deshabilitado} style={{ ...boton("claro"), color: C.red }} onClick={() => { setQuitandoPeriodo(false); onQuitarPeriodo(p.clave); }}>Sí, quitar período</button>
                <button type="button" style={boton("claro")} onClick={() => setQuitandoPeriodo(false)}>No</button>
              </span>
            : <button type="button" disabled={deshabilitado || soportes.length > 0} style={boton("claro")} onClick={() => setQuitandoPeriodo(true)} title={soportes.length ? "Quita primero sus adjuntos" : "Quitar este período"}>🗑 Quitar período</button>) : null}
          {r.por ? <span style={{ fontSize: 11.5, color: C.slate }}>Último cambio: {r.por}{r.cuando ? ` · ${fmtFecha(String(r.cuando).slice(0, 10))}` : ""}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

// Ventana para escribir datos de un período nuevo o de una separación.
function Ventana({ titulo, children, onCerrar }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.55)", display: "grid", placeItems: "center", padding: 16, zIndex: 60, overflow: "auto" }}>
      <div style={{ ...tarjeta, padding: 22, maxWidth: 560, width: "100%", maxHeight: "92vh", overflow: "auto" }} role="dialog" aria-label={titulo}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 16, color: C.ink }}>{titulo}</div>
          <button type="button" onClick={onCerrar} style={{ ...boton("claro"), height: 28, fontSize: 12 }}>Cerrar</button>
        </div>
        {children}
      </div>
    </div>
  );
}
const etiqueta = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 700, color: C.slate };

function AgregarPeriodoModal({ d, inicial = null, anio = null, onGuardar, onSubir, onCerrar }) {
  const [f, setF] = useState({ empresa: (inicial && inicial.empresa) || "", tipoNomina: (inicial && inicial.tipoNomina) || "", ingreso: "", retiro: "", area: "", cargo: "", evidencia: "", nota: "" });
  const [arch, setArch] = useState([]); // liquidación(es) de este período
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState(""); // se agregó, pero no se pudo subir algún archivo
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const cruces = crucesPeriodo(d, f.ingreso, f.retiro);
  const fueraAnio = !!anio && ((f.ingreso && Number(f.ingreso.slice(0, 4)) > anio) || (f.retiro && Number(f.retiro.slice(0, 4)) < anio));
  async function guardar() {
    setError("");
    for (const a of arch) { const vv = validarSoporte(a); if (!vv.ok) { setError(vv.error); return; } } // se revisan antes de agregar
    setGuardando(true);
    const r = await onGuardar(f);
    if (!(r && r.ok)) { setGuardando(false); setError((r && r.error) || "No se pudo guardar."); return; }
    let fallos = [];
    if (arch.length && onSubir) fallos = (await onSubir({ clave: r.clave, empresa: normEmpresa(f.empresa) }, arch)) || [];
    setGuardando(false);
    if (fallos.length) { setAviso(`El período ya quedó agregado, pero ${fallos.join(" ")} Súbela desde el botón «Adjuntar liquidación» de ese período.`); return; }
    onCerrar();
  }
  return (
    <Ventana titulo={inicial ? `➕ Siguiente período de ${d.nombre || d.cedula}` : anio ? `➕ Agregar período de ${anio} a ${d.nombre || d.cedula}` : `➕ Agregar período a ${d.nombre || d.cedula}`} onCerrar={onCerrar}>
      {anio ? <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 12, lineHeight: 1.55 }}>Es para completar el año <b>{anio}</b>: el ingreso debe ser en {anio} o antes, y el retiro en {anio} o después (déjalo vacío si sigue vinculado). Escribe las fechas reales.</div> : null}
      {fueraAnio ? <div role="alert" style={{ background: C.amberBg, color: C.amber, borderRadius: 8, padding: "7px 10px", marginBottom: 12, fontSize: 12.5, fontWeight: 700 }}>Con estas fechas el período no cubre {anio}. Revísalas si quieres completar ese año.</div> : null}
      {inicial ? <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 12 }}>La empresa y el tipo de nómina vienen del período anterior; cámbialos si hace falta. Escribe cuándo volvió a entrar; deja el retiro vacío si sigue vinculado (contrato indefinido).</div> : null}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
        <label style={etiqueta}>Empresa
          <select value={f.empresa} onChange={set("empresa")} style={campo}><option value="">Escoge…</option><option value="INDUTEX">Indutex</option><option value="YANKO">Industrias Yanko</option></select>
        </label>
        <label style={etiqueta}>Tipo de nómina
          <select value={f.tipoNomina} onChange={set("tipoNomina")} style={campo}><option value="">Escoge…</option>{TIPOS_NOMINA.map((t) => <option key={t} value={t}>{t}</option>)}</select>
        </label>
        <label style={etiqueta}>Cargo (opcional)<input value={f.cargo} onChange={set("cargo")} style={campo} /></label>
        <label style={etiqueta}>Área (opcional)<input value={f.area} onChange={set("area")} style={campo} /></label>
        <label style={etiqueta}>Fecha de ingreso<input type="date" value={f.ingreso} onChange={set("ingreso")} style={campo} /></label>
        <label style={etiqueta}>Fecha de retiro<input type="date" value={f.retiro} onChange={set("retiro")} style={campo} /><span style={{ fontWeight: 400, fontSize: 11 }}>Déjala vacía si sigue vinculado.</span></label>
        <label style={{ ...etiqueta, gridColumn: "1 / -1" }}>Fuente o evidencia<input value={f.evidencia} onChange={set("evidencia")} placeholder="Contrato, liquidación, planilla…" style={campo} /></label>
        <div style={{ ...etiqueta, gridColumn: "1 / -1" }}>
          Liquidación de este período (foto o PDF, opcional)
          <label style={{ ...boton("claro"), display: "inline-flex", alignItems: "center", width: "fit-content", cursor: guardando ? "not-allowed" : "pointer", marginTop: 4 }}>
            📎 {arch.length ? "Cambiar archivos" : "Elegir foto o PDF"}
            <input type="file" accept="image/*,application/pdf" multiple hidden disabled={guardando} onChange={(e) => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) setArch(fs); }} />
          </label>
          {arch.length ? <span style={{ fontSize: 12, color: C.slate, fontWeight: 600, marginTop: 4 }}>{arch.map((a) => a.name).join(" · ")} <button type="button" disabled={guardando} onClick={() => setArch([])} style={{ border: "none", background: "transparent", color: C.red, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 12, padding: 0 }}>Quitar</button></span> : null}
        </div>
        <label style={{ ...etiqueta, gridColumn: "1 / -1" }}>Nota (obligatoria: di por qué agregas este período)<input value={f.nota} onChange={set("nota")} placeholder={inicial ? "Ej.: volvió a entrar a la empresa" : ""} style={campo} /></label>
      </div>
      {cruces.length ? <div style={{ background: C.amberBg, color: C.amber, borderRadius: 8, padding: "8px 12px", fontSize: 12.5, marginTop: 12 }}>⚠ Este período se cruza con {cruces.map((p) => `«${etiquetaPeriodo(p)}»`).join(", ")}. Puedes guardarlo igual; es solo un aviso.</div> : null}
      {error ? <div style={{ color: C.red, fontSize: 13, fontWeight: 700, marginTop: 10 }}>{error}</div> : null}
      {aviso ? <div role="alert" style={{ color: C.amber, background: C.amberBg, borderRadius: 8, padding: "8px 10px", fontSize: 13, fontWeight: 700, marginTop: 10 }}>{aviso}</div> : null}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
        <button type="button" style={boton("claro")} onClick={onCerrar}>{aviso ? "Cerrar" : "Cancelar"}</button>
        {aviso ? null : <button type="button" disabled={guardando} style={boton("verde")} onClick={guardar}>{guardando ? (arch.length ? "Guardando y subiendo…" : "Guardando…") : "Guardar período"}</button>}
      </div>
    </Ventana>
  );
}

function SepararModal({ d, p, onGuardar, onSubir, onCerrar }) {
  const v = fechasVigentes(p);
  const [f, setF] = useState({ ingresoPrimero: v.ingreso || "", retiroPrimero: "", ingresoSegundo: "", cargoSegundo: cargoVigente(p), areaSegundo: areaVigente(p), vinculoPrimero: esAprendiz(p) ? VINCULO_APRENDIZ : vinculoMarcado(p), vinculoSegundo: esAprendiz(p) ? "Empleado" : vinculoMarcado(p), evidencia: "", nota: "" });
  const [arch1, setArch1] = useState([]); // liquidación(es) del 1.er período
  const [arch2, setArch2] = useState([]); // liquidación(es) del 2.º período
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState(""); // se separó, pero no se pudo subir algún archivo
  const set = (k) => (e) => { setError(""); setF((x) => ({ ...x, [k]: e.target.value })); };
  const ing1 = aISO(f.ingresoPrimero);
  const pista = f.retiroPrimero && ing1 && f.retiroPrimero <= ing1
    ? `El retiro (${fmtFecha(f.retiroPrimero)}) debe ser posterior al ingreso del 1.er período (${fmtFecha(ing1)}). Si ese ingreso no es el real, corrígelo arriba.`
    : (f.ingresoSegundo && f.retiroPrimero && f.ingresoSegundo < f.retiroPrimero ? "El ingreso del 2.º período no puede ser anterior al retiro del 1.º." : "");
  async function guardar() {
    setError("");
    for (const a of [...arch1, ...arch2]) { const vv = validarSoporte(a); if (!vv.ok) { setError(vv.error); return; } } // se revisan antes de separar
    setGuardando(true);
    const r = await onGuardar(p.clave, f);
    if (!(r && r.ok)) { setGuardando(false); setError((r && r.error) || "No se pudo guardar."); return; }
    let fallos = [];
    if (arch1.length) fallos = fallos.concat(await onSubir(p, arch1) || []);
    if (arch2.length) fallos = fallos.concat(await onSubir({ clave: r.clave, empresa: empresaVigente(p) }, arch2) || []);
    setGuardando(false);
    if (fallos.length) { setAviso(`El período ya quedó separado, pero ${fallos.join(" ")} Súbelas desde el botón «Adjuntar liquidación» de cada período.`); return; }
    onCerrar();
  }
  const filaArchivos = (titulo, arch, setArch) => (
    <div style={{ ...etiqueta, gridColumn: "1 / -1" }}>
      {titulo}
      <label style={{ ...boton("claro"), display: "inline-flex", alignItems: "center", width: "fit-content", cursor: guardando ? "not-allowed" : "pointer", marginTop: 4 }}>
        📎 {arch.length ? "Cambiar archivos" : "Elegir foto o PDF"}
        <input type="file" accept="image/*,application/pdf" multiple hidden disabled={guardando} onChange={(e) => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) setArch(fs); }} />
      </label>
      {arch.length ? <span style={{ fontSize: 12, color: C.slate, fontWeight: 600, marginTop: 4 }}>{arch.map((a) => a.name).join(" · ")} <button type="button" disabled={guardando} onClick={() => setArch([])} style={{ border: "none", background: "transparent", color: C.red, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 12, padding: 0 }}>Quitar</button></span> : null}
    </div>
  );
  return (
    <Ventana titulo={`✂ Separar «${etiquetaPeriodo(p)}»`} onCerrar={onCerrar}>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 12 }}>
        Ingreso actual {fmtFecha(v.ingreso)} · retiro {fmtFecha(v.retiro)}. Escribe cuándo salió la primera vez y cuándo volvió a entrar; puedes subir de una vez la liquidación de cada período. El primer período conserva sus adjuntos; el segundo hereda el tipo de nómina, y el cargo y el área que escribas abajo (por defecto, los del período actual).
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
        <label style={etiqueta}>Ingreso del 1.er período<input type="date" value={f.ingresoPrimero} onChange={set("ingresoPrimero")} style={campo} /><span style={{ fontSize: 11, fontWeight: 500, color: C.slate }}>Cámbialo solo si el de la base no es el real; queda en el registro de cambios.</span></label>
        <label style={etiqueta}>Retiro del 1.er período<input type="date" value={f.retiroPrimero} onChange={set("retiroPrimero")} style={campo} /></label>
        <label style={etiqueta}>Ingreso del 2.º período<input type="date" value={f.ingresoSegundo} onChange={set("ingresoSegundo")} style={campo} /></label>
        <label style={etiqueta}>Cargo del 2.º período<input value={f.cargoSegundo} onChange={set("cargoSegundo")} style={campo} /></label>
        <label style={etiqueta}>Área del 2.º período<input value={f.areaSegundo} onChange={set("areaSegundo")} style={campo} /></label>
        <label style={etiqueta}>Vinculación del 1.er período
          <select value={f.vinculoPrimero} onChange={set("vinculoPrimero")} style={campo}><option value="">Sin marcar (empleado)</option>{VINCULACIONES.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        </label>
        <label style={etiqueta}>Vinculación del 2.º período
          <select value={f.vinculoSegundo} onChange={set("vinculoSegundo")} style={campo}><option value="">Sin marcar (empleado)</option>{VINCULACIONES.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        </label>
        {pista ? <div role="alert" style={{ gridColumn: "1 / -1", background: C.amberBg, color: C.amber, borderRadius: 8, padding: "7px 10px", fontSize: 12.5, fontWeight: 700 }}>{pista}</div> : null}
        {filaArchivos("Liquidación del 1.er período (foto o PDF, opcional)", arch1, setArch1)}
        {filaArchivos("Liquidación del 2.º período (foto o PDF, opcional)", arch2, setArch2)}
        <label style={{ ...etiqueta, gridColumn: "1 / -1" }}>Fuente o evidencia (opcional)<input value={f.evidencia} onChange={set("evidencia")} style={campo} /></label>
        <label style={{ ...etiqueta, gridColumn: "1 / -1" }}>Nota (obligatoria)<input value={f.nota} onChange={set("nota")} placeholder="Por qué se separa" style={campo} /></label>
      </div>
      {error ? <div style={{ color: C.red, fontSize: 13, fontWeight: 700, marginTop: 10 }}>{error}</div> : null}
      {aviso ? <div role="alert" style={{ color: C.amber, background: C.amberBg, borderRadius: 8, padding: "8px 10px", fontSize: 13, fontWeight: 700, marginTop: 10 }}>{aviso}</div> : null}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
        <button type="button" style={boton("claro")} onClick={onCerrar}>{aviso ? "Cerrar" : "Cancelar"}</button>
        {aviso ? null : <button type="button" disabled={guardando} style={boton("verde")} onClick={guardar}>{guardando ? ((arch1.length || arch2.length) ? "Separando y subiendo…" : "Guardando…") : "Separar"}</button>}
      </div>
    </Ventana>
  );
}

// Un aviso de fechas. Error: se corrige en el período. Por revisar: se corrige o se marca «Es correcto» (con nota opcional). Informativo: solo se ve.
function AvisoFecha({ it, ocupado, bloqueado, onIr, onMarcar, onQuitar }) {
  const [nota, setNota] = useState("");
  const [falta, setFalta] = useState("");
  const col = it.resuelto || it.gravedad === "info" ? { bg: C.gris, fg: C.slate } : it.gravedad === "error" || it.porCorregir ? { bg: C.redBg, fg: C.red } : { bg: C.amberBg, fg: C.amber };
  const rotulo = it.resuelto ? "Revisado" : it.porCorregir ? "Por corregir" : it.gravedad === "error" ? "Error" : it.gravedad === "revisar" ? "Revisar" : "Informativo";
  return (
    <div style={{ background: col.bg, color: col.fg, borderRadius: 10, padding: "10px 13px", marginTop: 8, fontSize: 13, display: "flex", gap: 10, justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 300px", minWidth: 0 }}>
        <span style={{ display: "inline-block", fontSize: 10.5, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase", borderRadius: 20, padding: "1px 9px", marginRight: 6, background: col.fg, color: C.white }}>{rotulo}</span>
        <b style={{ fontSize: 13.5 }}>{it.titulo}</b>
        <div style={{ marginTop: 3, lineHeight: 1.45 }}>{it.detalle}</div>
        {it.resuelto ? (
          <div style={{ marginTop: 5, fontSize: 12 }}>
            ✓ Marcado como correcto por {it.por || "—"}{it.cuando ? ` · ${fmtFecha(String(it.cuando).slice(0, 10))}` : ""}{it.nota ? ` · «${it.nota}»` : ""}{" "}
            <button type="button" disabled={ocupado || bloqueado} onClick={() => onQuitar(it.id)} style={{ border: "none", background: "transparent", color: col.fg, textDecoration: "underline", cursor: ocupado || bloqueado ? "not-allowed" : "pointer", fontFamily: "inherit", fontSize: 12, padding: 0 }}>Quitar marca</button>
          </div>
        ) : it.porCorregir ? (
          <div style={{ marginTop: 5, fontSize: 12 }}>
            ✗ Marcado «No es correcto» por {it.por || "—"}{it.cuando ? ` · ${fmtFecha(String(it.cuando).slice(0, 10))}` : ""}{it.nota ? ` · «${it.nota}»` : ""}. Corrige la fecha en el período; si ya no aplica, el aviso desaparece solo.{" "}
            <button type="button" disabled={ocupado || bloqueado} onClick={() => onQuitar(it.id)} style={{ border: "none", background: "transparent", color: col.fg, textDecoration: "underline", cursor: ocupado || bloqueado ? "not-allowed" : "pointer", fontFamily: "inherit", fontSize: 12, padding: 0 }}>Quitar marca</button>
          </div>
        ) : it.marcable ? (
          <div style={{ marginTop: 8 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input value={nota} onChange={(e) => { setNota(e.target.value); setFalta(""); }} disabled={ocupado || bloqueado} placeholder="Nota: por qué es correcto (opcional) o qué está mal (obligatoria)" aria-label="Nota del aviso" style={{ ...campo, flex: "1 1 220px", width: "auto" }} />
              <button type="button" disabled={ocupado || bloqueado} onClick={() => onMarcar(it.id, nota)} style={boton("claro")}>Es correcto</button>
              <button type="button" disabled={ocupado || bloqueado} onClick={() => { if (!nota.trim()) { setFalta("Escribe en la nota qué está mal para dejarlo «por corregir»."); return; } onMarcar(it.id, nota, "incorrecto"); }} style={{ ...boton("claro"), color: C.red, borderColor: C.red }}>No es correcto</button>
            </div>
            {falta ? <div role="alert" style={{ marginTop: 5, fontSize: 12, fontWeight: 700, color: C.red }}>{falta}</div> : null}
          </div>
        ) : it.gravedad === "error" ? <div style={{ marginTop: 4, fontSize: 12 }}>Se corrige en el período (escribe la fecha correcta y guarda).</div> : null}
      </div>
      <button type="button" onClick={() => onIr(it.claves[0])} style={{ ...boton("claro"), height: 30, fontSize: 12.5 }}>Ir al período</button>
    </div>
  );
}

// Abrir para editar un trabajador aprobado (2026-12-15, a pedido de Fredy): pide una nota obligatoria y hace lo mismo que «Reabrir»; queda en el registro con quien lo abrió.
function AbrirParaEditar({ etiqueta = "🔓 Abrir para editar", ocupado, onAbrir }) {
  const [abierto, setAbierto] = useState(false);
  const [nota, setNota] = useState("");
  const [err, setErr] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  async function abrir() {
    setErr("");
    if (!nota.trim()) { setErr("Escribe por qué se abre: la nota es obligatoria."); return; }
    setTrabajando(true);
    const r = await onAbrir(nota);
    setTrabajando(false);
    if (r && r.ok) { setAbierto(false); setNota(""); } else setErr((r && r.error) || "No se pudo abrir.");
  }
  if (!abierto) return <button type="button" disabled={ocupado} style={boton("oscuro")} onClick={() => setAbierto(true)}>{etiqueta}</button>;
  return (
    <div style={{ flexBasis: "100%", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", background: C.white, border: `2px solid ${C.ink}`, borderRadius: 10, padding: "8px 10px" }}>
      <input value={nota} onChange={(e) => setNota(e.target.value)} aria-label="Por qué se abre" placeholder="Nota obligatoria: por qué se abre (ej. falta el período de 2022)" style={{ ...campo, flex: "1 1 260px", width: "auto" }} />
      <button type="button" disabled={ocupado || trabajando} style={boton("oscuro")} onClick={abrir}>{trabajando ? "Abriendo…" : "Abrir"}</button>
      <button type="button" disabled={trabajando} style={boton("claro")} onClick={() => { setAbierto(false); setErr(""); }}>Cancelar</button>
      {err ? <div style={{ flexBasis: "100%", color: C.red, fontSize: 12.5, fontWeight: 700 }}>{err}</div> : null}
    </div>
  );
}

// Aprobación de una cédula (con sus motivos pendientes). Aprobada = depuración terminada y bloqueada; reabre un administrador o quien tenga el permiso «Abrir trabajadores aprobados».
function BloqueAprobacion({ d, motivos, ocupado, puedeReabrir, onAprobar, onReabrir, titulo = "Aprobación del trabajador" }) {
  const bloqueado = estaBloqueada(d);
  const [reabriendo, setReabriendo] = useState(false);
  const [notaReabrir, setNotaReabrir] = useState("");
  const [errReabrir, setErrReabrir] = useState("");
  return (
    <div style={{ marginTop: 16, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
      <b style={{ fontSize: 13.5, color: C.ink }}>{titulo}</b>
      {!bloqueado ? (
        <>
          {motivos.length ? (
            <div style={{ background: C.redBg, color: C.red, borderRadius: 8, padding: "8px 12px", marginTop: 8, fontSize: 12.5 }}>
              No se puede aprobar todavía:
              {motivos.map((m) => <div key={m}>· {m}</div>)}
            </div>
          ) : <div style={{ background: C.greenBg, color: C.green, borderRadius: 8, padding: "8px 12px", marginTop: 8, fontSize: 12.5 }}>Todos los períodos están confirmados y tienen tipo de nómina. Ya puedes aprobar al trabajador: queda completo y bloqueado.</div>}
          <div style={{ marginTop: 10 }}><button type="button" disabled={ocupado || motivos.length > 0} style={{ ...boton("verde"), opacity: motivos.length ? 0.5 : 1 }} onClick={onAprobar}>✅ Aprobar trabajador</button></div>
        </>
      ) : puedeReabrir ? (
        reabriendo ? (
          <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input value={notaReabrir} onChange={(e) => setNotaReabrir(e.target.value)} placeholder="Nota obligatoria: por qué se reabre" style={{ ...campo, flex: "1 1 260px", width: "auto" }} />
            <button type="button" disabled={ocupado} style={boton("oscuro")} onClick={async () => { const r = await onReabrir(notaReabrir); if (r && r.ok) { setReabriendo(false); setNotaReabrir(""); setErrReabrir(""); } else setErrReabrir((r && r.error) || "No se pudo reabrir."); }}>Reabrir</button>
            <button type="button" style={boton("claro")} onClick={() => { setReabriendo(false); setErrReabrir(""); }}>Cancelar</button>
            {errReabrir ? <div style={{ flexBasis: "100%", color: C.red, fontSize: 12.5, fontWeight: 700 }}>{errReabrir}</div> : null}
          </div>
        ) : <div style={{ marginTop: 8 }}><button type="button" style={boton("claro")} onClick={() => setReabriendo(true)}>↩ Reabrir</button> <span style={{ fontSize: 12, color: C.slate }}>pide una nota; el trabajador vuelve a «Confirmado»</span></div>
      ) : <div style={{ marginTop: 8, fontSize: 12.5, color: C.slate }}>Solo un administrador, o quien tenga el permiso de abrir, puede reabrirlo.</div>}
    </div>
  );
}

const cedulaChip = (texto, principal) => <span style={{ display: "inline-block", fontSize: 11.5, fontWeight: 700, borderRadius: 6, padding: "2px 8px", border: `1px solid ${principal ? C.ink : C.border}`, background: principal ? C.ink : C.canvas, color: principal ? C.white : C.ink, whiteSpace: "nowrap" }}>{texto}</span>;
const resumenAnios = (d) => (d.anioMin ? (d.anioMin === d.anioMax ? `${d.anioMin}` : `${d.anioMin}–${d.anioMax}`) : "—");

// «¿Es la misma persona?»: mismo nombre con otra cédula. Xiomara marca cuáles son la misma persona y cuál cédula es la principal.
function SugerenciaAgrupar({ d, miembros, sugerencias, ocupado, onAgrupar, onDescartar }) {
  const actuales = miembros && miembros.length > 1 ? miembros : [d];
  const todas = [...actuales, ...sugerencias];
  const masReciente = [...todas].sort((a, b) => (b.anioMax || 0) - (a.anioMax || 0))[0];
  const [marcadas, setMarcadas] = useState(() => new Set(sugerencias.map((x) => x.id)));
  const [principal, setPrincipal] = useState(miembros && miembros.length > 1 ? principalDe(miembros).id : masReciente.id);
  const elegidas = [...actuales, ...sugerencias.filter((x) => marcadas.has(x.id))];
  const alternar = (id) => setMarcadas((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const principalValido = elegidas.some((x) => x.id === principal) ? principal : elegidas[0].id;
  return (
    <div style={{ border: `1.5px solid ${C.amber}`, background: C.amberBg, color: C.amber, borderRadius: 12, padding: "12px 14px", fontSize: 13.5, margin: "10px 0" }}>
      <b style={{ fontSize: 14 }}>¿Es la misma persona?</b><br />
      {sugerencias.length === 1 ? "Hay otro registro" : `Hay otros ${sugerencias.length} registros`} con este mismo nombre y otra cédula. Márcalos si es la misma persona:
      {sugerencias.map((x) => {
        const est = estadoPersona(x);
        return (
          <label key={x.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", background: C.white, color: C.ink, border: `1px solid ${C.border}`, borderRadius: 9, padding: "8px 11px", marginTop: 8, fontSize: 13, cursor: "pointer" }}>
            <span style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
              <input type="checkbox" checked={marcadas.has(x.id)} onChange={() => alternar(x.id)} aria-label={`Es la misma persona: cédula ${x.cedula}`} style={{ marginTop: 3 }} />
              <span><b>{x.cedula}</b><br /><span style={{ color: C.slate, fontSize: 12 }}>{[...new Set((x.periodos || []).map((p) => nombreEmpresa(empresaVigente(p))))].join(" → ")} · {resumenAnios(x)} · {tiposDe(x).map((t) => t || "Sin definir").join(", ")}</span></span>
            </span>
            <Pill est={est} />
          </label>
        );
      })}
      <div style={{ marginTop: 12 }}>
        <b style={{ fontSize: 13 }}>¿Cuál cédula va de principal?</b>
        <div style={{ color: C.slate, fontSize: 12, margin: "2px 0 4px" }}>Es la que se ve primero en la lista y en la certificación (propuesta: la más reciente).</div>
        {elegidas.map((x) => (
          <label key={x.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "3px 0", color: C.ink, fontSize: 13, cursor: "pointer" }}>
            <input type="radio" name={`ppal-${d.id}`} checked={principalValido === x.id} onChange={() => setPrincipal(x.id)} />
            <b>{x.cedula}</b><span style={{ color: C.slate, fontSize: 12 }}>· {resumenAnios(x)}</span>
          </label>
        ))}
      </div>
      <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" disabled={ocupado || elegidas.length < 2} style={{ ...boton("oscuro"), opacity: elegidas.length < 2 ? 0.5 : 1 }} onClick={() => onAgrupar(elegidas.map((x) => x.id), principalValido)}>Sí, agrupar</button>
        <button type="button" disabled={ocupado || !marcadas.size} style={{ ...boton("claro"), opacity: marcadas.size ? 1 : 0.5 }} onClick={() => onDescartar(sugerencias.filter((x) => marcadas.has(x.id)).map((x) => x.id))}>No, son personas distintas</button>
      </div>
      <div style={{ fontSize: 11.5, marginTop: 8 }}>Solo se agrupa la vista: cada cédula conserva sus períodos, adjuntos y aprobación. Se puede desagrupar cuando quieras.</div>
    </div>
  );
}

// d = una cédula, o (si `miembros` trae varias cédulas agrupadas) el documento combinado de todas. Cada acción de un período o de una cédula recibe el id del documento al que pertenece.
function Detalle({ d, miembros = null, sugerencias = [], atlasPorId = {}, ocupado, error, avisoCruce = "", onGuardarPeriodo, onConfirmarPersona, onResolver, soportes = [], subiendoClave = "", onSubir, onQuitar, puedeReabrir = false, onAgregarPeriodo, onSepararPeriodo, onQuitarPeriodo, onCambiarEmpresa, onAprobar, onReabrir, onMarcarFecha, onQuitarMarcaFecha, onAgrupar, onDescartarSugerencia, onDesagrupar, liqs = [] }) {
  const grupo = !!miembros && miembros.length > 1;
  const cedulas = grupo ? miembros : [d];
  const memb = (docId) => (grupo ? miembros.find((m) => m.id === docId) : d) || d;
  const atlasDe = (docId) => atlasPorId[idPersona(memb(docId).cedula)];
  const atlas = atlasDe(d.id);
  const linea = lineaDeTiempo(d);
  const tras = traslados(d);
  const est = grupo ? estadoGrupo(miembros).estado : estadoPersona(d);
  const avisos = cedulas.flatMap((m) => (m.revisar || []).filter((r) => r.estado !== "Resuelto").map((r) => ({ ...r, _doc: m.id, _cedula: m.cedula })));
  const empresas = [...new Set((d.periodos || []).map((p) => empresaVigente(p)))];
  const bloqueado = estaBloqueada(d); // en un grupo: todas las cédulas aprobadas
  const [anioSel, setAnioSel] = useState(null); // tarjeta de año pulsada: muestra solo los períodos de ese año (de todas las cédulas)
  const [anioVacio, setAnioVacio] = useState(null); // tarjeta de un año «Sin dato» pulsada: ofrece agregar el período de ese año
  const [verGenerales, setVerGenerales] = useState(false); // avisos que no son de ningún año (duplicado, formato de cédula…) cuando hay un año elegido
  const bloquePeriodos = useRef(null);
  const [cedulaAgregar, setCedulaAgregar] = useState(d.id);
  const [pendConf, setPendConf] = useState(null); // período que se acaba de confirmar: se espera a que llegue lo guardado para pasar al siguiente
  const [seguir, setSeguir] = useState(null); // { nombre, sig: { clave, nombre } | null }: franja «confirmado · sigue…» y período resaltado
  useEffect(() => { setAnioSel(null); setAnioVacio(null); setVerGenerales(false); setCedulaAgregar(d.id); setPendConf(null); setSeguir(null); }, [d.id]);
  useEffect(() => {
    if (!pendConf) return;
    const per = (d.periodos || []).find((x) => x.clave === pendConf.clave);
    const r = per && per.revision;
    if (!r || (r.estado !== "Confirmado" && r.estado !== "Corregido") || (r.cuando || "") === pendConf.antes) return; // la escritura aún no llega
    const sig = siguientePeriodoPendiente(d, pendConf.clave);
    setSeguir({ nombre: etiquetaPeriodo(per), sig: sig ? { clave: sig.clave, nombre: etiquetaPeriodo(sig) } : null });
    setPendConf(null);
    if (sig) {
      setAnioSel((a) => (a && periodosDelAnio(d, a).some((x) => x.clave === sig.clave) ? a : null)); // si el siguiente no es del año elegido, se quita el filtro para poder verlo
      setTimeout(() => { const el = typeof document !== "undefined" ? document.getElementById(`per-${d.id}-${sig.clave}`) : null; if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, 120);
    }
  }, [d, pendConf]);
  const delAnio = anioSel ? periodosDelAnio(d, anioSel) : [];
  const verAnio = anioSel && delAnio.length ? anioSel : null;
  const periodosVista = verAnio ? delAnio : (d.periodos || []);
  function pulsarAnio(y) {
    setAnioVacio(null);
    setAnioSel((a) => (a === y ? null : y));
    if (typeof window !== "undefined" && window.innerWidth < 760 && bloquePeriodos.current && bloquePeriodos.current.scrollIntoView) bloquePeriodos.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  // Abre (reabre) todas las cédulas aprobadas de la persona; si alguna falla se detiene y devuelve el error.
  async function abrirTodas(nota) {
    for (const m of cedulas) {
      if (!estaBloqueada(m)) continue;
      const r = await onReabrir(nota, m.id);
      if (!r || !r.ok) return r || { ok: false, error: "No se pudo abrir." };
    }
    return { ok: true, error: "" };
  }
  const ultReabierto = bloqueado ? null : cedulas.map((m) => { const h = m.historialAprobacion || []; const u = h[h.length - 1]; return !estaBloqueada(m) && u && u.accion === "Reabierto" ? u : null; }).find(Boolean) || null;
  const hoy = hoyBogotaISO();
  const fechas = inconsistenciasPersona(d, { atlas, hoy });
  const motivosDe = (m) => (estaBloqueada(m) ? [] : motivosSinAprobar(m, grupo ? { hoy, items: avisosDeMiembro(fechas, m.id) } : { hoy }));
  const etiquetasP = etiquetasPorPeriodo(fechas);
  const pendAnio = pendientesPorAnio(fechas, avisos, d);
  const fechasVista = verAnio ? fechasDelAnio(fechas, d, verAnio) : fechas;
  const avisosVista = verAnio ? revisarDelAnio(avisos, verAnio) : avisos;
  const avisosGenerales = verAnio ? avisos.filter((r) => !r.anio) : []; // son de la persona, no de un año: se resumen en una línea
  const pendFechasVista = fechasVista.filter((i) => !i.resuelto && i.gravedad !== "info").length;
  const totalAvisos = fechas.length + avisos.length;
  const totalVista = fechasVista.length + avisosVista.length;
  const pendVista = pendFechasVista + avisosVista.length;
  function irAlPeriodo(clave) {
    if (verAnio && !delAnio.some((p) => p.clave === clave)) setAnioSel(null);
    setTimeout(() => { const el = typeof document !== "undefined" ? document.getElementById(`per-${d.id}-${clave}`) : null; if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, 60);
  }
  const [modal, setModal] = useState(null); // { tipo: "agregar", docId } | { tipo: "separar", p, docId }
  const periodoModal = modal && modal.tipo === "separar" ? (memb(modal.docId).periodos || []).find((x) => x.clave === modal.p.clave) : null;
  const atlasLineas = cedulas.map((m) => ({ m, a: atlasDe(m.id) })).filter((x) => x.a);
  // (2026-12-21, a pedido de Fredy) Qué años tienen el retiro aprobado y todavía no tienen la liquidación subida. Solo lectura.
  const liqPorAnio = liquidacionesPorAnio(cedulas, { soportes, atlasPorId, liqs });
  const faltanAnios = aniosQueFaltan(liqPorAnio);
  const lineaVista = [...linea];
  Object.keys(liqPorAnio).map(Number).filter((y) => liqPorAnio[y].fuente === "atlas" && !linea.some((x) => x.anio === y)).forEach((y) => {
    lineaVista.push({ anio: y, empresas: [(atlasLineas[0] && normEmpresa(atlasLineas[0].a.empleador)) || "YANKO"], periodos: 0, corregidos: 0, continua: false, soloAtlas: true });
  });
  lineaVista.sort((a, b) => a.anio - b.anio);
  const aniosListos = Object.keys(liqPorAnio).map(Number).filter((y) => liqPorAnio[y].estado === "ok").sort((a, b) => a - b);
  const textoAniosListo = aniosListos.length > 1 ? `${aniosListos.slice(0, -1).join(", ")} y ${aniosListos[aniosListos.length - 1]}` : aniosListos.join("");
  const textoAniosFalta = faltanAnios.length > 1 ? `${faltanAnios.slice(0, -1).join(", ")} y ${faltanAnios[faltanAnios.length - 1]}` : faltanAnios.join("");
  return (
    <div style={{ ...tarjeta, padding: "18px 20px", flex: "1 1 460px", minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ fontSize: 19, fontWeight: 800, color: C.ink }}>{d.nombre || "(sin nombre)"}</div>
        <Pill est={est} />
      </div>
      <div style={{ color: C.slate, fontSize: 12.5, margin: "2px 0 12px", display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {grupo ? (
          <>
            {miembros.map((m) => <React.Fragment key={m.id}>{cedulaChip(m.id === principalDe(miembros).id ? `${m.cedula} · principal` : m.cedula, m.id === principalDe(miembros).id)}</React.Fragment>)}
            <button type="button" disabled={ocupado} onClick={onDesagrupar} title="Quita solo la marca de agrupación; no toca períodos ni aprobaciones" style={{ ...boton("claro"), height: 24, fontSize: 11.5, padding: "0 10px" }}>Desagrupar</button>
          </>
        ) : <span>Cédula {d.cedula}</span>}
        <span>· {grupo ? `${miembros.length} cédulas · ` : ""}{empresas.length} {empresas.length === 1 ? "empresa" : "empresas"}
          {tras.map((t) => ` · traslado de ${nombreEmpresa(t.de)} a ${nombreEmpresa(t.a)} en ${t.anio}`).join("")}</span>
      </div>
      {sugerencias.length ? <SugerenciaAgrupar key={`${d.id}|${sugerencias.map((x) => x.id).join(",")}`} d={d} miembros={miembros} sugerencias={sugerencias} ocupado={ocupado} onAgrupar={onAgrupar} onDescartar={onDescartarSugerencia} /> : null}
      {faltanAnios.length ? (
        <div style={{ background: C.amberBg, color: C.amber, border: `1px solid ${C.amber}`, borderRadius: 8, padding: "7px 12px", fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>
          ⚠ Falta subir la liquidación de: {textoAniosFalta}
        </div>
      ) : (Object.keys(liqPorAnio).length ? (
        <div style={{ background: C.greenBg, color: C.green, border: `1px solid ${C.green}`, borderRadius: 8, padding: "7px 12px", fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>
          ✓ Liquidaciones al día: {textoAniosListo}
        </div>
      ) : null)}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {lineaVista.map((x) => {
          const c = colorEmpresa(x.empresas[0]);
          const esAtlas = x.anio === ANIO_ATLAS && atlasLineas.length > 0;
          const vacio = x.periodos === 0 && !x.soloAtlas;
          const clic = !x.soloAtlas;
          const lq = liqPorAnio[x.anio];
          const elegida = vacio ? anioVacio === x.anio : verAnio === x.anio;
          const pa = pendAnio[x.anio];
          return (
            <div key={x.anio} role={clic ? "button" : undefined} tabIndex={clic ? 0 : undefined} aria-pressed={clic ? elegida : undefined}
              title={vacio ? (elegida ? "Pulsa otra vez para cerrar" : `Este año no tiene período: pulsa para agregar el de ${x.anio}`) : (elegida ? "Pulsa otra vez para ver todos los períodos" : `Ver solo los períodos de ${x.anio}`)}
              onClick={() => (vacio ? (setAnioSel(null), setAnioVacio((a) => (a === x.anio ? null : x.anio))) : pulsarAnio(x.anio))} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (vacio) { setAnioSel(null); setAnioVacio((a) => (a === x.anio ? null : x.anio)); } else pulsarAnio(x.anio); } }}
              style={{ minWidth: 86, flex: "1 1 86px", maxWidth: 150, borderRadius: 8, padding: "7px 6px", textAlign: "center", fontSize: 11.5, background: x.empresas.length ? c.bg : "#FAF8F5", color: x.empresas.length ? c.fg : "#8A8A9A", border: `1px ${esAtlas ? "dashed" : "solid"} ${x.empresas.length ? c.borde : C.border}`, position: "relative", cursor: clic ? "pointer" : "default", outline: elegida ? `3px solid ${C.ink}` : "none", outlineOffset: 2 }}>
              <b style={{ display: "block", fontSize: 12.5 }}>{x.anio}{x.corregidos ? " ✎" : ""}</b>{x.empresas.length ? x.empresas.map(nombreEmpresa).join(" + ") : "Sin dato"}{esAtlas || x.soloAtlas ? " · ATLAS" : ""}
              {x.soloAtlas && lq && lq.retiro ? <div style={{ fontSize: 10.5, fontWeight: 700, marginTop: 2 }}>retirado {fmtFecha(lq.retiro)}</div> : null}
              {lq ? <div title={lq.estado === "falta" ? `Falta subir la liquidación de ${x.anio}` : (lq.estimada ? `ATLAS ya tiene calculada la liquidación de ${x.anio} (estimada): se ve en Nómina → Liquidación de Trabajador → Historial de liquidaciones` : lq.enAtlas && !lq.archivoUrl ? `Liquidación de ${x.anio} hecha en ATLAS (sin archivo)` : `Liquidación de ${x.anio} subida`)} style={{ fontSize: 10.5, fontWeight: 800, marginTop: 3, borderRadius: 20, padding: "1px 6px", background: C.white, color: lq.estado === "falta" ? C.amber : C.green, outline: `1.5px solid ${lq.estado === "falta" ? C.amber : C.green}` }}>{lq.estado === "falta" ? "⚠ falta liquidación" : `✓ ${lq.enAtlas && !lq.archivoUrl ? "liquidada en ATLAS" : "liquidación"}${lq.estimada ? " · estimada" : ""}${lq.pago ? (lq.pago === "pagada" ? " · pagada" : " · no pagada") : ""}`}</div> : null}
              {lq && lq.estado !== "falta" && lq.enAtlas ? (lq.archivoUrl
                ? <a href={lq.archivoUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} title={lq.archivoNombre ? `Abrir ${lq.archivoNombre}` : "Abrir la liquidación"} style={{ display: "block", marginTop: 3, fontSize: 10.5, fontWeight: 700, color: C.blue, textDecoration: "underline" }}>📎 Ver liquidación</a>
                : <div style={{ marginTop: 3, fontSize: 10, fontWeight: 600 }}>{lq.estimada ? "Nómina → Liquidación de Trabajador → Historial" : "Nómina → Liquidación de Trabajador"}</div>) : null}
              {x.periodos > 1 ? <div style={{ fontSize: 10.5, fontWeight: 700, marginTop: 2 }}>{x.periodos} períodos</div> : null}
              {x.continua ? <div title="Este año se cuenta porque el período no tiene retiro: sigue vinculado (contrato indefinido). Si ya se retiró, anota el retiro en «Corregir este período»." style={{ fontSize: 10.5, fontWeight: 700, marginTop: 2 }}>↻ sigue vinculado</div> : null}
              {pa ? <span aria-label={`${pa.n} ${pa.n === 1 ? "aviso pendiente" : "avisos pendientes"} en ${x.anio}`} title={`${pa.n} ${pa.n === 1 ? "aviso pendiente" : "avisos pendientes"} en ${x.anio}${pa.error ? " (hay un error)" : ""}`} style={{ position: "absolute", top: -7, right: -5, minWidth: 20, height: 20, borderRadius: 20, padding: "0 6px", fontSize: 11, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", border: `2px solid ${C.white}`, color: "#fff", background: pa.error ? "#C8352B" : "#C98A00" }}>{pa.n}</span> : null}
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 11.5, color: C.slate, margin: "6px 0 10px" }}>Morado = Indutex · Naranja = Industrias Yanko · Borde punteado = el año 2026 también está en ATLAS · ✎ = tiene correcciones · ↻ = el año se cuenta porque el período no tiene retiro (sigue vinculado) · El círculo de cada año cuenta sus avisos pendientes (rojo = hay un error, ámbar = por revisar) · Pulsa un año para ver solo sus problemas y sus períodos{grupo ? ", de cualquiera de sus cédulas" : ""}</div>
      {atlasLineas.map(({ m, a }) => (
        <div key={m.id} style={{ fontSize: 12.5, color: C.slate, background: C.canvas, borderRadius: 8, padding: "7px 10px", marginBottom: 10 }}>
          En ATLAS{grupo ? ` (cédula ${m.cedula})` : ""}: {nombreEmpresa(normEmpresa(a.empleador))} · ingreso {fmtFecha(aISO(a.fechaIngreso))} · retiro {fmtFecha(aISO(a.fechaRetiro))}{a.tipoNomina ? ` · ${a.tipoNomina}` : ""}
          {a.area ? ` · ${a.area}` : ""}{a.zona || a.cargo ? ` · ${a.zona || a.cargo}` : ""}
          {a.continuaContrato && a.fechaInicioContinuidad ? ` · continuidad de contrato desde ${fmtFecha(aISO(a.fechaInicioContinuidad))}` : ""}
          {(() => {
            const y = aISO(a.fechaRetiro).slice(0, 4);
            const l = y ? liqPorAnio[Number(y)] : null;
            if (!l || l.fuente !== "atlas") return null;
            return l.estado === "falta"
              ? <span style={{ display: "inline-block", marginLeft: 8, padding: "1px 9px", borderRadius: 20, fontSize: 11.5, fontWeight: 800, background: C.amberBg, color: C.amber }}>⚠ Falta liquidación {y}</span>
              : <>
                <span style={{ display: "inline-block", marginLeft: 8, padding: "1px 9px", borderRadius: 20, fontSize: 11.5, fontWeight: 800, background: C.greenBg, color: C.green }}>✓ {l.archivoUrl ? `Liquidación ${y} subida` : `Liquidada en ATLAS ${y}${l.estimada ? " · estimada" : ""}`}{l.estimada ? "" : ` · $${Number(l.total || 0).toLocaleString("es-CO")} · ${l.pago === "pagada" ? "PAGADA" : "NO PAGADA"}`}</span>
                {l.archivoUrl
                  ? <a href={l.archivoUrl} target="_blank" rel="noreferrer" style={{ display: "inline-block", marginLeft: 8, padding: "1px 9px", borderRadius: 20, fontSize: 11.5, fontWeight: 800, background: "#E6EEFB", color: C.blue, textDecoration: "underline" }}>📎 Ver liquidación</a>
                  : <span style={{ marginLeft: 8, fontSize: 11.5 }}>{l.estimada ? "(el valor estimado se ve en Nómina → Liquidación de Trabajador → Historial de liquidaciones; al guardarse la real se reemplaza sola)" : "(se consulta en Nómina → Liquidación de Trabajador)"}</span>}
              </>;
          })()}
        </div>
      ))}
      {bloqueado ? (
        <div style={{ background: C.greenBg, color: C.green, borderRadius: 8, padding: "8px 12px", margin: "8px 0", fontSize: 13, fontWeight: 700, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <span>
            ✓ {grupo ? "Todas las cédulas están aprobadas" : `Aprobado por ${(d.aprobacion && d.aprobacion.por) || "—"}${d.aprobacion && d.aprobacion.cuando ? ` · ${fmtFecha(String(d.aprobacion.cuando).slice(0, 10))}` : ""}`} · Bloqueado: no se pueden editar períodos ni agregar otros.
          </span>
          {puedeReabrir ? <AbrirParaEditar ocupado={ocupado} onAbrir={abrirTodas} /> : null}
        </div>
      ) : null}
      {ultReabierto ? (
        <div role="status" style={{ background: C.amberBg, color: C.amber, borderRadius: 8, padding: "8px 12px", margin: "8px 0", fontSize: 13, fontWeight: 700 }}>
          🔓 Abierto por {ultReabierto.por || "—"}{ultReabierto.cuando ? ` · ${fmtFecha(String(ultReabierto.cuando).slice(0, 10))}` : ""} · «{ultReabierto.nota}». Edita lo que falte y vuelve a pulsar «Aprobar trabajador» (al final de la ficha).
        </div>
      ) : null}
      {anioVacio ? (
        <div style={{ border: `2px dashed ${C.border}`, borderRadius: 12, padding: "12px 14px", margin: "8px 0" }}>
          <b style={{ fontSize: 14, color: C.ink }}>{anioVacio} · no hay ningún período en este año</b>
          <div style={{ fontSize: 12.5, color: C.slate, margin: "4px 0 10px", lineHeight: 1.55 }}>La base no trae datos de {anioVacio} para esta persona. Si trabajó ese año, agrega el período con sus fechas y la empresa. Si no trabajó, no hagas nada: el año queda «Sin dato».</div>
          {!bloqueado ? (
            <button type="button" disabled={ocupado || estaBloqueada(memb(cedulaAgregar))} style={boton("oscuro")} onClick={() => setModal({ tipo: "agregar", docId: grupo ? cedulaAgregar : d.id, anio: anioVacio })}>➕ Agregar período de {anioVacio}</button>
          ) : puedeReabrir ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <AbrirParaEditar etiqueta={`🔓 Abrir para editar y agregar ${anioVacio}`} ocupado={ocupado} onAbrir={async (nota) => { const r = await abrirTodas(nota); if (r && r.ok) setModal({ tipo: "agregar", docId: grupo ? cedulaAgregar : d.id, anio: anioVacio }); return r; }} />
              <span style={{ fontSize: 12, color: C.slate }}>pide la nota, abre al trabajador y deja el período nuevo listo para {anioVacio}</span>
            </div>
          ) : <div style={{ fontSize: 12.5, color: C.slate }}>Este trabajador está aprobado y bloqueado. Pídele a un administrador, o a quien tenga el permiso de abrir, que lo abra.</div>}
        </div>
      ) : null}
      {bloqueado ? (
        <div style={{ overflowX: "auto", margin: "10px 0" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>{grupo ? <th style={th}>Cédula</th> : null}<th style={th}>Empresa</th><th style={th}>Desde</th><th style={th}>Hasta</th><th style={th}>Tiempo</th><th style={th}>Tipo de nómina</th><th style={th}>Área</th><th style={th}>Cargo</th></tr></thead>
            <tbody>
              {resumenConfirmado(d, hoy).map((x) => {
                const c = colorEmpresa(x.empresa);
                return (
                  <tr key={x.clave}>
                    {grupo ? <td style={td}>{x.cedula}</td> : null}
                    <td style={td}><span style={{ background: c.bg, color: c.fg, borderRadius: 8, padding: "2px 9px", fontWeight: 800, fontSize: 12.5, whiteSpace: "nowrap" }}>{nombreEmpresa(x.empresa)}</span></td>
                    <td style={td}>{x.desde ? fmtFecha(x.desde) : "—"}</td>
                    <td style={td}>{x.hasta ? fmtFecha(x.hasta) : "Sigue vinculado"}</td>
                    <td style={td}>{x.tiempo || "—"}</td>
                    <td style={td}><TipoTag tipo={x.tipo} /></td>
                    <td style={td}>{x.area || "—"}</td>
                    <td style={td}>{x.cargo || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {verAnio ? (
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center", margin: "10px 0 0" }}>
          <b style={{ fontSize: 14, color: pendVista ? C.amber : C.green }}>{totalVista ? `${pendVista ? "⚠ " : ""}Problemas de ${verAnio} (${pendVista} ${pendVista === 1 ? "pendiente" : "pendientes"} de ${totalVista})` : `Problemas de ${verAnio}`}</b>
          <button type="button" onClick={() => setAnioSel(null)} style={{ border: "none", background: "transparent", color: C.ink, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, padding: 0 }}>Ver los {totalAvisos} avisos de todos los años</button>
        </div>
      ) : null}
      {avisosGenerales.length ? (
        <div style={{ fontSize: 12.5, color: C.slate, background: C.canvas, borderRadius: 8, padding: "7px 10px", margin: "8px 0", display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span>{avisosGenerales.length} {avisosGenerales.length === 1 ? "aviso general" : "avisos generales"} de la persona (no son de un año en particular)</span>
          <button type="button" style={{ ...boton("claro"), height: 28, fontSize: 12 }} onClick={() => setVerGenerales((v) => !v)}>{verGenerales ? "Ocultar" : "Ver"}</button>
        </div>
      ) : null}
      {verGenerales ? avisosGenerales.map((r) => (
        <div key={`g|${r._doc}|${r.id}`} style={{ background: C.amberBg, borderRadius: 8, padding: "8px 10px", margin: "8px 0", fontSize: 12.5, color: C.amber, display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span><b>Por revisar{grupo ? ` · cédula ${r._cedula}` : ""}:</b> {r.texto}</span>
          <button type="button" disabled={ocupado || estaBloqueada(memb(r._doc))} style={{ ...boton("claro"), height: 28, fontSize: 12 }} onClick={() => onResolver(r.id, r._doc)}>Ya lo revisé</button>
        </div>
      )) : null}
      {verAnio && !totalVista && !avisosGenerales.length ? <div style={{ background: C.greenBg, color: C.green, borderRadius: 8, padding: "9px 12px", margin: "8px 0", fontSize: 13, fontWeight: 700 }}>✓ {verAnio} no tiene problemas. Revisa los períodos de abajo y sigue con otro año.</div> : null}
      {avisosVista.map((r) => (
        <div key={`${r._doc}|${r.id}`} style={{ background: C.amberBg, borderRadius: 8, padding: "8px 10px", margin: "8px 0", fontSize: 12.5, color: C.amber, display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span><b>Por revisar{r.anio ? ` (${r.anio}${r.empresa ? ` · ${nombreEmpresa(r.empresa)}` : ""})` : ""}{grupo ? ` · cédula ${r._cedula}` : ""}:</b> {r.texto}</span>
          <button type="button" disabled={ocupado || estaBloqueada(memb(r._doc))} style={{ ...boton("claro"), height: 28, fontSize: 12 }} onClick={() => onResolver(r.id, r._doc)}>Ya lo revisé</button>
        </div>
      ))}
      {fechasVista.length ? (
        <div style={{ border: `1.5px solid ${pendFechasVista ? C.amber : C.border}`, borderRadius: 12, padding: "10px 12px", margin: "10px 0" }}>
          <b style={{ fontSize: 14, color: pendFechasVista ? C.amber : C.slate }}>{pendFechasVista ? `⚠ Fechas que no concuerdan (${pendFechasVista})` : "Avisos de fechas (informativos o ya revisados)"}</b>
          <div style={{ fontSize: 12, color: C.slate, marginTop: 2 }}>Se calculan solas con las fechas que valen{grupo ? ", juntando todas las cédulas" : ""}; no cambian ningún dato.</div>
          {fechasVista.map((it) => <AvisoFecha key={it.id} it={it} ocupado={ocupado} bloqueado={bloqueado} onIr={irAlPeriodo} onMarcar={onMarcarFecha} onQuitar={onQuitarMarcaFecha} />)}
        </div>
      ) : null}
      <div ref={bloquePeriodos} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <b style={{ fontSize: 13.5, color: C.ink }}>{bloqueado ? "Detalle de cada período" : "Períodos de trabajo"} ({verAnio ? `${periodosVista.length} de ${(d.periodos || []).length}` : (d.periodos || []).length})</b>
          {verAnio ? (
            <span style={{ display: "inline-flex", gap: 8, alignItems: "center", background: C.ink, color: C.white, borderRadius: 20, padding: "3px 5px 3px 12px", fontSize: 12, fontWeight: 700 }}>
              Viendo solo {verAnio}
              <button type="button" onClick={() => setAnioSel(null)} style={{ border: "none", background: C.white, color: C.ink, borderRadius: 20, padding: "2px 10px", fontSize: 11.5, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>✕ Ver todos</button>
            </span>
          ) : null}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {grupo ? (
            <select value={cedulaAgregar} onChange={(e) => setCedulaAgregar(e.target.value)} aria-label="Cédula a la que se agrega el período" style={{ ...campo, width: "auto", height: 34 }}>
              {miembros.map((m) => <option key={m.id} value={m.id}>Para la cédula {m.cedula}</option>)}
            </select>
          ) : null}
          <button type="button" disabled={ocupado || estaBloqueada(memb(cedulaAgregar))} style={boton("oscuro")} onClick={() => setModal({ tipo: "agregar", docId: grupo ? cedulaAgregar : d.id })}>➕ Agregar período</button>
        </div>
      </div>
      {seguir ? (
        <div role="status" style={{ background: C.greenBg, color: C.green, borderRadius: 10, padding: "10px 13px", margin: "10px 0", fontSize: 13, fontWeight: 700, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <span>✓ «{seguir.nombre}» confirmado. {seguir.sig ? `Sigue: «${seguir.sig.nombre}».` : "Todos los períodos están confirmados: ya puedes aprobar al trabajador (más abajo)."}</span>
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
            {seguir.sig ? <button type="button" style={boton("oscuro")} onClick={() => irAlPeriodo(seguir.sig.clave)}>Siguiente período por revisar →</button> : null}
            <button type="button" aria-label="Cerrar este aviso" style={{ ...boton("claro"), height: 30 }} onClick={() => setSeguir(null)}>✕</button>
          </span>
        </div>
      ) : null}
      {periodosVista.map((p) => {
        const docId = grupo ? p._doc : d.id;
        const orig = grupo ? { ...p, clave: p._clave } : p;
        const m = memb(docId);
        const bl = estaBloqueada(m);
        return (
          <div key={`${d.id}|${p.clave}|${(p.revision && p.revision.cuando) || ""}|${(p.revision && p.revision.estado) || ""}|${p.empresaOk || ""}|${bl ? "b" : ""}`} id={`per-${d.id}-${p.clave}`} style={seguir && seguir.sig && seguir.sig.clave === p.clave ? { outline: `3px solid ${C.ink}`, outlineOffset: 3, borderRadius: 12 } : undefined}>
            <EditorPeriodo etiquetas={etiquetasP[p.clave] || []} cedula={grupo ? p._cedula : ""} aniosPerdidos={(datos) => aniosQueQuedanSinPeriodo(d, p.clave, datos)} p={orig} atlas={atlasDe(docId)} ocupado={ocupado} bloqueado={bl} onGuardar={(clave, datos) => { onGuardarPeriodo(clave, datos, docId); if (datos.estado === "Confirmado" || datos.estado === "Corregido") setPendConf({ clave: p.clave, antes: (orig.revision && orig.revision.cuando) || "" }); }} soportes={soportesDePeriodo(soportes, docId, orig.clave)} subiendo={subiendoClave === `${docId}|${orig.clave}`} onSubir={(per, archivos) => onSubir(per, archivos, docId)} onQuitar={onQuitar} onSeparar={(per) => setModal({ tipo: "separar", p: per, docId })} onAgregarSiguiente={(ini) => setModal({ tipo: "agregar", docId, inicial: ini })} onQuitarPeriodo={(clave) => onQuitarPeriodo(clave, docId)} onCambiarEmpresa={(clave, e) => onCambiarEmpresa(clave, e, docId)} />
          </div>
        );
      })}
      {avisoCruce ? <div style={{ background: C.amberBg, color: C.amber, borderRadius: 8, padding: "8px 12px", marginTop: 10, fontSize: 12.5 }}>⚠ {avisoCruce} Quedó guardado; es solo un aviso para que revises si el período está repetido o falta separarlo.</div> : null}
      {error ? <div style={{ marginTop: 10, color: C.red, fontSize: 13, fontWeight: 700 }}>{error}</div> : null}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
        {grupo
          ? miembros.map((m) => <button key={m.id} type="button" disabled={ocupado || estaBloqueada(m)} style={boton("verde")} onClick={() => onConfirmarPersona(m.id)}>Confirmar cédula {m.cedula} (todos sus períodos)</button>)
          : <button type="button" disabled={ocupado || bloqueado} style={boton("verde")} onClick={() => onConfirmarPersona(d.id)}>Confirmar persona (todos los períodos)</button>}
      </div>
      {cedulas.map((m) => <BloqueAprobacion key={m.id} d={m} titulo={grupo ? `Aprobación · cédula ${m.cedula}` : "Aprobación del trabajador"} motivos={motivosDe(m)} ocupado={ocupado} puedeReabrir={puedeReabrir} onAprobar={() => onAprobar(m.id)} onReabrir={(nota) => onReabrir(nota, m.id)} />)}
      {modal && modal.tipo === "agregar" ? <AgregarPeriodoModal d={memb(modal.docId)} inicial={modal.inicial} anio={modal.anio} onGuardar={(f) => onAgregarPeriodo(f, modal.docId)} onSubir={(per, archivos) => onSubir(per, archivos, modal.docId)} onCerrar={() => setModal(null)} /> : null}
      {periodoModal ? <SepararModal d={memb(modal.docId)} p={periodoModal} onGuardar={(clave, datos) => onSepararPeriodo(clave, datos, modal.docId)} onSubir={(per, archivos) => onSubir(per, archivos, modal.docId)} onCerrar={() => setModal(null)} /> : null}
      <div style={{ marginTop: 18, paddingTop: 12, borderTop: `1px solid ${C.border}`, fontSize: 12.5, color: C.slate }}>
        <b style={{ color: C.ink }}>Liquidaciones y soportes</b><br />
        Las liquidaciones de 2026 ya están en ATLAS (Nómina → Liquidación de Trabajador). Las liquidaciones antiguas (foto o PDF) se adjuntan dentro de cada período, con el botón «Adjuntar liquidación».
      </div>
    </div>
  );
}

export default function DepuracionTrabajadores({ currentUser, esAdmin = false, onVolver, onLogout }) {
  // (2026-12-15) Abrir (reabrir) trabajadores aprobados: administrador o quien tenga el interruptor «depuracionReabrir» (Usuarios → Accesos especiales).
  const puedeReabrir = !!esAdmin || !!(currentUser && currentUser.depuracionReabrir);
  const { lista: personasRaw, error: errP } = useColeccion(COL);
  const { lista: trabajadores } = useColeccion("nomina_trabajadores");
  const { lista: soportes } = useColeccion(COL_SOPORTES);
  const { lista: liqsRetiro } = useColeccion("nomina_liquidaciones_retiro"); // (2026-12-21) solo lectura: para saber qué años tienen la liquidación subida y si está pagada
  const [subiendoClave, setSubiendoClave] = useState("");
  const [filtros, setFiltros] = useState({ texto: "", anio: "", empresa: "", estado: "", tipo: "", fechas: "", vinculo: "" });
  const [selId, setSelId] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [avisoCruce, setAvisoCruce] = useState("");
  const [preview, setPreview] = useState(null); // { tipo, archivo, plan }
  const fileRef = useRef(null);
  const quien = currentUser?.name || currentUser?.username || "";

  const docs = useMemo(() => (personasRaw || []).filter((d) => d.periodos), [personasRaw]);
  const mapaDocs = useMemo(() => { const m = {}; docs.forEach((d) => { m[d.id] = d; }); return m; }, [docs]);
  const atlasPorId = useMemo(() => indexarAtlas(trabajadores || []), [trabajadores]);
  const filas = useMemo(() => filasLista(docs, filtros), [docs, filtros]);
  const todasFilas = useMemo(() => filasLista(docs, {}), [docs]);
  const anios = useMemo(() => aniosDisponibles(docs), [docs]);
  const conteo = useMemo(() => { const c = { por_revisar: 0, pendiente: 0, no_confirmado: 0, confirmado: 0, aprobado: 0 }; todasFilas.forEach((f) => { c[f.estado]++; }); return c; }, [todasFilas]);
  const fechasPorId = useMemo(() => { const m = {}; const hoy = hoyBogotaISO(); todasFilas.forEach((f) => { m[f.id] = resumenFechas(f.esGrupo ? docCombinado(f.miembros) : f.miembros[0], { hoy }); }); return m; }, [todasFilas]);
  const liqCtx = useMemo(() => ({ soportes: soportes || [], atlasPorId, liqs: liqsRetiro || [] }), [soportes, atlasPorId, liqsRetiro]);
  const faltaPorId = useMemo(() => { const m = {}; todasFilas.forEach((f) => { m[f.id] = aniosQueFaltan(liquidacionesPorAnio(f.miembros, liqCtx)); }); return m; }, [todasFilas, liqCtx]);
  const nFalta = useMemo(() => Object.values(faltaPorId).filter((a) => a.length).length, [faltaPorId]);
  const [soloFalta, setSoloFalta] = useState(false);
  const filasVista = useMemo(() => (soloFalta ? filas.filter((f) => (faltaPorId[f.id] || []).length) : filas), [soloFalta, filas, faltaPorId]);
  const sel = mapaDocs[selId] || null;
  const miembrosSel = useMemo(() => (sel ? miembrosDeGrupo(docs, sel) : []), [docs, sel]);
  const esGrupoSel = miembrosSel.length > 1;
  const dSel = useMemo(() => (esGrupoSel ? docCombinado(miembrosSel) : sel), [esGrupoSel, miembrosSel, sel]);
  const sugerenciasSel = useMemo(() => {
    const vistos = new Set(); const salida = [];
    miembrosSel.forEach((m) => candidatosMismaPersona(docs, m).forEach((c) => { if (!vistos.has(c.id) && !miembrosSel.some((x) => x.id === c.id)) { vistos.add(c.id); salida.push(c); } }));
    return salida;
  }, [docs, miembrosSel]);
  const docDe = (docId) => (docId && mapaDocs[docId]) || sel;

  async function guardar(id, docObj) {
    setOcupado(true); setError("");
    let ok = true;
    try {
      const { id: _omitir, ...datos } = docObj;
      await setDoc(doc(db, COL, id), { ...datos, actualizadoPor: quien, actualizadoEn: new Date().toISOString() });
    } catch (e) {
      console.error(e); ok = false; setError("No se pudo guardar. Revisa tu conexión e inténtalo otra vez.");
    }
    setOcupado(false);
    return ok;
  }
  // Escribe varios documentos a la vez (agrupar, desagrupar, marcas de un grupo).
  async function guardarLote(escribir) {
    if (!escribir.length) return true;
    setOcupado(true); setError("");
    let ok = true;
    try {
      const lote = writeBatch(db);
      escribir.forEach((e) => { const { id: _omitir, ...datos } = e.doc; lote.set(doc(db, COL, e.id), { ...datos, actualizadoPor: quien, actualizadoEn: new Date().toISOString() }); });
      await lote.commit();
    } catch (e) {
      console.error(e); ok = false; setError("No se pudo guardar. Revisa tu conexión e inténtalo otra vez.");
    }
    setOcupado(false);
    return ok;
  }
  const ahora = () => new Date().toISOString();
  // Adjuntar fotos / PDF de liquidaciones a un período (Storage + un documento por archivo).
  async function subirSoportes(periodo, archivos, docId) {
    const dd = docDe(docId);
    if (!dd) return;
    setSubiendoClave(`${dd.id}|${periodo.clave}`); setError("");
    const fallos = [];
    for (const f of archivos) {
      const v = validarSoporte(f);
      if (!v.ok) { fallos.push(v.error); continue; }
      try {
        const prep = await prepararArchivo(f);
        const ruta = rutaSoporte(dd.cedula, prep.nombre, Date.now());
        const r = storageRef(storage, ruta);
        await uploadBytes(r, prep.blob, { contentType: prep.tipo });
        const url = await getDownloadURL(r);
        await setDoc(doc(collection(db, COL_SOPORTES)), {
          personaId: dd.id, cedula: dd.cedula, periodoClave: periodo.clave, empresa: periodo.empresa,
          nombre: f.name, tipo: prep.tipo, tam: prep.blob.size, ruta, url, subidoPor: quien, subidoEn: ahora(),
        });
      } catch (e) {
        console.error(e);
        fallos.push(`No se pudo subir «${f.name}». Revisa tu conexión; si sigue fallando, avisa al administrador (puede ser el permiso de Storage).`);
      }
    }
    if (fallos.length) setError(fallos.join(" "));
    setSubiendoClave("");
    return fallos;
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
  function guardarPeriodo(clave, datos, docId) {
    const dd = docDe(docId);
    const r = aplicarRevision(dd, clave, datos, quien, ahora());
    if (!r.ok) { setError(r.error); return; }
    setAvisoCruce((r.avisos || []).join(" "));
    guardar(dd.id, r.doc);
  }
  function confirmarTodo(docId) {
    const dd = docDe(docId);
    const r = confirmarPersona(dd, quien, ahora());
    if (!r.ok) { setError(r.error); return; }
    guardar(dd.id, r.doc);
  }
  const resolver = (idAviso, docId) => { const dd = docDe(docId); guardar(dd.id, resolverAviso(dd, idAviso)); };
  // Devuelven { ok, error } para que la ventana muestre el error y se cierre sola si salió bien.
  async function guardarYDevolver(r, docId) {
    if (!r.ok) return r;
    const ok = await guardar(docDe(docId).id, r.doc);
    return ok ? r : { ok: false, error: "No se pudo guardar. Revisa tu conexión e inténtalo otra vez." };
  }
  const agregarPeriodoFn = (datos, docId) => guardarYDevolver(agregarPeriodo(docDe(docId), datos, quien, ahora()), docId);
  const separarPeriodoFn = (clave, datos, docId) => guardarYDevolver(separarPeriodo(docDe(docId), clave, datos, quien, ahora()), docId);
  function cambiarEmpresaFn(clave, empresaNueva, docId) {
    const dd = docDe(docId);
    const r = cambiarEmpresaPeriodo(dd, clave, empresaNueva, quien, ahora());
    if (!r.ok) { setError(r.error); return; }
    setError(""); setAvisoCruce((r.avisos || []).join(" "));
    guardar(dd.id, r.doc);
  }
  async function quitarPeriodoFn(clave, docId) {
    const r = await guardarYDevolver(quitarPeriodo(docDe(docId), clave), docId);
    if (!r.ok) setError(r.error);
  }
  async function aprobarFn(docId) {
    const dd = docDe(docId);
    const hoy = hoyBogotaISO();
    const opts = esGrupoSel ? { hoy, items: avisosDeMiembro(inconsistenciasPersona(dSel, { hoy }), dd.id) } : { hoy };
    const r = await guardarYDevolver(aprobarPersona(dd, quien, ahora(), opts), docId);
    if (!r.ok) setError(r.error);
  }
  function marcarFechaFn(id, nota, tipo = "correcto") {
    const r = esGrupoSel ? marcarFechaGrupo(miembrosSel, id, nota, quien, ahora(), hoyBogotaISO(), tipo) : marcarFechaCorrecta(sel, id, nota, quien, ahora(), hoyBogotaISO(), tipo);
    if (!r.ok) { setError(r.error); return; }
    setError("");
    if (esGrupoSel) guardarLote(r.escribir); else guardar(sel.id, r.doc);
  }
  function quitarMarcaFechaFn(id) {
    const r = esGrupoSel ? quitarMarcaGrupo(miembrosSel, id) : quitarMarcaFecha(sel, id);
    if (!r.ok) { setError(r.error); return; }
    setError("");
    if (esGrupoSel) guardarLote(r.escribir); else guardar(sel.id, r.doc);
  }
  const reabrirFn = (nota, docId) => guardarYDevolver(reabrirPersona(docDe(docId), nota, quien, ahora()), docId);
  // Agrupar cédulas de una misma persona (solo la vista) y desagrupar.
  async function agruparFn(ids, principalId) {
    const r = agruparPersonas(docs, ids, principalId, quien, ahora());
    if (!r.ok) { setError(r.error); return; }
    if (await guardarLote(r.escribir)) setSelId(principalId);
  }
  async function desagruparFn() {
    const r = desagruparPersonas(docs, sel);
    if (!r.ok) { setError(r.error); return; }
    await guardarLote(r.escribir);
  }
  const descartarSugerenciaFn = (ids) => guardarLote(miembrosSel.map((m) => ({ id: m.id, doc: descartarSugerencia(m, ids) })));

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
      setPreview({ tipo: "excel", archivo: archivo.name, plan: planCarga(mapaDocs, armarPersonas(periodos, revisar), ahora()) });
    } catch (err) {
      setError(err.message || String(err));
    }
    setOcupado(false);
  }
  function verAtlas() {
    setError(""); setAviso("");
    const nuevas = personasNuevasDesdeAtlas(trabajadores || [], ANIO_ATLAS, mapaDocs);
    const plan = planCarga(mapaDocs, nuevas, ahora());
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
      ["Cédula", "Nombre", "Empresa (vigente)", "Empresa (base)", "Empresa (corregida)", "Tipo de nómina", "Vinculación", "Cargo", "Área", "Años (base)", "Primer año", "Último año", "Ingreso", "Retiro", "Estado de revisión", "Fuente o evidencia", "Nota", "Revisado por", "Fecha de revisión", "Origen", "Aprobación", "Aprobado por", "Fecha de aprobación", "Fuentes de la base"],
      h.map((x) => [x.cedula, x.nombre, x.empresa, x.empresaBase, x.empresaCorregida, x.tipoNomina || "Sin definir", x.vinculo, x.cargo, x.area, x.aniosBase, x.primerAnio, x.ultimoAnio, f(x.ingreso), f(x.retiro), x.estado, x.evidencia, x.nota, x.por, x.cuando ? fmtFecha(String(x.cuando).slice(0, 10)) : "", x.origen, x.aprobado, x.aprobadoPor, x.aprobadoEn ? fmtFecha(String(x.aprobadoEn).slice(0, 10)) : "", x.fuentes]),
      [14, 38, 18, 18, 20, 20, 14, 26, 20, 12, 11, 11, 12, 12, 20, 30, 30, 18, 14, 16, 12, 18, 14, 40]), "Historial");
    XLSX.utils.book_append_sheet(wb, hoja(
      ["Año", "Empresa", "Cédula", "Nombre", "Ingreso", "Retiro", "Estado de revisión"],
      filasPorAnio(docs).map((x) => [x.anio, x.empresa, x.cedula, x.nombre, f(x.ingreso), f(x.retiro), x.estado]),
      [8, 18, 14, 38, 12, 12, 20]), "Por año");
    XLSX.utils.book_append_sheet(wb, hoja(
      ["Tipo de nómina", "Cédula", "Nombre", "Empresa", "Cargo", "Área", "Ingreso", "Retiro", "Estado"],
      filasPorTipo(docs).map((x) => [x.tipo, x.cedula, x.nombre, x.empresa, x.cargo, x.area, f(x.ingreso), f(x.retiro), x.estado]),
      [22, 14, 38, 18, 26, 20, 12, 12, 20]), "Por tipo de nómina");
    XLSX.utils.book_append_sheet(wb, hoja(
      ["Cédula", "Nombre", "Empresa", "Ingreso", "Retiro", "Área donde estaba", "Cargo", "¿Siguió como empleado?", "Vinculación sugerida por el cargo", "Estado"],
      filasAprendices(docs).map((x) => [x.cedula, x.nombre, x.empresa, f(x.ingreso), f(x.retiro), x.area, x.cargo, x.siguio ? "Sí" : "No", x.sugerido ? "Sí, falta confirmar" : "", x.estado]),
      [14, 38, 18, 12, 12, 24, 26, 22, 30, 20]), "Aprendices SENA");
    XLSX.utils.book_append_sheet(wb, hoja(
      ["Cédula", "Nombre", "Período", "Cuándo", "Quién", "Campo", "Antes", "Después", "Marca"],
      filasCambios(docs).map((x) => [x.cedula, x.nombre, x.periodo, x.cuando ? `${fmtFecha(String(x.cuando).slice(0, 10))} ${String(x.cuando).slice(11, 16)}`.trim() : "", x.por, x.campo, x.antes, x.despues, x.marca]),
      [14, 38, 26, 18, 18, 18, 24, 24, 22]), "Cambios");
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
          {["por_revisar", "pendiente", "no_confirmado", "confirmado", "aprobado"].map(chip)}
          <button type="button" aria-pressed={soloFalta} onClick={() => setSoloFalta((v) => !v)} title="Personas con algún año con retiro aprobado y sin la liquidación subida" style={{ border: `1px solid ${soloFalta ? C.amber : C.border}`, background: soloFalta ? C.amberBg : C.white, color: C.amber, borderRadius: 20, padding: "5px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>⚠ Falta liquidación · {nFalta}</button>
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
                  <select value={filtros.tipo} onChange={(e) => setFiltros((f) => ({ ...f, tipo: e.target.value }))} style={{ ...campo, gridColumn: "1 / -1" }} aria-label="Tipo de nómina"><option value="">Tipo de nómina: todos</option>{TIPOS_NOMINA.map((t) => <option key={t} value={t}>{t}</option>)}<option value={TIPO_SIN_DEFINIR}>Sin definir</option></select>
                  <select value={filtros.vinculo} onChange={(e) => setFiltros((f) => ({ ...f, vinculo: e.target.value }))} style={{ ...campo, gridColumn: "1 / -1" }} aria-label="Vinculación"><option value="">Vinculación: todas</option><option value="aprendiz">Aprendices SENA (alguna vez) · {docs.filter(tuvoAprendizaje).length}</option></select>
                  <select value={filtros.fechas} onChange={(e) => setFiltros((f) => ({ ...f, fechas: e.target.value }))} style={{ ...campo, gridColumn: "1 / -1" }} aria-label="Fechas"><option value="">Fechas: todas</option><option value="errores">Fechas: con errores</option><option value="avisos">Fechas: con avisos (errores o por revisar)</option><option value="orden">Fechas: en orden</option></select>
                </div>
                <div style={{ fontSize: 11.5, color: C.slate }}>{filasVista.length} de {todasFilas.length} personas · primero las que hay que revisar</div>
              </div>
              <div style={{ maxHeight: 620, overflow: "auto" }}>
                {personasRaw === null ? <div style={{ padding: 14, color: C.slate }}>Cargando…</div> : null}
                {filasVista.map((f) => {
                  const d = f.esGrupo ? docCombinado(f.miembros) : f.miembros[0];
                  const emp = [...new Set((d.periodos || []).map((p) => empresaVigente(p)))];
                  const nCorr = periodosConCorreccion(d);
                  const fch = fechasPorId[f.id];
                  const elegida = f.miembros.some((m) => m.id === selId);
                  return (
                    <div key={f.id} onClick={() => { setSelId(f.id); setError(""); setAvisoCruce(""); }} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") { setSelId(f.id); setError(""); setAvisoCruce(""); } }}
                      style={{ padding: "10px 12px", borderBottom: `1px solid ${C.border}`, cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 8, background: elegida ? "#EFEAF7" : C.white }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{d.nombre}</div>
                        <div style={{ color: C.slate, fontSize: 11.5, marginTop: 2, display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                          {f.esGrupo ? f.miembros.map((m) => <React.Fragment key={m.id}>{cedulaChip(m.cedula, m.id === principalDe(f.miembros).id)}</React.Fragment>) : <span>{d.cedula}</span>}
                          <span>· {emp.map((e) => nombreEmpresa(e).replace("Industrias ", "")).join(" → ")} · {d.anioMin === d.anioMax ? d.anioMin : `${d.anioMin}–${d.anioMax}`}</span>
                        </div>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                          {tiposDe(d).map((t) => <TipoTag key={t || "sin"} tipo={t} />)}
                          {(() => { const ap = aprendizajeDe(d); return ap.tiene ? <AprendizTag areas={ap.areas} sugerido={ap.sugerido} luegoEmpleado={ap.luegoEmpleado} /> : null; })()}
                          {f.esGrupo && f.aprobadas < f.total ? <span title="Cédulas aprobadas de esta persona" style={{ display: "inline-block", padding: "1px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: C.amberBg, color: C.amber, whiteSpace: "nowrap" }}>{f.aprobadas} de {f.total} aprobadas</span> : null}
                          {fch && fch.errores ? <span title="Hay fechas imposibles: se corrigen en el período" style={{ display: "inline-block", padding: "1px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: C.redBg, color: C.red, whiteSpace: "nowrap" }}>⚠ {fch.errores} {fch.errores === 1 ? "error" : "errores"} de fechas</span> : null}
                          {fch && fch.porCorregir ? <span title="Marcadas «No es correcto»: hay que corregir las fechas" style={{ display: "inline-block", padding: "1px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: C.redBg, color: C.red, whiteSpace: "nowrap" }}>{fch.porCorregir} por corregir</span> : null}
                          {fch && fch.porRevisar ? <span title="Fechas que no concuerdan: se corrigen o se marcan «Es correcto»" style={{ display: "inline-block", padding: "1px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: C.amberBg, color: C.amber, whiteSpace: "nowrap" }}>{fch.porRevisar} {fch.porRevisar === 1 ? "fecha por revisar" : "fechas por revisar"}</span> : null}
                          {fch && !fch.errores && !fch.porRevisar && !fch.porCorregir ? <span style={{ display: "inline-block", padding: "1px 8px", borderRadius: 20, fontSize: 11, fontWeight: 600, background: C.gris, color: C.slate, whiteSpace: "nowrap" }}>✓ Fechas en orden</span> : null}
                          {(faltaPorId[f.id] || []).length ? <span title="Años con el retiro aprobado y sin la liquidación subida" style={{ display: "inline-block", padding: "1px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: C.amberBg, color: C.amber, whiteSpace: "nowrap" }}>⚠ Falta liquidación: {faltaPorId[f.id].join(", ")}</span> : null}
                          {nCorr ? <span title="Períodos con la empresa o los años corregidos (la base original se conserva)" style={{ display: "inline-block", padding: "1px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: C.amberBg, color: C.amber, whiteSpace: "nowrap" }}>✎ {nCorr} {nCorr === 1 ? "corregido" : "corregidos"}</span> : null}
                        </div>
                      </div>
                      <Pill est={f.estado} />
                    </div>
                  );
                })}
                {personasRaw !== null && !filasVista.length && docs.length ? <div style={{ padding: 14, color: C.slate, fontSize: 13 }}>Nadie coincide con esos filtros.</div> : null}
              </div>
            </div>
            {sel ? (
              <Detalle d={dSel} miembros={esGrupoSel ? miembrosSel : null} sugerencias={sugerenciasSel} atlasPorId={atlasPorId} ocupado={ocupado} error={error} avisoCruce={avisoCruce} onGuardarPeriodo={guardarPeriodo} onConfirmarPersona={confirmarTodo} onResolver={resolver} soportes={soportes || []} liqs={liqsRetiro || []} subiendoClave={subiendoClave} onSubir={subirSoportes} onQuitar={quitarSoporte} puedeReabrir={puedeReabrir} onAgregarPeriodo={agregarPeriodoFn} onSepararPeriodo={separarPeriodoFn} onQuitarPeriodo={quitarPeriodoFn} onCambiarEmpresa={cambiarEmpresaFn} onAprobar={aprobarFn} onReabrir={reabrirFn} onMarcarFecha={marcarFechaFn} onQuitarMarcaFecha={quitarMarcaFechaFn} onAgrupar={agruparFn} onDescartarSugerencia={descartarSugerenciaFn} onDesagrupar={desagruparFn} />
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

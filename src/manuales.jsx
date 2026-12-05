// ─── MANUALES POR ÁREA ───────────────────────────────────────────────────────
// (2026-12-05, a pedido de Fredy) Pantalla «📖 Manuales» de la barra principal de ATLAS. Solo lectura: muestra los manuales de
// `manuales-contenido.js` de las áreas que la persona ya tiene activas (el administrador ve todos) y tiene buscador.
// No escribe nada ni crea colecciones. Los clientes no la ven (App.js).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { MANUALES } from "./manuales-contenido";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

function textoSeccion(sec) {
  const partes = [sec.titulo, sec.donde, sec.resumen, ...(sec.pasos || []), ...(sec.reglas || []), ...(sec.ojo || []), ...(sec.noHace || [])];
  (sec.faq || []).forEach(([p, r]) => partes.push(p, r));
  if (sec.tabla) { partes.push(...sec.tabla.cabeceras); sec.tabla.filas.forEach((f) => partes.push(...f)); }
  return partes.filter(Boolean);
}

function fechaLarga(iso) {
  const [a, m, d] = String(iso || "").split("-").map(Number);
  const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  return a && m && d ? `${d} de ${meses[m - 1]} de ${a}` : "—";
}

function Caja({ T, color, bg, titulo, items }) {
  return (
    <div style={{ background: bg, border: `1px solid ${color}33`, borderRadius: 10, padding: "10px 14px", marginTop: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 4 }}>{titulo}</div>
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: T.ink, lineHeight: 1.55 }}>
        {items.map((t, i) => <li key={i} style={{ marginBottom: 2 }}>{t}</li>)}
      </ul>
    </div>
  );
}

function Seccion({ T, sec }) {
  return (
    <section id={`manual-sec-${sec.id}`} style={{ background: T.white, border: `1px solid ${T.border}`, borderRadius: 14, padding: "18px 20px", marginBottom: 16, scrollMarginTop: 16 }}>
      <h3 style={{ margin: 0, fontSize: 17, color: T.ink, display: "flex", alignItems: "center", gap: 8 }}><span>{sec.icono}</span>{sec.titulo}</h3>
      {sec.donde && (
        <div style={{ display: "inline-block", marginTop: 8, fontSize: 12, fontWeight: 700, color: T.denim, background: T.denimBg, borderRadius: 99, padding: "3px 10px" }}>📍 {sec.donde}</div>
      )}
      {sec.resumen && <p style={{ margin: "10px 0 0", fontSize: 14, color: T.ink, lineHeight: 1.6 }}>{sec.resumen}</p>}
      {sec.pasos && sec.pasos.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: T.slate, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 4 }}>Paso a paso</div>
          <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13.5, color: T.ink, lineHeight: 1.6 }}>
            {sec.pasos.map((p, i) => <li key={i} style={{ marginBottom: 3 }}>{p}</li>)}
          </ol>
        </div>
      )}
      {sec.tabla && (
        <div style={{ marginTop: 12, overflowX: "auto", border: `1px solid ${T.border}`, borderRadius: 10 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr>{sec.tabla.cabeceras.map((c, i) => <th key={i} style={{ background: T.ink, color: T.white, textAlign: "left", padding: "8px 12px", fontSize: 11.5 }}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {sec.tabla.filas.map((f, i) => (
                <tr key={i} style={{ background: i % 2 ? T.canvas : T.white }}>
                  {f.map((c, j) => <td key={j} style={{ padding: "8px 12px", borderTop: `1px solid ${T.border}`, color: T.ink, fontWeight: j === 0 ? 700 : 400, verticalAlign: "top" }}>{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sec.reglas && sec.reglas.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: T.slate, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 4 }}>Reglas</div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: T.ink, lineHeight: 1.6 }}>
            {sec.reglas.map((r, i) => <li key={i} style={{ marginBottom: 3 }}>{r}</li>)}
          </ul>
        </div>
      )}
      {sec.ojo && sec.ojo.length > 0 && <Caja T={T} color={T.amber} bg={T.amberBg} titulo="Ten en cuenta" items={sec.ojo} />}
      {sec.noHace && sec.noHace.length > 0 && <Caja T={T} color={T.coral} bg={T.coralBg} titulo="Qué NO hace" items={sec.noHace} />}
      {sec.faq && sec.faq.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: T.slate, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 4 }}>Preguntas frecuentes</div>
          {sec.faq.map(([p, r], i) => (
            <details key={i} style={{ borderTop: i ? `1px solid ${T.border}` : "none", padding: "6px 0" }}>
              <summary style={{ cursor: "pointer", fontSize: 13.5, fontWeight: 700, color: T.ink }}>{p}</summary>
              <div style={{ fontSize: 13.5, color: T.ink, lineHeight: 1.6, padding: "6px 0 2px 16px" }}>{r}</div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}

export default function ManualesView({ T, puedeVerArea, esAdmin }) {
  const visibles = useMemo(() => MANUALES.filter((m) => esAdmin || (puedeVerArea && puedeVerArea(m.area))), [esAdmin, puedeVerArea]);
  const [manualId, setManualId] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [irA, setIrA] = useState(null);
  const refSup = useRef(null);

  const manual = visibles.find((m) => m.id === manualId) || (visibles.length === 1 ? visibles[0] : null);

  const resultados = useMemo(() => {
    const tokens = norm(busqueda).split(/\s+/).filter((t) => t.length > 1);
    if (!tokens.length) return null;
    const salida = [];
    visibles.forEach((m) => m.secciones.forEach((s) => {
      const lineas = textoSeccion(s);
      const todo = norm(lineas.join(" "));
      if (!tokens.every((t) => todo.includes(t))) return;
      const linea = lineas.slice(1).find((l) => tokens.some((t) => norm(l).includes(t))) || s.resumen || lineas[0] || "";
      salida.push({ manual: m, sec: s, linea });
    }));
    return salida;
  }, [busqueda, visibles]);

  useEffect(() => {
    if (!irA) return;
    const el = document.getElementById(`manual-sec-${irA}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    setIrA(null);
  }, [irA, manualId]);

  function abrir(m, secId) {
    setManualId(m.id);
    setBusqueda("");
    if (secId) setIrA(secId);
    else if (refSup.current) refSup.current.scrollIntoView({ block: "start" });
  }

  if (!visibles.length) {
    return (
      <div style={{ padding: 24, color: T.slate, fontSize: 14 }}>
        <h2 style={{ margin: 0, color: T.ink }}>📖 Manuales</h2>
        <p>Todavía no hay manuales para las áreas que tienes activas. Cuando se publiquen, aparecerán aquí.</p>
      </div>
    );
  }

  return (
    <div ref={refSup}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 14, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 24, color: T.ink }}>📖 Manuales</h2>
          <div style={{ fontSize: 13, color: T.slate, marginTop: 2 }}>Qué hace cada pantalla de ATLAS y cómo se usa. Solo ves las áreas que tienes activas.</div>
        </div>
        <div style={{ position: "relative", minWidth: 240, flex: "0 1 340px" }}>
          <span style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontSize: 13, pointerEvents: "none" }}>🔍</span>
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar en los manuales (ej. retardo, vacaciones)…"
            style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px 9px 32px", border: `1px solid ${T.border}`, borderRadius: 10, fontSize: 13, background: T.white, color: T.ink }}
          />
        </div>
      </div>

      {resultados ? (
        <div>
          <div style={{ fontSize: 13, color: T.slate, marginBottom: 10 }}>{resultados.length} resultado{resultados.length !== 1 ? "s" : ""} para «{busqueda.trim()}»</div>
          {resultados.length === 0 && <div style={{ background: T.white, border: `1px solid ${T.border}`, borderRadius: 12, padding: 18, fontSize: 13.5, color: T.slate }}>No encontré nada con esas palabras. Prueba con otra más corta, por ejemplo «permiso» o «quincena».</div>}
          {resultados.map((r, i) => (
            <button key={i} type="button" onClick={() => abrir(r.manual, r.sec.id)} style={{ display: "block", width: "100%", textAlign: "left", background: T.white, border: `1px solid ${T.border}`, borderRadius: 12, padding: "12px 16px", marginBottom: 8, cursor: "pointer" }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: T.denim, textTransform: "uppercase", letterSpacing: 0.5 }}>{r.manual.icono} {r.manual.titulo} › {r.sec.titulo}</div>
              <div style={{ fontSize: 13, color: T.ink, marginTop: 4, lineHeight: 1.5 }}>{r.linea}</div>
            </button>
          ))}
        </div>
      ) : !manual ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
          {visibles.map((m) => (
            <button key={m.id} type="button" onClick={() => abrir(m)} style={{ textAlign: "left", background: T.white, border: `1px solid ${T.border}`, borderRadius: 14, padding: "18px 20px", cursor: "pointer" }}>
              <div style={{ fontSize: 26 }}>{m.icono}</div>
              <div style={{ fontSize: 17, fontWeight: 800, color: T.ink, marginTop: 4 }}>{m.titulo}</div>
              <div style={{ fontSize: 13, color: T.slate, marginTop: 4, lineHeight: 1.5 }}>{m.descripcion}</div>
              <div style={{ fontSize: 11.5, color: T.slate, marginTop: 8 }}>{m.secciones.length} temas · Actualizado el {fechaLarga(m.actualizado)}</div>
            </button>
          ))}
        </div>
      ) : (
        <div>
          {visibles.length > 1 && (
            <button type="button" onClick={() => setManualId(null)} style={{ background: "none", border: "none", color: T.denim, fontWeight: 700, fontSize: 13, cursor: "pointer", padding: 0, marginBottom: 10 }}>← Todos los manuales</button>
          )}
          <div style={{ background: T.white, border: `1px solid ${T.border}`, borderRadius: 14, padding: "16px 20px", marginBottom: 16 }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: T.ink }}>{manual.icono} Manual de {manual.titulo}</div>
            <div style={{ fontSize: 13.5, color: T.slate, marginTop: 4 }}>{manual.descripcion}</div>
            <div style={{ fontSize: 12, color: T.slate, marginTop: 6 }}>Actualizado el {fechaLarga(manual.actualizado)}</div>
          </div>
          <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flexWrap: "wrap" }}>
            <nav style={{ flex: "0 0 210px", position: "sticky", top: 0, background: T.white, border: `1px solid ${T.border}`, borderRadius: 12, padding: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: T.slate, textTransform: "uppercase", letterSpacing: 0.6, padding: "2px 8px 6px" }}>Temas</div>
              {manual.secciones.map((s) => (
                <button key={s.id} type="button" onClick={() => setIrA(s.id)} style={{ display: "flex", gap: 8, width: "100%", textAlign: "left", background: "transparent", border: "none", borderRadius: 8, padding: "7px 8px", cursor: "pointer", fontSize: 12.5, color: T.ink }}>
                  <span>{s.icono}</span><span>{s.titulo}</span>
                </button>
              ))}
            </nav>
            <div style={{ flex: "1 1 420px", minWidth: 0 }}>
              {manual.secciones.map((s) => <Seccion key={s.id} T={T} sec={s} />)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

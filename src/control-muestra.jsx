import React, { useRef, useState } from "react";
import {
  CONTROLES, ultimoRegistro, controlDisponible, controlExigido, nuevoRegistro, validarRegistro, agregarRegistro, fechaCorta, registrosDe,
} from "./control-muestra-calculo";

// (2026-12-18, a pedido de Fredy) «Control de la muestra» dentro del detalle del prototipo (debajo de la Ruta crítica): quien revisa desde Corte
// registra, en orden, 1) medidas OK al cortar, 2) muestra aprobada y 3) medidas finales OK, cada uno con nota y una foto de evidencia.
// Los controles que faltan bloquean «Avanzar →» (la regla vive en App.js → mensajeBloqueoEtapa, con control-muestra-calculo.js).
function comprimirFoto(file, max = 1200) {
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

function FormularioControl({ T, c, onGuardar }) {
  const [nota, setNota] = useState("");
  const [foto, setFoto] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef(null);
  const btn = (bg, fg, bd) => ({ border: `1px solid ${bd}`, background: bg, color: fg, borderRadius: 9, padding: "8px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" });
  async function elegir(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    setLeyendo(true); setError("");
    try { setFoto(await comprimirFoto(f)); } catch (err) { setError("No se pudo leer la imagen. Prueba con otra."); }
    setLeyendo(false);
  }
  async function enviar(ok) {
    const msg = validarRegistro({ ok, nota });
    if (msg) { setError(msg); return; }
    setGuardando(true); setError("");
    try { await onGuardar({ ok, nota, fotoDataUrl: foto }); }
    catch (err) { setError(`No se pudo guardar. Revisa tu conexión e inténtalo de nuevo. (${err?.message || err})`); setGuardando(false); }
  }
  return (
    <div style={{ marginTop: 8 }}>
      <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} placeholder="Nota (obligatoria si no está bien)" aria-label={`Nota: ${c.titulo}`}
        style={{ width: "100%", boxSizing: "border-box", border: `1.5px solid ${T.border}`, borderRadius: 9, padding: 8, fontFamily: "inherit", fontSize: 13, resize: "vertical" }} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
        <input ref={ref} type="file" accept="image/*" style={{ display: "none" }} aria-label={`Foto: ${c.titulo}`} onChange={elegir} />
        <button type="button" onClick={() => ref.current && ref.current.click()} disabled={leyendo || guardando} style={btn(T.white, T.ink, T.border)}>{leyendo ? "Preparando…" : foto ? "📷 Cambiar foto" : "📷 Adjuntar foto"}</button>
        {foto && (
          <span style={{ position: "relative", display: "inline-block" }}>
            <img src={foto} alt="Foto adjunta" style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 8, border: `1px solid ${T.border}` }} />
            <button type="button" aria-label="Quitar la foto" onClick={() => setFoto(null)} style={{ position: "absolute", top: -6, right: -6, width: 18, height: 18, borderRadius: "50%", border: "none", background: "rgba(26,26,46,0.85)", color: "#fff", fontSize: 11, cursor: "pointer", padding: 0, lineHeight: "18px" }}>×</button>
          </span>
        )}
      </div>
      {error && <div style={{ marginTop: 8, background: T.coralBg, color: T.coral, borderRadius: 8, padding: "6px 10px", fontSize: 12.5, fontWeight: 700 }}>{error}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <button type="button" disabled={guardando || leyendo} onClick={() => enviar(true)} style={{ ...btn(T.jade, "#fff", T.jade), opacity: guardando ? 0.5 : 1 }}>{guardando ? "Guardando…" : "✓ Está bien"}</button>
        <button type="button" disabled={guardando || leyendo} onClick={() => enviar(false)} style={{ ...btn(T.coral, "#fff", T.coral), opacity: guardando ? 0.5 : 1 }}>✗ Hay que corregir</button>
      </div>
    </div>
  );
}

export function ControlMuestraPanel({ T, item, stageIdx, iCorte, puedeRegistrar, usuario, subirFoto, onGuardar, onAmpliar }) {
  const cm = item && item.controlMuestra;
  const [reabierto, setReabierto] = useState(null); // control que se está volviendo a registrar
  const exigido = controlExigido(item, stageIdx, iCorte);
  const pill = (bg, fg, t) => <span style={{ background: bg, color: fg, borderRadius: 999, padding: "2px 10px", fontSize: 11.5, fontWeight: 800 }}>{t}</span>;

  async function guardar(c, { ok, nota, fotoDataUrl }) {
    const url = fotoDataUrl ? await subirFoto(fotoDataUrl) : null;
    const reg = nuevoRegistro({ control: c.id, ok, nota, foto: url, por: usuario });
    await onGuardar(agregarRegistro(cm, reg), `${c.emoji} Control de la muestra · ${c.titulo}: ${ok ? "✓ Está bien" : "✗ Hay que corregir"}${reg.nota ? ` — ${reg.nota}` : ""}${url ? " (con foto)" : ""}`);
    setReabierto(null);
  }

  const historial = [...registrosDe(cm)].reverse();
  return (
    <div style={{ background: T.white, borderRadius: 12, padding: "14px 18px", border: `1px solid ${T.border}`, marginBottom: 12 }} data-testid="panel-control-muestra">
      <div style={{ fontSize: 13, fontWeight: 700, color: T.ink }}>Control de la muestra</div>
      <div style={{ fontSize: 12, color: T.slate, marginTop: 2 }}>Los registra quien revisa desde Corte, en orden. Cada uno guarda quién, cuándo, nota y foto.</div>
      {!exigido && <div style={{ fontSize: 12, color: T.amber, background: T.amberBg, borderRadius: 8, padding: "6px 10px", marginTop: 8, fontWeight: 600 }}>Este prototipo ya había pasado de Corte cuando se creó este control, así que no se le exige. Si quieres, puedes registrarlo igual.</div>}
      {CONTROLES.map((c) => {
        const r = ultimoRegistro(cm, c.id);
        const disp = controlDisponible(cm, c.id, stageIdx, iCorte);
        const mostrarForm = puedeRegistrar && disp.ok && (!r || reabierto === c.id);
        const borde = r ? (r.ok ? "#BFE3D0" : "#F3C6BF") : disp.ok ? T.denim : T.border;
        const fondo = r ? (r.ok ? T.jadeBg : T.coralBg) : disp.ok ? "#F6F9FD" : T.white;
        return (
          <div key={c.id} data-testid={`control-${c.id}`} style={{ border: `1.5px solid ${borde}`, background: fondo, borderRadius: 12, padding: 12, marginTop: 10, opacity: !r && !disp.ok ? 0.6 : 1 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontWeight: 800, fontSize: 13.5, color: T.ink }}>
              <span>{c.n}. {c.titulo}</span>
              {r ? (r.ok ? pill(T.jadeBg, T.jade, "✓ OK") : pill(T.coralBg, T.coral, "✗ Corregir"))
                : disp.ok ? pill(T.amberBg, T.amber, "Por registrar") : pill(T.canvas, T.slate, `🔒 ${disp.motivo || "Aún no toca"}`)}
            </div>
            <div style={{ fontSize: 12, color: T.slate, marginTop: 2 }}>{c.sub}</div>
            {r && (
              <div style={{ marginTop: 6 }}>
                <div style={{ fontSize: 12, color: T.slate }}>{r.por || "—"} · {fechaCorta(r.cuando)}</div>
                {r.nota && <div style={{ fontSize: 13, marginTop: 4, color: T.ink }}>{r.nota}</div>}
                {r.foto && (
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
                    <img src={r.foto} alt={`Foto del control: ${c.titulo}`} onClick={() => onAmpliar([r.foto], 0, `${c.titulo} · ${r.por || ""}`)} title="Toca para ampliar"
                      style={{ width: 54, height: 54, objectFit: "cover", borderRadius: 8, border: `1px solid ${T.border}`, cursor: "zoom-in" }} />
                    <span style={{ fontSize: 12, color: T.slate }}>Foto adjunta · toca para ampliar</span>
                  </div>
                )}
                {puedeRegistrar && reabierto !== c.id && (
                  <button type="button" onClick={() => setReabierto(c.id)} style={{ marginTop: 8, border: `1px solid ${T.border}`, background: T.white, color: T.ink, borderRadius: 9, padding: "6px 12px", fontWeight: 700, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>{r.ok ? "Corregir registro" : "Volver a registrar"}</button>
                )}
              </div>
            )}
            {mostrarForm && <FormularioControl key={`${c.id}-${registrosDe(cm).length}`} T={T} c={c} onGuardar={(d) => guardar(c, d)} />}
            {!r && disp.ok && !puedeRegistrar && <div style={{ fontSize: 12, color: T.slate, marginTop: 6 }}>Lo registra quien revisa desde Corte.</div>}
          </div>
        );
      })}
      {historial.length > 0 && (
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer", fontSize: 12.5, fontWeight: 700, color: T.slate }}>Historial de controles ({historial.length})</summary>
          <div style={{ marginTop: 6, fontSize: 12.5, display: "flex", flexDirection: "column", gap: 4 }}>
            {historial.map((h) => (
              <div key={h.id}><b>{fechaCorta(h.cuando)}</b> · {h.por || "—"} · {(CONTROLES.find((c) => c.id === h.control) || {}).titulo}: {h.ok ? "✓ OK" : "✗ Corregir"}{h.nota ? ` — ${h.nota}` : ""}</div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

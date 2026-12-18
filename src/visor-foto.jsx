import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// (2026-12-18, a pedido de Fredy) Visor para ampliar fotos: se abre grande encima de todo, con X, flechas (si hay varias) y Esc.
// `fotos` = lista de links; `indice` = cuál se ve; `onCambiar(i)` mueve; `onCerrar()` cierra. Reutilizable en cualquier pantalla.
export function VisorFoto({ fotos, indice, onCambiar, onCerrar, titulo }) {
  const lista = fotos || [];
  const n = lista.length;
  useEffect(() => {
    function tecla(e) {
      if (e.key === "Escape") onCerrar();
      else if (e.key === "ArrowRight" && n > 1) onCambiar((indice + 1) % n);
      else if (e.key === "ArrowLeft" && n > 1) onCambiar((indice - 1 + n) % n);
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [indice, n, onCambiar, onCerrar]);
  if (!n || indice == null || !lista[indice]) return null;
  const flecha = { position: "absolute", top: "50%", transform: "translateY(-50%)", width: 44, height: 44, borderRadius: "50%", border: "none", background: "rgba(255,255,255,0.92)", fontSize: 22, fontWeight: 800, cursor: "pointer" };
  return (
    <div role="dialog" aria-label="Foto ampliada" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}
      style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(14,16,30,0.86)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ position: "relative", maxWidth: "94vw", maxHeight: "92vh", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
        <img src={lista[indice]} alt={titulo || "Foto"} style={{ maxWidth: "92vw", maxHeight: "84vh", objectFit: "contain", background: "#fff", borderRadius: 10 }} />
        <div style={{ color: "#fff", fontSize: 13, fontWeight: 600 }}>{titulo ? `${titulo} · ` : ""}{n > 1 ? `${indice + 1} de ${n}` : ""}</div>
        <button aria-label="Cerrar foto" onClick={onCerrar} style={{ position: "absolute", top: -14, right: -14, width: 36, height: 36, borderRadius: "50%", border: "none", background: "#fff", fontSize: 20, fontWeight: 800, cursor: "pointer", boxShadow: "0 2px 10px rgba(0,0,0,0.35)" }}>×</button>
      </div>
      {n > 1 && <button aria-label="Foto anterior" onClick={() => onCambiar((indice - 1 + n) % n)} style={{ ...flecha, left: 16 }}>‹</button>}
      {n > 1 && <button aria-label="Foto siguiente" onClick={() => onCambiar((indice + 1) % n)} style={{ ...flecha, right: 16 }}>›</button>}
    </div>
  );
}

// Imagen que se amplía al tocarla (una sola foto). Se abre encima de todo (portal) y no deja pasar el clic a la fila/tarjeta donde esté.
// Para quitar o cambiar la imagen, cada pantalla pone sus botones aparte (así tocar la imagen nunca la cambia por error).
export function ImagenAmpliable({ src, alt, style, titulo }) {
  const [abierta, setAbierta] = useState(false);
  if (!src) return null;
  return (
    <>
      <img src={src} alt={alt || ""} title="Toca para ampliar" onClick={(e) => { e.stopPropagation(); setAbierta(true); }} style={{ cursor: "zoom-in", ...style }} />
      {abierta && createPortal(
        <div onClick={(e) => e.stopPropagation()}>
          <VisorFoto fotos={[src]} indice={0} titulo={titulo} onCambiar={() => {}} onCerrar={() => setAbierta(false)} />
        </div>, document.body)}
    </>
  );
}

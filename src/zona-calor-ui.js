// (2026-11-30) Estilos y formatos compartidos por las pantallas de Zona Calor (menú lateral, Sublimación, cuadre de insumos).
export const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", amber: "#C47C1A", amberBg: "#FDF5E6", violet: "#7A55B3", violetBg: "#F0EAF8",
};
export const fmt = (n) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(Number(n) || 0)).toLocaleString("es-CO")}`;
export const fmt1 = (n) => (Number(n) || 0).toLocaleString("es-CO", { maximumFractionDigits: 1 });
export const pill = (bg, color) => ({ display: "inline-block", padding: "2px 10px", borderRadius: 20, fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap", background: bg, color });
export const btn = (deshabilitado) => ({ padding: "9px 16px", borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: deshabilitado ? "not-allowed" : "pointer", opacity: deshabilitado ? 0.6 : 1, border: "none", background: C.ink, color: "#fff" });
export const btnClaro = (deshabilitado) => ({ ...btn(deshabilitado), background: C.white, color: C.ink, border: `1px solid ${C.border}` });
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const DIAS_SEM = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
export const etiquetaDia = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${DIAS_SEM[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, "0")}`;
};
export const fmtFecha = (iso) => String(iso || "").split("-").reverse().join("/");
export const etiquetaMes = (mm) => `${MESES[Number(String(mm).slice(5, 7)) - 1] || ""} ${String(mm).slice(0, 4)}`;
export const caja = { background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "14px 16px" };
export const tarjeta = (bg, col, k, v, s) => ({ bg, col, k, v, s });

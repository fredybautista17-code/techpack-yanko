// (2026-12-18, a pedido de Fredy) Control de la muestra en la Ruta crítica del prototipo: quien revisa desde Corte registra
// 1) medidas OK al cortar, 2) muestra aprobada (¿quedó bien?) y 3) medidas finales OK. Cada registro guarda quién, cuándo, nota y foto.
// Se guarda en el prototipo: item.controlMuestra = { registros: [{ id, control, ok, por, cuando, nota, foto }] } (el último de cada control es el vigente).
// Aquí vive la lógica pura (sin pantalla) para poder probarla.
export const CONTROLES = [
  { id: "medidas_corte", n: 1, titulo: "Medidas OK al cortar", sub: "Se revisa cuando se corta la muestra (etapa Corte).", emoji: "✂️" },
  { id: "muestra", n: 2, titulo: "Muestra aprobada (¿quedó bien?)", sub: "Se revisa cuando la muestra ya está confeccionada.", emoji: "🧵" },
  { id: "medidas_finales", n: 3, titulo: "Medidas finales OK", sub: "Medidas de la muestra terminada.", emoji: "📏" },
];
export const tituloControl = (id) => (CONTROLES.find((c) => c.id === id) || {}).titulo || id;

export const registrosDe = (cm) => (cm && Array.isArray(cm.registros) ? cm.registros : []);
export const ultimoRegistro = (cm, id) => {
  const r = registrosDe(cm).filter((x) => x.control === id);
  return r.length ? r[r.length - 1] : null;
};
// "ok" | "corregir" | "pendiente"
export const estadoControl = (cm, id) => {
  const r = ultimoRegistro(cm, id);
  return !r ? "pendiente" : r.ok ? "ok" : "corregir";
};

// ¿Se le exige el control a este prototipo? Sí si todavía no pasó Corte, o si ya registró el control 1.
// Los que ya iban en Confección o más adelante cuando se creó el control NO quedan bloqueados (no se daña lo que ya venía andando).
export function controlExigido(item, stageIdx, iCorte) {
  if (iCorte < 0) return false;
  if (stageIdx <= iCorte) return true;
  return registrosDe(item && item.controlMuestra).some((r) => r.control === "medidas_corte");
}

// ¿Ya toca registrar este control? El 1 desde Corte; el 2 y el 3 desde la etapa siguiente (Confección); el 3 solo cuando el 2 está OK.
export function controlDisponible(cm, id, stageIdx, iCorte) {
  if (iCorte < 0) return { ok: false, motivo: "" };
  if (id === "medidas_corte") return stageIdx >= iCorte ? { ok: true } : { ok: false, motivo: "Aún no toca" };
  if (stageIdx < iCorte + 1) return { ok: false, motivo: "Aún no toca" };
  if (id === "medidas_finales" && estadoControl(cm, "muestra") !== "ok") return { ok: false, motivo: "Primero la muestra aprobada" };
  return { ok: true };
}

// Controles que faltan para pasar de la etapa actual a la siguiente (lista de títulos; vacía = puede avanzar).
export function controlFaltante({ item, stageIdx, iNext, iCorte, iCot }) {
  if (iCorte < 0 || iNext < 0 || !controlExigido(item, stageIdx, iCorte)) return [];
  const cm = item && item.controlMuestra;
  const falta = [];
  const pide = (id) => { if (estadoControl(cm, id) !== "ok" && !falta.includes(id)) falta.push(id); };
  if (stageIdx <= iCorte && iNext > iCorte) pide("medidas_corte");
  if (iCot >= 0 && stageIdx < iCot && iNext >= iCot) { if (stageIdx <= iCorte) pide("medidas_corte"); pide("muestra"); pide("medidas_finales"); }
  return falta.map(tituloControl);
}
export const mensajeControlFaltante = (titulos) => (titulos.length
  ? `Falta el control de la muestra: ${titulos.join(" · ")}. Lo registra quien revisa desde Corte, en «Control de la muestra» (más abajo).`
  : "");

export function nuevoRegistro({ control, ok, nota, foto, por, ahora, id }) {
  return {
    id: id || Math.random().toString(36).slice(2, 10), control, ok: !!ok,
    por: por || "", cuando: ahora || new Date().toISOString(),
    nota: String(nota || "").trim(), foto: foto || null,
  };
}
export const validarRegistro = ({ ok, nota }) => (!ok && !String(nota || "").trim() ? "Escribe qué falló (la nota es obligatoria cuando no está bien)." : "");
export function agregarRegistro(cm, reg) {
  return { ...(cm || {}), registros: [...registrosDe(cm), reg].slice(-80) };
}
export const fechaCorta = (iso) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

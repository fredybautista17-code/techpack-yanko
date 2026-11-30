// (2026-11-30, a pedido de Fredy, Fase 1 de Zona Calor) Los tres procesos de Zona Calor y el proceso de cada persona.
// El proceso de cada persona se asigna UNA vez en Nómina (campo `procesoZonaCalor` del trabajador) y de ahí sale a qué proceso va su sueldo.
export const PROCESOS_ZONA_CALOR = ["Bajada de vinilo", "Sublimación", "DTF"];
export const PROCESO_SUBLIMACION = "Sublimación";

const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

// ¿El nombre del Área Interna es Zona Calor? («ZONA CALOR», «Zona de calor», «Termofijación»).
export function esAreaZonaCalor(nombreArea) {
  const a = sinTildes(nombreArea);
  return a === "ZONA CALOR" || a === "ZONA DE CALOR" || a === "TERMOFIJACION";
}
// Proceso válido de un trabajador de Zona Calor, o "" si no tiene uno asignado.
export function procesoDeTrabajador(trabajador) {
  if (!trabajador || !esAreaZonaCalor(trabajador.area)) return "";
  const p = sinTildes(trabajador.procesoZonaCalor);
  const hallado = PROCESOS_ZONA_CALOR.find((x) => sinTildes(x) === p);
  return hallado || "";
}

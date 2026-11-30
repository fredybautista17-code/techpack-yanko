// (2026-11-18 / 2026-11-30, a pedido de Fredy) Centro de Costo (destajo): qué quincenas del período cuentan para cada persona.
// Una quincena «real» solo cuenta para QUIEN tiene su liquidación o su fila del Excel de nómina. Si la quincena es real para otros pero esta persona no tiene fila
// (ej. su nombre del Excel quedó sin ficha), se saltaba a estimar y le salían ≈ $1 M de «ayuda» por quincena con producción en cero (Yorleny: exactamente $3.000.000 = 3
// quincenas). Con `soloEstimado` (el período no tiene ninguna quincena real) cuentan todas.
// (2026-11-30, a pedido de Fredy) Excepción: si NADIE de su misma área tiene registro real en esa quincena (ej. Zona Calor en la Q2 de noviembre, que ya tiene la
// liquidación de otra área pero la suya todavía no), la quincena cuenta para esa área con el cálculo estimado, en vez de dejarla en $0. Si el área sí tiene
// registros reales y esta persona no (el caso Yorleny), sigue sin sumar. `areasReales` = Set de «área__periodo» con liquidación o fila del Excel.
export function quincenaCuentaDePersonaCC(soloEstimado, liquidaciones, mapaExcel, trabajadorId, pid, areaPersona, areasReales) {
  if (soloEstimado) return true;
  if ((liquidaciones || []).some((l) => l.trabajadorId === trabajadorId && l.periodoId === pid)) return true;
  if (mapaExcel.has(`${trabajadorId}__${pid}`)) return true;
  return !!areasReales && !areasReales.has(`${areaPersona}__${pid}`);
}

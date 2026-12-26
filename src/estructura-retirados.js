// (2026-12-26, a pedido de Fredy) Centro de Costo → Estructura: quien se retiró después de un período SÍ trabajó en él y debe contar en ese período
// (antes solo entraban los activos de hoy, y los meses pasados quedaban con la nómina de apoyo corta). Un retirado con sueldo fijo cuenta desde el
// inicio del período (o su ingreso, si fue después) hasta su fecha de retiro, en proporción de días calendario del período. Los activos siguen contando completos.
// Sin fecha de retiro no se puede ubicar en ningún período: no suma y se avisa para completarle la fecha.
const dia = (f) => String(f || "").slice(0, 10);
const aMs = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const diasInclusive = (a, b) => (aMs(b) - aMs(a)) / 86400000 + 1;

// → { cuenta, fraccion, retiro, sinFechaRetiro }
export function fraccionEstructuraPeriodo(t, inicio, fin) {
  if (!t) return { cuenta: false, fraccion: 0, retiro: "", sinFechaRetiro: false };
  if (t.activo !== false) return { cuenta: true, fraccion: 1, retiro: "", sinFechaRetiro: false };
  const ini = dia(inicio); const fn = dia(fin); const retiro = dia(t.fechaRetiro); const ingreso = dia(t.fechaIngreso);
  if (!retiro) return { cuenta: false, fraccion: 0, retiro: "", sinFechaRetiro: true };
  if (!ini || !fn || fn < ini) return { cuenta: false, fraccion: 0, retiro, sinFechaRetiro: false };
  if (retiro < ini) return { cuenta: false, fraccion: 0, retiro, sinFechaRetiro: false };
  if (ingreso && ingreso > fn) return { cuenta: false, fraccion: 0, retiro, sinFechaRetiro: false };
  const desde = ingreso && ingreso > ini ? ingreso : ini;
  const hasta = retiro < fn ? retiro : fn;
  if (hasta < desde) return { cuenta: false, fraccion: 0, retiro, sinFechaRetiro: false };
  const fraccion = Math.min(1, diasInclusive(desde, hasta) / diasInclusive(ini, fn));
  return { cuenta: true, fraccion, retiro, sinFechaRetiro: false };
}

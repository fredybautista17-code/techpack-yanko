// Nómina · retirados de Fiscal / Fiscal Destajo que SIGUEN haciendo operaciones (2026-12-29, a pedido de Fredy; caso Erika Meza).
// Se pagan por producción en Nómina Destajo, como los Destajo retirados «por operación», pero solo si están marcados «sigue viniendo» en el Tabulador
// de Asistencia, y solo cuenta la producción POSTERIOR a su fecha de retiro (lo anterior ya lo pagó su nómina Fiscal; así no se paga dos veces).
// Sin cesantías, prima ni vacaciones, sin salario mínimo garantizado ni pago por día. No es asesoría legal: confirmar con abogado/contador.
export const TIPOS_RETIRADO_POR_OPERACION = ["Fiscal", "Fiscal Destajo"];

// ¿Es un retirado de Fiscal/Fiscal Destajo con una marca «sigue viniendo» que no vence antes de `desdeISO`?
export function esRetiradoFiscalPorOperacion(t, marcas, desdeISO) {
  if (!t || t.activo !== false || !TIPOS_RETIRADO_POR_OPERACION.includes(t.tipoNomina)) return false;
  return (marcas || []).some((m) => m && m.trabajadorId === t.id && m.hasta && m.hasta >= desdeISO);
}

// Producción que cuenta para un retirado por operación: la de la quincena con fecha posterior al retiro.
export function produccionPosteriorAlRetiro(produccion, t, inicio, fin) {
  return (produccion || []).filter((p) => p.trabajadorId === t.id && p.fecha >= inicio && p.fecha <= fin && p.fecha > (t.fechaRetiro || ""));
}

// Ids de los retirados de Fiscal/Fiscal Destajo que entran a Nómina Destajo en una quincena:
//  · marcados «sigue viniendo» (vigente al inicio de la quincena) CON producción posterior a su retiro dentro de la quincena, o
//  · que ya tienen su pago guardado en esa quincena como retirado por operación (aunque la marca ya haya vencido).
// `excluir(t)` deja afuera a quien ya se paga en otra nómina esa quincena (p. ej. Por Días).
export function idsFiscalPorOperacionQuincena({ trabajadores, marcas, produccion, inicio, fin, liquidaciones, periodoId, excluir }) {
  const guardados = new Set((liquidaciones || []).filter((l) => l.periodoId === periodoId && l.retiradoPorOperacion).map((l) => l.trabajadorId));
  const ids = new Set();
  (trabajadores || []).forEach((t) => {
    if (!t || t.activo !== false || !TIPOS_RETIRADO_POR_OPERACION.includes(t.tipoNomina)) return;
    if (excluir && excluir(t)) return;
    if (guardados.has(t.id)) { ids.add(t.id); return; }
    if (esRetiradoFiscalPorOperacion(t, marcas, inicio) && produccionPosteriorAlRetiro(produccion, t, inicio, fin).length > 0) ids.add(t.id);
  });
  return ids;
}

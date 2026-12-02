// ─── ZONA CALOR · CONSUMO DE PAPEL POR REFERENCIA (revisión de fichas de Busint, sin pantalla) ──────────────────────
// (2026-12-02, a pedido de Fredy) Los metros de papel por pieza salen de la ficha técnica de Busint (insumo SUBLIMATION PAPER). Si un diseñador copia o se equivoca
// en una ficha, la mano de obra de la persona sale mal (todo a $980 aunque la prenda sea más grande). Aquí se revisa cada referencia con tres señales:
//   · sin_papel: la ficha no trae el papel de sublimación (no se puede valorar).
//   · igual_a_otra: otra referencia distinta tiene exactamente el mismo consumo (posible copia) Y el cobro no lo respalda.
//   · lejos_del_cobro: Busint cobra por pieza lo que costaría su papel a costo real por metro; si el consumo de la ficha se aleja más de `tolerancia` de
//     «cobro por pieza ÷ costo por metro», el cobro y la ficha no cuentan la misma historia. Es una pista, no una prueba (el cobro puede incluir otros costos).
const NUM = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (n) => Math.round(n * 100) / 100;

// lista: salida `lista` de piezasDelMes (ref, piezas, valorBusint, metrosPorPieza, manoObraPieza) · costoMetro: costo real de un metro (o null) · tolerancia: 0,15 = 15 %.
export function consumoPapelPorReferencia({ lista, costoMetro = null, tolerancia = 0.15 }) {
  const por = new Map();
  (lista || []).forEach((x) => {
    const ref = x.ref || "(sin referencia)";
    const a = por.get(ref) || { ref, piezas: 0, valorBusint: 0, lotes: 0, metrosPorPieza: null, manoObraPieza: null, costoRealPieza: null };
    a.piezas += NUM(x.piezas);
    a.valorBusint += NUM(x.valorBusint);
    a.lotes += 1;
    if (a.metrosPorPieza === null && NUM(x.metrosPorPieza) > 0) { a.metrosPorPieza = NUM(x.metrosPorPieza); a.manoObraPieza = x.manoObraPieza; a.costoRealPieza = x.costoRealPieza; }
    por.set(ref, a);
  });
  const filas = [...por.values()].map((a) => {
    const cobroPieza = a.piezas > 0 ? a.valorBusint / a.piezas : 0;
    const sugerido = costoMetro > 0 && cobroPieza > 0 ? r2(cobroPieza / costoMetro) : null;
    const avisos = [];
    if (a.metrosPorPieza === null) avisos.push("sin_papel");
    return { ref: a.ref, piezas: Math.round(a.piezas * 100) / 100, lotes: a.lotes, metrosPorPieza: a.metrosPorPieza, manoObraPieza: a.manoObraPieza, cobroPieza: Math.round(cobroPieza), parteCobro: cobroPieza > 0 && a.manoObraPieza ? a.manoObraPieza / cobroPieza : null, sugerido, avisos, iguales: [] };
  });
  filas.forEach((f) => {
    if (f.metrosPorPieza === null) return;
    const otras = filas.filter((g) => g !== f && g.metrosPorPieza !== null && Math.abs(g.metrosPorPieza - f.metrosPorPieza) < 1e-9).map((g) => g.ref);
    const lejos = f.sugerido !== null && f.sugerido > 0 && Math.abs(f.metrosPorPieza - f.sugerido) / f.sugerido > tolerancia;
    // Un consumo repetido solo es sospechoso si además no cuadra con el cobro (o no hay cobro con qué compararlo): CAMICU puede tener 0,70 y estar bien.
    if (otras.length && (lejos || f.sugerido === null)) { f.avisos.push("igual_a_otra"); f.iguales = otras; }
    if (lejos) f.avisos.push("lejos_del_cobro");
  });
  filas.sort((a, b) => b.avisos.length - a.avisos.length || b.piezas - a.piezas);
  return { filas, conAviso: filas.filter((f) => f.avisos.length).length };
}

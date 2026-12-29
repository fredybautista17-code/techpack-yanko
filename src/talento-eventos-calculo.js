// ─── PRESUPUESTO POR EVENTOS (Talento Humano) ─────────────────────────────────
// (2026-12-29, a pedido de Fredy) El presupuesto del año se arma evento por evento (Día de la Madre, Amor y Amistad, Novena…): cada evento tiene un mes
// y un valor (fijo o por persona × personas activas) y el presupuesto de cada mes es la suma de sus eventos.
// Colección Firestore (prefijo nomina_: un Cliente nunca la lee):
//   nomina_talento_eventos   un documento por evento: {id, nombre, mes (0 = enero), notas, valores: {"2027": {tipo: "fijo"|"persona", valor}}, creadoPor, actualizadoEn}
// La factura se carga a un evento con el campo eventoId del documento de nomina_talento_gastos (ver talento-eventos.jsx).
// Funciones puras (sin Firestore) para poder probarlas.

export const COL_EVENTOS_TALENTO = "nomina_talento_eventos";
export const TIPO_FIJO = "fijo";
export const TIPO_PERSONA = "persona";
export const COLORES_EVENTO = ["#7B5EA7", "#3F6FA6", "#2D9E6B", "#C98A1B", "#D9594A", "#2593A8", "#B04B8C", "#7C8A2C"];

export const numeroEntero = (t) => parseInt(String(t ?? "").replace(/\D/g, ""), 10) || 0;

// Lo que cuesta un evento: valor fijo, o valor por persona × personas activas.
export function totalEvento(valor, personas) {
  if (!valor) return 0;
  const v = Number(valor.valor) || 0;
  return valor.tipo === TIPO_PERSONA ? Math.round(v * (Number(personas) || 0)) : Math.round(v);
}

export const valorDelAnio = (evento, anio) => (evento?.valores && evento.valores[String(anio)]) || null;
export const eventosDelAnio = (eventos, anio) => (eventos || []).filter((e) => valorDelAnio(e, anio)).sort((a, b) => a.mes - b.mes || String(a.nombre).localeCompare(String(b.nombre), "es"));

// 12 valores: presupuesto de cada mes = suma de los eventos de ese mes.
export function presupuestoPorMes(eventos, anio, personas) {
  const meses = Array(12).fill(0);
  eventosDelAnio(eventos, anio).forEach((e) => {
    if (e.mes >= 0 && e.mes <= 11) meses[e.mes] += totalEvento(valorDelAnio(e, anio), personas);
  });
  return meses;
}

// Total de gastos (todos los ítems) de un mes de un año: sirve de referencia cuando el evento aún no tiene facturas asignadas.
export function gastoDelMes(gastos, anio, mes) {
  return Math.round((gastos || []).filter((g) => g.anio === anio && g.mes === mes + 1).reduce((s, g) => s + (Number(g.monto) || 0), 0));
}

// Lo gastado en un evento un año: si tiene facturas asignadas ese año se suman (exacto); si no, se toma el total del mes (aproximado).
export function gastoDeEvento({ evento, anio, gastos }) {
  const propias = (gastos || []).filter((g) => g.eventoId === evento.id && g.anio === anio);
  if (propias.length) return { valor: Math.round(propias.reduce((s, g) => s + (Number(g.monto) || 0), 0)), exacto: true, facturas: propias.length };
  return { valor: gastoDelMes(gastos, anio, evento.mes), exacto: false, facturas: 0 };
}

// Un gasto muy por encima del resto (más de 20 veces la mediana de los años con gasto) no entra al promedio y se marca para revisar la factura.
export function esAtipico(valor, fila) {
  const con = (fila || []).filter((x) => x > 0).sort((a, b) => a - b);
  if (con.length < 3) return false;
  return valor > con[Math.floor(con.length / 2)] * 20;
}

// Fila de un evento contra los años: [{anio, valor, exacto, atipico}] y promedio sin atípicos.
export function filaComparacion({ evento, anios, gastos }) {
  const celdas = anios.map((a) => ({ anio: a, ...gastoDeEvento({ evento, anio: a, gastos }) }));
  const valores = celdas.map((c) => c.valor);
  celdas.forEach((c) => { c.atipico = esAtipico(c.valor, valores); });
  const buenos = celdas.filter((c) => c.valor > 0 && !c.atipico);
  return { celdas, promedio: buenos.length ? Math.round(buenos.reduce((s, c) => s + c.valor, 0) / buenos.length) : 0 };
}

// Facturas que se le pueden cargar a un evento: las que no tienen evento (o ya son de este). Salen primero las del mes del evento, marcadas de entrada.
export function facturasParaEvento({ evento, gastos }) {
  const mesEv = Number(evento?.mes);
  return (gastos || [])
    .filter((g) => !g.eventoId || g.eventoId === evento?.id)
    .map((g) => ({ ...g, sugerida: !g.eventoId && g.mes === mesEv + 1, propia: g.eventoId === evento?.id }))
    .sort((a, b) => (b.propia - a.propia) || (b.sugerida - a.sugerida) || String(b.fecha).localeCompare(String(a.fecha)));
}

// «Copiar eventos de otro año»: los eventos que tienen valor en `desde` y todavía no en `hasta`, con el mismo valor (o ajustado en %).
export function copiarEventosDeAnio({ eventos, desde, hasta, ajuste = 0 }) {
  const factor = 1 + (Number(ajuste) || 0) / 100;
  return (eventos || []).filter((e) => valorDelAnio(e, desde) && !valorDelAnio(e, hasta)).map((e) => {
    const v = valorDelAnio(e, desde);
    const valor = v.tipo === TIPO_PERSONA ? Math.round((Number(v.valor) || 0) * factor / 100) * 100 : Math.round((Number(v.valor) || 0) * factor / 1000) * 1000;
    return { ...e, valores: { ...(e.valores || {}), [String(hasta)]: { tipo: v.tipo, valor } } };
  });
}

export const anioConEventos = (eventos) => [...new Set((eventos || []).flatMap((e) => Object.keys(e.valores || {}).map(Number)))].sort((a, b) => a - b);

export const nombreVacio = (n) => !String(n || "").trim();

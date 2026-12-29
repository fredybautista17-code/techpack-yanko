// Liquidaciones de retiro · pagos parciales por concepto (2026-12-29, a pedido de Fredy; maqueta aprobada).
// Adapta una liquidación de `nomina_liquidaciones_retiro` (cesantias, intereses, prima, vacaciones, totalAPagar) a la forma que ya usa
// prestaciones-pagos-calculo.js (items + pagos + programacion + estadoPago), para reutilizar sus cuentas, ventanas y recibos.
// Datos nuevos en la misma liquidación (sin colecciones ni reglas nuevas): `pagos` [{id,k,fecha,monto,forma,recibo:"RL-0001",por,creadoEn,anulado,...}],
// `programacion` [{id,k,f,m}], y `estadoPago`/`pagadaEn` calculados. Liquidaciones sin pagos: «pagada» a mano = todo pagado (como siempre).
// Cuenta de referencia; confirmar con el contador (no es asesoría legal ni contable).
import { tienePagos, resumenLiquidacion } from "./prestaciones-pagos-calculo";

const num = (n) => Number(n) || 0;
const redondo = (n) => Math.round(num(n));
export const PREFIJO_RECIBO_RETIRO = "RL-";

// Un concepto por cada valor de la liquidación que sea mayor que 0 (vacaciones en 0 si «continúan» en la nueva empresa).
// Si la liquidación fue subida a mano y sus partes no suman el total, se maneja como un solo concepto «Total de la liquidación».
export function itemsRetiro(l) {
  const total = redondo(l && l.totalAPagar);
  const partes = [
    { k: "ces", label: "Cesantías", monto: redondo(l && l.cesantias) },
    { k: "int", label: "Intereses a las cesantías", monto: redondo(l && l.intereses) },
    { k: "prima", label: "Prima de servicios", monto: redondo(l && l.prima) },
    { k: "vac", label: "Vacaciones", monto: redondo(l && l.vacaciones) },
  ].filter((p) => p.monto > 0);
  const suma = partes.reduce((s, p) => s + p.monto, 0);
  if (!partes.length || Math.abs(suma - total) > 3) return total > 0 ? [{ k: "tot", label: "Total de la liquidación", textoPeriodo: "", periodo: "", monto: total }] : [];
  // El redondeo de cada parte puede dejar 1-3 pesos de diferencia: se carga en el último concepto para que la suma sea exactamente el total.
  const dif = total - suma;
  if (dif) partes[partes.length - 1] = { ...partes[partes.length - 1], monto: partes[partes.length - 1].monto + dif };
  return partes.map((p) => ({ ...p, textoPeriodo: "", periodo: "" }));
}

// La liquidación con la forma que esperan las cuentas y las ventanas de pagos.
export function comoPagable(l) {
  const items = itemsRetiro(l);
  return { ...l, items, total: items.reduce((s, i) => s + i.monto, 0), esRetiro: true };
}

// Lo pagado y lo que falta. Sin pagos registrados se mantiene la cuenta de siempre (pagada a mano = total; si no, 0).
export function pagadoYFalta(l) {
  const total = num(l && l.totalAPagar);
  if (!tienePagos(l)) return l && l.estadoPago === "pagada" ? { pagado: total, falta: 0, parcial: false } : { pagado: 0, falta: total, parcial: false };
  const r = resumenLiquidacion(comoPagable(l));
  return { pagado: r.pagado, falta: r.falta, parcial: r.pagado > 0 && r.falta > 0 };
}
// 'pagada' | 'parcial' | 'no_pagada' (para el chip del Historial).
export function estadoVisible(l) {
  if (!l) return "no_pagada";
  if (!tienePagos(l)) return l.estadoPago === "pagada" ? "pagada" : "no_pagada";
  const x = pagadoYFalta(l);
  if (x.falta <= 0 && x.pagado > 0) return "pagada";
  return x.parcial ? "parcial" : "no_pagada";
}

// Siguiente recibo RL-0001, RL-0002… (el mayor existente + 1).
export function siguienteReciboRetiro(liquidaciones) {
  let max = 0;
  (liquidaciones || []).forEach((l) => (Array.isArray(l.pagos) ? l.pagos : []).forEach((p) => {
    const m = /^RL-(\d+)$/.exec(String(p.recibo || ""));
    if (m) max = Math.max(max, Number(m[1]));
  }));
  return `${PREFIJO_RECIBO_RETIRO}${String(max + 1).padStart(4, "0")}`;
}

// Para el Excel «Solo primas por pagar»: prima ya pagada de una liquidación.
export function primaPagada(l) {
  if (!l) return 0;
  const prima = redondo(l.prima);
  if (!tienePagos(l)) return l.estadoPago === "pagada" ? prima : 0;
  const it = comoPagable(l).items.find((i) => i.k === "prima");
  if (!it) return 0;
  return Math.min(it.monto, (l.pagos || []).filter((p) => !p.anulado && p.k === "prima").reduce((s, p) => s + redondo(p.monto), 0));
}

// Lo que le falta por pagar a una liquidación (para Financiera: una liquidación con pago parcial cuenta solo su saldo).
export function saldoRetiro(l) { return pagadoYFalta(l).falta; }
// Lo pagado de una liquidación dentro de un mes AAAA-MM: con pagos registrados, los pagos vigentes de ese mes; sin pagos, el total si quedó «pagada» ese mes (como antes).
export function pagadoRetiroEnMes(l, ym) {
  if (!l) return 0;
  if (tienePagos(l)) return (l.pagos || []).filter((p) => !p.anulado && String(p.fecha || "").slice(0, 7) === ym).reduce((s, p) => s + redondo(p.monto), 0);
  return l.estadoPago === "pagada" && String(l.pagadaEn || "").slice(0, 7) === ym ? num(l.totalAPagar) : 0;
}

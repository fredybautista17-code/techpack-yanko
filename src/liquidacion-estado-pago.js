// (2026-12-24, a pedido de Fredy) Al subir la liquidación de un retirado («Falta liquidación») se puede dejar ya como PAGADA, con su fecha de pago.
// Devuelve lo que se guarda en la liquidación nueva: { estadoPago: "pagada" | "no_pagada", pagadaEn } (pagadaEn = "" si no está pagada), o { error } si falta la fecha.
// Mismos nombres de campos que usa el clic del Historial (cambiarEstadoPagoLiquidacion en modulo-nomina.jsx).
export function estadoPagoAlSubir({ pagada, fechaPago }) {
  if (!pagada) return { estadoPago: "no_pagada", pagadaEn: "" };
  const f = String(fechaPago || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return { error: "Indica la fecha de pago." };
  return { estadoPago: "pagada", pagadaEn: f };
}

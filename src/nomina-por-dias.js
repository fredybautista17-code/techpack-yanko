// Nómina «Por días» (2026-12-16, a pedido de Fredy): quinto tipo de nómina para personas ESPORÁDICAS, sin carga prestacional.
// Se les paga (días trabajados) × (valor del día), más horas sueltas, horas extras y bonificación puntual, menos los descuentos de
// Bodega y de seguros. SIN auxilio de transporte, SIN seguridad social, SIN cesantías/prima/vacaciones. Funciones puras (sin Firebase).
export const TIPO_POR_DIAS = "Por días";

// Valor del día propuesto desde el sueldo mensual de la ficha (sueldo ÷ 30, igual que las vacaciones). Sin sueldo → 0 (se escribe a mano).
export function valorDiaSugerido(sueldoMensual) {
  const s = Number(sueldoMensual) || 0;
  return s > 0 ? Math.round(s / 30) : 0;
}

const num = (v) => Number(v) || 0;

// diasHuellero: días con marca en el huellero (null si no se conoce). diasPagados: lo que realmente se paga (el huellero o lo que
// se corrigió a mano). Devuelve los campos que se guardan en la liquidación (misma forma que usa el recibo de «Pagar por día»).
export function calcularLiquidacionPorDias({
  valorDia, diasPagados, diasHuellero = null, totalHoras = 0, totalHorasExtra = 0, bonificacionPuntual = 0, descuentoCobros = 0, descuentoDeducciones = 0,
}) {
  const vd = num(valorDia);
  const dias = Math.max(0, num(diasPagados));
  const huellero = diasHuellero == null ? null : Math.max(0, num(diasHuellero));
  const pagoDias = Math.round(vd * dias);
  const horas = num(totalHoras);
  const extras = num(totalHorasExtra);
  const bono = num(bonificacionPuntual);
  const cobros = num(descuentoCobros);
  const deducciones = num(descuentoDeducciones);
  return {
    pagoPorDia: true,
    valorDia: vd,
    sinValorDia: vd <= 0,
    diasHuellero: huellero,
    diasTrabajados: huellero,
    diasPagados: dias,
    diasEditados: huellero != null && dias !== huellero,
    pagoDias,
    totalHoras: horas,
    totalHorasExtra: extras,
    bonificacionPuntual: bono,
    descuentoCobros: cobros,
    descuentoDeducciones: deducciones,
    netoAPagar: pagoDias + horas + extras + bono - cobros - deducciones,
    cesantiasPeriodo: 0, interesesPeriodo: 0, primaPeriodo: 0, vacacionesPeriodo: 0,
  };
}

// Vacaciones de la quincena que se pagan APARTE del neto (desprendible de vacaciones) y total real a pagar.
// Solo para mostrar: el netoAPagar guardado en la liquidación NO cambia.
// `vac` = resultado de calcularVacacionesPeriodo → { dias, valorDia, valor }.
export function vacacionesAparteDeNeto(vac) {
  if (!vac || !(vac.dias > 0) || !(vac.valorDia > 0)) return { dias: 0, valor: 0 };
  return { dias: vac.dias, valor: Math.round(vac.valor) };
}

export function totalAPagarConVacaciones(neto, vac) {
  const base = Number(neto) || 0;
  return base + vacacionesAparteDeNeto(vac).valor;
}

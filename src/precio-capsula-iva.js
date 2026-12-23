// (2026-12-23, a pedido de Fredy) El precio que se ve en las cápsulas (`precioCotizacion` de prototipos y referencias) es el precio ANTES de IVA.
// Aquí se calcula cómo se rotula: «$X sin IVA» y, debajo, «con IVA $Y» con la tasa de la cotización aplicada a esa referencia (19 % si no hay).
// Las referencias a las que el Cotizador aplicó el precio CON IVA (antes del 1 de diciembre) se marcan «revisar»: no se rotulan sin IVA a ciegas.
// Módulo sin pantalla (con pruebas); App.js arma el registro con las cotizaciones y lo usa en el botón de precio y en la tarjeta de la referencia.
import { ivaDeCostos, redondeaPrecio, IVA_POR_DEFECTO } from "./precio-vendido";

// Registro por destino: clave `${kind}:${id}` (kind = "proto" o "ref") → { tasa, conIvaAplicado }.
// conIvaAplicado = el precio con IVA que el Cotizador aplicó a la referencia, solo si esa aplicación guardó el precio CON IVA (sin `valorSinIva`).
export function registroIvaCapsulas(cotizaciones) {
  const m = new Map();
  const lista = (cotizaciones || [])
    .filter((c) => c && !c.eliminado && c.vinculo?.id && c.precioAplicado)
    .sort((a, b) => String(a.precioAplicado.fecha || "").localeCompare(String(b.precioAplicado.fecha || "")));
  lista.forEach((c) => {
    const pa = c.precioAplicado;
    const ver = (c.versiones || []).find((v) => Number(v.numero) === Number(pa.version)) || (c.versiones || []).filter((v) => v.estado === "aprobada").slice(-1)[0];
    const conIvaPendiente = pa.valorSinIva == null && !pa.sinIvaCorregido && Number(pa.valor) > 0;
    m.set(`${c.vinculo.kind}:${c.vinculo.id}`, { tasa: ivaDeCostos(ver?.v), conIvaAplicado: conIvaPendiente ? redondeaPrecio(pa.valor) : null });
  });
  return m;
}

// precio: el precioCotizacion de la referencia. entrada: lo que devuelve el registro para ese destino (o undefined).
export function precioCapsulaIva(precio, entrada) {
  const sinIva = redondeaPrecio(precio);
  const tasa = entrada && Number.isFinite(entrada.tasa) ? entrada.tasa : IVA_POR_DEFECTO;
  const lleva = tasa > 0;
  const revisar = !!entrada && entrada.conIvaAplicado > 0 && Math.abs(sinIva - entrada.conIvaAplicado) <= 1 && lleva;
  return { sinIva, conIva: lleva ? redondeaPrecio(sinIva * (1 + tasa)) : sinIva, tasa, lleva, revisar };
}

// ─── PRECIO VENDIDO BLOQUEADO (2026-11-14, a pedido de Fredy) ────────────────────
// El precio que Fredy aprueba y vende al cliente queda BLOQUEADO en la cotización (`cot.precioVendido`).
// Ninguna versión nueva (de costos reales, de Diseño o reabierta) puede quedar aprobada con otro precio sin un
// CÓDIGO DE AUTORIZACIÓN: lo genera quien tiene el permiso cotizador_autorizar_precio (Fredy), con el precio
// nuevo, el motivo y con quién del cliente se acordó. Sirve una sola vez, solo para esa cotización y ese precio,
// y vence en 24 horas. En Firestore NO se guarda el código sino su huella (SHA-256 con el id de la cotización).
// Módulo sin pantalla: lo usan el Cotizador y Contabilidad (Dado por cumplido).

export const HORAS_VIGENCIA_CODIGO = 24;
export const redondeaPrecio = (x) => Math.round(Number(x) || 0);
const fmt = (n) => "$" + redondeaPrecio(n).toLocaleString("es-CO");

// Precio vendido de una cotización. Si todavía no tiene la marca (cotizaciones anteriores a esta función) se toma el
// último precio aplicado y, si no hay, el de la última versión aprobada.
export function precioVendidoDe(c) {
  if (!c) return null;
  const pv = c.precioVendido;
  if (pv && Number(pv.valor) > 0) return { ...pv, valor: Number(pv.valor) };
  const pa = c.precioAplicado;
  if (pa && Number(pa.valor) > 0) return { valor: Number(pa.valor), version: pa.version, fecha: pa.fecha || "", por: "", heredado: true };
  const ap = (c.versiones || []).filter((v) => v.estado === "aprobada");
  const u = ap[ap.length - 1];
  const p = Number(u?.precio) || 0;
  return p > 0 ? { valor: p, version: u.numero, fecha: u.decision?.fecha || u.fecha || "", por: u.decision?.por || "", heredado: true } : null;
}

// Versión aprobada que tiene el precio vendido: la marcada, o la última aprobada que coincide con ese precio,
// o (si ninguna coincide) la última aprobada.
export function versionVendidaDe(c) {
  const ap = (c?.versiones || []).filter((v) => v.estado === "aprobada");
  if (!ap.length) return null;
  const pv = precioVendidoDe(c);
  if (!pv) return ap[ap.length - 1];
  const porNumero = pv.version != null ? ap.find((v) => Number(v.numero) === Number(pv.version)) : null;
  if (porNumero) return porNumero;
  const igual = [...ap].reverse().find((v) => redondeaPrecio(v.precio) === redondeaPrecio(pv.valor));
  return igual || ap[ap.length - 1];
}

// ¿Aprobar una versión con este precio cambia el precio vendido? (si no hay precio vendido aún, es la primera venta)
export function cambiaPrecioVendido(c, precioNuevo) {
  const pv = precioVendidoDe(c);
  return !!pv && redondeaPrecio(pv.valor) !== redondeaPrecio(precioNuevo);
}

// Cotizaciones ya existentes: ¿el precio vigente (última versión aprobada) ya no es el que se vendió? Si la cotización
// no tiene la marca de precio vendido se compara la PRIMERA versión aprobada con la última; si la tiene, con la marca.
export function precioDistintoAlVendido(c) {
  if (c?.precioVendido?.confirmado) return null; // Fredy ya decidió cuál es el correcto
  const ap = (c?.versiones || []).filter((v) => v.estado === "aprobada");
  if (ap.length < 2) return null;
  const vigente = redondeaPrecio(ap[ap.length - 1].precio);
  if (!(vigente > 0)) return null;
  const vendido = c.precioVendido && Number(c.precioVendido.valor) > 0 ? redondeaPrecio(c.precioVendido.valor) : redondeaPrecio(ap[0].precio);
  if (!(vendido > 0) || vendido === vigente) return null;
  return { vendido, vigente, versionVendida: c.precioVendido?.version ?? ap[0].numero, versionVigente: ap[ap.length - 1].numero };
}

const LETRAS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin I, O, 0, 1 para no confundir al dictarlo
export function generarCodigoPrecio() {
  const buf = new Uint32Array(6);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(buf);
  else for (let i = 0; i < 6; i++) buf[i] = Math.floor(Math.random() * 4294967296);
  let s = "PV-";
  for (let i = 0; i < 6; i++) s += LETRAS[buf[i] % LETRAS.length];
  return s;
}
export const normalizaCodigo = (t) => String(t || "").trim().toUpperCase().replace(/\s+/g, "");

export async function huellaCodigo(cotId, codigo) {
  const datos = new TextEncoder().encode(`${cotId}|${normalizaCodigo(codigo)}`);
  const h = await crypto.subtle.digest("SHA-256", datos);
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Crea la autorización (lo que se guarda en la cotización) y el código en claro (que solo ve quien lo genera).
export async function crearAutorizacionPrecio(cotId, { precio, motivo, acordadoCon, por, precioAnterior }) {
  const codigo = generarCodigoPrecio();
  const ahora = new Date();
  const aut = {
    id: `${ahora.getTime().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
    huella: await huellaCodigo(cotId, codigo),
    precio: redondeaPrecio(precio),
    precioAnterior: redondeaPrecio(precioAnterior),
    motivo: String(motivo || "").trim(),
    acordadoCon: String(acordadoCon || "").trim(),
    por: por || "",
    fecha: ahora.toISOString(),
    vence: new Date(ahora.getTime() + HORAS_VIGENCIA_CODIGO * 3600 * 1000).toISOString(),
    usado: null,
  };
  return { codigo, aut };
}

// Revisa un código escrito contra las autorizaciones de la cotización para un precio dado.
export async function validarCodigoPrecio(c, codigo, precio) {
  if (!normalizaCodigo(codigo)) return { ok: false, error: "Escribe el código de autorización." };
  const h = await huellaCodigo(c.id, codigo);
  const aut = (c.autorizacionesPrecio || []).find((a) => a.huella === h);
  if (!aut) return { ok: false, error: "Código incorrecto o de otra cotización." };
  if (aut.usado) return { ok: false, error: "Ese código ya se usó. Genera uno nuevo." };
  if (new Date(aut.vence).getTime() < Date.now()) return { ok: false, error: "Ese código venció. Genera uno nuevo." };
  if (redondeaPrecio(aut.precio) !== redondeaPrecio(precio)) {
    return { ok: false, error: `Ese código autoriza ${fmt(aut.precio)}, pero esta versión da ${fmt(precio)}. Ajusta la versión (por ejemplo el margen) o genera otro código.` };
  }
  return { ok: true, aut };
}

// Autorizaciones vigentes (sin usar y sin vencer), para avisar en pantalla.
export const autorizacionesVigentes = (c) => (c?.autorizacionesPrecio || []).filter((a) => !a.usado && new Date(a.vence).getTime() > Date.now());

// ─── PRECIO SIN IVA (2026-12-01, a pedido de Fredy) ─────────────────────────────
// La cotización guarda el precio vendido CON IVA, pero a la referencia / prototipo (y de ahí al pedido y a la factura de
// Busint) debe llevarse SIN IVA: CAMICU se facturó a $14.280 «sin IVA» cuando debía ser $12.000 + IVA. Estas funciones
// convierten con la tasa de IVA de la propia versión (ficha del cliente): 0 % = cliente que no lleva IVA.
export const IVA_POR_DEFECTO = 0.19;
const tasaIva = (iva) => { const t = Number(iva); return iva !== null && iva !== undefined && iva !== "" && Number.isFinite(t) && t >= 0 ? t : IVA_POR_DEFECTO; };
// Tasa de IVA de los costos de una versión (`version.v`); 19 % si no está.
export const ivaDeCostos = (v) => (v?.llevaIva === false ? 0 : tasaIva(v?.tasas?.iva)); // (2026-12-02) casilla «Esta venta lleva IVA» desmarcada = 0 %
// Precio sin IVA a partir del precio con IVA, redondeado al peso.
export const precioSinIva = (conIva, iva = IVA_POR_DEFECTO) => Math.round((Number(conIva) || 0) / (1 + tasaIva(iva)));

// Dado por Cumplido: ¿el precio facturado (sin IVA, tal como viene de Busint) es el que debía ser?
//  - "ok": coincide con el precio de la cotización sin IVA.
//  - "con_iva_como_sin_iva": se facturó el precio CON IVA como si fuera sin IVA (el IVA quedó sin facturar).
//  - "distinto": otro precio.
// Devuelve null si falta algún precio.
export function revisarPrecioFacturado({ vendidoConIva, iva, facturado, tolerancia = 1 }) {
  const vendido = redondeaPrecio(vendidoConIva);
  const fac = Number(facturado) || 0;
  if (!(vendido > 0) || !(fac > 0)) return null;
  const tasa = tasaIva(iva);
  const esperado = precioSinIva(vendido, tasa);
  if (Math.abs(fac - esperado) <= tolerancia) return { estado: "ok", esperadoSinIva: esperado, vendidoConIva: vendido, iva: tasa };
  if (tasa > 0 && Math.abs(fac - vendido) <= tolerancia) return { estado: "con_iva_como_sin_iva", esperadoSinIva: esperado, vendidoConIva: vendido, iva: tasa };
  return { estado: "distinto", esperadoSinIva: esperado, vendidoConIva: vendido, iva: tasa };
}

// Referencias a las que ya se aplicó un precio CON IVA (antes de este cambio): la lista para corregirlas a sin IVA.
// `actual(destino)` devuelve el precioCotizacion que tiene hoy el prototipo/referencia (o null si no se encuentra).
export function planCorregirPreciosAplicados(cotizaciones, actual) {
  const filas = [];
  (cotizaciones || []).forEach((c) => {
    const pa = c?.precioAplicado;
    if (!pa || !c.vinculo || c.eliminado) return;
    if (pa.valorSinIva != null || pa.sinIvaCorregido) return; // ya se aplicó sin IVA
    const conIva = redondeaPrecio(pa.valor);
    if (!(conIva > 0)) return;
    const ver = (c.versiones || []).find((v) => Number(v.numero) === Number(pa.version)) || (c.versiones || []).filter((v) => v.estado === "aprobada").slice(-1)[0];
    const iva = ivaDeCostos(ver?.v);
    const sinIva = precioSinIva(conIva, iva);
    const hoy = actual ? actual(c.vinculo) : null;
    let estado = "corregir"; // sigue con el precio con IVA en la referencia
    if (hoy === null || hoy === undefined) estado = "no_encontrada";
    else if (sinIva === conIva) estado = "sin_cambio"; // cliente con IVA 0 %: ya está bien
    else if (Math.abs(Number(hoy) - sinIva) <= 1) estado = "ya_sin_iva";
    else if (Math.abs(Number(hoy) - conIva) > 1) estado = "otro_precio"; // alguien lo cambió a mano después
    filas.push({ cot: c, destino: c.vinculo, conIva, sinIva, iva, hoy, estado });
  });
  return filas.sort((a, b) => String(a.cot.referencia || "").localeCompare(String(b.cot.referencia || ""), "es"));
}

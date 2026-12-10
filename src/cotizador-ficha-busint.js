import { num, REGEX_INSUMO_TERMO } from "./cotizador-calculo";

// (2026-12-10, a pedido de Fredy) «Traer ficha de Busint» en Cotizaciones. Con la REFERENCIA de la cotización se pide la ficha
// de materiales a Busint (función getFichaMaterialesBusint: tablas «telas», «telas - detalle», «insumos dig» cruzadas con el
// inventario) y aquí se convierte en una PROPUESTA de filas para la versión. Reglas:
//  - Solo se LLENA lo que falta: una tela o insumo que ya está en la versión (mismo nombre o mismo código) queda «ya está» y no se toca.
//  - La tela usa el precio por kilo del inventario (el mismo «Costo» de la lupa 🔎; si no hay, el promedio).
//  - Un insumo se toma como MATERIAL solo si su nombre coincide con un componente del inventario; los demás (procesos de
//    mano de obra de «insumos dig») salen aparte y no se aplican.
//  - Nada se guarda aquí: el Cotizador lo deja como cambio sin guardar.

const norm = (v) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
export const codNorm = (c) => String(c ?? "").trim().replace(/\.0+$/, "");
const redondear = (n, d) => { const f = 10 ** d; return Math.round((Number(n) || 0) * f) / f; };

export function tipoUnidadTela(u) {
  const t = String(u ?? "").trim().toLowerCase().replace(/\./g, "");
  if (t === "m2" || t === "m²") return "m2";
  if (t === "kg" || t === "kgs" || t === "kilo" || t === "kilos") return "kg";
  return "m"; // vacío, Mt, ML, m...
}

// ¿La fila de tela de la versión está en blanco (se puede llenar sin pisar nada)?
export function filaTelaVacia(t) {
  return !String(t?.material ?? "").trim() && !num(t?.precioKg) && !num(t?.consumo) && !num(t?.ancho);
}
function filaInsumoVacia(x) {
  return !String(x?.nombre ?? "").trim() && !num(x?.precio) && !String(x?.codigo ?? "").trim();
}

function telaYaEsta(version, nombre) {
  const n = norm(nombre);
  if (!n) return false;
  return (version?.telas || []).some((t) => {
    const m = norm(t.material);
    return m && (m.includes(n) || n.includes(m));
  });
}
function insumoYaEsta(version, nombre, codigo) {
  const n = norm(nombre);
  const c = codNorm(codigo);
  return (version?.insumos || []).some((x) => (c && codNorm(x.codigo) === c) || (n && norm(x.nombre) === n));
}

// ficha: un elemento de «items» de getFichaMaterialesBusint · version: v de la cotización · catalogoTelas: respuesta de
// getTelasStockBusintBD (para el precio por kilo, igual que la lupa).
export function proponerFicha(ficha, version, catalogoTelas) {
  const cat = Array.isArray(catalogoTelas) ? catalogoTelas : [];
  const telas = (ficha?.telas || []).map((t) => {
    const cod = codNorm(t.codcomp);
    const fila = cod ? cat.find((x) => codNorm(x.codcomp) === cod) : null;
    let precioKg = null;
    let precioDe = "";
    if (fila && Number(fila.costo) > 0) { precioKg = Number(fila.costo); precioDe = "costo"; }
    else if (fila && Number(fila.icProm) > 0) { precioKg = Number(fila.icProm); precioDe = "promedio"; }
    else if (Number(t.promedio) > 0) { precioKg = Number(t.promedio); precioDe = "promedio"; }
    const ancho = Number(t.ancho) > 0 ? Number(t.ancho) : (fila && Number(fila.ancho) > 0 ? Number(fila.ancho) : 0);
    const tipo = tipoUnidadTela(t.unidad);
    const avisos = [];
    let consumo = Number(t.consumo) || 0;
    if (tipo === "m2") {
      if (ancho > 0) { consumo = consumo / ancho; avisos.push(`La ficha lo da en m²; pasado a metros con el ancho ${redondear(ancho, 2).toLocaleString("es-CO")} m.`); }
      else avisos.push("La ficha lo da en m² y no hay ancho para pasarlo a metros: revisa el consumo.");
    } else if (tipo === "kg") {
      avisos.push("La ficha lo da en kilos: queda así con rendimiento 1 (el costo por prenda sale igual).");
    }
    if (precioKg == null) avisos.push(t.motivo && t.motivo !== "ok" ? "Sin precio: el color de la ficha no está en el inventario de Busint." : "Sin precio en Busint: escríbelo o usa 🔎.");
    if (!(consumo > 0)) avisos.push("La ficha no trae consumo.");
    const nombre = String(t.nombre || "").trim();
    const color = String(t.color || "").trim();
    return {
      key: `t:${t.slot}`,
      material: nombre + (color ? ` ${color}` : ""),
      nombre,
      consumo: redondear(consumo, 4),
      precioKg: precioKg == null ? null : redondear(precioKg, 2),
      precioDe,
      ancho: ancho > 0 ? ancho : "",
      unidadFicha: tipo,
      codcomp: cod || null,
      avisos,
      yaEsta: telaYaEsta(version, nombre),
    };
  });

  const insumos = (ficha?.insumos || []).map((ins, i) => {
    const inv = ins.inventario || null;
    const detalle = (inv?.detalle || []).filter((d) => codNorm(d.cod));
    const avisos = [];
    let codigo = "";
    let precio = null;
    if (inv) {
      if (detalle.length === 1) { codigo = codNorm(detalle[0].cod); precio = Number(detalle[0].promedio) > 0 ? Number(detalle[0].promedio) : null; }
      else if (detalle.length > 1) {
        const mejor = [...detalle].sort((a, b) => (Number(b.cantidad) || 0) - (Number(a.cantidad) || 0))[0];
        codigo = codNorm(mejor.cod);
        precio = Number(mejor.promedio) > 0 ? Number(mejor.promedio) : null;
        avisos.push(`Tiene ${detalle.length} códigos en Busint (colores o variantes); se tomó el de más existencia (${codigo}). Cámbialo con 🔎 si no es.`);
      }
      if (precio == null && Number(inv.promedio) > 0) precio = Number(inv.promedio);
      if (precio == null) avisos.push("Sin precio promedio en Busint: escríbelo o usa 🔎.");
    }
    const nombre = String(ins.insumo || "").trim();
    const consumo = Number(ins.cant) || 0;
    if (inv && !(consumo > 0)) avisos.push("La ficha no trae consumo.");
    return {
      key: `i:${i}`,
      nombre,
      material: !!inv,
      codigo,
      precio: precio == null ? null : redondear(precio, 2),
      consumo: redondear(consumo, 4),
      unidad: inv?.unidad || "",
      avisos,
      yaEsta: !!inv && insumoYaEsta(version, nombre, codigo),
    };
  });

  // Marcadas de entrada: lo que se puede aplicar y todavía no está.
  const marcadas = [...telas, ...insumos.filter((x) => x.material)].filter((x) => !x.yaEsta).map((x) => x.key);
  return {
    refLiteral: ficha?.refLiteral || null,
    sinFicha: !(ficha?.tieneTelas || ficha?.tieneInsumos),
    telas,
    insumos,
    marcadas,
  };
}

// Aplica a la versión (se modifica en el sitio) lo elegido. Llena primero las filas en blanco y después agrega filas nuevas.
// Devuelve cuántas telas e insumos entraron.
export function aplicarFicha(version, propuesta, elegidas, hoy) {
  const sel = elegidas instanceof Set ? elegidas : new Set(elegidas || []);
  let nT = 0;
  let nI = 0;
  if (!Array.isArray(version.telas)) version.telas = [];
  if (!Array.isArray(version.insumos)) version.insumos = [];
  (propuesta?.telas || []).forEach((t) => {
    if (!sel.has(t.key)) return;
    const datos = { material: t.material, precioKg: t.precioKg ?? "", ancho: t.ancho ?? "", consumo: t.consumo > 0 ? t.consumo : "" };
    const fuente = { origen: "busint-ficha", codcomp: t.codcomp || null, precioDe: t.precioDe || null, fecha: hoy || "" };
    const libre = version.telas.find(filaTelaVacia);
    if (libre) Object.assign(libre, datos, { fuente });
    else version.telas.push({ ...datos, rendimiento: 1, fuente });
    nT += 1;
  });
  (propuesta?.insumos || []).forEach((x) => {
    if (!sel.has(x.key) || !x.material) return;
    const datos = { nombre: x.nombre, codigo: x.codigo || "", precio: x.precio ?? "", consumo: x.consumo > 0 ? x.consumo : "", termo: REGEX_INSUMO_TERMO.test(x.nombre) };
    const libre = version.insumos.find(filaInsumoVacia);
    if (libre) Object.assign(libre, datos);
    else version.insumos.push(datos);
    nI += 1;
  });
  return { telas: nT, insumos: nI };
}

export function textoAplicado(r) {
  const p = [];
  if (r.telas) p.push(`${r.telas} tela${r.telas === 1 ? "" : "s"}`);
  if (r.insumos) p.push(`${r.insumos} insumo${r.insumos === 1 ? "" : "s"}`);
  return p.join(" y ") || "nada";
}

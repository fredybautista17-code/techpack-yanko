// (2026-11-29, a pedido de Fredy) Facturas de insumos de Zona Calor (Sublimación / DTF). Funciones PURAS: toman las líneas que ya leyó
// la función `leerFacturaInsumosPdf` (referencia, descripción, cantidad, valor unitario, % de descuento) y calculan lo que se necesita
// para los costos: neto SIN IVA por línea, a qué insumo y proceso pertenece, metros o litros por unidad y costo por metro / litro.
// Costos de insumos SIEMPRE sin IVA y netos de descuento (regla de Fredy).

export const TIPOS_INSUMO = {
  papel: { nombre: "Papel de sublimación", proceso: "SUBLIMACION" },
  tinta: { nombre: "Tintas", proceso: "SUBLIMACION" },
  protector: { nombre: "Papel protector", proceso: "SUBLIMACION" },
  film: { nombre: "PET film", proceso: "DTF" },
  otro: { nombre: "Sin clasificar", proceso: null },
};

const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const num = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  let s = String(v ?? "").trim().replace(/[^0-9,.\-]/g, "");
  if (!s) return 0;
  // 8.829.729,00 (es-CO) o 8,829,729.00 (en-US): el último separador es el decimal si le siguen 1-2 dígitos.
  const ult = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  if (ult >= 0 && s.length - ult - 1 <= 2) s = s.slice(0, ult).replace(/[.,]/g, "") + "." + s.slice(ult + 1);
  else s = s.replace(/[.,]/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};
export const redondear2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

// A qué insumo pertenece una línea. Se mira la referencia y la descripción. El orden importa: «protection paper» antes que «paper».
export function clasificarLinea(linea) {
  const t = sinTildes(`${linea?.referencia || ""} ${linea?.descripcion || ""}`);
  if (/protection|protector|\bepp\b/.test(t)) return "protector";
  if (/\bink\b|tinta/.test(t)) return "tinta";
  if (/pet film|\bdtf\b|film/.test(t)) return "film";
  if (/sublimation|sublimacion|fastdry|\bpaper\b|papel/.test(t)) return "papel";
  return "otro";
}

// Metros por unidad (rollo) del papel y del film, o litros por unidad de las tintas. null si no se puede saber (se corrige a mano).
export function medidaPorUnidad(linea, tipo) {
  const ref = String(linea?.referencia || "");
  const t = `${ref} ${linea?.descripcion || ""}`;
  if (tipo === "papel") {
    const m = /-0*(\d{2,4})\s*$/.exec(ref.trim()) || /\*\s*(\d{2,4})\s*M\b/i.exec(t);
    return m ? { unidad: "m", porUnidad: Number(m[1]) } : null;
  }
  if (tipo === "film") {
    const m = /(\d{2,4})\s*DS\b/i.exec(ref) || /X\s*(\d{2,4})\s*M\b/i.exec(t);
    return m ? { unidad: "m", porUnidad: Number(m[1]) } : null;
  }
  if (tipo === "tinta") {
    const m = /(\d+(?:[.,]\d+)?)\s*L\b/i.exec(ref) || /(\d+(?:[.,]\d+)?)\s*L(?:T|TS)?\b/i.exec(t);
    return m ? { unidad: "L", porUnidad: num(m[1]) } : null;
  }
  return null;
}

// Neto sin IVA y con descuento de una línea.
export function netoLinea(linea) {
  const bruto = num(linea?.cantidad) * num(linea?.valorUnitario);
  const dto = Math.min(Math.max(num(linea?.descuentoPct), 0), 100);
  return redondear2(bruto * (1 - dto / 100));
}

// Convierte las líneas leídas en líneas listas para revisar. `tipo` puede venir ya corregido a mano (linea.tipo).
export function prepararLineas(lineas) {
  return (Array.isArray(lineas) ? lineas : []).map((l, i) => {
    const tipo = TIPOS_INSUMO[l?.tipo] ? l.tipo : clasificarLinea(l);
    const medida = l?.medida && num(l.medida.porUnidad) > 0 ? { unidad: l.medida.unidad, porUnidad: num(l.medida.porUnidad) } : medidaPorUnidad(l, tipo);
    const cantidad = num(l?.cantidad);
    const neto = netoLinea(l);
    const unidadesMedida = medida ? redondear2(cantidad * medida.porUnidad) : null;
    return {
      n: i + 1,
      referencia: String(l?.referencia || "").trim(),
      descripcion: String(l?.descripcion || "").trim(),
      cantidad,
      valorUnitario: num(l?.valorUnitario),
      descuentoPct: num(l?.descuentoPct),
      ivaPct: num(l?.ivaPct),
      bruto: redondear2(cantidad * num(l?.valorUnitario)),
      neto,
      tipo,
      proceso: TIPOS_INSUMO[tipo].proceso,
      medida,
      totalMedida: unidadesMedida,
      costoPorMedida: unidadesMedida ? redondear2(neto / unidadesMedida) : null,
      costoPorUnidad: cantidad ? redondear2(neto / cantidad) : null,
    };
  });
}

// Compara la suma de los netos de las líneas con el subtotal (base de IVA) de la factura o de Busint. Tolerancia: $10 o 0,01 %.
export function cuadre(lineas, subtotalFactura) {
  const suma = redondear2((lineas || []).reduce((s, l) => s + num(l.neto), 0));
  const esperado = num(subtotalFactura);
  const diferencia = redondear2(suma - esperado);
  const tolerancia = Math.max(10, Math.abs(esperado) * 0.0001);
  return { sumaLineas: suma, esperado, diferencia, cuadra: esperado > 0 && Math.abs(diferencia) <= tolerancia, tolerancia: redondear2(tolerancia) };
}

// Totales por insumo y por proceso.
export function resumenPorTipo(lineas) {
  const porTipo = {};
  const porProceso = {};
  (lineas || []).forEach((l) => {
    const t = (porTipo[l.tipo] = porTipo[l.tipo] || { tipo: l.tipo, nombre: TIPOS_INSUMO[l.tipo]?.nombre || l.tipo, neto: 0, cantidad: 0, totalMedida: 0, unidadMedida: null });
    t.neto = redondear2(t.neto + num(l.neto));
    t.cantidad = redondear2(t.cantidad + num(l.cantidad));
    if (l.totalMedida) { t.totalMedida = redondear2(t.totalMedida + l.totalMedida); t.unidadMedida = l.medida?.unidad || t.unidadMedida; }
    const p = l.proceso || "SIN PROCESO";
    porProceso[p] = redondear2((porProceso[p] || 0) + num(l.neto));
  });
  Object.values(porTipo).forEach((t) => { t.costoPorMedida = t.totalMedida > 0 ? redondear2(t.neto / t.totalMedida) : null; });
  return { porTipo, porProceso };
}

// (2026-12-04, a pedido de Fredy) Referencias que cortó cada cortador en el periodo,
// con unidades y precio/prenda promedio por referencia. Sale de las líneas de cada corte
// (cortesRealizados[].refs[]: ref, total, precio), así el promedio por cortador se puede
// explicar referencia por referencia.
const num = (v) => Number(v) || 0;

export function lineasRefsDeCortes(cortes) {
  const por = new Map();
  (cortes || []).forEach((c) => {
    (c.refs || []).forEach((r) => {
      const ref = String(r.ref || "").trim();
      const unidades = num(r.total);
      if (!ref || unidades <= 0) return;
      if (!por.has(ref)) por.set(ref, { ref, unidades: 0, ingreso: 0 });
      const a = por.get(ref);
      a.unidades += unidades;
      a.ingreso += unidades * num(r.precio);
    });
  });
  return [...por.values()]
    .map((a) => ({ ref: a.ref, unidades: a.unidades, precio: a.unidades > 0 ? a.ingreso / a.unidades : 0 }))
    .sort((x, y) => y.unidades - x.unidades || x.ref.localeCompare(y.ref));
}

// Para el Excel: "98-438 (422 uds · $350), 981182 (644 uds · $200)".
export function textoRefsCortador(lineas) {
  const fmt = (n) => Math.round(n || 0).toLocaleString("es-CO");
  return (lineas || []).map((l) => `${l.ref} (${fmt(l.unidades)} uds · $${fmt(l.precio)})`).join(", ");
}

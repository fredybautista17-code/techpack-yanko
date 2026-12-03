// (2026-12-03, a pedido de Fredy) Revisión de precios de corte ya guardados.
// Cada corte guarda CONGELADO el precio por prenda (refs[].precio) y su ingreso
// (ingresoCorte). Si Busint cambia después, los cortes viejos no se enteran.
// Estas funciones puras comparan, por referencia, lo guardado contra el precio
// actual (Busint en vivo > archivo de Precios Corte) y arman el cambio para las
// referencias que el usuario marque. No tocan Firestore.

const refKey = (r) => String(r || "").trim();
const num = (v) => Number(v) || 0;

// Quita guiones/espacios y pasa a mayúsculas para buscar "981182" o "98-1182".
export function claveBusquedaRef(s) {
  return String(s || "").toUpperCase().replace(/[\s-]+/g, "");
}

// Texto del buscador -> lista de claves ("98-1182, 98-4535" o separado por espacios).
export function refsDeBusqueda(texto) {
  return String(texto || "")
    .split(/[,;\n]+|\s{2,}/)
    .flatMap((t) => (t.includes(" ") && !t.includes("-") ? t.split(/\s+/) : [t]))
    .map(claveBusquedaRef)
    .filter(Boolean);
}

export function analizarPreciosCorte({ pedidos, precioBusint, precioArchivo }) {
  const busint = precioBusint instanceof Map ? precioBusint : new Map();
  const archivo = precioArchivo instanceof Map ? precioArchivo : new Map();
  const porRef = new Map();
  (pedidos || []).forEach((p) => {
    (p.cortesRealizados || []).forEach((c) => {
      (c.refs || []).forEach((r) => {
        const ref = refKey(r.ref);
        const unidades = num(r.total);
        if (!ref || unidades <= 0) return;
        if (!porRef.has(ref)) porRef.set(ref, { ref, unidades: 0, ingreso: 0, cortes: new Set(), pedidos: new Set(), precios: new Map() });
        const a = porRef.get(ref);
        const precio = num(r.precio);
        a.unidades += unidades;
        a.ingreso += unidades * precio;
        a.cortes.add(`${p.id}__${c.id || c.fecha || ""}__${c.lote || ""}`);
        a.pedidos.add(p.numero || p.id);
        a.precios.set(precio, (a.precios.get(precio) || 0) + unidades);
      });
    });
  });
  const filas = [];
  porRef.forEach((a) => {
    const pBusint = num(busint.get(a.ref));
    const pArchivo = num(archivo.get(a.ref));
    const precioNuevo = pBusint > 0 ? pBusint : pArchivo > 0 ? pArchivo : 0;
    const fuenteNuevo = pBusint > 0 ? "Busint" : pArchivo > 0 ? "archivo" : null;
    const precios = [...a.precios.entries()].map(([precio, unidades]) => ({ precio, unidades })).sort((x, y) => y.unidades - x.unidades);
    let unidadesDistintas = 0;
    let impacto = 0;
    if (precioNuevo > 0) {
      precios.forEach((x) => {
        if (x.precio !== precioNuevo) {
          unidadesDistintas += x.unidades;
          impacto += x.unidades * (precioNuevo - x.precio);
        }
      });
    }
    const estado = precioNuevo <= 0 ? "sin_precio" : unidadesDistintas > 0 ? "actualizar" : "al_dia";
    filas.push({
      ref: a.ref,
      unidades: a.unidades,
      cortes: a.cortes.size,
      pedidos: [...a.pedidos],
      precios,
      promedio: a.unidades > 0 ? a.ingreso / a.unidades : 0,
      precioBusint: pBusint || null,
      precioArchivo: pArchivo || null,
      precioNuevo: precioNuevo || null,
      fuenteNuevo,
      unidadesDistintas,
      impacto,
      estado,
    });
  });
  // Primero lo que hay que actualizar (mayor impacto absoluto), luego sin precio, luego al día.
  const orden = { actualizar: 0, sin_precio: 1, al_dia: 2 };
  filas.sort((x, y) => orden[x.estado] - orden[y.estado] || Math.abs(y.impacto) - Math.abs(x.impacto) || x.ref.localeCompare(y.ref));
  return filas;
}

// Arma los cortes nuevos SOLO para las referencias marcadas. Devuelve
// { cambios: [{ pedidoId, cortesRealizados }], pedidosActualizados, cortesActualizados, refsActualizadas, deltaIngreso }.
export function planActualizarPreciosCorte({ pedidos, refsMarcadas, precioNuevoPorRef }) {
  const marcadas = refsMarcadas instanceof Set ? refsMarcadas : new Set(refsMarcadas || []);
  const nuevos = precioNuevoPorRef instanceof Map ? precioNuevoPorRef : new Map();
  const cambios = [];
  let cortesActualizados = 0;
  let refsActualizadas = 0;
  let deltaIngreso = 0;
  (pedidos || []).forEach((p) => {
    if (!p.cortesRealizados || !p.cortesRealizados.length) return;
    let cambioPedido = false;
    const cortesNuevos = p.cortesRealizados.map((c) => {
      let cambioCorte = false;
      const refsNuevas = (c.refs || []).map((r) => {
        const ref = refKey(r.ref);
        const nuevo = num(nuevos.get(ref));
        if (marcadas.has(ref) && nuevo > 0 && nuevo !== num(r.precio)) {
          cambioCorte = true;
          refsActualizadas++;
          return { ...r, precio: nuevo };
        }
        return r;
      });
      if (!cambioCorte) return c;
      cambioPedido = true;
      cortesActualizados++;
      const ingresoNuevo = refsNuevas.reduce((s, r) => s + num(r.total) * num(r.precio), 0);
      deltaIngreso += ingresoNuevo - num(c.ingresoCorte);
      return { ...c, refs: refsNuevas, ingresoCorte: ingresoNuevo };
    });
    if (cambioPedido) cambios.push({ pedidoId: p.id, cortesRealizados: cortesNuevos });
  });
  return { cambios, pedidosActualizados: cambios.length, cortesActualizados, refsActualizadas, deltaIngreso };
}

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

// ─── Ingreso desfasado (2026-12-04) ──────────────────────────────────────────
// Al corregir cantidades o quitar una referencia de un corte ya registrado, el
// ingreso (ingresoCorte) quedaba como estaba mientras las unidades cambiaban:
// el Precio/prenda promedio salía mal (ej. 644 uds con ingreso de 576 × $200 =
// $179 por prenda). Estas funciones lo detectan y lo corrigen.
export const claveCorte = (pedidoId, corte, idx) => `${pedidoId}__${corte.id || `i${idx}`}`;
const sumaRefs = (c) => (c.refs || []).reduce((s, r) => s + num(r.total), 0);
const ingresoDeRefs = (c) => (c.refs || []).reduce((s, r) => s + num(r.total) * num(r.precio), 0);

// estado: "corregible" (las unidades de las líneas cuadran con totalUnidades: se recalcula el ingreso)
//         "revisar" (totalUnidades no cuadra con las líneas: se muestra pero no se corrige solo).
export function analizarIngresosDesfasados({ pedidos }) {
  const filas = [];
  (pedidos || []).forEach((p) => {
    (p.cortesRealizados || []).forEach((c, idx) => {
      const unidadesLineas = sumaRefs(c);
      const calculado = ingresoDeRefs(c);
      const guardado = num(c.ingresoCorte);
      const diferencia = calculado - guardado;
      if (Math.abs(diferencia) < 1) return;
      const cuadra = c.totalUnidades == null || num(c.totalUnidades) === unidadesLineas;
      filas.push({
        clave: claveCorte(p.id, c, idx),
        pedidoId: p.id,
        pedido: p.numero || p.id,
        corteId: c.id,
        fecha: c.fecha || "",
        lote: c.lote || "",
        refs: [...new Set((c.refs || []).map((r) => refKey(r.ref)).filter(Boolean))],
        unidadesLineas,
        totalUnidades: num(c.totalUnidades),
        ingresoGuardado: guardado,
        ingresoCalculado: calculado,
        diferencia,
        estado: cuadra ? "corregible" : "revisar",
      });
    });
  });
  filas.sort((a, b) => Math.abs(b.diferencia) - Math.abs(a.diferencia));
  return filas;
}

export function planCorregirIngresosCorte({ pedidos, clavesMarcadas }) {
  const marcadas = clavesMarcadas instanceof Set ? clavesMarcadas : new Set(clavesMarcadas || []);
  const cambios = [];
  let cortesActualizados = 0;
  let deltaIngreso = 0;
  (pedidos || []).forEach((p) => {
    let cambio = false;
    const cortesNuevos = (p.cortesRealizados || []).map((c, idx) => {
      if (!marcadas.has(claveCorte(p.id, c, idx))) return c;
      if (c.totalUnidades != null && num(c.totalUnidades) !== sumaRefs(c)) return c; // «revisar»: no se toca solo
      const nuevo = ingresoDeRefs(c);
      if (Math.abs(nuevo - num(c.ingresoCorte)) < 1) return c;
      cambio = true;
      cortesActualizados++;
      deltaIngreso += nuevo - num(c.ingresoCorte);
      return { ...c, ingresoCorte: nuevo };
    });
    if (cambio) cambios.push({ pedidoId: p.id, cortesRealizados: cortesNuevos });
  });
  return { cambios, pedidosActualizados: cambios.length, cortesActualizados, deltaIngreso };
}

export function aplicarCambiosAPedidos(pedidos, cambios) {
  const por = new Map((cambios || []).map((c) => [c.pedidoId, c.cortesRealizados]));
  return (pedidos || []).map((p) => (por.has(p.id) ? { ...p, cortesRealizados: por.get(p.id) } : p));
}

// Une dos listas de cambios; si un pedido está en ambas, gana la segunda (calculada sobre la primera).
export function fusionarCambios(primeros, segundos) {
  const m = new Map((primeros || []).map((c) => [c.pedidoId, c]));
  (segundos || []).forEach((c) => m.set(c.pedidoId, c));
  return [...m.values()];
}

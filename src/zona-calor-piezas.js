// (2026-12-01, a pedido de Fredy) Sublimación PIEZA A PIEZA en Zona Calor: lo que Busint dice que regresó sublimado por lote («SUBLIMACION», planta 1018) frente a lo
// que la encargada registró en Nómina como «CALANDRAR» (Registrar Producción). Funciones PURAS, sin red (con pruebas).
//  · `lotes` = lo que trae getPiezasSublimacionBusint: [{ numLote, ref, fecha (última entrada), piezas, valor (lo que Busint cobra al lote), cobro (por pieza) }].
//  · Lo registrado se cuenta por lote en cualquier fecha (igual que el tope de Registrar Producción); el mes del lote es el de su última entrada de Busint.
//  · El valor CALANDRAR de la ficha no está en esta pantalla: se muestra el valor por pieza con el que realmente se registró en Nómina.
import { esProcesoCalandrar } from "./zona-calor-rollo";

const NUM = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (n) => Math.round((NUM(n) + Number.EPSILON) * 100) / 100;
const claveLote = (v) => String(v ?? "").trim().replace(/\.0+$/, "");
const primerNombre = (n) => String(n || "").trim().split(/\s+/)[0] || "";

// (2026-12-01) Metros de papel gastados por día en pieza a pieza (piezas × metros por pieza de la ficha de Busint), por la fecha de la última entrada del lote. Busint no trae
// papel en las salidas de pieza a pieza, así que este es el papel que el cuadre mensual de insumos debe sumar. { "AAAA-MM-DD": metros }. Lotes sin ficha no suman.
export function papelPiezasPorDia(lotes) {
  const m = {};
  (lotes || []).forEach((l) => {
    const f = String(l?.fecha || "");
    if (!f || !(NUM(l?.metrosPapel) > 0)) return;
    m[f] = r2((m[f] || 0) + NUM(l.metrosPapel));
  });
  return m;
}

// reglas: las del mes (manoObraMetroPieza = mano de obra del operador por metro de papel). costoMetroPieza: costo real de un metro de papel en pieza a pieza (papel + tinta
// con los precios de las facturas + otros fijos + mano de obra), o null si faltan facturas.
export function piezasDelMes({ lotes, produccion, mm, hastaISO = null, sinFecha = [], reglas = null, costoMetroPieza = null }) {
  const registros = (produccion || []).filter((p) => p && esProcesoCalandrar(p.proceso));
  const porLote = new Map();
  registros.forEach((p) => {
    const k = claveLote(p.numLote);
    if (!k) return;
    const a = porLote.get(k) || { cantidad: 0, valor: 0, quienes: new Set() };
    a.cantidad += NUM(p.cantidad);
    a.valor += NUM(p.total);
    const n = primerNombre(p.trabajadorNombre);
    if (n) a.quienes.add(n);
    porLote.set(k, a);
  });
  const conocidos = new Set((lotes || []).map((l) => claveLote(l.numLote)));
  const lista = (lotes || [])
    .filter((l) => l && String(l.fecha || "").slice(0, 7) === mm && (!hastaISO || String(l.fecha) <= hastaISO))
    .map((l) => {
      const reg = porLote.get(claveLote(l.numLote)) || { cantidad: 0, valor: 0, quienes: new Set() };
      const registradas = r2(reg.cantidad);
      const faltan = r2(NUM(l.piezas) - registradas);
      const estado = registradas <= 0 ? "sin_registrar" : faltan > 0.005 ? "parcial" : faltan < -0.005 ? "excedida" : "completa";
      const metrosPorPieza = NUM(l.metrosPorPieza) > 0 ? NUM(l.metrosPorPieza) : null;
      const metrosPapel = metrosPorPieza ? r2(NUM(l.piezas) * metrosPorPieza) : null;
      const manoObraPieza = metrosPorPieza && NUM(reglas?.manoObraMetroPieza) > 0 ? Math.round(metrosPorPieza * NUM(reglas.manoObraMetroPieza)) : null;
      const costoRealPieza = metrosPorPieza && costoMetroPieza !== null && costoMetroPieza !== undefined ? Math.round(metrosPorPieza * NUM(costoMetroPieza)) : null;
      const costoReal = costoRealPieza === null ? null : Math.round(costoRealPieza * NUM(l.piezas));
      return {
        numLote: claveLote(l.numLote), ref: l.ref || "", fecha: l.fecha || "", piezas: r2(l.piezas), valorBusint: Math.round(NUM(l.valor)), cobro: NUM(l.cobro),
        registradas, faltan, valorNomina: Math.round(reg.valor), precioRegistrado: registradas > 0 ? r2(reg.valor / registradas) : null, quienes: [...reg.quienes], estado,
        metrosPorPieza, metrosPapel, manoObraPieza, costoRealPieza, costoReal, margen: costoReal === null ? null : Math.round(NUM(l.valor)) - costoReal,
      };
    });
  // Por referencia: lo que cobra Busint por pieza frente al valor por pieza con el que se registró en Nómina (promedio ponderado).
  const refs = new Map();
  lista.forEach((x) => {
    const k = x.ref || "(sin referencia)";
    const a = refs.get(k) || { ref: k, piezas: 0, valorBusint: 0, registradas: 0, valorNomina: 0 };
    a.piezas += x.piezas; a.valorBusint += x.valorBusint; a.registradas += x.registradas; a.valorNomina += x.valorNomina;
    refs.set(k, a);
  });
  const porReferencia = [...refs.values()].map((a) => {
    const cobro = a.piezas > 0 ? a.valorBusint / a.piezas : 0;
    const precio = a.registradas > 0 ? a.valorNomina / a.registradas : null;
    return { ...a, cobro: r2(cobro), precioRegistrado: precio === null ? null : r2(precio), parte: precio !== null && cobro > 0 ? precio / cobro : null };
  }).sort((a, b) => b.piezas - a.piezas);
  const precioDeRef = new Map(porReferencia.map((a) => [a.ref, a.precioRegistrado]));
  // Registros de CALANDRAR del mes con un lote que Busint no trae como sublimado: se avisan, no se descartan.
  const huerfanos = new Map();
  registros.forEach((p) => {
    if (String(p.fecha || "").slice(0, 7) !== mm || (hastaISO && String(p.fecha) > hastaISO)) return;
    const k = claveLote(p.numLote);
    if (!k || conocidos.has(k)) return;
    huerfanos.set(k, r2((huerfanos.get(k) || 0) + NUM(p.cantidad)));
  });
  const pendientes = lista.filter((x) => x.estado === "sin_registrar" || x.estado === "parcial");
  let valorPendiente = 0;
  let sinPrecio = 0;
  pendientes.forEach((x) => {
    const p = precioDeRef.get(x.ref || "(sin referencia)");
    if (p) valorPendiente += x.faltan * p; else sinPrecio += 1;
  });
  // (2026-12-02) Pieza a pieza por registrar: lo que falta pasar a Nómina como CALANDRAR, valorado como se registrará: piezas que faltan × (metros de papel de la ficha × mano de obra por metro).
  // Sirve para ver lo que la persona se ha ganado en pieza a pieza aunque aún no esté registrado. Los lotes sin papel en la ficha no se pueden valorar y se cuentan aparte.
  const porRegistrarLotes = pendientes.filter((x) => x.manoObraPieza !== null && x.faltan > 0).map((x) => ({
    numLote: x.numLote, ref: x.ref, fecha: x.fecha, faltan: x.faltan, metrosPorPieza: x.metrosPorPieza, valorPieza: x.manoObraPieza, valor: Math.round(x.faltan * x.manoObraPieza), estado: x.estado,
  }));
  const porRegistrar = {
    lotes: porRegistrarLotes,
    piezas: r2(porRegistrarLotes.reduce((s, x) => s + x.faltan, 0)),
    metros: r2(porRegistrarLotes.reduce((s, x) => s + x.faltan * x.metrosPorPieza, 0)),
    valor: porRegistrarLotes.reduce((s, x) => s + x.valor, 0),
    sinFicha: pendientes.filter((x) => x.manoObraPieza === null).map((x) => ({ numLote: x.numLote, ref: x.ref, faltan: x.faltan })),
  };
  return {
    lista, porReferencia, pendientes, porRegistrar,
    // Lotes con entradas de Busint sin fecha válida: no se pueden ubicar en un mes, se avisan para que no se pierdan en silencio.
    sinFecha: (sinFecha || []).map((x) => ({ numLote: claveLote(x.numLote), ref: x.ref || "", piezas: r2(x.piezas) })),
    excedidas: lista.filter((x) => x.estado === "excedida"),
    huerfanos: [...huerfanos.entries()].map(([numLote, registradas]) => ({ numLote, registradas })),
    totales: {
      lotes: lista.length,
      piezas: r2(lista.reduce((s, x) => s + x.piezas, 0)),
      valorBusint: lista.reduce((s, x) => s + x.valorBusint, 0),
      registradas: r2(lista.reduce((s, x) => s + x.registradas, 0)),
      valorNomina: lista.reduce((s, x) => s + x.valorNomina, 0),
      faltan: r2(pendientes.reduce((s, x) => s + x.faltan, 0)),
      valorPendiente: Math.round(valorPendiente),
      pendientesSinPrecio: sinPrecio,
      // Papel y costo real (con los metros de la ficha de Busint). `lotesSinFicha` = lotes cuya referencia no trae papel en la ficha: no suman a estos totales.
      metrosPapel: r2(lista.reduce((s, x) => s + NUM(x.metrosPapel), 0)),
      manoObraFicha: lista.reduce((s, x) => s + (x.manoObraPieza === null ? 0 : x.manoObraPieza * x.piezas), 0),
      costoReal: lista.reduce((s, x) => s + NUM(x.costoReal), 0),
      valorBusintConCosto: lista.reduce((s, x) => s + (x.costoReal === null ? 0 : x.valorBusint), 0),
      lotesSinFicha: lista.filter((x) => x.metrosPorPieza === null).length,
      lotesSinCosto: lista.filter((x) => x.metrosPorPieza !== null && x.costoReal === null).length,
    },
  };
}

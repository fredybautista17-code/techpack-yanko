// (2026-11-30, a pedido de Fredy, Fase 1 de Zona Calor) Sublimación como centro de costo, SIN marca diaria: lo producido son los metros que
// regresan sublimados a la planta 1018 (Busint) por el precio de referencia, y se compara con el sueldo de las personas asignadas a Sublimación en
// Nómina (campo `procesoZonaCalor`). Funciones PURAS: la pantalla les pasa lo que leyó de Firestore y de la función de Busint.
// Reglas que ya usa Centro de Costo (se respetan igual): el valor producido cuenta TODOS los días; el sueldo solo cuenta en días de trabajo
// (sin domingos ni festivos; el sábado puente sí) y el sueldo del día = (sueldo + auxilio de transporte de la ficha) ÷ días de trabajo del mes.
import { esDiaDeTrabajoISO, diasDeTrabajoDelMes } from "./dias-habiles";
import { PROCESO_SUBLIMACION, procesoDeTrabajador } from "./zona-calor-procesos";
import { prepararLineas, resumenPorTipo } from "./insumos-factura";
import { esProcesoRollo } from "./zona-calor-rollo";

export const PRECIO_REFERENCIA_METRO = 3500; // valor P que Busint usa en la salida; por confirmar con Fredy
export const DIAS_ALERTA_SIN_REGRESAR = 30;

const NUM = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const pad = (n) => String(n).padStart(2, "0");
const redondear2 = (n) => Math.round((NUM(n) + Number.EPSILON) * 100) / 100;

// Sueldo del día de una persona en un mes: (sueldo + auxilio) ÷ días de trabajo del mes. 0 si no tiene sueldo.
export function sueldoDiaDe(trabajador, anio, mes) {
  const mensual = NUM(trabajador?.sueldo) + NUM(trabajador?.auxilioTransporte);
  const dias = diasDeTrabajoDelMes(anio, mes) || 0;
  return mensual > 0 && dias > 0 ? mensual / dias : 0;
}

// Personas de Zona Calor asignadas al proceso (por defecto Sublimación) y su sueldo del día.
// (2026-12-23, a pedido de Fredy) También cuenta a quien ya está retirado y sigue sublimando con sueldo fijo (caso Víctor):
//  · el retirado que aún trabajaba en el mes (fecha de retiro dentro del mes o después) cuenta, como cuando estaba activo;
//  · el retirado ANTES del mes cuenta solo si ese mes hay sublimación (`hayActividad`: metros o piezas de Busint, o registros en Nómina) y no hay ninguna persona
//    activa ni retirada en el mes con ese proceso; si hay varias retiradas, solo la de retiro más reciente (con empate no se escoge ninguna).
export function personasDeProceso(trabajadores, anio, mes, proceso = PROCESO_SUBLIMACION, { hayActividad = false } = {}) {
  const todas = (trabajadores || []).filter((t) => t && procesoDeTrabajador(t) === proceso);
  const inicioMes = `${anio}-${pad(mes)}-01`;
  const activas = todas.filter((t) => t.activo !== false);
  const retiradas = todas.filter((t) => t.activo === false);
  const delMes = retiradas.filter((t) => t.fechaRetiro && String(t.fechaRetiro) >= inicioMes);
  let siguen = [];
  if (hayActividad && !activas.length && !delMes.length) {
    const antes = retiradas.filter((t) => !(t.fechaRetiro && String(t.fechaRetiro) >= inicioMes));
    const ultima = antes.reduce((m, t) => (String(t.fechaRetiro || "") > m ? String(t.fechaRetiro || "") : m), "");
    const ultimas = antes.filter((t) => String(t.fechaRetiro || "") === ultima);
    siguen = ultimas.length === 1 ? ultimas : [];
  }
  const personas = [...activas, ...delMes, ...siguen]
    .map((t) => ({ id: t.id, nombre: t.nombre || "", mensual: NUM(t.sueldo) + NUM(t.auxilioTransporte), sueldoDia: sueldoDiaDe(t, anio, mes), retirado: t.activo === false }));
  return { personas, sueldoDia: personas.reduce((s, p) => s + p.sueldoDia, 0) };
}

// Día a día del mes hasta `hastaISO` (inclusive). metrosPorDia: { "AAAA-MM-DD": metros }. Incluye los días de trabajo y los días con metros.
// insumoMetro: costo de papel + tinta por metro sublimado (de costoRealMes); se reparte por los metros de cada día para que el saldo acumulado cierre igual que el del mes.
export function diaADia({ anio, mes, hastaISO, metrosPorDia, sueldoDia, precioMetro = PRECIO_REFERENCIA_METRO, insumoMetro = 0 }) {
  const ult = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const filas = [];
  let acum = 0;
  let metros = 0;
  let producido = 0;
  let sueldo = 0;
  let insumos = 0;
  for (let d = 1; d <= ult; d++) {
    const iso = `${anio}-${pad(mes)}-${pad(d)}`;
    if (hastaISO && iso > hastaISO) break;
    const m = NUM(metrosPorDia?.[iso]);
    const trabaja = esDiaDeTrabajoISO(iso);
    if (!trabaja && !m) continue;
    const prod = m * precioMetro;
    const costoSueldo = trabaja ? NUM(sueldoDia) : 0;
    const costoInsumos = m * NUM(insumoMetro);
    const costo = costoSueldo;
    const saldoDia = prod - costoSueldo - costoInsumos;
    acum += saldoDia;
    metros += m;
    producido += prod;
    sueldo += costo;
    insumos += costoInsumos;
    filas.push({ iso, metros: redondear2(m), producido: prod, sueldo: costo, insumos: costoInsumos, saldoDia, saldoAcum: acum, diaDeTrabajo: trabaja });
  }
  const dias = filas.filter((f) => f.diaDeTrabajo).length;
  return {
    filas,
    totales: { metros: redondear2(metros), producido, sueldo, insumos, saldo: producido - sueldo - insumos, diasDeTrabajo: dias, nominaPorMetro: metros > 0 ? sueldo / metros : 0, metrosPorDia: dias > 0 ? metros / dias : 0 },
    cubre: producido >= sueldo + insumos,
  };
}

const diasEntre = (a, b) => Math.round((Date.parse(`${String(b).slice(0, 10)}T00:00:00Z`) - Date.parse(`${String(a).slice(0, 10)}T00:00:00Z`)) / 86400000);

// Cruza cada salida a la planta con lo que regresó. Estados: "completa", "en_proceso", "sin_regresar" (pendiente y con más de `diasAlerta` días).
export function verificarSalidas(salidas, hoyISO, diasAlerta = DIAS_ALERTA_SIN_REGRESAR) {
  const filas = (salidas || []).map((s) => {
    const salieron = redondear2(NUM(s.metros));
    const regresaron = redondear2(NUM(s.regresados));
    const pendiente = redondear2(salieron - regresaron);
    const dias = s.fecha && hoyISO ? Math.max(0, diasEntre(s.fecha, hoyISO)) : 0;
    const estado = pendiente <= 0 ? "completa" : dias >= diasAlerta ? "sin_regresar" : "en_proceso";
    return { ...s, salieron, regresaron, pendiente: Math.max(0, pendiente), sobra: pendiente < 0 ? -pendiente : 0, dias, estado };
  });
  return {
    filas: filas.sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || ""))),
    sinRegresar: filas.filter((f) => f.estado === "sin_regresar"),
    metrosPendientes: redondear2(filas.reduce((s, f) => s + f.pendiente, 0)),
  };
}

// ─── COSTO REAL DEL MES Y CUADRE DE INSUMOS (2026-11-30, a pedido de Fredy) ────────────────────────────────────────────────────────────────
// Reglas: costos de insumos SIEMPRE sin IVA y netos de descuento (vienen de la factura guardada). Papel gastado = metros de papel que salieron a la
// planta 1018 en Busint (si Busint no trae líneas de papel se usan los metros sublimados). Tinta gastada = 0,01 L por metro de papel (2 rollos de
// 200 m = 4 L). El papel protector NO va aquí (solo se usa en pieza a pieza). Rollo = 200 m.
export const LITROS_TINTA_POR_METRO = 0.01;
export const COSTO_ESTANDAR_METRO = 3140; // estándar de la encargada, para comparar

const mesISO = (anio, mes) => `${anio}-${pad(mes)}`;
const finDeMesISO = (anio, mes) => `${anio}-${pad(mes)}-${pad(new Date(Date.UTC(anio, mes, 0)).getUTCDate())}`;
const sumaMes = (porDia, mm) => redondear2(Object.entries(porDia || {}).reduce((s, [f, m]) => (String(f).slice(0, 7) === mm ? s + NUM(m) : s), 0));

// Por factura guardada: metros de papel y litros de tinta comprados y su costo por metro / litro (sin IVA, neto de descuento).
function insumosDeFactura(f) {
  const t = resumenPorTipo(prepararLineas(f?.lineas || [])).porTipo;
  const g = (tipo) => ({ cantidad: NUM(t[tipo]?.totalMedida), costo: t[tipo]?.costoPorMedida || null, neto: NUM(t[tipo]?.neto) });
  // Detalle por línea (cada color de tinta, el papel): nombre y precio por metro / litro, sin IVA y neto de descuento.
  const detalle = (tipo) => prepararLineas(f?.lineas || []).filter((l) => l.tipo === tipo && l.totalMedida > 0).map((l) => ({ nombre: l.descripcion || l.referencia, precio: l.costoPorMedida, cantidad: l.totalMedida }));
  return { id: f?.id, fecha: String(f?.fecha || ""), proveedor: f?.proveedor || "", numeroFactura: f?.numeroFactura || "", papel: { ...g("papel"), detalle: detalle("papel") }, tinta: { ...g("tinta"), detalle: detalle("tinta") } };
}

// Precio vigente de papel (por metro) y de tinta (por litro) a una fecha: el de la factura MÁS RECIENTE hasta esa fecha que trae ese insumo.
export function preciosDeInsumos(facturas, hastaISO) {
  const lista = (facturas || []).map(insumosDeFactura).filter((f) => f.fecha && (!hastaISO || f.fecha <= hastaISO)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const buscar = (tipo) => {
    const f = lista.find((x) => x[tipo].costo);
    return f ? { precio: f[tipo].costo, factura: `${f.proveedor} · ${f.numeroFactura}`.replace(/^ · /, ""), fecha: f.fecha, detalle: f[tipo].detalle } : null;
  };
  return { papel: buscar("papel"), tinta: buscar("tinta") };
}

// (2026-12-23, a pedido de Fredy) Lo que se cobró en el mes, ENTRADA por entrada: en Busint la entrada de vuelta a bodega lleva el cobro de sublimación por metro (columna Costos),
// así que las entradas son la guía. Cada fila: metros × cobro por metro; si Busint no trae el cobro de una entrada se usa el de Reglas y precios (`deBusint: false`).
// entradas: de getSublimacionBusint (entrada, fecha, salida, metros, cobro|null). Solo las del mes `mm` (hasta `hastaISO`). Devuelve { filas, metros, valor, valorRegla, hayDeRegla, difiere }.
export function cobroPorEntrada({ entradas, mm, hastaISO = null, precioRegla = PRECIO_REFERENCIA_METRO }) {
  const regla = NUM(precioRegla);
  const filas = (entradas || [])
    .filter((e) => e && NUM(e.metros) > 0 && String(e.fecha || "").slice(0, 7) === mm && (!hastaISO || String(e.fecha) <= hastaISO))
    .map((e) => {
      const deBusint = NUM(e.cobro) > 0;
      const cobro = deBusint ? NUM(e.cobro) : regla;
      return { entrada: String(e.entrada), fecha: e.fecha, salida: e.salida || "", metros: redondear2(e.metros), cobro, deBusint, valor: Math.round(NUM(e.metros) * cobro) };
    })
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || Number(b.entrada) - Number(a.entrada));
  const metros = redondear2(filas.reduce((s, f) => s + f.metros, 0));
  const valor = filas.reduce((s, f) => s + f.valor, 0);
  const valorRegla = Math.round(metros * regla);
  return { filas, metros, valor, valorRegla, hayDeRegla: filas.some((f) => !f.deBusint), difiere: Math.abs(valor - valorRegla) > filas.length };
}

// Costo real de un mes de Sublimación rollo a rollo: papel + tinta + mano de obra, por metro sublimado, contra lo que se cobra.
// (2026-11-30) litrosPorMetro, otrosPorMetro (luz, papel marrón, diseño por metro sublimado) y manoEstandarMetro (mano de obra del operador por metro en el Excel de costos)
// vienen de «Reglas y precios» (editables). capacidadNoUsada = sueldo real − metros × mano de obra estándar: lo que se pagó y no se aprovechó (negativo = produjo de más).
export function costoRealMes({ metrosSublimados, papelMetros, papelDeSalidas, precios, manoDeObra, precioCobro = PRECIO_REFERENCIA_METRO, litrosPorMetro = LITROS_TINTA_POR_METRO, otrosPorMetro = 0, manoEstandarMetro = 0, repuestos = 0 }) {
  const metros = NUM(metrosSublimados);
  const papelM = NUM(papelMetros);
  const litros = Math.round(papelM * NUM(litrosPorMetro) * 1000) / 1000;
  const pPapel = precios?.papel?.precio || 0;
  const pTinta = precios?.tinta?.precio || 0;
  const papel = Math.round(papelM * pPapel);
  const tinta = Math.round(litros * pTinta);
  const mano = NUM(manoDeObra);
  const otros = Math.round(metros * NUM(otrosPorMetro));
  const rep = Math.round(NUM(repuestos));
  const total = papel + tinta + otros + rep + mano;
  const producido = metros * precioCobro;
  const insumosPorMetro = metros > 0 ? (papel + tinta) / metros : 0;
  const repuestosPorMetro = metros > 0 ? rep / metros : 0;
  const margen = precioCobro - insumosPorMetro - NUM(otrosPorMetro) - repuestosPorMetro;
  const manoEstandar = Math.round(metros * NUM(manoEstandarMetro));
  return {
    papelMetros: redondear2(papelM), papelDeSalidas: !!papelDeSalidas, litros, papel, tinta, otros, otrosPorMetro: NUM(otrosPorMetro), repuestos: rep, repuestosPorMetro, manoDeObra: mano, manoEstandar, capacidadNoUsada: mano - manoEstandar, costoEstandar: total - mano + manoEstandar, costoEstandarPorMetro: metros > 0 ? (total - mano + manoEstandar) / metros : 0, total, producido, saldo: producido - total,
    faltaFactura: !precios?.papel || !precios?.tinta,
    costoPorMetro: metros > 0 ? total / metros : 0,
    insumosPorMetro,
    manoPorMetro: metros > 0 ? mano / metros : 0,
    metrosEquilibrio: margen > 0 && mano > 0 ? Math.ceil(mano / margen) : null,
  };
}

// (2026-12-01, a pedido de Fredy) Repuestos de Zona Calor: facturas de Busint con concepto REPCA («Repuestos área calor CIF»), traídas por getRepuestosZonaCalor
// ({ total, base, ... } por factura). Cuentan en el mes de la factura (hasta `hastaISO` si se da) SIN IVA: se usa la base que trae Busint y, si no la trae,
// el total menos el IVA de las reglas (`ivaPct`), marcado como estimado. encontrado = false: Busint no tiene facturas con ese concepto.
export function repuestosDelMes(facturas, mm, ivaPct = 19, hastaISO = null) {
  if (!Array.isArray(facturas)) return { facturas: [], total: 0, hayEstimados: false, sinDatos: true };
  const iva = NUM(ivaPct);
  const lista = facturas
    .filter((f) => f && String(f.fecha || "").slice(0, 7) === mm && (!hastaISO || String(f.fecha) <= hastaISO))
    .map((f) => {
      const base = NUM(f.base);
      const estimado = !(base > 0);
      const valor = estimado ? NUM(f.total) / (1 + iva / 100) : base;
      return { ...f, valor: Math.round(valor), estimado };
    })
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  return { facturas: lista, total: lista.reduce((s, f) => s + f.valor, 0), hayEstimados: lista.some((f) => f.estimado), sinDatos: false };
}

// Cuadre mensual de insumos: arranca en un INVENTARIO INICIAL (conteo físico de papel y tinta, tomado al empezar el día de su fecha) y suma lo comprado (facturas
// guardadas con fecha desde el inicio) y resta lo gastado según la regla (desde el inicio). Lo anterior al inicio no cuenta. Se usa el inicio más reciente con fecha
// hasta el fin del mes elegido; los meses se encadenan desde el mes del inicio. inicios = [{ fecha, papelMetros, tintaLitros }]; hastaMes = "AAAA-MM".
export function cuadreInsumos({ facturas, inicios, papelPorDia, hastaMes, litrosPorMetro = LITROS_TINTA_POR_METRO }) {
  const lista = (inicios || []).filter((i) => i && /^\d{4}-\d{2}-\d{2}$/.test(String(i.fecha || ""))).sort((a, b) => b.fecha.localeCompare(a.fecha));
  if (!lista.length) return { filas: [], avisos: [], ultima: null, mesesAlcanza: null, inicio: null, sinInicio: true, empiezaEl: null };
  const [aH, mH] = String(hastaMes).split("-").map(Number);
  const finHasta = finDeMesISO(aH, mH);
  const inicio = lista.find((i) => i.fecha <= finHasta) || null;
  if (!inicio) return { filas: [], avisos: [], ultima: null, mesesAlcanza: null, inicio: null, sinInicio: false, empiezaEl: lista[lista.length - 1].fecha };
  const fs = (facturas || []).map(insumosDeFactura).filter((f) => f.fecha && f.fecha >= inicio.fecha);
  const meses = [];
  let [a, m] = inicio.fecha.slice(0, 7).split("-").map(Number);
  while (mesISO(a, m) <= hastaMes) { meses.push(mesISO(a, m)); m += 1; if (m > 12) { m = 1; a += 1; } }
  const gastoMes = (mm) => redondear2(Object.entries(papelPorDia || {}).reduce((s, [f, v]) => (String(f).slice(0, 7) === mm && f >= inicio.fecha ? s + NUM(v) : s), 0));
  let exPapel = NUM(inicio.papelMetros);
  let exTinta = NUM(inicio.tintaLitros);
  const filas = meses.map((mm, idx) => {
    const delMes = fs.filter((f) => f.fecha.slice(0, 7) === mm);
    const compPapel = redondear2(delMes.reduce((s, f) => s + f.papel.cantidad, 0));
    const compTinta = redondear2(delMes.reduce((s, f) => s + f.tinta.cantidad, 0));
    const gastPapel = gastoMes(mm);
    const gastTinta = redondear2(gastPapel * NUM(litrosPorMetro));
    const iniPapel = exPapel;
    const iniTinta = exTinta;
    exPapel = redondear2(exPapel + compPapel - gastPapel);
    exTinta = redondear2(exTinta + compTinta - gastTinta);
    return { mes: mm, facturas: delMes.length, inicioMes: idx === 0, iniPapel, iniTinta, compPapel, gastPapel, difPapel: redondear2(compPapel - gastPapel), exPapel, compTinta, gastTinta, difTinta: redondear2(compTinta - gastTinta), exTinta };
  });
  const avisos = [];
  const nombreMes = (mm) => `${MESES_CORTOS[Number(mm.slice(5, 7)) - 1]} ${mm.slice(0, 4)}`;
  filas.forEach((f) => {
    if (f.exPapel < 0) avisos.push({ nivel: "falta", texto: `A fin de ${nombreMes(f.mes)} se gastó ${Math.abs(f.exPapel).toLocaleString("es-CO")} m de papel más de lo que había: falta subir una factura de papel o el conteo inicial está bajo.` });
    if (f.exTinta < 0) avisos.push({ nivel: "falta", texto: `A fin de ${nombreMes(f.mes)} se gastó ${Math.abs(f.exTinta).toLocaleString("es-CO")} L de tinta más de lo que había: falta subir una factura de tinta o el conteo inicial está bajo.` });
  });
  const conGasto = filas.filter((f) => f.gastPapel > 0);
  const ultima = filas[filas.length - 1];
  const promPapel = conGasto.length ? conGasto.reduce((s, f) => s + f.gastPapel, 0) / conGasto.length : 0;
  const mesesAlcanza = ultima && promPapel > 0 && ultima.exPapel > 0 ? redondear2(ultima.exPapel / promPapel) : null;
  return { filas, avisos, ultima: ultima || null, mesesAlcanza, inicio, sinInicio: false, empiezaEl: null };
}
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export { finDeMesISO, sumaMes };

// ─── PRODUCCIÓN DE CADA PERSONA DE SUBLIMACIÓN (2026-12-01, a pedido de Fredy) ──────────────────────────────────────────────────────────
// Lo que produjo la persona en el mes, sumando TODO lo que hizo: la Sublimación a la mano de obra estándar por metro (Nómina la valora a $700/m, no al precio de
// cobro) y los otros procesos que la encargada le registró en Registrar Producción (bajada de vinilo, etc., ya valorados en `total`). Contra su sueldo sale lo que
// quedó sin aprovechar (la ayuda) y cuántos metros de sublimación le faltan para cubrirlo, descontando lo que ya produjo en otros procesos.
// Fuente de los metros de Sublimación: si hay registros de «sublimación» en Nómina de esa persona en el mes, esos (cantidad = metros, valor = total registrado);
// si no, los metros que regresaron en Busint (repartidos entre las personas del proceso según su sueldo del día).
// personas: de personasDeProceso (id, nombre, sueldoDia). produccion: filas de nomina_produccion (trabajadorId, fecha, proceso, cantidad, precioReal, total).
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// (2026-12-01) Solo la sublimación ROLLO A ROLLO (metros, $700/m) cuenta como metros de Sublimación. «SUBLIMACION» a secas es la de PIEZAS (por lote, valor de Busint por pieza):
// va en «otros procesos» a su valor, no entra a los metros ni a la meta de metros por día.
const esSublimacion = (p) => esProcesoRollo(p?.proceso);
const valorRegistro = (p) => (NUM(p?.total) > 0 ? NUM(p.total) : NUM(p?.cantidad) * NUM(p?.precioReal));

export function produccionDePersonas({ personas, produccion, mm, hastaISO = null, metrosBusint = 0, manoEstandarMetro = 0, diasMes = 0, diasPasados = 0 }) {
  const lista = personas || [];
  const reg = (produccion || []).filter((p) => p && String(p.fecha || "").slice(0, 7) === mm && (!hastaISO || String(p.fecha) <= hastaISO));
  const ids = new Set(lista.map((x) => x.id));
  const usaRegistros = reg.some((p) => ids.has(p.trabajadorId) && esSublimacion(p));
  const estandar = NUM(manoEstandarMetro);
  const sumaSueldoDia = lista.reduce((s, x) => s + NUM(x.sueldoDia), 0);
  const restantes = Math.max(0, NUM(diasMes) - NUM(diasPasados));
  return lista.map((per) => {
    const mios = reg.filter((p) => p.trabajadorId === per.id);
    const sub = mios.filter(esSublimacion);
    const metrosBusintPersona = sumaSueldoDia > 0 ? (NUM(metrosBusint) * NUM(per.sueldoDia)) / sumaSueldoDia : NUM(metrosBusint) / (lista.length || 1);
    const metros = usaRegistros
      ? sub.reduce((s, p) => s + NUM(p.cantidad), 0)
      : sumaSueldoDia > 0 ? (NUM(metrosBusint) * NUM(per.sueldoDia)) / sumaSueldoDia : NUM(metrosBusint) / (lista.length || 1);
    const valorSublimacion = usaRegistros ? sub.reduce((s, p) => s + valorRegistro(p), 0) : metros * estandar;
    const porProceso = new Map();
    mios.filter((p) => !esSublimacion(p)).forEach((p) => {
      const nombre = String(p.proceso || "(sin proceso)").trim();
      const r = porProceso.get(nombre) || { proceso: nombre, registros: 0, cantidad: 0, valor: 0 };
      r.registros += 1;
      r.cantidad += NUM(p.cantidad);
      r.valor += valorRegistro(p);
      porProceso.set(nombre, r);
    });
    const otros = [...porProceso.values()].sort((a, b) => b.valor - a.valor).map((r) => ({ ...r, valor: Math.round(r.valor) }));
    const otrosTotal = otros.reduce((s, r) => s + r.valor, 0);
    const producido = Math.round(valorSublimacion) + otrosTotal;
    const sueldoPeriodo = Math.round(NUM(per.sueldoDia) * NUM(diasPasados));
    const sueldoMes = Math.round(NUM(per.sueldoDia) * NUM(diasMes));
    const necesarios = estandar > 0 ? Math.max(0, sueldoMes - otrosTotal) / estandar : null;
    const faltan = necesarios === null ? null : Math.max(0, necesarios - metros);
    return {
      id: per.id, nombre: per.nombre || "", extra: !!per.extra, sueldoDia: NUM(per.sueldoDia), sueldoPeriodo, sueldoMes,
      fuenteSublimacion: usaRegistros ? "registros" : "busint",
      sublimacion: { metros: Math.round(metros * 100) / 100, valor: Math.round(valorSublimacion) },
      metrosBusint: Math.round(metrosBusintPersona * 100) / 100,
      otros, otrosTotal, producido,
      sinAprovechar: Math.max(0, sueldoPeriodo - producido), porEncima: Math.max(0, producido - sueldoPeriodo),
      cumple: sueldoPeriodo > 0 && producido >= sueldoPeriodo,
      metrosPorDiaEstandar: estandar > 0 ? NUM(per.sueldoDia) / estandar : null,
      metrosNecesariosMes: necesarios === null ? null : Math.round(necesarios * 10) / 10,
      faltanMetros: faltan === null ? null : Math.round(faltan * 10) / 10,
      porDiaRestante: faltan !== null && restantes > 0 ? Math.round((faltan / restantes) * 10) / 10 : null,
      ritmoActual: NUM(diasPasados) > 0 ? Math.round((metros / NUM(diasPasados)) * 10) / 10 : 0,
      diasPasados: NUM(diasPasados), diasMes: NUM(diasMes),
    };
  });
}

// (2026-11-30, a pedido de Fredy, Fase 1 de Zona Calor) Sublimación como centro de costo, SIN marca diaria: lo producido son los metros que
// regresan sublimados a la planta 1018 (Busint) por el precio de referencia, y se compara con el sueldo de las personas asignadas a Sublimación en
// Nómina (campo `procesoZonaCalor`). Funciones PURAS: la pantalla les pasa lo que leyó de Firestore y de la función de Busint.
// Reglas que ya usa Centro de Costo (se respetan igual): el valor producido cuenta TODOS los días; el sueldo solo cuenta en días de trabajo
// (sin domingos ni festivos; el sábado puente sí) y el sueldo del día = (sueldo + auxilio de transporte de la ficha) ÷ días de trabajo del mes.
import { esDiaDeTrabajoISO, diasDeTrabajoDelMes } from "./dias-habiles";
import { PROCESO_SUBLIMACION, procesoDeTrabajador } from "./zona-calor-procesos";
import { prepararLineas, resumenPorTipo } from "./insumos-factura";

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

// Personas activas de Zona Calor asignadas al proceso (por defecto Sublimación) y su sueldo del día.
export function personasDeProceso(trabajadores, anio, mes, proceso = PROCESO_SUBLIMACION) {
  const personas = (trabajadores || [])
    .filter((t) => t && t.activo !== false && procesoDeTrabajador(t) === proceso)
    .map((t) => ({ id: t.id, nombre: t.nombre || "", mensual: NUM(t.sueldo) + NUM(t.auxilioTransporte), sueldoDia: sueldoDiaDe(t, anio, mes) }));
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
    papelMetros: redondear2(papelM), papelDeSalidas: !!papelDeSalidas, litros, papel, tinta, otros, otrosPorMetro: NUM(otrosPorMetro), repuestos: rep, repuestosPorMetro, manoDeObra: mano, manoEstandar, capacidadNoUsada: mano - manoEstandar, total, producido, saldo: producido - total,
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

// ─── META DE LA PERSONA DE SUBLIMACIÓN (2026-11-30, a pedido de Fredy) ────────────────────────────────────────────────────────────────────
// ¿Cuántos metros por día de trabajo necesita sublimar para que su sueldo se pague? Tres metas, de la más fácil a la más exigente:
//  1. «Su sueldo»: lo producido (metros × precio de cobro) alcanza para su sueldo.
//  2. «Sueldo + insumos»: además cubre papel, tinta y los otros costos por metro (luz, papel marrón, diseño).
//  3. «Estándar del Excel»: al estándar de mano de obra por metro (reglas), sus metros «valen» su sueldo (así se fijó el precio).
// sueldoDia: suma del sueldo del día de las personas del proceso. diasMes: días de trabajo del mes completo; diasPasados: días de trabajo ya transcurridos;
// metrosLlevados: metros sublimados en el mes hasta hoy. margenInsumos = precio − papel y tinta por metro − otros por metro.
export function metaDeProceso({ sueldoDia, diasMes, diasPasados, metrosLlevados, precioCobro, margenInsumos, manoEstandarMetro }) {
  const sd = NUM(sueldoDia);
  const llevados = NUM(metrosLlevados);
  const dm = NUM(diasMes);
  const dp = NUM(diasPasados);
  const crear = (id, nombre, desc, divisor) => {
    if (!(sd > 0) || !(divisor > 0)) return { id, nombre, desc, disponible: false };
    const porDia = sd / divisor;
    const delMes = porDia * dm;
    const deberiaLlevar = porDia * dp;
    return {
      id, nombre, desc, disponible: true,
      porDia, delMes, deberiaLlevar, llevados,
      faltan: Math.max(0, delMes - llevados),
      diferencia: llevados - deberiaLlevar,
      cumpleRitmo: llevados >= deberiaLlevar,
      avance: delMes > 0 ? Math.min(1, llevados / delMes) : 0,
      porDiaRestante: dm - dp > 0 ? Math.max(0, delMes - llevados) / (dm - dp) : null,
    };
  };
  const ritmo = dp > 0 ? llevados / dp : 0;
  return {
    sueldoDia: sd, diasMes: dm, diasPasados: dp, ritmoActual: ritmo,
    metas: [
      crear("sueldo", "Cubrir su sueldo", "Lo producido a precio de cobro paga su sueldo, sin contar insumos.", NUM(precioCobro)),
      crear("insumos", "Cubrir sueldo + insumos", "Además del sueldo, el cobro paga papel, tinta, luz, papel marrón y diseño.", NUM(margenInsumos)),
      crear("estandar", "Al estándar del Excel", "Sus metros, a la mano de obra por metro del Excel de costos, valen su sueldo.", NUM(manoEstandarMetro)),
    ],
  };
}

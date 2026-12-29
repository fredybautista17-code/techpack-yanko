// ─── FINANCIERA · ¿Cuánto debo pagar al mes? (cálculo) ───────────────────────
// (2026-11-05, a pedido de Fredy) Junta lo que sale cada mes: nómina (neto), seguridad social, provisiones (cesantías, intereses, prima,
// vacaciones), gastos del Excel y cuotas (endeudamiento). Compara con el mes anterior y con el promedio ponderado de los 6 meses
// anteriores (el más viejo pesa 1 y el más reciente 6) y dice cuánto se necesita al mes con las cuotas vigentes.
// Todo es lectura: las únicas cosas que se escriben son las cuotas (colección financiera_cuotas), desde la pantalla de Endeudamiento.
import { totalGastos } from "./costos-general-calculo";
import { TIPO_POR_DIAS } from "./nomina-por-dias";

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export const TIPOS_NOMINA = ["Fiscal", "Fiscal Destajo", "Destajo", "Prestación de Servicios", TIPO_POR_DIAS];
export const MESES_PONDERADO = 6;

// Seguridad social: EPS + pensión (trabajador y empresa) + ARL + Caja. Solo la tienen las nóminas fiscales.
export function seguridadSocialDe(l) {
  return num(l.epsTrabajador) + num(l.pensionTrabajador) + num(l.pensionEmpleador) + num(l.arlEmpleador) + num(l.cajaCompensacionEmpleador) + num(l.epsEmpleador);
}
// Prestaciones de la quincena: cesantías + intereses + prima + vacaciones (Prestación de Servicios no tiene).
export function prestacionesDe(l) {
  return num(l.cesantiasPeriodo) + num(l.interesesPeriodo) + num(l.primaPeriodo) + num(l.vacacionesPeriodo);
}

// (2026-11-05, a pedido de Fredy) Detalle por persona de las provisiones de un tipo de nómina en el mes: una fila por trabajador
// (suma de sus quincenas confirmadas) con cesantías, intereses, prima y vacaciones, de mayor a menor.
export function personasProvisionDe(lista) {
  const m = new Map();
  (lista || []).forEach((l) => {
    const k = l.trabajadorId || l.nombre || l.id;
    if (!m.has(k)) m.set(k, { clave: k, nombre: l.nombre || String(k), quincenas: 0, cesantias: 0, intereses: 0, prima: 0, vacaciones: 0, total: 0 });
    const r = m.get(k);
    r.quincenas += 1;
    r.cesantias += num(l.cesantiasPeriodo);
    r.intereses += num(l.interesesPeriodo);
    r.prima += num(l.primaPeriodo);
    r.vacaciones += num(l.vacacionesPeriodo);
    r.total = r.cesantias + r.intereses + r.prima + r.vacaciones;
  });
  return [...m.values()].sort((a, b) => b.total - a.total);
}

// "AAAA-MM" ± n meses
export function sumarMes(ym, n) {
  const [a, m] = String(ym).split("-").map(Number);
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}
// Los 7 meses del gráfico: de ym-6 a ym.
export function mesesHasta(ym, atras = MESES_PONDERADO) {
  return Array.from({ length: atras + 1 }, (_, i) => sumarMes(ym, i - atras));
}

// ─── Cuotas ──────────────────────────────────────────────────────────────────
// cuota = { id, nombre, acreedor, valorMensual, diaPago, desde: "AAAA-MM", hasta: "AAAA-MM" | "", nota }
export function cuotaVigente(c, ym) {
  if (!c || !c.desde) return false;
  return c.desde <= ym && (!c.hasta || ym <= c.hasta);
}
// (2026-11-06, a pedido de Fredy) Plan mensual de liquidaciones de retiro como una cuota más: por cada mes con plan (> 0) se agrega una cuota
// automática de ese solo mes (día 25). pagosDocs = docs de contabilidad_cuotas_pagos; el plan es { kind: "plan_liquidaciones", ym, plan }.
export function cuotasConLiquidaciones(cuotas, pagosDocs) {
  const sinteticas = (pagosDocs || [])
    .filter((d) => d && d.kind === "plan_liquidaciones" && d.ym && num(d.plan) > 0)
    .map((d) => ({ id: `plan_liquidaciones__${d.ym}`, nombre: "Liquidaciones de retiro", acreedor: "Plan del mes (pendientes en Nómina)", valorMensual: num(d.plan), diaPago: num(d.diaPago) >= 1 ? Math.min(31, Math.round(num(d.diaPago))) : 25, desde: d.ym, hasta: d.ym, auto: true }));
  // (2026-12-29, a pedido de Fredy) Prestaciones (prima, intereses…) programadas en Nómina: una cuota automática por mes con el plan = lo pendiente programado + lo ya pagado ese mes.
  // Los docs vienen de docsPlanPrestaciones() (prestaciones-pagos-calculo.js): { id: "plan_prestaciones__AAAA-MM", kind: "plan_prestaciones", ym, plan, diaPago }.
  const prestaciones = (pagosDocs || [])
    .filter((d) => d && d.kind === "plan_prestaciones" && d.ym && num(d.plan) > 0)
    .map((d) => ({ id: `plan_prestaciones__${d.ym}`, nombre: "Prestaciones (prima, intereses…)", acreedor: "Programadas en Nómina", valorMensual: num(d.plan), diaPago: num(d.diaPago) >= 1 ? Math.min(31, Math.round(num(d.diaPago))) : 25, desde: d.ym, hasta: d.ym, auto: true }));
  return [...(cuotas || []), ...sinteticas, ...prestaciones];
}
// (2026-11-21, a pedido de Fredy) Saldo que pasa al mes siguiente: si de una cuota de 700 solo se abonan 500, quedan 200 que se suman a la cuota del mes que sigue.
// `arrastre` (opcional) = { [idCuota]: saldo } de arrastreCuotas(). Con él, cada cuota trae base (la cuota fija), arrastre (+ debe / − a favor) y valorMensual = base + arrastre
// (mínimo 0); una cuota que ya terminó pero quedó debiendo sigue apareciendo (vencida: true) hasta que se pague. Sin `arrastre` el resultado es el de siempre.
export function cuotasDelMes(cuotas, ym, arrastre) {
  const vigentes = (cuotas || []).filter((c) => cuotaVigente(c, ym));
  if (!arrastre) return { total: vigentes.reduce((s, c) => s + num(c.valorMensual), 0), lista: vigentes };
  const lista = vigentes.map((c) => {
    const a = num(arrastre[c.id]);
    return a ? { ...c, base: num(c.valorMensual), arrastre: a, valorMensual: Math.max(0, num(c.valorMensual) + a) } : c;
  });
  (cuotas || []).forEach((c) => {
    const a = num(arrastre[c && c.id]);
    if (a > 0 && !cuotaVigente(c, ym)) lista.push({ ...c, base: 0, arrastre: a, valorMensual: a, vencida: true });
  });
  return { total: lista.reduce((s, c) => s + num(c.valorMensual), 0), lista, arrastre: lista.reduce((s, c) => s + (num(c.arrastre) ? num(c.valorMensual) - num(c.base) : 0), 0) };
}
// Desde qué mes se lleva la cuenta del saldo (antes de eso no hay registro de pagos confiable: todo lo no marcado figuraría como deuda).
export const ARRASTRE_DESDE = "2026-11";
const hoyYmBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 7);
const esCuotaDeLiquidaciones = (c) => !!c.auto || !!c.vinculoLiquidaciones || /liquidaci/i.test(String(c.nombre || ""));
// Saldo que llega al mes `ym` desde los meses anteriores ya cerrados: por cada mes, cuota + saldo anterior − lo abonado (pagosMapa["{idCuota}__{AAAA-MM}"].pagado).
// Positivo = se debe; negativo = saldo a favor (se pagó de más). Solo cuenta desde ARRASTRE_DESDE y solo hasta el mes en curso (el futuro no tiene pagos). Las cuotas de
// liquidaciones no entran: su valor ya es el total pendiente. Devuelve { [idCuota]: saldo } solo con las cuotas que tienen saldo.
export function arrastreCuotas(cuotas, pagosMapa, ym, hoyYm = hoyYmBogota()) {
  const out = {};
  if (!ym || ym > hoyYm) return out;
  (cuotas || []).forEach((c) => {
    if (!c || !c.id || esCuotaDeLiquidaciones(c)) return;
    let saldo = 0;
    for (let m = ARRASTRE_DESDE; m < ym; m = sumarMes(m, 1)) {
      const val = cuotaVigente(c, m) ? num(c.valorMensual) : 0;
      const pag = pagosMapa && pagosMapa[`${c.id}__${m}`] ? num(pagosMapa[`${c.id}__${m}`].pagado) : 0;
      saldo = Math.round(val + saldo - pag);
    }
    if (Math.abs(saldo) >= 1) out[c.id] = saldo;
  });
  return out;
}
// Cómo baja lo que se paga por cuotas a medida que terminan: [{ ym, total }] desde ym, solo cuando cambia.
export function escalonCuotas(cuotas, ym, max = 60) {
  const puntos = new Set([ym]);
  (cuotas || []).forEach((c) => { if (c.hasta && c.hasta >= ym) puntos.add(sumarMes(c.hasta, 1)); });
  const pasos = [];
  [...puntos].sort().forEach((p) => {
    const { total, lista } = cuotasDelMes(cuotas, p);
    if (pasos.length && pasos[pasos.length - 1].total === total) return;
    // Cuotas que terminaron justo antes de este escalón (por eso baja el pago) y si alguna vigente nunca termina.
    const desdeYm = pasos.length ? pasos[pasos.length - 1].ym : p;
    const terminan = pasos.length ? (cuotas || []).filter((c) => c.hasta && c.hasta >= desdeYm && c.hasta < p) : [];
    pasos.push({ ym: p, total, lista, terminan, sinFin: lista.some((c) => !c.hasta) });
  });
  return pasos.slice(0, max);
}

// ─── Un mes ──────────────────────────────────────────────────────────────────
// liquidaciones: { "Fiscal": [...], "Fiscal Destajo": [...], "Destajo": [...], "Prestación de Servicios": [...] } (ya filtradas o no; aquí se filtra por mes)
// gastosDocs: [{ id: "AAAA-MM", lineas: [...] }] (costos_gastos_mes)
export function gastosDelMes(gastosDocs, ym) {
  const docs = gastosDocs || [];
  const propio = docs.find((g) => g.id === ym);
  if (propio) return { total: totalGastos(propio.lineas || []).total, origen: "guardado", deMes: ym, lineas: (propio.lineas || []).filter((l) => l.incluir) };
  const anterior = docs.filter((g) => g.id < ym).sort((a, b) => (a.id < b.id ? 1 : -1))[0];
  if (anterior) return { total: totalGastos(anterior.lineas || []).total, origen: "anterior", deMes: anterior.id, lineas: (anterior.lineas || []).filter((l) => l.incluir) };
  return { total: 0, origen: "ninguno", deMes: "", lineas: [] };
}

// ─── Gastos de Planta (área MAQUILA: repuestos, hilazas…) ───────────────────────────────────────────────────────────────────────────────
// (2026-11-09, a pedido de Fredy) Son aparte del Excel de gastos y se registran en Planta (centro_costo_gastos). Entran en todo Financiera como
// una PROVISIÓN: el gasto de un mes es lo que ya se registró; si el mes está en curso (o aún sin registrar) se provisiona el promedio ponderado de
// los hasta 6 meses anteriores que tengan gastos (más peso a los recientes; un mes sin gastos no cuenta como $0, es dato que falta).
// gastosPlanta = [{ fecha: "AAAA-MM-DD", monto, proveedor, numeroFactura, concepto }] ya filtrados al área MAQUILA.
export const MESES_PROMEDIO_PLANTA = 6;
const ymHoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 7);
export function gastosPlantaPorMes(gastosPlanta) {
  const m = {};
  (gastosPlanta || []).forEach((g) => { const ym = String(g.fecha || "").slice(0, 7); if (/^\d{4}-\d{2}$/.test(ym)) m[ym] = (m[ym] || 0) + num(g.monto); });
  return m;
}
export function gastosPlantaDelMes(gastosPlanta, ym) {
  const porMes = gastosPlantaPorMes(gastosPlanta);
  const real = porMes[ym] || 0;
  const meses = [];
  for (let i = MESES_PROMEDIO_PLANTA; i >= 1; i--) { const m = sumarMes(ym, -i); if (porMes[m] > 0) meses.push({ ym: m, total: porMes[m] }); }
  const sw = meses.reduce((t, x, i) => t + (i + 1), 0);
  const promedio = sw ? meses.reduce((t, x, i) => t + x.total * (i + 1), 0) / sw : 0;
  const enCurso = ym >= ymHoyBogota();
  const total = enCurso ? Math.max(real, promedio) : (real > 0 ? real : promedio);
  const origen = total <= 0 ? "ninguno" : real >= promedio && real > 0 ? "guardado" : (real > 0 && !enCurso ? "guardado" : "promedio");
  const lineas = (gastosPlanta || []).filter((g) => String(g.fecha || "").slice(0, 7) === ym).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  return { total, real, promedio, origen, meses, lineas };
}

export function rubrosDelMes({ ym, liquidaciones, gastosDocs, gastosPlanta, cuotas }) {
  const porTipo = {};
  TIPOS_NOMINA.forEach((tipo) => {
    const lista = ((liquidaciones || {})[tipo] || []).filter((l) => String(l.periodoId || "").startsWith(`${ym}-`));
    const quincenas = [...new Set(lista.map((l) => String(l.periodoId).slice(-2)))].sort();
    porTipo[tipo] = {
      tipo, personas: new Set(lista.map((l) => l.trabajadorId || l.nombre || l.id)).size, quincenas,
      neto: lista.reduce((s, l) => s + num(l.netoAPagar), 0),
      seguridad: lista.reduce((s, l) => s + seguridadSocialDe(l), 0),
      prestaciones: lista.reduce((s, l) => s + prestacionesDe(l), 0),
      cesantias: lista.reduce((s, l) => s + num(l.cesantiasPeriodo), 0),
      intereses: lista.reduce((s, l) => s + num(l.interesesPeriodo), 0),
      prima: lista.reduce((s, l) => s + num(l.primaPeriodo), 0),
      vacaciones: lista.reduce((s, l) => s + num(l.vacacionesPeriodo), 0),
      personasLista: personasProvisionDe(lista),
    };
  });
  const tipos = Object.values(porTipo);
  // «Por días» es esporádico: puede tener una sola quincena (o ninguna) en un mes, así que no cuenta para saber si el mes está completo.
  const conDatos = tipos.filter((t) => t.quincenas.length > 0 && t.tipo !== TIPO_POR_DIAS);
  const faltan = conDatos.filter((t) => t.quincenas.length < 2).map((t) => ({ tipo: t.tipo, falta: ["Q1", "Q2"].filter((q) => !t.quincenas.includes(q)) }));
  const g = gastosDelMes(gastosDocs, ym);
  const gp = gastosPlantaDelMes(gastosPlanta, ym);
  const c = cuotasDelMes(cuotas, ym);
  const nomina = tipos.reduce((s, t) => s + t.neto, 0);
  const seguridad = tipos.reduce((s, t) => s + t.seguridad, 0);
  const provisiones = tipos.reduce((s, t) => s + t.prestaciones, 0);
  return {
    ym, porTipo, nomina, seguridad, provisiones, gastos: g.total + gp.total, gastosExcel: g.total, gastosPlanta: gp.total, cuotas: c.total,
    total: nomina + seguridad + provisiones + g.total + gp.total + c.total,
    gastosInfo: g, gastosPlantaInfo: gp, cuotasLista: c.lista,
    hayDatos: conDatos.length > 0,
    completo: conDatos.length > 0 && faltan.length === 0,
    faltan,
    quincenasConfirmadas: conDatos.length ? Math.min(...conDatos.map((t) => t.quincenas.length)) : 0,
  };
}

// ─── Promedio ponderado de los 6 meses anteriores ────────────────────────────
// meses: rubrosDelMes de ym-6 … ym-1 (del más viejo al más reciente). Solo cuentan los meses completos (todas sus quincenas confirmadas).
export function ponderadoDe(meses) {
  const pesados = meses.map((m, i) => ({ m, w: i + 1 })).filter((x) => x.m.completo);
  // Los gastos solo se promedian en los meses que ya tienen gastos cargados (un mes sin ninguno no es «cero gastos», es dato que falta).
  const conGastos = pesados.filter((x) => x.m.gastosInfo.origen !== "ninguno" || x.m.gastosPlantaInfo.origen !== "ninguno");
  const prom = (lista, k) => { const sw = lista.reduce((s, x) => s + x.w, 0); return sw ? lista.reduce((s, x) => s + x.m[k] * x.w, 0) / sw : 0; };
  const out = { nomina: prom(pesados, "nomina"), seguridad: prom(pesados, "seguridad"), provisiones: prom(pesados, "provisiones"), gastos: prom(conGastos, "gastos"), cuotas: prom(pesados, "cuotas") };
  out.total = out.nomina + out.seguridad + out.provisiones + out.gastos + out.cuotas;
  out.operacion = out.nomina + out.seguridad + out.provisiones + out.gastos;
  out.mesesUsados = pesados.length;
  out.mesesGastos = conGastos.length;
  out.mesesPosibles = meses.length;
  out.meses = pesados.map((x) => x.m.ym);
  return out;
}

// Promedio ponderado (más peso a lo reciente) de los gastos de los meses anteriores, por separado: Excel y Planta (solo meses con gasto real registrado).
// previos: rubrosDelMes del más viejo al más reciente. Es lo que usa la Proyección de Deuda para no depender de un solo mes.
export function promedioGastos(previos) {
  const pesados = (previos || []).map((m, i) => ({ m, w: i + 1 }));
  const prom = (lista, f) => { const sw = lista.reduce((t, x) => t + x.w, 0); return sw ? lista.reduce((t, x) => t + f(x.m) * x.w, 0) / sw : 0; };
  const conExcel = pesados.filter((x) => x.m.gastosInfo.origen !== "ninguno");
  const conPlanta = pesados.filter((x) => x.m.gastosPlantaInfo.real > 0);
  const excel = prom(conExcel, (m) => m.gastosExcel);
  const planta = prom(conPlanta, (m) => m.gastosPlantaInfo.real);
  return { excel, planta, total: excel + planta, mesesExcel: conExcel.map((x) => x.m.ym), mesesPlanta: conPlanta.map((x) => x.m.ym) };
}

// Todo junto para la pantalla.
// pagosMapa (opcional) = pagos de cuotas por «{idCuota}__{mes}»: con él, las cuotas del mes `ym` traen el saldo que viene de meses anteriores (solo el mes en curso o anteriores).
export function cuantoPagarMes({ ym, liquidaciones, gastosDocs, gastosPlanta, cuotas, pagosMapa, hoyYm }) {
  const lista = mesesHasta(ym).map((m) => rubrosDelMes({ ym: m, liquidaciones, gastosDocs, gastosPlanta, cuotas }));
  let actual = lista[lista.length - 1];
  const saldos = pagosMapa ? arrastreCuotas(cuotas, pagosMapa, ym, hoyYm) : {};
  if (Object.keys(saldos).length) {
    const c = cuotasDelMes(cuotas, ym, saldos);
    actual = { ...actual, cuotas: c.total, cuotasLista: c.lista, total: actual.total - actual.cuotas + c.total, arrastreCuotas: c.arrastre, saldosCuotas: saldos };
    lista[lista.length - 1] = actual;
  }
  const anterior = lista[lista.length - 2];
  const previos = lista.slice(0, -1);
  const pond = ponderadoDe(previos);
  const cuotasHoy = actual.cuotas;
  // (2026-11-05, a pedido de Fredy) La base de «Necesito al mes» pasa del ponderado al MES ANTERIOR: operación del mes anterior + cuotas vigentes hoy.
  const operacionAnterior = anterior.nomina + anterior.seguridad + anterior.provisiones + anterior.gastos;
  return {
    ym, lista, actual, anterior, ponderado: pond, gastosPromedio: promedioGastos(previos), necesito: pond.operacion + cuotasHoy, cuotasHoy, escalon: escalonCuotas(cuotas, ym),
    operacionAnterior, necesitoAnterior: operacionAnterior + cuotasHoy, estimado: estimadoDelMes(actual, anterior),
  };
}

// ─── Estimado del mes: por tipo de nómina, lo confirmado si ya está completo; si no, se completa con el mes anterior ─────────────────────
// 2 quincenas confirmadas = confirmado · 1 = lo confirmado + una quincena promedio del mes anterior · 0 = el mes anterior completo.
// Gastos del Excel y cuotas ya traen su propio respaldo (gastos: el último mes cargado; cuotas: las vigentes del mes).
const CAMPOS_ESTIMADO = [["nomina", "neto"], ["seguridad", "seguridad"], ["provisiones", "prestaciones"]];
export function estimadoDelMes(actual, anterior) {
  const out = { nomina: 0, seguridad: 0, provisiones: 0 };
  const fuentes = [];
  TIPOS_NOMINA.forEach((tipo) => {
    const a = actual.porTipo[tipo];
    const b = anterior.porTipo[tipo];
    // «Por días» no se proyecta (es esporádico): solo cuenta lo ya confirmado.
    if (tipo === TIPO_POR_DIAS) { CAMPOS_ESTIMADO.forEach(([dest, campo]) => { out[dest] += a[campo]; }); return; }
    const k = a.quincenas.length;
    const kb = b.quincenas.length;
    if (k === 0 && kb === 0) return;
    let fuente = "confirmado";
    if (k < 2) fuente = k === 1 ? "parcial" : "mes anterior";
    CAMPOS_ESTIMADO.forEach(([dest, campo]) => {
      const porQuincenaAnterior = kb > 0 ? b[campo] / kb : 0;
      out[dest] += k >= 2 ? a[campo] : a[campo] + porQuincenaAnterior * (2 - k);
    });
    fuentes.push({ tipo, fuente, quincenas: k });
  });
  out.gastos = actual.gastos;
  out.gastosExcel = actual.gastosExcel;
  out.gastosPlanta = actual.gastosPlanta;
  out.gastosPlantaOrigen = actual.gastosPlantaInfo.origen;
  out.cuotas = actual.cuotas;
  out.operacion = out.nomina + out.seguridad + out.provisiones + out.gastos;
  out.total = out.operacion + out.cuotas;
  out.fuentes = fuentes;
  out.gastosOrigen = actual.gastosInfo.origen;
  out.sinNominaConfirmada = fuentes.length > 0 && fuentes.every((f) => f.fuente !== "confirmado");
  return out;
}

// ─── ¿Voy a cumplir con el Presupuesto de Clientes? ─────────────────────────────────────────────────────────────────────────────────────
// presupuestos = contabilidad_presupuestos_cliente {mes, cliente, categoria, monto}; movimientos = contabilidad_movimientos (los ingresos tienen
// tipo "ingreso", fecha, cliente|proveedor, categoria, valor). «Anticipo Tela» no cuenta (igual que en Presupuesto Clientes).
// diasTotal / diasTranscurridos = días de trabajo del mes (con festivos) para el ritmo; hoyISO = hoy en Bogotá.
export const CATEGORIA_NO_CUENTA = "Anticipo Tela";
export function cumplimientoPresupuesto({ ym, presupuestos, movimientos, confirmado, estimado, hoyISO, diasTotal, diasTranscurridos }) {
  const lineas = (presupuestos || []).filter((p) => p.mes === ym && p.categoria !== CATEGORIA_NO_CUENTA);
  const abonadoDe = (cliente, categoria) => (movimientos || [])
    .filter((m) => m.tipo === "ingreso" && String(m.fecha || "").slice(0, 7) === ym && (m.cliente || m.proveedor) === cliente && m.categoria === categoria)
    .reduce((t, m) => t + num(m.valor), 0);
  const porCat = {};
  lineas.forEach((p) => {
    const c = (porCat[p.categoria] = porCat[p.categoria] || { categoria: p.categoria, presupuestado: 0, abonado: 0 });
    c.presupuestado += num(p.monto);
    c.abonado += abonadoDe(p.cliente, p.categoria);
  });
  const presupuestado = Object.values(porCat).reduce((t, c) => t + c.presupuestado, 0);
  const abonado = Object.values(porCat).reduce((t, c) => t + c.abonado, 0);
  const mesHoy = String(hoyISO || "").slice(0, 7);
  const estado = ym === mesHoy ? "en curso" : ym < mesHoy ? "pasado" : "futuro";
  const transcurridos = estado === "pasado" ? diasTotal : estado === "en curso" ? diasTranscurridos : 0;
  const restantes = Math.max(0, diasTotal - transcurridos);
  const proyeccion = transcurridos > 0 && diasTotal > 0 ? (estado === "pasado" ? abonado : (abonado / transcurridos) * diasTotal) : null;
  const confiable = estado === "pasado" || transcurridos >= 5;
  const total = estimado.total;
  const ratioPres = total > 0 && lineas.length ? presupuestado / total : null;
  const ratioRitmo = proyeccion !== null && confiable && total > 0 ? proyeccion / total : null;
  const disponibles = [ratioPres, ratioRitmo].filter((x) => x !== null);
  const peor = disponibles.length ? Math.min(...disponibles) : null;
  const nivel = !lineas.length ? "sin_presupuesto" : peor === null ? "sin_dato" : peor >= 1 ? "verde" : peor >= 0.85 ? "ambar" : "rojo";
  return {
    lineas: lineas.length, presupuestado, abonado, faltaAbonar: Math.max(0, presupuestado - abonado), avance: presupuestado > 0 ? abonado / presupuestado : null,
    porCategoria: Object.values(porCat),
    estado, transcurridos, restantes, diasTotal, proyeccion, confiable,
    coberturaConfirmado: presupuestado - confirmado.total, coberturaEstimado: presupuestado - total,
    abonadoVsConfirmado: confirmado.total > 0 ? abonado / confirmado.total : null,
    ratioPres, ratioRitmo, nivel,
    faltaParaEstimado: Math.max(0, total - abonado),
    abonoPorDia: restantes > 0 ? Math.max(0, total - abonado) / restantes : null,
  };
}

// ─── ¿Qué pagar primero? (2026-11-05, a pedido de Fredy) ─────────────────────────────────────────────────────────────────────────────────
// Reparte un cupo de caja entre las cuentas por pagar YA ORDENADAS por urgencia: cada una recibe lo que pueda hasta agotar el cupo.
// items = [{ nombre, total, ... }] → [{ ...item, paga, falta }]
export function repartirCupo(items, cupo) {
  let resto = Math.max(0, num(cupo));
  return (items || []).map((it) => {
    const deuda = Math.max(0, num(it.total));
    const paga = Math.min(deuda, resto);
    resto -= paga;
    return { ...it, paga, falta: deuda - paga };
  });
}
// Qué sale en el mes y cuándo: las cuotas con su día de pago, la nómina por quincena (fechas aproximadas: 15 y fin de mes) y lo que no tiene fecha.
export function calendarioObligaciones(estimado, cuotasLista, ym, pagosMapa) {
  const [a, m] = String(ym).split("-").map(Number);
  const ult = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const conFecha = [
    { dia: 15, concepto: "Nómina · quincena 1", valor: estimado.nomina / 2, aprox: true },
    { dia: ult, concepto: "Nómina · quincena 2", valor: estimado.nomina / 2, aprox: true },
  ];
  const sinDia = [];
  (cuotasLista || []).forEach((c) => {
    const pagado = num(pagosMapa && pagosMapa[`${c.id}__${ym}`] && pagosMapa[`${c.id}__${ym}`].pagado);
    const fila = { dia: c.diaPago ? Math.min(Math.max(1, Number(c.diaPago) || 1), ult) : null, concepto: `Cuota · ${c.nombre}${num(c.arrastre) > 0 ? (c.vencida ? " (saldo de una cuota terminada)" : " (incluye saldo atrasado)") : ""}`, valor: num(c.valorMensual), pagado };
    if (fila.dia) conFecha.push(fila); else sinDia.push(fila);
  });
  [["Seguridad social", estimado.seguridad], ["Provisiones", estimado.provisiones], ["Gastos del Excel", estimado.gastosExcel === undefined ? estimado.gastos : estimado.gastosExcel], ["Gastos de Planta (repuestos, hilazas)", num(estimado.gastosPlanta)]].forEach(([concepto, valor]) => { if (valor > 0) sinDia.push({ dia: null, concepto, valor }); });
  conFecha.sort((x, y) => x.dia - y.dia);
  return { conFecha, sinDia };
}

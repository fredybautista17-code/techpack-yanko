// (2026-11-30, a pedido de Fredy, Fase 1 de Zona Calor) Sublimación como centro de costo, SIN marca diaria: lo producido son los metros que
// regresan sublimados a la planta 1018 (Busint) por el precio de referencia, y se compara con el sueldo de las personas asignadas a Sublimación en
// Nómina (campo `procesoZonaCalor`). Funciones PURAS: la pantalla les pasa lo que leyó de Firestore y de la función de Busint.
// Reglas que ya usa Centro de Costo (se respetan igual): el valor producido cuenta TODOS los días; el sueldo solo cuenta en días de trabajo
// (sin domingos ni festivos; el sábado puente sí) y el sueldo del día = (sueldo + auxilio de transporte de la ficha) ÷ días de trabajo del mes.
import { esDiaDeTrabajoISO, diasDeTrabajoDelMes } from "./dias-habiles";
import { PROCESO_SUBLIMACION, procesoDeTrabajador } from "./zona-calor-procesos";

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
export function diaADia({ anio, mes, hastaISO, metrosPorDia, sueldoDia, precioMetro = PRECIO_REFERENCIA_METRO }) {
  const ult = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const filas = [];
  let acum = 0;
  let metros = 0;
  let producido = 0;
  let sueldo = 0;
  for (let d = 1; d <= ult; d++) {
    const iso = `${anio}-${pad(mes)}-${pad(d)}`;
    if (hastaISO && iso > hastaISO) break;
    const m = NUM(metrosPorDia?.[iso]);
    const trabaja = esDiaDeTrabajoISO(iso);
    if (!trabaja && !m) continue;
    const prod = m * precioMetro;
    const costo = trabaja ? NUM(sueldoDia) : 0;
    const saldoDia = prod - costo;
    acum += saldoDia;
    metros += m;
    producido += prod;
    sueldo += costo;
    filas.push({ iso, metros: redondear2(m), producido: prod, sueldo: costo, saldoDia, saldoAcum: acum, diaDeTrabajo: trabaja });
  }
  const dias = filas.filter((f) => f.diaDeTrabajo).length;
  return {
    filas,
    totales: { metros: redondear2(metros), producido, sueldo, saldo: producido - sueldo, diasDeTrabajo: dias, nominaPorMetro: metros > 0 ? sueldo / metros : 0, metrosPorDia: dias > 0 ? metros / dias : 0 },
    cubre: producido >= sueldo,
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

// ─── CORTE: LOS RETIRADOS EN NÓMINA DEJAN DE CONTAR ─────────────────────────────────────────────────────────
// (2026-12-02, a pedido de Fredy) La lista de personal de Corte (corte_config → Nómina) es una copia con nombres cortos y su propia «Salida».
// Si alguien se retiraba en Nómina → Personal pero en Corte nadie le ponía la salida, su sueldo seguía cargado al equipo y aparecía como activo.
// Aquí se cruza cada persona de Corte con su ficha de Nómina (mismo cruce por nombre que las vacaciones) y, si la ficha tiene fecha de retiro,
// esa fecha pasa a ser su «Salida». Si en Corte ya tenía una salida se queda la más temprana. Si la ficha no se encuentra, o hay varias posibles,
// no se adivina y todo queda igual. Solo lectura: no escribe nada en corte_config ni en Nómina.
import { fichaDeCorte } from "./corte-vacaciones";

const iso10 = (v) => String(v || "").slice(0, 10);

// trabajadores: lista de corte_config (nombre, sueldo, fechaSalida?) · fichas: [{ id, nombre, fechaRetiro }] de nomina_trabajadores.
// Devuelve la misma lista; a quien Nómina marca retirado le agrega fechaSalida y `salidaDeNomina: true` (más `salidaManual` si Corte tenía otra).
export function conSalidaDeNomina(trabajadores, fichas) {
  const lista = trabajadores || [];
  if (!lista.length || !(fichas || []).length) return lista;
  let cambio = false;
  const out = lista.map((t) => {
    const f = fichaDeCorte(t.nombre, fichas);
    const retiro = iso10(f && f.fechaRetiro);
    if (!retiro) return t;
    const propia = iso10(t.fechaSalida);
    if (propia && propia <= retiro) return t; // la salida marcada en Corte ya es igual o más temprana
    cambio = true;
    return { ...t, fechaSalida: retiro, salidaDeNomina: true, ...(propia ? { salidaManual: propia } : {}) };
  });
  return cambio ? out : lista;
}

// Los que Nómina retiró y Corte aún no tenía marcados: [{ nombre, fechaSalida }] ordenados por fecha.
export function retiradosPorNomina(trabajadoresConSalida) {
  return (trabajadoresConSalida || []).filter((t) => t && t.salidaDeNomina).map((t) => ({ nombre: t.nombre, fechaSalida: iso10(t.fechaSalida) })).sort((a, b) => a.fechaSalida.localeCompare(b.fechaSalida));
}

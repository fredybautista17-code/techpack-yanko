// ─── ZONA CALOR · NÓMINA DE LA PERSONA DE SUBLIMACIÓN (modelo, sin pantalla) ──────────────────────────────────────────
// (2026-12-02, a pedido de Fredy) Antes la tarjeta mezclaba «Total producido», «Pieza a pieza por registrar» y metros en varias cajas y era confusa. Este modelo
// separa de cada concepto lo que YA está en Nómina de lo que FALTA registrar, para que se vea de un vistazo qué suma hoy la nómina y qué sumará cuando se registre.
//   · Rollo a rollo: registrado = lo que la encargada/automático ya cargó como «SUBLIMACION ROLLO»; falta = entradas de Busint sin registrar × mano de obra por metro.
//     Si aún no hay ningún registro de sublimación, todo lo de Busint (metros × estándar) es «falta registrar».
//   · Pieza a pieza: registrado = CALANDRAR en Nómina; falta = piezas de Busint sin registrar × (metros de papel de la ficha × mano de obra por metro de pieza).
//   · Otros procesos: lo registrado en Nómina (bajada de vinilo, espiga, descartonado…); nunca «falta».
// Lo «por registrar» solo se acredita a la persona cuando hay UNA sola con Sublimación en su ficha (con varias no se sabe de quién es cada pieza o rollo).
const NUM = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const esCalandrar = (nombre) => /calandr/i.test(String(nombre || ""));

export function estadoDeFila(enNomina, falta) {
  if (falta > 0 && enNomina > 0) return "parcial";
  if (falta > 0) return "falta";
  return "ok";
}

// p: una fila de produccionDePersonas · piezas: salida de piezasDelMes (+ leidas) · entradasRollo: saldosEntradasRollo (+ leidas) · reglas: reglas del mes
// unica: hay una sola persona con Sublimación en su ficha (y esta no es una «asignada por la encargada»).
export function nominaDePersona({ p, piezas, entradasRollo, reglas, unica }) {
  const R = reglas || {};
  const sub = p?.sublimacion || { metros: 0, valor: 0 };
  const registrosSub = p?.fuenteSublimacion === "registros";
  const filas = [];

  // Rollo a rollo
  const rolloReg = registrosSub ? { metros: NUM(sub.metros), valor: NUM(sub.valor) } : { metros: 0, valor: 0 };
  let rolloFalta = { metros: 0, valor: 0 };
  if (!registrosSub) rolloFalta = { metros: NUM(sub.metros), valor: NUM(sub.valor) }; // estimado con los metros que regresaron en Busint
  else if (unica && entradasRollo?.leidas) {
    const m = Math.max(0, NUM(entradasRollo.totales?.pendiente));
    rolloFalta = { metros: r2(m), valor: Math.round(m * NUM(R.manoObraMetro)) };
  }
  if (rolloReg.metros > 0 || rolloFalta.metros > 0) {
    filas.push({
      id: "rollo", grupo: "Sublimación", concepto: "Rollo a rollo", nota: "Metros de tela que regresaron en Busint",
      cantidad: r1(rolloReg.metros + rolloFalta.metros), unidad: "m", tarifa: NUM(R.manoObraMetro), tarifaTxt: "por metro",
      enNomina: Math.round(rolloReg.valor), falta: Math.round(rolloFalta.valor), metrosFalta: r2(rolloFalta.metros),
    });
  }

  // Pieza a pieza
  const calandrar = (p?.otros || []).filter((o) => esCalandrar(o.proceso));
  const pzReg = { piezas: calandrar.reduce((s, o) => s + NUM(o.cantidad), 0), valor: calandrar.reduce((s, o) => s + NUM(o.valor), 0) };
  const pr = unica && piezas?.leidas ? piezas.porRegistrar : null;
  const pzFalta = pr ? { piezas: NUM(pr.piezas), valor: NUM(pr.valor), metros: NUM(pr.metros), lotes: pr.lotes || [], sinFicha: pr.sinFicha || [] } : { piezas: 0, valor: 0, metros: 0, lotes: [], sinFicha: [] };
  if (pzReg.piezas > 0 || pzFalta.piezas > 0 || pzFalta.sinFicha.length) {
    filas.push({
      id: "pieza", grupo: "Sublimación", concepto: "Pieza a pieza", nota: pzFalta.metros > 0 ? `${r1(pzFalta.metros)} m de papel por registrar en ${pzFalta.lotes.length} lote${pzFalta.lotes.length === 1 ? "" : "s"}` : "Piezas calandradas (CALANDRAR)",
      cantidad: r1(pzReg.piezas + pzFalta.piezas), unidad: "pzs", tarifa: NUM(R.manoObraMetroPieza), tarifaTxt: "por metro de papel",
      enNomina: Math.round(pzReg.valor), falta: Math.round(pzFalta.valor), metrosFalta: r2(pzFalta.metros),
    });
  }

  // Otros procesos (todo lo que no es sublimación ni calandrar)
  (p?.otros || []).filter((o) => !esCalandrar(o.proceso)).forEach((o) => {
    filas.push({ id: `otro_${o.proceso}`, grupo: "Otros procesos", concepto: o.proceso, nota: `${o.registros} registro${o.registros === 1 ? "" : "s"} en Nómina`, cantidad: r1(o.cantidad), unidad: "u", tarifa: null, tarifaTxt: "", enNomina: Math.round(NUM(o.valor)), falta: 0, metrosFalta: 0 });
  });

  filas.forEach((f) => { f.estado = estadoDeFila(f.enNomina, f.falta); });
  const enNomina = filas.reduce((s, f) => s + f.enNomina, 0);
  const falta = filas.reduce((s, f) => s + f.falta, 0);
  const total = enNomina + falta;
  const sueldo = NUM(p?.sueldoPeriodo);
  return {
    filas, enNomina, falta, total, sueldo, diferencia: total - sueldo,
    cubreSueldo: sueldo > 0 && total >= sueldo, cubreConLoRegistrado: sueldo > 0 && enNomina >= sueldo,
    metros: { rollo: r1(rolloReg.metros + rolloFalta.metros), rolloFalta: r1(rolloFalta.metros), papelPiezaFalta: r1(pzFalta.metros), piezasFalta: r1(pzFalta.piezas), piezasRegistradas: r1(pzReg.piezas) },
    lotesPorRegistrar: pzFalta.lotes, sinFicha: pzFalta.sinFicha,
    // la barra se dibuja a escala del mayor entre lo ganado y el sueldo
    escala: Math.max(total, sueldo, 1),
  };
}

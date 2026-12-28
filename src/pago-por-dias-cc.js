// (2026-12-26, a pedido de Fredy) Centro de Costo → Por área: tarjeta «Pago por días». Reúne a TODAS las personas que se pagan en Nómina Por Días (con o sin área, de cualquier tipo de nómina):
// lo CERRADO de la quincena (liquidación confirmada) y, si todavía no se cierra, lo que está CARGADO (días y valor del día corregidos a mano y guardados con la persona agregada; si no hay, días del huellero × valor del día), marcado «sin confirmar».
// Es solo un costo a la vista: no se compara con lo garantizado ni con las bases. Funciones puras (sin Firebase).
const num = (v) => Number(v) || 0;
const dia = (f) => String(f || "").slice(0, 10);
const pad = (n) => String(n).padStart(2, "0");
const norm = (s) => String(s || "").trim().toUpperCase().replace(/\s+/g, " ");

export const sinAreaCC = (t) => {
  const a = String((t && t.area) || "").trim().toLowerCase();
  return !a || a === "sin asignar";
};

// Quincenas (Q1 = 1-15, Q2 = 16-fin de mes) que tocan el rango [inicio, fin] (ISO).
export function quincenasDelRango(inicio, fin) {
  const ini = dia(inicio); const fn = dia(fin);
  if (!ini || !fn || fn < ini) return [];
  let [y, m] = ini.split("-").map(Number);
  const [yf, mf] = fn.split("-").map(Number);
  const out = [];
  while (y < yf || (y === yf && m <= mf)) {
    const ult = new Date(y, m, 0).getDate();
    const qs = [
      { periodoId: `${y}-${pad(m)}-Q1`, inicio: `${y}-${pad(m)}-01`, fin: `${y}-${pad(m)}-15`, q: 1, mes: m, anio: y },
      { periodoId: `${y}-${pad(m)}-Q2`, inicio: `${y}-${pad(m)}-16`, fin: `${y}-${pad(m)}-${pad(ult)}`, q: 2, mes: m, anio: y },
    ];
    qs.forEach((q) => { if (q.fin >= ini && q.inicio <= fn) out.push(q); });
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

function coincide(reg, t, nombreNorm) {
  if (reg.trabajadorId) return reg.trabajadorId === t.id;
  if (t.idHuellero) return reg.idHuellero != null && String(reg.idHuellero).trim() !== "" && String(reg.idHuellero).trim() === String(t.idHuellero).trim();
  return reg.nombreNorm === nombreNorm;
}

const valorDiaDeFicha = (t) => {
  if (num(t.valorDia) > 0) return num(t.valorDia);
  return num(t.sueldo) > 0 ? Math.round((num(t.sueldo) + num(t.auxilioTransporte)) / 30) : 0;
};

// → { filas, ids:Set, idsSinArea:Set, total, confirmado, sinConfirmar, personas }
// filas: [{ id, trabajadorId, nombre, periodoId, q, mes, anio, dias, valorDia, total, confirmada }]
export function filasPagoPorDias({ trabajadores = [], liquidaciones = [], agregadas = [], diasHuellero = [], inicio, fin, hoy }) {
  const quincenas = quincenasDelRango(inicio, fin);
  const hoyISO = dia(hoy) || "9999-12-31";
  const filas = [];
  (trabajadores || []).forEach((t) => {
    const nombreNorm = norm(t.nombre);
    quincenas.forEach((q) => {
      const liq = (liquidaciones || []).find((l) => l.trabajadorId === t.id && l.periodoId === q.periodoId && l.destajoRetirado !== true);
      const base = { id: `${t.id}__${q.periodoId}`, trabajadorId: t.id, nombre: t.nombre || "", periodoId: q.periodoId, q: q.q, mes: q.mes, anio: q.anio, tipo: t.tipoNomina || "", retirado: t.activo === false, sinArea: sinAreaCC(t) };
      if (liq) {
        const devengado = liq.pagoDias != null
          ? num(liq.pagoDias) + num(liq.totalHoras) + num(liq.totalHorasExtra) + num(liq.bonificacionPuntual)
          : num(liq.netoAPagar);
        filas.push({ ...base, dias: num(liq.diasPagados), valorDia: num(liq.valorDia), total: Math.round(devengado), confirmada: true });
        return;
      }
      // Un Destajo (retirado que sigue viniendo) se paga por su producción, no por días: no se estima aquí.
      if (t.tipoNomina === "Destajo") return;
      const agregada = (agregadas || []).find((a) => a.trabajadorId === t.id && a.periodoId === q.periodoId && !a.quitada);
      const enLaQuincena = !!agregada || (t.tipoNomina === "Por días" && t.activo !== false);
      if (!enLaQuincena || q.inicio > hoyISO) return;
      // Días y valor del día corregidos a mano (guardados con la persona agregada): mandan sobre el huellero y la ficha.
      if (agregada && agregada.diasEditados != null) {
        const vdE = num(agregada.valorDiaEditado) > 0 ? num(agregada.valorDiaEditado) : valorDiaDeFicha(t);
        const dE = Math.max(0, num(agregada.diasEditados));
        filas.push({ ...base, dias: dE, valorDia: vdE, total: Math.round(dE * vdE), confirmada: false, editada: true });
        return;
      }
      const desdeRetiro = t.activo === false ? dia(t.fechaRetiro) : "";
      const fechas = new Set((diasHuellero || [])
        .filter((d) => d.fecha >= q.inicio && d.fecha <= q.fin && d.fecha > desdeRetiro && coincide(d, t, nombreNorm))
        .map((d) => d.fecha));
      const vd = valorDiaDeFicha(t);
      filas.push({ ...base, dias: fechas.size, valorDia: vd, total: Math.round(fechas.size * vd), confirmada: false });
    });
  });
  filas.sort((a, b) => a.nombre.localeCompare(b.nombre, "es") || (a.periodoId < b.periodoId ? -1 : 1));
  const confirmado = filas.filter((f) => f.confirmada).reduce((s, f) => s + f.total, 0);
  const sinConfirmar = filas.filter((f) => !f.confirmada).reduce((s, f) => s + f.total, 0);
  return { filas, ids: new Set(filas.map((f) => f.trabajadorId)), idsSinArea: new Set(filas.filter((f) => f.sinArea).map((f) => f.trabajadorId)), total: confirmado + sinConfirmar, confirmado, sinConfirmar, personas: new Set(filas.map((f) => f.trabajadorId)).size };
}

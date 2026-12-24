// (2026-12-24, a pedido de Fredy) Retirados que tienen vacaciones registradas (ausencias con motivo «Vacaciones» en Motivos de Ausencia). Función PURA, sin red (con pruebas).
// Un retirado es el trabajador con `activo === false`. `periodosDe(trabajador)` devuelve sus períodos de vacaciones [{ desde, hasta, dias }] (en la pantalla es periodosVacaciones,
// que ya fusiona registros que se tocan y cuenta solo días hábiles según el turno). Cada período se marca:
//   · estado: "tomadas" (terminó antes de hoy) · "en_curso" (hoy está dentro) · "programadas" (empieza después de hoy)
//   · despuesRetiro: true si termina después de la fecha de retiro (casi siempre un error de registro o alguien que sigue viniendo).
const NUM = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const norm = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

export function estadoPeriodoVacaciones(p, hoyISO) {
  if (p.hasta < hoyISO) return "tomadas";
  if (p.desde > hoyISO) return "programadas";
  return "en_curso";
}

export function retiradosConVacaciones({ trabajadores, ausencias, hoy, periodosDe }) {
  const registros = new Map();
  (ausencias || []).forEach((a) => {
    if (!a || a.motivo !== "Vacaciones" || !a.trabajadorId) return;
    registros.set(a.trabajadorId, (registros.get(a.trabajadorId) || 0) + 1);
  });
  const filas = [];
  (trabajadores || []).forEach((t) => {
    if (!t || t.activo !== false || !registros.has(t.id)) return;
    const retiro = String(t.fechaRetiro || "");
    const periodos = (periodosDe(t) || []).map((p) => ({
      desde: p.desde, hasta: p.hasta, dias: NUM(p.dias),
      estado: estadoPeriodoVacaciones(p, hoy),
      despuesRetiro: !!retiro && p.hasta > retiro,
    }));
    if (!periodos.length) return;
    const ultimo = periodos.reduce((m, p) => (p.hasta > m ? p.hasta : m), "");
    filas.push({
      id: t.id, t, nombre: t.nombre || "", area: t.area || "Sin asignar", tipo: t.tipoNomina || "", fechaRetiro: retiro,
      registros: registros.get(t.id), periodos, totalDias: periodos.reduce((s, p) => s + p.dias, 0), ultimo,
      hayDespuesRetiro: periodos.some((p) => p.despuesRetiro),
      hayActiva: periodos.some((p) => p.estado !== "tomadas"),
    });
  });
  // Primero los que tienen vacaciones después del retiro, luego las vacaciones más recientes.
  return filas.sort((a, b) => (b.hayDespuesRetiro - a.hayDespuesRetiro) || b.ultimo.localeCompare(a.ultimo) || norm(a.nombre).localeCompare(norm(b.nombre)));
}

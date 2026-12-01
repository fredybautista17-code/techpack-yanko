// Dashboard de Motivos de Ausencia (Nómina → Novedades → Motivos de Ausencia → «📊 Dashboard»).
// Lógica pura (sin React ni Firebase): la pantalla le pasa las ausencias ya medidas con las mismas funciones que usa Estadísticas de
// Permisos (horas por turno, descansos, festivos) y el cobro de horas de permiso; aquí solo se agrupa y se calcula.
//
// Reglas de la vista (2026-12-01, a pedido de Fredy):
//  - Una ausencia cuenta en el período si se cruza con él; sus horas/días son SOLO los del cruce (una incapacidad que empieza el 28
//    y termina el 5 se reparte entre los dos meses).
//  - «Quién paga»: Vacaciones, Licencia Remunerada y Luto = empresa; Incapacidad y Licencia de Maternidad/Paternidad = EPS/ARL;
//    Licencia No Remunerada y Suspensión = se descuenta; el resto son permisos y se «reponen» solo si tienen cobro de horas
//    (permiso por horas desde el 16/11/2026).
//  - Motivos fiscales (cambian salario, auxilio o provisiones): los MOTIVOS_FISCALES. Son los que la auditoría contrasta con TNS.

export const TIPOS_NOMINA = ["Fiscal", "Fiscal Destajo", "Destajo"];
export const MOTIVOS_FISCALES = [
  "Vacaciones", "Incapacidad", "Licencia Remunerada", "Licencia No Remunerada",
  "Licencia Maternidad/Paternidad", "Luto", "Suspensión de Contrato",
];
export const QUIEN_PAGA = {
  empresa: "Empresa paga",
  eps: "EPS / ARL",
  descuenta: "Se descuenta",
  cobra: "Reponer horas",
  ninguno: "Sin efecto en el pago",
};
export const MESES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const DIAS_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export function esMotivoFiscal(motivo) {
  return MOTIVOS_FISCALES.includes(motivo);
}

// Quién paga el motivo. `cobraHoras` solo importa para los motivos que son «permiso».
export function quienPaga(motivo, cobraHoras) {
  switch (motivo) {
    case "Vacaciones":
    case "Licencia Remunerada":
    case "Luto":
      return "empresa";
    case "Incapacidad":
    case "Licencia Maternidad/Paternidad":
      return "eps";
    case "Licencia No Remunerada":
    case "Suspensión de Contrato":
      return "descuenta";
    default:
      return cobraHoras ? "cobra" : "ninguno";
  }
}

const pad = (n) => String(n).padStart(2, "0");
export function isoDe(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function fechaDeISO(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
function sumarDias(iso, n) {
  const d = fechaDeISO(iso);
  d.setDate(d.getDate() + n);
  return isoDe(d);
}

// Rango de fechas del período: mes AAAA-MM, trimestre que contiene el mes, o el año del mes.
export function rangoPeriodo(modo, mes) {
  const [y, m] = String(mes).split("-").map(Number);
  let a, b;
  if (modo === "anio") { a = [y, 1]; b = [y, 12]; }
  else if (modo === "trimestre") { const q = Math.floor((m - 1) / 3); a = [y, q * 3 + 1]; b = [y, q * 3 + 3]; }
  else { a = [y, m]; b = [y, m]; }
  const ultimo = new Date(b[0], b[1], 0).getDate();
  return { desde: `${a[0]}-${pad(a[1])}-01`, hasta: `${b[0]}-${pad(b[1])}-${pad(ultimo)}` };
}

// Cubetas de tiempo para la gráfica: semanas (lunes a domingo, recortadas al período) en un mes; meses en trimestre o año.
export function cubetasDelPeriodo(modo, desde, hasta) {
  const out = [];
  if (modo === "mes") {
    let ini = desde;
    while (ini <= hasta) {
      const d = fechaDeISO(ini);
      const lunesAdomingo = (7 - ((d.getDay() + 6) % 7)) - 1; // días hasta el domingo
      let fin = sumarDias(ini, lunesAdomingo);
      if (fin > hasta) fin = hasta;
      const a = fechaDeISO(ini), b = fechaDeISO(fin);
      const label = a.getMonth() === b.getMonth()
        ? `${a.getDate()}–${b.getDate()} ${MESES_CORTO[b.getMonth()]}`
        : `${a.getDate()} ${MESES_CORTO[a.getMonth()]}–${b.getDate()} ${MESES_CORTO[b.getMonth()]}`;
      out.push({ ini, fin, label });
      ini = sumarDias(fin, 1);
    }
    return out;
  }
  const a = fechaDeISO(desde), b = fechaDeISO(hasta);
  let y = a.getFullYear();
  let m = a.getMonth();
  while (y < b.getFullYear() || (y === b.getFullYear() && m <= b.getMonth())) {
    out.push({
      ini: `${y}-${pad(m + 1)}-01`,
      fin: `${y}-${pad(m + 1)}-${pad(new Date(y, m + 1, 0).getDate())}`,
      label: MESES_CORTO[m],
    });
    m++;
    if (m > 11) { m = 0; y++; }
  }
  return out;
}

const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Convierte las ausencias que se cruzan con [desde, hasta] en registros listos para agrupar.
//  trabajadores: lista de trabajadores (id, nombre, area, empleador, tipoNomina, sueldo...)
//  medir(a, ini, fin) -> { horas, diasHabiles, diasCalendario }  (solo lo que cae entre ini y fin)
//  cobro(a) -> null | { cobra, horas, horasRepuestas, horasACobrar, valor, cobrado }  (cobro de horas de permiso)
//  valorHoraDe(trabajador) -> pesos por hora (sueldo ÷ 210; Destajo sin sueldo: mínimo ÷ 210)
export function construirRegistros(ausencias, trabajadores, { desde, hasta, cubetas = [], medir, cobro, valorHoraDe }) {
  const porId = new Map((trabajadores || []).map((t) => [t.id, t]));
  const out = [];
  (ausencias || []).forEach((a) => {
    const ini = a.fechaInicio;
    const fin = a.fechaFin || a.fechaInicio;
    if (!ini || ini > hasta || fin < desde) return;
    const t = a.trabajadorId ? porId.get(a.trabajadorId) : null;
    const m = medir(a, desde, hasta) || { horas: 0, diasHabiles: 0, diasCalendario: 0 };
    const porCubeta = cubetas.map((c) => (c.fin < ini || c.ini > fin ? 0 : (medir(a, c.ini, c.fin) || {}).horas || 0));
    const parcial = !!(a.horaInicio && a.horaFin);
    const c = ini >= desde && ini <= hasta ? cobro(a) : null; // el cobro es por permiso completo: se mira en el mes donde empieza
    const cobra = !!(c && c.cobra);
    let estadoRep = "";
    let horasPorReponer = 0;
    let valorPorReponer = 0;
    if (cobra) {
      if (c.cobrado) estadoRep = "cobrada";
      else if (!(c.horasACobrar > 0)) estadoRep = "repuesta";
      else { estadoRep = c.horasRepuestas > 0 ? "parcial" : "sin"; horasPorReponer = c.horasACobrar; valorPorReponer = c.valor || 0; }
    }
    const motivo = a.motivo || "Sin motivo";
    out.push({
      id: a.id,
      trabajadorId: a.trabajadorId || "",
      nombre: (t && t.nombre) || a.nombre || "(sin nombre)",
      area: (t && t.area) || a.area || "Sin asignar",
      empresa: String((t && t.empleador) || "").toUpperCase(),
      tipoNomina: (t && t.tipoNomina) || "Sin tipo",
      motivo,
      fechaInicio: ini,
      fechaFin: fin,
      horaInicio: a.horaInicio || "",
      horaFin: a.horaFin || "",
      parcial,
      horas: redondear(m.horas),
      dias: motivo === "Vacaciones" ? (m.diasHabiles || 0) : (m.diasCalendario || 0),
      porCubeta: porCubeta.map(redondear),
      valorHora: valorHoraDe ? valorHoraDe(t) || 0 : 0,
      cobra,
      estadoRep,
      horasPorReponer: redondear(horasPorReponer),
      valorPorReponer,
      fiscal: esMotivoFiscal(motivo),
      dow: fechaDeISO(ini).getDay(),
    });
  });
  return out;
}

// Colores estables por motivo: el lugar en la lista ordenada de TODOS los motivos que existen (no depende de los filtros).
export function asignarColores(motivosExistentes, paleta) {
  const lista = [...new Set(motivosExistentes)].sort((a, b) => a.localeCompare(b, "es"));
  const mapa = {};
  lista.forEach((m, i) => { mapa[m] = i < paleta.length - 1 ? paleta[i] : paleta[paleta.length - 1]; });
  return mapa;
}

const personasUnicas = (regs) => new Set(regs.map((r) => r.trabajadorId || `n:${r.nombre}`)).size;
const claveDe = (r) => r.trabajadorId || `n:${r.nombre}`;
const suma = (regs, campo) => regs.reduce((s, r) => s + (Number(r[campo]) || 0), 0);

export function kpis(regs) {
  const horasEmpresa = regs.filter((r) => quienPaga(r.motivo, r.cobra) === "empresa").reduce((s, r) => s + r.horas, 0);
  const costoEmpresa = regs.filter((r) => quienPaga(r.motivo, r.cobra) === "empresa").reduce((s, r) => s + r.horas * r.valorHora, 0);
  const incap = regs.filter((r) => r.motivo === "Incapacidad");
  return {
    ausencias: regs.length,
    personas: personasUnicas(regs),
    horas: redondear(suma(regs, "horas")),
    diasEquivalentes: redondear(suma(regs, "horas") / 8),
    horasEmpresa: redondear(horasEmpresa),
    costoEmpresa: Math.round(costoEmpresa),
    horasPorReponer: redondear(suma(regs, "horasPorReponer")),
    valorPorReponer: Math.round(suma(regs, "valorPorReponer")),
    incapDias: suma(incap, "dias"),
    incapPersonas: personasUnicas(incap),
  };
}

// Una fila por motivo, ordenadas por horas (de más a menos).
export function agruparPorMotivo(regs) {
  const mapa = new Map();
  regs.forEach((r) => {
    const o = mapa.get(r.motivo) || { motivo: r.motivo, ausencias: 0, horas: 0, dias: 0, horasPorReponer: 0, valorPorReponer: 0, cobra: false, claves: new Set(), fiscal: r.fiscal };
    o.ausencias++;
    o.horas += r.horas;
    o.dias += r.dias;
    o.horasPorReponer += r.horasPorReponer;
    o.valorPorReponer += r.valorPorReponer;
    o.cobra = o.cobra || r.cobra;
    o.claves.add(claveDe(r));
    mapa.set(r.motivo, o);
  });
  return [...mapa.values()]
    .map((o) => ({ motivo: o.motivo, ausencias: o.ausencias, personas: o.claves.size, horas: redondear(o.horas), dias: o.dias, horasPorReponer: redondear(o.horasPorReponer), valorPorReponer: o.valorPorReponer, paga: quienPaga(o.motivo, o.cobra), fiscal: o.fiscal }))
    .sort((a, b) => b.horas - a.horas || b.ausencias - a.ausencias || a.motivo.localeCompare(b.motivo, "es"));
}

// Horas por cubeta y motivo -> [{ cubeta, total, porMotivo: { motivo: horas } }]
export function serieTemporal(regs, cubetas) {
  return cubetas.map((c, i) => {
    const porMotivo = {};
    let total = 0;
    regs.forEach((r) => {
      const h = r.porCubeta[i] || 0;
      if (h > 0) { porMotivo[r.motivo] = (porMotivo[r.motivo] || 0) + h; total += h; }
    });
    return { cubeta: c, total: redondear(total), porMotivo };
  });
}

export function porDiaSemana(regs) {
  const out = [0, 0, 0, 0, 0, 0, 0];
  regs.forEach((r) => { out[r.dow]++; });
  return out; // índice 0 = domingo
}

export function porArea(regs) {
  const m = new Map();
  regs.forEach((r) => m.set(r.area, (m.get(r.area) || 0) + r.horas));
  return [...m.entries()].map(([area, horas]) => ({ area, horas: redondear(horas) })).sort((a, b) => b.horas - a.horas || a.area.localeCompare(b.area, "es"));
}

// Comparativo por tipo de nómina. `roster` = trabajadores activos ya filtrados por empresa/área: [{ id, tipoNomina }]
export function porTipoNomina(regs, roster, tipos = TIPOS_NOMINA) {
  return tipos.map((tipo) => {
    const rs = regs.filter((r) => r.tipoNomina === tipo);
    const trabajadores = (roster || []).filter((t) => t.tipoNomina === tipo).length;
    const conNovedad = personasUnicas(rs);
    const horasPorMotivo = new Map();
    rs.forEach((r) => horasPorMotivo.set(r.motivo, (horasPorMotivo.get(r.motivo) || 0) + r.horas));
    const principal = [...horasPorMotivo.entries()].sort((a, b) => b[1] - a[1])[0];
    const fisHoras = rs.filter((r) => r.fiscal).reduce((s, r) => s + r.horas, 0);
    return {
      tipo, trabajadores, conNovedad,
      pct: trabajadores ? Math.round((conNovedad / trabajadores) * 100) : 0,
      ausencias: rs.length,
      horas: redondear(suma(rs, "horas")),
      horasPorReponer: redondear(suma(rs, "horasPorReponer")),
      diasFiscales: rs.filter((r) => r.fiscal).reduce((s, r) => s + r.dias, 0),
      horasFiscales: redondear(fisHoras),
      motivoPrincipal: principal ? principal[0] : "",
    };
  });
}

// Todos los trabajadores con alguna novedad (o también los que no tuvieron, si incluirSin). Cada fila trae sus novedades.
export function porPersona(regs, roster, { incluirSin = false } = {}) {
  const mapa = new Map();
  regs.forEach((r) => {
    const k = claveDe(r);
    const o = mapa.get(k) || { clave: k, trabajadorId: r.trabajadorId, nombre: r.nombre, area: r.area, empresa: r.empresa, tipoNomina: r.tipoNomina, novedades: [], horas: 0, horasPorReponer: 0, diasFiscales: 0, motivos: {} };
    o.novedades.push(r);
    o.horas += r.horas;
    o.horasPorReponer += r.horasPorReponer;
    if (r.fiscal) o.diasFiscales += r.dias;
    o.motivos[r.motivo] = (o.motivos[r.motivo] || 0) + 1;
    mapa.set(k, o);
  });
  if (incluirSin) {
    (roster || []).forEach((t) => {
      if (!mapa.has(t.id)) mapa.set(t.id, { clave: t.id, trabajadorId: t.id, nombre: t.nombre, area: t.area || "Sin asignar", empresa: String(t.empleador || "").toUpperCase(), tipoNomina: t.tipoNomina || "Sin tipo", novedades: [], horas: 0, horasPorReponer: 0, diasFiscales: 0, motivos: {} });
    });
  }
  return [...mapa.values()].map((o) => ({ ...o, horas: redondear(o.horas), horasPorReponer: redondear(o.horasPorReponer), cantidad: o.novedades.length, novedades: o.novedades.slice().sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio)) }));
}

export const ORDENES_PERSONA = {
  cantidad: (a, b) => b.cantidad - a.cantidad || b.horas - a.horas,
  horas: (a, b) => b.horas - a.horas || b.cantidad - a.cantidad,
  fiscal: (a, b) => b.diasFiscales - a.diasFiscales || b.horas - a.horas,
  reponer: (a, b) => b.horasPorReponer - a.horasPorReponer || b.cantidad - a.cantidad,
  nombre: (a, b) => a.nombre.localeCompare(b.nombre, "es"),
};

// Avisos automáticos de la parte de arriba.
export function avisos(regs) {
  const porMot = agruparPorMotivo(regs);
  const totalH = suma(regs, "horas");
  const permisos = regs.filter((r) => r.cobra);
  const hPerm = suma(permisos, "horas");
  const hSin = suma(permisos, "horasPorReponer");
  const porPers = new Map();
  regs.filter((r) => r.parcial).forEach((r) => porPers.set(claveDe(r), (porPers.get(claveDe(r)) || 0) + 1));
  const dias = porDiaSemana(regs);
  const lunesViernes = regs.length ? Math.round(((dias[1] + dias[5]) / regs.length) * 100) : 0;
  return {
    motivoTop: porMot[0] ? { motivo: porMot[0].motivo, horas: porMot[0].horas, pct: totalH ? Math.round((porMot[0].horas / totalH) * 100) : 0 } : null,
    pctSinReponer: hPerm ? Math.round((hSin / hPerm) * 100) : 0,
    horasSinReponer: redondear(hSin),
    reincidentes: [...porPers.values()].filter((n) => n >= 3).length,
    lunesViernes,
  };
}

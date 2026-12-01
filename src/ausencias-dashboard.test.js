import {
  rangoPeriodo, cubetasDelPeriodo, quienPaga, esMotivoFiscal, construirRegistros, asignarColores,
  kpis, agruparPorMotivo, serieTemporal, porDiaSemana, porArea, porTipoNomina, porPersona, ORDENES_PERSONA, avisos,
} from "./ausencias-dashboard";

const trabajadores = [
  { id: "t1", nombre: "Ana", area: "CONFECCION", empleador: "yanko", tipoNomina: "Destajo", sueldo: 2100000 },
  { id: "t2", nombre: "Beto", area: "CORTE", empleador: "INDUTEX", tipoNomina: "Fiscal", sueldo: 2100000 },
  { id: "t3", nombre: "Cata", area: "CORTE", empleador: "YANKO", tipoNomina: "Fiscal Destajo", sueldo: 0 },
  { id: "t4", nombre: "Dani", area: "BODEGA", empleador: "YANKO", tipoNomina: "Fiscal" },
];
const ausencias = [
  { id: "a1", trabajadorId: "t1", motivo: "Cita médica", fechaInicio: "2026-11-03", fechaFin: "2026-11-03", horaInicio: "07:00", horaFin: "09:00" },
  { id: "a2", trabajadorId: "t1", motivo: "Cita médica", fechaInicio: "2026-11-10", fechaFin: "2026-11-10", horaInicio: "07:00", horaFin: "08:00" },
  { id: "a3", trabajadorId: "t1", motivo: "Colegio hijos (as)", fechaInicio: "2026-11-17", fechaFin: "2026-11-17", horaInicio: "07:00", horaFin: "09:00" },
  { id: "a4", trabajadorId: "t2", motivo: "Incapacidad", fechaInicio: "2026-10-28", fechaFin: "2026-11-05" },
  { id: "a5", trabajadorId: "t3", motivo: "Vacaciones", fechaInicio: "2026-11-23", fechaFin: "2026-11-27" },
  { id: "a6", trabajadorId: "t3", motivo: "Licencia No Remunerada", fechaInicio: "2026-12-01", fechaFin: "2026-12-01" },
  { id: "a7", motivo: "Permiso", nombre: "Visitante", fechaInicio: "2026-11-12", fechaFin: "2026-11-12" },
];
// medir de juguete: horas = 8 por cada día entre lunes y viernes del cruce, o las horas de la franja si es parcial
function medir(a, ini, fin) {
  const desde = a.fechaInicio > ini ? a.fechaInicio : ini;
  const hasta = (a.fechaFin || a.fechaInicio) < fin ? (a.fechaFin || a.fechaInicio) : fin;
  if (desde > hasta) return { horas: 0, diasHabiles: 0, diasCalendario: 0 };
  let h = 0, dh = 0, dc = 0;
  for (let d = new Date(desde + "T00:00:00"); d <= new Date(hasta + "T00:00:00"); d.setDate(d.getDate() + 1)) {
    dc++;
    if (d.getDay() >= 1 && d.getDay() <= 5) {
      dh++;
      h += a.horaInicio ? Number(a.horaFin.slice(0, 2)) - Number(a.horaInicio.slice(0, 2)) : 8;
    }
  }
  return { horas: h, diasHabiles: dh, diasCalendario: dc };
}
const cobro = (a) => {
  if (!a.horaInicio) return null;
  const horas = Number(a.horaFin.slice(0, 2)) - Number(a.horaInicio.slice(0, 2));
  const rep = a.id === "a1" ? 2 : a.id === "a2" ? 0 : 1;
  return { cobra: true, horas, horasRepuestas: rep, horasACobrar: horas - rep, valor: (horas - rep) * 10000, cobrado: false };
};
const valorHoraDe = (t) => (t && t.sueldo > 0 ? t.sueldo / 210 : 1750905 / 210);
function armar(modo, mes) {
  const { desde, hasta } = rangoPeriodo(modo, mes);
  const cubetas = cubetasDelPeriodo(modo, desde, hasta);
  return { desde, hasta, cubetas, regs: construirRegistros(ausencias, trabajadores, { desde, hasta, cubetas, medir, cobro, valorHoraDe }) };
}

describe("períodos", () => {
  test("mes, trimestre y año", () => {
    expect(rangoPeriodo("mes", "2026-11")).toEqual({ desde: "2026-11-01", hasta: "2026-11-30" });
    expect(rangoPeriodo("mes", "2026-02")).toEqual({ desde: "2026-02-01", hasta: "2026-02-28" });
    expect(rangoPeriodo("trimestre", "2026-11")).toEqual({ desde: "2026-10-01", hasta: "2026-12-31" });
    expect(rangoPeriodo("anio", "2026-11")).toEqual({ desde: "2026-01-01", hasta: "2026-12-31" });
  });
  test("semanas de noviembre 2026: lunes a domingo recortadas al mes", () => {
    const c = cubetasDelPeriodo("mes", "2026-11-01", "2026-11-30");
    expect(c.map((x) => [x.ini, x.fin])).toEqual([
      ["2026-11-01", "2026-11-01"], ["2026-11-02", "2026-11-08"], ["2026-11-09", "2026-11-15"],
      ["2026-11-16", "2026-11-22"], ["2026-11-23", "2026-11-29"], ["2026-11-30", "2026-11-30"],
    ]);
    expect(c[1].label).toBe("2–8 nov");
  });
  test("meses de un trimestre y de un año", () => {
    expect(cubetasDelPeriodo("trimestre", "2026-10-01", "2026-12-31").map((x) => x.label)).toEqual(["oct", "nov", "dic"]);
    expect(cubetasDelPeriodo("anio", "2026-01-01", "2026-12-31")).toHaveLength(12);
  });
});

describe("quién paga y motivos fiscales", () => {
  test("reglas", () => {
    expect(quienPaga("Vacaciones")).toBe("empresa");
    expect(quienPaga("Incapacidad")).toBe("eps");
    expect(quienPaga("Licencia No Remunerada")).toBe("descuenta");
    expect(quienPaga("Cita médica", true)).toBe("cobra");
    expect(quienPaga("Cita médica", false)).toBe("ninguno");
    expect(esMotivoFiscal("Vacaciones")).toBe(true);
    expect(esMotivoFiscal("Cita médica")).toBe(false);
  });
});

describe("registros del mes", () => {
  const { regs } = armar("mes", "2026-11");
  test("solo entran las que se cruzan con el mes", () => {
    expect(regs.map((r) => r.id).sort()).toEqual(["a1", "a2", "a3", "a4", "a5", "a7"]); // a6 es de diciembre
  });
  test("la incapacidad que empezó en octubre cuenta solo los días de noviembre", () => {
    const r = regs.find((x) => x.id === "a4");
    expect(r.dias).toBe(5); // 1 al 5 de noviembre (calendario)
    expect(r.horas).toBe(32); // el 1 es domingo: lunes 2 a jueves 5 = 4 días hábiles x 8
  });
  test("vacaciones cuentan días hábiles", () => {
    const r = regs.find((x) => x.id === "a5");
    expect(r.dias).toBe(5);
    expect(r.horas).toBe(40);
  });
  test("empresa en mayúsculas, tipo de nómina y sin trabajador", () => {
    expect(regs.find((x) => x.id === "a1").empresa).toBe("YANKO");
    expect(regs.find((x) => x.id === "a7").tipoNomina).toBe("Sin tipo");
    expect(regs.find((x) => x.id === "a7").nombre).toBe("Visitante");
  });
  test("reposición: repuesta, sin reponer y parcial", () => {
    expect(regs.find((x) => x.id === "a1").estadoRep).toBe("repuesta");
    expect(regs.find((x) => x.id === "a2").estadoRep).toBe("sin");
    expect(regs.find((x) => x.id === "a3").estadoRep).toBe("parcial");
    expect(regs.find((x) => x.id === "a3").horasPorReponer).toBe(1);
  });
  test("un permiso ya cobrado queda «cobrada» y no suma por reponer", () => {
    const { desde, hasta } = rangoPeriodo("mes", "2026-11");
    const r = construirRegistros([ausencias[1]], trabajadores, { desde, hasta, medir, valorHoraDe, cobro: (a) => ({ ...cobro(a), cobrado: true }) });
    expect(r[0].estadoRep).toBe("cobrada");
    expect(r[0].horasPorReponer).toBe(0);
  });
});

describe("agrupaciones", () => {
  const { regs, cubetas } = armar("mes", "2026-11");
  test("KPIs", () => {
    const k = kpis(regs);
    expect(k.ausencias).toBe(6);
    expect(k.personas).toBe(4); // t1, t2, t3 y el visitante
    expect(k.horasPorReponer).toBe(2);
    expect(k.valorPorReponer).toBe(20000);
    expect(k.incapDias).toBe(5);
    expect(k.horasEmpresa).toBe(40); // solo las vacaciones
    expect(k.costoEmpresa).toBe(Math.round(40 * (1750905 / 210))); // t3 sin sueldo -> mínimo
  });
  test("por motivo ordenado por horas", () => {
    const g = agruparPorMotivo(regs);
    expect(g[0].motivo).toBe("Vacaciones");
    expect(g.find((x) => x.motivo === "Cita médica")).toMatchObject({ ausencias: 2, personas: 1, horas: 3, paga: "cobra", horasPorReponer: 1 });
    expect(g.find((x) => x.motivo === "Incapacidad").paga).toBe("eps");
  });
  test("serie por semana reparte la incapacidad entre cubetas", () => {
    const s = serieTemporal(regs, cubetas);
    expect(s[0].total).toBe(0); // 1 de nov es domingo
    expect(s[1].porMotivo["Incapacidad"]).toBe(32); // 2 al 5 de noviembre... lunes a jueves
  });
  test("día de la semana, área y tipo de nómina", () => {
    expect(porDiaSemana(regs)[1]).toBeGreaterThan(0);
    expect(porArea(regs)[0].area).toBe("CORTE");
    const roster = trabajadores.map((t) => ({ id: t.id, tipoNomina: t.tipoNomina }));
    const t = porTipoNomina(regs, roster);
    expect(t.map((x) => x.tipo)).toEqual(["Fiscal", "Fiscal Destajo", "Destajo"]);
    expect(t[2]).toMatchObject({ trabajadores: 1, conNovedad: 1, ausencias: 3, pct: 100, motivoPrincipal: "Cita médica" });
    expect(t[1]).toMatchObject({ trabajadores: 1, conNovedad: 1, diasFiscales: 5 });
    expect(t[0]).toMatchObject({ trabajadores: 2, conNovedad: 1, pct: 50, diasFiscales: 5 });
  });
  test("personas con novedad, y con «incluir sin novedad»", () => {
    const solo = porPersona(regs, trabajadores);
    expect(solo).toHaveLength(4);
    const ana = solo.find((p) => p.trabajadorId === "t1");
    expect(ana.cantidad).toBe(3);
    expect(ana.motivos).toEqual({ "Cita médica": 2, "Colegio hijos (as)": 1 });
    expect(ana.novedades[0].fechaInicio).toBe("2026-11-17"); // la más reciente primero
    const todos = porPersona(regs, trabajadores, { incluirSin: true });
    expect(todos).toHaveLength(5); // + Dani sin novedad
    expect(todos.find((p) => p.trabajadorId === "t4").cantidad).toBe(0);
    expect(solo.slice().sort(ORDENES_PERSONA.cantidad)[0].nombre).toBe("Ana");
    expect(solo.slice().sort(ORDENES_PERSONA.fiscal)[0].diasFiscales).toBe(5);
  });
  test("avisos", () => {
    const a = avisos(regs);
    expect(a.motivoTop.motivo).toBe("Vacaciones");
    expect(a.horasSinReponer).toBe(2);
    expect(a.pctSinReponer).toBe(40); // 2 h sin reponer de 5 h de permisos con cobro
    expect(a.reincidentes).toBe(1); // Ana: 3 permisos por horas
  });
});

describe("colores", () => {
  test("estables: no dependen de los filtros", () => {
    const m = asignarColores(["Vacaciones", "Cita médica", "Vacaciones"], ["c1", "c2", "c3", "gris"]);
    expect(m).toEqual({ "Cita médica": "c1", Vacaciones: "c2" });
    const muchos = asignarColores(["a", "b", "c", "d", "e"], ["c1", "c2", "c3", "gris"]);
    expect(muchos.d).toBe("gris");
    expect(muchos.e).toBe("gris");
  });
});

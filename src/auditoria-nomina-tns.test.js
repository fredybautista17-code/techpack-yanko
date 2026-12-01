import { construirComparacion, diagnosticar, resumir, mesesEntre, numTNS, nitBase, claveNombre, CONCEPTOS, ITEMS_CHECKLIST, estadoItem, finDeMes, consultarBalanceTNS, ausenciasFiscalesDelMes, auditarMesEmpresa, sucursalTNS, filasPorRevisar } from "./auditoria-nomina-tns";

const trabajadores = [
  { id: "t1", nombre: "José David Melo Osorio", cedula: "1193480378", empleador: "INDUTEX", tipoNomina: "Fiscal" },
  { id: "t2", nombre: "Karen Delgado", cedula: "1000000002", empleador: "YANKO", tipoNomina: "Fiscal" },
  { id: "t3", nombre: "Pedro Pérez", cedula: "1000000003", empleador: "YANKO", tipoNomina: "Fiscal Destajo" },
  { id: "t4", nombre: "Lucía Gómez", cedula: "", empleador: "YANKO", tipoNomina: "Destajo" },
];
const liq = (t, q, o) => ({ trabajadorId: t, periodoId: `2026-10-${q}`, sueldoQuincena: 950000, auxilioQuincena: 124548, cesantiasPeriodo: 89545, interesesPeriodo: 10745, primaPeriodo: 89545, vacacionesPeriodo: 39583, netoAPagar: 1000000, epsTrabajador: 38000, pensionTrabajador: 38000, pensionEmpleador: 114000, arlEmpleador: 4000, cajaCompensacionEmpleador: 38000, ...o });
const liquidaciones = {
  F: [liq("t1", "Q1"), liq("t1", "Q2"), liq("t2", "Q1"), liq("t2", "Q2", { descuentoIncap: 0, sueldoQuincena: 650000 })],
  FD: [liq("t3", "Q1"), liq("t3", "Q2")],
  D: [liq("t4", "Q1", { sueldoQuincena: 0, auxilioQuincena: 0 })],
};
const ter = (nit, nombre, deb, cred = 0) => ({ nit, nombre, totalDebito: String(deb), totalCredito: String(cred) });
const cuenta = (codigo, terceros, deb = 0) => ({ codigo, totalDebito: String(deb || terceros.reduce((s, t) => s + Number(t.totalDebito), 0)), totalCredito: "0", terceros });
const base = (nit, nombre, o = {}) => ({ sal: 1900000, aux: 249096, ces: 179090, int: 21490, pri: 179090, vac: 79166, ...o, nit, nombre });
const cuentasDe = (lista, pen = 456000) => {
  const mapa = { sal: "510506.01", aux: "510527.01", ces: "510530.01", int: "510533.01", pri: "510536.01", vac: "510539.01" };
  return [
    ...Object.entries(mapa).map(([k, codigo]) => cuenta(codigo, lista.map((x) => ter(x.nit, x.nombre, x[k] || 0)))),
    cuenta("510570.01", [], pen),
  ];
};
const cuentasYanko = cuentasDe([base("1000000002", "DELGADO KAREN", { sal: 1800000 }), base("1000000003", "PEREZ PEDRO"), base("9999", "FANTASMA UNO", { sal: 500000, aux: 0, ces: 0, int: 0, pri: 0, vac: 0 })]);
const cuentasIndutex = cuentasDe([base("1193480378-1", "MELO OSORIO JOSE DAVID", { int: 29013 })]);
const cuentas = cuentasYanko; // por defecto, la de Yanko

describe("helpers", () => {
  test("numTNS, nitBase y claveNombre", () => {
    expect(numTNS("1.234.567,89")).toBe(1234567.89);
    expect(numTNS("1234567.89")).toBe(1234567.89);
    expect(numTNS(null)).toBe(0);
    expect(nitBase("1193480378-1")).toBe("1193480378");
    expect(claveNombre("Melo Osorio José David")).toBe(claveNombre("JOSE DAVID MELO OSORIO"));
  });
  test("mesesEntre", () => {
    expect(mesesEntre("2026-09", "2026-11")).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(mesesEntre("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(mesesEntre("2026-01", "2026-12", 6)).toHaveLength(6);
    expect(mesesEntre("2026-12", "2026-01")).toEqual([]);
  });
});

describe("comparación del mes", () => {
  const yanko = construirComparacion({ cuentas: cuentasYanko, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
  const indutex = construirComparacion({ cuentas: cuentasIndutex, empresa: "indutex", mes: "2026-10", trabajadores, liquidaciones });
  test("separa las empresas por el campo empleador", () => {
    expect(indutex.filas.filter((f) => !f.soloTns).map((f) => f.id)).toEqual(["t1"]);
    expect(yanko.filas.filter((f) => !f.soloTns).map((f) => f.id).sort()).toEqual(["t2", "t3", "t4"]);
  });
  test("cruza por cédula aunque TNS traiga dígito de verificación y otro orden del nombre", () => {
    const f = indutex.filas.find((x) => x.id === "t1");
    expect(f.tns.sal).toBe(1900000);
    expect(f.difs.sal).toEqual({ a: 1900000, t: 1900000, d: 0 });
    expect(f.difs.aux.d).toBe(0);
  });
  test("terceros de TNS sin trabajador aparecen como «solo TNS»", () => {
    expect(yanko.filas.find((f) => f.soloTns).nombre).toBe("FANTASMA UNO");
  });
  test("trabajador de ATLAS sin movimientos en TNS es «solo ATLAS»", () => {
    expect(yanko.filas.find((f) => f.id === "t4").soloAtlas).toBe(true);
  });
  test("aportes del empleador en total", () => {
    const pen = yanko.totalesAportes.find((a) => a.key === "pen");
    expect(pen.tns).toBe(456000);
    expect(pen.atlas).toBe(114000 * 5); // t2 x2, t3 x2, t4 x1
    expect(pen.dif).toBe(570000 - 456000);
  });
});

describe("diagnóstico", () => {
  const yanko = construirComparacion({ cuentas: cuentasYanko, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
  const indutex = construirComparacion({ cuentas: cuentasIndutex, empresa: "indutex", mes: "2026-10", trabajadores, liquidaciones });
  test("cuadra dentro de la tolerancia pero no si hay un concepto distinto", () => {
    const melo = indutex.filas.find((f) => f.id === "t1");
    const d = diagnosticar(melo, [], 200);
    expect(d.conceptos).toContain("int"); // 21.490 vs 29.013
    expect(d.estado).toBe("revisar");
    expect(d.causas.map((c) => c.codigo)).toContain("intereses_metodo");
    expect(diagnosticar(melo, [], 10000).estado).toBe("cuadra"); // 29.013 vs 21.490 = 7.523 < 10.000
  });
  test("salario menor en ATLAS con una licencia no remunerada: causa por motivo de ausencia", () => {
    const karen = yanko.filas.find((f) => f.id === "t2");
    const d = diagnosticar(karen, [{ motivo: "Licencia No Remunerada", desde: "2026-10-20", hasta: "2026-10-26", dias: 5 }], 200);
    expect(d.estado).toBe("revisar");
    expect(d.conceptos).toContain("sal");
    const c = d.causas.find((x) => x.codigo === "sal_ausencia");
    expect(c.texto).toContain("Licencia No Remunerada (5 días)");
  });
  test("mismo caso sin ausencias registradas", () => {
    const karen = yanko.filas.find((f) => f.id === "t2");
    expect(diagnosticar(karen, [], 200).causas.map((c) => c.codigo)).toContain("sal_sin_ausencia");
  });
  test("incapacidad en ATLAS y no en TNS", () => {
    const f = { difs: Object.fromEntries(CONCEPTOS.map((c) => [c.key, { a: 0, t: 0, d: 0 }])), tns: { inc: 0 }, atlas: {} };
    f.difs.inc = { a: 700000, t: 0, d: 700000 };
    const d = diagnosticar(f, [{ motivo: "Incapacidad", dias: 10 }], 200);
    expect(d.causas[0].codigo).toBe("incap_sin_tns");
    f.tns = { inc: 500000 }; f.difs.inc = { a: 0, t: 500000, d: -500000 };
    expect(diagnosticar(f, [], 200).causas[0].codigo).toBe("incap_solo_tns");
  });
  test("solo TNS y solo ATLAS", () => {
    expect(diagnosticar(yanko.filas.find((f) => f.soloTns), [], 200).estado).toBe("soloTns");
    expect(diagnosticar(yanko.filas.find((f) => f.soloAtlas), [], 200).estado).toBe("soloAtlas");
  });
  test("diferencia sin ninguna explicación se marca para revisar a mano", () => {
    const f = { difs: Object.fromEntries(CONCEPTOS.map((c) => [c.key, { a: 0, t: 0, d: 0 }])), tns: {}, atlas: {} };
    f.difs.bon = { a: 0, t: 0, d: 0 };
    f.difs.pri = { a: 0, t: 50000, d: -50000 };
    const d = diagnosticar(f, [], 200);
    expect(d.causas.length).toBeGreaterThan(0);
  });
});

describe("neto (experimental)", () => {
  const neto = [{ codigo: "250501", terceros: [ter("1000000003", "PEREZ PEDRO", 0, 2000000), ter("1000000002", "DELGADO KAREN", 0, 1900000)] }];
  const c = construirComparacion({ cuentas: cuentasYanko, cuentasNeto: neto, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
  test("compara el neto de ATLAS contra los créditos de Salarios por pagar", () => {
    const karen = c.filas.find((f) => f.id === "t2");
    expect(c.netoDisponible).toBe(true);
    expect(karen.netoTns).toBe(1900000);
    expect(karen.netoAtlas).toBe(2000000);
    const d = diagnosticar(karen, [], 200);
    expect(d.causas.map((x) => x.codigo)).toContain("neto");
    expect(d.causas.find((x) => x.codigo === "neto").texto).toContain("ATLAS paga más");
  });
  test("sin cuentas de neto no se compara", () => {
    const sin = construirComparacion({ cuentas: cuentasYanko, cuentasNeto: null, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
    expect(sin.netoDisponible).toBe(false);
    expect(resumir(sin).netoTns).toBe(null);
  });
  test("un tercero que solo está en Salarios por pagar no se cuenta como «solo TNS»", () => {
    const n2 = [{ codigo: "250501", terceros: [ter("7777", "SOLO NETO", 0, 100)] }];
    const x = construirComparacion({ cuentas: cuentasYanko, cuentasNeto: n2, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
    expect(x.filas.some((f) => f.nombre === "SOLO NETO")).toBe(false);
  });
});

describe("resumen", () => {
  const yanko = construirComparacion({ cuentas: cuentasYanko, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
  test("contadores y totales", () => {
    const r = resumir(yanko, new Map(), 200);
    expect(r.total).toBe(yanko.filas.length);
    expect(r.soloTns).toBe(1);
    expect(r.soloAtlas).toBe(1);
    expect(r.cuadran + r.revisar + r.soloTns + r.soloAtlas).toBe(r.total);
    expect(r.porConcepto).toHaveLength(8);
    expect(r.difTotal).toBe(r.totalAtlas - r.totalTns);
    expect(r.sinLiquidacionesAtlas).toBe(false);
  });
  test("mes sin liquidaciones en ATLAS y mes sin datos en TNS", () => {
    const a = construirComparacion({ cuentas: cuentasYanko, empresa: "yanko", mes: "2026-07", trabajadores, liquidaciones });
    expect(resumir(a).sinLiquidacionesAtlas).toBe(true);
    const b = construirComparacion({ cuentas: [], empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
    expect(resumir(b).sinDatosTns).toBe(true);
  });
});

describe("checklist por ítem", () => {
  const comp = () => construirComparacion({ cuentas: cuentasYanko, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
  test("los ítems del checklist son sueldo, vacaciones, cesantías, intereses y ausencias", () => {
    expect(ITEMS_CHECKLIST.map((i) => i.key)).toEqual(["sal", "vac", "ces", "int", "inc"]);
    expect(ITEMS_CHECKLIST.map((i) => i.label)).toEqual(["Sueldo", "Vacaciones", "Cesantías", "Intereses", "Ausencias"]);
  });
  test("con items, prima, auxilio y bonificaciones no cuentan para decidir el estado", () => {
    const r = resumir(comp(), new Map(), 200, ITEMS_CHECKLIST.map((i) => i.key));
    expect(r.porConcepto.map((c) => c.key)).toEqual(["sal", "inc", "ces", "int", "vac"]);
    r.filas.filter((f) => !f.soloTns && !f.soloAtlas).forEach((f) => expect(f.diag.conceptos.every((k) => ["sal", "vac", "ces", "int", "inc"].includes(k))).toBe(true));
  });
  test("estadoItem: ok, mal, na y sin", () => {
    const f = { difs: { sal: { a: 1000, t: 1100, d: -100 }, ces: { a: 5000, t: 1000, d: 4000 }, inc: { a: 0, t: 0, d: 0 } } };
    expect(estadoItem(f, "sal")).toBe("ok");
    expect(estadoItem(f, "ces")).toBe("mal");
    expect(estadoItem(f, "inc")).toBe("na");
    expect(estadoItem({ soloTns: true }, "sal")).toBe("sin");
    expect(estadoItem({ soloAtlas: true, difs: f.difs }, "sal")).toBe("sin");
  });
  test("el checklist cuenta ok, mal y na por ítem", () => {
    const r = resumir(comp(), new Map(), 200, ITEMS_CHECKLIST.map((i) => i.key));
    expect(r.checklist.map((c) => c.key)).toEqual(["sal", "vac", "ces", "int", "inc"]);
    r.checklist.forEach((c) => expect(c.ok + c.mal + c.na + c.sin).toBe(c.total));
    const sueldo = r.checklist.find((c) => c.key === "sal");
    expect(sueldo.mal).toBeGreaterThan(0); // Karen: 1.800.000 en TNS contra lo de ATLAS
    expect(sueldo.sin).toBeGreaterThan(0); // el tercero que solo está en TNS
  });
  test("sin datos de TNS todos los trabajadores quedan «sin» en cada ítem", () => {
    const c = construirComparacion({ cuentas: [], empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
    const r = resumir(c, new Map(), 200, ITEMS_CHECKLIST.map((i) => i.key));
    expect(r.sinDatosTns).toBe(true);
    r.checklist.forEach((i) => expect(i.ok + i.mal).toBe(0));
  });
});

describe("piezas compartidas con Mi Día", () => {
  const fiscales = ["Incapacidad", "Vacaciones", "Licencia No Remunerada"];
  test("finDeMes y sucursalTNS", () => {
    expect(finDeMes("2026-02")).toBe("2026-02-28");
    expect(finDeMes("2026-10")).toBe("2026-10-31");
    expect(sucursalTNS("yanko")).toBe("00");
    expect(sucursalTNS("indutex")).toBe("02");
  });
  test("consultarBalanceTNS arma la consulta y devuelve las cuentas", async () => {
    const llamar = jest.fn(async () => ({ data: { ok: true, data: { data: [{ codigo: "510506.01" }] } } }));
    const r = await consultarBalanceTNS(llamar, { empresa: "yanko", mes: "2026-10", sucursal: "00", cuentaInicial: "510500", cuentaFinal: "510599" });
    expect(r).toEqual([{ codigo: "510506.01" }]);
    expect(llamar).toHaveBeenCalledWith({ empresa: "yanko", fechaInicial: "2026-10-01", fechaFinal: "2026-10-31", cuentaInicial: "510500", cuentaFinal: "510599", codigosucursal: "00" });
    await expect(consultarBalanceTNS(async () => ({ data: { ok: false, error: "sin mes" } }), { empresa: "yanko", mes: "2026-10", sucursal: "00", cuentaInicial: "1", cuentaFinal: "2" })).rejects.toThrow("sin mes");
  });
  test("ausenciasFiscalesDelMes mide solo las fiscales que cruzan el mes", () => {
    const medir = (a) => ({ diasHabiles: 3, diasCalendario: 5 });
    const m = ausenciasFiscalesDelMes([
      { trabajadorId: "t1", motivo: "Incapacidad", fechaInicio: "2026-10-05", fechaFin: "2026-10-09" },
      { trabajadorId: "t1", motivo: "Vacaciones", fechaInicio: "2026-10-20", fechaFin: "2026-10-24" },
      { trabajadorId: "t2", motivo: "Cita médica", fechaInicio: "2026-10-05" },
      { trabajadorId: "t3", motivo: "Incapacidad", fechaInicio: "2026-09-01", fechaFin: "2026-09-10" },
    ], "2026-10", medir, fiscales);
    expect([...m.keys()]).toEqual(["t1"]);
    expect(m.get("t1").map((a) => a.dias)).toEqual([5, 3]);
  });
  test("auditarMesEmpresa devuelve el resumen con checklist y solo mira Nómina Fiscal", async () => {
    const llamar = async () => ({ data: { ok: true, data: { data: cuentasYanko } } });
    const r = await auditarMesEmpresa({ llamar, empresa: "yanko", mes: "2026-10", trabajadores, liquidacionesF: liquidaciones.F, ausencias: [], medir: () => ({}), motivosFiscales: fiscales });
    expect(r.checklist.map((c) => c.key)).toEqual(["sal", "vac", "ces", "int", "inc"]);
    expect(r.filas.every((f) => f.tipoNomina === "Fiscal" || f.soloTns)).toBe(true);
  });
});

describe("filasPorRevisar (Mi Día)", () => {
  test("deja solo lo que no cuadra, la mayor diferencia primero", () => {
    const comp = construirComparacion({ cuentas: cuentasYanko, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
    const r = resumir(comp, new Map(), 200, ["sal", "vac", "ces", "int", "inc"]);
    const lista = filasPorRevisar(r);
    expect(lista.every((f) => f.diag.estado !== "cuadra")).toBe(true);
    expect(lista.length).toBe(r.total - r.cuadran);
    expect(filasPorRevisar(null)).toEqual([]);
  });
});

describe("Intereses informativo (diferencia de método con TNS)", () => {
  const items = ["sal", "vac", "ces", "int", "inc"];
  test("si solo difieren los intereses, el trabajador cuadra pero el ítem queda marcado", () => {
    const cuentasInt = cuentasDe([base("1000000002", "DELGADO KAREN", { sal: 1900000, int: 99999 }), base("1000000003", "PEREZ PEDRO", { int: 50000 })]);
    const comp = construirComparacion({ cuentas: cuentasInt, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
    const r = resumir(comp, new Map(), 200, items);
    const f = r.filas.find((x) => x.nombre.startsWith("Karen"));
    expect(f.diag.items.int).toBe("mal");
    expect(f.diag.informativos).toContain("int");
    expect(f.diag.conceptos).not.toContain("int");
    expect(r.checklist.find((c) => c.key === "int").informativo).toBe(true);
    expect(r.checklist.find((c) => c.key === "int").mal).toBeGreaterThan(0);
  });
  test("la diferencia decisiva no incluye los intereses", () => {
    const comp = construirComparacion({ cuentas: cuentasYanko, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
    const r = resumir(comp, new Map(), 200, items);
    const sinInt = r.porConcepto.filter((c) => c.key !== "int").reduce((s, c) => s + c.dif, 0);
    expect(r.difDecisiva).toBe(sinInt);
  });
  test("sin items (pantalla vieja) los intereses siguen decidiendo", () => {
    const comp = construirComparacion({ cuentas: cuentasYanko, empresa: "yanko", mes: "2026-10", trabajadores, liquidaciones });
    const r = resumir(comp, new Map(), 200);
    expect(r.porConcepto.every((c) => c.informativo === false)).toBe(true);
  });
});

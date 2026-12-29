import {
  conceptosDe, resumenLiquidacion, armarProgramacion, armarPago, armarAnulacion, siguienteNumeroRecibo, plazoLegal, pasaDelPlazo,
  resumenMes, docsPlanPrestaciones, pagadoPrestacionesMapa, datosRecibo, pagadoTotal,
} from "./prestaciones-pagos-calculo";

const liq = (extra = {}) => ({
  id: "L1", nombre: "Carlos Ruiz", estadoPago: "no_pagada",
  items: [
    { k: "p2", label: "Prima 2.º sem.", periodo: "2026-S2", textoPeriodo: "2.º semestre 2026", monto: 983333 },
    { k: "ces", label: "Cesantías", periodo: "2026", textoPeriodo: "2026", monto: 1983333 },
    { k: "int", label: "Intereses cesantías", periodo: "2026", textoPeriodo: "2026", monto: 236017 },
  ],
  ...extra,
});
let n = 0;
const id = () => `id${++n}`;

describe("conceptos y resumen", () => {
  test("sin pagos ni programación todo falta y está sin programar", () => {
    const r = resumenLiquidacion(liq());
    expect(r.total).toBe(3202683);
    expect(r.pagado).toBe(0);
    expect(r.sinProgramar).toBe(3202683);
    expect(r.pagada).toBe(false);
  });
  test("una liquidación antigua marcada pagada a mano cuenta como pagada", () => {
    const r = resumenLiquidacion(liq({ estadoPago: "pagada" }));
    expect(r.pagado).toBe(3202683);
    expect(r.falta).toBe(0);
    expect(r.pagada).toBe(true);
  });
  test("lo programado se limita a lo que falta", () => {
    const c = conceptosDe(liq({ programacion: [{ id: "a", k: "p2", f: "2026-12-30", m: 983333 }] })).find((x) => x.k === "p2");
    expect(c.programado).toBe(983333);
    expect(c.sinProgramar).toBe(0);
  });
});

describe("programar", () => {
  test("guarda cuotas ordenadas por fecha", () => {
    const r = armarProgramacion(liq(), [{ k: "ces", f: "2027-02-10", m: 1000000 }, { k: "p2", f: "2026-12-30", m: 983333 }, { k: "int", f: "", m: 236017 }], id);
    expect(r.ok).toBe(true);
    expect(r.patch.programacion.map((p) => p.k)).toEqual(["p2", "ces"]);
  });
  test("no deja programar más de lo que falta", () => {
    const r = armarProgramacion(liq(), [{ k: "p2", f: "2026-12-30", m: 900000 }, { k: "p2", f: "2027-01-05", m: 100000 }], id);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/más de lo que falta/);
  });
  test("exige monto mayor que 0 en cuotas con fecha", () => {
    expect(armarProgramacion(liq(), [{ k: "p2", f: "2026-12-30", m: 0 }], id).ok).toBe(false);
  });
});

describe("pagos reales y recibos", () => {
  test("pago completo de la prima: saldo de cesantías e intereses, sigue no pagada", () => {
    const l = liq({ programacion: [{ id: "pr1", k: "p2", f: "2026-12-30", m: 983333 }, { id: "pr2", k: "ces", f: "2027-02-10", m: 1983333 }] });
    const rec = siguienteNumeroRecibo([l]);
    expect(rec).toBe("RP-0001");
    const r = armarPago(l, { k: "p2", monto: 983333, fecha: "2026-12-30", forma: "Transferencia", progId: "pr1", por: "Fredy", recibo: rec, nuevoId: id });
    expect(r.ok).toBe(true);
    expect(r.patch.estadoPago).toBe("no_pagada");
    expect(r.patch.programacion.map((p) => p.id)).toEqual(["pr2"]);
    const l2 = { ...l, ...r.patch };
    const d = datosRecibo(l2, r.pago.id);
    expect(d.parcial).toBe(false);
    expect(d.filas.map((f) => f.k).sort()).toEqual(["ces", "int"]);
    expect(d.falta).toBe(2219350);
    expect(d.pagadoHasta).toBe(983333);
    expect(siguienteNumeroRecibo([l2])).toBe("RP-0002");
  });
  test("pago parcial deja el resto como saldo de la misma prima", () => {
    const l = liq({ programacion: [{ id: "pr1", k: "p2", f: "2026-12-30", m: 983333 }] });
    const r = armarPago(l, { k: "p2", monto: 900000, fecha: "2026-12-30", forma: "", progId: "pr1", por: "", recibo: "RP-0001", nuevoId: id });
    const l2 = { ...l, ...r.patch };
    const d = datosRecibo(l2, r.pago.id);
    expect(d.parcial).toBe(true);
    expect(d.saldoConcepto).toBe(83333);
    expect(d.filas.find((f) => f.k === "p2").saldo).toBe(83333);
    expect(r.patch.programacion).toEqual([]);
  });
  test("no deja pagar más de lo que falta ni sin fecha", () => {
    expect(armarPago(liq(), { k: "p2", monto: 2000000, fecha: "2026-12-30", recibo: "RP-0001" }).ok).toBe(false);
    expect(armarPago(liq(), { k: "p2", monto: 1000, fecha: "", recibo: "RP-0001" }).ok).toBe(false);
  });
  test("al cubrir todo queda pagada con la fecha del último pago", () => {
    let l = liq();
    let num = 0;
    for (const it of l.items) {
      const r = armarPago(l, { k: it.k, monto: it.monto, fecha: "2027-01-05", recibo: `RP-000${++num}`, nuevoId: id });
      expect(r.ok).toBe(true);
      l = { ...l, ...r.patch };
    }
    expect(l.estadoPago).toBe("pagada");
    expect(l.pagadaEn).toBe("2027-01-05");
    expect(pagadoTotal(l)).toBe(3202683);
  });
  test("anular un pago devuelve el saldo y la liquidación vuelve a no pagada", () => {
    let l = liq({ items: [liq().items[0]] });
    const r = armarPago(l, { k: "p2", monto: 983333, fecha: "2026-12-30", recibo: "RP-0001", nuevoId: id });
    l = { ...l, ...r.patch };
    expect(l.estadoPago).toBe("pagada");
    const a = armarAnulacion(l, r.pago.id, { por: "Fredy", motivo: "devuelto por el banco" });
    expect(a.ok).toBe(true);
    expect(a.patch.estadoPago).toBe("no_pagada");
    const l3 = { ...l, ...a.patch };
    expect(resumenLiquidacion(l3).falta).toBe(983333);
    expect(siguienteNumeroRecibo([l3])).toBe("RP-0002");
    expect(armarAnulacion(l3, r.pago.id, {}).ok).toBe(false);
  });
});

describe("plazo legal", () => {
  test("fechas de referencia", () => {
    expect(plazoLegal({ k: "p2", periodo: "2026-S2" }).f).toBe("2026-12-20");
    expect(plazoLegal({ k: "p1", periodo: "2026-S1" }).f).toBe("2026-06-30");
    expect(plazoLegal({ k: "int", periodo: "2026" }).f).toBe("2027-01-31");
    expect(plazoLegal({ k: "ces", periodo: "2026" }).f).toBe("2027-02-14");
    expect(plazoLegal({ k: "vac", periodo: "2026-12-29" })).toBe(null);
  });
  test("avisa solo si la fecha pasa del plazo", () => {
    const p2 = { k: "p2", periodo: "2026-S2" };
    expect(pasaDelPlazo(p2, "2026-12-20")).toBe(false);
    expect(pasaDelPlazo(p2, "2026-12-30")).toBe(true);
  });
});

describe("lo que ve Financiera", () => {
  const l = liq({
    programacion: [{ id: "a", k: "ces", f: "2027-02-10", m: 1983333 }, { id: "b", k: "p2", f: "2026-12-31", m: 50000 }],
    pagos: [{ id: "x", k: "p2", fecha: "2026-12-20", monto: 933333, recibo: "RP-0001", anulado: false }, { id: "y", k: "int", fecha: "2026-12-21", monto: 236017, recibo: "RP-0002", anulado: true }],
  });
  test("plan del mes = pendiente programado + pagado ese mes; los anulados no cuentan", () => {
    const r = resumenMes([l], "2026-12");
    expect(r.pagado).toBe(933333);
    expect(r.pendiente).toBe(50000);
    expect(r.plan).toBe(983333);
    expect(r.falta).toBe(50000);
    expect(r.dia).toBe(31);
  });
  test("documentos de plan por mes y entradas de pagado", () => {
    const docs = docsPlanPrestaciones([l]);
    expect(docs.map((d) => d.ym)).toEqual(["2026-12", "2027-02"]);
    expect(docs[0].id).toBe("plan_prestaciones__2026-12");
    expect(pagadoPrestacionesMapa([l])["plan_prestaciones__2026-12__2026-12"].pagado).toBe(933333);
  });
});

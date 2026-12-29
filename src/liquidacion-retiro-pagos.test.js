import { itemsRetiro, comoPagable, pagadoYFalta, estadoVisible, siguienteReciboRetiro, primaPagada, saldoRetiro, pagadoRetiroEnMes } from "./liquidacion-retiro-pagos";
import { armarPago, armarAnulacion, armarProgramacion } from "./prestaciones-pagos-calculo";

const L = { id: "a", nombre: "Ana", cesantias: 1020480.4, intereses: 36736.6, prima: 1020480.4, vacaciones: 1221573.6, totalAPagar: 3299271, estadoPago: "no_pagada" };

describe("liquidación de retiro: conceptos", () => {
  test("cuatro conceptos que suman exactamente el total", () => {
    const it = itemsRetiro(L);
    expect(it.map((i) => i.k)).toEqual(["ces", "int", "prima", "vac"]);
    expect(it.reduce((s, i) => s + i.monto, 0)).toBe(3299271);
  });
  test("vacaciones que continúan (0) no salen", () => {
    const it = itemsRetiro({ ...L, vacaciones: 0, totalAPagar: 3299271 - 1221574 });
    expect(it.map((i) => i.k)).toEqual(["ces", "int", "prima"]);
  });
  test("liquidación subida sin desglose: un solo concepto", () => {
    expect(itemsRetiro({ totalAPagar: 500000 }).map((i) => i.k)).toEqual(["tot"]);
    expect(itemsRetiro({ totalAPagar: 0 })).toEqual([]);
  });
});

describe("pagos parciales", () => {
  test("sin pagos: cuenta de siempre", () => {
    expect(pagadoYFalta(L)).toEqual({ pagado: 0, falta: 3299271, parcial: false });
    expect(pagadoYFalta({ ...L, estadoPago: "pagada" })).toEqual({ pagado: 3299271, falta: 0, parcial: false });
    expect(estadoVisible({ ...L, estadoPago: "pagada" })).toBe("pagada");
    expect(estadoVisible(L)).toBe("no_pagada");
  });
  test("pagar la prima deja pago parcial y el saldo del resto", () => {
    const p = comoPagable(L);
    const r = armarPago(p, { k: "prima", monto: 1020480, fecha: "2026-12-10", forma: "Transferencia", por: "Fredy", recibo: siguienteReciboRetiro([L]) });
    expect(r.ok).toBe(true);
    expect(r.pago.recibo).toBe("RL-0001");
    const l2 = { ...L, ...r.patch };
    expect(estadoVisible(l2)).toBe("parcial");
    const x = pagadoYFalta(l2);
    expect(x.pagado).toBe(1020480);
    expect(x.falta).toBe(3299271 - 1020480);
    expect(primaPagada(l2)).toBe(1020480);
    expect(siguienteReciboRetiro([l2])).toBe("RL-0002");
  });
  test("pagar todo queda pagada con fecha; anular vuelve a parcial", () => {
    let l = L;
    for (const it of itemsRetiro(L)) {
      const r = armarPago(comoPagable(l), { k: it.k, monto: it.monto, fecha: "2027-01-20", forma: "", por: "x", recibo: siguienteReciboRetiro([l]) });
      expect(r.ok).toBe(true);
      l = { ...l, ...r.patch };
    }
    expect(l.estadoPago).toBe("pagada");
    expect(l.pagadaEn).toBe("2027-01-20");
    expect(estadoVisible(l)).toBe("pagada");
    const a = armarAnulacion(comoPagable(l), l.pagos[0].id, { por: "x", motivo: "devuelto" });
    const l3 = { ...l, ...a.patch };
    expect(l3.estadoPago).toBe("no_pagada");
    expect(estadoVisible(l3)).toBe("parcial");
  });
  test("una liquidación marcada pagada a mano no admite pagos nuevos", () => {
    const r = armarPago(comoPagable({ ...L, estadoPago: "pagada" }), { k: "ces", monto: 1000, fecha: "2027-01-01", recibo: "RL-0001" });
    expect(r.ok).toBe(false);
  });
  test("programar no pasa de lo que falta", () => {
    const ok = armarProgramacion(comoPagable(L), [{ k: "ces", f: "2027-01-20", m: 520480 }, { k: "ces", f: "2027-02-14", m: 500000 }]);
    expect(ok.ok).toBe(true);
    const mal = armarProgramacion(comoPagable(L), [{ k: "int", f: "2027-01-20", m: 99999999 }]);
    expect(mal.ok).toBe(false);
  });
});

describe("Financiera", () => {
  test("saldo y pagado del mes", () => {
    const r = armarPago(comoPagable(L), { k: "prima", monto: 1020480, fecha: "2026-12-10", forma: "", por: "x", recibo: "RL-0001" });
    const l2 = { ...L, ...r.patch };
    expect(saldoRetiro(l2)).toBe(3299271 - 1020480);
    expect(pagadoRetiroEnMes(l2, "2026-12")).toBe(1020480);
    expect(pagadoRetiroEnMes(l2, "2027-01")).toBe(0);
    expect(saldoRetiro(L)).toBe(3299271);
    expect(pagadoRetiroEnMes({ ...L, estadoPago: "pagada", pagadaEn: "2026-12-24" }, "2026-12")).toBe(3299271);
  });
});

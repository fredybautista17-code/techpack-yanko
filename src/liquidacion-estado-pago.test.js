import { estadoPagoAlSubir } from "./liquidacion-estado-pago";

describe("estado de pago al subir la liquidación de un retirado", () => {
  test("sin marcar: queda No pagada, sin fecha de pago (como antes)", () => {
    expect(estadoPagoAlSubir({ pagada: false, fechaPago: "2026-12-24" })).toEqual({ estadoPago: "no_pagada", pagadaEn: "" });
    expect(estadoPagoAlSubir({})).toEqual({ estadoPago: "no_pagada", pagadaEn: "" });
  });
  test("marcada Pagada: guarda Pagada y la fecha de pago", () => {
    expect(estadoPagoAlSubir({ pagada: true, fechaPago: "2026-12-24" })).toEqual({ estadoPago: "pagada", pagadaEn: "2026-12-24" });
  });
  test("Pagada sin fecha válida: pide la fecha y no guarda estado", () => {
    expect(estadoPagoAlSubir({ pagada: true, fechaPago: "" })).toEqual({ error: "Indica la fecha de pago." });
    expect(estadoPagoAlSubir({ pagada: true, fechaPago: "24/12/2026" })).toEqual({ error: "Indica la fecha de pago." });
  });
});

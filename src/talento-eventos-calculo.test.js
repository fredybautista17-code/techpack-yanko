import { totalEvento, presupuestoPorMes, gastoDeEvento, esAtipico, filaComparacion, facturasParaEvento, copiarEventosDeAnio, eventosDelAnio, numeroEntero } from "./talento-eventos-calculo";

const ev = (id, nombre, mes, tipo, valor, anio = 2027) => ({ id, nombre, mes, valores: { [anio]: { tipo, valor } } });

test("un evento por persona multiplica por las personas activas y el fijo no", () => {
  expect(totalEvento({ tipo: "persona", valor: 40000 }, 150)).toBe(6000000);
  expect(totalEvento({ tipo: "fijo", valor: 5200000 }, 150)).toBe(5200000);
  expect(totalEvento(null, 150)).toBe(0);
});
test("el presupuesto de cada mes es la suma de sus eventos", () => {
  const eventos = [ev("a", "Mujer", 2, "fijo", 5200000), ev("b", "Otro de marzo", 2, "fijo", 800000), ev("c", "Amistad", 8, "persona", 40000)];
  const m = presupuestoPorMes(eventos, 2027, 150);
  expect(m[2]).toBe(6000000);
  expect(m[8]).toBe(6000000);
  expect(m.reduce((s, v) => s + v, 0)).toBe(12000000);
  expect(presupuestoPorMes(eventos, 2028, 150).every((v) => v === 0)).toBe(true);
});
test("eventos del año salen ordenados por mes y solo los que tienen valor ese año", () => {
  const eventos = [ev("c", "Amistad", 8, "fijo", 1), ev("a", "Mujer", 2, "fijo", 1), ev("z", "Viejo", 5, "fijo", 1, 2026)];
  expect(eventosDelAnio(eventos, 2027).map((e) => e.id)).toEqual(["a", "c"]);
});
test("lo gastado en un evento: con facturas asignadas es exacto, sin ellas se toma el mes completo", () => {
  const gastos = [
    { id: "1", anio: 2026, mes: 5, monto: 3000000, eventoId: "padre" },
    { id: "2", anio: 2026, mes: 5, monto: 270500, eventoId: "otro" },
    { id: "3", anio: 2025, mes: 6, monto: 312179 },
  ];
  const padre = { id: "padre", mes: 4 };
  expect(gastoDeEvento({ evento: padre, anio: 2026, gastos })).toEqual({ valor: 3000000, exacto: true, facturas: 1 });
  expect(gastoDeEvento({ evento: { id: "x", mes: 5 }, anio: 2025, gastos })).toEqual({ valor: 312179, exacto: false, facturas: 0 });
  expect(gastoDeEvento({ evento: padre, anio: 2024, gastos }).valor).toBe(0);
});
test("dato atípico: más de 20 veces la mediana y solo con 3 o más años con gasto", () => {
  expect(esAtipico(1517186724, [1517186724, 10100000, 3234500])).toBe(true);
  expect(esAtipico(12000000, [12000000, 10100000, 3234500])).toBe(false);
  expect(esAtipico(1517186724, [1517186724, 10100000])).toBe(false);
});
test("el promedio no cuenta el dato atípico ni los años sin gasto", () => {
  const gastos = [{ anio: 2023, mes: 8, monto: 1517186724 }, { anio: 2025, mes: 8, monto: 10100000 }, { anio: 2026, mes: 8, monto: 3234500 }];
  const f = filaComparacion({ evento: { id: "a", mes: 7 }, anios: [2023, 2024, 2025, 2026], gastos });
  expect(f.celdas[0].atipico).toBe(true);
  expect(f.promedio).toBe(Math.round((10100000 + 3234500) / 2));
});
test("las facturas del mes del evento salen sugeridas y las de otro evento no se ofrecen", () => {
  const gastos = [
    { id: "1", mes: 5, fecha: "2026-05-08" },
    { id: "2", mes: 5, fecha: "2025-05-09", eventoId: "otro" },
    { id: "3", mes: 9, fecha: "2026-09-12" },
    { id: "4", mes: 5, fecha: "2024-05-01", eventoId: "madre" },
  ];
  const r = facturasParaEvento({ evento: { id: "madre", mes: 4 }, gastos });
  expect(r.map((g) => g.id)).toEqual(["4", "1", "3"]);
  expect(r.find((g) => g.id === "1").sugerida).toBe(true);
  expect(r.find((g) => g.id === "3").sugerida).toBe(false);
});
test("copiar de otro año trae solo los que faltan y ajusta el valor", () => {
  const eventos = [ev("a", "Mujer", 2, "fijo", 5200000, 2026), ev("b", "Ya está", 3, "fijo", 100, 2026)];
  eventos[1].valores["2027"] = { tipo: "fijo", valor: 9000000 };
  const r = copiarEventosDeAnio({ eventos, desde: 2026, hasta: 2027, ajuste: 5 });
  expect(r).toHaveLength(1);
  expect(r[0].valores["2027"]).toEqual({ tipo: "fijo", valor: 5460000 });
  expect(r[0].valores["2026"].valor).toBe(5200000);
});
test("numeroEntero lee «5.200.000» y texto vacío", () => {
  expect(numeroEntero("5.200.000")).toBe(5200000);
  expect(numeroEntero("")).toBe(0);
});

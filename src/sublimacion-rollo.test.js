// Sublimación rollo a rollo registrada por ENTRADA (zona-calor-rollo.js en la pantalla; functions/sublimacion-busint.js en la auditoría).
import { esProcesoRollo, esProcesoCalandrar, precioCalandrarAtlas, procesoBusintDe, registradoPorEntrada, saldoDeEntrada, saldosEntradasRollo } from "./zona-calor-rollo";
import { produccionDePersonas } from "./zona-calor-sublimacion";

const sub = require("../functions/sublimacion-busint");

const entradas = [
  { entrada: "29987", fecha: "2026-11-28", salida: "30318", metros: 76 },
  { entrada: "29977", fecha: "2026-11-27", salida: "30318", metros: 72 },
  { entrada: "29500", fecha: "2026-10-30", salida: "30001", metros: 50 },
];
const reg = (entradaBusint, cantidad, extra = {}) => ({ id: `r${entradaBusint}${cantidad}${Object.keys(extra).length}`, proceso: "SUBLIMACION ROLLO", entradaBusint, cantidad, fecha: "2026-11-28", trabajadorId: "v", ...extra });

describe("esProcesoRollo", () => {
  test.each([["SUBLIMACION ROLLO", true], ["Sublimación rollo a rollo", true], ["  sublimacion   rollo ", true], ["SUBLIMACION", false], ["BAJADA DE VINILO", false], ["", false], [null, false]])("%p → %p", (p, e) => {
    expect(esProcesoRollo(p)).toBe(e);
    expect(sub.esProcesoRollo(p)).toBe(e);
  });
});

describe("registrado y saldo por entrada", () => {
  const produccion = [reg("29987", 30), reg("29987", 20, { trabajadorId: "otra" }), reg("29977", 72), { id: "x", proceso: "SUBLIMACION", entradaBusint: "29987", cantidad: 500 }, { id: "y", proceso: "SUBLIMACION ROLLO", cantidad: 9 }];
  test("suma todas las personas, solo del proceso rollo y con entrada", () => {
    const m = registradoPorEntrada(produccion);
    expect(m.get("29987")).toBe(50);
    expect(m.get("29977")).toBe(72);
    expect(m.size).toBe(2);
  });
  test("el saldo descuenta lo registrado y puede dejar fuera un registro (para editarlo)", () => {
    expect(saldoDeEntrada(entradas, "29987", produccion)).toBe(26);
    expect(saldoDeEntrada(entradas, 29987, produccion, produccion[0].id)).toBe(56);
    expect(saldoDeEntrada(entradas, "29977", produccion)).toBe(0);
  });
  test("una entrada que Busint no trae no tiene saldo", () => { expect(saldoDeEntrada(entradas, "1", produccion)).toBeNull(); });
});

describe("saldosEntradasRollo", () => {
  test("estado de cada entrada del mes, de la más nueva a la más vieja", () => {
    const r = saldosEntradasRollo({ entradas, mm: "2026-11", produccion: [reg("29987", 30), reg("29977", 72)] });
    expect(r.lista.map((x) => [x.entrada, x.estado, x.saldo])).toEqual([["29987", "parcial", 46], ["29977", "completa", 0]]);
    expect(r.totales).toEqual({ metros: 148, registrado: 102, pendiente: 46 });
    expect(r.pendientes.map((x) => x.entrada)).toEqual(["29987"]);
  });
  test("sin registros todo sale sin registrar", () => {
    const r = saldosEntradasRollo({ entradas, mm: "2026-11", produccion: [] });
    expect(r.lista.every((x) => x.estado === "sin_registrar")).toBe(true);
    expect(r.totales.pendiente).toBe(148);
  });
  test("lo registrado de más (Busint bajó la entrada) sale como excedida", () => {
    const r = saldosEntradasRollo({ entradas, mm: "2026-11", produccion: [reg("29977", 80)] });
    expect(r.excedidas.map((x) => [x.entrada, x.saldo])).toEqual([["29977", -8]]);
  });
  test("un registro del mes con una entrada que Busint no trae sale como huérfano", () => {
    const r = saldosEntradasRollo({ entradas, mm: "2026-11", produccion: [reg("99999", 10)] });
    expect(r.huerfanos).toEqual([{ entrada: "99999", registrado: 10 }]);
  });
  test("sin mes trae todas las entradas", () => { expect(saldosEntradasRollo({ entradas, produccion: [] }).lista).toHaveLength(3); });
  test("tolera datos vacíos", () => { expect(saldosEntradasRollo({}).lista).toEqual([]); });
});

describe("entradasParaRegistro (functions/sublimacion-busint.js)", () => {
  const crudas = [
    { numero: "29987", fecha: "2026-11-28", salida: "30318", codcomp: "183", metros: 76, sublimada: true },
    { numero: "29987", fecha: "2026-11-28", salida: "30318", codcomp: "183", metros: 4, sublimada: true },
    { numero: "29988", fecha: "2026-11-28", salida: "30318", codcomp: "183", metros: 10, sublimada: false },
    { numero: "29000", fecha: "2026-09-01", salida: "0", codcomp: "183", metros: 10, sublimada: true },
    { numero: "29990", fecha: "", salida: "0", codcomp: "183", metros: 10, sublimada: true },
    { numero: "29977", fecha: "2026-11-27", salida: "0", codcomp: "183", metros: 72, sublimada: true },
  ];
  test("une las líneas de una entrada, deja solo las sublimadas con fecha y desde octubre, de la más nueva a la más vieja", () => {
    expect(sub.entradasParaRegistro(crudas)).toEqual([
      { entrada: "29987", fecha: "2026-11-28", salida: "30318", metros: 80, cobro: null },
      { entrada: "29977", fecha: "2026-11-27", salida: "", metros: 72, cobro: null },
    ]);
  });
  test("tolera vacío", () => { expect(sub.entradasParaRegistro(null)).toEqual([]); });
});

describe("auditoriaRollo (por entrada, solo metros)", () => {
  const ent = [{ entrada: "29987", fecha: "2026-11-28", salida: "30318", metros: 80 }, { entrada: "29977", fecha: "2026-11-27", salida: "", metros: 72 }, { entrada: "29500", fecha: "2026-10-30", salida: "", metros: 50 }];
  test("falta registrar: entrada del mes sin nada o con menos metros", () => {
    const d = sub.auditoriaRollo({ entradas: ent, mes: "2026-11", produccion: [reg("29977", 72), reg("29987", 30)] });
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ numLote: "Entrada 29987", proceso: "SUBLIMACION ROLLO", entradaBusint: 80, registradoNomina: 30, diferencia: 50, tipo: "falta_registrar", soloMetros: true, diferenciaValor: 0, entradaBusintValor: 0 });
  });
  test("todo cuadrado no da diferencias, ni compara valor", () => {
    expect(sub.auditoriaRollo({ entradas: ent, mes: "2026-11", produccion: [reg("29977", 72, { total: 50400 }), reg("29987", 80, { total: 1 })] })).toEqual([]);
  });
  test("sobre-registrado cuando Nómina tiene más metros que la entrada", () => {
    const d = sub.auditoriaRollo({ entradas: ent, mes: "2026-11", produccion: [reg("29977", 72), reg("29987", 85)] });
    expect(d[0]).toMatchObject({ numLote: "Entrada 29987", tipo: "sobre_registrado", diferencia: -5 });
  });
  test("sin entrada en Busint cuando se registró una entrada que no existe", () => {
    const d = sub.auditoriaRollo({ entradas: ent, mes: "2026-11", produccion: [reg("29977", 72), reg("29987", 80), reg("11111", 7)] });
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ numLote: "Entrada 11111", tipo: "sin_entrada_busint", entradaBusint: 0, registradoNomina: 7 });
  });
  test("un registro del mes sobre una entrada de otro mes se compara con todo lo registrado de esa entrada", () => {
    const d = sub.auditoriaRollo({ entradas: ent, mes: "2026-11", produccion: [reg("29977", 72), reg("29987", 80), reg("29500", 20, { fecha: "2026-11-02" })] });
    expect(d[0]).toMatchObject({ numLote: "Entrada 29500", tipo: "falta_registrar", diferencia: 30 });
  });
  test("las piezas («SUBLIMACION» a secas) no cuentan como rollo", () => {
    const d = sub.auditoriaRollo({ entradas: ent, mes: "2026-11", produccion: [{ id: "p", proceso: "SUBLIMACION", entradaBusint: "29987", cantidad: 80, fecha: "2026-11-28" }] });
    expect(d.find((x) => x.numLote === "Entrada 29987").tipo).toBe("falta_registrar");
  });
});

describe("tarjeta de la persona: rollo cuenta como metros, piezas como otro proceso", () => {
  const base = { personas: [{ id: "v", nombre: "VICTOR", sueldoDia: 100000 }], mm: "2026-11", metrosBusint: 400.5, manoEstandarMetro: 700, diasMes: 20, diasPasados: 20 };
  test("«SUBLIMACION» (piezas) no entra a los metros y va en otros procesos a su valor", () => {
    const [p] = produccionDePersonas({ ...base, produccion: [{ trabajadorId: "v", fecha: "2026-11-05", proceso: "SUBLIMACION", cantidad: 500, precioReal: 3350, total: 1675000 }] });
    expect(p.fuenteSublimacion).toBe("busint");
    expect(p.sublimacion.metros).toBe(400.5);
    expect(p.otros).toEqual([{ proceso: "SUBLIMACION", registros: 1, cantidad: 500, valor: 1675000 }]);
  });
  test("«SUBLIMACION ROLLO» sí usa los registros como metros a $700", () => {
    const [p] = produccionDePersonas({ ...base, produccion: [{ trabajadorId: "v", fecha: "2026-11-05", proceso: "SUBLIMACION ROLLO", cantidad: 76, precioReal: 700, total: 53200 }] });
    expect(p.fuenteSublimacion).toBe("registros");
    expect(p.sublimacion).toEqual({ metros: 76, valor: 53200 });
  });
  test("una persona asignada por la encargada (no está en Sublimación en su ficha) sale marcada", () => {
    const r = produccionDePersonas({ ...base, personas: [...base.personas, { id: "z", nombre: "OTRA", sueldoDia: 50000, extra: true }], produccion: [{ trabajadorId: "z", fecha: "2026-11-05", proceso: "SUBLIMACION ROLLO", cantidad: 10, precioReal: 700, total: 7000 }] });
    expect(r.map((x) => [x.id, x.extra, x.sublimacion.metros])).toEqual([["v", false, 0], ["z", true, 10]]);
  });
});

describe("CALANDRAR (sublimación pieza a pieza): Nómina «CALANDRAR» ↔ Busint «SUBLIMACION»", () => {
  test.each([["CALANDRAR", true], ["Calandrar", true], ["  calandrar ", true], ["SUBLIMACION", false], ["SUBLIMACION ROLLO", false], ["", false], [null, false]])("esProcesoCalandrar %p → %p", (p, e) => {
    expect(esProcesoCalandrar(p)).toBe(e);
    expect(sub.esProcesoCalandrar(p)).toBe(e);
  });
  test("el nombre que Busint conoce: CALANDRAR → SUBLIMACION, los demás igual", () => {
    expect(procesoBusintDe("CALANDRAR")).toBe("SUBLIMACION");
    expect(procesoBusintDe("BAJADA DE VINILO")).toBe("BAJADA DE VINILO");
    expect(procesoBusintDe("SUBLIMACION ROLLO")).toBe("SUBLIMACION ROLLO");
  });
  test("conAliasCalandrar copia cada «SUBLIMACION» como «CALANDRAR» solo en cantidad y deja lo demás intacto", () => {
    const base = [
      { numLote: "7603", proceso: "SUBLIMACION", primera: "2026-11-18", ultima: "2026-11-18", total: 2040, valorTotal: 1734000 },
      { numLote: "7603", proceso: "BAJADA DE VINILO", primera: "2026-11-18", ultima: "2026-11-18", total: 396, valorTotal: 154440 },
    ];
    const r = sub.conAliasCalandrar(base);
    expect(r).toHaveLength(3);
    expect(r.slice(0, 2)).toEqual(base);
    expect(r[2]).toMatchObject({ numLote: "7603", proceso: "CALANDRAR", total: 2040, valorTotal: 0, soloCantidad: true });
  });
  test("conAliasCalandrar tolera vacío", () => { expect(sub.conAliasCalandrar(null)).toEqual([]); });
});

describe("precio máximo de CALANDRAR calculado en ATLAS (cuando la ficha de Busint no trae el insumo)", () => {
  const datos = { metros: 0.45, tarifaBase: 1400, tarifas: [{ desde: "2026-12-01", valor: 1600 }, { desde: "2026-06-01", valor: 1200 }] };
  test("metros de papel × tarifa de pieza a pieza del mes del registro, redondeado", () => {
    expect(precioCalandrarAtlas(datos, "2026-12-23")).toEqual({ precio: 720, metros: 0.45, tarifa: 1600, desde: "2026-12-01" });
    expect(precioCalandrarAtlas(datos, "2026-08-15")).toMatchObject({ precio: 540, tarifa: 1200, desde: "2026-06-01" });
  });
  test("sin cambios guardados que rijan ese mes usa la regla inicial ($1.400)", () => {
    expect(precioCalandrarAtlas(datos, "2026-03-10")).toEqual({ precio: 630, metros: 0.45, tarifa: 1400, desde: null });
    expect(precioCalandrarAtlas({ metros: 0.45, tarifaBase: 1400, tarifas: [] }, "2026-12-23").precio).toBe(630);
  });
  test("sin metros de papel o sin tarifa no hay precio (sigue el aviso a Diseño)", () => {
    expect(precioCalandrarAtlas(null, "2026-12-23")).toBeNull();
    expect(precioCalandrarAtlas({ metros: 0, tarifaBase: 1400, tarifas: [] }, "2026-12-23")).toBeNull();
    expect(precioCalandrarAtlas({ metros: 0.45, tarifaBase: 0, tarifas: [] }, "2026-12-23")).toBeNull();
  });
  test("la cuenta es la misma del registro automático (functions/sublimacion-automatica)", () => {
    const auto = require("../functions/sublimacion-automatica");
    const filas = [{ Ref: "UNI-04", Insumo: "SUBLIMATION PAPER", Cant: 0.45, ID: 1 }, { Ref: "UNI-04", Insumo: "BOTON", Cant: 4, ID: 2 }];
    const m = auto.metrosPapelPorReferencia(filas, (x) => String(x).replace(/[^A-Z0-9]/gi, "").toUpperCase()).get("UNI04");
    expect(m.metros).toBe(0.45);
    expect(precioCalandrarAtlas({ metros: m.metros, tarifaBase: 1400, tarifas: [] }, "2026-12-23").precio).toBe(Math.round(m.metros * 1400));
  });
});

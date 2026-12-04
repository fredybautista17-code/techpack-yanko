import { analizarPreciosCorte, planActualizarPreciosCorte, refsDeBusqueda } from "./corte-precios-revision-calculo";

const pedidos = [
  {
    id: "p1", numero: "1500",
    cortesRealizados: [
      { id: "c1", lote: "9001", ingresoCorte: 197 * 100, refs: [{ ref: "98-1182", total: 100, precio: 197 }] },
      { id: "c2", lote: "9002", ingresoCorte: 200 * 50 + 197 * 10, refs: [{ ref: "98-1182", total: 50, precio: 200 }, { ref: "98-4535", total: 10, precio: 197 }] },
    ],
  },
  { id: "p2", numero: "1501", cortesRealizados: [{ id: "c3", lote: "9003", ingresoCorte: 0, refs: [{ ref: "GM2008", total: 30, precio: 0 }] }] },
  { id: "p3", numero: "1502", cortesRealizados: [] },
];
const busint = new Map([["98-1182", 200], ["98-4535", 200]]);
const archivo = new Map([["GM2008", 120]]);

describe("revisión de precios de corte", () => {
  test("detecta cortes guardados con precio distinto al actual y calcula impacto", () => {
    const filas = analizarPreciosCorte({ pedidos, precioBusint: busint, precioArchivo: archivo });
    const f = filas.find((x) => x.ref === "98-1182");
    expect(f.estado).toBe("actualizar");
    expect(f.unidades).toBe(150);
    expect(f.unidadesDistintas).toBe(100);
    expect(f.impacto).toBe(300);
    expect(f.fuenteNuevo).toBe("Busint");
    expect(Math.round(f.promedio * 100) / 100).toBe(198);
    const g = filas.find((x) => x.ref === "GM2008");
    expect(g.fuenteNuevo).toBe("archivo");
    expect(g.impacto).toBe(30 * 120);
  });
  test("sin precio actual queda aparte y no se actualiza", () => {
    const filas = analizarPreciosCorte({ pedidos, precioBusint: new Map(), precioArchivo: new Map() });
    expect(filas.every((x) => x.estado === "sin_precio")).toBe(true);
  });
  test("referencia al día", () => {
    const filas = analizarPreciosCorte({ pedidos: [{ id: "x", cortesRealizados: [{ id: "c", refs: [{ ref: "A", total: 5, precio: 10 }] }] }], precioBusint: new Map([["A", 10]]) });
    expect(filas[0].estado).toBe("al_dia");
  });
  test("el plan cambia solo las referencias marcadas y recalcula ingresoCorte", () => {
    const plan = planActualizarPreciosCorte({ pedidos, refsMarcadas: new Set(["98-1182"]), precioNuevoPorRef: busint });
    expect(plan.pedidosActualizados).toBe(1);
    expect(plan.cortesActualizados).toBe(1);
    expect(plan.refsActualizadas).toBe(1);
    expect(plan.deltaIngreso).toBe(300);
    const c1 = plan.cambios[0].cortesRealizados[0];
    expect(c1.ingresoCorte).toBe(20000);
    expect(plan.cambios[0].cortesRealizados[1].refs[1].precio).toBe(197); // 98-4535 no marcada
  });
  test("mezcla de referencias en un corte recalcula el total completo", () => {
    const plan = planActualizarPreciosCorte({ pedidos, refsMarcadas: new Set(["98-4535"]), precioNuevoPorRef: busint });
    const c2 = plan.cambios[0].cortesRealizados[1];
    expect(c2.ingresoCorte).toBe(200 * 50 + 200 * 10);
    expect(plan.deltaIngreso).toBe(30);
  });
  test("buscador acepta varias referencias", () => {
    expect(refsDeBusqueda("98-1182  98-4535")).toEqual(["981182", "984535"]);
    expect(refsDeBusqueda("98-1182, 98-4535")).toEqual(["981182", "984535"]);
    expect(refsDeBusqueda("")).toEqual([]);
  });
});

import { analizarIngresosDesfasados, planCorregirIngresosCorte, aplicarCambiosAPedidos, fusionarCambios } from "./corte-precios-revision-calculo";

describe("ingreso desfasado de cortes", () => {
  // Caso real de Fredy: 644 unidades a $200 pero el ingreso guardado es de 576 unidades.
  const ped = [
    { id: "p1996", numero: "1996", cortesRealizados: [
      { id: "a", fecha: "2026-12-02", totalUnidades: 644, ingresoCorte: 115200, refs: [{ ref: "981182", total: 644, precio: 200 }] },
      { id: "b", fecha: "2026-12-01", totalUnidades: 100, ingresoCorte: 20000, refs: [{ ref: "981182", total: 100, precio: 200 }] },
      { id: "c", fecha: "2026-12-01", totalUnidades: 90, ingresoCorte: 10000, refs: [{ ref: "X", total: 80, precio: 100 }] },
    ] },
  ];
  test("detecta el desfase y diferencia el caso corregible del que hay que revisar", () => {
    const f = analizarIngresosDesfasados({ pedidos: ped });
    expect(f).toHaveLength(2);
    const a = f.find((x) => x.corteId === "a");
    expect(a.estado).toBe("corregible");
    expect(a.diferencia).toBe(13600);
    expect(a.ingresoCalculado).toBe(128800);
    expect(f.find((x) => x.corteId === "c").estado).toBe("revisar");
  });
  test("corrige solo lo marcado y no toca los «revisar»", () => {
    const plan = planCorregirIngresosCorte({ pedidos: ped, clavesMarcadas: new Set(["p1996__a", "p1996__c"]) });
    expect(plan.cortesActualizados).toBe(1);
    expect(plan.deltaIngreso).toBe(13600);
    const cortes = plan.cambios[0].cortesRealizados;
    expect(cortes[0].ingresoCorte).toBe(128800);
    expect(cortes[2].ingresoCorte).toBe(10000);
  });
  test("aplicar y fusionar cambios", () => {
    const p1 = [{ pedidoId: "p1996", cortesRealizados: [{ id: "x" }] }, { pedidoId: "otro", cortesRealizados: [] }];
    const p2 = [{ pedidoId: "p1996", cortesRealizados: [{ id: "y" }] }];
    const f = fusionarCambios(p1, p2);
    expect(f).toHaveLength(2);
    expect(f.find((c) => c.pedidoId === "p1996").cortesRealizados[0].id).toBe("y");
    expect(aplicarCambiosAPedidos(ped, p2)[0].cortesRealizados[0].id).toBe("y");
  });
});

import { registroIvaCapsulas, precioCapsulaIva } from "./precio-capsula-iva";

const cot = (extra = {}) => ({ id: "c1", vinculo: { kind: "ref", id: "r1" }, versiones: [{ numero: 1, estado: "aprobada", v: { tasas: { iva: 0.19 } } }], precioAplicado: { valor: 14280, valorSinIva: 12000, version: 1, fecha: "2026-12-05" }, ...extra });

describe("precio de la cápsula sin y con IVA", () => {
  test("sin cotización: sin IVA tal cual y con IVA al 19 %", () => {
    expect(precioCapsulaIva(17855, undefined)).toEqual({ sinIva: 17855, conIva: 21247, tasa: 0.19, lleva: true, revisar: false });
  });
  test("usa la tasa de la cotización aplicada", () => {
    const r = registroIvaCapsulas([cot({ versiones: [{ numero: 1, estado: "aprobada", v: { tasas: { iva: 0.05 } } }] })]);
    expect(precioCapsulaIva(12000, r.get("ref:r1")).conIva).toBe(12600);
  });
  test("venta sin IVA (casilla desmarcada): no suma IVA", () => {
    const r = registroIvaCapsulas([cot({ versiones: [{ numero: 1, estado: "aprobada", v: { llevaIva: false } }] })]);
    expect(precioCapsulaIva(12000, r.get("ref:r1"))).toMatchObject({ conIva: 12000, lleva: false, revisar: false });
  });
  test("precio aplicado con IVA (antes del 1/12) y la referencia aún lo tiene: revisar", () => {
    const r = registroIvaCapsulas([cot({ precioAplicado: { valor: 14280, version: 1, fecha: "2026-11-20" } })]);
    expect(precioCapsulaIva(14280, r.get("ref:r1")).revisar).toBe(true);
    expect(precioCapsulaIva(12000, r.get("ref:r1")).revisar).toBe(false); // ya la cambiaron a sin IVA
  });
  test("aplicada sin IVA o ya corregida: no se marca; eliminadas y sin vínculo se ignoran", () => {
    expect(registroIvaCapsulas([cot()]).get("ref:r1").conIvaAplicado).toBeNull();
    expect(registroIvaCapsulas([cot({ precioAplicado: { valor: 14280, version: 1, sinIvaCorregido: true } })]).get("ref:r1").conIvaAplicado).toBeNull();
    expect(registroIvaCapsulas([cot({ eliminado: true }), cot({ vinculo: null })]).size).toBe(0);
  });
});

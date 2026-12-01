// (2026-11-30, a pedido de Fredy) REGLAS Y PRECIOS EDITABLES de Zona Calor (Sublimación rollo a rollo). Antes eran números fijos en el código; ahora se guardan en
// Firestore (zona_calor_reglas, id = AAAA-MM-01) con un mes de vigencia: cada mes usa las reglas del último cambio hasta ese mes, así un cambio nuevo no recalcula el
// pasado. Sin ningún cambio guardado rigen los valores iniciales (REGLAS_BASE, tomados del Excel «Costo actualizado de insumos sublimación»).
// Funciones PURAS. El servidor valida con functions/zona-calor-reglas.js (mismos campos y límites; una prueba los compara).

export const CAMPOS_REGLAS = [
  { k: "precioCobro", grupo: "cobro", nombre: "Precio que se cobra por metro", desc: "Valor P que Busint usa en la salida a planta. Es lo que «produce» cada metro sublimado.", unidad: "$/m", min: 0, max: 100000, decimales: 0 },
  { k: "manoObraMetro", grupo: "estandar", nombre: "Mano de obra del operador por metro", desc: "Parte del precio que corresponde al operador (Excel de costos). Con ella se mide cuánto «vale» su trabajo frente a su sueldo.", unidad: "$/m", min: 0, max: 100000, decimales: 0 },
  { k: "manoObraMetroPieza", grupo: "pieza", nombre: "Mano de obra del operador por metro (pieza a pieza)", desc: "En pieza a pieza el operador imprime y plancha cada pieza, por eso vale más que en rollo. La mano de obra de cada pieza = metros de papel de la ficha × este valor; es lo que Nómina acredita automáticamente.", unidad: "$/m", min: 0, max: 100000, decimales: 0 },
  { k: "otrosMetroPieza", grupo: "pieza", nombre: "Otros costos fijos por metro (pieza a pieza)", desc: "Luz de impresión + papel marrón + diseño + luz de sublimación de pieza a pieza, por metro de papel (Excel de costos). Con papel y tinta reales da el costo real de la pieza.", unidad: "$/m", min: 0, max: 100000, decimales: 0 },
  { k: "luzImpresion", grupo: "estandar", nombre: "Luz de impresión", desc: "Energía de la impresora por metro.", unidad: "$/m", min: 0, max: 100000, decimales: 0 },
  { k: "papelMarron", grupo: "estandar", nombre: "Papel de reciclaje (marrón)", desc: "Papel de reciclaje (marrón) que protege la tela en la calandra, por metro. No viene en la factura de ESS.", unidad: "$/m", min: 0, max: 100000, decimales: 0 },
  { k: "diseno", grupo: "estandar", nombre: "Diseño", desc: "Costo de diseño por metro.", unidad: "$/m", min: 0, max: 100000, decimales: 0 },
  { k: "luzSublimacion", grupo: "estandar", nombre: "Luz de sublimación", desc: "Energía de la calandra por metro.", unidad: "$/m", min: 0, max: 100000, decimales: 0 },
  { k: "litrosTintaPorMetro", grupo: "insumos", nombre: "Tinta por metro de papel", desc: "Litros de tinta (suma de los 4 colores) por cada metro de papel. 0,01 = 2 rollos de 200 m gastan 4 L; 0,0067 = 600 m con 4 L.", unidad: "L/m", min: 0, max: 1, decimales: 4 },
  { k: "estandarEncargadaMetro", grupo: "estandar", nombre: "Estándar de la encargada", desc: "Costo por metro de su hoja de Excel, solo para comparar con el costo real.", unidad: "$/m", min: 0, max: 100000, decimales: 0 },
  { k: "ivaRepuestosPct", grupo: "insumos", nombre: "IVA incluido en los repuestos", desc: "Solo se usa si Busint no trae la base sin IVA de la factura REPCA: al total de Busint se le quita este porcentaje de IVA.", unidad: "%", min: 0, max: 100, decimales: 2 },
  { k: "diasAlertaSinRegresar", grupo: "alertas", nombre: "Alerta «sin regresar»", desc: "Días que puede estar la tela en la planta antes de avisar que no ha regresado.", unidad: "días", min: 1, max: 365, decimales: 0 },
];

export const GRUPOS_REGLAS = [
  { id: "cobro", titulo: "Lo que se cobra" },
  { id: "estandar", titulo: "Costo estándar por metro (Excel de costos)" },
  { id: "pieza", titulo: "Pieza a pieza (por metro de papel de la ficha)" },
  { id: "insumos", titulo: "Consumo de insumos" },
  { id: "alertas", titulo: "Alertas" },
];

export const REGLAS_BASE = {
  precioCobro: 3500,
  manoObraMetro: 700,
  manoObraMetroPieza: 1400,
  otrosMetroPieza: 1000,
  luzImpresion: 200,
  papelMarron: 10,
  diseno: 100,
  luzSublimacion: 200,
  litrosTintaPorMetro: 0.01,
  estandarEncargadaMetro: 3140,
  diasAlertaSinRegresar: 30,
  ivaRepuestosPct: 19,
};

export const PERMISO_EDITAR_REGLAS = "zona_calor_editar_reglas";

const NUM = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// Lee un número como lo escribe una persona: 3500, 3.500, 1.200,5, 0,0067, $ 700. Devuelve null si no es un número.
export function leerNumero(texto) {
  if (typeof texto === "number") return Number.isFinite(texto) ? texto : null;
  let s = String(texto ?? "").replace(/[$\s]/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else if (s.includes(",")) s = s.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^-?\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Valida lo que se escribió en el formulario (texto por campo). Devuelve { reglas, errores: { campo: mensaje } }.
export function validarFormulario(valores) {
  const reglas = {};
  const errores = {};
  CAMPOS_REGLAS.forEach((c) => {
    const n = leerNumero(valores?.[c.k]);
    if (n === null) { errores[c.k] = "Escribe un número."; return; }
    if (n < c.min || n > c.max) { errores[c.k] = `Debe estar entre ${c.min.toLocaleString("es-CO")} y ${c.max.toLocaleString("es-CO")}.`; return; }
    const f = 10 ** c.decimales;
    reglas[c.k] = Math.round(n * f) / f;
  });
  return { reglas, errores };
}

// Reglas que rigen un mes ("AAAA-MM"): las del último cambio con vigencia hasta ese mes; sin cambios, las iniciales. historial = [{ desde: "AAAA-MM-01", reglas }].
export function reglasDeMes(historial, mm) {
  const tope = `${String(mm).slice(0, 7)}-01`;
  const lista = (historial || []).filter((h) => h && /^\d{4}-\d{2}-\d{2}$/.test(String(h.desde || "")) && h.reglas && h.desde <= tope).sort((a, b) => b.desde.localeCompare(a.desde));
  const h = lista[0] || null;
  const reglas = { ...REGLAS_BASE };
  if (h) CAMPOS_REGLAS.forEach((c) => { const v = Number(h.reglas[c.k]); if (Number.isFinite(v)) reglas[c.k] = v; });
  return { reglas, desde: h ? h.desde : null, guardadoPor: h?.guardadoPor || "", guardadoEn: h?.guardadoEn || "", nota: h?.nota || "" };
}

// Costos del Excel que no son papel ni tinta ni operador: luz de impresión + papel marrón + diseño + luz de sublimación, por metro.
export const otrosPorMetro = (r) => NUM(r?.luzImpresion) + NUM(r?.papelMarron) + NUM(r?.diseno) + NUM(r?.luzSublimacion);

// Costo estándar por metro con los precios de las facturas (sin IVA, neto de descuento): papel + tinta + otros + operador.
export function costoEstandarMetro(r, precios) {
  const papel = NUM(precios?.papel?.precio);
  const tinta = NUM(precios?.tinta?.precio) * NUM(r?.litrosTintaPorMetro);
  const otros = otrosPorMetro(r);
  const mano = NUM(r?.manoObraMetro);
  return { papel, tinta, insumos: papel + tinta, otros, mano, total: papel + tinta + otros + mano, faltaFactura: !precios?.papel || !precios?.tinta, margen: NUM(r?.precioCobro) - (papel + tinta + otros + mano) };
}

// Qué campos cambiaron entre dos juegos de reglas: [{ k, nombre, antes, despues, unidad }].
export function cambiosEntre(antes, despues) {
  return CAMPOS_REGLAS.filter((c) => NUM(antes?.[c.k]) !== NUM(despues?.[c.k])).map((c) => ({ k: c.k, nombre: c.nombre, antes: NUM(antes?.[c.k]), despues: NUM(despues?.[c.k]), unidad: c.unidad }));
}

// Historial para mostrar: de lo más nuevo a lo más viejo, cada fila con lo que cambió respecto al cambio anterior (o a los valores iniciales).
export function historialConCambios(historial) {
  const orden = (historial || []).filter((h) => h && h.desde && h.reglas).sort((a, b) => a.desde.localeCompare(b.desde));
  let previo = REGLAS_BASE;
  const filas = orden.map((h) => {
    const reglas = { ...REGLAS_BASE, ...h.reglas };
    const fila = { ...h, reglas, cambios: cambiosEntre(previo, reglas) };
    previo = reglas;
    return fila;
  });
  return filas.reverse();
}

// Formato de un valor de una regla según su unidad.
export function formatoRegla(c, v) {
  const n = NUM(v);
  if (c.unidad === "$/m") return `$${Math.round(n).toLocaleString("es-CO")}`;
  if (c.unidad === "%") return `${String(Math.round(n * 100) / 100).replace(".", ",")} %`;
  if (c.unidad === "L/m") return `${String(Math.round(n * 10000) / 10000).replace(".", ",")} L/m`;
  return `${n.toLocaleString("es-CO")} ${c.unidad}`;
}

// ─── REDISEÑO DE «REGLAS Y PRECIOS» (2026-12-01, a pedido de Fredy) ─────────────────────────────────────────────────────────────────────────────
// La pantalla muestra primero lo que HACEN las reglas (la cuenta de un metro en rollo a rollo y en pieza a pieza, con el margen frente a lo que cobra Busint) y
// debajo las reglas agrupadas por lo que miden. Todo se recalcula al escribir, antes de guardar.
export const GRUPOS_PANTALLA = [
  { id: "rollo", titulo: "Rollo a rollo", sub: "Lo que se cobra y el costo estándar por metro", campos: ["precioCobro", "manoObraMetro", "luzImpresion", "papelMarron", "diseno", "luzSublimacion", "estandarEncargadaMetro"] },
  { id: "pieza", titulo: "Pieza a pieza", sub: "Por cada metro de papel que la ficha de Busint asigna a la pieza", campos: ["manoObraMetroPieza", "otrosMetroPieza"] },
  { id: "insumos", titulo: "Insumos y alertas", sub: "Consumos y avisos", campos: ["litrosTintaPorMetro", "ivaRepuestosPct", "diasAlertaSinRegresar"] },
];

// Cuenta de un metro de papel en pieza a pieza: papel + tinta (facturas) + otros fijos + mano de obra del operador.
export function cuentaPieza(r, precios) {
  const papel = NUM(precios?.papel?.precio);
  const tinta = NUM(precios?.tinta?.precio) * NUM(r?.litrosTintaPorMetro);
  const otros = NUM(r?.otrosMetroPieza);
  const mano = NUM(r?.manoObraMetroPieza);
  return { papel, tinta, otros, mano, total: papel + tinta + otros + mano, faltaFactura: !precios?.papel || !precios?.tinta };
}

// Margen por referencia con las piezas que ya trajo Busint: toma el lote más reciente de cada referencia (metros por pieza de la ficha y lo que cobra Busint por pieza).
// Devuelve [{ ref, metrosPorPieza, mano, costo, cobro, margen }], de la referencia con lote más reciente a la más antigua, máximo `tope`.
export function margenPorReferencia(lotes, cuenta, tope = 8) {
  const ultimo = new Map();
  (lotes || []).forEach((l) => {
    const ref = String(l?.ref || "").trim();
    const m = NUM(l?.metrosPorPieza);
    if (!ref || m <= 0 || NUM(l?.cobro) <= 0) return;
    const prev = ultimo.get(ref);
    if (!prev || String(l.fecha || "") > String(prev.fecha || "")) ultimo.set(ref, l);
  });
  return [...ultimo.values()]
    .sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || "")) || String(a.ref).localeCompare(String(b.ref)))
    .slice(0, tope)
    .map((l) => {
      const m = NUM(l.metrosPorPieza);
      const costo = Math.round(m * NUM(cuenta?.total));
      const cobro = Math.round(NUM(l.cobro));
      return { ref: String(l.ref).trim(), metrosPorPieza: m, mano: Math.round(m * NUM(cuenta?.mano)), costo, cobro, margen: cobro - costo };
    });
}

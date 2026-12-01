// (2026-11-30, a pedido de Fredy) Reglas y precios editables de Zona Calor (Sublimación rollo a rollo): los valores con los que se calcula el costo.
// Esta es la copia del SERVIDOR (valida lo que llega de la pantalla antes de guardar). La pantalla usa src/zona-calor-reglas.js con los mismos campos y límites;
// si cambia uno, cambia el otro (hay una prueba que los compara).
// Se guardan por MES de vigencia (zona_calor_reglas, id = AAAA-MM-01): cada mes usa las reglas del último cambio hasta ese mes, así un cambio nuevo no recalcula el pasado.

const CAMPOS = {
  precioCobro: { min: 0, max: 100000, decimales: 0, nombre: "Precio que se cobra por metro" },
  manoObraMetro: { min: 0, max: 100000, decimales: 0, nombre: "Mano de obra del operador por metro" },
  manoObraMetroPieza: { min: 0, max: 100000, decimales: 0, nombre: "Mano de obra del operador por metro (pieza a pieza)" },
  otrosMetroPieza: { min: 0, max: 100000, decimales: 0, nombre: "Otros costos fijos por metro (pieza a pieza)" },
  luzImpresion: { min: 0, max: 100000, decimales: 0, nombre: "Luz de impresión por metro" },
  papelMarron: { min: 0, max: 100000, decimales: 0, nombre: "Papel marrón por metro" },
  diseno: { min: 0, max: 100000, decimales: 0, nombre: "Diseño por metro" },
  luzSublimacion: { min: 0, max: 100000, decimales: 0, nombre: "Luz de sublimación por metro" },
  litrosTintaPorMetro: { min: 0, max: 1, decimales: 4, nombre: "Litros de tinta por metro" },
  estandarEncargadaMetro: { min: 0, max: 100000, decimales: 0, nombre: "Estándar de la encargada por metro" },
  diasAlertaSinRegresar: { min: 1, max: 365, decimales: 0, nombre: "Días para la alerta «sin regresar»" },
  ivaRepuestosPct: { min: 0, max: 100, decimales: 2, nombre: "IVA incluido en los repuestos" },
};

const REGLAS_BASE = {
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

// Valida y limpia las reglas que llegan. Devuelve { reglas } o { error }.
function validarReglas(entrada) {
  const e = entrada && typeof entrada === "object" ? entrada : {};
  const reglas = {};
  for (const [k, c] of Object.entries(CAMPOS)) {
    const v = Number(e[k]);
    if (e[k] === undefined || e[k] === null || e[k] === "" || !Number.isFinite(v)) return { error: `Falta un número válido en «${c.nombre}».` };
    if (v < c.min || v > c.max) return { error: `«${c.nombre}» debe estar entre ${c.min} y ${c.max}.` };
    const f = 10 ** c.decimales;
    reglas[k] = Math.round(v * f) / f;
  }
  return { reglas };
}

// «AAAA-MM» (mes desde el que rige) → id del documento «AAAA-MM-01». null si no es válido o es anterior a 2026.
function desdeDeMes(mes) {
  const m = String(mes || "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m) || m < "2026-01" || m > "2100-12") return null;
  return `${m}-01`;
}

// Reglas que rigen un mes ("AAAA-MM" o fecha AAAA-MM-DD): las del último cambio con vigencia hasta ese mes; sin cambios, las iniciales. historial = [{ desde: "AAAA-MM-01", reglas }].
// Misma lógica que reglasDeMes de src/zona-calor-reglas.js (la usa el registro automático de Nómina; mantener igual si cambia).
function reglasDeMes(historial, mm) {
  const tope = `${String(mm).slice(0, 7)}-01`;
  const lista = (historial || []).filter((h) => h && /^\d{4}-\d{2}-\d{2}$/.test(String(h.desde || "")) && h.reglas && h.desde <= tope).sort((a, b) => b.desde.localeCompare(a.desde));
  const h = lista[0] || null;
  const reglas = { ...REGLAS_BASE };
  if (h) Object.keys(CAMPOS).forEach((k) => { const v = Number(h.reglas[k]); if (Number.isFinite(v)) reglas[k] = v; });
  return reglas;
}

module.exports = { CAMPOS, REGLAS_BASE, validarReglas, desdeDeMes, reglasDeMes };

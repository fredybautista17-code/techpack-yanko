"use strict";
// Diagnóstico del inventario de una tela en Busint (2026-12-07, a pedido de Fredy): «en el inventario de ATLAS sale que tenemos NEGRO, pero no hay».
// ATLAS lee el inventario de la tabla "estandar componentes prod" (ICant; metros lineales = 2 × ICant). Esa tabla guarda el saldo hasta la última
// entrada o ajuste y puede no descontar los cortes posteriores, que el kardex de Busint sí descuenta. Este cálculo puro (sin Firebase, probado con node)
// cruza tres tablas de la API de Busint y compara:
//   - "estandar componentes prod": la fila de la tela (Codcomp, Componente, Color, ICant, Ufecha…)
//   - "orden produccion detalles telas": lo cortado por lote (NumLote, Codcomp, Largo, Ncapas, Ajuste) → metros = Largo × Ncapas + Ajuste
//   - "orden produccion": la fecha de corte del lote (NumLote, FechaCorte) cuando la fila de corte no trae fecha
// Las filas llegan «limpias» (fechas ya en «aaaa-mm-dd»). No cambia ningún dato: solo lee y compara.

function sinTildes(s) { return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, ""); }
const norm = (s) => sinTildes(s).toUpperCase().replace(/\s+/g, " ").trim();
const redondear = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

function num(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(/\s/g, "");
  if (!s) return null;
  const limpio = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}
function valor(f, candidatos) {
  const ks = Object.keys(f || {});
  for (const c of candidatos) {
    const k = ks.find((x) => x.toLowerCase() === c.toLowerCase());
    if (k !== undefined && f[k] !== undefined && f[k] !== null && f[k] !== "") return f[k];
  }
  return undefined;
}
const codigo = (v) => String(v ?? "").trim().replace(/\.0+$/, "");
const soloFecha = (v) => { const m = String(v ?? "").match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : ""; };

// filas de «estandar componentes prod» que son la tela buscada: por Codcomp exacto, o por texto del nombre (contiene) y color (contiene).
function filasDeLaTela(filasInventario, { codcomp = "", texto = "", color = "" } = {}) {
  const cod = codigo(codcomp), t = norm(texto), c = norm(color);
  return (filasInventario || []).filter((f) => {
    const esTela = String(valor(f, ["Telas"]) ?? "").trim().toUpperCase() === "T";
    if (!esTela) return false;
    if (cod) return codigo(valor(f, ["Codcomp"])) === cod;
    const nombre = norm(valor(f, ["Componente"]));
    const col = norm(valor(f, ["Color"]));
    return (!t || nombre.includes(t)) && (!c || col.includes(c)) && (t || c);
  });
}

// buscar: { codcomp, texto, color, saldoKardex }. Devuelve { telas: [...], columnasCorte, columnaFechaCorte, avisos }.
function armarDiagnosticoInventarioTela({ filasInventario, filasCortes, filasOrden, buscar }) {
  const b = buscar || {};
  const saldoKardex = num(b.saldoKardex);
  const encontradas = filasDeLaTela(filasInventario, b);
  const avisos = [];
  if (!encontradas.length) {
    return { telas: [], columnasCorte: [], columnaFechaCorte: null, avisos: ["No encontré esa tela en el inventario de Busint. Prueba con otra parte del nombre, el color o el código (Codcomp)."] };
  }
  const fechaCorteDeLote = new Map();
  (filasOrden || []).forEach((f) => {
    const lote = codigo(valor(f, ["NumLote", "Numlote"]));
    const fecha = soloFecha(valor(f, ["FechaCorte", "Fecha corte"]));
    if (lote && fecha) fechaCorteDeLote.set(lote, fecha);
  });
  const muestra = (filasCortes || [])[0] || {};
  const columnasCorte = Object.keys(muestra);
  const colFecha = columnasCorte.find((k) => /^fecha/i.test(k) && (filasCortes || []).some((f) => soloFecha(f[k]))) || null;

  const telas = encontradas.map((f) => {
    const cod = codigo(valor(f, ["Codcomp"]));
    const icant = num(valor(f, ["ICant"])) ?? 0;
    const ancho = parseFloat(String(valor(f, ["Unidad", "UnidadT"]) ?? "").replace(",", ".")) || 0;
    const ml = icant * 2;
    const ufecha = soloFecha(valor(f, ["Ufecha"]));
    const fecha = soloFecha(valor(f, ["Fecha"]));
    const cortes = [];
    (filasCortes || []).forEach((r) => {
      if (codigo(valor(r, ["Codcomp"])) !== cod) return;
      const metros = (num(valor(r, ["Largo"])) || 0) * (num(valor(r, ["Ncapas"])) || 0) + (num(valor(r, ["Ajuste"])) || 0);
      if (!metros) return;
      const lote = codigo(valor(r, ["NumLote", "Numlote"]));
      const propia = colFecha ? soloFecha(r[colFecha]) : "";
      const fechaCorte = propia || fechaCorteDeLote.get(lote) || "";
      cortes.push({ lote, fecha: fechaCorte, metros: redondear(metros) });
    });
    cortes.sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)) || String(y.lote).localeCompare(String(x.lote)));
    const suma = (arr) => redondear(arr.reduce((s, x) => s + x.metros, 0));
    const base = ufecha || fecha;
    const despues = base ? cortes.filter((c) => c.fecha && c.fecha > base) : [];
    const mismoDia = base ? cortes.filter((c) => c.fecha && c.fecha === base) : [];
    const sinFecha = cortes.filter((c) => !c.fecha);
    const cortesDespues = suma(despues);
    const candidatos = [
      { clave: "icant", texto: "ICant tal cual", valor: redondear(icant) },
      { clave: "ml", texto: "Metros que muestra ATLAS (2 × ICant)", valor: redondear(ml) },
      { clave: "ml_menos_cortes", texto: "Metros de ATLAS menos los cortes posteriores a su fecha", valor: redondear(ml - cortesDespues) },
      { clave: "icant_menos_cortes", texto: "ICant menos los cortes posteriores", valor: redondear(icant - cortesDespues) },
    ];
    if (ancho > 0) candidatos.push({ clave: "m2", texto: "En m² (metros de ATLAS × ancho)", valor: redondear(ml * ancho) });
    if (saldoKardex !== null) candidatos.forEach((c) => { c.diferenciaConKardex = redondear(c.valor - saldoKardex); });
    const mejor = saldoKardex !== null ? [...candidatos].sort((x, y) => Math.abs(x.diferenciaConKardex) - Math.abs(y.diferenciaConKardex))[0] : null;
    if (!base) avisos.push(`La fila ${cod} no trae fecha del último movimiento (Ufecha): no puedo separar los cortes posteriores.`);
    if (sinFecha.length) avisos.push(`${sinFecha.length} corte(s) de la tela ${cod} no tienen fecha (ni en el detalle ni en «orden produccion»): no se cuentan como posteriores.`);
    return {
      codcomp: cod, componente: String(valor(f, ["Componente"]) ?? "").trim(), color: String(valor(f, ["Color"]) ?? "").trim(), ancho,
      icant: redondear(icant), ml: redondear(ml), itotal: num(valor(f, ["Itotal"])), icCant: num(valor(f, ["ICCant"])), icTotal: num(valor(f, ["ICtotal"])),
      activo: f.Activo !== false, fecha, ufecha, fechaBase: base,
      cortesTotal: { cantidad: cortes.length, metros: suma(cortes) },
      cortesDespuesDeLaFecha: { cantidad: despues.length, metros: cortesDespues },
      cortesElMismoDia: { cantidad: mismoDia.length, metros: suma(mismoDia) },
      cortesSinFecha: { cantidad: sinFecha.length, metros: suma(sinFecha) },
      saldoEstimado: redondear(ml - cortesDespues),
      candidatos, mejorCoincidencia: mejor ? { clave: mejor.clave, texto: mejor.texto, valor: mejor.valor, diferencia: mejor.diferenciaConKardex } : null,
      ultimosCortes: cortes.slice(0, 25),
    };
  });
  return { telas, columnasCorte, columnaFechaCorte: colFecha, avisos };
}

module.exports = { armarDiagnosticoInventarioTela, filasDeLaTela };

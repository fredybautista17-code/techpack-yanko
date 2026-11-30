// (2026-11-30, a pedido de Fredy) Comparación automática de una factura de insumos de Zona Calor (leída del PDF) contra TNS y Busint.
// Funciones PURAS (sin red): reciben las filas que ya trajo `compararFacturaInsumos` (functions/index.js) y devuelven el semáforo.
//  · TNS «Compras detalladas»: la factura viene como UNA línea (valorbase = subtotal, valoriva, retencion). Se compara el valor.
//  · Busint, metros: entrada de proveedor (bmp - entrada planta comp, Codcomp + Cant; cabecera bmp - entrada planta con la factura):
//    papel 2743 y PET film 2708 en metros. Las tintas y el papel protector no se registran en inventario: «solo en el PDF».
//  · Busint, valor: factura en CxP (cartera cxp-fact, concepto CISUB / CIDTF / CINSD) y entrada de proveedor especial (una línea «INSUMOS»).
// Estados: "ok" (cuadra), "diferencia" (se encontró pero no cuadra), "noEncontrada", "sinDatos" (no hay nada que comparar).

const CODIGO_PAPEL = "2743";
const CODIGO_FILM = "2708";

const num = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = Number(String(v ?? "").trim().replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const redondear = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
// «FC10CUC-49049», «CUC 49049» y «cuc49049» son la misma factura.
const claveTexto = (v) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
// NIT sin dígito de verificación: «900789248-0» → «900789248».
const nitBase = (v) => String(v ?? "").split("-")[0].replace(/[^0-9]/g, "");
const tolerancia = (valor, minimo = 10) => Math.max(minimo, Math.abs(Number(valor) || 0) * 0.0001);
const cerca = (a, b, minimo) => Math.abs(num(a) - num(b)) <= tolerancia(Math.max(Math.abs(num(a)), Math.abs(num(b))), minimo);

// ¿Este valor de una fila de TNS/Busint es el número de la factura? Termina igual (el sistema agrega prefijos como «FC10») y tiene 4+ caracteres.
function coincideFactura(valor, numeroFactura) {
  const a = claveTexto(valor);
  const b = claveTexto(numeroFactura);
  if (b.length < 4 || a.length < b.length) return false;
  return a === b || a.endsWith(b);
}

function item(campo, pdf, otro, minimo, nota) {
  const dif = redondear(num(otro) - num(pdf));
  return { campo, pdf: redondear(num(pdf)), otro: redondear(num(otro)), diferencia: dif, ok: cerca(pdf, otro, minimo), ...(nota ? { nota } : {}) };
}

// PDF vs TNS. filas = respuesta de /v2/inventario/Reportes/ComprasDetalladas (una fila por línea de la factura).
function compararConTns(factura, filas) {
  const lista = Array.isArray(filas) ? filas : [];
  const nit = nitBase(factura?.nit);
  const propias = lista.filter((f) => {
    if (!coincideFactura(f?.numfactura, factura?.numeroFactura)) return false;
    const nf = nitBase(f?.codtercero);
    return !nit || !nf || nf === nit;
  });
  if (!propias.length) return { estado: "noEncontrada", filasRevisadas: lista.length, mensaje: `TNS no trae la factura ${factura?.numeroFactura || ""} en esas fechas.` };
  const suma = (campo) => propias.reduce((s, f) => s + num(f?.[campo]), 0);
  const t = factura?.totales || {};
  const items = [
    item("Subtotal sin IVA", t.subtotal, suma("valorbase"), 10),
    item("IVA", t.iva, suma("valoriva"), 2, "TNS guarda centavos; el PDF redondea"),
    item("Retención en la fuente", t.retefuente, suma("retencion"), 2),
  ];
  const f0 = propias[0];
  return {
    estado: items.every((i) => i.ok) ? "ok" : "diferencia",
    items,
    numfactura: f0.numfactura,
    fecha: String(f0.fechafactu || "").slice(0, 10),
    tercero: f0.nomtercero,
    centroCostos: f0.centrocostos || "",
    lineasEnTns: propias.length,
    articulosEnTns: propias.map((f) => `${f.codarticulo} · ${f.descriparticulo}`).slice(0, 10),
    soloUnaLineaGenerica: propias.length === 1 && num(propias[0].cantidad) === 1 && (factura?.lineas || []).length > 1,
  };
}

// Metros de papel y de PET film que dice la factura (cantidad × metros por rollo). Solo las líneas en metros.
function metrosEsperados(factura) {
  const total = { papel: 0, film: 0 };
  (factura?.lineas || []).forEach((l) => {
    if (!(l?.tipo in total)) return;
    const m = l?.medida;
    if (!m || m.unidad !== "m" || !(num(m.porUnidad) > 0)) return;
    total[l.tipo] += num(l.cantidad) * num(m.porUnidad);
  });
  return { papel: redondear(total.papel), film: redondear(total.film) };
}

const columna = (fila, regex) => Object.keys(fila || {}).find((k) => regex.test(k));
const claveEntrada = (v) => String(v ?? "").trim().replace(/\.0+$/, "");

// PDF vs Busint (metros). entCab = «bmp - entrada planta» (cabecera con la factura), entComp = «bmp - entrada planta comp» (Codcomp, Cant, NumOC).
function compararMetrosBusint(factura, entCab, entComp, codigos = {}) {
  const cab = Array.isArray(entCab) ? entCab : [];
  const comp = Array.isArray(entComp) ? entComp : [];
  const esperado = metrosEsperados(factura);
  if (!esperado.papel && !esperado.film) return { estado: "sinDatos", mensaje: "La factura no trae papel ni PET film en metros." };
  const cabEncontradas = cab.filter((f) => Object.values(f || {}).some((v) => typeof v !== "object" && coincideFactura(v, factura?.numeroFactura)));
  if (!cabEncontradas.length) return { estado: "noEncontrada", mensaje: `No encontré en Busint una entrada de proveedor con la factura ${factura?.numeroFactura || ""}.`, esperado };
  const colEntCab = cabEncontradas[0] && (columna(cabEncontradas[0], /^(num)?entrada$/i) || columna(cabEncontradas[0], /entrada/i));
  const entradas = colEntCab ? [...new Set(cabEncontradas.map((f) => claveEntrada(f[colEntCab])).filter(Boolean))] : [];
  const colEntComp = comp[0] && (columna(comp[0], /^(num)?entrada$/i) || columna(comp[0], /entrada/i));
  const colCod = comp[0] && columna(comp[0], /^codcomp$/i);
  const colCant = comp[0] && columna(comp[0], /^cant$/i);
  if (!colEntComp || !colCod || !colCant || !entradas.length) {
    return { estado: "noEncontrada", mensaje: "Encontré la entrada pero no pude leer sus líneas (columnas distintas a las esperadas).", esperado, entradas };
  }
  const filas = comp.filter((f) => entradas.includes(claveEntrada(f[colEntComp])));
  const sumaCodigo = (cod) => redondear(filas.filter((f) => claveEntrada(f[colCod]) === String(cod)).reduce((s, f) => s + num(f[colCant]), 0));
  const cPapel = codigos.papel || CODIGO_PAPEL;
  const cFilm = codigos.film || CODIGO_FILM;
  const items = [];
  if (esperado.papel) items.push({ campo: "Papel de sublimación (m)", codigo: cPapel, pdf: esperado.papel, otro: sumaCodigo(cPapel), diferencia: redondear(sumaCodigo(cPapel) - esperado.papel), ok: Math.abs(sumaCodigo(cPapel) - esperado.papel) <= 0.5 });
  if (esperado.film) items.push({ campo: "PET film (m)", codigo: cFilm, pdf: esperado.film, otro: sumaCodigo(cFilm), diferencia: redondear(sumaCodigo(cFilm) - esperado.film), ok: Math.abs(sumaCodigo(cFilm) - esperado.film) <= 0.5 });
  return {
    estado: items.every((i) => i.ok) ? "ok" : "diferencia",
    items,
    entradas,
    otrasLineasDeLaEntrada: filas.filter((f) => ![cPapel, cFilm].includes(claveEntrada(f[colCod]))).map((f) => `${claveEntrada(f[colCod])}: ${num(f[colCant])}`).slice(0, 10),
    nota: "Las tintas y el papel protector no se registran en el inventario de Busint: solo están en el PDF.",
  };
}

// PDF vs Busint (valor). cxp = filas de «cartera cxp-fact» (CODIGO, NFACT, FACTOTAL, FCBI); especiales = [{tabla, filas}] de las tablas de
// entrada de proveedor especial (una sola línea «INSUMOS», costo = base de IVA).
function compararValorBusint(factura, cxp, especiales) {
  const t = factura?.totales || {};
  const lista = Array.isArray(cxp) ? cxp : [];
  const propiasCxp = lista.filter((f) => coincideFactura(f?.NFACT ?? f?.Nfact ?? f?.nfact, factura?.numeroFactura));
  const cxpFila = propiasCxp[0];
  const candidatos = [
    { nombre: "subtotal sin IVA", valor: t.subtotal },
    { nombre: "total con IVA", valor: t.total },
    { nombre: "total menos retención", valor: num(t.total) - num(t.retefuente) },
  ];
  const resultado = { estado: "noEncontrada", cxp: null, entradaEspecial: null };
  if (cxpFila) {
    const factotal = num(cxpFila.FACTOTAL ?? cxpFila.Factotal ?? cxpFila.factotal);
    const cuadra = candidatos.find((c) => c.valor && cerca(c.valor, factotal, 10));
    resultado.cxp = { concepto: String(cxpFila.FCBI ?? cxpFila.Fcbi ?? "").trim(), valor: redondear(factotal), cuadraCon: cuadra ? cuadra.nombre : "", ok: !!cuadra };
  }
  const hallazgos = [];
  (Array.isArray(especiales) ? especiales : []).forEach((e) => {
    (e?.filas || []).forEach((f) => {
      const tocaFactura = Object.values(f || {}).some((v) => typeof v !== "object" && coincideFactura(v, factura?.numeroFactura));
      if (tocaFactura) hallazgos.push({ tabla: e.tabla, fila: f });
    });
  });
  if (hallazgos.length) {
    let mejor = null;
    hallazgos.forEach((h) => {
      Object.entries(h.fila).forEach(([k, v]) => {
        if (typeof v === "object" || v === "" || v === null) return;
        const n = num(v);
        if (n && t.subtotal && cerca(n, t.subtotal, 10)) mejor = mejor || { tabla: h.tabla, campo: k, valor: n };
      });
    });
    resultado.entradaEspecial = mejor
      ? { ok: true, tabla: mejor.tabla, campo: mejor.campo, valor: redondear(mejor.valor), cuadraCon: "subtotal sin IVA" }
      : { ok: false, tabla: hallazgos[0].tabla, mensaje: "Encontré la entrada especial, pero ningún valor suyo iguala el subtotal de la factura." };
  }
  const encontrados = [resultado.cxp, resultado.entradaEspecial].filter(Boolean);
  if (encontrados.length) resultado.estado = encontrados.every((e) => e.ok) ? "ok" : "diferencia";
  else resultado.mensaje = `No encontré la factura ${factura?.numeroFactura || ""} en Cuentas por Pagar ni en entradas especiales de Busint.`;
  return resultado;
}

// Semáforo general: ok si todo lo encontrado cuadra; diferencia si algo no cuadra; sinDatos si no se pudo verificar nada.
function resumenGeneral(partes) {
  const estados = Object.values(partes || {}).map((p) => p?.estado).filter(Boolean);
  if (estados.includes("diferencia")) return "diferencia";
  if (estados.includes("ok")) return estados.includes("noEncontrada") || estados.includes("error") ? "parcial" : "ok";
  return "sinDatos";
}

module.exports = { claveTexto, nitBase, coincideFactura, compararConTns, metrosEsperados, compararMetrosBusint, compararValorBusint, resumenGeneral, CODIGO_PAPEL, CODIGO_FILM };

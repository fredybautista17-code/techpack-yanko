// (2026-12-01, a pedido de Fredy) DIAGNÓSTICO de SOLO LECTURA: ¿las salidas de tela a la planta 1018 (Sublimación) traen el lote, la orden o la referencia?
// Con eso se decide cómo causar el costo de Sublimación a cada lote. Lógica PURA (sin red): recibe las filas que trae la función
// `getDiagnosticoLoteSublimacionBusint` (functions/index.js) y devuelve qué columnas parecen identificar el lote, cuántas salidas las traen llenas
// y las últimas salidas con todos sus campos para verlas a ojo. No guarda nada.

const clave = (v) => String(v ?? "").trim().replace(/\.0+$/, "");
const col = (fila, re) => Object.keys(fila || {}).find((k) => re.test(k));
const PLANTA = "1018";
// Columnas que podrían identificar el lote / la orden / el cliente / la referencia (se detectan por nombre porque no se vieron en vivo).
const RE_CANDIDATA = /lote|orden|^op$|\bop\b|ref|cliente|pedido|prenda|consec|prod|obs|nota|descrip|numoc|centro|cc|operari|emplead|responsab|usuari|trabaj|tercero|persona|asign|elabor|digit|nit\b/i;
// (2026-12-01) Columnas que podrían decir QUIÉN hizo el trabajo (la encargada asigna la entrada a una persona).
const RE_PERSONA = /operari|emplead|responsab|usuari|trabaj|tercero|persona|asign|elabor|digit|nit\b/i;
const RE_LOTE = /lote|orden|^op$|\bop\b|ref|cliente|pedido|consec/i;

function fechaISO(v) {
  if (!v) return "";
  if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : "";
  if (v.year && v.month && v.day) return `${v.year}-${String(v.month).padStart(2, "0")}-${String(v.day).padStart(2, "0")}`;
  return "";
}

// Fila lista para mostrar: fechas como texto y valores largos recortados.
function compacta(f) {
  const o = {};
  Object.keys(f || {}).forEach((k) => {
    const v = f[k];
    if (v && typeof v === "object") o[k] = fechaISO(v) || JSON.stringify(v).slice(0, 60);
    else o[k] = typeof v === "string" ? v.slice(0, 80) : v;
  });
  return o;
}

const lleno = (v) => {
  if (v === null || v === undefined) return false;
  if (typeof v === "object") return Boolean(fechaISO(v));
  const s = String(v).trim();
  return s !== "" && s !== "0" && s.toLowerCase() !== "null";
};

// Para un conjunto de filas: por cada columna candidata, cuántas la traen llena y unos valores distintos de ejemplo.
function resumenCandidatas(filas) {
  const total = filas.length;
  const columnas = total ? Object.keys(filas[0]).filter((c) => RE_CANDIDATA.test(c)) : [];
  return columnas.map((c) => {
    const valores = filas.map((f) => f[c]).filter(lleno).map((v) => (typeof v === "object" ? fechaISO(v) : String(v).trim()));
    const distintos = [...new Set(valores)];
    return { columna: c, conValor: valores.length, de: total, valoresDistintos: distintos.length, ejemplos: distintos.slice(0, 6) };
  });
}

// cabSalidas: filas de «bmp - salida plantaproc»; detSalidas: «… comp»; (cabEntradas igual para la entrada). nombresComp: Map(codcomp → nombre).
function analizarLoteEnSalidas({ cabSalidas, detSalidas, cabEntradas, nombresComp, desde = "2026-01-01", ultimas = 12 }) {
  const avisos = [];
  const cabS = (cabSalidas || []).filter((f) => {
    const cP = col(f, /^codplanta$/i);
    return cP && clave(f[cP]) === PLANTA;
  });
  const cNumS = cabS.length ? col(cabS[0], /^salida$/i) || col(cabS[0], /salida/i) : null;
  const cFecS = cabS.length ? col(cabS[0], /^fecha$/i) || col(cabS[0], /^fecha/i) : null;
  if (!cabS.length) avisos.push("No hay salidas de la planta 1018 en «bmp - salida plantaproc» (revisa la columna Codplanta).");
  if (cabS.length && !cNumS) avisos.push("No se encontró la columna con el número de la salida en la cabecera.");
  const cabDesde = cabS.filter((f) => !cFecS || (fechaISO(f[cFecS]) || "9999") >= desde);

  // Líneas de cada salida (por número).
  const lineasPorSalida = new Map();
  const cNumD = (detSalidas || []).length ? col(detSalidas[0], /salida/i) : null;
  if ((detSalidas || []).length && !cNumD) avisos.push("No se encontró la columna con el número de la salida en las líneas.");
  (detSalidas || []).forEach((f) => {
    if (!cNumD) return;
    const k = clave(f[cNumD]);
    if (!lineasPorSalida.has(k)) lineasPorSalida.set(k, []);
    lineasPorSalida.get(k).push(f);
  });
  const nombre = (cod) => (nombresComp instanceof Map ? nombresComp.get(clave(cod)) : (nombresComp || {})[clave(cod)]) || "";

  const numerosPlanta = new Set(cabS.map((f) => (cNumS ? clave(f[cNumS]) : "")).filter(Boolean));
  const lineasPlanta = [];
  numerosPlanta.forEach((k) => (lineasPorSalida.get(k) || []).forEach((f) => lineasPlanta.push(f)));

  const ordenadas = [...cabDesde].sort((a, b) => String(fechaISO(b[cFecS]) || "").localeCompare(String(fechaISO(a[cFecS]) || "")));
  const ultimasSalidas = ordenadas.slice(0, ultimas).map((cab) => {
    const num = cNumS ? clave(cab[cNumS]) : "";
    const cCod = (lineasPorSalida.get(num) || [])[0] ? col(lineasPorSalida.get(num)[0], /^codcomp$/i) : null;
    return {
      salida: num,
      cabecera: compacta(cab),
      lineas: (lineasPorSalida.get(num) || []).map((l) => ({ ...compacta(l), ...(cCod ? { _componente: nombre(l[cCod]) } : {}) })),
    };
  });

  const candCab = resumenCandidatas(cabDesde);
  const candLin = resumenCandidatas(lineasPlanta);
  const llenas = (r) => r.filter((x) => x.conValor > 0 && x.valoresDistintos > 0);
  // Cabecera de la ENTRADA de la planta (lo que regresa sublimado), para ver si trae a la persona asignada.
  const cabEPlanta = (cabEntradas || []).filter((f) => {
    const cP = col(f, /^codplanta$/i);
    const cF = col(f, /^fecha$/i) || col(f, /^fecha/i);
    return cP && clave(f[cP]) === PLANTA && (!cF || (fechaISO(f[cF]) || "9999") >= desde);
  });
  const candEntCab = resumenCandidatas(cabEPlanta);
  const todas = [
    ...llenas(candCab).map((x) => ({ donde: "cabecera de la salida", ...x })),
    ...llenas(candLin).map((x) => ({ donde: "líneas de la salida", ...x })),
    ...llenas(candEntCab).map((x) => ({ donde: "cabecera de la entrada", ...x })),
  ];
  const posibles = todas.filter((x) => RE_LOTE.test(x.columna));
  const posiblesPersona = todas.filter((x) => RE_PERSONA.test(x.columna));

  return {
    planta: PLANTA,
    salidasDeLaPlantaDesde: cabDesde.length,
    columnasCabeceraSalida: cabS.length ? Object.keys(cabS[0]) : [],
    columnasLineaSalida: lineasPlanta.length ? Object.keys(lineasPlanta[0]) : [],
    columnasCabeceraEntrada: (cabEntradas || []).length ? Object.keys(cabEntradas[0]) : [],
    candidatasEnCabecera: candCab,
    candidatasEnLineas: candLin,
    candidatasEnCabeceraEntrada: candEntCab,
    entradasDeLaPlantaDesde: cabEPlanta.length,
    posiblesCamposDeLote: posibles,
    traeLote: posibles.length > 0,
    posiblesCamposDePersona: posiblesPersona,
    traePersona: posiblesPersona.length > 0,
    ultimasSalidas,
    avisos,
  };
}

// (2026-12-01) Las tablas «... plantaproc ref» (detalle por referencia/proceso) traen NumLote, Proceso, Total y Costo por línea; es lo que usa la auditoría
// Busint vs Nómina. Para la planta 1018 sirve para ver el LOTE y el NOMBRE EXACTO DEL PROCESO con el que Busint registra la sublimación (el proceso de Nómina y
// el de «Procesos que cuentan para Centro de Costo» deben llamarse igual), sus metros (Total) y el valor que Busint les pone (Costo).
// filasRef = detalle («… ref»); cabeceras = cabecera con Codplanta y Fecha; reNumero = columna del número (/^entrada$/i o /^salida$/i).
function analizarReferenciaPlanta({ filasRef, cabeceras, reNumero, planta = PLANTA, desde = "2026-01-01", ultimas = 15 }) {
  const avisos = [];
  const porNumero = new Map();
  (cabeceras || []).forEach((f) => {
    const cN = col(f, reNumero);
    const cP = col(f, /^codplanta$/i);
    if (!cN || !cP || clave(f[cP]) !== planta) return;
    const cF = col(f, /^fecha$/i) || col(f, /^fecha/i);
    porNumero.set(clave(f[cN]), fechaISO(f[cF]));
  });
  if (!(cabeceras || []).length) avisos.push("No se pudo leer la cabecera.");
  if (!(filasRef || []).length) avisos.push("La tabla «ref» vino vacía o no se pudo leer.");
  const cNumRef = (filasRef || []).length ? col(filasRef[0], reNumero) : null;
  if ((filasRef || []).length && !cNumRef) avisos.push("La tabla «ref» no trae la columna del número de documento.");
  const filas = [];
  (filasRef || []).forEach((f) => {
    if (!cNumRef) return;
    const k = clave(f[cNumRef]);
    if (!porNumero.has(k)) return;
    const fecha = porNumero.get(k);
    if (fecha && fecha < desde) return;
    filas.push({ ...compacta(f), _fecha: fecha });
  });
  const porProceso = new Map();
  filas.forEach((f) => {
    const nombre = String(f.Proceso ?? f.proceso ?? "(sin proceso)").trim();
    const r = porProceso.get(nombre) || { proceso: nombre, filas: 0, total: 0, valorTotal: 0, lotes: new Set(), ultimaFecha: "" };
    const total = Number(f.Total ?? f.total ?? f.Cant ?? 0) || 0;
    r.filas += 1;
    r.total += total;
    r.valorTotal += total * (Number(f.Costo ?? f.costo ?? 0) || 0);
    const lote = f.NumLote ?? f.numLote ?? f.Numlote;
    if (lleno(lote)) r.lotes.add(String(lote).trim());
    if (f._fecha && f._fecha > r.ultimaFecha) r.ultimaFecha = f._fecha;
    porProceso.set(nombre, r);
  });
  const procesos = [...porProceso.values()].map((r) => ({
    proceso: r.proceso, filas: r.filas, total: Math.round(r.total * 100) / 100, valorTotal: Math.round(r.valorTotal), lotes: r.lotes.size, ejemplosDeLote: [...r.lotes].slice(0, 6), ultimaFecha: r.ultimaFecha,
  })).sort((a, b) => b.filas - a.filas);
  return {
    planta,
    columnas: (filasRef || []).length ? Object.keys(filasRef[0]) : [],
    filasDeLaPlantaDesde: filas.length,
    procesos,
    ultimas: [...filas].sort((a, b) => String(b._fecha || "").localeCompare(String(a._fecha || ""))).slice(0, ultimas),
    avisos,
  };
}

module.exports = { analizarLoteEnSalidas, analizarReferenciaPlanta, resumenCandidatas, compacta, lleno, PLANTA };

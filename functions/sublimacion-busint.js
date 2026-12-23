// (2026-11-30, a pedido de Fredy, Fase 1 de Zona Calor) Sublimación desde Busint, SIN marca diaria. Lógica PURA (sin red): recibe las filas que ya trajo
// `getSublimacionBusint` (functions/index.js) y devuelve: metros que regresan sublimados por día, y las salidas de tela a la planta 1018.
//  · Entrada = lo que regresa de la planta: líneas de componente SUBLIMADO (ej. 6029 «… SUBLIMADA ROJO») de las entradas de la planta 1018.
//  · Salida  = tela blanca que sale a sublimar (ej. 454 INTERLOCK EYE); el papel (2743, 565) NO es tela, no cuenta como metros.
//  · Las cantidades de estas tablas son METROS (confirmado con Fredy con la pantalla «Inv Plantas Proc - Comp x Salida»).
// Los nombres de columna se detectan por patrón porque todavía no se vieron en vivo; `mapeo` y `avisos` dicen qué se usó y qué faltó.

const NUM = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const clave = (v) => String(v ?? "").trim().replace(/\.0+$/, "");
const col = (fila, re) => Object.keys(fila || {}).find((k) => re.test(k));
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function fechaISO(v) {
  if (!v) return "";
  if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : "";
  if (v.year && v.month && v.day) return `${v.year}-${String(v.month).padStart(2, "0")}-${String(v.day).padStart(2, "0")}`;
  return "";
}
const PLANTA_SUBLIMACION = "1018";
const RE_SUBLIMADA = /sublimad/;
const RE_PAPEL = /papel|paper|protec|fastdry|tinta|\bink\b/;
// (2026-11-30) Papel de sublimación GASTADO: líneas de papel de las SALIDAS a la planta 1018 (código 2743 FASTDRY). El papel protector (solo pieza a pieza) y
// las tintas no cuentan aquí. Las cantidades de esas líneas se toman como metros; si Busint no trae ninguna, la pantalla usa los metros sublimados.
const CODIGO_PAPEL_SUBLIMACION = "2743";
const RE_PAPEL_SUBLIMACION = /papel|paper|fastdry/;
const RE_PROTECTOR = /protec/;
const esPapelSublimacion = (nombre, cod) => cod === CODIGO_PAPEL_SUBLIMACION || (RE_PAPEL_SUBLIMACION.test(nombre) && !RE_PROTECTOR.test(nombre) && !/tinta|\bink\b/.test(nombre));

// Une cabecera (número → { fecha, planta }) a partir de filas con Entrada/Salida + Codplanta + Fecha.
function cabecerasPorNumero(filas, reNumero) {
  const m = new Map();
  (filas || []).forEach((f) => {
    const cNum = col(f, reNumero);
    const cPlanta = col(f, /^codplanta$/i);
    if (!cNum || !cPlanta) return;
    const cFecha = col(f, /^fecha$/i) || col(f, /^fecha/i);
    const cOC = col(f, /^numoc$/i);
    m.set(clave(f[cNum]), { planta: clave(f[cPlanta]), fecha: fechaISO(f[cFecha]), numOC: cOC ? clave(f[cOC]) : "" });
  });
  return m;
}

function nombreComponente(nombresComp, cod) {
  return sinTildes(nombresComp instanceof Map ? nombresComp.get(clave(cod)) : (nombresComp || {})[clave(cod)] || "");
}

// Suma las líneas de detalle de las entradas/salidas de la planta, filtrando por componente.
function sumarDetalle({ detalle, cabeceras, reNumero, nombresComp, planta, acepta }) {
  const porDia = {};
  const lineas = [];
  let sinFecha = 0;
  (detalle || []).forEach((f) => {
    const cNum = col(f, reNumero);
    const cCod = col(f, /^codcomp$/i);
    const cCant = col(f, /^cant$/i) || col(f, /^cantidad$/i) || col(f, /^total$/i);
    if (!cNum || !cCod || !cCant) return;
    const cab = cabeceras.get(clave(f[cNum]));
    if (!cab || cab.planta !== planta) return;
    const nombre = nombreComponente(nombresComp, f[cCod]);
    if (!acepta(nombre, clave(f[cCod]))) return;
    const cant = NUM(f[cCant]);
    if (!(cant > 0)) return;
    if (!cab.fecha) { sinFecha += cant; return; }
    porDia[cab.fecha] = (porDia[cab.fecha] || 0) + cant;
    lineas.push({ numero: clave(f[cNum]), fecha: cab.fecha, codcomp: clave(f[cCod]), componente: nombre, metros: cant });
  });
  return { porDia, lineas, sinFecha };
}

// Entradas que regresan de la planta 1018 y salidas de tela, de la planta 1018.
// Vínculo REAL (visto en Busint el 2026-11-30): la cabecera de la ENTRADA trae en NumOC el N.º de la SALIDA a la que responde (ej. entrada 29981 → salida 30565).
//  · Línea de entrada: Codcomp = tela blanca, Codcomp1 = componente sublimado (ej. 183 AMORELA → 6033 «AMORELA SUBLIMADA …»), Cant = metros.
//  · «Regresó sublimada» = el componente de resultado (Codcomp1, o Codcomp si no hay) tiene «sublimad» en su nombre, o la línea trae el cobro de sublimación (Costos > 0). El papel (2743) nunca cuenta.
//  · Toda tela que vuelve (sublimada o no) cuenta como REGRESADA de su salida; solo la sublimada suma a los metros del día.
function calcularSublimacion({ cabEntradas, detEntradas, cabSalidas, detSalidas, nombresComp, planta = PLANTA_SUBLIMACION }) {
  const avisos = [];
  const cabE = cabecerasPorNumero(cabEntradas, /^entrada$/i);
  const cabS = cabecerasPorNumero(cabSalidas, /^salida$/i);
  if (!cabE.size) avisos.push("No encontré la cabecera de entradas de planta (columnas Entrada, Codplanta, Fecha).");
  if (!cabS.size) avisos.push("No encontré la cabecera de salidas a planta (columnas Salida, Codplanta, Fecha).");

  // Entradas de la planta: una línea por componente.
  const entradas = [];
  const porDia = {};
  let sinFecha = 0;
  (detEntradas || []).forEach((f) => {
    const cNum = col(f, /^entrada$/i);
    const cCod = col(f, /^codcomp$/i);
    const cCod1 = col(f, /^codcomp1$/i);
    const cCant = col(f, /^cant$/i) || col(f, /^cantidad$/i);
    if (!cNum || !cCod || !cCant) return;
    const cab = cabE.get(clave(f[cNum]));
    if (!cab || cab.planta !== planta) return;
    const nomBlanca = nombreComponente(nombresComp, f[cCod]);
    const nomResultado = cCod1 && clave(f[cCod1]) && clave(f[cCod1]) !== "0" ? nombreComponente(nombresComp, f[cCod1]) : nomBlanca;
    if (RE_PAPEL.test(nomBlanca) || RE_PAPEL.test(nomResultado)) return;
    const cant = NUM(f[cCant]);
    if (!(cant > 0)) return;
    // También cuenta como sublimada la línea con el cobro de sublimación (columna Costos, ej. 3500 por metro) aunque quedara con el código de la tela
    // blanca: caso entrada 29987 (76 m de AMORELA, Costos 3500) que completa los 148 m de la salida 30318 con la 29977 (72 m).
    const cCostos = col(f, /^costos$/i);
    const sublimada = RE_SUBLIMADA.test(nomResultado) || RE_SUBLIMADA.test(nomBlanca) || (cCostos ? NUM(f[cCostos]) > 0 : false);
    entradas.push({ numero: clave(f[cNum]), fecha: cab.fecha, salida: cab.numOC, codcomp: clave(f[cCod]), metros: cant, sublimada, cobro: cCostos ? NUM(f[cCostos]) : 0 });
    if (sublimada) {
      if (!cab.fecha) sinFecha += cant;
      else porDia[cab.fecha] = (porDia[cab.fecha] || 0) + cant;
    }
  });

  // Salidas: tela (no papel ni insumos) de la planta, agrupadas por N.º de salida.
  const sal = sumarDetalle({ detalle: detSalidas, cabeceras: cabS, reNumero: /^salida$/i, nombresComp, planta, acepta: (nom) => !!nom && !RE_PAPEL.test(nom) });
  const regresadosPorSalida = new Map();
  entradas.forEach((e) => { if (e.salida) regresadosPorSalida.set(e.salida, (regresadosPorSalida.get(e.salida) || 0) + e.metros); });
  const porSalida = new Map();
  sal.lineas.forEach((l) => {
    const x = porSalida.get(l.numero) || { salida: l.numero, fecha: l.fecha, metros: 0, componentes: new Set() };
    x.metros += l.metros;
    x.componentes.add(l.componente);
    porSalida.set(l.numero, x);
  });
  const salidas = [...porSalida.values()].map((x) => ({
    salida: x.salida, fecha: x.fecha, metros: x.metros, detalle: [...x.componentes].slice(0, 3).join(", "),
    regresados: Math.round((regresadosPorSalida.get(x.salida) || 0) * 100) / 100,
  }));
  // Papel gastado: líneas de papel de las salidas de la planta, por día.
  const pap = sumarDetalle({ detalle: detSalidas, cabeceras: cabS, reNumero: /^salida$/i, nombresComp, planta, acepta: (nom, cod) => esPapelSublimacion(nom, cod) });
  const papelPorCodigo = {};
  pap.lineas.forEach((l) => {
    const x = (papelPorCodigo[l.codcomp] = papelPorCodigo[l.codcomp] || { codcomp: l.codcomp, componente: l.componente, metros: 0 });
    x.metros = Math.round((x.metros + l.metros) * 100) / 100;
  });
  const entradasSinSalida = entradas.filter((e) => e.salida && e.salida !== "0" && !porSalida.has(e.salida));
  if (sinFecha) avisos.push(`${sinFecha} m de entradas sin fecha en la cabecera (no se pudieron poner en un día).`);
  return {
    metrosPorDia: porDia,
    papelPorDia: pap.porDia,
    entradas,
    salidas,
    mapeo: {
      cabecerasEntrada: cabE.size,
      cabecerasSalida: cabS.size,
      lineasEntradaSublimada: entradas.filter((e) => e.sublimada).length,
      lineasEntradaTelaNoSublimada: entradas.filter((e) => !e.sublimada).length,
      lineasSalidaTela: sal.lineas.length,
      entradasEnlazadasASalida: entradas.filter((e) => e.salida && porSalida.has(e.salida)).length,
      entradasSinSalidaEncontrada: entradasSinSalida.length,
      lineasPapelSalida: pap.lineas.length,
      papelSalidaPorCodigo: Object.values(papelPorCodigo),
    },
    avisos,
  };
}

// Cruza lo que regresó con lo que salió POR ORDEN DE LLEGADA (la más antigua se da por regresada primero), porque Busint no enlaza cada entrada
// con su salida. Devuelve las salidas con `regresados` calculado.
function asignarRegresados(salidas, metrosRegresadosTotal) {
  let resto = NUM(metrosRegresadosTotal);
  return [...(salidas || [])]
    .sort((a, b) => String(a.fecha || "").localeCompare(String(b.fecha || "")) || String(a.salida).localeCompare(String(b.salida)))
    .map((s) => {
      const r = Math.min(NUM(s.metros), Math.max(0, resto));
      resto -= r;
      return { ...s, regresados: Math.round(r * 100) / 100 };
    });
}

// ─── ROLLO A ROLLO REGISTRADO EN NÓMINA POR ENTRADA (2026-12-01, a pedido de Fredy) ──────────────────────────────────────────────────────
// Las entradas de tela de la planta 1018 no traen lote ni persona, así que la encargada registra la sublimación a mano en Registrar Producción eligiendo la
// ENTRADA (proceso «SUBLIMACION ROLLO», $700/m, campo `entradaBusint` en nomina_produccion). Tope duro: lo registrado en una entrada no pasa de sus metros.
// Misma lógica y mismo nombre que src/zona-calor-rollo.js (pantalla); mantener igual si cambia.
const PROCESO_ROLLO = "SUBLIMACION ROLLO";
const normalizaProceso = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const esProcesoRollo = (proceso) => normalizaProceso(proceso).startsWith(PROCESO_ROLLO);
// (2026-12-01, a pedido de Fredy) Sublimación PIEZA A PIEZA: en Nómina el proceso se llama «CALANDRAR» (su precio sale de la ficha técnica) y en Busint las
// piezas de la planta 1018 vienen como «SUBLIMACION» por lote. Misma lógica y mismo nombre en src/zona-calor-rollo.js; mantener igual si cambia.
const PROCESO_CALANDRAR = "CALANDRAR";
const PROCESO_BUSINT_PIEZAS = "SUBLIMACION";
const esProcesoCalandrar = (proceso) => normalizaProceso(proceso).startsWith(PROCESO_CALANDRAR);
// A las filas por lote+proceso de Busint les agrega, por cada «SUBLIMACION», una copia llamada «CALANDRAR» (solo cantidad: el valor va en 0 y `soloCantidad`
// avisa que el valor no se compara, porque el cobro del lote y lo matriculado en la ficha no son el mismo número).
function conAliasCalandrar(entradas) {
  const base = Array.isArray(entradas) ? entradas : [];
  const copias = base
    .filter((e) => e && normalizaProceso(e.proceso) === PROCESO_BUSINT_PIEZAS)
    .map((e) => ({ ...e, proceso: PROCESO_CALANDRAR, valorTotal: 0, soloCantidad: true }));
  return [...base, ...copias];
}
const redondear2 = (n) => Math.round((NUM(n) + Number.EPSILON) * 100) / 100;

// Entradas SUBLIMADAS de la planta 1018 (una fila por entrada, con sus metros sumados), de la más nueva a la más vieja. `entradas` = lo que devuelve
// calcularSublimacion(...).entradas. Sin fecha en la cabecera no se puede ubicar la entrada y se deja fuera.
function entradasParaRegistro(entradas, desde = "2026-10-01") {
  const porNumero = new Map();
  (entradas || []).forEach((e) => {
    if (!e || !e.sublimada || !(NUM(e.metros) > 0) || !e.fecha || String(e.fecha) < desde) return;
    const k = clave(e.numero);
    const x = porNumero.get(k) || { entrada: k, fecha: e.fecha, salida: e.salida && e.salida !== "0" ? clave(e.salida) : "", metros: 0, valorCobro: 0, metrosConCobro: 0 };
    x.metros += NUM(e.metros);
    // (2026-12-23) Cobro de sublimación por metro que Busint le pone a la entrada (columna Costos de la línea): metros × cobro; el promedio por metro sale al final.
    if (NUM(e.cobro) > 0) { x.valorCobro += NUM(e.metros) * NUM(e.cobro); x.metrosConCobro += NUM(e.metros); }
    porNumero.set(k, x);
  });
  return [...porNumero.values()]
    .map(({ valorCobro, metrosConCobro, ...x }) => ({ ...x, metros: redondear2(x.metros), cobro: metrosConCobro > 0 ? redondear2(valorCobro / metrosConCobro) : null }))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || Number(b.entrada) - Number(a.entrada));
}

// Auditoría Busint vs Nómina de la sublimación rollo a rollo, POR ENTRADA y solo en METROS (el valor no se compara: Busint carga $3.500/m al lote y Nómina
// $700/m a la persona). `entradas` = salida de entradasParaRegistro; `produccion` = filas de nomina_produccion; `mes` = "AAAA-MM".
// Devuelve discrepancias con la misma forma que la auditoría por lote (numLote = «Entrada N», valores en 0) y `soloMetros: true`.
function auditoriaRollo({ entradas, produccion, mes }) {
  const busint = new Map((entradas || []).map((e) => [clave(e.entrada), e]));
  const registrado = new Map();
  const delMes = new Set();
  (produccion || []).forEach((p) => {
    if (!p || !esProcesoRollo(p.proceso)) return;
    const k = clave(p.entradaBusint);
    if (!k) return;
    const x = registrado.get(k) || { cantidad: 0, ultima: null };
    x.cantidad += NUM(p.cantidad);
    const f = String(p.fecha || "");
    if (f && (!x.ultima || f > x.ultima)) x.ultima = f;
    registrado.set(k, x);
    if (f.slice(0, 7) === mes) delMes.add(k);
  });
  (entradas || []).forEach((e) => { if (String(e.fecha || "").slice(0, 7) === mes) delMes.add(clave(e.entrada)); });
  const discrepancias = [];
  [...delMes].forEach((k) => {
    const b = busint.get(k);
    const r = registrado.get(k) || { cantidad: 0, ultima: null };
    const entradaBusint = b ? NUM(b.metros) : 0;
    const diferencia = redondear2(entradaBusint - r.cantidad);
    let tipo = null;
    if (!b && r.cantidad > 0) tipo = "sin_entrada_busint";
    else if (diferencia > 0) tipo = "falta_registrar";
    else if (diferencia < 0) tipo = "sobre_registrado";
    if (!tipo) return;
    discrepancias.push({
      numLote: `Entrada ${k}`, proceso: PROCESO_ROLLO, entradaBusint, entradaBusintValor: 0, registradoNomina: redondear2(r.cantidad), registradoNominaValor: 0,
      diferencia, diferenciaValor: 0, tipo, ultimaEntrada: (b && b.fecha) || r.ultima || null, soloMetros: true,
    });
  });
  discrepancias.sort((a, b) => Math.abs(b.diferencia) - Math.abs(a.diferencia));
  return discrepancias;
}

// (2026-12-01, a pedido de Fredy) Piezas de la sublimación PIEZA A PIEZA por LOTE: de las filas de «bmp - entrada plantaproc ref» (Proceso «SUBLIMACION», plantas
// propias) suma las piezas (Total) y el valor que Busint les cobra al lote (Total × Costo) de cada lote. La pantalla «Sublimación pieza a pieza» de Zona Calor y
// el tope de CALANDRAR en Registrar Producción usan estos mismos números. `fechasEntrada` y `codplantaPorEntrada` salen de la cabecera «bmp - entrada plantaproc».
// El mes de un lote es el de su última entrada. Las filas de entradas sin fecha válida NO se pierden en silencio: salen en `sinFecha` (lote, referencia, piezas)
// para que la pantalla avise. Devuelve { lotes, sinFecha }. Función PURA (con pruebas).
function piezasSublimacionPorLote({ filasRef, fechasEntrada, codplantaPorEntrada, plantasPropias, desde = "2026-01-01" }) {
  const porLote = new Map();
  const sinFecha = new Map();
  (filasRef || []).forEach((f) => {
    if (!f || normalizaProceso(f.Proceso) !== PROCESO_BUSINT_PIEZAS) return;
    const lote = String(f.NumLote ?? "").trim().replace(/\.0+$/, "");
    const num = f.Entrada;
    if (!lote || lote === "0" || num === undefined || num === null || num === "") return;
    const k = String(num);
    if (plantasPropias && !plantasPropias.has(codplantaPorEntrada.get(k))) return;
    const fecha = fechasEntrada.get(k);
    const total = NUM(f.Total);
    if (!(total > 0)) return;
    if (!fecha) {
      const sf = sinFecha.get(lote) || { numLote: lote, ref: "", piezas: 0 };
      sf.piezas += total;
      const refSf = String(f.Ref ?? f.Referencia ?? "").trim();
      if (refSf && !sf.ref) sf.ref = refSf;
      sinFecha.set(lote, sf);
      return;
    }
    if (fecha < desde) return;
    const r = porLote.get(lote) || { numLote: lote, ref: "", primera: fecha, fecha, piezas: 0, valor: 0, entradas: new Set() };
    r.piezas += total;
    r.valor += total * NUM(f.Costo);
    r.entradas.add(k);
    if (fecha < r.primera) r.primera = fecha;
    if (fecha > r.fecha) r.fecha = fecha;
    const ref = String(f.Ref ?? f.Referencia ?? "").trim();
    if (ref && !r.ref) r.ref = ref;
    porLote.set(lote, r);
  });
  const lotes = [...porLote.values()]
    .map((r) => ({ numLote: r.numLote, ref: r.ref, primera: r.primera, fecha: r.fecha, piezas: redondear2(r.piezas), valor: Math.round(r.valor), cobro: r.piezas > 0 ? redondear2(r.valor / r.piezas) : 0, entradas: r.entradas.size }))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || Number(b.numLote) - Number(a.numLote));
  return { lotes, sinFecha: [...sinFecha.values()].map((x) => ({ ...x, piezas: redondear2(x.piezas) })) };
}

module.exports = { esPapelSublimacion, calcularSublimacion, asignarRegresados, fechaISO, cabecerasPorNumero, PLANTA_SUBLIMACION, PROCESO_ROLLO, esProcesoRollo, PROCESO_CALANDRAR, PROCESO_BUSINT_PIEZAS, esProcesoCalandrar, conAliasCalandrar, piezasSublimacionPorLote, entradasParaRegistro, auditoriaRollo };

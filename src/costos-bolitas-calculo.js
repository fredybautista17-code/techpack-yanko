// ─── BOLITAS DE ESTRUCTURA EN «¿CUBRO MIS COSTOS?» (lógica pura, sin Firestore ni React) ─────────────────────────────
// (2026-12-29, a pedido de Fredy) Los gastos del mes (Excel + Busint) se reparten en grupos o «bolitas»: Impuestos, Papelería, Transporte
// urbano y Transporte nacional (las demás —Aseo, bancos, intereses— llegan después). Cada bolita muestra lo del periodo, el promedio de
// los últimos 3 meses cerrados y la tarifa por prenda (promedio ÷ prendas despachadas).
// Reglas acordadas con Fredy:
//   · Impuestos: solo cuentan ICA y retención en la fuente; los demás impuestos (predial, vehículos…) quedan fuera con su motivo.
//   · El transporte de tela e insumos YA va dentro del costo del lote: no suma a la bolita; se compara con lo que los lotes llevan para no contarlo dos veces.
//   · Cada concepto de Busint se puede cambiar de bolita (la elección se guarda y vale para todos los meses).
//   · Una línea cuenta en la bolita solo si cuenta en «Gastos del mes» (casilla «incluir»); si está apagada se ve tachada y el cruce la avisa.
// No toca los gastos guardados: solo los lee y los reparte.

const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const sinAcentos = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const codigoBase = (cod) => String(cod ?? "").trim().replace(/^\*+/, "").toUpperCase();

export const BOLITAS = [
  { id: "impuestos", nombre: "Impuestos", ico: "🏛️" },
  { id: "papeleria", nombre: "Papelería", ico: "📎" },
  { id: "transporte_urbano", nombre: "Transporte urbano", ico: "🛵" },
  { id: "transporte_nacional", nombre: "Transporte nacional", ico: "🚚" },
];
export const ID_LOTE = "lote";
export const ID_FUERA = "fuera";
export const ID_OTROS = "otros";
export const ID_RESTO = "resto";
const IDS_BOLITA = BOLITAS.map((b) => b.id);
export const nombreBolita = (id) => BOLITAS.find((b) => b.id === id)?.nombre || id;

// Llave de una línea para recordar a dónde va: concepto de Busint + proveedor; en las del Excel, el nombre del concepto.
export function llaveLinea(l) {
  const cod = codigoBase(l?.codConcep);
  if (l?.origen === "busint" || cod) return `${cod}|${sinAcentos(l.proveedorCodigo || l.proveedor || "")}`;
  return `|${sinAcentos(l?.concepto)}`;
}
// Las llaves se guardan como nombre de campo en Firestore: sin puntos ni barras, y nunca vacías ni del tipo __algo__.
const limpiaLlave = (k) => { const x = String(k || "").replace(/[./]/g, " ").trim() || "x"; return /^__.*__$/.test(x) ? `x${x}` : x; };
export const llaveGuardada = (l) => limpiaLlave(llaveLinea(l));

// Valor guardado de una asignación: "impuestos" | "papeleria" | "transporte_urbano" | "transporte_nacional" | "lote" | "fuera" | "fuera@<bolita>" | "otros".
export function leerDestino(v) {
  const [d, g] = String(v || "").split("@");
  return { destino: d || "", grupo: g || "" };
}

// Conceptos de Busint que Fredy ya identificó por código (el código manda sobre el nombre).
export const DESTINO_POR_CODIGO = {
  CPAPE: { destino: "papeleria" }, // «ÚTILES DE PAPELERÍA Y FOTOCOPIAS»
  STR: { destino: "transporte_nacional" }, // «SERVICIO DE TRANS MERCANCÍA» (se factura como Veloenvíos) y «*SERVICIO DE TRANSP. MERCANCÍA CIF SIN FACTURA» (*STR)
  TRTI: { destino: ID_LOTE, grupo: "transporte_urbano", motivo: "Transporte de tela e insumos (p. ej. domiciliario al comprar insumos): ya va en el costo del lote (se compara, no se suma)" }, // «*SERVICIO TRNSP. TELA E INSUMOS CIF»
};

// Propuesta automática por código y, si no hay, por nombre. Devuelve { destino, grupo, motivo } (destino "otros" = no encaja en ninguna bolita todavía).
export function sugerirDestino(l) {
  const concepto = sinAcentos(l?.conceptoBusint || l?.concepto);
  const proveedor = sinAcentos(l?.proveedor);
  const porCodigo = DESTINO_POR_CODIGO[codigoBase(l?.codConcep)];
  if (porCodigo) return { destino: porCodigo.destino, grupo: porCodigo.grupo || porCodigo.destino, motivo: porCodigo.motivo || "" };
  const todo = `${concepto} ${proveedor}`.trim();
  if (/(TRNSP|TRANSP|TRANSPORTE).*TELA|TELA E INSUMOS.*(TRNSP|TRANSP)/.test(concepto)) {
    return { destino: ID_LOTE, grupo: "transporte_urbano", motivo: "Transporte de tela e insumos: ya va en el costo del lote (se compara, no se suma)" };
  }
  if (/\bICA\b|INDUSTRIA Y COMERCIO|RETENCION|RETEFUENTE|RETE FUENTE/.test(concepto)) return { destino: "impuestos", grupo: "impuestos", motivo: "" };
  if (/IMPUESTO|PREDIAL|VEHICUL|TIMBRE|GRAVAMEN/.test(concepto)) {
    return { destino: ID_FUERA, grupo: "impuestos", motivo: "Solo cuentan ICA y retención en la fuente como impuestos de operación" };
  }
  if (/PAPELER|UTILES|TONER|FOTOCOPI/.test(concepto)) return { destino: "papeleria", grupo: "papeleria", motivo: "" };
  if (/TR(A)?NS(P|PORTE)? MERCANCIA|ENVIO|ENCOMIENDA|FLETE|MENSAJERIA NACIONAL/.test(concepto) || /SERVIENTREGA|COORDINADORA|INTERRAPIDISIMO|\bTCC\b/.test(todo)) {
    return { destino: "transporte_nacional", grupo: "transporte_nacional", motivo: "" };
  }
  if (/MENSAJER|DOMICILIO|TRANSPORTE URBANO|\bTAXI\b|TRANSPORTE INTERNO|ACARREO/.test(concepto)) return { destino: "transporte_urbano", grupo: "transporte_urbano", motivo: "" };
  return { destino: ID_OTROS, grupo: "", motivo: "" };
}

// A dónde va una línea: la elección guardada manda; si no, la propuesta automática.
export function destinoDe(l, asignaciones) {
  const guardado = (asignaciones || {})[llaveGuardada(l)];
  if (guardado) {
    const { destino, grupo } = leerDestino(guardado);
    if (destino === ID_LOTE) return { destino, grupo: "transporte_urbano", motivo: "Va en el costo del lote (se compara, no se suma)", elegido: true };
    if (destino === ID_FUERA) return { destino, grupo: grupo || ID_RESTO, motivo: "Lo dejaste fuera de la bolita", elegido: true };
    if (destino === ID_OTROS) return { destino, grupo: "", motivo: "", elegido: true };
    if (IDS_BOLITA.includes(destino)) return { destino, grupo: destino, motivo: "", elegido: true };
  }
  return { ...sugerirDestino(l), elegido: false };
}

// Filas de un periodo: una por concepto, con lo que cuenta de cada mes. meses = [{ id, lineas, factor }] (el actual al final).
function juntarFilas(meses, asignaciones) {
  const filas = new Map();
  meses.forEach((m) => {
    (m.lineas || []).forEach((l) => {
      if (!l || !(num(l.valor) > 0)) return;
      const llave = llaveLinea(l);
      const d = destinoDe(l, asignaciones);
      if (!filas.has(llave)) {
        filas.set(llave, { llave, llaveGuardada: llaveGuardada(l), concepto: l.conceptoBusint || l.concepto || "", proveedor: l.proveedor || "", origen: l.origen === "busint" ? "Busint" : "Excel", porMes: {}, apagadoPorMes: {}, destino: d.destino, grupo: d.grupo, motivo: d.motivo, elegido: d.elegido, motivoApagada: "" });
      }
      const f = filas.get(llave);
      const v = num(l.valor) * (m.factor ?? 1);
      if (l.incluir) f.porMes[m.id] = (f.porMes[m.id] || 0) + v;
      else {
        f.apagadoPorMes[m.id] = (f.apagadoPorMes[m.id] || 0) + v;
        if (!f.motivoApagada) f.motivoApagada = l.motivo || "Apagada en «Gastos del mes»";
      }
    });
  });
  return [...filas.values()];
}

// Cifras de una fila listas para mostrar: lo que cuenta y lo apagado de cada mes cerrado, del periodo actual y el promedio.
function enriquecer(f, mesesCerrados, mesesConDatoIds) {
  const meses = mesesCerrados.map((id) => ({ id, v: f.porMes[id] || 0, a: f.apagadoPorMes[id] || 0 }));
  const promedio = mesesConDatoIds.length ? mesesConDatoIds.reduce((s, id) => s + (f.porMes[id] || 0), 0) / mesesConDatoIds.length : 0;
  return { ...f, meses, actualCuenta: f.porMes.actual || 0, actualApagado: f.apagadoPorMes.actual || 0, promedio, tieneApagadas: Object.keys(f.apagadoPorMes).length > 0 };
}

// Transporte que los lotes del periodo ya llevan: transporte por prenda anotado en el lote (Dado por Cumplido) × prendas despachadas.
// despachada = la función de prendas despachadas de un lote (despachadaEfectiva de costos-general-calculo).
export function transporteEnLotes(lotes, despachada) {
  let valor = 0;
  let conDato = 0;
  (lotes || []).forEach((l) => {
    const t = num(l.transporte);
    if (t > 0) { valor += t * num(despachada(l)); conDato += 1; }
  });
  return { valor, conDato, lotes: (lotes || []).length };
}

// Entradas:
//   lineasActual, factor  → gastos del periodo que se está mirando (y su factor por días de trabajo, 1 si es el mes completo)
//   historico             → [{ id: "2026-11", lineas }] todos los meses con gastos guardados
//   mesesCerrados         → ["2026-09","2026-10","2026-11"] los 3 meses cerrados antes del actual
//   despachadasMes        → { "2026-11": 38000 } de los cierres guardados
//   despachadasActual     → prendas despachadas del periodo actual
//   transporteLotes       → resultado de transporteEnLotes(lotes del periodo)
//   sumarDiferencia       → decisión de Fredy sobre la diferencia del transporte de tela
export function resumenBolitas({ lineasActual, factor = 1, historico = [], mesesCerrados = [], despachadasMes = {}, despachadasActual = 0, asignaciones = {}, transporteLotes = null, sumarDiferencia = false }) {
  const meses = mesesCerrados.map((id) => ({ id, lineas: (historico.find((h) => h.id === id) || {}).lineas || [], factor: 1, hay: !!historico.find((h) => h.id === id) }));
  const conGastos = meses.filter((m) => m.hay);
  const actual = { id: "actual", lineas: lineasActual || [], factor };
  const idsConDatos = conGastos.map((m) => m.id);
  const filas = juntarFilas([...meses, actual], asignaciones).map((f) => enriquecer(f, mesesCerrados, idsConDatos));
  const mesesPrenda = mesesCerrados.filter((id) => num(despachadasMes[id]) > 0);
  const promPrendas = mesesPrenda.length ? mesesPrenda.reduce((s, id) => s + num(despachadasMes[id]), 0) / mesesPrenda.length : 0;
  const prendasBase = promPrendas > 0 ? promPrendas : num(despachadasActual);
  const prendasOrigen = promPrendas > 0 ? `promedio de ${mesesPrenda.length} mes(es) cerrado(s)` : "las del periodo actual (aún no hay cierres guardados)";

  const cuentaMes = (f, id) => f.porMes[id] || 0;
  const armar = (b) => {
    const propias = filas.filter((f) => f.destino === b.id || (f.destino === ID_FUERA && f.grupo === b.id) || (f.destino === ID_LOTE && b.id === "transporte_urbano"));
    const cuentan = propias.filter((f) => f.destino === b.id);
    const sumaMes = (id) => cuentan.reduce((s, f) => s + cuentaMes(f, id), 0);
    const apagadas = cuentan.filter((f) => Object.keys(f.apagadoPorMes).length);
    const mesesConDato = conGastos.length;
    const promedio = mesesConDato ? conGastos.reduce((s, m) => s + sumaMes(m.id), 0) / mesesConDato : 0;
    const actualCuenta = sumaMes("actual");
    const apagadoActual = cuentan.reduce((s, f) => s + (f.apagadoPorMes.actual || 0), 0);
    const base = (mesesConDato ? promedio : actualCuenta);
    const lote = b.id === "transporte_urbano" ? armarLote(propias.filter((f) => f.destino === ID_LOTE)) : null;
    const extra = lote && sumarDiferencia && lote.diferencia > 0 ? lote.diferencia : 0;
    const valorActual = actualCuenta + extra;
    return {
      ...b, filas: propias, cuentan, mesesConDato, promedio, actual: valorActual, actualSinExtra: actualCuenta, extraLote: extra,
      porPrenda: prendasBase > 0 ? (base + (mesesConDato ? 0 : extra)) / prendasBase : 0, base: base + (mesesConDato ? 0 : extra), baseOrigen: mesesConDato ? `promedio de ${mesesConDato} mes(es) guardado(s)` : "este periodo (aún no hay meses anteriores guardados)",
      apagadoActual, apagadas, lote,
      // Cruce con «Gastos del mes»: lo asignado a la bolita en el periodo contra lo que de verdad cuenta allá (las líneas apagadas no cuentan).
      cruce: { asignado: cuentan.reduce((s, f) => s + f.actualCuenta + f.actualApagado, 0), cuenta: cuentan.reduce((s, f) => s + f.actualCuenta, 0), apagadas: apagadas.map((f) => ({ concepto: f.concepto, proveedor: f.proveedor, motivo: f.motivoApagada })) },
    };
  };
  function armarLote(filasLote) {
    const gasto = filasLote.reduce((s, f) => s + cuentaMes(f, "actual") + (f.apagadoPorMes.actual || 0), 0);
    const enLotes = transporteLotes && transporteLotes.conDato > 0 ? transporteLotes.valor : null;
    return { filas: filasLote, gasto, enLotes, diferencia: enLotes === null ? null : gasto - enLotes, lotesConDato: transporteLotes?.conDato || 0, lotes: transporteLotes?.lotes || 0 };
  }
  const bolitas = BOLITAS.map(armar);
  // Resto = lo que cuenta en «Gastos del mes» pero no está en las 4 bolitas: lo sin bolita, lo que dejaste «fuera» y, si está activo, el transporte de tela (que ya va en el lote).
  const resto = filas.filter((f) => f.destino === ID_OTROS || f.destino === ID_FUERA || (f.destino === ID_LOTE && f.actualCuenta > 0));
  const restoActual = resto.reduce((s, f) => s + f.actualCuenta, 0);
  const sumaBolitasActual = bolitas.reduce((s, b) => s + b.actualSinExtra, 0);
  return { bolitas, resto, restoActual, sumaBolitasActual, prendasBase, prendasOrigen, filasTotal: filas.length };
}

// La bolita se llena en orden con lo recogido: primero el resto de los gastos, luego cada bolita. Devuelve por bolita { pct, cubierto, falta }.
export function coberturaEnOrden({ recogido, restoActual, bolitas }) {
  let queda = Math.max(0, num(recogido));
  queda -= Math.min(queda, Math.max(0, num(restoActual)));
  return (bolitas || []).map((b) => {
    const necesita = Math.max(0, num(b.actual));
    const usa = Math.min(queda, necesita);
    queda -= usa;
    const pct = necesita > 0 ? (usa / necesita) * 100 : 100;
    return { id: b.id, pct, cubierto: pct >= 99.99, falta: necesita - usa, necesita };
  });
}

// Meses cerrados anteriores a (anio, mes): ["2026-09","2026-10","2026-11"] para diciembre de 2026.
export function mesesCerradosAntes(anio, mes, cuantos = 3) {
  const lista = [];
  let a = anio;
  let m = mes;
  for (let i = 0; i < cuantos; i++) {
    m -= 1;
    if (m < 1) { m = 12; a -= 1; }
    lista.unshift(`${a}-${String(m).padStart(2, "0")}`);
  }
  return lista;
}

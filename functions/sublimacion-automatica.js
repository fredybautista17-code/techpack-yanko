// (2026-12-01, a pedido de Fredy) REGISTRO AUTOMÁTICO EN NÓMINA de la Sublimación de Busint: los metros de cada entrada (rollo a rollo) y las piezas de cada lote (pieza a
// pieza) se acreditan solos a la persona asignada a Sublimación (Nómina → Trabajadores → «Proceso de Zona Calor: Sublimación»), sin tener que digitarlos en Registrar Producción.
//  · Rollo: proceso «SUBLIMACION ROLLO», cantidad = metros de la entrada, precio = mano de obra del operador por metro (Reglas y precios, $700).
//  · Pieza a pieza: proceso «CALANDRAR», cantidad = piezas del lote (lo que Busint tiene como «SUBLIMACION»), precio por pieza = metros de papel por pieza × mano de obra del
//    operador por metro de pieza a pieza ($1.400). Los metros por pieza salen de la ficha técnica de Busint (insumo del papel de sublimación en «insumos dig»), no de una tabla propia.
// Funciones PURAS, sin red ni Firestore (con pruebas en src/sublimacion-automatica.test.js). index.js las llama desde la función programada y desde el botón de la pantalla.
// Reglas de oro: nunca se modifica ni se borra un registro que ya existe (solo se CREAN los que faltan); lo que ya registró alguien a mano cuenta y se descuenta; si un
// administrador borra un registro automático queda una exclusión y no se vuelve a generar esa cantidad.

const PROCESO_ROLLO = "SUBLIMACION ROLLO";
const PROCESO_PIEZAS = "CALANDRAR";
const ORIGEN_AUTOMATICO = "sublimacion_busint";
const DESDE_DEFECTO = "2026-12-01";
const CREADO_POR = "Automático (Busint)";

const NUM = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const redondear2 = (n) => Math.round((NUM(n) + Number.EPSILON) * 100) / 100;
const normaliza = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const clave = (v) => String(v ?? "").trim().replace(/\.0+$/, "");
const normRefDefecto = (v) => String(v || "").trim().toUpperCase().replace(/-/g, "");

const esProcesoRollo = (p) => normaliza(p).startsWith(PROCESO_ROLLO);
const esProcesoPiezas = (p) => normaliza(p).startsWith(PROCESO_PIEZAS);

const claveRollo = (entrada) => `rollo_${clave(entrada)}`;
const clavePieza = (lote) => `pieza_${clave(lote)}`;

// ¿El insumo de la ficha es el papel de sublimación? («SUBLIMATION PAPER», «PAPEL SUBLIMACION…»). El «PAPER PET FILM» y otros films NO.
function esInsumoPapel(nombre) {
  const n = normaliza(nombre);
  if (!n || /PET|FILM|VINIL/.test(n)) return false;
  return /SUBLIMATION\s*PAPER|PAPEL\s+(DE\s+)?SUBLIMACION|PAPEL\s+SUBLIM|SUBLIM\w*\s+PAPER/.test(n);
}

// Metros de papel por pieza de cada referencia, de la ficha técnica de Busint («insumos dig»: Ref, Insumo, Cant; en un material «Cant» es la cantidad por prenda; ver
// getFichaMaterialesBusint). Si la misma referencia está escrita de dos formas (C5008 / C-5008) se usa COMPLETO el grupo con el ID más alto (igual que Nómina).
// Devuelve Map(refNormalizada → { ref, metros, insumo }). Referencias sin papel en la ficha no entran.
function metrosPapelPorReferencia(filasInsumos, normRef = normRefDefecto) {
  const porRef = new Map(); // refNorm → Map(refLiteral → { maxId, filas })
  (filasInsumos || []).forEach((f) => {
    if (!f || !f.Ref || !f.Insumo) return;
    const k = normRef(f.Ref);
    if (!k) return;
    const lit = String(f.Ref);
    const id = NUM(f.ID);
    if (!porRef.has(k)) porRef.set(k, new Map());
    const grupos = porRef.get(k);
    if (!grupos.has(lit)) grupos.set(lit, { maxId: id, filas: [] });
    const g = grupos.get(lit);
    if (id > g.maxId) g.maxId = id;
    g.filas.push(f);
  });
  const salida = new Map();
  porRef.forEach((grupos, k) => {
    let mejor = null;
    grupos.forEach((g, lit) => { if (!mejor || g.maxId > mejor.g.maxId) mejor = { lit, g }; });
    if (!mejor) return;
    const papel = mejor.g.filas.find((f) => esInsumoPapel(f.Insumo) && NUM(f.Cant) > 0);
    if (papel) salida.set(k, { ref: mejor.lit, metros: NUM(papel.Cant), insumo: String(papel.Insumo).trim() });
  });
  return salida;
}

// ¿Es de Zona Calor este trabajador y qué proceso tiene? Misma lógica que src/zona-calor-procesos.js (mantener igual si cambia).
const esAreaZonaCalor = (a) => { const x = normaliza(a); return x === "ZONA CALOR" || x === "ZONA DE CALOR" || x === "TERMOFIJACION"; };
const esSublimacion = (t) => !!t && esAreaZonaCalor(t.area) && normaliza(t.procesoZonaCalor) === "SUBLIMACION";

// La persona a la que se acreditan los registros: la ÚNICA activa asignada a Sublimación. Con ninguna o con varias no se genera nada y se avisa.
// (2026-12-23, a pedido de Fredy) Si no hay ninguna activa, se acredita a la persona RETIRADA con Sublimación en su ficha que siga sublimando con sueldo fijo
// (caso Víctor): la de fecha de retiro más reciente; si dos empatan, no se escoge ninguna.
// Devuelve { persona: {id, nombre}|null, motivo: ""|"sin_persona"|"varias_personas", candidatas: [nombres] }.
function personaDeSublimacion(trabajadores) {
  const todas = (trabajadores || []).filter((t) => t && esSublimacion(t));
  let candidatas = todas.filter((t) => t.activo !== false);
  if (!candidatas.length) {
    const retiradas = todas.filter((t) => t.activo === false);
    const ultima = retiradas.reduce((m, t) => (String(t.fechaRetiro || "") > m ? String(t.fechaRetiro || "") : m), "");
    candidatas = retiradas.filter((t) => String(t.fechaRetiro || "") === ultima);
  }
  if (candidatas.length === 1) return { persona: { id: candidatas[0].id, nombre: candidatas[0].nombre || "" }, motivo: "", candidatas: [candidatas[0].nombre || ""] };
  return { persona: null, motivo: candidatas.length ? "varias_personas" : "sin_persona", candidatas: candidatas.map((t) => t.nombre || "") };
}

// Una exclusión nace cuando alguien borra un registro automático: guarda la clave y la cantidad que NO debe volver a generarse. null si el registro no era automático.
function exclusionDeRegistro(r) {
  if (!r || r.origenAutomatico !== ORIGEN_AUTOMATICO || !r.claveAuto) return null;
  return { id: String(r.id), clave: String(r.claveAuto), cantidad: NUM(r.cantidad), proceso: r.proceso || "", fecha: r.fecha || "" };
}

function sumasPor(lista, fn) {
  const m = new Map();
  (lista || []).forEach((x) => { const k = fn(x); if (k) m.set(k, redondear2((m.get(k) || 0) + NUM(x.cantidad))); });
  return m;
}

// Arma lo que hay que CREAR. Entradas:
//  entradasRollo: [{ entrada, fecha, metros }]            (getEntradasSublimacionRollo)
//  lotesPiezas:   [{ numLote, ref, fecha, piezas }]       (piezasSublimacionPorLote)
//  metrosDe(ref): → { metros, insumo } | null              (metrosPapelPorReferencia)
//  reglasDe(fechaISO): → { manoObraMetro, manoObraMetroPieza }   (reglas del mes del registro)
//  persona: { id, nombre } | null;  produccion: filas de nomina_produccion;  exclusiones: [{ clave, cantidad }]
//  desde: no se generan entradas/lotes de antes de esa fecha (AAAA-MM-DD).
// Devuelve { crear, omitidos, resumen }. Un `omitido` = algo que Busint trae y no se pudo generar, con su motivo.
function planificar({ entradasRollo, lotesPiezas, metrosDe, reglasDe, persona, produccion, exclusiones, desde = DESDE_DEFECTO, ahoraISO }) {
  const crear = [];
  const omitidos = [];
  const resumen = { rollosRevisados: 0, lotesRevisados: 0, anteriores: 0, yaRegistrado: 0 };
  const ahora = ahoraISO || new Date().toISOString();
  const idsExistentes = new Set((produccion || []).map((p) => String(p?.id ?? "")));
  const excluidoPor = sumasPor(exclusiones, (x) => x?.clave);
  const registradoRollo = sumasPor((produccion || []).filter((p) => p && esProcesoRollo(p.proceso)), (p) => (clave(p.entradaBusint) ? claveRollo(p.entradaBusint) : ""));
  const registradoPiezas = sumasPor((produccion || []).filter((p) => p && esProcesoPiezas(p.proceso)), (p) => (clave(p.numLote) ? clavePieza(p.numLote) : ""));
  const base = (fecha, proceso, cantidad, precioUnidad, extra) => ({
    trabajadorId: persona.id, trabajadorNombre: persona.nombre, fecha, proceso, referencia: "", numLote: null, numPedido: null,
    cantidad, precioUnidad, total: Math.round(cantidad * precioUnidad * 100) / 100, creadoPor: CREADO_POR, creadoEn: ahora, origenAutomatico: ORIGEN_AUTOMATICO, ...extra,
  });

  (entradasRollo || []).forEach((e) => {
    if (!e || !clave(e.entrada) || !(NUM(e.metros) > 0)) return;
    if (!e.fecha || String(e.fecha) < desde) { resumen.anteriores += 1; return; }
    resumen.rollosRevisados += 1;
    const k = claveRollo(e.entrada);
    const yaEsta = redondear2((registradoRollo.get(k) || 0) + (excluidoPor.get(k) || 0));
    const pend = redondear2(NUM(e.metros) - yaEsta);
    if (!(pend > 0.005)) { resumen.yaRegistrado += 1; return; }
    if (!persona) { omitidos.push({ tipo: "rollo", clave: k, entrada: clave(e.entrada), cantidad: pend, motivo: "sin_persona" }); return; }
    const precio = NUM(reglasDe(e.fecha)?.manoObraMetro);
    if (!(precio > 0)) { omitidos.push({ tipo: "rollo", clave: k, entrada: clave(e.entrada), cantidad: pend, motivo: "sin_precio" }); return; }
    const id = `auto_rollo_${clave(e.entrada)}_${Math.round(NUM(e.metros) * 100)}`;
    if (idsExistentes.has(id)) { resumen.yaRegistrado += 1; return; }
    crear.push({ id, ...base(e.fecha, PROCESO_ROLLO, pend, precio, { entradaBusint: clave(e.entrada), claveAuto: k }) });
  });

  (lotesPiezas || []).forEach((l) => {
    if (!l || !clave(l.numLote) || !(NUM(l.piezas) > 0)) return;
    if (!l.fecha || String(l.fecha) < desde) { resumen.anteriores += 1; return; }
    resumen.lotesRevisados += 1;
    const k = clavePieza(l.numLote);
    const yaEsta = redondear2((registradoPiezas.get(k) || 0) + (excluidoPor.get(k) || 0));
    const pend = redondear2(NUM(l.piezas) - yaEsta);
    if (!(pend > 0.5)) { resumen.yaRegistrado += 1; return; }
    const item = { tipo: "pieza", clave: k, numLote: clave(l.numLote), ref: l.ref || "", cantidad: pend };
    if (!persona) { omitidos.push({ ...item, motivo: "sin_persona" }); return; }
    if (!l.ref) { omitidos.push({ ...item, motivo: "sin_referencia" }); return; }
    const m = metrosDe(l.ref);
    if (!m || !(NUM(m.metros) > 0)) { omitidos.push({ ...item, motivo: "sin_metros_papel" }); return; }
    const tarifa = NUM(reglasDe(l.fecha)?.manoObraMetroPieza);
    if (!(tarifa > 0)) { omitidos.push({ ...item, motivo: "sin_precio" }); return; }
    const precio = Math.round(NUM(m.metros) * tarifa);
    const id = `auto_pieza_${clave(l.numLote)}_${Math.round(NUM(l.piezas))}`;
    if (idsExistentes.has(id)) { resumen.yaRegistrado += 1; return; }
    crear.push({ id, ...base(l.fecha, PROCESO_PIEZAS, pend, precio, { referencia: String(l.ref).trim(), numLote: clave(l.numLote), claveAuto: k, metrosPapelPorPieza: NUM(m.metros) }) });
  });

  return { crear, omitidos, resumen };
}

module.exports = {
  PROCESO_ROLLO, PROCESO_PIEZAS, ORIGEN_AUTOMATICO, DESDE_DEFECTO, CREADO_POR, esProcesoRollo, esProcesoPiezas, claveRollo, clavePieza,
  esInsumoPapel, metrosPapelPorReferencia, personaDeSublimacion, exclusionDeRegistro, planificar,
};

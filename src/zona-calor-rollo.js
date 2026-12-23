// (2026-12-01, a pedido de Fredy) Sublimación ROLLO A ROLLO registrada a mano en Registrar Producción, POR ENTRADA de Busint (no por lote: las salidas y entradas de
// tela de la planta 1018 no traen lote). La encargada (líder de Zona Calor) elige la entrada y la persona; Nómina valora a $700/m (mano de obra), no a los $3.500/m
// que se cargan al lote. Regla dura: lo registrado en una entrada nunca puede pasar de sus metros. Funciones PURAS, sin red (con pruebas).
//
// El proceso se llama «SUBLIMACION ROLLO» para NO chocar con «SUBLIMACION» de Busint (que son PIEZAS por lote: CAMICU, MANGA…, ver sublimacion-lote-diagnostico).
// Cada registro guarda `entradaBusint` (N.º de la entrada de la planta 1018) en nomina_produccion.
// Misma lógica y mismo nombre en functions/sublimacion-busint.js (auditoría); mantener igual si cambia.

export const PROCESO_SUBLIMACION_ROLLO = "SUBLIMACION ROLLO";

const NUM = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const redondear2 = (n) => Math.round((NUM(n) + Number.EPSILON) * 100) / 100;
const normaliza = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const claveEntrada = (v) => String(v ?? "").trim().replace(/\.0+$/, "");

// ¿Este proceso es la sublimación rollo a rollo? («SUBLIMACION ROLLO», «Sublimación rollo a rollo»…). «SUBLIMACION» solo (piezas) NO lo es.
export function esProcesoRollo(proceso) {
  return normaliza(proceso).startsWith(PROCESO_SUBLIMACION_ROLLO);
}

// (2026-12-01, a pedido de Fredy) Sublimación PIEZA A PIEZA: en Nómina el proceso es «CALANDRAR» (su precio máximo sale de la ficha técnica, insumo con ese mismo
// nombre) y en Busint las piezas de la planta 1018 vienen como «SUBLIMACION» por lote. Misma lógica en functions/sublimacion-busint.js.
export const PROCESO_CALANDRAR = "CALANDRAR";
export const PROCESO_BUSINT_PIEZAS = "SUBLIMACION";
export function esProcesoCalandrar(proceso) {
  return normaliza(proceso).startsWith(PROCESO_CALANDRAR);
}
// (2026-12-23, a pedido de Fredy) Precio máximo de CALANDRAR calculado en ATLAS cuando la ficha de Busint no trae el insumo «CALANDRAR»: metros de papel por pieza de la
// ficha × mano de obra por metro de pieza a pieza (Reglas y precios) del mes de la fecha del registro. Es la misma cuenta del registro automático
// (Math.round(metros × tarifa)). `datos` = calandrarAtlas de getCostosProcesoDesdeBusintPorReferencia: { metros, tarifaBase, tarifas: [{ desde: "AAAA-MM-01", valor }] }.
// Devuelve { precio, metros, tarifa, desde } o null si no hay metros o tarifa.
export function precioCalandrarAtlas(datos, fechaISO) {
  const metros = NUM(datos?.metros);
  if (!(metros > 0)) return null;
  const tope = `${String(fechaISO || "").slice(0, 7)}-01`;
  const lista = (datos?.tarifas || []).filter((t) => t && /^\d{4}-\d{2}-\d{2}$/.test(String(t.desde || "")) && NUM(t.valor) > 0 && t.desde <= tope).sort((a, b) => b.desde.localeCompare(a.desde));
  const t = lista[0] || null;
  const tarifa = t ? NUM(t.valor) : NUM(datos?.tarifaBase);
  if (!(tarifa > 0)) return null;
  return { precio: Math.round(metros * tarifa), metros, tarifa, desde: t ? t.desde : null };
}
// Nombre con el que Busint conoce el proceso (para buscar sus piezas por lote). Los demás procesos se llaman igual en los dos lados.
export function procesoBusintDe(proceso) {
  return esProcesoCalandrar(proceso) ? PROCESO_BUSINT_PIEZAS : proceso;
}

// Metros ya registrados por entrada (suma de TODAS las personas y fechas). Solo filas del proceso rollo que traen `entradaBusint`; `excluirId` deja fuera un
// registro (para validar su edición).
export function registradoPorEntrada(produccion, excluirId = null) {
  const m = new Map();
  (produccion || []).forEach((p) => {
    if (!p || !esProcesoRollo(p.proceso)) return;
    if (excluirId && p.id === excluirId) return;
    const k = claveEntrada(p.entradaBusint);
    if (!k) return;
    m.set(k, redondear2((m.get(k) || 0) + NUM(p.cantidad)));
  });
  return m;
}

// Lo que queda por registrar de una entrada.
export function saldoDeEntrada(entradas, numero, produccion, excluirId = null) {
  const k = claveEntrada(numero);
  const e = (entradas || []).find((x) => claveEntrada(x.entrada) === k);
  if (!e) return null;
  const reg = registradoPorEntrada(produccion, excluirId).get(k) || 0;
  return redondear2(NUM(e.metros) - reg);
}

// Estado de cada entrada de Busint frente a lo registrado en Nómina. `mm` ("AAAA-MM") deja solo las entradas de ese mes; sin `mm`, todas las que vinieron.
export function saldosEntradasRollo({ entradas, produccion, mm = null }) {
  const reg = registradoPorEntrada(produccion);
  const todas = (entradas || []).filter((e) => e && NUM(e.metros) > 0);
  const lista = todas
    .filter((e) => !mm || String(e.fecha || "").slice(0, 7) === mm)
    .map((e) => {
      const registrado = reg.get(claveEntrada(e.entrada)) || 0;
      const saldo = redondear2(NUM(e.metros) - registrado);
      const estado = registrado <= 0 ? "sin_registrar" : saldo > 0.005 ? "parcial" : saldo < -0.005 ? "excedida" : "completa";
      return { entrada: claveEntrada(e.entrada), fecha: e.fecha || "", salida: e.salida || "", metros: redondear2(e.metros), registrado, saldo, estado };
    })
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || Number(b.entrada) - Number(a.entrada));
  // Registros de ese mes con una entrada que Busint no trae (borrada, o aún sin leer): se avisan, no se descartan.
  const conocidas = new Set(todas.map((e) => claveEntrada(e.entrada)));
  const huerfanos = new Map();
  (produccion || []).forEach((p) => {
    if (!p || !esProcesoRollo(p.proceso)) return;
    if (mm && String(p.fecha || "").slice(0, 7) !== mm) return;
    const k = claveEntrada(p.entradaBusint);
    if (!k || conocidas.has(k)) return;
    huerfanos.set(k, redondear2((huerfanos.get(k) || 0) + NUM(p.cantidad)));
  });
  const pendientes = lista.filter((x) => x.estado === "sin_registrar" || x.estado === "parcial");
  return {
    lista,
    pendientes,
    excedidas: lista.filter((x) => x.estado === "excedida"),
    huerfanos: [...huerfanos.entries()].map(([entrada, registrado]) => ({ entrada, registrado })),
    totales: {
      metros: redondear2(lista.reduce((s, x) => s + x.metros, 0)),
      registrado: redondear2(lista.reduce((s, x) => s + x.registrado, 0)),
      pendiente: redondear2(pendientes.reduce((s, x) => s + x.saldo, 0)),
    },
  };
}

// (2026-12-01, a pedido de Fredy) Registros AUTOMÁTICOS de Nómina (functions/sublimacion-automatica.js): llevan `origenAutomatico` y `claveAuto`. Si un administrador borra uno,
// queda una exclusión (colección nomina_auto_exclusiones) con la clave y la cantidad para que la función diaria no vuelva a generar esa cantidad. Misma lógica y mismo nombre
// de origen en el servidor; mantener igual si cambia. null si el registro no es automático.
export const ORIGEN_SUBLIMACION_AUTOMATICA = "sublimacion_busint";
export function exclusionDeRegistroAutomatico(r) {
  if (!r || r.origenAutomatico !== ORIGEN_SUBLIMACION_AUTOMATICA || !r.claveAuto) return null;
  return { id: String(r.id), clave: String(r.claveAuto), cantidad: NUM(r.cantidad), proceso: r.proceso || "", fecha: r.fecha || "" };
}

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

// Une cabecera (número → { fecha, planta }) a partir de filas con Entrada/Salida + Codplanta + Fecha.
function cabecerasPorNumero(filas, reNumero) {
  const m = new Map();
  (filas || []).forEach((f) => {
    const cNum = col(f, reNumero);
    const cPlanta = col(f, /^codplanta$/i);
    if (!cNum || !cPlanta) return;
    const cFecha = col(f, /^fecha$/i) || col(f, /^fecha/i);
    m.set(clave(f[cNum]), { planta: clave(f[cPlanta]), fecha: fechaISO(f[cFecha]) });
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

// Entradas que regresan sublimadas y salidas de tela, de la planta 1018.
function calcularSublimacion({ cabEntradas, detEntradas, cabSalidas, detSalidas, nombresComp, planta = PLANTA_SUBLIMACION }) {
  const avisos = [];
  const cabE = cabecerasPorNumero(cabEntradas, /^entrada$/i);
  const cabS = cabecerasPorNumero(cabSalidas, /^salida$/i);
  if (!cabE.size) avisos.push("No encontré la cabecera de entradas de planta (columnas Entrada, Codplanta, Fecha).");
  if (!cabS.size) avisos.push("No encontré la cabecera de salidas a planta (columnas Salida, Codplanta, Fecha).");
  const ent = sumarDetalle({ detalle: detEntradas, cabeceras: cabE, reNumero: /^entrada$/i, nombresComp, planta, acepta: (nom) => RE_SUBLIMADA.test(nom) });
  const sal = sumarDetalle({ detalle: detSalidas, cabeceras: cabS, reNumero: /^salida$/i, nombresComp, planta, acepta: (nom) => !!nom && !RE_PAPEL.test(nom) });
  if (ent.sinFecha) avisos.push(`${ent.sinFecha} m de entradas sin fecha en la cabecera (no se pudieron poner en un día).`);
  // Diagnóstico: qué componentes (sin filtrar) tienen las entradas y salidas de la planta, para ver si el filtro «sublimad» acierta.
  const todoE = sumarDetalle({ detalle: detEntradas, cabeceras: cabE, reNumero: /^entrada$/i, nombresComp, planta, acepta: () => true });
  const todoS = sumarDetalle({ detalle: detSalidas, cabeceras: cabS, reNumero: /^salida$/i, nombresComp, planta, acepta: () => true });
  const top = (lineas) => {
    const m = new Map();
    lineas.forEach((l) => { const k = `${l.codcomp} ${l.componente}`; m.set(k, (m.get(k) || 0) + l.metros); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([componente, metros]) => ({ componente, metros: Math.round(metros) }));
  };
  const componentesEntrada = top(todoE.lineas);
  const componentesSalida = top(todoS.lineas);
  const porSalida = new Map();
  sal.lineas.forEach((l) => {
    const s = porSalida.get(l.numero) || { salida: l.numero, fecha: l.fecha, metros: 0, componentes: new Set() };
    s.metros += l.metros;
    s.componentes.add(l.componente);
    porSalida.set(l.numero, s);
  });
  const salidas = [...porSalida.values()].map((s) => ({ salida: s.salida, fecha: s.fecha, metros: s.metros, detalle: [...s.componentes].slice(0, 3).join(", ") }));
  return {
    metrosPorDia: ent.porDia,
    entradas: ent.lineas,
    salidas,
    mapeo: { cabecerasEntrada: cabE.size, cabecerasSalida: cabS.size, lineasEntradaSublimada: ent.lineas.length, lineasSalidaTela: sal.lineas.length, lineasEntrada1018SinFiltro: todoE.lineas.length, lineasSalida1018SinFiltro: todoS.lineas.length, componentesEntrada, componentesSalida },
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

module.exports = { calcularSublimacion, asignarRegresados, fechaISO, cabecerasPorNumero, PLANTA_SUBLIMACION };

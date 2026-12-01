// Auditoría de nómina fiscal: ATLAS vs TNS (Balance de Comprobación, cuentas 5105) para Yanko e Indutex.
// Lógica pura (sin React ni Firebase). La pantalla trae el Balance de TNS y se lo pasa a construirComparacion(); después
// diagnosticar() mira las ausencias del mes de cada trabajador y propone la causa probable de cada diferencia.
//
// Reglas (2026-12-01, a pedido de Fredy):
//  - «Cuadra» = ningún concepto de devengados ni de provisiones se aleja de TNS más que la tolerancia (por defecto $200).
//  - El neto (lo que realmente se paga) se compara contra los créditos de «Salarios por pagar» de TNS, pero NO decide el estado:
//    se muestra aparte, porque esa cuenta puede traer otros movimientos.
//  - Los intereses de cesantías tienen una diferencia de método conocida con TNS (TNS los calcula sobre acumulado) y se avisan aparte.

export const CONCEPTOS = [
  { key: "sal", label: "Salarios", cuenta: "510506.01", grupo: "devengado" },
  { key: "inc", label: "Incapacidades", cuenta: "510506.06", grupo: "devengado" },
  { key: "aux", label: "Auxilio transp.", cuenta: "510527.01", grupo: "devengado" },
  { key: "ces", label: "Cesantías", cuenta: "510530.01", grupo: "provision" },
  { key: "int", label: "Int. cesantías", cuenta: "510533.01", grupo: "provision" },
  { key: "pri", label: "Prima", cuenta: "510536.01", grupo: "provision" },
  { key: "vac", label: "Vacaciones", cuenta: "510539.01", grupo: "provision" },
  { key: "bon", label: "Bonificaciones", cuenta: "510548.01", grupo: "devengado" },
];
// Checklist de la pantalla (2026-12-01, a pedido de Fredy): los ítems que de verdad lleva TNS en la nómina fiscal, en este orden.
// «Ausencias» = incapacidades (cuenta 510506.06). Prima, auxilio y bonificaciones no entran al checklist.
export const ITEMS_CHECKLIST = [
  { key: "sal", label: "Sueldo" },
  { key: "vac", label: "Vacaciones" },
  { key: "ces", label: "Cesantías" },
  { key: "int", label: "Intereses", informativo: true }, // diferencia de método con TNS: se muestra pero no cuenta en «por revisar» (decisión de Fredy, 2026-12-01)
  { key: "inc", label: "Ausencias" },
];
export const APORTES = [
  { key: "pen", label: "Pensión empleador", cuenta: "510570.01", campo: "pensionEmpleador" },
  { key: "arl", label: "ARL", cuenta: "510568.01", campo: "arlEmpleador" },
  { key: "caj", label: "Caja de compensación", cuenta: "510572.01", campo: "cajaCompensacionEmpleador" },
];
export const CUENTA_NETO_DEFECTO = { desde: "250500", hasta: "250599" }; // Salarios por pagar
export const MOTIVOS_SIN_SUELDO = ["Licencia No Remunerada", "Suspensión de Contrato"];

export const nitBase = (v) => String(v || "").split("-")[0].replace(/\D/g, "");
export const claveNombre = (v) =>
  String(v || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");

// TNS manda los valores como texto: acepta "1.234.567,89" y "1234567.89".
export function numTNS(v) {
  if (v === null || v === undefined) return 0;
  let t = String(v).trim().replace(/[^0-9,.\-]/g, "");
  if (!t) return 0;
  if (t.includes(",") && t.includes(".")) {
    t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (t.includes(",")) {
    t = /,\d{1,2}$/.test(t) ? t.replace(",", ".") : t.replace(/,/g, "");
  } else if (t.includes(".") && (t.split(".").length > 2 || /\.\d{3}$/.test(t))) {
    t = t.replace(/\./g, "");
  }
  const n = Number(t);
  return Number.isNaN(n) ? 0 : n;
}
const r2 = (n) => Math.round(n * 100) / 100;
const n0 = (x) => Number(x) || 0;

// Arma la comparación de UN mes y UNA empresa.
//  cuentas: Balance de TNS (cuentas 5105) · cuentasNeto: Balance de «Salarios por pagar» (o null si no se pudo leer)
//  liquidaciones: { F, FD, D } = quincenas guardadas de Fiscal, Fiscal Destajo y Destajo
export function construirComparacion({ cuentas, cuentasNeto = null, empresa, mes, trabajadores, liquidaciones }) {
  const valorCuenta = (c) => r2(numTNS(c.totalDebito) - numTNS(c.totalCredito));
  const porCodigo = new Map((cuentas || []).map((c) => [String(c.codigo || "").trim(), c]));

  // --- Lado TNS: por tercero ---
  const porTercero = new Map();
  for (const conc of CONCEPTOS) {
    const c = porCodigo.get(conc.cuenta);
    if (!c) continue;
    for (const t of Array.isArray(c.terceros) ? c.terceros : []) {
      const k = nitBase(t.nit) || claveNombre(t.nombre);
      if (!porTercero.has(k)) porTercero.set(k, { nit: nitBase(t.nit), nombre: t.nombre || "", tns: {}, netoTns: null });
      const fila = porTercero.get(k);
      fila.tns[conc.key] = (fila.tns[conc.key] || 0) + r2(numTNS(t.totalDebito) - numTNS(t.totalCredito));
    }
  }
  // Neto: créditos de Salarios por pagar por tercero (lo que TNS dejó por pagar de la nómina; los pagos son débitos y no cuentan).
  const netoDisponible = Array.isArray(cuentasNeto) && cuentasNeto.length > 0;
  if (netoDisponible) {
    for (const c of cuentasNeto) {
      for (const t of Array.isArray(c.terceros) ? c.terceros : []) {
        const k = nitBase(t.nit) || claveNombre(t.nombre);
        if (!porTercero.has(k)) porTercero.set(k, { nit: nitBase(t.nit), nombre: t.nombre || "", tns: {}, netoTns: null });
        const fila = porTercero.get(k);
        fila.netoTns = (fila.netoTns || 0) + numTNS(t.totalCredito);
      }
    }
  }

  // --- Lado ATLAS: por trabajador ---
  const enMes = (l) => String(l.periodoId || "").startsWith(`${mes}-Q`);
  const trabPorId = new Map((trabajadores || []).map((t) => [t.id, t]));
  const porTrab = new Map();
  let nLiquidaciones = 0;
  const sumar = (l, tipo) => {
    const t = trabPorId.get(l.trabajadorId);
    if (!t) return;
    const emp = String(t.empleador || "").toUpperCase();
    if (empresa === "yanko" && emp === "INDUTEX") return;
    if (empresa === "indutex" && emp !== "INDUTEX") return;
    nLiquidaciones++;
    if (!porTrab.has(t.id)) porTrab.set(t.id, { t, atlas: {}, aportes: {}, tipos: new Set(), netoAtlas: 0, desc: { eps: 0, pension: 0, cobros: 0, deducciones: 0 } });
    const f = porTrab.get(t.id);
    f.tipos.add(tipo);
    const sueldo = n0(l.sueldoQuincena) || n0(l.sueldoFijoQuincena);
    const auxilio = n0(l.auxilioQuincena) || n0(l.auxilioFijoQuincena);
    const add = (k, v) => { f.atlas[k] = (f.atlas[k] || 0) + v; };
    add("sal", sueldo - n0(l.descuentoIncap));
    add("inc", n0(l.incapDevengado));
    add("aux", auxilio);
    add("ces", n0(l.cesantiasPeriodo));
    add("int", n0(l.interesesPeriodo));
    add("pri", n0(l.primaPeriodo));
    add("vac", n0(l.vacacionesPeriodo));
    add("bon", n0(l.bonificacionPuntual));
    for (const ap of APORTES) f.aportes[ap.key] = (f.aportes[ap.key] || 0) + n0(l[ap.campo]);
    f.netoAtlas += n0(l.netoAPagar);
    f.desc.eps += n0(l.epsTrabajador);
    f.desc.pension += n0(l.pensionTrabajador);
    f.desc.cobros += n0(l.descuentoCobros);
    f.desc.deducciones += n0(l.descuentoDeducciones);
  };
  (liquidaciones.F || []).filter(enMes).forEach((l) => sumar(l, "Fiscal"));
  (liquidaciones.FD || []).filter(enMes).forEach((l) => sumar(l, "Fiscal Destajo"));
  (liquidaciones.D || []).filter(enMes).forEach((l) => sumar(l, "Destajo"));

  // --- Cruce: cédula / código TNS, y si no, nombre ---
  const terceros = [...porTercero.values()];
  const usados = new Set();
  const filas = [];
  for (const { t, atlas, aportes, tipos, netoAtlas, desc } of porTrab.values()) {
    const ced = nitBase(t.cedula) || nitBase(t.tnsCodigo);
    let ter = terceros.find((x) => !usados.has(x) && x.nit && (x.nit === nitBase(t.cedula) || x.nit === nitBase(t.tnsCodigo)));
    if (!ter) ter = terceros.find((x) => !usados.has(x) && claveNombre(x.nombre) === claveNombre(t.nombre));
    if (ter) usados.add(ter);
    filas.push({ id: t.id, trabajadorId: t.id, nombre: t.nombre, cedula: ced, tipos: [...tipos].join(" + "), tipoNomina: t.tipoNomina || "", atlas, aportes, netoAtlas, desc, tns: ter ? ter.tns : null, netoTns: ter ? ter.netoTns : null, nombreTns: ter?.nombre || "" });
  }
  for (const ter of terceros) {
    if (usados.has(ter)) continue;
    const tieneConceptos = Object.values(ter.tns).some((v) => Math.abs(v) > 0);
    if (!tieneConceptos) continue; // solo aparece en Salarios por pagar: no es un trabajador de la nómina 5105
    filas.push({ id: `tns_${ter.nit || ter.nombre}`, trabajadorId: "", nombre: ter.nombre, cedula: ter.nit, tipos: "", tipoNomina: "", atlas: null, aportes: null, netoAtlas: 0, desc: null, tns: ter.tns, netoTns: ter.netoTns, nombreTns: ter.nombre, soloTns: true });
  }
  const filasCalc = filas.map((f) => {
    const difs = {};
    let difTotal = 0, totAtlas = 0, totTns = 0;
    for (const c of CONCEPTOS) {
      const a = f.atlas ? Math.round(f.atlas[c.key] || 0) : 0;
      const t = f.tns ? Math.round(f.tns[c.key] || 0) : 0;
      difs[c.key] = { a, t, d: a - t };
      difTotal += a - t; totAtlas += a; totTns += t;
    }
    return { ...f, difs, difTotal, totAtlas, totTns, soloAtlas: !f.tns && !f.soloTns };
  });
  const totalesAportes = APORTES.map((ap) => {
    const c = porCodigo.get(ap.cuenta);
    const tns = c ? valorCuenta(c) : null;
    const atlas = filasCalc.reduce((s, f) => s + (f.aportes?.[ap.key] || 0), 0);
    return { ...ap, id: ap.key, tns, atlas: Math.round(atlas), dif: tns === null ? null : Math.round(atlas - tns) };
  });
  return { filas: filasCalc, totalesAportes, nCuentas: (cuentas || []).length, netoDisponible, nLiquidaciones };
}

// Estado de un ítem para un trabajador: "ok" (dentro de la tolerancia), "mal" (se aleja más que la tolerancia),
// "na" (no hay valor en ninguno de los dos lados) o "sin" (el trabajador no está en uno de los dos sistemas).
export function estadoItem(fila, key, tol = 200) {
  if (fila.soloTns || fila.soloAtlas || !fila.difs || !fila.difs[key]) return "sin";
  const x = fila.difs[key];
  if (Math.abs(x.d) > tol) return "mal";
  if (x.a === 0 && x.t === 0) return "na";
  return "ok";
}

// Ausencias del trabajador en el mes, ya medidas: [{ motivo, desde, hasta, dias }]
// Devuelve { estado, causas: [{ codigo, nivel, texto }], conceptos: [keys con diferencia] }
//  estado: "cuadra" | "revisar" | "soloTns" | "soloAtlas"
export function diagnosticar(fila, ausenciasDelMes = [], tol = 200, items = null) {
  if (fila.soloTns) {
    return { estado: "soloTns", conceptos: [], items: {}, causas: [{ codigo: "solo_tns", nivel: "alto", texto: "Está en TNS pero ATLAS no tiene liquidación suya en el mes: revisa que sus quincenas estén confirmadas y que su cédula o Código TNS coincida." }] };
  }
  if (fila.soloAtlas) {
    return { estado: "soloAtlas", conceptos: [], items: {}, causas: [{ codigo: "solo_atlas", nivel: "alto", texto: "Está liquidado en ATLAS pero no tiene movimientos en TNS: revisa su cédula o Código TNS y que TNS ya haya contabilizado la nómina." }] };
  }
  const dif = (k) => fila.difs[k].d;
  const grande = (k) => Math.abs(dif(k)) > tol;
  const conItems = CONCEPTOS.filter((c) => (!items || items.includes(c.key)) && grande(c.key)).map((c) => c.key);
  // Los ítems «informativos» (Intereses) se muestran pero no deciden el estado.
  const informativos = items ? ITEMS_CHECKLIST.filter((i) => i.informativo).map((i) => i.key) : [];
  const conceptos = conItems.filter((k) => !informativos.includes(k));
  const causas = [];
  const aus = ausenciasDelMes || [];
  const texto = (lista) => lista.map((a) => `${a.motivo} (${a.dias} ${a.dias === 1 ? "día" : "días"})`).join(", ");
  const incaps = aus.filter((a) => a.motivo === "Incapacidad");
  const sinSueldo = aus.filter((a) => MOTIVOS_SIN_SUELDO.includes(a.motivo));
  const otrasFiscales = aus.filter((a) => a.motivo !== "Incapacidad" && !MOTIVOS_SIN_SUELDO.includes(a.motivo) && ["Vacaciones", "Licencia Remunerada", "Licencia Maternidad/Paternidad", "Luto"].includes(a.motivo));

  if (conItems.includes("int") && !conItems.includes("ces")) {
    causas.push({ codigo: "intereses_metodo", nivel: "info", texto: "Intereses de cesantías: diferencia de método conocida con TNS (TNS los calcula sobre el acumulado). No afecta el neto, solo la provisión." });
  }
  if (conceptos.includes("inc")) {
    if (incaps.length && !(fila.tns && fila.tns.inc)) causas.push({ codigo: "incap_sin_tns", nivel: "alto", texto: `ATLAS tiene ${texto(incaps)} en el mes pero TNS no registró incapacidad: revisa que la novedad esté cargada en TNS.` });
    else if (!incaps.length && fila.tns && fila.tns.inc) causas.push({ codigo: "incap_solo_tns", nivel: "alto", texto: "TNS tiene una incapacidad que ATLAS no registró: falta el motivo «Incapacidad» en Motivos de Ausencia." });
    else causas.push({ codigo: "incap_valor", nivel: "medio", texto: `La incapacidad existe en los dos lados pero con valor distinto${incaps.length ? ` (ATLAS: ${texto(incaps)})` : ""}: revisa el origen (general o laboral), los días a cargo de la empresa y el piso del mínimo.` });
  }
  if (conceptos.includes("sal")) {
    if (sinSueldo.length || otrasFiscales.length || incaps.length) {
      const lista = [...sinSueldo, ...otrasFiscales, ...incaps];
      causas.push({ codigo: "sal_ausencia", nivel: "alto", texto: `ATLAS tiene ausencias del mes (${texto(lista)}): confirma que TNS las trató igual (novedad de ausentismo cargada y mismos días).` });
    } else {
      causas.push({ codigo: "sal_sin_ausencia", nivel: "medio", texto: "Salario distinto y sin ausencias registradas en ATLAS: puede ser una novedad cargada solo en TNS, días trabajados distintos o un cambio de sueldo." });
    }
  }
  if (conceptos.includes("aux") && !conceptos.includes("sal")) {
    causas.push({ codigo: "aux", nivel: "medio", texto: aus.length ? `Auxilio de transporte distinto con ausencias en el mes (${texto(aus)}): revisa los días que TNS contó.` : "Auxilio de transporte distinto: revisa los días trabajados o el valor del auxilio." });
  }
  if (conceptos.includes("bon")) {
    causas.push({ codigo: "bon", nivel: "medio", texto: "Bonificación registrada solo en uno de los dos sistemas o con valor distinto." });
  }
  const provs = conceptos.filter((k) => ["ces", "pri", "vac", "int"].includes(k));
  if (provs.length && !conceptos.some((k) => ["sal", "inc", "aux", "bon"].includes(k)) && !causas.some((c) => c.codigo === "intereses_metodo" && provs.length === 1)) {
    causas.push({ codigo: "prov_menor", nivel: "info", texto: "Solo difieren las provisiones: suelen ser fracciones (TNS usa 1/12 y 15/360, ATLAS 0,0833 y 0,0417) o la base con ausencias." });
  } else if (provs.length && conceptos.some((k) => ["sal", "inc", "aux"].includes(k))) {
    causas.push({ codigo: "prov_base", nivel: "info", texto: "Las provisiones difieren porque cambió la base (salario, auxilio o incapacidad); se corrigen solas al cuadrar esos conceptos." });
  }
  if (fila.netoTns !== null && fila.netoTns !== undefined) {
    const dn = Math.round(fila.netoAtlas - fila.netoTns);
    if (Math.abs(dn) > tol) {
      const d = fila.desc || {};
      causas.push({ codigo: "neto", nivel: "medio", texto: `Neto distinto en ${Math.abs(dn).toLocaleString("es-CO")} (${dn > 0 ? "ATLAS paga más" : "TNS deja más por pagar"}). Descuentos de ATLAS: salud ${Math.round(d.eps || 0).toLocaleString("es-CO")}, pensión ${Math.round(d.pension || 0).toLocaleString("es-CO")}, cobros ${Math.round(d.cobros || 0).toLocaleString("es-CO")}, deducciones ${Math.round(d.deducciones || 0).toLocaleString("es-CO")}.` });
    }
  }
  if (conceptos.length && !causas.length) {
    causas.push({ codigo: "sin_explicacion", nivel: "alto", texto: "Sin explicación aparente: revisa a mano este trabajador." });
  }
  const estadosItem = {};
  CONCEPTOS.forEach((c) => { estadosItem[c.key] = estadoItem(fila, c.key, tol); });
  return { estado: conceptos.length ? "revisar" : "cuadra", conceptos, informativos: conItems.filter((k) => informativos.includes(k)), causas, items: estadosItem };
}

// Resumen del mes: contadores por estado, totales por concepto y neto.
export function resumir(comparacion, ausenciasPorTrabajador = new Map(), tol = 200, items = null) {
  const filas = comparacion.filas.map((f) => ({ ...f, diag: diagnosticar(f, ausenciasPorTrabajador.get(f.trabajadorId) || [], tol, items) }));
  const cuenta = (e) => filas.filter((f) => f.diag.estado === e).length;
  const porConcepto = CONCEPTOS.filter((c) => !items || items.includes(c.key)).map((c) => {
    const informativo = !!(items && ITEMS_CHECKLIST.find((i) => i.key === c.key)?.informativo);
    const atlas = filas.reduce((s, f) => s + (f.difs[c.key]?.a || 0), 0);
    const tns = filas.reduce((s, f) => s + (f.difs[c.key]?.t || 0), 0);
    return { ...c, informativo, atlas, tns, dif: atlas - tns, nRevisar: filas.filter((f) => f.diag.conceptos.includes(c.key)).length };
  });
  const totalAtlas = porConcepto.reduce((s, c) => s + c.atlas, 0);
  const totalTns = porConcepto.reduce((s, c) => s + c.tns, 0);
  const decisivos = porConcepto.filter((c) => !c.informativo);
  const atlasDecisivo = decisivos.reduce((s, c) => s + c.atlas, 0);
  const tnsDecisivo = decisivos.reduce((s, c) => s + c.tns, 0);
  const netoAtlas = filas.reduce((s, f) => s + (f.netoAtlas || 0), 0);
  const netoTns = comparacion.netoDisponible ? filas.reduce((s, f) => s + (f.netoTns || 0), 0) : null;
  const nNeto = comparacion.netoDisponible ? filas.filter((f) => f.netoTns !== null && f.netoTns !== undefined && Math.abs(Math.round((f.netoAtlas || 0) - f.netoTns)) > tol).length : null;
  return {
    filas,
    cuadran: cuenta("cuadra"), revisar: cuenta("revisar"), soloTns: cuenta("soloTns"), soloAtlas: cuenta("soloAtlas"),
    total: filas.length,
    checklist: (items ? ITEMS_CHECKLIST.filter((i) => items.includes(i.key)) : ITEMS_CHECKLIST).map((i) => {
      const est = filas.map((f) => f.diag.items?.[i.key] || "sin");
      const n = (e) => est.filter((x) => x === e).length;
      return { ...i, informativo: !!i.informativo, ok: n("ok"), mal: n("mal"), na: n("na"), sin: n("sin"), total: est.length };
    }),
    porConcepto, totalAtlas, totalTns, difTotal: totalAtlas - totalTns,
    // Sin los ítems informativos (Intereses): es la diferencia que sí hay que mirar.
    atlasDecisivo, tnsDecisivo, difDecisiva: atlasDecisivo - tnsDecisivo,
    netoAtlas: Math.round(netoAtlas), netoTns: netoTns === null ? null : Math.round(netoTns), nNeto,
    aportes: comparacion.totalesAportes,
    sinLiquidacionesAtlas: comparacion.nLiquidaciones === 0,
    sinDatosTns: comparacion.nCuentas === 0,
  };
}

// Meses AAAA-MM entre dos meses (incluidos), máximo `tope`.
export function mesesEntre(desde, hasta, tope = 6) {
  const out = [];
  let [y, m] = String(desde).split("-").map(Number);
  const [yf, mf] = String(hasta).split("-").map(Number);
  while ((y < yf || (y === yf && m <= mf)) && out.length < tope) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

// ─── Piezas que comparten la pantalla de Nómina y la tarjeta de Mi Día ───────────────────────────────────────────────────────────────────────────

// Sucursal de TNS de la empresa: la guardada en «Comparar con TNS → Por trabajador» (localStorage) o la de siempre (00 Yanko, 02 Indutex).
export function sucursalTNS(empresa) {
  try { const g = window.localStorage.getItem(`tns_sucursal_${empresa}`); if (g) return g; } catch (e) { /* sin almacenamiento */ }
  return empresa === "indutex" ? "02" : "00";
}

// Último día del mes AAAA-MM como AAAA-MM-DD.
export const finDeMes = (mes) => `${mes}-${String(new Date(Number(String(mes).slice(0, 4)), Number(String(mes).slice(5, 7)), 0).getDate()).padStart(2, "0")}`;

// Balance de Comprobación de TNS de un mes y un rango de cuentas. `llamar` = httpsCallable(fx, "probarBalanceTNS", { timeout }). Devuelve la lista de cuentas.
export async function consultarBalanceTNS(llamar, { empresa, mes, sucursal, cuentaInicial, cuentaFinal }) {
  const resp = await llamar({ empresa, fechaInicial: `${mes}-01`, fechaFinal: finDeMes(mes), cuentaInicial, cuentaFinal, codigosucursal: sucursal });
  const d = resp?.data;
  if (!d || d.ok === false) throw new Error(d?.error || d?.mensaje || "TNS no devolvió el Balance de ese mes. Revisa la sucursal y que el mes esté cerrado en TNS.");
  return Array.isArray(d.data?.data) ? d.data.data : [];
}

// Ausencias fiscales de cada trabajador en el mes, ya medidas: Map(trabajadorId → [{ motivo, desde, hasta, dias }]).
// `medir(ausencia, ini, fin)` devuelve { diasHabiles, diasCalendario } (medirAusenciaEnRango de Nómina). Vacaciones = días hábiles; los demás motivos = días calendario.
export function ausenciasFiscalesDelMes(ausencias, mes, medir, motivosFiscales) {
  const ini = `${mes}-01`;
  const fin = finDeMes(mes);
  const m = new Map();
  (ausencias || []).forEach((a) => {
    if (!a.trabajadorId || !(motivosFiscales || []).includes(a.motivo)) return;
    const f = a.fechaFin || a.fechaInicio;
    if (!a.fechaInicio || a.fechaInicio > fin || f < ini) return;
    const med = medir(a, ini, fin) || {};
    const dias = a.motivo === "Vacaciones" ? med.diasHabiles : med.diasCalendario;
    if (!dias) return;
    if (!m.has(a.trabajadorId)) m.set(a.trabajadorId, []);
    m.get(a.trabajadorId).push({ motivo: a.motivo, desde: a.fechaInicio, hasta: f, dias });
  });
  return m;
}

// Audita UN mes de UNA empresa de punta a punta (solo Nómina Fiscal): trae el Balance, lo cruza con ATLAS y diagnostica.
// Devuelve el resumen de resumir() (con checklist). Lanza el error de TNS si la consulta falla.
export async function auditarMesEmpresa({ llamar, empresa, mes, trabajadores, liquidacionesF, ausencias, medir, motivosFiscales, tol = 200, sucursal }) {
  const cuentas = await consultarBalanceTNS(llamar, { empresa, mes, sucursal: sucursal || sucursalTNS(empresa), cuentaInicial: "510500", cuentaFinal: "510599" });
  const comp = construirComparacion({ cuentas, cuentasNeto: null, empresa, mes, trabajadores, liquidaciones: { F: liquidacionesF || [], FD: [], D: [] } });
  return resumir(comp, ausenciasFiscalesDelMes(ausencias, mes, medir, motivosFiscales), tol, ITEMS_CHECKLIST.map((i) => i.key));
}

// Filas que no cuadran (Revisar, Solo TNS, Solo ATLAS), de la que más se aleja a la que menos. Para Mi Día.
export function filasPorRevisar(resumen) {
  const dif = (f) => ITEMS_CHECKLIST.reduce((s, i) => s + Math.abs(f.difs?.[i.key]?.d || 0), 0);
  return (resumen?.filas || [])
    .filter((f) => f.diag.estado !== "cuadra")
    .sort((a, b) => dif(b) - dif(a) || String(a.nombre).localeCompare(String(b.nombre), "es"));
}

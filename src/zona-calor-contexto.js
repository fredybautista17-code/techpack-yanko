// (2026-11-30) Estado compartido de Zona Calor (mes elegido, lo leído de Busint, facturas guardadas y todos los cálculos del mes). Lo usa el menú lateral
// (zona-calor-centro.jsx) y se lo pasa a cada pantalla, para que cambiar de menú no vuelva a consultar Busint ni pierda el mes elegido.
import { useMemo, useState, useCallback, useEffect } from "react";
import { getApps } from "firebase/app";
import { getFunctions, httpsCallable } from "firebase/functions";
import { diasDeTrabajoDelMes } from "./dias-habiles";
import { cobroPorEntrada, personasDeProceso, sueldoDiaDe, diaADia, verificarSalidas, preciosDeInsumos, costoRealMes, cuadreInsumos, finDeMesISO, produccionDePersonas, repuestosDelMes } from "./zona-calor-sublimacion";
import { reglasDeMes, otrosPorMetro, costoEstandarMetro } from "./zona-calor-reglas";
import { PROCESO_SUBLIMACION } from "./zona-calor-procesos";
import { esProcesoRollo, esProcesoCalandrar, saldosEntradasRollo } from "./zona-calor-rollo";
import { piezasDelMes, papelPiezasPorDia } from "./zona-calor-piezas";
import { traerDatosZonaCalor, leerCacheZonaCalor, actualizarFacturasCache, actualizarReglasCache, traerGuardadosZonaCalor } from "./zona-calor-datos";

export const hoyBogota = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });

export function useZonaCalor(trabajadores, produccion = []) {
  const fx = useMemo(() => getFunctions(getApps()[0]), []);
  const hoy = hoyBogota();
  const [anio, setAnio] = useState(Number(hoy.slice(0, 4)));
  const [mes, setMes] = useState(Number(hoy.slice(5, 7)));
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [datos, setDatos] = useState(null); // respuesta de getSublimacionBusint
  const [facturas, setFacturas] = useState(null); // facturas de insumos guardadas (null = no se pudieron leer)
  const [inicios, setInicios] = useState([]); // inventarios iniciales de papel y tinta (conteos físicos)
  const [reglasHist, setReglasHist] = useState([]); // reglas y precios guardados, cada cambio con su mes de vigencia (vacío = valores iniciales)
  const [repuestosBusint, setRepuestosBusint] = useState(null); // respuesta de getRepuestosZonaCalor (concepto REPCA); null = no se pudo leer
  const [repuestosError, setRepuestosError] = useState("");
  const [piezasBusint, setPiezasBusint] = useState(null); // respuesta de getPiezasSublimacionBusint (piezas «SUBLIMACION» por lote); null = aún no se lee
  const [cargandoPiezas, setCargandoPiezas] = useState(false);
  const [piezasError, setPiezasError] = useState("");
  const [guardadosCargados, setGuardadosCargados] = useState(false); // ya se leyó lo guardado en Firestore (por Busint o por separado)

  useEffect(() => {
    const c = leerCacheZonaCalor();
    if (c) { setDatos(c.datos); setFacturas(c.facturas); setInicios(c.inicios || []); setReglasHist(c.reglas || []); setRepuestosBusint(c.repuestos || null); setRepuestosError(c.repuestosError || ""); setGuardadosCargados(true); }
  }, []);

  const cargar = useCallback(async (forzar = true) => {
    setCargando(true); setError("");
    try {
      const c = await traerDatosZonaCalor(fx, { forzar });
      setDatos(c.datos); setFacturas(c.facturas); setInicios(c.inicios || []); setReglasHist(c.reglas || []); setRepuestosBusint(c.repuestos || null); setRepuestosError(c.repuestosError || ""); setGuardadosCargados(true);
    } catch (e) {
      setError(e?.message || "No se pudo consultar Busint.");
    } finally {
      setCargando(false);
    }
  }, [fx]);

  // Piezas de la sublimación pieza a pieza por lote (solo lectura de Busint). Se piden al abrir esa pantalla o con su botón.
  const cargarPiezas = useCallback(async () => {
    setCargandoPiezas(true); setPiezasError("");
    try {
      const r = await httpsCallable(fx, "getPiezasSublimacionBusint")({});
      setPiezasBusint(r.data || { lotes: [] });
    } catch (e) {
      setPiezasError(e?.message || "No se pudieron leer las piezas de Busint.");
    } finally {
      setCargandoPiezas(false);
    }
  }, [fx]);

  const actualizarFacturas = useCallback((lista, listaInicios) => {
    setFacturas(lista);
    if (listaInicios) setInicios(listaInicios);
    actualizarFacturasCache(lista, listaInicios);
  }, []);

  const actualizarReglas = useCallback((lista) => {
    setReglasHist(lista || []);
    actualizarReglasCache(lista || []);
  }, []);

  // Lee solo lo guardado (facturas, inventarios iniciales, reglas) sin esperar a Busint.
  const cargarGuardados = useCallback(async () => {
    try {
      const g = await traerGuardadosZonaCalor(fx);
      setFacturas(g.facturas); setInicios(g.inicios); setReglasHist(g.reglas); setGuardadosCargados(true);
      return true;
    } catch (e) {
      setError(e?.message || "No se pudo leer lo guardado.");
      return false;
    }
  }, [fx]);

  const cambiarMes = (delta) => {
    let m = mes + delta, a = anio;
    if (m < 1) { m = 12; a -= 1; } else if (m > 12) { m = 1; a += 1; }
    setMes(m); setAnio(a);
  };

  const mm = `${anio}-${String(mes).padStart(2, "0")}`;
  const esMesActual = mm === hoy.slice(0, 7);
  const hastaISO = esMesActual ? hoy : null;
  // ¿Hay sublimación en el mes? (metros de rollo o piezas de Busint, o registros de sublimación/calandrar en Nómina). Sirve para seguir contando a quien ya está retirado y sigue sublimando.
  const hayActividad = useMemo(() => {
    const metros = Object.entries(datos?.metrosPorDia || {}).some(([f, m]) => f.slice(0, 7) === mm && Number(m) > 0);
    const piezas = (piezasBusint?.lotes || []).some((l) => String(l?.fecha || "").slice(0, 7) === mm && Number(l?.piezas) > 0);
    const registros = (produccion || []).some((p) => p && (esProcesoRollo(p.proceso) || esProcesoCalandrar(p.proceso)) && String(p.fecha || "").slice(0, 7) === mm);
    return metros || piezas || registros;
  }, [datos, piezasBusint, produccion, mm]);
  const { personas, sueldoDia } = useMemo(() => personasDeProceso(trabajadores, anio, mes, PROCESO_SUBLIMACION, { hayActividad: hayActividad || (!datos && !piezasBusint) }), [trabajadores, anio, mes, hayActividad, datos, piezasBusint]);

  // Papel gastado: el de las salidas de la planta 1018 en Busint; si Busint no trae líneas de papel se usan los metros sublimados.
  const hayPapelBusint = Object.keys(datos?.papelPorDia || {}).length > 0;
  const papelPorDia = hayPapelBusint ? datos.papelPorDia : datos?.metrosPorDia || {};
  const precios = useMemo(() => preciosDeInsumos(facturas || [], finDeMesISO(anio, mes)), [facturas, anio, mes]);

  // Reglas y precios que rigen el mes elegido (el último cambio guardado con vigencia hasta ese mes; sin cambios, los valores iniciales).
  const reglasInfo = useMemo(() => reglasDeMes(reglasHist, mm), [reglasHist, mm]);
  const reglas = reglasInfo.reglas;
  // Repuestos de Zona Calor (REPCA) del mes elegido (hasta hoy si es el mes actual), sin IVA.
  const repuestos = useMemo(() => ({
    ...repuestosDelMes(repuestosBusint?.facturas, mm, reglas.ivaRepuestosPct, hastaISO),
    leido: !!repuestosBusint, encontrado: repuestosBusint ? repuestosBusint.encontrado !== false : false, error: repuestosError,
  }), [repuestosBusint, repuestosError, mm, reglas, hastaISO]);
  const calculo = useMemo(() => {
    const metrosPorDia = datos?.metrosPorDia || {};
    const base = diaADia({ anio, mes, hastaISO, metrosPorDia, sueldoDia, precioMetro: reglas.precioCobro });
    // (2026-12-23, a pedido de Fredy) El papel es metro a metro y la guía son las ENTRADAS: el costo cuenta 1 m de papel por cada metro que regresó sublimado.
    // El papel que Busint registra saliendo a la planta (papelSalidoMes) es solo informativo: no cuenta hasta que regrese su tela.
    const papelMetros = base.totales.metros;
    const costo = costoRealMes({
      metrosSublimados: base.totales.metros, papelMetros, papelDeSalidas: false, precios, manoDeObra: base.totales.sueldo,
      precioCobro: reglas.precioCobro, litrosPorMetro: reglas.litrosTintaPorMetro, otrosPorMetro: otrosPorMetro(reglas), manoEstandarMetro: reglas.manoObraMetro, repuestos: repuestos.total,
    });
    // En el día a día, «insumos» = papel y tinta + los otros costos por metro (luz, papel marrón, diseño), para que el saldo acumulado cierre igual que el del mes.
    const dd = diaADia({ anio, mes, hastaISO, metrosPorDia, sueldoDia, precioMetro: reglas.precioCobro, insumoMetro: costo.insumosPorMetro + costo.otrosPorMetro + costo.repuestosPorMetro });
    return { dd, costo };
  }, [anio, mes, hastaISO, mm, datos, sueldoDia, precios, reglas, repuestos]);
  // Papel que Busint registra saliendo a la planta 1018 en el mes (informativo).
  const papelSalidoMes = useMemo(() => Object.entries(datos?.papelPorDia || {}).reduce((s, [f, m]) => (f.slice(0, 7) === mm && (!hastaISO || f <= hastaISO) ? s + (Number(m) || 0) : s), 0), [datos, mm, hastaISO]);
  // Lo que se cobró en el mes, entrada por entrada (desglose de la tarjeta «Producido»).
  const cobroEntradas = useMemo(() => ({ ...cobroPorEntrada({ entradas: datos?.entradas || [], mm, hastaISO, precioRegla: reglas.precioCobro }), leidas: Array.isArray(datos?.entradas) }), [datos, mm, hastaISO, reglas]);

  const verificacion = useMemo(() => verificarSalidas(datos?.salidas || [], hoy, reglas.diasAlertaSinRegresar), [datos, hoy, reglas]);
  // Papel que se gastó en pieza a pieza (piezas × metros de la ficha): Busint no lo trae en las salidas, así que se suma al cuadre mensual de insumos.
  const papelPiezas = useMemo(() => papelPiezasPorDia(piezasBusint?.lotes || []), [piezasBusint]);
  const papelPiezasMes = useMemo(() => Object.entries(papelPiezas).reduce((t, [f, v]) => (f.slice(0, 7) === mm && (!hastaISO || f <= hastaISO) ? t + v : t), 0), [papelPiezas, mm, hastaISO]);
  const papelPorDiaCuadre = useMemo(() => {
    const m = { ...papelPorDia };
    Object.entries(papelPiezas).forEach(([f, v]) => { m[f] = (Number(m[f]) || 0) + v; });
    return m;
  }, [papelPorDia, papelPiezas]);
  const cuadre = useMemo(() => cuadreInsumos({ facturas: facturas || [], inicios, papelPorDia: papelPorDiaCuadre, hastaMes: mm, litrosPorMetro: reglas.litrosTintaPorMetro }), [facturas, inicios, papelPorDiaCuadre, mm, reglas]);
  const estandar = useMemo(() => costoEstandarMetro(reglas, precios), [reglas, precios]);
  // Lo que produjo cada persona del proceso en el mes: sublimación al estándar de mano de obra + los otros procesos que Nómina le registró (Registrar Producción).
  // (2026-12-01) La encargada puede asignar la entrada a CUALQUIER persona: quien tenga registros de sublimación rollo a rollo en el mes y no esté asignado a Sublimación
  // en su ficha también sale en la tarjeta (con su sueldo del día de la ficha).
  const personasConExtras = useMemo(() => {
    const ya = new Set(personas.map((x) => x.id));
    const extras = [];
    const vistos = new Set();
    (produccion || []).forEach((p) => {
      if (!p || !(esProcesoRollo(p.proceso) || esProcesoCalandrar(p.proceso)) || String(p.fecha || "").slice(0, 7) !== mm || (hastaISO && String(p.fecha) > hastaISO)) return;
      if (ya.has(p.trabajadorId) || vistos.has(p.trabajadorId)) return;
      vistos.add(p.trabajadorId);
      const t = (trabajadores || []).find((x) => x.id === p.trabajadorId);
      extras.push({ id: p.trabajadorId, nombre: t?.nombre || p.trabajadorNombre || "", sueldoDia: t ? sueldoDiaDe(t, anio, mes) : 0, extra: true });
    });
    return [...personas, ...extras];
  }, [personas, produccion, trabajadores, mm, hastaISO, anio, mes]);
  const produccionPersonas = useMemo(() => produccionDePersonas({
    personas: personasConExtras, produccion, mm, hastaISO, metrosBusint: calculo.dd.totales.metros, manoEstandarMetro: reglas.manoObraMetro,
    diasMes: diasDeTrabajoDelMes(anio, mes) || 0, diasPasados: calculo.dd.totales.diasDeTrabajo,
  }), [personasConExtras, produccion, mm, hastaISO, calculo, reglas, anio, mes]);
  // Piezas de Busint (pieza a pieza) del mes frente a lo registrado en Nómina como CALANDRAR; `leidas` = ya vinieron de Busint.
  // (2026-12-01) Costo real de un metro de papel en pieza a pieza: papel + tinta con los precios de las facturas + otros fijos + mano de obra del operador; null si faltan facturas.
  const costoMetroPieza = useMemo(() => (precios?.papel && precios?.tinta
    ? Number(precios.papel.precio) + Number(precios.tinta.precio) * Number(reglas.litrosTintaPorMetro) + Number(reglas.otrosMetroPieza) + Number(reglas.manoObraMetroPieza)
    : null), [precios, reglas]);
  const piezas = useMemo(() => ({ ...piezasDelMes({ lotes: piezasBusint?.lotes || [], sinFecha: piezasBusint?.sinFecha || [], produccion, mm, hastaISO, reglas, costoMetroPieza }), leidas: !!piezasBusint, fichaError: piezasBusint?.fichaError || "" }), [piezasBusint, produccion, mm, hastaISO, reglas, costoMetroPieza]);
  // Entradas de Busint (rollo a rollo) del mes frente a lo que Nómina tiene registrado por entrada; `leidas` = ya vinieron de Busint (la caché vieja no las trae).
  const entradasRollo = useMemo(() => ({ ...saldosEntradasRollo({ entradas: datos?.entradas || [], produccion, mm }), leidas: Array.isArray(datos?.entradas) }), [datos, produccion, mm]);

  return {
    fx, hoy, anio, mes, mm, cambiarMes, esMesActual, cargando, error, datos, facturas, inicios, cargar, actualizarFacturas,
    reglas, reglasInfo, reglasHist, actualizarReglas, guardadosCargados, cargarGuardados, estandar, produccionPersonas, entradasRollo, repuestos, piezas, costoMetroPieza, piezasBusint, cargandoPiezas, piezasError, cargarPiezas, papelPiezasMes,
    personas, sueldoDia, hayPersonas: personas.length > 0,
    calculo: calculo.dd, costo: calculo.costo, precios, hayPapelBusint, papelSalidoMes, cobroEntradas, verificacion, cuadre,
    sinDatosBusint: !!datos && Object.keys(datos.metrosPorDia || {}).length === 0,
  };
}

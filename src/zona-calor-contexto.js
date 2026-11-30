// (2026-11-30) Estado compartido de Zona Calor (mes elegido, lo leído de Busint, facturas guardadas y todos los cálculos del mes). Lo usa el menú lateral
// (zona-calor-centro.jsx) y se lo pasa a cada pantalla, para que cambiar de menú no vuelva a consultar Busint ni pierda el mes elegido.
import { useMemo, useState, useCallback, useEffect } from "react";
import { getApps } from "firebase/app";
import { getFunctions } from "firebase/functions";
import { personasDeProceso, diaADia, verificarSalidas, preciosDeInsumos, costoRealMes, cuadreInsumos, finDeMesISO } from "./zona-calor-sublimacion";
import { PROCESO_SUBLIMACION } from "./zona-calor-procesos";
import { traerDatosZonaCalor, leerCacheZonaCalor, actualizarFacturasCache } from "./zona-calor-datos";

export const hoyBogota = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });

export function useZonaCalor(trabajadores) {
  const fx = useMemo(() => getFunctions(getApps()[0]), []);
  const hoy = hoyBogota();
  const [anio, setAnio] = useState(Number(hoy.slice(0, 4)));
  const [mes, setMes] = useState(Number(hoy.slice(5, 7)));
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [datos, setDatos] = useState(null); // respuesta de getSublimacionBusint
  const [facturas, setFacturas] = useState(null); // facturas de insumos guardadas (null = no se pudieron leer)
  const [inicios, setInicios] = useState([]); // inventarios iniciales de papel y tinta (conteos físicos)

  useEffect(() => {
    const c = leerCacheZonaCalor();
    if (c) { setDatos(c.datos); setFacturas(c.facturas); setInicios(c.inicios || []); }
  }, []);

  const cargar = useCallback(async (forzar = true) => {
    setCargando(true); setError("");
    try {
      const c = await traerDatosZonaCalor(fx, { forzar });
      setDatos(c.datos); setFacturas(c.facturas); setInicios(c.inicios || []);
    } catch (e) {
      setError(e?.message || "No se pudo consultar Busint.");
    } finally {
      setCargando(false);
    }
  }, [fx]);

  const actualizarFacturas = useCallback((lista, listaInicios) => {
    setFacturas(lista);
    if (listaInicios) setInicios(listaInicios);
    actualizarFacturasCache(lista, listaInicios);
  }, []);

  const cambiarMes = (delta) => {
    let m = mes + delta, a = anio;
    if (m < 1) { m = 12; a -= 1; } else if (m > 12) { m = 1; a += 1; }
    setMes(m); setAnio(a);
  };

  const mm = `${anio}-${String(mes).padStart(2, "0")}`;
  const esMesActual = mm === hoy.slice(0, 7);
  const hastaISO = esMesActual ? hoy : null;
  const { personas, sueldoDia } = useMemo(() => personasDeProceso(trabajadores, anio, mes, PROCESO_SUBLIMACION), [trabajadores, anio, mes]);

  // Papel gastado: el de las salidas de la planta 1018 en Busint; si Busint no trae líneas de papel se usan los metros sublimados.
  const hayPapelBusint = Object.keys(datos?.papelPorDia || {}).length > 0;
  const papelPorDia = hayPapelBusint ? datos.papelPorDia : datos?.metrosPorDia || {};
  const precios = useMemo(() => preciosDeInsumos(facturas || [], finDeMesISO(anio, mes)), [facturas, anio, mes]);

  const calculo = useMemo(() => {
    const metrosPorDia = datos?.metrosPorDia || {};
    const base = diaADia({ anio, mes, hastaISO, metrosPorDia, sueldoDia });
    const papelMetros = Object.entries(papelPorDia).reduce((s, [f, m]) => (f.slice(0, 7) === mm && (!hastaISO || f <= hastaISO) ? s + (Number(m) || 0) : s), 0);
    const costo = costoRealMes({ metrosSublimados: base.totales.metros, papelMetros, papelDeSalidas: hayPapelBusint, precios, manoDeObra: base.totales.sueldo });
    const dd = diaADia({ anio, mes, hastaISO, metrosPorDia, sueldoDia, insumoMetro: costo.insumosPorMetro });
    return { dd, costo };
  }, [anio, mes, hastaISO, mm, datos, sueldoDia, papelPorDia, hayPapelBusint, precios]);

  const verificacion = useMemo(() => verificarSalidas(datos?.salidas || [], hoy), [datos, hoy]);
  const cuadre = useMemo(() => cuadreInsumos({ facturas: facturas || [], inicios, papelPorDia, hastaMes: mm }), [facturas, inicios, papelPorDia, mm]);

  return {
    fx, hoy, anio, mes, mm, cambiarMes, esMesActual, cargando, error, datos, facturas, inicios, cargar, actualizarFacturas,
    personas, sueldoDia, hayPersonas: personas.length > 0,
    calculo: calculo.dd, costo: calculo.costo, precios, hayPapelBusint, verificacion, cuadre,
    sinDatosBusint: !!datos && Object.keys(datos.metrosPorDia || {}).length === 0,
  };
}

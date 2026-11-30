// (2026-11-30) Datos compartidos de Zona Calor: la lectura de Busint (getSublimacionBusint) tarda y la usan DOS pantallas (la ventana de Sublimación y
// el cuadre mensual de insumos), así que se guarda en memoria unos minutos y se reutiliza. Las facturas guardadas se piden junto con ella.
import { httpsCallable } from "firebase/functions";

const VIGENCIA_MS = 10 * 60 * 1000;
let cache = null; // { ts, datos, facturas }
let enVuelo = null;

export function leerCacheZonaCalor() {
  return cache && Date.now() - cache.ts < VIGENCIA_MS ? cache : null;
}

// Trae (o reutiliza) lo leído de Busint y las facturas guardadas. Si las facturas fallan (permiso), siguen los datos de Busint con facturas = null.
export async function traerDatosZonaCalor(fx, { forzar = false } = {}) {
  if (!forzar) {
    const c = leerCacheZonaCalor();
    if (c) return c;
    if (enVuelo) return enVuelo;
  }
  enVuelo = (async () => {
    const [b, f] = await Promise.allSettled([
      httpsCallable(fx, "getSublimacionBusint", { timeout: 300000 })({}),
      httpsCallable(fx, "listarFacturasInsumos", { timeout: 60000 })({}),
    ]);
    if (b.status === "rejected") throw b.reason;
    cache = { ts: Date.now(), datos: b.value.data, facturas: f.status === "fulfilled" ? f.value.data?.facturas || [] : null, inicios: f.status === "fulfilled" ? f.value.data?.inicios || [] : [] };
    return cache;
  })();
  try { return await enVuelo; } finally { enVuelo = null; }
}

// Cuando se guarda o se lee la lista de facturas en «Facturas e insumos», se deja al día lo guardado en memoria para que Sublimación use los precios nuevos.
export function actualizarFacturasCache(facturas, inicios) {
  if (cache) cache = { ...cache, facturas, ...(inicios ? { inicios } : {}) };
}

import React, { useState, useEffect, useMemo, useRef } from "react";
import { initializeApp, getApps } from "firebase/app";
import { getFirestore, collection, onSnapshot, doc, setDoc, deleteDoc } from "firebase/firestore";
import { calcularEquiposCorte } from "./corte-equipos";
import { unirPorAlias } from "./nombres-alias";
import { superponerNominaReal, resultadoPersona, matrizAyudaPorMes } from "./centro-costo-nomina-real";
import { esDiaDeTrabajoISO, diasDeTrabajoDelMes } from "./dias-habiles";
import { ajustarCostoPagadoCorte, reduccionLicenciaPersonaMes } from "./corte-vacaciones";
import { useVacacionesCorte } from "./use-vacaciones-corte";
import { conSalidaDeNomina } from "./corte-retiros";
import { AREAS_HISTORICO, claveArea, nombreAreaPorClave, normTexto, parsearHojaHistorico, unirResultados } from "./centro-costo-historico-parser";

// ─── CENTRO DE COSTO — HISTÓRICO DEL AÑO POR ÁREA ───────────────────────────
// (2026-10-07, a pedido de Fredy) Para ver cómo va el año completo de cada
// centro de costo (CORTE, ZONA CALOR, CONTROL DE CALIDAD) aunque ATLAS solo
// tenga datos reales de los últimos meses:
//   1. "Cargar histórico del año": se sube el Excel (bloques CORTE /
//      EMPAQUE PROCESOS = Control de Calidad / TERMOFIJACION = Zona Calor,
//      meses de ENERO a DICIEMBRE), se ve una VISTA PREVIA y recién ahí se
//      guarda en la colección centro_costo_historico_mes (un documento por
//      área y mes: valor producido, costo de nómina, unidades).
//   2. "Año" del Centro de Costo: tabla mes a mes del área, tarjetas de
//      "Área más rentable" (mayor cobertura = valor producido / costo) y
//      "Trabajador más ayudado" (a quién más se le ha cubierto el salario
//      con lo que NO produjo).
// De dónde sale cada mes (de más a menos confiable):
//   - CORTE: si ATLAS tiene cortes registrados ese mes -> datos en vivo
//     (pedidos_activos + nómina de corte_config), igual que Centro de Costo
//     — Corte. Si no, lo cargado del Excel.
//   - ZONA CALOR / CONTROL DE CALIDAD: lo cargado del Excel; si ese mes no
//     está cargado, el cierre guardado en Centro de Costo Cierre.
// El ranking de trabajadores solo cuenta lo que ATLAS ha guardado en cierres
// (centro_costo_historial_ayuda); el Excel no trae detalle por trabajador.
// Archivo propio, mismo patrón de los otros módulos (reinicia firebase con
// getApps). Solo ESCRIBE en centro_costo_historico_mes; lo demás lo lee.
const firebaseConfig = {
  apiKey: "AIzaSyBDNvCaem-IbP0Z87eBt1pBtDy8sZdkEqc",
  authDomain: "techpack-yanko-f37b8.firebaseapp.com",
  projectId: "techpack-yanko-f37b8",
  storageBucket: "techpack-yanko-f37b8.firebasestorage.app",
  messagingSenderId: "700796768091",
  appId: "1:700796768091:web:5ab0db90c17390e6e7547e",
};
const fbApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const db = getFirestore(fbApp);
const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF", seam: "#C8B8A2",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#E85D4A", redBg: "#FDF0EE", blue: "#3D6B9E", blueBg: "#EBF1F7",
  amber: "#C47C1A", amberBg: "#FDF5E6", violet: "#7B5EA7", violetBg: "#F3EEF9", teal: "#2A8C99", tealBg: "#EAF6F7",
};
// Resultado de un mes en la tabla del año. Con nómina real = la AYUDA (horas + lo puesto en Nómina, en negativo): lo que se ayudó realmente.
// Sin ella, valor producido − costo del cierre, como antes.
function resultadoMesAnio(f) {
  if (f && f.nominaReal) return -((Number(f.nominaReal.ayuda) || 0) + (Number(f.nominaReal.horas) || 0));
  return (Number(f && f.valor) || 0) - (Number(f && f.costo) || 0);
}
const CLAVES_AYUDA_MES = AREAS_HISTORICO.filter((a) => a.clave !== "CORTE").map((a) => a.clave);
const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const MESES_LARGOS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
function fmtNum(n) {
  return Number(n || 0).toLocaleString("es-CO", { maximumFractionDigits: 0 });
}
function fmtMoney(n) {
  const v = Number(n || 0);
  return (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("es-CO", { maximumFractionDigits: 0 });
}
function fmtPct(n) {
  return `${Number(n || 0).toFixed(1)}%`;
}
const colorCobertura = (pct) => (pct >= 100 ? C.green : pct >= 80 ? C.amber : C.red);

// Mes (1-12) y año de un cierre guardado en centro_costo_historial_ayuda.
// periodo "mes" -> etiqueta "Oct 2026"; periodo "dia" -> "07/10/2026".
function ubicarCierre(c) {
  const et = String(c.etiquetaPeriodo || "").trim();
  if (c.periodo === "mes") {
    const m = et.match(/^([A-Za-zÁÉÍÓÚáéíóú]{3})\S*\s+(\d{4})$/);
    if (!m) return null;
    const idx = MESES_CORTOS.findIndex((x) => normTexto(x) === normTexto(m[1]));
    return idx < 0 ? null : { anio: Number(m[2]), mes: idx + 1, tipo: "mes", dia: "" };
  }
  if (c.periodo === "dia") {
    const m = et.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return m ? { anio: Number(m[3]), mes: Number(m[2]), tipo: "dia", dia: et } : null;
  }
  return null;
}

// ¿El día "dd/mm/aaaa" es día de trabajo? (lunes a viernes sin festivo; sábado puente sí; domingo no)
function esDiaHabil(dia) {
  const [d, m, y] = String(dia).split("/").map(Number);
  return esDiaDeTrabajoISO(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
}
const DIAS_SEMANA = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
function nombreDia(dia) {
  const [d, m, y] = String(dia).split("/").map(Number);
  return DIAS_SEMANA[new Date(y, m - 1, d).getDay()];
}
const claveFechaDia = (dia) => String(dia).split("/").reverse().join("");

// (2026-11-16, a pedido de Fredy) El sueldo de la ficha (sueldo + auxilio) se reparte entre los días de trabajo REALES del mes: la base de un
// día es sueldo ÷ días de trabajo, y la suma del mes da exactamente el sueldo. Los cierres diarios guardados usaron el divisor que había ese
// día (octubre se guardó entre 22 y hoy el mes tiene 23 días de trabajo por los sábados puente: 23 × $90.909 = $2.090.909 en vez de $2.000.000).
// Aquí se recalcula el costo de cada persona de cada cierre DIARIO con su ficha actual y los días reales del mes; no se reescribe nada en Firestore.
// Si la persona no tiene ficha con sueldo (o es CORTE, que tiene su propia nómina) se deja el valor guardado.
export function normalizarCierresDiarios(cierres, fichas) {
  const porId = new Map((fichas || []).filter((f) => f.sueldo > 0).map((f) => [f.id, f]));
  if (!porId.size) return cierres;
  return (cierres || []).map((c) => {
    if (c.periodo !== "dia" || !Array.isArray(c.detalle) || !c.detalle.length) return c;
    const u = ubicarCierre(c);
    if (!u) return c;
    const dias = diasDeTrabajoDelMes(u.anio, u.mes);
    if (!dias) return c;
    let cambio = false;
    const detalle = c.detalle.map((d) => {
      const f = d.id ? porId.get(d.id) : null;
      if (!f || claveArea(d.area || c.area) === "CORTE") return d;
      cambio = true;
      return { ...d, costo: (f.sueldo + f.auxilio) / dias };
    });
    if (!cambio) return c;
    return { ...c, detalle, totalCosto: detalle.reduce((x, d) => x + (d.sinSueldo ? 0 : Number(d.costo) || 0), 0) };
  });
}

// Junta los cierres guardados en una sola lectura por área y mes: si hay cierre
// de MES se usa el último; si no, se juntan los cierres diarios del mes (el
// último por cada día).
//   - El VALOR PRODUCIDO se suma todos los días (si producen un sábado, cuenta).
//   - El COSTO de nómina solo se suma en días hábiles (lunes a viernes): el
//     cierre diario reparte el sueldo del mes entre los días hábiles, pero el
//     cierre automático corre también sábados y domingos; sumarlos cobraba la
//     nómina de más (30 cierres en vez de 22).
// `incluir(t)` decide qué trabajadores cuentan (solo destajo; CORTE completo).
// Devuelve Map "CLAVE|AAAA-MM" -> { valor, costo, dias, esMes, trabajadores, diasDet }.
function resolverCierres(cierres, incluir) {
  const porMes = new Map(); // key -> { mes: cierre|null, dias: Map(dia -> cierre) }
  cierres.forEach((c) => {
    const u = ubicarCierre(c);
    if (!u) return;
    const key = `${claveArea(c.area)}|${u.anio}-${String(u.mes).padStart(2, "0")}`;
    if (!porMes.has(key)) porMes.set(key, { mes: null, dias: new Map() });
    const acc = porMes.get(key);
    const mejorQue = (a, b) => !a || String(b.fechaGuardado || "") > String(a.fechaGuardado || "");
    if (u.tipo === "mes") { if (mejorQue(acc.mes, c)) acc.mes = c; }
    else if (mejorQue(acc.dias.get(u.dia), c)) acc.dias.set(u.dia, c);
  });
  const out = new Map();
  porMes.forEach((acc, key) => {
    const esMes = !!acc.mes;
    const fuentes = esMes
      ? [{ c: acc.mes, dia: "" }]
      : [...acc.dias.entries()].map(([dia, c]) => ({ c, dia })).sort((a, b) => claveFechaDia(a.dia).localeCompare(claveFechaDia(b.dia)));
    if (!fuentes.length) return;
    const trab = new Map();
    const diasDet = [];
    let valor = 0;
    let costo = 0;
    fuentes.forEach(({ c, dia }) => {
      const habil = esMes ? true : esDiaHabil(dia);
      const det = c.detalle || [];
      let vDia = 0;
      let cDia = 0;
      let cOrig = 0;
      if (det.length) {
        det.forEach((d) => {
          if (d.sinSueldo) return;
          const t0 = { id: d.id || normTexto(d.nombre), nombre: d.nombre, area: claveArea(d.area || c.area) };
          if (!incluir(t0)) return;
          const v = Number(d.valorProducido) || 0;
          const co = Number(d.costo) || 0;
          const coContado = habil ? co : 0;
          if (!trab.has(t0.id)) trab.set(t0.id, { ...t0, valor: 0, costo: 0 });
          const t = trab.get(t0.id);
          t.valor += v;
          t.costo += coContado;
          vDia += v;
          cDia += coContado;
          cOrig += co;
        });
      } else {
        vDia = Number(c.totalValor) || 0;
        cOrig = Number(c.totalCosto) || 0;
        cDia = habil ? cOrig : 0;
      }
      valor += vDia;
      costo += cDia;
      if (!esMes) diasDet.push({ fecha: dia, habil, valor: vDia, costoDia: cOrig, costo: cDia });
    });
    out.set(key, { valor, costo, dias: esMes ? 0 : fuentes.length, esMes, trabajadores: [...trab.values()], diasDet, primerGuardado: fuentes.map((x) => x.c.fechaGuardado).filter(Boolean).sort()[0] || "" });
  });
  return out;
}

// (2026-10-09, a pedido de Fredy) Un mismo trabajador podía salir en dos filas
// del historial: unos cierres lo guardaron con su id y otros sin id (entonces
// resolverCierres lo identifica por su nombre), o con el nombre escrito más
// corto ("ANDRES VEGA" vs "ANDRES ESTEBAN VEGA GONZALEZ"). Aquí se unen,
// dentro de cada área, los que son claramente la misma persona:
//   1) mismo nombre (sin tildes/mayúsculas), aunque tengan ids distintos;
//   2) un nombre con 2+ palabras cuyas palabras están todas dentro de UN solo
//      otro nombre más largo (si cabe en dos personas distintas, NO se une).
// Después, en cada mes se suman valor y costo de las filas unidas. No toca los
// totales del mes ni del área (solo la lista de trabajadores).
function unificarTrabajadoresRepetidos(mapa) {
  const nodos = new Map(); // "AREA|id" -> { area, id, nombre, tokens, padre }
  mapa.forEach((r) => (r.trabajadores || []).forEach((t) => {
    const k = `${t.area}|${t.id}`;
    const nombre = String(t.nombre || "");
    const ant = nodos.get(k);
    if (!ant) nodos.set(k, { area: t.area, id: t.id, nombre, tokens: normTexto(nombre).split(/\s+/).filter(Boolean), padre: k });
    else if (nombre.length > ant.nombre.length) { ant.nombre = nombre; ant.tokens = normTexto(nombre).split(/\s+/).filter(Boolean); }
  }));
  const raiz = (k) => { let x = k; while (nodos.get(x).padre !== x) x = nodos.get(x).padre; return x; };
  const unir = (a, b) => { const ra = raiz(a); const rb = raiz(b); if (ra !== rb) nodos.get(rb).padre = ra; };
  const lista = [...nodos.entries()];
  // 1) mismo nombre
  const porNombre = new Map();
  lista.forEach(([k, n]) => {
    const kn = `${n.area}|${n.tokens.join(" ")}`;
    if (!n.tokens.length) return;
    if (porNombre.has(kn)) unir(porNombre.get(kn), k); else porNombre.set(kn, k);
  });
  // 2) nombre corto contenido en UN solo nombre más largo
  lista.forEach(([ka, a]) => {
    if (a.tokens.length < 2) return;
    const candidatos = new Set();
    lista.forEach(([kb, b]) => {
      if (kb === ka || b.area !== a.area || raiz(kb) === raiz(ka) || b.tokens.length <= a.tokens.length) return;
      if (a.tokens.every((tk) => b.tokens.includes(tk))) candidatos.add(raiz(kb));
    });
    if (candidatos.size === 1) unir([...candidatos][0], ka);
  });
  // representante de cada grupo: el nombre más largo y, si existe, un id real (no derivado del nombre)
  const rep = new Map();
  lista.forEach(([k, n]) => {
    const r = raiz(k);
    const idReal = n.id && n.id !== normTexto(n.nombre);
    const act = rep.get(r) || { id: n.id, nombre: n.nombre, tieneIdReal: false };
    if (n.nombre.length > act.nombre.length) act.nombre = n.nombre;
    if (idReal && !act.tieneIdReal) { act.id = n.id; act.tieneIdReal = true; }
    rep.set(r, act);
  });
  const out = new Map();
  mapa.forEach((r, key) => {
    const acc = new Map();
    (r.trabajadores || []).forEach((t) => {
      const g = raiz(`${t.area}|${t.id}`);
      const base = rep.get(g);
      if (!acc.has(g)) acc.set(g, { ...t, id: base.id, nombre: base.nombre, valor: 0, costo: 0 });
      const x = acc.get(g);
      x.valor += Number(t.valor) || 0;
      x.costo += Number(t.costo) || 0;
    });
    out.set(key, { ...r, trabajadores: [...acc.values()] });
  });
  return out;
}

// Etiqueta de resultado de un trabajador (o del mes): ayuda si produjo menos que su nómina, excedente si más.
function EtiquetaResultado({ bal }) {
  if (Math.abs(bal) < 1) return <span style={{ fontSize: 11, fontWeight: 700, color: C.slate }}>Justo</span>;
  const ayuda = bal < 0;
  return (
    <span style={{ fontSize: 11.5, fontWeight: 800, color: ayuda ? C.red : C.green, background: ayuda ? C.redBg : C.greenBg, padding: "2px 8px", borderRadius: 10, whiteSpace: "nowrap" }}>
      {ayuda ? "Ayuda" : "Excedente"} {fmtMoney(Math.abs(bal))}
    </span>
  );
}
const thCell = (txt, right) => <th style={{ textAlign: right ? "right" : "left", padding: "7px 9px", fontSize: 10.5, color: C.slate, textTransform: "uppercase" }}>{txt}</th>;

// Detalle que se abre al tocar un mes del año.
function DetalleMes({ titulo, f, cierre, h, filasTrab: filasTrabCrudas, miembros, alias }) {
  const [busq, setBusq] = useState("");
  const q = normTexto(busq);
  // Los cierres guardados con el nombre viejo de alguien renombrado en Admin Corte se unen al nombre nuevo.
  const filasTrab = useMemo(() => unirPorAlias(filasTrabCrudas, alias), [filasTrabCrudas, alias]);
  const balPersona = (t) => { const r = resultadoPersona(t); return r.excedente - r.ayuda; };
  const todas = [...filasTrab].sort((a, b) => balPersona(a) - balPersona(b));
  const hayReal = todas.some((t) => t.real);
  const filas = todas.filter((t) => !q || normTexto(t.nombre).includes(q));
  // (2026-11-04, a pedido de Fredy) CORTE se mide por equipos (cortador + ayudante); doña Berta es apoyo. Solo si ya hay
  // roles guardados en costos_config/corte_equipos; si no, todo sigue persona por persona.
  const eq = useMemo(
    () => (miembros && miembros.length ? calcularEquiposCorte(filasTrab.map((t) => ({ nombre: t.nombre, ingreso: t.valor, costo: t.costo, unidades: 0 })), miembros) : null),
    [filasTrab, miembros]
  );
  const totAyuda = eq ? eq.ayudaGeneral : todas.reduce((s, t) => s + resultadoPersona(t).ayuda, 0);
  const totExced = eq ? eq.excedenteGeneral : todas.reduce((s, t) => s + resultadoPersona(t).excedente, 0);
  const totHorasReal = todas.reduce((s, t) => s + (t.real ? Number(t.horas) || 0 : 0), 0);
  const totAyudaNomina = todas.reduce((s, t) => s + (t.real ? Number(t.ayudaReal) || 0 : 0), 0);
  const pagadoReal = todas.reduce((s, t) => s + (t.real ? Number(t.costo) || 0 : 0), 0);
  const produjoReal = todas.reduce((s, t) => s + (t.real ? Number(t.produjo) || 0 : 0), 0);
  const nAyudados = todas.filter((t) => resultadoPersona(t).ayuda >= 1).length;
  const nExced = todas.filter((t) => resultadoPersona(t).excedente >= 1).length;
  const primerNombre = (n) => String(n || "").trim().split(/\s+/).slice(0, 2).join(" ");
  // Filas de la tabla por equipo: encabezado del equipo (suma de su cortador y sus ayudantes) y debajo cada persona.
  const filasEquipo = eq ? [
    ...eq.equipos.map((e, i) => ({ clave: `e${i}`, titulo: e.sinRol ? `${e.cortador.nombre} (sin rol asignado)` : `Equipo de ${primerNombre(e.cortador.nombre)}`, ingreso: e.ingreso, costo: e.costo, resultado: e.resultado, personas: [e.cortador, ...e.ayudantes] })),
    ...(eq.apoyo.length ? [{ clave: "apoyo", titulo: "Apoyo (marras y segundas)", ingreso: eq.apoyoIngreso, costo: eq.apoyoCosto, resultado: null, personas: eq.apoyo }] : []),
  ].filter((g) => !q || normTexto(g.titulo).includes(q) || g.personas.some((p) => normTexto(p.nombre).includes(q))) : [];
  return (
    <div style={{ background: C.canvas, borderRadius: 12, padding: 16, margin: "4px 0 12px" }}>
      <div style={{ fontWeight: 900, color: C.ink, fontSize: 14 }}>{titulo}</div>
      {f.fuente === "historico" && h && (
        <div style={{ fontSize: 12.5, color: C.ink, marginTop: 6, lineHeight: 1.6 }}>
          Cargado del Excel{h.archivo ? ` (${h.archivo})` : ""}{h.cargadoPor ? ` por ${h.cargadoPor}` : ""}{h.cargadoEn ? ` el ${String(h.cargadoEn).slice(0, 10).split("-").reverse().join("/")}` : ""}.<br />
          {h.unidades != null && <>Unidades: <strong>{fmtNum(h.unidades)}</strong> · </>}Valor producido: <strong>{fmtMoney(h.valor)}</strong> · Nómina: <strong>{fmtMoney(h.costo)}</strong> · <EtiquetaResultado bal={(Number(h.valor) || 0) - (Number(h.costo) || 0)} /><br />
          <span style={{ color: C.slate }}>El Excel solo trae el total del área; de este mes no hay detalle por trabajador.</span>
        </div>
      )}
      {f.fuente === "cierre" && cierre && (
        <div style={{ fontSize: 12, color: C.slate, marginTop: 4 }}>
          {cierre.soloNomina
            ? "Este mes no tiene cierres diarios guardados: sale solo de Nómina (liquidaciones o Excel de nómina subido)."
            : cierre.esMes
            ? "Sale del cierre del mes guardado en Centro de Costo."
            : `Sale de ${cierre.dias} cierres diarios. El valor producido se suma todos los días; el costo de nómina solo cuenta de lunes a viernes (el sueldo del mes ya está repartido entre los días hábiles).`}
          {cierre.nominaReal && (
            <div style={{ marginTop: 6, color: C.ink, lineHeight: 1.55 }}>
              <strong style={{ color: C.green }}>Cifras reales de Nómina</strong> para {cierre.nominaReal.conReal} de {cierre.nominaReal.personas} {cierre.nominaReal.personas === 1 ? "persona" : "personas"} de destajo (quincenas con liquidación o con el Excel de nómina subido): «Le pagamos» es lo realmente pagado, «Produjo» es solo lo de los lotes. Las <strong>horas trabajadas no están en ningún lote, así que cuentan como ayuda</strong>, junto con lo puesto en Nómina (Ajuste manual + Ayuda salario mínimo, o el AUXILIO del Excel). Solo cuentan las quincenas reales de cada persona; quien no tiene ninguna sigue con el estimado del cierre diario. En este mes: ayuda total {fmtMoney(cierre.nominaReal.ayuda + cierre.nominaReal.horas)} = horas {fmtMoney(cierre.nominaReal.horas)} + Nómina {fmtMoney(cierre.nominaReal.ayuda)}.
            </div>
          )}
        </div>
      )}
      {f.fuente === "vivo" && (
        <div style={{ fontSize: 12, color: C.slate, marginTop: 4 }}>Cortes registrados en ATLAS este mes contra el sueldo de la nómina de Corte.</div>
      )}
      {todas.length > 0 && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, margin: "12px 0" }}>
            <div style={{ background: C.redBg, borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 11, color: C.slate, fontWeight: 700 }}>Ayudas del mes</div>
              <div style={{ fontSize: 17, fontWeight: 900, color: C.red }}>{fmtMoney(totAyuda)}</div>
              <div style={{ fontSize: 11, color: C.slate }}>{eq ? "lo que Corte no alcanzó a cubrir con sus equipos" : `${nAyudados} ${nAyudados === 1 ? "trabajador" : "trabajadores"}${hayReal ? ` · horas ${fmtMoney(totHorasReal)} + Nómina ${fmtMoney(totAyudaNomina)}` : ""}`}</div>
            </div>
            <div style={{ background: C.greenBg, borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 11, color: C.slate, fontWeight: 700 }}>Excedentes del mes</div>
              <div style={{ fontSize: 17, fontWeight: 900, color: C.green }}>{fmtMoney(totExced)}</div>
              <div style={{ fontSize: 11, color: C.slate }}>{eq ? (eq.apoyoRecibe > 0 ? `los equipos sobraron ${fmtMoney(eq.apoyoRecibe)}: cubren a ${eq.apoyo.map((a) => primerNombre(a.nombre)).join(", ")}` : eq.excedenteEquipos < 0 ? `los equipos quedaron cortos ${fmtMoney(-eq.excedenteEquipos)}` : "sin excedente de equipos") : `${nExced} ${nExced === 1 ? "trabajador" : "trabajadores"}`}</div>
            </div>
            {!(hayReal && !eq) && (
              <div style={{ background: C.white, borderRadius: 10, padding: "10px 12px" }}>
                <div style={{ fontSize: 11, color: C.slate, fontWeight: 700 }}>Balance del mes</div>
                <div style={{ fontSize: 17, fontWeight: 900, color: totExced - totAyuda >= 0 ? C.green : C.red }}>{fmtMoney(totExced - totAyuda)}</div>
                <div style={{ fontSize: 11, color: C.slate }}>excedentes − ayudas</div>
              </div>
            )}
          </div>
          {hayReal && !eq && (
            <div style={{ fontSize: 12, color: C.slate, margin: "-2px 0 10px", lineHeight: 1.55 }}>
              Aparte, para conciliar: pagado <strong>{fmtMoney(pagadoReal)}</strong> − producido <strong>{fmtMoney(produjoReal)}</strong> = <strong>{fmtMoney(pagadoReal - produjoReal)}</strong>. Frente a la ayuda (horas + Nómina, {fmtMoney(totHorasReal + totAyudaNomina)}) hay una diferencia de <strong>{fmtMoney(pagadoReal - produjoReal - (totHorasReal + totAyudaNomina))}</strong>: son fijos (quien tiene el mínimo garantizado), bonificaciones y descuentos de la liquidación.
            </div>
          )}
          <input value={busq} onChange={(e) => setBusq(e.target.value)} placeholder="Buscar trabajador…" style={{ padding: "7px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, marginBottom: 8, width: 240 }} />
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${C.border}` }}>{thCell("Trabajador")}{thCell("Produjo", true)}{hayReal && thCell("Horas", true)}{thCell("Le pagamos (nómina)", true)}{hayReal && thCell("Ayuda de nómina", true)}{thCell("Resultado", true)}</tr>
              </thead>
              <tbody>
                {eq && filasEquipo.map((g) => (
                  <React.Fragment key={g.clave}>
                    <tr style={{ background: C.white, borderBottom: `1px solid ${C.border}` }}>
                      <td style={{ padding: "8px 9px", fontWeight: 900, color: C.ink }}>{g.titulo}</td>
                      <td style={{ padding: "8px 9px", textAlign: "right", color: C.green, fontWeight: 800 }}>{fmtMoney(g.ingreso)}</td>
                      <td style={{ padding: "8px 9px", textAlign: "right", color: C.amber, fontWeight: 800 }}>{fmtMoney(g.costo)}</td>
                      <td style={{ padding: "8px 9px", textAlign: "right" }}>{g.resultado === null ? <span style={{ fontSize: 11.5, color: C.slate }}>se cubre con lo que sobre de los equipos</span> : <EtiquetaResultado bal={g.resultado} />}</td>
                    </tr>
                    {g.personas.map((p) => (
                      <tr key={`${g.clave}-${p.nombre}`} style={{ borderBottom: `1px solid ${C.border}` }}>
                        <td style={{ padding: "6px 9px 6px 24px", color: C.slate, fontWeight: 700 }}>{p.nombre}</td>
                        <td style={{ padding: "6px 9px", textAlign: "right", color: C.slate }}>{fmtMoney(p.ingreso)}</td>
                        <td style={{ padding: "6px 9px", textAlign: "right", color: C.slate }}>{fmtMoney(p.costo)}</td>
                        <td style={{ padding: "6px 9px" }} />
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
                {!eq && filas.map((t) => (
                  <tr key={t.id} style={{ borderBottom: `1px solid ${C.border}` }}>
                    <td style={{ padding: "8px 9px", fontWeight: 800, color: C.ink }}>
                      {t.nombre}
                      {hayReal && <div style={{ fontSize: 10, fontWeight: 700, color: t.real ? C.green : C.slate }}>{t.real ? `nómina real · ${t.fuenteReal} · ${t.quincenasReales} de 2 quincenas` : "estimado del cierre diario"}</div>}
                    </td>
                    <td style={{ padding: "8px 9px", textAlign: "right", color: C.green, fontWeight: 700 }}>{fmtMoney(t.real ? t.produjo : t.valor)}</td>
                    {hayReal && <td style={{ padding: "8px 9px", textAlign: "right", color: C.slate }}>{t.real ? fmtMoney(t.horas) : "—"}</td>}
                    <td style={{ padding: "8px 9px", textAlign: "right", color: C.amber, fontWeight: 700 }}>{fmtMoney(t.costo)}</td>
                    {hayReal && <td style={{ padding: "8px 9px", textAlign: "right", fontWeight: 800, color: t.real && t.ayudaReal > 0 ? C.red : C.slate }}>{t.real ? fmtMoney(t.ayudaReal) : "—"}</td>}
                    <td style={{ padding: "8px 9px", textAlign: "right" }}><EtiquetaResultado bal={balPersona(t)} /></td>
                  </tr>
                ))}
                {(eq ? !filasEquipo.length : !filas.length) && <tr><td colSpan={hayReal ? 6 : 4} style={{ padding: 12, color: C.slate, fontSize: 12.5 }}>Ningún trabajador coincide con la búsqueda.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {f.fuente === "cierre" && todas.length === 0 && (
        <div style={{ fontSize: 12.5, color: C.slate, marginTop: 8 }}>Este cierre no trae detalle por trabajador (solo totales).</div>
      )}
      {f.fuente === "cierre" && cierre && cierre.diasDet.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 800, color: C.ink, fontSize: 13, marginBottom: 6 }}>Día por día{cierre.nominaReal ? <span style={{ fontWeight: 600, color: C.slate, fontSize: 11.5 }}> · referencia de los cierres diarios; las cifras reales de arriba salen de Nómina</span> : null}</div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${C.border}` }}>{thCell("Fecha")}{thCell("Valor producido", true)}{thCell("Costo del cierre", true)}{thCell("Costo que cuenta", true)}{thCell("")}</tr>
              </thead>
              <tbody>
                {cierre.diasDet.map((d) => (
                  <tr key={d.fecha} style={{ borderBottom: `1px solid ${C.border}`, color: d.habil ? C.ink : C.slate, background: d.habil ? "transparent" : C.white }}>
                    <td style={{ padding: "6px 9px", fontWeight: 700 }}>{nombreDia(d.fecha)} {d.fecha}</td>
                    <td style={{ padding: "6px 9px", textAlign: "right" }}>{fmtMoney(d.valor)}</td>
                    <td style={{ padding: "6px 9px", textAlign: "right" }}>{fmtMoney(d.costoDia)}</td>
                    <td style={{ padding: "6px 9px", textAlign: "right", fontWeight: 700 }}>{fmtMoney(d.costo)}</td>
                    <td style={{ padding: "6px 9px", fontSize: 11 }}>{d.habil ? "" : "fin de semana: no suma costo"}</td>
                  </tr>
                ))}
                <tr style={{ borderTop: `2px solid ${C.border}`, fontWeight: 900 }}>
                  <td style={{ padding: "8px 9px" }}>Total</td>
                  <td style={{ padding: "8px 9px", textAlign: "right", color: C.green }}>{fmtMoney(cierre.diasDet.reduce((s, d) => s + d.valor, 0))}</td>
                  <td style={{ padding: "8px 9px", textAlign: "right" }}>{fmtMoney(cierre.diasDet.reduce((s, d) => s + d.costoDia, 0))}</td>
                  <td style={{ padding: "8px 9px", textAlign: "right", color: C.amber }}>{fmtMoney(cierre.diasDet.reduce((s, d) => s + d.costo, 0))}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── MODAL: CARGAR HISTÓRICO ─────────────────────────────────────────────────
function CargarHistoricoModal({ onClose, currentUser, anioInicial }) {
  const [archivo, setArchivo] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState("");
  const [resultado, setResultado] = useState(null);
  const [anio, setAnio] = useState(anioInicial);
  const [areasOk, setAreasOk] = useState({});
  // Meses de CORTE que se quedan con el Excel aunque ATLAS tenga cortes (julio fue de prueba en ATLAS).
  const [sobreAtlas, setSobreAtlas] = useState({ 7: true });
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");

  async function leerArchivo(file) {
    if (!file) return;
    setLeyendo(true);
    setError("");
    setMensaje("");
    setResultado(null);
    try {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const partes = wb.SheetNames.map((nombre) => parsearHojaHistorico(XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, raw: true, defval: null }), nombre));
      const r = unirResultados(partes);
      setArchivo(file.name);
      setResultado(r);
      if (r.anioSugerido) setAnio(r.anioSugerido);
      const ok = {};
      Object.keys(r.areas).forEach((k) => { ok[k] = true; });
      setAreasOk(ok);
      if (!Object.keys(r.areas).length) setError("No encontré ningún bloque de área con meses. Revisa que el archivo tenga los títulos CORTE / TERMOFIJACION / EMPAQUE PROCESOS / MAQUILA y una fila con ENERO, FEBRERO…");
    } catch (e) {
      setError(`No pude leer el archivo: ${e.message || e}`);
    } finally {
      setLeyendo(false);
    }
  }

  const mesesDeArea = (clave) => {
    const meses = resultado?.areas?.[clave]?.meses || {};
    return Object.keys(meses)
      .map(Number)
      .filter((m) => (Number(meses[m].valor) || 0) !== 0 || (Number(meses[m].costo) || 0) !== 0)
      .sort((a, b) => a - b);
  };
  const totalDocs = Object.keys(resultado?.areas || {}).filter((k) => areasOk[k]).reduce((s, k) => s + mesesDeArea(k).length, 0);

  async function guardar() {
    setGuardando(true);
    setError("");
    try {
      const ahora = new Date().toISOString();
      const quien = currentUser?.name || currentUser?.email || "";
      const escrituras = [];
      Object.keys(resultado.areas).filter((k) => areasOk[k]).forEach((clave) => {
        mesesDeArea(clave).forEach((mes) => {
          const d = resultado.areas[clave].meses[mes];
          const id = `${clave}_${anio}-${String(mes).padStart(2, "0")}`;
          const datos = {
            clave,
            area: nombreAreaPorClave(clave),
            anio: Number(anio),
            mes,
            valor: Number(d.valor) || 0,
            costo: Number(d.costo) || 0,
            fuente: "excel",
            prioridad: clave === "CORTE" && !!sobreAtlas[mes],
            archivo,
            cargadoPor: quien,
            cargadoEn: ahora,
          };
          if (d.unidades != null) datos.unidades = Number(d.unidades) || 0;
          escrituras.push(setDoc(doc(db, "centro_costo_historico_mes", id), datos));
        });
      });
      await Promise.all(escrituras);
      setMensaje(`✓ Guardados ${escrituras.length} meses del ${anio}.`);
      setResultado(null);
    } catch (e) {
      setError(`No se pudo guardar: ${e.message || e}`);
    } finally {
      setGuardando(false);
    }
  }

  const th = (txt, right) => <th style={{ textAlign: right ? "right" : "left", padding: "6px 8px", fontSize: 10.5, color: C.slate, textTransform: "uppercase" }}>{txt}</th>;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,0.55)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 16px", overflowY: "auto" }} onClick={onClose}>
      <div style={{ background: C.white, borderRadius: 16, padding: 24, width: "100%", maxWidth: 980 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: C.ink }}>📤 Cargar histórico del año</h3>
            <p style={{ margin: "4px 0 14px", fontSize: 13, color: C.slate, maxWidth: 720 }}>
              Sube tu Excel (bloques CORTE, EMPAQUE PROCESOS, TERMOFIJACION y MAQUILA con los meses en columnas). Primero ves la vista previa; no se guarda nada hasta que le des "Guardar".
              Equivalencias: <strong>TERMOFIJACION → ZONA CALOR</strong> y <strong>EMPAQUE PROCESOS → CONTROL DE CALIDAD</strong>. El bloque <strong>MAQUILA</strong> guarda las ayudas de maquila de los meses anteriores.
            </p>
          </div>
          <button onClick={onClose} style={{ border: "none", background: "transparent", fontSize: 22, cursor: "pointer", color: C.slate }}>✕</button>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
          <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => leerArchivo(e.target.files?.[0])} />
          <label style={{ fontSize: 12.5, color: C.slate, fontWeight: 700 }}>
            Año del archivo{" "}
            <input type="number" value={anio} onChange={(e) => setAnio(Number(e.target.value) || anio)} style={{ width: 80, padding: "6px 8px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
          </label>
          {leyendo && <span style={{ fontSize: 12.5, color: C.slate }}>Leyendo archivo…</span>}
        </div>
        {error && <div style={{ background: C.redBg, color: C.red, padding: "10px 14px", borderRadius: 10, fontSize: 13, marginBottom: 12, fontWeight: 700 }}>{error}</div>}
        {mensaje && <div style={{ background: C.greenBg, color: C.green, padding: "10px 14px", borderRadius: 10, fontSize: 13, marginBottom: 12, fontWeight: 800 }}>{mensaje}</div>}
        {resultado && Object.keys(resultado.areas).map((clave) => {
          const meses = mesesDeArea(clave);
          const datos = resultado.areas[clave].meses;
          const totV = meses.reduce((s, m) => s + (Number(datos[m].valor) || 0), 0);
          const totC = meses.reduce((s, m) => s + (Number(datos[m].costo) || 0), 0);
          return (
            <div key={clave} style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, marginBottom: 12 }}>
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 900, color: C.ink, fontSize: 14, marginBottom: 8 }}>
                <input type="checkbox" checked={!!areasOk[clave]} onChange={(e) => setAreasOk({ ...areasOk, [clave]: e.target.checked })} />
                {nombreAreaPorClave(clave)}
                <span style={{ fontSize: 11.5, fontWeight: 700, color: C.slate }}>· {meses.length} meses con datos · cobertura del periodo {totC > 0 ? fmtPct((totV / totC) * 100) : "—"}</span>
              </label>
              <div style={{ overflowX: "auto" }}>
                <table style={{ borderCollapse: "collapse", fontSize: 12, width: "100%" }}>
                  <thead>
                    <tr style={{ borderBottom: `2px solid ${C.border}` }}>
                      {th("")}
                      {meses.map((m) => <th key={m} style={{ textAlign: "right", padding: "6px 8px", fontSize: 10.5, color: C.slate, textTransform: "uppercase" }}>{MESES_CORTOS[m - 1]}</th>)}
                      {th("Total", true)}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ padding: "6px 8px", fontWeight: 700, color: C.ink }}>Valor producido</td>
                      {meses.map((m) => <td key={m} style={{ padding: "6px 8px", textAlign: "right", color: C.green, fontWeight: 700 }}>{fmtMoney(datos[m].valor)}</td>)}
                      <td style={{ padding: "6px 8px", textAlign: "right", fontWeight: 900, color: C.green }}>{fmtMoney(totV)}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "6px 8px", fontWeight: 700, color: C.ink }}>Costo de nómina</td>
                      {meses.map((m) => <td key={m} style={{ padding: "6px 8px", textAlign: "right", color: C.amber, fontWeight: 700 }}>{datos[m].costo != null ? fmtMoney(datos[m].costo) : "—"}</td>)}
                      <td style={{ padding: "6px 8px", textAlign: "right", fontWeight: 900, color: C.amber }}>{fmtMoney(totC)}</td>
                    </tr>
                    {clave === "CORTE" && (
                      <tr>
                        <td style={{ padding: "6px 8px", fontWeight: 700, color: C.violet }}>Usar el Excel, no ATLAS</td>
                        {meses.map((m) => (
                          <td key={m} style={{ padding: "6px 8px", textAlign: "right" }}>
                            <input type="checkbox" checked={!!sobreAtlas[m]} onChange={(e) => setSobreAtlas({ ...sobreAtlas, [m]: e.target.checked })} title={`${MESES_LARGOS[m - 1]}: usar los datos del Excel aunque ATLAS tenga cortes ese mes`} />
                          </td>
                        ))}
                        <td />
                      </tr>
                    )}
                    {meses.some((m) => datos[m].unidades != null) && (
                      <tr>
                        <td style={{ padding: "6px 8px", fontWeight: 700, color: C.ink }}>Unidades</td>
                        {meses.map((m) => <td key={m} style={{ padding: "6px 8px", textAlign: "right", color: C.slate }}>{datos[m].unidades != null ? fmtNum(datos[m].unidades) : "—"}</td>)}
                        <td />
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 11, color: C.slate, marginTop: 6 }}>
                Filas leídas: {resultado.areas[clave].lecturas.map((l) => `"${l.etiqueta}" (fila ${l.fila}) como ${l.tipo === "valor" ? "valor producido" : l.tipo === "costo" ? "costo de nómina" : "unidades"}`).join(" · ")}
              </div>
            </div>
          );
        })}
        {resultado && (resultado.ignoradas.length > 0 || resultado.avisos.length > 0) && (
          <div style={{ background: C.amberBg, borderRadius: 10, padding: "10px 14px", fontSize: 12, color: C.ink, marginBottom: 12 }}>
            {resultado.avisos.map((a, i) => <div key={`a${i}`}>⚠ {a}</div>)}
            {resultado.ignoradas.length > 0 && (
              <div>
                Filas con números que no reconocí y NO se cargan: {resultado.ignoradas.slice(0, 12).map((x) => `"${x.etiqueta}" (fila ${x.fila}, ${nombreAreaPorClave(x.area)})`).join(" · ")}
                {resultado.ignoradas.length > 12 ? "…" : ""}
              </div>
            )}
          </div>
        )}
        {resultado && (
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button
              onClick={guardar}
              disabled={guardando || totalDocs === 0}
              style={{ padding: "10px 18px", borderRadius: 10, border: "none", background: totalDocs === 0 ? C.border : C.green, color: C.white, fontWeight: 800, fontSize: 13.5, cursor: totalDocs === 0 ? "default" : "pointer" }}
            >
              {guardando ? "Guardando…" : `💾 Guardar ${totalDocs} meses del ${anio}`}
            </button>
            <span style={{ fontSize: 12, color: C.slate, maxWidth: 560 }}>
              Si ya había datos cargados de esas áreas y meses, se reemplazan. Para CORTE, los meses donde ATLAS ya tiene cortes se siguen mostrando con los datos de ATLAS, salvo los que dejes marcados en "Usar el Excel, no ATLAS" (julio viene marcado porque fue de prueba).
            </span>
          </div>
        )}
        {!resultado && mensaje && (
          <button onClick={onClose} style={{ padding: "9px 16px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.white, fontWeight: 800, cursor: "pointer", color: C.ink }}>Cerrar</button>
        )}
      </div>
    </div>
  );
}

// (2026-11-05) CORTE de un mes con los cortes registrados en ATLAS: una fila por persona de la nómina de Corte (sueldo completo del mes;
// quien tiene fecha de salida deja de contar desde ese mes) con lo que cortó. La usan el panel «Año» y «¿Cubro mis costos?», para que
// las dos pantallas lean exactamente lo mismo. mk = "AAAA-MM".
export function filasCorteVivo(pedidos, trabajadoresCorte, mk) {
  const porCortador = new Map();
  (pedidos || []).forEach((p) => (p.cortesRealizados || []).forEach((c) => {
    if (String(c.fecha || "").slice(0, 7) !== mk) return;
    const nombre = String(c.cortador || "").trim() || "(Sin cortador asignado)";
    const k = normTexto(nombre);
    if (!porCortador.has(k)) porCortador.set(k, { nombre, valor: 0 });
    porCortador.get(k).valor += Number(c.ingresoCorte) || 0;
  }));
  const filas = [];
  const usados = new Set();
  (trabajadoresCorte || []).filter((t) => !t.fechaSalida || mk <= String(t.fechaSalida).slice(0, 7)).forEach((t) => {
    const k = normTexto(t.nombre);
    usados.add(k);
    filas.push({ id: k, nombre: t.nombre, valor: porCortador.get(k)?.valor || 0, costo: Number(t.sueldo) || 0 });
  });
  porCortador.forEach((d, k) => { if (!usados.has(k)) filas.push({ id: k, nombre: d.nombre, valor: d.valor, costo: 0 }); });
  return filas.filter((x) => x.costo > 0);
}

// (2026-11-14, a pedido de Fredy) Cierre automático de cada mes pasado de CORTE: una «foto» con lo producido, el costo de nómina y las filas por
// persona, guardada en centro_costo_cierres_mes/CORTE_AAAA-MM la primera vez que alguien abre una pantalla de costos después de terminar el mes.
// Los meses pasados salen de esa foto y ya no cambian si la nómina de Corte se modifica o se pierde; solo el mes en curso se calcula en vivo.
// Para volver a calcular un mes basta borrar su documento (se vuelve a congelar solo).
export const COL_CIERRES_MES = "centro_costo_cierres_mes";
export function fotoMesCorte(pedidos, trabajadoresCorte, mk) {
  let valor = 0, unidades = 0;
  (pedidos || []).forEach((p) => (p.cortesRealizados || []).forEach((c) => {
    if (String(c.fecha || "").slice(0, 7) !== mk) return;
    valor += Number(c.ingresoCorte) || 0;
    unidades += Number(c.totalUnidades) || 0;
  }));
  const costo = (trabajadoresCorte || []).filter((t) => !t.fechaSalida || mk <= String(t.fechaSalida).slice(0, 7)).reduce((s, t) => s + (Number(t.sueldo) || 0), 0);
  const filas = filasCorteVivo(pedidos, trabajadoresCorte, mk).map((f) => ({ id: f.id, nombre: f.nombre, valor: Math.round(f.valor), costo: Math.round(f.costo) }));
  if (!(valor > 0) || !(costo > 0) || !filas.length) return null; // sin cortes o sin nómina cargada: no se congela
  return { clave: "CORTE", mk, anio: Number(mk.slice(0, 4)), mes: Number(mk.slice(5, 7)), valor: Math.round(valor), costo: Math.round(costo), unidades, filas };
}
// Filas por persona de un mes de CORTE: la foto si existe; si no, en vivo.
export function filasCorteMes(pedidos, trabajadoresCorte, mk, congelados) {
  const foto = congelados && congelados.get ? congelados.get(mk) : null;
  if (foto && Array.isArray(foto.filas) && foto.filas.length) return foto.filas.map((f) => ({ id: f.id, nombre: f.nombre, valor: f.valor, costo: f.costo }));
  return filasCorteVivo(pedidos, trabajadoresCorte, mk);
}

// ─── PANEL "AÑO" ─────────────────────────────────────────────────────────────
// (2026-10-26) Lectura compartida del Centro de Costo: la usan el panel «Año» y el Tablero de costos.
// Devuelve, por área y mes, lo producido y el costo de nómina (histórico cargado, CORTE en vivo o cierres guardados).
// conNominaReal (solo el panel «Estado del año»): además lee Nómina (liquidaciones, ajustes y Excel de nómina subido) para devolver `cierresReales` y
// `datosAreaReal`, con lo realmente pagado y ayudado en vez del estimado de los cierres diarios. Los demás usos del hook no cambian.
export function useCentroCostoDatos(anioSel, claveSel, conNominaReal = false) {
  const [liquidacionesNom, setLiquidacionesNom] = useState([]);
  const [ajustesNom, setAjustesNom] = useState([]);
  const [nominaQuincenaNom, setNominaQuincenaNom] = useState([]);
  const [aliasNom, setAliasNom] = useState({});
  const [historico, setHistorico] = useState([]);
  const [cierres, setCierres] = useState([]);
  const [pedidos, setPedidos] = useState([]);
  const [trabajadoresCorteBase, setTrabajadoresCorte] = useState([]);
  const [fichas, setFichas] = useState([]);
  // (2026-12-02) Quien Nómina ya retiró deja de contar en Corte aunque en su lista no tenga «Salida». Ver corte-retiros.js.
  const trabajadoresCorte = useMemo(() => conSalidaDeNomina(trabajadoresCorteBase, fichas), [trabajadoresCorteBase, fichas]);
  const [cargando, setCargando] = useState(true);
  const [congelados, setCongelados] = useState(() => new Map());
  const [congeladosListos, setCongeladosListos] = useState(false);
  const congelando = useRef(new Set());
  useEffect(() => {
    const unsubs = [
      onSnapshot(collection(db, COL_CIERRES_MES), (snap) => {
        const m = new Map();
        snap.docs.forEach((d) => { const x = d.data(); if (x.clave === "CORTE" && x.mk) m.set(x.mk, { ...x, id: d.id }); });
        setCongelados(m);
        setCongeladosListos(true);
      }, () => { setCongeladosListos(false); }),
      onSnapshot(collection(db, "centro_costo_historico_mes"), (snap) => { setHistorico(snap.docs.map((d) => ({ ...d.data(), id: d.id }))); setCargando(false); }, () => setCargando(false)),
      onSnapshot(collection(db, "centro_costo_historial_ayuda"), (snap) => setCierres(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}),
      onSnapshot(collection(db, "pedidos_activos"), (snap) => setPedidos(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}),
      onSnapshot(collection(db, "nomina_trabajadores"), (snap) => setFichas(snap.docs.map((d) => ({ id: d.id, tipoNomina: d.data().tipoNomina, sueldo: Number(d.data().sueldo) || 0, auxilio: Number(d.data().auxilioTransporte) || 0, pagoPorDia: !!d.data().pagoPorDia, nombre: d.data().nombre || "", area: d.data().area || "", fechaRetiro: String(d.data().fechaRetiro || "").slice(0, 10) }))), () => {}),
      onSnapshot(collection(db, "corte_config"), (snap) => {
        const docs = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
        const cfg = docs.find((d) => d.id === "main") || docs[0];
        setTrabajadoresCorte(cfg?.nomina?.trabajadores || []);
      }, () => {}),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);
  useEffect(() => {
    if (!conNominaReal) return undefined;
    const unsubs = [
      onSnapshot(collection(db, "nomina_destajo_liquidaciones"), (snap) => setLiquidacionesNom(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}),
      onSnapshot(collection(db, "nomina_ajustes_destajo"), (snap) => setAjustesNom(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}),
      onSnapshot(collection(db, "nomina_historico_quincena"), (snap) => setNominaQuincenaNom(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}),
      onSnapshot(doc(db, "nomina_historico_config", "alias"), (d) => setAliasNom(d.exists() && d.data().mapa ? d.data().mapa : {}), () => {}),
    ];
    return () => unsubs.forEach((u) => u());
  }, [conNominaReal]);
  // Congela los meses pasados de CORTE que todavía no tienen foto (solo con cortes y nómina cargada; nunca el mes en curso).
  useEffect(() => {
    if (!congeladosListos || !(pedidos || []).length || !(trabajadoresCorte || []).length) return;
    const ahora = new Date();
    const mkHoy = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, "0")}`;
    const meses = new Set();
    pedidos.forEach((p) => (p.cortesRealizados || []).forEach((c) => {
      const mk = String(c.fecha || "").slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(mk) && mk < mkHoy) meses.add(mk);
    }));
    meses.forEach((mk) => {
      if (congelados.has(mk) || congelando.current.has(mk)) return;
      const foto = fotoMesCorte(pedidos, trabajadoresCorte, mk);
      if (!foto) return;
      congelando.current.add(mk);
      setDoc(doc(db, COL_CIERRES_MES, `CORTE_${mk}`), { ...foto, congeladoEn: new Date().toISOString(), origen: "automatico" }).catch(() => congelando.current.delete(mk));
    });
  }, [congeladosListos, congelados, pedidos, trabajadoresCorte]);
  // Solo cuentan los trabajadores de destajo (Destajo y Fiscal Destajo); los Fiscal (sueldo fijo)
  // no se comparan. La nómina de CORTE no tiene ficha de tipo de nómina, así que entra completa.
  const tiposDestajo = useMemo(() => new Set(fichas.filter((f) => f.tipoNomina === "Destajo" || f.tipoNomina === "Fiscal Destajo").map((f) => f.id)), [fichas]);
  const incluir = useMemo(() => (t) => t.area === "CORTE" || !fichas.length || tiposDestajo.has(t.id), [fichas, tiposDestajo]);
  const cierresBase = useMemo(() => normalizarCierresDiarios(cierres, fichas), [cierres, fichas]);
  const cierresResueltos = useMemo(() => unificarTrabajadoresRepetidos(resolverCierres(cierresBase, incluir)), [cierresBase, incluir]);
  const cierresReales = useMemo(
    () => (conNominaReal ? superponerNominaReal(cierresResueltos, { fichas, liquidaciones: liquidacionesNom, ajustes: ajustesNom, nominaQuincena: nominaQuincenaNom, alias: aliasNom }) : cierresResueltos),
    [conNominaReal, cierresResueltos, fichas, liquidacionesNom, ajustesNom, nominaQuincenaNom, aliasNom]
  );

  // (2026-10-26) Se arma por año para que el Tablero de costos también pueda leer años anteriores (Total).
  // Para un año, devuelve una lectura por área y mes: { valor, costo, unidades, fuente }.
  const construirDatosArea = useMemo(() => (anio, claveExtra, mapaCierres) => {
    // CORTE en vivo por mes (cortes registrados en ATLAS + sueldos de la nómina de corte)
    const corteVivo = {};
    pedidos.forEach((p) => {
      (p.cortesRealizados || []).forEach((c) => {
        const f = String(c.fecha || "");
        if (f.slice(0, 4) !== String(anio)) return;
        const m = Number(f.slice(5, 7));
        if (!m) return;
        if (!corteVivo[m]) corteVivo[m] = { valor: 0, unidades: 0 };
        corteVivo[m].valor += Number(c.ingresoCorte) || 0;
        corteVivo[m].unidades += Number(c.totalUnidades) || 0;
      });
    });
    Object.keys(corteVivo).forEach((m) => {
      const mk = `${anio}-${String(m).padStart(2, "0")}`;
      corteVivo[m].costo = trabajadoresCorte.filter((t) => !t.fechaSalida || mk <= String(t.fechaSalida).slice(0, 7)).reduce((s, t) => s + (Number(t.sueldo) || 0), 0);
    });
    // Una lectura por área y mes: { valor, costo, unidades, fuente }
    const out = {};
    const claves = new Set([...AREAS_HISTORICO.map((a) => a.clave), claveExtra]);
    claves.forEach((clave) => {
      const meses = {};
      for (let m = 1; m <= 12; m++) {
        const mk = `${anio}-${String(m).padStart(2, "0")}`;
        const vivo = clave === "CORTE" ? corteVivo[m] : null;
        const foto = clave === "CORTE" ? congelados.get(mk) : null;
        const h = historico.find((x) => x.clave === clave && x.anio === Number(anio) && x.mes === m);
        const cierre = (mapaCierres || cierresResueltos).get(`${clave}|${mk}`);
        if (h && h.prioridad) meses[m] = { valor: Number(h.valor) || 0, costo: Number(h.costo) || 0, unidades: h.unidades, fuente: "historico" };
        else if (foto && foto.valor > 0) meses[m] = { valor: Number(foto.valor) || 0, costo: Number(foto.costo) || 0, unidades: foto.unidades, fuente: "vivo", congelado: true };
        else if (vivo && vivo.valor > 0) meses[m] = { valor: vivo.valor, costo: vivo.costo, unidades: vivo.unidades, fuente: "vivo" };
        else if (cierre && cierre.nominaReal && cierre.nominaReal.conReal > 0) meses[m] = { valor: cierre.valor, costo: cierre.costo, fuente: "cierre", parcial: !cierre.esMes ? cierre.dias : 0, nominaReal: cierre.nominaReal, soloNomina: !!cierre.soloNomina };
        else if (h) meses[m] = { valor: Number(h.valor) || 0, costo: Number(h.costo) || 0, unidades: h.unidades, fuente: "historico" };
        else if (cierre && (cierre.valor > 0 || cierre.costo > 0)) meses[m] = { valor: cierre.valor, costo: cierre.costo, fuente: "cierre", parcial: !cierre.esMes ? cierre.dias : 0, nominaReal: cierre.nominaReal || null };
      }
      const lista = Object.values(meses);
      const valor = lista.reduce((s, x) => s + x.valor, 0);
      const costo = lista.reduce((s, x) => s + x.costo, 0);
      out[clave] = { meses, valor, costo, cobertura: costo > 0 ? (valor / costo) * 100 : 0, mesesConDato: lista.length };
    });
    return out;
  }, [historico, cierresResueltos, pedidos, trabajadoresCorte, congelados]);
  const datosArea = useMemo(() => construirDatosArea(anioSel, claveSel), [construirDatosArea, anioSel, claveSel]);
  const datosAreaReal = useMemo(() => (conNominaReal ? construirDatosArea(anioSel, claveSel, cierresReales) : datosArea), [conNominaReal, construirDatosArea, anioSel, claveSel, cierresReales, datosArea]);
  return { historico, cierres: cierresBase, pedidos, trabajadoresCorte, fichas, cargando, cierresResueltos, datosArea, construirDatosArea, incluirTrabajador: incluir, congelados, cierresReales, datosAreaReal };
}

export default function CentroCostoAnioPanel({ areaNombre, anioInicial, currentUser, puedeCargar }) {
  const [anioSel, setAnioSel] = useState(anioInicial || new Date().getFullYear());
  const [modal, setModal] = useState(false);
  const [mesAbierto, setMesAbierto] = useState(null);
  const [ordenHist, setOrdenHist] = useState("ayuda");
  const [busqHist, setBusqHist] = useState("");
  const [trabAbierto, setTrabAbierto] = useState(null);


  const claveSel = claveArea(areaNombre || "CORTE");
  const { historico, pedidos, trabajadoresCorte, cargando, cierresReales: cierresResueltos, datosAreaReal: datosAreaBase, congelados } = useCentroCostoDatos(anioSel, claveSel, true);
  // (2026-11-27) CORTE muestra el costo PAGADO: nómina completa menos solo la licencia no remunerada (las vacaciones sí se pagan).
  const vacCtx = useVacacionesCorte(db);
  const ajusteCorte = useMemo(
    () => ajustarCostoPagadoCorte(datosAreaBase.CORTE, anioSel, trabajadoresCorte, vacCtx),
    [datosAreaBase, anioSel, trabajadoresCorte, vacCtx]
  );
  const datosArea = useMemo(() => (datosAreaBase.CORTE ? { ...datosAreaBase, CORTE: ajusteCorte } : datosAreaBase), [datosAreaBase, ajusteCorte]);
  const conPagado = claveSel === "CORTE" && ajusteCorte.ajustado;
  // Roles de los equipos de Corte (se arman en Corte → Centro de Costo).
  const [aliasCorte, setAliasCorte] = useState({});
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "corte_config", "main"), (d) => setAliasCorte(d.exists() ? d.data().nomina?.nombresAnteriores || {} : {}), () => setAliasCorte({}));
    return () => unsub();
  }, []);
  const [miembrosCorte, setMiembrosCorte] = useState([]);
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "costos_config", "corte_equipos"), (d) => setMiembrosCorte(d.exists() && Array.isArray(d.data().miembros) ? d.data().miembros : []), () => setMiembrosCorte([]));
    return () => unsub();
  }, []);

  const resumenAreas = Object.entries(datosArea)
    .filter(([, d]) => d.mesesConDato > 0 && d.costo > 0)
    .map(([clave, d]) => ({ clave, nombre: nombreAreaPorClave(clave), ...d }))
    .sort((a, b) => b.cobertura - a.cobertura);
  const areaTop = resumenAreas[0] || null;
  const sel = datosArea[claveSel] || { meses: {}, valor: 0, costo: 0, cobertura: 0, mesesConDato: 0 };

  // Historial por trabajador: por cada mes con cierre se compara lo que produjo contra su nómina;
  // si produjo menos es ayuda, si produjo más es excedente. Se acumula todo lo que ATLAS ha guardado.
  const ranking = useMemo(() => {
    const m = new Map();
    let primero = "";
    cierresResueltos.forEach((r, key) => {
      const [, mk] = key.split("|");
      if (r.primerGuardado && (!primero || r.primerGuardado < primero)) primero = r.primerGuardado;
      r.trabajadores.forEach((t) => {
        const k = `${t.area}|${t.id}`;
        if (!m.has(k)) m.set(k, { id: t.id, nombre: t.nombre, area: t.area, ayuda: 0, excedente: 0, mesesAyudado: 0, mesesExcedente: 0, mesesTotal: 0, meses: [] });
        const acc = m.get(k);
        const rp = resultadoPersona(t);
        acc.mesesTotal += 1;
        if (rp.ayuda >= 1) { acc.ayuda += rp.ayuda; acc.mesesAyudado += 1; } else if (rp.excedente >= 1) { acc.excedente += rp.excedente; acc.mesesExcedente += 1; }
        acc.meses.push({ mk, valor: t.valor, costo: t.costo, ayuda: rp.ayuda, excedente: rp.excedente, real: !!t.real });
      });
    });
    const lista = [...m.values()];
    lista.forEach((x) => x.meses.sort((a, b) => a.mk.localeCompare(b.mk)));
    return { lista: lista.sort((a, b) => b.ayuda - a.ayuda), desde: primero };
  }, [cierresResueltos]);
  // «Ayuda de nómina por mes»: lo realmente puesto en Nómina (y las horas) por área y mes; solo meses con liquidación o Excel de nómina subido.
  const matrizAyuda = useMemo(() => matrizAyudaPorMes(datosArea, CLAVES_AYUDA_MES), [datosArea]);
  async function descargarAyudaPorMes() {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const filasMes = [["Área", "Mes", "Ayuda total (nómina + horas)", "Ayuda de nómina", "Horas", "Personas con nómina real", "Personas de destajo"]];
    matrizAyuda.forEach((r) => {
      for (let m = 1; m <= 12; m++) {
        const x = r.meses[m];
        if (x) filasMes.push([nombreAreaPorClave(r.clave), `${MESES_LARGOS[m - 1]} ${anioSel}`, Math.round(x.total), Math.round(x.ayuda), Math.round(x.horas), x.conReal, x.personas]);
      }
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filasMes), "Ayuda por mes");
    const filasPer = [["Área", "Mes", "Trabajador", "Fuente", "Quincenas reales", "Produjo (lotes)", "Horas", "Pagado", "Ayuda de nómina", "Ayuda total (nómina + horas)", "Garantizado"]];
    cierresResueltos.forEach((r, key) => {
      const [clave, mk] = key.split("|");
      if (clave === "CORTE" || !r.nominaReal || mk.slice(0, 4) !== String(anioSel)) return;
      r.trabajadores.filter((t) => t.real).forEach((t) => filasPer.push([nombreAreaPorClave(clave), `${MESES_LARGOS[Number(mk.slice(5, 7)) - 1]} ${anioSel}`, t.nombre, t.fuenteReal, t.quincenasReales, Math.round(t.produjo), Math.round(t.horas), Math.round(t.costo), Math.round(t.ayudaReal), Math.round(t.ayudaReal + t.horas), Math.round(t.base)]));
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filasPer), "Por persona");
    XLSX.writeFile(wb, `Ayuda_nomina_por_mes_${anioSel}.xlsx`);
  }
  const rankArea = ranking.lista.filter((x) => x.area === claveSel);
  const topArea = rankArea.find((x) => x.ayuda > 0) || null;
  const topGlobal = ranking.lista.find((x) => x.ayuda > 0) || null;
  const histFiltrado = rankArea
    .filter((x) => !normTexto(busqHist) || normTexto(x.nombre).includes(normTexto(busqHist)))
    .sort((a, b) => (ordenHist === "excedente" ? b.excedente - a.excedente : ordenHist === "nombre" ? a.nombre.localeCompare(b.nombre) : b.ayuda - a.ayuda));

  // Detalle del mes abierto: trabajadores (cierres) o cortadores (CORTE en vivo)
  const filasTrabMes = useMemo(() => {
    if (!mesAbierto) return [];
    const f = sel.meses[mesAbierto];
    if (!f) return [];
    if (f.fuente === "cierre") return cierresResueltos.get(`${claveSel}|${anioSel}-${String(mesAbierto).padStart(2, "0")}`)?.trabajadores || [];
    if (f.fuente !== "vivo") return [];
    const mkAb = `${anioSel}-${String(mesAbierto).padStart(2, "0")}`;
    const filasMes = filasCorteMes(pedidos, trabajadoresCorte, mkAb, congelados);
    if (!(claveSel === "CORTE" && f.ausencias)) return filasMes;
    // Igual que el mes: a cada persona se le descuenta solo su licencia no remunerada.
    return filasMes.map((x) => {
      const t = (trabajadoresCorte || []).find((y) => normTexto(y.nombre) === normTexto(x.nombre));
      const red = t ? reduccionLicenciaPersonaMes(t, vacCtx, mkAb) : 0;
      return red > 0 ? { ...x, costo: Math.max(0, x.costo - red) } : x;
    });
  }, [mesAbierto, sel, cierresResueltos, claveSel, anioSel, pedidos, trabajadoresCorte, congelados, vacCtx]);

  const hoy = new Date();
  const mesActual = hoy.getFullYear() === Number(anioSel) ? hoy.getMonth() + 1 : hoy.getFullYear() > Number(anioSel) ? 12 : 0;
  const maxMonto = Math.max(1, ...Object.values(sel.meses).map((x) => Math.max(x.valor, x.costo)));
  const th = (txt, right) => <th style={{ textAlign: right ? "right" : "left", padding: "8px 10px", fontSize: 11, color: C.slate, textTransform: "uppercase" }}>{txt}</th>;
  const etiquetaFuente = (f) => {
    if (f.fuente === "vivo") return { txt: f.congelado ? "cierre del mes (ATLAS)" : "en vivo (ATLAS)", color: C.green, bg: C.greenBg };
    if (f.fuente === "historico") return { txt: "histórico cargado", color: C.violet, bg: C.violetBg };
    if (f.fuente === "cierre" && f.nominaReal) return { txt: `nómina real (${f.nominaReal.conReal} de ${f.nominaReal.personas} personas)`, color: C.green, bg: C.greenBg };
    return { txt: f.parcial ? `cierres diarios (${f.parcial} días, costo solo hábiles)` : "cierre guardado", color: C.teal, bg: C.tealBg };
  };
  const hayRealAnio = Object.values(sel.meses).some((f) => f.nominaReal);
  const rentab = Object.values(sel.meses).reduce((sum, f) => sum + resultadoMesAnio(f), 0);

  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: C.ink }}>📅 Estado del año — {nombreAreaPorClave(claveSel)}</h3>
          <p style={{ margin: "4px 0 0", fontSize: 12.5, color: C.slate, maxWidth: 760 }}>
            Mes a mes: valor producido contra valor de la nómina. Si lo producido supera la nómina hay excedente; si no, el mes cerró en pérdida. Toca un mes para ver el detalle por trabajador.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="number" value={anioSel} onChange={(e) => setAnioSel(Number(e.target.value) || anioSel)} style={{ width: 84, padding: "7px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13 }} />
          {puedeCargar && (
            <button onClick={() => setModal(true)} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${C.violet}`, background: C.white, color: C.violet, fontWeight: 800, fontSize: 12.5, cursor: "pointer" }}>
              📤 Cargar histórico del año
            </button>
          )}
        </div>
      </div>
      {cargando && <div style={{ padding: 16, color: C.slate, fontSize: 13 }}>Cargando histórico…</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14, marginBottom: 18 }}>
        <div style={{ background: C.greenBg, border: `1px solid ${C.green}33`, borderRadius: 12, padding: "14px 16px" }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: "0.06em" }}>🏆 Área más rentable del año</div>
          {areaTop ? (
            <>
              <div style={{ fontSize: 20, fontWeight: 900, color: C.green, marginTop: 4 }}>{areaTop.nombre}</div>
              <div style={{ fontSize: 12.5, color: C.ink, marginTop: 2 }}>
                Cobertura <strong>{fmtPct(areaTop.cobertura)}</strong> · {areaTop.valor - areaTop.costo >= 0 ? "sobra" : "falta"} {fmtMoney(Math.abs(areaTop.valor - areaTop.costo))} en {areaTop.mesesConDato} {areaTop.mesesConDato === 1 ? "mes" : "meses"}
              </div>
              {resumenAreas.length > 1 && (
                <div style={{ fontSize: 11.5, color: C.slate, marginTop: 6 }}>
                  {resumenAreas.slice(1).map((a) => `${a.nombre} ${fmtPct(a.cobertura)}`).join(" · ")}
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 13, color: C.slate, marginTop: 6 }}>Aún no hay datos del {anioSel}. Carga el histórico para compararlas.</div>
          )}
        </div>
        <div style={{ background: C.redBg, border: `1px solid ${C.red}33`, borderRadius: 12, padding: "14px 16px" }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: "0.06em" }}>🆘 Trabajador más ayudado</div>
          {topArea || topGlobal ? (
            <>
              {topArea && (
                <>
                  <div style={{ fontSize: 20, fontWeight: 900, color: C.red, marginTop: 4 }}>{topArea.nombre}</div>
                  <div style={{ fontSize: 12.5, color: C.ink, marginTop: 2 }}>
                    {nombreAreaPorClave(claveSel)}: ayuda acumulada <strong>{fmtMoney(topArea.ayuda)}</strong> · ayudado en {topArea.mesesAyudado} de {topArea.mesesTotal} {topArea.mesesTotal === 1 ? "mes" : "meses"}
                  </div>
                </>
              )}
              {topGlobal && (!topArea || topGlobal.id !== topArea.id) && (
                <div style={{ fontSize: 11.5, color: C.slate, marginTop: 6 }}>Entre todas las áreas: {topGlobal.nombre} ({nombreAreaPorClave(topGlobal.area)}) {fmtMoney(topGlobal.ayuda)}</div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 13, color: C.slate, marginTop: 6 }}>Aún no hay cierres guardados con ayuda por trabajador.</div>
          )}
          <div style={{ fontSize: 11, color: C.slate, marginTop: 8 }}>
            Solo trabajadores de destajo (Fiscal no entra): lo que produjeron contra su nómina. Acumulado desde que ATLAS empezó a guardar cierres{ranking.desde ? ` (${ranking.desde.slice(0, 10).split("-").reverse().join("/")})` : ""}; el Excel no trae detalle por trabajador.
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12, marginBottom: 16 }}>
        <div style={{ background: C.greenBg, borderRadius: 12, padding: "12px 14px" }}>
          <div style={{ fontSize: 11, color: C.slate, fontWeight: 700 }}>Valor producido {anioSel}</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: C.green }}>{fmtMoney(sel.valor)}</div>
        </div>
        <div style={{ background: C.amberBg, borderRadius: 12, padding: "12px 14px" }}>
          <div style={{ fontSize: 11, color: C.slate, fontWeight: 700 }}>Costo de nómina {anioSel}</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: C.amber }}>{fmtMoney(sel.costo)}</div>
        </div>
        <div style={{ background: rentab >= 0 ? C.greenBg : C.redBg, borderRadius: 12, padding: "12px 14px" }}>
          <div style={{ fontSize: 11, color: C.slate, fontWeight: 700 }}>{rentab >= 0 ? "Excedente del año" : hayRealAnio ? "Ayuda y pérdida del año" : "Pérdida del año"}</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: rentab >= 0 ? C.green : C.red }}>{fmtMoney(rentab)}</div>
        </div>
        <div style={{ background: C.canvas, borderRadius: 12, padding: "12px 14px" }}>
          <div style={{ fontSize: 11, color: C.slate, fontWeight: 700 }}>Cobertura del año</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: sel.costo > 0 ? colorCobertura(sel.cobertura) : C.slate }}>{sel.costo > 0 ? fmtPct(sel.cobertura) : "—"}</div>
        </div>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${C.border}` }}>
              {th("Mes")}{th("Valor producido", true)}{th(conPagado ? "Costo pagado" : "Costo nómina", true)}{th("Resultado", true)}{th("Cobertura", true)}{th("")}{th("Fuente")}
            </tr>
          </thead>
          <tbody>
            {MESES_LARGOS.map((nombre, i) => {
              const m = i + 1;
              const f = sel.meses[m];
              const futuro = m > mesActual && !f;
              if (!f) {
                return (
                  <tr key={m} style={{ borderBottom: `1px solid ${C.border}`, color: C.slate }}>
                    <td style={{ padding: "9px 10px", fontWeight: 700 }}>{nombre}</td>
                    <td colSpan={6} style={{ padding: "9px 10px", fontSize: 12, fontStyle: "italic" }}>{futuro ? "—" : "sin dato cargado"}</td>
                  </tr>
                );
              }
              const res = resultadoMesAnio(f);
              const cob = f.costo > 0 ? (f.valor / f.costo) * 100 : 0;
              const et = etiquetaFuente(f);
              const abierto = mesAbierto === m;
              return (
                <React.Fragment key={m}>
                <tr onClick={() => setMesAbierto(abierto ? null : m)} style={{ borderBottom: abierto ? "none" : `1px solid ${C.border}`, cursor: "pointer", background: abierto ? C.canvas : "transparent" }} title="Toca para ver el detalle de este mes">
                  <td style={{ padding: "9px 10px", fontWeight: 800, color: C.ink }}>{abierto ? "▾" : "▸"} {nombre}</td>
                  <td style={{ padding: "9px 10px", textAlign: "right", color: C.green, fontWeight: 700 }}>{fmtMoney(f.valor)}</td>
                  <td style={{ padding: "9px 10px", textAlign: "right", color: C.amber, fontWeight: 700 }}>
                    {fmtMoney(f.costo)}
                    {f.ausencias && (f.ausencias.diasVac > 0 || f.ausencias.diasLic > 0) && (
                      <div style={{ fontSize: 10, fontWeight: 600, color: C.slate, maxWidth: 230, marginLeft: "auto" }}>
                        {[f.ausencias.diasVac > 0 ? `incluye ${f.ausencias.diasVac} ${f.ausencias.diasVac === 1 ? "día" : "días"} de vacaciones pagadas (${fmtMoney(f.ausencias.reduccionVac)})` : "", f.ausencias.diasLic > 0 ? `licencia no remunerada descontada (${fmtMoney(f.ausencias.reduccionLic)})` : ""].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: "9px 10px", textAlign: "right", color: res >= 0 ? C.green : C.red, fontWeight: 800 }}>
                    {fmtMoney(res)}
                    <div style={{ fontSize: 10, fontWeight: 700 }}>{res >= 0 ? "excedente" : f.nominaReal ? "ayuda: horas + nómina" : "pérdida"}</div>
                  </td>
                  <td style={{ padding: "9px 10px", textAlign: "right", color: f.costo > 0 ? colorCobertura(cob) : C.slate, fontWeight: 800 }}>{f.costo > 0 ? fmtPct(cob) : "—"}</td>
                  <td style={{ padding: "9px 10px", minWidth: 120 }}>
                    <div style={{ position: "relative", height: 8, background: C.canvas, borderRadius: 4 }}>
                      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${(f.valor / maxMonto) * 100}%`, background: C.green, borderRadius: 4, opacity: 0.85 }} />
                      <div style={{ position: "absolute", top: -2, bottom: -2, left: `${(f.costo / maxMonto) * 100}%`, width: 2, background: C.amber }} />
                    </div>
                  </td>
                  <td style={{ padding: "9px 10px" }}>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: et.color, background: et.bg, padding: "2px 8px", borderRadius: 10 }}>{et.txt}</span>
                  </td>
                </tr>
                {abierto && (
                  <tr style={{ borderBottom: `1px solid ${C.border}` }}>
                    <td colSpan={7} style={{ padding: "0 6px" }}>
                      <DetalleMes
                        key={`${anioSel}-${m}`}
                        titulo={`${nombre} ${anioSel} — ${nombreAreaPorClave(claveSel)}`}
                        f={f}
                        cierre={f.fuente === "cierre" ? cierresResueltos.get(`${claveSel}|${anioSel}-${String(m).padStart(2, "0")}`) : null}
                        h={f.fuente === "historico" ? historico.find((x) => x.clave === claveSel && x.anio === Number(anioSel) && x.mes === m) : null}
                        filasTrab={filasTrabMes}
                        miembros={claveSel === "CORTE" ? miembrosCorte : []}
                        alias={claveSel === "CORTE" ? aliasCorte : null}
                      />
                    </td>
                  </tr>
                )}
                </React.Fragment>
              );
            })}
            <tr style={{ borderTop: `2px solid ${C.border}` }}>
              <td style={{ padding: "10px", fontWeight: 900, color: C.ink }}>Total {anioSel}</td>
              <td style={{ padding: "10px", textAlign: "right", color: C.green, fontWeight: 900 }}>{fmtMoney(sel.valor)}</td>
              <td style={{ padding: "10px", textAlign: "right", color: C.amber, fontWeight: 900 }}>{fmtMoney(sel.costo)}</td>
              <td style={{ padding: "10px", textAlign: "right", color: rentab >= 0 ? C.green : C.red, fontWeight: 900 }}>
                {fmtMoney(rentab)}
                <div style={{ fontSize: 10, fontWeight: 700 }}>{rentab >= 0 ? "excedente" : hayRealAnio ? "ayuda y pérdida" : "pérdida"}</div>
              </td>
              <td style={{ padding: "10px", textAlign: "right", fontWeight: 900, color: sel.costo > 0 ? colorCobertura(sel.cobertura) : C.slate }}>{sel.costo > 0 ? fmtPct(sel.cobertura) : "—"}</td>
              <td colSpan={2} />
            </tr>
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 11, color: C.slate, marginTop: 6 }}>La barra verde es el valor producido; la raya naranja marca el costo de nómina de ese mes.</div>
      {conPagado && (
        <div style={{ fontSize: 11, color: C.slate, marginTop: 4, lineHeight: 1.5 }}>
          Costo pagado = nómina completa menos solo la licencia no remunerada: las vacaciones sí se pagan, por eso siguen contando como costo. Los meses cerrados no se modifican; el descuento se aplica al mostrarlos.
          {ajusteCorte.mesesSinAusencias.length > 0 && ` Los meses anteriores a ${MESES_LARGOS[Number(ajusteCorte.primerMes.slice(5, 7)) - 1]} ${ajusteCorte.primerMes.slice(0, 4)} no tienen Ausencias en ATLAS: se muestran como estaban.`}
        </div>
      )}

      {resumenAreas.length > 1 && (
        <div style={{ marginTop: 22 }}>
          <h4 style={{ margin: "0 0 8px", fontSize: 15, fontWeight: 900, color: C.ink }}>Todas las áreas — {anioSel}</h4>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${C.border}` }}>{th("Área")}{th("Meses con dato", true)}{th("Valor producido", true)}{th("Costo nómina", true)}{th("Resultado", true)}{th("Cobertura", true)}</tr>
              </thead>
              <tbody>
                {resumenAreas.map((a) => (
                  <tr key={a.clave} style={{ borderBottom: `1px solid ${C.border}`, background: a.clave === claveSel ? C.canvas : "transparent" }}>
                    <td style={{ padding: "9px 10px", fontWeight: 800, color: C.ink }}>{a.nombre}</td>
                    <td style={{ padding: "9px 10px", textAlign: "right" }}>{a.mesesConDato}</td>
                    <td style={{ padding: "9px 10px", textAlign: "right", color: C.green, fontWeight: 700 }}>{fmtMoney(a.valor)}</td>
                    <td style={{ padding: "9px 10px", textAlign: "right", color: C.amber, fontWeight: 700 }}>{fmtMoney(a.costo)}</td>
                    <td style={{ padding: "9px 10px", textAlign: "right", color: a.valor - a.costo >= 0 ? C.green : C.red, fontWeight: 800 }}>{fmtMoney(a.valor - a.costo)}</td>
                    <td style={{ padding: "9px 10px", textAlign: "right", color: colorCobertura(a.cobertura), fontWeight: 900 }}>{fmtPct(a.cobertura)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 11, color: C.slate, marginTop: 6 }}>Cada área suma solo los meses que tiene con dato; si una tiene más meses cargados que otra, compara también la cobertura (no solo el total).</div>
        </div>
      )}

      <div style={{ marginTop: 22 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
          <div>
            <h4 style={{ margin: 0, fontSize: 15, fontWeight: 900, color: C.ink }}>🩹 Ayuda de nómina por mes — {anioSel}</h4>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: C.slate, maxWidth: 760 }}>
              Ayuda total de cada mes = lo que de verdad se puso en Nómina para llegar al mínimo (Ajuste manual + Ayuda salario mínimo, o el AUXILIO del Excel) + las horas trabajadas (no están en ningún lote). Debajo, el desglose. Solo meses con liquidación en Nómina o Excel subido; los demás quedan en «—» (no se estiman). Sin compensar entre quincenas.
            </p>
          </div>
          <button onClick={descargarAyudaPorMes} style={{ padding: "7px 12px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.white, color: C.ink, fontWeight: 800, fontSize: 12, cursor: "pointer" }}>⬇ Excel</button>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ borderBottom: `2px solid ${C.border}` }}>{th("Área")}{MESES_CORTOS.map((mm) => <th key={mm} style={{ textAlign: "right", padding: "8px 10px", fontSize: 11, color: C.slate, textTransform: "uppercase" }}>{mm}</th>)}{th("Total", true)}</tr>
            </thead>
            <tbody>
              {matrizAyuda.map((r) => (
                <tr key={r.clave} style={{ borderBottom: `1px solid ${C.border}`, background: r.clave === claveSel ? C.canvas : "transparent" }}>
                  <td style={{ padding: "8px 10px", fontWeight: 800, color: C.ink, whiteSpace: "nowrap" }}>{nombreAreaPorClave(r.clave)}</td>
                  {MESES_CORTOS.map((mm, i) => {
                    const x = r.meses[i + 1];
                    return (
                      <td key={mm} style={{ padding: "8px 8px", textAlign: "right", whiteSpace: "nowrap" }} title={x ? `${x.conReal} de ${x.personas} personas con nómina real` : "sin liquidación ni Excel de nómina"}>
                        {x ? (
                          <>
                            <div style={{ fontWeight: 800, color: x.total > 0 ? C.red : C.slate }}>{fmtMoney(x.total)}</div>
                            <div style={{ fontSize: 10.5, color: C.slate }}>{`${fmtMoney(x.ayuda)} nómina + ${fmtMoney(x.horas)} h`}</div>
                          </>
                        ) : <span style={{ color: C.slate }}>—</span>}
                      </td>
                    );
                  })}
                  <td style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}>
                    <div style={{ fontWeight: 900, color: r.total > 0 ? C.red : C.slate }}>{fmtMoney(r.total)}</div>
                    <div style={{ fontSize: 10.5, color: C.slate }}>{r.mesesReales ? `${r.mesesReales} ${r.mesesReales === 1 ? "mes" : "meses"} · ${fmtMoney(r.ayuda)} nómina + ${fmtMoney(r.horas)} h` : ""}</div>
                  </td>
                </tr>
              ))}
              <tr style={{ borderTop: `2px solid ${C.border}`, fontWeight: 900 }}>
                <td style={{ padding: "9px 10px" }}>Total</td>
                {MESES_CORTOS.map((mm, i) => {
                  const a = matrizAyuda.reduce((sum, r) => sum + (r.meses[i + 1] ? r.meses[i + 1].total : 0), 0);
                  const hay = matrizAyuda.some((r) => r.meses[i + 1]);
                  return <td key={mm} style={{ padding: "9px 8px", textAlign: "right", color: a > 0 ? C.red : C.slate }}>{hay ? fmtMoney(a) : "—"}</td>;
                })}
                <td style={{ padding: "9px 10px", textAlign: "right", color: C.red }}>{fmtMoney(matrizAyuda.reduce((sum, r) => sum + r.total, 0))}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 11, color: C.slate, marginTop: 6 }}>Pasa el cursor sobre un mes para ver cuántas personas tienen nómina real. Para ver quién fue ayudado en un mes, abre ese mes arriba (columna «Ayuda de nómina»).</div>
      </div>

      <div style={{ marginTop: 22 }}>
        <h4 style={{ margin: "0 0 4px", fontSize: 15, fontWeight: 900, color: C.ink }}>👥 Historial por trabajador — {nombreAreaPorClave(claveSel)}</h4>
        <p style={{ margin: "0 0 10px", fontSize: 12, color: C.slate, maxWidth: 760 }}>
          Por cada mes se compara lo que produjo con lo que se le pagó (su nómina): si produjo menos fue <strong>ayuda</strong>, si produjo más fue <strong>excedente</strong>. Aquí va lo acumulado desde que ATLAS guarda cierres. Toca un trabajador para ver mes a mes.
        </p>
        {!rankArea.length ? (
          <div style={{ fontSize: 13, color: C.slate }}>Todavía no hay cierres guardados con detalle por trabajador para esta área.</div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
              <input value={busqHist} onChange={(e) => setBusqHist(e.target.value)} placeholder="Buscar trabajador…" style={{ padding: "7px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, width: 220 }} />
              {[["ayuda", "Más ayudados"], ["excedente", "Más excedente"], ["nombre", "Nombre"]].map(([id, txt]) => (
                <button key={id} onClick={() => setOrdenHist(id)} style={{ padding: "6px 12px", borderRadius: 8, border: `1px solid ${ordenHist === id ? C.ink : C.border}`, background: ordenHist === id ? C.ink : C.white, color: ordenHist === id ? C.seam : C.slate, fontWeight: 800, fontSize: 12, cursor: "pointer" }}>{txt}</button>
              ))}
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${C.border}` }}>{th("Trabajador")}{th("Meses ayudado", true)}{th("Ayuda total", true)}{th("Meses con excedente", true)}{th("Excedente total", true)}</tr>
                </thead>
                <tbody>
                  {histFiltrado.map((t) => (
                    <React.Fragment key={t.id}>
                      <tr onClick={() => setTrabAbierto(trabAbierto === t.id ? null : t.id)} style={{ borderBottom: `1px solid ${C.border}`, cursor: "pointer", background: trabAbierto === t.id ? C.canvas : "transparent" }}>
                        <td style={{ padding: "9px 10px", fontWeight: 800, color: C.ink }}>{trabAbierto === t.id ? "▾" : "▸"} {t.nombre}</td>
                        <td style={{ padding: "9px 10px", textAlign: "right" }}>{t.mesesAyudado} de {t.mesesTotal}</td>
                        <td style={{ padding: "9px 10px", textAlign: "right", color: t.ayuda > 0 ? C.red : C.slate, fontWeight: 800 }}>{fmtMoney(t.ayuda)}</td>
                        <td style={{ padding: "9px 10px", textAlign: "right" }}>{t.mesesExcedente} de {t.mesesTotal}</td>
                        <td style={{ padding: "9px 10px", textAlign: "right", color: t.excedente > 0 ? C.green : C.slate, fontWeight: 700 }}>{fmtMoney(t.excedente)}</td>
                      </tr>
                      {trabAbierto === t.id && (
                        <tr style={{ borderBottom: `1px solid ${C.border}` }}>
                          <td colSpan={5} style={{ padding: "4px 6px 12px" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, background: C.canvas, borderRadius: 10 }}>
                              <thead>
                                <tr style={{ borderBottom: `2px solid ${C.border}` }}>{thCell("Mes")}{thCell("Produjo", true)}{thCell("Le pagamos (nómina)", true)}{thCell("Resultado", true)}</tr>
                              </thead>
                              <tbody>
                                {t.meses.map((x) => (
                                  <tr key={x.mk} style={{ borderBottom: `1px solid ${C.border}` }}>
                                    <td style={{ padding: "7px 9px", fontWeight: 700 }}>{MESES_LARGOS[Number(x.mk.slice(5, 7)) - 1]} {x.mk.slice(0, 4)} <span style={{ fontSize: 10, fontWeight: 700, color: x.real ? C.green : C.slate }}>{x.real ? "nómina real" : "estimado"}</span></td>
                                    <td style={{ padding: "7px 9px", textAlign: "right", color: C.green, fontWeight: 700 }}>{fmtMoney(x.valor)}</td>
                                    <td style={{ padding: "7px 9px", textAlign: "right", color: C.amber, fontWeight: 700 }}>{fmtMoney(x.costo)}</td>
                                    <td style={{ padding: "7px 9px", textAlign: "right" }}><EtiquetaResultado bal={x.ayuda > 0 ? -x.ayuda : x.excedente} /></td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                  {!histFiltrado.length && <tr><td colSpan={5} style={{ padding: 12, color: C.slate, fontSize: 12.5 }}>Ningún trabajador coincide con la búsqueda.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {puedeCargar && historico.some((h) => h.anio === Number(anioSel) && h.clave === claveSel) && (
        <div style={{ marginTop: 14 }}>
          <button
            onClick={async () => {
              if (!window.confirm(`¿Borrar lo cargado del Excel para ${nombreAreaPorClave(claveSel)} ${anioSel}? (No toca los datos reales de ATLAS ni los cierres.)`)) return;
              const ids = historico.filter((h) => h.anio === Number(anioSel) && h.clave === claveSel).map((h) => h.id);
              await Promise.all(ids.map((id) => deleteDoc(doc(db, "centro_costo_historico_mes", id))));
            }}
            style={{ padding: "6px 12px", borderRadius: 8, border: `1px solid ${C.red}55`, background: C.white, color: C.red, fontWeight: 700, fontSize: 12, cursor: "pointer" }}
          >
            🗑 Borrar histórico cargado de {nombreAreaPorClave(claveSel)} {anioSel}
          </button>
        </div>
      )}
      {modal && <CargarHistoricoModal onClose={() => setModal(false)} currentUser={currentUser} anioInicial={Number(anioSel)} />}
    </div>
  );
}

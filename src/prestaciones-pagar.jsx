// Nómina → Liquidaciones → «Prestaciones a pagar» (2026-12-21, a pedido de Fredy).
// Para trabajadores ACTIVOS (que no se retiran) muestra cuánto se debe pagar por concepto y periodo:
//   · Prima de servicios del semestre elegido (ene–jun / jul–dic).
//   · Intereses de cesantías y cesantías del año elegido.
//   · Vacaciones causadas y aún no tomadas a la fecha de corte.
// Cada valor se puede marcar «pagado» con un clic (queda en nomina_prestaciones_pagadas) y deja de contar en «Por pagar».
// Usa la misma fórmula de calcularLiquidacionRetiro (base sueldo+auxilio, 360 días, 12 % de intereses). Es una cuenta de referencia:
// confírmala con el contador antes de pagar.
import { useMemo, useState } from "react";
import {
  C, Btn, Field, FInput, FSel, today, fmtMoney, fmtFechaISO, calcularLiquidacionRetiro, TIPOS_NOMINA_LIQUIDABLES, normalizarNombreParaComparar,
} from "./modulo-nomina";

const redondo = (n) => Math.round(Number(n) || 0);

// Cálculo de un tramo [ini, fin] recortado a la fecha de ingreso y a la fecha de corte; null si no hay días en el tramo.
function calcularTramo(t, ini, fin, corte, ausencias, faltas, areasNomina, turnos) {
  const desde = t.fechaIngreso > ini ? t.fechaIngreso : ini;
  const hasta = fin < corte ? fin : corte;
  if (!t.fechaIngreso || desde > hasta) return null;
  return calcularLiquidacionRetiro({ ...t, fechaIngreso: desde }, hasta, ausencias, faltas, areasNomina, turnos, []);
}

const CONCEPTOS = [
  { k: "prima", label: "Prima" },
  { k: "intereses", label: "Intereses cesantías" },
  { k: "cesantias", label: "Cesantías" },
  { k: "vacaciones", label: "Vacaciones" },
];

export function PrestacionesPagarView({ trabajadores, ausencias, faltas, liquidacionesRetiro, areasNomina, turnos, pagadas, onMarcarPagada, currentUser }) {
  const anioActual = today().slice(0, 4);
  const [anio, setAnio] = useState(anioActual);
  const [semestre, setSemestre] = useState(Number(today().slice(5, 7)) <= 6 ? "1" : "2");
  const [corte, setCorte] = useState(today());
  const [tipo, setTipo] = useState("");
  const [area, setArea] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [guardando, setGuardando] = useState("");
  const [mensaje, setMensaje] = useState("");
  // (2026-12-21, a pedido de Fredy) Qué conceptos se van a pagar: lo desmarcado no suma ni sale en la tabla ni en el Excel. Cesantías viene
  // desmarcada porque se consigna al fondo (no se paga con esta cuenta).
  const [incluir, setIncluir] = useState({ prima: true, intereses: true, cesantias: false, vacaciones: true });
  const conceptosVisibles = useMemo(() => CONCEPTOS.filter(({ k }) => incluir[k]), [incluir]);

  const aniosOpc = Array.from({ length: 4 }, (_, i) => String(Number(anioActual) - i));
  const iniPrima = semestre === "1" ? `${anio}-01-01` : `${anio}-07-01`;
  const finPrima = semestre === "1" ? `${anio}-06-30` : `${anio}-12-31`;
  const periodoPrima = `${anio}-S${semestre}`;
  const hayCorteParcial = corte < finPrima || corte < `${anio}-12-31`;

  const activos = useMemo(
    () => (trabajadores || []).filter((t) => TIPOS_NOMINA_LIQUIDABLES.includes(t.tipoNomina) && t.activo !== false),
    [trabajadores]
  );
  const sinIngreso = activos.filter((t) => !t.fechaIngreso);
  const areasOpc = useMemo(() => [...new Set(activos.map((t) => t.area || "Sin asignar"))].sort(), [activos]);
  const pagadasMap = useMemo(() => new Map((pagadas || []).map((p) => [p.id, p])), [pagadas]);

  // Cálculo (pesado) solo cuando cambian los datos o el periodo; los filtros de lista se aplican después.
  const filasCalculo = useMemo(() => {
    return activos.filter((t) => t.fechaIngreso).map((t) => {
      const p = calcularTramo(t, iniPrima, finPrima, corte, ausencias, faltas, areasNomina, turnos);
      const c = calcularTramo(t, `${anio}-01-01`, `${anio}-12-31`, corte, ausencias, faltas, areasNomina, turnos);
      let vac = 0;
      try {
        vac = calcularLiquidacionRetiro(t, corte, ausencias, faltas, areasNomina, turnos, (liquidacionesRetiro || []).filter((l) => l.trabajadorId === t.id))?.vacaciones || 0;
      } catch (e) {
        vac = 0;
      }
      return {
        t,
        valores: { prima: redondo(p?.prima), intereses: redondo(c?.intereses), cesantias: redondo(c?.cesantias), vacaciones: redondo(vac) },
        claves: { prima: `${t.id}__prima__${periodoPrima}`, intereses: `${t.id}__intereses__${anio}`, cesantias: `${t.id}__cesantias__${anio}`, vacaciones: `${t.id}__vacaciones__${corte}` },
      };
    });
  }, [activos, iniPrima, finPrima, corte, anio, periodoPrima, ausencias, faltas, areasNomina, turnos, liquidacionesRetiro]);

  const filas = useMemo(() => {
    const q = normalizarNombreParaComparar(busqueda);
    return filasCalculo
      .filter(({ t }) => !tipo || t.tipoNomina === tipo)
      .filter(({ t }) => !area || (t.area || "Sin asignar") === area)
      .filter(({ t }) => !empresa || String(t.empleador || "").trim().toUpperCase() === empresa)
      .filter(({ t }) => !q || normalizarNombreParaComparar(t.nombre).includes(q))
      .sort((a, b) => (a.t.nombre || "").localeCompare(b.t.nombre || "", "es"));
  }, [filasCalculo, tipo, area, empresa, busqueda]);

  const esPagada = (clave) => !!pagadasMap.get(clave)?.pagado;
  // porPagar muestra cada concepto (para las tarjetas); total y pagado cuentan solo los conceptos marcados.
  const totales = useMemo(() => {
    const porPagar = { prima: 0, intereses: 0, cesantias: 0, vacaciones: 0 };
    let pagado = 0;
    filas.forEach((f) => {
      CONCEPTOS.forEach(({ k }) => {
        const doc = pagadasMap.get(f.claves[k]);
        if (doc?.pagado) { if (incluir[k]) pagado += Number(doc.monto) || 0; } else porPagar[k] += f.valores[k];
      });
    });
    const total = CONCEPTOS.reduce((s, { k }) => s + (incluir[k] ? porPagar[k] : 0), 0);
    return { porPagar, pagado, total };
  }, [filas, pagadasMap, incluir]);

  async function alternar(f, k) {
    const clave = f.claves[k];
    if (!f.valores[k]) return;
    setGuardando(clave);
    setMensaje("");
    try {
      const ahora = new Date().toISOString();
      const quien = currentUser?.name || currentUser?.username || "";
      if (esPagada(clave)) {
        await onMarcarPagada({ id: clave, pagado: false, desmarcadoPor: quien, desmarcadoEn: ahora });
      } else {
        await onMarcarPagada({
          id: clave, trabajadorId: f.t.id, nombre: f.t.nombre, concepto: k,
          periodo: k === "prima" ? periodoPrima : k === "vacaciones" ? corte : anio,
          monto: f.valores[k], pagado: true, pagadoPor: quien, pagadoEn: ahora, fechaPago: today(),
        });
      }
    } catch (err) {
      setMensaje(`No se pudo guardar: ${err?.message || err}. Revisa tu conexión e inténtalo de nuevo.`);
    } finally {
      setGuardando("");
    }
  }

  async function descargarExcel() {
    const XLSX = await import("xlsx");
    const estado = (f, k) => (esPagada(f.claves[k]) ? "Pagado" : f.valores[k] ? "Por pagar" : "");
    const etiqueta = { prima: "Prima", intereses: "Intereses cesantías", cesantias: "Cesantías", vacaciones: "Vacaciones" };
    const encConceptos = conceptosVisibles.flatMap(({ k }) => [etiqueta[k], `Estado ${etiqueta[k].toLowerCase()}`]);
    const aoa = [
      ["Prestaciones a pagar"],
      [`Prima ${semestre === "1" ? "1er" : "2do"} semestre ${anio} · Intereses y cesantías ${anio} · Vacaciones a ${fmtFechaISO(corte)} · Incluye: ${conceptosVisibles.map(({ label }) => label).join(", ") || "nada"}`],
      [],
      ["Trabajador", "Cédula", "Área", "Tipo nómina", "Empresa", "Ingreso", ...encConceptos, "Total por pagar"],
      ...filas.map((f) => [
        f.t.nombre, f.t.cedula || "", f.t.area || "Sin asignar", f.t.tipoNomina, f.t.empleador || "", f.t.fechaIngreso,
        ...conceptosVisibles.flatMap(({ k }) => [f.valores[k], estado(f, k)]),
        conceptosVisibles.reduce((s, { k }) => s + (esPagada(f.claves[k]) ? 0 : f.valores[k]), 0),
      ]),
      ["TOTAL POR PAGAR", "", "", "", "", "", ...conceptosVisibles.flatMap(({ k }) => [totales.porPagar[k], ""]), totales.total],
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 38 }, { wch: 14 }, { wch: 16 }, { wch: 14 }, { wch: 10 }, { wch: 12 }, ...conceptosVisibles.flatMap(() => [{ wch: 16 }, { wch: 11 }]), { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws, "Prestaciones");
    XLSX.writeFile(wb, `prestaciones-a-pagar_${anio}-S${semestre}.xlsx`);
  }

  const selectStyle = { width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, color: C.ink, background: C.white, fontFamily: "inherit" };
  const tile = (titulo, valor, color, bg, sub) => (
    <div style={{ background: bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 16px", minWidth: 170 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: C.slate }}>{titulo}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color }}>{fmtMoney(valor)}</div>
      {sub && <div style={{ fontSize: 11, color: C.slate }}>{sub}</div>}
    </div>
  );
  const celda = (f, k) => {
    const v = f.valores[k];
    const clave = f.claves[k];
    const paga = esPagada(clave);
    if (!v && !paga) return <span style={{ color: C.slate }}>—</span>;
    return (
      <span
        role="button"
        tabIndex={0}
        aria-pressed={paga}
        onClick={() => guardando !== clave && alternar(f, k)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (guardando !== clave) alternar(f, k); } }}
        title={paga ? `Pagado el ${fmtFechaISO(pagadasMap.get(clave)?.fechaPago)} — clic para desmarcar` : "Clic para marcar como pagado"}
        style={{
          cursor: "pointer", display: "inline-block", padding: "2px 8px", borderRadius: 8, fontWeight: 700, fontSize: 12, opacity: guardando === clave ? 0.5 : 1,
          background: paga ? C.greenBg : "transparent", color: paga ? C.green : C.ink, border: `1px solid ${paga ? C.green : C.border}`,
        }}
      >
        {paga ? "✓ " : ""}{fmtMoney(paga ? pagadasMap.get(clave)?.monto : v)}
      </span>
    );
  };

  return (
    <div>
      <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 4 }}>Prestaciones a pagar</div>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 14, maxWidth: 820 }}>
        Para los trabajadores activos: cuánto se debe de prima (por semestre), intereses de cesantías y cesantías (por año) y vacaciones pendientes. Marca cada valor como pagado con un clic.
        Cuenta de referencia con la fórmula de Liquidación de Trabajador; confírmala con tu contador (no soy contador ni abogado).
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, maxWidth: 1000, marginBottom: 10 }}>
        <Field label="Año">
          <select value={anio} onChange={(e) => setAnio(e.target.value)} aria-label="Año" style={selectStyle}>{aniosOpc.map((a) => <option key={a} value={a}>{a}</option>)}</select>
        </Field>
        <Field label="Semestre (prima)">
          <select value={semestre} onChange={(e) => setSemestre(e.target.value)} aria-label="Semestre" style={selectStyle}>
            <option value="1">1.º · ene–jun (vence 30 jun)</option>
            <option value="2">2.º · jul–dic (vence 20 dic)</option>
          </select>
        </Field>
        <Field label="Calcular hasta (fecha de corte)"><FInput type="date" value={corte} onChange={setCorte} /></Field>
        <Field label="Tipo de nómina"><FSel value={tipo} onChange={setTipo} options={TIPOS_NOMINA_LIQUIDABLES} placeholder="Todos" /></Field>
        <Field label="Área"><FSel value={area} onChange={setArea} options={areasOpc} placeholder="Todas" /></Field>
        <Field label="Empresa"><FSel value={empresa} onChange={setEmpresa} options={[{ value: "YANKO", label: "Yanko" }, { value: "INDUTEX", label: "Indutex" }]} placeholder="Todas" /></Field>
        <Field label="Buscar"><FInput icon="🔍" value={busqueda} onChange={setBusqueda} placeholder="Nombre…" /></Field>
      </div>
      <div role="group" aria-label="Qué se va a pagar" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", marginBottom: 12, padding: "8px 12px", border: `1px solid ${C.border}`, borderRadius: 10, background: C.white, maxWidth: 820 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: C.slate }}>Incluir en el pago:</span>
        {CONCEPTOS.map(({ k, label }) => (
          <label key={k} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, fontWeight: 700, cursor: "pointer", color: incluir[k] ? C.ink : C.slate }}>
            <input type="checkbox" checked={!!incluir[k]} onChange={(e) => setIncluir((p) => ({ ...p, [k]: e.target.checked }))} />
            {label}
          </label>
        ))}
        {!incluir.cesantias && <span style={{ fontSize: 11.5, color: C.slate }}>Las cesantías se consignan al fondo; no cuentan en «Por pagar».</span>}
      </div>
      {hayCorteParcial && (
        <div style={{ fontSize: 12, color: C.amber, background: C.amberBg, border: `1px solid ${C.amber}`, borderRadius: 8, padding: "7px 12px", marginBottom: 12, maxWidth: 820 }}>
          La fecha de corte ({fmtFechaISO(corte)}) es anterior al fin del periodo: los valores cuentan solo hasta esa fecha. Para el valor completo, pon el 31 de diciembre (o el fin del semestre).
        </div>
      )}
      {sinIngreso.length > 0 && (
        <div style={{ fontSize: 12, color: C.red, background: C.redBg, border: `1px solid ${C.red}`, borderRadius: 8, padding: "7px 12px", marginBottom: 12, maxWidth: 820 }}>
          {sinIngreso.length} trabajador(es) sin fecha de ingreso no se calculan: {sinIngreso.slice(0, 6).map((t) => t.nombre).join(", ")}{sinIngreso.length > 6 ? "…" : ""}.
        </div>
      )}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        {tile("Total por pagar", totales.total, C.red, C.redBg, `${filas.length} trabajador(es)`)}
        {tile("Ya pagado (marcado)", totales.pagado, C.green, C.greenBg)}
        {tile(`Prima ${semestre === "1" ? "1.er" : "2.º"} sem.`, totales.porPagar.prima, C.ink, C.white)}
        {tile("Intereses cesantías", totales.porPagar.intereses, C.ink, C.white, `Pagar a más tardar 31 ene ${Number(anio) + 1}`)}
        {tile("Cesantías", totales.porPagar.cesantias, C.ink, C.white, `Consignar al fondo antes del 14 feb ${Number(anio) + 1}`)}
        {tile("Vacaciones pendientes", totales.porPagar.vacaciones, C.ink, C.white, `A ${fmtFechaISO(corte)}`)}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <Btn variant="secondary" disabled={!filas.length} onClick={descargarExcel}>📊 Descargar Excel</Btn>
        {mensaje && <span style={{ fontSize: 12.5, color: C.red, fontWeight: 600 }}>{mensaje}</span>}
      </div>
      <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ background: C.ink }}>
              {["Trabajador", "Área", "Tipo", "Ingreso", ...conceptosVisibles.map(({ k, label }) => (k === "prima" ? `Prima ${semestre === "1" ? "1.er" : "2.º"} sem.` : label)), "Por pagar"].map((h, i) => (
                <th key={h} style={{ padding: "9px 12px", color: "#fff", textAlign: i >= 4 ? "right" : "left", fontWeight: 700, fontSize: 10, whiteSpace: "nowrap" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 && (
              <tr><td colSpan={5 + conceptosVisibles.length} style={{ textAlign: "center", padding: 30, color: C.slate }}>No hay trabajadores activos con estos filtros.</td></tr>
            )}
            {filas.map((f, i) => {
              const porPagar = conceptosVisibles.reduce((s, { k }) => s + (esPagada(f.claves[k]) ? 0 : f.valores[k]), 0);
              return (
                <tr key={f.t.id} style={{ background: i % 2 === 0 ? C.canvas : C.white, borderBottom: `1px solid ${C.border}` }}>
                  <td style={{ padding: "7px 12px", whiteSpace: "nowrap", fontWeight: 600 }}>{f.t.nombre}</td>
                  <td style={{ padding: "7px 12px", whiteSpace: "nowrap" }}>{f.t.area || "Sin asignar"}</td>
                  <td style={{ padding: "7px 12px", whiteSpace: "nowrap" }}>{f.t.tipoNomina}</td>
                  <td style={{ padding: "7px 12px", whiteSpace: "nowrap" }}>{fmtFechaISO(f.t.fechaIngreso)}</td>
                  {conceptosVisibles.map(({ k }) => <td key={k} style={{ padding: "7px 12px", textAlign: "right", whiteSpace: "nowrap" }}>{celda(f, k)}</td>)}
                  <td style={{ padding: "7px 12px", textAlign: "right", whiteSpace: "nowrap", fontWeight: 800, color: porPagar ? C.red : C.green }}>{porPagar ? fmtMoney(porPagar) : "✓ al día"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── ÁREAS → ZONA CALOR → CENTROS DE COSTO: SUBLIMACIÓN (rollo a rollo) y VERIFICACIÓN CON BUSINT ────────────────────────────────────────────
// (2026-11-30, a pedido de Fredy) Sublimación como centro de costo de Zona Calor, SIN marca diaria: lo producido son los metros que regresan sublimados a la
// planta 1018 (Busint) por el precio de referencia; el costo es papel + tinta (de la última factura guardada, por la regla de gasto) + la nómina de las personas
// que Nómina tiene asignadas a Sublimación. Cálculo puro en zona-calor-sublimacion.js (con pruebas); el estado compartido sale de useZonaCalor (zona-calor-contexto.js).
// El papel protector NO cuenta aquí (solo se usa en pieza a pieza).
import React, { useState } from "react";
import { C, fmt, fmt1, pill, btn, btnClaro, etiquetaDia, fmtFecha, caja } from "./zona-calor-ui";

export function AvisosZona({ ctx }) {
  return (
    <>
      {ctx.error && <div style={{ padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{ctx.error}</div>}
      {ctx.datos && (ctx.datos.avisos || []).length > 0 && (
        <div style={{ padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12.5, fontWeight: 600, marginBottom: 12 }}>⚠ {(ctx.datos.avisos || []).join(" · ")}</div>
      )}
    </>
  );
}

export function BotonBusint({ ctx }) {
  return <button style={btn(ctx.cargando)} disabled={ctx.cargando} onClick={() => ctx.cargar(true)}>{ctx.cargando ? "Consultando Busint…" : ctx.datos ? "↻ Actualizar de Busint" : "Traer datos de Busint"}</button>;
}

function SinDatos({ ctx }) {
  return (
    <div style={{ padding: "14px 16px", background: C.canvas, borderRadius: 10, fontSize: 13, color: C.slate, marginBottom: 12 }}>
      Pulsa «Traer datos de Busint» para cargar los metros sublimados, el papel gastado y las salidas de tela. Es solo lectura: no cambia nada en Busint. {ctx.cargando ? "Consultando…" : ""}
    </div>
  );
}

// Barra de costo por metro; la marca negra es lo que se cobra (el ancho de todas las barras comparte la misma escala).
function BarraCosto({ etiqueta, valor, color, escala, cobro }) {
  const ancho = Math.min(100, escala > 0 ? (valor / escala) * 100 : 0);
  return (
    <div style={{ margin: "10px 0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 3 }}><span>{etiqueta}</span><b>{fmt(valor)}</b></div>
      <div style={{ position: "relative", height: 14, borderRadius: 7, background: C.canvas, overflow: "hidden" }}>
        <div style={{ width: `${ancho}%`, height: "100%", borderRadius: 7, background: color }} />
        <span style={{ position: "absolute", top: 0, bottom: 0, width: 2, background: C.ink, left: `${Math.min(100, (cobro / escala) * 100)}%` }} />
      </div>
    </div>
  );
}

// Repuestos de Zona Calor (concepto REPCA de Busint) del mes: de dónde sale el valor y avisos si no se pudo leer o si el IVA es estimado.
export function RepuestosDetalle({ rep, iva }) {
  const nota = { fontSize: 11.5, marginTop: 8 };
  if (!rep.leido) return <div style={{ ...nota, color: C.amber, fontWeight: 600 }}>No se pudieron leer los repuestos de Busint (concepto REPCA){rep.error ? `: ${rep.error}` : ""}. Quedan en $0 hasta que se lean.</div>;
  if (!rep.encontrado) return <div style={{ ...nota, color: C.amber, fontWeight: 600 }}>Busint no tiene facturas con el concepto REPCA: los repuestos quedan en $0.</div>;
  if (!rep.facturas.length) return <div style={{ ...nota, color: C.slate }}>No hay facturas REPCA (repuestos de Zona Calor) en este mes.</div>;
  return (
    <div style={{ ...nota, color: C.slate }}>
      <b style={{ color: C.ink }}>Repuestos REPCA del mes</b>
      {rep.facturas.map((f) => (
        <div key={`${f.codigo}-${f.numeroFactura}`} style={{ display: "flex", justifyContent: "space-between", gap: 8, borderTop: `1px solid ${C.border}`, padding: "3px 0" }}>
          <span>{fmtFecha(f.fecha)} · {f.proveedor} · fact. {f.numeroFactura}</span>
          <span style={{ whiteSpace: "nowrap" }}>{fmt(f.valor)}{f.estimado ? " *" : ""}</span>
        </div>
      ))}
      {rep.hayEstimados && <div style={{ color: C.amber, fontWeight: 600, marginTop: 4 }}>* Busint no trae la base sin IVA de estas facturas: se le quitó el {String(iva).replace(".", ",")} % de IVA al total (valor estimado; el IVA se cambia en Reglas y precios).</div>}
    </div>
  );
}

// Producción de cada persona del proceso (2026-12-01, a pedido de Fredy): todo lo que hizo en el mes, no solo la sublimación. La sublimación se valora a la mano de obra
// estándar por metro (lo que vale su trabajo en Nómina) y se suma lo que la encargada le registró en otros procesos; contra su sueldo sale lo que quedó sin aprovechar.
function FilaProduccion({ concepto, cantidad, valor, nota, fuerte }) {
  return (
    <tr style={{ borderTop: `1px solid ${C.border}`, fontWeight: fuerte ? 800 : 400 }}>
      <td style={{ padding: "6px" }}>{concepto}{nota && <div style={{ fontSize: 11, color: C.slate, fontWeight: 400 }}>{nota}</div>}</td>
      <td style={{ padding: "6px", textAlign: "right" }}>{cantidad}</td>
      <td style={{ padding: "6px", textAlign: "right" }}>{valor}</td>
    </tr>
  );
}

// (2026-12-02) Pieza a pieza que ya salió de Busint pero aún no está registrada como CALANDRAR: se muestra APARTE del «Total producido» (que solo cuenta lo registrado en Nómina)
// para saber, al pagar, lo que se ganó por sublimación (rollo + pieza a pieza) y por otros procesos como la bajada de vinilo. Al registrarse pasa a CALANDRAR y deja de salir aquí.
// Con varias personas con Sublimación en su ficha no se sabe de quién es cada pieza, por eso solo se muestra cuando hay una sola (las asignadas por la encargada no cuentan).
function PiezaAPiezaPorRegistrar({ ctx, p }) {
  const pr = ctx.piezas?.porRegistrar;
  if (!pr || !ctx.piezas?.leidas) return null;
  if (p.extra || (ctx.produccionPersonas || []).filter((x) => !x.extra).length !== 1) return null;
  if (!pr.lotes.length && !pr.sinFicha.length) return null;
  const regCalandrar = (p.otros || []).filter((o) => /calandr/i.test(o.proceso)).reduce((s, o) => s + o.valor, 0);
  const R = ctx.reglas;
  return (
    <div style={{ marginTop: 10, padding: "9px 12px", background: C.canvas, border: `1px dashed ${C.border}`, borderRadius: 10, fontSize: 12.5 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontWeight: 700 }}>
        <span>Pieza a pieza por registrar <span style={{ fontWeight: 400, color: C.slate }}>(a {fmt(R.manoObraMetroPieza)} por metro de papel)</span></span>
        <span style={{ whiteSpace: "nowrap" }}>{fmt(pr.valor)}</span>
      </div>
      <div style={{ color: C.slate, fontSize: 11.5, marginTop: 2 }}>
        {fmt1(pr.piezas)} piezas · {fmt1(pr.metros)} m de papel en {pr.lotes.length} lote{pr.lotes.length === 1 ? "" : "s"}. No está sumado al «Total producido» porque aún no está en Nómina; al registrarse pasa a CALANDRAR.
      </div>
      {pr.lotes.map((l) => (
        <div key={l.numLote} style={{ display: "flex", justifyContent: "space-between", gap: 8, borderTop: `1px solid ${C.border}`, padding: "3px 0", marginTop: 3, fontSize: 12 }}>
          <span>Lote {l.numLote} · {l.ref || "sin referencia"} · {fmt1(l.faltan)} pzs × {fmt(l.valorPieza)}{l.estado === "parcial" ? " (falta parte)" : ""}</span>
          <span style={{ whiteSpace: "nowrap" }}>{fmt(l.valor)}</span>
        </div>
      ))}
      {pr.sinFicha.length > 0 && <div style={{ color: C.amber, fontWeight: 600, fontSize: 12, marginTop: 4 }}>{pr.sinFicha.length} lote{pr.sinFicha.length === 1 ? "" : "s"} sin papel en la ficha de Busint no se pueden valorar ({pr.sinFicha.map((x) => `${x.ref || x.numLote}`).join(", ")}): el diseñador debe agregar SUBLIMATION PAPER.</div>}
      <div style={{ marginTop: 6, fontWeight: 700, display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span>Producido + pieza a pieza por registrar</span><span>{fmt(p.producido + pr.valor)}</span>
      </div>
      {regCalandrar > 0 && <div style={{ color: C.slate, fontSize: 11.5 }}>Ya registrado como CALANDRAR este mes: {fmt(regCalandrar)} (incluido en el total producido).</div>}
    </div>
  );
}

function ProduccionDePersona({ p, ctx }) {
  const R = ctx.reglas;
  const nombre = (p.nombre || "").trim().split(/\s+/).slice(0, 2).join(" ") || "la persona";
  const sub = p.sublimacion;
  const notaSub = p.fuenteSublimacion === "registros" ? "metros registrados en Nómina" : "metros que regresaron en Busint (aún no se registran en Nómina)";
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 2 }}>Producción de {nombre}{p.extra && <span style={{ ...pill(C.canvas, C.slate), marginLeft: 8, fontWeight: 600 }}>asignada por la encargada · no está en Sublimación en su ficha</span>}</div>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 8 }}>
        {p.diasPasados} de {p.diasMes} días de trabajo · sueldo del día <b style={{ color: C.ink }}>{fmt(p.sueldoDia)}</b> · lleva <b style={{ color: C.ink }}>{fmt1(p.ritmoActual)} m por día</b> de sublimación
        {p.metrosPorDiaEstandar ? <> (la meta al estándar es <b style={{ color: C.ink }}>{fmt1(p.metrosPorDiaEstandar)} m por día</b>)</> : null}.
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 360 }}>
          <thead><tr style={{ color: C.slate, fontSize: 11.5 }}>{["Lo que hizo", "Cantidad", "Valor"].map((h, i) => <th key={h} style={{ textAlign: i === 0 ? "left" : "right", padding: "4px 6px" }}>{h}</th>)}</tr></thead>
          <tbody>
            <FilaProduccion concepto={`Sublimación (a ${fmt(R.manoObraMetro)} por metro)`} nota={notaSub} cantidad={`${fmt1(sub.metros)} m`} valor={fmt(sub.valor)} />
            {p.otros.map((o) => (
              <FilaProduccion key={o.proceso} concepto={o.proceso} nota={`${o.registros} registro${o.registros === 1 ? "" : "s"} en Nómina`} cantidad={fmt1(o.cantidad)} valor={fmt(o.valor)} />
            ))}
            {p.otros.length === 0 && <FilaProduccion concepto={<span style={{ color: C.slate }}>Otros procesos</span>} nota="nada registrado este mes en Nómina" cantidad="—" valor="$0" />}
          </tbody>
          <tfoot>
            <FilaProduccion fuerte concepto="Total producido" cantidad="" valor={fmt(p.producido)} />
            <FilaProduccion concepto="Sueldo del periodo" cantidad={`${p.diasPasados} días`} valor={fmt(p.sueldoPeriodo)} />
          </tfoot>
        </table>
      </div>
      <PiezaAPiezaPorRegistrar ctx={ctx} p={p} />
      <div style={{ marginTop: 10, padding: "9px 12px", background: p.cumple ? C.greenBg : C.amberBg, color: p.cumple ? C.green : C.amber, borderRadius: 10, fontSize: 12.5, fontWeight: 600 }}>
        {p.sueldoPeriodo <= 0
          ? "Esta persona no tiene sueldo en su ficha, no se puede comparar."
          : p.cumple
            ? <>Produjo <b>{fmt(p.porEncima)}</b> por encima de su sueldo.</>
            : <>Quedó sin aprovechar <b>{fmt(p.sinAprovechar)}</b> de lo pagado: produjo {fmt(p.producido)} contra un sueldo de {fmt(p.sueldoPeriodo)}.</>}
      </div>
      {p.faltanMetros !== null && p.sueldoMes > 0 && (
        <div style={{ fontSize: 12, color: C.slate, marginTop: 6 }}>
          {p.faltanMetros > 0
            ? <>Para cubrir su sueldo del mes con lo que ya produjo en otros procesos le faltan <b style={{ color: C.ink }}>{fmt1(p.faltanMetros)} m</b> de sublimación{p.porDiaRestante !== null ? <> (unos <b style={{ color: C.ink }}>{fmt1(p.porDiaRestante)} m por día</b> de los que quedan)</> : null}.</>
            : <>Con lo producido ya cubre su sueldo del mes.</>}
        </div>
      )}
    </div>
  );
}

export function TarjetaProduccion({ ctx }) {
  const lista = ctx.produccionPersonas || [];
  if (!lista.length) return <div style={caja}><div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Producción de la persona de Sublimación</div><div style={{ fontSize: 12.5, color: C.slate }}>Asigna a una persona con sueldo a Sublimación en Nómina para ver lo que produjo contra su sueldo.</div></div>;
  return (
    <div style={caja}>
      {lista.map((p) => <ProduccionDePersona key={p.id} p={p} ctx={ctx} />)}
      <div style={{ fontSize: 11.5, color: C.slate }}>Cuenta todo lo que la encargada le registró en Registrar Producción este mes. La capacidad no usada es de la persona y no se le carga al lote.</div>
    </div>
  );
}

// (2026-12-01) Entradas de tela de la planta 1018 del mes frente a lo que la encargada ya registró en Nómina (Registrar Producción → «SUBLIMACION ROLLO»).
// Lo registrado en una entrada nunca puede pasar de sus metros; si Busint la baja por debajo de lo registrado, aquí sale «Registrada de más».
const ESTADO_ENTRADA = { sin_registrar: ["Sin registrar", C.redBg, C.red], parcial: ["Parcial", C.amberBg, C.amber], completa: ["Completa", C.greenBg, C.green], excedida: ["Registrada de más", C.redBg, C.red] };
function EntradasPorRegistrar({ ctx }) {
  const er = ctx.entradasRollo;
  if (!er) return null;
  if (!er.leidas) {
    return <div style={{ ...caja, marginBottom: 16 }}><div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Entradas por registrar en Nómina</div><div style={{ fontSize: 12.5, color: C.slate }}>Pulsa «Actualizar de Busint» para ver las entradas del mes y cuántos metros faltan por registrar.</div></div>;
  }
  const t = er.totales;
  return (
    <div style={{ ...caja, marginBottom: 16 }}>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 2 }}>Entradas por registrar en Nómina</div>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 8 }}>
        {er.lista.length === 0
          ? "Busint no trae entradas de sublimación este mes."
          : <>De <b style={{ color: C.ink }}>{fmt1(t.metros)} m</b> que regresaron en {er.lista.length} entrada{er.lista.length === 1 ? "" : "s"}, la encargada registró <b style={{ color: C.ink }}>{fmt1(t.registrado)} m</b>
            {t.pendiente > 0.005 ? <> y faltan <b style={{ color: C.amber }}>{fmt1(t.pendiente)} m</b> en {er.pendientes.length} entrada{er.pendientes.length === 1 ? "" : "s"}.</> : <>: todo está registrado.</>}</>}
      </div>
      {er.excedidas.length > 0 && <div style={{ marginBottom: 8, padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>Hay metros registrados de más: {er.excedidas.map((x) => `entrada ${x.entrada} (${fmt1(x.registrado)} m registrados, Busint dice ${fmt1(x.metros)} m)`).join(" · ")}. Corrige el registro en Nómina.</div>}
      {er.huerfanos.length > 0 && <div style={{ marginBottom: 8, padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>Registros de Nómina con una entrada que Busint no trae: {er.huerfanos.map((x) => `entrada ${x.entrada} (${fmt1(x.registrado)} m)`).join(" · ")}.</div>}
      {er.lista.length > 0 && (
        <div style={{ overflow: "auto", maxHeight: 280, border: `1px solid ${C.border}`, borderRadius: 10 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 520 }}>
            <thead><tr style={{ color: C.slate, fontSize: 11.5, background: C.canvas }}>{["Entrada", "Fecha", "Salida", "Metros", "Registrado", "Falta", "Estado"].map((h, i) => <th key={h} style={{ textAlign: i < 3 || i === 6 ? "left" : "right", padding: "6px 8px" }}>{h}</th>)}</tr></thead>
            <tbody>
              {er.lista.map((x) => {
                const [txt, bg, col] = ESTADO_ENTRADA[x.estado];
                return (
                  <tr key={x.entrada} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "6px 8px", fontWeight: 700 }}>{x.entrada}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtFecha(x.fecha)}</td>
                    <td style={{ padding: "6px 8px", color: C.slate }}>{x.salida || "—"}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>{fmt1(x.metros)}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>{fmt1(x.registrado)}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right", fontWeight: 700 }}>{x.saldo > 0.005 ? fmt1(x.saldo) : "—"}</td>
                    <td style={{ padding: "6px 8px" }}><span style={pill(bg, col)}>{txt}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8 }}>Se registra en Nómina → Registrar Producción, proceso «SUBLIMACION ROLLO»: eliges la entrada y la persona; no deja pasar de los metros de la entrada.</div>
    </div>
  );
}

// Costo estándar por metro (tu Excel de costos con los precios de las facturas, sin IVA) contra lo que se cobra.
function TarjetaEstandar({ ctx }) {
  const e = ctx.estandar;
  const R = ctx.reglas;
  const filas = [
    ["Papel", e.papel, ctx.precios.papel ? "factura" : "falta factura"],
    ["Tinta", e.tinta, `${String(R.litrosTintaPorMetro).replace(".", ",")} L/m`],
    ["Luz de impresión", R.luzImpresion], ["Papel marrón", R.papelMarron], ["Diseño", R.diseno], ["Luz de sublimación", R.luzSublimacion],
    ["Operador (mano de obra)", R.manoObraMetro],
  ];
  return (
    <div style={caja}>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Costo estándar por metro</div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
        <tbody>
          {filas.map(([n, v, nota]) => (
            <tr key={n} style={{ borderTop: `1px solid ${C.border}` }}><td style={{ padding: "5px 6px" }}>{n}{nota && <small style={{ color: C.slate }}> · {nota}</small>}</td><td style={{ padding: "5px 6px", textAlign: "right" }}>{fmt(v)}</td></tr>
          ))}
        </tbody>
        <tfoot>
          <tr style={{ borderTop: `2px solid ${C.border}`, fontWeight: 800 }}><td style={{ padding: "6px" }}>Costo estándar</td><td style={{ padding: "6px", textAlign: "right" }}>{fmt(e.total)}</td></tr>
          <tr><td style={{ padding: "4px 6px" }}>Se cobra</td><td style={{ padding: "4px 6px", textAlign: "right" }}>{fmt(R.precioCobro)}</td></tr>
          <tr style={{ fontWeight: 800 }}><td style={{ padding: "4px 6px" }}>Margen por metro</td><td style={{ padding: "4px 6px", textAlign: "right", color: e.margen >= 0 ? C.green : C.red }}>{fmt(e.margen)}</td></tr>
        </tfoot>
      </table>
      <div style={{ fontSize: 11.5, color: C.slate, marginTop: 6 }}>
        {e.faltaFactura ? "Falta la factura de papel o de tinta: ese costo queda en $0. " : "Papel y tinta con el precio de la factura, sin IVA y neto de descuento. "}
        La hoja de la encargada da {fmt(R.estandarEncargadaMetro)}. Los valores se cambian en <b>Reglas y precios</b>.
      </div>
    </div>
  );
}

export function PanelSublimacion({ ctx }) {
  const t = ctx.calculo.totales;
  const k = ctx.costo;
  const R = ctx.reglas; // reglas y precios que rigen el mes (editables en Reglas y precios)
  const filasMostradas = [...ctx.calculo.filas].reverse();
  const escala = Math.max(k.costoPorMetro, R.precioCobro, R.estandarEncargadaMetro) * 1.05;
  const tarjetas = [
    { k: "Metros sublimados", v: `${fmt1(t.metros)} m`, s: `promedio ${fmt1(t.metrosPorDia)} m por día de trabajo`, bg: C.violetBg, col: C.violet },
    { k: `Producido (a ${fmt(R.precioCobro)}/m)`, v: fmt(t.producido), s: "valor que se cobra", bg: C.greenBg, col: C.green },
    { k: "Papel y tinta", v: k.faltaFactura ? "Falta factura" : fmt(k.papel + k.tinta), s: k.faltaFactura ? "sube la factura del proveedor" : `papel ${fmt(k.papel)} · tinta ${fmt(k.tinta)}`, bg: k.faltaFactura ? C.amberBg : C.white, col: k.faltaFactura ? C.amber : C.slate },
    { k: "Mano de obra", v: fmt(t.sueldo), s: ctx.hayPersonas ? `${ctx.personas.length} persona${ctx.personas.length === 1 ? "" : "s"} · ${t.diasDeTrabajo} días de trabajo` : "sin personas asignadas", bg: C.white, col: C.slate },
    { k: "Saldo del mes", v: fmt(t.saldo), s: ctx.calculo.cubre ? "cubre sus costos" : "no cubre sus costos", bg: ctx.calculo.cubre ? C.greenBg : C.redBg, col: ctx.calculo.cubre ? C.green : C.red },
  ];

  return (
    <div>
      {!ctx.hayPersonas && (
        <div style={{ padding: "10px 14px", background: C.amberBg, color: C.amber, borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
          Ninguna persona está asignada a Sublimación. En Nómina → Trabajadores, edita a la persona de Zona Calor y elige «Proceso de Zona Calor: Sublimación».
        </div>
      )}
      <AvisosZona ctx={ctx} />
      {!ctx.datos && <SinDatos ctx={ctx} />}
      {ctx.sinDatosBusint && (
        <div style={{ padding: "10px 14px", background: C.amberBg, color: C.amber, borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
          Busint no devolvió metros sublimados de la planta 1018. Mira «Ver lo que encontré en Busint» en Verificación con Busint y pega ese texto a Claude para ajustar la lectura.
        </div>
      )}

      {ctx.datos && !ctx.sinDatosBusint && (
        <>
          <div style={{ background: ctx.calculo.cubre ? C.greenBg : C.redBg, borderRadius: 12, padding: "12px 14px", marginBottom: 14, fontSize: 13.5, color: C.ink }}>
            {k.faltaFactura
              ? <>Sublimación lleva <b>{fmt1(t.metros)} m</b> sublimados: producido <b>{fmt(t.producido)}</b> contra nómina <b>{fmt(t.sueldo)}</b>. Falta la factura del papel y la tinta para saber el costo real: súbela en <b>Facturas e insumos</b>.</>
              : <>Cada metro sublimado costó <b>{fmt(k.costoEstandarPorMetro)}</b> (papel y tinta {fmt(k.insumosPorMetro)} + otros {fmt(k.otrosPorMetro)}{k.repuestos > 0 ? <> + repuestos {fmt(k.repuestosPorMetro)}</> : null} + mano de obra al estándar {fmt(R.manoObraMetro)}) y se cobra a <b>{fmt(R.precioCobro)}</b>.{" "}
                {k.capacidadNoUsada > 0 ? <>De la nómina pagada ({fmt(k.manoDeObra)}) quedó sin aprovechar <b>{fmt(k.capacidadNoUsada)}</b>: eso es de la persona, no del lote. </> : null}El mes queda en <b>{fmt(t.saldo)}</b>.</>}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginBottom: 16 }}>
            {tarjetas.map((x) => (
              <div key={x.k} style={{ background: x.bg, border: `1px solid ${x.bg === C.white ? C.border : "transparent"}`, borderRadius: 12, padding: "11px 13px" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: x.col, textTransform: "uppercase", letterSpacing: 0.3 }}>{x.k}</div>
                <div style={{ fontSize: 21, fontWeight: 800, color: C.ink }}>{x.v}</div>
                <div style={{ fontSize: 11.5, color: C.slate }}>{x.s}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16, marginBottom: 16 }}>
            <div style={caja}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>De dónde sale cada cifra</div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 380 }}>
                  <thead><tr style={{ color: C.slate, fontSize: 11.5 }}>{["Concepto", "Cantidad", "Precio", "Valor"].map((h, i) => <th key={h} style={{ textAlign: i === 0 ? "left" : "right", padding: "4px 6px" }}>{h}</th>)}</tr></thead>
                  <tbody>
                    <tr style={{ borderTop: `1px solid ${C.border}` }}><td style={{ padding: "6px" }}>Papel{ctx.hayPapelBusint ? "" : " (metros sublimados)"}</td><td style={{ padding: "6px", textAlign: "right" }}>{fmt1(k.papelMetros)} m</td><td style={{ padding: "6px", textAlign: "right" }}>{ctx.precios.papel ? `${fmt(ctx.precios.papel.precio)}/m` : "—"}</td><td style={{ padding: "6px", textAlign: "right" }}>{fmt(k.papel)}</td></tr>
                    <tr style={{ borderTop: `1px solid ${C.border}` }}><td style={{ padding: "6px" }}>Tinta ({String(R.litrosTintaPorMetro).replace(".", ",")} L por metro)</td><td style={{ padding: "6px", textAlign: "right" }}>{fmt1(k.litros)} L</td><td style={{ padding: "6px", textAlign: "right" }}>{ctx.precios.tinta ? `${fmt(ctx.precios.tinta.precio)}/L` : "—"}</td><td style={{ padding: "6px", textAlign: "right" }}>{fmt(k.tinta)}</td></tr>
                    <tr style={{ borderTop: `1px solid ${C.border}` }}><td style={{ padding: "6px" }}>Otros (luz, papel marrón, diseño)</td><td style={{ padding: "6px", textAlign: "right" }}>{fmt1(t.metros)} m</td><td style={{ padding: "6px", textAlign: "right" }}>{fmt(k.otrosPorMetro)}/m</td><td style={{ padding: "6px", textAlign: "right" }}>{fmt(k.otros)}</td></tr>
                    <tr style={{ borderTop: `1px solid ${C.border}` }}><td style={{ padding: "6px" }}>Repuestos de Zona Calor (REPCA)</td><td style={{ padding: "6px", textAlign: "right" }}>{ctx.repuestos.facturas.length ? `${ctx.repuestos.facturas.length} factura${ctx.repuestos.facturas.length === 1 ? "" : "s"}` : "—"}</td><td style={{ padding: "6px", textAlign: "right" }}>—</td><td style={{ padding: "6px", textAlign: "right" }}>{fmt(k.repuestos)}</td></tr>
                    <tr style={{ borderTop: `1px solid ${C.border}` }}><td style={{ padding: "6px" }}>Mano de obra (nómina asignada)</td><td style={{ padding: "6px", textAlign: "right" }}>{t.diasDeTrabajo} días</td><td style={{ padding: "6px", textAlign: "right" }}>{ctx.sueldoDia ? `${fmt(ctx.sueldoDia)}/día` : "—"}</td><td style={{ padding: "6px", textAlign: "right" }}>{fmt(t.sueldo)}</td></tr>
                    <tr style={{ borderTop: `1px solid ${C.border}` }}><td style={{ padding: "6px" }}>Papel protector</td><td style={{ padding: "6px", textAlign: "right" }}>—</td><td style={{ padding: "6px", textAlign: "right" }}>—</td><td style={{ padding: "6px", textAlign: "right" }}>$0</td></tr>
                  </tbody>
                  <tfoot><tr style={{ borderTop: `2px solid ${C.border}`, fontWeight: 800 }}><td style={{ padding: "6px" }}>Costo real del mes</td><td /><td /><td style={{ padding: "6px", textAlign: "right" }}>{fmt(k.total)}</td></tr></tfoot>
                </table>
              </div>
              <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8 }}>
                {ctx.precios.papel || ctx.precios.tinta
                  ? <>Precios de la factura guardada más reciente a esa fecha: <b>{[ctx.precios.papel && `${ctx.precios.papel.factura} (${fmtFecha(ctx.precios.papel.fecha)})`, ctx.precios.tinta && ctx.precios.tinta.factura !== ctx.precios.papel?.factura && `${ctx.precios.tinta.factura} (${fmtFecha(ctx.precios.tinta.fecha)})`].filter(Boolean).join(" y ")}</b>. Sin IVA y neto de descuento.</>
                  : <>No hay factura guardada con fecha hasta este mes{ctx.facturas === null ? " (no se pudieron leer las facturas)" : ""}: los costos de papel y tinta quedan en $0.</>}
                {!ctx.hayPapelBusint && " Busint no trajo líneas de papel en las salidas; se usaron los metros sublimados como papel gastado."}
              </div>
              <RepuestosDetalle rep={ctx.repuestos} iva={R.ivaRepuestosPct} />
            </div>

            <div style={caja}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Costo por metro: real vs lo que se cobra</div>
              <BarraCosto etiqueta="Solo papel y tinta" valor={k.insumosPorMetro} color={C.violet} escala={escala} cobro={R.precioCobro} />
              <BarraCosto etiqueta="Estándar de la encargada" valor={R.estandarEncargadaMetro} color={C.amber} escala={escala} cobro={R.precioCobro} />
              <BarraCosto etiqueta="Real con mano de obra" valor={k.costoPorMetro} color={C.red} escala={escala} cobro={R.precioCobro} />
              <div style={{ fontSize: 11.5, color: C.slate }}>│ línea negra = {fmt(R.precioCobro)} que se cobra por metro</div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16, marginBottom: 16 }}>
            <TarjetaProduccion ctx={ctx} />
            <TarjetaEstandar ctx={ctx} />
          </div>
          <EntradasPorRegistrar ctx={ctx} />

          <div style={{ fontWeight: 700, fontSize: 13, color: C.ink, marginBottom: 6 }}>Día a día</div>
          <div style={{ overflow: "auto", maxHeight: 360, border: `1px solid ${C.border}`, borderRadius: 10, background: C.white }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 760 }}>
              <thead>
                <tr style={{ background: C.ink, color: "#E8E2DA" }}>
                  {["Día", "Metros sublimados", "Producido", "Insumos y otros", "Sueldo del día", "Saldo del día", "Saldo acumulado"].map((h, i) => (
                    <th key={h} style={{ padding: "8px 10px", textAlign: i === 0 ? "left" : "right", whiteSpace: "nowrap", fontSize: 11.5, position: "sticky", top: 0, background: C.ink }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filasMostradas.map((f) => (
                  <tr key={f.iso} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "7px 10px" }}>{etiquetaDia(f.iso)}{!f.diaDeTrabajo && <span style={{ ...pill(C.canvas, C.slate), marginLeft: 6 }}>sin sueldo</span>}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{f.metros ? `${fmt1(f.metros)} m` : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{f.metros ? fmt(f.producido) : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{f.insumos ? fmt(f.insumos) : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{f.sueldo ? fmt(f.sueldo) : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: f.saldoDia >= 0 ? C.green : C.red }}>{fmt(f.saldoDia)}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: f.saldoAcum >= 0 ? C.green : C.red }}>{fmt(f.saldoAcum)}</td>
                  </tr>
                ))}
                {!filasMostradas.length && <tr><td colSpan={7} style={{ padding: 14, color: C.slate }}>No hay días con trabajo ni metros en este mes.</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 11.5, color: C.slate, marginTop: 6 }}>Insumos y otros costos (papel, tinta, luz, papel marrón y diseño) del mes se reparten por los metros sublimados de cada día. Sueldo del día = (sueldo + auxilio de transporte) ÷ días de trabajo del mes; no cuenta domingos ni festivos.</div>
        </>
      )}
    </div>
  );
}

export function PanelVerificacion({ ctx }) {
  const [verTablas, setVerTablas] = useState(false);
  const v = ctx.verificacion;
  const datos = ctx.datos;
  return (
    <div>
      <AvisosZona ctx={ctx} />
      {!datos && <SinDatos ctx={ctx} />}
      {datos && (
        <>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 6 }}>Cada entrada de la planta indica en Busint la salida a la que responde (campo NumOC); lo regresado es la tela que volvió por esa entrada, sublimada o no. El papel no cuenta como metros.</div>
          <div style={{ overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: 10, background: C.white }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 680 }}>
              <thead><tr style={{ background: C.canvas, color: C.slate }}>
                {["Salida", "Fecha", "Metros que salieron", "Metros que regresaron", "Pendiente", "Días en planta", "Estado"].map((h, i) => <th key={h} style={{ padding: "8px 10px", textAlign: i === 0 || i === 1 ? "left" : "right", fontSize: 11.5 }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {v.filas.map((s) => (
                  <tr key={s.salida} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "7px 10px" }}><b>{s.salida}</b>{s.detalle ? <div style={{ color: C.slate, fontSize: 11.5 }}>{s.detalle}</div> : null}</td>
                    <td style={{ padding: "7px 10px" }}>{fmtFecha(s.fecha)}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{fmt1(s.salieron)} m</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{fmt1(s.regresaron)} m</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{s.pendiente ? `${fmt1(s.pendiente)} m` : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{s.pendiente ? `${s.dias} d` : "—"}</td>
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>
                      {s.estado === "completa" && <span style={pill(C.greenBg, C.green)}>Completa</span>}
                      {s.estado === "en_proceso" && <span style={pill(C.amberBg, C.amber)}>En proceso</span>}
                      {s.estado === "sin_regresar" && <span style={pill(C.redBg, C.red)}>Sin regresar</span>}
                    </td>
                  </tr>
                ))}
                {!v.filas.length && <tr><td colSpan={7} style={{ padding: 14, color: C.slate }}>Busint no devolvió salidas de tela de la planta 1018 en 2026.</td></tr>}
              </tbody>
            </table>
          </div>
          {v.sinRegresar.length > 0 && (
            <div style={{ marginTop: 10, padding: "9px 12px", background: C.redBg, color: C.red, borderRadius: 10, fontSize: 13, fontWeight: 600 }}>
              ⚠ {v.sinRegresar.map((s) => `Salida ${s.salida}: ${fmt1(s.pendiente)} m sin regresar desde el ${fmtFecha(s.fecha)} (${s.dias} días)`).join(" · ")}. ¿Siguen en Sublimación o ya se devolvieron sin registrar la entrada?
            </div>
          )}
          <div style={{ marginTop: 16 }}>
            <button style={{ ...btnClaro(false), fontSize: 12 }} onClick={() => setVerTablas((x) => !x)}>{verTablas ? "Ocultar" : "Ver"} lo que encontré en Busint</button>
            {verTablas && (
              <pre style={{ background: C.white, borderRadius: 10, padding: 12, fontSize: 11.5, overflow: "auto", maxHeight: 360, border: `1px solid ${C.border}`, marginTop: 8 }}>
                {JSON.stringify({ mapeo: datos.mapeo, avisos: datos.avisos, tablas: datos.tablas }, null, 2)}
              </pre>
            )}
          </div>
        </>
      )}
    </div>
  );
}

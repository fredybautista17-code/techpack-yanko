// ─── ÁREAS → ZONA CALOR: MENÚ LATERAL (Centros de costo + Administración y cálculos) ────────────────────────────────────────────────────────
// (2026-11-30, a pedido de Fredy) La ventana de Zona Calor se divide en dos grupos para no saturarla: arriba los CENTROS DE COSTO (lo que cuesta y lo que produce
// cada proceso: Sublimación rollo a rollo hoy; pieza a pieza, DTF y Bajada de vinilo después) y abajo ADMINISTRACIÓN Y CÁLCULOS (verificación con Busint, facturas
// e insumos con el cuadre por mes, reglas y precios, personas). El mes elegido y lo leído de Busint se comparten entre todas las pantallas (useZonaCalor).
import React, { useState, useEffect, useMemo } from "react";
import { httpsCallable } from "firebase/functions";
import FacturasInsumos from "./facturas-insumos";
import { useZonaCalor } from "./zona-calor-contexto";
import { PanelSublimacion, PanelVerificacion, AvisosZona, BotonBusint } from "./zona-calor-sublimacion-pantalla";
import { PanelPiezas, BotonPiezas } from "./zona-calor-piezas-pantalla";
import { CAMPOS_REGLAS, GRUPOS_PANTALLA, validarFormulario, historialConCambios, cambiosEntre, formatoRegla, costoEstandarMetro, cuentaPieza, margenPorReferencia } from "./zona-calor-reglas";
import { C, fmt, fmt1, pill, btn, btnClaro, etiquetaMes, MESES, caja, fmtFecha } from "./zona-calor-ui";

const GRUPOS = [
  { titulo: "Centros de costo", items: [
    { id: "resumen", icono: "📊", nombre: "Toda la Zona Calor", sub: "Los centros de costo juntos. Cada uno con su nómina asignada en Nómina." },
    { id: "sub", icono: "🔥", nombre: "Sublimación", tag: "rollo a rollo", sub: "Lo que produjimos, lo que costó y cómo quedó el mes." },
    { id: "pieza", icono: "🧩", nombre: "Sublimación", tag: "pieza a pieza", sub: "Las piezas que regresaron por lote, lo que cobra Busint y lo que la encargada registró en Nómina como CALANDRAR." },
    { id: "dtf", icono: "🏷️", nombre: "DTF", tag: "pronto", pronto: true },
    { id: "vinilo", icono: "📥", nombre: "Bajada de vinilo", tag: "pronto", pronto: true },
  ] },
  { titulo: "Administración y cálculos", items: [
    { id: "ver", icono: "🔎", nombre: "Verificación con Busint", sub: "Salidas de tela a la planta 1018 contra lo que regresó." },
    { id: "fact", icono: "🧾", nombre: "Facturas e insumos", sub: "De aquí salen los precios del papel y la tinta, y el cuadre de lo comprado contra lo gastado. Todo sin IVA y neto de descuento." },
    { id: "reglas", icono: "📐", nombre: "Reglas y precios", sub: "Los números con los que se calcula." },
    { id: "pers", icono: "👥", nombre: "Personas y proceso", sub: "Quién trabaja en cada proceso. Se cambia en Nómina → Trabajadores → «Proceso de Zona Calor»." },
  ] },
];
const TODOS = GRUPOS.flatMap((g) => g.items);

function PanelResumen({ ctx }) {
  const t = ctx.calculo.totales;
  const k = ctx.costo;
  return (
    <div>
      <AvisosZona ctx={ctx} />
      <div style={{ ...caja, padding: 0, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 560 }}>
          <thead><tr style={{ background: C.canvas, color: C.slate }}>{["Centro de costo", "Producido", "Costo", "Saldo", "Estado"].map((h, i) => <th key={h} style={{ padding: "8px 10px", textAlign: i === 0 ? "left" : "right", fontSize: 11.5 }}>{h}</th>)}</tr></thead>
          <tbody>
            <tr style={{ borderTop: `1px solid ${C.border}` }}>
              <td style={{ padding: "9px 10px" }}>🔥 Sublimación · rollo a rollo</td>
              {ctx.datos ? (
                <>
                  <td style={{ padding: "9px 10px", textAlign: "right" }}>{fmt(t.producido)}</td>
                  <td style={{ padding: "9px 10px", textAlign: "right" }}>{fmt(t.sueldo + t.insumos)}</td>
                  <td style={{ padding: "9px 10px", textAlign: "right", fontWeight: 700, color: t.saldo >= 0 ? C.green : C.red }}>{fmt(t.saldo)}</td>
                  <td style={{ padding: "9px 10px", textAlign: "right" }}>{k.faltaFactura ? <span style={pill(C.amberBg, C.amber)}>Falta factura</span> : ctx.calculo.cubre ? <span style={pill(C.greenBg, C.green)}>Cubre</span> : <span style={pill(C.redBg, C.red)}>No cubre</span>}</td>
                </>
              ) : <td colSpan={4} style={{ padding: "9px 10px", textAlign: "center", color: C.slate }}>Trae los datos de Busint para ver este mes</td>}
            </tr>
            <tr style={{ borderTop: `1px solid ${C.border}` }}>
              <td style={{ padding: "9px 10px" }}>🧩 Sublimación · pieza a pieza</td>
              {ctx.piezas.leidas ? (
                <>
                  <td colSpan={3} style={{ padding: "9px 10px", textAlign: "center", color: C.slate }}>{fmt1(ctx.piezas.totales.piezas)} piezas · cobro {fmt(ctx.piezas.totales.valorBusint)} · Nómina {fmt(ctx.piezas.totales.valorNomina)}</td>
                  <td style={{ padding: "9px 10px", textAlign: "right" }}>{ctx.piezas.totales.faltan > 0 ? <span style={pill(C.amberBg, C.amber)}>Faltan {fmt1(ctx.piezas.totales.faltan)} pzs</span> : <span style={pill(C.greenBg, C.green)}>Al día</span>}</td>
                </>
              ) : <td colSpan={4} style={{ padding: "9px 10px", textAlign: "center", color: C.slate }}>Abre «Sublimación · pieza a pieza» para traer las piezas de Busint</td>}
            </tr>
            {[["🏷️ DTF"], ["📥 Bajada de vinilo"]].map(([n]) => (
              <tr key={n} style={{ borderTop: `1px solid ${C.border}` }}><td style={{ padding: "9px 10px" }}>{n}</td><td colSpan={3} style={{ padding: "9px 10px", textAlign: "center", color: C.slate }}>por armar</td><td style={{ padding: "9px 10px", textAlign: "right" }}><span style={pill(C.amberBg, C.amber)}>Pronto</span></td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {!ctx.datos && <div style={{ marginTop: 12 }}><BotonBusint ctx={ctx} /></div>}
    </div>
  );
}

// Inventario inicial: el conteo físico de papel y tinta con el que arranca el cuadre (se toma al empezar el día de la fecha).
function InicioInventario({ ctx }) {
  const [fecha, setFecha] = useState("2026-12-01");
  const [papel, setPapel] = useState("");
  const [tinta, setTinta] = useState("");
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState({ tipo: "", texto: "" });
  // Acepta 1200, 1200,5, 1.200 (punto de miles) y 1.200,5; un punto solo con 1-2 decimales (8.5) se toma como decimal.
  const num = (v) => {
    const t = String(v).trim();
    return Number(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(",", "."));
  };
  const papelN = num(papel);
  const tintaN = num(tinta);
  const valido = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && papel !== "" && tinta !== "" && Number.isFinite(papelN) && papelN >= 0 && Number.isFinite(tintaN) && tintaN >= 0;
  async function guardar() {
    setGuardando(true); setMsg({ tipo: "", texto: "" });
    try {
      const r = await httpsCallable(ctx.fx, "guardarInicioInsumosZonaCalor")({ fecha, papelMetros: papelN, tintaLitros: tintaN, nota });
      const nuevo = { id: fecha, fecha, papelMetros: papelN, tintaLitros: tintaN, nota, guardadoPor: "", guardadoEn: new Date().toISOString() };
      const lista = [nuevo, ...(ctx.inicios || []).filter((x) => x.fecha !== fecha)].sort((a, b) => b.fecha.localeCompare(a.fecha));
      ctx.actualizarFacturas(ctx.facturas || [], lista);
      setMsg({ tipo: "ok", texto: r.data?.reemplazo ? "Inventario inicial actualizado." : "Inventario inicial guardado." });
      setPapel(""); setTinta(""); setNota("");
    } catch (e) {
      setMsg({ tipo: "error", texto: e?.message || "No se pudo guardar el inventario inicial." });
    } finally {
      setGuardando(false);
    }
  }
  const campo = { padding: "7px 9px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 13, fontFamily: "inherit" };
  return (
    <div style={{ ...caja, marginBottom: 14 }}>
      <div style={{ fontWeight: 700, fontSize: 14, color: C.ink, marginBottom: 2 }}>Inventario inicial de papel y tinta</div>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 10 }}>Cuenta lo que hay en bodega y regístralo. El conteo se toma <b>al empezar el día</b> de la fecha: lo comprado y lo gastado de ese día en adelante se suma y se resta a esta cifra. Lo anterior a la fecha ya no cuenta en el cuadre.</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ fontSize: 12, color: C.slate }}>Fecha del conteo<br /><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} style={campo} /></label>
        <label style={{ fontSize: 12, color: C.slate }}>Papel (metros)<br /><input inputMode="decimal" value={papel} onChange={(e) => setPapel(e.target.value)} placeholder="Ej: 1200" style={{ ...campo, width: 110, textAlign: "right" }} /></label>
        <label style={{ fontSize: 12, color: C.slate }}>Tinta (litros)<br /><input inputMode="decimal" value={tinta} onChange={(e) => setTinta(e.target.value)} placeholder="Ej: 8" style={{ ...campo, width: 90, textAlign: "right" }} /></label>
        <label style={{ fontSize: 12, color: C.slate, flex: "1 1 180px" }}>Nota (opcional)<br /><input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Quién contó, rollos abiertos…" style={{ ...campo, width: "100%", boxSizing: "border-box" }} /></label>
        <button type="button" style={btn(!valido || guardando)} disabled={!valido || guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar inventario inicial"}</button>
      </div>
      {msg.texto && <div style={{ marginTop: 10, padding: "8px 12px", borderRadius: 8, fontSize: 12.5, fontWeight: 600, background: msg.tipo === "ok" ? C.greenBg : C.redBg, color: msg.tipo === "ok" ? C.green : C.red }}>{msg.texto}</div>}
      {(ctx.inicios || []).length > 0 && (
        <div style={{ marginTop: 12, fontSize: 12.5, color: C.slate }}>
          <b style={{ color: C.ink }}>Conteos guardados:</b>{" "}
          {(ctx.inicios || []).map((i) => `${fmtFecha(i.fecha)}: ${fmt1(i.papelMetros)} m de papel y ${fmt1(i.tintaLitros)} L de tinta${i.nota ? ` (${i.nota})` : ""}`).join(" · ")}
        </div>
      )}
    </div>
  );
}

function CuadreInsumos({ ctx }) {
  const q = ctx.cuadre;
  // El papel de pieza a pieza sale de las piezas de Busint × los metros de la ficha: hay que traerlas para que el cuadre las cuente.
  const { piezasBusint, cargandoPiezas, piezasError, cargarPiezas } = ctx;
  useEffect(() => {
    if (!piezasBusint && !cargandoPiezas && !piezasError) cargarPiezas();
  }, [piezasBusint, cargandoPiezas, piezasError, cargarPiezas]);
  const fila = q.filas.find((f) => f.mes === ctx.mm);
  const th = (h, i) => <th key={h} style={{ padding: "8px 10px", textAlign: i === 0 ? "left" : "right", fontSize: 11.5, whiteSpace: "nowrap" }}>{h}</th>;
  return (
    <div style={{ ...caja, marginBottom: 18 }}>
      <div style={{ fontWeight: 700, fontSize: 14, color: C.ink, marginBottom: 2 }}>Cuadre de insumos · {etiquetaMes(ctx.mm)}</div>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 10 }}>Arranca en el inventario inicial contado; suma lo comprado (facturas guardadas) y resta lo gastado según la regla ({String(ctx.reglas.litrosTintaPorMetro).replace(".", ",")} L de tinta por metro de papel).{q.inicio ? <> Inventario inicial: <b>{fmtFecha(q.inicio.fecha)}</b>.</> : null}</div>
      {!ctx.datos && (
        <div style={{ padding: "10px 12px", background: C.canvas, borderRadius: 10, fontSize: 13, color: C.slate, marginBottom: 10 }}>
          Para saber lo gastado hay que traer el papel que salió a la planta 1018 en Busint. <span style={{ marginLeft: 6 }}><BotonBusint ctx={ctx} /></span>
        </div>
      )}
      {ctx.facturas === null && ctx.datos && <div style={{ padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12.5, fontWeight: 600, marginBottom: 10 }}>No se pudieron leer las facturas guardadas; revisa la lista de abajo.</div>}
      {q.sinInicio && (
        <div style={{ padding: "10px 12px", background: C.amberBg, color: C.amber, borderRadius: 10, fontSize: 13, fontWeight: 600 }}>
          Falta cargar el inventario inicial. Cuenta el papel y la tinta que hay en bodega y regístralos arriba; desde esa fecha se cuadra mes a mes.
        </div>
      )}
      {!q.sinInicio && !q.inicio && q.empiezaEl && (
        <div style={{ padding: "10px 12px", background: C.canvas, color: C.slate, borderRadius: 10, fontSize: 13, fontWeight: 600 }}>
          El inventario empieza el {fmtFecha(q.empiezaEl)}: antes de esa fecha no hay cuadre. Mira un mes posterior.
        </div>
      )}
      {fila && (
        <div style={{ overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: 10 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 700 }}>
            <thead><tr style={{ background: C.canvas, color: C.slate }}>{["Insumo", fila.inicioMes ? "Inventario inicial" : "Al empezar el mes", "Comprado en el mes", "Gastado según la regla", "Diferencia del mes", "Existencia"].map(th)}</tr></thead>
            <tbody>
              {[
                ["Papel de sublimación", fila.iniPapel, fila.compPapel, fila.gastPapel, fila.difPapel, fila.exPapel, "m"],
                ["Tinta (4 colores)", fila.iniTinta, fila.compTinta, fila.gastTinta, fila.difTinta, fila.exTinta, "L"],
              ].map(([n, i0, c, g, d, e, u]) => (
                <tr key={n} style={{ borderTop: `1px solid ${C.border}` }}>
                  <td style={{ padding: "8px 10px" }}>{n}</td>
                  <td style={{ padding: "8px 10px", textAlign: "right" }}>{fmt1(i0)} {u}</td>
                  <td style={{ padding: "8px 10px", textAlign: "right" }}>{fmt1(c)} {u}</td>
                  <td style={{ padding: "8px 10px", textAlign: "right" }}>{ctx.datos ? `${fmt1(g)} ${u}` : "—"}</td>
                  <td style={{ padding: "8px 10px", textAlign: "right", color: d < 0 ? C.red : C.ink }}>{ctx.datos ? `${fmt1(d)} ${u}` : "—"}</td>
                  <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 800, color: e < 0 ? C.red : C.ink }}>{ctx.datos ? `${fmt1(e)} ${u}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ctx.datos && q.avisos.map((a) => <div key={a.texto} style={{ marginTop: 8, padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>✖ {a.texto}</div>)}
      {ctx.datos && q.mesesAlcanza && <div style={{ marginTop: 8, fontSize: 12.5, color: C.slate }}>Al ritmo de gasto de los meses con trabajo, el papel que debería haber alcanza para unos <b>{fmt1(q.mesesAlcanza)} meses</b>.</div>}
      {ctx.datos && fila && <div style={{ marginTop: 6, fontSize: 12, color: C.slate }}>Cuando vuelvas a contar físicamente, si queda menos de lo que dice «existencia», la diferencia es gasto que la regla no explica (limpieza, purgas, desperdicio); registra ese conteo como un inventario inicial nuevo. {ctx.hayPapelBusint ? "El papel gastado sale de las salidas de papel a la planta 1018 en Busint." : "Busint no trajo líneas de papel en las salidas; se usaron los metros sublimados."} {ctx.piezasBusint ? (ctx.papelPiezasMes > 0 ? <>Incluye <b>{fmt1(ctx.papelPiezasMes)} m</b> de pieza a pieza (piezas × metros de la ficha de Busint, por la fecha de la última entrada del lote).</> : "En pieza a pieza no hay papel este mes (o las referencias no traen papel en la ficha).") : "Falta traer las piezas de Busint para sumar el papel de pieza a pieza."}</div>}
      {ctx.datos && q.filas.length > 1 && (
        <div style={{ marginTop: 12, overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: 10 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, minWidth: 640 }}>
            <thead><tr style={{ background: C.canvas, color: C.slate }}>{["Mes", "Papel comprado", "Papel gastado", "Papel existencia", "Tinta comprada", "Tinta gastada", "Tinta existencia"].map(th)}</tr></thead>
            <tbody>
              {[...q.filas].reverse().map((f) => (
                <tr key={f.mes} style={{ borderTop: `1px solid ${C.border}`, background: f.mes === ctx.mm ? C.violetBg : "transparent" }}>
                  <td style={{ padding: "6px 10px" }}>{etiquetaMes(f.mes)}</td>
                  <td style={{ padding: "6px 10px", textAlign: "right" }}>{fmt1(f.compPapel)} m</td>
                  <td style={{ padding: "6px 10px", textAlign: "right" }}>{fmt1(f.gastPapel)} m</td>
                  <td style={{ padding: "6px 10px", textAlign: "right", fontWeight: 700, color: f.exPapel < 0 ? C.red : C.ink }}>{fmt1(f.exPapel)} m</td>
                  <td style={{ padding: "6px 10px", textAlign: "right" }}>{fmt1(f.compTinta)} L</td>
                  <td style={{ padding: "6px 10px", textAlign: "right" }}>{fmt1(f.gastTinta)} L</td>
                  <td style={{ padding: "6px 10px", textAlign: "right", fontWeight: 700, color: f.exTinta < 0 ? C.red : C.ink }}>{fmt1(f.exTinta)} L</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// (2026-12-01, a pedido de Fredy) Los 4 rubros de insumos de Sublimación y lo que cuesta cada uno por metro: papel de sublimación y tintas (precio de la factura guardada más
// reciente hasta el fin del mes, sin IVA y neto de descuento), papel de reciclaje (marrón, regla fija) y repuestos de Zona Calor (facturas REPCA de Busint del mes).
// Solo se muestra: los precios cambian al guardar una factura; el papel marrón y el IVA de repuestos se cambian arriba, en las reglas.
function PreciosInsumos({ ctx }) {
  const R = ctx.reglas;
  const e = ctx.estandar;
  const k = ctx.costo;
  const rep = ctx.repuestos;
  const { papel, tinta } = ctx.precios;
  const litros = String(R.litrosTintaPorMetro).replace(".", ",");
  const colores = tinta?.detalle?.length ? tinta.detalle : null;
  const fuente = (x) => `${x.factura} · ${fmtFecha(x.fecha)}`;
  const td = { padding: "7px 6px" };
  const falta = (txt) => <td colSpan={2} style={td}><span style={pill(C.amberBg, C.amber)}>Falta factura</span> <span style={{ color: C.slate }}>{txt}</span></td>;
  const totalPorMetro = e.insumos + NUMERO(R.papelMarron) + k.repuestosPorMetro;
  return (
    <div style={{ ...caja, marginBottom: 14 }}>
      <div style={{ fontWeight: 700, fontSize: 14, color: C.ink, marginBottom: 2 }}>Insumos de Sublimación para {etiquetaMes(ctx.mm)}</div>
      <div style={{ fontSize: 12, color: C.slate, marginBottom: 8 }}>Los 4 rubros y lo que cuesta cada uno por metro sublimado. Papel y tintas salen de la factura guardada más reciente hasta ese mes (sin IVA y netos de descuento); cambian al guardar una factura en «Facturas e insumos».</div>
      {!ctx.guardadosCargados ? <div style={{ fontSize: 12.5, color: C.slate }}>Leyendo las facturas guardadas…</div> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 480 }}>
            <thead><tr style={{ color: C.slate, fontSize: 11.5 }}>{["Insumo", "De dónde sale el precio", "Cuesta por metro"].map((h, i) => <th key={h} style={{ textAlign: i < 2 ? "left" : "right", padding: "4px 6px" }}>{h}</th>)}</tr></thead>
            <tbody>
              <tr style={{ borderTop: `1px solid ${C.border}` }}>
                <td style={{ ...td, fontWeight: 700 }}>Papel de sublimación</td>
                {papel ? <><td style={td}>{fmt(papel.precio)} por metro<div style={{ fontSize: 11, color: C.slate }}>{fuente(papel)}</div></td><td style={{ ...td, textAlign: "right", fontWeight: 800 }}>{fmt(e.papel)}</td></> : falta("cuesta $0 hasta que se guarde.")}
              </tr>
              <tr style={{ borderTop: `1px solid ${C.border}` }}>
                <td style={{ ...td, fontWeight: 700 }}>Tintas<div style={{ fontSize: 11, color: C.slate, fontWeight: 400 }}>{litros} L por metro entre todos los colores</div></td>
                {tinta ? <><td style={td}>{colores ? colores.map((c) => <div key={c.nombre}>{c.nombre}: {fmt(c.precio)} por litro</div>) : <>{fmt(tinta.precio)} por litro</>}<div style={{ fontSize: 11, color: C.slate }}>{fuente(tinta)}</div></td><td style={{ ...td, textAlign: "right", fontWeight: 800 }}>{fmt(e.tinta)}</td></> : falta("cuesta $0 hasta que se guarde.")}
              </tr>
              <tr style={{ borderTop: `1px solid ${C.border}` }}>
                <td style={{ ...td, fontWeight: 700 }}>Papel de reciclaje (marrón)</td>
                <td style={td}>Regla fija de arriba<div style={{ fontSize: 11, color: C.slate }}>no viene en la factura de ESS</div></td>
                <td style={{ ...td, textAlign: "right", fontWeight: 800 }}>{fmt(R.papelMarron)}</td>
              </tr>
              <tr style={{ borderTop: `1px solid ${C.border}` }}>
                <td style={{ ...td, fontWeight: 700 }}>Repuestos de Zona Calor</td>
                {!rep.leido ? <td colSpan={2} style={td}><span style={pill(C.amberBg, C.amber)}>Sin leer</span> <span style={{ color: C.slate }}>trae los datos de Busint en Sublimación para ver los repuestos (concepto REPCA).</span></td>
                  : !rep.encontrado ? <td colSpan={2} style={td}><span style={pill(C.amberBg, C.amber)}>Sin facturas</span> <span style={{ color: C.slate }}>Busint no tiene facturas con el concepto REPCA.</span></td>
                    : <><td style={td}>{rep.facturas.length ? `${rep.facturas.length} factura${rep.facturas.length === 1 ? "" : "s"} REPCA: ${fmt(rep.total)} en el mes` : "Sin facturas REPCA este mes"}<div style={{ fontSize: 11, color: C.slate }}>repartido entre {fmt1(ctx.calculo.totales.metros)} m sublimados{rep.hayEstimados ? " · IVA estimado" : ""}</div></td><td style={{ ...td, textAlign: "right", fontWeight: 800 }}>{fmt(k.repuestosPorMetro)}</td></>}
              </tr>
            </tbody>
            <tfoot>
              <tr style={{ borderTop: `2px solid ${C.border}`, fontWeight: 800 }}><td style={{ ...td }}>Los 4 rubros</td><td /><td style={{ ...td, textAlign: "right" }}>{fmt(totalPorMetro)}</td></tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
const NUMERO = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// Lo primero que se ve en «Reglas y precios»: la cuenta de un metro en rollo a rollo y en pieza a pieza con las reglas que se están viendo (o escribiendo), y cuánto
// margen deja frente a lo que cobra Busint. Papel y tinta salen de la factura guardada; el resto, de las reglas de abajo. Se recalcula al escribir, antes de guardar.
const COL_COSTO = { papel: "#3D5A80", tinta: "#7A55B3", otros: "#C9B79C", mano: "#2D9E6B" };
function BarraCosto({ partes, max }) {
  return (
    <div style={{ display: "flex", height: 22, borderRadius: 7, overflow: "hidden", gap: 2, background: C.canvas }} role="img" aria-label="Reparto del costo">
      {partes.map(([k, v]) => <i key={k} style={{ display: "block", minWidth: v > 0 ? 2 : 0, width: `${max > 0 ? (v / max) * 100 : 0}%`, background: COL_COSTO[k] }} />)}
    </div>
  );
}
function CuentasReglas({ ctx, r }) {
  const rollo = costoEstandarMetro(r, ctx.precios);
  const pieza = cuentaPieza(r, ctx.precios);
  const lotes = ctx.piezasBusint?.lotes;
  const refs = margenPorReferencia(lotes, pieza);
  const cobro = NUMERO(r.precioCobro);
  const maxRollo = Math.max(rollo.total, cobro);
  const leyenda = (color, texto, valor) => (
    <div key={texto} style={{ display: "flex", justifyContent: "space-between", gap: 8, borderTop: `1px solid ${C.border}`, paddingTop: 4 }}>
      <span><i style={{ display: "inline-block", width: 9, height: 9, borderRadius: 3, marginRight: 6, background: color }} />{texto}</span>
      <b style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(valor)}</b>
    </div>
  );
  const eyebrow = { fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.6, color: C.slate };
  const th = { fontSize: 10.5, color: C.slate, textAlign: "right", padding: "4px 4px", fontWeight: 700, verticalAlign: "bottom" };
  const td = { padding: "6px 4px", borderTop: `1px solid ${C.border}`, textAlign: "right", fontVariantNumeric: "tabular-nums" };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(400px,1fr))", gap: 14, marginBottom: 14, alignItems: "start" }}>
      <div style={caja}>
        <div style={eyebrow}>Rollo a rollo · un metro sublimado</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, margin: "10px 0 8px", flexWrap: "wrap" }}>
          <b style={{ fontSize: 26, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{fmt(rollo.total)}</b>
          <span style={{ color: C.slate }}>cuesta</span>
          <span style={rollo.margen >= 0 ? pill(C.greenBg, C.green) : pill(C.redBg, C.red)}>{rollo.margen >= 0 ? "margen" : "pérdida"} {fmt(Math.abs(rollo.margen))} frente a {fmt(cobro)} que se cobra</span>
        </div>
        <BarraCosto max={maxRollo} partes={[["papel", rollo.papel], ["tinta", rollo.tinta], ["otros", rollo.otros], ["mano", rollo.mano]]} />
        <div style={{ position: "relative", height: 16, marginTop: 3 }}>
          <span style={{ position: "absolute", top: 0, left: `${maxRollo > 0 ? (cobro / maxRollo) * 100 : 0}%`, transform: maxRollo > 0 && cobro / maxRollo > 0.7 ? "translateX(-100%)" : "none", fontSize: 10.5, fontWeight: 700, color: C.slate, whiteSpace: "nowrap", borderLeft: maxRollo > 0 && cobro / maxRollo > 0.7 ? "none" : `2px solid ${C.ink}`, borderRight: maxRollo > 0 && cobro / maxRollo > 0.7 ? `2px solid ${C.ink}` : "none", padding: "0 4px" }}>cobro {fmt(cobro)}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: "4px 14px", marginTop: 8, fontSize: 12.5 }}>
          {leyenda(COL_COSTO.papel, "Papel (factura)", rollo.papel)}
          {leyenda(COL_COSTO.tinta, `Tinta (${String(r.litrosTintaPorMetro).replace(".", ",")} L)`, rollo.tinta)}
          {leyenda(COL_COSTO.otros, "Luz, marrón, diseño", rollo.otros)}
          {leyenda(COL_COSTO.mano, "Operador", rollo.mano)}
        </div>
        {rollo.faltaFactura && <div style={{ fontSize: 11.5, color: C.amber, fontWeight: 600, marginTop: 8 }}>Falta guardar la factura de papel o de tinta: ese rubro cuenta $0 hasta que se guarde en «Facturas e insumos».</div>}
        <div style={{ fontSize: 11.5, color: C.slate, marginTop: 10 }}>Papel y tinta salen de la factura; lo demás, de las reglas de abajo. Por cada metro sublimado, Nómina acredita a la persona el valor del operador ({fmt(rollo.mano)}).</div>
      </div>

      <div style={caja}>
        <div style={eyebrow}>Pieza a pieza · un metro de papel de la ficha</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, margin: "10px 0 8px", flexWrap: "wrap" }}>
          <b style={{ fontSize: 26, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{fmt(pieza.total)}</b>
          <span style={{ color: C.slate }}>cuesta por metro de papel</span>
        </div>
        <BarraCosto max={pieza.total} partes={[["papel", pieza.papel], ["tinta", pieza.tinta], ["otros", pieza.otros], ["mano", pieza.mano]]} />
        {pieza.faltaFactura && <div style={{ fontSize: 11.5, color: C.amber, fontWeight: 600, marginTop: 8 }}>Falta guardar la factura de papel o de tinta: ese rubro cuenta $0.</div>}
        {refs.length ? (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 8 }}>
              <thead><tr><th style={{ ...th, textAlign: "left" }}>Referencia</th><th style={th}>Papel/pieza</th><th style={th}>Mano de obra</th><th style={th}>Costo real</th><th style={th}>Cobro Busint</th><th style={th}>Margen</th></tr></thead>
              <tbody>
                {refs.map((x) => (
                  <tr key={x.ref}>
                    <td style={{ ...td, textAlign: "left", fontWeight: 800 }}>{x.ref}</td>
                    <td style={td}>{fmt1(x.metrosPorPieza)} m</td>
                    <td style={td}>{fmt(x.mano)}</td>
                    <td style={td}>{fmt(x.costo)}</td>
                    <td style={td}>{fmt(x.cobro)}</td>
                    <td style={td}><span style={x.margen >= 0 ? pill(C.greenBg, C.green) : pill(C.redBg, C.red)}>{x.margen >= 0 ? "+" : "−"}{fmt(Math.abs(x.margen))}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: C.slate, marginTop: 10 }}>
            {ctx.cargandoPiezas ? "Leyendo las piezas de Busint…" : lotes ? "Busint no tiene piezas con ficha técnica y precio para calcular el margen por referencia." : "Trae las piezas de Busint para ver el margen de cada referencia con estas reglas."}
            {!lotes && !ctx.cargandoPiezas && <> <button type="button" style={{ ...btnClaro(false), padding: "5px 12px", fontSize: 12, marginLeft: 6 }} onClick={() => ctx.cargarPiezas()}>Traer piezas</button></>}
            {ctx.piezasError && <div style={{ color: C.red, marginTop: 4 }}>{ctx.piezasError}</div>}
          </div>
        )}
        <div style={{ fontSize: 11.5, color: C.slate, marginTop: 10 }}>Metros por pieza = los de la ficha técnica de Busint (lote más reciente de cada referencia). «Mano de obra» es lo que Nómina acredita a la persona por cada pieza.</div>
      </div>
    </div>
  );
}

// Reglas y precios: los números con los que se calcula Sublimación. Se leen de Firestore (con su mes de vigencia) y los cambia quien tenga el permiso en su rol.
function PanelReglas({ ctx, puedeEditar }) {
  const [editando, setEditando] = useState(false);
  const [valores, setValores] = useState({});
  const [mesDesde, setMesDesde] = useState(ctx.mm);
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState({ tipo: "", texto: "" });
  const [errores, setErrores] = useState({});
  const { guardadosCargados, cargarGuardados } = ctx;
  useEffect(() => { if (!guardadosCargados) cargarGuardados(); }, [guardadosCargados, cargarGuardados]);
  const R = ctx.reglas;
  const info = ctx.reglasInfo;
  const hist = useMemo(() => historialConCambios(ctx.reglasHist), [ctx.reglasHist]);

  const aTexto = (v) => String(v).replace(".", ",");
  function abrir() {
    const v = {};
    CAMPOS_REGLAS.forEach((c) => { v[c.k] = aTexto(R[c.k]); });
    setValores(v); setMesDesde(ctx.mm); setNota(""); setErrores({}); setMsg({ tipo: "", texto: "" }); setEditando(true);
  }
  const { reglas: nuevas, errores: erroresVivos } = validarFormulario(valores);
  const cambios = Object.keys(erroresVivos).length ? [] : cambiosEntre(R, nuevas);
  const mesValido = /^\d{4}-(0[1-9]|1[0-2])$/.test(mesDesde) && mesDesde >= "2026-01";

  async function guardar() {
    if (Object.keys(erroresVivos).length) { setErrores(erroresVivos); return; }
    setGuardando(true); setMsg({ tipo: "", texto: "" });
    try {
      const r = await httpsCallable(ctx.fx, "guardarReglasZonaCalor")({ mes: mesDesde, reglas: nuevas, nota });
      ctx.actualizarReglas(r.data?.reglas || []);
      setMsg({ tipo: "ok", texto: `Guardado: estas reglas rigen desde ${etiquetaMes(mesDesde)}. Los meses anteriores conservan las reglas que tenían.` });
      setEditando(false);
    } catch (e) {
      setMsg({ tipo: "error", texto: e?.message || "No se pudieron guardar las reglas." });
    } finally {
      setGuardando(false);
    }
  }
  const campo = { padding: "6px 9px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 13, fontFamily: "inherit", width: 110, textAlign: "right" };
  const rVivas = editando ? { ...R, ...nuevas } : R; // lo que se ve en las cuentas: las reglas vigentes, o lo que se va escribiendo
  const cuadroPorCampo = (c) => {
    const cambio = editando && !erroresVivos[c.k] && Number(nuevas[c.k]) !== Number(R[c.k]);
    return (
      <div key={c.k} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "2px 12px", alignItems: "center", padding: "9px 0", borderTop: `1px solid ${C.border}` }}>
        <b style={{ fontSize: 13 }}>{c.nombre}</b>
        {editando ? (
          <span style={{ gridRow: "1 / 3", gridColumn: 2, display: "flex", flexDirection: "column", alignItems: "flex-end", minWidth: 104 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <input aria-label={c.nombre} inputMode="decimal" value={valores[c.k] ?? ""} onChange={(e) => { setValores({ ...valores, [c.k]: e.target.value }); setErrores({}); }} style={{ ...campo, width: 92, borderColor: errores[c.k] || (valores[c.k] !== undefined && erroresVivos[c.k]) ? C.red : cambio ? C.amber : C.border, background: cambio ? C.amberBg : C.white }} />
              <small style={{ color: C.slate, width: 28 }}>{c.unidad}</small>
            </span>
            {cambio && <span style={{ fontSize: 11, color: C.amber, fontWeight: 700, marginTop: 2 }}>antes {formatoRegla(c, R[c.k])}</span>}
          </span>
        ) : <span style={{ fontWeight: 800, background: C.canvas, padding: "4px 10px", borderRadius: 8, gridRow: "1 / 3", gridColumn: 2, fontVariantNumeric: "tabular-nums" }}>{formatoRegla(c, R[c.k])}</span>}
        <small style={{ color: errores[c.k] || (editando && erroresVivos[c.k] && valores[c.k] !== undefined) ? C.red : C.slate, fontSize: 11.5 }}>{errores[c.k] || (editando && erroresVivos[c.k]) || c.desc}</small>
      </div>
    );
  };
  return (
    <div>
      <div style={{ ...caja, marginBottom: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16, color: C.ink }}>Reglas que rigen {etiquetaMes(ctx.mm)}</div>
            <div style={{ fontSize: 12, color: C.slate, marginTop: 2 }}>
              {info.desde ? <>Último cambio con vigencia desde <b>{etiquetaMes(info.desde.slice(0, 7))}</b>{info.guardadoPor ? ` · ${info.guardadoPor}` : ""}.</> : "Todavía no se ha guardado ningún cambio: rigen los valores iniciales (tomados del Excel de costos)."}
            </div>
          </div>
          {!editando && (puedeEditar
            ? <button type="button" style={btn(!ctx.guardadosCargados)} disabled={!ctx.guardadosCargados} onClick={abrir}>✏️ Cambiar reglas</button>
            : <span style={pill(C.canvas, C.slate)}>Solo consulta</span>)}
        </div>
        {!puedeEditar && <div style={{ fontSize: 12, color: C.slate, margin: "6px 0 2px" }}>Tu rol solo puede ver estos valores. Para cambiarlos, el administrador debe activar «Editar reglas y precios de Zona Calor» en Roles → Áreas.</div>}
        {!ctx.guardadosCargados && <div style={{ fontSize: 12, color: C.slate, margin: "6px 0 2px" }}>Leyendo las reglas guardadas…</div>}
        {editando && <div style={{ fontSize: 12, color: C.violet, background: C.violetBg, borderRadius: 8, padding: "6px 10px", marginTop: 8, fontWeight: 600 }}>Estás cambiando las reglas: las cuentas de abajo se recalculan mientras escribes, pero nada se guarda hasta pulsar «Guardar cambios».</div>}
        {msg.texto && <div style={{ margin: "8px 0 2px", padding: "8px 12px", borderRadius: 8, fontSize: 12.5, fontWeight: 600, background: msg.tipo === "ok" ? C.greenBg : C.redBg, color: msg.tipo === "ok" ? C.green : C.red }}>{msg.texto}</div>}
      </div>

      <CuentasReglas ctx={ctx} r={rVivas} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(420px,1fr))", gap: 14, marginBottom: 14, alignItems: "start" }}>
        {GRUPOS_PANTALLA.map((g) => (
          <div key={g.id} style={caja}>
            <div style={{ fontWeight: 800, fontSize: 13.5 }}>{g.titulo}<small style={{ display: "block", fontWeight: 500, color: C.slate, fontSize: 12, marginTop: 1 }}>{g.sub}</small></div>
            <div style={{ marginTop: 6 }}>{g.campos.map((k) => cuadroPorCampo(CAMPOS_REGLAS.find((c) => c.k === k)))}</div>
          </div>
        ))}
      </div>

      {editando && (
        <div style={{ position: "sticky", bottom: 0, zIndex: 5, background: C.white, borderTop: `2px solid ${C.ink}`, borderRadius: "10px 10px 0 0", boxShadow: "0 -6px 16px rgba(26,26,46,0.08)", padding: "12px 16px", marginBottom: 14 }}>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
            <label style={{ fontSize: 12, color: C.slate }}>Rige desde el mes<br /><input type="month" min="2026-01" value={mesDesde} onChange={(e) => setMesDesde(e.target.value)} style={{ ...campo, width: 150, textAlign: "left" }} /></label>
            <label style={{ fontSize: 12, color: C.slate, flex: "1 1 220px" }}>Por qué cambia (opcional)<br /><input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej: subió la mano de obra por el aumento" style={{ ...campo, width: "100%", boxSizing: "border-box", textAlign: "left" }} /></label>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" style={btnClaro(guardando)} disabled={guardando} onClick={() => { setEditando(false); setErrores({}); }}>Cancelar</button>
              <button type="button" style={btn(guardando || !cambios.length || !mesValido)} disabled={guardando || !cambios.length || !mesValido} onClick={guardar}>{guardando ? "Guardando…" : "Guardar cambios"}</button>
            </div>
          </div>
          <div style={{ fontSize: 12, color: C.slate, marginTop: 8 }}>
            {cambios.length
              ? <>Vas a cambiar: {cambios.map((c) => <span key={c.k} style={{ display: "inline-block", marginRight: 10 }}><b style={{ color: C.ink }}>{c.nombre}</b> {formatoRegla({ unidad: c.unidad }, c.antes)} → {formatoRegla({ unidad: c.unidad }, c.despues)}</span>)}. Se aplica desde {mesValido ? etiquetaMes(mesDesde) : "el mes elegido"}; los meses anteriores no se recalculan.</>
              : Object.keys(erroresVivos).length ? "Revisa los números marcados en rojo." : "Todavía no cambiaste ningún valor."}
          </div>
        </div>
      )}
      <div style={{ fontSize: 11.5, color: C.slate, margin: "0 0 12px" }}>Fijas por ahora: el papel protector solo se usa en pieza a pieza y no cuesta en rollo a rollo; los costos de papel y tinta salen siempre de la factura guardada, sin IVA y netos de descuento.</div>

      <PreciosInsumos ctx={ctx} />

      <div style={caja}>
        <div style={{ fontWeight: 700, fontSize: 14, color: C.ink, marginBottom: 6 }}>Historial de cambios</div>
        {!hist.length ? <div style={{ fontSize: 12.5, color: C.slate }}>Todavía no hay cambios guardados.</div> : hist.map((h) => (
          <div key={h.id || h.desde} style={{ padding: "8px 0", borderTop: `1px solid ${C.border}`, fontSize: 12.5 }}>
            <div><b>Desde {etiquetaMes(h.desde.slice(0, 7))}</b> <span style={{ color: C.slate }}>· {h.guardadoPor || "—"}{h.guardadoEn ? ` · ${fmtFecha(String(h.guardadoEn).slice(0, 10))}` : ""}</span></div>
            {h.nota && <div style={{ color: C.slate }}>«{h.nota}»</div>}
            <div style={{ color: C.slate }}>{h.cambios.length ? h.cambios.map((c) => `${c.nombre}: ${formatoRegla({ unidad: c.unidad }, c.antes)} → ${formatoRegla({ unidad: c.unidad }, c.despues)}`).join(" · ") : "Mismos valores que antes."}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PanelPersonas({ ctx }) {
  return (
    <div style={caja}>
      {!ctx.hayPersonas
        ? <div style={{ fontSize: 13, color: C.amber, fontWeight: 600 }}>Ninguna persona está asignada a Sublimación todavía. En Nómina → Trabajadores edita a la persona de Zona Calor y elige «Proceso de Zona Calor».</div>
        : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 460 }}>
              <thead><tr style={{ color: C.slate, fontSize: 11.5 }}>{["Persona", "Proceso", "Sueldo + auxilio", "Por día de trabajo"].map((h, i) => <th key={h} style={{ textAlign: i < 2 ? "left" : "right", padding: "6px 8px" }}>{h}</th>)}</tr></thead>
              <tbody>
                {ctx.personas.map((p) => (
                  <tr key={p.id || p.nombre} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "8px" }}>{p.nombre}{p.retirado && <span style={{ ...pill(C.canvas, C.slate), marginLeft: 8, fontWeight: 600 }}>retirado · sigue con sueldo fijo</span>}</td>
                    <td style={{ padding: "8px" }}><span style={pill(C.amberBg, C.amber)}>Sublimación · rollo a rollo</span></td>
                    <td style={{ padding: "8px", textAlign: "right" }}>{fmt(p.mensual)}</td>
                    <td style={{ padding: "8px", textAlign: "right" }}>{fmt(p.sueldoDia)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8 }}>Sueldo del día = (sueldo + auxilio de transporte) ÷ días de trabajo del mes; no cuenta domingos ni festivos.</div>
    </div>
  );
}

export default function ZonaCalorCentro({ trabajadores, produccion = [], puedeEditarReglas = false }) {
  const ctx = useZonaCalor(trabajadores, produccion);
  const [vista, setVista] = useState("sub");
  const actual = TODOS.find((x) => x.id === vista) || TODOS[1];
  const usaMes = ["resumen", "sub", "pieza", "fact"].includes(vista);
  const usaBusint = ["resumen", "sub", "ver", "fact"].includes(vista);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(190px, 230px) minmax(0, 1fr)", gap: 18, alignItems: "start" }}>
      <nav aria-label="Menú de Zona Calor" style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 8px", position: "sticky", top: 8 }}>
        {GRUPOS.map((g) => (
          <div key={g.titulo}>
            <div style={{ margin: "10px 10px 6px", fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.6, color: C.slate }}>{g.titulo}</div>
            {g.items.map((it) => {
              const on = vista === it.id;
              return (
                <button
                  key={it.id}
                  type="button"
                  disabled={!!it.pronto}
                  aria-current={on ? "page" : undefined}
                  onClick={() => setVista(it.id)}
                  style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", padding: "8px 10px", borderRadius: 9, border: "none", cursor: it.pronto ? "default" : "pointer", opacity: it.pronto ? 0.55 : 1, fontWeight: 700, fontSize: 13, fontFamily: "inherit", background: on ? C.ink : "transparent", color: on ? "#fff" : C.slate }}
                >
                  <span>{it.icono}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>{it.nombre}</span>
                  {it.tag && <span style={{ fontSize: 10, fontWeight: 700, background: on ? "rgba(255,255,255,.18)" : C.canvas, color: on ? "#fff" : C.slate, padding: "1px 7px", borderRadius: 12, whiteSpace: "nowrap" }}>{it.tag}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16, color: C.ink }}>{actual.icono} {actual.nombre}{usaMes ? ` · ${MESES[ctx.mes - 1]} ${ctx.anio}` : ""} {actual.id === "sub" && <span style={pill(C.amberBg, C.amber)}>Rollo a rollo</span>}</div>
            <div style={{ fontSize: 12.5, color: C.slate }}>{actual.sub}</div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {usaMes && <>
              <button style={btnClaro(false)} onClick={() => ctx.cambiarMes(-1)} aria-label="Mes anterior">‹</button>
              <button style={btnClaro(false)} onClick={() => ctx.cambiarMes(1)} aria-label="Mes siguiente">›</button>
            </>}
            {usaBusint && <BotonBusint ctx={ctx} />}
            {vista === "pieza" && <BotonPiezas ctx={ctx} />}
          </div>
        </div>

        {vista === "resumen" && <PanelResumen ctx={ctx} />}
        {vista === "sub" && <PanelSublimacion ctx={ctx} />}
        {vista === "pieza" && <PanelPiezas ctx={ctx} />}
        {vista === "ver" && <PanelVerificacion ctx={ctx} />}
        {vista === "fact" && (
          <>
            <AvisosZona ctx={ctx} />
            <InicioInventario ctx={ctx} />
            <CuadreInsumos ctx={ctx} />
            <FacturasInsumos onGuardadas={ctx.actualizarFacturas} />
          </>
        )}
        {vista === "reglas" && <PanelReglas ctx={ctx} puedeEditar={!!puedeEditarReglas} />}
        {vista === "pers" && <PanelPersonas ctx={ctx} />}
      </div>
    </div>
  );
}

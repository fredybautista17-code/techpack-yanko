// ─── ZONA CALOR · NÓMINA DE LA PERSONA DE SUBLIMACIÓN y CONSUMO DE PAPEL POR REFERENCIA (pantallas) ─────────────────────────
// (2026-12-02, a pedido de Fredy) Rediseño de la tarjeta «Producción de …»: arriba 4 números (ya en Nómina, falta registrar, total ganado, sueldo), una barra contra el
// sueldo y una tabla donde cada concepto separa lo que ya suma en Nómina de lo que falta registrar. Cálculo en zona-calor-nomina-persona.js y zona-calor-consumos.js.
import React from "react";
import { C, fmt, fmt1, pill, caja, etiquetaMes } from "./zona-calor-ui";
import { nominaDePersona } from "./zona-calor-nomina-persona";
import { consumoPapelPorReferencia } from "./zona-calor-consumos";

const TXT_ESTADO = { ok: ["En Nómina", C.greenBg, C.green], parcial: ["Parcial", C.amberBg, C.amber], falta: ["Falta registrar", C.amberBg, C.amber] };
const th = (i) => ({ textAlign: i === 0 ? "left" : "right", padding: "4px 8px", fontSize: 11, color: C.slate, textTransform: "uppercase", letterSpacing: 0.4, whiteSpace: "nowrap" });
const td = (i, extra) => ({ padding: "8px", textAlign: i === 0 ? "left" : "right", verticalAlign: "top", borderTop: `1px solid ${C.border}`, ...extra });

function Numero({ titulo, valor, sub, color, fondo }) {
  return (
    <div style={{ background: fondo || C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 14px" }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase", letterSpacing: 0.4 }}>{titulo}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: color || C.ink, marginTop: 2 }}>{valor}</div>
      {sub ? <div style={{ fontSize: 11.5, color: C.slate, marginTop: 2 }}>{sub}</div> : null}
    </div>
  );
}

function Barra({ m }) {
  const pct = (v) => `${Math.max(0, Math.min(100, (v / m.escala) * 100))}%`;
  return (
    <div style={{ margin: "26px 0 6px" }}>
      <div role="img" aria-label={`Registrado ${fmt(m.enNomina)}, por registrar ${fmt(m.falta)}, sueldo ${fmt(m.sueldo)}`} style={{ position: "relative", height: 26, borderRadius: 8, background: C.canvas, border: `1px solid ${C.border}`, display: "flex", overflow: "visible" }}>
        {m.enNomina > 0 && <div style={{ width: pct(m.enNomina), background: C.green, borderRadius: m.falta > 0 ? "7px 0 0 7px" : 7 }} />}
        {m.falta > 0 && <div style={{ width: pct(m.falta), background: `repeating-linear-gradient(135deg, ${C.amber} 0 7px, #D79A3D 7px 14px)`, borderLeft: m.enNomina > 0 ? `2px solid ${C.white}` : "none", borderRadius: m.enNomina > 0 ? "0 7px 7px 0" : 7 }} />}
        {m.sueldo > 0 && (
          <div style={{ position: "absolute", left: pct(m.sueldo), top: -20, bottom: -5, borderLeft: `2px dashed ${C.ink}` }}>
            <span style={{ position: "absolute", top: -2, ...(m.sueldo / m.escala > 0.6 ? { right: 6 } : { left: 6 }), fontSize: 11, fontWeight: 700, whiteSpace: "nowrap", color: C.ink }}>Sueldo {fmt(m.sueldo)}</span>
          </div>
        )}
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11.5, color: C.slate, marginTop: 6 }}>
        <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: C.green, marginRight: 5 }} />Registrado en Nómina</span>
        <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: C.amber, marginRight: 5 }} />Por registrar (todavía no suma en Nómina)</span>
      </div>
    </div>
  );
}

function NominaDePersonaVista({ p, ctx, unica }) {
  const m = nominaDePersona({ p, piezas: ctx.piezas, entradasRollo: ctx.entradasRollo, reglas: ctx.reglas, unica });
  const nombre = (p.nombre || "").trim().split(/\s+/).slice(0, 2).join(" ") || "la persona";
  const grupos = [...new Set(m.filas.map((f) => f.grupo))];
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontWeight: 800, fontSize: 14 }}>
        Nómina de {nombre} · {etiquetaMes(ctx.mm)}
        {p.retirado && <span style={{ ...pill(C.canvas, C.slate), marginLeft: 8, fontWeight: 600 }}>retirado · sigue con sueldo fijo</span>}
        {p.extra && <span style={{ ...pill(C.canvas, C.slate), marginLeft: 8, fontWeight: 600 }}>asignada por la encargada · no está en Sublimación en su ficha</span>}
      </div>
      <div style={{ fontSize: 12, color: C.slate, margin: "2px 0 10px" }}>{p.diasPasados} de {p.diasMes} días de trabajo · sueldo del día <b style={{ color: C.ink }}>{fmt(p.sueldoDia)}</b></div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10 }}>
        <Numero titulo="Ya está en Nómina" valor={fmt(m.enNomina)} color={C.green} fondo={C.greenBg} sub="lo que suma hoy" />
        <Numero titulo="Falta registrar" valor={fmt(m.falta)} color={m.falta > 0 ? C.amber : C.slate} fondo={m.falta > 0 ? C.amberBg : C.white} sub="sublimación sin pasar a Nómina" />
        <Numero titulo="Total ganado" valor={fmt(m.total)} sub="registrado + por registrar" />
        <Numero titulo="Sueldo del periodo" valor={fmt(m.sueldo)} color={m.sueldo <= 0 ? C.slate : m.cubreSueldo ? C.green : C.red}
          sub={m.sueldo <= 0 ? "sin sueldo en su ficha" : m.cubreSueldo ? `lo ganado lo supera por ${fmt(m.diferencia)}` : `le faltan ${fmt(-m.diferencia)}`} />
      </div>

      {m.falta > 0 && (
        <div style={{ marginTop: 10, padding: "9px 12px", background: C.amberBg, color: C.amber, borderRadius: 10, fontSize: 12.5, fontWeight: 600 }}>
          Hoy Nómina solo suma <b>{fmt(m.enNomina)}</b>: faltan <b>{fmt(m.falta)}</b> de sublimación por registrar. Se registran solos cada mañana desde la fecha de inicio del registro automático; para meses anteriores usa «Cargar también …» en el panel de Registro automático (solo administrador, con la quincena sin liquidar).
        </div>
      )}
      {m.falta <= 0 && m.sueldo > 0 && (
        <div style={{ marginTop: 10, padding: "9px 12px", background: m.cubreSueldo ? C.greenBg : C.amberBg, color: m.cubreSueldo ? C.green : C.amber, borderRadius: 10, fontSize: 12.5, fontWeight: 600 }}>
          {m.cubreSueldo ? <>Todo está registrado y supera el sueldo por <b>{fmt(m.diferencia)}</b>.</> : <>Todo está registrado y quedó sin aprovechar <b>{fmt(-m.diferencia)}</b> de lo pagado.</>}
        </div>
      )}

      <Barra m={m} />

      <div style={{ overflowX: "auto", marginTop: 8 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 560 }}>
          <thead><tr>{["Concepto", "Cantidad", "Tarifa", "En Nómina", "Falta registrar", "Estado"].map((h, i) => <th key={h} style={th(i)}>{h}</th>)}</tr></thead>
          <tbody>
            {grupos.map((g) => {
              const filas = m.filas.filter((f) => f.grupo === g);
              return (
                <React.Fragment key={g}>
                  <tr><td colSpan={6} style={{ paddingTop: 12, fontSize: 11, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase", color: C.slate }}>{g}</td></tr>
                  {filas.map((f) => {
                    const [txt, bg, col] = TXT_ESTADO[f.estado];
                    return (
                      <tr key={f.id}>
                        <td style={td(0)}>{f.concepto}<div style={{ fontSize: 11, color: C.slate }}>{f.nota}</div></td>
                        <td style={td(1)}>{fmt1(f.cantidad)} {f.unidad}</td>
                        <td style={td(2, { color: C.slate })}>{f.tarifa ? <>{fmt(f.tarifa)}<div style={{ fontSize: 11 }}>{f.tarifaTxt}</div></> : "—"}</td>
                        <td style={td(3, { fontWeight: 700, color: f.enNomina > 0 ? C.green : C.slate })}>{fmt(f.enNomina)}</td>
                        <td style={td(4, { fontWeight: 700, color: f.falta > 0 ? C.amber : C.slate })}>{f.falta > 0 ? fmt(f.falta) : "—"}</td>
                        <td style={td(5)}><span style={pill(bg, col)}>{txt}</span></td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
            {!m.filas.length && <tr><td colSpan={6} style={td(0, { color: C.slate })}>Todavía no hay nada registrado ni por registrar este mes.</td></tr>}
          </tbody>
          <tfoot>
            <tr style={{ fontWeight: 800 }}>
              <td style={td(0, { borderTop: `2px solid ${C.ink}` })}>Total ganado</td><td style={td(1, { borderTop: `2px solid ${C.ink}` })} /><td style={td(2, { borderTop: `2px solid ${C.ink}` })} />
              <td style={td(3, { borderTop: `2px solid ${C.ink}`, color: C.green })}>{fmt(m.enNomina)}</td>
              <td style={td(4, { borderTop: `2px solid ${C.ink}`, color: m.falta > 0 ? C.amber : C.slate })}>{fmt(m.falta)}</td>
              <td style={td(5, { borderTop: `2px solid ${C.ink}`, fontSize: 14 })}>{fmt(m.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {m.lotesPorRegistrar.length > 0 && (
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 12.5, color: "#3D6B9E" }}>Ver los {m.lotesPorRegistrar.length} lotes de pieza a pieza por registrar</summary>
          <div style={{ marginTop: 6 }}>
            {m.lotesPorRegistrar.map((l) => (
              <div key={l.numLote} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 0", borderTop: `1px solid ${C.border}`, fontSize: 12.5 }}>
                <span>Lote {l.numLote} · {l.ref || "sin referencia"} · {fmt1(l.faltan)} pzs × {fmt(l.valorPieza)} <span style={{ color: C.slate }}>({fmt1(l.metrosPorPieza)} m de papel por pieza){l.estado === "parcial" ? " · falta parte" : ""}</span></span>
                <b style={{ whiteSpace: "nowrap" }}>{fmt(l.valor)}</b>
              </div>
            ))}
          </div>
        </details>
      )}
      {m.sinFicha.length > 0 && <div style={{ color: C.amber, fontWeight: 600, fontSize: 12, marginTop: 8 }}>{m.sinFicha.length} lote{m.sinFicha.length === 1 ? "" : "s"} sin papel en la ficha de Busint no se pueden valorar ({[...new Set(m.sinFicha.map((x) => x.ref || x.numLote))].join(", ")}): hay que agregar SUBLIMATION PAPER a su ficha.</div>}

      <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase", color: C.slate, margin: "16px 0 8px" }}>Metros sublimados</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 14px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase" }}>Rollo a rollo</div>
          <div style={{ fontSize: 24, fontWeight: 800 }}>{fmt1(m.metros.rollo)} <span style={{ fontSize: 12, fontWeight: 600, color: C.slate }}>m de tela</span></div>
          <div style={{ fontSize: 12, color: C.slate }}>A {fmt(ctx.reglas.manoObraMetro)} por metro.{p.metrosPorDiaEstandar ? <> Meta al estándar: {fmt1(p.metrosPorDiaEstandar)} m por día.</> : null}</div>
        </div>
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 14px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate, textTransform: "uppercase" }}>Pieza a pieza</div>
          <div style={{ fontSize: 24, fontWeight: 800 }}>{fmt1(m.metros.piezasRegistradas + m.metros.piezasFalta)} <span style={{ fontSize: 12, fontWeight: 600, color: C.slate }}>piezas</span></div>
          <div style={{ fontSize: 12, color: C.slate }}>{m.metros.papelPiezaFalta > 0 ? <>{fmt1(m.metros.papelPiezaFalta)} m de papel por registrar. </>: null}A {fmt(ctx.reglas.manoObraMetroPieza)} por metro de papel.</div>
        </div>
        <div style={{ border: `1px dashed ${C.border}`, borderRadius: 12, padding: "10px 14px", fontSize: 12, color: C.slate }}>
          Rollo y pieza a pieza no se suman en metros: cada uno paga su propia tarifa (tela por metro; papel por metro). Solo se suman en pesos.
        </div>
      </div>
    </div>
  );
}

// (2026-12-23, a pedido de Fredy) Sección plegable: el detalle queda a un clic y la pantalla se ve más simple.
export function Plegable({ titulo, nota, abierto = false, children }) {
  return (
    <details open={abierto} style={{ marginBottom: 12 }}>
      <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 13.5, color: C.ink, padding: "10px 14px", background: C.white, border: `1px solid ${C.border}`, borderRadius: 12 }}>
        {titulo}{nota ? <span style={{ fontWeight: 500, color: C.slate, fontSize: 12, marginLeft: 8 }}>{nota}</span> : null}
      </summary>
      <div style={{ marginTop: 10 }}>{children}</div>
    </details>
  );
}

// (2026-12-23, a pedido de Fredy) Franja «Operador» arriba de Sublimación (rollo a rollo y pieza a pieza): cuánto lleva causado en el mes, contra su sueldo, repartido por
// concepto, y cuánto de eso ya suma en Nómina y cuánto falta registrar. Usa el mismo modelo de «Nómina de la persona» (zona-calor-nomina-persona.js).
function FranjaDePersona({ p, ctx, unica }) {
  const m = nominaDePersona({ p, piezas: ctx.piezas, entradasRollo: ctx.entradasRollo, reglas: ctx.reglas, unica });
  const nombre = (p.nombre || "").trim() || "Operador";
  const iniciales = nombre.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
  const suma = (fn) => m.filas.filter(fn).reduce((s, f) => s + f.enNomina + f.falta, 0);
  const partes = [
    { k: "Rollo a rollo", v: suma((f) => f.id === "rollo"), c: C.violet, det: `${fmt1(m.metros.rollo)} m` },
    { k: "Pieza a pieza", v: suma((f) => f.id === "pieza"), c: C.green, det: `${fmt1(m.metros.piezasRegistradas + m.metros.piezasFalta)} pzs` },
    { k: "Otros procesos", v: suma((f) => f.grupo === "Otros procesos"), c: "#D79A3D", det: "" },
  ].filter((x) => x.v > 0);
  const pct = (v) => `${Math.max(0, Math.min(100, (v / m.escala) * 100))}%`;
  const porcentaje = m.sueldo > 0 ? Math.round((m.total / m.sueldo) * 100) : null;
  return (
    <div style={{ ...caja, marginBottom: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 20, alignItems: "center" }}>
      <div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ width: 44, height: 44, borderRadius: "50%", background: C.violetBg, color: C.violet, fontWeight: 800, display: "grid", placeItems: "center", flexShrink: 0 }}>{iniciales}</div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 15 }}>
              {nombre}
              {p.retirado && <span style={{ ...pill(C.canvas, C.slate), marginLeft: 8, fontWeight: 600 }}>retirado · sueldo fijo</span>}
              {p.extra && <span style={{ ...pill(C.canvas, C.slate), marginLeft: 8, fontWeight: 600 }}>asignada por la encargada</span>}
            </div>
            <div style={{ fontSize: 12, color: C.slate }}>Operador · {etiquetaMes(ctx.mm)} · {p.diasPasados} de {p.diasMes} días de trabajo</div>
          </div>
        </div>
        <div style={{ marginTop: 12, fontSize: 11.5, fontWeight: 700, color: C.slate, textTransform: "uppercase", letterSpacing: 0.4 }}>Lleva causado en el mes</div>
        <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.15 }}>
          {fmt(m.total)}
          {m.sueldo > 0 && <span style={{ fontSize: 13, fontWeight: 600, color: C.slate }}> de {fmt(m.sueldo)} de sueldo{porcentaje !== null ? ` · ${porcentaje} %` : ""}</span>}
        </div>
        {m.sueldo > 0 && <div style={{ fontSize: 12.5, fontWeight: 700, color: m.cubreSueldo ? C.green : C.red, marginTop: 2 }}>{m.cubreSueldo ? `Ya cubre su sueldo: lo supera por ${fmt(m.diferencia)}` : `Le faltan ${fmt(-m.diferencia)} para cubrir su sueldo`}</div>}
      </div>
      <div>
        {m.total <= 0 ? (
          <div style={{ fontSize: 12.5, color: C.slate }}>Todavía no hay producción registrada ni por registrar este mes. {!ctx.datos && !ctx.piezasBusint ? "Pulsa «Traer datos de Busint» para ver lo que ya regresó sublimado." : ""}</div>
        ) : (
          <>
            <div style={{ position: "relative", margin: "22px 0 6px" }}>
              <div role="img" aria-label={`Causado ${fmt(m.total)}, sueldo ${fmt(m.sueldo)}`} style={{ display: "flex", height: 16, borderRadius: 99, background: C.canvas, border: `1px solid ${C.border}`, overflow: "hidden" }}>
                {partes.map((x) => <div key={x.k} title={`${x.k}: ${fmt(x.v)}`} style={{ width: pct(x.v), background: x.c, borderRight: `2px solid ${C.white}` }} />)}
              </div>
              {m.sueldo > 0 && (
                <div style={{ position: "absolute", left: pct(m.sueldo), top: -18, bottom: -4, borderLeft: `2px dashed ${C.ink}` }}>
                  <span style={{ position: "absolute", top: -2, ...(m.sueldo / m.escala > 0.6 ? { right: 6 } : { left: 6 }), fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>Sueldo {fmt(m.sueldo)}</span>
                </div>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", fontSize: 12, color: C.slate }}>
              {partes.map((x) => <span key={x.k}><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: x.c, marginRight: 5 }} />{x.k} <b style={{ color: C.ink }}>{fmt(x.v)}</b>{x.det ? ` · ${x.det}` : ""}</span>)}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 18, marginTop: 10, fontSize: 12.5 }}>
              <span>Ya en Nómina <b style={{ color: C.green, fontSize: 15 }}>{fmt(m.enNomina)}</b></span>
              <span>Falta registrar <b style={{ color: m.falta > 0 ? C.amber : C.slate, fontSize: 15 }}>{fmt(m.falta)}</b></span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function FranjaOperador({ ctx }) {
  const lista = ctx.produccionPersonas || [];
  if (!lista.length) return null;
  const unica = lista.filter((x) => !x.extra).length === 1;
  return <>{lista.map((p) => <FranjaDePersona key={p.id} p={p} ctx={ctx} unica={unica && !p.extra} />)}</>;
}

export function TarjetaProduccion({ ctx }) {
  const lista = ctx.produccionPersonas || [];
  if (!lista.length) return <div style={caja}><div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Nómina de la persona de Sublimación</div><div style={{ fontSize: 12.5, color: C.slate }}>Asigna a una persona con sueldo a Sublimación en Nómina para ver lo que produjo contra su sueldo.</div></div>;
  const unica = lista.filter((x) => !x.extra).length === 1;
  return (
    <div style={{ ...caja, gridColumn: "1 / -1" }}>
      {lista.map((p) => <NominaDePersonaVista key={p.id} p={p} ctx={ctx} unica={unica && !p.extra} />)}
      <div style={{ fontSize: 11.5, color: C.slate }}>«En Nómina» cuenta lo que la encargada o el registro automático ya cargaron en Registrar Producción este mes. La capacidad no usada es de la persona y no se le carga al lote.</div>
    </div>
  );
}

const AVISO = {
  sin_papel: ["Sin papel en la ficha", C.redBg, C.red],
  igual_a_otra: ["Igual al de otra referencia", C.amberBg, C.amber],
  lejos_del_cobro: ["Lejos de lo que cobra Busint", C.amberBg, C.amber],
};

// Revisión de las fichas de Busint: ¿el consumo de papel de cada referencia es creíble?
export function TarjetaConsumosPapel({ ctx }) {
  const piezas = ctx.piezas;
  if (!piezas?.leidas || !(piezas.lista || []).length) return null;
  const r = consumoPapelPorReferencia({ lista: piezas.lista, costoMetro: ctx.costoMetroPieza });
  return (
    <div style={{ ...caja, marginTop: 16 }}>
      <div style={{ fontWeight: 700, fontSize: 13 }}>Consumo de papel por referencia (ficha de Busint)</div>
      <div style={{ fontSize: 12, color: C.slate, margin: "2px 0 8px" }}>
        {r.conAviso > 0 ? <><b style={{ color: C.amber }}>{r.conAviso} de {r.filas.length} referencias</b> para revisar. </> : <>Sin avisos. </>}
        Los metros por pieza salen de SUBLIMATION PAPER en la ficha; con ellos se calcula lo que gana la persona por pieza. «Papel que sugiere el cobro» = lo que cobra Busint por pieza ÷ costo real por metro: es una pista, no una prueba.
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 620 }}>
          <thead><tr>{["Referencia", "Piezas del mes", "Papel por pieza (ficha)", "Papel que sugiere el cobro", "Cobro Busint por pieza", "Mano de obra por pieza", "Revisar"].map((h, i) => <th key={h} style={th(i)}>{h}</th>)}</tr></thead>
          <tbody>
            {r.filas.map((f) => (
              <tr key={f.ref}>
                <td style={td(0, { fontWeight: 700 })}>{f.ref}</td>
                <td style={td(1)}>{fmt1(f.piezas)}</td>
                <td style={td(2)}>{f.metrosPorPieza === null ? "—" : `${(Math.round(f.metrosPorPieza * 100) / 100).toLocaleString("es-CO")} m`}</td>
                <td style={td(3, { color: C.slate })}>{f.sugerido === null ? "—" : `${f.sugerido.toLocaleString("es-CO")} m`}</td>
                <td style={td(4)}>{fmt(f.cobroPieza)}</td>
                <td style={td(5)}>{f.manoObraPieza ? <>{fmt(f.manoObraPieza)}{f.parteCobro !== null && <div style={{ fontSize: 11, color: C.slate }}>{Math.round(f.parteCobro * 100)} % del cobro</div>}</> : "—"}</td>
                <td style={td(6)}>{f.avisos.length ? f.avisos.map((a) => <div key={a} style={{ marginBottom: 2 }}><span style={pill(AVISO[a][1], AVISO[a][2])}>{AVISO[a][0]}</span>{a === "igual_a_otra" && <span style={{ fontSize: 11, color: C.slate }}> ({f.iguales.join(", ")})</span>}</div>) : <span style={pill(C.greenBg, C.green)}>Sin avisos</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8 }}>Para corregir: en Busint, ficha de la referencia → Insumos → SUBLIMATION PAPER, con el consumo real por pieza. ATLAS lo toma solo y recalcula.</div>
    </div>
  );
}

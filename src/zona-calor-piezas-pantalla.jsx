// ─── ÁREAS → ZONA CALOR → CENTROS DE COSTO: SUBLIMACIÓN PIEZA A PIEZA ─────────────────────────────────────────────────────────────────────
// (2026-12-01, a pedido de Fredy) Lo que Busint dice que regresó sublimado por lote (planta 1018, proceso «SUBLIMACION») frente a lo que la encargada registró en
// Nómina como «CALANDRAR» (Registrar Producción: el precio sale de la ficha técnica y el tope son estas mismas piezas de Busint). Cálculo puro en
// zona-calor-piezas.js (con pruebas); las piezas las trae getPiezasSublimacionBusint (solo lectura) vía useZonaCalor.
import React, { useEffect } from "react";
import { C, fmt, pill, btn, fmtFecha, caja, etiquetaMes } from "./zona-calor-ui";
import { TarjetaProduccion } from "./zona-calor-sublimacion-pantalla";

const ESTADO = { sin_registrar: ["Sin registrar", C.redBg, C.red], parcial: ["Parcial", C.amberBg, C.amber], completa: ["Completo", C.greenBg, C.green], excedida: ["Registrado de más", C.redBg, C.red] };
const num = (n) => (Number(n) || 0).toLocaleString("es-CO", { maximumFractionDigits: 2 });

export function BotonPiezas({ ctx }) {
  return <button style={btn(ctx.cargandoPiezas)} disabled={ctx.cargandoPiezas} onClick={() => ctx.cargarPiezas()}>{ctx.cargandoPiezas ? "Consultando Busint…" : ctx.piezasBusint ? "↻ Actualizar piezas de Busint" : "Traer piezas de Busint"}</button>;
}

export function PanelPiezas({ ctx }) {
  const { piezas, cargandoPiezas, piezasError, piezasBusint, cargarPiezas } = ctx;
  useEffect(() => {
    if (!piezasBusint && !cargandoPiezas && !piezasError) cargarPiezas();
  }, [piezasBusint, cargandoPiezas, piezasError, cargarPiezas]);
  const t = piezas.totales;
  const mesTxt = etiquetaMes(ctx.mm).replace(" ", " de ");

  if (!piezas.leidas) {
    return (
      <div>
        {piezasError && <div style={{ padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{piezasError}</div>}
        <div style={{ padding: "14px 16px", background: C.canvas, borderRadius: 10, fontSize: 13, color: C.slate }}>
          {cargandoPiezas ? "Consultando en Busint las piezas sublimadas…" : "Pulsa «Traer piezas de Busint» para ver las piezas que regresaron sublimadas por lote. Es solo lectura: no cambia nada en Busint."}
        </div>
      </div>
    );
  }

  const tarjetas = [
    { k: "Piezas que regresaron", v: num(t.piezas), s: `${t.lotes} lote${t.lotes === 1 ? "" : "s"}`, bg: C.violetBg, col: C.violet },
    { k: "Cobro de Busint al lote", v: fmt(t.valorBusint), s: "piezas × valor por pieza de Busint", bg: C.white, col: C.slate },
    { k: "Reconocido en Nómina (CALANDRAR)", v: fmt(t.valorNomina), s: `${num(t.registradas)} piezas registradas`, bg: C.greenBg, col: C.green },
    { k: "Falta por registrar", v: `${num(t.faltan)} pzs`, s: t.faltan <= 0 ? "todo está registrado" : t.pendientesSinPrecio > 0 ? `${t.valorPendiente > 0 ? `unos ${fmt(t.valorPendiente)} más en Nómina · ` : ""}${t.pendientesSinPrecio} lote${t.pendientesSinPrecio === 1 ? "" : "s"} sin precio de referencia` : `unos ${fmt(t.valorPendiente)} más en Nómina`, bg: t.faltan > 0 ? C.amberBg : C.greenBg, col: t.faltan > 0 ? C.amber : C.green },
  ];

  return (
    <div>
      {piezasError && <div style={{ padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{piezasError}</div>}
      {t.lotes === 0 ? (
        <div style={{ padding: "14px 16px", background: C.canvas, borderRadius: 10, fontSize: 13, color: C.slate, marginBottom: 12 }}>
          Busint no trae piezas sublimadas con entrada en {mesTxt}. {piezas.huerfanos.length > 0 ? "Abajo salen los registros de CALANDRAR de Nómina de este mes." : ""}
        </div>
      ) : (
        <>
          <div style={{ background: C.canvas, borderRadius: 12, padding: "12px 14px", marginBottom: 14, fontSize: 13.5, color: C.ink }}>
            En {mesTxt} regresaron <b>{num(t.piezas)} piezas</b> de la planta de sublimación y Busint las cobró a los lotes por <b>{fmt(t.valorBusint)}</b>. En Nómina hay registradas <b>{num(t.registradas)} piezas</b> como CALANDRAR, que son <b>{fmt(t.valorNomina)}</b> para las personas.
            {t.faltan > 0 ? <> Faltan por registrar <b>{num(t.faltan)} piezas</b> en {piezas.pendientes.length} lote{piezas.pendientes.length === 1 ? "" : "s"}.</> : <> Todo está registrado.</>}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, marginBottom: 16 }}>
            {tarjetas.map((x) => (
              <div key={x.k} style={{ background: x.bg, border: `1px solid ${x.bg === C.white ? C.border : "transparent"}`, borderRadius: 12, padding: "11px 13px" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: x.col, textTransform: "uppercase", letterSpacing: 0.3 }}>{x.k}</div>
                <div style={{ fontSize: 21, fontWeight: 800, color: C.ink }}>{x.v}</div>
                <div style={{ fontSize: 11.5, color: C.slate }}>{x.s}</div>
              </div>
            ))}
          </div>
        </>
      )}

      {piezas.sinFecha.length > 0 && (
        <div style={{ marginBottom: 10, padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>
          Busint trae piezas sublimadas sin una fecha válida, por eso no aparecen en ningún mes: {piezas.sinFecha.map((x) => `lote ${x.numLote}${x.ref ? ` ${x.ref}` : ""} (${num(x.piezas)} pzs)`).join(", ")}.
        </div>
      )}
      {piezas.excedidas.length > 0 && (
        <div style={{ marginBottom: 10, padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>
          Hay piezas registradas de más (Busint tiene menos de lo registrado): {piezas.excedidas.map((x) => `lote ${x.numLote} (${num(x.registradas)} de ${num(x.piezas)})`).join(", ")}. Revisa esos registros en Nómina.
        </div>
      )}
      {piezas.huerfanos.length > 0 && (
        <div style={{ marginBottom: 10, padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>
          Registros de CALANDRAR de este mes con un lote que Busint no trae como sublimado: {piezas.huerfanos.map((x) => `lote ${x.numLote} (${num(x.registradas)} pzs)`).join(", ")}. Puede que el lote sea de otro mes o que la planta aún no digite la entrada.
        </div>
      )}

      {t.lotes > 0 && (
        <div style={{ ...caja, padding: 0, overflowX: "auto", marginBottom: 6 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 780 }}>
            <thead>
              <tr style={{ background: C.canvas, color: C.slate, fontSize: 11.5 }}>
                {["Lote", "Ref.", "Regresó", "Piezas", "Cobro Busint", "Nómina", "Registradas", "Faltan", "Valor Nómina", "Quién", "Estado"].map((h, i) => (
                  <th key={h} style={{ padding: "8px 7px", textAlign: i < 3 || i >= 9 ? "left" : "right", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {piezas.lista.map((x) => {
                const [txt, bg, col] = ESTADO[x.estado];
                return (
                  <tr key={x.numLote} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: "7px 7px", fontWeight: 700 }}>{x.numLote}</td>
                    <td style={{ padding: "7px 7px" }}>{x.ref || "—"}</td>
                    <td style={{ padding: "7px 7px" }}>{fmtFecha(x.fecha)}</td>
                    <td style={{ padding: "7px 7px", textAlign: "right" }}>{num(x.piezas)}</td>
                    <td style={{ padding: "7px 7px", textAlign: "right" }}>{fmt(x.cobro)}</td>
                    <td style={{ padding: "7px 7px", textAlign: "right" }}>{x.precioRegistrado === null ? "—" : fmt(x.precioRegistrado)}</td>
                    <td style={{ padding: "7px 7px", textAlign: "right" }}>{num(x.registradas)}</td>
                    <td style={{ padding: "7px 7px", textAlign: "right", fontWeight: 700 }}>{x.faltan > 0.005 ? num(x.faltan) : "—"}</td>
                    <td style={{ padding: "7px 7px", textAlign: "right" }}>{fmt(x.valorNomina)}</td>
                    <td style={{ padding: "7px 7px", color: C.slate }}>{x.quienes.length ? x.quienes.join(", ") : "—"}</td>
                    <td style={{ padding: "7px 7px" }}><span style={pill(bg, col)}>{txt}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {t.lotes > 0 && <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 16 }}>Cobro Busint y Nómina son valores por pieza. Piezas = lo que Busint tiene como «SUBLIMACION» del lote en la planta 1018.</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", gap: 14 }}>
        <TarjetaProduccion ctx={ctx} />
        {t.lotes > 0 && (
          <div style={caja}>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Referencias y sus valores</div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 340 }}>
                <thead><tr style={{ color: C.slate, fontSize: 11.5 }}>{["Referencia", "Cobro Busint", "Nómina (CALANDRAR)", "Parte de la persona"].map((h, i) => <th key={h} style={{ textAlign: i === 0 ? "left" : "right", padding: "4px 6px" }}>{h}</th>)}</tr></thead>
                <tbody>
                  {piezas.porReferencia.map((r) => (
                    <tr key={r.ref} style={{ borderTop: `1px solid ${C.border}` }}>
                      <td style={{ padding: "6px", fontWeight: 700 }}>{r.ref}</td>
                      <td style={{ padding: "6px", textAlign: "right" }}>{fmt(r.cobro)}</td>
                      <td style={{ padding: "6px", textAlign: "right" }}>{r.precioRegistrado === null ? "—" : fmt(r.precioRegistrado)}</td>
                      <td style={{ padding: "6px", textAlign: "right" }}>{r.parte === null ? "—" : `${Math.round(r.parte * 100)} %`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8 }}>«Nómina» es el valor por pieza con el que la encargada registró (máximo el CALANDRAR de la ficha). «Parte de la persona» = Nómina ÷ cobro de Busint: sirve para ver si lo matriculado en la ficha es razonable frente a lo que se cobra al lote.</div>
          </div>
        )}
      </div>
      <div style={{ fontSize: 11.5, color: C.slate, marginTop: 12 }}>Se registra en Nómina → Registrar Producción, proceso «CALANDRAR»: eliges el lote y la persona; el precio máximo sale de la ficha técnica y no deja pasar de las piezas que Busint tiene como sublimadas. El costo real de la pieza (papel, tinta) todavía no se calcula: Busint no trae el papel por pieza.</div>
    </div>
  );
}

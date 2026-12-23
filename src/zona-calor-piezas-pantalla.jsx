// ─── ÁREAS → ZONA CALOR → CENTROS DE COSTO: SUBLIMACIÓN PIEZA A PIEZA ─────────────────────────────────────────────────────────────────────
// (2026-12-01, a pedido de Fredy) Lo que Busint dice que regresó sublimado por lote (planta 1018, proceso «SUBLIMACION») frente a lo que la encargada registró en
// Nómina como «CALANDRAR» (Registrar Producción: el precio sale de la ficha técnica y el tope son estas mismas piezas de Busint). Cálculo puro en
// zona-calor-piezas.js (con pruebas); las piezas las trae getPiezasSublimacionBusint (solo lectura) vía useZonaCalor.
import React, { useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { C, fmt, pill, btn, btnClaro, fmtFecha, caja, etiquetaMes } from "./zona-calor-ui";
import { TarjetaProduccion, TarjetaConsumosPapel, FranjaOperador, Plegable } from "./zona-calor-nomina-persona-pantalla";

const ESTADO = { sin_registrar: ["Sin registrar", C.redBg, C.red], parcial: ["Parcial", C.amberBg, C.amber], completa: ["Completo", C.greenBg, C.green], excedida: ["Registrado de más", C.redBg, C.red] };
const num = (n) => (Number(n) || 0).toLocaleString("es-CO", { maximumFractionDigits: 2 });

// (2026-12-01, a pedido de Fredy) Registro automático en Nómina: cada mañana (6:30) la sublimación de Busint se acredita sola a la persona asignada a Sublimación
// (rollo: metros de cada entrada × mano de obra por metro; pieza a pieza: piezas del lote × metros de papel de la ficha × mano de obra por metro de pieza a pieza).
// Aquí se ve la última corrida, se puede forzar ahora («Ver qué generaría» no escribe nada) y, solo el administrador, cargar noviembre.
const MOTIVO = { sin_persona: "no hay una persona asignada", sin_precio: "falta el precio en Reglas y precios", sin_metros_papel: "la ficha de Busint no trae el papel de sublimación", sin_referencia: "el lote no trae referencia" };
const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" }) : "—");

function ListaAuto({ r }) {
  const filas = r.crear || [];
  if (!filas.length && !(r.omitidos || []).length) return <div style={{ fontSize: 12.5, color: C.slate, marginTop: 8 }}>No hay nada nuevo por acreditar: todo lo que trae Busint ya está registrado.</div>;
  return (
    <div style={{ marginTop: 8 }}>
      {filas.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, minWidth: 460 }}>
            <thead><tr style={{ color: C.slate, fontSize: 11 }}>{["Qué", "Fecha", "Cantidad", "Valor por unidad", "Total"].map((h, i) => <th key={h} style={{ padding: "4px 6px", textAlign: i < 2 ? "left" : "right" }}>{h}</th>)}</tr></thead>
            <tbody>
              {filas.slice(0, 14).map((x) => (
                <tr key={x.id} style={{ borderTop: `1px solid ${C.border}` }}>
                  <td style={{ padding: "4px 6px" }}>{x.tipo === "rollo" ? `Entrada ${x.entradaBusint} (rollo)` : `Lote ${x.numLote} ${x.referencia}`}</td>
                  <td style={{ padding: "4px 6px" }}>{fmtFecha(x.fecha)}</td>
                  <td style={{ padding: "4px 6px", textAlign: "right" }}>{num(x.cantidad)} {x.tipo === "rollo" ? "m" : "pzs"}</td>
                  <td style={{ padding: "4px 6px", textAlign: "right" }}>{fmt(x.precioUnidad)}</td>
                  <td style={{ padding: "4px 6px", textAlign: "right", fontWeight: 700 }}>{fmt(x.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filas.length > 14 && <div style={{ fontSize: 11.5, color: C.slate, marginTop: 4 }}>… y {filas.length - 14} más.</div>}
        </div>
      )}
      {(r.omitidos || []).length > 0 && (
        <div style={{ marginTop: 8, fontSize: 12, color: C.amber, fontWeight: 600 }}>
          Sin generar: {(r.omitidos || []).slice(0, 8).map((o) => `${o.tipo === "rollo" ? `entrada ${o.entrada}` : `lote ${o.numLote}${o.ref ? ` ${o.ref}` : ""}`} (${MOTIVO[o.motivo] || o.motivo})`).join("; ")}{(r.omitidos || []).length > 8 ? ` … y ${(r.omitidos || []).length - 8} más` : ""}.
        </div>
      )}
    </div>
  );
}

export function RegistroAutomatico({ ctx }) {
  const [estado, setEstado] = useState(null); // última corrida guardada
  const [vista, setVista] = useState(null); // resultado de «Ver qué generaría» / de la corrida de ahora
  const [trabajando, setTrabajando] = useState("");
  const [error, setError] = useState("");
  const [confirmaNov, setConfirmaNov] = useState(false);
  const fx = ctx.fx;
  const llamar = (datos) => httpsCallable(fx, "generarSublimacionAutomatica", { timeout: 540000 })(datos);
  useEffect(() => {
    let vivo = true;
    httpsCallable(fx, "generarSublimacionAutomatica", { timeout: 60000 })({ soloEstado: true }).then((r) => { if (vivo) setEstado(r.data?.estado || null); }).catch(() => {});
    return () => { vivo = false; };
  }, [fx]);
  async function correr(modo, desde) {
    setTrabajando(modo); setError(""); setConfirmaNov(false);
    try {
      const r = await llamar({ simular: modo === "simular", ...(desde ? { desde } : {}) });
      setVista(r.data);
      if (modo !== "simular") setEstado(r.data);
    } catch (e) {
      setError(e?.message || "No se pudo consultar Busint.");
    } finally {
      setTrabajando("");
    }
  }
  const mostrado = vista || estado;
  const sinCorrida = !mostrado;
  return (
    <div style={{ ...caja, marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 14, color: C.ink }}>Registro automático en Nómina</div>
          <div style={{ fontSize: 12.5, color: C.slate }}>Cada mañana (6:30) los metros de entrada y las piezas de cada lote de Busint se acreditan solos a la persona asignada a Sublimación. Ya no hay que digitarlos en Registrar Producción.</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={btnClaro(!!trabajando)} disabled={!!trabajando} onClick={() => correr("simular")}>{trabajando === "simular" ? "Consultando…" : "Ver qué generaría"}</button>
          <button style={btn(!!trabajando)} disabled={!!trabajando} onClick={() => correr("generar")}>{trabajando === "generar" ? "Generando…" : "Generar ahora"}</button>
        </div>
      </div>
      {error && <div style={{ marginTop: 8, padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>{error}</div>}
      {sinCorrida && !error && <div style={{ marginTop: 8, fontSize: 12.5, color: C.slate }}>Todavía no ha corrido. Empieza el 1 de diciembre de 2026; mañana a las 6:30 corre sola, o pulsa «Generar ahora».</div>}
      {mostrado && mostrado.error && <div style={{ marginTop: 8, padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>La última corrida falló ({fechaHora(mostrado.generado)}): {mostrado.error}</div>}
      {mostrado && !mostrado.error && (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 12.5, color: C.ink }}>
            <span style={pill(mostrado.simular ? C.amberBg : C.greenBg, mostrado.simular ? C.amber : C.green)}>{mostrado.simular ? "Simulación: no se escribió nada" : mostrado.origen === "programada" ? "Corrida automática" : "Generado con el botón"}</span>
            <span>{fechaHora(mostrado.generado)}</span>
            <span style={{ color: C.slate }}>· desde el {fmtFecha(mostrado.desde)}</span>
            <span>· a nombre de <b>{mostrado.persona?.nombre || "— (sin persona asignada)"}</b></span>
          </div>
          {(mostrado.avisos || []).map((a) => <div key={a} style={{ marginTop: 6, padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>{a}</div>)}
          <div style={{ marginTop: 6, fontSize: 12.5, color: C.slate }}>
            {mostrado.simular
              ? <>Generaría <b>{mostrado.resumen?.porCrear || 0}</b> registro{mostrado.resumen?.porCrear === 1 ? "" : "s"} por <b>{fmt(mostrado.resumen?.totalValor || 0)}</b>.</>
              : <>Creó <b>{mostrado.resumen?.creados || 0}</b> registro{mostrado.resumen?.creados === 1 ? "" : "s"} por <b>{fmt(mostrado.resumen?.totalValor || 0)}</b>.</>}
            {" "}Ya estaban registrados: {mostrado.resumen?.yaRegistrado || 0}.
          </div>
          <ListaAuto r={mostrado} />
        </div>
      )}
      <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.border}`, fontSize: 11.5, color: C.slate }}>
        Lo que alguien ya registró a mano se descuenta, nunca se modifica un registro existente y, si borras uno automático en Nómina, no se vuelve a generar esa cantidad. Registrar Producción queda para los casos especiales.
        {!confirmaNov
          ? <> <button style={{ ...btnClaro(!!trabajando), marginLeft: 6, padding: "3px 9px", fontSize: 11.5 }} disabled={!!trabajando} onClick={() => setConfirmaNov(true)}>Cargar también noviembre (administrador)</button></>
          : (
            <div style={{ marginTop: 8, padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontWeight: 600 }}>
              Se acreditarán a la persona de Sublimación las entradas y lotes desde el 1 de noviembre de 2026 que aún no estén registrados. Revisa antes con «Ver qué generaría» y que la quincena no esté ya liquidada.
              <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                <button style={btnClaro(false)} onClick={() => correr("simular", "2026-11-01")}>Ver qué generaría desde noviembre</button>
                <button style={btn(false)} onClick={() => correr("generar", "2026-11-01")}>Sí, cargar noviembre</button>
                <button style={btnClaro(false)} onClick={() => setConfirmaNov(false)}>Cancelar</button>
              </div>
            </div>
          )}
      </div>
    </div>
  );
}

export function BotonPiezas({ ctx }) {
  return <button style={btn(ctx.cargandoPiezas)} disabled={ctx.cargandoPiezas} onClick={() => ctx.cargarPiezas()}>{ctx.cargandoPiezas ? "Consultando Busint…" : ctx.piezasBusint ? "↻ Actualizar piezas de Busint" : "Traer piezas de Busint"}</button>;
}

export function PanelPiezas({ ctx }) {
  const { piezas, cargandoPiezas, piezasError, piezasBusint, cargarPiezas, guardadosCargados, cargarGuardados } = ctx;
  useEffect(() => {
    if (!piezasBusint && !cargandoPiezas && !piezasError) cargarPiezas();
  }, [piezasBusint, cargandoPiezas, piezasError, cargarPiezas]);
  // El costo real usa los precios de las facturas y las reglas (mano de obra por metro de pieza a pieza): hay que leer lo guardado.
  useEffect(() => {
    if (!guardadosCargados) cargarGuardados();
  }, [guardadosCargados, cargarGuardados]);
  const t = piezas.totales;
  const mesTxt = etiquetaMes(ctx.mm).replace(" ", " de ");

  if (!piezas.leidas) {
    return (
      <div>
        <FranjaOperador ctx={ctx} />
        <Plegable titulo="Registro automático de las 6:30" nota="última corrida, simular y generar"><RegistroAutomatico ctx={ctx} /></Plegable>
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
    { k: "Papel gastado (ficha)", v: `${num(t.metrosPapel)} m`, s: t.lotesSinFicha > 0 ? `${t.lotesSinFicha} lote${t.lotesSinFicha === 1 ? "" : "s"} sin papel en la ficha de Busint` : "piezas × metros por pieza de la ficha", bg: C.white, col: C.slate },
    { k: "Falta por registrar", v: `${num(t.faltan)} pzs`, s: t.faltan <= 0 ? "todo está registrado" : t.pendientesSinPrecio > 0 ? `${t.valorPendiente > 0 ? `unos ${fmt(t.valorPendiente)} más en Nómina · ` : ""}${t.pendientesSinPrecio} lote${t.pendientesSinPrecio === 1 ? "" : "s"} sin precio de referencia` : `unos ${fmt(t.valorPendiente)} más en Nómina`, bg: t.faltan > 0 ? C.amberBg : C.greenBg, col: t.faltan > 0 ? C.amber : C.green },
  ];

  return (
    <div>
      <FranjaOperador ctx={ctx} />
        <Plegable titulo="Registro automático de las 6:30" nota="última corrida, simular y generar"><RegistroAutomatico ctx={ctx} /></Plegable>
      {piezasError && <div style={{ padding: "8px 12px", background: C.redBg, color: C.red, borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{piezasError}</div>}
      {piezas.fichaError && <div style={{ padding: "8px 12px", background: C.amberBg, color: C.amber, borderRadius: 8, fontSize: 12.5, fontWeight: 600, marginBottom: 12 }}>No se pudo leer la ficha técnica de Busint (papel por pieza): {piezas.fichaError}</div>}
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
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 1020 }}>
            <thead>
              <tr style={{ background: C.canvas, color: C.slate, fontSize: 11.5 }}>
                {["Lote", "Ref.", "Regresó", "Piezas", "m papel/pza", "Papel (m)", "Cobro Busint", "Costo real", "Nómina", "Registradas", "Faltan", "Valor Nómina", "Quién", "Estado"].map((h, i) => (
                  <th key={h} style={{ padding: "8px 7px", textAlign: i < 3 || i >= 12 ? "left" : "right", whiteSpace: "nowrap" }}>{h}</th>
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
                    <td style={{ padding: "7px 7px", textAlign: "right" }}>{x.metrosPorPieza === null ? "—" : num(x.metrosPorPieza)}</td>
                    <td style={{ padding: "7px 7px", textAlign: "right" }}>{x.metrosPapel === null ? "—" : num(x.metrosPapel)}</td>
                    <td style={{ padding: "7px 7px", textAlign: "right" }}>{fmt(x.cobro)}</td>
                    <td style={{ padding: "7px 7px", textAlign: "right", color: x.costoRealPieza !== null && x.costoRealPieza > x.cobro ? C.red : C.ink }}>{x.costoRealPieza === null ? "—" : fmt(x.costoRealPieza)}</td>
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

      {t.lotes > 0 && <div style={{ fontSize: 11.5, color: C.slate, marginBottom: 16 }}>Cobro Busint, Costo real y Nómina son valores por pieza. Piezas = lo que Busint tiene como «SUBLIMACION» del lote en la planta 1018. Los metros por pieza salen de la ficha técnica de Busint. Costo real = metros × (papel y tinta de las facturas + otros fijos + mano de obra del operador de Reglas y precios); en rojo cuando pasa lo que Busint cobra.{t.lotesSinCosto > 0 ? " Faltan facturas de papel o tinta para calcular el costo real de algunos lotes." : ""}{t.costoReal > 0 ? <> En total, con costo real: cobro <b>{fmt(t.valorBusintConCosto)}</b> contra costo <b>{fmt(t.costoReal)}</b> ({t.valorBusintConCosto - t.costoReal >= 0 ? "margen" : "pérdida"} de <b>{fmt(Math.abs(t.valorBusintConCosto - t.costoReal))}</b>).</> : null}</div>}
      <Plegable titulo="Detalle de lo que causó el operador y referencias" nota="en Nómina, por registrar y valor por referencia">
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
      </Plegable>
      {(piezas.lista || []).length > 0 && <Plegable titulo="Consumo de papel por referencia" nota="¿la ficha de Busint es creíble?"><TarjetaConsumosPapel ctx={ctx} /></Plegable>}
      <div style={{ fontSize: 11.5, color: C.slate, marginTop: 12 }}>Se registra en Nómina → Registrar Producción, proceso «CALANDRAR»: eliges el lote y la persona; el precio máximo sale de la ficha técnica y no deja pasar de las piezas que Busint tiene como sublimadas. Con el registro automático ya no hace falta hacerlo a mano: la mano de obra de cada pieza = metros de papel de la ficha × la mano de obra por metro de pieza a pieza (Reglas y precios).</div>
    </div>
  );
}

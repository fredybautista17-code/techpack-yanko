// ─── ÁREAS → ZONA CALOR: MENÚ LATERAL (Centros de costo + Administración y cálculos) ────────────────────────────────────────────────────────
// (2026-11-30, a pedido de Fredy) La ventana de Zona Calor se divide en dos grupos para no saturarla: arriba los CENTROS DE COSTO (lo que cuesta y lo que produce
// cada proceso: Sublimación rollo a rollo hoy; pieza a pieza, DTF y Bajada de vinilo después) y abajo ADMINISTRACIÓN Y CÁLCULOS (verificación con Busint, facturas
// e insumos con el cuadre por mes, reglas y precios, personas). El mes elegido y lo leído de Busint se comparten entre todas las pantallas (useZonaCalor).
import React, { useState } from "react";
import { httpsCallable } from "firebase/functions";
import FacturasInsumos from "./facturas-insumos";
import { useZonaCalor } from "./zona-calor-contexto";
import { PanelSublimacion, PanelVerificacion, AvisosZona, BotonBusint } from "./zona-calor-sublimacion-pantalla";
import { PRECIO_REFERENCIA_METRO, LITROS_TINTA_POR_METRO, COSTO_ESTANDAR_METRO, DIAS_ALERTA_SIN_REGRESAR } from "./zona-calor-sublimacion";
import { C, fmt, fmt1, pill, btn, btnClaro, etiquetaMes, MESES, caja, fmtFecha } from "./zona-calor-ui";

const GRUPOS = [
  { titulo: "Centros de costo", items: [
    { id: "resumen", icono: "📊", nombre: "Toda la Zona Calor", sub: "Los centros de costo juntos. Cada uno con su nómina asignada en Nómina." },
    { id: "sub", icono: "🔥", nombre: "Sublimación", tag: "rollo a rollo", sub: "Lo que produjimos, lo que costó y cómo quedó el mes." },
    { id: "pieza", icono: "🧩", nombre: "Sublimación", tag: "pieza a pieza", pronto: true },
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
            {[["🧩 Sublimación · pieza a pieza"], ["🏷️ DTF"], ["📥 Bajada de vinilo"]].map(([n]) => (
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
  const fila = q.filas.find((f) => f.mes === ctx.mm);
  const th = (h, i) => <th key={h} style={{ padding: "8px 10px", textAlign: i === 0 ? "left" : "right", fontSize: 11.5, whiteSpace: "nowrap" }}>{h}</th>;
  return (
    <div style={{ ...caja, marginBottom: 18 }}>
      <div style={{ fontWeight: 700, fontSize: 14, color: C.ink, marginBottom: 2 }}>Cuadre de insumos · {etiquetaMes(ctx.mm)}</div>
      <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 10 }}>Arranca en el inventario inicial contado; suma lo comprado (facturas guardadas) y resta lo gastado según la regla ({String(LITROS_TINTA_POR_METRO).replace(".", ",")} L de tinta por metro de papel).{q.inicio ? <> Inventario inicial: <b>{fmtFecha(q.inicio.fecha)}</b>.</> : null}</div>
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
      {ctx.datos && fila && <div style={{ marginTop: 6, fontSize: 12, color: C.slate }}>Cuando vuelvas a contar físicamente, si queda menos de lo que dice «existencia», la diferencia es gasto que la regla no explica (limpieza, purgas, desperdicio); registra ese conteo como un inventario inicial nuevo. {ctx.hayPapelBusint ? "El papel gastado sale de las salidas de papel a la planta 1018 en Busint." : "Busint no trajo líneas de papel en las salidas; se usaron los metros sublimados."}</div>}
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

function PanelReglas() {
  const reglas = [
    ["Precio que se cobra por metro", "Valor P que Busint usa en la salida a planta", fmt(PRECIO_REFERENCIA_METRO)],
    ["Tinta por metro de papel (rollo a rollo)", "2 rollos de 200 m gastan 4 L, uno de cada color", `${String(LITROS_TINTA_POR_METRO).replace(".", ",")} L/m`],
    ["Largo del rollo de papel", "Para pasar el precio del rollo a precio por metro", "200 m"],
    ["Papel protector", "Solo se usa en pieza a pieza; en rollo a rollo no cuesta", "pieza a pieza"],
    ["Alerta «sin regresar»", "Días que puede estar la tela en planta antes de avisar", `${DIAS_ALERTA_SIN_REGRESAR} días`],
    ["Estándar de la encargada", "Costo por metro de su hoja, para comparar", fmt(COSTO_ESTANDAR_METRO)],
    ["Costos de insumos", "Siempre sin IVA y netos de descuento, de la factura del proveedor", "sin IVA"],
  ];
  return (
    <div style={caja}>
      {reglas.map(([n, d, v], i) => (
        <div key={n} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "2px 14px", alignItems: "center", padding: "9px 0", borderTop: i ? `1px solid ${C.border}` : "none" }}>
          <b style={{ fontSize: 13 }}>{n}</b>
          <span style={{ fontWeight: 800, background: C.canvas, padding: "4px 10px", borderRadius: 8, gridRow: "1 / 3", gridColumn: 2 }}>{v}</span>
          <small style={{ color: C.slate, fontSize: 11.5 }}>{d}</small>
        </div>
      ))}
      <div style={{ fontSize: 11.5, color: C.slate, marginTop: 8 }}>Por ahora estos valores son fijos y solo se pueden cambiar pidiéndoselo a Claude; no se editan desde esta pantalla.</div>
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
                    <td style={{ padding: "8px" }}>{p.nombre}</td>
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

export default function ZonaCalorCentro({ trabajadores }) {
  const ctx = useZonaCalor(trabajadores);
  const [vista, setVista] = useState("sub");
  const actual = TODOS.find((x) => x.id === vista) || TODOS[1];
  const usaMes = ["resumen", "sub", "fact"].includes(vista);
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
          </div>
        </div>

        {vista === "resumen" && <PanelResumen ctx={ctx} />}
        {vista === "sub" && <PanelSublimacion ctx={ctx} />}
        {vista === "ver" && <PanelVerificacion ctx={ctx} />}
        {vista === "fact" && (
          <>
            <AvisosZona ctx={ctx} />
            <InicioInventario ctx={ctx} />
            <CuadreInsumos ctx={ctx} />
            <FacturasInsumos onGuardadas={ctx.actualizarFacturas} />
          </>
        )}
        {vista === "reglas" && <PanelReglas />}
        {vista === "pers" && <PanelPersonas ctx={ctx} />}
      </div>
    </div>
  );
}

// ─── BOLITAS DE ESTRUCTURA: tarjetas y ventana de detalle (React) ─────────────────────────────────────────────────────
// (2026-12-29, a pedido de Fredy) Se pintan dentro de «¿Cubro mis costos?» (costos-general.jsx). El cálculo está en costos-bolitas-calculo.js.
// Solo lectura de los gastos: lo único que se guarda es a qué bolita va cada concepto (costos_config/bolitas), que lo hace costos-general.jsx.
import React from "react";
import { BOLITAS, ID_LOTE, ID_FUERA, ID_OTROS, ID_RESTO, nombreBolita } from "./costos-bolitas-calculo";

const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF", panel: "#FBF9F6",
  green: "#2D9E6B", greenBg: "#EBF7F2", red: "#D24A38", redBg: "#FDF0EE", amber: "#B26F12", amberBg: "#FDF5E6",
};
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("es-CO");
const money = (n) => (Number(n) < 0 ? "-$" : "$") + fmt(Math.abs(Number(n) || 0));
const tachado = { textDecoration: "line-through", opacity: 0.6 };
const MES_CORTO = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
export const mesCorto = (ym) => MES_CORTO[(Number(String(ym).slice(5, 7)) || 1) - 1];

function Anillo({ pct, cubierto }) {
  const r = 36;
  const c = 2 * Math.PI * r;
  const color = cubierto ? C.green : pct > 0 ? C.amber : C.border;
  return (
    <svg viewBox="0 0 100 100" width="84" height="84" style={{ display: "block", margin: "0 auto 6px" }} role="img" aria-label={cubierto ? "Cubierto" : `${Math.round(pct)} % cubierto`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke={C.border} strokeWidth="10" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(c * Math.min(100, pct)) / 100} ${c}`} transform="rotate(-90 50 50)" />
      <text x="50" y={cubierto ? 60 : 57} textAnchor="middle" fontSize={cubierto ? 30 : 20} fontWeight="700" fill={cubierto ? C.green : pct > 0 ? C.amber : C.slate}>{cubierto ? "✓" : `${Math.round(pct)}%`}</text>
    </svg>
  );
}

// Tarjetas: las 4 bolitas y «Resto de gastos». cobertura = salida de coberturaEnOrden (mismo orden que resumen.bolitas).
export function BolitasEstructura({ resumen, cobertura, restoCubierto, onAbrir, prendasTxt }) {
  const tarjeta = (key, onClick, ico, nombre, valor, sub, chip, anillo) => (
    <div key={key} onClick={onClick} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onClick(); }} title="Clic para ver los conceptos"
      style={{ flex: "1 1 170px", minWidth: 160, background: anillo?.cubierto ? C.greenBg : C.white, border: `1px solid ${anillo?.cubierto ? "#BFE5D3" : C.border}`, borderRadius: 12, padding: "12px 8px 10px", textAlign: "center", cursor: "pointer" }}>
      {anillo ? <Anillo pct={anillo.pct} cubierto={anillo.cubierto} /> : <div style={{ fontSize: 34, height: 84, display: "flex", alignItems: "center", justifyContent: "center" }}>{ico}</div>}
      <div style={{ fontWeight: 800, fontSize: 13, color: C.ink }}>{ico} {nombre}</div>
      <div style={{ fontSize: 12, color: C.slate, marginTop: 2 }}>{valor}</div>
      {sub ? <div style={{ fontSize: 11.5, color: C.slate }}>{sub}</div> : null}
      {chip}
    </div>
  );
  const chipDe = (a) => (a.cubierto
    ? <span style={{ display: "inline-block", marginTop: 6, fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 99, background: C.green, color: "#fff" }}>✓ Cubierto</span>
    : <span style={{ display: "inline-block", marginTop: 6, fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 99, background: C.amberBg, color: C.amber }}>{a.pct > 0 ? `Falta ${money(a.falta)}` : "Sin cubrir"}</span>);
  return (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
      {tarjeta("resto", () => onAbrir({ tipo: "bolita", id: ID_RESTO }), "🧾", "Resto de gastos", `${money(resumen.restoActual)} este periodo`, "Aún sin bolita (Excel, aseo, bancos, intereses…)", null, { pct: restoCubierto ? 100 : 0, cubierto: !!restoCubierto })}
      {resumen.bolitas.map((b, i) => {
        const a = cobertura[i] || { pct: 0, cubierto: false, falta: b.actual };
        return tarjeta(b.id, () => onAbrir({ tipo: "bolita", id: b.id }), b.ico, b.nombre, `${money(b.actual)} este periodo`, `≈ ${money(b.porPrenda)} por prenda`, chipDe(a), a);
      })}
      <div style={{ flexBasis: "100%", fontSize: 11.5, color: C.slate, lineHeight: 1.5 }}>
        Lo recogido con los básicos va llenando los círculos en orden: primero el resto de los gastos y luego cada bolita. La tarifa por prenda = promedio de los 3 meses cerrados ÷ {prendasTxt}.
      </div>
    </div>
  );
}

function Caja({ titulo, valor, sub }) {
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 12px", minWidth: 150, flex: "1 1 150px" }}>
      <div style={{ fontSize: 11, color: C.slate }}>{titulo}</div>
      <div style={{ fontSize: 16, fontWeight: 800, color: C.ink }}>{valor}</div>
      {sub ? <div style={{ fontSize: 10.5, color: C.slate }}>{sub}</div> : null}
    </div>
  );
}

// Propiedades para <Ventana> con el detalle de una bolita (o del resto de gastos).
export function ventanaBolita({ id, resumen, mesesCerrados, asignaciones, onAsignar, loteSuma, onLoteSuma, mesTxt, ym, cerrar, mesesConDatoTxt }) {
  const esResto = id === ID_RESTO;
  const b = esResto ? null : resumen.bolitas.find((x) => x.id === id);
  const destinoPropio = esResto ? ID_OTROS : id;
  const filasBase = esResto ? resumen.resto : b?.filas || [];
  const opciones = (f) => {
    const guardado = asignaciones[f.llaveGuardada] || "";
    const sugerida = f.elegido ? "" : f.destino === ID_FUERA ? "fuera" : f.destino;
    return (
      <select value={guardado} onChange={(e) => onAsignar(f.llaveGuardada, e.target.value)} style={{ fontFamily: "inherit", fontSize: 12, padding: "3px 6px", border: `1px solid ${C.border}`, borderRadius: 6, background: "#fff", maxWidth: 200 }} aria-label="Dónde va este concepto">
        <option value="">Automático{sugerida ? ` (${sugerida === "lote" ? "va en el lote" : sugerida === "fuera" ? "fuera" : sugerida === "otros" ? "resto de gastos" : nombreBolita(sugerida)})` : ""}</option>
        {BOLITAS.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        <option value={ID_LOTE}>Va en el lote (comparar)</option>
        <option value={esResto ? ID_FUERA : `${ID_FUERA}@${id}`}>Fuera de esta bolita</option>
        {!esResto ? <option value={ID_OTROS}>Resto de gastos</option> : null}
      </select>
    );
  };
  const cel = (cuenta, v, a) => (cuenta ? (v > 0 ? money(v) : a > 0 ? <span style={tachado}>{money(a)}</span> : "—") : (v + a > 0 ? <span style={tachado}>{money(v + a)}</span> : "—"));
  const filas = filasBase.map((f) => {
    const cuenta = f.destino === destinoPropio;
    const fila = {
      ...f, cuenta, nota: f.destino === ID_LOTE ? "Va en el lote: se compara abajo, no se suma" : f.destino === ID_FUERA ? (f.motivo || "Fuera de la bolita") : (f.tieneApagadas ? (f.motivoApagada || "Apagada en «Gastos del mes»") : ""),
      apagada: !cuenta, sinSuma: cuenta ? [] : ["m0", "m1", "m2", "actual", "promedio"],
      m0: f.meses[0]?.v || 0, m1: f.meses[1]?.v || 0, m2: f.meses[2]?.v || 0, actual: f.actualCuenta, promedioFila: f.promedio,
    };
    return fila;
  }).sort((x, y) => (Number(y.cuenta) - Number(x.cuenta)) || ((y.actualCuenta + y.actualApagado) - (x.actualCuenta + x.actualApagado)));
  const colMes = (i) => ({ k: `m${i}`, label: mesCorto(mesesCerrados[i] || ""), suma: true, ver: (f) => cel(f.cuenta, f.meses[i]?.v || 0, f.meses[i]?.a || 0) });
  const columnas = [
    { k: "concepto", label: "Concepto", izq: true, ver: (f) => <span>{f.concepto}<span style={{ display: "block", fontSize: 10.5, color: C.slate, fontWeight: 500 }}>{f.origen}</span></span> },
    { k: "proveedor", label: "Proveedor", izq: true },
    colMes(0), colMes(1), colMes(2),
    { k: "actual", label: "Este periodo", suma: true, resalta: true, ver: (f) => cel(f.cuenta, f.actualCuenta, f.actualApagado) },
    { k: "promedio", label: "Promedio", suma: true, ver: (f) => (f.cuenta ? money(f.promedio) : "—") },
    { k: "guardado", label: "Va en la bolita", izq: true, ver: (f) => <div style={{ whiteSpace: "normal" }}>{opciones(f)}{f.nota ? <div style={{ fontSize: 10.5, color: C.slate, marginTop: 2 }}>{f.nota}</div> : null}</div>, excel: (f) => f.nota || "" },
  ];
  // ── Cruce con «Gastos del mes» ──
  let cruce = null;
  if (b) {
    const dif = b.cruce.asignado - b.cruce.cuenta;
    const ok = b.cruce.apagadas.length === 0 && Math.abs(dif) < 1;
    cruce = (
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", borderRadius: 10, padding: "9px 12px", fontSize: 12.5, marginBottom: 10, background: ok ? C.greenBg : C.redBg, color: ok ? "#1B6A47" : "#8E2A1B" }}>
        <span>
          <b>Cruce con «Gastos del mes»:</b> lo asignado a esta bolita suma {money(b.cruce.asignado)} y en «Gastos del mes» cuenta {money(b.cruce.cuenta)}.
          {!ok && b.cruce.apagadas.length ? ` No cuentan: ${b.cruce.apagadas.map((a) => `${a.concepto}${a.proveedor ? ` (${a.proveedor})` : ""} — ${a.motivo}`).join("; ")}.` : ""}
        </span>
        <b style={{ whiteSpace: "nowrap" }}>{ok ? "✓ Cuadra" : `⚠ Diferencia ${money(dif)}`}</b>
      </div>
    );
  }
  // ── Transporte de tela e insumos: comparación con el lote ──
  let lote = null;
  if (b && b.lote && b.lote.filas.length) {
    const L = b.lote;
    const sinCifra = L.enLotes === null;
    lote = (
      <div style={{ border: "1px solid #EBD3A6", background: C.amberBg, borderRadius: 10, padding: "12px 14px", marginBottom: 10 }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: "#7A4E0C", marginBottom: 4 }}>🧵 Transporte de tela e insumos: ¿ya va en el lote?</div>
        <div style={{ fontSize: 12.5, color: C.ink, lineHeight: 1.5 }}>Para no contarlo dos veces, se compara el gasto de Busint con el transporte que los lotes despachados ya llevan (el «transporte por prenda» de cada lote en Dado por Cumplido × prendas despachadas).</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "8px 0" }}>
          <Caja titulo="Gasto de Busint (este periodo)" valor={money(L.gasto)} />
          <Caja titulo="Ya cargado en los lotes" valor={sinCifra ? "falta la cifra del lote" : money(L.enLotes)} sub={`${L.lotesConDato} de ${L.lotes} lotes traen transporte`} />
          <Caja titulo="Diferencia sin cargar a ningún lote" valor={sinCifra ? "—" : money(L.diferencia)} />
        </div>
        {sinCifra ? <div style={{ fontSize: 12, color: C.slate }}>Los lotes de este periodo no traen el transporte por prenda: la fila queda solo con el gasto de Busint. Se escribe en Contabilidad → Dado por Cumplido (campo «Transporte»).</div> : null}
        <label style={{ display: "block", fontSize: 12.5, margin: "4px 0", cursor: "pointer" }}><input type="radio" name="loteDif" checked={!loteSuma} onChange={() => onLoteSuma(false)} /> No sumar nada (todo va en los lotes)</label>
        <label style={{ display: "block", fontSize: 12.5, margin: "4px 0", cursor: sinCifra ? "default" : "pointer", opacity: sinCifra ? 0.55 : 1 }}><input type="radio" name="loteDif" disabled={sinCifra} checked={loteSuma && !sinCifra} onChange={() => onLoteSuma(true)} /> Sumar la diferencia{sinCifra ? "" : ` (${money(Math.max(0, L.diferencia))})`} a esta bolita, solo en este periodo</label>
        {loteSuma && !sinCifra ? <div style={{ fontSize: 11.5, color: C.slate }}>La diferencia suma a «Este periodo» ({money(b.extraLote)}); no entra al promedio porque los lotes de meses anteriores no se leen aquí.</div> : null}
      </div>
    );
  }
  const ayuda = esResto
    ? "Aquí están los gastos que todavía no caben en una bolita (y lo que dejaste fuera). Elige a qué bolita va cada uno en «Va en la bolita»."
    : id === "impuestos" ? "Solo cuentan ICA y retención en la fuente; predial, vehículos y demás quedan fuera con su motivo. Tu contador debe confirmar que la retención en la fuente sea costo de la operación y no un anticipo del impuesto de renta; no soy contador."
      : id === "transporte_urbano" ? "El transporte de tela e insumos va en el costo del lote: no suma aquí, se compara en el cuadro amarillo."
        : "";
  const resumenCajas = b ? (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
      <Caja titulo={`Cuenta este periodo (${mesTxt})`} valor={money(b.actual)} />
      <Caja titulo="Promedio mensual" valor={money(b.base)} sub={b.baseOrigen} />
      <Caja titulo="Tarifa por prenda" valor={money(b.porPrenda)} sub={`prendas: ${fmt(resumen.prendasBase)} (${resumen.prendasOrigen})`} />
    </div>
  ) : null;
  return {
    titulo: esResto ? `Resto de gastos — ${mesTxt}` : `${b?.ico || ""} ${b?.nombre || ""} — ${mesTxt}`,
    sub: <span>{esResto ? "Gastos que aún no están en ninguna bolita." : "Conceptos de Busint (y del Excel) que van a esta bolita; el promedio sale de los últimos 3 meses cerrados con gastos guardados."}{resumenCajas}</span>,
    total: money(esResto ? resumen.restoActual : b?.actual || 0),
    columnas, filas, nombreExcel: `Bolita_${id}_${ym}`, vacio: "Ningún gasto va en esta bolita todavía. Cámbialo desde «Resto de gastos».", onClose: cerrar,
    nota: <div>{cruce}{lote}{ayuda ? <div style={{ marginBottom: 6 }}>{ayuda}</div> : null}<div>Lo que eliges en «Va en la bolita» se guarda y vale para todos los meses. Una línea cuenta solo si cuenta en «Gastos del mes»; las apagadas se ven tachadas. {mesesConDatoTxt}</div></div>,
  };
}

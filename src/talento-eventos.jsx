import { useState, useEffect, useMemo } from "react";
import { collection, onSnapshot, doc, setDoc, updateDoc, deleteField } from "firebase/firestore";
import { MESES_CORTOS, COL_GASTOS_TALENTO, COL_PRESUPUESTO_TALENTO, TODOS, armarSerie, idPresupuesto } from "./talento-gastos-calculo";
import {
  COL_EVENTOS_TALENTO, TIPO_FIJO, TIPO_PERSONA, COLORES_EVENTO, numeroEntero, totalEvento, valorDelAnio, eventosDelAnio, presupuestoPorMes,
  gastoDeEvento, filaComparacion, facturasParaEvento, copiarEventosDeAnio, anioConEventos, nombreVacio,
} from "./talento-eventos-calculo";

// Presupuesto por eventos (2026-12-29, a pedido de Fredy). Nómina → Personal → Gastos de Talento Humano → «Por eventos».
// El presupuesto del año siguiente se arma evento por evento (mes + valor fijo o por persona × personas activas); el mes es la suma de sus eventos.
// La factura de Busint se le carga a un evento desde el panel del evento (campo eventoId en nomina_talento_gastos) y alimenta «Comparar con años anteriores».
const C = {
  ink: "#1A1A2E", slate: "#5A5A7A", border: "#E8E2DB", canvas: "#F7F4F0", white: "#FFFFFF", soft: "#FBF9F6",
  red: "#D9483A", redBg: "#FDF0EE", amber: "#B26B0F", amberBg: "#FDF5E6", green: "#2D9E6B", greenBg: "#EBF7F2",
  violet: "#7B5EA7", violetOsc: "#5E4388", violetBg: "#F1ECF7", ghost: "#D9D3E6",
};
const campo = { height: 34, padding: "0 10px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 13, background: C.white, color: C.ink, boxSizing: "border-box", fontFamily: "inherit" };
const boton = (tipo) => ({ height: 34, padding: "0 14px", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", border: tipo ? "none" : `1px solid ${C.border}`, background: tipo === "pri" ? C.ink : tipo === "vio" ? C.violet : C.white, color: tipo ? C.white : C.ink });
const th = { padding: "9px 12px", fontSize: 11, fontWeight: 800, color: C.slate, textTransform: "uppercase", letterSpacing: 0.4, textAlign: "right", whiteSpace: "nowrap" };
const td = { padding: "10px 12px", fontSize: 13, fontWeight: 700, color: C.ink, textAlign: "right", borderTop: `1px solid ${C.border}`, whiteSpace: "nowrap" };
const f0 = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const f1 = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pesos = (n) => `$ ${f0.format(Math.round(n || 0))}`;
const millones = (n) => `$ ${f1.format((n || 0) / 1e6)} M`;
const corto = (v) => (v >= 1e6 ? `${f1.format(v / 1e6)} M` : v >= 1e3 ? `${f0.format(Math.round(v / 1e3))} mil` : String(Math.round(v)));
const pct = (n) => `${n > 0 ? "+" : ""}${f0.format(n)} %`;
const fmtFecha = (iso) => (iso ? String(iso).split("-").reverse().join("/") : "");
const uid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
const colorDeEvento = (id) => COLORES_EVENTO[[...String(id)].reduce((s, ch) => s + ch.charCodeAt(0), 0) % COLORES_EVENTO.length];

function useColeccion(db, nombre) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!db) return undefined;
    return onSnapshot(
      collection(db, nombre),
      (s) => { setError(""); setLista(s.docs.map((x) => ({ ...x.data(), id: x.id }))); },
      (e) => { setError(e?.message || "No se pudo leer la información."); setLista([]); }
    );
  }, [db, nombre]);
  return { lista, error };
}

// ─── Gráfica: presupuesto del año por mes contra lo gastado el año en curso ───
function GraficaPresupuesto({ meses, real, eventos, anioPres, anioActual }) {
  const W = 960, H = 170, bw = 34, paso = W / 12, base = H + 16;
  const mx = Math.max(1, ...meses, ...real.map((v) => v || 0));
  return (
    <svg viewBox={`0 0 ${W} ${H + 58}`} role="img" aria-label={`Presupuesto ${anioPres} por mes contra lo gastado en ${anioActual}`} style={{ width: "100%", height: "auto", display: "block" }}>
      {[0.5, 1].map((f) => <line key={f} x1="0" x2={W} y1={base - H * 0.92 * f} y2={base - H * 0.92 * f} stroke={C.border} strokeDasharray="3 4" />)}
      <line x1="0" x2={W} y1={base} y2={base} stroke={C.ghost} />
      {MESES_CORTOS.map((m, i) => {
        const x = i * paso + paso / 2 - bw / 2;
        const hp = (meses[i] / mx) * H * 0.92;
        const hr = ((real[i] || 0) / mx) * H * 0.92;
        const delMes = eventos.filter((e) => e.mes === i);
        return (
          <g key={m}>
            {real[i] > 0 && <rect x={x - 4} y={base - hr} width={bw + 8} height={hr} rx="4" fill={C.ghost} opacity="0.55"><title>{`${m}: gastado en ${anioActual} ${pesos(real[i])}`}</title></rect>}
            {meses[i] > 0 && (
              <g>
                <rect x={x} y={base - hp} width={bw} height={hp} rx="4" fill={C.violet}><title>{`${m}: presupuesto ${anioPres} ${pesos(meses[i])}`}</title></rect>
                <text x={x + bw / 2} y={base - hp - 6} textAnchor="middle" fontSize="12" fontWeight="800" fill={C.ink}>{f1.format(meses[i] / 1e6)} M</text>
              </g>
            )}
            <text x={x + bw / 2} y={base + 17} textAnchor="middle" fontSize="12" fontWeight="700" fill={C.slate}>{m}</text>
            {delMes.slice(0, 4).map((e, k) => (
              <circle key={e.id} cx={x + bw / 2 + (k - (Math.min(delMes.length, 4) - 1) / 2) * 12} cy={base + 33} r="4.5" fill={colorDeEvento(e.id)}><title>{e.nombre}</title></circle>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

// ─── «Evolución 2023 → 2027» de cada evento ───
function EvolucionEvento({ celdas, anioPres, valorPres, seleccion }) {
  const W = 260, H = 54, bw = 34, PX = 14, top = 16;
  const gap = (W - 2 * PX - bw * (celdas.length + 1)) / celdas.length;
  const todos = [...celdas.filter((c) => !c.atipico).map((c) => c.valor), valorPres];
  const mx = Math.max(1, ...todos);
  const barras = [...celdas.map((c) => ({ ...c, pres: false })), { anio: anioPres, valor: valorPres, pres: true, atipico: false, exacto: true }];
  const pts = [];
  return (
    <svg viewBox={`0 0 ${W} ${H + top + 18}`} width="260" height={H + top + 18} role="img" aria-label="Evolución del gasto por año" style={{ display: "block" }}>
      <defs>
        <pattern id="rayado" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="#E85D4A" /><rect x="3" width="3" height="6" fill="#F3A79D" /></pattern>
      </defs>
      <line x1="4" x2={W - 4} y1={top + H} y2={top + H} stroke="#E6E0F0" />
      {barras.map((b, k) => {
        const x = PX + k * (bw + gap);
        const hh = b.atipico ? H : Math.max(b.valor > 0 ? 3 : 0, (b.valor / mx) * H);
        const y = top + H - hh;
        const activo = b.pres || seleccion.includes(b.anio);
        if (b.valor > 0 && !b.atipico) pts.push([x + bw / 2, y]);
        const titulo = b.pres ? `${b.anio} · presupuesto ${pesos(b.valor)}` : b.atipico ? `${b.anio} · ${pesos(b.valor)} (dato atípico, no entra en el promedio)` : b.valor ? `${b.anio} · gastó ${pesos(b.valor)}${b.exacto ? "" : " (total del mes, aproximado)"}` : `${b.anio} · sin gasto`;
        return (
          <g key={b.anio}>
            {b.valor > 0 ? (
              <g>
                <rect x={x} y={y} width={bw} height={hh} rx="4" fill={b.atipico ? "url(#rayado)" : b.pres ? C.violet : activo ? "#C9BFE0" : "#E8E3F2"}><title>{titulo}</title></rect>
                <text x={x + bw / 2} y={y - 3} textAnchor="middle" fontSize="11" fontWeight={b.pres ? 700 : 500} fill={b.atipico ? "#E85D4A" : b.pres ? C.violetOsc : C.slate}>{b.atipico ? "⚠" : corto(b.valor)}</text>
              </g>
            ) : <text x={x + bw / 2} y={top + H - 4} textAnchor="middle" fontSize="10" fill="#B8B3C6"><title>{titulo}</title>—</text>}
            <text x={x + bw / 2} y={top + H + 14} textAnchor="middle" fontSize="11" fontWeight={b.pres ? 700 : 400} fill={b.pres ? C.violetOsc : C.slate}>{b.pres ? String(b.anio) : `'${String(b.anio).slice(2)}`}</text>
          </g>
        );
      })}
      {pts.length > 1 && <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={C.violet} strokeWidth="1.4" strokeDasharray="3 3" opacity="0.55" pointerEvents="none" />}
    </svg>
  );
}

// ─── Panel «Crear / editar evento» con sus facturas ───
function PanelEvento({ db, panel, gastos, anioPres, personas, currentUser, onCerrar, onGuardado }) {
  const [b, setB] = useState(panel.borrador);
  const [marcadas, setMarcadas] = useState(panel.marcadas);
  const [todas, setTodas] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const candidatas = useMemo(() => facturasParaEvento({ evento: { id: panel.id, mes: b.mes }, gastos }), [panel.id, b.mes, gastos]);
  const delMes = candidatas.filter((g) => g.sugerida || g.propia);
  const mostrar = todas ? candidatas : delMes;
  const totalMarcado = candidatas.filter((g) => marcadas[g.id]).reduce((s, g) => s + (Number(g.monto) || 0), 0);
  const nMarcadas = candidatas.filter((g) => marcadas[g.id]).length;

  async function guardar() {
    if (nombreVacio(b.nombre)) { setError("Ponle un nombre al evento."); return; }
    setGuardando(true);
    setError("");
    try {
      const id = panel.id || uid();
      const ahora = new Date().toISOString();
      const usuario = currentUser?.name || currentUser?.username || "";
      await setDoc(doc(db, COL_EVENTOS_TALENTO, id), {
        id, nombre: String(b.nombre).trim(), mes: Number(b.mes), notas: String(b.notas || "").trim(),
        valores: { [String(anioPres)]: { tipo: b.tipo, valor: numeroEntero(b.valor) } },
        ...(panel.id ? {} : { creadoPor: usuario, creadoEn: ahora }), actualizadoPor: usuario, actualizadoEn: ahora,
      }, { merge: true });
      const cambios = [];
      candidatas.forEach((g) => {
        if (marcadas[g.id] && g.eventoId !== id) cambios.push(setDoc(doc(db, COL_GASTOS_TALENTO, g.id), { eventoId: id }, { merge: true }));
        if (!marcadas[g.id] && g.eventoId === id) cambios.push(updateDoc(doc(db, COL_GASTOS_TALENTO, g.id), { eventoId: deleteField() }));
      });
      for (let i = 0; i < cambios.length; i += 20) await Promise.all(cambios.slice(i, i + 20));
      onGuardado(id);
    } catch (err) {
      setError(`No se pudo guardar: ${err?.message || String(err)}`);
      setGuardando(false);
    }
  }
  const etiqueta = { display: "block", fontSize: 11, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase", color: C.slate, marginBottom: 5 };
  return (
    <>
      <div onClick={onCerrar} style={{ position: "fixed", inset: 0, background: "rgba(26,26,46,.35)", zIndex: 1000 }} />
      <aside role="dialog" aria-modal="true" aria-label={panel.id ? "Editar evento" : "Crear evento"} style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: "min(470px,100%)", background: C.white, zIndex: 1001, overflowY: "auto", padding: 22, boxShadow: "-8px 0 30px rgba(26,26,46,.18)", boxSizing: "border-box" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 900, color: C.ink }}>{panel.id ? "Editar evento" : "Crear evento"}</div>
            <div style={{ fontSize: 12.5, color: C.slate }}>Lo creas una vez y queda en tu lista para cada año.</div>
          </div>
          <button onClick={onCerrar} aria-label="Cerrar" style={{ ...boton(), width: 36, padding: 0 }}>✕</button>
        </div>
        <div style={{ marginTop: 16 }}>
          <label style={etiqueta} htmlFor="ev-nombre">Nombre del evento</label>
          <input id="ev-nombre" value={b.nombre} onChange={(e) => setB({ ...b, nombre: e.target.value })} placeholder="Ej.: Día de la Secretaria" style={{ ...campo, width: "100%" }} />
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 14 }}>
          <div>
            <label style={etiqueta} htmlFor="ev-mes">Mes</label>
            <select id="ev-mes" value={b.mes} onChange={(e) => setB({ ...b, mes: Number(e.target.value) })} style={campo}>{MESES_CORTOS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
          </div>
          <div>
            <span style={etiqueta}>Cómo se calcula</span>
            <span style={{ display: "inline-flex", background: C.soft, borderRadius: 8, padding: 3, border: `1px solid ${C.border}` }}>
              {[[TIPO_FIJO, "Valor fijo"], [TIPO_PERSONA, "Por persona"]].map(([t, n]) => (
                <button key={t} onClick={() => setB({ ...b, tipo: t })} aria-pressed={b.tipo === t} style={{ border: "none", borderRadius: 6, padding: "5px 12px", fontWeight: 700, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit", background: b.tipo === t ? C.white : "transparent", color: b.tipo === t ? C.ink : C.slate, boxShadow: b.tipo === t ? "0 1px 3px rgba(0,0,0,.12)" : "none" }}>{n}</button>
              ))}
            </span>
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <label style={etiqueta} htmlFor="ev-valor">Valor para {anioPres}</label>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input id="ev-valor" inputMode="numeric" value={f0.format(numeroEntero(b.valor))} onChange={(e) => setB({ ...b, valor: numeroEntero(e.target.value) })} style={{ ...campo, width: 170, fontSize: 16, fontWeight: 800 }} />
            <span style={{ fontSize: 12.5, color: C.slate }}>{b.tipo === TIPO_PERSONA ? `por persona × ${personas} activas = ${pesos(numeroEntero(b.valor) * personas)}` : "en total"}</span>
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <label style={etiqueta} htmlFor="ev-notas">Notas</label>
          <textarea id="ev-notas" value={b.notas} onChange={(e) => setB({ ...b, notas: e.target.value })} rows={2} placeholder="Quién lo organiza, qué incluye…" style={{ ...campo, height: "auto", padding: "8px 10px", width: "100%" }} />
        </div>
        <div style={{ marginTop: 16 }}>
          <span style={etiqueta}>¿Qué facturas fueron de este evento?</span>
          <div style={{ fontSize: 12, color: C.slate, marginBottom: 6 }}>Facturas de Busint ya cargadas que no tienen evento. Salen primero las del mes del evento; marca las que sí. Así el evento queda con su historial y se puede comparar con otros años.</div>
          {!candidatas.length && <div style={{ fontSize: 12.5, color: C.slate, padding: "10px 0" }}>No hay facturas sin evento. Se traen con «📥 Traer de Busint».</div>}
          {mostrar.map((g) => (
            <label key={g.id} style={{ display: "flex", gap: 9, alignItems: "flex-start", padding: "8px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12.5, cursor: "pointer" }}>
              <input type="checkbox" checked={!!marcadas[g.id]} onChange={(e) => setMarcadas((m) => ({ ...m, [g.id]: e.target.checked }))} style={{ marginTop: 2 }} />
              <span style={{ flex: 1 }}>
                <b>{fmtFecha(g.fecha)}</b> · {pesos(g.monto)}<br />
                <span style={{ color: C.slate }}>{g.item}{g.proveedor ? ` · ${g.proveedor}` : ""}{g.numeroFactura ? ` · Fact. ${g.numeroFactura}` : ""}</span>
              </span>
            </label>
          ))}
          {!todas && candidatas.length > delMes.length && <button onClick={() => setTodas(true)} style={{ ...boton(), marginTop: 8 }}>Ver las otras {candidatas.length - delMes.length} facturas sin evento</button>}
          {nMarcadas > 0 && <div style={{ marginTop: 10, background: C.greenBg, border: "1px solid #BFE5D3", color: "#1d6e4b", borderRadius: 10, padding: "8px 11px", fontSize: 12.5 }}>{nMarcadas} factura(s) marcada(s) por {pesos(totalMarcado)}. Quedan cargadas a este evento.</div>}
        </div>
        {error && <div style={{ marginTop: 12, background: C.redBg, color: C.red, borderRadius: 8, padding: "8px 12px", fontSize: 13 }}>⚠ {error}</div>}
        <div style={{ marginTop: 18, display: "flex", gap: 8 }}>
          <button onClick={guardar} disabled={guardando} style={{ ...boton("pri"), height: 38, padding: "0 20px", opacity: guardando ? 0.6 : 1 }}>{guardando ? "Guardando…" : panel.id ? "Guardar evento" : "Crear evento"}</button>
          <button onClick={onCerrar} style={{ ...boton(), height: 38 }}>Cancelar</button>
        </div>
      </aside>
    </>
  );
}

// ─── Pantalla ───
export default function PresupuestoEventosView({ db, gastos, trabajadores, currentUser, hoy, onTraer }) {
  const { lista: eventosRaw, error: errEventos } = useColeccion(db, COL_EVENTOS_TALENTO);
  const { lista: presRaw } = useColeccion(db, COL_PRESUPUESTO_TALENTO);
  const eventos = useMemo(() => eventosRaw || [], [eventosRaw]);
  const serie = useMemo(() => armarSerie({ gastos, item: TODOS, hoy }), [gastos, hoy]);
  const anioPres = serie.anioPres;
  const anioActual = serie.anioActual;
  const personas = useMemo(() => (trabajadores || []).filter((t) => t.activo).length, [trabajadores]);
  const [vista, setVista] = useState("presupuesto");
  const [cambios, setCambios] = useState({});
  const [panel, setPanel] = useState(null);
  const [quitar, setQuitar] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [confirmaReemplazo, setConfirmaReemplazo] = useState(false);
  const [copiar, setCopiar] = useState(null);
  const [aniosSel, setAniosSel] = useState(null);

  // Eventos del año con los cambios que aún no se guardan encima
  const eventosVista = useMemo(() => eventos.map((e) => {
    const c = cambios[e.id];
    if (!c) return e;
    const v = valorDelAnio(e, anioPres) || { tipo: TIPO_FIJO, valor: 0 };
    return { ...e, nombre: c.nombre ?? e.nombre, mes: c.mes ?? e.mes, valores: { ...(e.valores || {}), [String(anioPres)]: { tipo: c.tipo ?? v.tipo, valor: c.valor ?? v.valor } } };
  }), [eventos, cambios, anioPres]);
  const delAnio = useMemo(() => eventosDelAnio(eventosVista, anioPres), [eventosVista, anioPres]);
  const meses = useMemo(() => presupuestoPorMes(eventosVista, anioPres, personas), [eventosVista, anioPres, personas]);
  const total = meses.reduce((s, v) => s + v, 0);
  const real = serie.real[anioActual] || Array(12).fill(0);
  const realTotal = serie.totales[anioActual] || 0;
  const delta = realTotal > 0 ? (total / realTotal - 1) * 100 : null;
  const mesFuerte = meses.reduce((best, v, i) => (v > meses[best] ? i : best), 0);
  const mesesSin = meses.map((v, i) => (v === 0 ? MESES_CORTOS[i] : null)).filter(Boolean);
  const presGuardado = useMemo(() => (presRaw || []).find((p) => p.id === idPresupuesto(anioPres, TODOS)) || null, [presRaw, anioPres]);
  const sinEvento = useMemo(() => gastos.filter((g) => !g.eventoId).length, [gastos]);
  const hayCambios = Object.keys(cambios).length > 0;
  const aniosCompara = serie.anios;
  const seleccion = aniosSel || aniosCompara.slice(-3);
  const aniosOtros = anioConEventos(eventos).filter((a) => a !== anioPres);
  useEffect(() => { setConfirmaReemplazo(false); }, [cambios, eventos]);

  function cambiar(id, parcial) { setCambios((c) => ({ ...c, [id]: { ...(c[id] || {}), ...parcial } })); setAviso(""); }
  function abrirNuevo() {
    setPanel({ id: null, borrador: { nombre: "", mes: 3, tipo: TIPO_FIJO, valor: 0, notas: "" }, marcadas: {} });
  }
  function abrirEditar(e) {
    const v = valorDelAnio(e, anioPres) || { tipo: TIPO_FIJO, valor: 0 };
    const marcadas = {};
    gastos.forEach((g) => { if (g.eventoId === e.id) marcadas[g.id] = true; });
    setPanel({ id: e.id, borrador: { nombre: e.nombre, mes: e.mes, tipo: v.tipo, valor: v.valor, notas: e.notas || "" }, marcadas });
  }
  async function quitarDelAnio(id) {
    try { await updateDoc(doc(db, COL_EVENTOS_TALENTO, id), { [`valores.${anioPres}`]: deleteField() }); setCambios((c) => { const n = { ...c }; delete n[id]; return n; }); }
    catch (err) { setAviso(`⚠ No se pudo quitar: ${err?.message || String(err)}`); }
    setQuitar("");
  }
  async function copiarDeAnio() {
    try {
      const nuevos = copiarEventosDeAnio({ eventos, desde: copiar.desde, hasta: anioPres, ajuste: copiar.ajuste });
      await Promise.all(nuevos.map((e) => setDoc(doc(db, COL_EVENTOS_TALENTO, e.id), { valores: e.valores, actualizadoEn: new Date().toISOString() }, { merge: true })));
      setAviso(`✓ ${nuevos.length} evento(s) copiado(s) de ${copiar.desde}.`);
      setCopiar(null);
    } catch (err) { setAviso(`⚠ No se pudo copiar: ${err?.message || String(err)}`); }
  }
  async function guardarPresupuesto() {
    if (presGuardado && presGuardado.modo !== "eventos" && !confirmaReemplazo) { setConfirmaReemplazo(true); return; }
    setGuardando(true);
    setAviso("");
    try {
      const ahora = new Date().toISOString();
      const usuario = currentUser?.name || currentUser?.username || "";
      await Promise.all(Object.keys(cambios).map((id) => {
        const e = eventosVista.find((x) => x.id === id);
        if (!e) return Promise.resolve();
        return setDoc(doc(db, COL_EVENTOS_TALENTO, id), { nombre: e.nombre, mes: e.mes, valores: { [String(anioPres)]: valorDelAnio(e, anioPres) }, actualizadoPor: usuario, actualizadoEn: ahora }, { merge: true });
      }));
      const idPres = idPresupuesto(anioPres, TODOS);
      await setDoc(doc(db, COL_PRESUPUESTO_TALENTO, idPres), {
        id: idPres, anio: anioPres, itemClave: TODOS, item: "Todos los ítems", meses, total, modo: "eventos", personas,
        ...(presGuardado && presGuardado.modo !== "eventos" ? { anteriorMesPorMes: { meses: presGuardado.meses || [], total: presGuardado.total || 0, actualizadoPor: presGuardado.actualizadoPor || "", actualizadoEn: presGuardado.actualizadoEn || "" } } : presGuardado?.anteriorMesPorMes ? { anteriorMesPorMes: presGuardado.anteriorMesPorMes } : {}),
        actualizadoPor: usuario, actualizadoEn: ahora,
      });
      setCambios({});
      setConfirmaReemplazo(false);
      setAviso(`✓ Presupuesto ${anioPres} guardado por eventos: ${pesos(total)}.`);
    } catch (err) {
      setAviso(`⚠ No se pudo guardar: ${err?.message || String(err)}`);
    } finally {
      setGuardando(false);
    }
  }

  const pestana = (id, texto) => (
    <button key={id} onClick={() => setVista(id)} aria-pressed={vista === id} style={{ border: `1px solid ${vista === id ? C.ink : C.border}`, background: vista === id ? C.ink : C.white, color: vista === id ? C.white : C.slate, borderRadius: 999, padding: "7px 16px", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>{texto}</button>
  );
  const chip = { fontSize: 12, fontWeight: 700, borderRadius: 999, padding: "4px 11px", background: C.violetBg, color: C.violetOsc };

  return (
    <div>
      {errEventos && <div style={{ background: C.redBg, color: C.red, borderRadius: 8, padding: "8px 12px", fontSize: 13, marginBottom: 12 }}>⚠ {errEventos}</div>}
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {pestana("presupuesto", `Presupuesto ${anioPres}`)}
        {pestana("comparar", "Comparar con años anteriores")}
      </div>

      {eventosRaw === null ? <div style={{ padding: 20, color: C.slate, fontSize: 13 }}>Cargando…</div> : vista === "presupuesto" ? (
        <>
          <section aria-label="Resumen" style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 18, padding: "18px 22px", marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: C.slate }}>Presupuesto {anioPres}</div>
                <div style={{ fontSize: 36, fontWeight: 900, color: C.ink, letterSpacing: "-0.02em" }}>{pesos(total)}</div>
                <div style={{ display: "flex", gap: 14, fontSize: 12, color: C.slate, marginTop: 2 }}>
                  <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: C.ghost, marginRight: 5 }} />{anioActual} real</span>
                  <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: C.violet, marginRight: 5 }} />{anioPres} presupuesto</span>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                {delta !== null && <span style={{ ...chip, background: delta > 0 ? C.redBg : C.greenBg, color: delta > 0 ? C.red : C.green }}>{delta > 0 ? "▲" : "▼"} {pct(delta)} contra {anioActual}</span>}
                <span style={chip}>{delAnio.length} evento(s){delAnio.length > 0 ? ` · ${mesesSin.length} mes(es) sin evento` : ""}</span>
                <span style={chip}>Gastado en {anioActual}: {pesos(realTotal)}</span>
                {delAnio.length > 0 && <span style={chip}>Mes más fuerte: {MESES_CORTOS[mesFuerte]}</span>}
              </div>
            </div>
            <GraficaPresupuesto meses={meses} real={real} eventos={delAnio} anioPres={anioPres} anioActual={anioActual} />
          </section>

          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center", margin: "6px 0 10px" }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 900, color: C.ink }}>Eventos de {anioPres}</div>
              <div style={{ fontSize: 12, color: C.slate }}>El mes se calcula solo sumando sus eventos. «Por persona» multiplica por las {personas} personas activas.{sinEvento > 0 ? ` Hay ${sinEvento} factura(s) cargada(s) sin evento.` : ""}</div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button onClick={abrirNuevo} style={boton("vio")}>＋ Crear evento</button>
              <button onClick={() => setCopiar(copiar ? null : { desde: aniosOtros[aniosOtros.length - 1] || anioActual, ajuste: 0 })} disabled={!aniosOtros.length} title={aniosOtros.length ? "" : "Todavía no hay eventos de otro año"} style={{ ...boton(), opacity: aniosOtros.length ? 1 : 0.5 }}>📋 Copiar eventos de otro año</button>
              <button onClick={onTraer} style={boton()}>📥 Traer de Busint</button>
            </div>
          </div>
          {copiar && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", background: C.soft, border: `1px dashed ${C.border}`, borderRadius: 12, padding: "12px 14px", marginBottom: 12 }}>
              <div><div style={{ fontSize: 11, fontWeight: 800, color: C.slate, marginBottom: 3 }}>COPIAR DE</div><select value={copiar.desde} onChange={(e) => setCopiar({ ...copiar, desde: Number(e.target.value) })} style={campo} aria-label="Copiar eventos de">{aniosOtros.map((a) => <option key={a} value={a}>{a}</option>)}</select></div>
              <div><div style={{ fontSize: 11, fontWeight: 800, color: C.slate, marginBottom: 3 }}>AJUSTE %</div><input type="number" step="0.5" value={copiar.ajuste} onChange={(e) => setCopiar({ ...copiar, ajuste: e.target.value })} style={{ ...campo, width: 80 }} aria-label="Ajuste en porcentaje" /></div>
              <button onClick={copiarDeAnio} style={boton("vio")}>Copiar eventos</button>
              <span style={{ fontSize: 12, color: C.slate }}>Solo trae los eventos que {anioPres} todavía no tiene.</span>
            </div>
          )}

          {!delAnio.length ? (
            <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 16, padding: "30px 24px", textAlign: "center" }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: C.ink, marginBottom: 6 }}>Todavía no hay eventos para {anioPres}</div>
              <div style={{ fontSize: 13.5, color: C.slate, maxWidth: 540, margin: "0 auto 14px" }}>Crea los eventos del año (Día de la Madre, Amor y Amistad, Novena…) con su mes y su valor. El presupuesto de cada mes sale de sumarlos y lo ves contra lo que se gastó en {anioActual}.</div>
              <button onClick={abrirNuevo} style={boton("vio")}>＋ Crear el primer evento</button>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 12 }}>
              {delAnio.map((e) => {
                const v = valorDelAnio(e, anioPres);
                const tot = totalEvento(v, personas);
                const ref = gastoDeEvento({ evento: e, anio: anioActual, gastos });
                const nFact = gastos.filter((g) => g.eventoId === e.id).length;
                return (
                  <article key={e.id} style={{ background: C.white, border: `1px solid ${cambios[e.id] ? C.violet : C.border}`, borderRadius: 16, padding: "14px 16px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <i style={{ width: 10, height: 10, borderRadius: 99, background: colorDeEvento(e.id), flex: "none" }} />
                      <input value={e.nombre} onChange={(ev) => cambiar(e.id, { nombre: ev.target.value })} aria-label="Nombre del evento" style={{ ...campo, flex: 1, minWidth: 0, border: "1px solid transparent", fontWeight: 800, fontSize: 14, padding: "0 4px" }} />
                      {quitar === e.id
                        ? <button onClick={() => quitarDelAnio(e.id)} style={{ ...boton(), height: 28, color: C.red, padding: "0 8px" }}>¿Quitar de {anioPres}?</button>
                        : <button onClick={() => setQuitar(e.id)} aria-label={`Quitar ${e.nombre} de ${anioPres}`} style={{ border: "none", background: "none", color: C.slate, cursor: "pointer", fontSize: 15 }}>✕</button>}
                    </div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
                      <select value={e.mes} onChange={(ev) => cambiar(e.id, { mes: Number(ev.target.value) })} aria-label="Mes del evento" style={campo}>{MESES_CORTOS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
                      <span style={{ display: "inline-flex", background: C.soft, borderRadius: 8, padding: 3, border: `1px solid ${C.border}` }}>
                        {[[TIPO_FIJO, "Valor fijo"], [TIPO_PERSONA, "Por persona"]].map(([t, n]) => (
                          <button key={t} onClick={() => cambiar(e.id, { tipo: t })} aria-pressed={v.tipo === t} style={{ border: "none", borderRadius: 6, padding: "4px 10px", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "inherit", background: v.tipo === t ? C.white : "transparent", color: v.tipo === t ? C.ink : C.slate, boxShadow: v.tipo === t ? "0 1px 3px rgba(0,0,0,.12)" : "none" }}>{n}</button>
                        ))}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 10 }}>
                      <input inputMode="numeric" value={f0.format(Number(v.valor) || 0)} onChange={(ev) => cambiar(e.id, { valor: numeroEntero(ev.target.value) })} aria-label={`Valor de ${e.nombre}`} style={{ ...campo, width: 140, fontSize: 18, fontWeight: 900, textAlign: "right" }} />
                      <span style={{ fontSize: 12.5, color: C.slate }}>{v.tipo === TIPO_PERSONA ? "por persona" : "en total"}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: C.slate, marginTop: 4 }}>{v.tipo === TIPO_PERSONA ? `× ${personas} personas activas = ` : ""}<b style={{ color: C.ink }}>{pesos(tot)}</b> para el evento</div>
                    <div style={{ background: C.soft, borderRadius: 8, padding: "6px 10px", fontSize: 12, color: C.slate, marginTop: 10 }}>
                      {ref.valor > 0 ? <>En {MESES_CORTOS[e.mes]} de {anioActual} se gastó <b style={{ color: C.ink }}>{pesos(ref.valor)}</b>{ref.exacto ? " (con sus facturas)" : " (total del mes)"}</> : `En ${MESES_CORTOS[e.mes]} de ${anioActual} no hubo gasto`}
                    </div>
                    <button onClick={() => abrirEditar(e)} style={{ ...boton(), height: 28, marginTop: 10, fontSize: 12 }}>{nFact ? `🧾 ${nFact} factura(s) · ver o cambiar` : "🧾 Asignar facturas"}</button>
                  </article>
                );
              })}
              <button onClick={abrirNuevo} style={{ border: `2px dashed ${C.ghost}`, background: "transparent", borderRadius: 16, minHeight: 150, color: C.violet, fontWeight: 800, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>＋ Agregar evento</button>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
            <span style={{ fontSize: 12, color: C.slate }}>{presGuardado ? `Guardado: ${pesos(presGuardado.total)}${presGuardado.modo === "eventos" ? " (por eventos)" : " (mes por mes)"}.` : "Todavía no se ha guardado el presupuesto."} Al guardar, el total alimenta la tarjeta de Mi Día de Talento Humano.</span>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {hayCambios && <span style={{ fontSize: 12, fontWeight: 800, color: C.amber, background: C.amberBg, borderRadius: 999, padding: "3px 11px" }}>cambios sin guardar</span>}
              <button onClick={guardarPresupuesto} disabled={guardando || !delAnio.length} style={{ ...boton("pri"), opacity: guardando || !delAnio.length ? 0.5 : 1 }}>{guardando ? "Guardando…" : confirmaReemplazo ? "Sí, reemplazar el mes por mes" : `Guardar presupuesto ${anioPres}`}</button>
            </div>
          </div>
          {confirmaReemplazo && presGuardado && <div style={{ marginTop: 10, background: C.amberBg, color: C.amber, borderRadius: 8, padding: "9px 12px", fontSize: 13 }}>Ya hay un presupuesto {anioPres} guardado mes por mes por {pesos(presGuardado.total)}. Si sigues, el de eventos lo reemplaza (el anterior queda copiado dentro del mismo registro).</div>}
          {aviso && <div style={{ marginTop: 10, fontSize: 13, fontWeight: 600, borderRadius: 8, padding: "8px 12px", background: aviso.startsWith("✓") ? C.greenBg : C.redBg, color: aviso.startsWith("✓") ? C.green : C.red }}>{aviso}</div>}
        </>
      ) : (
        <section aria-label="Comparar con años anteriores" style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 18, padding: "18px 20px" }}>
          <div style={{ fontSize: 16, fontWeight: 900, color: C.ink }}>Cada evento contra los años anteriores</div>
          <div style={{ fontSize: 12.5, color: C.slate, marginBottom: 10 }}>Lo gastado por evento en cada año y lo que presupuestas para {anioPres}. Si marcaste las facturas del evento el dato es exacto; si no, se toma el total del mes (aproximado).</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12, alignItems: "center" }}>
            {aniosCompara.map((a) => {
              const on = seleccion.includes(a);
              return <button key={a} onClick={() => setAniosSel(on ? seleccion.filter((x) => x !== a) : [...seleccion, a].sort())} aria-pressed={on} style={{ border: `1px solid ${on ? "#CFC3E3" : C.border}`, background: on ? C.violetBg : C.white, color: on ? C.violetOsc : C.slate, borderRadius: 999, padding: "4px 13px", fontWeight: 700, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>{a}</button>;
            })}
            <span style={{ border: `1px dashed ${C.border}`, borderRadius: 999, padding: "4px 13px", fontWeight: 700, fontSize: 12.5, color: C.slate }}>{anioPres} = tu presupuesto</span>
          </div>
          {!eventosVista.length ? <div style={{ padding: 20, color: C.slate, fontSize: 13.5 }}>Todavía no hay eventos. Créalos en la pestaña «Presupuesto {anioPres}».</div> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
                <thead>
                  <tr>
                    <th style={{ ...th, textAlign: "left" }}>Evento</th><th style={{ ...th, textAlign: "left" }}>Origen del dato</th>
                    {aniosCompara.filter((a) => seleccion.includes(a)).map((a) => <th key={a} style={th}>{a}</th>)}
                    <th style={{ ...th, textAlign: "left" }}>Evolución {aniosCompara[0]} → {anioPres}</th><th style={th}>Promedio</th><th style={{ ...th, background: C.violetBg }}>Presupuesto {anioPres}</th><th style={th}>Contra {anioActual}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...eventosVista].sort((a, b) => a.mes - b.mes || String(a.nombre).localeCompare(String(b.nombre), "es")).map((e) => {
                    const fila = filaComparacion({ evento: e, anios: aniosCompara, gastos });
                    const pres = totalEvento(valorDelAnio(e, anioPres), personas);
                    const act = fila.celdas.find((c) => c.anio === anioActual);
                    const cambio = act && act.valor > 0 && pres > 0 ? (pres / act.valor - 1) * 100 : null;
                    return (
                      <tr key={e.id}>
                        <td style={{ ...td, textAlign: "left", whiteSpace: "normal" }}><i style={{ display: "inline-block", width: 9, height: 9, borderRadius: 99, background: colorDeEvento(e.id), marginRight: 7 }} />{e.nombre}<div style={{ fontSize: 11.5, fontWeight: 500, color: C.slate }}>{MESES_CORTOS[e.mes]}</div></td>
                        <td style={{ ...td, textAlign: "left" }}>
                          {act && act.exacto ? <span style={{ fontSize: 11, fontWeight: 800, borderRadius: 999, padding: "2px 9px", background: C.greenBg, color: C.green }}>✓ Facturas del evento</span> : <span style={{ fontSize: 11, fontWeight: 800, borderRadius: 999, padding: "2px 9px", background: C.amberBg, color: C.amber }}>~ Total del mes</span>}
                        </td>
                        {fila.celdas.filter((c) => seleccion.includes(c.anio)).map((c) => (
                          <td key={c.anio} style={{ ...td, fontWeight: 600 }}>
                            {c.atipico ? <span style={{ color: C.red, fontWeight: 800 }} title="Dato atípico: no entra en el promedio. Conviene revisar la factura.">▨ {pesos(c.valor)}</span> : c.valor > 0 ? <>{!c.exacto && <span style={{ color: C.slate }}>~ </span>}{pesos(c.valor)}</> : <span style={{ color: C.slate }}>—</span>}
                          </td>
                        ))}
                        <td style={{ ...td, textAlign: "left", padding: "6px 12px" }}><EvolucionEvento celdas={fila.celdas} anioPres={anioPres} valorPres={pres} seleccion={seleccion} /></td>
                        <td style={{ ...td, fontWeight: 600 }}>{fila.promedio ? pesos(fila.promedio) : <span style={{ color: C.slate }}>—</span>}</td>
                        <td style={{ ...td, background: C.violetBg, fontWeight: 900 }}>{pres ? pesos(pres) : <span style={{ color: C.slate }}>—</span>}</td>
                        <td style={{ ...td, color: cambio === null ? C.slate : cambio > 0 ? C.red : C.green }}>{cambio === null ? "—" : pct(cambio)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ fontSize: 12, color: C.slate, marginTop: 10, lineHeight: 1.5 }}>Cada mini-gráfica usa su propia escala; pasa el mouse sobre una barra para ver el valor. La línea punteada une los años con gasto normal. <b style={{ color: C.red }}>▨ Dato atípico</b>: un gasto muy por encima del resto; no entra en el promedio y conviene revisar la factura. <b>~</b> aproximado: el evento no tiene facturas asignadas ese año y se tomó el total del mes.</div>
        </section>
      )}
      {panel && (
        <PanelEvento
          key={panel.id || "nuevo"} db={db} panel={panel} gastos={gastos} anioPres={anioPres} personas={personas} currentUser={currentUser}
          onCerrar={() => setPanel(null)}
          onGuardado={(id) => { setPanel(null); setCambios((c) => { const n = { ...c }; delete n[id]; return n; }); setAviso("✓ Evento guardado. Recuerda guardar el presupuesto para que el total quede en Mi Día."); }}
        />
      )}
    </div>
  );
}

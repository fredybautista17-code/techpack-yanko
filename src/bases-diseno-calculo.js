// (2026-12-18, a pedido de Fredy) «Bases» de Diseño: una base por CATEGORÍA + SILUETA (ej. Camiseta · Regularfit) con medidas base por talla,
// tolerancias y fotos (de la silueta y de las medidas). Colección Firestore `bases_diseno`, id = categoria__silueta. Aquí vive la lógica pura.
export const COL_BASES = "bases_diseno";
export const TALLAS_BASE = ["S", "M", "L", "XL"];
export const PUNTOS_SUGERIDOS = ["Contorno de pecho", "Largo total", "Ancho de hombro", "Largo de manga", "Contorno de cintura", "Contorno de cadera"];

const sinTildes = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const normaliza = (s) => sinTildes(s).replace(/\s+/g, " ").trim().toLowerCase();
const slug = (s) => normaliza(s).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
export const idBase = (categoria, silueta) => `${slug(categoria)}__${slug(silueta)}`;
export const nombreBase = (b) => `${b.categoria} · ${b.silueta}`;
export const nuevoId = () => Math.random().toString(36).slice(2, 9);

export function existeBase(bases, categoria, silueta) {
  const id = idBase(categoria, silueta);
  return (bases || []).find((b) => b.id === id) || null;
}

// «52,5» o «52.5» -> 52.5; vacío -> ""; texto inválido -> null
export function numeroMedida(v) {
  const t = String(v ?? "").trim().replace(",", ".");
  if (t === "") return "";
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

// «S, M  L/XL» -> ["S","M","L","XL"] (sin repetir, en mayúsculas)
export function limpiarTallas(texto) {
  const vistos = new Set();
  const out = [];
  String(texto || "").toUpperCase().split(/[\s,;/]+/).map((t) => t.trim()).filter(Boolean).forEach((t) => {
    if (!vistos.has(t)) { vistos.add(t); out.push(t); }
  });
  return out;
}

export function agregarSilueta(lista, nombre) {
  const n = String(nombre || "").replace(/\s+/g, " ").trim();
  if (!n) return { error: "Escribe el nombre de la silueta." };
  if (n.length > 40) return { error: "El nombre de la silueta es muy largo (máximo 40 letras)." };
  if ((lista || []).some((x) => normaliza(x) === normaliza(n))) return { error: `La silueta «${n}» ya existe.` };
  return { lista: [...(lista || []), n], nombre: n };
}

export function nuevaBase({ categoria, silueta, usuario, copiarDe, ahora, fotosMedidas }) {
  const f = ahora || new Date().toISOString();
  const base = {
    id: idBase(categoria, silueta), categoria, silueta, activa: true,
    tallas: copiarDe?.tallas?.length ? [...copiarDe.tallas] : [...TALLAS_BASE],
    puntos: (copiarDe?.puntos || []).map((p) => ({ id: nuevoId(), nombre: p.nombre, tol: p.tol ?? 1, valores: { ...(p.valores || {}) } })),
    notas: copiarDe?.notas || "",
    fotosSilueta: [], fotosMedidas: [...(fotosMedidas || [])],
    creadoPor: usuario || "", creadoEn: f, actualizadoPor: usuario || "", actualizadoEn: f,
    historial: [{ fecha: f, por: usuario || "", accion: (copiarDe ? `Creada copiando las medidas de ${nombreBase(copiarDe)}` : "Creada") + ((fotosMedidas || []).length ? ` con ${fotosMedidas.length} ${fotosMedidas.length === 1 ? "imagen" : "imágenes"} de medidas` : "") }],
  };
  return base;
}

// Campos que se editan con «Guardar» (las fotos se guardan al instante).
const comoNumero = (v) => { const n = numeroMedida(v); return n === null ? String(v) : n; };
export const camposEditables = (b) => ({
  tallas: b?.tallas || [],
  puntos: (b?.puntos || []).map((p) => ({ id: p.id, nombre: String(p.nombre || "").trim(), tol: comoNumero(p.tol ?? ""), valores: Object.fromEntries((b?.tallas || []).map((t) => [t, comoNumero(p.valores?.[t] ?? "")])) })),
  notas: String(b?.notas || "").trim(),
});
export const hayCambios = (draft, base) => JSON.stringify(camposEditables(draft)) !== JSON.stringify(camposEditables(base));

export function validarBase(b) {
  const errores = [];
  const nombres = new Set();
  if (!(b.tallas || []).length) errores.push("Agrega al menos una talla.");
  (b.puntos || []).forEach((p, i) => {
    const n = normaliza(p.nombre);
    if (!n) errores.push(`El punto de medida ${i + 1} no tiene nombre.`);
    else if (nombres.has(n)) errores.push(`El punto «${p.nombre}» está repetido.`);
    nombres.add(n);
    if (p.tol !== "" && p.tol != null && numeroMedida(p.tol) === null) errores.push(`La tolerancia de «${p.nombre || i + 1}» no es un número.`);
    (b.tallas || []).forEach((t) => {
      if (numeroMedida(p.valores?.[t]) === null) errores.push(`«${p.nombre || i + 1}» talla ${t}: la medida no es un número.`);
    });
  });
  return errores;
}

// Convierte los textos escritos a números antes de guardar.
export function prepararParaGuardar(b) {
  return {
    ...b,
    puntos: (b.puntos || []).map((p) => ({
      id: p.id, nombre: String(p.nombre || "").trim(),
      tol: numeroMedida(p.tol) === "" ? "" : numeroMedida(p.tol),
      valores: Object.fromEntries((b.tallas || []).map((t) => [t, numeroMedida(p.valores?.[t]) ?? ""])),
    })),
    notas: String(b.notas || "").trim(),
  };
}

export function resumenBase(b) {
  const tallas = b?.tallas || [];
  const puntos = b?.puntos || [];
  let llenas = 0;
  puntos.forEach((p) => tallas.forEach((t) => { if (p.valores?.[t] !== "" && p.valores?.[t] != null) llenas += 1; }));
  return { puntos: puntos.length, tallas: tallas.length, llenas, total: puntos.length * tallas.length };
}

export function agruparPorCategoria(bases) {
  const mapa = new Map();
  [...(bases || [])].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.silueta.localeCompare(b.silueta)).forEach((b) => {
    if (!mapa.has(b.categoria)) mapa.set(b.categoria, []);
    mapa.get(b.categoria).push(b);
  });
  return [...mapa.entries()];
}

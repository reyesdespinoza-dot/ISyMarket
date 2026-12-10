// ISyMarket — taxonomía compartida por el wizard, el editor y el servidor.
// 12 estantes, máximo 2 niveles. Nada de autos, inmuebles ni alquileres en esta etapa.
// El tope es el que ya aplica el servidor: $100,000 MXN por artículo.

export const MAX_LISTING_PRICE_CENTS = 10_000_000;

export const CATEGORIES = [
  {
    id: "abarrotes",
    label: "Abarrotes y despensa",
    examples: ["tiendita", "miscelánea", "cremería", "despensa", "frutas y verduras", "carnes", "lácteos", "panadería", "botanas", "bebidas sin alcohol"],
    presetId: "abarrotes",
    theme: "clean-commerce",
    accent: "#0d5c50",
    subcategories: [
      { id: "despensa", label: "Despensa básica" },
      { id: "frutas-verduras", label: "Frutas y verduras" },
      { id: "lacteos-huevo", label: "Lácteos y huevo" },
      { id: "carnes-pescados", label: "Carnes y pescados" },
      { id: "panaderia-tortillas", label: "Panadería y tortillas" },
      { id: "botanas-dulces", label: "Botanas y dulces" },
      { id: "bebidas", label: "Bebidas sin alcohol" },
      { id: "enlatados", label: "Enlatados y conservas" },
      { id: "congelados", label: "Congelados y helados" },
    ],
  },
  {
    id: "comida",
    label: "Comida y bebidas",
    examples: ["taquería", "antojitos", "cocina económica", "cafetería", "pizzería", "hamburguesas", "pan dulce", "pasteles", "postres", "comida corrida", "sushi", "birria", "pollo rostizado", "comida para llevar"],
    presetId: "comida",
    theme: "editorial-luxury",
    accent: "#b45309",
    subcategories: [
      { id: "antojitos", label: "Antojitos y tacos" },
      { id: "comidas-corridas", label: "Comidas corridas" },
      { id: "pan-dulce", label: "Pan dulce y pasteles" },
      { id: "cafe", label: "Café y bebidas preparadas" },
      { id: "postres", label: "Postres y helados" },
      { id: "llevar-catering", label: "Para llevar y catering" },
    ],
  },
  {
    id: "hogar",
    label: "Hogar y muebles",
    examples: ["limpieza", "detergentes", "cocina", "comedor", "baño", "muebles", "colchones", "decoración", "textiles", "velas", "aromas", "electrodomésticos pequeños", "refrigeradores", "lavadoras"],
    presetId: null,
    theme: "clean-commerce",
    accent: "#0d5c50",
    subcategories: [
      { id: "limpieza", label: "Limpieza y lavandería" },
      { id: "cocina-comedor", label: "Cocina y comedor" },
      { id: "bano", label: "Baño y organización" },
      { id: "muebles", label: "Muebles y colchones" },
      { id: "electro", label: "Electrodomésticos pequeños" },
      { id: "linea-blanca", label: "Línea blanca" },
      { id: "decoracion", label: "Decoración y textiles" },
      { id: "aromas", label: "Aromas e iluminación" },
    ],
  },
  {
    id: "belleza",
    label: "Belleza y cuidado",
    examples: ["estética", "barbería", "uñas", "maquillaje", "cabello", "piel", "perfumes", "jabones artesanales", "spa", "naturistas"],
    presetId: "belleza",
    theme: "clean-commerce",
    accent: "#0f766e",
    subcategories: [
      { id: "cabello", label: "Cabello" },
      { id: "piel", label: "Piel y facial" },
      { id: "unas", label: "Uñas y maquillaje" },
      { id: "higiene", label: "Higiene personal" },
      { id: "perfumes", label: "Perfumes y aromas" },
      { id: "naturistas", label: "Naturistas y suplementos" },
    ],
  },
  {
    id: "moda",
    label: "Moda y accesorios",
    examples: ["ropa", "boutique", "playeras", "blusas", "pantalones", "vestidos", "calzado", "tenis", "bolsos", "mochilas", "joyería", "relojes", "lentes", "sombreros"],
    presetId: "ropa",
    theme: "clean-commerce",
    accent: "#18181b",
    subcategories: [
      { id: "mujer", label: "Ropa de mujer" },
      { id: "hombre", label: "Ropa de hombre" },
      { id: "ninos", label: "Ropa de niños" },
      { id: "calzado", label: "Calzado" },
      { id: "bolsos", label: "Bolsos y mochilas" },
      { id: "joyeria", label: "Joyería y relojes" },
      { id: "lentes", label: "Lentes y sombreros" },
    ],
  },
  {
    id: "bebes",
    label: "Bebés y juguetes",
    examples: ["ropa de bebé", "pañales", "juguetes", "cochecitos", "muebles de bebé", "fiestas infantiles", "peluches"],
    presetId: null,
    theme: "clean-commerce",
    accent: "#0f766e",
    subcategories: [
      { id: "ropa-bebe", label: "Ropa y calzado de bebé" },
      { id: "panales", label: "Pañales e higiene" },
      { id: "juguetes", label: "Juguetes y juegos" },
      { id: "cochecitos", label: "Cochecitos y muebles" },
      { id: "fiestas", label: "Fiestas infantiles" },
    ],
  },
  {
    id: "ferreteria",
    label: "Ferretería y jardín",
    examples: ["ferretería", "herramientas", "plomería", "electricidad", "pintura", "tornillería", "jardinería", "plantas", "cerraduras", "seguridad"],
    presetId: null,
    theme: "clean-commerce",
    accent: "#0d5c50",
    subcategories: [
      { id: "herramientas", label: "Herramientas" },
      { id: "plomeria", label: "Plomería" },
      { id: "electricidad", label: "Electricidad" },
      { id: "pintura", label: "Pintura y adhesivos" },
      { id: "tornilleria", label: "Tornillería" },
      { id: "jardineria", label: "Jardinería y plantas" },
      { id: "cerraduras", label: "Cerraduras y seguridad" },
    ],
  },
  {
    id: "papeleria",
    label: "Papelería, arte y regalos",
    examples: ["papelería", "cuadernos", "lápices", "arte", "manualidades", "impresiones", "copias", "flores", "regalos", "velas", "artesanía", "tarjetas"],
    presetId: "regalos",
    theme: "editorial-luxury",
    accent: "#b45309",
    subcategories: [
      { id: "escolar", label: "Escolar y oficina" },
      { id: "arte", label: "Arte y manualidades" },
      { id: "impresiones", label: "Impresiones y copias" },
      { id: "flores", label: "Flores y arreglos" },
      { id: "velas", label: "Velas y aromas" },
      { id: "regalos", label: "Regalos personalizados" },
      { id: "artesania", label: "Artesanía" },
    ],
  },
  {
    id: "tecnologia",
    label: "Tecnología y accesorios",
    examples: ["celulares", "fundas", "cables", "cargadores", "audífonos", "computadoras", "laptops", "cámaras", "reparación de celular", "electrónica"],
    presetId: null,
    theme: "technical-dark",
    accent: "#1d4ed8",
    subcategories: [
      { id: "celular", label: "Accesorios para celular" },
      { id: "cables", label: "Cables y cargadores" },
      { id: "audio", label: "Audio" },
      { id: "computo", label: "Cómputo y periféricos" },
      { id: "camaras", label: "Cámaras" },
      { id: "reparacion", label: "Reparación de equipos" },
    ],
  },
  {
    id: "mascotas",
    label: "Mascotas",
    examples: ["alimento para perro", "alimento para gato", "croquetas", "juguetes", "correas", "higiene", "veterinaria", "aves", "peces"],
    presetId: null,
    theme: "clean-commerce",
    accent: "#0f766e",
    subcategories: [
      { id: "alimento", label: "Alimento y snacks" },
      { id: "accesorios", label: "Accesorios y juguetes" },
      { id: "higiene", label: "Higiene y cuidado" },
      { id: "aves-peces", label: "Aves y peces" },
    ],
  },
  {
    id: "deportes",
    label: "Deportes y aire libre",
    examples: ["ropa deportiva", "tenis", "bicicletas", "ejercicio", "gimnasio", "fútbol", "balones", "camping", "pesca", "aire libre"],
    presetId: null,
    theme: "clean-commerce",
    accent: "#1d4ed8",
    subcategories: [
      { id: "ropa", label: "Ropa y calzado deportivo" },
      { id: "ejercicio", label: "Accesorios de ejercicio" },
      { id: "bicicletas", label: "Bicicletas" },
      { id: "camping", label: "Camping y exterior" },
      { id: "balones", label: "Balones y juegos" },
    ],
  },
  {
    id: "servicios",
    label: "Servicios locales",
    examples: ["plomero", "electricista", "carpintero", "limpieza", "limpieza de casas", "reparación de casas", "diseño", "página web", "marketing", "clases", "tutorías", "eventos", "fotografía", "contabilidad", "trámites", "entregas", "mudanzas", "reparaciones"],
    presetId: "servicios",
    theme: "clean-commerce",
    accent: "#1d4ed8",
    subcategories: [
      { id: "reparaciones", label: "Reparaciones del hogar" },
      { id: "limpieza", label: "Limpieza" },
      { id: "diseno", label: "Diseño y marketing" },
      { id: "web", label: "Web y tecnología" },
      { id: "clases", label: "Clases y tutorías" },
      { id: "eventos", label: "Eventos y fotografía" },
      { id: "tramites", label: "Trámites y contabilidad" },
      { id: "entregas", label: "Transporte y entregas" },
    ],
  },
];

// El candado reconoce INTENCIÓN («vendo una casa», «rento departamentos»), no pedazos de
// palabra: por substring, «arma» bloqueaba «farmacia» y «alarma», «casa» bloqueaba
// «limpieza de casas» y «receta» bloqueaba «recetas de cocina». Cada patrón se evalúa sobre el
// texto normalizado (minúsculas, sin acentos ni signos) con límites de palabra.
// `terms` queda como etiqueta legible para la UI; quien decide es `patterns`.
const SALE = "(?:vendo|vendemos|venta de|se vende|se venden|compra ?venta de|compro|traspaso|traspaso de)";
const RENT = "(?:rento|rentamos|renta de|se renta|se rentan|alquilo|alquilamos|alquiler de|se alquila|se alquilan)";
const ART = "(?:(?:un|una|unos|unas|mi|mis|el|la|los|las|tu)\\s+)?";
const VEHICLE = "(?:autos?|carros?|coches?|motos?|motocicletas?|lanchas?|vehiculos?|camionetas?)";
const PROPERTY = "(?:casas?|departamentos?|deptos?|terrenos?|inmuebles?|locales?(?: comerciales?)?|oficinas?|cuartos?|bodegas?|recamaras?)";
export const PROHIBITED_CATEGORIES = [
  {
    id: "autos", label: "Autos, motos, lanchas completas",
    terms: ["venta de autos", "motos", "lanchas", "camionetas"],
    patterns: [`\\b${SALE}\\s+${ART}${VEHICLE}\\b`, `\\b${VEHICLE}\\s+(?:seminuevos?|usados?|en venta)\\b`, "\\b(?:agencia de autos|lote de autos)\\b"],
  },
  {
    id: "inmuebles", label: "Inmuebles y alquileres",
    terms: ["venta o renta de casas", "departamentos", "terrenos", "locales"],
    patterns: [`\\b(?:${SALE}|${RENT})\\s+${ART}${PROPERTY}\\b`, `\\b${PROPERTY}\\s+en (?:venta|renta)\\b`, "\\b(?:inmobiliaria|bienes raices)\\b"],
  },
  {
    id: "financiero", label: "Servicios financieros e inversiones",
    terms: ["préstamos", "inversiones", "cripto"],
    patterns: ["\\b(?:prestamos?|prestamista|inversion(?:es)?|cripto\\w*|bitcoin|financiamiento|casa de empeno|empeno)\\b"],
  },
  {
    id: "armas", label: "Armas y pirotecnia",
    terms: ["armas", "municiones", "pirotecnia"],
    patterns: ["\\bpistolas?\\b(?! (?:de |para )?(?:silicon|silicona|calor|aire caliente|pintar|pintura|clavos|grapas|engrapar|soldar))", "\\b(?:armas?|rifles?|escopetas?|municion(?:es)?|pirotecnia|cohetes?|cuetes?)\\b"],
  },
  {
    id: "medicamentos", label: "Medicamentos con receta y controlados",
    terms: ["medicamentos", "antibióticos", "controlados"],
    patterns: ["\\b(?:medicamentos?|medicinas?|antibioticos?|controlados?|con receta(?: medica)?)\\b"],
  },
  {
    id: "adultos", label: "Contenido para adultos",
    terms: ["contenido para adultos"],
    patterns: ["\\b(?:contenido|entretenimiento|videos?|peliculas?|juguetes?|tienda|articulos?|productos?) (?:para |de )?adultos\\b(?! mayores)", "\\b(?:pornografia|porno|xxx|sex ?shop|servicios? sexual(?:es)?|contenido sexual)\\b"],
  },
  {
    id: "animales", label: "Animales vivos",
    terms: ["venta de animales vivos"],
    patterns: ["\\banimal(?:es)? vivos?\\b", `\\b${SALE}\\s+${ART}(?:perros?|perritos?|gatos?|gatitos?|cachorros?|mascotas?|aves?|pajaros?)\\b`, "\\b(?:cachorros?|perritos?|gatitos?) en venta\\b"],
  },
];
const PROHIBITED_RES = PROHIBITED_CATEGORIES.map((p) => ({ p, res: p.patterns.map((src) => new RegExp(src)) }));

const norm = (value) =>
  String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Autocomplete suggestions: subcategories first, then categories. */
export function suggest(query, limit = 6) {
  const q = norm(query);
  if (q.length < 2) return [];
  const out = [];
  for (const category of CATEGORIES) {
    for (const sub of category.subcategories) {
      const hay = norm(`${sub.label} ${category.label} ${(category.examples || []).join(" ")}`);
      if (hay.includes(q)) out.push({ categoryId: category.id, categoryLabel: category.label, subcategoryId: sub.id, subcategoryLabel: sub.label, label: sub.label });
    }
    if (norm(`${category.label} ${(category.examples || []).join(" ")}`).includes(q)) {
      out.push({ categoryId: category.id, categoryLabel: category.label, subcategoryId: "", subcategoryLabel: "", label: category.label });
    }
  }
  const seen = new Set();
  return out.filter((s) => {
    const key = `${s.categoryId}|${s.subcategoryId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit);
}

/** Fallback when the merchant writes something we don't recognize. */
export function allCategoryChoices() {
  return CATEGORIES.map((c) => ({ categoryId: c.id, categoryLabel: c.label, subcategoryId: "", subcategoryLabel: "", label: c.label }));
}

// Palabras comunes que no cuentan como coincidencia: "bebidas sin alcohol" no debe
// detectar "sin" a secas.
const STOPWORDS = new Set([
  "sin", "con", "para", "por", "del", "los", "las", "una", "unos", "unas", "que",
  "mas", "muy", "ante", "bajo", "entre", "sobre", "contra", "desde", "hasta", "via",
]);

function termScore(term, q) {
  const t = norm(term);
  if (!t) return 0;
  if (q === t) return 1000 + t.length;
  if (q.includes(t)) return 500 + t.length;
  if (t.includes(q) && q.length >= 3) return 250 + q.length;
  let score = 0;
  for (const word of t.split(" ")) {
    if (STOPWORDS.has(word)) continue;
    if (word.length >= 3 && q.includes(word)) score = Math.max(score, word.length);
  }
  return score;
}

/** Best-effort resolution from free text (Q1). */
export function findCategoryByText(text) {
  const q = norm(text);
  if (!q) return null;
  let best = null;
  for (const category of CATEGORIES) {
    let score = termScore(category.label, q);
    for (const example of category.examples || []) score = Math.max(score, termScore(example, q));
    let sub = null;
    for (const candidate of category.subcategories) {
      const s = termScore(candidate.label, q);
      if (s > 0 && s > score) { score = s; sub = candidate; }
      else if (s > 0 && !sub) sub = candidate;
    }
    if (score <= 0) continue;
    if (!best || score > best.score) best = { category, subcategory: sub, score };
  }
  return best ? { category: best.category, subcategory: best.subcategory } : null;
}

/** Candado compartido navegador/servidor: devuelve la categoría prohibida que el texto expresa, o null. */
export function prohibitedMatch(text) {
  const q = norm(text);
  if (!q) return null;
  for (const { p, res } of PROHIBITED_RES) if (res.some((re) => re.test(q))) return p;
  return null;
}

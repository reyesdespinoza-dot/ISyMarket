// ISyMarket — «¿Y si armamos tu tienda?» lógica pura del asistente conversacional.
// Sin DOM ni red: determinista (mismas respuestas => misma página) y probada con bun.
// El copy vive aquí para que las pruebas vigilen que nunca se meta jerga de trámite
// (palabras prohibidas: categoría, subcategoría, atributo, onboarding, validación,
// conversión, formulario, KYC).

import { CATEGORIES, findCategoryByText, suggest } from "./taxonomy.js";
import { STYLE_OPTIONS, formatMxn, getPresetById } from "./facil_logic.js";

// ---------- Copy aprobado (sección 14 del plan) ----------

export const WIZARD_ENTRY = {
  title: "¿Y si armamos tu tienda?",
  lead: "Te pregunto como en la banqueta: siete cosas rápidas y con eso te armo tu página.",
  note: "Nada se publica hasta que tú digas.",
  cta: "Prefiero escribir",
  talk: "Háblame",
  again: "Empezar de nuevo",
  resume: "Retomar donde iba",
};

export const WIZARD_QUESTIONS = [
  {
    id: "what",
    title: "¿Qué es lo que vendes?",
    help: "Escribe a tu manera. Mientras escribes, te voy sugiriendo.",
    placeholder: "tacos, ropa, jabones, plomería…",
    kind: "what",
    required: true,
  },
  {
    id: "name",
    title: "¿Cómo se llama tu negocio?",
    help: "Si todavía no tiene nombre, no te apures: te ayudo a bautizarlo.",
    placeholder: "Escribe el nombre…",
    kind: "name",
    magic: "Ponle nombre por mí",
    required: false,
  },
  {
    id: "place",
    title: "¿Dónde te encuentran y cómo entregas?",
    help: "Toca una opción y escríbeme dónde te encuentran.",
    kind: "delivery",
    options: [
      { id: "local", label: "Solo en mi local" },
      { id: "domicilio", label: "A domicilio" },
      { id: "ambas", label: "Las dos" },
    ],
    placeholder: "Colonia o ciudad (escríbelo como se te dé)",
    required: true,
  },
  {
    id: "customers",
    title: "¿Quién te compra hoy?",
    help: "Toca todos los que apliquen.",
    kind: "multi",
    options: [
      { id: "vecinos", label: "Los vecinos" },
      { id: "whatsapp", label: "Mis contactos de WhatsApp" },
      { id: "facebook", label: "Los de Facebook" },
      { id: "nuevos", label: "Clientes nuevos" },
      { id: "negocios", label: "Otros negocios" },
    ],
    required: false,
  },
  {
    id: "payments",
    title: "¿Cómo te pagan hoy?",
    help: "Nada se configura aquí. Dato: con CoDi tus clientes te pagan desde la app de su banco, sin instalar nada (si su banco tiene CoDi).",
    kind: "multi",
    options: [
      { id: "efectivo", label: "Efectivo" },
      { id: "transferencia", label: "Transferencia" },
      { id: "codi", label: "CoDi" },
      { id: "terminal", label: "Terminal" },
      { id: "todavia", label: "Casi no vendo todavía" },
    ],
    required: false,
  },
  {
    id: "goals",
    title: "¿Qué te gustaría lograr primero?",
    help: "Lo que más te urge primero; lo demás sale solo.",
    kind: "multi",
    options: [
      { id: "encontrar", label: "Que me encuentren" },
      { id: "profesional", label: "Verse profesional" },
      { id: "pedidos", label: "Recibir pedidos" },
      { id: "ordenar", label: "Ordenar mi catálogo" },
      { id: "vender", label: "Vender más" },
    ],
    required: false,
  },
  {
    id: "focus",
    title: "¿Qué te quita más el sueño: vender o transportar?",
    help: "Con esto sé en qué te ayudo primero.",
    kind: "single",
    options: [
      { id: "vender", label: "Vender" },
      { id: "transportar", label: "Transportar" },
      { id: "ambas", label: "Las dos" },
    ],
    required: true,
  },
];

// La pausa tranquila, sólo después de la pregunta 3.
export const BREATH_AFTER = 3;
export const BREATH_LINES = [
  "Relax, esto no es un examen",
  "Puedes cambiar todo después",
  "Y te ayudo a hacerlo más fácil",
];
export const BREATH_CTA = "¡Chingón, sigamos!";
export const BREATH_VOICE = "Escúchalo";

export const CLOSING = "Listo, ya te conozco un poco. Ahora te armo tu página ideal…";
export const PROPOSAL_TITLE = "Esta es tu página ideal";
export const PROPOSAL_NOTE = "Nada se publica solo: queda en borrador y la retocamos juntos cuando quieras.";
export const CREATE_CTA = "Crear mi página";
export const RETRY_CTA = "¿Lo intentamos otra vez?";
export const CREATE_ERROR = "No pude crear tu página ahora. Tu respuestas siguen guardadas.";
export const UNRECOGNIZED = "No te reconocí. ¿Cuál de estos se parece más a lo tuyo?";
export const PROHIBITED_REPLY = "Mmm, eso todavía no lo podemos atender (autos, casas, alquileres…). Cuéntame qué más vendes.";
export const MIN_CHARS_REPLY = "Escríbeme qué vendes, aunque sea con dos letras.";

/**
 * Sugerencias mientras el tendero escribe: primero el autocompletado por palabra; con
 * frases largas («vendo tacos al pastor») mostramos lo que ya reconocemos, para que la
 * sugerencia no desaparezca a mitad de la frase.
 */
export function wizardSuggestions(text) {
  const query = String(text || "");
  const out = suggest(query, 6);
  if (out.length) return out;
  const resolved = findCategoryByText(query);
  if (resolved) {
    return [{
      categoryId: resolved.category.id,
      categoryLabel: resolved.category.label,
      subcategoryId: resolved.subcategory?.id ?? null,
      subcategoryLabel: resolved.subcategory?.label ?? null,
      label: resolved.subcategory?.label || resolved.category.label,
    }];
  }
  return [];
}

// ---------- Nombres con semilla (deterministas) ----------

const SHORT_WORD = {
  abarrotes: "Abarrotes",
  comida: "Antojitos",
  hogar: "Hogar",
  belleza: "Belleza",
  moda: "Moda",
  bebes: "Bebés",
  ferreteria: "Ferretería",
  papeleria: "Papelería",
  tecnologia: "Tecnología",
  mascotas: "Mascotas",
  deportes: "Deportes",
  servicios: "Servicios",
};

const NAME_BANKS = {
  abarrotes: ["La Esquina de Siempre", "Miscelánea Doña Lupe", "Abarrotes El Surtido", "La Tiendita de la Colonia", "Súper Casa Chica"],
  comida: ["El Buen Sabor", "La Cocina del Barrio", "El Comal de la Esquina", "Sazón de Casa", "Los Antojos de Hoy"],
  hogar: ["Casa Bonita", "El Rincón del Hogar", "Todo pa' tu Casa", "Hogar y Punto"],
  belleza: ["El Toque Fino", "Estética Mi Estilo", "Guapa Siempre", "Belleza de Barrio"],
  moda: ["El Clóset del Barrio", "Boutique la Tuya", "Vístete Feliz", "Moda que Abraza"],
  bebes: ["Mundo de Bebé", "Peques Felices", "Todo pa' mi Bebé", "Jugueticos"],
  ferreteria: ["La Ferretería Amiga", "El Tornillo Justo", "Ferretería del Barrio", "Todo para tu Obra"],
  papeleria: ["Papelería la Letra", "Arte y Detalles", "El Cuaderno Feliz", "Regalos con Cariño"],
  tecnologia: ["TecniCelular", "El Accesorio Justo", "Repara Fácil", "Tecno Amiga"],
  mascotas: ["Patitas Felices", "El Mundo de mi Perro", "Huellitas", "Petquería"],
  deportes: ["Sports del Barrio", "En Movimiento", "Todo Deporte", "La Cancha"],
  servicios: ["Servicio a la Mano", "El Oficio Confiable", "Manos a tu Casa", "Trabajo Bien Hecho"],
};

const GENERIC_NAMES = ["Mi Negocio de Confianza", "Negocio en Serio", "La Tienda de la Esquina", "El Punto de Venta"];

function hashSeed(text) {
  let h = 2166136261;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function titleCaseFirst(value) {
  const s = String(value || "").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

/** Tres propuestas de nombre, siempre iguales para las mismas respuestas. */
export function nameProposals(answers) {
  const resolved = findCategoryByText(answers?.what || "");
  const bank = (resolved && NAME_BANKS[resolved.category.id]) || GENERIC_NAMES;
  const rng = mulberry32(hashSeed(`${answers?.what || ""}|${answers?.name || ""}|${answers?.place || ""}`));
  const out = [];
  const place = titleCaseFirst(String(answers?.place || "").trim()).slice(0, 24);
  const word = resolved ? SHORT_WORD[resolved.category.id] : null;
  if (word && place) out.push(`${word} ${place}`);
  const shuffled = bank.slice().sort(() => rng() - 0.5);
  for (const n of shuffled) {
    if (out.length >= 3) break;
    if (!out.includes(n)) out.push(n);
  }
  for (const n of GENERIC_NAMES) {
    if (out.length >= 3) break;
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

// ---------- Muestras por giro (estantes sin plantilla en BUSINESS_PRESETS) ----------

const EXTRA_SAMPLES = {
  hogar: {
    tagline: "Tu casa más cómoda, con precios de barrio",
    about: "Desde lo de limpieza hasta muebles chicos: lo esencial para tu hogar, con atención de vecino.",
    faq: [
      { q: "¿Me orientan con lo que necesito?", a: "Claro, platícanos qué andas arreglando y te decimos qué te sirve." },
      { q: "¿Entregan a domicilio?", a: "Sí, en la zona; lo coordinamos por WhatsApp." },
    ],
    sampleProducts: [
      { name: "Detergente en polvo 1 kg", price_cents: 3900, category: "Limpieza", description: "Rinde lavadas y lavadas.", variants: [], shippable: true },
      { name: "Juego de sábanas matrimoniales", price_cents: 6900, category: "Cocina y comedor", description: "Algodón suave que se plancha poco.", variants: [], shippable: true },
      { name: "Organizador de zapatos (2 niveles)", price_cents: 12900, category: "Baño y organización", description: "Se arma sin herramientas.", variants: [], shippable: true },
    ],
  },
  bebes: {
    tagline: "Todo pa' tu bebé, con cariño y precio justo",
    about: "Ropa, higiene y juguetes para los peques del barrio, con consejo de papá a papá.",
    faq: [
      { q: "¿La ropa es nueva?", a: "Sí, todo nuevo y de temporada." },
      { q: "¿Puedo preguntar por WhatsApp?", a: "Sí, mándanos la edad y te decimos qué hay." },
    ],
    sampleProducts: [
      { name: "Pañal etapa 3 (20 piezas)", price_cents: 18500, category: "Pañales e higiene", description: "Empaque sellado con fecha a la vista.", variants: [], shippable: true },
      { name: "Mameluco de algodón 0–3 meses", price_cents: 15900, category: "Ropa de bebé", description: "Botones presión, suave para la piel.", variants: [{ label: "Color", options: ["Blanco", "Celeste", "Rosa"] }], shippable: true },
      { name: "Sonajero de madera sin pintura", price_cents: 9900, category: "Juguetes", description: "Pieza lisa, apta para morder.", variants: [], shippable: true },
    ],
  },
  ferreteria: {
    tagline: "Lo que necesitas para arreglar, en una sola ida",
    about: "Herramientas, plomería, pintura y asesoría de lo que te sirve para tu chamba.",
    faq: [
      { q: "¿Me orientan con mi compra?", a: "Claro: cuéntanos la chamba y te armamos la lista." },
      { q: "¿Entregan a domicilio?", a: "Sí, dentro de la colonia." },
    ],
    sampleProducts: [
      { name: "Cinta métrica de 5 m", price_cents: 8500, category: "Herramientas", description: "Cinta engomada con gancho firme.", variants: [], shippable: true },
      { name: "Juego de desarmadores (6 piezas)", price_cents: 14900, category: "Herramientas", description: "Punta plana y de estrella, con mango antiderrapante.", variants: [], shippable: true },
      { name: "Pintura vinílica blanca 4 L", price_cents: 28900, category: "Pintura", description: "Cubrimiento parejo; rinde bien.", variants: [], shippable: true },
    ],
  },
  tecnologia: {
    tagline: "Todo pa' tu celular, sin rodeos",
    about: "Fundas, cargadores y reparaciones honestas para que tu celular no te deje tirado.",
    faq: [
      { q: "¿Qué necesito para dejar mi equipo?", a: "Tráelo apagado y con tu respaldo a la mano." },
      { q: "¿Tienen accesorios originales?", a: "Tenemos originales y genéricos buenotes; tú eliges." },
    ],
    sampleProducts: [
      { name: "Cable USB-C trenzado 1 m", price_cents: 9900, category: "Cables y cargadores", description: "Carga rápida, doble nylon.", variants: [], shippable: true },
      { name: "Funda slim con mica para esquina", price_cents: 12900, category: "Accesorios para celular", description: "Protege sin hacer bulto.", variants: [], shippable: true },
      { name: "Revisión y ajuste de equipo", price_cents: 19900, category: "Reparación de equipos", description: "Diagnóstico en el día, sin compromiso.", variants: [], shippable: false },
    ],
  },
  mascotas: {
    tagline: "Lo mejor pa' tu peludo, a la vuelta",
    about: "Croquetas, snacks y juguetes para perros y gatos del barrio, con consejo de dueño a dueño.",
    faq: [
      { q: "¿Las croquetas son originales?", a: "Sí: sello y fecha a la vista." },
      { q: "¿Puedo preguntar por mi mascota?", a: "Sí: mándanos raza y edad y te decimos qué le va." },
    ],
    sampleProducts: [
      { name: "Croquetas adulto 1 kg", price_cents: 8900, category: "Alimento", description: "Bolsa sellada; pide la muestra primero.", variants: [], shippable: true },
      { name: "Snacks dentales (paquete)", price_cents: 3500, category: "Alimento", description: "Ayudan con el sarro.", variants: [], shippable: true },
      { name: "Juguete de cuerda para morder", price_cents: 5900, category: "Accesorios", description: "Cuerda de algodón que aguanta la jornada.", variants: [], shippable: true },
    ],
  },
  deportes: {
    tagline: "Todo pa' tu deporte, a precio de cancha",
    about: "Balones, accesorios y ropa deportiva para el equipo del barrio; si no está, te lo traemos.",
    faq: [
      { q: "¿Tienen otros modelos?", a: "Lo que ves está en existencia; lo demás, lo pedimos." },
      { q: "¿Hacen precio al equipo completo?", a: "Sí, platícanos cuántos son." },
    ],
    sampleProducts: [
      { name: "Balón de fútbol #5", price_cents: 24900, category: "Balones", description: "Cosido a mano, pégale sin miedo.", variants: [], shippable: true },
      { name: "Playera deportiva manga corta", price_cents: 19900, category: "Ropa deportiva", description: "Tela que respira; seca rápido.", variants: [{ label: "Talla", options: ["CH", "M", "G", "XG"] }], shippable: true },
      { name: "Kit de bandas de resistencia (3)", price_cents: 15900, category: "Ejercicio", description: "Para entrenar en casa o en el parque.", variants: [], shippable: true },
    ],
  },
};

const GENERIC_SAMPLE = {
  tagline: "Lo tuyo, bien presentado",
  about: "Cuéntame qué vendes y lo ponemos en tu página con ganas.",
  faq: [
    { q: "¿Cómo hago un pedido?", a: "Toca el botón de WhatsApp y lo apartamos contigo." },
  ],
  sampleProducts: [
    { name: "Mi producto estrella", price_cents: 9900, category: "Lo más vendido", description: "Cámbialo por lo que más sales.", variants: [], shippable: true },
    { name: "Paquete para empezar", price_cents: 19900, category: "Paquetes", description: "Un lote bueno para arrancar.", variants: [], shippable: true },
    { name: "A tu manera", price_cents: 14900, category: "Personalizado", description: "Dime qué incluyo y lo ajusto.", variants: [], shippable: false },
  ],
};

// ---------- La página ideal ----------

const DELIVERY_LABELS = {
  local: "Recogen en tu local",
  domicilio: "Entregas a domicilio",
  ambas: "Recogen o pides a domicilio",
};

const FOCUS_TEXT = {
  vender: "Tu página apuesta a tu catálogo, al boca a boca y a la confianza.",
  transportar: "Tu página apuesta a que pasen por su pedido (Ahorita Paso viene en camino).",
  ambas: "Tu página apuesta a vender bien y a entregarlo también.",
};

function optionLabel(questionId, optionId) {
  const q = WIZARD_QUESTIONS.find((x) => x.id === questionId);
  const opt = q?.options?.find((o) => o.id === optionId);
  return opt?.label || "";
}

function labelsOf(questionId, ids) {
  return (Array.isArray(ids) ? ids : []).map((id) => optionLabel(questionId, id)).filter(Boolean);
}

function resolveWhat(answers, override) {
  if (override?.categoryId) {
    const category = CATEGORIES.find((c) => c.id === override.categoryId) || null;
    if (category) {
      const subcategory = override.subcategoryId ? category.subcategories.find((s) => s.id === override.subcategoryId) || null : null;
      return { category, subcategory };
    }
  }
  return findCategoryByText(answers?.what || "");
}

function baseSample(resolved) {
  const category = resolved?.category || null;
  if (category?.presetId) {
    const preset = getPresetById(category.presetId);
    return { theme: category.theme || preset.defaultTheme, accent: category.accent || preset.defaultAccent, tagline: preset.tagline, about: preset.about, faq: preset.faq, products: preset.sampleProducts };
  }
  if (category && EXTRA_SAMPLES[category.id]) {
    const extra = EXTRA_SAMPLES[category.id];
    return { theme: category.theme, accent: category.accent, tagline: extra.tagline, about: extra.about, faq: extra.faq, products: extra.sampleProducts };
  }
  return { theme: "clean-commerce", accent: "#0d5c50", tagline: GENERIC_SAMPLE.tagline, about: GENERIC_SAMPLE.about, faq: GENERIC_SAMPLE.faq, products: GENERIC_SAMPLE.sampleProducts };
}

function placeOf(answers) {
  return String(answers?.place || "").trim().slice(0, 60);
}

function promoBannerFor(delivery, place) {
  const p = String(place || "").trim().slice(0, 60);
  if (delivery === "local") return p ? `Pide y pasa sin fila por ${p}` : "Pide y pasa sin fila";
  if (delivery === "domicilio") return p ? `Entregamos en ${p}` : "Entregamos a domicilio";
  return p ? `Recoge en ${p} o te lo llevamos` : "Recoge o te lo llevamos";
}

function faqFor(answers, base, place) {
  const out = [...(base || [])];
  const seen = new Set(out.map((f) => f.q));
  const push = (f) => { if (f?.q && f?.a && !seen.has(f.q)) { seen.add(f.q); out.push(f); } };
  const delivery = answers?.delivery;
  const p = place ? ` Estamos en ${place}.` : "";
  if (delivery === "local" || delivery === "ambas") push({ q: "¿Puedo recoger mi pedido?", a: `Sí, pasa por él directo al local.${p}` });
  if (delivery === "domicilio" || delivery === "ambas") push({ q: "¿Entregan a domicilio?", a: `Sí${place ? ` en ${place} y alrededores` : " en la zona"}. Lo coordinas al pedir.` });
  const payments = Array.isArray(answers?.payments) ? answers.payments : [];
  if (payments.includes("efectivo")) push({ q: "¿Puedo pagar en efectivo?", a: "Sí, pagas al recibir tu pedido." });
  if (payments.includes("transferencia") || payments.includes("codi")) push({ q: "¿Aceptan transferencia o CoDi?", a: "Sí; al confirmar tu pedido te pasamos los datos." });
  if (payments.includes("todavia")) push({ q: "¿Cómo hago mi primer pedido?", a: "Toca el botón de WhatsApp y lo apartamos contigo." });
  return out.slice(0, 6);
}

function aboutFor(answers, base, place) {
  let about = String(base || "");
  if (place) about = `${about} Estamos en ${place}.`.trim();
  const customers = Array.isArray(answers?.customers) ? answers.customers : [];
  if (customers.includes("vecinos")) about = `${about} Los vecinos del barrio nos respaldan.`.trim();
  else if (customers.includes("nuevos")) about = `${about} Y siempre llegan clientes nuevos por la página.`.trim();
  else if (customers.includes("whatsapp")) about = `${about} Los pedidos por WhatsApp son pan de cada día.`.trim();
  return about.slice(0, 800);
}

/**
 * Construye la propuesta determinista: borrador compatible con el Modo Fácil
 * más el resumen «tu página ideal».
 */
export function buildProposal(answers, override = null) {
  const resolved = resolveWhat(answers, override);
  const base = baseSample(resolved);
  const place = placeOf(answers);
  const name = String(answers?.name || "").trim().slice(0, 80) || nameProposals(answers)[0] || "Mi Negocio";
  const delivery = answers?.delivery || "ambas";
  const draft = {
    presetId: resolved?.category?.presetId || resolved?.category?.id || "comida",
    name,
    tagline: base.tagline,
    about: aboutFor(answers, base.about, place),
    theme: base.theme,
    accent: base.accent,
    buttonSize: "md",
    promoBanner: promoBannerFor(delivery, place),
    logo_url: "",
    cover_url: "",
    contact: { whatsapp: "", address: place, hours: "", email: "" },
    faq: faqFor(answers, base.faq, place),
    products: (base.products || []).slice(0, 3).map((p) => ({ ...p, active: true })),
  };
  const style = STYLE_OPTIONS.find((s) => s.id === draft.theme) || STYLE_OPTIONS[0];
  const payments = labelsOf("payments", answers?.payments);
  const goals = labelsOf("goals", answers?.goals);
  const focus = answers?.focus && FOCUS_TEXT[answers.focus] ? answers.focus : "ambas";
  const summary = [
    { k: "Lo tuyo es", v: resolved ? `${resolved.category.label}${resolved.subcategory ? ` · ${resolved.subcategory.label}` : ""}` : "Me lo cuentas dentro, con calma" },
    { k: "Tu página se llama", v: name },
    { k: "Tu frase", v: draft.tagline },
    { k: "Se ve", v: style.label },
    { k: "Empieza con", lines: draft.products.map((p) => `${p.name} — ${formatMxn(p.price_cents)} MXN`) },
    { k: "Entregas", v: `${DELIVERY_LABELS[delivery] || DELIVERY_LABELS.ambas}${place ? ` · ${place}` : ""}` },
    { k: "Cobras", v: payments.length ? payments.join(" · ") : "Como te paguen hoy" },
    { k: "Lo primero", v: goals.length ? goals.join(" · ") : "Lo que salga, con calma" },
    { k: "Prioridad", v: FOCUS_TEXT[focus] },
  ];
  return { draft, summary, style, category: resolved?.category || null, subcategory: resolved?.subcategory || null };
}

// ---------- Alta idempotente (B1) ----------
//
// Un alta puede cortarse a la mitad (timeout, red del celular). El reintento NO debe crear una
// segunda cuenta ni una segunda tienda: el intento se guarda paso por paso y cada POST lleva un
// Idempotency-Key derivado del intento, así el servidor devuelve lo mismo aunque la respuesta
// anterior se haya perdido en el camino. /v1/users no es idempotente: por eso la usuaria se
// guarda en el intento en cuanto existe y nunca se vuelve a crear.

/** Hash corto y estable (djb2) para que la llave cambie si cambia el contenido enviado. */
export function shortHash(value) {
  const s = typeof value === "string" ? value : JSON.stringify(value);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Intento nuevo. `id` debe ser aleatorio y válido como Idempotency-Key ([A-Za-z0-9_.:-]). */
export function newCreateAttempt(id) {
  return { v: 1, id: String(id), user: null, account: null, slug: null, siteId: null, productsKey: null, patched: false };
}

/**
 * Corre (o retoma) un alta. Cada paso ya hecho se salta; cada POST lleva su llave.
 * deps: {
 *   api(method, path, body, token, idempotencyKey) -> json   (lanza si !ok)
 *   save(attempt)                       persiste el intento tras cada paso
 *   existingAccount                     cuenta previa del navegador o null
 *   signup                              si se pueden crear cuentas (dev_signup)
 *   createUser() -> { handle, name, token }
 *   provider: { display_name, kind, capabilities }
 *   makeSlug() -> string
 *   spec                                cuerpo de /v1/sites sin provider_id ni slug
 *   products                            lista para /v1/sites/:id/products
 *   patch(siteId, token)                ajustes opcionales del documento (errores se ignoran)
 * }
 */
export async function runCreateAttempt(attempt, deps) {
  const save = () => deps.save(attempt);
  if (!attempt.account && deps.existingAccount) { attempt.account = deps.existingAccount; save(); }
  if (!attempt.account) {
    if (!deps.signup) return { siteId: null, slug: null, account: null };
    if (!attempt.user) { attempt.user = await deps.createUser(); save(); }
    const prov = await deps.api("POST", "/v1/providers", deps.provider, attempt.user.token, `${attempt.id}.provider`);
    attempt.account = { ...attempt.user, providerId: prov.id };
    save();
  }
  const account = attempt.account;
  if (!attempt.slug) { attempt.slug = deps.makeSlug(); save(); }
  if (!attempt.siteId) {
    const created = await deps.api("POST", "/v1/sites", { provider_id: account.providerId, slug: attempt.slug, ...deps.spec }, account.token, `${attempt.id}.site`);
    attempt.siteId = created.id;
    attempt.slug = created.slug || attempt.slug;
    save();
  }
  const products = deps.products || [];
  const productsKey = `${attempt.id}.products.${shortHash(products)}`;
  if (products.length && attempt.productsKey !== productsKey) {
    await deps.api("POST", `/v1/sites/${attempt.siteId}/products`, { products }, account.token, productsKey);
    attempt.productsKey = productsKey;
    save();
  }
  if (!attempt.patched && deps.patch) {
    try { await deps.patch(attempt.siteId, account.token); attempt.patched = true; save(); } catch {}
  }
  return { siteId: attempt.siteId, slug: attempt.slug, account };
}

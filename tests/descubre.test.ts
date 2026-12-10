import { describe, expect, test } from "bun:test";
import {
  BREATH_AFTER,
  BREATH_CTA,
  BREATH_LINES,
  CLOSING,
  CREATE_CTA,
  MIN_CHARS_REPLY,
  PROPOSAL_NOTE,
  PROPOSAL_TITLE,
  UNRECOGNIZED,
  WIZARD_ENTRY,
  WIZARD_QUESTIONS,
  buildProposal,
  nameProposals,
  wizardSuggestions,
} from "../src/web/descubre_logic.js";
import { MAX_LISTING_PRICE_CENTS } from "../src/commerce/taxonomy";

const tacosA = {
  what: "vendo tacos al pastor",
  name: "",
  place: "Colonia Doctores",
  delivery: "ambas",
  customers: ["vecinos"],
  payments: ["efectivo", "codi"],
  goals: ["pedidos"],
  focus: "vender",
};

// Todo el copy visible del asistente: entradas, preguntas, pausa y cierre.
const allWizardCopy = () =>
  [
    JSON.stringify(WIZARD_ENTRY),
    JSON.stringify(WIZARD_QUESTIONS),
    BREATH_LINES.join(" "),
    BREATH_CTA,
    CLOSING,
    PROPOSAL_TITLE,
    PROPOSAL_NOTE,
    CREATE_CTA,
    UNRECOGNIZED,
    MIN_CHARS_REPLY,
    ...nameProposals({ what: "vendo tacos al pastor", place: "Colonia Doctores" }),
  ].join("  ");

describe("wizard «¿Y si armamos tu tienda?»", () => {
  test("siete preguntas en orden y la pausa después de la 3", () => {
    expect(WIZARD_QUESTIONS).toHaveLength(7);
    expect(WIZARD_QUESTIONS.map((q) => q.id)).toEqual(["what", "name", "place", "customers", "payments", "goals", "focus"]);
    expect(BREATH_AFTER).toBe(3);
    expect(WIZARD_QUESTIONS[6]!.options?.map((o) => o.id)).toEqual(["vender", "transportar", "ambas"]);
    expect(WIZARD_QUESTIONS[6]!.options?.map((o) => o.label)).toEqual(["Vender", "Transportar", "Las dos"]);
  });

  test("la pausa tranquila tiene exactamente las tres líneas aprobadas", () => {
    expect(BREATH_LINES).toEqual([
      "Relax, esto no es un examen",
      "Puedes cambiar todo después",
      "Y te ayudo a hacerlo más fácil",
    ]);
  });

  test("cero jerga de trámite en el copy", () => {
    const copy = allWizardCopy().toLowerCase();
    for (const banned of ["categoría", "subcategoría", "atributo", "onboarding", "validación", "conversión", "formulario", "kyc"]) {
      expect(copy.includes(banned)).toBe(false);
    }
  });

  test("tres nombres distintos y estables para las mismas respuestas", () => {
    const a = { what: "vendo tacos al pastor", place: "Colonia Doctores" };
    const first = nameProposals(a);
    expect(first).toHaveLength(3);
    expect(new Set(first).size).toBe(3);
    expect(first).toEqual(nameProposals(a));
    expect(first[0]).toBe("Antojitos Colonia Doctores");
  });

  test("la propuesta es determinista: mismas respuestas, misma página", () =>
    {
      const one = buildProposal(tacosA);
      const two = buildProposal(tacosA);
      expect(JSON.stringify(one.draft)).toBe(JSON.stringify(two.draft));
      expect(JSON.stringify(one.summary)).toBe(JSON.stringify(two.summary));
    });

  test("el borrador entra directo al Modo Fácil sin inventar horarios ni teléfonos", () => {
    const { draft } = buildProposal(tacosA);
    expect(draft.name).toBeTruthy();
    expect(draft.tagline).toBeTruthy();
    expect(draft.about).toContain("Colonia Doctores");
    expect(draft.contact).toEqual({ whatsapp: "", address: "Colonia Doctores", hours: "", email: "" });
    expect(draft.products).toHaveLength(3);
    for (const p of draft.products) {
      expect(p.price_cents).toBeGreaterThan(0);
      expect(p.price_cents).toBeLessThanOrEqual(MAX_LISTING_PRICE_CENTS);
      expect(p.name.length).toBeLessThanOrEqual(80);
      expect(p.category.length).toBeLessThanOrEqual(40);
      expect(p.description.length).toBeLessThanOrEqual(240);
      expect(p.active).not.toBe(false);
    }
    expect(draft.faq.length).toBeGreaterThanOrEqual(2);
    expect(draft.faq.length).toBeLessThanOrEqual(6);
    for (const f of draft.faq) {
      expect(f.q.trim()).toBeTruthy();
      expect(f.a.trim()).toBeTruthy();
    }
    expect(draft.promoBanner).toContain("Recoge en Colonia Doctores");
  });

  test("las respuestas del tendero alimentan la página ideal", () => {
    const p = buildProposal(tacosA);
    expect(p.category?.id).toBe("comida");
    expect(p.draft.faq.some((f) => f.q === "¿Puedo recoger mi pedido?")).toBe(true);
    expect(p.draft.faq.some((f) => f.q === "¿Puedo pagar en efectivo?")).toBe(true);
    const cobras = p.summary.find((r) => r.k === "Cobras")?.v;
    expect(cobras).toContain("Efectivo");
    expect(cobras).toContain("CoDi");
  });

  test("si lo que vende no se reconoce, la página sale de todos modos", () => {
    const p = buildProposal({ what: "xyz de invento", place: "" });
    expect(p.category).toBeNull();
    expect(p.draft.name).toBeTruthy();
    expect(p.draft.products).toHaveLength(3);
  });

  test("un estante sin plantilla usa sus propias muestras (mascotas)", () => {
    const p = buildProposal({ what: "vendo croquetas para perro y juguetes" });
    expect(p.category?.id).toBe("mascotas");
    expect(p.draft.products.some((x) => x.name.includes("Croquetas"))).toBe(true);
  });

  test("si lo que más le quita el sueño es transportar, la prioridad lo dice", () => {
    const p = buildProposal({ what: "reparo celulares", focus: "transportar" });
    const prioridad = p.summary.find((r) => r.k === "Prioridad")?.v ?? "";
    expect(prioridad).toContain("Ahorita Paso");
  });

  test("las sugerencias en vivo aguantan frases completas", () => {
    const largo = wizardSuggestions("vendo tacos al pastor");
    expect(largo.length).toBeGreaterThan(0);
    expect(largo[0]!.categoryId).toBe("comida");
    expect(largo[0]!.subcategoryId).toBe("antojitos");
    expect(largo[0]!.label).toBe("Antojitos y tacos");
    const corta = wizardSuggestions("tacos");
    expect(corta.length).toBeGreaterThan(0);
    expect(corta[0]!.categoryId).toBe("comida");
    expect(wizardSuggestions("xyz de invento raro")).toEqual([]);
  });

  test("la sugerencia del giro gana al texto libre cuando el tendero la toca", () => {
    const p = buildProposal({ what: "xyz de invento" }, { categoryId: "comida", subcategoryId: "antojitos" });
    expect(p.category?.id).toBe("comida");
    expect(p.subcategory?.label).toContain("Antojitos");
    expect(p.summary.find((r) => r.k === "Lo tuyo es")?.v).toContain("Comida y bebidas");
  });
});

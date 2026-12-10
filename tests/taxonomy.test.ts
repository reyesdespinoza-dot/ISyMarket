import { describe, expect, test } from "bun:test";
import {
  CATEGORIES,
  MAX_LISTING_PRICE_CENTS,
  PROHIBITED_CATEGORIES,
  findCategoryByText,
  prohibitedMatch,
  suggest,
} from "../src/commerce/taxonomy";

describe("categorías ISyMarket", () => {
  test("12 estantes con ids únicos y dos niveles", () => {
    expect(CATEGORIES).toHaveLength(12);
    expect(new Set(CATEGORIES.map((c) => c.id)).size).toBe(12);
    for (const category of CATEGORIES) {
      expect(category.subcategories.length).toBeGreaterThanOrEqual(4);
      expect(new Set(category.subcategories.map((s) => s.id)).size).toBe(category.subcategories.length);
      expect(category.label.length).toBeLessThanOrEqual(40);
    }
  });

  test("las categorías de alto valor están prohibidas", () => {
    const ids = PROHIBITED_CATEGORIES.map((p) => p.id);
    expect(ids).toContain("autos");
    expect(ids).toContain("inmuebles");
    expect(prohibitedMatch("Vendo mi carro 2020")?.id).toBe("autos");
    expect(prohibitedMatch("Rento departamento en el centro")?.id).toBe("inmuebles");
    expect(prohibitedMatch("Tacos al pastor")).toBeNull();
  });

  test("el tope de precio es $100,000 MXN", () => {
    expect(MAX_LISTING_PRICE_CENTS).toBe(10_000_000);
  });

  test("autocompletar sugiere subcategoría y categoría", () => {
    const tacos = suggest("taco");
    expect(tacos.length).toBeGreaterThan(0);
    expect(tacos[0]?.categoryId).toBe("comida");
    expect(tacos[0]?.subcategoryLabel?.toLowerCase()).toContain("taco");
    expect(suggest("a")).toEqual([]);
  });

  test("resolver texto libre a giro y subcategoría", () => {
    expect(findCategoryByText("vendo tacos al pastor")?.category.id).toBe("comida");
    expect(findCategoryByText("vendo tacos al pastor")?.subcategory?.id).toBe("antojitos");
    expect(findCategoryByText("reparo celulares")?.category.id).toBe("tecnologia");
    expect(findCategoryByText("hago limpieza de casas")?.category.id).toBe("servicios");
    expect(findCategoryByText("xyz sin coincidencia")).toBeNull();
  });

  test("los presets existentes apuntan a estantes válidos", () => {
    const presetIds = new Set(CATEGORIES.map((c) => c.presetId).filter(Boolean));
    for (const id of ["abarrotes", "comida", "belleza", "ropa", "regalos", "servicios"]) {
      expect(presetIds.has(id)).toBe(true);
    }
  });
});

describe("candado de giros prohibidos (B2: intención, no pedazos de palabra)", () => {
  test("ningún ejemplo ni subcategoría de ningún estante queda bloqueado", () => {
    const blocked: string[] = [];
    for (const c of CATEGORIES) {
      for (const text of [c.label, ...(c.examples ?? []), ...c.subcategories.map((s) => s.label)]) {
        const hit = prohibitedMatch(text);
        if (hit) blocked.push(`${text} -> ${hit.id}`);
      }
    }
    expect(blocked).toEqual([]);
  });

  test("negocios cotidianos legítimos pasan", () => {
    for (const text of [
      "hago limpieza de casas",
      "renta de mesas para fiestas",
      "renta de mesas y sillas",
      "artículos de oficina",
      "farmacia de barrio",
      "alarmas para casa",
      "recetas de cocina",
      "refacciones para motos",
      "pañales para adultos mayores",
      "pistola de silicón",
      "armado de muebles",
    ]) expect([text, prohibitedMatch(text)]).toEqual([text, null]);
  });

  test("los prohibidos reales siguen bloqueados", () => {
    const cases: [string, string][] = [
      ["vendo una casa", "inmuebles"],
      ["rento departamentos", "inmuebles"],
      ["Inmobiliaria Casa Feliz", "inmuebles"],
      ["préstamos rápidos", "financiero"],
      ["Vendo mi carro 2020", "autos"],
      ["venta de armas", "armas"],
      ["vendo cachorros", "animales"],
      ["antibióticos sin receta", "medicamentos"],
    ];
    for (const [text, id] of cases) expect([text, prohibitedMatch(text)?.id]).toEqual([text, id]);
  });
});

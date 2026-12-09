# G1 — recorrido visual (COMPOSE 002)

- `before/` y `reproduce/` (2026-12-08 18:37): recorridos parciales de `scripts/ui_tour.ts`. Se detuvieron en
  «Mi negocio» porque la prueba no encontraba «Taller del agente». Se conservan como evidencia negativa.
- Causa: selector obsoleto en el script, no regresión de la app. Corregido en `cb1c8b2` (4 líneas en `scripts/ui_tour.ts`).
- `after/` (18:56, `cb1c8b2`): recorrido completo escritorio + móvil, `errors: []`.
- Revalidado 2026-12-08 sobre el HEAD con el flujo de inventario: `bun run scripts/ui_tour.ts` ⇒ 8 capturas, 0 errores.

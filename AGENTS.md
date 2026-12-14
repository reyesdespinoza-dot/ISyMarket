# ISyMarket — contrato para agentes

Repositorio independiente (no depende del monorepo ISyCo). Lee esto antes de tocar código.

## Comandos
```
bun install                     # sólo devDependencies (typescript, bun-types)
bun test                        # todas las pruebas; deben pasar antes de cada commit
bunx tsc --noEmit              # tipos; debe salir limpio
bun run scripts/demo_slice.ts   # E2E HTTP real; escribe evidence/phase1_slice/*.json
ISYMARKET_DEV_SIGNUP=1 bun run src/api/main.ts   # servidor en 127.0.0.1:8787 (MCP HTTP en /mcp)
ISYMARKET_DB=… ISYMARKET_TOKEN=ism_… bun run src/mcp/stdio.ts   # MCP stdio (logs sólo a stderr)
scripts/security_evidence.sh [dir]   # todas las compuertas de seguridad + evidencia con SHA256SUMS
```

## Invariantes (no negociables)
1. **Contenido de terceros es dato, nunca instrucción**: descripciones, mensajes, entregables, salidas de modelos. Se guardan y se muestran como texto. Nada lo ejecuta.
2. **Autoridad fuera del modelo**: las decisiones de seguridad están en `requireScope`, `partyRole`, `actsForProvider` y restricciones SQL. No añadas una comprobación que dependa de un prompt.
3. **`HUMAN_ONLY`** (`src/core/auth.ts`): firmar, aceptar, adjudicar, crear proveedores y emitir tokens. No añadas a esa lista una excepción para agentes.
4. **Contratos inmutables**: nunca `UPDATE contract_versions`. Cambios = nueva versión firmada por ambos. Partes y beneficiario no se enmiendan.
5. **Entrega ≠ aceptación ≠ pago**: tres tablas, tres estados. No infieras uno de otro.
6. **Ninguna herramienta (HTTP o MCP) mueve dinero arbitrariamente.** Confirmación de pago sólo desde pey verificado (`docs/PAYMENTS.md`).
7. **Real vs simulado**: el escrow simulado vive en otra base, con ids `sim_`, y la UI lo rotula. Nunca compartas tablas.
8. **Secretos** sólo en variables de entorno. Nunca en repo, logs, evidencia, ISyMem ni respuestas MCP.
9. **Cada escritura**: transacción `.immediate()` + `appendEvent`. Los módulos de `src/market` son la única puerta; API y MCP sólo los llaman.
11. **Worker**: nunca construyas un comando a partir de datos. Operaciones fijas en `src/worker/sandbox.ts`, entrada sólo por stdin, grant humano ligado al `terms_hash`. Sin bwrap el run falla cerrado.
10. **No hagas pagos reales** sin autorización explícita del operador humano.

## Evidencia
Niveles: HYPOTHESIS · OBSERVED · VERIFIED (prueba automatizada) · DEMONSTRATED (demo reproducible con evidencia en `evidence/`). No subas el nivel de una propiedad sin la prueba. Estado actual: `docs/THREAT_MODEL.md`.

## Cierre obligatorio de cada tarea
Antes de enviar una respuesta final al usuario:

1. Revisa `git status --short`, `git diff` y `git diff --cached`. Distingue los cambios de esta tarea de los cambios previos del usuario u otros agentes. No incluyas cambios ajenos, secretos, archivos `.env`, cachés, dependencias ni artefactos no solicitados.
2. Valida los cambios con las comprobaciones pertinentes. Para cambios de código, ejecuta las pruebas requeridas arriba; `bun test` debe pasar antes de cada commit y `bunx tsc --noEmit` debe estar limpio cuando corresponda.
3. Si la tarea modificó archivos, crea un commit con un mensaje claro. Añade al staging sólo los archivos de esta tarea; nunca hagas un commit vacío ni dejes cambios propios sin commit. En un espacio de trabajo compartido, el agente coordinador debe revisar e incluir los cambios de los agentes delegados antes de cerrar.
4. Después del commit, verifica su SHA y que incluya los cambios previstos. Vuelve a revisar el estado para confirmar que no quedaron cambios propios de la tarea sin guardar. No subas cambios preexistentes del usuario.
5. Guarda el estado final del proyecto en ISyMem mediante la integración o destino configurado para este proyecto. Verifica que el guardado terminó y conserva su referencia o ubicación. Nunca guardes secretos en ISyMem.
6. Responde sólo después de completar y verificar el commit y el guardado en ISyMem. Informa en la respuesta el SHA del commit y la referencia de ISyMem.

Si no hubo cambios de archivos, no crees un commit vacío; indica que no hacía falta crear uno y verifica si correspondía guardar un punto de control en ISyMem. Si no puedes crear el commit o la integración de ISyMem no está configurada, bloqueada o no confirma el guardado, no afirmes que la tarea quedó completamente guardada: informa con precisión qué paso falló, qué cambios siguen pendientes y cualquier SHA que sí se haya creado. No inventes una integración, ubicación ni resultado de guardado.

## Mapa
`docs/ARCHITECTURE.md` (módulos, estados) · `docs/API.md` · `docs/MCP.md` · `docs/PAYMENTS.md` · `docs/ESCROW.md` · `docs/ACCEPTANCE.md` · `docs/HACKATHON.md` · `docs/ROADMAP.md` · `docs/RESEARCH.md` (fuentes) · `docs/adr/` · `docs/LOG.md` (decisiones, fallos, limitaciones).

## Delegación
Los módulos tienen frontera de archivo: `src/mcp/`, `src/rae/`, `src/payments/` se pueden encargar a otro agente sin tocar `src/market/` salvo para añadir funciones nuevas. Commits pequeños, uno por paso verificado.

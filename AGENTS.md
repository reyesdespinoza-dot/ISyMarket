# ISyMarket — contrato para agentes

Repositorio independiente (no depende del monorepo ISyCo). Lee esto antes de tocar código.

## Comandos
```
bun install                     # sólo devDependencies (typescript, bun-types)
bun test                        # todas las pruebas; deben pasar para marcar el cambio como estable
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
10. **Worker**: nunca construyas un comando a partir de datos. Operaciones fijas en `src/worker/sandbox.ts`, entrada sólo por stdin, grant humano ligado al `terms_hash`. Sin bwrap el run falla cerrado.
11. **No hagas pagos reales** sin autorización explícita del operador humano.

## Evidencia
Niveles: HYPOTHESIS · OBSERVED · VERIFIED (prueba automatizada) · DEMONSTRATED (demo reproducible con evidencia en `evidence/`). No subas el nivel de una propiedad sin la prueba. Estado actual: `docs/THREAT_MODEL.md`.

## Hashes, expediente y grafo semántico

- El grafo transversal canónico vive en `reyesdespinoza-dot/centro-de-control/GRAFO-SEMANTICO-PROYECTOS.md`. Antes de cerrar una tarea, evalúa si cambió el estado de un proyecto o la evidencia de una relación; actualiza el grafo si corresponde y registra cuando no hubo cambio semántico.
- Cada nodo y relación del grafo incluye el proyecto o componente, el tipo de relación, estado `CONFIRMADA`, `HIPÓTESIS` o `POR VERIFICAR`, fuentes concretas (ruta y SHA del archivo o commit) y fecha de revisión. Una semejanza de tema no demuestra dependencia de código. No inventes relaciones ni incluyas datos personales o secretos.
- Para cada snapshot, exportación o entrega guardada en ISyMem, crea un manifiesto `SHA256SUMS` con el SHA-256 de cada archivo incluido. Excluye `.git`, secretos, `.env`, dependencias, cachés y el propio manifiesto. Guarda también el hash del manifiesto en el expediente o metadatos y verifica los archivos después de copiarlos.
- Calcula SHA-256 con `sha256sum`, `shasum -a 256` o `Get-FileHash -Algorithm SHA256`, según el entorno. El SHA del commit de Git identifica una revisión; no sustituye al SHA-256 de los archivos.
- El expediente de cada cierre registra fecha UTC, proyecto/rama, commit o checkpoint, resultado de pruebas, hash del manifiesto, referencia de ISyMem y estado del grafo.
- Un hash sirve para comprobar integridad; no identifica por sí solo al autor ni constituye una firma digital. Solo afirma que un commit está firmado cuando exista una clave configurada y la firma se valide con `git verify-commit` o el mecanismo equivalente. Nunca guardes claves privadas en el repo ni en ISyMem.
- `scripts/security_evidence.sh` ya crea `SHA256SUMS`; reutiliza ese manifiesto en vez de generar copias inconsistentes.

## Cierre obligatorio de cada tarea
Antes de enviar una respuesta final al usuario:

1. Revisa `git status --short`, `git diff` y `git diff --cached`. Distingue los cambios de esta tarea de los cambios previos del usuario u otros agentes. No incluyas cambios ajenos, secretos, archivos `.env`, cachés, dependencias ni artefactos no solicitados.
2. Valida los cambios con las comprobaciones pertinentes. Para cambios de código, ejecuta las pruebas requeridas arriba y registra su resultado. Las pruebas deben pasar para marcar el cambio como estable.
3. Guarda siempre un checkpoint recuperable de los cambios propios. Si las pruebas pasan, crea un commit claro en la rama de trabajo. Si no pasan y no puedes corregirlas, crea un commit `wip:` en una rama de tarea y deja escrito que no está verificado; no lo fusiones, publiques ni marques como estable. Añade al staging solo archivos de esta tarea y nunca hagas commits vacíos. No dejes cambios propios sin un checkpoint.
4. Verifica el SHA del commit y que contenga los archivos previstos; vuelve a revisar el estado del trabajo. No incluyas cambios previos del usuario. En un espacio compartido, el agente coordinador revisa e integra los cambios delegados.
5. Prepara el `SHA256SUMS` del snapshot exacto que vas a guardar, conserva el expediente descrito arriba y verifica los hashes después de crear o copiar el snapshot.
6. Guarda el estado final en ISyMem usando la integración o destino configurado para este proyecto. Verifica el resultado y conserva su referencia. Nunca guardes secretos en ISyMem.
7. Revisa el grafo semántico transversal y actualízalo si el cambio aporta o modifica relaciones verificadas; registra su SHA y referencia en el expediente.
8. Responde en lenguaje sencillo indicando qué cambió, si las pruebas pasaron, si quedó estable o como WIP, y si commit, hashes, ISyMem y grafo quedaron verificados. No obligues al usuario a memorizar SHAs; inclúyelos como referencias técnicas.

Si no hubo cambios de archivos, no crees un commit vacío; indica que no hacía falta crear uno y verifica si correspondía guardar un punto de control. Si no puedes crear el checkpoint, calcular/verificar hashes, acceder a ISyMem o actualizar una relación necesaria del grafo, informa el bloqueo con precisión y no afirmes que todo quedó guardado. No inventes integraciones, firmas, referencias ni resultados.
## Mapa
`docs/ARCHITECTURE.md` (módulos, estados) · `docs/API.md` · `docs/MCP.md` · `docs/PAYMENTS.md` · `docs/ESCROW.md` · `docs/ACCEPTANCE.md` · `docs/HACKATHON.md` · `docs/ROADMAP.md` · `docs/RESEARCH.md` (fuentes) · `docs/adr/` · `docs/LOG.md` (decisiones, fallos, limitaciones).

## Delegación
Los módulos tienen frontera de archivo: `src/mcp/`, `src/rae/`, `src/payments/` se pueden encargar a otro agente sin tocar `src/market/` salvo para añadir funciones nuevas. Commits pequeños, uno por paso verificado.

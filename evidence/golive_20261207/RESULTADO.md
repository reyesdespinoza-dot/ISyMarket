# Primer cobro CoDi real vía Pey — $0.01 MXN (live)

**Fecha:** 2026-12-07 (CDMX) · **Modo:** `PEY_MODE=live` · **Ruta de cobro:** `OWN_ACCOUNT` (la Integradora cobra a su propia cuenta)
**Comerciante:** perfil propio del operador (`demo_panel`), tienda `panaderia-sol`, producto «Prueba de cobro CoDi» ($0.01 MXN), publicado por acto humano.

## Qué se ejecutó, de extremo a extremo

1. Clave de API demo verificada en **solo lectura** (`GET /transaction/api-key` → 200).
2. Servidor en modo `live` con base nueva fijada a live (`data/golive.sqlite`), webhook público expuesto por el túnel HTTPS del operador, secreto `whsec_` registrado en el portal de pey.
3. Tienda publicada y **pedido público** de $0.01 creado por la API pública (`/v1/public/stores/panaderia-sol/orders`), como lo haría un comprador real.
4. **QR CoDi real** solicitado a `api.pey.mx` (`POST /codi/qr`) → cobro `opy_01m99ajkyqa8qhgj4q4z9kn18c`, estado `REQUESTED`, vigencia 3600 s.
5. El comprador escaneó y aprobó el cargo **con la app de BBVA** (sección CoDi).
6. Pey entregó el **webhook firmado** `codi.qr.payment_received`; la firma Standard Webhooks se verificó con el `whsec_` del portal y el dedupe lo registró: `PROCESSED · order CONFIRMED`.
7. Liquidación registrada desde pey: transacción **`01M99BBWD1J9Y5YAPVRQ113VWP`** (`SETTLEMENT` · `CODI` · 1 centavo), verificada consultando la transacción, no por la palabra de ninguna de las partes.
8. Pedido **`PAID`**, recibo canónico `isymarket.order-receipt/v1` con `receipt_sha256: f8b3983d58899a05a5c1267f712fab8df5a2ff81408b164895fc4c082420488b`, cadena de auditoría verificada (`ok`, 19 eventos) y conciliación contable en cero (`ar_mismatch_cents: 0`).

## Cronología del cobro confirmado (hora de CDMX)

| Hora | Hecho |
|---|---|
| 16:39:17 | Segundo QR `REQUESTED` (servidor reiniciado con `PEY_QR_EXPIRATION_S=3600`) |
| ~16:53 | El comprador escanea y aprueba en BBVA |
| 16:53:09.042 | Webhook `codi.qr.payment_received` recibido y **firma verificada** |
| 16:53:09.416 | Transacción `01M99BBWD1J9Y5YAPVRQ113VWP` verificada; orden `CONFIRMED` |
| 16:53:14 | El vigilante de sondeo (10 s) observa `CONFIRMED` y termina |

El camino **primario** fue el webhook firmado; el sondeo solo lo presenció después.

## Los caminos de falla también se ejercitaron — y quedaron registrados con honestidad

- **2026-12-05:** con la clave sin CoDi habilitado, pey rechazó ambos métodos (`API key does not have CoDi enabled` / `no payment methods enabled`); los cobros quedaron `FAILED`, el pedido `OPEN` (`cobros_todos.json`, filas 1–2). Ningún estado se pintó como pagado.
- **2026-12-07, 13:02–13:17:** el primer QR real venció sin pagar → quedó `EXPIRED`; el segundo QR se emitió **sobre el mismo pedido** (recuperación T25 en vivo).
- **BBVA rechazó el QR vencido** con razón: el cobro ya no existía del lado de pey/Banxico. No fue un fallo del banco ni del importe.

## Qué queda demostrado y qué no

**Demostrado (con evidencia en este directorio):** un cobro CoDi real de extremo a extremo con la Integradora cobrando a su propia cuenta: generación del QR contra la API real, pago en un banco real, **webhook firmado verificado en producción**, liquidación verificada consultando la transacción, recibo con SHA-256 recomputable, auditoría y contabilidad en cero.

**Sigue pendiente (y así se declara):** la autorización §5.4 de los términos de pey para que comercios distintos de la Integradora cobren en cuentas propias, credenciales productivas (no demo), la liquidación para terceros, y la demo pública de GitHub Pages, que por diseño sigue corriendo en `fixture`. Este cobro no convierte a ISyMarket en una integración financiera validada en producción.

## Archivos de este directorio

- `qr_attempto1_vencido_1302-1317.png` · `qr_attempto2_vigente_1639-1739.png` — QRs reales generados por pey (vencido y pagado).
- `pago_attempt2.json` — respuesta del cobro `REQUESTED` del segundo intento.
- `webhook_verificado.json` — el webhook recibido: tipo, SHA-256 del cuerpo, estado `PROCESSED · order CONFIRMED`.
- `transaccion.json` — la liquidación registrada desde pey (`01M99BBWD1J9Y5YAPVRQ113VWP`, `CODI`, verificada).
- `cobros_todos.json` — los cuatro intentos de la base live, incluidos los fallidos.
- `receipt.json` — recibo canónico con su SHA-256.
- `dashboard-live.png` — panel «Mi negocio» en modo live: **$0.01 Cobrado**, «Confirmado por el banco», pedido `Pagado`.
- `sondeo_watch.log` — sondeo cada 10 s que presenció la confirmación.
- `SHA256SUMS.txt` — integridad de todo lo anterior.

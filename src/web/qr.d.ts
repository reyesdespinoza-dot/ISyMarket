/**
 * Declaraciones del encoder de QR vendorizado (paulmillr/qr v0.3.0, MIT OR Apache-2.0).
 * El código vive en `qr.js` (bundle ESM plano, servido como estático `/qr.js`) para que el
 * panel del hackatón §6 «Cobrar con CoDi» genere los QR presenciales sin inyectar markup.
 * Sólo se usa para codificar URLs reales de la tienda; el QR CoDi con importe lo emite Pey
 * por operación cuando el cliente paga.
 */
export type QrOutput = "raw" | "ascii" | "svg" | "gif" | "term";
export interface QrOpts {
  ecc?: "low" | "medium" | "quartile" | "high";
  border?: number;
  scale?: number;
  version?: number;
  mask?: number;
  encoding?: string;
}
export declare const encodeQR: {
  (text: string, output: "raw", opts?: QrOpts): boolean[][];
  (text: string, output: "ascii" | "svg" | "term", opts?: QrOpts): string;
  (text: string, output: "gif", opts?: QrOpts): Uint8Array;
  (text: string, output?: QrOutput, opts?: QrOpts): boolean[][] | string | Uint8Array;
};

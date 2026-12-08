// ISyMarket — captura por voz (prototipo, 12.2026): hablar es el input más rápido.
// El reconocimiento lo hace el navegador (Web Speech API, es-MX). El audio no sale en
// ninguna petición nuestra: la transcripción se escribe en el campo como texto (.value),
// igual que si la persona la hubiera tecleado, y dispara "input" para que el resto de la
// pantalla reaccione igual. Sin soporte del navegador, el botón no aparece (no estorba).
// Invariantes respetados: texto siempre por textContent/value, nunca innerHTML.

const REC = typeof window !== "undefined"
  ? (typeof window.SpeechRecognition === "function" ? window.SpeechRecognition
    : typeof window.webkitSpeechRecognition === "function" ? window.webkitSpeechRecognition
    : null)
  : null;

export function voiceSupported() {
  return !!REC;
}

/**
 * Botón «Hablar» que dicta a un input/textarea y dispara "input" al terminar.
 * Devuelve null si el navegador no soporta reconocimiento de voz.
 */
export function voiceButton(target, { lang = "es-MX", append = false } = {}) {
  if (!REC || !target) return null;
  let rec = null;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "im-voice";
  btn.setAttribute("aria-label", "Dictar en vez de escribir");
  const setLabel = (listening) => {
    btn.classList.toggle("on", listening);
    btn.setAttribute("aria-pressed", listening ? "true" : "false");
    btn.textContent = listening ? "Detener" : "Hablar";
  };
  setLabel(false);
  btn.addEventListener("click", () => {
    if (rec) { rec.stop(); return; }
    rec = new REC();
    rec.lang = lang;
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e) => {
      const said = Array.from(e.results ?? [])
        .flatMap((r) => Array.from(r ?? []))
        .map((alt) => String(alt?.transcript ?? "").trim())
        .filter(Boolean)
        .join(" ");
      if (!said) return;
      target.value = append ? `${String(target.value || "").trim()} ${said}`.trim() : said;
      target.dispatchEvent(new Event("input", { bubbles: true }));
    };
    rec.onend = () => { rec = null; setLabel(false); };
    rec.onerror = rec.onend;
    setLabel(true);
    try { rec.start(); } catch { rec = null; setLabel(false); }
  });
  return btn;
}

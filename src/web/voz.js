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
 * Onda de voz: barras que laten cuando alguien habla (el micrófono escucha o
 * CoDIA dicta). Es el «confeti» reinterpretado como frecuencia viva.
 * El navegador no expone el volumen real ni del micrófono (Web Speech) ni de la
 * voz sintetizada, así que la amplitud es una animación: lee como frecuencia,
 * no calcula una. {@link voiceWave} devuelve { el, setLive }.
 */
export function voiceWave({ bars = 9 } = {}) {
  const el = document.createElement("div");
  el.className = "dz-wave";
  el.setAttribute("aria-hidden", "true");
  for (let i = 0; i < bars; i++) {
    const b = document.createElement("i");
    b.style.setProperty("--i", String(i));
    el.append(b);
  }
  return {
    el,
    setLive(on) { el.classList.toggle("live", !!on); },
    stop() {},
  };
}

/**
 * Botón «Hablar» que dicta a un input/textarea y dispara "input" al terminar.
 * Devuelve null si el navegador no soporta reconocimiento de voz.
 */
export function voiceButton(target, { lang = "es-MX", append = false, wave } = {}) {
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
    rec.onend = () => { rec = null; setLabel(false); wave?.setLive(false); };
    rec.onerror = rec.onend;
    setLabel(true);
    wave?.setLive(true);
    try { rec.start(); } catch { rec = null; setLabel(false); }
  });
  return btn;
}

// Guarda as UTMs do anúncio que trouxe o visitante, para enviá-las junto com o
// pedido (a Utmify usa isso para saber de qual anúncio veio a venda).

const KEY = "eg_tracking";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias
const FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "src", "sck"] as const;

export type Tracking = Partial<Record<(typeof FIELDS)[number], string>>;

/** Chamar quando o site abre: se a URL tiver UTMs, guarda (a mais recente vale). */
export function captureTracking() {
  try {
    const params = new URLSearchParams(window.location.search);
    const found: Tracking = {};
    for (const field of FIELDS) {
      const value = params.get(field);
      if (value) found[field] = value.slice(0, 300);
    }
    if (Object.keys(found).length > 0) {
      localStorage.setItem(KEY, JSON.stringify({ ...found, capturedAt: Date.now() }));
    }
  } catch {
    // localStorage indisponível (ex.: modo privado): segue sem rastreamento
  }
}

/** UTMs guardadas (ou undefined se não houver / se forem antigas demais). */
export function getTracking(): Tracking | undefined {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return undefined;
    const data = JSON.parse(raw);
    if (typeof data.capturedAt === "number" && Date.now() - data.capturedAt > MAX_AGE_MS) return undefined;
    const out: Tracking = {};
    for (const field of FIELDS) {
      if (typeof data[field] === "string") out[field] = data[field].slice(0, 300);
    }
    return Object.keys(out).length > 0 ? out : undefined;
  } catch {
    return undefined;
  }
}

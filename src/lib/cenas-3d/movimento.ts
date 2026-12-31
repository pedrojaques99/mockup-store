/** O mockup em movimento: que recorte da cena e que ponto da arte aparecem em cada instante. Conta pura, igual na prévia e no MP4. */
export type Camera = "parada" | "chega" | "afasta" | "passa" | "gira";
export type ArteMove = "parada" | "entra" | "corre";
export type Formato = "16:9" | "9:16" | "4:5" | "1:1";
export interface Movimento {
  camera: Camera; arte: ArteMove; formato: Formato; segundos: number;
  /** -1 a 1: desloca o recorte para os lados. */
  lado: number;
}
export const MOVIMENTO: Movimento = { camera: "chega", arte: "entra", formato: "9:16", segundos: 6, lado: 0 };
export const FPS = 30;
export const SAIDA: Record<Formato, [number, number]> = { "16:9": [1920, 1080], "9:16": [1080, 1920], "4:5": [1080, 1350], "1:1": [1080, 1080] };

const lim = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const macio = (t: number) => t * t * (3 - 2 * t);

/** Recorte da cena, em fração dela. `t` de 0 a 1; `centro` é o meio da peça. */
export function recorte(m: Movimento, t: number, cena: { w: number; h: number }, centro: [number, number]) {
  const [sw, sh] = SAIDA[m.formato], razao = sw / sh, k = macio(lim(t));
  const zoom = m.camera === "chega" ? 1 + 0.16 * k : m.camera === "afasta" ? 1.16 - 0.16 * k : m.camera === "passa" ? 1.14 : 1;
  const cheio = cena.w / cena.h > razao ? { w: (cena.h * razao) / cena.w, h: 1 } : { w: 1, h: cena.w / razao / cena.h };
  const w = cheio.w / zoom, h = cheio.h / zoom, corre = m.camera === "passa" ? (k - 0.5) * Math.min(0.3, w * 0.5) : 0;
  const x = lim(centro[0] + m.lado * 0.5 + corre - w / 2, 0, Math.max(0, 1 - w)), y = lim(centro[1] - h / 2, 0, Math.max(0, 1 - h));
  return { x, y, w, h };
}

export const quantos = (m: Movimento) => Math.round(m.segundos * FPS);
/** O instante (0 a 1) do quadro `i`. Correndo, o último quadro não repete o primeiro: a volta emenda. */
export const instante = (m: Movimento, i: number) => i / (quantos(m) - (m.arte === "corre" ? 0 : 1));

/** Onde a arte está em `t`. A volta fecha no fim, então o vídeo emenda em repetição. */
export function arteEm(m: Movimento, t: number) {
  return { corre: m.arte === "corre" ? lim(t) : 0, entra: m.arte === "entra" ? macio(lim((t * m.segundos - 0.4) / 1.4)) : 1 };
}

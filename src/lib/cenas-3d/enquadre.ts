/** A arte do usuário dentro da proporção da área: cobrir, conter, mover, girar e fundo. */
import type { AreaArte } from "./tipos";

export interface Arte { arquivo: File; nome: string; img: CanvasImageSource; w: number; h: number; url: string; video?: HTMLVideoElement }
export interface Enquadre {
  modo: "cobrir" | "conter";
  zoom: number; x: number; y: number; giro: 0 | 90 | 180 | 270;
  /** `null` = deixa aparecer a cor da peça. */
  fundo: string | null;
}

const LADO = 3072;
/** Vídeo sobe de novo a cada quadro, e o MP4 sai em 1920 no lado maior: mais que isto não aparece. */
export const LADO_VIDEO = 2048;
export const PAPEL = "#f4f1ea";

export async function lerArte(f: File): Promise<Arte> {
  if (f.type.startsWith("video/")) return lerVideo(f);
  const url = URL.createObjectURL(f), img = new Image();
  img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error(`Não consegui abrir "${f.name}". Use PNG, JPG, WebP ou SVG.`); }
  // SVG sem tamanho próprio chega com 0: desenha num quadrado grande.
  return { arquivo: f, nome: f.name, img, w: img.naturalWidth || 2048, h: img.naturalHeight || 2048, url };
}

/** Vídeo como arte: tela de show, painel, celular. Toca mudo e em volta. */
async function lerVideo(f: File): Promise<Arte> {
  const url = URL.createObjectURL(f), v = document.createElement("video");
  v.muted = v.loop = v.playsInline = true; v.preload = "auto";
  try {
    await new Promise<void>((ok, ruim) => { v.onloadeddata = () => ok(); v.onerror = () => ruim(); v.src = url; });
    if (!v.videoWidth) throw 0;
  } catch { URL.revokeObjectURL(url); throw new Error(`Não consegui abrir "${f.name}". Use MP4 ou WebM.`); }
  return { arquivo: f, nome: f.name, img: v, w: v.videoWidth, h: v.videoHeight, url, video: v };
}

/** Começa cobrindo quando a proporção é parecida. Muito diferente, contém: cortar título é o erro clássico do mockup. */
export function enquadreInicial(area: AreaArte, arte: Arte): Enquadre {
  const razao = arte.w / arte.h / (area.largura / area.altura);
  return { modo: Math.max(razao, 1 / razao) < 1.12 ? "cobrir" : "conter", zoom: 1, x: 0, y: 0, giro: 0, fundo: corDaBorda(arte) };
}

/** Cor comum aos quatro cantos, ou null se forem transparentes ou diferentes. */
export function corDaBorda(arte: Arte): string | null {
  const c = document.createElement("canvas"); c.width = c.height = 16;
  const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(arte.img, 0, 0, 16, 16);
  const d = x.getImageData(0, 0, 16, 16).data, cantos = [0, 15, 240, 255].map((i) => [...d.slice(i * 4, i * 4 + 4)]);
  if (cantos.some((p) => p[3] < 250)) return null;
  // Cantos de cores diferentes não têm "a cor do fundo": a média deles seria uma cor que não está na arte.
  if ([0, 1, 2].some((k) => Math.max(...cantos.map((p) => p[k])) - Math.min(...cantos.map((p) => p[k])) > 24)) return null;
  return "#" + [0, 1, 2].map((k) => Math.round(cantos.reduce((s, p) => s + p[k], 0) / 4).toString(16).padStart(2, "0")).join("");
}

export function tamanhoDaArte(area: AreaArte, lado = LADO) {
  const r = area.largura / area.altura;
  return r >= 1 ? { w: lado, h: Math.round(lado / r) } : { w: Math.round(lado * r), h: lado };
}

/** `c` recebe o desenho: quem compõe toda hora passa sempre a mesma folha. */
export function compoe(area: AreaArte, arte: Arte | null, e: Enquadre | null, corDaPeca: string | undefined, guia: boolean, c = document.createElement("canvas"), lado = LADO): HTMLCanvasElement {
  const { w, h } = tamanhoDaArte(area, lado); c.width = w; c.height = h;
  const x = c.getContext("2d")!; x.imageSmoothingQuality = "high";
  const vazio = corDaPeca ?? PAPEL;
  x.fillStyle = arte && e?.fundo ? e.fundo : vazio; x.fillRect(0, 0, w, h);
  if (arte && e) {
    const deitada = e.giro % 180 !== 0, aw = deitada ? arte.h : arte.w, ah = deitada ? arte.w : arte.h;
    const k = (e.modo === "cobrir" ? Math.max(w / aw, h / ah) : Math.min(w / aw, h / ah)) * e.zoom;
    x.translate(w / 2 + e.x * w, h / 2 + e.y * h); x.rotate((e.giro * Math.PI) / 180);
    x.drawImage(arte.img, (-arte.w * k) / 2, (-arte.h * k) / 2, arte.w * k, arte.h * k);
  } else if (guia) {
    const claro = parseInt(vazio.slice(1, 3), 16) * 0.3 + parseInt(vazio.slice(3, 5), 16) * 0.59 + parseInt(vazio.slice(5, 7), 16) * 0.11 > 130;
    const m = Math.min(w, h), t = Math.min(m * 0.11, w * 0.085); x.strokeStyle = x.fillStyle = claro ? "rgba(0,0,0,.42)" : "rgba(255,255,255,.5)";
    x.lineWidth = m * 0.006; x.setLineDash([m * 0.03, m * 0.02]); x.strokeRect(m * 0.06, m * 0.06, w - m * 0.12, h - m * 0.12);
    x.font = `500 ${t}px system-ui, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("Sua arte aqui", w / 2, h / 2);
  }
  return c;
}

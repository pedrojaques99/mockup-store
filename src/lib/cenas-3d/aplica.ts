/** Estado do estúdio → motor. Usado pela tela, pela exportação e pela galeria. */
import { useCenas3D } from "@/stores/cenas-3d";
import { compoe } from "./enquadre";
import { Motor } from "./motor";
import { ehArte, ehCor, type Cena3D } from "./tipos";

/** O que o desenho lê do estúdio. A gravação tira uma cópia no começo: mexer num slider no meio não entra no vídeo. */
export type Projeto = Pick<ReturnType<typeof useCenas3D.getState>, "artes" | "cores" | "fiel" | "grao">;

export function ajustesDe(c: Cena3D, s: Projeto = useCenas3D.getState()) {
  const cores = Object.fromEntries(c.areas.filter(ehCor).flatMap((a) => { const k = s.cores[`${c.cena}/${a.id}`]; return k ? [[a.id, k]] : []; }));
  return { cores, fiel: s.fiel ? 1 : 0, grao: s.grao };
}

let rascunho: HTMLCanvasElement | undefined;
/** Uma folha só para compor. Uma nova por desenho são 36 MB por vez, e o celular fecha a aba antes de o navegador recolher. */
export const folha = () => (rascunho ??= document.createElement("canvas"));

/** `so` limita às áreas que mudaram: compor e subir textura é a parte cara. */
export function aplica(m: Motor, guia: boolean, so?: Set<string>, s: Projeto = useCenas3D.getState()) {
  const c = m.cena, aj = ajustesDe(c, s);
  for (const a of c.areas.filter(ehArte)) {
    if (so && !so.has(a.id)) continue;
    const v = s.artes[`${c.cena}/${a.id}`];
    const crua = !v?.arte && m.pecaOriginal(a, aj);
    m.poeArte(a.id, compoe(a, v?.arte ?? null, v?.enquadre ?? null, m.corDaPeca(a, aj, crua), guia, folha()), crua);
  }
  m.desenha(aj);
}

export const emBlob = (c: HTMLCanvasElement, tipo: "png" | "jpg") =>
  new Promise<Blob>((ok, ruim) => c.toBlob((b) => (b ? ok(b) : ruim(new Error("O navegador não conseguiu gerar a imagem."))), tipo === "png" ? "image/png" : "image/jpeg", 0.94));

const noDedo = () => matchMedia("(pointer: coarse)").matches;

/** No celular abre a folha de compartilhar, que salva direto nas Fotos. No computador, baixa. */
export async function entrega(b: Blob, nome: string) {
  const f = new File([b], nome, { type: b.type });
  if (noDedo() && navigator.canShare?.({ files: [f] })) {
    try { return await navigator.share({ files: [f] }); }
    // Fechou a folha: não baixa por cima. Qualquer outra recusa (o toque expirou no render) cai no download.
    catch (e) { if (e instanceof DOMException && e.name === "AbortError") return; }
  }
  baixa(b, nome);
}

export function baixa(b: Blob, nome: string) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Abre a cena fora da tela, aplica o estado e devolve a imagem. `largura` reduz para miniatura. */
export async function fotografa(cena: Cena3D, op: { tipo: "png" | "jpg"; alto?: boolean; largura?: number; sinal?: AbortSignal }) {
  const tela = document.createElement("canvas"), m = await Motor.abrir(cena, tela, { alto: op.alto, sinal: op.sinal });
  try {
    aplica(m, false);
    if (!op.largura) return await emBlob(tela, op.tipo);
    const p = document.createElement("canvas"); p.width = op.largura; p.height = Math.round((op.largura * cena.h) / cena.w);
    const x = p.getContext("2d")!; x.imageSmoothingQuality = "high"; x.drawImage(tela, 0, 0, p.width, p.height);
    return await emBlob(p, op.tipo);
  } finally { m.fecha(); }
}

/** Do motor ao MP4, na máquina de quem usa: a placa desenha, o navegador codifica. Nada sobe para servidor. */
import { useCenas3D } from "@/stores/cenas-3d";
import { ajustesDe, aplica, folha, type Projeto } from "./aplica";
import { Clipe, pegaClipe, type ClipeInfo } from "./clipe";
import { compoe, LADO_VIDEO, PAPEL } from "./enquadre";
import { hexRgb, Motor, type Quadro } from "./motor";
import { arteEm, FPS, instante, quantos, recorte, SAIDA, type Movimento } from "./movimento";
import { ehArte, type Cena3D } from "./tipos";

type MB = typeof import("mediabunny");
type Quadros = Record<string, CanvasImageSource>;

/** Desenha o instante `t` (0 a 1) no motor e copia o recorte para `x`. */
export function pintaQuadro(m: Motor, x: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, mov: Movimento, t: number, centro: [number, number], s: Projeto = useCenas3D.getState()) {
  const c = m.cena, aj = ajustesDe(c, s), q = arteEm(mov, t);
  const quadros: Record<string, Quadro> = Object.fromEntries(c.areas.filter(ehArte).filter((a) => s.artes[`${c.cena}/${a.id}`]).map((a) => [a.id, { ...q, vazio: m.corDaPeca(a, aj) ?? PAPEL }]));
  m.desenha(aj, quadros);
  const r = recorte(mov, t, c, centro), { width: w, height: h } = x.canvas;
  x.imageSmoothingQuality = "high";
  x.drawImage(m.tela, r.x * c.w, r.y * c.h, r.w * c.w, r.h * c.h, 0, 0, w, h);
}

/** Arte em vídeo: sobe o quadro atual (o da tela, ou o que o decodificador entregou). */
export function sobeVideo(m: Motor, quadro?: Quadros, s: Projeto = useCenas3D.getState()) {
  const c = m.cena, aj = ajustesDe(c, s);
  for (const a of c.areas.filter(ehArte)) {
    const v = s.artes[`${c.cena}/${a.id}`];
    if (v?.arte.video && !a.some) m.poeArte(a.id, compoe(a, { ...v.arte, img: quadro?.[a.id] ?? v.arte.img }, v.enquadre, m.corDaPeca(a, aj), false, folha(), LADO_VIDEO), false, true);
  }
}

/** Monta a câmera 3D. `veste` põe a arte do projeto (ou só um quadro novo dela) e `pinta` recebe o quadro do filme e o número dele. */
export function preparaClipe(m: Motor, info: ClipeInfo, s: Projeto = useCenas3D.getState()) {
  const c = m.cena, a = c.areas.filter(ehArte).find((x) => x.id === info.area);
  if (!a) throw new Error("A câmera 3D desta cena não combina com ela. Baixe a cena de novo.");
  const k = new Clipe(info, m), n = info.quadros.length;
  let aj = ajustesDe(c, s), v = s.artes[`${c.cena}/${a.id}`], cor = PAPEL;
  const veste = (p: Projeto, quadro?: CanvasImageSource) => {
    aj = ajustesDe(c, p); v = p.artes[`${c.cena}/${a.id}`]; cor = m.corDaPeca(a, aj) ?? PAPEL;
    const filme = !!v?.arte.video;
    k.poeArte(compoe(a, v ? { ...v.arte, img: quadro ?? v.arte.img } : null, v?.enquadre ?? null, cor, false, folha(), filme ? LADO_VIDEO : undefined), filme);
  };
  veste(s);
  return {
    area: a.id, tela: k.tela, veste, video: () => v?.arte.video, perdido: () => k.perdido, fecha: () => k.fecha(),
    pinta: (q: TexImageSource, i: number, mov: Movimento) => k.desenha(q, i, { fiel: aj.fiel, grao: aj.grao, vazio: hexRgb(cor), entra: v ? arteEm({ ...mov, segundos: n / info.fps }, i / n).entra : 1 }),
  };
}

const SEM_VIDEO = "Este navegador não grava vídeo. Abra no Chrome, no Edge ou no Safari atualizado.";
const PAROU = "A gravação parou no meio. Feche outras abas pesadas e tente de novo.";
interface Opcoes { progresso: (f: number) => void; sinal?: AbortSignal }

/** Os quadros das artes em vídeo nos instantes pedidos, um avanço por chamada. Cada volta do filme relê do começo. */
async function filmesDe(mb: MB, c: Cena3D, s: Projeto, tempos: number[], so?: string) {
  const abertos: { id: string; quadros: AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas } | null, void, unknown>; entrada: InstanceType<MB["Input"]> }[] = [];
  const fecha = () => { for (const f of abertos) { void f.quadros.return(); f.entrada.dispose(); } };
  try {
    for (const a of c.areas.filter(ehArte)) {
      const arte = s.artes[`${c.cena}/${a.id}`]?.arte;
      if (!arte?.video || a.some || (so && a.id !== so)) continue;
      const entrada = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(arte.arquivo) });
      const pista = await entrada.getPrimaryVideoTrack().catch(() => null);
      if (!pista || !(await pista.canDecode())) { entrada.dispose(); throw new Error(`Este navegador não lê "${arte.nome}". Tente em MP4 H.264.`); }
      const t0 = await pista.getFirstTimestamp(), dura = (await pista.computeDuration()) - t0;
      // Em fila, cada pacote decodifica uma vez só. Pedir um quadro por vez volta sempre ao último quadro-chave.
      abertos.push({ id: a.id, entrada, quadros: new mb.CanvasSink(pista, { poolSize: 2 }).canvasesAtTimestamps(tempos.map((t) => t0 + (dura > 0 ? t % dura : 0))) });
    }
  } catch (e) { fecha(); throw e; }
  return { tem: abertos.length > 0, fecha, async proximo() {
    const q: Quadros = {};
    await Promise.all(abertos.map(async (f) => { const r = await f.quadros.next(); if (!r.done && r.value) q[f.id] = r.value.canvas; }));
    return q;
  } };
}

/** Codifica `n` quadros da `tela`. `pinta` põe o quadro `i` nela. */
async function codifica(mb: MB, tela: HTMLCanvasElement, fps: number, n: number, pinta: (i: number) => unknown, op: Opcoes): Promise<Blob> {
  const quality = new mb.Quality({ bitrate: 16e6 });
  const codec = await mb.getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width: tela.width, height: tela.height, quality });
  if (!codec) throw new Error(SEM_VIDEO);
  const saida = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
  try {
    const fonte = new mb.CanvasSource(tela, { codec, quality, keyFrameInterval: 1 });
    saida.addVideoTrack(fonte, { frameRate: fps }); await saida.start();
    for (let i = 0; i < n; i++) {
      op.sinal?.throwIfAborted();
      await pinta(i);
      await fonte.add(i / fps, 1 / fps);
      op.progresso((i + 1) / n);
      // Devolve a vez para a tela: a barra anda e o cancelar responde.
      if (i % 5 === 4) await new Promise((r) => setTimeout(r));
    }
    await saida.finalize();
    return new Blob([saida.target.buffer!], { type: "video/mp4" });
  } catch (e) {
    if (saida.state !== "finalized") await saida.cancel().catch(() => {});
    if (op.sinal?.aborted) throw e;
    // Aqui só chega erro do navegador (codificador, memória, placa), em inglês: vira um recado que dá para seguir.
    console.warn("gravação da cena 3D:", e);
    throw new Error(PAROU, { cause: e });
  }
}
const inteira = (m: { perdido: boolean }) => { if (m.perdido) throw new Error("contexto WebGL perdido"); };

/** A câmera 3D em MP4: decodifica o filme da cena, põe a arte e codifica de novo. */
async function gravaClipe(mb: MB, m: Motor, mov: Movimento, s: Projeto, op: Opcoes): Promise<Blob> {
  const desiste = new Promise<never>((_, nao) => op.sinal?.addEventListener("abort", () => nao(op.sinal!.reason), { once: true }));
  const { info, filme } = await Promise.race([pegaClipe(m.cena), desiste]), n = info.quadros.length, entrada = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(filme) });
  let k: ReturnType<typeof preparaClipe> | undefined, artes: Awaited<ReturnType<typeof filmesDe>> | undefined;
  try {
    const pista = await entrada.getPrimaryVideoTrack();
    if (!pista || !(await pista.canDecode())) throw new Error(SEM_VIDEO);
    k = preparaClipe(m, info, s); artes = await filmesDe(mb, m.cena, s, info.quadros.map((_, i) => i / info.fps), k.area);
    const { pinta, veste, area, tela, perdido } = k, { proximo, tem } = artes, quadros = new mb.CanvasSink(pista, { poolSize: 2 }).canvases();
    return await codifica(mb, tela, info.fps, n, async (i) => {
      const q = await quadros.next(), a = tem ? (await proximo())[area] : undefined;
      if (a) veste(s, a);
      if (q.value) pinta(q.value.canvas, i, mov);
      inteira({ perdido: perdido() });
    }, op);
  } finally { artes?.fecha(); k?.fecha(); entrada.dispose(); }
}

/**
 * `motor` é o que já está na tela, e serve sempre que a gravação não pede as camadas de 3840:
 * abrir outro igual dobraria a memória da placa, que é o que falta no celular.
 */
export async function gravaMp4(cena: Cena3D, mov: Movimento, foco: string, op: Opcoes & { alto: boolean; motor?: Motor | null; abrindo?: (f: number) => void }): Promise<Blob> {
  if (typeof VideoEncoder === "undefined") throw new Error(SEM_VIDEO);
  const s: Projeto = { ...useCenas3D.getState() }, mb = await import("mediabunny"), gira = mov.camera === "gira";
  const meu = (op.alto && !gira) || !op.motor || op.motor.perdido;
  const m = meu ? await Motor.abrir(cena, document.createElement("canvas"), { alto: op.alto && !gira, sinal: op.sinal, progresso: op.abrindo }) : op.motor!;
  try {
    if (gira) return await gravaClipe(mb, m, mov, s, op);
    const tela = document.createElement("canvas"), n = quantos(mov); [tela.width, tela.height] = SAIDA[mov.formato];
    const x = tela.getContext("2d", { alpha: false })!, centro = m.centro(foco), filmes = await filmesDe(mb, cena, s, Array.from({ length: n }, (_, i) => i / FPS));
    try {
      aplica(m, false, undefined, s);
      return await codifica(mb, tela, FPS, n, async (i) => {
        if (filmes.tem) sobeVideo(m, await filmes.proximo(), s);
        pintaQuadro(m, x, mov, instante(mov, i), centro, s);
        inteira(m);
      }, op);
    } finally { filmes.fecha(); }
  } finally { if (meu) m.fecha(); }
}

/** Do motor ao MP4, na máquina de quem usa: a placa desenha, o navegador codifica. Nada sobe para servidor. */
import { useCenas3D } from "@/stores/cenas-3d";
import { ajustesDe, aplica } from "./aplica";
import { Clipe, pegaClipe, type ClipeInfo } from "./clipe";
import { compoe, PAPEL } from "./enquadre";
import { hexRgb, Motor, type Quadro } from "./motor";
import { arteEm, FPS, recorte, SAIDA, type Movimento } from "./movimento";
import { ehArte, type Cena3D } from "./tipos";

/** Desenha o instante `t` (0 a 1) no motor e copia o recorte para `x`. */
export function pintaQuadro(m: Motor, x: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, mov: Movimento, t: number, centro: [number, number]) {
  const c = m.cena, aj = ajustesDe(c), { artes } = useCenas3D.getState(), q = arteEm(mov, t);
  const quadros: Record<string, Quadro> = Object.fromEntries(c.areas.filter(ehArte).filter((a) => artes[`${c.cena}/${a.id}`]).map((a) => [a.id, { ...q, vazio: m.corDaPeca(a, aj) ?? PAPEL }]));
  m.desenha(aj, quadros);
  const r = recorte(mov, t, c, centro), { width: w, height: h } = x.canvas;
  x.imageSmoothingQuality = "high";
  x.drawImage(m.tela, r.x * c.w, r.y * c.h, r.w * c.w, r.h * c.h, 0, 0, w, h);
}

/** Arte em vídeo: sobe o quadro atual (o da tela, ou o que o decodificador entregou). */
export function sobeVideo(m: Motor, quadro?: Record<string, CanvasImageSource>) {
  const c = m.cena, aj = ajustesDe(c), { artes } = useCenas3D.getState();
  for (const a of c.areas.filter(ehArte)) {
    const v = artes[`${c.cena}/${a.id}`];
    if (v?.arte.video) m.poeArte(a.id, compoe(a, { ...v.arte, img: quadro?.[a.id] ?? v.arte.img }, v.enquadre, m.corDaPeca(a, aj), false));
  }
}

/** Monta a câmera 3D com a arte de agora. `pinta` recebe o quadro do filme e o número dele. */
export function preparaClipe(m: Motor, info: ClipeInfo, mov: Movimento) {
  const c = m.cena, aj = ajustesDe(c), a = c.areas.filter(ehArte).find((x) => x.id === info.area)!, v = useCenas3D.getState().artes[`${c.cena}/${a.id}`], cor = m.corDaPeca(a, aj) ?? PAPEL, k = new Clipe(info, m);
  k.poeArte(compoe(a, v?.arte ?? null, v?.enquadre ?? null, cor, false));
  const n = info.quadros.length, vazio = hexRgb(cor);
  return { tela: k.tela, fecha: () => k.fecha(), pinta: (q: TexImageSource, i: number) => k.desenha(q, i, { fiel: aj.fiel, grao: aj.grao, vazio, entra: v ? arteEm({ ...mov, segundos: n / info.fps }, i / n).entra : 1 }) };
}

/** A câmera 3D em MP4: decodifica o filme da cena, põe a arte e codifica de novo. */
async function gravaClipe(m: Motor, mov: Movimento, op: { progresso: (f: number) => void; sinal?: AbortSignal }): Promise<Blob> {
  const mb = await import("mediabunny"), { info, filme } = await pegaClipe(m.cena, op.sinal), quality = new mb.Quality({ bitrate: 16e6 });
  const codec = typeof VideoEncoder === "undefined" ? null : await mb.getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width: info.w, height: info.h, quality });
  if (!codec) throw new Error(SEM_VIDEO);
  const pista = await new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(filme) }).getPrimaryVideoTrack();
  if (!pista || !(await pista.canDecode())) throw new Error(SEM_VIDEO);
  const k = preparaClipe(m, info, mov), saida = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
  try {
    const fonte = new mb.CanvasSource(k.tela, { codec, quality, keyFrameInterval: 1 }); let i = 0;
    saida.addVideoTrack(fonte, { frameRate: info.fps }); await saida.start();
    for await (const q of new mb.CanvasSink(pista, { poolSize: 2 }).canvases()) {
      op.sinal?.throwIfAborted();
      k.pinta(q.canvas, i); await fonte.add(i / info.fps, 1 / info.fps); op.progresso(++i / info.quadros.length);
    }
    await saida.finalize();
    return new Blob([saida.target.buffer!], { type: "video/mp4" });
  } catch (e) { if (saida.state !== "finalized") await saida.cancel().catch(() => {}); throw e; } finally { k.fecha(); }
}

const SEM_VIDEO = "Este navegador não grava vídeo. Abra no Chrome, no Edge ou no Safari atualizado.";

export async function gravaMp4(cena: Cena3D, mov: Movimento, foco: string, op: { alto: boolean; progresso: (f: number) => void; sinal?: AbortSignal }): Promise<Blob> {
  const mb = await import("mediabunny"), [w, h] = SAIDA[mov.formato], formato = new mb.Mp4OutputFormat({ fastStart: "in-memory" }), quality = new mb.Quality({ bitrate: 16e6 });
  const codec = typeof VideoEncoder === "undefined" ? null : await mb.getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width: w, height: h, quality });
  if (!codec) throw new Error(SEM_VIDEO);
  const m = await Motor.abrir(cena, document.createElement("canvas"), { alto: op.alto && mov.camera !== "gira", sinal: op.sinal });
  if (mov.camera === "gira") try { return await gravaClipe(m, mov, op); } finally { m.fecha(); }
  const saida = new mb.Output({ format: formato, target: new mb.BufferTarget() });
  try {
    const tela = document.createElement("canvas"); tela.width = w; tela.height = h;
    const x = tela.getContext("2d", { alpha: false })!, fonte = new mb.CanvasSource(tela, { codec, quality, keyFrameInterval: 1 });
    saida.addVideoTrack(fonte, { frameRate: FPS });
    await saida.start();
    aplica(m, false);
    const { artes } = useCenas3D.getState(), filmes: { id: string; dura: number; le: (t: number) => Promise<CanvasImageSource | undefined> }[] = [];
    for (const a of cena.areas.filter(ehArte)) {
      const arte = artes[`${cena.cena}/${a.id}`]?.arte;
      if (!arte?.video) continue;
      const pista = await new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(arte.arquivo) }).getPrimaryVideoTrack();
      if (!pista || !(await pista.canDecode())) throw new Error(`Este navegador não lê "${arte.nome}". Tente em MP4 H.264.`);
      const leitor = new mb.CanvasSink(pista, { poolSize: 2 }), t0 = await pista.getFirstTimestamp();
      filmes.push({ id: a.id, dura: (await pista.computeDuration()) - t0, le: async (t) => (await leitor.getCanvas(t0 + t))?.canvas });
    }
    const n = Math.round(mov.segundos * FPS), centro = m.centro(foco);
    for (let i = 0; i < n; i++) {
      op.sinal?.throwIfAborted();
      if (filmes.length) {
        const q = Object.fromEntries((await Promise.all(filmes.map(async (f) => [f.id, await f.le((i / FPS) % f.dura)] as const))).filter((p): p is readonly [string, CanvasImageSource] => !!p[1]));
        sobeVideo(m, q);
      }
      pintaQuadro(m, x, mov, mov.arte === "corre" ? i / n : i / (n - 1), centro);
      await fonte.add(i / FPS, 1 / FPS);
      op.progresso((i + 1) / n);
      // Devolve a vez para a tela: a barra anda e o cancelar responde.
      if (i % 5 === 4) await new Promise((r) => setTimeout(r));
    }
    await saida.finalize();
    return new Blob([saida.target.buffer!], { type: "video/mp4" });
  } catch (e) { if (saida.state !== "finalized") await saida.cancel().catch(() => {}); throw e; } finally { m.fecha(); }
}

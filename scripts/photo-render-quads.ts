/**
 * Render de foto com cantos (quads) dados à mão, várias superfícies em sequência.
 * Mesma engine do photo-mockup-batch (luz extraída da foto + renderScene), só que
 * sem a detecção por IA: serve para foto real de cliente, onde a superfície já tem
 * coisa colada (adesivo velho, texto) e não há placeholder magenta.
 *
 *   bun scripts/photo-render-quads.ts <job.json>
 *
 * job.json:
 * {
 *   "photo": "foto.jpg",            // foto original (a luz sai dela)
 *   "out": "saida.png",
 *   "preBlur": 14,                  // desfoca a foto antes de extrair a luz: some o que já estava impresso
 *   "multiplyOpacity": 0.2,         // opcional, sombra
 *   "keepMask": "mascara.png",      // opcional: branco = pixel da foto que volta POR CIMA (puxador, fechadura, caixilho)
 *   "surfaces": [                   // aplicadas em ordem, cada uma sobre o resultado da anterior
 *     { "art": "arte.png", "surfaceType": "poster",
 *       "quad": [[tlx,tly],[trx,try],[brx,bry],[blx,bly]],
 *       "band": [0.34, 0.57] }      // opcional: só uma faixa vertical do quad (0 = topo, 1 = base)
 *   ]
 * }
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import sharp from "sharp";
import { extractGrayscaleLayers, extractMask } from "../src/lib/photo-shadow";
import { buildPhotoSceneDoc } from "../src/lib/photo-scene";

type P = [number, number];
const job = JSON.parse(await readFile(process.argv[2], "utf-8"));
const base = dirname(resolve(process.argv[2]));
const abs = (p: string) => resolve(base, p);

const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function bandQuad(q: P[], v0: number, v1: number): P[] {
  const [tl, tr, br, bl] = q;
  return [lerp(tl, bl, v0), lerp(tr, br, v0), lerp(tr, br, v1), lerp(tl, bl, v1)];
}
const toQuad = (q: P[]) => ({ tl: { x: q[0][0], y: q[0][1] }, tr: { x: q[1][0], y: q[1][1] }, br: { x: q[2][0], y: q[2][1] }, bl: { x: q[3][0], y: q[3][1] } });

const { createNodeAdapter, renderScene } = await import("@visant/psd-engine");
const { createCanvas, loadImage, toBuffer } = await createNodeAdapter();

const photoBuf = await readFile(abs(job.photo));
const meta = await sharp(photoBuf).metadata();
const W = meta.width!, H = meta.height!;
let current: Buffer = await sharp(photoBuf).png().toBuffer();

for (const s of job.surfaces) {
  const q: P[] = s.band ? bandQuad(s.quad, s.band[0], s.band[1]) : s.quad;
  const quad = toQuad(q);
  // luz sempre da foto ORIGINAL desfocada: o adesivo velho não vira sombra
  const [{ screen, multiply }, maskBuf] = await Promise.all([
    extractGrayscaleLayers(photoBuf, quad, undefined, 0, job.preBlur ?? 14),
    extractMask(W, H, quad),
  ]);
  const analysis: any = { quad, surfaceType: s.surfaceType ?? "poster", material: "glass", hasOcclusion: false, occlusionDesc: "", lightingDir: "", confidence: 1, imageWidth: W, imageHeight: H };
  const doc = buildPhotoSceneDoc(analysis, { multiplyOpacity: job.multiplyOpacity ?? 0.2, ...(s.sceneOpts ?? {}) });
  // a arte vem em escala real (mm); a engine enquadra em cover no plano innerW×innerH,
  // que tem a proporção APARENTE do quad. Esticar para o plano = a homografia devolve a proporção real.
  const face = (doc as any).faces[0];
  const artBuf = await sharp(await readFile(abs(s.art))).resize(face.innerW * 2, face.innerH * 2, { fit: "fill" }).png().toBuffer();
  const [photoImg, mulImg, scrImg, maskImg, artImg] = await Promise.all([
    loadImage(current), loadImage(multiply), loadImage(screen), loadImage(maskBuf), loadImage(artBuf),
  ]);
  const canvas = renderScene(doc, { photo: photoImg, light_multiply: mulImg, light_screen: scrImg, mask: maskImg } as any, { surface: artImg } as any, createCanvas as any);
  current = toBuffer(canvas as any, "image/png") as Buffer;
  console.log(`  ✓ ${s.art}`);
}
// recorte: o que fica na frente do vidro volta da foto por cima do adesivo
if (job.keepMask) {
  const alpha = await sharp(await readFile(abs(job.keepMask))).resize(W, H).extractChannel(0).raw().toBuffer();
  // em dois passos: no mesmo pipeline o sharp roda removeAlpha DEPOIS do joinChannel e o alpha some
  const rgb = await sharp(photoBuf).removeAlpha().raw().toBuffer();
  const rgba = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } })
    .joinChannel(alpha, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer();
  current = await sharp(current).composite([{ input: rgba }]).png().toBuffer();
}
await writeFile(abs(job.out), current);
console.log(abs(job.out));

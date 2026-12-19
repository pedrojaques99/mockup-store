/// <reference lib="webworker" />
/**
 * Client-side PSD preview renderer.
 * Runs in a Web Worker — uses OffscreenCanvas + psd-engine (SSOT).
 * Only used for preview renders; final export still goes to render-server.
 *
 * PSD is fetched once and cached inside the worker by path.
 * Subsequent previews for the same PSD (crop/zoom changes) skip the fetch.
 */

import * as agPsd from "ag-psd";
import {
  flattenLayers,
  replaceLinkedSmartObjects,
  composePsd,
  preloadDisplacementMaps,
  resolveSoTarget,
  createBrowserFsCallbacks,
  applyHideRules,
  applyColorOverrides,
} from "@visant/psd-engine";

export type ArtSlot = { smartObject?: string; artBase64: string };

export interface RenderRequest {
  id: number;
  psdPath: string;
  arts: ArtSlot[];
  hideLayers?: string[];
  /** Cor sólida por camada: { [path]: "#rrggbb" }. */
  colors?: Record<string, string>;
}

export interface RenderResponse {
  id: number;
  blob?: Blob;
  error?: string;
}

const createCanvas = (w: number, h: number): OffscreenCanvas =>
  new OffscreenCanvas(w, h);

agPsd.initializeCanvas(createCanvas as any);

// PSD binary cache: keyed by psdPath, com teto de memória e despejo LRU. Sem
// teto, uma sessão longa navegando dezenas de PSDs de 100-200MB cada crescia
// sem limite — o Map preserva ordem de inserção, e reinserir uma chave
// existente (`touchLru`) a move pro fim, então o mais antigo do início é
// sempre o menos usado recentemente.
const psdCache = new Map<string, ArrayBuffer>();
const MAX_CACHE_BYTES = 400 * 1024 * 1024; // ~2-3 PSDs do acervo por vez
let cacheBytes = 0;

function touchLru(path: string) {
  const buf = psdCache.get(path);
  if (!buf) return;
  psdCache.delete(path);
  psdCache.set(path, buf);
}

function cacheSet(path: string, buf: ArrayBuffer) {
  psdCache.set(path, buf);
  cacheBytes += buf.byteLength;
  while (cacheBytes > MAX_CACHE_BYTES && psdCache.size > 1) {
    const oldestKey = psdCache.keys().next().value as string;
    cacheBytes -= (psdCache.get(oldestKey) as ArrayBuffer).byteLength;
    psdCache.delete(oldestKey);
  }
}

// Trocar de mockup no meio de uma prévia não cancelava o fetch anterior — o
// PSD velho (100-200+MB, direto do H: montado) continuava baixando em segundo
// plano enquanto o novo começava. Clicar rápido entre cards empilhava vários
// fetches gigantes concorrentes disputando as ~6 conexões por origem do
// Chrome, e um deles estourava com "Failed to fetch" sem relação nenhuma com
// o mockup que estava na tela.
//
// `currentAbort` vale pro PASSE DE RENDER inteiro (um `onmessage`), não por
// arquivo — um PSD referencia várias malhas de displacement que carregam em
// paralelo DENTRO do mesmo passe (`preloadDisplacementMaps`), e abortar uma
// só porque outra começou do lado quebraria essas concorrentes legítimas. O
// que cancela tudo é um MOCKUP NOVO suplantando o anterior — não qualquer
// `onmessage` novo: dois pedidos seguidos pro MESMO `psdPath` (só mudou cor ou
// recorte) reaproveitam o controller em voo, senão o segundo pedido abortava
// debaixo do próprio fetch que ele também está esperando.
let currentAbort: AbortController | null = null;
let currentMainPath: string | null = null;

// Dedupe por caminho: dois pedidos concorrentes do MESMO arquivo (o principal
// e uma malha de displacement que aponta pra ele, ou duas malhas iguais)
// esperam a MESMA promise em vez de baixar os 100-200MB duas vezes. Map (não
// um único par path/promise) porque vários arquivos DIFERENTES — principal +
// N malhas — legitimamente voam ao mesmo tempo no mesmo passe.
const inFlight = new Map<string, Promise<ArrayBuffer>>();

const psdFetcher = (path: string): Promise<ArrayBuffer> => {
  const cached = psdCache.get(path);
  if (cached) { touchLru(path); return Promise.resolve(cached); }

  const existing = inFlight.get(path);
  if (existing) return existing;

  const promise = (async () => {
    const r = await fetch(`/api/psd-binary?path=${encodeURIComponent(path)}`, {
      signal: currentAbort?.signal,
    });
    if (!r.ok) throw new Error(`psd-binary ${r.status}: ${path}`);
    const buf = await r.arrayBuffer();
    cacheSet(path, buf);
    return buf;
  })().finally(() => inFlight.delete(path));

  inFlight.set(path, promise);
  return promise;
};

const browserFs = createBrowserFsCallbacks(psdFetcher);

// Tracks the id of the latest request so stale renders can be cancelled.
let currentId = -1;

self.onmessage = async (e: MessageEvent<RenderRequest>) => {
  const { id, psdPath, arts, hideLayers = [], colors } = e.data;
  if (psdPath !== currentMainPath) {
    // Mockup DIFERENTE do que está em voo: os fetches do passe anterior (PSD
    // principal + as malhas dele) não servem mais ninguém — cancela.
    currentAbort?.abort();
    currentAbort = new AbortController();
    currentMainPath = psdPath;
  }
  // Mesmo `psdPath`: currentAbort não muda de propósito — ver comentário acima.
  currentId = id;

  try {
    const psdBuffer = await psdFetcher(psdPath);
    if (currentId !== id) return; // cancelled while fetching

    const psd = agPsd.readPsd(psdBuffer, { skipThumbnail: true });
    const allLayers = flattenLayers((psd as any).children ?? []);

    // Cor sólida ANTES de compor — a prévia precisa mostrar a mesma coisa que o
    // render final, senão o usuário escolhe a cor num lugar e descobre no outro.
    if (colors && Object.keys(colors).length) {
      applyColorOverrides(allLayers, colors, createCanvas as any);
    }

    await preloadDisplacementMaps(
      allLayers,
      psdPath,
      createCanvas as any,
      browserFs,
      (buf: ArrayBufferLike, opts?: any) => agPsd.readPsd(buf as any, opts),
    );
    if (currentId !== id) return;

    const replacedNames = new Set<string>();
    for (const { smartObject, artBase64 } of arts) {
      if (currentId !== id) return;

      const target = resolveSoTarget(allLayers, smartObject ?? "Your design");
      if (!target) continue;

      const res = await fetch(artBase64);
      const blob = await res.blob();
      const artImg = await createImageBitmap(blob);

      const replaced = replaceLinkedSmartObjects(
        allLayers,
        target,
        artImg as any,
        createCanvas as any,
      );
      for (const r of replaced) replacedNames.add(r.name);
    }

    if (currentId !== id) return;

    // Hide brand placeholder and user-toggled layers (engine SSOT).
    applyHideRules(allLayers, replacedNames, hideLayers);

    const canvas = composePsd(psd as any, createCanvas as any);
    if (currentId !== id) return;

    const resultBlob = await (canvas as OffscreenCanvas).convertToBlob({
      type: "image/jpeg",
      quality: 0.85,
    });

    const reply: RenderResponse = { id, blob: resultBlob };
    (self as any).postMessage(reply);
  } catch (err: any) {
    // Cancelamento de propósito (uma requisição mais nova chegou e abortou
    // esta) — não é falha, é o request anterior perdendo a corrida. Reportar
    // isso como erro é o "A prévia falhou" aparecendo por uma prévia que
    // ninguém está mais esperando.
    if (err?.name === "AbortError") return;
    if (currentId === id) {
      const reply: RenderResponse = { id, error: err?.message ?? String(err) };
      (self as any).postMessage(reply);
    }
  }
};

/** Guarda o projeto no navegador (IndexedDB): recarregar a página não perde arte nem cor. */
import { get, set } from "idb-keyval";
import { useCenas3D } from "@/stores/cenas-3d";
import { lerArte, type Arte, type Enquadre } from "./enquadre";

const CHAVE = "boxy:cenas-3d", VERSAO = 1;
interface Guardado { v: number; artes: Record<string, { arquivo: File; enquadre: Enquadre }>; cores: Record<string, string>; fiel: boolean; grao: number; marca: string }
let lendo: Promise<void> | null = null, espera: ReturnType<typeof setTimeout> | undefined;

/** Lê uma vez por carregamento de página e passa a gravar a cada mudança. */
export function retoma() {
  return (lendo ??= (async () => {
    try {
      const g = await get<Guardado>(CHAVE);
      if (g?.v === VERSAO) {
        const abertas = new Map<File, Promise<Arte>>(), artes: ReturnType<typeof useCenas3D.getState>["artes"] = {};
        for (const [k, x] of Object.entries(g.artes)) {
          if (!abertas.has(x.arquivo)) abertas.set(x.arquivo, lerArte(x.arquivo));
          try { artes[k] = { arte: await abertas.get(x.arquivo)!, enquadre: x.enquadre }; } catch { /* arquivo ilegível: as outras áreas seguem */ }
        }
        // O que a pessoa já fez enquanto lia vale mais que o guardado.
        useCenas3D.setState((s) => ({ artes: { ...artes, ...s.artes }, cores: { ...g.cores, ...s.cores }, fiel: g.fiel, grao: g.grao, marca: g.marca }));
      }
    } catch { /* navegador sem IndexedDB: segue só na memória */ }
    useCenas3D.subscribe((s) => {
      clearTimeout(espera);
      espera = setTimeout(() => {
        const artes = Object.fromEntries(Object.entries(s.artes).map(([k, x]) => [k, { arquivo: x.arte.arquivo, enquadre: x.enquadre }]));
        set(CHAVE, { v: VERSAO, artes, cores: s.cores, fiel: s.fiel, grao: s.grao, marca: s.marca } satisfies Guardado).catch(() => { /* sem espaço: não derruba o estúdio */ });
      }, 700);
    });
  })());
}

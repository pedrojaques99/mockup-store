/** Estado do estúdio de cenas 3D. Arte e cor são da CENA, não do ângulo: trocar de ângulo não perde nada. */
import { create } from "zustand";
import type { Arte, Enquadre } from "@/lib/cenas-3d/enquadre";

export interface ArteNaArea { arte: Arte; enquadre: Enquadre }
interface Estado {
  /** chave: `<cena>/<area>` */
  artes: Record<string, ArteNaArea>;
  /** chave: `<cena>/<area>` */
  cores: Record<string, string>;
  fiel: boolean;
  grao: number;
  marca: string;
  poeArte: (chave: string, v: ArteNaArea | null) => void;
  poeCor: (chave: string, hex: string | null) => void;
  muda: (p: Partial<Pick<Estado, "fiel" | "grao" | "marca">>) => void;
}

export const useCenas3D = create<Estado>((set) => ({
  artes: {}, cores: {}, fiel: true, grao: 0.3, marca: "",
  poeArte: (chave, v) => set((s) => { const artes = { ...s.artes }; if (v) artes[chave] = v; else delete artes[chave]; return { artes }; }),
  poeCor: (chave, hex) => set((s) => { const cores = { ...s.cores }; if (hex) cores[chave] = hex; else delete cores[chave]; return { cores }; }),
  muda: (p) => set(p),
}));

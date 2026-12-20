/** Fila de download das cenas 3D. Mora fora da galeria: abrir uma cena no estúdio não interrompe o que está baixando. */
import { create } from "zustand";
import type { Cena3D } from "@/lib/cenas-3d/tipos";

interface Estado {
  /** A primeira é a que está baixando. */
  fila: string[];
  /** 0 a 100, da primeira da fila. */
  p: number;
  /** Baixadas desde que a página abriu. */
  novas: Record<string, Cena3D>;
  erro: string | null;
  poe: (ids: string[]) => void;
  /** Sem id, esvazia a fila. */
  tira: (id?: string) => void;
}

let corta: AbortController | null = null;

async function traz(id: string, sinal: AbortSignal, passo: (p: number) => void): Promise<Cena3D> {
  const r = await fetch(`/api/cenas-3d/${id}`, { method: "POST", signal: sinal });
  if (!r.ok || !r.body) throw new Error((await r.json().catch(() => null))?.error ?? `O app respondeu ${r.status}.`);
  const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let resto = "";
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) throw new Error("A conexão caiu no meio. Tente de novo.");
    const linhas = (resto + value).split("\n");
    resto = linhas.pop()!;
    for (const l of linhas) {
      const m = JSON.parse(l) as { p?: number; cena?: Cena3D; error?: string };
      if (m.error) throw new Error(m.error);
      if (m.cena) return m.cena;
      if (m.p !== undefined) passo(m.p);
    }
  }
}

export const useBaixarCenas = create<Estado>((set, get) => {
  async function roda() {
    while (get().fila.length) {
      const id = get().fila[0], c = (corta = new AbortController());
      set({ p: 0 });
      try {
        const cena = await traz(id, c.signal, (p) => set({ p }));
        set((s) => ({ novas: { ...s.novas, [id]: cena }, fila: s.fila.filter((x) => x !== id) }));
      } catch (e) {
        // Cancelada: `tira` já a removeu. Erro de verdade para a fila, em vez de repetir a mesma falha em todas.
        if (!c.signal.aborted) set({ erro: e instanceof Error ? e.message : String(e), fila: [] });
      }
    }
    corta = null;
  }
  return {
    fila: [], p: 0, novas: {}, erro: null,
    poe: (ids) => {
      const parada = !corta;
      set((s) => ({ erro: null, fila: [...s.fila, ...ids.filter((i) => !s.fila.includes(i))] }));
      if (parada) void roda();
    },
    tira: (id) => {
      const atual = get().fila[0];
      set((s) => ({ fila: id ? s.fila.filter((x) => x !== id) : [] }));
      if (!id || id === atual) corta?.abort();
    },
  };
});

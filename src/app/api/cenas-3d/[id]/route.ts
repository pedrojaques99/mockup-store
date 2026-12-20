/** POST baixa UMA cena para esta máquina. Responde uma linha de JSON por avanço e, no fim, a cena pronta. */
import { NextRequest, NextResponse } from "next/server";
import { baixaCena, indice } from "@/lib/cenas-3d/catalogo";
import { requisicaoLocal } from "@/lib/update";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!requisicaoLocal(req.headers)) return NextResponse.json({ error: "Baixar cena só funciona com o app aberto na própria máquina." }, { status: 403 });
  const { id } = await params;
  const item = await indice().then((l) => l.find((c) => c.id === id), () => null);
  if (item === null) return NextResponse.json({ error: "Sem acesso ao catálogo. Confira a internet e tente de novo." }, { status: 502 });
  if (!item) return NextResponse.json({ error: "Cena não encontrada no catálogo." }, { status: 404 });
  const corta = new AbortController(), texto = new TextEncoder();
  req.signal.addEventListener("abort", () => corta.abort());
  return new NextResponse(new ReadableStream({
    async start(c) {
      const diz = (o: object) => { if (!corta.signal.aborted) c.enqueue(texto.encode(`${JSON.stringify(o)}\n`)); };
      let dito = -1;
      try {
        const cena = await baixaCena(item, { sinal: corta.signal, passo: (n) => { const p = Math.floor((n / item.bytes) * 100); if (p !== dito) { dito = p; diz({ p: Math.min(p, 100) }); } } });
        diz({ cena });
      } catch (e) {
        const rede = e instanceof TypeError; // o fetch do Node só diz "fetch failed" / "terminated"
        diz({ error: rede ? "A conexão caiu no meio. Tente de novo." : e instanceof Error ? e.message : String(e) });
      }
      if (!corta.signal.aborted) c.close();
    },
    cancel() { corta.abort(); },
  }), { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store, no-transform" } });
}

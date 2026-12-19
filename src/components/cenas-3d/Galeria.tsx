"use client";

/** Galeria das cenas 3D. Soltar uma arte aqui mostra a arte em todas as cenas de uma vez. */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, ImagePlus, Loader2, X } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { baixa, fotografa } from "@/lib/cenas-3d/aplica";
import { enquadreInicial, lerArte } from "@/lib/cenas-3d/enquadre";
import { retoma } from "@/lib/cenas-3d/guarda";
import { compactaCenas } from "@/lib/cenas-3d/pacote";
import { ehArte, type Cena3D } from "@/lib/cenas-3d/tipos";
import { useCenas3D } from "@/stores/cenas-3d";
import { cn } from "@/lib/utils";

const temArte = (c: Cena3D, artes: object) => c.areas.some((a) => `${c.cena}/${a.id}` in artes);

export function Galeria({ cenas }: { cenas: Cena3D[] }) {
  const [grupo, setGrupo] = useState<string | null>(null);
  const [fotos, setFotos] = useState<Record<string, string>>({});
  const [fazendo, setFazendo] = useState<string | null>(null);
  const [baixando, setBaixando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [sobre, setSobre] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null), corta = useRef<AbortController | null>(null), urls = useRef<string[]>([]);
  const artes = useCenas3D((s) => s.artes);
  const grupos = [...new Set(cenas.map((c) => c.grupo))], vistas = cenas.filter((c) => !grupo || c.grupo === grupo);
  const comArte = vistas.filter((c) => temArte(c, artes));

  /** Uma cena por vez: cada uma ocupa bastante memória de vídeo, e a lista vai se preenchendo de cima para baixo. */
  const revela = useCallback(async () => {
    corta.current?.abort();
    const c = (corta.current = new AbortController());
    urls.current.forEach(URL.revokeObjectURL); urls.current = []; setFotos({});
    try {
      for (const cena of cenas.filter((x) => temArte(x, useCenas3D.getState().artes))) {
        setFazendo(cena.id);
        const u = URL.createObjectURL(await fotografa(cena, { tipo: "jpg", largura: 960, sinal: c.signal }));
        if (c.signal.aborted) { URL.revokeObjectURL(u); return; }
        urls.current.push(u); setFotos((f) => ({ ...f, [cena.id]: u }));
      }
    } catch (e) { if (!c.signal.aborted) setAviso(e instanceof Error ? e.message : String(e)); }
    if (!c.signal.aborted) setFazendo(null);
  }, [cenas]);

  useEffect(() => {
    let vivo = true;
    void retoma().then(() => { if (vivo) void revela(); });
    return () => { vivo = false; corta.current?.abort(); urls.current.forEach(URL.revokeObjectURL); urls.current = []; };
  }, [revela]);

  const recebe = useCallback(async (f?: File) => {
    if (!f) return;
    setAviso(null);
    try {
      const arte = await lerArte(f), s = useCenas3D.getState(), feitas = new Set<string>();
      for (const c of cenas) {
        const a = c.areas.filter(ehArte)[0], k = a && `${c.cena}/${a.id}`;
        if (!a || feitas.has(k)) continue;
        feitas.add(k); s.poeArte(k, { arte, enquadre: enquadreInicial(a, arte) });
      }
      void revela();
    } catch (e) { setAviso(e instanceof Error ? e.message : String(e)); }
  }, [cenas, revela]);

  useEffect(() => {
    const cola = (e: ClipboardEvent) => { const f = e.clipboardData?.files[0]; if (f) { e.preventDefault(); void recebe(f); } };
    window.addEventListener("paste", cola);
    return () => window.removeEventListener("paste", cola);
  }, [recebe]);

  const limpa = () => { corta.current?.abort(); urls.current.forEach(URL.revokeObjectURL); urls.current = []; setFotos({}); setFazendo(null); useCenas3D.setState({ artes: {} }); };
  const pacote = async () => {
    setAviso(null);
    try { baixa(await compactaCenas(comArte, "png", (i) => setBaixando(`${i} de ${comArte.length}`)), "cenas-3d.zip"); }
    catch (e) { setAviso(e instanceof Error ? e.message : String(e)); } finally { setBaixando(null); }
  };

  return (
    <TooltipProvider delayDuration={300}>
      <div className="relative h-dvh bg-neutral-950 text-white" onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(false); }} onDrop={(e) => { e.preventDefault(); setSobre(false); void recebe(e.dataTransfer.files[0]); }}>
        <div className="h-full overflow-y-auto">
          <header className="sticky top-0 z-10 min-h-14 border-b border-neutral-900 bg-neutral-950 flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
            <Link href="/" aria-label="Voltar para a Store" className="p-2 -ml-2 rounded-lg text-neutral-400 hover:text-white hover:bg-white/5 transition-ui"><ArrowLeft className="w-4 h-4" /></Link>
            <h1 className="text-sm font-medium shrink-0">Cenas 3D</h1>
            <nav aria-label="Filtrar por tipo" className="flex gap-1 overflow-x-auto no-scrollbar max-md:order-last max-md:w-full">
              {[null, ...grupos].map((g) => (
                <button key={g ?? "todas"} type="button" aria-pressed={grupo === g} onClick={() => setGrupo(g)} className={cn("px-3 py-1.5 rounded-lg text-xs whitespace-nowrap transition-ui press", grupo === g ? "bg-neutral-100 text-neutral-950" : "text-neutral-400 hover:text-white hover:bg-white/5")}>{g ?? "Todas"}</button>
              ))}
            </nav>
            {cenas.length > 0 && (
              <div className="ml-auto flex items-center gap-2">
                {comArte.length > 0 && <IconButton icon={X} label="Tirar a arte de todas as cenas" onClick={limpa} disabled={!!baixando} />}
                {comArte.length > 0 && <IconButton icon={baixando ? Loader2 : Download} label="Baixar todas" text={baixando ? `Exportando ${baixando}` : `Baixar ${comArte.length} em PNG`} onClick={() => void pacote()} disabled={!!baixando || !!fazendo} />}
                <IconButton icon={ImagePlus} variant="accent" label="Testar uma arte" text={comArte.length ? "Trocar a arte" : "Ver minha arte em todas"} onClick={() => arquivo.current?.click()} disabled={!!baixando} />
                <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/avif" className="sr-only" tabIndex={-1} aria-label="Arte para todas as cenas" onChange={(e) => { void recebe(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
            )}
          </header>
          {aviso && <p role="alert" className="px-4 pt-3 text-xs text-rose-300">{aviso}</p>}
          {cenas.length === 0 ? (
            <div className="max-w-md mx-auto py-24 px-6 text-center space-y-2">
              <p className="text-sm">As cenas ainda não estão nesta máquina.</p>
              <p className="text-xs text-neutral-400">Rode <code className="font-mono text-neutral-200 select-all">npm run cenas</code> na pasta do projeto e recarregue a página. Elas vêm prontas para receber arte e funcionam sem internet depois.</p>
            </div>
          ) : (
            <ul className="p-4 grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))]">
              {vistas.map((c) => (
                <li key={c.id}>
                  <Link href={`/cenas-3d/${c.id}`} className="group block rounded-lg">
                    <div className="relative aspect-video overflow-hidden rounded-lg bg-neutral-900">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/cenas-3d/${c.id}/capa.jpg?v=${c.v}`} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {fotos[c.id] && <img src={fotos[c.id]} alt="" className="absolute inset-0 w-full h-full object-cover animate-in fade-in" />}
                      {fazendo === c.id && <div className="absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-black/30" role="progressbar" aria-label={`Aplicando a arte em ${c.titulo}`}><div className="h-full w-2/5 bg-acc2 animate-progress-indefinite" /></div>}
                    </div>
                    <p className="mt-2 text-xs text-neutral-200 group-hover:text-white">{c.titulo}<span className="text-neutral-500"> · {c.angulo}</span></p>
                    <p className="text-[11px] text-neutral-500">{c.areas.filter((a) => ehArte(a) && !a.some).map((a) => a.nome).join(", ")}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        {sobre && cenas.length > 0 && <div className="absolute inset-0 z-20 pointer-events-none ring-2 ring-inset ring-acc bg-neutral-950/60 grid place-items-center"><p className="rounded-lg bg-neutral-950 px-4 py-2 text-sm">Solte para ver a arte em todas as cenas</p></div>}
      </div>
    </TooltipProvider>
  );
}

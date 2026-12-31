"use client";

/** Galeria das cenas 3D: as desta máquina e as que dá para baixar, uma a uma. Soltar uma arte mostra a arte em todas as baixadas. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft, Download, HardDriveDownload, ImagePlus, Loader2, Search, X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { baixa, fotografa } from "@/lib/cenas-3d/aplica";
import { nomeDoTema, procura, temaDe, TEMAS } from "@/lib/cenas-3d/busca";
import { enquadreInicial, lerArte, type Arte } from "@/lib/cenas-3d/enquadre";
import { retoma } from "@/lib/cenas-3d/guarda";
import { compactaCenas } from "@/lib/cenas-3d/pacote";
import { ehArte, type Cena3D, type CenaParaBaixar } from "@/lib/cenas-3d/tipos";
import { useBaixarCenas } from "@/stores/cenas-baixar";
import { useCenas3D } from "@/stores/cenas-3d";
import { cn } from "@/lib/utils";

const temArte = (c: Cena3D, artes: object) => c.areas.some((a) => `${c.cena}/${a.id}` in artes);

const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace(".", ",")} GB` : `${Math.round(b / 1e6)} MB`);

/** Um cartão da lista: cena desta máquina, cena que falta, ou as duas coisas quando há versão nova. */
interface Cartao { id: string; titulo: string; angulo: string; ordem: number; grupo: string; areas: string[]; capa: string; pronta: boolean; baixar?: CenaParaBaixar }

/** Põe a arte na primeira área de cada cena que ainda não foi vestida nesta leva. */
function veste(arte: Arte, cenas: Cena3D[]) {
  const s = useCenas3D.getState(), feitas = new Set<string>();
  for (const c of cenas) {
    const a = c.areas.filter(ehArte)[0], k = a && `${c.cena}/${a.id}`;
    if (!a || feitas.has(k)) continue;
    feitas.add(k); s.poeArte(k, { arte, enquadre: enquadreInicial(a, arte) });
  }
}

export function Galeria({ cenas: daPagina, faltam, semCatalogo }: { cenas: Cena3D[]; faltam: CenaParaBaixar[]; semCatalogo: boolean }) {
  const { fila, p, novas, erro, poe, tira } = useBaixarCenas();
  const cenas = useMemo(() => [...daPagina.filter((c) => !novas[c.id]), ...Object.values(novas)], [daPagina, novas]);
  const cartoes = useMemo(() => {
    const m = new Map<string, Cartao>();
    for (const c of faltam) if (!novas[c.id]) m.set(c.id, { ...c, capa: c.sha256.slice(0, 12), pronta: false, baixar: c });
    for (const c of cenas) m.set(c.id, { id: c.id, titulo: c.titulo, angulo: c.angulo, ordem: c.ordem, grupo: c.grupo, areas: c.areas.filter((a) => ehArte(a) && !a.some).map((a) => a.nome), capa: String(c.v), pronta: true, baixar: m.get(c.id)?.baixar });
    return [...m.values()].sort((a, b) => a.grupo.localeCompare(b.grupo) || a.titulo.localeCompare(b.titulo) || a.ordem - b.ordem);
  }, [cenas, faltam, novas]);
  // Busca e tema moram na URL: voltar de uma cena, recarregar e mandar o link abrem a mesma lista.
  const params = useSearchParams(), pathname = usePathname(), q = params.get("q") ?? "", tema = params.get("tema") ?? "", soBaixadas = params.has("baixadas");
  const muda = (troca: Record<string, string>) => {
    const u = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(troca)) if (v) u.set(k, v); else u.delete(k);
    window.history.replaceState(null, "", u.size ? `${pathname}?${u}` : pathname);
  };
  const [fotos, setFotos] = useState<Record<string, string>>({});
  const [fazendo, setFazendo] = useState<string | null>(null);
  const [baixando, setBaixando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [sobre, setSobre] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null), corta = useRef<AbortController | null>(null), urls = useRef<string[]>([]);
  const lista = useRef<Cena3D[]>([]), feitas = useRef(new Set<string>()), ultima = useRef<Arte | null>(null), retomou = useRef(false);
  const artes = useCenas3D((s) => s.artes);
  const achados = useMemo(() => procura(cartoes, q).filter((c) => !soBaixadas || c.pronta), [cartoes, q, soBaixadas]);
  // A contagem segue a busca: o tema diz quanto rende antes do clique.
  const temas = useMemo(() => {
    const m = new Map<string, { slug: string; nome: string; n: number }>();
    for (const c of achados) { const slug = temaDe(c.grupo), t = m.get(slug); if (t) t.n++; else m.set(slug, { slug, nome: nomeDoTema(slug, c.grupo), n: 1 }); }
    const ordem = (x: string) => { const i = TEMAS.findIndex((t) => t.slug === x); return i < 0 ? 99 : i; };
    return [...m.values()].sort((a, b) => ordem(a.slug) - ordem(b.slug));
  }, [achados]);
  const vistos = tema ? achados.filter((c) => temaDe(c.grupo) === tema) : achados, ids = new Set(vistos.map((c) => c.id));
  const comArte = cenas.filter((c) => ids.has(c.id) && temArte(c, artes));
  const aBaixar = vistos.flatMap((c) => (c.baixar && !fila.includes(c.id) ? [c.baixar] : []));

  /** Uma cena por vez: cada uma ocupa bastante memória de vídeo, e a lista vai se preenchendo de cima para baixo. */
  const revela = useCallback(async (doZero = true) => {
    if (!doZero && corta.current && !corta.current.signal.aborted) return; // a volta em curso já vai passar pela cena nova
    corta.current?.abort();
    const c = (corta.current = new AbortController());
    if (doZero) { urls.current.forEach(URL.revokeObjectURL); urls.current = []; feitas.current.clear(); setFotos({}); }
    try {
      for (let cena; (cena = lista.current.find((x) => !feitas.current.has(x.id) && temArte(x, useCenas3D.getState().artes))); ) {
        const { id } = cena;
        feitas.current.add(id); setFazendo(id);
        const u = URL.createObjectURL(await fotografa(cena, { tipo: "jpg", largura: 960, sinal: c.signal }));
        if (c.signal.aborted) { URL.revokeObjectURL(u); return; }
        urls.current.push(u); setFotos((f) => ({ ...f, [id]: u }));
      }
    } catch (e) { if (!c.signal.aborted) setAviso(e instanceof Error ? e.message : String(e)); }
    if (!c.signal.aborted) { setFazendo(null); corta.current = null; }
  }, []);

  // Cena que acabou de baixar entra já com a arte que está sendo testada.
  useEffect(() => {
    const antes = new Set(lista.current.map((c) => c.id));
    lista.current = cenas;
    if (!retomou.current) return;
    if (ultima.current) veste(ultima.current, cenas.filter((c) => !antes.has(c.id) && !temArte(c, useCenas3D.getState().artes)));
    void revela(false);
  }, [cenas, revela]);

  useEffect(() => {
    let vivo = true;
    void retoma().then(() => { if (vivo) { retomou.current = true; void revela(); } });
    return () => { vivo = false; corta.current?.abort(); urls.current.forEach(URL.revokeObjectURL); urls.current = []; };
  }, [revela]);

  const recebe = useCallback(async (f?: File) => {
    if (!f) return;
    setAviso(null);
    try {
      const arte = (ultima.current = await lerArte(f));
      veste(arte, lista.current);
      void revela();
    } catch (e) { setAviso(e instanceof Error ? e.message : String(e)); }
  }, [revela]);

  useEffect(() => {
    const cola = (e: ClipboardEvent) => { const f = e.clipboardData?.files[0]; if (f) { e.preventDefault(); void recebe(f); } };
    window.addEventListener("paste", cola);
    return () => window.removeEventListener("paste", cola);
  }, [recebe]);

  const limpa = () => { corta.current?.abort(); corta.current = null; ultima.current = null; urls.current.forEach(URL.revokeObjectURL); urls.current = []; setFotos({}); setFazendo(null); useCenas3D.setState({ artes: {} }); };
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
            <Link href="/" aria-label="Voltar para a Store" className="p-2 -ml-2 pointer-coarse:size-11 pointer-coarse:grid pointer-coarse:place-items-center rounded-lg text-neutral-400 hover:text-white hover:bg-white/5 transition-ui"><ArrowLeft className="w-4 h-4" /></Link>
            <h1 className="text-sm font-medium shrink-0">Cenas 3D</h1>
            <div className="relative flex-1 min-w-48 max-w-md max-md:order-last max-md:basis-full max-md:max-w-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" aria-hidden />
              <input type="search" enterKeyHint="search" autoComplete="off" value={q} onChange={(e) => muda({ q: e.target.value })} aria-label="Buscar cena" placeholder="Busque por garrafa, fachada, crachá" className="h-11 w-full rounded-lg bg-white/5 pl-9 pr-3 text-base text-white placeholder:text-neutral-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acc md:h-9 md:text-sm" />
            </div>
            {cartoes.length > 0 && (
              <div className="ml-auto flex items-center gap-2">
                {fila.length > 0
                  ? <IconButton icon={X} label="Parar de baixar" text={fila.length > 1 ? `Parar (faltam ${fila.length})` : "Parar"} onClick={() => tira()} />
                  : aBaixar.length > 1 && <IconButton icon={HardDriveDownload} label="Baixar as que faltam" text={`Baixar as ${aBaixar.length} que faltam, ${mb(aBaixar.reduce((s, c) => s + c.bytes, 0))}`} onClick={() => poe(aBaixar.map((c) => c.id))} />}
                {comArte.length > 0 && <IconButton icon={X} label="Tirar a arte de todas as cenas" onClick={limpa} disabled={!!baixando} />}
                {comArte.length > 0 && <IconButton icon={baixando ? Loader2 : Download} label="Exportar em PNG" text={baixando ? `Exportando ${baixando}` : `Exportar ${comArte.length} em PNG`} onClick={() => void pacote()} disabled={!!baixando || !!fazendo} />}
                {cenas.length > 0 && <IconButton icon={ImagePlus} variant="accent" label="Testar uma arte" text={comArte.length ? "Trocar a arte" : "Ver minha arte em todas"} onClick={() => arquivo.current?.click()} disabled={!!baixando} />}
                <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/avif" className="sr-only" tabIndex={-1} aria-label="Arte para todas as cenas" onChange={(e) => { void recebe(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
            )}
            <nav aria-label="Filtrar por tema" className="order-last -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto no-scrollbar px-4">
              {[{ slug: "", nome: "Todas", n: achados.length }, ...temas].map((t) => (
                <button key={t.slug} type="button" aria-pressed={tema === t.slug} onClick={() => muda({ tema: tema === t.slug ? "" : t.slug })} className={cn("h-11 shrink-0 rounded-lg px-3 text-xs whitespace-nowrap transition-ui press md:h-8", tema === t.slug ? "bg-neutral-100 text-neutral-950" : "text-neutral-300 hover:text-white hover:bg-white/5")}>{t.nome}<span className="ml-1.5 tabular-nums opacity-60">{t.n}</span></button>
              ))}
              {cenas.length > 0 && cartoes.some((c) => !c.pronta) && <button type="button" aria-pressed={soBaixadas} onClick={() => muda({ baixadas: soBaixadas ? "" : "1" })} className={cn("h-11 shrink-0 rounded-lg px-3 text-xs whitespace-nowrap transition-ui press md:h-8", soBaixadas ? "bg-neutral-100 text-neutral-950" : "text-neutral-300 hover:text-white hover:bg-white/5")}>Já baixadas</button>}
            </nav>
          </header>
          {(aviso || erro) && <p role="alert" className="px-4 pt-3 text-xs text-rose-300">{aviso || erro}</p>}
          {cartoes.length > 0 && cenas.length === 0 && <p className="px-4 pt-4 text-xs text-neutral-400">Nenhuma cena ocupa espaço ainda. Baixe só as que for usar; depois elas abrem sem internet.</p>}
          {cartoes.length === 0 ? (
            <div className="max-w-md mx-auto py-24 px-6 text-center space-y-2">
              <p className="text-sm">{semCatalogo ? "Não deu para buscar a lista de cenas." : "Nenhuma cena publicada ainda."}</p>
              {semCatalogo && <p className="text-xs text-neutral-400">Confira a internet e recarregue a página. As cenas que você baixar depois abrem sem internet.</p>}
            </div>
          ) : vistos.length === 0 ? (
            <div className="px-4 py-16 space-y-4">
              <p className="text-sm">{q ? `Nada para “${q}”${tema || soBaixadas ? " com esse filtro" : ""}.` : "Nenhuma cena com esse filtro."}</p>
              <IconButton icon={X} label="Limpar busca e filtros" text="Ver todas" onClick={() => muda({ q: "", tema: "", baixadas: "" })} />
            </div>
          ) : (
            <ul className="p-4 grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))]">
              {vistos.map((c) => (
                <CartaoDeCena key={c.id} c={c} foto={fotos[c.id]} vestindo={fazendo === c.id} vez={fila.indexOf(c.id)} p={p} baixa={() => poe([c.id])} tira={() => tira(c.id)} />
              ))}
            </ul>
          )}
        </div>
        {sobre && cenas.length > 0 && <div className="absolute inset-0 z-20 pointer-events-none ring-2 ring-inset ring-acc bg-neutral-950/60 grid place-items-center"><p className="rounded-lg bg-neutral-950 px-4 py-2 text-sm">Solte para ver a arte em todas as cenas</p></div>}
      </div>
    </TooltipProvider>
  );
}

function CartaoDeCena({ c, foto, vestindo, vez, p, baixa: traz, tira }: { c: Cartao; foto?: string; vestindo: boolean; vez: number; p: number; baixa: () => void; tira: () => void }) {
  const nome = `${c.titulo}, ${c.angulo}`;
  const corpo = (
    <>
      <div className="relative aspect-video overflow-hidden rounded-lg bg-neutral-900">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/cenas-3d/${c.id}/capa.jpg?v=${c.capa}`} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {foto && <img src={foto} alt="" className="absolute inset-0 w-full h-full object-cover animate-in fade-in" />}
        {vestindo && <div className="absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-black/30" role="progressbar" aria-label={`Aplicando a arte em ${c.titulo}`}><div className="h-full w-2/5 bg-acc2 animate-progress-indefinite" /></div>}
        {vez === 0 && <div className="absolute inset-x-0 bottom-0 h-1 bg-black/30" role="progressbar" aria-label={`Baixando ${nome}`} aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}><div className="h-full origin-left bg-acc2 transition-transform" style={{ transform: `scaleX(${p / 100})` }} /></div>}
      </div>
      <p className={cn("mt-2 text-xs pointer-coarse:text-sm", c.pronta ? "text-neutral-200 group-hover:text-white" : "text-neutral-400")}>{c.titulo}<span className="text-neutral-500"> · {c.angulo}</span></p>
      <p className="text-[11px] pointer-coarse:text-xs text-neutral-500 pointer-coarse:text-neutral-400">{c.areas.join(", ")}</p>
    </>
  );
  return (
    <li className="relative">
      {c.pronta ? <Link href={`/cenas-3d/${c.id}`} className="group block rounded-lg">{corpo}</Link> : corpo}
      {c.baixar && (
        <div className="absolute inset-x-0 top-0 aspect-video pointer-events-none flex items-end justify-end p-3">
          {vez < 0
            ? <IconButton icon={HardDriveDownload} variant="primary" label={`${c.baixar.mudou ? "Atualizar" : "Baixar"} ${nome}`} text={`${c.baixar.mudou ? "Atualizar" : "Baixar"}, ${mb(c.baixar.bytes)}`} onClick={traz} className="pointer-events-auto" />
            : <IconButton icon={X} label={`Cancelar ${nome}`} text={vez === 0 ? `${p}%` : "Na fila"} onClick={tira} className="pointer-events-auto bg-neutral-950 text-neutral-200 tabular-nums" />}
        </div>
      )}
    </li>
  );
}

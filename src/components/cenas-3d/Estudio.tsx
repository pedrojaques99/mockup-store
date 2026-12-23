"use client";

/** Estúdio de uma cena 3D: solta a arte, escolhe cor e ângulo, exporta. Tudo no navegador. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download, FileDown, ImagePlus, Images, Loader2, RotateCcw, RotateCw, Trash2 } from "@/components/icons";
import { ColorPicker, type ColorSwatch } from "@/components/ui/ColorPicker";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { aplica, baixa, emBlob, fotografa } from "@/lib/cenas-3d/aplica";
import { compactaCenas } from "@/lib/cenas-3d/pacote";
import { retoma } from "@/lib/cenas-3d/guarda";
import { compoe, enquadreInicial, lerArte, tamanhoDaArte, type Enquadre } from "@/lib/cenas-3d/enquadre";
import { Motor } from "@/lib/cenas-3d/motor";
import { ehArte, ehCor, type AreaArte, type Cena3D } from "@/lib/cenas-3d/tipos";
import { useCenas3D } from "@/stores/cenas-3d";
import { cn } from "@/lib/utils";

const TITULO = "text-[11px] font-medium text-neutral-300";
interface Marca { id: string; name: string; colors: { hex: string; name: string }[] }

export function Estudio({ cena, angulos }: { cena: Cena3D; angulos: Cena3D[] }) {
  const router = useRouter();
  const palco = useRef<HTMLDivElement>(null), motor = useRef<Motor | null>(null), arquivo = useRef<HTMLInputElement>(null);
  const [progresso, setProgresso] = useState(0);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [sobre, setSobre] = useState<string | null>(null);
  const [exportando, setExportando] = useState<string | null>(null);
  const [marcas, setMarcas] = useState<Marca[]>([]);
  const { artes, cores, fiel, grao, marca, poeArte, poeCor, muda } = useCenas3D();

  const areasArte = useMemo(() => cena.areas.filter(ehArte), [cena]);
  const areasCor = useMemo(() => cena.areas.filter(ehCor), [cena]);
  const [escolhida, setEscolhida] = useState(() => (areasArte.find((a) => !a.some) ?? areasArte[0]).id);
  const area = areasArte.find((a) => a.id === escolhida) ?? areasArte[0];
  const chave = (id: string) => `${cena.cena}/${id}`;
  const atual = artes[chave(area.id)];

  useEffect(() => { void retoma(); }, []);

  useEffect(() => {
    let vivo = true;
    // Sem login ou sem rede a lista vem vazia: cor livre continua funcionando.
    fetch("/api/brands").then((r) => (r.ok ? r.json() : { brands: [] })).then((d) => { if (vivo) setMarcas((d.brands ?? []).filter((b: Marca) => b.colors?.length)); }).catch(() => {});
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    const caixa = palco.current!, tela = document.createElement("canvas"), corta = new AbortController();
    tela.className = "block w-full h-full rounded-lg"; tela.setAttribute("role", "img"); tela.setAttribute("aria-label", `${cena.titulo}, ${cena.angulo}`);
    caixa.replaceChildren(tela);
    Motor.abrir(cena, tela, { sinal: corta.signal, progresso: setProgresso })
      .then((m) => { if (corta.signal.aborted) return m.fecha(); motor.current = m; aplica(m, true); setPronto(true); })
      .catch((e) => { if (!corta.signal.aborted) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { corta.abort(); motor.current?.fecha(); motor.current = null; tela.remove(); setPronto(false); setProgresso(0); setErro(null); };
  }, [cena, tentativa]);

  // Um desenho por quadro, por mais rápido que o slider ande. Só a área que mudou sobe de novo.
  const antes = useRef({ artes, cores, fiel });
  useEffect(() => {
    if (!pronto) return;
    const q = requestAnimationFrame(() => {
      const a = antes.current, k = (id: string) => `${cena.cena}/${id}`;
      const so = new Set(areasArte.filter((x) => (x.base && a.fiel !== fiel) || a.artes[k(x.id)] !== artes[k(x.id)] || (x.base && a.cores[k(x.base)] !== cores[k(x.base)])).map((x) => x.id));
      antes.current = { artes, cores, fiel };
      if (motor.current) aplica(motor.current, true, so);
    });
    return () => cancelAnimationFrame(q);
  }, [artes, cores, fiel, grao, pronto, areasArte, cena]);

  const recebe = useCallback(async (fs: File[], alvo: string) => {
    const visiveis = areasArte.filter((a) => !a.some), i0 = Math.max(0, visiveis.findIndex((a) => a.id === alvo));
    const destino = [...visiveis.slice(i0), ...visiveis.slice(0, i0)];
    setAviso(null);
    for (const [i, f] of fs.slice(0, destino.length).entries()) {
      try {
        const arte = await lerArte(f);
        poeArte(`${cena.cena}/${destino[i].id}`, { arte, enquadre: enquadreInicial(destino[i], arte) });
        setEscolhida(destino[i].id);
      } catch (e) { setAviso(e instanceof Error ? e.message : String(e)); }
    }
  }, [areasArte, cena.cena, poeArte]);

  useEffect(() => {
    const cola = (e: ClipboardEvent) => { const fs = [...(e.clipboardData?.files ?? [])]; if (fs.length) { e.preventDefault(); void recebe(fs, escolhida); } };
    window.addEventListener("paste", cola);
    return () => window.removeEventListener("paste", cola);
  }, [recebe, escolhida]);

  const ponto = (e: { clientX: number; clientY: number }) => {
    const r = palco.current!.getBoundingClientRect();
    return motor.current?.areaEm((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) ?? null;
  };
  const ajusta = (p: Partial<Enquadre>) => atual && poeArte(chave(area.id), { ...atual, enquadre: { ...atual.enquadre, ...p } });

  // Arrastar a arte na própria cena: o deslocamento é medido na peça, então acompanha a perspectiva.
  const arrasto = useRef<{ id: string; uv: [number, number]; x0: number; y0: number; e0: Enquadre; andou: boolean } | null>(null);
  const lugar = (e: { clientX: number; clientY: number }) => { const r = palco.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const; };
  const pega = (e: React.PointerEvent<HTMLDivElement>) => {
    const id = ponto(e), v = id && artes[chave(id)], uv = id && motor.current?.uvEm(id, ...lugar(e));
    if (!id || !v || !uv || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    arrasto.current = { id, uv, x0: e.clientX, y0: e.clientY, e0: v.enquadre, andou: false };
  };
  const leva = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = arrasto.current;
    if (!d) { const id = ponto(e); e.currentTarget.style.cursor = !id ? "default" : artes[chave(id)] ? "grab" : "pointer"; return; }
    if (!d.andou && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
    d.andou = true; e.currentTarget.style.cursor = "grabbing";
    const uv = motor.current?.uvEm(d.id, ...lugar(e)), v = useCenas3D.getState().artes[chave(d.id)];
    if (!uv || !v) return;
    const lim = (n: number) => Math.max(-1, Math.min(1, n)), ima = (n: number) => (Math.abs(n) < 0.012 ? 0 : n);
    poeArte(chave(d.id), { ...v, enquadre: { ...v.enquadre, x: ima(lim(d.e0.x + uv[0] - d.uv[0])), y: ima(lim(d.e0.y - uv[1] + d.uv[1])) } });
  };
  useEffect(() => {
    const el = palco.current!;
    // `wheel` do React é passivo: sem isto a página rolaria junto com o zoom.
    const roda = (e: WheelEvent) => {
      const r = el.getBoundingClientRect(), id = motor.current?.areaEm((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height), k = `${cena.cena}/${id}`, v = id && useCenas3D.getState().artes[k];
      if (!v) return;
      e.preventDefault();
      poeArte(k, { ...v, enquadre: { ...v.enquadre, zoom: Math.max(0.1, Math.min(3, v.enquadre.zoom * Math.exp(-e.deltaY * 0.0012))) } });
    };
    el.addEventListener("wheel", roda, { passive: false });
    return () => el.removeEventListener("wheel", roda);
  }, [cena.cena, poeArte]);

  const exporta = async (tipo: "png" | "jpg", quais: Cena3D[], alto = false) => {
    setAviso(null);
    try {
      setExportando("Exportando");
      if (quais.length > 1) {
        baixa(await compactaCenas(quais, tipo, (i) => setExportando(`Exportando ${i} de ${quais.length}`)), `${cena.cena}.zip`);
        return;
      }
      const m = motor.current;
      let b: Blob;
      if (alto || !m) b = await fotografa(cena, { tipo, alto });
      else { aplica(m, false); b = await emBlob(m.tela as HTMLCanvasElement, tipo); aplica(m, true); }
      baixa(b, `${cena.id}${alto ? "-4k" : ""}.${tipo}`);
    } catch (e) { setAviso(e instanceof Error ? e.message : String(e)); } finally { setExportando(null); }
  };
  const gabarito = async (a: AreaArte) => { const t = tamanhoDaArte(a); baixa(await emBlob(compoe(a, null, null, undefined, true), "png"), `gabarito-${cena.cena}-${a.id}-${t.w}x${t.h}.png`); };

  const coresMarca = marcas.find((m) => m.id === marca)?.colors ?? [];
  const atalhos = (padrao: ColorSwatch): ColorSwatch[] => [padrao, ...coresMarca.filter((c) => /^#[0-9a-f]{6}$/i.test(c.hex)).slice(0, 7).map((c) => ({ valor: c.hex, titulo: c.name }))];
  const tam = tamanhoDaArte(area), mexeu = areasCor.some((a) => cores[chave(a.id)]);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex flex-col h-dvh bg-neutral-950 text-white overflow-hidden">
        <header className="h-14 shrink-0 border-b border-neutral-900 flex items-center gap-3 px-4">
          <Link href="/cenas-3d" aria-label="Voltar para as cenas 3D" className="p-2 -ml-2 rounded-lg text-neutral-400 hover:text-white hover:bg-white/5 transition-ui"><ArrowLeft className="w-4 h-4" /></Link>
          <h1 className="text-sm font-medium truncate">{cena.titulo}</h1>
          {angulos.length > 1 && (
            <Segmented className="ml-auto w-full max-w-[420px]" value={cena.id} onChange={(id) => router.replace(`/cenas-3d/${id}`, { scroll: false })} options={angulos.map((a) => ({ value: a.id, label: a.angulo }))} />
          )}
        </header>

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          <main className="min-h-0 lg:flex-1 p-3 lg:p-6 grid place-items-center [container-type:size] max-lg:h-[46dvh] max-lg:shrink-0"
            onDragOver={(e) => { e.preventDefault(); setSobre(ponto(e) ?? escolhida); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(null); }}
            onDrop={(e) => { e.preventDefault(); const a = ponto(e) ?? escolhida; setSobre(null); void recebe([...e.dataTransfer.files], a); }}>
            <div className="relative" style={{ width: `min(100cqw, 100cqh * ${cena.w / cena.h})`, aspectRatio: `${cena.w} / ${cena.h}` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/cenas-3d/${cena.id}/capa.jpg?v=${cena.v}`} alt="" className="absolute inset-0 w-full h-full rounded-lg" />
              <div ref={palco} onPointerDown={pega} onPointerMove={leva} onPointerCancel={() => { arrasto.current = null; }}
                onPointerUp={(e) => { const a = arrasto.current?.id ?? ponto(e); arrasto.current = null; if (!a) return; setEscolhida(a); if (!artes[chave(a)]) arquivo.current?.click(); }}
                className={cn("absolute inset-0 touch-none transition-opacity", pronto ? "opacity-100" : "opacity-0")} />
              {!pronto && !erro && (
                <div className="absolute inset-x-0 bottom-0 p-3 rounded-b-lg bg-gradient-to-t from-black/70 to-transparent">
                  <div className="h-1 rounded-full bg-white/20 overflow-hidden" role="progressbar" aria-label="Abrindo a cena" aria-valuenow={Math.round(progresso * 100)}><div className="h-full bg-acc2 transition-[width]" style={{ width: `${progresso * 100}%` }} /></div>
                </div>
              )}
              {erro && (
                <div className="absolute inset-0 grid place-items-center rounded-lg bg-black/70 p-6 text-center">
                  <div className="space-y-3"><p className="text-sm text-neutral-200">{erro}</p><IconButton icon={RotateCw} label="Tentar de novo" text="Tentar de novo" onClick={() => setTentativa((t) => t + 1)} className="mx-auto" /></div>
                </div>
              )}
              {sobre && (
                <div className="absolute inset-0 rounded-lg ring-2 ring-acc bg-acc/10 pointer-events-none grid place-items-end justify-center p-4">
                  <p className="rounded-lg bg-neutral-950/90 px-3 py-1.5 text-xs">Solte em: {areasArte.find((a) => a.id === sobre)?.nome}</p>
                </div>
              )}
            </div>
          </main>

          <aside className="flex-1 lg:flex-none lg:w-[320px] min-h-0 border-t lg:border-t-0 lg:border-l border-neutral-900 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-6">
              <section className="space-y-3">
                <h2 className={TITULO}>Arte</h2>
                {areasArte.length > 1 && <Segmented value={area.id} onChange={setEscolhida} options={areasArte.map((a) => ({ value: a.id, label: a.nome }))} />}
                {area.some && <p className="text-[11px] text-neutral-400">Esta área não aparece neste ângulo.</p>}
                <button type="button" onClick={() => arquivo.current?.click()} className="w-full flex items-center gap-3 rounded-lg border border-dashed border-neutral-700 hover:border-neutral-500 bg-neutral-900/40 p-3 text-left transition-ui press">
                  {atual
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={atual.arte.url} alt="" className="w-12 h-12 rounded object-contain bg-neutral-800 shrink-0" />
                    : <span className="w-12 h-12 rounded bg-neutral-800 grid place-items-center shrink-0"><ImagePlus className="w-5 h-5 text-neutral-400" /></span>}
                  <span className="min-w-0">
                    <span className="block text-xs text-neutral-200 truncate">{atual ? atual.arte.nome : "Solte, cole ou escolha a arte"}</span>
                    <span className="block text-[11px] text-neutral-500">{atual ? "Arraste na cena para mover, role para ampliar" : `Ideal: ${tam.w} × ${tam.h} px`}</span>
                  </span>
                </button>
                <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/avif" multiple className="sr-only" tabIndex={-1} aria-label={`Arte: ${area.nome}`} onChange={(e) => { void recebe([...(e.target.files ?? [])], area.id); e.target.value = ""; }} />
                {atual ? (
                  <div className="space-y-3">
                    <div className="flex gap-1">
                      <Segmented className="flex-1" value={atual.enquadre.modo} onChange={(modo) => ajusta({ modo, zoom: 1, x: 0, y: 0 })} options={[{ value: "cobrir", label: "Preencher" }, { value: "conter", label: "Caber inteira" }]} />
                      <IconButton icon={RotateCw} label="Girar 90°" onClick={() => ajusta({ giro: ((atual.enquadre.giro + 90) % 360) as Enquadre["giro"] })} />
                      <IconButton icon={Trash2} label="Tirar a arte" onClick={() => poeArte(chave(area.id), null)} />
                    </div>
                    <Slider label="Tamanho" value={Math.round(atual.enquadre.zoom * 100)} min={10} max={300} suffix="%" defaultValue={100} onChange={(v) => ajusta({ zoom: v / 100 })} />
                    <Slider label="Horizontal" value={Math.round(atual.enquadre.x * 100)} min={-100} max={100} suffix="%" defaultValue={0} onChange={(v) => ajusta({ x: v / 100 })} />
                    <Slider label="Vertical" value={Math.round(atual.enquadre.y * 100)} min={-100} max={100} suffix="%" defaultValue={0} onChange={(v) => ajusta({ y: v / 100 })} />
                    <ColorPicker label="Fundo da arte" value={atual.enquadre.fundo} onChange={(fundo) => ajusta({ fundo })} swatches={[{ valor: null, titulo: area.base ? "Cor da peça" : "Papel" }, ...atalhos({ valor: "#ffffff", titulo: "Branco" })]} />
                  </div>
                ) : (
                  <button type="button" onClick={() => void gabarito(area)} className="flex items-center gap-1.5 text-[11px] text-neutral-400 hover:text-white transition-ui"><FileDown className="w-3.5 h-3.5" />Baixar gabarito em PNG</button>
                )}
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between h-5">
                  <h2 className={TITULO}>Cores da cena</h2>
                  {mexeu && <button type="button" onClick={() => areasCor.forEach((a) => poeCor(chave(a.id), null))} className="flex items-center gap-1 text-[11px] text-neutral-400 hover:text-white transition-ui"><RotateCcw className="w-3 h-3" />Voltar às originais</button>}
                </div>
                {marcas.length > 0 && <Select boxed ariaLabel="Paleta de uma marca" placeholder="Usar a paleta de uma marca" value={marca} onChange={(v) => muda({ marca: v })} options={marcas.map((m) => ({ value: m.id, label: m.name }))} />}
                {areasCor.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-neutral-400">{a.nome}</span>
                    <ColorPicker value={cores[chave(a.id)] ?? a.padrao} onChange={(c) => poeCor(chave(a.id), c && c.toLowerCase() !== a.padrao.toLowerCase() ? c : null)} swatches={atalhos({ valor: a.padrao, titulo: "Cor original" })} />
                  </div>
                ))}
              </section>

              <section className="space-y-3">
                <h2 className={TITULO}>Acabamento</h2>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="cor-fiel" className="text-[11px] text-neutral-400 cursor-pointer">Cor fiel ao arquivo<span className="block text-neutral-500">Desligado: a cor muda com a luz da cena</span></label>
                  <Switch id="cor-fiel" checked={fiel} onCheckedChange={(v) => muda({ fiel: v })} />
                </div>
                <Slider label="Grão de filme" value={Math.round(grao * 100)} min={0} max={100} suffix="%" defaultValue={30} onChange={(v) => muda({ grao: v / 100 })} />
              </section>
              {cena.credito && <p className="text-[11px] text-neutral-500">Ao publicar, credite: {cena.credito}</p>}
            </div>

            <footer className="shrink-0 border-t border-neutral-900 p-4 space-y-2">
              {aviso && <p role="alert" className="text-[11px] text-rose-300">{aviso}</p>}
              <button type="button" disabled={!pronto || !!exportando} onClick={() => void exporta("png", [cena], cena.alto)} className="w-full h-10 rounded-lg bg-acc2 text-neutral-950 text-xs font-medium flex items-center justify-center gap-2 transition-ui press disabled:opacity-40">
                {exportando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}{exportando ?? `Baixar PNG ${cena.alto ? "3840 × 2160" : `${cena.w} × ${cena.h}`}`}
              </button>
              <div className="flex gap-2">
                <IconButton icon={Download} label="Baixar JPG" text="JPG leve" disabled={!pronto || !!exportando} onClick={() => void exporta("jpg", [cena])} className="flex-1" />
                {angulos.length > 1 && <IconButton icon={Images} label="Baixar todos os ângulos" text={`Os ${angulos.length} ângulos`} disabled={!pronto || !!exportando} onClick={() => void exporta("png", angulos)} className="flex-1" />}
              </div>
            </footer>
          </aside>
        </div>
      </div>
    </TooltipProvider>
  );
}

"use client";

/** O mockup em movimento: escolhe, vê tocar no lugar da cena e baixa o MP4. */
import { useEffect, useRef, useState, type RefObject } from "react";
import { Loader2 } from "@/components/icons";
import { Segmented } from "@/components/ui/Segmented";
import { Slider } from "@/components/ui/Slider";
import type { Motor } from "@/lib/cenas-3d/motor";
import { FPS, instante, quantos, SAIDA, type ArteMove, type Camera, type Formato, type Movimento } from "@/lib/cenas-3d/movimento";
import { pegaClipe } from "@/lib/cenas-3d/clipe";
import { pintaQuadro, preparaClipe, sobeVideo } from "@/lib/cenas-3d/video";
import { ehArte } from "@/lib/cenas-3d/tipos";
import { useCenas3D } from "@/stores/cenas-3d";

const CAMERAS: { value: Camera; label: string }[] = [{ value: "chega", label: "Chega" }, { value: "afasta", label: "Afasta" }, { value: "passa", label: "Passa" }, { value: "parada", label: "Parada" }];
const ARTES: { value: ArteMove; label: string }[] = [{ value: "entra", label: "Entra" }, { value: "corre", label: "Corre" }, { value: "parada", label: "Parada" }];
const FORMATOS: Formato[] = ["9:16", "4:5", "1:1", "16:9"];
const ROTULO = "block text-[11px] pointer-coarse:text-sm text-neutral-400 mb-1.5";

export function PainelVideo({ mov, muda, temArte, tem3d }: { mov: Movimento; muda: (p: Partial<Movimento>) => void; temArte: boolean; tem3d?: boolean }) {
  const gira = mov.camera === "gira";
  return (
    <section className="space-y-4" aria-label="Vídeo">
      {!temArte && <p className="text-[11px] pointer-coarse:text-sm text-neutral-400">Ponha a tua arte na cena para ela entrar no vídeo.</p>}
      <div><span className={ROTULO}>Câmera</span><Segmented ariaLabel="Câmera" value={mov.camera} onChange={(camera) => muda(camera === "gira" ? { camera, formato: "9:16", arte: mov.arte === "corre" ? "entra" : mov.arte } : { camera })} options={tem3d ? [{ value: "gira" as const, label: "Gira" }, ...CAMERAS] : CAMERAS} /></div>
      {temArte && <div><span className={ROTULO}>Arte</span><Segmented ariaLabel="Arte" value={mov.arte} onChange={(arte) => muda({ arte })} options={gira ? ARTES.filter((a) => a.value !== "corre") : ARTES} /></div>}
      {gira ? <p className="text-[11px] pointer-coarse:text-sm text-neutral-400">Câmera 3D de verdade, em pé, com as cores originais da cena.</p> : <>
      <div><span className={ROTULO}>Formato</span><Segmented ariaLabel="Formato" value={mov.formato} onChange={(formato) => muda({ formato, lado: 0 })} options={FORMATOS.map((f) => ({ value: f, label: f }))} /></div>
      {mov.formato !== "16:9" && <Slider label="Enquadre" value={Math.round(mov.lado * 100)} min={-100} max={100} suffix="%" defaultValue={0} onChange={(v) => muda({ lado: v / 100 })} />}
      <Slider label="Duração" value={mov.segundos} min={3} max={12} suffix=" s" defaultValue={6} onChange={(segundos) => muda({ segundos })} />
      </>}
    </section>
  );
}

/** A câmera 3D tocando: o vídeo da cena roda escondido e cada quadro dele recebe a arte. */
function Previa3D({ motor: ref, mov, falhou }: { motor: RefObject<Motor | null>; mov: Movimento; falhou: (recado: string) => void }) {
  const caixa = useRef<HTMLDivElement>(null), filme = useRef<HTMLVideoElement | null>(null), agora = useRef(mov);
  const [abriu, setAbriu] = useState(false);
  // Trocar o movimento só volta o filme ao começo: o filme e a placa continuam abertos.
  useEffect(() => { agora.current = mov; if (filme.current) filme.current.currentTime = 0; }, [mov]);
  useEffect(() => {
    const motor = ref.current, casa = caixa.current!;
    if (!motor) return;
    let vivo = true, solta = () => {};
    const cai = (recado: string) => { if (vivo) falhou(recado); };
    pegaClipe(motor.cena).then(({ info, filme: arquivo }) => {
      if (!vivo) return;
      const k = preparaClipe(motor, info), v = (filme.current = document.createElement("video")), url = URL.createObjectURL(arquivo);
      const larga = useCenas3D.subscribe((s) => k.veste(s)), arte = k.video();
      solta = () => { larga(); arte?.pause(); v.onerror = null; v.pause(); v.removeAttribute("src"); URL.revokeObjectURL(url); filme.current = null; k.fecha(); };
      v.onerror = () => cai("Este navegador não toca a câmera 3D desta cena. Abra no Chrome, no Edge ou no Safari atualizado.");
      k.tela.addEventListener("webglcontextlost", () => cai("A placa de vídeo parou de responder. Veja a prévia de novo."));
      Object.assign(v, { src: url, muted: true, loop: true, playsInline: true });
      k.tela.className = "rounded-lg"; k.tela.style.cssText = `width:min(100cqw, 100cqh * ${info.w / info.h});aspect-ratio:${info.w} / ${info.h}`; casa.replaceChildren(k.tela);
      // Sem `requestVideoFrameCallback` (Safari até 15.3, Firefox até 131) o relógio do vídeo serve, com um quadro de folga.
      const proximo = (f: (s: number) => void) => { if ("requestVideoFrameCallback" in v) v.requestVideoFrameCallback((_, q) => f(q.mediaTime)); else requestAnimationFrame(() => f((v as HTMLVideoElement).currentTime)); };
      let ultimo = -1;
      const anda = (s: number) => {
        if (!vivo) return;
        const i = Math.round(s * info.fps);
        if (i === ultimo) return proximo(anda);
        if (k.video()) k.veste(useCenas3D.getState());
        if (v.readyState > 1) { k.pinta(v, i, agora.current); ultimo = i; setAbriu(true); }
        proximo(anda);
      };
      proximo(anda);
      if (arte) { arte.currentTime = 0; void arte.play().catch(() => {}); }
      // iPhone em economia de bateria só toca logo depois de um toque: o filme já baixou, então o segundo toque resolve.
      v.play().catch((e) => { if (e instanceof DOMException && e.name === "NotAllowedError") cai("O navegador segurou a prévia. Toque em Ver a prévia de novo."); });
    }).catch((e) => cai(e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; solta(); };
  }, [ref, falhou]);
  return (
    <>
      <div ref={caixa} className="absolute inset-0 grid place-items-center" />
      {!abriu && <span role="status" className="absolute inset-0 flex items-center justify-center gap-2 text-xs pointer-coarse:text-sm text-neutral-300"><Loader2 className="w-4 h-4 animate-spin" />Abrindo a câmera 3D</span>}
    </>
  );
}

export function Previa({ motor: ref, mov, foco, fecha, falhou }: { motor: RefObject<Motor | null>; mov: Movimento; foco: string; fecha: () => void; falhou: (recado: string) => void }) {
  const tela = useRef<HTMLCanvasElement>(null), agora = useRef(mov), [sw, sh] = SAIDA[mov.formato];
  useEffect(() => { agora.current = mov; }, [mov]);
  // Só câmera, arte e formato recomeçam a prévia. Puxando o enquadre ela segue, com a arte já no lugar para mirar.
  useEffect(() => {
    const motor = ref.current;
    if (!motor || mov.camera === "gira") return;
    const x = tela.current!.getContext("2d", { alpha: false })!, centro = motor.centro(foco), artes = useCenas3D.getState().artes, c = motor.cena;
    const filmes = c.areas.filter(ehArte).flatMap((a) => artes[`${c.cena}/${a.id}`]?.arte.video ?? []);
    filmes.forEach((v) => { v.currentTime = 0; void v.play().catch(() => {}); });
    let vez = 0, ultimo = -1; const t0 = performance.now();
    const anda = () => {
      vez = requestAnimationFrame(anda);
      // Os mesmos quadros do MP4: desenhar a cena mais vezes que isso só gasta placa e bateria.
      const m = agora.current, passo = Math.floor(((performance.now() - t0) / 1000) * FPS), i = passo % quantos(m);
      if (passo === ultimo) return;
      ultimo = passo;
      if (filmes.length) sobeVideo(motor);
      pintaQuadro(motor, x, m, instante(m, i), centro);
    };
    anda();
    return () => { cancelAnimationFrame(vez); filmes.forEach((v) => v.pause()); };
  }, [ref, foco, mov.camera, mov.arte, mov.formato]);
  return (
    <button type="button" onClick={fecha} aria-label="Parar a prévia" className="absolute inset-0 grid place-items-center bg-neutral-950 cursor-pointer [container-type:size]">
      {mov.camera === "gira" ? <Previa3D motor={ref} mov={mov} falhou={falhou} /> : <canvas ref={tela} width={sw / 1.5} height={sh / 1.5} className="rounded-lg" style={{ width: `min(100cqw, 100cqh * ${sw / sh})`, aspectRatio: `${sw} / ${sh}` }} />}
    </button>
  );
}

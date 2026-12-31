"use client";

/** O mockup em movimento: escolhe, vê tocar no lugar da cena e baixa o MP4. */
import { useEffect, useRef, type RefObject } from "react";
import { Segmented } from "@/components/ui/Segmented";
import { Slider } from "@/components/ui/Slider";
import type { Motor } from "@/lib/cenas-3d/motor";
import { SAIDA, type ArteMove, type Camera, type Formato, type Movimento } from "@/lib/cenas-3d/movimento";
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
      {!temArte && <p className="text-[11px] pointer-coarse:text-sm text-neutral-400">Ponha a tua arte em Imagem para ela entrar em cena.</p>}
      <div><span className={ROTULO}>Câmera</span><Segmented value={mov.camera} onChange={(camera) => muda(camera === "gira" ? { camera, formato: "9:16", arte: mov.arte === "corre" ? "entra" : mov.arte } : { camera })} options={tem3d ? [{ value: "gira" as const, label: "Gira" }, ...CAMERAS] : CAMERAS} /></div>
      {temArte && <div><span className={ROTULO}>Arte</span><Segmented value={mov.arte} onChange={(arte) => muda({ arte })} options={gira ? ARTES.filter((a) => a.value !== "corre") : ARTES} /></div>}
      {gira ? <p className="text-[11px] pointer-coarse:text-sm text-neutral-400">Câmera 3D de verdade, em pé, com as cores originais da cena.</p> : <>
      <div><span className={ROTULO}>Formato</span><Segmented value={mov.formato} onChange={(formato) => muda({ formato, lado: 0 })} options={FORMATOS.map((f) => ({ value: f, label: f }))} /></div>
      {mov.formato !== "16:9" && <Slider label="Enquadre" value={Math.round(mov.lado * 100)} min={-100} max={100} suffix="%" defaultValue={0} onChange={(v) => muda({ lado: v / 100 })} />}
      <Slider label="Duração" value={mov.segundos} min={3} max={12} suffix=" s" defaultValue={6} onChange={(segundos) => muda({ segundos })} />
      </>}
    </section>
  );
}

/** A câmera 3D tocando: o vídeo da cena roda escondido e cada quadro dele recebe a arte. */
function Previa3D({ motor: ref, mov }: { motor: RefObject<Motor | null>; mov: Movimento }) {
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const motor = ref.current, casa = caixa.current!, corta = new AbortController();
    if (!motor) return;
    let solta = () => {};
    pegaClipe(motor.cena, corta.signal).then(({ info, filme }) => {
      if (corta.signal.aborted) return;
      const k = preparaClipe(motor, info, mov), v = document.createElement("video"), url = URL.createObjectURL(filme);
      Object.assign(v, { src: url, muted: true, loop: true, playsInline: true });
      k.tela.className = "rounded-lg"; k.tela.style.cssText = `width:min(100cqw, 100cqh * ${info.w / info.h});aspect-ratio:${info.w} / ${info.h}`; casa.replaceChildren(k.tela);
      const anda = (_: number, q: VideoFrameCallbackMetadata) => { if (corta.signal.aborted) return; k.pinta(v, Math.round(q.mediaTime * info.fps)); v.requestVideoFrameCallback(anda); };
      v.requestVideoFrameCallback(anda); void v.play().catch(() => {});
      solta = () => { v.pause(); v.removeAttribute("src"); URL.revokeObjectURL(url); k.fecha(); };
    }).catch(() => {});
    return () => { corta.abort(); solta(); };
  }, [ref, mov]);
  return <div ref={caixa} className="absolute inset-0 grid place-items-center" />;
}

export function Previa({ motor: ref, mov, foco, fecha }: { motor: RefObject<Motor | null>; mov: Movimento; foco: string; fecha: () => void }) {
  const tela = useRef<HTMLCanvasElement>(null), [sw, sh] = SAIDA[mov.formato];
  useEffect(() => {
    const motor = ref.current;
    if (!motor || mov.camera === "gira") return;
    const x = tela.current!.getContext("2d", { alpha: false })!, centro = motor.centro(foco), artes = useCenas3D.getState().artes, c = motor.cena;
    const filmes = c.areas.filter(ehArte).flatMap((a) => artes[`${c.cena}/${a.id}`]?.arte.video ?? []);
    filmes.forEach((v) => { v.currentTime = 0; void v.play().catch(() => {}); });
    let vivo = true; const t0 = performance.now();
    const anda = () => {
      if (!vivo) return;
      if (filmes.length) sobeVideo(motor);
      pintaQuadro(motor, x, mov, ((performance.now() - t0) / 1000 / mov.segundos) % 1, centro);
      requestAnimationFrame(anda);
    };
    anda();
    return () => { vivo = false; filmes.forEach((v) => v.pause()); };
  }, [ref, mov, foco]);
  return (
    <button type="button" onClick={fecha} aria-label="Parar a prévia" className="absolute inset-0 grid place-items-center bg-neutral-950 cursor-pointer [container-type:size]">
      {mov.camera === "gira" ? <Previa3D motor={ref} mov={mov} /> : <canvas ref={tela} width={sw / 1.5} height={sh / 1.5} className="rounded-lg" style={{ width: `min(100cqw, 100cqh * ${sw / sh})`, aspectRatio: `${sw} / ${sh}` }} />}
    </button>
  );
}

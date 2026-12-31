"use client";

/**
 * ColorPicker — swatches + cor livre, no padrão que já existia no `ArtFramePanel`.
 *
 * Colhido de `ArtFramePanel.tsx` (o bloco "Fundo"), que era o seletor de cor
 * mais maduro do repo e estava duplicado no `art-framer.tsx` legado (removido —
 * zero importadores reais). Aqui ele vira primitivo e serve os dois casos:
 * fundo da arte (onde `null` = sem fundo)
 * e cor de camada do PSD (onde não existe "sem cor").
 *
 * O input é o `<input type="color">` NATIVO, escondido atrás da bolinha. É de
 * propósito: ele traz o seletor do sistema operacional — com conta-gotas de
 * tela, paleta recente e acessibilidade — de graça, e nenhuma roda de matiz
 * escrita à mão empata com isso. A bolinha com `conic-gradient` é o sinal de
 * "clique para escolher" quando nenhum swatch está ativo.
 */

import * as React from "react";

export interface ColorSwatch {
  /** `null` = "sem cor" (transparente). Só faça sentido onde ausência é opção. */
  valor: string | null;
  titulo: string;
}

const XADREZ: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg,#555 25%,transparent 25%,transparent 75%,#555 75%),linear-gradient(45deg,#555 25%,#222 25%,#222 75%,#555 75%)",
  backgroundSize: "6px 6px",
  backgroundPosition: "0 0,3px 3px",
};

function mesmaCor(a: string | null, b: string | null) {
  if (a === null || b === null) return a === b;
  return a.toLowerCase() === b.toLowerCase();
}

export function ColorPicker({
  value,
  onChange,
  swatches = [],
  label,
  disabled,
  className = "",
}: {
  value: string | null;
  onChange: (cor: string | null) => void;
  /** Atalhos. Para camada de PSD, o primeiro costuma ser a cor original. */
  swatches?: ColorSwatch[];
  /** Rótulo curto à esquerda ("Fundo", "Cor"). Omitido, some. */
  label?: string;
  disabled?: boolean;
  className?: string;
}) {
  /* Espelho local: o <input type="color"> nativo dispara `input` a cada pixel do
   * arraste (dezenas de vezes por segundo). Sem isto, cada uma virava um
   * `onColorChange` até o pai — que guarda a cor no estado da PÁGINA inteira
   * (`colorOverrides`) e reprocessa a árvore toda vez. `live` responde na hora
   * pro botão acompanhar o dedo; o pai só recebe a cor 120ms depois do arraste
   * parar — rápido o bastante pra parecer instantâneo ao soltar, raro o
   * bastante pra não travar no meio do gesto. */
  const [live, setLive] = React.useState(value);
  const liveTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ressincroniza com o prop quando ele muda POR FORA (outro swatch, troca de
  // mockup) — sem `useEffect`: ajustar estado durante a própria renderização é
  // o padrão recomendado pra isto, e evita o re-render em cascata de sincronizar
  // via efeito. Mudança que veio DAQUI (drag em curso) não bate: `live` já é o
  // valor novo antes do prop alcançar, então a condição fica quieta.
  const [prevValue, setPrevValue] = React.useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setLive(value);
  }

  React.useEffect(() => () => { if (liveTimer.current) clearTimeout(liveTimer.current); }, []);

  const commit = (cor: string | null, imediato = false) => {
    setLive(cor);
    if (liveTimer.current) clearTimeout(liveTimer.current);
    if (imediato) { onChange(cor); return; }
    liveTimer.current = setTimeout(() => onChange(cor), 120);
  };

  const emSwatch = swatches.some((s) => mesmaCor(s.valor, live));
  const custom = !!live && !emSwatch;

  /* Um swatch só (o caso comum: "cor original do arquivo") não merece dois
   * círculos lado a lado — um mostrando a opção, outro sempre do lado só pra
   * abrir o seletor nativo. Vira UM: mostra a cor em vigor agora (original ou
   * escolhida) e abre o picker em qualquer clique. Com 2+ swatches (ex.: Fundo
   * — transparente/branco/preto/marca) o atalho de cada um continua valendo a
   * pena, e a lista se mantém. */
  const solo = swatches.length === 1 ? swatches[0] : null;

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {label && <span className="text-[10px] pointer-coarse:text-xs text-zinc-500 shrink-0">{label}</span>}
      <div className="flex items-center gap-1.5 pointer-coarse:gap-4">
        {!solo && swatches.map((s) => (
          <button
            key={String(s.valor)}
            type="button"
            title={s.titulo}
            aria-label={s.titulo}
            aria-pressed={mesmaCor(s.valor, live)}
            disabled={disabled}
            onClick={() => commit(s.valor, true)}
            className={`relative w-5 h-5 pointer-coarse:size-7 pointer-coarse:after:absolute pointer-coarse:after:-inset-2 rounded-full border transition-ui disabled:opacity-40 ${
              mesmaCor(s.valor, live)
                ? "ring-2 ring-acc2 border-acc2"
                : "border-zinc-700 hover:border-zinc-500"
            }`}
            style={s.valor === null ? XADREZ : { background: s.valor }}
          />
        ))}

        <label
          title={solo ? (custom ? "Cor personalizada" : solo.titulo) : "Cor personalizada"}
          className={`w-5 h-5 pointer-coarse:size-9 rounded-full border grid place-items-center overflow-hidden transition-ui ${
            disabled ? "opacity-40" : "cursor-pointer"
          } ${custom ? "ring-2 ring-acc2 border-acc2" : "border-zinc-700 hover:border-zinc-500"}`}
          style={{
            background: solo
              ? (live ?? solo.valor ?? "#ffffff")
              : custom
              ? (live as string)
              : "conic-gradient(red,orange,yellow,lime,cyan,blue,magenta,red)",
          }}
        >
          <input
            type="color"
            value={live ?? "#ffffff"}
            disabled={disabled}
            onChange={(e) => commit(e.target.value)}
            aria-label={label ? `${label}, cor personalizada` : "Cor personalizada"}
            className="opacity-0 w-full h-full cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
}

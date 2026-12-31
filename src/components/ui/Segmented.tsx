"use client";

/** Boxy segmented control — the acc2-active pill row used across tool panels. */
import { cn } from "@/lib/utils";

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  neutro = false,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode }[];
  className?: string;
  /** Aba de painel: o verde fica para a ação e a opção escolhida. */
  neutro?: boolean;
  /** Nome do grupo para leitor de tela. */
  ariaLabel?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn("grid gap-1", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "py-1.5 rounded-lg text-[10px] font-medium border transition-colors pointer-coarse:min-h-11 pointer-coarse:text-xs",
            value === o.value
              ? neutro ? "bg-neutral-100 text-neutral-950 border-neutral-100" : "bg-acc2 text-neutral-950 border-acc2"
              : "bg-neutral-800/60 text-neutral-400 border-neutral-700/50 hover:bg-neutral-700/60"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

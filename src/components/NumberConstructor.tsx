import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SLOT_VALUES, type SlotValue } from "@/lib/pattern-match";

const GROUPS: number[][] = [
  [0, 1, 2],
  [3, 4],
  [5, 6],
];

const PANEL_GAP = 12;
const PANEL_ESTIMATED_HEIGHT = 190;

type PanelPos = { left: number; width: number; top: number };

export function NumberConstructor({
  slots,
  onChange,
  onReset,
  onOpenChange,
}: {
  slots: SlotValue[];
  onChange: (index: number, value: SlotValue) => void;
  onReset: () => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<PanelPos | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    onOpenChange?.(open !== null);
  }, [open, onOpenChange]);

  const measure = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    const r = row.getBoundingClientRect();
    const height = panelRef.current?.offsetHeight ?? PANEL_ESTIMATED_HEIGHT;
    const below = window.innerHeight - r.bottom - PANEL_GAP;
    const top =
      below >= height || below >= r.top - PANEL_GAP
        ? Math.min(r.bottom + PANEL_GAP, Math.max(8, window.innerHeight - height - 8))
        : Math.max(8, r.top - PANEL_GAP - height);
    const margin = 12;
    const width = Math.min(r.width, window.innerWidth - margin * 2);
    const left = Math.min(Math.max(margin, r.left), window.innerWidth - width - margin);
    setPos({ left, width, top });
  }, []);

  useLayoutEffect(() => {
    if (open === null) return;
    const row = rowRef.current;
    // Keep the anchored row comfortably in view so the panel never lands off-screen.
    if (row) {
      const r = row.getBoundingClientRect();
      if (r.top < 96 || r.bottom > window.innerHeight - PANEL_ESTIMATED_HEIGHT - 24) {
        window.scrollBy({ top: r.top - window.innerHeight * 0.34, behavior: "auto" });
      }
    }
    measure();
    const raf = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, measure]);

  // Escape closes the selector.
  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative">
      <div ref={rowRef} className="flex items-center justify-center gap-1 sm:gap-1.5">
        <span className="mr-0.5 shrink-0 text-[0.8rem] whitespace-nowrap text-muted-foreground tabular-nums sm:mr-1 sm:text-sm">
          +7 9(**)
        </span>
        {GROUPS.map((group, gi) => (
          <div key={gi} className="flex items-center gap-1 sm:gap-1.5">
            {gi > 0 && <span className="text-muted-foreground/60">-</span>}
            {group.map((i) => (
              <button
                key={i}
                type="button"
                aria-label={`Позиция ${i + 1}`}
                aria-expanded={open === i}
                aria-haspopup="listbox"
                onClick={() => setOpen((cur) => (cur === i ? null : i))}
                className={`tap font-display relative h-11 w-8 shrink-0 rounded-[14px] border text-lg font-bold tabular-nums transition-colors duration-200 sm:h-12 sm:w-10 ${
                  slots[i] === "*"
                    ? "border-border bg-black/25 text-muted-foreground/60"
                    : "slot-filled border-gold/45 text-gold"
                } ${open === i ? "z-[201] ring-4 ring-ring" : ""}`}
              >
                {slots[i]}
              </button>
            ))}
          </div>
        ))}
      </div>

      {mounted &&
        open !== null &&
        createPortal(
          <>
            {/* Blocks every pointer interaction with the page underneath while a selector is open. */}
            <div
              aria-hidden
              className="fixed inset-0 z-[200] bg-black/12 transition-opacity"
              onPointerDown={(e) => {
                e.preventDefault();
                setOpen(null);
              }}
            />
            <div
              ref={panelRef}
              role="listbox"
              aria-label="Выберите значение позиции"
              style={{
                left: pos?.left ?? 0,
                width: pos?.width ?? 0,
                top: pos?.top ?? 0,
                visibility: pos ? "visible" : "hidden",
              }}
              className="glass animate-scale-in fixed z-[201] rounded-[22px] p-3 shadow-[0_18px_50px_rgba(0,0,0,0.45)]"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div className="grid grid-cols-8 gap-1.5">
                {SLOT_VALUES.map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="option"
                    aria-selected={slots[open] === v}
                    onClick={() => {
                      onChange(open, v);
                      setOpen(null);
                    }}
                    className={`tap h-10 min-w-0 rounded-[12px] border text-sm font-semibold tabular-nums transition-colors duration-200 ${
                      slots[open] === v
                        ? "border-gold/50 bg-gold/15 text-gold"
                        : "border-border/70 text-foreground/80 hover:border-gold/40 hover:text-gold"
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <p className="mt-2.5 text-center text-[0.65rem] leading-relaxed text-muted-foreground">
                <span className="text-gold">*</span> — любая цифра ·{" "}
                <span className="text-gold">A–E</span> — одинаковые буквы = одинаковые цифры
              </p>
            </div>
          </>,
          document.body,
        )}

      <div className="mt-4 flex items-center justify-center">
        <button
          type="button"
          onClick={onReset}
          className="tap rounded-full border border-border px-4 py-1.5 text-xs text-muted-foreground transition-colors duration-200 hover:border-gold/40 hover:text-gold"
        >
          Сбросить
        </button>
      </div>
    </div>
  );
}

import { memo, useMemo } from "react";
import { formatNumber } from "@/lib/numbers";
import type { PhoneNumber } from "@/lib/numbers";

function TickerBase({ items }: { items: PhoneNumber[] }) {
  const row = useMemo(() => [...items, ...items], [items]);
  return (
    <div className="glass relative -mx-5 overflow-hidden rounded-none border-x-0 py-3">
      <div className="marquee-track flex w-max gap-8 whitespace-nowrap">
        {row.map((n, i) => (
          <span key={i} className="flex items-center gap-2 text-xs tabular-nums">
            <span className="text-gold">◆</span>
            <span className="text-foreground/85">{formatNumber(n.number)}</span>
            <span className="text-muted-foreground">{n.category}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export const Ticker = memo(TickerBase);

import { memo } from "react";
import type { PhoneNumber } from "@/lib/numbers";
import { discountPercent, formatPrice, hasSale, ratingFor } from "@/lib/numbers";
import { PhoneDigits } from "@/components/PhoneDigits";

const CONTACT = "https://wa.me/79060959576";

function NumberCardBase({ item, highlight }: { item: PhoneNumber; highlight?: number[] | null }) {
  const stars = ratingFor(item.category);
  const sale = hasSale(item);
  const percent = discountPercent(item);
  const reserved = !!item.reserved;
  return (
    <article className="glass tap card-lift group relative flex h-full flex-col overflow-hidden rounded-[22px] p-3.5">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-6 -top-px h-px bg-[var(--hairline)] opacity-70"
      />
      <div className="flex items-center justify-between gap-1.5">
        <span className="rounded-full border border-gold/25 px-2 py-0.5 text-[0.55rem] uppercase tracking-[0.14em] text-gold">
          {item.category}
        </span>
        <span className="text-[0.6rem] tracking-[0.15em] text-gold">
          {"★".repeat(stars)}
          <span className="text-muted-foreground/35">{"★".repeat(5 - stars)}</span>
        </span>
      </div>
      <p className="font-display mt-3 text-[0.95rem] leading-tight font-semibold tracking-tight whitespace-nowrap">
        <PhoneDigits number={item.number} highlight={highlight} />
      </p>
      <div className="hairline my-3" />
      {sale ? (
        <div className="flex flex-wrap items-baseline gap-2">
          <p className="text-sm font-semibold">{formatPrice(item.price)}</p>
          <p className="text-[0.7rem] text-muted-foreground line-through">
            {formatPrice(item.old_price!)}
          </p>
          <span className="rounded-full border border-gold/30 px-1.5 py-0.5 text-[0.55rem] text-gold">
            −{percent}%
          </span>
        </div>
      ) : (
        <p className="text-sm font-semibold">{formatPrice(item.price)}</p>
      )}
      {reserved ? (
        <span className="mt-3 inline-flex items-center justify-center rounded-full border border-border px-3 py-2 text-[0.72rem] font-semibold text-muted-foreground">
          Забронирован
        </span>
      ) : (
      <a
        href={CONTACT}
        target="_blank"
        rel="noreferrer"
        className="tap mt-3 inline-flex items-center justify-center gap-1 rounded-full bg-primary px-3 py-2 text-[0.72rem] font-semibold text-primary-foreground"
      >
        Купить
        <span aria-hidden>→</span>
      </a>
      )}
    </article>
  );
}

// Cards re-render only when their own data or highlight changes.
export const NumberCard = memo(NumberCardBase);

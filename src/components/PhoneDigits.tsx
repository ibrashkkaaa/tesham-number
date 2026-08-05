/** Renders a phone number with the matching digits highlighted. */
export function PhoneDigits({
  number,
  highlight,
  className = "",
}: {
  number: string;
  /** Indices 0..6 inside the last 7 digits. */
  highlight?: number[] | null | undefined;
  className?: string;
}) {
  const d = number.replace(/\D/g, "").slice(-10);
  if (d.length < 10) return <span className={className}>{number}</span>;
  const hits = new Set((highlight ?? []).map((i) => i + 3));

  const digit = (i: number) => (
    <span
      key={i}
      className={hits.has(i) ? "digit-hit" : undefined}
      data-hit={hits.has(i) ? "true" : undefined}
    >
      {d[i]}
    </span>
  );

  return (
    <span className={`tabular-nums ${className}`}>
      <span className="text-muted-foreground">+7 </span>
      <span className="text-muted-foreground">(</span>
      {[0, 1, 2].map(digit)}
      <span className="text-muted-foreground">) </span>
      {[3, 4, 5].map(digit)}
      <span className="text-muted-foreground/70">-</span>
      {[6, 7].map(digit)}
      <span className="text-muted-foreground/70">-</span>
      {[8, 9].map(digit)}
    </span>
  );
}

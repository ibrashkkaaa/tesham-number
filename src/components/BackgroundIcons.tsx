import { Smartphone, Sparkles, ShieldCheck, Star, Hash, CreditCard, Phone, Gem } from "lucide-react";

const ICONS = [
  { Icon: Smartphone, top: "6%", left: "8%", size: 30, delay: 0 },
  { Icon: Sparkles, top: "14%", left: "82%", size: 26, delay: 1.2 },
  { Icon: ShieldCheck, top: "28%", left: "5%", size: 34, delay: 2.1 },
  { Icon: Star, top: "38%", left: "88%", size: 22, delay: 0.6 },
  { Icon: Hash, top: "50%", left: "10%", size: 28, delay: 1.8 },
  { Icon: CreditCard, top: "62%", left: "80%", size: 32, delay: 0.3 },
  { Icon: Phone, top: "74%", left: "12%", size: 26, delay: 2.6 },
  { Icon: Gem, top: "86%", left: "84%", size: 28, delay: 1.5 },
];

export function BackgroundIcons() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 opacity-[0.55] [background-image:radial-gradient(color-mix(in_oklab,var(--azure)_35%,transparent)_1px,transparent_1px)] [background-size:26px_26px]" />
      {ICONS.map(({ Icon, top, left, size, delay }, i) => (
        <span
          key={i}
          className="float-slow absolute text-gold/15"
          style={{ top, left, animationDelay: `${delay}s` }}
        >
          <Icon size={size} strokeWidth={1.25} />
        </span>
      ))}
    </div>
  );
}
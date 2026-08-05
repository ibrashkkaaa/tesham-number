import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Reveal } from "@/components/Reveal";
import { NumberCard } from "@/components/NumberCard";
import { NumberCardSkeleton } from "@/components/NumberCardSkeleton";
import { NumberConstructor } from "@/components/NumberConstructor";
import { BackgroundIcons } from "@/components/BackgroundIcons";
import { Ticker } from "@/components/Ticker";
import { Counter } from "@/components/Counter";
import { Send, Instagram, MessageCircle } from "lucide-react";
import logo from "@/assets/tesham-logo.png";
import { CATEGORIES, FALLBACK_NUMBERS, publicList } from "@/lib/numbers";
import type { PhoneNumber } from "@/lib/numbers";
import { listPublicNumbers } from "@/lib/numbers.functions";
import {
  EMPTY_SLOTS,
  isEmptyMask,
  matchNumber,
  slotsToMask,
  tokenize,
  type SlotValue,
} from "@/lib/pattern-match";

const TITLE = "TESHAM NUMBER — красивые мобильные номера";
const DESC =
  "Подбор красивых мобильных номеров: официальное оформление, большая база, быстрый подбор любой комбинации.";

export const Route = createFileRoute("/")({
  component: Index,
  loader: async () => {
    try {
      return { numbers: await listPublicNumbers() };
    } catch {
      return { numbers: FALLBACK_NUMBERS };
    }
  },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:url", content: "/" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESC },
    ],
    links: [{ rel: "canonical", href: "/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "TESHAM NUMBER",
          description: DESC,
          telephone: "+7 906 095-95-76",
          sameAs: ["https://instagram.com/Tesham_Number", "https://t.me/tesham"],
        }),
      },
    ],
  }),
});

const WA = "https://wa.me/79060959576";
const TG = "https://t.me/tesham";
const IG = "https://instagram.com/Tesham_Number";

const HERO_POINTS = [
  "Официальное оформление",
  "Любые красивые комбинации",
  "Большая база номеров",
  "Быстрое оформление",
  "Поддержка клиента",
];

const ADVANTAGES = [
  ["Большая база", "Тысячи комбинаций в наличии и в резерве."],
  ["Красивые номера", "Зеркальные, повторы, круглые и статусные."],
  ["Быстрое оформление", "От заявки до активации — в тот же день."],
  ["Подбор комбинации", "Найдём номер под вашу дату или идею."],
  ["Честные цены", "Без скрытых комиссий и переплат."],
  ["Индивидуальный подбор", "Личный менеджер на каждом этапе."],
];

const STATS: [number, string, string][] = [
  [7, " лет", "на рынке"],
  [24, "/7", "поддержка"],
  [100, "%", "официально"],
];

const HINTS = ["777", "9999", "123", "95", "01", "001", "111"];

type Hit = { item: PhoneNumber; highlight: number[] | null };

/** Debounce any value (constructor auto-search, no button). */
function useDebounced<T>(value: T, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    setPending(true);
    const t = setTimeout(() => {
      setDebounced(value);
      setPending(false);
    }, delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return [debounced, pending] as const;
}

function Index() {
  const { numbers } = Route.useLoaderData();
  const list = useMemo(() => publicList(numbers), [numbers]);
  const [mode, setMode] = useState<"simple" | "constructor">("simple");
  const [query, setQuery] = useState("");
  const [slots, setSlots] = useState<SlotValue[]>(EMPTY_SLOTS);
  const [category, setCategory] = useState<string>("Все");
  const [limit, setLimit] = useState(12);
  const [selectorOpen, setSelectorOpen] = useState(false);

  const handleSlotChange = useCallback((index: number, value: SlotValue) => {
    setSlots((cur) => cur.map((s, i) => (i === index ? value : s)));
  }, []);
  const resetSlots = useCallback(() => setSlots(EMPTY_SLOTS), []);

  const rawMask = mode === "constructor" ? slotsToMask(slots) : query;
  const [mask, pending] = useDebounced(rawMask, 250);

  useEffect(() => {
    setLimit(12);
  }, [mask, category, mode]);

  const result = useMemo(() => {
    const pool = category === "Все" ? list : list.filter((n) => n.category === category);
    const tokens = tokenize(mask);
    if (isEmptyMask(tokens)) {
      const items: Hit[] = pool.slice(0, limit).map((item) => ({ item, highlight: null }));
      return { total: pool.length, items };
    }
    const hits: Hit[] = [];
    let total = 0;
    for (const item of pool) {
      const highlight = matchNumber(tokens, item.number);
      if (!highlight) continue;
      total += 1;
      if (hits.length < limit) hits.push({ item, highlight });
    }
    return { total, items: hits };
  }, [list, mask, category, limit]);

  const ticker = useMemo(() => list.slice(0, 14), [list]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-[520px] px-5 pb-32">
      <BackgroundIcons />
      {/* Hero */}
      <header className="pt-16 text-center">
        <Reveal>
          <img
            src={logo}
            alt="Логотип TESHAM NUMBER"
            width={816}
            height={816}
            className="float-slow mx-auto mb-6 h-24 w-24 object-contain drop-shadow-[0_12px_30px_color-mix(in_oklab,var(--gold)_35%,transparent)]"
          />
          <p className="text-[0.62rem] uppercase tracking-[0.55em] text-gold">official numbers</p>
          <h1 className="font-display mt-5 text-[2.5rem] leading-[1.05] font-extrabold tracking-[-0.03em]">
            <span className="gold-text shimmer">TESHAM</span>
            <br />
            NUMBER
          </h1>
          <div className="hairline mx-auto mt-6 max-w-[220px]" />
        </Reveal>
        <Reveal delay={80}>
          <div className="mt-6 flex items-center justify-center gap-3">
            <SocialIcon href={TG} label="Telegram">
              <Send size={18} />
            </SocialIcon>
            <SocialIcon href={IG} label="Instagram">
              <Instagram size={18} />
            </SocialIcon>
            <SocialIcon href={WA} label="WhatsApp">
              <MessageCircle size={18} />
            </SocialIcon>
          </div>
        </Reveal>
        <Reveal delay={120}>
          <p className="mt-6 text-[0.98rem] leading-relaxed text-muted-foreground">
            Подбор красивых мобильных номеров.
            <br />
            Официальное оформление.
            <br />
            <span className="text-foreground">Номер становится вашим.</span>
          </p>
        </Reveal>
        <Reveal delay={220}>
          <a
            href="#search"
            className="tap glow-pulse mt-9 inline-flex w-full items-center justify-between rounded-[26px] bg-primary px-7 py-5 text-[1.05rem] font-semibold text-primary-foreground"
          >
            Подобрать номер
            <span aria-hidden className="text-xl">
              →
            </span>
          </a>
        </Reveal>
        <Reveal delay={300}>
          <ul className="glass mt-8 space-y-3 rounded-[28px] p-6 text-left">
            {HERO_POINTS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-sm text-muted-foreground">
                <span className="text-gold" aria-hidden>
                  ✓
                </span>
                <span className="text-foreground/90">{p}</span>
              </li>
            ))}
          </ul>
        </Reveal>
      </header>

      {/* Поиск */}
      <section id="search" className="scroll-mt-6 pt-20">
        <Reveal>
          <SectionTitle kicker="поиск" title="Подбор номера" />
          <div className="glass mt-6 rounded-[30px] p-5">
            <div className="grid grid-cols-2 gap-1.5 rounded-full border border-border/70 bg-black/20 p-1">
              {(
                [
                  ["simple", "Обычный поиск"],
                  ["constructor", "Конструктор"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  className={`tap rounded-full px-3 py-2.5 text-[0.8rem] font-semibold ${
                    mode === value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-gold"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode === "simple" ? (
              <div className="mt-5">
                <label
                  htmlFor="q"
                  className="text-xs tracking-[0.2em] text-muted-foreground uppercase"
                >
                  Введите желаемые цифры
                </label>
                <input
                  id="q"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Например 777 или ***0000"
                  className="mt-3 w-full rounded-[20px] border border-input bg-black/20 px-5 py-4 text-lg tracking-wide tabular-nums outline-none transition focus:border-gold/50 focus:ring-4 focus:ring-ring"
                />
                <div className="mt-4 flex flex-wrap gap-2">
                  {HINTS.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setQuery(h)}
                      className="tap rounded-full border border-border px-3.5 py-1.5 text-xs text-muted-foreground hover:border-gold/40 hover:text-gold"
                    >
                      {h}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-6">
                <p className="mb-4 text-center text-xs tracking-[0.2em] text-muted-foreground uppercase">
                  Соберите последние 7 цифр
                </p>
                <NumberConstructor
                  slots={slots}
                  onOpenChange={setSelectorOpen}
                  onChange={handleSlotChange}
                  onReset={resetSlots}
                />
              </div>
            )}
          </div>

          <div
            className={`mt-5 -mx-5 flex snap-x gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] transition-opacity duration-300 ${
              mode === "constructor" && selectorOpen
                ? "pointer-events-none opacity-40"
                : "opacity-100"
            }`}
            aria-hidden={mode === "constructor" && selectorOpen}
          >
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setCategory(c);
                  setLimit(12);
                }}
                className={`tap shrink-0 snap-start rounded-full px-4 py-2 text-sm ${
                  category === c
                    ? "bg-primary font-semibold text-primary-foreground"
                    : "glass text-muted-foreground"
                }`}
              >
                {c}
              </button>
            ))}
          </div>

        </Reveal>

        <div className="mt-4 grid grid-cols-2 gap-3">
          {pending
            ? Array.from({ length: 6 }, (_, i) => <NumberCardSkeleton key={i} />)
            : result.items.map(({ item, highlight }, i) => (
                <div
                  key={item.id ?? item.number}
                  className="card-enter h-full"
                  style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                >
                  <NumberCard item={item} highlight={highlight} />
                </div>
              ))}
          {!pending && result.total === 0 && (
            <div className="glass col-span-full rounded-[28px] p-8 text-center text-sm text-muted-foreground">
              Такой комбинации нет в открытой базе — напишите нам, подберём индивидуально.
            </div>
          )}
        </div>

        {!pending && result.total > result.items.length && (
          <button
            type="button"
            onClick={() => setLimit((l) => l + 12)}
            className="tap glass mt-6 w-full rounded-[24px] py-4 text-sm font-semibold"
          >
            Показать ещё
          </button>
        )}
      </section>

      {/* Бегущая строка */}
      <section className="pt-16">
        <Reveal>
          <Ticker items={ticker} />
        </Reveal>
      </section>

      {/* Цифры */}
      <section className="pt-16">
        <Reveal>
          <ul className="glass grid grid-cols-3 gap-2 rounded-[28px] px-3 py-6 text-center">
            {STATS.map(([n, suffix, label]) => (
              <li key={label}>
                <p className="font-display gold-text text-[1.5rem] font-extrabold">
                  <Counter to={n} suffix={suffix} />
                </p>
                <p className="mt-1 text-[0.65rem] leading-tight text-muted-foreground">{label}</p>
              </li>
            ))}
          </ul>
        </Reveal>
      </section>

      {/* Почему */}
      <section className="pt-20">
        <Reveal>
          <SectionTitle kicker="о нас" title="Почему TESHAM NUMBER" />
        </Reveal>
        <ul className="mt-6 grid grid-cols-2 gap-3">
          {ADVANTAGES.map(([t, d], i) => (
            <Reveal as="li" key={t} delay={i * 70} className="glass rounded-[26px] p-5">
              <span className="text-gold" aria-hidden>
                ✔
              </span>
              <p className="mt-3 text-sm font-semibold">{t}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{d}</p>
            </Reveal>
          ))}
        </ul>
      </section>

      {/* Контакты */}
      <section className="pt-20">
        <Reveal>
          <SectionTitle kicker="контакты" title="Связаться с нами" />
          <div className="mt-6 space-y-3">
            <ContactLink href={WA} label="WhatsApp" hint="Ответим за минуту" />
            <ContactLink href={TG} label="Telegram" hint="@tesham" />
            <ContactLink href={IG} label="Instagram" hint="@Tesham_Number" />
            <a
              href="tel:+79060959576"
              className="tap glass flex items-center justify-between rounded-[26px] px-6 py-5"
            >
              <span className="text-sm text-muted-foreground">Телефон</span>
              <span className="font-semibold tabular-nums">+7 906 095-95-76</span>
            </a>
          </div>
        </Reveal>
      </section>

      <footer className="pt-20 pb-4 text-center">
        <div className="hairline mx-auto max-w-[180px]" />
        <img
          src={logo}
          alt="TESHAM NUMBER"
          loading="lazy"
          width={816}
          height={816}
          className="mx-auto mt-8 h-12 w-12 object-contain opacity-80"
        />
        <p className="font-display mt-4 text-lg font-bold tracking-[0.2em]">TESHAM NUMBER</p>
        <p className="mt-2 text-sm text-muted-foreground">Подбор красивых номеров</p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <SocialIcon href={TG} label="Telegram">
            <Send size={18} />
          </SocialIcon>
          <SocialIcon href={IG} label="Instagram">
            <Instagram size={18} />
          </SocialIcon>
          <SocialIcon href={WA} label="WhatsApp">
            <MessageCircle size={18} />
          </SocialIcon>
        </div>
        <p className="mt-6 text-xs text-muted-foreground/70">© 2026</p>
      </footer>

      {/* Фиксированная кнопка */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <a
          href={WA}
          target="_blank"
          rel="noreferrer"
          className="tap pointer-events-auto flex w-full max-w-[480px] items-center justify-between rounded-[24px] bg-primary px-6 py-4 font-semibold text-primary-foreground shadow-[var(--shadow-gold)]"
        >
          Связаться / Купить номер
          <span aria-hidden>→</span>
        </a>
      </div>
    </main>
  );
}

function SectionTitle({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div>
      <p className="text-[0.62rem] tracking-[0.45em] text-gold uppercase">{kicker}</p>
      <h2 className="font-display mt-3 text-[1.7rem] font-bold tracking-[-0.02em]">{title}</h2>
    </div>
  );
}

function ContactLink({ href, label, hint }: { href: string; label: string; hint: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="tap glass flex items-center justify-between rounded-[26px] px-6 py-5 hover:border-gold/30"
    >
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>
      </span>
      <span aria-hidden className="text-gold">
        →
      </span>
    </a>
  );
}

function SocialIcon({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      className="tap glass flex h-12 w-12 items-center justify-center rounded-full text-gold transition-transform duration-500 hover:-translate-y-1 hover:border-gold/40 hover:text-gold-soft"
    >
      {children}
    </a>
  );
}
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  adminBulkApply,
  adminDelete,
  adminDuplicates,
  adminExportRows,
  adminImportFile,
  adminLogin,
  adminLogout,
  adminMe,
  adminPage,
  adminSave,
  adminSetStatus,
  adminStats,
} from "@/lib/admin.functions";
import {
  EMPTY_FILTERS,
  PAGE_SIZES,
  SORT_OPTIONS,
  STATUS_OPTIONS,
  isFilterActive,
  type AdminFilters,
  type AdminStats,
  type BulkAction,
  type BulkScope,
  type ImportReport,
  type SortValue,
  type StatusValue,
} from "@/lib/admin-filters";
import { SEARCH_HINT } from "@/lib/number-search";
import { NumberConstructor } from "@/components/NumberConstructor";
import { EMPTY_SLOTS, slotsToMask, type SlotValue } from "@/lib/pattern-match";
import {
  ADMIN_CATEGORIES,
  formatNumber,
  formatPrice,
  hasSale,
  statusOf,
  STATUS_LABEL,
  type NumberStatus,
  type PhoneNumber,
} from "@/lib/numbers";

export const Route = createFileRoute("/admin")({
  component: AdminPage,
  head: () => ({
    meta: [
      { title: "Панель управления — TESHAM NUMBER" },
      { name: "description", content: "Служебный раздел управления базой номеров." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Панель управления — TESHAM NUMBER" },
      { property: "og:description", content: "Служебный раздел управления базой номеров." },
    ],
  }),
});

type Draft = {
  id?: string;
  number: string;
  price: string;
  category: string;
  sold: boolean;
  reserved: boolean;
  sale: boolean;
  oldPrice: string;
  pinned: boolean;
};

const emptyDraft: Draft = {
  number: "",
  price: "",
  category: "Премиум",
  sold: false,
  reserved: false,
  sale: false,
  oldPrice: "",
  pinned: false,
};

const ROW_HEIGHT = 78;

function AdminPage() {
  const me = useServerFn(adminMe);
  const login = useServerFn(adminLogin);
  const logout = useServerFn(adminLogout);
  const save = useServerFn(adminSave);
  const remove = useServerFn(adminDelete);
  const setStatus = useServerFn(adminSetStatus);

  const fetchPage = useServerFn(adminPage);
  const fetchStats = useServerFn(adminStats);
  const bulkApply = useServerFn(adminBulkApply);
  const importFile = useServerFn(adminImportFile);
  const exportRows = useServerFn(adminExportRows);
  const findDuplicates = useServerFn(adminDuplicates);

  const qc = useQueryClient();

  const [authed, setAuthed] = useState<boolean | null>(null);
  const [creds, setCreds] = useState({ login: "", password: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState<AdminFilters>(EMPTY_FILTERS);
  const [searchMode, setSearchMode] = useState<"simple" | "constructor">("simple");
  const [slots, setSlots] = useState<SlotValue[]>(EMPTY_SLOTS);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const [sort, setSort] = useState<SortValue>("newest");
  const [pageSize, setPageSize] = useState<number>(50);
  const [page, setPage] = useState(0);

  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [selected, setSelected] = useState<string[]>([]);
  const [scope, setScope] = useState<BulkScope>("ids");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [duplicates, setDuplicates] = useState<
    { last7: string; copies: number; numbers: string[] }[] | null
  >(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    me().then((r) => setAuthed(r.admin));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSlotChange = useCallback((index: number, value: SlotValue) => {
    setSlots((cur) => cur.map((s, i) => (i === index ? value : s)));
  }, []);
  const resetSlots = useCallback(() => setSlots(EMPTY_SLOTS), []);

  // The constructor produces the very same mask language the simple search
  // uses (see pattern-match / number-search), so both modes hit one engine.
  const rawSearch = searchMode === "constructor" ? slotsToMask(slots) : searchInput;

  // Debounced search: the query only leaves the browser once typing settles.
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.search === rawSearch ? f : { ...f, search: rawSearch }));
      setPage(0);
    }, 280);
    return () => clearTimeout(t);
  }, [rawSearch]);


  const pageKey = useMemo(
    () => ["admin-page", filters, sort, pageSize, page] as const,
    [filters, sort, pageSize, page],
  );

  const pageQuery = useQuery({
    queryKey: pageKey,
    enabled: authed === true,
    // Recently opened pages stay cached; navigating back is instant.
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: () =>
      fetchPage({
        data: { filters, sort, limit: pageSize, offset: page * pageSize },
      }) as Promise<PhoneNumber[]>,
  });

  const statsQuery = useQuery({
    queryKey: ["admin-stats"],
    enabled: authed === true,
    staleTime: 60_000,
    queryFn: () => fetchStats() as Promise<unknown> as Promise<AdminStats>,
  });

  const rows = useMemo(() => pageQuery.data ?? [], [pageQuery.data]);
  const stats = statsQuery.data;
  const hasNext = rows.length === pageSize;

  // Prefetch the next page so paging feels instant.
  useEffect(() => {
    if (!authed || !hasNext) return;
    const next = page + 1;
    void qc.prefetchQuery({
      queryKey: ["admin-page", filters, sort, pageSize, next],
      staleTime: 30_000,
      queryFn: () =>
        fetchPage({
          data: { filters, sort, limit: pageSize, offset: next * pageSize },
        }) as Promise<PhoneNumber[]>,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, hasNext, page, pageSize, sort, filters]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  });

  const invalidate = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ["admin-page"] });
    await qc.invalidateQueries({ queryKey: ["admin-stats"] });
  }, [qc]);

  const toggleSelect = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const patchFilters = (patch: Partial<AdminFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(0);
  };

  const resetFilters = () => {
    setSearchInput("");
    setSlots(EMPTY_SLOTS);
    setFilters(EMPTY_FILTERS);
    setSort("newest");
    setPage(0);
  };


  async function onLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await login({ data: creds });
    setBusy(false);
    if (!res.ok) return setError("Неверный логин или пароль");
    setAuthed(true);
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const price = Number(draft.price);
    if (!draft.number.trim() || Number.isNaN(price)) return setError("Заполните номер и цену");
    setBusy(true);
    try {
      const oldPrice = draft.oldPrice.trim() ? Math.round(Number(draft.oldPrice)) : null;
      await save({
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          number: draft.number.trim(),
          price: Math.round(price),
          category: draft.category,
          sold: draft.sold,
          reserved: draft.reserved,
          sale: draft.sale,
          old_price: draft.sale ? oldPrice : null,
          pinned: draft.pinned,
        },
      });
      setDraft(emptyDraft);
      await invalidate();
      setNotice("Сохранено");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения");
    }
    setBusy(false);
  }

  async function runBulk(action: BulkAction, extra: Record<string, unknown> = {}) {
    if (scope === "ids" && selected.length === 0) return setError("Ничего не выбрано");
    if (action === "delete") {
      const what =
        scope === "ids"
          ? `выбранные номера (${selected.length})`
          : scope === "filtered"
            ? "все номера по текущему фильтру"
            : "ВСЮ базу номеров";
      if (!confirm(`Удалить ${what}? Действие необратимо.`)) return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await bulkApply({
        data: { action, scope, ids: scope === "ids" ? selected : [], filters, ...extra },
      });
      setSelected([]);
      setScope("ids");
      await invalidate();
      setNotice(`Обновлено записей: ${res.count}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка массового действия");
    }
    setBusy(false);
  }

  // ------------------------------------------------------------------
  // Import: CSV / Excel / TXT with format auto-detection.
  // Rows are streamed to the server in chunks and merged in SQL.
  // ------------------------------------------------------------------
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    setNotice("");
    setReport(null);
    try {
      const rowsIn = await parseImportFile(file);
      if (!rowsIn.length) throw new Error("В файле не найдено номеров");

      const total: ImportReport = { total: 0, inserted: 0, updated: 0, skipped: 0, errors: 0 };
      const chunk = 5000;
      for (let i = 0; i < rowsIn.length; i += chunk) {
        const part = rowsIn.slice(i, i + chunk);
        const r = (await importFile({ data: { rows: part, mode: "skip" } })) as ImportReport;
        total.total += Number(r.total ?? 0);
        total.inserted += Number(r.inserted ?? 0);
        total.updated += Number(r.updated ?? 0);
        total.skipped += Number(r.skipped ?? 0);
        total.errors += Number(r.errors ?? 0);
      }
      setReport(total);
      await invalidate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка импорта");
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function onExport(kind: "csv" | "xlsx", exportScope: BulkScope, preset?: Partial<AdminFilters>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const useFilters: AdminFilters = preset ? { ...EMPTY_FILTERS, ...preset } : filters;
      const data = (await exportRows({
        data: {
          scope: exportScope,
          ids: exportScope === "ids" ? selected : [],
          filters: useFilters,
          sort,
          max: 50000,
        },
      })) as PhoneNumber[];
      if (!data.length) throw new Error("Нечего экспортировать");
      writeWorkbook(data, kind);
      setNotice(`Экспортировано записей: ${data.length}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка экспорта");
    }
    setBusy(false);
  }

  async function onDuplicates() {
    setBusy(true);
    setError("");
    try {
      const d = (await findDuplicates()) as { last7: string; copies: number; numbers: string[] }[];
      setDuplicates(d);
      if (!d.length) setNotice("Дубликаты не найдены");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка проверки дубликатов");
    }
    setBusy(false);
  }

  if (authed === null) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Загрузка…
      </main>
    );
  }

  if (!authed) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5">
        <form onSubmit={onLogin} className="glass w-full max-w-sm rounded-[28px] p-7">
          <h1 className="font-display gold-text text-xl font-extrabold tracking-tight">
            Панель управления
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">Доступ только для администратора</p>
          <input
            value={creds.login}
            onChange={(e) => setCreds({ ...creds, login: e.target.value })}
            placeholder="Логин"
            autoComplete="username"
            className="mt-6 w-full rounded-[18px] border border-input bg-black/20 px-4 py-3 outline-none focus:border-gold/50"
          />
          <input
            type="password"
            value={creds.password}
            onChange={(e) => setCreds({ ...creds, password: e.target.value })}
            placeholder="Пароль"
            autoComplete="current-password"
            className="mt-3 w-full rounded-[18px] border border-input bg-black/20 px-4 py-3 outline-none focus:border-gold/50"
          />
          {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
          <button
            disabled={busy}
            className="tap mt-5 w-full rounded-[18px] bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            Войти
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-[720px] px-4 pb-24">
      <header className="flex items-center justify-between pt-10">
        <div>
          <h1 className="font-display gold-text text-xl font-extrabold">Админ-панель</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            База работает на стороне сервера — быстро при любом объёме
          </p>
        </div>
        <button
          onClick={async () => {
            await logout();
            qc.clear();
            setAuthed(false);
          }}
          className="tap glass rounded-full px-4 py-2 text-xs"
        >
          Выйти
        </button>
      </header>

      {/* Аналитика */}
      <section className="glass mt-6 rounded-[26px] p-5">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Аналитика</p>
        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          <Stat label="Всего" value={num(stats?.total)} />
          <Stat label="Свободно" value={num(stats?.available)} />
          <Stat label="Бронь" value={num(stats?.reserved)} />
          <Stat label="Продано" value={num(stats?.sold)} />
          <Stat label="Со скидкой" value={num(stats?.discounted)} />
          <Stat label="Закреплено" value={num(stats?.pinned)} />
          <Stat label="Средняя" value={money(stats?.avgPrice)} />
          <Stat label="Максимум" value={money(stats?.maxPrice)} />
          <Stat label="Минимум" value={money(stats?.minPrice)} />
        </div>
        <p className="mt-4 text-[0.7rem] text-muted-foreground">
          Стоимость базы: <span className="text-foreground">{money(stats?.totalValue)}</span>
        </p>
        <p className="mt-1 text-[0.7rem] text-muted-foreground">
          Изменений сегодня: <span className="text-foreground">{num(stats?.todayChanges)}</span> ·
          добавлено: <span className="text-foreground">{num(stats?.todayAdded)}</span>
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(stats?.byCategory ?? {}).map(([c, n]) => (
            <span
              key={c}
              className="rounded-full border border-border px-2.5 py-1 text-[0.65rem] text-muted-foreground"
            >
              {c}: <span className="text-foreground">{n}</span>
            </span>
          ))}
        </div>
      </section>

      {/* Форма номера */}
      <section className="glass mt-6 rounded-[26px] p-5">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
          {draft.id ? "Редактирование" : "Новый номер"}
        </p>
        <form onSubmit={onSave} className="mt-4 grid grid-cols-2 gap-3">
          <input
            value={draft.number}
            onChange={(e) => setDraft({ ...draft, number: e.target.value })}
            placeholder="+79001234567"
            className="col-span-2 rounded-[16px] border border-input bg-black/20 px-4 py-3 tabular-nums outline-none focus:border-gold/50"
          />
          <input
            value={draft.price}
            onChange={(e) => setDraft({ ...draft, price: e.target.value })}
            inputMode="numeric"
            placeholder="Цена"
            className="rounded-[16px] border border-input bg-black/20 px-4 py-3 tabular-nums outline-none focus:border-gold/50"
          />
          <select
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
            className="rounded-[16px] border border-input bg-black/20 px-4 py-3 outline-none focus:border-gold/50"
          >
            {ADMIN_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={draft.sold ? "sold" : draft.reserved ? "reserved" : "available"}
            onChange={(e) => {
              const s = e.target.value as NumberStatus;
              setDraft({ ...draft, sold: s === "sold", reserved: s === "reserved" });
            }}
            className="rounded-[16px] border border-input bg-black/20 px-4 py-3 outline-none focus:border-gold/50"
          >
            <option value="available">Свободен</option>
            <option value="reserved">Забронирован</option>
            <option value="sold">Продан</option>
          </select>
          <input
            value={draft.oldPrice}
            onChange={(e) => setDraft({ ...draft, oldPrice: e.target.value })}
            inputMode="numeric"
            placeholder="Старая цена"
            className="rounded-[16px] border border-input bg-black/20 px-4 py-3 tabular-nums outline-none focus:border-gold/50"
          />
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={draft.sale}
              onChange={(e) => setDraft({ ...draft, sale: e.target.checked })}
            />
            Скидка
          </label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={draft.pinned}
              onChange={(e) => setDraft({ ...draft, pinned: e.target.checked })}
            />
            Закрепить
          </label>
          <button
            disabled={busy}
            className="tap col-span-2 rounded-[16px] bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {draft.id ? "Сохранить" : "Добавить номер"}
          </button>
          {draft.id && (
            <button
              type="button"
              onClick={() => setDraft(emptyDraft)}
              className="tap glass col-span-2 rounded-[16px] py-2.5 text-xs"
            >
              Отменить редактирование
            </button>
          )}
        </form>
      </section>

      {/* Импорт / экспорт */}
      <section className="glass mt-4 rounded-[22px] p-4">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Импорт и экспорт</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <SmallButton busy={busy} label="Импорт CSV / Excel / TXT" onClick={() => fileRef.current?.click()} />
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv,.txt"
            onChange={onFile}
            className="hidden"
          />
          <SmallButton busy={busy} label="Проверка дубликатов" onClick={() => void onDuplicates()} />
          <SmallButton busy={busy} label="Экспорт: выбранные" onClick={() => void onExport("xlsx", "ids")} />
          <SmallButton busy={busy} label="Экспорт: по фильтру" onClick={() => void onExport("xlsx", "filtered")} />
          <SmallButton busy={busy} label="Экспорт: вся база (Excel)" onClick={() => void onExport("xlsx", "all")} />
          <SmallButton busy={busy} label="Экспорт: вся база (CSV)" onClick={() => void onExport("csv", "all")} />
          <SmallButton busy={busy} label="Экспорт VIP" onClick={() => void onExport("xlsx", "filtered", { categories: ["VIP"] })} />
          <SmallButton busy={busy} label="Экспорт Премиум" onClick={() => void onExport("xlsx", "filtered", { categories: ["Премиум"] })} />
          <SmallButton busy={busy} label="Экспорт Бюджет" onClick={() => void onExport("xlsx", "filtered", { categories: ["Бюджет"] })} />
          <SmallButton busy={busy} label="Экспорт: проданные" onClick={() => void onExport("xlsx", "filtered", { statuses: ["sold"] })} />
          <SmallButton busy={busy} label="Экспорт: бронь" onClick={() => void onExport("xlsx", "filtered", { statuses: ["reserved"] })} />
          <SmallButton busy={busy} label="Экспорт: свободные" onClick={() => void onExport("xlsx", "filtered", { statuses: ["available"] })} />
        </div>

        {report && (
          <div className="mt-3 rounded-[16px] border border-border p-3 text-[0.7rem] text-muted-foreground">
            <p className="text-foreground">Отчёт об импорте</p>
            <p className="mt-1">
              Строк в файле: {report.total} · Добавлено: {report.inserted} · Обновлено:{" "}
              {report.updated} · Пропущено (дубликаты): {report.skipped} · Ошибок: {report.errors}
            </p>
          </div>
        )}

        {duplicates && duplicates.length > 0 && (
          <div className="mt-3 max-h-48 overflow-auto rounded-[16px] border border-border p-3 text-[0.7rem] text-muted-foreground">
            <p className="text-foreground">Дубликаты по последним 7 цифрам</p>
            {duplicates.map((d) => (
              <p key={d.last7} className="mt-1 tabular-nums">
                {d.last7} — {d.copies} шт. ({d.numbers.join(", ")})
              </p>
            ))}
          </div>
        )}
      </section>

      {/* Поиск: обычный или конструктор — один и тот же движок */}
      <div className="mt-4">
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
              onClick={() => setSearchMode(value)}
              className={`tap rounded-full px-3 py-2 text-[0.75rem] font-semibold transition-colors duration-200 ${
                searchMode === value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-gold"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {searchMode === "simple" ? (
          <>
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Поиск: 777 · 0000 · ***0000 · AAAA · AABB · ABAB"
              className="mt-3 w-full rounded-[18px] border border-input bg-black/20 px-4 py-3 outline-none focus:border-gold/50"
            />
            <p className="mt-2 text-[0.65rem] text-muted-foreground">{SEARCH_HINT}</p>
          </>
        ) : (
          <div className="glass mt-3 rounded-[22px] p-4">
            <p className="mb-3 text-center text-[0.65rem] uppercase tracking-[0.2em] text-muted-foreground">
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


      {/* Сортировка и фильтры */}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as SortValue);
            setPage(0);
          }}
          className="rounded-[14px] border border-input bg-black/20 px-3 py-2 text-xs outline-none"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          onClick={() => setShowFilters((v) => !v)}
          className={`tap rounded-[14px] border px-3 py-2 text-xs ${
            isFilterActive(filters) ? "border-gold/60 text-gold" : "border-border"
          }`}
        >
          Фильтры{showFilters ? " ▲" : " ▼"}
        </button>
      </div>

      {showFilters && (
        <section className="glass mt-3 rounded-[22px] p-4">
          <p className="text-[0.65rem] uppercase tracking-[0.2em] text-muted-foreground">Категория</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {ADMIN_CATEGORIES.map((c) => (
              <Chip
                key={c}
                label={c}
                active={filters.categories.includes(c)}
                onClick={() =>
                  patchFilters({
                    categories: filters.categories.includes(c)
                      ? filters.categories.filter((x) => x !== c)
                      : [...filters.categories, c],
                  })
                }
              />
            ))}
          </div>

          <p className="mt-4 text-[0.65rem] uppercase tracking-[0.2em] text-muted-foreground">Статус</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {STATUS_OPTIONS.map((s) => (
              <Chip
                key={s.value}
                label={s.label}
                active={filters.statuses.includes(s.value)}
                onClick={() =>
                  patchFilters({
                    statuses: filters.statuses.includes(s.value)
                      ? filters.statuses.filter((x) => x !== s.value)
                      : [...filters.statuses, s.value as StatusValue],
                  })
                }
              />
            ))}
            <Chip
              label="Со скидкой"
              active={filters.sale === true}
              onClick={() => patchFilters({ sale: filters.sale === true ? undefined : true })}
            />
            <Chip
              label="Закреплённые"
              active={filters.pinned === true}
              onClick={() => patchFilters({ pinned: filters.pinned === true ? undefined : true })}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <FilterInput
              placeholder="Цена от"
              value={filters.priceFrom}
              onChange={(v) => patchFilters({ priceFrom: v })}
            />
            <FilterInput
              placeholder="Цена до"
              value={filters.priceTo}
              onChange={(v) => patchFilters({ priceTo: v })}
            />
          </div>

          <p className="mt-4 text-[0.65rem] uppercase tracking-[0.2em] text-muted-foreground">
            Дата создания
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <DateInput value={filters.createdFrom} onChange={(v) => patchFilters({ createdFrom: v })} />
            <DateInput value={filters.createdTo} onChange={(v) => patchFilters({ createdTo: v })} />
          </div>

          <p className="mt-4 text-[0.65rem] uppercase tracking-[0.2em] text-muted-foreground">
            Дата изменения
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <DateInput value={filters.updatedFrom} onChange={(v) => patchFilters({ updatedFrom: v })} />
            <DateInput value={filters.updatedTo} onChange={(v) => patchFilters({ updatedTo: v })} />
          </div>

          <button onClick={resetFilters} className="tap mt-4 text-[0.65rem] text-muted-foreground">
            Сбросить фильтры
          </button>
        </section>
      )}

      {/* Выделение */}
      <div className="mt-4 flex flex-wrap items-center gap-2 text-[0.7rem] text-muted-foreground">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={rows.length > 0 && rows.every((n) => selected.includes(n.id!))}
            onChange={(e) => {
              setScope("ids");
              setSelected(e.target.checked ? rows.map((n) => n.id!).filter(Boolean) : []);
            }}
          />
          Выбрать страницу
        </label>
        <Chip
          label="Выбрать по фильтру"
          active={scope === "filtered"}
          onClick={() => {
            setSelected([]);
            setScope(scope === "filtered" ? "ids" : "filtered");
          }}
        />
        <Chip
          label="Выбрать всё"
          active={scope === "all"}
          onClick={() => {
            setSelected([]);
            setScope(scope === "all" ? "ids" : "all");
          }}
        />
        {scope === "ids" && selected.length > 0 && (
          <span className="text-gold">выбрано {selected.length}</span>
        )}
        {scope === "filtered" && <span className="text-gold">действие применится ко всему фильтру</span>}
        {scope === "all" && <span className="text-gold">действие применится ко всей базе</span>}
      </div>

      {(scope !== "ids" || selected.length > 0) && (
        <section className="glass mt-3 rounded-[22px] p-4">
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Массовые действия</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <select
              defaultValue=""
              disabled={busy}
              onChange={(e) => {
                if (!e.target.value) return;
                const category = e.target.value;
                e.target.value = "";
                void runBulk("category", { category });
              }}
              className="rounded-[14px] border border-input bg-black/20 px-3 py-2 text-xs outline-none"
            >
              <option value="">Сменить категорию…</option>
              {ADMIN_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <SmallButton
              busy={busy}
              label="Задать цену"
              onClick={() => {
                const price = askInt("Новая цена для выбранных номеров");
                if (price === null) return;
                void runBulk("price", { price });
              }}
            />
            <SmallButton busy={busy} label="+100" onClick={() => void runBulk("addAmount", { amount: 100 })} />
            <SmallButton busy={busy} label="+500" onClick={() => void runBulk("addAmount", { amount: 500 })} />
            <SmallButton busy={busy} label="+1000" onClick={() => void runBulk("addAmount", { amount: 1000 })} />
            <SmallButton
              busy={busy}
              label="Прибавить сумму"
              onClick={() => {
                const amount = askInt("На сколько увеличить цену");
                if (amount === null) return;
                void runBulk("addAmount", { amount });
              }}
            />
            <SmallButton
              busy={busy}
              label="Вычесть сумму"
              onClick={() => {
                const amount = askInt("На сколько уменьшить цену");
                if (amount === null) return;
                void runBulk("subAmount", { amount });
              }}
            />
            <SmallButton
              busy={busy}
              label="Поднять на %"
              onClick={() => {
                const percent = askPercent("На сколько процентов поднять цену");
                if (percent === null) return;
                void runBulk("percentUp", { percent });
              }}
            />
            <SmallButton
              busy={busy}
              label="Снизить на %"
              onClick={() => {
                const percent = askPercent("На сколько процентов снизить цену");
                if (percent === null) return;
                void runBulk("percentDown", { percent });
              }}
            />
            <SmallButton
              busy={busy}
              label="Скидка %"
              onClick={() => {
                const percent = askPercent("Размер скидки в процентах");
                if (percent === null) return;
                void runBulk("discount", { percent });
              }}
            />
            <SmallButton busy={busy} label="Убрать скидку" onClick={() => void runBulk("removeDiscount")} />
            <SmallButton busy={busy} label="Забронировать" onClick={() => void runBulk("reserve")} />
            <SmallButton busy={busy} label="Снять бронь" onClick={() => void runBulk("unreserve")} />
            <SmallButton busy={busy} label="Отметить проданными" onClick={() => void runBulk("sold")} />
            <SmallButton busy={busy} label="Сделать свободными" onClick={() => void runBulk("available")} />
            <SmallButton busy={busy} label="Закрепить" onClick={() => void runBulk("pin")} />
            <SmallButton busy={busy} label="Открепить" onClick={() => void runBulk("unpin")} />
            <SmallButton
              busy={busy}
              label="Экспорт выбранных"
              onClick={() => void onExport("xlsx", scope)}
            />
            <SmallButton busy={busy} danger label="Удалить" onClick={() => void runBulk("delete")} />
          </div>
          <button
            type="button"
            onClick={() => {
              setSelected([]);
              setScope("ids");
            }}
            className="tap mt-3 text-[0.65rem] text-muted-foreground"
          >
            Снять выделение
          </button>
        </section>
      )}

      {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
      {notice && <p className="mt-3 text-xs text-gold">{notice}</p>}
      {/* A failed page query used to look like "nothing found" — now it speaks. */}
      {pageQuery.isError && (
        <p className="mt-3 text-xs text-red-400">
          Ошибка запроса: {(pageQuery.error as Error).message}
        </p>
      )}

      {/* Список: виртуализированный, максимум одна страница в памяти */}
      <div
        ref={scrollRef}
        className={`mt-4 max-h-[70vh] overflow-y-auto overscroll-contain transition-opacity duration-300 ${
          selectorOpen ? "opacity-40" : "opacity-100"
        }`}
        style={{ contain: "layout paint", WebkitOverflowScrolling: "touch" }}
      >
        {pageQuery.isPending && (
          <p className="glass rounded-[20px] p-6 text-center text-sm text-muted-foreground">Загрузка…</p>
        )}
        {!pageQuery.isPending && !pageQuery.isError && rows.length === 0 && (
          <p className="glass rounded-[20px] p-6 text-center text-sm text-muted-foreground">
            Ничего не найдено
          </p>

        )}
        {rows.length > 0 && (
          <div style={{ height: virtualizer.getTotalSize(), position: "relative", width: "100%" }}>
            {virtualizer.getVirtualItems().map((v) => {
              const n = rows[v.index]!;
              return (
                <div
                  key={n.id}
                  data-index={v.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${v.start}px)`,
                  }}
                  className="pb-2"
                >
                  <div className="glass flex items-center gap-3 rounded-[20px] px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selected.includes(n.id!)}
                      onChange={() => {
                        setScope("ids");
                        toggleSelect(n.id!);
                      }}
                      aria-label="Выбрать номер"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold tabular-nums">
                        {n.pinned && <span className="mr-1 text-gold">📌</span>}
                        {formatNumber(n.number)}
                      </p>
                      <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                        {formatPrice(n.price)}
                        {hasSale(n) && (
                          <span className="ml-1 line-through opacity-70">
                            {formatPrice(n.old_price!)}
                          </span>
                        )}{" "}
                        · {n.category} · {STATUS_LABEL[statusOf(n)].toLowerCase()}
                      </p>
                    </div>
                    <select
                      value={statusOf(n)}
                      onChange={async (e) => {
                        await setStatus({
                          data: { id: n.id!, status: e.target.value as NumberStatus },
                        });
                        await invalidate();
                      }}
                      className="rounded-full border border-border bg-black/20 px-2 py-1.5 text-[0.65rem] outline-none"
                    >
                      <option value="available">Свободен</option>
                      <option value="reserved">Забронирован</option>
                      <option value="sold">Продан</option>
                    </select>
                    <button
                      onClick={() => {
                        setDraft({
                          ...(n.id ? { id: n.id } : {}),
                          number: n.number,
                          price: String(n.price),
                          category: n.category,
                          sold: !!n.sold,
                          reserved: !!n.reserved,
                          sale: !!n.sale,
                          oldPrice: n.old_price != null ? String(n.old_price) : "",
                          pinned: !!n.pinned,
                        });
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="tap text-[0.65rem] text-gold"
                    >
                      Изм.
                    </button>
                    <button
                      onClick={async () => {
                        if (!confirm("Удалить номер?")) return;
                        await remove({ data: { id: n.id! } });
                        await invalidate();
                      }}
                      className="tap text-[0.65rem] text-red-400"
                    >
                      Удал.
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Постраничная навигация */}
      <div className="mt-4 flex items-center justify-between gap-2">
        <button
          disabled={page === 0 || pageQuery.isFetching}
          onClick={() => {
            setPage((p) => Math.max(0, p - 1));
            scrollRef.current?.scrollTo({ top: 0 });
          }}
          className="tap glass rounded-[14px] px-4 py-2 text-xs disabled:opacity-40"
        >
          Назад
        </button>
        <div className="flex items-center gap-2 text-[0.7rem] text-muted-foreground">
          <span>Стр. {page + 1}</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(0);
            }}
            className="rounded-[12px] border border-input bg-black/20 px-2 py-1 text-[0.7rem] outline-none"
          >
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {s} / стр.
              </option>
            ))}
          </select>
        </div>
        <button
          disabled={!hasNext || pageQuery.isFetching}
          onClick={() => {
            setPage((p) => p + 1);
            scrollRef.current?.scrollTo({ top: 0 });
          }}
          className="tap glass rounded-[14px] px-4 py-2 text-xs disabled:opacity-40"
        >
          Вперёд
        </button>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------
// Presentational helpers (same visual language as before)
// ---------------------------------------------------------------------

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[16px] border border-border px-2 py-3">
      <p className="text-sm font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-[0.6rem] tracking-wide text-muted-foreground uppercase">{label}</p>
    </div>
  );
}

function SmallButton({
  label,
  onClick,
  busy,
  danger,
}: {
  label: string;
  onClick: () => void;
  busy: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={`tap rounded-[14px] border px-3 py-2 text-xs disabled:opacity-50 ${
        danger ? "border-red-500/40 text-red-400" : "border-border"
      }`}
    >
      {label}
    </button>
  );
}

function Chip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`tap rounded-full border px-3 py-1.5 text-[0.65rem] ${
        active ? "border-gold/60 text-gold" : "border-border text-muted-foreground"
      }`}
    >
      {label}
    </button>
  );
}

function FilterInput({
  placeholder,
  value,
  onChange,
}: {
  placeholder: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
}) {
  return (
    <input
      inputMode="numeric"
      placeholder={placeholder}
      value={value ?? ""}
      onChange={(e) => {
        const raw = e.target.value.replace(/\D/g, "");
        onChange(raw ? Number(raw) : undefined);
      }}
      className="rounded-[14px] border border-input bg-black/20 px-3 py-2 text-xs tabular-nums outline-none focus:border-gold/50"
    />
  );
}

function DateInput({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (v: string | undefined) => void;
}) {
  return (
    <input
      type="date"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
      className="rounded-[14px] border border-input bg-black/20 px-3 py-2 text-xs outline-none focus:border-gold/50"
    />
  );
}

// ---------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------

function num(v: number | undefined) {
  return typeof v === "number" ? v.toLocaleString("ru-RU") : "—";
}

function money(v: number | undefined) {
  return typeof v === "number" ? formatPrice(v) : "—";
}

function askInt(message: string): number | null {
  const raw = prompt(message);
  if (!raw) return null;
  const v = Math.round(Number(raw.replace(/[\s₽]/g, "")));
  return Number.isFinite(v) && v >= 0 ? v : null;
}

function askPercent(message: string): number | null {
  const raw = prompt(message);
  if (!raw) return null;
  const v = Number(raw.replace(",", "."));
  return Number.isFinite(v) && v > 0 && v <= 100 ? v : null;
}

type ImportRow = {
  number: string;
  price: number;
  category: string;
  sold: boolean;
  reserved: boolean;
  old_price: number | null;
  sale: boolean;
  pinned: boolean;
};

const YES = ["true", "1", "да", "yes", "y", "+"];

function toRow(raw: Record<string, unknown>): ImportRow | null {
  const get = (...keys: string[]) => {
    for (const k of Object.keys(raw)) {
      if (keys.includes(k.trim().toLowerCase())) return raw[k];
    }
    return undefined;
  };
  const number = String(get("number", "номер", "phone", "телефон") ?? "").trim();
  if (number.replace(/\D/g, "").length < 5) return null;
  const price = Number(String(get("price", "цена", "стоимость") ?? "0").replace(/[\s₽]/g, ""));
  const category = String(get("category", "категория") ?? "Премиум").trim() || "Премиум";
  const soldRaw = String(get("sold", "продан", "статус") ?? "").toLowerCase();
  const reservedRaw = String(get("reserved", "бронь", "забронирован") ?? "").toLowerCase();
  const saleRaw = String(get("sale", "скидка", "акция") ?? "").toLowerCase();
  const pinnedRaw = String(get("pinned", "закреплен", "закреплён") ?? "").toLowerCase();
  const oldPriceRaw = String(get("old_price", "старая цена", "цена до") ?? "").replace(/[\s₽]/g, "");
  const oldPrice = Number(oldPriceRaw);
  return {
    number,
    price: Number.isFinite(price) ? Math.max(0, Math.round(price)) : 0,
    category,
    sold: [...YES, "продан"].includes(soldRaw),
    reserved: [...YES, "бронь", "забронирован"].includes(reservedRaw),
    sale: YES.includes(saleRaw),
    old_price: oldPriceRaw && Number.isFinite(oldPrice) ? Math.round(oldPrice) : null,
    pinned: YES.includes(pinnedRaw),
  };
}

/** CSV / XLSX / TXT with automatic format detection. */
async function parseImportFile(file: File): Promise<ImportRow[]> {
  const name = file.name.toLowerCase();
  const isText = name.endsWith(".txt");

  if (isText) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const looksDelimited = lines.some((l) => /[;,\t]/.test(l));
    if (!looksDelimited) {
      // Plain list of numbers, one per line.
      return lines
        .map((line) => toRow({ number: line }))
        .filter((r): r is ImportRow => r !== null);
    }
    const wb = XLSX.read(text, { type: "string" });
    return sheetRows(wb);
  }

  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return sheetRows(wb);
}

function sheetRows(wb: XLSX.WorkBook): ImportRow[] {
  const sheetName = wb.SheetNames[0];
  const sheet = sheetName ? wb.Sheets[sheetName] : undefined;
  if (!sheet) return [];
  const raw: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet);
  const mapped = raw.map(toRow).filter((r): r is ImportRow => r !== null);
  if (mapped.length) return mapped;
  // Headerless file: treat the first column as the number.
  const matrix: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
  return matrix
    .map((cells) => toRow({ number: String(cells[0] ?? ""), price: cells[1], category: cells[2] }))
    .filter((r): r is ImportRow => r !== null);
}

function writeWorkbook(data: PhoneNumber[], kind: "csv" | "xlsx") {
  const ws = XLSX.utils.json_to_sheet(
    data.map((n) => ({
      number: n.number,
      price: n.price,
      category: n.category,
      sold: n.sold ? "да" : "нет",
      reserved: n.reserved ? "да" : "нет",
      sale: n.sale ? "да" : "нет",
      old_price: n.old_price ?? "",
      pinned: n.pinned ? "да" : "нет",
    })),
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "numbers");
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `tesham-numbers-${stamp}.${kind}`, kind === "csv" ? { bookType: "csv" } : {});
}

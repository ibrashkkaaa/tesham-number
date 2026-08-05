-- =====================================================================
-- Admin panel performance engine  (run ONCE in the Supabase SQL editor)
--
-- ADDITIVE ONLY. This script does not drop, rename or replace any
-- existing table, column, policy, grant, function or row. It only adds:
--   * a generated `last7` search column on public.numbers
--   * indexes for server-side search / filter / sort
--   * SECURITY DEFINER RPCs so search, filtering, sorting, paging,
--     bulk edits, stats, import and duplicate checks run inside
--     Postgres instead of in the browser
--
-- Every RPC is granted to service_role ONLY. The admin panel reaches
-- them through the existing service-role server client, which already
-- sits behind the existing admin session check (requireAdmin).
--
-- Safe to re-run: everything is IF NOT EXISTS / CREATE OR REPLACE.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------------
-- Search column: the last 7 digits of a number, digits only.
-- All searching in the panel targets this column.
-- ---------------------------------------------------------------------
ALTER TABLE public.numbers
  ADD COLUMN IF NOT EXISTS last7 text
  GENERATED ALWAYS AS (right(regexp_replace(number, '[^0-9]', '', 'g'), 7)) STORED;

-- ---------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS numbers_last7_idx        ON public.numbers (last7);
CREATE INDEX IF NOT EXISTS numbers_last7_trgm_idx   ON public.numbers USING gin (last7 gin_trgm_ops);
CREATE INDEX IF NOT EXISTS numbers_number_trgm_idx  ON public.numbers USING gin (number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS numbers_created_at_idx   ON public.numbers (created_at DESC, id);
CREATE INDEX IF NOT EXISTS numbers_updated_at_idx   ON public.numbers (updated_at DESC, id);
CREATE INDEX IF NOT EXISTS numbers_price_idx        ON public.numbers (price, id);
CREATE INDEX IF NOT EXISTS numbers_category_idx     ON public.numbers (category, id);
CREATE INDEX IF NOT EXISTS numbers_pinned_idx       ON public.numbers (pinned, pinned_at DESC);
CREATE INDEX IF NOT EXISTS numbers_sale_idx         ON public.numbers (sale);
CREATE INDEX IF NOT EXISTS numbers_status_idx       ON public.numbers (sold, reserved);

-- ---------------------------------------------------------------------
-- Shared predicate builder.
-- Turns the panel's filter object into a SQL WHERE fragment.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_numbers_where(p_filters jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  f          jsonb := coalesce(p_filters, '{}'::jsonb);
  clauses    text[] := ARRAY['TRUE'];
  statuses   text[];
  categories text[];
  nots       text[];
  v          text;
BEGIN
  -- Regex match (wildcard masks + repeated-digit patterns) on last 7 digits.
  v := nullif(f->>'regex', '');
  IF v IS NOT NULL THEN
    clauses := clauses || format('n.last7 ~ %L', v);
  END IF;

  -- Distinctness exclusions for repeated-digit patterns. Postgres does not
  -- allow back references inside lookahead constraints, so "different
  -- letters mean different digits" is expressed as NOT-match clauses.
  IF jsonb_typeof(f->'notRegex') = 'array' AND jsonb_array_length(f->'notRegex') > 0 THEN
    SELECT array_agg(format('n.last7 !~ %L', x)) INTO nots
    FROM jsonb_array_elements_text(f->'notRegex') AS t(x);
    IF nots IS NOT NULL THEN
      clauses := clauses || array_to_string(nots, ' AND ');
    END IF;
  END IF;

  -- Plain substring match on last 7 digits (trigram accelerated).
  v := nullif(f->>'contains', '');
  IF v IS NOT NULL THEN
    clauses := clauses || format('n.last7 LIKE %L', '%' || v || '%');
  END IF;

  -- Free-text match on the raw number / category.
  v := nullif(f->>'numberLike', '');
  IF v IS NOT NULL THEN
    clauses := clauses || format('n.number ILIKE %L', '%' || v || '%');
  END IF;
  v := nullif(f->>'categoryLike', '');
  IF v IS NOT NULL THEN
    clauses := clauses || format('n.category ILIKE %L', '%' || v || '%');
  END IF;

  -- Categories
  IF jsonb_typeof(f->'categories') = 'array' AND jsonb_array_length(f->'categories') > 0 THEN
    SELECT array_agg(x) INTO categories
    FROM jsonb_array_elements_text(f->'categories') AS t(x);
    clauses := clauses || format('n.category = ANY(%L::text[])', categories);
  END IF;

  -- Statuses: available / reserved / sold
  IF jsonb_typeof(f->'statuses') = 'array' AND jsonb_array_length(f->'statuses') > 0 THEN
    SELECT array_agg(x) INTO statuses
    FROM jsonb_array_elements_text(f->'statuses') AS t(x);
    clauses := clauses || format(
      '( (%L::text[] @> ARRAY[''sold''] AND n.sold = TRUE)'
      ' OR (%L::text[] @> ARRAY[''reserved''] AND n.sold = FALSE AND coalesce(n.reserved,FALSE) = TRUE)'
      ' OR (%L::text[] @> ARRAY[''available''] AND n.sold = FALSE AND coalesce(n.reserved,FALSE) = FALSE) )',
      statuses, statuses, statuses);
  END IF;

  -- Discount
  IF f ? 'sale' AND jsonb_typeof(f->'sale') = 'boolean' THEN
    IF (f->>'sale')::boolean THEN
      clauses := clauses || 'coalesce(n.sale,FALSE) = TRUE';
    ELSE
      clauses := clauses || 'coalesce(n.sale,FALSE) = FALSE';
    END IF;
  END IF;

  -- Pinned
  IF f ? 'pinned' AND jsonb_typeof(f->'pinned') = 'boolean' THEN
    IF (f->>'pinned')::boolean THEN
      clauses := clauses || 'coalesce(n.pinned,FALSE) = TRUE';
    ELSE
      clauses := clauses || 'coalesce(n.pinned,FALSE) = FALSE';
    END IF;
  END IF;

  -- Price range
  IF nullif(f->>'priceFrom','') IS NOT NULL THEN
    clauses := clauses || format('n.price >= %s', (f->>'priceFrom')::bigint);
  END IF;
  IF nullif(f->>'priceTo','') IS NOT NULL THEN
    clauses := clauses || format('n.price <= %s', (f->>'priceTo')::bigint);
  END IF;

  -- Created range
  IF nullif(f->>'createdFrom','') IS NOT NULL THEN
    clauses := clauses || format('n.created_at >= %L::timestamptz', f->>'createdFrom');
  END IF;
  IF nullif(f->>'createdTo','') IS NOT NULL THEN
    clauses := clauses || format('n.created_at < (%L::timestamptz + interval ''1 day'')', f->>'createdTo');
  END IF;

  -- Updated range
  IF nullif(f->>'updatedFrom','') IS NOT NULL THEN
    clauses := clauses || format('n.updated_at >= %L::timestamptz', f->>'updatedFrom');
  END IF;
  IF nullif(f->>'updatedTo','') IS NOT NULL THEN
    clauses := clauses || format('n.updated_at < (%L::timestamptz + interval ''1 day'')', f->>'updatedTo');
  END IF;

  RETURN array_to_string(clauses, ' AND ');
END;
$fn$;

-- ---------------------------------------------------------------------
-- Sort builder
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_numbers_order(p_sort text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $fn$
  SELECT CASE coalesce(p_sort, 'newest')
    WHEN 'newest'    THEN 'n.created_at DESC, n.id DESC'
    WHEN 'oldest'    THEN 'n.created_at ASC, n.id ASC'
    WHEN 'priceDesc' THEN 'n.price DESC, n.id DESC'
    WHEN 'priceAsc'  THEN 'n.price ASC, n.id ASC'
    WHEN 'category'  THEN 'n.category ASC, n.price DESC, n.id ASC'
    WHEN 'pinned'    THEN 'coalesce(n.pinned,FALSE) DESC, n.pinned_at DESC NULLS LAST, n.created_at DESC, n.id DESC'
    WHEN 'discount'  THEN 'coalesce(n.sale,FALSE) DESC, (coalesce(n.old_price,n.price) - n.price) DESC, n.id DESC'
    WHEN 'alpha'     THEN 'n.last7 ASC, n.id ASC'
    WHEN 'updated'   THEN 'n.updated_at DESC, n.id DESC'
    ELSE 'n.created_at DESC, n.id DESC'
  END;
$fn$;

-- ---------------------------------------------------------------------
-- Paged read. Never returns more than 500 rows per call.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_numbers_page(
  p_filters jsonb DEFAULT '{}'::jsonb,
  p_sort    text  DEFAULT 'newest',
  p_limit   int   DEFAULT 50,
  p_offset  int   DEFAULT 0
)
RETURNS TABLE (
  id uuid, number text, price integer, category text,
  sold boolean, reserved boolean, old_price integer, sale boolean,
  pinned boolean, pinned_at timestamptz,
  created_at timestamptz, updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  sql text;
BEGIN
  sql := format(
    'SELECT n.id, n.number, n.price, n.category, n.sold, n.reserved, n.old_price,'
    ' n.sale, n.pinned, n.pinned_at, n.created_at, n.updated_at'
    ' FROM public.numbers n WHERE %s ORDER BY %s LIMIT %s OFFSET %s',
    public.admin_numbers_where(p_filters),
    public.admin_numbers_order(p_sort),
    least(greatest(coalesce(p_limit, 50), 1), 500),
    greatest(coalesce(p_offset, 0), 0)
  );
  RETURN QUERY EXECUTE sql;
END;
$fn$;

-- ---------------------------------------------------------------------
-- Bulk operations, executed entirely in SQL over either an explicit id
-- list or the whole current filter set. No rows travel to the browser.
--
-- Actions: category, price, addAmount, subAmount, percentUp, percentDown,
--          discount, removeDiscount, reserve, unreserve, sold, available,
--          pin, unpin, delete
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_numbers_bulk(
  p_action  text,
  p_filters jsonb  DEFAULT '{}'::jsonb,
  p_ids     uuid[] DEFAULT NULL,
  p_value   jsonb  DEFAULT '{}'::jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  scope   text;
  setexpr text;
  sql     text;
  n_rows  integer := 0;
  amount  bigint;
  percent numeric;
BEGIN
  IF p_ids IS NOT NULL AND array_length(p_ids, 1) > 0 THEN
    scope := format('n.id = ANY(%L::uuid[])', p_ids);
  ELSE
    scope := public.admin_numbers_where(p_filters);
  END IF;

  IF p_action = 'delete' THEN
    EXECUTE format('DELETE FROM public.numbers n WHERE %s', scope);
    GET DIAGNOSTICS n_rows = ROW_COUNT;
    RETURN n_rows;
  END IF;

  CASE p_action
    WHEN 'category' THEN
      IF nullif(p_value->>'category','') IS NULL THEN
        RAISE EXCEPTION 'Не выбрана категория';
      END IF;
      setexpr := format('category = %L', p_value->>'category');

    WHEN 'price' THEN
      IF nullif(p_value->>'price','') IS NULL THEN
        RAISE EXCEPTION 'Не указана цена';
      END IF;
      setexpr := format('price = %s', (p_value->>'price')::bigint);

    WHEN 'addAmount' THEN
      amount := coalesce((p_value->>'amount')::bigint, 0);
      setexpr := format('price = least(100000000, greatest(0, price + %s))', amount);

    WHEN 'subAmount' THEN
      amount := coalesce((p_value->>'amount')::bigint, 0);
      setexpr := format('price = least(100000000, greatest(0, price - %s))', amount);

    WHEN 'percentUp' THEN
      percent := coalesce((p_value->>'percent')::numeric, 0);
      setexpr := format('price = least(100000000, greatest(0, round(price * (100 + %s) / 100.0)))', percent);

    WHEN 'percentDown' THEN
      percent := coalesce((p_value->>'percent')::numeric, 0);
      setexpr := format('price = least(100000000, greatest(0, round(price * (100 - %s) / 100.0)))', percent);

    WHEN 'discount' THEN
      -- Set-based equivalent of the previous row-by-row discount loop.
      percent := coalesce((p_value->>'percent')::numeric, 10);
      setexpr := format(
        'old_price = CASE WHEN coalesce(sale,FALSE) AND old_price IS NOT NULL THEN old_price ELSE price END,'
        ' price = greatest(0, round(('
        '   CASE WHEN coalesce(sale,FALSE) AND old_price IS NOT NULL THEN old_price ELSE price END'
        ' ) * (100 - %s) / 100.0)),'
        ' sale = TRUE', percent);

    WHEN 'removeDiscount' THEN
      setexpr :=
        'price = CASE WHEN coalesce(sale,FALSE) AND old_price IS NOT NULL THEN old_price ELSE price END,'
        ' old_price = NULL, sale = FALSE';

    WHEN 'reserve'   THEN setexpr := 'reserved = TRUE, sold = FALSE';
    WHEN 'unreserve' THEN setexpr := 'reserved = FALSE';
    WHEN 'sold'      THEN setexpr := 'sold = TRUE, reserved = FALSE';
    WHEN 'available' THEN setexpr := 'sold = FALSE, reserved = FALSE';
    WHEN 'pin'       THEN setexpr := 'pinned = TRUE, pinned_at = now()';
    WHEN 'unpin'     THEN setexpr := 'pinned = FALSE, pinned_at = NULL';
    ELSE
      RAISE EXCEPTION 'Неизвестное действие: %', p_action;
  END CASE;

  EXECUTE format('UPDATE public.numbers n SET %s WHERE %s', setexpr, scope);
  GET DIAGNOSTICS n_rows = ROW_COUNT;
  RETURN n_rows;
END;
$fn$;

-- ---------------------------------------------------------------------
-- Dashboard analytics, computed in a single pass in the database.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_numbers_stats()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT jsonb_build_object(
    'total',        count(*),
    'available',    count(*) FILTER (WHERE sold = FALSE AND coalesce(reserved,FALSE) = FALSE),
    'reserved',     count(*) FILTER (WHERE sold = FALSE AND coalesce(reserved,FALSE) = TRUE),
    'sold',         count(*) FILTER (WHERE sold = TRUE),
    'discounted',   count(*) FILTER (WHERE coalesce(sale,FALSE) = TRUE),
    'pinned',       count(*) FILTER (WHERE coalesce(pinned,FALSE) = TRUE),
    'avgPrice',     coalesce(round(avg(price))::bigint, 0),
    'maxPrice',     coalesce(max(price), 0),
    'minPrice',     coalesce(min(price), 0),
    'totalValue',   coalesce(sum(price), 0),
    'todayChanges', count(*) FILTER (WHERE updated_at >= date_trunc('day', now())),
    'todayAdded',   count(*) FILTER (WHERE created_at >= date_trunc('day', now())),
    'byCategory', coalesce((
      SELECT jsonb_object_agg(category, c)
      FROM (SELECT category, count(*) AS c FROM public.numbers GROUP BY category) g
    ), '{}'::jsonb)
  )
  FROM public.numbers;
$fn$;

-- ---------------------------------------------------------------------
-- Import. Duplicate numbers are ignored (or refreshed with p_mode='update').
-- Returns a report: total / inserted / updated / skipped / errors.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_numbers_import(
  p_rows jsonb,
  p_mode text DEFAULT 'skip'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  inserted  int := 0;
  updated   int := 0;
  skipped   int := 0;
  errors    int := 0;
  total     int := 0;
  remaining int := 0;
BEGIN
  CREATE TEMP TABLE _incoming (
    number    text,
    price     integer,
    category  text,
    sold      boolean,
    reserved  boolean,
    old_price integer,
    sale      boolean,
    pinned    boolean
  ) ON COMMIT DROP;

  INSERT INTO _incoming
  SELECT
    btrim(r->>'number'),
    coalesce(nullif(r->>'price','')::integer, 0),
    coalesce(nullif(btrim(r->>'category'),''), 'Премиум'),
    coalesce((r->>'sold')::boolean, FALSE),
    coalesce((r->>'reserved')::boolean, FALSE),
    nullif(r->>'old_price','')::integer,
    coalesce((r->>'sale')::boolean, FALSE),
    coalesce((r->>'pinned')::boolean, FALSE)
  FROM jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) AS t(r);

  SELECT count(*) INTO total FROM _incoming;

  -- Rows without a usable number count as errors.
  DELETE FROM _incoming
  WHERE number IS NULL
     OR length(regexp_replace(number, '[^0-9]', '', 'g')) < 5;
  errors := total - (SELECT count(*) FROM _incoming);

  -- Duplicates inside the file itself: keep the first occurrence only.
  DELETE FROM _incoming a
  USING _incoming b
  WHERE a.number = b.number AND a.ctid > b.ctid;

  SELECT count(*) INTO remaining FROM _incoming;

  IF p_mode = 'update' THEN
    WITH upd AS (
      UPDATE public.numbers n
      SET price = i.price, category = i.category, sold = i.sold,
          reserved = i.reserved, old_price = i.old_price,
          sale = i.sale, pinned = i.pinned
      FROM _incoming i
      WHERE n.number = i.number
      RETURNING n.id
    )
    SELECT count(*) INTO updated FROM upd;
  END IF;

  WITH ins AS (
    INSERT INTO public.numbers (number, price, category, sold, reserved, old_price, sale, pinned)
    SELECT i.number, i.price, i.category, i.sold, i.reserved, i.old_price, i.sale, i.pinned
    FROM _incoming i
    ON CONFLICT (number) DO NOTHING
    RETURNING id
  )
  SELECT count(*) INTO inserted FROM ins;

  skipped := greatest(0, remaining - inserted - updated);

  RETURN jsonb_build_object(
    'total', total,
    'inserted', inserted,
    'updated', updated,
    'skipped', skipped,
    'errors', errors
  );
END;
$fn$;

-- ---------------------------------------------------------------------
-- Duplicate report (same last 7 digits stored more than once).
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_numbers_duplicates(p_limit int DEFAULT 200)
RETURNS TABLE (last7 text, copies bigint, numbers text[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT n.last7, count(*) AS copies, array_agg(n.number ORDER BY n.created_at)
  FROM public.numbers n
  GROUP BY n.last7
  HAVING count(*) > 1
  ORDER BY count(*) DESC, n.last7
  LIMIT least(greatest(coalesce(p_limit, 200), 1), 1000);
$fn$;

-- ---------------------------------------------------------------------
-- Grants: service_role only.
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.admin_numbers_where(jsonb)                     FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_numbers_order(text)                      FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_numbers_page(jsonb, text, int, int)      FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_numbers_bulk(text, jsonb, uuid[], jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_numbers_stats()                          FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_numbers_import(jsonb, text)              FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_numbers_duplicates(int)                  FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.admin_numbers_page(jsonb, text, int, int)      TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_numbers_bulk(text, jsonb, uuid[], jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_numbers_stats()                          TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_numbers_import(jsonb, text)              TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_numbers_duplicates(int)                  TO service_role;

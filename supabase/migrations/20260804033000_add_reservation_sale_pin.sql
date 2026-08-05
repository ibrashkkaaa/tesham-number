-- Additive only: new nullable columns for reservation, sale and pinning.
ALTER TABLE public.numbers ADD COLUMN IF NOT EXISTS reserved boolean DEFAULT false;
ALTER TABLE public.numbers ADD COLUMN IF NOT EXISTS old_price integer;
ALTER TABLE public.numbers ADD COLUMN IF NOT EXISTS sale boolean DEFAULT false;
ALTER TABLE public.numbers ADD COLUMN IF NOT EXISTS pinned boolean DEFAULT false;
ALTER TABLE public.numbers ADD COLUMN IF NOT EXISTS pinned_at timestamptz;

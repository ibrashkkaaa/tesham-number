CREATE TABLE public.numbers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE,
  price integer NOT NULL DEFAULT 0,
  category text NOT NULL DEFAULT 'Премиум',
  sold boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.numbers TO anon;
GRANT SELECT ON public.numbers TO authenticated;
GRANT ALL ON public.numbers TO service_role;

ALTER TABLE public.numbers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can view numbers" ON public.numbers FOR SELECT TO anon, authenticated USING (true);

CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER numbers_updated_at BEFORE UPDATE ON public.numbers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
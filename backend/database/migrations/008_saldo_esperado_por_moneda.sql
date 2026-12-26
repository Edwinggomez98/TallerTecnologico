BEGIN;

ALTER TABLE public.sesiones_caja
  ADD COLUMN IF NOT EXISTS saldo_esperado_por_moneda jsonb;

COMMIT;

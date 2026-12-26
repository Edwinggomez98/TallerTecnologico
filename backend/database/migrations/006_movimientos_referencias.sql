-- =============================================================================
-- Migración 006 — Referencias cruzadas de movimientos de caja
-- Proyecto: Taller Tecnológico
-- Ejecutar en Supabase → SQL Editor (o psql -f 006_movimientos_referencias.sql)
--
-- Contexto: los popups de detalle y los enlaces entre módulos
-- (ventas ↔ caja, servicios ↔ caja, deudas ↔ caja) se apoyan en las columnas
-- `referencia_id` (id de venta / orden de servicio / deuda) y `servicio_id`
-- (id de la orden de servicio) de `movimientos_caja`.
--
-- La entidad TypeORM ya las mapea; esta migración garantiza que existan en la
-- base y añade el índice para las búsquedas "movimientos de una referencia".
--
-- Es 100% idempotente y aditiva: no borra ni modifica datos existentes.
-- =============================================================================

-- 1) Columnas de referencia (uuid, nullable)
ALTER TABLE "public"."movimientos_caja"
  ADD COLUMN IF NOT EXISTS "referencia_id" UUID,
  ADD COLUMN IF NOT EXISTS "servicio_id"   UUID;

-- 2) Índice para listar movimientos por referencia externa
--    (usado por GET /caja/movimientos?referenciaId=...)
CREATE INDEX IF NOT EXISTS "idx_movimientos_caja_referencia"
  ON "public"."movimientos_caja" ("referencia_id", "created_at" DESC);

-- 3) Verificación: debe devolver las dos columnas
-- SELECT column_name, data_type, is_nullable
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND table_name = 'movimientos_caja'
--   AND column_name IN ('referencia_id', 'servicio_id');

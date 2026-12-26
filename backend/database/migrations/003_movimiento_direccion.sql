-- =============================================================================
-- Migración 003 — Dirección explícita en movimientos de caja
-- Proyecto: Taller Tecnológico
-- Ejecutar UNA sola vez contra la base existente
--   (psql -f 003_movimiento_direccion.sql)
--
-- Motivo: la clasificación ingreso/egreso dependía del texto del concepto
-- ("Pago de deuda:", "thony", etc.). Se agrega una columna `direccion`
-- (entrada/salida) como única fuente de verdad, con backfill derivado del
-- `tipo` para las filas históricas.
-- =============================================================================

-- 1) Tipo ENUM aditivo (idempotente)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'direccion_movimiento') THEN
    CREATE TYPE direccion_movimiento AS ENUM ('entrada', 'salida');
  END IF;
END
$$;

-- 2) Columna nullable (compatibilidad con filas históricas)
ALTER TABLE "public"."movimientos_caja"
  ADD COLUMN IF NOT EXISTS "direccion" direccion_movimiento;

-- 3) Backfill: derivar la dirección del tipo de movimiento existente
UPDATE "public"."movimientos_caja"
SET "direccion" = CASE
    WHEN "tipo" IN ('INGRESO_VENTA', 'INGRESO_SERVICIO', 'INGRESO_MANUAL') THEN 'entrada'::direccion_movimiento
    ELSE 'salida'::direccion_movimiento
  END
WHERE "direccion" IS NULL;

-- 4) Índice para reportes que agrupan por dirección
CREATE INDEX IF NOT EXISTS "idx_movimientos_caja_direccion"
  ON "public"."movimientos_caja" ("direccion");

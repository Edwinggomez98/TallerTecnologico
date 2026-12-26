-- =============================================================================
-- Migración 001 — Flujo de caja: conexión de saldos entre sesiones + auditoría
-- Proyecto: Taller Tecnológico
-- Ejecutar UNA sola vez contra la base existente (psql -f 001_caja_saldos_conectados.sql)
-- =============================================================================

-- 1) Nuevas columnas en sesiones_caja (todas aditivas, no destructivas)
ALTER TABLE "public"."sesiones_caja"
  ADD COLUMN IF NOT EXISTS "saldo_declarado"       jsonb,
  ADD COLUMN IF NOT EXISTS "diferencia_apertura"   numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "notas_apertura"        text,
  ADD COLUMN IF NOT EXISTS "diferencia_cierre"     numeric(12,2),
  ADD COLUMN IF NOT EXISTS "notas_cierre"          text;

-- 2) Backfill (opcional): para sesiones ya cerradas sin diferencia registrada,
--    calcular la diferencia de cierre a partir de lo que ya existe
UPDATE "public"."sesiones_caja"
SET "diferencia_cierre" = ROUND(("monto_cierre_real" - "monto_cierre_esperado")::numeric, 2)
WHERE "estado" = 'CERRADA'
  AND "diferencia_cierre" IS NULL
  AND "monto_cierre_real" IS NOT NULL
  AND "monto_cierre_esperado" IS NOT NULL;

-- 3) Backfill: el saldo declarado al abrir por defecto = saldo inicial declarado
--    (para sesiones históricas en las que no se registró el conteo por separado)
UPDATE "public"."sesiones_caja"
SET "saldo_declarado" = "saldo_inicial"
WHERE "saldo_declarado" IS NULL
  AND "saldo_inicial" IS NOT NULL;

-- 4) Índice para consultas por fecha (reportes)
CREATE INDEX IF NOT EXISTS "idx_sesiones_caja_fecha_apertura"
  ON "public"."sesiones_caja" ("fecha_apertura");

CREATE INDEX IF NOT EXISTS "idx_movimientos_caja_created_at"
  ON "public"."movimientos_caja" ("created_at");
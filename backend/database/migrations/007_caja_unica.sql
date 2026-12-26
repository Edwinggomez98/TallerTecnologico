-- =============================================================================
-- Migración 007 — Caja única compartida
-- Proyecto: Taller Tecnológico
--
-- El negocio maneja UNA sola caja física. Antes el sistema permitía una sesión
-- abierta por usuario, lo que dejaba al resto del personal sin acceso a la caja
-- y podía generar saldos descuadrados.
--
-- Esta migración:
--   1) Consolida las sesiones abiertas duplicadas en la más antigua (la que
--      inició la caja actual), moviendo movimientos, ventas e incidencias.
--   2) Cierra las sesiones duplicadas.
--   3) Impone a nivel de BD que solo exista UNA sesión ABIERTA a la vez.
--
-- Ejecutar UNA sola vez: psql -f 007_caja_unica.sql
-- =============================================================================

BEGIN;

-- 1) Mover movimientos de cajas abiertas duplicadas a la sesión canónica
--    (la más antigua, porque es la que inició el turno actual de la caja).
WITH abiertas AS (
  SELECT id,
         ROW_NUMBER() OVER (ORDER BY fecha_apertura ASC, id ASC) AS rn
  FROM public.sesiones_caja
  WHERE estado = 'ABIERTA'
),
canonica AS (
  SELECT id FROM abiertas WHERE rn = 1
),
duplicadas AS (
  SELECT id FROM abiertas WHERE rn > 1
)
UPDATE public.movimientos_caja m
SET sesion_caja_id = (SELECT id FROM canonica)
WHERE m.sesion_caja_id IN (SELECT id FROM duplicadas);

-- 2) Reasignar ventas de cajas duplicadas a la canónica.
WITH abiertas AS (
  SELECT id,
         ROW_NUMBER() OVER (ORDER BY fecha_apertura ASC, id ASC) AS rn
  FROM public.sesiones_caja
  WHERE estado = 'ABIERTA'
),
canonica AS (
  SELECT id FROM abiertas WHERE rn = 1
),
duplicadas AS (
  SELECT id FROM abiertas WHERE rn > 1
)
UPDATE public.ventas v
SET sesion_caja_id = (SELECT id FROM canonica)
WHERE v.sesion_caja_id IN (SELECT id FROM duplicadas);

-- 3) Reasignar incidencias de cajas duplicadas a la canónica.
--    La tabla puede no existir en instalaciones antiguas: se valida antes.
DO $$
BEGIN
  IF to_regclass('public.incidencias_diarias') IS NOT NULL THEN
    WITH abiertas AS (
      SELECT id,
             ROW_NUMBER() OVER (ORDER BY fecha_apertura ASC, id ASC) AS rn
      FROM public.sesiones_caja
      WHERE estado = 'ABIERTA'
    ),
    canonica AS (
      SELECT id FROM abiertas WHERE rn = 1
    ),
    duplicadas AS (
      SELECT id FROM abiertas WHERE rn > 1
    )
    UPDATE public.incidencias_diarias i
    SET sesion_caja_id = (SELECT id FROM canonica)
    WHERE i.sesion_caja_id IN (SELECT id FROM duplicadas);
  END IF;
END $$;

-- 4) Cerrar las sesiones duplicadas dejando una nota de auditoría.
WITH abiertas AS (
  SELECT id,
         ROW_NUMBER() OVER (ORDER BY fecha_apertura ASC, id ASC) AS rn
  FROM public.sesiones_caja
  WHERE estado = 'ABIERTA'
),
duplicadas AS (
  SELECT id FROM abiertas WHERE rn > 1
)
UPDATE public.sesiones_caja s
SET estado = 'CERRADA',
    fecha_cierre = COALESCE(s.fecha_cierre, NOW()),
    notas_cierre = CONCAT_WS(
      ' ',
      NULLIF(s.notas_cierre, ''),
      '[Cierre automático migración 007: sesión duplicada consolidada en la caja única]'
    )
WHERE s.id IN (SELECT id FROM duplicadas);

-- 5) Garantizar una única sesión abierta (invariante de caja única).
--    Si ya existe el índice, no se recrea.
CREATE UNIQUE INDEX IF NOT EXISTS idx_sesiones_caja_una_abierta
  ON public.sesiones_caja ((estado))
  WHERE estado = 'ABIERTA';

COMMIT;

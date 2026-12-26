import { DireccionMovimiento, Moneda } from '../../entities/enums';

/** Fila agregada de movimientos de caja (una por moneda/dirección/clasificación Propietario). */
export interface MovimientoAgregadoRow {
  moneda: Moneda | string | null;
  direccion: DireccionMovimiento | string | null;
  /**
   * true si la fila corresponde a una salida de distribución de utilidad
   * (retiro "Propietario" o aporte al fondo de reserva).
   */
  es_thony: boolean | string | number | null;
  /** true si el concepto corresponde a un movimiento del fondo de reserva. */
  es_fondo_reserva: boolean | string | number | null;
  cantidad: number | string;
  total: number | string | null;
}

export interface FiltroMovimientosAgregados {
  sesionCajaId?: string;
  desde?: Date;
  hasta?: Date;
  usuarioId?: string;
}

/**
 * Expresión SQL que resuelve la dirección de un movimiento.
 * Usa la columna explícita `direccion` y cae al `tipo` para filas históricas.
 */
export const DIRECCION_MOVIMIENTO_SQL =
  "COALESCE(direccion::text, CASE WHEN tipo::text LIKE 'INGRESO%' THEN 'entrada' ELSE 'salida' END)";

/**
 * Conceptos que identifican una salida como distribución de utilidad (no gasto
 * operativo): retiros del propietario ("thony") y aportes al fondo de reserva.
 * Fuente única de la regla: la usan tanto la clasificación en memoria
 * (CajaService) como el SQL de los reportes agregados.
 */
export const CONCEPTO_THONY = 'thony';
export const CONCEPTO_FONDO_RESERVA = 'fondo reserva';
export const CONCEPTOS_DISTRIBUCION_UTILIDAD = [
  CONCEPTO_THONY,
  CONCEPTO_FONDO_RESERVA,
] as const;

/** Condición SQL (sin alias) que matchea cualquiera de los conceptos anteriores. */
function sqlConceptosDistribucion(conceptoCol: string): string {
  return CONCEPTOS_DISTRIBUCION_UTILIDAD
    .map((c) => `${conceptoCol} ILIKE '%${c}%'`)
    .join(' OR ');
}

/** Condición SQL que identifica movimientos del fondo de reserva (aportes y retiros). */
export function sqlConceptoFondoReserva(conceptoCol: string): string {
  return `${conceptoCol} ILIKE '%${CONCEPTO_FONDO_RESERVA}%'`;
}

/**
 * Expresión SQL que identifica salidas de distribución de utilidad
 * (retiro del propietario o aporte al fondo de reserva).
 * Debe coincidir con la regla de negocio de CajaService.
 */
export const ES_SALIDA_THONY_SQL =
  `(${DIRECCION_MOVIMIENTO_SQL} = 'salida' ` +
  "AND tipo::text = 'EGRESO_MANUAL' " +
  `AND (${sqlConceptosDistribucion("COALESCE(concepto, '')")}))`;

/** Expresión SQL de dirección para un alias de QueryBuilder (ej. `m`). */
export function sqlDireccion(alias: string): string {
  return (
    `COALESCE(${alias}.direccion::text, ` +
    `CASE WHEN ${alias}.tipo::text LIKE 'INGRESO%' THEN 'entrada' ELSE 'salida' END)`
  );
}

/** Expresión SQL de salida de distribución de utilidad para un alias (ej. `m`). */
export function sqlEsSalidaPropietario(alias: string): string {
  return (
    `(${sqlDireccion(alias)} = 'salida' ` +
    `AND ${alias}.tipo::text = 'EGRESO_MANUAL' ` +
    `AND (${sqlConceptosDistribucion(`COALESCE(${alias}.concepto, '')`)}))`
  );
}

/**
 * Construye una consulta de agregación (GROUP BY) para movimientos de caja.
 * Devuelve como máximo una fila por moneda/dirección/clasificación Propietario, en
 * lugar de cargar todos los movimientos en memoria.
 */
export function buildMovimientosAgregadosQuery(filtro: FiltroMovimientosAgregados): {
  sql: string;
  params: unknown[];
} {
  const condiciones: string[] = [];
  const params: unknown[] = [];

  if (filtro.sesionCajaId) {
    params.push(filtro.sesionCajaId);
    condiciones.push(`sesion_caja_id = $${params.length}`);
  }
  if (filtro.desde) {
    params.push(filtro.desde);
    condiciones.push(`created_at >= $${params.length}`);
  }
  if (filtro.hasta) {
    params.push(filtro.hasta);
    condiciones.push(`created_at <= $${params.length}`);
  }
  if (filtro.usuarioId) {
    params.push(filtro.usuarioId);
    condiciones.push(`usuario_id = $${params.length}`);
  }

  return {
    sql: `
      SELECT
        moneda,
        ${DIRECCION_MOVIMIENTO_SQL} AS direccion,
        ${ES_SALIDA_THONY_SQL} AS es_thony,
        (${sqlConceptoFondoReserva("COALESCE(concepto, '')")}) AS es_fondo_reserva,
        COUNT(*)::int AS cantidad,
        COALESCE(SUM(monto), 0) AS total
      FROM movimientos_caja
      WHERE ${condiciones.length > 0 ? condiciones.join(' AND ') : 'TRUE'}
      GROUP BY 1, 2, 3, 4
    `,
    params,
  };
}

/** Normaliza booleanos que el driver puede devolver como boolean, 't'/'true' o 1. */
export function esVerdadero(valor: unknown): boolean {
  return (
    valor === true ||
    valor === 'true' ||
    valor === 't' ||
    valor === 1 ||
    valor === '1'
  );
}

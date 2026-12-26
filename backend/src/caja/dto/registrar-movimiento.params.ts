import { Moneda, MetodoPago, TipoMovimiento } from '../../entities/enums';

/**
 * Parámetros de entrada para registrar un movimiento de caja.
 *
 * Este es el ÚNICO contrato de entrada permitido para crear movimientos de caja
 * desde cualquier módulo del backend (ventas, servicios, deudas, etc.).
 *
 * - `tipo`: 'INGRESO' | 'EGRESO' — dirección del dinero respecto a la caja.
 * - `tipoMovimiento` (opcional): valor específico de TipoMovimiento para
 *   casos de negocio con semántica propia (INGRESO_VENTA, INGRESO_SERVICIO,
 *   EGRESO_VENTA, etc.). Si se omite, se infiere de `tipo` como INGRESO_MANUAL
 *   o EGRESO_MANUAL.
 */
export interface RegistrarMovimientoParams {
  /** Id de la sesión de caja abierta donde se registra el movimiento. */
  sesionCajaId: string;
  /** Usuario que registra el movimiento. */
  usuarioId: string;
  /** Dirección del flujo: INGRESO (entrada a caja) | EGRESO (salida de caja). */
  tipo: 'INGRESO' | 'EGRESO';
  /** Monto en la moneda indicada. */
  monto: number;
  /** Moneda del monto. */
  moneda: Moneda;
  /** Concepto descriptivo del movimiento. */
  concepto: string;
  /** Id de referencia opcional (venta, orden de servicio, deuda, etc.). */
  referenciaId?: string;
  /** Id de la orden de servicio cuando el movimiento proviene de servicios. */
  servicioId?: string;
  /** Método de pago. Default: EFECTIVO. */
  metodoPago?: MetodoPago;
  /** Tipo de movimiento específico de TypeORM. Override del mapeo por defecto. */
  tipoMovimiento?: TipoMovimiento;
}

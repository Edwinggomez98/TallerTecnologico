export enum RolUsuario {
  CAJERO = 1,
  TECNICO = 2,
  ADMIN_ALT = 3,
  ADMIN = 5,
}

/**
 * Helper function to check if a role is an admin role.
 * H-6: ADMIN_ALT (3) ES administrador — el gap anterior (rol >= 4) dejaba
 * fuera a los admin alternativos. Cualquier rol igual o superior a ADMIN_ALT
 * tiene privilegios de admin.
 */
export function isAdminRole(rol: number): boolean {
  return typeof rol === 'number' && rol >= RolUsuario.ADMIN_ALT;
}

/**
 * True if the user has a staff-level role (Cajero/Técnico).
 */
export function isStaffRole(rol: number): boolean {
  return rol === RolUsuario.CAJERO || rol === RolUsuario.TECNICO;
}

export enum EstadoCaja {
  ABIERTA = 'ABIERTA',
  CERRADA = 'CERRADA',
}

/** Estado de una venta. Una venta anulada revierte stock y genera un egreso de caja. */
export enum EstadoVenta {
  ACTIVA = 'ACTIVA',
  ANULADA = 'ANULADA',
}

export enum TipoMovimiento {
  INGRESO_VENTA = 'INGRESO_VENTA',
  INGRESO_SERVICIO = 'INGRESO_SERVICIO',
  EGRESO_MANUAL = 'EGRESO_MANUAL',
  INGRESO_MANUAL = 'INGRESO_MANUAL',
  /** Egreso generado al anular una venta (revierte el ingreso original). */
  EGRESO_VENTA = 'EGRESO_VENTA',
}

/**
 * Dirección explícita de un movimiento de caja, independiente del texto del
 * concepto. Sustituye la heurística `tipo.startsWith('INGRESO')` y la
 * detección por concepto ("Pago de deuda:" / "Cobro de deuda:").
 * - ENTRADA: el dinero entra a la caja (ingresos, cobros de deuda de clientes).
 * - SALIDA: el dinero sale de la caja (egresos, pagos a proveedores, Propietario).
 */
export enum DireccionMovimiento {
  ENTRADA = 'entrada',
  SALIDA = 'salida',
}

/** Deriva la dirección por defecto a partir del tipo (solo como fallback de datos históricos). */
export function direccionDesdeTipo(tipo: TipoMovimiento): DireccionMovimiento {
  return String(tipo).startsWith('INGRESO')
    ? DireccionMovimiento.ENTRADA
    : DireccionMovimiento.SALIDA;
}

export enum EstadoServicio {
  RECIBIDO = 'RECIBIDO',
  EN_REVISION = 'EN_REVISION',
  ESPERANDO_REPUESTO = 'ESPERANDO_REPUESTO',
  REPARADO = 'REPARADO',
  ENTREGADO = 'ENTREGADO',
  CANCELADO = 'CANCELADO',
}

export enum PrioridadIncidencia {
  BAJA = 'BAJA',
  NORMAL = 'NORMAL',
  ALTA = 'ALTA',
  CRITICA = 'CRITICA',
}

export enum Moneda {
  USD = 'USD',
  COP = 'COP',
  BS = 'Bs',
  USDT = 'USDT',
}

export enum MetodoPago {
  EFECTIVO = 'EFECTIVO',
  TRANSFERENCIA = 'TRANSFERENCIA',
  PAGO_MOVIL = 'PAGO_MOVIL',
  ZELLE = 'ZELLE',
  PUNTO = 'PUNTO',
  USDT = 'USDT',
}

/**
 * Dirección de una deuda registrada en el vlog de deudas.
 * - ENTRANTE: le deben a la tienda (la tienda pronto recibe).
 * - SALIENTE: la tienda debe (la tienda pronto paga).
 */
export enum TipoDeuda {
  ENTRANTE = 'ENTRANTE',
  SALIENTE = 'SALIENTE',
}

import { MovimientoCaja } from '../../shared';

/** Módulo al que apunta una referencia de movimiento. */
export type ModuloReferencia = 'ventas' | 'servicios' | 'deudas';

export interface DestinoReferencia {
  modulo: ModuloReferencia;
  label: string;
  routerLink: string;
  queryParams: Record<string, string>;
}

type MovimientoReferencia = Pick<MovimientoCaja, 'tipo' | 'referenciaId'>;

/**
 * Resuelve a dónde debe navegar un movimiento de caja a partir de su tipo y
 * del ID de referencia guardado por el backend.
 */
export function resolverDestinoMovimiento(
  mov: MovimientoReferencia,
): DestinoReferencia | null {
  const referenciaId = mov?.referenciaId;
  if (!referenciaId) return null;

  switch (mov.tipo) {
    case 'INGRESO_VENTA':
      return {
        modulo: 'ventas',
        label: 'Venta',
        routerLink: '/ventas',
        queryParams: { venta: referenciaId },
      };
    case 'INGRESO_SERVICIO':
      return {
        modulo: 'servicios',
        label: 'Orden de servicio',
        routerLink: '/servicios',
        queryParams: { orden: referenciaId },
      };
    case 'INGRESO_MANUAL':
    case 'EGRESO_MANUAL':
      return {
        modulo: 'deudas',
        label: 'Deuda',
        routerLink: '/caja',
        queryParams: { tab: 'deudas', deuda: referenciaId },
      };
    default:
      return null;
  }
}

/** Enlace al detalle de una sesión de caja. */
export function enlaceSesionCaja(id: string): DestinoReferencia {
  return {
    modulo: 'deudas',
    label: 'Sesión de caja',
    routerLink: '/caja',
    queryParams: { tab: 'consulta', sesion: id },
  };
}

/** Enlace al detalle de un movimiento de caja. */
export function enlaceMovimientoCaja(id: string, tab = 'caja'): DestinoReferencia {
  return {
    modulo: 'deudas',
    label: 'Movimiento de caja',
    routerLink: '/caja',
    queryParams: { tab, movimiento: id },
  };
}

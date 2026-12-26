import { Moneda, MetodoPago } from './caja.interface';

export type EstadoServicio =
  | 'RECIBIDO'
  | 'EN_REVISION'
  | 'ESPERANDO_REPUESTO'
  | 'REPARADO'
  | 'ENTREGADO'
  | 'CANCELADO';

/** Lista de estados válidos (para iterar en la UI). */
export const ESTADOS_SERVICIO: EstadoServicio[] = [
  'RECIBIDO',
  'EN_REVISION',
  'ESPERANDO_REPUESTO',
  'REPARADO',
  'ENTREGADO',
  'CANCELADO',
];

/** Tipos de equipo admitidos para la recepción en el mostrador. */
export const TIPOS_EQUIPO: string[] = [
  'Celular',
  'Laptop',
  'PC',
  'Tablet',
  'Audífonos',
  'Consola',
  'Otro',
];

/** Cuerpo para crear una orden de servicio. */
export interface CreateOrdenPayload {
  clienteNombre: string;
  clienteCedula?: string;
  clienteTelefono: string;
  tipoEquipo: string;
  marcaModelo?: string;
  numeroSerie?: string;
  clavePatron?: string;
  accesorios?: string;
  fallaReportada: string;
  montoEstimado?: number;
  /** Moneda en la que se cotizó el presupuesto (USD, COP, Bs, USDT). */
  montoEstimadoMoneda?: Moneda;
  abonoInicial?: number;
  tecnicoId?: string;
  notaInterna?: string;
}

/** Datos de un usuario técnico que registró/atiende la orden. */
export interface TecnicoResumen {
  id: string;
  nombreCompleto?: string;
  username?: string;
}

/** Orden de servicio completa devuelta por el backend. */
export interface OrdenServicio {
  id: string;
  numeroOrden: string;
  clienteNombre: string;
  clienteCedula: string | null;
  clienteTelefono: string;
  tipoEquipo: string;
  marcaModelo: string | null;
  numeroSerie: string | null;
  clavePatron: string | null;
  accesorios: string | null;
  fallaReportada: string;
  diagnosticoTecnico: string | null;
  estado: EstadoServicio;
  montoEstimado: number;
  /** Moneda del monto estimado (presupuesto). */
  montoEstimadoMoneda: Moneda;
  tecnicoId: string | null;
  tecnico?: TecnicoResumen | null;
  costoManoObra: number;
  costoRepuestos: number;
  total: number;
  abonoInicial: number;
  montoPagado: number;
  /** Nota interna / comentarios del técnico (solo visible para el staff). */
  notaInterna: string | null;
  monedaCobro?: Moneda | null;
  metodoPagoCobro?: MetodoPago | null;
  createdAt: string;
  updatedAt: string;
  /** Identificador del técnico (para auditoría simple). */
  creadoPorId?: string;
}

/** Filtros soportados por GET /servicios. */
export interface ServiciosQuery {
  estado?: EstadoServicio | '';
  search?: string;
  limit?: number;
}

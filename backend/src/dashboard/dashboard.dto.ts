import { EstadoServicio, Moneda } from "../entities/enums";

/** Equipo pendiente de servicio para el dashboard */
export interface EquipoPendienteDto {
  id: string;
  numeroOrden: string;
  clienteNombre: string;
  clienteTelefono: string;
  tipoEquipo: string;
  marcaModelo: string | null;
  /** Nombre combinado del equipo: "tipoEquipo marcaModelo" (ej: "Laptop HP Pavilion 15") */
  equipo: string;
  estado: EstadoServicio;
  montoEstimado: number;
  montoEstimadoMoneda: string;
  abonoInicial: number;
  saldoPendiente: number;
  createdAt: Date;
}

/** Resumen de caja para el dashboard */
export interface ResumenCajaDto {
  sesionActiva: boolean;
  tasasPorUSD: Record<Moneda, number>;
  montoApertura: number;
  ingresosHoy: number;
  egresosHoy: number;
  egresosOperativosHoy: number;
  salidasPropietarioUSD: number;
  gananciaNetaNegocioUSD: number;
  avisoSalidasPropietario: string;
  salidasPropietarioPorMoneda: Record<Moneda, number>;
  saldoEsperado: number;
  /** Saldo esperado acumulado por moneda (de la sesión vigente). */
  saldoEsperadoPorMoneda: Record<string, number>;
  /** Saldo por moneda de la última sesión (activa o la última cerrada). */
  saldoFinalPorMoneda: Record<string, number> | null;
  /** Saldo inicial (por moneda) de la última sesión. */
  saldoInicialPorMoneda: Record<string, number>;
  montoCierreReal: number | null;
  diferencia: number | null;
  numeroTransacciones: number;
  ultimaTransaccion?: {
    id: string;
    sesionCajaId: string;
    /** Venta, orden de servicio o deuda que originó el movimiento (si aplica). */
    referenciaId: string | null;
    concepto: string;
    monto: number;
    moneda: string;
    tipo: string;
    createdAt: Date;
  };
}

/** Response completo del dashboard */
export interface DashboardSummaryDto {
  equiposPendientes: EquipoPendienteDto[];
  resumenCaja: ResumenCajaDto;
  totalEquiposPendientes: number;
  totalEnReparacion: number;
  totalListosEntrega: number;
}

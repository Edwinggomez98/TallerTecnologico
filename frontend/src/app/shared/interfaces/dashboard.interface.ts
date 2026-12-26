import { EstadoServicio } from "./orden-servicio.interface";
import { Moneda } from "./caja.interface";

export interface EquipoPendienteDto {
  id: string;
  numeroOrden: string;
  clienteNombre: string;
  clienteTelefono: string;
  tipoEquipo: string;
  marcaModelo: string | null;
  estado: EstadoServicio;
  montoEstimado: number;
  /** Moneda del monto estimado (presupuesto). */
  montoEstimadoMoneda: string;
  abonoInicial: number;
  saldoPendiente: number;
  createdAt: string;
}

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
    referenciaId: string | null;
    concepto: string;
    monto: number;
    moneda: string;
    tipo: string;
    createdAt: string;
  };
}

export interface DashboardSummaryDto {
  equiposPendientes: EquipoPendienteDto[];
  resumenCaja: ResumenCajaDto;
  totalEquiposPendientes: number;
  totalEnReparacion: number;
  totalListosEntrega: number;
}

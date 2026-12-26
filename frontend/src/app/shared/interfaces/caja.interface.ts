/** Monedas soportadas en el módulo de caja. */
export type Moneda = "USD" | "COP" | "Bs" | "USDT";

/** Métodos de pago admitidos. */
export type MetodoPago =
  | "EFECTIVO"
  | "PAGO_MOVIL"
  | "ZELLE"
  | "PUNTO"
  | "TRANSFERENCIA"
  | "USDT";

export const MONEDAS: Moneda[] = ["USD", "COP", "Bs", "USDT"];

export const METODOS_PAGO: MetodoPago[] = [
  "EFECTIVO",
  "PAGO_MOVIL",
  "ZELLE",
  "PUNTO",
  "TRANSFERENCIA",
  "USDT",
];

/** Mapa legible de métodos de pago. */
export const METODO_PAGO_LABEL: Record<MetodoPago, string> = {
  EFECTIVO: "Efectivo",
  PAGO_MOVIL: "Pago Móvil",
  ZELLE: "Zelle",
  PUNTO: "Punto",
  TRANSFERENCIA: "Transferencia",
  USDT: "USDT",
};

/** Saldo por moneda. */
export interface SaldoMoneda {
  moneda: Moneda;
  saldo: number;
}

/** Caja (sesión de apertura). */
export interface Caja {
  id: string;
  estado: 'ABIERTA' | 'CERRADA';
  saldoInicial: SaldoMoneda[];
  saldoFinal: SaldoMoneda[] | null;
  /** Saldo esperado al cierre por moneda, sin compensar diferencias entre monedas. */
  saldoEsperadoPorMoneda?: SaldoMoneda[] | null;
  /** Saldo efectivamente contado por el cajero al abrir (por moneda). */
  saldoDeclarado?: SaldoMoneda[] | null;
  /** (saldoDeclarado - saldoFinal sesión anterior) normalizado a USD. */
  diferenciaApertura?: number | null;
  notasApertura?: string | null;
  /** (saldoFinal - saldoEsperado) normalizado a USD. */
  diferenciaCierre?: number | null;
  notasCierre?: string | null;
  /** ID del usuario que abrió la sesión (la caja es compartida). */
  usuarioId: string;
  /** Usuario que abrió la sesión (para mostrar el operador responsable). */
  usuario?: {
    id: string;
    username?: string;
    nombreCompleto?: string;
  };
  /** Monto total declarado al abrir (suma de saldos iniciales). */
  montoApertura: number;
  /** Monto esperado al cierre (apertura + ingresos - egresos). */
  montoCierreEsperado: number | null;
  /** Monto real declarado al cierre. */
  montoCierreReal: number | null;
  fechaApertura: string;
  fechaCierre: string | null;
}

/** DTO para abrir una caja. */
export interface AbrirCajaDto {
  saldoInicial: SaldoMoneda[];
  /** Saldo efectivamente contado por el cajero al abrir (por moneda). */
  saldoDeclarado?: SaldoMoneda[];
  notasApertura?: string;
}

/** DTO para cerrar una caja. */
export interface CerrarCajaDto {
  saldoFinal: SaldoMoneda[];
  notasCierre?: string;
}

/** Totales de un reporte por moneda. */
export interface ReportePorMoneda {
  ingresos: number;
  egresos: number;
  neto: number;
}

/** Balance y totales de un día del reporte, por moneda. */
export interface DiaReporteCaja {
  /** Fecha del día en formato YYYY-MM-DD. */
  fecha: string;
  totalMovimientos: number;
  /** Saldo con el que inicia el día (= cierre del día anterior). */
  saldoInicio: Record<Moneda, number>;
  ingresos: Record<Moneda, number>;
  egresos: Record<Moneda, number>;
  /** saldoInicio + ingresos - egresos. */
  saldoCierre: Record<Moneda, number>;
}

/** Respuesta de GET /caja/reportes/por-fecha. */
export interface ReportePorFecha {
  desde: string;
  hasta: string;
  totalMovimientos: number;
  totalIngresos: number;
  totalEgresos: number;
  saldoNeto: number;
  /** Totales convertidos a USD (moneda base) */
  totalIngresosUSD: number;
  totalEgresosUSD: number;
  saldoNetoUSD: number;
  /** Ingresos operativos (excluye retiros del fondo de reserva). */
  totalIngresosOperativosUSD: number;
  /** Ingresos de caja (incluye retiros del fondo de reserva). */
  totalIngresosCajaUSD: number;
  totalEgresosOperativosUSD: number;
  /** Distribución total (Propietario + aportes al fondo de reserva). */
  totalSalidasPropietarioUSD: number;
  /** Solo retiros del propietario. */
  totalPropietarioUSD: number;
  totalFondoReservaAportesUSD: number;
  totalFondoReservaRetirosUSD: number;
  gananciaNetaNegocioUSD: number;
  salidasPropietario: SalidasPropietarioResumen;
  tasasPorUSD: Record<Moneda, number>;
  porMoneda: Record<string, ReportePorMoneda>;
  /** Totales por moneda convertidos a USD */
  porMonedaUSD: Record<string, ReportePorMoneda | undefined>;
  porTipo: Record<string, number>;
  /** Detalle por día con saldo inicial, ingresos, egresos y total del día. */
  porDia: DiaReporteCaja[];
  movimientos: MovimientoCaja[];
}

/** Respuesta de GET /caja/sesiones/:id/detalles-completo. */
export interface DetallesCompleto {
  sesion: Caja;
  movimientos: MovimientoCaja[];
  totalIngresos: number;
  totalEgresos: number;
  saldoEsperado: number;
  diferencia: number | null;
  totalIngresosOperativosUSD: number;
  totalIngresosCajaUSD: number;
  totalEgresosOperativosUSD: number;
  totalSalidasPropietarioUSD: number;
  totalPropietarioUSD: number;
  totalFondoReservaAportesUSD: number;
  totalFondoReservaRetirosUSD: number;
  gananciaNetaNegocioUSD: number;
  salidasPropietario: SalidasPropietarioResumen;
  porMoneda: Record<string, ReportePorMoneda>;
  /** Totales por moneda convertidos a USD */
  porMonedaUSD: Record<string, ReportePorMoneda | undefined>;
}

/** Dirección explícita de un movimiento (no depende del texto del concepto). */
export type DireccionMovimiento = 'entrada' | 'salida';

/** Movimiento de caja (ingreso / egreso). */
export interface MovimientoCaja {
  id: string;
  sesionCajaId: string;
  tipo:
    | 'INGRESO_VENTA'
    | 'INGRESO_SERVICIO'
    | 'INGRESO_MANUAL'
    | 'EGRESO_MANUAL'
    | 'EGRESO_VENTA';
  /** Dirección explícita; puede faltar en filas históricas. */
  direccion?: DireccionMovimiento | null;
  concepto: string;
  monto: number | string;
  moneda: Moneda;
  metodoPago: MetodoPago;
  usuarioId: string;
  /** Objeto usuario anidado (viene de la relación en Backend). */
  usuario?: { id: string; nombreCompleto?: string; username?: string };
  /** ID del registro que originó el movimiento (venta, orden o deuda). */
  referenciaId?: string | null;
  servicioId?: string | null;
  createdAt: string;
}

/** DTO para crear un movimiento manual. */
export interface CrearMovimientoDto {
  tipo: "INGRESO" | "EGRESO";
  concepto: string;
  monto: number;
  moneda: Moneda;
  metodoPago: MetodoPago;
  /**
   * Solo aplica a ingresos manuales.
   * Si es `false`, el ingreso no aporta al fondo de reserva.
   * Por defecto (undefined/true) se aplica el porcentaje configurado.
   */
  aplicarFondoReserva?: boolean;
  deuda?: {
    acreedor: "cliente a" | "Propietario";
    porcentaje: number;
  };
}

/** DTO para registrar abono a un servicio. */
export interface RegistrarAbonoDto {
  monto: number;
  moneda: Moneda;
  metodoPago: MetodoPago;
}

/** Movimiento de caja con su conversión exacta a USD y clasificación de distribución. */
export interface MovimientoConUSD extends MovimientoCaja {
  montoUSD: number;
  esSalidaPropietario: boolean;
  categoriaDistribucion?: "thony" | "fondoReserva";
}

/** Totales de una categoría de distribución (Propietario o Fondo de Reserva). */
export interface DistribucionUtilidadDetalle {
  totalUSD: number;
  totalPorMonedaOriginal: Record<Moneda, number>;
}

/** Retiros del fondo de reserva (dinero que vuelve a la caja, no es ingreso). */
export interface RetiroFondoReservaDetalle extends DistribucionUtilidadDetalle {
  movimientos: MovimientoConUSD[];
}

/** Tasa de cambio usada en el reporte (valor fijo desde env). */
export interface TasaCambioUsada {
  moneda: Moneda;
  /** Unidades de la moneda por 1 USD. */
  tasaPorUSD: number;
}

/** Detalle de salidas Propietario en el reporte consolidado. */
export interface SalidasPropietarioDetalle {
  movimientos: MovimientoConUSD[];
  /** Distribución total (Propietario + aportes al fondo de reserva). */
  totalUSD: number;
  totalPorMonedaOriginal: Record<Moneda, number>;
  equivalentes: Record<Moneda, number>;
  aviso: string;
  /** Porcentaje de la distribución total sobre los ingresos operativos (0-100). */
  porcentajeSobreIngresos: number;
  /** Solo retiros del propietario. */
  thony: DistribucionUtilidadDetalle;
  /** Solo aportes al fondo de reserva. */
  fondoReserva: DistribucionUtilidadDetalle;
  /** Retiros del fondo de reserva (vuelven a la caja). */
  fondoReservaRetiros: RetiroFondoReservaDetalle;
}

export interface SalidasPropietarioResumen {
  /** Distribución total (Propietario + aportes al fondo de reserva). */
  totalUSD: number;
  totalPorMonedaOriginal: Record<Moneda, number>;
  equivalentes: Record<Moneda, number>;
  aviso: string;
  /** Desglose opcional (lo devuelven los reportes de caja). */
  thony?: DistribucionUtilidadDetalle;
  fondoReserva?: DistribucionUtilidadDetalle;
  fondoReservaRetiros?: RetiroFondoReservaDetalle;
}

export interface TasasCambioResponse {
  tasasPorUSD: Record<Moneda, number>;
}

/** Respuesta de GET /caja/reportes/consolidado. */
export interface ReporteConsolidado {
  // Totales globales en USD
  /** Ingresos operativos (excluye retiros del fondo de reserva). */
  totalIngresosUSD: number;
  /** Alias explícito de totalIngresosUSD (ingresos operativos). */
  totalIngresosOperativosUSD: number;
  /** Ingresos de caja (incluye retiros del fondo de reserva). */
  totalIngresosCajaUSD: number;
  totalEgresosOperativosUSD: number;
  /** Distribución total (Propietario + aportes al fondo de reserva). */
  totalSalidasPropietarioUSD: number;
  /** Solo retiros del propietario. */
  totalPropietarioUSD: number;
  totalFondoReservaAportesUSD: number;
  totalFondoReservaRetirosUSD: number;
  saldoNetoUSD: number;
  gananciaNetaNegocioUSD: number;

  // Desglose de ingresos por moneda original
  ingresosPorMonedaOriginal: Record<Moneda, number>;
  // Desglose de ingresos por moneda en USD
  ingresosPorMonedaUSD: Record<Moneda, number>;

  // Desglose de egresos operativos (sin Propietario) por moneda
  egresosOperativosPorMonedaOriginal: Record<Moneda, number>;
  egresosOperativosPorMonedaUSD: Record<Moneda, number>;

  // Neto por moneda = ingresos - egresos operativos (en moneda original)
  netoPorMonedaOriginal: Record<Moneda, number>;
  netoPorMonedaUSD: Record<Moneda, number>;

  // Detalle de salidas Propietario
  salidasPropietario: SalidasPropietarioDetalle;

  // Tasas de cambio usadas
  tasasUsadas: TasaCambioUsada[];

  // Metadatos del período
  desde: string;
  hasta: string;
  diffDays: number;
  totalMovimientos: number;
}

// ==================== FONDO DE RESERVA ====================

/** Configuración del fondo de reserva. */
export interface ConfigFondoReserva {
  id: string;
  porcentajeAutomatico: number;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
}

/** DTO para actualizar la configuración del fondo de reserva. */
export interface ActualizarConfigFondoReservaDto {
  porcentajeAutomatico?: number;
  activo?: boolean;
}

/** Sentido de un ajuste manual del fondo de reserva. */
export type TipoAjusteFondo = "APORTE" | "RETIRO";

/**
 * DTO para ajustar manualmente el fondo de reserva.
 * - APORTE: saca efectivo de la caja y lo acumula en el fondo.
 * - RETIRO: devuelve efectivo del fondo a la caja.
 */
export interface AjusteFondoReservaDto {
  tipo: TipoAjusteFondo;
  monto: number;
  moneda: Moneda;
  concepto?: string;
  sesionCajaId?: string;
}

/** Estado actual del fondo de reserva (mes en curso). */
export interface FondoReservaActual {
  mes: number;
  anio: number;
  totalAcumuladoUSD: number;
  desglosePorMoneda: Record<string, number>;
  totalMovimientos: number;
  configuracion: {
    porcentajeAutomatico: number;
    activo: boolean;
  };
}

/** Registro histórico del fondo de reserva. */
export interface FondoReservaHistorial {
  id: string;
  mes: number;
  anio: number;
  totalAcumuladoUSD: number;
  desglosePorMoneda: Record<string, number> | null;
  totalMovimientos: number;
  createdAt: string;
  updatedAt: string;
}

// ==================== FLUJO DE CLIENTES ====================

/** Período para reportes de flujo */
export type PeriodoFlujo = 'SEMANAL' | 'MENSUAL' | 'COMPLETO';

/** Registro individual de flujo de cliente */
export interface FlujoCliente {
  id: string;
  usuarioId: string;
  consulta: string;
  compro: boolean;
  createdAt: string;
  /** Usuario que registró el flujo */
  usuario?: { id: string; nombreCompleto?: string; username?: string };
  /** Hora formateada HH:mm */
  hora?: string;
  /** Fecha formateada DD/MM/YYYY */
  fecha?: string;
}

/** DTO para crear un registro de flujo */
export interface CrearFlujoDto {
  consulta: string;
  compro: boolean;
}

/** Resumen por día en reporte de flujo */
export interface ResumenFlujoPorDia {
  visitas: number;
  compras: number;
  noCompras: number;
  tasa: number;
}

/** Respuesta de GET /caja/flujo/reporte */
export interface ReporteFlujo {
  desde: string;
  hasta: string;
  periodo: PeriodoFlujo | 'PERSONALIZADO';
  totalVisitas: number;
  totalCompras: number;
  totalNoCompras: number;
  tasaConversion: number;
  registros: FlujoCliente[];
  resumenPorDia: Record<string, ResumenFlujoPorDia>;
}

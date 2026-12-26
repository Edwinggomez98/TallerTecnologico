import { Injectable, inject } from "@angular/core";
import { Observable, map } from "rxjs";
import { ApiService } from "./api.service";
import {
  AbrirCajaDto,
  Caja,
  CerrarCajaDto,
  CrearMovimientoDto,
  CrearFlujoDto,
  DetallesCompleto,
  FlujoCliente,
  MovimientoCaja,
  OrdenServicio,
  RegistrarAbonoDto,
  ReportePorFecha,
  ReporteConsolidado,
  ReporteFlujo,
  ConfigFondoReserva,
  ActualizarConfigFondoReservaDto,
  AjusteFondoReservaDto,
  FondoReservaActual,
  FondoReservaHistorial,
} from "../../shared";

/**
 * Servicio HTTP para el módulo de Caja.
 * Consume los endpoints del backend NestJS.
 */
@Injectable({ providedIn: "root" })
export class CajaService {
  private readonly api = inject(ApiService);

  /** Obtiene la caja actualmente activa (ABIERTA). */
  getCajaActiva(): Observable<Caja | null> {
    return this.api.get<Caja | null>("caja/activa");
  }

  /** Obtiene la última sesión cerrada (para mostrar saldo final al no haber caja abierta). */
  getUltimaSesionCerrada(): Observable<Caja | null> {
    return this.api.get<Caja[]>("caja/sesiones", {
      estado: "CERRADA",
      limit: 1,
    }).pipe(
      map((sesiones) => (sesiones && sesiones.length > 0 ? sesiones[0] : null)),
    );
  }

  /** Abre una nueva caja con los saldos iniciales. */
  abrirCaja(dto: AbrirCajaDto): Observable<Caja> {
    return this.api.post<Caja>("caja/abrir", dto);
  }

  /** Cierra la caja activa declarando saldos finales. */
  cerrarCaja(dto: CerrarCajaDto): Observable<Caja> {
    return this.api.post<Caja>("caja/cerrar", dto);
  }

  /** Lista los movimientos de una caja específica. */
  getMovimientos(cajaId: string): Observable<MovimientoCaja[]> {
    return this.api.get<MovimientoCaja[]>(`caja/${cajaId}/movimientos`);
  }

  /** Obtiene un movimiento de caja por id (para popups/detalle). */
  getMovimiento(id: string): Observable<MovimientoCaja> {
    return this.api.get<MovimientoCaja>(`caja/movimientos/${id}`);
  }

  /** Movimientos generados por una venta, orden de servicio o deuda. */
  getMovimientosPorReferencia(referenciaId: string): Observable<MovimientoCaja[]> {
    return this.api.get<MovimientoCaja[]>('caja/movimientos', { referenciaId });
  }

  /** Crea un movimiento manual (ingreso o egreso). */
  crearMovimientoManual(dto: CrearMovimientoDto): Observable<MovimientoCaja> {
    return this.api.post<MovimientoCaja>("caja/movimientos", dto);
  }

  /** Registra un abono a un servicio y devuelve la orden actualizada. */
  registrarAbonoServicio(
    servicioId: string,
    dto: RegistrarAbonoDto,
  ): Observable<OrdenServicio> {
    return this.api.post<OrdenServicio>(
      `servicios/${servicioId}/abono`,
      dto,
    );
  }

  /** Reporte de movimientos por rango de fechas (admin ve todo; cajero lo suyo). */
  reportesPorFecha(params: {
    desde: string;
    hasta: string;
    /** Período autoritativo: si es COMPLETO el backend deriva el rango real. */
    periodo?: 'SEMANAL' | 'MENSUAL' | 'COMPLETO';
    usuario?: string;
  }): Observable<ReportePorFecha> {
    return this.api.get<ReportePorFecha>("caja/reportes/por-fecha", params);
  }

  /** Detalle completo de una sesión (sesión + movimientos + cálculos por moneda). */
  getDetallesCompleto(cajaId: string): Observable<DetallesCompleto> {
    return this.api.get<DetallesCompleto>(`caja/sesiones/${cajaId}/detalles-completo`);
  }

  /** Reporte consolidado multimoneda con conversiones exactas y salidas Propietario (solo Admin). */
  getReporteConsolidado(params: {
    desde: string;
    hasta: string;
    /** Período autoritativo: si es COMPLETO el backend deriva el rango real. */
    periodo?: 'SEMANAL' | 'MENSUAL' | 'COMPLETO';
    usuario?: string;
  }): Observable<ReporteConsolidado> {
    return this.api.get<ReporteConsolidado>("caja/reportes/consolidado", params);
  }

  // ==================== FLUJO DE CLIENTES ====================

  /** Registra una nueva entrada de flujo de cliente. */
  crearFlujo(dto: CrearFlujoDto): Observable<FlujoCliente> {
    return this.api.post<FlujoCliente>("caja/flujo", dto);
  }

  /** Obtiene reporte de flujo con filtros de período. */
  getReporteFlujo(params: {
    periodo?: 'SEMANAL' | 'MENSUAL' | 'COMPLETO';
    desde?: string;
    hasta?: string;
    mes?: string;
  }): Observable<ReporteFlujo> {
    return this.api.get<ReporteFlujo>("caja/flujo/reporte", params);
  }

  /** Lista registros de flujo (paginado, filtrable). */
  getFlujos(params?: {
    desde?: string;
    hasta?: string;
    limit?: number;
  }): Observable<FlujoCliente[]> {
    return this.api.get<FlujoCliente[]>("caja/flujo", params);
  }

  // ======================== FONDO DE RESERVA ========================

  /** Obtiene la configuración actual del fondo de reserva. */
  getConfigFondoReserva(): Observable<ConfigFondoReserva> {
    return this.api.get<ConfigFondoReserva>("caja/fondo-reserva/config");
  }

  /** Actualiza la configuración del fondo de reserva. */
  actualizarConfigFondoReserva(dto: ActualizarConfigFondoReservaDto): Observable<ConfigFondoReserva> {
    return this.api.patch<ConfigFondoReserva>("caja/fondo-reserva/config", dto);
  }

  /** Ajusta manualmente el fondo de reserva (aporte o retiro). */
  ajustarFondoReserva(dto: AjusteFondoReservaDto): Observable<FondoReservaHistorial> {
    return this.api.post<FondoReservaHistorial>("caja/fondo-reserva/ajuste", dto);
  }

  /** Obtiene el estado del fondo de reserva para el mes actual. */
  getFondoReservaActual(): Observable<FondoReservaActual> {
    return this.api.get<FondoReservaActual>("caja/fondo-reserva/actual");
  }

  /** Obtiene el historial del fondo de reserva. */
  getHistorialFondoReserva(limit: number = 12): Observable<FondoReservaHistorial[]> {
    return this.api.get<FondoReservaHistorial[]>("caja/fondo-reserva/historial", { limit });
  }
}

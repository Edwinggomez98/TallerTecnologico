import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
  UseGuards,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { CajaService, ReporteConsolidado } from './caja.service';
import { AbrirCajaDto } from './dto/abrir-caja.dto';
import { CerrarCajaDto } from './dto/cerrar-caja.dto';
import { CrearMovimientoDto } from './dto/crear-movimiento.dto';
import { ReportePorFechaQueryDto } from './dto/reporte-por-fecha.dto';
import { ActualizarConfigFondoReservaDto } from './dto/config-fondo-reserva.dto';
import { AjusteFondoReservaDto } from './dto/ajuste-fondo-reserva.dto';
import { Roles, RolesGuard, CurrentUser, AuthUser } from '../common';
import { RolUsuario, EstadoCaja, isAdminRole } from '../entities/enums';

@Controller('caja')
@UseGuards(RolesGuard)
export class CajaController {
  constructor(private readonly cajaService: CajaService) {}

  /** Tasas unificadas usadas por todos los cálculos financieros. */
  @Get('tasas')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  getTasasCambio() {
    return this.cajaService.getTasasCambio();
  }

  /** Obtiene la caja abierta compartida (la misma para admin y cajeros). */
  @Get('activa')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  getActiva() {
    return this.cajaService.getSesionActiva();
  }

  /**
   * Reporte de movimientos por rango de fechas.
   * La caja es compartida: todo el personal ve el mismo flujo. El filtro por
   * usuario queda disponible solo para administradores (auditoría).
   */
  @Get('reportes/por-fecha')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async reportesPorFecha(
    @CurrentUser() user: AuthUser,
    @Query() query: ReportePorFechaQueryDto,
  ) {
    const usuario = isAdminRole(user.rol) ? query.usuario : undefined;
    return this.cajaService.reportesPorFecha({ ...query, usuario });
  }

  /**
   * Reporte consolidado multimoneda con conversiones exactas y tratamiento de salidas Propietario.
   * Devuelve totales en USD, desglose por moneda original, y detalle de retiros del propietario.
   * Solo accesible por administradores.
   */
  @Get('reportes/consolidado')
  @Roles(RolUsuario.ADMIN)
  async getReporteConsolidado(
    @CurrentUser() user: AuthUser,
    @Query() query: ReportePorFechaQueryDto,
  ): Promise<ReporteConsolidado> {
    // Solo admins pueden ver el reporte consolidado completo
    const usuario = isAdminRole(user.rol) ? query.usuario : user.userId;
    return this.cajaService.getReporteConsolidado({ ...query, usuario });
  }

  /** List cash sessions (filterable) */
  @Get('sesiones')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  listSesiones(
    @CurrentUser() user: AuthUser,
    @Query('estado') estado?: EstadoCaja,
    @Query('limit') limit?: string,
    @Query('usuarioId') usuarioId?: string,
  ) {
    // La caja es compartida: todos ven el historial global de sesiones.
    // El filtro por usuario solo se acepta para administradores.
    return this.cajaService.listSesiones({
      estado,
      usuarioId: isAdminRole(user.rol) ? usuarioId : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  /** Get session detail */
  @Get('sesiones/:id')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async findSesion(@Param('id', ParseUUIDPipe) id: string) {
    // Caja compartida: todo el personal autorizado puede consultar la sesión.
    return this.cajaService.findSesion(id);
  }

  /** Session summary (totals + movements) */
  @Get('sesiones/:id/resumen')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async getResumen(@Param('id', ParseUUIDPipe) id: string) {
    return this.cajaService.getResumen(id);
  }

  /** Full session detail: session + movements + per-currency calculations */
  @Get('sesiones/:id/detalles-completo')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async getDetallesCompleto(@Param('id', ParseUUIDPipe) id: string) {
    return this.cajaService.detallesCompleto(id);
  }

  /** Open a new cash session */
  @Post('abrir')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  abrir(@CurrentUser() user: AuthUser, @Body() dto: AbrirCajaDto) {
    return this.cajaService.abrir(user.userId, dto);
  }

  /** Close the active session (frontend sends POST /caja/cerrar) */
  @Post('cerrar')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async cerrarActiva(
    @CurrentUser() user: AuthUser,
    @Body() dto: CerrarCajaDto,
  ) {
    const sesion = await this.cajaService.getSesionActiva();
    if (!sesion) {
      throw new NotFoundException('No hay una caja abierta');
    }
    // La caja es compartida: cualquier cajero/admin autorizado puede cerrarla.
    return this.cajaService.cerrar(sesion.id, user.userId, dto);
  }

  /** Close an open cash session by id */
  @Patch('sesiones/:id/cerrar')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async cerrar(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CerrarCajaDto,
  ) {
    // La caja es compartida: cualquier cajero/admin autorizado puede cerrarla.
    return this.cajaService.cerrar(id, user.userId, dto);
  }

  /** Register a manual cash movement on the active session */
  @Post('movimientos')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  crearMovimiento(@CurrentUser() user: AuthUser, @Body() dto: CrearMovimientoDto) {
    return this.cajaService.crearMovimiento(user.userId, dto);
  }

  /** List movements generated by an external reference (sale, service order, debt) */
  @Get('movimientos')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async listMovimientosPorReferencia(
    @Query('referenciaId') referenciaId?: string,
  ) {
    if (!referenciaId) {
      throw new BadRequestException('referenciaId es obligatorio');
    }
    // Caja compartida: cualquier usuario autorizado ve los movimientos
    // asociados a la referencia (venta, servicio o deuda).
    return this.cajaService.listMovimientosPorReferencia(referenciaId);
  }

  /** Get a single movement by id (detail popup) */
  @Get('movimientos/:id')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async findMovimiento(@Param('id', ParseUUIDPipe) id: string) {
    // Caja compartida: cualquier usuario autorizado puede ver el detalle.
    return this.cajaService.findMovimiento(id);
  }

  /** List movements for a session */
  @Get(':id/movimientos')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async listMovimientos(@Param('id', ParseUUIDPipe) id: string) {
    return this.cajaService.listMovimientos(id);
  }

  // ======================== FONDO DE RESERVA ========================

  /** Obtiene la configuración actual del fondo de reserva (solo Admin). */
  @Get('fondo-reserva/config')
  @Roles(RolUsuario.ADMIN)
  async getConfigFondoReserva() {
    return this.cajaService.getConfigFondoReserva();
  }

  /** Actualiza la configuración del fondo de reserva (solo Admin). */
  @Patch('fondo-reserva/config')
  @Roles(RolUsuario.ADMIN)
  async actualizarConfigFondoReserva(@Body() dto: ActualizarConfigFondoReservaDto) {
    return this.cajaService.actualizarConfigFondoReserva(dto);
  }

  /** Ajusta manualmente el fondo de reserva del mes: aporte o retiro (solo Admin). */
  @Post('fondo-reserva/ajuste')
  @Roles(RolUsuario.ADMIN)
  async ajustarFondoReserva(
    @CurrentUser() user: AuthUser,
    @Body() dto: AjusteFondoReservaDto,
  ) {
    return this.cajaService.ajustarFondoReserva(dto, user.userId);
  }

  /** Obtiene el estado del fondo de reserva para el mes actual (Admin y Cajero). */
  @Get('fondo-reserva/actual')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async getFondoReservaActual() {
    return this.cajaService.getFondoReservaActual();
  }

  /** Obtiene el historial del fondo de reserva (solo Admin). */
  @Get('fondo-reserva/historial')
  @Roles(RolUsuario.ADMIN)
  async getHistorialFondoReserva(@Query('limit') limit?: string) {
    return this.cajaService.getHistorialFondoReserva(limit ? parseInt(limit, 10) : 12);
  }
}

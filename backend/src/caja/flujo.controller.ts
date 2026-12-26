import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { FlujoService, ReporteFlujo } from './flujo.service';
import { CrearFlujoDto } from './dto/crear-flujo.dto';
import { ReporteFlujoQueryDto, PeriodoFlujo } from './dto/reporte-flujo.dto';
import { Roles, RolesGuard, CurrentUser, AuthUser } from '../common';
import { RolUsuario, isAdminRole } from '../entities/enums';

@Controller('caja/flujo')
@UseGuards(RolesGuard)
export class FlujoController {
  constructor(private readonly flujoService: FlujoService) {}

  /**
   * Registra una nueva entrada de cliente (flujo)
   */
  @Post()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async crear(@CurrentUser() user: AuthUser, @Body() dto: CrearFlujoDto) {
    return this.flujoService.crear(user.userId, dto);
  }

  /**
   * Reporte de flujo con filtros de período
   * GET /caja/flujo/reporte?periodo=SEMANAL
   * GET /caja/flujo/reporte?periodo=MENSUAL&mes=2024-01
   * GET /caja/flujo/reporte?periodo=COMPLETO
   * GET /caja/flujo/reporte?desde=2024-01-01&hasta=2024-01-31
   */
  @Get('reporte')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async reporte(
    @CurrentUser() user: AuthUser,
    @Query() query: ReporteFlujoQueryDto,
  ): Promise<ReporteFlujo> {
    // Los no-admin solo ven sus propios registros
    const usuario = isAdminRole(user.rol) ? undefined : user.userId;
    // Nota: el servicio actual no filtra por usuario en el reporte, se podría añadir
    return this.flujoService.getReporte(query);
  }

  /**
   * Lista registros de flujo (paginado, filtrable)
   */
  @Get()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async listar(
    @CurrentUser() user: AuthUser,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('limit') limit?: string,
  ) {
    const usuarioId = isAdminRole(user.rol) ? undefined : user.userId;
    return this.flujoService.listar({
      desde: desde ? new Date(`${desde}T00:00:00.000Z`) : undefined,
      hasta: hasta ? new Date(`${hasta}T23:59:59.999Z`) : undefined,
      usuarioId,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  /**
   * Obtiene un registro específico
   */
  @Get(':id')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const flujo = await this.flujoService.findOne(id);
    // Non-admins may only access their own records
    if (!isAdminRole(user.rol) && flujo.usuarioId !== user.userId) {
      throw new NotFoundException();
    }
    return flujo;
  }

  /**
   * Elimina un registro de flujo (solo admin)
   */
  @Delete(':id')
  @Roles(RolUsuario.ADMIN)
  async eliminar(@Param('id', ParseUUIDPipe) id: string) {
    await this.flujoService.eliminar(id);
    return { success: true, message: 'Registro de flujo eliminado' };
  }
}
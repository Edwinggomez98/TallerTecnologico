import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { IncidenciasService } from './incidencias.service';
import { CreateIncidenciaDto } from './dto/create-incidencia.dto';
import { UpdateIncidenciaDto } from './dto/update-incidencia.dto';
import { Roles, RolesGuard, CurrentUser, AuthUser } from '../common';
import { RolUsuario, PrioridadIncidencia } from '../entities/enums';

@Controller('incidencias')
@UseGuards(RolesGuard)
export class IncidenciasController {
  constructor(private readonly incidenciasService: IncidenciasService) {}

  /** List daily incidents — any authenticated user */
  @Get()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  findAll(
    @Query('usuarioId') usuarioId?: string,
    @Query('prioridad') prioridad?: PrioridadIncidencia,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.incidenciasService.findAll({
      usuarioId,
      prioridad,
      from,
      to,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  /** Get incident detail */
  @Get(':id')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.incidenciasService.findOne(id);
  }

  /** Create incident (linked to current user) */
  @Post()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateIncidenciaDto) {
    return this.incidenciasService.create(user.userId, dto);
  }

  /** Update incident — author or admin */
  @Patch(':id')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateIncidenciaDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.incidenciasService.update(id, dto, user.userId, user.rol);
  }

  /** Delete incident — author or admin */
  @Delete(':id')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.incidenciasService.remove(id, user.userId, user.rol);
  }
}

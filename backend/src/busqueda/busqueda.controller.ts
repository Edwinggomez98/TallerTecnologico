import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { BusquedaService } from './busqueda.service';
import { BuscarDto } from './dto/buscar.dto';
import { Roles, RolesGuard, CurrentUser, AuthUser } from '../common';
import { RolUsuario } from '../entities/enums';

@Controller('buscar')
@UseGuards(RolesGuard)
export class BusquedaController {
  constructor(private readonly busquedaService: BusquedaService) {}

  /**
   * Búsqueda global del header — cualquier usuario del staff.
   * El servicio filtra por rol los grupos sensibles (deudas).
   */
  @Get()
  @Roles(RolUsuario.CAJERO, RolUsuario.TECNICO)
  buscar(@Query() dto: BuscarDto, @CurrentUser() user: AuthUser) {
    return this.busquedaService.buscar(dto.q, dto.limit ?? 5, user.rol);
  }
}

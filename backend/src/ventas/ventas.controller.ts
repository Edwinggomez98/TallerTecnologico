import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { VentasService } from './ventas.service';
import { CreateVentaDto } from './dto/create-venta.dto';
import { Roles, RolesGuard, CurrentUser, AuthUser } from '../common';
import { RolUsuario, isAdminRole } from '../entities/enums';

@Controller('ventas')
@UseGuards(RolesGuard)
export class VentasController {
  constructor(private readonly ventasService: VentasService) {}

  /** List sales — admin sees all; cajero sees own */
  @Get()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  findAll(
    @CurrentUser() user: AuthUser,
    @Query('sesionCajaId') sesionCajaId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ventasService.findAll({
      usuarioId: isAdminRole(user.rol) ? undefined : user.userId,
      sesionCajaId,
      from,
      to,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  /** Get sale detail */
  @Get(':id')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.ventasService.findOne(id);
  }

  /** Create a sale (requires open cash session) */
  @Post()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateVentaDto) {
    return this.ventasService.create(user.userId, dto);
  }
}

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
} from '@nestjs/common';
import { ServiciosService } from './servicios.service';
import { CreateOrdenDto } from './dto/create-orden.dto';
import { UpdateOrdenDto, AddRepuestoDto } from './dto/update-orden.dto';
import { RegistrarAbonoDto } from './dto/registrar-abono.dto';
import { Roles, RolesGuard, CurrentUser, AuthUser } from '../common';
import { RolUsuario, EstadoServicio, Moneda, MetodoPago } from '../entities/enums';
import { IsEnum, IsNumber, IsOptional, Min } from 'class-validator';

class EntregarOrdenDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  montoCobrado?: number;

  @IsOptional()
  @IsEnum(Moneda)
  moneda?: Moneda;

  @IsOptional()
  @IsEnum(MetodoPago)
  metodoPago?: MetodoPago;
}

@Controller('servicios')
@UseGuards(RolesGuard)
export class ServiciosController {
  constructor(private readonly serviciosService: ServiciosService) {}

  /** List service orders — any authenticated staff */
  @Get()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  findAll(
    @Query('estado') estado?: EstadoServicio,
    @Query('tecnicoId') tecnicoId?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('incluirCancelados') incluirCancelados?: string,
  ) {
    return this.serviciosService.findAll({
      estado,
      tecnicoId,
      search,
      limit: limit ? parseInt(limit, 10) : undefined,
      incluirCancelados: incluirCancelados === 'true',
    });
  }

  /** Get order detail */
  @Get(':id')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.serviciosService.findOne(id);
  }

  /** Create service order */
  @Post()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrdenDto) {
    return this.serviciosService.create(dto, user.userId);
  }

  /** Update order (diagnosis, status, costs, technician) */
  @Patch(':id')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOrdenDto) {
    return this.serviciosService.update(id, dto);
  }

  /** Add spare part to order (decrements stock) */
  @Post(':id/repuestos')
  @Roles(RolUsuario.ADMIN, RolUsuario.TECNICO)
  addRepuesto(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AddRepuestoDto) {
    return this.serviciosService.addRepuesto(id, dto);
  }

  /** Mark order as delivered and charge remaining balance */
  @Post(':id/entregar')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  entregar(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: EntregarOrdenDto,
  ) {
    return this.serviciosService.entregar(id, user.userId, {
      montoCobrado: dto?.montoCobrado,
      moneda: dto?.moneda,
      metodoPago: dto?.metodoPago,
    });
  }

  /** Register an intermediate payment / partial abono on an order */
  @Post(':id/abono')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  abonar(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: RegistrarAbonoDto,
  ) {
    return this.serviciosService.registrarAbono(id, user.userId, dto);
  }

  /** Cancel order */
  @Post(':id/cancelar')
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  cancelar(@Param('id', ParseUUIDPipe) id: string) {
    return this.serviciosService.cancelar(id);
  }
}

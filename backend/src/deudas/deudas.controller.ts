import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { DeudasService } from "./deudas.service";
import { CrearDeudaDto } from "./dto/crear-deuda.dto";
import { ActualizarDeudaDto } from "./dto/actualizar-deuda.dto";
import { ConsultarDeudasDto } from "./dto/consultar-deudas.dto";
import { SaldarDeudaDto } from "./dto/saldar-deuda.dto";
import { Roles, RolesGuard, CurrentUser, AuthUser } from "../common";
import { RolUsuario } from "../entities/enums";

@Controller("deudas")
@UseGuards(RolesGuard)
export class DeudasController {
  constructor(private readonly deudasService: DeudasService) {}

  /** Lista el vlog de deudas (sin afectar caja ni dashboard). */
  @Get()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  listar(@Query() query: ConsultarDeudasDto) {
    return this.deudasService.listar(query);
  }

  @Get(":id")
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  obtener(@Param("id", ParseUUIDPipe) id: string) {
    return this.deudasService.obtener(id);
  }

  @Post()
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  crear(@CurrentUser() user: AuthUser, @Body() dto: CrearDeudaDto) {
    return this.deudasService.crear(user.userId, dto);
  }

  @Patch(":id")
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  actualizar(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ActualizarDeudaDto,
  ) {
    return this.deudasService.actualizar(id, dto);
  }

  @Patch(":id/saldada")
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  marcarSaldada(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SaldarDeudaDto,
  ) {
    return this.deudasService.marcarSaldada(id, user.userId, dto);
  }

  @Delete(":id")
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO)
  eliminar(@Param("id", ParseUUIDPipe) id: string) {
    return this.deudasService.eliminar(id);
  }
}

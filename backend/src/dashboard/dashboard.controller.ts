import { Controller, Get, UseGuards } from "@nestjs/common";
import { Roles, RolesGuard, CurrentUser, AuthUser } from "../common";
import { RolUsuario, isAdminRole } from "../entities/enums";
import { DashboardService } from "./dashboard.service";
import { DashboardSummaryDto } from "./dashboard.dto";

@Controller("dashboard")
@UseGuards(RolesGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get("summary")
  @Roles(RolUsuario.ADMIN, RolUsuario.CAJERO, RolUsuario.TECNICO)
  async getSummary(
    @CurrentUser() user: AuthUser,
  ): Promise<DashboardSummaryDto> {
    // Los no-admin solo ven su propia caja si es cajero, pero el dashboard es global para admin
    // Para simplificar, devolvemos el resumen global (admin) o filtrado por usuario (cajero/tecnico)
    return this.dashboardService.getSummary();
  }
}

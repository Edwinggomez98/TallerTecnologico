import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { OrdenServicio } from "../entities/orden-servicio.entity";
import { SesionCaja } from "../entities/sesion-caja.entity";
import { MovimientoCaja } from "../entities/movimiento-caja.entity";
import { DashboardService } from "./dashboard.service";
import { DashboardController } from "./dashboard.controller";
import { TasasCambioService } from "../common";

@Module({
  imports: [
    TypeOrmModule.forFeature([OrdenServicio, SesionCaja, MovimientoCaja]),
  ],
  controllers: [DashboardController],
  providers: [DashboardService, TasasCambioService],
  exports: [DashboardService],
})
export class DashboardModule {}

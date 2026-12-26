import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Deuda } from "../entities/deuda.entity";
import { DeudasService } from "./deudas.service";
import { DeudasController } from "./deudas.controller";
import { CajaModule } from "../caja/caja.module";

@Module({
  imports: [TypeOrmModule.forFeature([Deuda]), CajaModule],
  controllers: [DeudasController],
  providers: [DeudasService],
  exports: [DeudasService],
})
export class DeudasModule {}

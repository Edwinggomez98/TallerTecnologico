import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrdenServicio } from '../entities/orden-servicio.entity';
import { ServicioRepuesto } from '../entities/servicio-repuesto.entity';
import { Producto } from '../entities/producto.entity';
import { ServiciosService } from './servicios.service';
import { ServiciosController } from './servicios.controller';
import { CajaModule } from '../caja/caja.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrdenServicio, ServicioRepuesto, Producto]),
    CajaModule,
  ],
  controllers: [ServiciosController],
  providers: [ServiciosService],
  exports: [ServiciosService],
})
export class ServiciosModule {}

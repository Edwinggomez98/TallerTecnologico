import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Producto } from '../entities/producto.entity';
import { OrdenServicio } from '../entities/orden-servicio.entity';
import { Deuda } from '../entities/deuda.entity';
import { BusquedaService } from './busqueda.service';
import { BusquedaController } from './busqueda.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Producto, OrdenServicio, Deuda])],
  controllers: [BusquedaController],
  providers: [BusquedaService],
})
export class BusquedaModule {}

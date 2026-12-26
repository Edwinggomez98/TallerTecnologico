import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Venta } from '../entities/venta.entity';
import { VentaDetalle } from '../entities/venta-detalle.entity';
import { Producto } from '../entities/producto.entity';
import { ProductoSerie } from '../entities/producto-serie.entity';
import { VentasService } from './ventas.service';
import { VentasController } from './ventas.controller';
import { CajaModule } from '../caja/caja.module';

@Module({
  imports: [
    // Producto/Serie/Detalle entities needed for transactional stock ops in service
    TypeOrmModule.forFeature([Venta, VentaDetalle, Producto, ProductoSerie]),
    CajaModule,
  ],
  controllers: [VentasController],
  providers: [VentasService],
  exports: [VentasService],
})
export class VentasModule {}

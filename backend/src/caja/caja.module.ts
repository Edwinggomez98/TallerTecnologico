import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SesionCaja } from '../entities/sesion-caja.entity';
import { MovimientoCaja } from '../entities/movimiento-caja.entity';
import { FlujoCliente } from '../entities/flujo-cliente.entity';
import { FondoReservaCaja } from '../entities/fondo-reserva-caja.entity';
import { ConfigFondoReserva } from '../entities/config-fondo-reserva.entity';
import { CajaService } from './caja.service';
import { CajaController } from './caja.controller';
import { FlujoService } from './flujo.service';
import { FlujoController } from './flujo.controller';
import { TasasCambioService } from '../common';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SesionCaja,
      MovimientoCaja,
      FlujoCliente,
      FondoReservaCaja,
      ConfigFondoReserva,
    ]),
  ],
  controllers: [CajaController, FlujoController],
  providers: [CajaService, FlujoService, TasasCambioService],
  exports: [CajaService, FlujoService],
})
export class CajaModule {}

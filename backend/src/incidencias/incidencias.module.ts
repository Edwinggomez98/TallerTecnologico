import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IncidenciaDiaria } from '../entities/incidencia-diaria.entity';
import { IncidenciasService } from './incidencias.service';
import { IncidenciasController } from './incidencias.controller';

@Module({
  imports: [TypeOrmModule.forFeature([IncidenciaDiaria])],
  controllers: [IncidenciasController],
  providers: [IncidenciasService],
  exports: [IncidenciasService],
})
export class IncidenciasModule {}

import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IncidenciaDiaria } from '../entities/incidencia-diaria.entity';
import { CreateIncidenciaDto } from './dto/create-incidencia.dto';
import { UpdateIncidenciaDto } from './dto/update-incidencia.dto';
import { PrioridadIncidencia, isAdminRole } from '../entities/enums';

@Injectable()
export class IncidenciasService {
  constructor(
    @InjectRepository(IncidenciaDiaria)
    private readonly incidenciaRepository: Repository<IncidenciaDiaria>,
  ) {}

  async findAll(query?: {
    usuarioId?: string;
    prioridad?: PrioridadIncidencia;
    from?: string;
    to?: string;
    limit?: number;
  }): Promise<IncidenciaDiaria[]> {
    const qb = this.incidenciaRepository
      .createQueryBuilder('i')
      .leftJoinAndSelect('i.usuario', 'usuario')
      .orderBy('i.createdAt', 'DESC')
      .take(query?.limit ?? 50);

    if (query?.usuarioId) {
      qb.andWhere('i.usuario_id = :usuarioId', { usuarioId: query.usuarioId });
    }
    if (query?.prioridad) {
      qb.andWhere('i.prioridad = :prioridad', { prioridad: query.prioridad });
    }
    if (query?.from) {
      qb.andWhere('i.created_at >= :from', { from: query.from });
    }
    if (query?.to) {
      qb.andWhere('i.created_at <= :to', { to: query.to });
    }

    return qb.getMany();
  }

  async findOne(id: string): Promise<IncidenciaDiaria> {
    const incidencia = await this.incidenciaRepository.findOne({
      where: { id },
      relations: ['usuario', 'sesionCaja'],
    });
    if (!incidencia) {
      throw new NotFoundException(`Incidencia ${id} no encontrada`);
    }
    return incidencia;
  }

  async create(usuarioId: string, dto: CreateIncidenciaDto): Promise<IncidenciaDiaria> {
    const incidencia = this.incidenciaRepository.create({
      usuarioId,
      titulo: dto.titulo,
      descripcion: dto.descripcion,
      prioridad: dto.prioridad ?? PrioridadIncidencia.NORMAL,
      sesionCajaId: dto.sesionCajaId,
    });

    const saved = await this.incidenciaRepository.save(incidencia);
    return this.findOne(saved.id);
  }

  async update(
    id: string,
    dto: UpdateIncidenciaDto,
    requesterId: string,
    requesterRol: number,
  ): Promise<IncidenciaDiaria> {
    const incidencia = await this.findOne(id);

    // Only author or admin can edit
    if (incidencia.usuarioId !== requesterId && !isAdminRole(requesterRol)) {
      throw new ForbiddenException('Solo el autor o un administrador pueden editar esta incidencia');
    }

    if (dto.titulo !== undefined) incidencia.titulo = dto.titulo;
    if (dto.descripcion !== undefined) incidencia.descripcion = dto.descripcion;
    if (dto.prioridad !== undefined) incidencia.prioridad = dto.prioridad;

    await this.incidenciaRepository.save(incidencia);
    return this.findOne(id);
  }

  async remove(
    id: string,
    requesterId: string,
    requesterRol: number,
  ): Promise<{ message: string }> {
    const incidencia = await this.findOne(id);

    if (incidencia.usuarioId !== requesterId && !isAdminRole(requesterRol)) {
      throw new ForbiddenException('Solo el autor o un administrador pueden eliminar esta incidencia');
    }

    await this.incidenciaRepository.remove(incidencia);
    return { message: 'Incidencia eliminada' };
  }
}

import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, Between, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { FlujoCliente } from '../entities/flujo-cliente.entity';
import { Usuario } from '../entities/usuario.entity';
import { CrearFlujoDto } from './dto/crear-flujo.dto';
import { ReporteFlujoQueryDto, PeriodoFlujo } from './dto/reporte-flujo.dto';

/** Tipo plano para respuesta de API (sin métodos de clase) */
export interface FlujoClienteResponse {
  id: string;
  usuarioId: string;
  usuario: Usuario;
  consulta: string;
  compro: boolean;
  createdAt: Date;
  hora: string; // HH:mm formatted
  fecha: string; // YYYY-MM-DD formatted
}

export interface ReporteFlujo {
  desde: string;
  hasta: string;
  periodo: PeriodoFlujo | 'PERSONALIZADO';
  totalVisitas: number;
  totalCompras: number;
  totalNoCompras: number;
  tasaConversion: number; // porcentaje
  registros: FlujoClienteResponse[];
  resumenPorDia: Record<string, { visitas: number; compras: number; noCompras: number; tasa: number }>;
}

@Injectable()
export class FlujoService {
  constructor(
    @InjectRepository(FlujoCliente)
    private readonly flujoRepository: Repository<FlujoCliente>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Registra una nueva entrada de flujo de cliente
   */
  async crear(usuarioId: string, dto: CrearFlujoDto): Promise<FlujoCliente> {
    const flujo = this.flujoRepository.create({
      usuarioId,
      consulta: dto.consulta.trim(),
      compro: dto.compro,
    });
    return this.flujoRepository.save(flujo);
  }

  /**
   * Obtiene un registro de flujo por ID
   */
  async findOne(id: string): Promise<FlujoCliente> {
    const flujo = await this.flujoRepository.findOne({
      where: { id },
      relations: ['usuario'],
    });
    if (!flujo) {
      throw new NotFoundException(`Registro de flujo ${id} no encontrado`);
    }
    return flujo;
  }

  /**
   * Lista registros de flujo con filtros opcionales
   */
  async listar(query?: {
    desde?: Date;
    hasta?: Date;
    usuarioId?: string;
    limit?: number;
  }): Promise<FlujoCliente[]> {
    const where: Record<string, unknown> = {};

    if (query?.usuarioId) where.usuarioId = query.usuarioId;
    if (query?.desde && query?.hasta) {
      where.createdAt = Between(query.desde, query.hasta);
    } else if (query?.desde) {
      where.createdAt = MoreThanOrEqual(query.desde);
    } else if (query?.hasta) {
      where.createdAt = LessThanOrEqual(query.hasta);
    }

    return this.flujoRepository.find({
      where,
      relations: ['usuario'],
      order: { createdAt: 'DESC' },
      take: query?.limit ?? 100,
    });
  }

  /**
   * Calcula el rango de fechas según el período solicitado
   */
  private calcularRango(query: ReporteFlujoQueryDto): { desde: Date; hasta: Date } {
    const ahora = new Date();

    if (query.periodo === PeriodoFlujo.SEMANAL) {
      // Semanal: desde el último lunes hasta hoy
      const inicio = new Date(ahora);
      const diaSemana = inicio.getDay(); // 0=Domingo, 1=Lunes, ..., 6=Sábado
      const diasAlLunes = (diaSemana + 6) % 7; // 0=lunes, 1=martes->1, ..., 6=domingo->6
      inicio.setDate(inicio.getDate() - diasAlLunes);
      inicio.setHours(0, 0, 0, 0);
      return { desde: inicio, hasta: ahora };
    }

    if (query.periodo === PeriodoFlujo.MENSUAL) {
      // Mensual: usar mes seleccionado o mes actual
      let year: number, month: number;
      if (query.mes && /^\d{4}-\d{2}$/.test(query.mes)) {
        [year, month] = query.mes.split('-').map(Number);
      } else {
        year = ahora.getFullYear();
        month = ahora.getMonth() + 1;
      }
      const primerDia = new Date(year, month - 1, 1);
      const ultimoDia = new Date(year, month, 0); // último día del mes
      // Si el mes es futuro o actual, limitar hasta hoy
      const hasta = ultimoDia > ahora ? ahora : ultimoDia;
      hasta.setHours(23, 59, 59, 999);
      return { desde: primerDia, hasta };
    }

    if (query.periodo === PeriodoFlujo.COMPLETO) {
      // Completo: desde el inicio de registros hasta hoy
      return { desde: new Date('2020-01-01'), hasta: ahora };
    }

    // Personalizado: usar desde/hasta proporcionados
    if (query.desde && query.hasta) {
      const desde = new Date(`${query.desde}T00:00:00.000Z`);
      const hasta = new Date(`${query.hasta}T23:59:59.999Z`);
      if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime())) {
        throw new BadRequestException('Rango de fechas inválido');
      }
      if (desde > hasta) {
        throw new BadRequestException('desde no puede ser posterior a hasta');
      }
      return { desde, hasta };
    }

    // Por defecto: semana actual
    const inicio = new Date(ahora);
    const diaSemana = inicio.getDay();
    const diasAlLunes = (diaSemana + 6) % 7;
    inicio.setDate(inicio.getDate() - diasAlLunes);
    inicio.setHours(0, 0, 0, 0);
    return { desde: inicio, hasta: ahora };
  }

  /**
   * Genera reporte de flujo con estadísticas
   */
  async getReporte(query: ReporteFlujoQueryDto): Promise<ReporteFlujo> {
    const { desde, hasta } = this.calcularRango(query);
    const periodoLabel = query.periodo ?? 'PERSONALIZADO';

    const registros = await this.flujoRepository
      .createQueryBuilder('f')
      .leftJoinAndSelect('f.usuario', 'usuario')
      .where('f.createdAt >= :desde', { desde })
      .andWhere('f.createdAt <= :hasta', { hasta })
      .orderBy('f.createdAt', 'DESC')
      .getMany();

    // Mapear a response con hora y fecha formateadas
    const registrosResponse: FlujoClienteResponse[] = registros.map((r) => ({
      ...r,
      hora: new Date(r.createdAt).toLocaleTimeString('es-VE', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
      fecha: new Date(r.createdAt).toLocaleDateString('es-VE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }),
    }));

    // Estadísticas generales
    const totalVisitas = registros.length;
    const totalCompras = registros.filter((r) => r.compro).length;
    const totalNoCompras = totalVisitas - totalCompras;
    const tasaConversion = totalVisitas > 0 ? (totalCompras / totalVisitas) * 100 : 0;

    // Resumen por día
    const resumenPorDia: Record<string, { visitas: number; compras: number; noCompras: number; tasa: number }> = {};
    for (const r of registros) {
      const fechaKey = new Date(r.createdAt).toLocaleDateString('es-VE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      if (!resumenPorDia[fechaKey]) {
        resumenPorDia[fechaKey] = { visitas: 0, compras: 0, noCompras: 0, tasa: 0 };
      }
      resumenPorDia[fechaKey].visitas++;
      if (r.compro) {
        resumenPorDia[fechaKey].compras++;
      } else {
        resumenPorDia[fechaKey].noCompras++;
      }
      resumenPorDia[fechaKey].tasa =
        resumenPorDia[fechaKey].visitas > 0
          ? (resumenPorDia[fechaKey].compras / resumenPorDia[fechaKey].visitas) * 100
          : 0;
    }

    return {
      desde: desde.toISOString().split('T')[0],
      hasta: hasta.toISOString().split('T')[0],
      periodo: periodoLabel,
      totalVisitas,
      totalCompras,
      totalNoCompras,
      tasaConversion: Number(tasaConversion.toFixed(2)),
      registros: registrosResponse,
      resumenPorDia,
    };
  }

  /**
   * Elimina un registro de flujo (solo admin)
   */
  async eliminar(id: string): Promise<void> {
    const flujo = await this.findOne(id);
    await this.flujoRepository.remove(flujo);
  }
}
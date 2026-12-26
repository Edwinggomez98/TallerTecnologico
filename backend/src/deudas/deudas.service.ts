import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Brackets, DataSource, Repository } from "typeorm";
import { Deuda } from "../entities/deuda.entity";
import { SesionCaja } from "../entities/sesion-caja.entity";
import { EstadoCaja, MetodoPago, TipoDeuda } from "../entities/enums";
import { SaldarDeudaDto } from "./dto/saldar-deuda.dto";
import { CrearDeudaDto } from "./dto/crear-deuda.dto";
import { ActualizarDeudaDto } from "./dto/actualizar-deuda.dto";
import { ConsultarDeudasDto } from "./dto/consultar-deudas.dto";
import { CajaService } from "../caja/caja.service";

/**
 * Servicio del vlog de deudas.
 * Registrar una deuda es informativo; al saldar se puede generar un movimiento de caja.
 */
@Injectable()
export class DeudasService {
  constructor(
    @InjectRepository(Deuda)
    private readonly deudaRepository: Repository<Deuda>,
    private readonly cajaService: CajaService,
    private readonly dataSource: DataSource,
  ) {}

  /** Fecha de hoy en formato YYYY-MM-DD (zona local del servidor). */
  private hoy(): string {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  async crear(usuarioId: string, dto: CrearDeudaDto): Promise<Deuda> {
    // Regla de negocio: se puede registrar la fecha de hoy o una pasada,
    // pero nunca una fecha futura (el vlog documenta lo que ya ocurrió).
    const fecha = dto.fecha ?? this.hoy();
    if (fecha > this.hoy()) {
      throw new BadRequestException("La fecha no puede ser futura");
    }

    const deuda = this.deudaRepository.create({
      ...dto,
      fecha,
      usuarioId,
      saldada: false,
    });
    return this.deudaRepository.save(deuda);
  }

  async listar(query: ConsultarDeudasDto): Promise<Deuda[]> {
    const qb = this.deudaRepository
      .createQueryBuilder("d")
      .leftJoinAndSelect("d.usuario", "usuario")
      .orderBy("d.fecha", "DESC")
      .addOrderBy("d.createdAt", "DESC");

    if (query.desde || query.hasta) {
      qb.andWhere(
        new Brackets((w) => {
          if (query.desde) {
            w.andWhere("d.fecha >= :desde", { desde: query.desde });
          }
          if (query.hasta) {
            w.andWhere("d.fecha <= :hasta", { hasta: query.hasta });
          }
        }),
      );
    }
    if (query.tipo) {
      qb.andWhere("d.tipo = :tipo", { tipo: query.tipo });
    }
    if (query.saldada !== undefined) {
      qb.andWhere("d.saldada = :saldada", {
        saldada: query.saldada === "true",
      });
    }
    if (query.contraparte) {
      // Búsqueda parcial, insensible a mayúsculas, escapando comodines del usuario.
      const term = query.contraparte.replace(/[%_]/g, (c) => `\\${c}`);
      qb.andWhere("d.contraparte ILIKE :contraparte ESCAPE '\\'", {
        contraparte: `%${term}%`,
      });
    }

    return qb.getMany();
  }

  async obtener(id: string): Promise<Deuda> {
    const deuda = await this.deudaRepository.findOne({ where: { id } });
    if (!deuda) {
      throw new NotFoundException(`Deuda ${id} no encontrada`);
    }
    return deuda;
  }

  async actualizar(id: string, dto: ActualizarDeudaDto): Promise<Deuda> {
    const deuda = await this.obtener(id);

    if (dto.fecha && dto.fecha > this.hoy()) {
      throw new BadRequestException("La fecha no puede ser futura");
    }

    // M-6: asignación EXPLÍCITA campo por campo. Object.assign copiaba
    // cualquier propiedad extra del body (mass assignment). Solo se actualizan
    // los campos permitidos del DTO.
    if (dto.fecha !== undefined) deuda.fecha = dto.fecha;
    if (dto.contraparte !== undefined) deuda.contraparte = dto.contraparte;
    if (dto.tipo !== undefined) deuda.tipo = dto.tipo;
    if (dto.monto !== undefined) deuda.monto = dto.monto;
    if (dto.moneda !== undefined) deuda.moneda = dto.moneda;
    if (dto.notas !== undefined) deuda.notas = dto.notas;
    if (dto.saldada !== undefined) deuda.saldada = dto.saldada;

    return this.deudaRepository.save(deuda);
  }

  /** Cambia el estado y, solo al solicitarlo, registra el pago en la caja del usuario. */
  async marcarSaldada(id: string, usuarioId: string, dto: SaldarDeudaDto): Promise<Deuda> {
    const saldada = dto.saldada !== false;
    if (dto.registrarEnCaja && !saldada) {
      throw new BadRequestException("Solo se puede registrar en caja al saldar una deuda");
    }

    let movimientoId: string | null = null;

    return this.dataSource.transaction(async (manager) => {
      const deudaRepo = manager.getRepository(Deuda);
      const deuda = await deudaRepo.findOne({
        where: { id },
        lock: { mode: "pessimistic_write" },
      });
      if (!deuda) throw new NotFoundException(`Deuda ${id} no encontrada`);
      // Reintentos y solicitudes concurrentes no deben duplicar el pago.
      if (deuda.saldada === saldada) return deuda;

      if (dto.registrarEnCaja) {
        const sesion = await manager.getRepository(SesionCaja).findOne({
          // Caja única compartida: no se filtra por usuario.
          where: { estado: EstadoCaja.ABIERTA },
          order: { fechaApertura: "DESC" },
          lock: { mode: "pessimistic_write" },
        });
        if (!sesion) {
          throw new BadRequestException(
            "No hay caja abierta. Solicita la apertura para registrar el pago de la deuda",
          );
        }
        const entrante = deuda.tipo === TipoDeuda.ENTRANTE;
        const movimiento = await this.cajaService.registrarMovimiento(
          {
            sesionCajaId: sesion.id,
            usuarioId,
            tipo: entrante ? 'INGRESO' : 'EGRESO',
            monto: Number(deuda.monto),
            moneda: deuda.moneda,
            concepto: `${entrante ? 'Cobro' : 'Pago'} de deuda: ${deuda.contraparte}`,
            referenciaId: deuda.id,
            metodoPago: dto.metodoPago ?? MetodoPago.EFECTIVO,
          },
          manager,
        );
        movimientoId = movimiento.id;
      }

      deuda.saldada = saldada;
      const guardada = await deudaRepo.save(deuda);
      return Object.assign(guardada, { movimientoId });
    });
  }

  async eliminar(id: string): Promise<void> {
    const deuda = await this.obtener(id);
    await this.deudaRepository.remove(deuda);
  }
}

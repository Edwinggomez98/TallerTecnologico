import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { OrdenServicio } from '../entities/orden-servicio.entity';
import { ServicioRepuesto } from '../entities/servicio-repuesto.entity';
import { Producto } from '../entities/producto.entity';
import { CreateOrdenDto } from './dto/create-orden.dto';
import { UpdateOrdenDto, AddRepuestoDto } from './dto/update-orden.dto';
import { RegistrarAbonoDto } from './dto/registrar-abono.dto';
import { SesionCaja } from '../entities/sesion-caja.entity';
import {
  EstadoServicio,
  EstadoCaja,
  TipoMovimiento,
  Moneda,
  MetodoPago,
} from '../entities/enums';
import { CajaService } from '../caja/caja.service';

@Injectable()
export class ServiciosService {
  constructor(
    @InjectRepository(OrdenServicio)
    private readonly ordenRepository: Repository<OrdenServicio>,
    @InjectRepository(ServicioRepuesto)
    private readonly repuestoRepository: Repository<ServicioRepuesto>,
    @InjectRepository(Producto)
    private readonly productoRepository: Repository<Producto>,
    private readonly cajaService: CajaService,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(query?: {
    estado?: EstadoServicio;
    tecnicoId?: string;
    search?: string;
    limit?: number;
    incluirCancelados?: boolean;
  }): Promise<OrdenServicio[]> {
    const qb = this.ordenRepository
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.tecnico', 'tecnico')
      .leftJoinAndSelect('o.repuestos', 'repuestos')
      .leftJoinAndSelect('repuestos.producto', 'producto')
      .orderBy('o.createdAt', 'DESC')
      .take(query?.limit ?? 50);

    if (query?.estado) {
      qb.andWhere('o.estado = :estado', { estado: query.estado });
    } else {
      // Por defecto no mostrar ENTREGADO ni CANCELADO
      const estadosExcluidos = [EstadoServicio.ENTREGADO];
      if (!query?.incluirCancelados) {
        estadosExcluidos.push(EstadoServicio.CANCELADO);
      }
      qb.andWhere('o.estado NOT IN (:...estadosExcluidos)', { estadosExcluidos });
    }
    if (query?.tecnicoId) {
      qb.andWhere('o.tecnico_id = :tecnicoId', { tecnicoId: query.tecnicoId });
    }
    if (query?.search) {
      qb.andWhere(
        '(o.cliente_nombre ILIKE :search OR o.cliente_cedula ILIKE :search OR o.numero_orden ILIKE :search OR o.marca_modelo ILIKE :search OR o.numero_serie ILIKE :search OR o.tipo_equipo ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    return qb.getMany();
  }

  /**
   * Construye un nombre legible del equipo de la orden para usarlo en los
   * conceptos de caja (ej. "Impresora magazine", "Laptop HP 240 G7").
   * Cae de vuelta al número de orden si la orden no tiene equipo definido.
   */
  private descripcionEquipo(orden: OrdenServicio): string {
    const partes = [orden.tipoEquipo, orden.marcaModelo]
      .map((v) => (v ?? '').trim())
      .filter((v) => v.length > 0);
    return partes.length > 0 ? partes.join(' ') : orden.numeroOrden;
  }

  private monedaServicio(orden: OrdenServicio): Moneda {
    return orden.monedaCobro ?? orden.montoEstimadoMoneda ?? Moneda.USD;
  }

  private validarMonedaServicio(orden: OrdenServicio, moneda: Moneda): void {
    const monedaOrden = this.monedaServicio(orden);
    if (moneda !== monedaOrden) {
      throw new BadRequestException(
        `La orden está cotizada en ${monedaOrden}; registra el pago en esa moneda.`,
      );
    }
  }

  async findOne(id: string): Promise<OrdenServicio> {
    const orden = await this.ordenRepository.findOne({
      where: { id },
      relations: ['tecnico', 'repuestos', 'repuestos.producto'],
    });
    if (!orden) {
      throw new NotFoundException(`Orden de servicio ${id} no encontrada`);
    }
    return orden;
  }

  async create(dto: CreateOrdenDto, usuarioId?: string): Promise<OrdenServicio> {
    const now = new Date();
    const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');

    // Obtener el último secuencial del día para evitar race conditions
    const last = await this.ordenRepository
      .createQueryBuilder('o')
      .select('o.numeroOrden', 'num')
      .where('o.numeroOrden LIKE :prefix', { prefix: `OS-${datePart}-%` })
      .orderBy('o.numeroOrden', 'DESC')
      .limit(1)
      .getRawOne<{ num: string }>();

    let seq = 1;
    if (last?.num) {
      const parts = last.num.split('-');
      seq = parseInt(parts[parts.length - 1], 10) + 1;
    }
    const numeroOrden = `OS-${datePart}-${String(seq).padStart(4, '0')}`;

    const abono = Number(dto.abonoInicial ?? 0);
    const montoEstimado = Number(dto.montoEstimado ?? 0);
    if (montoEstimado > 0 && abono > montoEstimado) {
      throw new BadRequestException(
        'El abono inicial no puede superar el monto estimado de la orden.',
      );
    }
    const monedaAbono = dto.montoEstimadoMoneda ?? Moneda.USD;

    const orden = this.ordenRepository.create({
      numeroOrden,
      clienteNombre: dto.clienteNombre,
      clienteCedula: dto.clienteCedula,
      clienteTelefono: dto.clienteTelefono,
      tipoEquipo: dto.tipoEquipo,
      marcaModelo: dto.marcaModelo,
      numeroSerie: dto.numeroSerie,
      clavePatron: dto.clavePatron,
      accesorios: dto.accesorios,
      fallaReportada: dto.fallaReportada,
      notaInterna: dto.notaInterna,
      montoEstimado: Number(dto.montoEstimado ?? 0),
      montoEstimadoMoneda: dto.montoEstimadoMoneda ?? Moneda.USD,
      tecnicoId: dto.tecnicoId,
      abonoInicial: abono,
      montoPagado: abono,
      estado: EstadoServicio.RECIBIDO,
      costoManoObra: 0,
      costoRepuestos: 0,
      total: 0,
    });

    const saved = await this.dataSource.transaction(async (manager) => {
      const ordenRepo = manager.getRepository(OrdenServicio);
      const orden = ordenRepo.create({
        numeroOrden,
        clienteNombre: dto.clienteNombre,
        clienteCedula: dto.clienteCedula,
        clienteTelefono: dto.clienteTelefono,
        tipoEquipo: dto.tipoEquipo,
        marcaModelo: dto.marcaModelo,
        numeroSerie: dto.numeroSerie,
        clavePatron: dto.clavePatron,
        accesorios: dto.accesorios,
        fallaReportada: dto.fallaReportada,
        notaInterna: dto.notaInterna,
        montoEstimado: Number(dto.montoEstimado ?? 0),
        montoEstimadoMoneda: dto.montoEstimadoMoneda ?? Moneda.USD,
        tecnicoId: dto.tecnicoId,
        abonoInicial: abono,
        montoPagado: abono,
        estado: EstadoServicio.RECIBIDO,
        costoManoObra: 0,
        costoRepuestos: 0,
        total: 0,
      });
      const created = await ordenRepo.save(orden);

      // Register initial deposit cash movement inside the same transaction.
      // The session is locked pessimistically inside registrarMovimiento.
      if (abono > 0 && usuarioId) {
        const sesionRepo = manager.getRepository(SesionCaja);
        const sesion = await sesionRepo.findOne({
          // Caja única compartida: no se filtra por usuario.
          where: { estado: EstadoCaja.ABIERTA },
          order: { fechaApertura: 'DESC' },
          lock: { mode: 'pessimistic_write' },
        });
        if (!sesion) {
          throw new BadRequestException(
            'No hay caja abierta. Solicita la apertura antes de registrar un abono.',
          );
        }
        await this.cajaService.registrarMovimiento(
          {
            sesionCajaId: sesion.id,
            usuarioId,
            tipo: 'INGRESO',
            monto: abono,
            moneda: monedaAbono,
            concepto: `Abono inicial orden ${created.numeroOrden}`,
            referenciaId: created.id,
            servicioId: created.id,
            metodoPago: MetodoPago.EFECTIVO,
            tipoMovimiento: TipoMovimiento.INGRESO_SERVICIO,
          },
          manager,
        );
      }

      return created;
    });

    return this.findOne(saved.id);
  }

  async update(id: string, dto: UpdateOrdenDto): Promise<OrdenServicio> {
    const orden = await this.findOne(id);

    if (orden.estado === EstadoServicio.ENTREGADO || orden.estado === EstadoServicio.CANCELADO) {
      throw new BadRequestException(
        `No se puede modificar una orden en estado ${orden.estado}`,
      );
    }
    if (
      dto.estado === EstadoServicio.ENTREGADO ||
      dto.estado === EstadoServicio.CANCELADO
    ) {
      throw new BadRequestException(
        'Usa la acción de entrega o cancelación para cerrar la orden.',
      );
    }

    const monedaActual = this.monedaServicio(orden);
    const monedaNueva =
      dto.monedaCobro ??
      orden.monedaCobro ??
      dto.montoEstimadoMoneda ??
      orden.montoEstimadoMoneda ??
      Moneda.USD;
    const montoPagadoActual = Math.max(
      Number(orden.montoPagado ?? 0),
      Number(orden.abonoInicial ?? 0),
    );
    if (montoPagadoActual > 0 && monedaNueva !== monedaActual) {
      throw new BadRequestException(
        `No se puede cambiar la moneda de la orden después de recibir pagos (${monedaActual}).`,
      );
    }

    if (dto.clienteNombre !== undefined) orden.clienteNombre = dto.clienteNombre;
    if (dto.clienteCedula !== undefined) orden.clienteCedula = dto.clienteCedula as string;
    if (dto.clienteTelefono !== undefined) orden.clienteTelefono = dto.clienteTelefono;
    if (dto.tipoEquipo !== undefined) orden.tipoEquipo = dto.tipoEquipo;
    if (dto.marcaModelo !== undefined) orden.marcaModelo = dto.marcaModelo as string;
    if (dto.numeroSerie !== undefined) orden.numeroSerie = dto.numeroSerie as string;
    if (dto.clavePatron !== undefined) orden.clavePatron = dto.clavePatron as string;
    if (dto.accesorios !== undefined) orden.accesorios = dto.accesorios as string;
    if (dto.fallaReportada !== undefined) orden.fallaReportada = dto.fallaReportada;
    if (dto.notaInterna !== undefined) orden.notaInterna = dto.notaInterna;
    if (dto.diagnosticoTecnico !== undefined) orden.diagnosticoTecnico = dto.diagnosticoTecnico;
    if (dto.montoEstimado !== undefined) orden.montoEstimado = dto.montoEstimado;
    if (dto.montoEstimadoMoneda !== undefined) orden.montoEstimadoMoneda = dto.montoEstimadoMoneda;
    if (dto.estado !== undefined) orden.estado = dto.estado;
    if (dto.tecnicoId !== undefined) orden.tecnicoId = dto.tecnicoId as string;
    if (dto.costoManoObra !== undefined) orden.costoManoObra = dto.costoManoObra;
    if (dto.costoRepuestos !== undefined) orden.costoRepuestos = dto.costoRepuestos;
    if (dto.monedaCobro !== undefined) orden.monedaCobro = dto.monedaCobro;

    // Recalculate total, unless an explicit total (precio final de cobro) was provided.
    if (dto.total !== undefined) {
      orden.total = Number(dto.total);
    } else {
      orden.total = Number(orden.costoManoObra) + Number(orden.costoRepuestos);
    }
    if (orden.total > 0 && montoPagadoActual > orden.total) {
      throw new BadRequestException(
        'El total de la orden no puede ser inferior al monto ya abonado.',
      );
    }

    return this.ordenRepository.save(orden);
  }

  async addRepuesto(ordenId: string, dto: AddRepuestoDto): Promise<OrdenServicio> {
    const orden = await this.findOne(ordenId);

    if (orden.estado === EstadoServicio.ENTREGADO || orden.estado === EstadoServicio.CANCELADO) {
      throw new BadRequestException(
        `No se pueden agregar repuestos a una orden en estado ${orden.estado}`,
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const productoRepo = manager.getRepository(Producto);
      const repuestoRepo = manager.getRepository(ServicioRepuesto);
      const ordenRepo = manager.getRepository(OrdenServicio);

      const producto = await productoRepo.findOne({ where: { id: dto.productoId } });
      if (!producto) {
        throw new NotFoundException(`Producto ${dto.productoId} no encontrado`);
      }
      if (producto.stockActual < dto.cantidad) {
        throw new BadRequestException(
          `Stock insuficiente para "${producto.nombre}". Disponible: ${producto.stockActual}`,
        );
      }

      const precioUnitario =
        dto.precioUnitario !== undefined
          ? Number(dto.precioUnitario)
          : Number(producto.precioVenta);

      const repuesto = repuestoRepo.create({
        ordenServicioId: ordenId,
        productoId: producto.id,
        cantidad: dto.cantidad,
        precioUnitario,
      });
      await repuestoRepo.save(repuesto);

      // Decrement stock
      producto.stockActual -= dto.cantidad;
      await productoRepo.save(producto);

      // Update order costs
      const current = await ordenRepo.findOne({ where: { id: ordenId } });
      if (!current) throw new NotFoundException(`Orden ${ordenId} no encontrada`);

      current.costoRepuestos =
        Number(current.costoRepuestos) + precioUnitario * dto.cantidad;
      current.total = Number(current.costoManoObra) + Number(current.costoRepuestos);
      await ordenRepo.save(current);

      return current;
    }).then((o) => this.findOne(o.id));
  }

  async entregar(
    id: string,
    usuarioId: string,
    params?: { montoCobrado?: number; moneda?: Moneda; metodoPago?: MetodoPago },
  ): Promise<OrdenServicio> {
    const orden = await this.findOne(id);

    if (orden.estado === EstadoServicio.ENTREGADO) {
      throw new BadRequestException('La orden ya fue entregada');
    }
    if (orden.estado === EstadoServicio.CANCELADO) {
      throw new BadRequestException('No se puede entregar una orden cancelada');
    }

    // Charge remaining balance to cash if provided / calculated
    const montoPagadoActual = Math.max(
      Number(orden.montoPagado ?? 0),
      Number(orden.abonoInicial ?? 0),
    );
    const saldo =
      params && params.montoCobrado !== undefined
        ? Number(params.montoCobrado)
        : Math.max(0, Number(orden.total) - montoPagadoActual);
    if (!Number.isFinite(saldo) || saldo < 0) {
      throw new BadRequestException('El monto a cobrar debe ser un valor válido no negativo.');
    }
    const pendiente = Math.max(0, Number(orden.total) - montoPagadoActual);
    if (Number(orden.total) > 0 && saldo > pendiente) {
      throw new BadRequestException(
        `El monto a cobrar excede el saldo pendiente (${pendiente.toFixed(2)} ${this.monedaServicio(orden)}).`,
      );
    }
    const moneda = params?.moneda ?? this.monedaServicio(orden);
    this.validarMonedaServicio(orden, moneda);
    const metodoPago = params?.metodoPago ?? MetodoPago.EFECTIVO;

    // ---------- TRANSACTIONAL: update order state + cash movement ----------
    await this.dataSource.transaction(async (manager) => {
      const ordenRepo = manager.getRepository(OrdenServicio);

      // Lock the row to prevent race conditions
      await ordenRepo
        .createQueryBuilder()
        .update()
        .set({
          estado: EstadoServicio.ENTREGADO,
          montoPagado: montoPagadoActual + saldo,
          abonoInicial: montoPagadoActual + saldo,
          monedaCobro: moneda,
          metodoPagoCobro: metodoPago,
        })
        .where('id = :id', { id })
        .execute();

      if (saldo > 0 && usuarioId) {
        const sesionRepo = manager.getRepository(SesionCaja);
        const sesion = await sesionRepo.findOne({
          // Caja única compartida: no se filtra por usuario.
          where: { estado: EstadoCaja.ABIERTA },
          order: { fechaApertura: 'DESC' },
          lock: { mode: 'pessimistic_write' },
        });
        if (!sesion) {
          throw new BadRequestException(
            'No hay caja abierta. Solicita la apertura antes de cobrar la orden.',
          );
        }
        await this.cajaService.registrarMovimiento(
          {
            sesionCajaId: sesion.id,
            usuarioId,
            tipo: 'INGRESO',
            monto: saldo,
            moneda,
            concepto: `Cobro final orden ${this.descripcionEquipo(orden)}`,
            referenciaId: orden.id,
            servicioId: orden.id,
            metodoPago,
            tipoMovimiento: TipoMovimiento.INGRESO_SERVICIO,
          },
          manager,
        );
      }
    });
    // ------------------------------------------------------------------

    return this.findOne(id);
  }

  async registrarAbono(
    id: string,
    usuarioId: string,
    dto: RegistrarAbonoDto,
  ): Promise<OrdenServicio> {
    const orden = await this.findOne(id);

    if (orden.estado === EstadoServicio.ENTREGADO) {
      throw new BadRequestException('La orden ya fue entregada');
    }
    if (orden.estado === EstadoServicio.CANCELADO) {
      throw new BadRequestException('No se puede abonar a una orden cancelada');
    }

    this.validarMonedaServicio(orden, dto.moneda);

    const monto = Number(dto.monto);
    const nuevoAbono =
      Math.max(Number(orden.montoPagado ?? 0), Number(orden.abonoInicial ?? 0)) +
      monto;

    // Solo limitar el abono al total cuando la orden ya tiene un precio definido (> 0).
    // Órdenes de "solo revisión" quedan con total 0 hasta que se avisa el precio al cliente;
    // en ese caso se permite abonar sin tope y el precio se fija al completar/entregar.
    if (Number(orden.total) > 0 && nuevoAbono > Number(orden.total)) {
      throw new BadRequestException(
        `El abono excede el total de la orden (${orden.total}). Pendiente: ${Math.max(0, Number(orden.total) - Number(orden.abonoInicial))}`,
      );
    }

    // ---------- TRANSACTIONAL: update order abono + cash movement ----------
    await this.dataSource.transaction(async (manager) => {
      const ordenRepo = manager.getRepository(OrdenServicio);
      await ordenRepo
        .createQueryBuilder()
        .update()
        .set({ abonoInicial: nuevoAbono, montoPagado: nuevoAbono })
        .where('id = :id', { id })
        .execute();

      if (usuarioId) {
        const sesionRepo = manager.getRepository(SesionCaja);
        const sesion = await sesionRepo.findOne({
          // Caja única compartida: no se filtra por usuario.
          where: { estado: EstadoCaja.ABIERTA },
          order: { fechaApertura: 'DESC' },
          lock: { mode: 'pessimistic_write' },
        });
        if (!sesion) {
          throw new BadRequestException(
            'No hay caja abierta. Solicita la apertura antes de registrar un abono.',
          );
        }
        await this.cajaService.registrarMovimiento(
          {
            sesionCajaId: sesion.id,
            usuarioId,
            tipo: 'INGRESO',
            monto,
            moneda: dto.moneda,
            concepto: `Abono orden ${this.descripcionEquipo(orden)}`,
            referenciaId: orden.id,
            servicioId: orden.id,
            metodoPago: dto.metodoPago,
            tipoMovimiento: TipoMovimiento.INGRESO_SERVICIO,
          },
          manager,
        );
      }
    });
    // ------------------------------------------------------------------

    return this.findOne(id);
  }

  async cancelar(id: string): Promise<OrdenServicio> {
    const orden = await this.findOne(id);
    if (orden.estado === EstadoServicio.ENTREGADO) {
      throw new BadRequestException('No se puede cancelar una orden ya entregada');
    }
    if (orden.estado === EstadoServicio.CANCELADO) {
      throw new BadRequestException('La orden ya está cancelada');
    }
    orden.estado = EstadoServicio.CANCELADO;
    return this.ordenRepository.save(orden);
  }
}

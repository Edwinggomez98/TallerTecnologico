import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Venta } from '../entities/venta.entity';
import { VentaDetalle } from '../entities/venta-detalle.entity';
import { Producto } from '../entities/producto.entity';
import { ProductoSerie } from '../entities/producto-serie.entity';
import { CreateVentaDto } from './dto/create-venta.dto';
import { CajaService } from '../caja/caja.service';
import { TipoMovimiento, Moneda, MetodoPago } from '../entities/enums';
import { Usuario } from '../entities/usuario.entity';

@Injectable()
export class VentasService {
  constructor(
    @InjectRepository(Venta)
    private readonly ventaRepository: Repository<Venta>,
    private readonly cajaService: CajaService,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(query?: {
    usuarioId?: string;
    sesionCajaId?: string;
    limit?: number;
    from?: string;
    to?: string;
  }): Promise<Venta[]> {
    const qb = this.ventaRepository
      .createQueryBuilder('v')
      .leftJoinAndSelect('v.detalles', 'detalles')
      .leftJoinAndSelect('detalles.producto', 'producto')
      .leftJoinAndSelect('v.usuario', 'usuario')
      .orderBy('v.createdAt', 'DESC')
      .take(query?.limit ?? 50);

    if (query?.usuarioId) {
      qb.andWhere('v.usuario_id = :usuarioId', { usuarioId: query.usuarioId });
    }
    if (query?.sesionCajaId) {
      qb.andWhere('v.sesion_caja_id = :sesionCajaId', {
        sesionCajaId: query.sesionCajaId,
      });
    }
    if (query?.from) {
      qb.andWhere('v.created_at >= :from', { from: query.from });
    }
    if (query?.to) {
      qb.andWhere('v.created_at <= :to', { to: query.to });
    }

    return qb.getMany();
  }

  async findOne(id: string): Promise<Venta> {
    const venta = await this.ventaRepository.findOne({
      where: { id },
      relations: ['detalles', 'detalles.producto', 'usuario', 'sesionCaja'],
    });
    if (!venta) {
      throw new NotFoundException(`Venta ${id} no encontrada`);
    }
    return venta;
  }

  async create(usuarioId: string, dto: CreateVentaDto): Promise<Venta> {
    let sesionCajaId = dto.sesionCajaId;
    if (!sesionCajaId) {
      // Caja única compartida: la venta se registra en la caja abierta,
      // sin importar qué usuario la haya abierto.
      const activa = await this.cajaService.getSesionActiva();
      if (!activa) {
        throw new BadRequestException(
          'No hay caja abierta. Solicita la apertura antes de registrar una venta.',
        );
      }
      sesionCajaId = activa.id;
    } else {
      const sesion = await this.cajaService.findSesion(sesionCajaId);
      if (sesion.estado !== 'ABIERTA') {
        throw new BadRequestException('La sesión de caja indicada no está abierta');
      }
    }

    // ---------- TRANSACTIONAL: venta + detalle + stock + movimiento de caja ----------
    const savedVenta = await this.dataSource.transaction(async (manager) => {
      const productoRepo = manager.getRepository(Producto);
      const serieRepo = manager.getRepository(ProductoSerie);
      const ventaRepo = manager.getRepository(Venta);
      const detalleRepo = manager.getRepository(VentaDetalle);

      let subtotal = 0;
      // Moneda de la venta (por defecto USD). Se resuelve antes del loop para poder usarla en validaciones.
      const moneda = (dto.moneda as Moneda) ?? Moneda.USD;
      const lineas: Array<{
        producto: Producto;
        cantidad: number;
        precioUnitario: number;
        lineSubtotal: number;
        numerosSerie?: string[];
      }> = [];

      // Cargar en bloque todos los productos involucrados (evita N+1)
      const productoIds = [...new Set(dto.detalles.map((d) => d.productoId))];
      const productos = productoIds.length
        ? await productoRepo.findBy({ id: In(productoIds) })
        : [];
      const productoPorId = new Map(productos.map((p) => [p.id, p]));

      // Demanda total por producto: un mismo producto puede venir en varias líneas.
      const demandaPorProducto = new Map<string, number>();

      for (const item of dto.detalles) {
        const producto = productoPorId.get(item.productoId);
        if (!producto) {
          throw new NotFoundException(`Producto ${item.productoId} no encontrado`);
        }

        demandaPorProducto.set(
          producto.id,
          (demandaPorProducto.get(producto.id) ?? 0) + item.cantidad,
        );

        if (producto.requiereSerie) {
          const series = item.numerosSerie ?? [];
          if (series.length !== item.cantidad) {
            throw new BadRequestException(
              `El producto "${producto.nombre}" requiere serie. Debes enviar ${item.cantidad} número(s) de serie.`,
            );
          }
        }

        const precioUnitario =
          item.precioUnitario !== undefined
            ? Number(item.precioUnitario)
            : Number(producto.precioVenta);

        // Validar que el precio de venta no sea menor al costo
        const costoUnitario = Number(producto.precioCosto);
        if (precioUnitario < costoUnitario) {
          throw new BadRequestException(
            `El precio de venta (${precioUnitario}) no puede ser menor al costo unitario (${costoUnitario}) del producto "${producto.nombre}"`,
          );
        }

        const lineSubtotal = precioUnitario * item.cantidad;
        subtotal += lineSubtotal;

        lineas.push({
          producto,
          cantidad: item.cantidad,
          precioUnitario,
          lineSubtotal,
          numerosSerie: item.numerosSerie,
        });
      }

      // Validar stock contra la demanda agregada por producto (evita sobreventa
      // cuando el mismo producto aparece repetido en varias líneas).
      for (const [productoId, demanda] of demandaPorProducto) {
        const producto = productoPorId.get(productoId)!;
        if (producto.stockActual < demanda) {
          throw new BadRequestException(
            `Stock insuficiente para "${producto.nombre}". Disponible: ${producto.stockActual}, solicitado: ${demanda}`,
          );
        }
      }

      // Validar y reservar todas las series en bloque, con lock pesimista.
      const productosConSerie = lineas
        .filter((l) => l.producto.requiereSerie)
        .map((l) => l.producto.id);
      const numerosSerieRequeridos = lineas
        .filter((l) => l.producto.requiereSerie)
        .flatMap((l) => l.numerosSerie ?? []);

      let seriesVendidas: ProductoSerie[] = [];
      if (numerosSerieRequeridos.length) {
        const seriesEncontradas = await serieRepo.find({
          where: {
            productoId: In([...new Set(productosConSerie)]),
            numeroSerie: In([...new Set(numerosSerieRequeridos)]),
            estado: 'DISPONIBLE',
          },
          lock: { mode: 'pessimistic_write' },
        });
        const seriePorClave = new Map(
          seriesEncontradas.map((s) => [`${s.productoId}::${s.numeroSerie}`, s]),
        );

        seriesVendidas = [];
        for (const linea of lineas) {
          if (!linea.producto.requiereSerie) continue;
          for (const num of linea.numerosSerie ?? []) {
            const serie = seriePorClave.get(`${linea.producto.id}::${num}`);
            if (!serie) {
              throw new BadRequestException(
                `Serie "${num}" no disponible para el producto "${linea.producto.nombre}"`,
              );
            }
            seriesVendidas.push(serie);
          }
        }
      }

      const descuento = Number(dto.descuento ?? 0);
      if (descuento > subtotal) {
        throw new BadRequestException('El descuento no puede ser mayor al subtotal');
      }
      const total = subtotal - descuento;

      const now = new Date();
      const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');

      // Obtener el último secuencial del día para evitar race conditions
      const last = await ventaRepo
        .createQueryBuilder('v')
        .select('v.numeroTicket', 'num')
        .where('v.numeroTicket LIKE :prefix', { prefix: `V-${datePart}-%` })
        .orderBy('v.numeroTicket', 'DESC')
        .limit(1)
        .getRawOne<{ num: string }>();

      let seq = 1;
      if (last?.num) {
        const parts = last.num.split('-');
        seq = parseInt(parts[parts.length - 1], 10) + 1;
      }
      const numeroTicket = `V-${datePart}-${String(seq).padStart(4, '0')}`;

      const metodoPago = (dto.metodoPago as MetodoPago) ?? MetodoPago.EFECTIVO;

      const venta = ventaRepo.create({
        numeroTicket,
        sesionCajaId,
        usuarioId,
        clienteNombre: dto.clienteNombre ?? 'Cliente General',
        clienteCedula: dto.clienteCedula ?? null,
        clienteTelefono: dto.clienteTelefono ?? null,
        moneda,
        subtotal,
        descuento,
        total,
        metodoPago,
      });
      const created = await ventaRepo.save(venta);

      // Insertar todos los detalles en una sola sentencia
      if (lineas.length) {
        await detalleRepo.save(
          lineas.map((linea) =>
            detalleRepo.create({
              ventaId: created.id,
              productoId: linea.producto.id,
              cantidad: linea.cantidad,
              precioUnitario: linea.precioUnitario,
              subtotal: linea.lineSubtotal,
            }),
          ),
        );
      }

      // Descontar stock con operaciones atómicas (una por producto, demanda agregada)
      for (const [productoId, demanda] of demandaPorProducto) {
        await productoRepo.decrement({ id: productoId }, 'stockActual', demanda);
      }

      // Marcar todas las series como vendidas en una sola sentencia
      if (seriesVendidas.length) {
        await serieRepo.update(
          seriesVendidas.map((s) => s.id),
          { estado: 'VENDIDO' },
        );
      }

      // ---- Cash movement INSIDE the transaction (single entry point) ----
      await this.cajaService.registrarMovimiento(
        {
          sesionCajaId,
          usuarioId,
          tipo: 'INGRESO',
          monto: total,
          moneda,
          concepto: `Venta ${numeroTicket}`,
          referenciaId: created.id,
          metodoPago,
          tipoMovimiento: TipoMovimiento.INGRESO_VENTA,
        },
        manager,
      );

      return created;
    });
    // ------------------------------------------------------------------

    return this.findOne(savedVenta.id);
  }
}

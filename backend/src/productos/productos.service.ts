import { randomUUID } from 'crypto';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike } from 'typeorm';
import { Producto } from '../entities/producto.entity';
import { ProductoSerie } from '../entities/producto-serie.entity';
import { CreateProductoDto, CreateProductoSerieDto } from './dto/create-producto.dto';
import { UpdateProductoDto } from './dto/update-producto.dto';
import { BulkCreateProductoDto, BulkCreateResultDto } from './dto/bulk-create-producto.dto';

@Injectable()
export class ProductosService {
  constructor(
    @InjectRepository(Producto)
    private readonly productoRepository: Repository<Producto>,
    @InjectRepository(ProductoSerie)
    private readonly serieRepository: Repository<ProductoSerie>,
  ) {}

  async findAll(query?: {
    search?: string;
    categoriaId?: number;
    stockBajo?: boolean;
  }): Promise<Producto[]> {
    const where: Record<string, unknown> = {};

    if (query?.categoriaId) {
      where.categoriaId = query.categoriaId;
    }

    if (query?.stockBajo) {
      // stock_actual <= stock_minimo handled via query builder below
      const qb = this.productoRepository
        .createQueryBuilder('p')
        .leftJoinAndSelect('p.categoria', 'categoria')
        .where('p.stock_actual <= p.stock_minimo');

      if (query?.search) {
        qb.andWhere('(p.nombre ILIKE :search OR p.codigo_barras ILIKE :search)', {
          search: `%${query.search}%`,
        });
      }
      if (query?.categoriaId) {
        qb.andWhere('p.categoria_id = :categoriaId', { categoriaId: query.categoriaId });
      }

      return qb.orderBy('p.nombre', 'ASC').getMany();
    }

    if (query?.search) {
      return this.productoRepository.find({
        where: [
          { ...where, nombre: ILike(`%${query.search}%`) },
          { ...where, codigoBarras: ILike(`%${query.search}%`) },
        ],
        relations: ['categoria'],
        order: { nombre: 'ASC' },
      });
    }

    return this.productoRepository.find({
      where,
      relations: ['categoria'],
      order: { nombre: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Producto> {
    const producto = await this.productoRepository.findOne({
      where: { id },
      relations: ['categoria', 'series'],
    });
    if (!producto) {
      throw new NotFoundException(`Producto ${id} no encontrado`);
    }
    return producto;
  }

  async findByBarcode(codigoBarras: string): Promise<Producto> {
    const producto = await this.productoRepository.findOne({
      where: { codigoBarras },
      relations: ['categoria'],
    });
    if (!producto) {
      throw new NotFoundException(`Producto con código ${codigoBarras} no encontrado`);
    }
    return producto;
  }

  async create(dto: CreateProductoDto): Promise<Producto> {
    const codigoBarras = dto.codigoBarras?.trim() || this.generarCodigoBarras();

    const existing = await this.productoRepository.findOne({
      where: { codigoBarras },
    });
    if (existing) {
      throw new ConflictException(`El código de barras ${codigoBarras} ya está registrado`);
    }

    const producto = this.productoRepository.create({
      codigoBarras,
      nombre: dto.nombre,
      descripcion: dto.descripcion,
      categoriaId: dto.categoriaId,
      precioCosto: dto.precioCosto,
      precioVenta: dto.precioVenta,
      stockActual: dto.stockActual ?? 0,
      stockMinimo: dto.stockMinimo ?? 2,
      requiereSerie: dto.requiereSerie ?? false,
    });

    return this.productoRepository.save(producto);
  }

  /** Genera un código de barras interno único cuando no se provee uno */
  private generarCodigoBarras(): string {
    return `SIN-${randomUUID().slice(0, 8).toUpperCase()}`;
  }

  async update(id: string, dto: UpdateProductoDto): Promise<Producto> {
    const producto = await this.findOne(id);

    if (dto.codigoBarras !== undefined && dto.codigoBarras !== producto.codigoBarras) {
      const existing = await this.productoRepository.findOne({
        where: { codigoBarras: dto.codigoBarras },
      });
      if (existing) {
        throw new ConflictException(`El código de barras ${dto.codigoBarras} ya está registrado`);
      }
      producto.codigoBarras = dto.codigoBarras;
    }

    if (dto.nombre !== undefined) producto.nombre = dto.nombre;
    if (dto.descripcion !== undefined) producto.descripcion = dto.descripcion;
    if (dto.categoriaId !== undefined) producto.categoriaId = dto.categoriaId as number;
    if (dto.precioCosto !== undefined) producto.precioCosto = dto.precioCosto;
    if (dto.precioVenta !== undefined) producto.precioVenta = dto.precioVenta;
    if (dto.stockActual !== undefined) producto.stockActual = dto.stockActual;
    if (dto.stockMinimo !== undefined) producto.stockMinimo = dto.stockMinimo;
    if (dto.requiereSerie !== undefined) producto.requiereSerie = dto.requiereSerie;

    return this.productoRepository.save(producto);
  }

  async adjustStock(id: string, delta: number): Promise<Producto> {
    const producto = await this.findOne(id);
    const nuevoStock = producto.stockActual + delta;
    if (nuevoStock < 0) {
      throw new BadRequestException(
        `Stock insuficiente para "${producto.nombre}". Disponible: ${producto.stockActual}`,
      );
    }
    producto.stockActual = nuevoStock;
    return this.productoRepository.save(producto);
  }

  async remove(id: string): Promise<{ message: string }> {
    const producto = await this.findOne(id);
    await this.productoRepository.remove(producto);
    return { message: `Producto "${producto.nombre}" eliminado` };
  }

  // ── Series ──────────────────────────────────────────────

  async addSerie(dto: CreateProductoSerieDto): Promise<ProductoSerie> {
    const producto = await this.findOne(dto.productoId);

    if (!producto.requiereSerie) {
      throw new BadRequestException(`El producto "${producto.nombre}" no requiere serie`);
    }

    const existing = await this.serieRepository.findOne({
      where: { numeroSerie: dto.numeroSerie },
    });
    if (existing) {
      throw new ConflictException(`El número de serie ${dto.numeroSerie} ya está registrado`);
    }

    const serie = this.serieRepository.create({
      productoId: dto.productoId,
      numeroSerie: dto.numeroSerie,
      estado: 'DISPONIBLE',
    });

    const saved = await this.serieRepository.save(serie);

    // Increment stock when a available series unit is added
    producto.stockActual += 1;
    await this.productoRepository.save(producto);

    return saved;
  }

  async listSeries(productoId: string, estado?: string): Promise<ProductoSerie[]> {
    await this.findOne(productoId);
    const where: Record<string, unknown> = { productoId };
    if (estado) where.estado = estado;
    return this.serieRepository.find({ where, order: { createdAt: 'DESC' } });
  }

  async updateSerieEstado(serieId: string, estado: string): Promise<ProductoSerie> {
    const serie = await this.serieRepository.findOne({ where: { id: serieId } });
    if (!serie) {
      throw new NotFoundException(`Serie ${serieId} no encontrada`);
    }
    const allowed = ['DISPONIBLE', 'VENDIDO', 'EN_REPARACION'];
    if (!allowed.includes(estado)) {
      throw new BadRequestException(`Estado inválido. Permitidos: ${allowed.join(', ')}`);
    }
    serie.estado = estado;
    return this.serieRepository.save(serie);
  }

  /**
   * Crea múltiples productos en lote.
   * Valida cada uno individualmente y reporta éxitos/fallos.
   * No usa transacción para permitir importaciones parciales.
   */
  async bulkCreate(dto: BulkCreateProductoDto): Promise<BulkCreateResultDto> {
    const resultado: BulkCreateResultDto = {
      creados: 0,
      errores: [],
    };

    for (let i = 0; i < dto.productos.length; i++) {
      const productoDto = dto.productos[i];
      try {
        // Reutilizar la lógica de create existente
        await this.create(productoDto);
        resultado.creados++;
      } catch (error) {
        resultado.errores.push({
          indice: i,
          producto: productoDto,
          error: error instanceof Error ? error.message : 'Error desconocido',
        });
      }
    }

    return resultado;
  }
}

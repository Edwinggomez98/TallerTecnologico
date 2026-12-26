import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Producto } from '../entities/producto.entity';
import { OrdenServicio } from '../entities/orden-servicio.entity';
import { Deuda } from '../entities/deuda.entity';
import { RolUsuario, isAdminRole } from '../entities/enums';

/** Item de producto devuelto por la búsqueda global. */
export interface BusquedaProducto {
  id: string;
  nombre: string;
  codigoBarras: string | null;
  stockActual: number;
}

/** Item de orden de servicio devuelto por la búsqueda global. */
export interface BusquedaOrden {
  id: string;
  numeroOrden: string;
  clienteNombre: string;
  estado: string;
  tipoEquipo: string;
  marcaModelo: string | null;
}

/** Item de deuda devuelto por la búsqueda global. */
export interface BusquedaDeuda {
  id: string;
  contraparte: string;
  monto: number;
  moneda: string;
  saldada: boolean;
}

export interface BusquedaResultado {
  productos: BusquedaProducto[];
  ordenes: BusquedaOrden[];
  deudas: BusquedaDeuda[];
}

/**
 * Búsqueda global del header.
 *
 * Una sola consulta por término (en lugar de golpear tres endpoints) y
 * respeta el rol del usuario: las deudas solo se exponen a Admin/Cajero,
 * igual que en `GET /deudas`.
 */
@Injectable()
export class BusquedaService {
  constructor(
    @InjectRepository(Producto)
    private readonly productoRepository: Repository<Producto>,
    @InjectRepository(OrdenServicio)
    private readonly ordenRepository: Repository<OrdenServicio>,
    @InjectRepository(Deuda)
    private readonly deudaRepository: Repository<Deuda>,
  ) {}

  async buscar(q: string, limit: number, rol: number): Promise<BusquedaResultado> {
    const term = q.trim();
    const pattern = `%${this.escaparLike(term)}%`;

    const productosPromise = this.productoRepository
      .createQueryBuilder('p')
      .select(['p.id', 'p.nombre', 'p.codigoBarras', 'p.stockActual'])
      .where(
        "(p.nombre ILIKE :pattern ESCAPE '\\' OR p.codigo_barras ILIKE :pattern ESCAPE '\\')",
        { pattern },
      )
      .orderBy('p.nombre', 'ASC')
      .take(limit)
      .getMany();

    const ordenesPromise = this.ordenRepository
      .createQueryBuilder('o')
      .select([
        'o.id',
        'o.numeroOrden',
        'o.clienteNombre',
        'o.estado',
        'o.tipoEquipo',
        'o.marcaModelo',
      ])
      .where(
        `(o.numero_orden ILIKE :pattern ESCAPE '\\'
          OR o.cliente_nombre ILIKE :pattern ESCAPE '\\'
          OR o.cliente_cedula ILIKE :pattern ESCAPE '\\'
          OR o.marca_modelo ILIKE :pattern ESCAPE '\\'
          OR o.numero_serie ILIKE :pattern ESCAPE '\\'
          OR o.tipo_equipo ILIKE :pattern ESCAPE '\\')`,
        { pattern },
      )
      .orderBy('o.createdAt', 'DESC')
      .take(limit)
      .getMany();

    const puedeVerDeudas = isAdminRole(rol) || rol === RolUsuario.CAJERO;
    const deudasPromise: Promise<Deuda[]> = puedeVerDeudas
      ? this.deudaRepository
          .createQueryBuilder('d')
          .select(['d.id', 'd.contraparte', 'd.monto', 'd.moneda', 'd.saldada'])
          .where("d.contraparte ILIKE :pattern ESCAPE '\\'", { pattern })
          .orderBy('d.saldada', 'ASC')
          .addOrderBy('d.fecha', 'DESC')
          .take(limit)
          .getMany()
      : Promise.resolve([] as Deuda[]);

    const [productos, ordenes, deudas] = await Promise.all([
      productosPromise,
      ordenesPromise,
      deudasPromise,
    ]);

    return {
      productos: productos.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        codigoBarras: p.codigoBarras,
        stockActual: p.stockActual,
      })),
      ordenes: ordenes.map((o) => ({
        id: o.id,
        numeroOrden: o.numeroOrden,
        clienteNombre: o.clienteNombre,
        estado: o.estado,
        tipoEquipo: o.tipoEquipo,
        marcaModelo: o.marcaModelo,
      })),
      deudas: deudas.map((d) => ({
        id: d.id,
        contraparte: d.contraparte,
        monto: Number(d.monto),
        moneda: d.moneda,
        saldada: d.saldada,
      })),
    };
  }

  /** Escapa los comodines de ILIKE para que el texto se busque literal. */
  private escaparLike(value: string): string {
    return value.replace(/[\\%_]/g, (match) => `\\${match}`);
  }
}

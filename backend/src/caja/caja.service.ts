import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  FindOneOptions,
  IsNull,
  LessThanOrEqual,
  Not,
  Repository,
} from 'typeorm';
import { SesionCaja } from '../entities/sesion-caja.entity';
import { MovimientoCaja } from '../entities/movimiento-caja.entity';
import { FondoReservaCaja } from '../entities/fondo-reserva-caja.entity';
import { ConfigFondoReserva } from '../entities/config-fondo-reserva.entity';
import { Deuda } from '../entities/deuda.entity';
import { EstadoCaja, TipoMovimiento, Moneda, MetodoPago, TipoDeuda, DireccionMovimiento, direccionDesdeTipo } from '../entities/enums';
import { AbrirCajaDto } from './dto/abrir-caja.dto';
import { CerrarCajaDto } from './dto/cerrar-caja.dto';
import { CrearMovimientoDto } from './dto/crear-movimiento.dto';
import { RegistrarMovimientoParams } from './dto/registrar-movimiento.params';
import { ReportePorFechaQueryDto, PeriodoCaja } from './dto/reporte-por-fecha.dto';
import { ActualizarConfigFondoReservaDto } from './dto/config-fondo-reserva.dto';
import { AjusteFondoReservaDto } from './dto/ajuste-fondo-reserva.dto';
import {
  CONCEPTO_FONDO_RESERVA,
  CONCEPTO_THONY,
  CONCEPTOS_DISTRIBUCION_UTILIDAD,
  FiltroMovimientosAgregados,
  MovimientoAgregadoRow,
  TasasCambioService,
  TasasPorUSD,
  buildMovimientosAgregadosQuery,
  esVerdadero,
  sqlConceptoFondoReserva,
  sqlEsSalidaPropietario,
} from '../common';

/** Tipo de saldo por moneda (coincide con las columnas jsonb). */
export interface SaldoPorMoneda {
  moneda: string;
  saldo: number;
}

/** Balance y totales de un día del reporte, por moneda. */
export interface DiaReporteCaja {
  /** Fecha del día en formato YYYY-MM-DD. */
  fecha: string;
  /** Nº de movimientos registrados ese día. */
  totalMovimientos: number;
  /** Saldo con el que inicia el día (= cierre del día anterior). */
  saldoInicio: Record<Moneda, number>;
  /** Suma de entradas del día por moneda. */
  ingresos: Record<Moneda, number>;
  /** Suma de salidas del día por moneda. */
  egresos: Record<Moneda, number>;
  /** saldoInicio + ingresos - egresos. */
  saldoCierre: Record<Moneda, number>;
}

/** Movimiento de caja con su conversión exacta a USD y clasificación de distribución. */
export interface MovimientoConUSD extends MovimientoCaja {
  montoUSD: number;
  esSalidaPropietario: boolean;
  /** Categoría dentro de la distribución de utilidad (solo movimientos clasificados). */
  categoriaDistribucion?: 'thony' | 'fondoReserva';
}

/** Totales de una categoría de distribución (Propietario o Fondo de Reserva). */
export interface DistribucionUtilidadResumen {
  totalUSD: number;
  totalPorMonedaOriginal: Record<Moneda, number>;
}

/** Retiros del fondo de reserva (dinero que vuelve a la caja, no es ingreso). */
export interface RetiroFondoReservaResumen extends DistribucionUtilidadResumen {
  movimientos: MovimientoConUSD[];
}

/** Tasa de cambio usada en el reporte (valor fijo desde env), con su etiqueta. */
export interface TasaCambioUsada {
  moneda: Moneda;
  /** Unidades de la moneda por 1 USD (tasa fija). */
  tasaPorUSD: number;
}

export interface SalidasPropietarioTotales {
  totalUSD: number;
  equivalentes: TasasPorUSD;
  aviso: string;
}

export interface AcumuladoSalidasPropietario extends SalidasPropietarioTotales {
  totalPorMonedaOriginal: Record<Moneda, number>;
}

/** Estructura de respuesta del reporte consolidado multimoneda. */
export interface ReporteConsolidado {
  // Totales globales en USD
  /** Ingresos operativos (excluye retiros del fondo de reserva). */
  totalIngresosUSD: number;
  /** Alias explícito de totalIngresosUSD (ingresos operativos). */
  totalIngresosOperativosUSD: number;
  /** Ingresos de caja (incluye retiros del fondo de reserva). */
  totalIngresosCajaUSD: number;
  totalEgresosOperativosUSD: number; // egresos normales (sin distribución de utilidad)
  /** Distribución total = retiros Propietario + aportes al fondo de reserva. */
  totalSalidasPropietarioUSD: number;
  /** Retiros del propietario (Propietario), sin incluir el fondo de reserva. */
  totalPropietarioUSD: number;
  /** Aportes al fondo de reserva (salen de la caja, pero no son gasto operativo). */
  totalFondoReservaAportesUSD: number;
  /** Retiros del fondo de reserva (vuelven a la caja, no son ingreso operativo). */
  totalFondoReservaRetirosUSD: number;
  saldoNetoUSD: number;              // ingresos de caja - egresos de caja (incluye distribución)
  gananciaNetaNegocioUSD: number;    // ingresos operativos - egresos operativos

  // Desglose de ingresos por moneda original
  ingresosPorMonedaOriginal: Record<Moneda, number>;
  // Desglose de ingresos por moneda en USD
  ingresosPorMonedaUSD: Record<Moneda, number>;

  // Desglose de EGRESOS OPERATIVOS (sin Propietario) por moneda original y en USD
  egresosOperativosPorMonedaOriginal: Record<Moneda, number>;
  egresosOperativosPorMonedaUSD: Record<Moneda, number>;

  // NETO por moneda = ingresos_moneda - egresos_operativos_moneda (en la moneda original)
  netoPorMonedaOriginal: Record<Moneda, number>;
  // NETO por moneda convertido a USD (para validar contra la ganancia neta)
  netoPorMonedaUSD: Record<Moneda, number>;

  // Desglose de distribución de utilidad (Propietario + Fondo de Reserva)
  salidasPropietario: {
    /** Movimientos de distribución de utilidad (solo salidas). */
    movimientos: MovimientoConUSD[];
    /** Total de distribución de utilidad (Propietario + aportes al fondo). */
    totalUSD: number;
    equivalentes: TasasPorUSD;
    aviso: string;
    totalPorMonedaOriginal: Record<Moneda, number>;
    /** Porcentaje de la distribución total sobre los ingresos operativos (0-100). */
    porcentajeSobreIngresos: number;
    /** Solo retiros del propietario. */
    thony: DistribucionUtilidadResumen;
    /** Solo aportes al fondo de reserva. */
    fondoReserva: DistribucionUtilidadResumen;
    /** Retiros del fondo de reserva (vuelven a la caja). */
    fondoReservaRetiros: RetiroFondoReservaResumen;
  };

  // Tasas de cambio usadas (valores fijos desde env)
  tasasUsadas: TasaCambioUsada[];

  // Metadatos del período
  desde: string;
  hasta: string;
  diffDays: number;
  /** Nº real de movimientos considerados en el período. */
  totalMovimientos: number;
}

/** Moneda de referencia para las diferencias de auditoría. */
const MONEDA_BASE = Moneda.USD;
@Injectable()
export class CajaService {
  constructor(
    @InjectRepository(SesionCaja)
    private readonly sesionRepository: Repository<SesionCaja>,
    @InjectRepository(MovimientoCaja)
    private readonly movimientoRepository: Repository<MovimientoCaja>,
    @InjectRepository(FondoReservaCaja)
    private readonly fondoReservaRepository: Repository<FondoReservaCaja>,
    @InjectRepository(ConfigFondoReserva)
    private readonly configFondoReservaRepository: Repository<ConfigFondoReserva>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly tasasCambioService: TasasCambioService,
  ) {}

  /**
   * Obtiene la única sesión de caja abierta (caja compartida).
   *
   * El sistema maneja una sola caja física para todo el negocio, por lo que no
   * se filtra por usuario: todos los cajeros/admins operan sobre la misma
   * sesión y el autor de cada movimiento queda registrado en `usuario_id`.
   */
  async getSesionActiva(): Promise<SesionCaja | null> {
    return this.sesionRepository.findOne({
      where: { estado: EstadoCaja.ABIERTA },
      relations: ['usuario'],
      order: { fechaApertura: 'DESC' },
    });
  }

  async listSesiones(query?: {
    estado?: EstadoCaja;
    usuarioId?: string;
    limit?: number;
  }): Promise<SesionCaja[]> {
    const where: Record<string, unknown> = {};
    if (query?.estado) where.estado = query.estado;
    if (query?.usuarioId) where.usuarioId = query.usuarioId;

    return this.sesionRepository.find({
      where,
      relations: ['usuario'],
      order: { fechaApertura: 'DESC' },
      take: query?.limit ?? 50,
    });
  }

  async findSesion(id: string): Promise<SesionCaja> {
    const sesion = await this.sesionRepository.findOne({
      where: { id },
      relations: ['usuario', 'movimientos'],
    });
    if (!sesion) {
      throw new NotFoundException(`Sesión de caja ${id} no encontrada`);
    }
    return sesion;
  }

  /**
   * Datos mínimos de una sesión (id + usuario) para validar existencia/permisos
   * sin cargar todos sus movimientos. Evita joins pesados en los guards de los
   * controladores.
   */
  async findSesionBasica(id: string): Promise<Pick<SesionCaja, 'id' | 'usuarioId'>> {
    const sesion = await this.sesionRepository.findOne({
      where: { id },
      select: ['id', 'usuarioId'],
    });
    if (!sesion) {
      throw new NotFoundException(`Sesión de caja ${id} no encontrada`);
    }
    return sesion;
  }

  // ============================ Helpers internos ============================

  /** Obtiene la tasa validada configurada en el entorno o su valor seguro por defecto. */
  private getTasa(moneda: Moneda): number {
    return this.tasasCambioService.getTasa(moneda);
  }

  /** Convierte un monto de una moneda a la moneda base (USD). */
  private toBase(moneda: Moneda, monto: number): number {
    return this.tasasCambioService.toUSD(moneda, monto);
  }

  /** Convierte un monto desde la moneda base (USD) a la moneda destino. */
  private fromBase(moneda: Moneda, montoBase: number): number {
    return this.tasasCambioService.fromUSD(moneda, montoBase);
  }

  getTasasCambio(): { tasasPorUSD: TasasPorUSD } {
    return { tasasPorUSD: this.tasasCambioService.getTasas() };
  }

  private esEntrada(movimiento: MovimientoCaja): boolean {
    return (movimiento.direccion ?? direccionDesdeTipo(movimiento.tipo)) ===
      DireccionMovimiento.ENTRADA;
  }

  /** Detecta salidas que son distribución de utilidad (no gasto operativo).
   * Incluye: "thony" (retiros del propietario) y "fondo reserva" (aportes automáticos).
   * La lista de conceptos es compartida con el SQL de reportes agregados, para que
   * ambos caminos clasifiquen igual. */
  private esSalidaDistribucionUtilidad(movimiento: MovimientoCaja): boolean {
    if (this.esEntrada(movimiento) || movimiento.tipo !== TipoMovimiento.EGRESO_MANUAL) {
      return false;
    }
    const conceptoLower = (movimiento.concepto ?? '').toLowerCase();
    return CONCEPTOS_DISTRIBUCION_UTILIDAD.some((concepto) =>
      conceptoLower.includes(concepto),
    );
  }

  /** @deprecated Usar esSalidaDistribucionUtilidad. Mantenido por compatibilidad en getResumen. */
  private esSalidaPropietario(movimiento: MovimientoCaja): boolean {
    return this.esSalidaDistribucionUtilidad(movimiento);
  }

  /** ¿El concepto pertenece al fondo de reserva (aporte o retiro)? */
  private esMovimientoFondoReserva(movimiento: MovimientoCaja): boolean {
    return (movimiento.concepto ?? '')
      .toLowerCase()
      .includes(CONCEPTO_FONDO_RESERVA);
  }

  /**
   * Retiro del fondo de reserva: entra efectivo a la caja, pero NO es un
   * ingreso del negocio (es dinero reservado que se devuelve a la caja).
   */
  private esRetiroFondoReserva(movimiento: MovimientoCaja): boolean {
    return this.esEntrada(movimiento) && this.esMovimientoFondoReserva(movimiento);
  }

  /** Categoría de una salida de distribución de utilidad. */
  private categoriaDistribucion(
    movimiento: MovimientoCaja,
  ): 'thony' | 'fondoReserva' {
    return (movimiento.concepto ?? '')
      .toLowerCase()
      .includes(CONCEPTO_THONY)
      ? 'thony'
      : 'fondoReserva';
  }

  private nuevoResumenDistribucion(): DistribucionUtilidadResumen {
    return {
      totalUSD: 0,
      totalPorMonedaOriginal: this.cerosPorMoneda(),
    };
  }

  private acumularDistribucion(
    resumen: DistribucionUtilidadResumen,
    movimiento: MovimientoCaja,
    monto: number,
    montoUSD: number,
  ): void {
    resumen.totalUSD = this.round2(resumen.totalUSD + montoUSD);
    const moneda = movimiento.moneda as Moneda;
    resumen.totalPorMonedaOriginal[moneda] = this.round2(
      (resumen.totalPorMonedaOriginal[moneda] ?? 0) + monto,
    );
  }

  private nuevoAcumuladoPropietario(): AcumuladoSalidasPropietario {
    return {
      totalUSD: 0,
      totalPorMonedaOriginal: {
        [Moneda.USD]: 0,
        [Moneda.USDT]: 0,
        [Moneda.COP]: 0,
        [Moneda.BS]: 0,
      },
      equivalentes: {
        [Moneda.USD]: 0,
        [Moneda.USDT]: 0,
        [Moneda.COP]: 0,
        [Moneda.BS]: 0,
      },
      aviso: this.formatearAvisoPropietario(0),
    };
  }

  private finalizarAcumuladoPropietario(
    acumulado: AcumuladoSalidasPropietario,
  ): AcumuladoSalidasPropietario {
    acumulado.totalUSD = this.round2(acumulado.totalUSD);
    for (const moneda of Object.values(Moneda)) {
      acumulado.totalPorMonedaOriginal[moneda] =
        this.round2(acumulado.totalPorMonedaOriginal[moneda]);
      acumulado.equivalentes[moneda] = this.round2(
        this.fromBase(moneda, acumulado.totalUSD),
      );
    }
    acumulado.aviso = this.formatearAvisoPropietario(acumulado.equivalentes);
    return acumulado;
  }

  private formatearAvisoDistribucionUtilidad(equivalentes: number | TasasPorUSD): string {
    const montos = typeof equivalentes === 'number'
      ? {
          [Moneda.USD]: equivalentes,
          [Moneda.USDT]: equivalentes,
          [Moneda.COP]: equivalentes,
          [Moneda.BS]: equivalentes,
        }
      : equivalentes;
    return `Distribución utilidad: ${montos[Moneda.USD].toFixed(2)} USD, ` +
      `${montos[Moneda.BS].toFixed(2)} Bs, ${montos[Moneda.COP].toFixed(2)} COP, ` +
      `${montos[Moneda.USDT].toFixed(2)} USDT`;
  }

  /** @deprecated Usar formatearAvisoDistribucionUtilidad. */
  private formatearAvisoPropietario(equivalentes: number | TasasPorUSD): string {
    return this.formatearAvisoDistribucionUtilidad(equivalentes);
  }

  /** Suma dos listas de {moneda, saldo} por moneda (evita duplicados/mezclas). */
  private mergeSaldos(
    a: SaldoPorMoneda[] | null | undefined,
    b: SaldoPorMoneda[] | null | undefined,
  ): SaldoPorMoneda[] {
    const map = new Map<string, number>();
    for (const s of a ?? []) if (s?.moneda) map.set(s.moneda, (map.get(s.moneda) ?? 0) + Number(s.saldo));
    for (const s of b ?? []) if (s?.moneda) map.set(s.moneda, (map.get(s.moneda) ?? 0) + Number(s.saldo));
    return Array.from(map.entries()).map(([moneda, saldo]) => ({ moneda, saldo }));
  }

  /** Redondeo monetario seguro (evita errores de coma flotante). */
  private round2(n: number): number {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  /** Registro de saldos por moneda inicializado en cero (las 4 monedas). */
  private cerosPorMoneda(): Record<Moneda, number> {
    return {
      [Moneda.USD]: 0,
      [Moneda.USDT]: 0,
      [Moneda.COP]: 0,
      [Moneda.BS]: 0,
    };
  }

  /** Clave de día (YYYY-MM-DD) en UTC, alineada con el rango de las consultas. */
  private claveDia(fecha: Date): string | null {
    if (!fecha || Number.isNaN(fecha.getTime())) return null;
    return fecha.toISOString().slice(0, 10);
  }

  /**
   * Saldo de caja por moneda justo antes de `desde`.
   *
   * El saldo inicial de un día es el saldo final del día anterior. Para
   * calcularlo se busca la última sesión abierta en o antes de `desde`
   * (sin filtrar por estado, porque una sesión pudo abrir antes de `desde`
   * y cerrarse después: en reportes históricos hay que usar su saldo inicial
   * + los movimientos ocurridos hasta `desde`, no ignorarla).
   *
   * - Si la sesión estaba vigente en `desde`: ancla = apertura + saldoInicial.
   * - Si ya estaba cerrada antes de `desde`: ancla = cierre + saldoFinal.
   */
  private async saldoAntesDe(desde: Date): Promise<Record<Moneda, number>> {
    const saldo = this.cerosPorMoneda();

    const sesion = await this.sesionRepository.findOne({
      where: { fechaApertura: LessThanOrEqual(desde) },
      order: { fechaApertura: 'DESC' },
    });

    // Sin sesión con fecha de apertura antes de `desde`: no había efectivo registrado.
    if (!sesion?.fechaApertura) return saldo;

    const apertura = new Date(sesion.fechaApertura);
    const cierre = sesion.fechaCierre ? new Date(sesion.fechaCierre) : null;
    const estabaAbiertaEnDesde =
      sesion.estado === EstadoCaja.ABIERTA ||
      !cierre ||
      cierre.getTime() > desde.getTime();

    const ancla = estabaAbiertaEnDesde ? apertura : (cierre as Date);
    const saldosAncla: SaldoPorMoneda[] | null = estabaAbiertaEnDesde
      ? (sesion.saldoInicial ?? [])
      : (sesion.saldoFinal ?? []);

    for (const s of saldosAncla ?? []) {
      if (!s?.moneda || !(s.moneda in saldo)) continue;
      saldo[s.moneda as Moneda] += Number(s.saldo) || 0;
    }

    // Movimientos ocurridos después del ancla y antes del inicio del rango.
    if (desde.getTime() > ancla.getTime()) {
      const agregados = await this.getMovimientosAgregados({
        desde: new Date(ancla.getTime() + 1),
        hasta: new Date(desde.getTime() - 1),
      });
      for (const row of agregados) {
        const moneda = row.moneda as Moneda;
        if (!(moneda in saldo)) continue;
        const total = Number(row.total ?? 0);
        const signo = row.direccion === DireccionMovimiento.ENTRADA ? 1 : -1;
        saldo[moneda] += signo * total;
      }
    }

    for (const moneda of Object.values(Moneda)) {
      saldo[moneda] = this.round2(saldo[moneda]);
    }
    return saldo;
  }

  /**
   * Construye el detalle diario del reporte: por cada día con movimientos
   * devuelve saldo inicial, ingresos, egresos y saldo de cierre por moneda.
   * El cierre de un día se arrastra como inicio del siguiente.
   */
  private construirPorDia(
    movimientos: MovimientoCaja[],
    saldoInicialRango: Record<Moneda, number>,
  ): DiaReporteCaja[] {
    const porFecha = new Map<string, MovimientoCaja[]>();
    for (const m of movimientos) {
      const clave = this.claveDia(new Date(m.createdAt));
      if (!clave) continue;
      if (!porFecha.has(clave)) porFecha.set(clave, []);
      porFecha.get(clave)!.push(m);
    }

    let saldoActual: Record<Moneda, number> = { ...saldoInicialRango };
    const dias: DiaReporteCaja[] = [];

    for (const fecha of Array.from(porFecha.keys()).sort()) {
      const movsDelDia = porFecha.get(fecha)!;
      const saldoInicio: Record<Moneda, number> = { ...saldoActual };
      const ingresos = this.cerosPorMoneda();
      const egresos = this.cerosPorMoneda();

      for (const m of movsDelDia) {
        const moneda = m.moneda as Moneda;
        if (!(moneda in ingresos)) continue;
        const monto = Number(m.monto) || 0;
        if (this.esEntrada(m)) {
          ingresos[moneda] += monto;
        } else {
          egresos[moneda] += monto;
        }
      }

      const saldoCierre = this.cerosPorMoneda();
      for (const moneda of Object.values(Moneda)) {
        ingresos[moneda] = this.round2(ingresos[moneda]);
        egresos[moneda] = this.round2(egresos[moneda]);
        saldoCierre[moneda] = this.round2(
          saldoInicio[moneda] + ingresos[moneda] - egresos[moneda],
        );
      }

      dias.push({
        fecha,
        totalMovimientos: movsDelDia.length,
        saldoInicio,
        ingresos,
        egresos,
        saldoCierre,
      });

      saldoActual = saldoCierre;
    }

    return dias;
  }

  /**
   * Calcula el rango de fechas según el período solicitado (similar a FlujoService).
   * Devuelve fechas en UTC (inicio del día / fin del día).
   */
  /** Formatea un Date como YYYY-MM-DD (UTC), sin depender de la zona local. */
  private formatFecha(d: Date): string {
    return d.toISOString().split('T')[0];
  }

  /**
   * Fecha de la PRIMERA transacción de caja (o null si no hay ninguna).
   * Se usa para el período COMPLETO, evitando el sentinel '2020-01-01'.
   */
  private async fechaPrimerMovimiento(): Promise<Date | null> {
    const row = await this.movimientoRepository
      .createQueryBuilder('m')
      .select('MIN(m.created_at)', 'min')
      .getRawOne<{ min: string | Date | null }>();
    if (!row?.min) return null;
    const d = new Date(row.min);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  /**
   * Totales de movimientos agrupados en la BD por moneda/dirección/Propietario.
   * Evita traer a memoria todo el historial en reportes y resúmenes.
   */
  private async getMovimientosAgregados(
    filtro: FiltroMovimientosAgregados,
    manager?: EntityManager,
  ): Promise<MovimientoAgregadoRow[]> {
    const { sql, params } = buildMovimientosAgregadosQuery(filtro);
    const repo = manager
      ? manager.getRepository(MovimientoCaja)
      : this.movimientoRepository;
    return repo.query(sql, params);
  }

  /**
   * Detalle de las salidas Propietario del período. Se consulta aparte porque el
   * reporte consolidado las devuelve una por una (el resto va agregado).
   */
  private async getMovimientosPropietario(
    desde: Date,
    hasta: Date,
    usuario?: string,
  ): Promise<MovimientoCaja[]> {
    const qb = this.movimientoRepository
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.usuario', 'usuario')
      .where('m.createdAt >= :desde', { desde })
      .andWhere('m.createdAt <= :hasta', { hasta })
      .andWhere(sqlEsSalidaPropietario('m'))
      .orderBy('m.createdAt', 'DESC');

    if (usuario) {
      qb.andWhere('m.usuario_id = :usuario', { usuario });
    }

    return qb.getMany();
  }

  /**
   * Detalle de retiros del fondo de reserva del período. Son entradas de
   * efectivo que NO cuentan como ingreso operativo.
   */
  private async getMovimientosFondoReservaRetiros(
    desde: Date,
    hasta: Date,
    usuario?: string,
  ): Promise<MovimientoCaja[]> {
    const qb = this.movimientoRepository
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.usuario', 'usuario')
      .where('m.createdAt >= :desde', { desde })
      .andWhere('m.createdAt <= :hasta', { hasta })
      .andWhere(
        `COALESCE(m.direccion::text, CASE WHEN m.tipo::text LIKE 'INGRESO%' THEN 'entrada' ELSE 'salida' END) = 'entrada'`,
      )
      .andWhere(sqlConceptoFondoReserva("COALESCE(m.concepto, '')"))
      .orderBy('m.createdAt', 'DESC');

    if (usuario) {
      qb.andWhere('m.usuario_id = :usuario', { usuario });
    }

    return qb.getMany();
  }

  private calcularRango(query: ReportePorFechaQueryDto): { desde: Date; hasta: Date } {
    const ahora = new Date();

    if (query.periodo === PeriodoCaja.SEMANAL) {
      // Semanal: desde el último lunes (UTC) hasta ahora.
      const diaSemana = ahora.getUTCDay(); // 0=Domingo, 1=Lunes, ..., 6=Sábado
      const diasAlLunes = (diaSemana + 6) % 7; // 0=lunes, 1=martes->1, ..., 6=domingo->6
      const inicio = new Date(
        Date.UTC(
          ahora.getUTCFullYear(),
          ahora.getUTCMonth(),
          ahora.getUTCDate() - diasAlLunes,
        ),
      );
      return { desde: inicio, hasta: ahora };
    }

    if (query.periodo === PeriodoCaja.MENSUAL) {
      // Mensual: usar mes seleccionado o mes actual (días UTC, igual que el rango personalizado).
      let year: number, month: number;
      if (query.mes && /^\d{4}-\d{2}$/.test(query.mes)) {
        [year, month] = query.mes.split('-').map(Number);
      } else {
        year = ahora.getUTCFullYear();
        month = ahora.getUTCMonth() + 1;
      }
      const primerDia = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
      const ultimoDia = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
      const finDeHoy = new Date(
        Date.UTC(
          ahora.getUTCFullYear(),
          ahora.getUTCMonth(),
          ahora.getUTCDate(),
          23,
          59,
          59,
          999,
        ),
      );
      // Si el mes es futuro o actual, limitar el fin al final del día de hoy.
      const hasta = ultimoDia > ahora ? finDeHoy : ultimoDia;
      return { desde: primerDia, hasta };
    }

    if (query.periodo === PeriodoCaja.COMPLETO) {
      // Completo: piso amplio como fallback. Los reportes sustituyen `desde`
      // por la fecha real del primer movimiento.
      return { desde: new Date('2000-01-01T00:00:00.000Z'), hasta: ahora };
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

    // Por defecto: semana actual (UTC)
    const diaSemana = ahora.getUTCDay();
    const diasAlLunes = (diaSemana + 6) % 7;
    const inicio = new Date(
      Date.UTC(
        ahora.getUTCFullYear(),
        ahora.getUTCMonth(),
        ahora.getUTCDate() - diasAlLunes,
      ),
    );
    return { desde: inicio, hasta: ahora };
  }

  /** Normaliza una lista de saldos a la moneda base y devuelve el total. */
  private totalEnBase(saldos: SaldoPorMoneda[] | null | undefined): number {
    let total = 0;
    for (const s of saldos ?? []) {
      if (!s?.moneda || s.saldo == null) continue;
      total += this.toBase(s.moneda as Moneda, Number(s.saldo));
    }
    return this.round2(total);
  }

  // ======================== FONDO DE RESERVA ========================

  /** Obtiene la configuración del fondo de reserva (singleton). */
  private async getConfigFondo(): Promise<ConfigFondoReserva> {
    let config = await this.configFondoReservaRepository.findOne({
      where: { id: Not(IsNull()) },
      order: { createdAt: 'ASC' },
    });
    if (!config) {
      config = this.configFondoReservaRepository.create({
        porcentajeAutomatico: 10,
        activo: true,
      });
      config = await this.configFondoReservaRepository.save(config);
    }
    return config;
  }

  /** Obtiene o crea el registro del fondo de reserva para el mes/año actual.
   * Cuando se pasa un `manager`, la fila se bloquea (pessimistic_write) para que
   * los aportes concurrentes no se pisen al hacer read-modify-write. */
  private async getOrCreateFondoMes(
    mes: number,
    anio: number,
    manager?: EntityManager,
  ): Promise<FondoReservaCaja> {
    const repo = manager
      ? manager.getRepository(FondoReservaCaja)
      : this.fondoReservaRepository;
    const opciones: FindOneOptions<FondoReservaCaja> = { where: { mes, anio } };
    // Bloquear la fila del mes cuando se opera dentro de una transacción.
    if (manager) opciones.lock = { mode: 'pessimistic_write' };
    let fondo = await repo.findOne(opciones);
    if (fondo) return fondo;

    // La fila no existe: el lock no protege filas inexistentes, así que se
    // inserta con ON CONFLICT DO NOTHING y se vuelve a leer. Si otra transacción
    // la creó en paralelo, este INSERT espera y no falla por clave duplicada.
    await repo
      .createQueryBuilder()
      .insert()
      .into(FondoReservaCaja)
      .values({
        mes,
        anio,
        totalAcumuladoUSD: 0,
        desglosePorMoneda: {},
        totalMovimientos: 0,
      })
      .orIgnore()
      .execute();

    fondo = await repo.findOne(opciones);
    if (!fondo) {
      throw new InternalServerErrorException(
        `No se pudo obtener el fondo de reserva de ${mes}/${anio}`,
      );
    }
    return fondo;
  }

  private getTotalAcumuladoUSD(fondo: FondoReservaCaja): number {
    const total = Number(fondo.totalAcumuladoUSD);
    if (!Number.isFinite(total)) {
      throw new InternalServerErrorException(
        'El total acumulado del fondo de reserva no es válido; revisa el registro del mes en la base de datos.',
      );
    }
    return total;
  }

  /**
   * Calcula y registra el aporte al fondo de reserva para un ingreso.
   * Aplica el porcentaje configurado a cualquier tipo de ingreso.
   * Crea un EGRESO_MANUAL automático que reduce el balance de la caja,
   * y acumula en el fondo de reserva mensual.
   * Debe llamarse dentro de una transacción.
   */
  private async procesarAporteFondoReserva(
    manager: import('typeorm').EntityManager,
    tipo: TipoMovimiento,
    monto: number,
    moneda: Moneda,
    concepto: string,
    sesionCajaId: string,
    usuarioId: string,
  ): Promise<void> {
    const config = await this.getConfigFondo();
    if (!config.activo) return;

    const ahora = new Date();
    const mes = ahora.getMonth() + 1; // 1-12
    const anio = ahora.getFullYear();

    const aporteMoneda = this.round2(monto * (config.porcentajeAutomatico / 100));
    if (aporteMoneda <= 0) return;

    const aporteUSD = this.round2(this.toBase(moneda, aporteMoneda));

    // 1) Crear movimiento de EGRESO_MANUAL por el aporte a fondo de reserva
    // Esto reduce el balance real de la caja
    const movimientoRepo = manager.getRepository(MovimientoCaja);
    await movimientoRepo.save(movimientoRepo.create({
      sesionCajaId,
      usuarioId,
      tipo: TipoMovimiento.EGRESO_MANUAL,
      direccion: DireccionMovimiento.SALIDA,
      monto: aporteMoneda,
      concepto: `Aporte Fondo Reserva (${config.porcentajeAutomatico}%) - ${concepto}`,
      moneda,
      metodoPago: MetodoPago.EFECTIVO,
    }));

    // 2) Actualizar fondo de reserva mensual (acumulado contable).
    // Se pasa el manager para leer/bloquear el registro dentro de la misma
    // transacción: evita perder aportes si dos ingresos entran en paralelo.
    const fondoRepo = manager.getRepository(FondoReservaCaja);
    const fondo = await this.getOrCreateFondoMes(mes, anio, manager);

    fondo.totalAcumuladoUSD = this.round2(this.getTotalAcumuladoUSD(fondo) + aporteUSD);
    fondo.totalMovimientos += 1;

    const desglose = fondo.desglosePorMoneda ?? {};
    desglose[moneda] = this.round2((desglose[moneda] ?? 0) + aporteMoneda);
    fondo.desglosePorMoneda = desglose;

    await fondoRepo.save(fondo);
  }

  async abrir(usuarioId: string, dto: AbrirCajaDto): Promise<SesionCaja> {
    // Caja única compartida: solo puede existir una sesión abierta en todo el
    // sistema, sin importar qué usuario la haya abierto.
    const activa = await this.getSesionActiva();
    if (activa) {
      const nombre = activa.usuario?.nombreCompleto?.trim() || 'otro usuario';
      throw new ConflictException(
        `La caja ya está abierta por ${nombre || 'otro usuario'} (id: ${activa.id}). ` +
          'Ciérrala antes de abrir una nueva sesión.',
      );
    }

    // 1) Recuperar la sesión anterior CERRADA (cualquier usuario, la más reciente)
    const anterior = await this.sesionRepository.findOne({
      where: { estado: EstadoCaja.CERRADA },
      order: { fechaCierre: 'DESC' },
    });

    // Saldo final declarado de la sesión anterior (o vacío si no existe)
    const saldoAnterior = anterior?.saldoFinal ?? [];

    // 2) El saldo contado hoy: se prioriza saldoDeclarado, si no saldoInicial
    const saldoHoy = dto.saldoDeclarado ?? dto.saldoInicial ?? [];

    // El campo agregado se conserva normalizado a USD; el detalle nativo queda en saldoInicial.
    const montoApertura = this.totalEnBase(dto.saldoInicial);

    // 4) Diferencia de apertura = saldoHoy(USD) - saldoAnterior(USD)
    const baseHoy = this.totalEnBase(saldoHoy);
    const baseAnterior = this.totalEnBase(saldoAnterior);
    const diferenciaApertura = this.round2(baseHoy - baseAnterior);

    // 5) Validar umbral configurable (env CAJA_UMBRAL_APERTURA_USD, default 50)
    const umbral =
      Number(this.configService.get<number>('CAJA_UMBRAL_APERTURA_USD')) || 50;
    if (Math.abs(diferenciaApertura) > umbral) {
      throw new BadRequestException(
        `La diferencia de apertura (${diferenciaApertura} USD) supera el umbral permitido (${umbral} USD). Revisa el saldo contado o la sesión anterior.`,
      );
    }

    const sesion = this.sesionRepository.create({
      usuarioId,
      montoApertura,
      saldoInicial: dto.saldoInicial ?? [],
      saldoDeclarado: saldoHoy,
      diferenciaApertura,
      notasApertura: dto.notasApertura ?? null,
      estado: EstadoCaja.ABIERTA,
    });

    try {
      return await this.sesionRepository.save(sesion);
    } catch (error) {
      // El índice único parcial de la migración 007 garantiza una sola caja
      // abierta incluso ante aperturas concurrentes.
      if ((error as { code?: string })?.code === '23505') {
        throw new ConflictException(
          'La caja ya fue abierta por otro usuario. Recarga la página para verla.',
        );
      }
      throw error;
    }
  }

  async cerrar(sesionId: string, usuarioId: string, dto: CerrarCajaDto): Promise<SesionCaja> {
    // ---------- TRANSACTIONAL: lock + aggregate + update ----------
    const closedSesion = await this.dataSource.transaction(async (manager) => {
      const sesionRepo = manager.getRepository(SesionCaja);

      // 1) Bloqueo pesimista de la sesión para evitar cierres concurrentes
      const locked = await sesionRepo
        .createQueryBuilder('s')
        .setLock('pessimistic_write')
        .where('s.id = :id', { id: sesionId })
        .getOne();

      if (!locked) {
        throw new NotFoundException(`Sesión de caja ${sesionId} no encontrada`);
      }

      // 2) Idempotencia: si ya está cerrada, no cerrar de nuevo
      if (locked.estado === EstadoCaja.CERRADA) {
        throw new BadRequestException('La sesión de caja ya está cerrada');
      }

      // 3) Caja compartida: cualquier cajero/admin autorizado puede cerrarla.
      //    Se conserva `usuarioId` en la firma para no romper llamadores y para
      //    dejar explícito el usuario que ejecuta la operación.
      void usuarioId;

      // 4) Calcular saldo esperado normalizado en USD (apertura + ingresos - egresos).
      //    Se agrega en la BD (una fila por moneda/dirección) en lugar de cargar
      //    todos los movimientos de la sesión en memoria.
      const agregados = await this.getMovimientosAgregados(
        { sesionCajaId: sesionId },
        manager,
      );
      const esperadoPorMoneda = new Map<string, number>();
      for (const saldo of locked.saldoInicial ?? []) {
        esperadoPorMoneda.set(
          saldo.moneda,
          (esperadoPorMoneda.get(saldo.moneda) ?? 0) + Number(saldo.saldo),
        );
      }
      for (const row of agregados) {
        const moneda = row.moneda as Moneda;
        const neto = Number(row.total ?? 0);
        const signo = row.direccion === DireccionMovimiento.ENTRADA ? 1 : -1;
        esperadoPorMoneda.set(
          moneda,
          (esperadoPorMoneda.get(moneda) ?? 0) + signo * neto,
        );
      }
      const saldoEsperadoPorMoneda = Array.from(
        esperadoPorMoneda,
        ([moneda, saldo]) => ({ moneda, saldo: this.round2(saldo) }),
      );
      const esperado = this.totalEnBase(saldoEsperadoPorMoneda);

      // 5) Diferencia de cierre = saldoFinal(USD) - esperado(USD)
      const baseFinal = this.totalEnBase(dto.saldoFinal);
      const montoCierreReal = baseFinal;
      const diferenciaCierre = this.round2(baseFinal - esperado);

      // 6) Persistir cierre (sobre el objeto bloqueado `locked`)
      locked.saldoFinal = dto.saldoFinal ?? [];
      locked.saldoEsperadoPorMoneda = saldoEsperadoPorMoneda;
      locked.montoCierreEsperado = Number(esperado.toFixed(2));
      locked.montoCierreReal = Number(montoCierreReal.toFixed(2));
      locked.diferenciaCierre = diferenciaCierre;
      locked.notasCierre = dto.notasCierre ?? null;
      locked.estado = EstadoCaja.CERRADA;
      locked.fechaCierre = new Date();

      return sesionRepo.save(locked);
    });

    return closedSesion;
  }

  async crearMovimiento(
    usuarioId: string,
    dto: CrearMovimientoDto,
    sesionId?: string,
  ): Promise<MovimientoCaja> {
    const tipoMap = {
      INGRESO: TipoMovimiento.INGRESO_MANUAL,
      EGRESO: TipoMovimiento.EGRESO_MANUAL,
    } as const;

    if (dto.deuda && dto.tipo !== 'INGRESO') {
      throw new BadRequestException('Solo se puede asociar una deuda a un ingreso');
    }

    return this.dataSource.transaction(async (manager) => {
      const sesionRepo = manager.getRepository(SesionCaja);
      const sesion = sesionId
        ? await sesionRepo.findOne({
            where: { id: sesionId },
            lock: { mode: 'pessimistic_write' },
          })
        : await sesionRepo.findOne({
            // Caja única compartida: no se filtra por usuario.
            where: { estado: EstadoCaja.ABIERTA },
            order: { fechaApertura: 'DESC' },
            lock: { mode: 'pessimistic_write' },
          });

      if (!sesion) {
        throw new BadRequestException(
          sesionId
            ? `Sesión de caja ${sesionId} no encontrada`
            : 'No hay una sesión de caja abierta',
        );
      }
      if (sesion.estado === EstadoCaja.CERRADA) {
        throw new BadRequestException('La sesión de caja está cerrada');
      }

      // Si el ingreso genera una deuda, se crea primero para poder enlazar el
      // movimiento con ella mediante `referenciaId` (navegación cruzada).
      let referenciaId = dto.referenciaId;
      if (dto.deuda) {
        const montoDeuda = this.round2(dto.monto * dto.deuda.porcentaje / 100);
        if (montoDeuda <= 0) {
          throw new BadRequestException('El porcentaje genera un monto de deuda menor a 0.01');
        }
        const deudaRepo = manager.getRepository(Deuda);
        const deudaCreada = await deudaRepo.save(deudaRepo.create({
          contraparte: dto.deuda.acreedor,
          tipo: TipoDeuda.SALIENTE,
          monto: montoDeuda,
          moneda: dto.moneda,
          notas: `Generada por ingreso manual: ${dto.concepto} (${dto.deuda.porcentaje}%)`,
          usuarioId,
          saldada: false,
        }));
        referenciaId = referenciaId ?? deudaCreada.id;
      }

      const movimientoRepo = manager.getRepository(MovimientoCaja);
      const tipoMovimiento = tipoMap[dto.tipo];
      const movimiento = await movimientoRepo.save(movimientoRepo.create({
        sesionCajaId: sesion.id,
        usuarioId,
        tipo: tipoMovimiento,
        direccion:
          dto.tipo === 'INGRESO'
            ? DireccionMovimiento.ENTRADA
            : DireccionMovimiento.SALIDA,
        monto: dto.monto,
        concepto: dto.concepto,
        moneda: dto.moneda,
        metodoPago: dto.metodoPago,
        referenciaId,
      }));

      // Procesar aporte al fondo de reserva si es un ingreso y el usuario no lo desactivó.
      // Por defecto (undefined) se aplica el aporte automático.
      if (dto.tipo === 'INGRESO' && dto.aplicarFondoReserva !== false) {
        await this.procesarAporteFondoReserva(
          manager,
          tipoMovimiento,
          dto.monto,
          dto.moneda,
          dto.concepto,
          sesion.id,
          usuarioId,
        );
      }

      return movimiento;
    });
  }

  /**
   * Punto único de entrada para registrar cualquier movimiento de caja.
   *
   * Reglas:
   * - La sesión de caja debe existir y estar 'ABIERTA', de lo contrario lanza
   *   BadRequestException.
   * - Si se recibe un `manager` de TypeORM, se usa el repositorio derivado de
   *   ese manager para que el movimiento forme parte de una transacción externa.
   * - Si no se recibe manager, la operación se ejecuta en su propia transacción.
   * - Ningún otro módulo (ventas, servicios, deudas) debe manipular
   *   MovimientoCajaRepository directamente; todo registro de dinero debe pasar
   *   por este método.
   */
  async registrarMovimiento(
    params: RegistrarMovimientoParams,
    manager?: EntityManager,
  ): Promise<MovimientoCaja> {
    const execute = async (m: EntityManager): Promise<MovimientoCaja> => {
      const sesionRepo = m.getRepository(SesionCaja);
      const sesion = await sesionRepo.findOne({
        where: { id: params.sesionCajaId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!sesion) {
        throw new BadRequestException(
          `Sesión de caja ${params.sesionCajaId} no encontrada`,
        );
      }
      if (sesion.estado === EstadoCaja.CERRADA) {
        throw new BadRequestException('La sesión de caja está cerrada');
      }

      const tipoMovimiento =
        params.tipoMovimiento ??
        (params.tipo === 'INGRESO'
          ? TipoMovimiento.INGRESO_MANUAL
          : TipoMovimiento.EGRESO_MANUAL);

      const direccion =
        params.tipo === 'INGRESO'
          ? DireccionMovimiento.ENTRADA
          : DireccionMovimiento.SALIDA;

      const movimientoRepo = m.getRepository(MovimientoCaja);
      const movimiento = movimientoRepo.create({
        sesionCajaId: params.sesionCajaId,
        usuarioId: params.usuarioId,
        tipo: tipoMovimiento,
        direccion,
        monto: params.monto,
        concepto: params.concepto,
        referenciaId: params.referenciaId ?? null,
        servicioId: params.servicioId ?? null,
        moneda: params.moneda ?? Moneda.USD,
        metodoPago: params.metodoPago ?? MetodoPago.EFECTIVO,
      });
      const saved = await movimientoRepo.save(movimiento);

      // Procesar aporte al fondo de reserva para ingresos automáticos de venta/servicio
      const esIngresoAutomatico =
        tipoMovimiento === TipoMovimiento.INGRESO_VENTA ||
        tipoMovimiento === TipoMovimiento.INGRESO_SERVICIO;
      if (esIngresoAutomatico) {
        await this.procesarAporteFondoReserva(
          m,
          tipoMovimiento,
          params.monto,
          params.moneda ?? Moneda.USD,
          params.concepto,
          params.sesionCajaId,
          params.usuarioId,
        );
      }

      return saved;
    };

    if (manager) {
      return execute(manager);
    }

    return this.dataSource.transaction(async (m) => execute(m));
  }

  /**
   * @deprecated Usar {@link registrarMovimiento}. Se conserva por compatibilidad
   * mientras se migran los llamadores internos. Delegará en registrarMovimiento.
   */
  async registrarMovimientoInterno(params: {
    sesionCajaId: string;
    usuarioId: string;
    tipo: TipoMovimiento;
    monto: number;
    concepto: string;
    referenciaId?: string;
    moneda?: Moneda;
    metodoPago?: MetodoPago;
  }): Promise<MovimientoCaja> {
    const tipo =
      params.tipo === TipoMovimiento.INGRESO_VENTA ||
      params.tipo === TipoMovimiento.INGRESO_SERVICIO
        ? 'INGRESO'
        : 'EGRESO';
    return this.registrarMovimiento(
      {
        sesionCajaId: params.sesionCajaId,
        usuarioId: params.usuarioId,
        tipo,
        monto: params.monto,
        moneda: params.moneda ?? Moneda.USD,
        concepto: params.concepto,
        referenciaId: params.referenciaId,
        metodoPago: params.metodoPago,
        tipoMovimiento: params.tipo,
      },
      undefined,
    );
  }

  async listMovimientos(sesionId: string): Promise<MovimientoCaja[]> {
    // Verificación liviana: no cargar todos los movimientos solo para validar
    // que la sesión existe (la consulta real se hace justo debajo).
    await this.findSesionBasica(sesionId);
    return this.movimientoRepository.find({
      where: { sesionCajaId: sesionId },
      relations: ['usuario'],
      order: { createdAt: 'DESC' },
    });
  }

  /** Obtiene un movimiento por id con usuario y sesión (para popups/detalle). */
  async findMovimiento(id: string): Promise<MovimientoCaja> {
    const movimiento = await this.movimientoRepository.findOne({
      where: { id },
      relations: ['usuario', 'sesionCaja'],
    });
    if (!movimiento) {
      throw new NotFoundException(`Movimiento de caja ${id} no encontrado`);
    }
    return movimiento;
  }

  /**
   * Lista los movimientos generados por una referencia externa
   * (venta, orden de servicio o deuda).
   */
  async listMovimientosPorReferencia(
    referenciaId: string,
    usuarioId?: string,
  ): Promise<MovimientoCaja[]> {
    const where = usuarioId
      ? { referenciaId, usuarioId }
      : { referenciaId };
    return this.movimientoRepository.find({
      where,
      relations: ['usuario', 'sesionCaja'],
      order: { createdAt: 'DESC' },
    });
  }

  async getResumen(sesionId: string) {
    const sesion = await this.findSesion(sesionId);
    // Reutilizar los movimientos ya cargados por findSesion (relations: ['usuario', 'movimientos'])
    const movimientos = sesion.movimientos ?? await this.listMovimientos(sesionId);

    let ingresosCajaUSD = 0;
    let ingresosOperativosUSD = 0;
    let egresosCajaUSD = 0;
    let egresosOperativosUSD = 0;
    let salidasPropietarioUSD = 0;
    const salidasPropietario = this.nuevoAcumuladoPropietario();
    const thony = this.nuevoResumenDistribucion();
    const fondoReserva = this.nuevoResumenDistribucion();
    const fondoReservaRetiros = this.nuevoResumenDistribucion();
    const movimientosFondoReservaRetiros: MovimientoConUSD[] = [];

    for (const mov of movimientos) {
      const monto = Number(mov.monto);
      const montoUSD = this.toBase(mov.moneda, monto);
      if (this.esEntrada(mov)) {
        ingresosCajaUSD += montoUSD;
        if (this.esRetiroFondoReserva(mov)) {
          // Transferencia desde el fondo: entra efectivo, pero no es ingreso.
          this.acumularDistribucion(fondoReservaRetiros, mov, monto, montoUSD);
          movimientosFondoReservaRetiros.push({
            ...mov,
            montoUSD: this.round2(montoUSD),
            esSalidaPropietario: false,
            categoriaDistribucion: 'fondoReserva',
          });
        } else {
          ingresosOperativosUSD += montoUSD;
        }
      } else {
        egresosCajaUSD += montoUSD;
        if (this.esSalidaPropietario(mov)) {
          salidasPropietarioUSD += montoUSD;
          salidasPropietario.totalUSD += montoUSD;
          salidasPropietario.totalPorMonedaOriginal[mov.moneda] += monto;
          const categoria = this.categoriaDistribucion(mov);
          this.acumularDistribucion(
            categoria === 'thony' ? thony : fondoReserva,
            mov,
            monto,
            montoUSD,
          );
        } else {
          egresosOperativosUSD += montoUSD;
        }
      }
    }

    const saldoEsperado = this.round2(
      this.totalEnBase(sesion.saldoInicial) + ingresosCajaUSD - egresosCajaUSD,
    );
    this.finalizarAcumuladoPropietario(salidasPropietario);

    return {
      sesion,
      // Totales de caja (incluyen transferencias del fondo de reserva).
      totalIngresos: this.round2(ingresosCajaUSD),
      totalEgresos: this.round2(egresosCajaUSD),
      totalIngresosCajaUSD: this.round2(ingresosCajaUSD),
      totalEgresosCajaUSD: this.round2(egresosCajaUSD),
      // Totales operativos (base del resultado del negocio).
      totalIngresosOperativosUSD: this.round2(ingresosOperativosUSD),
      totalEgresosOperativosUSD: this.round2(egresosOperativosUSD),
      totalSalidasPropietarioUSD: this.round2(salidasPropietarioUSD),
      totalPropietarioUSD: this.round2(thony.totalUSD),
      totalFondoReservaAportesUSD: this.round2(fondoReserva.totalUSD),
      totalFondoReservaRetirosUSD: this.round2(fondoReservaRetiros.totalUSD),
      gananciaNetaNegocioUSD: this.round2(
        ingresosOperativosUSD - egresosOperativosUSD,
      ),
      salidasPropietario: {
        ...salidasPropietario,
        thony,
        fondoReserva,
        fondoReservaRetiros: {
          ...fondoReservaRetiros,
          movimientos: movimientosFondoReservaRetiros,
        },
      },
      saldoEsperado,
      diferencia:
        sesion.saldoFinal != null
          ? this.round2(this.totalEnBase(sesion.saldoFinal) - saldoEsperado)
          : sesion.montoCierreReal != null
            ? this.round2(Number(sesion.montoCierreReal) - saldoEsperado)
            : null,
      movimientos,
    };
  }

  /**
   * Reporte de movimientos por rango de fechas (inclusivo).
   * Soporta períodos: SEMANAL, MENSUAL, COMPLETO, o fechas personalizadas (desde/hasta).
   * Devuelve los movimientos + totales por moneda y por tipo,
   * tanto en moneda nativa como convertidos a USD (moneda base).
   */
  async reportesPorFecha(query: ReportePorFechaQueryDto) {
    let { desde: desdeDate, hasta: hastaDate } = this.calcularRango(query);
    // Para COMPLETO, derivar el inicio real desde la primera transacción
    // (mismo criterio que getReporteConsolidado) y no desde el piso 2000-01-01.
    if (query.periodo === PeriodoCaja.COMPLETO) {
      const primerMov = await this.fechaPrimerMovimiento();
      if (primerMov) {
        desdeDate = new Date(`${this.formatFecha(primerMov)}T00:00:00.000Z`);
      }
    }

    const qb = this.movimientoRepository
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.usuario', 'usuario')
      .where('m.createdAt >= :desde', { desde: desdeDate })
      .andWhere('m.createdAt <= :hasta', { hasta: hastaDate })
      .orderBy('m.createdAt', 'DESC');

    if (query.usuario) {
      qb.andWhere('m.usuario_id = :usuario', { usuario: query.usuario });
    }

    const movimientos = await qb.getMany();

    // Detalle diario: cada día parte del saldo final del día anterior.
    const saldoInicialRango = await this.saldoAntesDe(desdeDate);
    const porDia = this.construirPorDia(movimientos, saldoInicialRango);

    // Detalle por moneda original; los acumulados globales siempre se expresan en USD.
    const porMoneda: Record<
      string,
      { ingresos: number; egresos: number; neto: number }
    > = {};
    // Totales por moneda convertidos a USD
    const porMonedaUSD: Record<
      string,
      { ingresos: number; egresos: number; neto: number }
    > = {};
    // Totales por tipo de movimiento
    const porTipo: Record<string, number> = {};

    let totalIngresosUSD = 0;
    let totalIngresosOperativosUSD = 0;
    let totalEgresosUSD = 0;
    let totalEgresosOperativosUSD = 0;
    const salidasPropietario = this.nuevoAcumuladoPropietario();
    const thony = this.nuevoResumenDistribucion();
    const fondoReserva = this.nuevoResumenDistribucion();
    const fondoReservaRetiros = this.nuevoResumenDistribucion();

    for (const m of movimientos) {
      const moneda = m.moneda as Moneda;
      const monto = Number(m.monto);
      const montoUSD = this.toBase(moneda as Moneda, monto);
      const esIngreso = this.esEntrada(m);
      const esPropietario = this.esSalidaPropietario(m);
      const esRetiroFondo = this.esRetiroFondoReserva(m);

      // Totales en moneda nativa
      if (!porMoneda[moneda]) porMoneda[moneda] = { ingresos: 0, egresos: 0, neto: 0 };
      if (esIngreso) {
        porMoneda[moneda].ingresos += monto;
        totalIngresosUSD += montoUSD;
        if (esRetiroFondo) {
          // Transferencia desde el fondo: caja sube, pero no es ingreso operativo.
          this.acumularDistribucion(fondoReservaRetiros, m, monto, montoUSD);
        } else {
          totalIngresosOperativosUSD += montoUSD;
        }
      } else {
        porMoneda[moneda].egresos += monto;
        totalEgresosUSD += montoUSD;
        if (esPropietario) {
          salidasPropietario.totalUSD += montoUSD;
          salidasPropietario.totalPorMonedaOriginal[moneda] += monto;
          this.acumularDistribucion(
            this.categoriaDistribucion(m) === 'thony' ? thony : fondoReserva,
            m,
            monto,
            montoUSD,
          );
        } else {
          totalEgresosOperativosUSD += montoUSD;
        }
      }
      porMoneda[moneda].neto = this.round2(
        porMoneda[moneda].ingresos - porMoneda[moneda].egresos,
      );

      // Totales en USD
      if (!porMonedaUSD[moneda]) porMonedaUSD[moneda] = { ingresos: 0, egresos: 0, neto: 0 };
      if (esIngreso) {
        porMonedaUSD[moneda].ingresos += montoUSD;
      } else {
        porMonedaUSD[moneda].egresos += montoUSD;
      }
      porMonedaUSD[moneda].neto = this.round2(
        porMonedaUSD[moneda].ingresos - porMonedaUSD[moneda].egresos,
      );

      porTipo[m.tipo] = this.round2((porTipo[m.tipo] ?? 0) + montoUSD);
    }
    // Redondear totales por moneda para evitar ruido de coma flotante.
    for (const key of Object.keys(porMoneda)) {
      const r = porMoneda[key];
      r.ingresos = this.round2(r.ingresos);
      r.egresos = this.round2(r.egresos);
      r.neto = this.round2(r.ingresos - r.egresos);
    }
    for (const key of Object.keys(porMonedaUSD)) {
      const r = porMonedaUSD[key];
      r.ingresos = this.round2(r.ingresos);
      r.egresos = this.round2(r.egresos);
      r.neto = this.round2(r.ingresos - r.egresos);
    }
    this.finalizarAcumuladoPropietario(salidasPropietario);

    return {
      desde: desdeDate.toISOString().split('T')[0],
      hasta: hastaDate.toISOString().split('T')[0],
      periodo: query.periodo ?? 'PERSONALIZADO',
      totalMovimientos: movimientos.length,
      // Aliases históricos expresados ahora en USD para no sumar monedas distintas.
      totalIngresos: this.round2(totalIngresosUSD),
      totalEgresos: this.round2(totalEgresosUSD),
      saldoNeto: this.round2(totalIngresosUSD - totalEgresosUSD),
      totalIngresosUSD: this.round2(totalIngresosUSD),
      totalIngresosOperativosUSD: this.round2(totalIngresosOperativosUSD),
      totalIngresosCajaUSD: this.round2(totalIngresosUSD),
      totalEgresosUSD: this.round2(totalEgresosUSD),
      saldoNetoUSD: this.round2(totalIngresosUSD - totalEgresosUSD),
      totalEgresosOperativosUSD: this.round2(totalEgresosOperativosUSD),
      totalSalidasPropietarioUSD: this.round2(salidasPropietario.totalUSD),
      totalPropietarioUSD: this.round2(thony.totalUSD),
      totalFondoReservaAportesUSD: this.round2(fondoReserva.totalUSD),
      totalFondoReservaRetirosUSD: this.round2(fondoReservaRetiros.totalUSD),
      gananciaNetaNegocioUSD: this.round2(
        totalIngresosOperativosUSD - totalEgresosOperativosUSD,
      ),
      salidasPropietario: {
        ...salidasPropietario,
        thony,
        fondoReserva,
        fondoReservaRetiros: {
          ...fondoReservaRetiros,
          movimientos: movimientos
            .filter((m) => this.esRetiroFondoReserva(m))
            .map((m) => ({
              ...m,
              montoUSD: this.round2(this.toBase(m.moneda as Moneda, Number(m.monto))),
              esSalidaPropietario: false,
              categoriaDistribucion: 'fondoReserva' as const,
            })),
        },
      },
      tasasPorUSD: this.tasasCambioService.getTasas(),
      porMoneda,
      porMonedaUSD,
      porTipo,
      porDia,
      movimientos,
    };
  }

  /**
   * Detalle completo de una sesión: sesión + movimientos + cálculos por moneda.
   * Normaliza a la moneda base para la diferencia de cierre.
   */
  async detallesCompleto(sesionId: string) {
    const sesion = await this.findSesion(sesionId);

    const movimientos = sesion.movimientos ?? (await this.listMovimientos(sesionId));

    // Totales por moneda en moneda nativa
    const porMoneda: Record<
      string,
      { ingresos: number; egresos: number; neto: number }
    > = {};
    // Totales por moneda convertidos a USD
    const porMonedaUSD: Record<
      string,
      { ingresos: number; egresos: number; neto: number }
    > = {};

    let totalIngresosBase = 0;
    let totalIngresosOperativosBase = 0;
    let totalEgresosBase = 0;
    let totalEgresosOperativosBase = 0;
    const salidasPropietario = this.nuevoAcumuladoPropietario();
    const thony = this.nuevoResumenDistribucion();
    const fondoReserva = this.nuevoResumenDistribucion();
    const fondoReservaRetiros = this.nuevoResumenDistribucion();

    for (const m of movimientos) {
      const moneda = m.moneda as Moneda;
      const esIngreso = this.esEntrada(m);
      const esPropietario = this.esSalidaPropietario(m);
      const esRetiroFondo = this.esRetiroFondoReserva(m);
      const monto = Number(m.monto);
      const montoUSD = this.toBase(moneda, monto);

      // Totales en moneda nativa
      if (!porMoneda[moneda]) porMoneda[moneda] = { ingresos: 0, egresos: 0, neto: 0 };
      if (esIngreso) {
        porMoneda[moneda].ingresos += monto;
        totalIngresosBase += montoUSD;
        if (esRetiroFondo) {
          this.acumularDistribucion(fondoReservaRetiros, m, monto, montoUSD);
        } else {
          totalIngresosOperativosBase += montoUSD;
        }
      } else {
        porMoneda[moneda].egresos += monto;
        totalEgresosBase += montoUSD;
        if (esPropietario) {
          salidasPropietario.totalUSD += montoUSD;
          salidasPropietario.totalPorMonedaOriginal[moneda] += monto;
          this.acumularDistribucion(
            this.categoriaDistribucion(m) === 'thony' ? thony : fondoReserva,
            m,
            monto,
            montoUSD,
          );
        } else {
          totalEgresosOperativosBase += montoUSD;
        }
      }
      porMoneda[moneda].neto = this.round2(
        porMoneda[moneda].ingresos - porMoneda[moneda].egresos,
      );

      // Totales en USD
      if (!porMonedaUSD[moneda]) porMonedaUSD[moneda] = { ingresos: 0, egresos: 0, neto: 0 };
      if (esIngreso) {
        porMonedaUSD[moneda].ingresos += montoUSD;
      } else {
        porMonedaUSD[moneda].egresos += montoUSD;
      }
      porMonedaUSD[moneda].neto = this.round2(
        porMonedaUSD[moneda].ingresos - porMonedaUSD[moneda].egresos,
      );
    }
    for (const key of Object.keys(porMoneda)) {
      const r = porMoneda[key];
      r.ingresos = this.round2(r.ingresos);
      r.egresos = this.round2(r.egresos);
      r.neto = this.round2(r.ingresos - r.egresos);
    }
    for (const key of Object.keys(porMonedaUSD)) {
      const r = porMonedaUSD[key];
      r.ingresos = this.round2(r.ingresos);
      r.egresos = this.round2(r.egresos);
      r.neto = this.round2(r.ingresos - r.egresos);
    }

    const saldoEsperado = this.round2(
      this.totalEnBase(sesion.saldoInicial) + totalIngresosBase - totalEgresosBase,
    );

    const saldoFinalBase = this.totalEnBase(sesion.saldoFinal);
    // Mismo fallback que getResumen: si no hay desglose saldoFinal, usar el monto real.
    const diferencia =
      sesion.saldoFinal != null
        ? this.round2(saldoFinalBase - saldoEsperado)
        : sesion.montoCierreReal != null
          ? this.round2(Number(sesion.montoCierreReal) - saldoEsperado)
          : null;
    this.finalizarAcumuladoPropietario(salidasPropietario);

    return {
      sesion,
      movimientos,
      totalIngresos: this.round2(totalIngresosBase),
      totalEgresos: this.round2(totalEgresosBase),
      totalIngresosCajaUSD: this.round2(totalIngresosBase),
      totalEgresosCajaUSD: this.round2(totalEgresosBase),
      totalIngresosOperativosUSD: this.round2(totalIngresosOperativosBase),
      totalEgresosOperativosUSD: this.round2(totalEgresosOperativosBase),
      totalSalidasPropietarioUSD: this.round2(salidasPropietario.totalUSD),
      totalPropietarioUSD: this.round2(thony.totalUSD),
      totalFondoReservaAportesUSD: this.round2(fondoReserva.totalUSD),
      totalFondoReservaRetirosUSD: this.round2(fondoReservaRetiros.totalUSD),
      gananciaNetaNegocioUSD: this.round2(
        totalIngresosOperativosBase - totalEgresosOperativosBase,
      ),
      salidasPropietario: {
        ...salidasPropietario,
        thony,
        fondoReserva,
        fondoReservaRetiros: {
          ...fondoReservaRetiros,
          movimientos: movimientos
            .filter((m) => this.esRetiroFondoReserva(m))
            .map((m) => ({
              ...m,
              montoUSD: this.round2(this.toBase(m.moneda as Moneda, Number(m.monto))),
              esSalidaPropietario: false,
              categoriaDistribucion: 'fondoReserva' as const,
            })),
        },
      },
      saldoEsperado,
      diferencia,
      porMoneda,
      porMonedaUSD,
    };
  }

  /**
   * Reporte consolidado multimoneda con cálculo exacto de conversiones.
   *
   * Reglas de negocio:
   * - Cada movimiento se convierte individualmente a USD usando toBase()
   *   (tasas configuradas en el .env, sin estimaciones).
   * - Distribución de utilidad = EGRESO_MANUAL con concepto "thony" o
   *   "fondo reserva" (case-insensitive). Se separa en:
   *     · Propietario: retiro del propietario.
   *     · Fondo de Reserva: aporte (sale de caja) o retiro (vuelve a caja).
   * - Ganancia neta del negocio = ingresos operativos - egresos operativos.
   *   La distribución NO se resta de la ganancia (no es gasto operativo).
   * - Saldo neto de caja = ingresos de caja - egresos operativos -
   *   distribución neta. Un retiro del fondo suma efectivo pero no ingreso.
   */
  async getReporteConsolidado(query: ReportePorFechaQueryDto): Promise<ReporteConsolidado> {
    const { usuario } = query;

    // Punto 5: si el período es COMPLETO, derivar el inicio REAL desde la primera
    // transacción en la BD, en vez de confiar en un sentinel ('2020-01-01').
    let desde = query.desde;
    let hasta = query.hasta;
    if (query.periodo === PeriodoCaja.COMPLETO) {
      const rango = await this.calcularRango(query);
      hasta = this.formatFecha(rango.hasta);
      // Inicio REAL: primera transacción existente (si no hay ninguna, el piso del rango).
      const primerMov = await this.fechaPrimerMovimiento();
      desde = this.formatFecha(primerMov ?? rango.desde);
    } else if (!desde && !hasta) {
      // Períodos predefinidos (SEMANAL/MENSUAL) o sin filtros: usar el rango
      // calculado; NO confundirlo con COMPLETO ni usar la primera transacción histórica.
      const rango = await this.calcularRango(query);
      desde = this.formatFecha(rango.desde);
      hasta = this.formatFecha(rango.hasta);
    }
    if (!desde || !hasta) {
      throw new BadRequestException('Rango de fechas inválido: se requieren desde y hasta');
    }

    // Rango de fechas inclusivo (mismo cálculo que reportesPorFecha)
    const desdeDate = new Date(`${desde}T00:00:00.000Z`);
    const hastaDate = new Date(`${hasta}T23:59:59.999Z`);

    if (Number.isNaN(desdeDate.getTime()) || Number.isNaN(hastaDate.getTime())) {
      throw new BadRequestException('Rango de fechas inválido');
    }
    if (desdeDate > hastaDate) {
      throw new BadRequestException('desde no puede ser posterior a hasta');
    }

    // Los totales se agregan en la BD (una fila por moneda/dirección/clasificación)
    // y solo se traen a memoria los movimientos de distribución para el detalle.
    const [agregados, distribucionMovimientos, fondoRetirosMovimientos] =
      await Promise.all([
        this.getMovimientosAgregados({
          desde: desdeDate,
          hasta: hastaDate,
          usuarioId: usuario,
        }),
        this.getMovimientosPropietario(desdeDate, hastaDate, usuario),
        this.getMovimientosFondoReservaRetiros(desdeDate, hastaDate, usuario),
      ]);

    // Inicializar acumuladores para las 4 monedas soportadas
    const monedas: Moneda[] = [Moneda.USD, Moneda.USDT, Moneda.COP, Moneda.BS];

    const zeros = (): Record<Moneda, number> => ({
      [Moneda.USD]: 0,
      [Moneda.USDT]: 0,
      [Moneda.COP]: 0,
      [Moneda.BS]: 0,
    });

    const ingresosPorMonedaOriginal = zeros();
    const ingresosPorMonedaUSD = zeros();
    const egresosOperativosPorMonedaOriginal = zeros();
    const egresosOperativosPorMonedaUSD = zeros();
    const thonyPorMonedaOriginal = zeros();
    const fondoReservaPorMonedaOriginal = zeros();
    const fondoRetirosPorMonedaOriginal = zeros();

    let totalIngresosCajaUSD = 0;
    let totalIngresosUSD = 0; // ingresos operativos (sin retiros del fondo)
    let totalEgresosOperativosUSD = 0; // egresos normales (sin distribución)
    let totalPropietarioUSD = 0;
    let totalFondoReservaAportesUSD = 0;
    let totalFondoReservaRetirosUSD = 0;
    let totalMovimientos = 0;

    const categoriaDistribucion = (
      m: MovimientoCaja,
    ): 'thony' | 'fondoReserva' =>
      (m.concepto ?? '').toLowerCase().includes(CONCEPTO_THONY)
        ? 'thony'
        : 'fondoReserva';

    const salidasPropietarioMovimientos: MovimientoConUSD[] =
      distribucionMovimientos
        .filter((m) => !this.esEntrada(m))
        .map((m) => ({
          ...m,
          montoUSD: this.round2(this.toBase(m.moneda as Moneda, Number(m.monto))),
          esSalidaPropietario: true,
          categoriaDistribucion: categoriaDistribucion(m),
        }));

    const fondoRetirosDetalle: MovimientoConUSD[] = fondoRetirosMovimientos
      .filter((m) => this.esRetiroFondoReserva(m))
      .map((m) => ({
        ...m,
        montoUSD: this.round2(this.toBase(m.moneda as Moneda, Number(m.monto))),
        esSalidaPropietario: false,
        categoriaDistribucion: 'fondoReserva',
      }));

    for (const row of agregados) {
      // VALIDACIÓN (punto 9): toda transacción debe tener moneda y monto válidos.
      if (!row.moneda || !monedas.includes(row.moneda as Moneda)) {
        throw new BadRequestException(
          `Movimiento sin moneda válida (valor: ${String(row.moneda)})`,
        );
      }
      const monto = Number(row.total ?? 0);
      if (!Number.isFinite(monto)) {
        throw new BadRequestException(
          `Movimiento sin monto válido (valor: ${String(row.total)})`,
        );
      }

      const moneda = row.moneda as Moneda;
      const montoUSD = this.toBase(moneda, monto);
      const cantidad = Number(row.cantidad ?? 0);
      totalMovimientos += cantidad;

      // Dirección explícita; fallback a la derivada del tipo para filas históricas
      // (la consulta SQL ya aplica el mismo fallback).
      const esEntrada = row.direccion === DireccionMovimiento.ENTRADA;
      const esDistribucion = !esEntrada && esVerdadero(row.es_thony);
      const esFondoReserva = esVerdadero(row.es_fondo_reserva);

      if (esEntrada) {
        totalIngresosCajaUSD = this.round2(totalIngresosCajaUSD + montoUSD);
        if (esFondoReserva) {
          // Retiro del fondo: vuelve efectivo a la caja, NO es ingreso operativo.
          fondoRetirosPorMonedaOriginal[moneda] = this.round2(
            fondoRetirosPorMonedaOriginal[moneda] + monto,
          );
          totalFondoReservaRetirosUSD = this.round2(
            totalFondoReservaRetirosUSD + montoUSD,
          );
        } else {
          ingresosPorMonedaOriginal[moneda] = this.round2(
            ingresosPorMonedaOriginal[moneda] + monto,
          );
          ingresosPorMonedaUSD[moneda] = this.round2(
            ingresosPorMonedaUSD[moneda] + montoUSD,
          );
          totalIngresosUSD = this.round2(totalIngresosUSD + montoUSD);
        }
      } else if (esDistribucion) {
        // Distribución de utilidad (no es gasto operativo): se separa Propietario
        // (retiro del propietario) de los aportes al fondo de reserva.
        if (esFondoReserva) {
          fondoReservaPorMonedaOriginal[moneda] = this.round2(
            fondoReservaPorMonedaOriginal[moneda] + monto,
          );
          totalFondoReservaAportesUSD = this.round2(
            totalFondoReservaAportesUSD + montoUSD,
          );
        } else {
          thonyPorMonedaOriginal[moneda] = this.round2(
            thonyPorMonedaOriginal[moneda] + monto,
          );
          totalPropietarioUSD = this.round2(totalPropietarioUSD + montoUSD);
        }
      } else {
        // Egreso operativo normal (EGRESO_MANUAL sin distribución, o anulación de venta)
        egresosOperativosPorMonedaOriginal[moneda] = this.round2(
          egresosOperativosPorMonedaOriginal[moneda] + monto,
        );
        egresosOperativosPorMonedaUSD[moneda] = this.round2(
          egresosOperativosPorMonedaUSD[moneda] + montoUSD,
        );
        totalEgresosOperativosUSD = this.round2(totalEgresosOperativosUSD + montoUSD);
      }
    }

    const totalSalidasPropietarioUSD = this.round2(
      totalPropietarioUSD + totalFondoReservaAportesUSD,
    );
    const salidasPropietarioPorMonedaOriginal = zeros();
    for (const moneda of monedas) {
      salidasPropietarioPorMonedaOriginal[moneda] = this.round2(
        thonyPorMonedaOriginal[moneda] + fondoReservaPorMonedaOriginal[moneda],
      );
    }

    const thonyDetalle = this.finalizarAcumuladoPropietario({
      totalUSD: totalSalidasPropietarioUSD,
      totalPorMonedaOriginal: salidasPropietarioPorMonedaOriginal,
      equivalentes: {
        [Moneda.USD]: 0,
        [Moneda.USDT]: 0,
        [Moneda.COP]: 0,
        [Moneda.BS]: 0,
      },
      aviso: '',
    });

    // NETO por moneda = ingresos operativos - egresos operativos (moneda original).
    // La distribución de utilidad va en columnas aparte.
    const netoPorMonedaOriginal = zeros();
    const netoPorMonedaUSD = zeros();
    for (const moneda of monedas) {
      netoPorMonedaOriginal[moneda] = this.round2(
        ingresosPorMonedaOriginal[moneda] - egresosOperativosPorMonedaOriginal[moneda],
      );
      netoPorMonedaUSD[moneda] = this.round2(
        ingresosPorMonedaUSD[moneda] - egresosOperativosPorMonedaUSD[moneda],
      );
    }

    // Ganancia neta del negocio = ingresos operativos - egresos operativos.
    const gananciaNetaNegocioUSD = this.round2(
      totalIngresosUSD - totalEgresosOperativosUSD,
    );

    // INVARIANTE (punto 9): la suma de los netos por moneda convertidos a USD
    // debe coincidir con la ganancia neta del negocio.
    const sumNetosUSD = this.round2(
      monedas.reduce((acc, mon) => acc + netoPorMonedaUSD[mon], 0),
    );
    if (Math.abs(sumNetosUSD - gananciaNetaNegocioUSD) > 0.01) {
      throw new BadRequestException(
        `Inconsistencia en el reporte: la suma de netos por moneda (${sumNetosUSD} USD) ` +
          `no coincide con la ganancia neta (${gananciaNetaNegocioUSD} USD)`,
      );
    }

    // Saldo neto de caja = ingresos de caja - egresos operativos - distribución.
    // (Los retiros del fondo ya están sumados en totalIngresosCajaUSD).
    const saldoNetoUSD = this.round2(
      totalIngresosCajaUSD -
        totalEgresosOperativosUSD -
        totalPropietarioUSD -
        totalFondoReservaAportesUSD,
    );

    // Porcentaje de distribución total sobre los ingresos operativos.
    const porcentajeSobreIngresos =
      totalIngresosUSD > 0
        ? this.round2((totalSalidasPropietarioUSD / totalIngresosUSD) * 100)
        : 0;

    // Tasas de cambio usadas (valores fijos desde env, sin tabla ni endpoint).
    const tasasUsadas: TasaCambioUsada[] = monedas.map((moneda) => ({
      moneda,
      tasaPorUSD: this.getTasa(moneda),
    }));

    // Calcular días del período inclusivo usando fechas UTC (sin el +1 extra
    // que producía hastaDate a las 23:59:59.999).
    const MS_POR_DIA = 1000 * 60 * 60 * 24;
    const desdeDiaUTC = Date.UTC(
      desdeDate.getUTCFullYear(),
      desdeDate.getUTCMonth(),
      desdeDate.getUTCDate(),
    );
    const hastaDiaUTC = Date.UTC(
      hastaDate.getUTCFullYear(),
      hastaDate.getUTCMonth(),
      hastaDate.getUTCDate(),
    );
    const diffDays = Math.floor((hastaDiaUTC - desdeDiaUTC) / MS_POR_DIA) + 1;

    return {
      totalIngresosUSD,
      totalIngresosOperativosUSD: totalIngresosUSD,
      totalIngresosCajaUSD,
      totalEgresosOperativosUSD,
      totalSalidasPropietarioUSD,
      totalPropietarioUSD,
      totalFondoReservaAportesUSD,
      totalFondoReservaRetirosUSD,
      saldoNetoUSD,
      gananciaNetaNegocioUSD,
      ingresosPorMonedaOriginal,
      ingresosPorMonedaUSD,
      egresosOperativosPorMonedaOriginal,
      egresosOperativosPorMonedaUSD,
      netoPorMonedaOriginal,
      netoPorMonedaUSD,
      salidasPropietario: {
        movimientos: salidasPropietarioMovimientos,
        totalUSD: totalSalidasPropietarioUSD,
        equivalentes: thonyDetalle.equivalentes,
        aviso: thonyDetalle.aviso,
        totalPorMonedaOriginal: salidasPropietarioPorMonedaOriginal,
        porcentajeSobreIngresos,
        thony: {
          totalUSD: this.round2(totalPropietarioUSD),
          totalPorMonedaOriginal: thonyPorMonedaOriginal,
        },
        fondoReserva: {
          totalUSD: this.round2(totalFondoReservaAportesUSD),
          totalPorMonedaOriginal: fondoReservaPorMonedaOriginal,
        },
        fondoReservaRetiros: {
          totalUSD: this.round2(totalFondoReservaRetirosUSD),
          totalPorMonedaOriginal: fondoRetirosPorMonedaOriginal,
          movimientos: fondoRetirosDetalle,
        },
      },
      tasasUsadas,
      desde,
      hasta,
      diffDays,
      totalMovimientos,
    };
  }

  // ======================== FONDO DE RESERVA - MÉTODOS PÚBLICOS ========================

  /** Obtiene la configuración actual del fondo de reserva. */
  async getConfigFondoReserva(): Promise<ConfigFondoReserva> {
    return this.getConfigFondo();
  }

  /** Actualiza la configuración del fondo de reserva. */
  async actualizarConfigFondoReserva(dto: ActualizarConfigFondoReservaDto): Promise<ConfigFondoReserva> {
    const config = await this.getConfigFondo();
    if (dto.porcentajeAutomatico !== undefined) config.porcentajeAutomatico = dto.porcentajeAutomatico;
    if (dto.activo !== undefined) config.activo = dto.activo;
    return this.configFondoReservaRepository.save(config);
  }

  /**
   * Ajusta manualmente el fondo de reserva del mes actual.
   *
   * - APORTE: registra un EGRESO_MANUAL (el efectivo sale de la caja) y suma al
   *   acumulado del mes.
   * - RETIRO: registra un INGRESO_MANUAL (el efectivo vuelve a la caja) y resta
   *   del acumulado del mes. No se puede retirar más de lo acumulado este mes.
   *
   * Siempre requiere una caja abierta: se usa `dto.sesionCajaId` si viene, o la
   * sesión global activa (caja compartida).
   */
  async ajustarFondoReserva(
    dto: AjusteFondoReservaDto,
    usuarioId: string,
  ): Promise<FondoReservaCaja> {
    let sesionCajaId = dto.sesionCajaId;
    if (!sesionCajaId) {
      const activa = await this.getSesionActiva();
      if (!activa) {
        throw new BadRequestException(
          'No hay caja abierta. Ábrela antes de ajustar el fondo de reserva.',
        );
      }
      sesionCajaId = activa.id;
    }

    return this.dataSource.transaction(async (manager) => {
      const fondoRepo = manager.getRepository(FondoReservaCaja);

      // Bloquear primero la sesión (mismo orden que registrarMovimiento) para
      // que un ingreso concurrente, que bloquea sesión -> fondo, no produzca
      // un deadlock con este ajuste.
      const sesionRepo = manager.getRepository(SesionCaja);
      const sesion = await sesionRepo.findOne({
        where: { id: sesionCajaId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!sesion) {
        throw new BadRequestException(
          `Sesión de caja ${sesionCajaId} no encontrada`,
        );
      }
      if (sesion.estado === EstadoCaja.CERRADA) {
        throw new BadRequestException('La sesión de caja está cerrada');
      }

      const ahora = new Date();
      const mes = ahora.getMonth() + 1; // 1-12
      const anio = ahora.getFullYear();

      const fondo = await this.getOrCreateFondoMes(mes, anio, manager);
      const totalActualUSD = this.getTotalAcumuladoUSD(fondo);
      const montoUSD = this.round2(this.toBase(dto.moneda, dto.monto));
      const desglose = fondo.desglosePorMoneda ?? {};
      const saldoMonedaActual = Number(desglose[dto.moneda] ?? 0);
      if (!Number.isFinite(saldoMonedaActual) || saldoMonedaActual < 0) {
        throw new InternalServerErrorException(
          `El saldo acumulado del fondo en ${dto.moneda} no es válido; revisa el registro del mes en la base de datos.`,
        );
      }

      const esAporte = dto.tipo === 'APORTE';

      if (!esAporte && dto.monto > saldoMonedaActual) {
        throw new BadRequestException(
          `No puedes retirar más de lo acumulado en ${dto.moneda} (${saldoMonedaActual.toFixed(2)} ${dto.moneda}).`,
        );
      }

      if (!esAporte && montoUSD > totalActualUSD) {
        throw new BadRequestException(
          `No puedes retirar más de lo acumulado este mes (${totalActualUSD.toFixed(2)} USD).`,
        );
      }

      const detalle = dto.concepto?.trim() ? ` - ${dto.concepto.trim()}` : '';
      const concepto = `${esAporte ? 'Aporte manual' : 'Retiro'} Fondo Reserva${detalle}`;

      await this.registrarMovimiento(
        {
          sesionCajaId,
          usuarioId,
          tipo: esAporte ? 'EGRESO' : 'INGRESO',
          tipoMovimiento: esAporte
            ? TipoMovimiento.EGRESO_MANUAL
            : TipoMovimiento.INGRESO_MANUAL,
          monto: dto.monto,
          moneda: dto.moneda,
          concepto,
        },
        manager,
      );

      // Actualizar el acumulado contable del fondo del mes.
      fondo.totalAcumuladoUSD = this.round2(
        totalActualUSD + (esAporte ? montoUSD : -montoUSD),
      );
      fondo.totalMovimientos += 1;

      desglose[dto.moneda] = this.round2(
        esAporte ? saldoMonedaActual + dto.monto : saldoMonedaActual - dto.monto,
      );
      fondo.desglosePorMoneda = desglose;

      return fondoRepo.save(fondo);
    });
  }

  /** Obtiene el estado del fondo de reserva para el mes actual. */
  async getFondoReservaActual(): Promise<{
    mes: number;
    anio: number;
    totalAcumuladoUSD: number;
    desglosePorMoneda: Record<string, number>;
    totalMovimientos: number;
    configuracion: { porcentajeAutomatico: number; activo: boolean };
  }> {
    const ahora = new Date();
    const mes = ahora.getMonth() + 1;
    const anio = ahora.getFullYear();

    const fondo = await this.getOrCreateFondoMes(mes, anio);
    const config = await this.getConfigFondo();

    return {
      mes,
      anio,
      totalAcumuladoUSD: this.getTotalAcumuladoUSD(fondo),
      desglosePorMoneda: fondo.desglosePorMoneda ?? {},
      totalMovimientos: fondo.totalMovimientos,
      configuracion: {
        porcentajeAutomatico: config.porcentajeAutomatico,
        activo: config.activo,
      },
    };
  }

  /** Obtiene el historial del fondo de reserva (últimos N meses). */
  async getHistorialFondoReserva(limit: number = 12): Promise<FondoReservaCaja[]> {
    return this.fondoReservaRepository.find({
      order: { anio: 'DESC', mes: 'DESC' },
      take: limit,
    });
  }
}

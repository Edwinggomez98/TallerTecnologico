import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource } from "typeorm";
import { OrdenServicio } from "../entities/orden-servicio.entity";
import { SesionCaja } from "../entities/sesion-caja.entity";
import { MovimientoCaja } from "../entities/movimiento-caja.entity";
import {
  DireccionMovimiento,
  EstadoServicio,
  EstadoCaja,
  Moneda,
} from "../entities/enums";
import {
  MovimientoAgregadoRow,
  TasasCambioService,
  buildMovimientosAgregadosQuery,
  esVerdadero,
} from "../common";
import {
  DashboardSummaryDto,
  EquipoPendienteDto,
  ResumenCajaDto,
} from "./dashboard.dto";

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(OrdenServicio)
    private readonly ordenRepository: Repository<OrdenServicio>,
    @InjectRepository(SesionCaja)
    private readonly sesionRepository: Repository<SesionCaja>,
    @InjectRepository(MovimientoCaja)
    private readonly movimientoRepository: Repository<MovimientoCaja>,
    private readonly dataSource: DataSource,
    private readonly tasasCambioService: TasasCambioService,
  ) {}

  async getSummary(): Promise<DashboardSummaryDto> {
    const [equiposPendientes, resumenCaja] = await Promise.all([
      this.getEquiposPendientes(),
      this.getResumenCaja(),
    ]);

    const totalEquiposPendientes = equiposPendientes.length;
    const totalEnReparacion = equiposPendientes.filter(
      (e) =>
        e.estado === EstadoServicio.EN_REVISION ||
        e.estado === EstadoServicio.ESPERANDO_REPUESTO ||
        e.estado === EstadoServicio.REPARADO,
    ).length;
    const totalListosEntrega = equiposPendientes.filter(
      (e) => e.estado === EstadoServicio.REPARADO,
    ).length;

    return {
      equiposPendientes,
      resumenCaja,
      totalEquiposPendientes,
      totalEnReparacion,
      totalListosEntrega,
    };
  }

  private async getEquiposPendientes(): Promise<EquipoPendienteDto[]> {
    const ordenes = await this.ordenRepository
      .createQueryBuilder("o")
      .leftJoinAndSelect("o.tecnico", "tecnico")
      .where("o.estado NOT IN (:...estadosExcluidos)", {
        estadosExcluidos: [EstadoServicio.ENTREGADO, EstadoServicio.CANCELADO],
      })
      .orderBy("o.createdAt", "DESC")
      .take(20)
      .getMany();

    return ordenes.map((orden) => {
      const equipo = orden.marcaModelo
        ? `${orden.tipoEquipo} ${orden.marcaModelo}`
        : orden.tipoEquipo;
      return {
        id: orden.id,
        numeroOrden: orden.numeroOrden,
        clienteNombre: orden.clienteNombre,
        clienteTelefono: orden.clienteTelefono,
        tipoEquipo: orden.tipoEquipo,
        marcaModelo: orden.marcaModelo,
        equipo,
        estado: orden.estado,
        montoEstimado: Number(orden.montoEstimado),
        montoEstimadoMoneda: orden.montoEstimadoMoneda ?? 'USD',
        abonoInicial: Number(orden.abonoInicial),
        saldoPendiente: Math.max(
          0,
          Number(orden.total) - Number(orden.abonoInicial),
        ),
        createdAt: orden.createdAt,
      };
    });
  }

  private async getResumenCaja(): Promise<ResumenCajaDto> {
    // Buscar la sesión activa más reciente (puede ser de cualquier usuario para vista admin)
    const sesionActiva = await this.sesionRepository.findOne({
      where: { estado: EstadoCaja.ABIERTA },
      order: { fechaApertura: "DESC" },
      relations: ["usuario"],
    });

    const empty = this.emptyResumenCaja();

    if (!sesionActiva) {
      // ---- Hay caja cerrada: mostrar el saldo final de la última sesión cerrada ----
      const ultimaCerrada = await this.sesionRepository.findOne({
        where: { estado: EstadoCaja.CERRADA },
        order: { fechaCierre: "DESC" },
        relations: ["usuario"],
      });
      if (ultimaCerrada) {
        empty.saldoFinalPorMoneda = this.saldosToRecord(ultimaCerrada.saldoFinal);
        empty.saldoInicialPorMoneda = this.saldosToRecord(ultimaCerrada.saldoInicial);
        empty.saldoEsperado = 0;
      }
      return empty;
    }

    // Agregar en la BD (una fila por moneda/dirección/Propietario) en vez de cargar
    // todos los movimientos de la sesión. La última transacción va aparte.
    const { sql, params } = buildMovimientosAgregadosQuery({
      sesionCajaId: sesionActiva.id,
    });
    const [agregados, ultimaTransaccion] = await Promise.all([
      this.movimientoRepository.query(sql, params) as Promise<
        MovimientoAgregadoRow[]
      >,
      this.movimientoRepository.findOne({
        where: { sesionCajaId: sesionActiva.id },
        order: { createdAt: "DESC" },
      }),
    ]);

    const tasasPorUSD = this.tasasCambioService.getTasas();
    const toUSD = (monto: number, moneda: Moneda): number =>
      this.tasasCambioService.toUSD(moneda, monto);
    const salidasPropietarioPorMoneda: Record<Moneda, number> = {
      [Moneda.USD]: 0,
      [Moneda.USDT]: 0,
      [Moneda.COP]: 0,
      [Moneda.BS]: 0,
    };

    let ingresosHoy = 0; // ingresos operativos en USD
    let ingresosCajaHoy = 0; // ingresos de caja (incluye retiros del fondo)
    let egresosHoy = 0; // equivalente en USD
    let egresosOperativosHoy = 0;
    let salidasPropietarioUSD = 0;
    let numeroTransacciones = 0;
    const porMoneda: Record<string, number> = {};

    // Saldo inicial por moneda
    const saldoInicialPorMoneda = this.saldosToRecord(sesionActiva.saldoInicial);

    // Acumular por moneda (neto en moneda NATIVA para el detalle por moneda)
    // y totales en USD equivalente (ingresos/egresos/saldo).
    for (const row of agregados) {
      const moneda = row.moneda as Moneda;
      const monto = Number(row.total ?? 0);
      numeroTransacciones += Number(row.cantidad ?? 0);

      // Neto por moneda en su moneda nativa (para el bloque "saldo por moneda").
      const esEntrada = row.direccion === DireccionMovimiento.ENTRADA;
      const esPropietario = !esEntrada && esVerdadero(row.es_thony);
      const esFondoReserva = esVerdadero(row.es_fondo_reserva);
      const netoNativo = esEntrada ? monto : -monto;
      porMoneda[moneda] = (porMoneda[moneda] ?? 0) + netoNativo;

      const usd = toUSD(monto, moneda);
      if (!Number.isFinite(usd)) {
        throw new Error(
          `No se pudo convertir a USD el movimiento de ${String(moneda)} (${monto})`,
        );
      }
      if (!esEntrada) {
        egresosHoy += usd;
        if (esPropietario) {
          salidasPropietarioUSD += usd;
          salidasPropietarioPorMoneda[moneda] += monto;
        } else {
          egresosOperativosHoy += usd;
        }
      } else {
        ingresosCajaHoy += usd;
        // Un retiro del fondo de reserva devuelve efectivo a la caja: no es
        // ingreso operativo y no debe inflar la ganancia del negocio.
        if (!esFondoReserva) {
          ingresosHoy += usd;
        }
      }
    }

    // saldo esperado POR MONEDA = saldoInicial + neto por moneda
    const saldoEsperadoPorMoneda: Record<string, number> = { ...saldoInicialPorMoneda };
    for (const [moneda, neto] of Object.entries(porMoneda)) {
      saldoEsperadoPorMoneda[moneda] =
        (saldoEsperadoPorMoneda[moneda] ?? 0) + neto;
    }

    const montoApertura = (sesionActiva.saldoInicial ?? []).reduce(
      (total, saldo) =>
        total + toUSD(Number(saldo.saldo), saldo.moneda as Moneda),
      0,
    );
    const saldoEsperado = montoApertura + ingresosCajaHoy - egresosHoy;
    const equivalentesPropietario = {
      [Moneda.USD]: salidasPropietarioUSD,
      [Moneda.USDT]: this.tasasCambioService.fromUSD(Moneda.USDT, salidasPropietarioUSD),
      [Moneda.COP]: this.tasasCambioService.fromUSD(Moneda.COP, salidasPropietarioUSD),
      [Moneda.BS]: this.tasasCambioService.fromUSD(Moneda.BS, salidasPropietarioUSD),
    };
    const avisoSalidasPropietario =
      `Salidas Propietario: ${equivalentesPropietario[Moneda.USD].toFixed(2)} USD, ` +
      `${equivalentesPropietario[Moneda.BS].toFixed(2)} Bs, ` +
      `${equivalentesPropietario[Moneda.COP].toFixed(2)} COP, ` +
      `${equivalentesPropietario[Moneda.USDT].toFixed(2)} USDT`;

    return {
      sesionActiva: true,
      tasasPorUSD,
      montoApertura: Number(montoApertura.toFixed(2)),
      ingresosHoy: Number(ingresosHoy.toFixed(2)),
      egresosHoy: Number(egresosHoy.toFixed(2)),
      egresosOperativosHoy: Number(egresosOperativosHoy.toFixed(2)),
      salidasPropietarioUSD: Number(salidasPropietarioUSD.toFixed(2)),
      gananciaNetaNegocioUSD: Number((ingresosHoy - egresosOperativosHoy).toFixed(2)),
      avisoSalidasPropietario,
      salidasPropietarioPorMoneda,
      saldoEsperado: Number(saldoEsperado.toFixed(2)),
      saldoEsperadoPorMoneda,
      // Si la sesión está activa, aún no hay saldo final
      saldoFinalPorMoneda: null,
      saldoInicialPorMoneda,
      montoCierreReal: sesionActiva.montoCierreReal != null
        ? Number(sesionActiva.montoCierreReal)
        : null,
      diferencia:
        sesionActiva.montoCierreReal != null
          ? Number(sesionActiva.montoCierreReal) - saldoEsperado
          : null,
      numeroTransacciones,
      ultimaTransaccion: ultimaTransaccion
        ? {
            id: ultimaTransaccion.id,
            sesionCajaId: ultimaTransaccion.sesionCajaId,
            referenciaId: ultimaTransaccion.referenciaId ?? null,
            concepto: ultimaTransaccion.concepto,
            monto: Number(ultimaTransaccion.monto),
            moneda: ultimaTransaccion.moneda,
            tipo: ultimaTransaccion.tipo,
            createdAt: ultimaTransaccion.createdAt,
          }
        : undefined,
    };
  }

  /** Convierte [{moneda, saldo}] a Record<string, number>. */
  private saldosToRecord(
    saldos: { moneda: string; saldo: number }[] | null | undefined,
  ): Record<string, number> {
    const record: Record<string, number> = {};
    for (const s of saldos ?? []) {
      if (s?.moneda && s.saldo != null) record[s.moneda] = Number(s.saldo);
    }
    return record;
  }

  private emptyResumenCaja(): ResumenCajaDto {
    return {
      sesionActiva: false,
      tasasPorUSD: this.tasasCambioService.getTasas(),
      montoApertura: 0,
      ingresosHoy: 0,
      egresosHoy: 0,
      egresosOperativosHoy: 0,
      salidasPropietarioUSD: 0,
      gananciaNetaNegocioUSD: 0,
      avisoSalidasPropietario: 'Salidas Propietario: 0.00 USD, 0.00 Bs, 0.00 COP, 0.00 USDT',
      salidasPropietarioPorMoneda: {
        [Moneda.USD]: 0,
        [Moneda.USDT]: 0,
        [Moneda.COP]: 0,
        [Moneda.BS]: 0,
      },
      saldoEsperado: 0,
      saldoEsperadoPorMoneda: {},
      saldoFinalPorMoneda: null,
      saldoInicialPorMoneda: {},
      montoCierreReal: null,
      diferencia: null,
      numeroTransacciones: 0,
    };
  }
}

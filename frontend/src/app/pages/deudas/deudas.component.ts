import { Component, DestroyRef, EventEmitter, OnInit, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DeudaService } from '../../core/services/deuda.service';
import { CajaService } from '../../core/services/caja.service';
import { NavigationService } from '../../core/services/navigation.service';
import { TasasCambioService } from '../../core/services/tasas-cambio.service';
import { NotificationService } from '../../core/services/notification.service';
import { StatGridComponent } from '../../shared/components/stat-grid/stat-grid.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { EntityIdComponent } from '../../shared/components/entity-id/entity-id.component';
import {
  Deuda,
  MovimientoCaja,
  TIPOS_DEUDA,
  TIPO_DEUDA_LABEL,
  TipoDeuda,
  Moneda,
  MONEDAS,
  METODOS_PAGO,
  METODO_PAGO_LABEL,
  MetodoPago,
} from '../../shared';

type ModalDeuda = null | 'registrar' | 'editar' | 'detalle';

@Component({
  selector: 'app-deudas',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink, ModalComponent, StatGridComponent, EmptyStateComponent, EntityIdComponent],
  templateUrl: './deudas.component.html',
  styleUrls: ['./deudas.component.css'],
})
export class DeudasComponent implements OnInit {
  private readonly deudaService = inject(DeudaService);
  private readonly cajaService = inject(CajaService);
  private readonly navigation = inject(NavigationService);
  private readonly tasasCambioService = inject(TasasCambioService);
  private readonly notification = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  cargando = true;
  guardando = false;
  deudas: Deuda[] = [];
  modalActivo: ModalDeuda = null;
  deudaEditando: Deuda | null = null;
  deudaPagando: Deuda | null = null;
  guardandoPago = false;

  /** Popup de detalle abierto por ID o deep link. */
  deudaDetalle: Deuda | null = null;
  deudaDetalleCargando = false;
  /** Movimientos de caja generados al saldar la deuda. */
  pagosDeuda: MovimientoCaja[] = [];

  /** Movimiento recién creado al saldar (para ofrecer el enlace inmediato). */
  movimientoReciente: { deudaId: string; movimientoId: string; contraparte: string } | null = null;

  @Output() cajaActualizada = new EventEmitter<void>();
  readonly METODOS_PAGO = METODOS_PAGO;
  readonly metodoLabel = (m: MetodoPago) => METODO_PAGO_LABEL[m];
  pagoForm = this.fb.group({
    registrarEnCaja: [false, Validators.required],
    metodoPago: ['EFECTIVO' as MetodoPago, Validators.required],
  });

  /** Filtros */
  filtroTipo: TipoDeuda | '' = '';
  filtroSaldada: '' | 'pendientes' | 'saldadas' = 'pendientes';
  mostrarSaldadas: boolean = false;
  expandedDeudores: Set<string> = new Set();
  filtroContraparte = '';
  filtroDesde = '';
  filtroHasta = '';

  /** Término de búsqueda aplicado desde el header (deep link ?buscar=). */
  private buscarParamAplicado: string | null = null;

  readonly MONEDAS = MONEDAS;
  readonly TIPOS_DEUDA = TIPOS_DEUDA;
  readonly tipoLabel = (t: TipoDeuda) => TIPO_DEUDA_LABEL[t];
  tasasPorUSD: Record<Moneda, number> | null = null;

  toggleAcordeon(key: string): void {
    if (this.expandedDeudores.has(key)) {
      this.expandedDeudores.delete(key);
    } else {
      this.expandedDeudores.add(key);
    }
  }

  isExpanded(key: string): boolean {
    return this.expandedDeudores.has(key);
  }

  toggleMostrarSaldadas(): void {
    this.mostrarSaldadas = !this.mostrarSaldadas;
    // Si queremos filtrar por API:
    // this.filtroSaldada = this.mostrarSaldadas ? '' : 'pendientes';
    // this.cargarDeudas();
    // Pero el requerimiento dice "Mostrar/ocultar", suele ser más fluido si es local si ya tenemos los datos,
    // o recargar si hay muchos datos. Dado el listar(), mejor recargamos para ser consistentes con filtros.
    this.cargarDeudas();
  }

  calcularTotalesPorMoneda(deudas: Deuda[]): string {
    const totales: Record<string, number> = {};
    deudas.forEach(d => {
      if (!d.saldada || this.mostrarSaldadas) {
        totales[d.moneda] = (totales[d.moneda] || 0) + Number(d.monto);
      }
    });

    return Object.entries(totales)
      .map(([moneda, monto]) => `${monto.toLocaleString()} ${moneda}`)
      .join(', ');
  }

  getDeudasFiltradas(deudas: Deuda[]): Deuda[] {
    if (this.mostrarSaldadas) return deudas;
    return deudas.filter(d => !d.saldada);
  }

  getDeudoresAgrupados() {
    const agrupadas: Record<string, { deudas: Deuda[]; displayName: string }> = {};

    // Agrupar case-insensitive: usar lowercase como key, guardar el nombre original para mostrar
    this.deudas.forEach(d => {
      const key = d.contraparte.trim().toLowerCase();
      if (!agrupadas[key]) {
        agrupadas[key] = { deudas: [], displayName: d.contraparte.trim() };
      }
      agrupadas[key].deudas.push(d);
    });

    return Object.entries(agrupadas)
      .map(([key, { deudas, displayName }]) => {
        const deudasVisibles = this.getDeudasFiltradas(deudas);
        const tienePendientes = deudas.some(d => !d.saldada);

        // Calcular totales por tipo normalizados a USD
        const deudasParaCalculo = deudas.filter(d => !d.saldada || this.mostrarSaldadas);
        const entranteUsd = deudasParaCalculo
          .filter(d => d.tipo === 'ENTRANTE')
          .reduce((acc, d) => acc + this.toUSD(Number(d.monto), d.moneda), 0);
        const salienteUsd = deudasParaCalculo
          .filter(d => d.tipo === 'SALIENTE')
          .reduce((acc, d) => acc + this.toUSD(Number(d.monto), d.moneda), 0);
        const netoUsd = entranteUsd - salienteUsd;

        // Resumen por moneda (para el detalle)
        const resumenPorMoneda = this.calcularTotalesPorMoneda(deudas);

        return {
          contraparte: displayName,
          key,
          deudas: deudas.sort((a, b) => {
            if (a.saldada === b.saldada) return new Date(b.fecha).getTime() - new Date(a.fecha).getTime();
            return a.saldada ? 1 : -1;
          }),
          deudasVisibles,
          resumen: resumenPorMoneda,
          entranteUsd,  // lo que le deben a la tienda
          salienteUsd,  // lo que la tienda debe
          netoUsd,      // entrante - saliente
          tienePendientes
        };
      })
      .filter(d => d.deudasVisibles.length > 0)
      .sort((a, b) => a.contraparte.localeCompare(b.contraparte));
  }

  form: FormGroup = this.fb.group({
    fecha: [this.hoy(), [Validators.required]],
    contraparte: ['', [Validators.required, Validators.maxLength(150)]],
    tipo: ['ENTRANTE', [Validators.required]],
    monto: [0, [Validators.required, Validators.min(0.01)]],
    moneda: ['USD', [Validators.required]],
    notas: ['', [Validators.maxLength(1000)]],
  });

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const buscar = params.get('buscar');
        if (buscar !== null && buscar !== this.buscarParamAplicado) {
          this.buscarParamAplicado = buscar;
          this.filtroContraparte = buscar;
          if (this.tasasPorUSD) {
            this.cargarDeudas();
          }
        } else if (buscar === null && this.buscarParamAplicado !== null) {
          this.buscarParamAplicado = null;
          this.filtroContraparte = '';
          if (this.tasasPorUSD) {
            this.cargarDeudas();
          }
        }

        const deudaId = params.get('deuda');
        if (deudaId) {
          this.abrirDetallePorId(deudaId);
        } else if (this.deudaDetalle) {
          this.deudaDetalle = null;
          this.pagosDeuda = [];
        }
      });
    this.tasasCambioService.getTasasCambio().subscribe({
      next: ({ tasasPorUSD }) => {
        this.tasasPorUSD = tasasPorUSD;
        this.cargarDeudas();
      },
      error: (err) => {
        this.cargando = false;
        this.notification.error(this.mensajeError(err, 'No se pudieron cargar las tasas de cambio'));
      },
    });
  }

  private toUSD(monto: number, moneda: Moneda): number {
    const tasa = this.tasasPorUSD?.[moneda];
    if (!tasa || !Number.isFinite(tasa) || tasa <= 0) {
      throw new Error(`No hay una tasa de cambio válida para ${moneda}`);
    }
    return monto / tasa;
  }

  /** Fecha de hoy en YYYY-MM-DD (hora local). */
  hoy(): string {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  cargarDeudas(): void {
    if (!this.tasasPorUSD) return;
    this.cargando = true;
    // Por defecto filtramos solo deudas pendientes (saldada=false) a menos que el usuario seleccione un filtro específico
    const saldadaFiltro =
      this.filtroSaldada === 'pendientes'
        ? false
        : this.filtroSaldada === 'saldadas'
          ? true
          : undefined;
    this.deudaService
      .listar({
        tipo: this.filtroTipo || undefined,
        saldada: saldadaFiltro,
        contraparte: this.filtroContraparte.trim() || undefined,
        desde: this.filtroDesde || undefined,
        hasta: this.filtroHasta || undefined,
      })
      .subscribe({
        next: (deudas) => {
          this.deudas = deudas;
          this.cargando = false;
        },
        error: (err) => {
          this.cargando = false;
          this.notification.error(this.mensajeError(err, 'No se pudo cargar las deudas'));
        },
      });
  }

  aplicarFiltros(): void {
    this.cargarDeudas();
  }

  limpiarFiltros(): void {
    this.filtroContraparte = '';
    this.filtroTipo = '';
    this.filtroSaldada = 'pendientes';
    this.filtroDesde = '';
    this.filtroHasta = '';
    this.cargarDeudas();
  }

  /** Abre el popup de detalle de una deuda (clic en el ID). */
  abrirDetalle(deuda: Deuda): void {
    this.deudaDetalle = deuda;
    this.pagosDeuda = [];
    void this.navigation.navegar('/caja', { tab: 'deudas', deuda: deuda.id });
    this.cargarPagosDeuda(deuda.id);
  }

  /** Abre el detalle desde el query param (deep link). */
  private abrirDetallePorId(id: string): void {
    if (this.deudaDetalle?.id === id) return;
    const local = this.deudas.find((d) => d.id === id);
    if (local) {
      this.deudaDetalle = local;
      this.cargarPagosDeuda(id);
      return;
    }
    this.deudaDetalleCargando = true;
    this.deudaService.obtener(id).subscribe({
      next: (deuda) => {
        this.deudaDetalle = deuda;
        this.deudaDetalleCargando = false;
        this.cargarPagosDeuda(id);
      },
      error: () => {
        this.deudaDetalleCargando = false;
        this.notification.error('No se pudo abrir la deuda');
        void this.navigation.limpiarParam('deuda');
      },
    });
  }

  /** Movimientos de caja asociados al pago de la deuda. */
  private cargarPagosDeuda(deudaId: string): void {
    this.cajaService.getMovimientosPorReferencia(deudaId).subscribe({
      next: (movimientos) => (this.pagosDeuda = movimientos),
      error: () => (this.pagosDeuda = []),
    });
  }

  cerrarDetalle(): void {
    this.deudaDetalle = null;
    this.pagosDeuda = [];
    void this.navigation.limpiarParam('deuda');
  }

  abrirModal(modal: ModalDeuda, deuda?: Deuda): void {
    this.modalActivo = modal;
    this.deudaEditando = deuda || null;
    if (this.deudaEditando) {
      this.form.patchValue(this.deudaEditando);
    } else {
      this.form.reset({
        fecha: this.hoy(),
        contraparte: '',
        tipo: 'ENTRANTE',
        monto: 0,
        moneda: 'USD',
        notas: '',
      });
    }
  }

  cerrarModal(): void {
    this.modalActivo = null;
    this.deudaEditando = null;
    this.form.reset();
  }

  guardar(): void {
    if (this.form.invalid) return;

    const v = this.form.value;
    const dto = {
      fecha: v.fecha as string,
      contraparte: (v.contraparte as string).trim(),
      tipo: v.tipo as TipoDeuda,
      monto: Number(v.monto),
      moneda: v.moneda as Moneda,
      notas: ((v.notas as string) || '').trim() || undefined,
    };

    this.guardando = true;
    const op = this.deudaEditando
      ? this.deudaService.actualizar(this.deudaEditando.id, dto)
      : this.deudaService.crear(dto);

    op.subscribe({
      next: () => {
        this.guardando = false;
        this.cerrarModal();
        this.notification.success(
          this.deudaEditando ? 'Deuda actualizada' : 'Deuda registrada',
        );
        this.cargarDeudas();
      },
      error: (err) => {
        this.guardando = false;
        this.notification.error(this.mensajeError(err, 'No se pudo guardar la deuda'));
      },
    });
  }

  marcarSaldada(deuda: Deuda): void {
    if (this.guardandoPago) return;
    if (!deuda.saldada) {
      this.deudaPagando = deuda;
      this.pagoForm.reset({ registrarEnCaja: false, metodoPago: 'EFECTIVO' });
      return;
    }
    if (!confirm('¿Reactivar esta deuda? Esto no revierte movimientos ya registrados en caja.')) return;
    this.guardarEstadoPago(deuda, false, false);
  }

  cerrarPago(): void {
    if (!this.guardandoPago) this.deudaPagando = null;
  }

  confirmarPago(): void {
    if (this.guardandoPago || !this.deudaPagando || this.pagoForm.invalid) return;
    this.guardarEstadoPago(this.deudaPagando, true, this.pagoForm.value.registrarEnCaja === true);
  }

  private guardarEstadoPago(deuda: Deuda, saldada: boolean, registrarEnCaja: boolean): void {
    this.guardandoPago = true;
    this.deudaService.marcarSaldada(deuda.id, saldada, {
      registrarEnCaja,
      metodoPago: registrarEnCaja ? this.pagoForm.value.metodoPago ?? 'EFECTIVO' : undefined,
    }).subscribe({
      next: (actualizada) => {
        this.guardandoPago = false;
        this.deudaPagando = null;
        this.movimientoReciente =
          registrarEnCaja && actualizada.movimientoId
            ? {
                deudaId: actualizada.id,
                movimientoId: actualizada.movimientoId,
                contraparte: actualizada.contraparte,
              }
            : null;
        this.notification.success(saldada
          ? registrarEnCaja ? 'Deuda pagada y movimiento registrado en caja' : 'Deuda pagada sin registrar en caja'
          : 'Deuda reactivada sin modificar caja');
        this.cargarDeudas();
        if (registrarEnCaja) this.cajaActualizada.emit();
      },
      error: (err) => {
        this.guardandoPago = false;
        this.notification.error(this.mensajeError(err, 'No se pudo actualizar la deuda'));
      },
    });
  }

  eliminar(deuda: Deuda): void {
    if (!confirm(`¿Eliminar el registro de ${deuda.contraparte}? Esta acción no se puede deshacer.`)) {
      return;
    }
    this.deudaService.eliminar(deuda.id).subscribe({
      next: () => {
        this.notification.success('Registro eliminado');
        this.cargarDeudas();
      },
      error: (err) => {
        this.notification.error(this.mensajeError(err, 'No se pudo eliminar la deuda'));
      },
    });
  }

  private mensajeError(err: unknown, fallback: string): string {
    if (err && typeof err === 'object') {
      const e = err as { status?: number; error?: { message?: string | string[] } };
      if (e.status === 401 || e.status === 403) {
        return 'No tienes permisos para realizar esta acción';
      }
      const msg = e.error?.message;
      if (typeof msg === 'string' && msg.trim()) return msg;
      if (Array.isArray(msg) && msg.length > 0 && typeof msg[0] === 'string') return msg[0];
    }
    return fallback;
  }

  /** Deudas aún sin saldar (las que de verdad importan para "saber si se debe"). */
  get pendientes(): Deuda[] {
    return this.deudas.filter((d) => !d.saldada);
  }

  /** Deudas agrupadas por acreedor/deudor. */
  get deudasAgrupadas(): { contraparte: string; deudas: Deuda[] }[] {
    const agrupadas: Record<string, Deuda[]> = this.deudas.reduce((acc, d) => {
      if (!acc[d.contraparte]) {
        acc[d.contraparte] = [];
      }
      acc[d.contraparte].push(d);
      return acc;
    }, {} as Record<string, Deuda[]>);

    return Object.entries(agrupadas).map(([contraparte, deudas]) => ({
      contraparte,
      deudas,
    })).sort((a, b) => a.contraparte.localeCompare(b.contraparte));
  }

  /** Total pendiente que le deben a la tienda, normalizado a USD. */
  get totalEntranteUsd(): number {
    return this.pendientes
      .filter((d) => d.tipo === 'ENTRANTE')
      .reduce((acc, d) => acc + this.toUSD(Number(d.monto), d.moneda), 0);
  }

  /** Total pendiente que la tienda debe, normalizado a USD. */
  get totalSalienteUsd(): number {
    return this.pendientes
      .filter((d) => d.tipo === 'SALIENTE')
      .reduce((acc, d) => acc + this.toUSD(Number(d.monto), d.moneda), 0);
  }

  /** Neto a favor de la tienda (Entrante - Saliente), normalizado a USD. */
  get netoUsd(): number {
    return this.totalEntranteUsd - this.totalSalienteUsd;
  }

  formatFecha(fecha: string): string {
    return new Date(fecha).toLocaleDateString();
  }
}

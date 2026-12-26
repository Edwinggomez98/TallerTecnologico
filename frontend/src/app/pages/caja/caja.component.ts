import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, RouterLink } from '@angular/router';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { CajaService } from '../../core/services/caja.service';
import { DeudaService } from '../../core/services/deuda.service';
import { DeudasComponent } from '../deudas/deudas.component';
import { NotificationService } from '../../core/services/notification.service';
import { AuthService } from '../../core/services/auth.service';
import { PdfService } from '../../core/services/pdf.service';
import { NavigationService } from '../../core/services/navigation.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { TabsScrollComponent, TabItem } from '../../shared/components/tabs-scroll/tabs-scroll.component';
import { StatGridComponent } from '../../shared/components/stat-grid/stat-grid.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { EntityIdComponent } from '../../shared/components/entity-id/entity-id.component';
import {
  DestinoReferencia,
  resolverDestinoMovimiento,
} from '../../core/utils/entity-links.util';
import { esMovimientoEntrada as esMovimientoEntradaUtil } from '../../core/utils/reporte-caja.util';
import {
  Caja,
  CrearFlujoDto,
  CrearMovimientoDto,
  Deuda,
  DetallesCompleto,
  DiaReporteCaja,
  FlujoCliente,
  METODO_PAGO_LABEL,
  METODOS_PAGO,
  MetodoPago,
  Moneda,
  MONEDAS,
  MovimientoCaja,
  ReporteFlujo,
  ReportePorFecha,
  ReporteConsolidado,
  SaldoMoneda,
  ConfigFondoReserva,
  FondoReservaActual,
  ActualizarConfigFondoReservaDto,
  AjusteFondoReservaDto,
} from '../../shared';

type ModalType = null | 'abrir' | 'cerrar' | 'movimiento' | 'flujo' | 'fondo-config';
type PestanaCaja = 'caja' | 'consulta' | 'deudas' | 'flujo';
type PeriodoFiltro = 'DIARIO' | 'SEMANAL' | 'MENSUAL' | 'COMPLETO';

@Component({
  selector: 'app-caja',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink, DeudasComponent, PageHeaderComponent, ModalComponent, TabsScrollComponent, StatGridComponent, EmptyStateComponent, EntityIdComponent],
  templateUrl: './caja.component.html',
  styleUrls: ['./caja.component.css'],
})
export class CajaComponent implements OnInit {
  private readonly cajaService = inject(CajaService);
  private readonly deudaService = inject(DeudaService);
  private readonly notification = inject(NotificationService);
  private readonly auth = inject(AuthService);
  private readonly pdfService = inject(PdfService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly navigation = inject(NavigationService);
  private readonly destroyRef = inject(DestroyRef);

  /** Pestaña activa */
  pestana: PestanaCaja = 'caja';

  /** Estado */
  cargando = true;
  guardando = false;
  caja: Caja | null = null;
  /** Última sesión cerrada: permite mostrar el saldo final aunque la caja esté cerrada. */
  ultimaSesion: Caja | null = null;
  movimientos: MovimientoCaja[] = [];

  /** Fondo de reserva */
  fondoReserva: FondoReservaActual | null = null;
  fondoCargando = false;

  /** Modal activo */
  modalActivo: ModalType = null;

  /** Movimiento abierto en el popup de detalle (deep link o clic en el ID). */
  movimientoDetalle: MovimientoCaja | null = null;
  movimientoDetalleCargando = false;

  /** Constantes para plantilla */
  readonly MONEDAS = MONEDAS;
  readonly METODOS_PAGO = METODOS_PAGO;
  readonly metodoLabel = (m: MetodoPago) => METODO_PAGO_LABEL[m];

  /** Filtros de tabla */
  filtroMoneda: Moneda | '' = '';
  filtroMetodo: MetodoPago | '' = '';

  /** ===== Reporte PDF (periodo) ===== */
  esAdmin = false;
  periodoFiltro: PeriodoFiltro = 'SEMANAL';
  mesSeleccionado = this.mesActual();

  /** Opciones legibles del selector de período. */
  readonly PERIODOS: { value: PeriodoFiltro; label: string }[] = [
    { value: 'DIARIO', label: 'Diario' },
    { value: 'SEMANAL', label: 'Semanal' },
    { value: 'MENSUAL', label: 'Mensual' },
    { value: 'COMPLETO', label: 'Completo' },
  ];

  /** Helper para usar Object.keys en template */
  readonly objectKeys = Object.keys;

  /** ===== Reportes por fecha ===== */
  reporteCargando = false;
  reporte: ReportePorFecha | null = null;
  reporteDetalle: DetallesCompleto | null = null;
  /** Movimientos del reporte agrupados por día (YYYY-MM-DD). */
  movimientosPorDia: Record<string, MovimientoCaja[]> = {};
  reporteDesde = '';
  reporteHasta = '';

  get reporteKeys(): string[] {
    return this.reporte ? Object.keys(this.reporte.porMoneda) : [];
  }

  get detalleKeys(): string[] {
    return this.reporteDetalle ? Object.keys(this.reporteDetalle.porMoneda) : [];
  }

  /** ===== Formularios ===== */
  abrirForm: FormGroup = this.fb.group({
    USD: [0, [Validators.min(0)]],
    COP: [0, [Validators.min(0)]],
    Bs: [0, [Validators.min(0)]],
    USDT: [0, [Validators.min(0)]],
    notasApertura: ['', [Validators.maxLength(500)]],
  });

  cerrarForm: FormGroup = this.fb.group({
    USD: [0, [Validators.min(0)]],
    COP: [0, [Validators.min(0)]],
    Bs: [0, [Validators.min(0)]],
    USDT: [0, [Validators.min(0)]],
    notasCierre: ['', [Validators.maxLength(500)]],
  });

  movimientoForm: FormGroup = this.fb.group({
    tipo: ['INGRESO', [Validators.required]],
    concepto: ['', [Validators.required, Validators.maxLength(200)]],
    monto: [0, [Validators.required, Validators.min(0.01)]],
    moneda: ['USD', [Validators.required]],
    metodoPago: ['EFECTIVO', [Validators.required]],
    aplicarFondoReserva: [true],
    registrarDeuda: [false],
    acreedor: ['cliente a'],
    porcentaje: [0],
  });

  readonly ACREEDORES = ['cliente a', 'Propietario'] as const;

  /** Porcentaje del fondo de reserva configurado (fallback 10%). */
  get porcentajeFondoReserva(): number {
    return Number(this.fondoReserva?.configuracion?.porcentajeAutomatico ?? 10);
  }

  /** Monto que se destinará al fondo de reserva por el ingreso actual. */
  get montoFondoReserva(): number {
    if (this.movimientoForm.get('tipo')?.value !== 'INGRESO') return 0;
    if (!this.movimientoForm.get('aplicarFondoReserva')?.value) return 0;
    const monto = Number(this.movimientoForm.get('monto')?.value) || 0;
    return Math.round((monto * this.porcentajeFondoReserva / 100 + Number.EPSILON) * 100) / 100;
  }

  get montoDeudaPorcentaje(): number {
    const monto = Number(this.movimientoForm.get('monto')?.value);
    const porcentaje = Number(this.movimientoForm.get('porcentaje')?.value);
    return Math.round((monto * porcentaje / 100 + Number.EPSILON) * 100) / 100;
  }

  cambiarTipoMovimiento(tipo: 'INGRESO' | 'EGRESO'): void {
    this.movimientoForm.patchValue({ tipo });
    if (tipo === 'EGRESO') {
      this.movimientoForm.patchValue({ registrarDeuda: false });
      this.actualizarValidacionPorcentaje(false);
    }
  }

  cambiarRegistroDeuda(registrar: boolean): void {
    this.movimientoForm.patchValue({ registrarDeuda: registrar });
    this.actualizarValidacionPorcentaje(registrar);
  }

  private actualizarValidacionPorcentaje(registrar: boolean): void {
    const control = this.movimientoForm.get('porcentaje');
    if (registrar) {
      control?.setValidators([
        Validators.required,
        Validators.min(0.01),
        Validators.max(100),
      ]);
    } else {
      control?.clearValidators();
    }
    control?.updateValueAndValidity();
  }

  /** ===== Flujo de Clientes ===== */
  flujoForm: FormGroup = this.fb.group({
    consulta: ['', [Validators.required, Validators.maxLength(500)]],
    compro: [false, [Validators.required]],
  });

  /** ===== Fondo de Reserva ===== */
  fondoConfigForm: FormGroup = this.fb.group({
    porcentajeAutomatico: [10, [Validators.required, Validators.min(0), Validators.max(100)]],
    activo: [true],
  });

  /** Formulario de ajuste manual (aporte / retiro) del fondo de reserva. */
  fondoAjusteForm: FormGroup = this.fb.group({
    tipo: ['APORTE', [Validators.required]],
    monto: [0, [Validators.required, Validators.min(0.01)]],
    moneda: ['USD', [Validators.required]],
    concepto: ['', [Validators.maxLength(200)]],
  });

  /** Estado del flujo */
  flujoCargando = false;
  flujoRegistros: FlujoCliente[] = [];
  reporteFlujo: ReporteFlujo | null = null;
  flujoPeriodoFiltro: 'SEMANAL' | 'MENSUAL' | 'COMPLETO' = 'SEMANAL';
  flujoMesSeleccionado = this.mesActual();

  readonly FLUJO_PERIODOS: { value: 'SEMANAL' | 'MENSUAL' | 'COMPLETO'; label: string }[] = [
    { value: 'SEMANAL', label: 'Semanal' },
    { value: 'MENSUAL', label: 'Mensual' },
    { value: 'COMPLETO', label: 'Completo' },
  ];

  /** ===== Lifecycle ===== */
  ngOnInit(): void {
    this.esAdmin = this.auth.isAdmin();
    this.cargarCajaActiva();
    // Deep links: /caja?tab=deudas&deuda=... /caja?tab=consulta&sesion=...
    // /caja?tab=caja&movimiento=...
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => this.aplicarDeepLink(params));
  }

  /** Aplica los query params de navegación entre módulos. */
  private aplicarDeepLink(params: ParamMap): void {
    const tab = params.get('tab') as PestanaCaja | null;
    if (tab && this.tabs.some((t) => t.id === tab)) {
      this.pestana = tab;
    }

    const sesion = params.get('sesion');
    if (sesion) {
      this.pestana = 'consulta';
      if (this.reporteDetalle?.sesion.id !== sesion) {
        this.cargarDetalleCompleto(sesion);
      }
    } else if (this.reporteDetalle) {
      // Se cerró el detalle (o se navegó a otra referencia): sincronizar la vista.
      this.reporteDetalle = null;
    }

    const movimiento = params.get('movimiento');
    if (movimiento) {
      this.abrirMovimientoDetalle(movimiento);
    } else if (this.movimientoDetalle) {
      this.movimientoDetalle = null;
    }
  }

  /** Abre el detalle de un movimiento desde la tabla y refleja el ID en la URL. */
  verMovimientoDetalle(id: string): void {
    if (!id) return;
    const tab: PestanaCaja = this.pestana === 'consulta' ? 'consulta' : 'caja';
    if (this.movimientoDetalle?.id === id) return;
    void this.navigation.navegar('/caja', { tab, movimiento: id });
  }

  /** Destino del módulo que originó un movimiento (venta, orden o deuda). */
  destinoMovimiento(mov: MovimientoCaja): DestinoReferencia | null {
    return resolverDestinoMovimiento(mov);
  }

  /** Abre el popup de detalle de un movimiento (por clic o deep link). */
  abrirMovimientoDetalle(id: string): void {
    if (!id || this.movimientoDetalle?.id === id) return;

    const existente =
      this.movimientos.find((m) => m.id === id) ??
      this.reporte?.movimientos.find((m) => m.id === id) ??
      this.reporteDetalle?.movimientos.find((m) => m.id === id);

    if (existente) {
      this.movimientoDetalle = existente;
      return;
    }

    this.movimientoDetalleCargando = true;
    this.cajaService.getMovimiento(id).subscribe({
      next: (mov) => {
        this.movimientoDetalle = mov;
        this.movimientoDetalleCargando = false;
      },
      error: () => {
        this.movimientoDetalleCargando = false;
        this.notification.error('No se pudo abrir el movimiento de caja');
        void this.navigation.limpiarParam('movimiento');
      },
    });
  }

  cerrarMovimientoDetalle(): void {
    this.movimientoDetalle = null;
    void this.navigation.limpiarParam('movimiento');
  }

  /** Cierra el detalle de sesión y limpia el parámetro de la URL. */
  cerrarDetalleSesion(): void {
    this.reporteDetalle = null;
    void this.navigation.limpiarParam('sesion');
  }

  /** ===== Navegación de pestañas ===== */
  cambiarPestana(pestana: PestanaCaja): void {
    this.pestana = pestana;
  }

  /** Pestañas de la barra superior. */
  get tabs(): TabItem[] {
    return [
      { id: 'caja', label: 'Caja', icon: 'cash' },
      ...(this.esAdmin
        ? [{ id: 'consulta', label: 'Consulta', icon: 'printer' as const }]
        : []),
      { id: 'flujo', label: 'Flujo', icon: 'users' },
      { id: 'deudas', label: 'Deudas', icon: 'zap' },
    ];
  }

  /** Cambio de pestaña emitido por `app-tabs-scroll`. */
  cambiarPestanaDesdeBarra(id: string): void {
    this.cambiarPestana(id as PestanaCaja);
  }

  /** ===== Carga de datos ===== */
  cargarCajaActiva(): void {
    this.cargando = true;
    this.cajaService.getCajaActiva().subscribe({
      next: (caja) => {
        this.caja = caja;
        if (caja) {
          this.ultimaSesion = null;
          this.cargarMovimientos(caja.id);
        } else {
          // No hay caja abierta: recuperar la última sesión cerrada para conservar valores
          this.cajaService.getUltimaSesionCerrada().subscribe({
            next: (ultima) => {
              this.ultimaSesion = ultima;
              this.cargando = false;
            },
            error: () => {
              this.ultimaSesion = null;
              this.cargando = false;
            },
          });
        }
        // Cargar fondo de reserva (tanto si hay caja abierta como si no)
        this.cargarFondoReserva();
      },
      error: (err) => {
        this.cargando = false;
        this.notification.error(
          this.mensajeError(err, 'No se pudo verificar el estado de la caja'),
        );
      },
    });
  }

  /** Carga el estado actual del fondo de reserva. */
  cargarFondoReserva(): void {
    this.fondoCargando = true;
    this.cajaService.getFondoReservaActual().subscribe({
      next: (fondo) => {
        this.fondoReserva = fondo;
        this.fondoCargando = false;
        // Actualizar formulario de configuración con valores actuales
        this.fondoConfigForm.patchValue({
          porcentajeAutomatico: fondo.configuracion.porcentajeAutomatico,
          activo: fondo.configuracion.activo,
        });
      },
      error: (err) => {
        this.fondoCargando = false;
        console.error('Error cargando fondo de reserva:', err);
      },
    });
  }

  cargarMovimientos(cajaId: string): void {
    this.cajaService.getMovimientos(cajaId).subscribe({
      next: (movs) => {
        this.movimientos = movs;
        this.cargando = false;
      },
      error: (err) => {
        this.cargando = false;
        this.notification.error(
          this.mensajeError(err, 'No se pudieron cargar los movimientos'),
        );
      },
    });
  }

  /** ===== KPI: Balance acumulado por moneda =====
   * Si hay sesión abierta: saldoInicial + movimientos.
   * Si está cerrada: usa el saldoFinal declarado de la última sesión.
   */
  balance(moneda: Moneda): number {
    if (this.caja) {
      let total =
        Number(this.caja.saldoInicial?.find((s) => s.moneda === moneda)?.saldo ?? 0);
      for (const m of this.movimientos) {
        if (m.moneda !== moneda) continue;
        const monto = Number(m.monto);
        total += this.esMovimientoEntrada(m) ? monto : -monto;
      }
      return total;
    }

    // Caja cerrada: mantener el valor del último cierre
    const saldoFinal = this.ultimaSesion?.saldoFinal ?? [];
    return saldoFinal.find((s) => s.moneda === moneda)?.saldo ?? 0;
  }

  /** Dirección explícita del movimiento (o fallback histórico por tipo). Público para la plantilla. */
  esMovimientoEntrada(movimiento: MovimientoCaja): boolean {
    return esMovimientoEntradaUtil(movimiento);
  }

  diferenciaCierrePorMoneda(moneda: Moneda): number {
    const saldoReal =
      this.ultimaSesion?.saldoFinal?.find((saldo) => saldo.moneda === moneda)?.saldo ?? 0;
    const saldoEsperado =
      this.ultimaSesion?.saldoEsperadoPorMoneda?.find((saldo) => saldo.moneda === moneda)?.saldo ?? 0;
    return Number((Number(saldoReal) - Number(saldoEsperado)).toFixed(2));
  }

  /** ===== Movimientos filtrados ===== */
  get movimientosFiltrados(): MovimientoCaja[] {
    return this.movimientos.filter((m) => {
      if (this.filtroMoneda && m.moneda !== this.filtroMoneda) return false;
      if (this.filtroMetodo && m.metodoPago !== this.filtroMetodo) return false;
      return true;
    });
  }

  /** ===== Modales ===== */
  abrirModal(tipo: ModalType): void {
    this.modalActivo = tipo;
    if (tipo === 'abrir') {
      this.prepararFormApertura();
    }
    if (tipo === 'cerrar') {
      this.prepararFormCierre();
    }
    if (tipo === 'movimiento') {
      this.movimientoForm.reset({
        tipo: 'INGRESO',
        concepto: '',
        monto: 0,
        moneda: 'USD',
        metodoPago: 'EFECTIVO',
        aplicarFondoReserva: true,
        registrarDeuda: false,
        acreedor: 'cliente a',
        porcentaje: 0,
      });
      this.actualizarValidacionPorcentaje(false);
    }
    if (tipo === 'fondo-config') {
      // Recargar configuración actual al abrir
      this.cargarFondoReserva();
    }
  }

  cerrarModal(): void {
    this.modalActivo = null;
  }

  /** Guarda la configuración del fondo de reserva. */
  onGuardarConfigFondo(): void {
    if (this.fondoConfigForm.invalid) {
      this.notification.error('Completa todos los campos de configuración');
      return;
    }

    const dto: ActualizarConfigFondoReservaDto = this.fondoConfigForm.value;
    this.guardando = true;

    this.cajaService.actualizarConfigFondoReserva(dto).subscribe({
      next: (config) => {
        this.guardando = false;
        this.cerrarModal();
        this.cargarFondoReserva(); // Recargar para mostrar valores actualizados
        this.notification.success('Configuración del fondo de reserva actualizada');
      },
      error: (err) => {
        this.guardando = false;
        this.notification.error(this.mensajeError(err, 'No se pudo actualizar la configuración'));
      },
    });
  }

  /** Registra un ajuste manual (aporte o retiro) del fondo de reserva. */
  onAjustarFondo(): void {
    if (this.fondoAjusteForm.invalid) {
      this.notification.error('Completa el tipo, monto y moneda del ajuste');
      return;
    }
    if (!this.caja) {
      this.notification.error('Abre una caja antes de ajustar el fondo de reserva');
      return;
    }

    const cajaId = this.caja.id;
    const valores = this.fondoAjusteForm.value;
    const dto: AjusteFondoReservaDto = {
      tipo: valores.tipo,
      monto: Number(valores.monto),
      moneda: valores.moneda,
      concepto: valores.concepto?.trim() || undefined,
      sesionCajaId: cajaId,
    };

    this.guardando = true;
    this.cajaService.ajustarFondoReserva(dto).subscribe({
      next: () => {
        this.guardando = false;
        this.fondoAjusteForm.patchValue({ tipo: 'APORTE', monto: 0, concepto: '' });
        this.cargarFondoReserva();
        this.cargarMovimientos(cajaId);
        this.notification.success(
          dto.tipo === 'APORTE'
            ? 'Aporte al fondo de reserva registrado'
            : 'Retiro del fondo de reserva registrado',
        );
      },
      error: (err) => {
        this.guardando = false;
        this.notification.error(this.mensajeError(err, 'No se pudo ajustar el fondo de reserva'));
      },
    });
  }

  /** Pre-carga el formulario de apertura con el saldo final del día anterior (si existe). */
  private prepararFormApertura(): void {
    const saldo = this.saldoAnteriorPorMoneda();
    this.abrirForm.reset({
      USD: saldo.USD,
      COP: saldo.COP,
      Bs: saldo.Bs,
      USDT: saldo.USDT,
      notasApertura: '',
    });

    // Si aún no tenemos la última sesión cerrada (apertura rápida tras cargar), la recuperamos.
    if (!this.ultimaSesion && !this.caja) {
      this.cajaService.getUltimaSesionCerrada().subscribe({
        next: (ultima) => {
          this.ultimaSesion = ultima;
          const s = this.saldoAnteriorPorMoneda();
          this.abrirForm.patchValue({ USD: s.USD, COP: s.COP, Bs: s.Bs, USDT: s.USDT });
        },
        error: () => {
          // Sin sesión previa registrada: se mantienen los valores en 0
        },
      });
    }
  }

  /** Saldo final (por moneda) de la última sesión cerrada. */
  private saldoAnteriorPorMoneda(): Record<(typeof MONEDAS)[number], number> {
    const saldo: Record<(typeof MONEDAS)[number], number> = {
      USD: 0,
      COP: 0,
      Bs: 0,
      USDT: 0,
    };
    for (const s of this.ultimaSesion?.saldoFinal ?? []) {
      if (s?.moneda && s.saldo != null && s.moneda in saldo) {
        saldo[s.moneda as keyof typeof saldo] = Number(s.saldo);
      }
    }
    return saldo;
  }

  /** Pre-carga el formulario de cierre con el balance actual calculado (saldoInicial + movimientos). */
  private prepararFormCierre(): void {
    if (!this.caja) return;

    const balanceActual: Record<(typeof MONEDAS)[number], number> = {
      USD: 0,
      COP: 0,
      Bs: 0,
      USDT: 0,
    };

    // Calcular balance por moneda: saldoInicial + ingresos - egresos
    for (const m of this.MONEDAS) {
      let total = Number(this.caja.saldoInicial?.find((s) => s.moneda === m)?.saldo ?? 0);
      for (const mov of this.movimientos) {
        if (mov.moneda !== m) continue;
        const monto = Number(mov.monto);
        total += this.esMovimientoEntrada(mov) ? monto : -monto;
      }
      balanceActual[m] = Number(total.toFixed(2));
    }

    this.cerrarForm.reset({
      USD: balanceActual.USD,
      COP: balanceActual.COP,
      Bs: balanceActual.Bs,
      USDT: balanceActual.USDT,
      notasCierre: '',
    });
  }

  /** ===== Acciones: Abrir / Cerrar caja ===== */
  onAbrirCaja(): void {
    this.abrirForm.markAllAsTouched();
    if (this.abrirForm.invalid) {
      this.notification.error('Ingresa al menos un saldo mayor a 0');
      return;
    }

    const saldosIniciales: SaldoMoneda[] = this.MONEDAS.map((m) => ({
      moneda: m,
      saldo: Number(this.abrirForm.get(m)?.value ?? 0),
    }));

    const notasApertura = (this.abrirForm.get('notasApertura')?.value as string)?.trim();

    this.guardando = true;
    this.cajaService
      .abrirCaja({
        saldoInicial: saldosIniciales,
        notasApertura: notasApertura || undefined,
      })
      .subscribe({
      next: (caja) => {
        this.caja = caja;
        this.movimientos = [];
        this.guardando = false;
        this.cerrarModal();
        this.notification.success('Caja abierta correctamente');
      },
      error: (err) => {
        this.guardando = false;
        this.notification.error(this.mensajeError(err, 'No se pudo abrir la caja'));
      },
    });
  }

  onCerrarCaja(): void {
    this.cerrarForm.markAllAsTouched();
    if (this.cerrarForm.invalid) {
      this.notification.error('Declara los saldos finales');
      return;
    }

    if (!this.caja) return;

    const saldosFinales: SaldoMoneda[] = this.MONEDAS.map((m) => ({
      moneda: m,
      saldo: Number(this.cerrarForm.get(m)?.value ?? 0),
    }));

    const notasCierre = (this.cerrarForm.get('notasCierre')?.value as string)?.trim();

    this.guardando = true;
    this.cajaService
      .cerrarCaja({ saldoFinal: saldosFinales, notasCierre: notasCierre || undefined })
      .subscribe({
        next: (cerrada) => {
          // Conservar la sesión cerrada para que los saldos se mantengan visibles
          this.ultimaSesion = cerrada;
          this.caja = null;
          this.movimientos = [];
          this.guardando = false;
          this.cerrarModal();
          this.notification.success('Caja cerrada correctamente');
        },
      error: (err) => {
        this.guardando = false;
        this.notification.error(this.mensajeError(err, 'No se pudo cerrar la caja'));
      },
    });
  }

  /** ===== Acción: Movimiento manual ===== */
  onCrearMovimiento(): void {
    if (this.guardando) return;
    this.movimientoForm.markAllAsTouched();
    if (this.movimientoForm.invalid) {
      this.notification.error('Completa todos los campos del movimiento');
      return;
    }

    const v = this.movimientoForm.value;
    const dto: CrearMovimientoDto = {
      tipo: v.tipo,
      concepto: (v.concepto as string).trim(),
      monto: Number(v.monto),
      moneda: v.moneda,
      metodoPago: v.metodoPago,
      ...(v.tipo === 'INGRESO' ? { aplicarFondoReserva: v.aplicarFondoReserva !== false } : {}),
      ...(v.tipo === 'INGRESO' && v.registrarDeuda
        ? {
            deuda: {
              acreedor: v.acreedor,
              porcentaje: Number(v.porcentaje),
            },
          }
        : {}),
    };
    const montoDeuda = dto.deuda
      ? Math.round((dto.monto * dto.deuda.porcentaje / 100 + Number.EPSILON) * 100) / 100
      : 0;
    if (dto.deuda && montoDeuda < 0.01) {
      this.notification.error('El porcentaje genera un monto de deuda menor a 0.01');
      return;
    }

    const monto = dto.monto.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const tipo = dto.tipo === 'INGRESO' ? 'ingreso' : 'egreso';
    const detalleDeuda = dto.deuda
      ? `\nDeuda para ${dto.deuda.acreedor}: ${dto.deuda.porcentaje}% (${montoDeuda.toFixed(2)} ${dto.moneda})`
      : '';
    const detalleFondo =
      dto.tipo === 'INGRESO'
        ? dto.aplicarFondoReserva !== false
          ? `\nFondo de reserva: ${this.porcentajeFondoReserva}% (${this.montoFondoReserva.toFixed(2)} ${dto.moneda})`
          : '\nSin aporte al fondo de reserva'
        : '';
    if (!confirm(`¿Estás seguro de registrar ${monto} ${dto.moneda} por «${dto.concepto}» como ${tipo}?\nMétodo de pago: ${this.metodoLabel(dto.metodoPago)}${detalleDeuda}${detalleFondo}`)) {
      return;
    }

    this.guardando = true;
    this.cajaService.crearMovimientoManual(dto).subscribe({
      next: (mov) => {
        this.movimientos = [mov, ...this.movimientos];
        this.guardando = false;
        this.cerrarModal();
        this.notification.success(
          `${this.esMovimientoEntrada(mov) ? 'Ingreso' : 'Egreso'} registrado${dto.deuda ? ' y deuda creada' : ''}`,
        );
      },
      error: (err) => {
        this.guardando = false;
        this.notification.error(
          this.mensajeError(err, 'No se pudo registrar el movimiento'),
        );
      },
    });
  }

  /** Utilidad para formatear fecha en tabla. */
  formatFecha(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleTimeString('es-VE', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  /** Devuelve YYYY-MM del mes actual (para el selector). */
  mesActual(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  /** Etiqueta legible de una fecha YYYY-MM-DD sin desfase por zona horaria. */
  formatDiaReporte(fecha: string): string {
    const [year, month, day] = fecha.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day, 12)).toLocaleDateString('es-VE', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }

  /**
   * Calcula el rango [desde, hasta] según el período seleccionado.
   * Retorna null si el mes seleccionado no es válido.
   */
  private calcularRango(): { desde: string; hasta: string } | null {
    const ahora = new Date();

    if (this.periodoFiltro === 'DIARIO') {
      const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
      const dia = this.fechaLocal(hoy);
      return { desde: dia, hasta: dia };
    }
    if (this.periodoFiltro === 'SEMANAL') {
      // Semanal: desde el último lunes hasta hoy
      const inicio = new Date(ahora);
      // getDay(): 0=Domingo, 1=Lunes, ..., 6=Sábado
      const diaSemana = inicio.getDay();
      // Calcular días para retroceder al lunes más reciente
      // Si hoy es lunes (1), retroceder 0 días. Si es domingo (0), retroceder 6 días.
      const diasAlLunes = (diaSemana + 6) % 7; // 0=lunes, 1=martes->1, ..., 6=domingo->6
      inicio.setDate(inicio.getDate() - diasAlLunes);
      inicio.setHours(0, 0, 0, 0);
      return { desde: this.fechaLocal(inicio), hasta: this.fechaLocal(ahora) };
    }
    if (this.periodoFiltro === 'MENSUAL') {
      const [y, m] = this.mesSeleccionado.split('-').map(Number);
      if (
        !/^\d{4}-\d{2}$/.test(this.mesSeleccionado) ||
        !y ||
        !m ||
        m < 1 ||
        m > 12
      ) {
        return null;
      }
      const primerDia = new Date(y, m - 1, 1);
      const ultimoDia = new Date(y, m, 0); // último día del mes
      return {
        desde: this.fechaLocal(primerDia),
        hasta: this.fechaLocal(ultimoDia > ahora ? ahora : ultimoDia),
      };
    }
    // COMPLETO: desde el inicio hasta hoy
    return { desde: '2020-01-01', hasta: this.fechaLocal(ahora) };
  }

  /** Etiqueta legible del rango a generar (para la vista previa del PDF). */
  get rangoReporteLabel(): string {
    if (this.periodoFiltro === 'COMPLETO') {
      return 'Desde el primer movimiento registrado hasta hoy';
    }
    const rango = this.calcularRango();
    if (!rango) return 'Selecciona un mes válido';
    return `Del ${rango.desde} al ${rango.hasta}`;
  }

  /** Generar PDF del reporte de caja (solo Admin). */
  generarPdfCaja(): void {
    const rango = this.calcularRango();
    if (!rango) {
      this.notification.error('Selecciona un mes válido');
      return;
    }
    const { desde, hasta } = rango;

    this.guardando = true;

    // Punto 5: para "Completo" enviamos el período para que el backend derive el
    // rango real (desde la PRIMERA transacción), en vez de depender de un sentinel
    // hardcodeado ('2020-01-01') que puede recortar/desalinear fechas.
    const periodoParam =
      this.periodoFiltro === 'COMPLETO' ? { periodo: 'COMPLETO' as const } : {};

    let reporteData: ReporteConsolidado | null = null;
    let movimientosData: MovimientoCaja[] = [];
    let porDiaData: DiaReporteCaja[] = [];
    let falloReporte = false;
    let pendientes = 2;

    const finalizar = (deudasData: Deuda[]) => {
      if (!reporteData) {
        this.guardando = false;
        this.notification.error('No se pudo generar el reporte consolidado');
        return;
      }
      const desdeEfectivo = reporteData.desde || desde;
      const hastaEfectivo = reporteData.hasta || hasta;
      this.pdfService.generarReporteCajaConsolidado(
        reporteData,
        this.periodoFiltro,
        desdeEfectivo,
        hastaEfectivo,
        deudasData,
        movimientosData,
        porDiaData,
      );
      this.guardando = false;
      this.notification.success('Reporte de caja descargado');
    };

    // Cuando el consolidado y el detalle por día estén listos, consultar las
    // deudas con el rango REAL del reporte (crítico para COMPLETO).
    const continuar = () => {
      if (falloReporte) return;
      pendientes--;
      if (pendientes > 0) return;
      if (!reporteData) {
        this.guardando = false;
        this.notification.error('No se pudo generar el reporte consolidado');
        return;
      }
      const desdeEfectivo = reporteData.desde || desde;
      const hastaEfectivo = reporteData.hasta || hasta;
      this.deudaService
        .listar({ desde: desdeEfectivo, hasta: hastaEfectivo })
        .subscribe({
          next: (deudas) => finalizar(deudas),
          error: () => finalizar([]),
        });
    };

    this.cajaService
      .getReporteConsolidado({ desde, hasta, ...periodoParam })
      .subscribe({
        next: (r) => {
          reporteData = r;
          continuar();
        },
        error: () => {
          falloReporte = true;
          this.guardando = false;
          this.notification.error('No se pudo obtener el reporte consolidado');
        },
      });
    this.cajaService
      .reportesPorFecha({ desde, hasta, ...periodoParam })
      .subscribe({
        next: (r) => {
          movimientosData = r.movimientos;
          porDiaData = r.porDia ?? [];
          continuar();
        },
        error: () => {
          movimientosData = [];
          porDiaData = [];
          continuar();
        },
      });
  }

  /** Convierte Date a string YYYY-MM-DD usando la zona horaria local. */
  private fechaLocal(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /** ===== Reporte por fecha ===== */
  cargarReporte(): void {
    if (!this.reporteDesde || !this.reporteHasta) {
      this.notification.error('Selecciona el rango de fechas');
      return;
    }
    if (this.reporteDesde > this.reporteHasta) {
      this.notification.error('La fecha inicial no puede ser posterior a la final');
      return;
    }

    this.reporteCargando = true;
    this.reporte = null;
    this.reporteDetalle = null;
    this.movimientosPorDia = {};
    this.cajaService
      .reportesPorFecha({ desde: this.reporteDesde, hasta: this.reporteHasta })
      .subscribe({
        next: (r) => {
          this.reporte = r;
          this.movimientosPorDia = this.agruparMovimientosPorDia(r.movimientos);
          this.reporteCargando = false;
        },
        error: (err) => {
          this.reporteCargando = false;
          this.movimientosPorDia = {};
          this.notification.error(
            this.mensajeError(err, 'No se pudo generar el reporte'),
          );
        },
      });
  }

  /** Agrupa los movimientos del reporte por día (YYYY-MM-DD, UTC). */
  private agruparMovimientosPorDia(
    movimientos: MovimientoCaja[],
  ): Record<string, MovimientoCaja[]> {
    const mapa: Record<string, MovimientoCaja[]> = {};
    for (const mov of movimientos) {
      const fecha = new Date(mov.createdAt).toISOString().slice(0, 10);
      (mapa[fecha] ??= []).push(mov);
    }
    return mapa;
  }

  cargarDetalleCompleto(id: string): void {
    this.reporteCargando = true;
    this.reporteDetalle = null;
    this.cajaService.getDetallesCompleto(id).subscribe({
      next: (d) => {
        this.reporteDetalle = d;
        this.reporteCargando = false;
      },
      error: (err) => {
        this.reporteCargando = false;
        this.notification.error(
          this.mensajeError(err, 'No se pudo cargar el detalle completo'),
        );
      },
    });
  }

  /** Extrae mensaje legible de error. */
  private mensajeError(err: unknown, fallback: string): string {
    if (err && typeof err === 'object') {
      const e = err as { status?: number; error?: { message?: string | string[] } };
      if (e.status === 401 || e.status === 403) {
        return 'No tienes permisos para realizar esta acción';
      }
      const msg = e.error?.message;
      if (typeof msg === 'string' && msg.trim()) return msg;
      if (Array.isArray(msg) && msg.length > 0 && typeof msg[0] === 'string')
        return msg[0];
    }
    return fallback;
  }

  // ==================== FLUJO DE CLIENTES ====================

  /** Abre el modal para registrar una nueva entrada de flujo. */
  abrirModalFlujo(): void {
    this.modalActivo = 'flujo';
    this.flujoForm.reset({
      consulta: '',
      compro: false,
    });
  }

  /** Registra una nueva entrada de flujo de cliente. */
  onCrearFlujo(): void {
    if (this.guardando) return;
    this.flujoForm.markAllAsTouched();
    if (this.flujoForm.invalid) {
      this.notification.error('Completa todos los campos');
      return;
    }

    const v = this.flujoForm.value;
    const dto: CrearFlujoDto = {
      consulta: (v.consulta as string).trim(),
      compro: v.compro,
    };

    this.guardando = true;
    this.cajaService.crearFlujo(dto).subscribe({
      next: (flujo) => {
        this.flujoRegistros = [flujo, ...this.flujoRegistros];
        this.guardando = false;
        this.cerrarModal();
        this.notification.success('Entrada de flujo registrada');
      },
      error: (err) => {
        this.guardando = false;
        this.notification.error(this.mensajeError(err, 'No se pudo registrar la entrada'));
      },
    });
  }

  /** Carga el reporte de flujo según el período seleccionado. */
  cargarReporteFlujo(): void {
    this.flujoCargando = true;
    this.reporteFlujo = null;

    const params: { periodo?: 'SEMANAL' | 'MENSUAL' | 'COMPLETO'; mes?: string } = {
      periodo: this.flujoPeriodoFiltro,
    };

    if (this.flujoPeriodoFiltro === 'MENSUAL') {
      params.mes = this.flujoMesSeleccionado;
    }

    this.cajaService.getReporteFlujo(params).subscribe({
      next: (r) => {
        this.reporteFlujo = r;
        this.flujoRegistros = r.registros;
        this.flujoCargando = false;
      },
      error: (err) => {
        this.flujoCargando = false;
        this.notification.error(this.mensajeError(err, 'No se pudo cargar el reporte de flujo'));
      },
    });
  }

  /** Genera el PDF del reporte de flujo. */
  generarPdfFlujo(): void {
    if (!this.reporteFlujo) {
      this.notification.error('No hay reporte para generar');
      return;
    }

    this.guardando = true;

    const periodoLabel =
      this.flujoPeriodoFiltro === 'COMPLETO'
        ? 'Completo'
        : this.flujoPeriodoFiltro.charAt(0) + this.flujoPeriodoFiltro.slice(1).toLowerCase();

    this.pdfService.generarReporteFlujo(
      this.reporteFlujo,
      this.flujoPeriodoFiltro,
      this.reporteFlujo.desde,
      this.reporteFlujo.hasta,
    );

    this.guardando = false;
    this.notification.success('Reporte de flujo descargado');
  }

  /** Etiqueta legible del rango del reporte de flujo. */
  get rangoFlujoLabel(): string {
    const ahora = new Date();
    if (this.flujoPeriodoFiltro === 'SEMANAL') {
      const inicio = new Date(ahora);
      const diaSemana = inicio.getDay();
      const diasAlLunes = (diaSemana + 6) % 7;
      inicio.setDate(inicio.getDate() - diasAlLunes);
      return `Del ${this.fechaLocal(inicio)} al ${this.fechaLocal(ahora)}`;
    }
    if (this.flujoPeriodoFiltro === 'MENSUAL') {
      const [y, m] = this.flujoMesSeleccionado.split('-').map(Number);
      const primerDia = new Date(y, m - 1, 1);
      const ultimoDia = new Date(y, m, 0);
      const hasta = ultimoDia > ahora ? ahora : ultimoDia;
      return `Del ${this.fechaLocal(primerDia)} al ${this.fechaLocal(hasta)}`;
    }
    return 'Desde el inicio hasta hoy';
  }
}

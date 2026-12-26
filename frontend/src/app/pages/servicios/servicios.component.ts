import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ServiciosService } from '../../core/services/servicios.service';
import { UserService } from '../../core/services/user.service';
import { NotificationService } from '../../core/services/notification.service';
import { CajaService } from '../../core/services/caja.service';
import { NavigationService } from '../../core/services/navigation.service';
import { AuthService } from '../../core/services/auth.service';
import { PdfService } from '../../core/services/pdf.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { TabsScrollComponent, TabItem } from '../../shared/components/tabs-scroll/tabs-scroll.component';
import {
  FilterChipItem,
  FilterChipsComponent,
} from '../../shared/components/filter-chips/filter-chips.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { EntityIdComponent } from '../../shared/components/entity-id/entity-id.component';
import {
  CreateOrdenPayload,
  EstadoServicio,
  ESTADOS_SERVICIO,
  MovimientoCaja,
  OrdenServicio,
  TIPOS_EQUIPO,
  METODOS_PAGO,
  METODO_PAGO_LABEL,
  MetodoPago,
  MONEDAS,
  Moneda,
  RegistrarAbonoDto,
} from '../../shared';

type Tab = 'taller' | 'recepcion';

/** Configuración visual de cada estado para los badges. */
interface EstadoBadge {
  label: string;
  classes: string;
  dot: string;
}

@Component({
  selector: 'app-servicios',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    PageHeaderComponent,
    ModalComponent,
    TabsScrollComponent,
    FilterChipsComponent,
    EmptyStateComponent,
    EntityIdComponent,
    RouterLink,
  ],
  templateUrl: './servicios.component.html',
  styleUrls: ['./servicios.component.css'],
})
export class ServiciosComponent implements OnInit {
  private readonly api = inject(ServiciosService);
  private readonly usuarios = inject(UserService);
  private readonly notification = inject(NotificationService);
  private readonly cajaService = inject(CajaService);
  private readonly auth = inject(AuthService);
  private readonly pdfService = inject(PdfService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly navigation = inject(NavigationService);
  private readonly destroyRef = inject(DestroyRef);

  /** ¿El usuario actual es administrador? */
  get esAdmin(): boolean {
    return this.auth.isAdmin();
  }

  /** ===== Pestañas ===== */
  tab: Tab = 'taller';

  /** ===== Estado de carga ===== */
  cargando = true;
  guardando = false;

  /** ===== Listado ===== */
  ordenes: OrdenServicio[] = [];
  estadoFiltro: EstadoServicio | '' = '';
  searchTerm = '';

  /** Parámetro de búsqueda aplicado desde el header (deep link). */
  private searchParamAplicado: string | null = null;

  /** Orden abierta en el popup de detalle (deep link o clic en el ID). */
  ordenDetalle: OrdenServicio | null = null;
  ordenDetalleCargando = false;
  pagosOrden: MovimientoCaja[] = [];

  /** ===== Usuarios (selector de técnico responsable) ===== */
  tecnicos: { id: string; nombreCompleto?: string; username?: string; rol?: number }[] = [];

  /** Constantes exportadas para usar en la plantilla. */
  readonly estados: EstadoServicio[] = ESTADOS_SERVICIO;
  readonly tiposEquipo = TIPOS_EQUIPO;
  readonly MONEDAS = MONEDAS;
  readonly METODOS_PAGO = METODOS_PAGO;
  readonly metodoLabel = (m: MetodoPago) => METODO_PAGO_LABEL[m];

  /** ===== Modal de Abono ===== */
  abonoModalOpen = false;
  abonoOrden: OrdenServicio | null = null;
  guardandoAbono = false;

  abonoForm: FormGroup = this.fb.group({
    monto: [0, [Validators.required, Validators.min(0.01)]],
    moneda: ['USD', [Validators.required]],
    metodoPago: ['EFECTIVO', [Validators.required]],
  });

  /** ===== Modal de Entrega / Cobro final ===== */
  entregaModalOpen = false;
  entregaOrden: OrdenServicio | null = null;
  guardandoEntrega = false;

  entregaForm: FormGroup = this.fb.group({
    monto: [0, [Validators.required, Validators.min(0)]],
    moneda: ['USD', [Validators.required]],
    metodoPago: ['EFECTIVO', [Validators.required]],
  });

  /** ===== Modal de Completar (Marcar como reparado) ===== */
  completarModalOpen = false;
  completarOrden: OrdenServicio | null = null;
  guardandoCompletar = false;

  completarForm: FormGroup = this.fb.group({
    diagnosticoTecnico: ['', [Validators.required]],
    costoRepuestos: [0, [Validators.min(0)]],
    /** Precio final a cobrar al cliente. */
    total: [0, [Validators.min(0)]],
    /** Moneda en la que se cobrará al completar la orden. */
    moneda: ['USD', [Validators.required]],
  });

  /** Monto pendiente de una orden. */
  pendiente(o: OrdenServicio): number {
    return Math.max(0, o.total - Math.max(o.montoPagado ?? 0, o.abonoInicial));
  }

  monedaServicio(o: OrdenServicio): Moneda {
    return o.monedaCobro ?? o.montoEstimadoMoneda ?? 'USD';
  }

  /** Formatea un monto con su moneda (USD/COP/Bs/USDT). */
  formatearMonto(monto: number, moneda: Moneda = 'USD'): string {
    const num = this.formatearNumero(monto);
    const codigo = moneda ?? 'USD';
    // Para monedas ISO estándar usa el símbolo/abreviatura común.
    const simbolos: Record<string, string> = {
      USD: 'USD',
      COP: 'COP',
      Bs: 'Bs',
      BS: 'Bs',
      USDT: 'USDT',
    };
    return `${simbolos[codigo] ?? codigo} ${num}`;
  }

  /** Formatea solo la parte numérica de un monto (ej: "1.234,56"). */
  formatearNumero(monto: number): string {
    return new Intl.NumberFormat('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(monto ?? 0));
  }

  /** ===== Formulario reactivo de recepción ===== */
  recepcionForm: FormGroup = this.fb.group({
    // Cliente
    clienteNombre: ['', [Validators.required, Validators.maxLength(100)]],
    clienteCedula: ['', [Validators.maxLength(30)]],
    clienteTelefono: ['', [Validators.required, Validators.maxLength(30)]],
    // Equipo
    tipoEquipo: ['Celular', [Validators.required]],
    marcaModelo: ['', [Validators.maxLength(100)]],
    numeroSerie: ['', [Validators.maxLength(100)]],
    clavePatron: ['', [Validators.maxLength(100)]],
    accesorios: ['', [Validators.maxLength(500)]],
    // Diagnosticó / estado
    fallaReportada: ['', [Validators.required]],
    montoEstimado: [0, [Validators.min(0)]],
    montoEstimadoMoneda: ['USD', [Validators.required]],
    abonoInicial: [0, [Validators.min(0)]],
    tecnicoId: [null],
    notaInterna: [''],
  });

  /** Configuración de badges por estado. */
  private readonly badgeMap: Record<EstadoServicio, EstadoBadge> = {
    RECIBIDO: {
      label: 'Recibido',
      classes: 'bg-cyan-500/10 border-cyan-500/25 text-cyan-300',
      dot: 'bg-cyan-400',
    },
    EN_REVISION: {
      label: 'En revisión',
      classes: 'bg-blue-500/10 border-blue-500/25 text-blue-300',
      dot: 'bg-blue-400',
    },
    ESPERANDO_REPUESTO: {
      label: 'Esperando repuesto',
      classes: 'bg-amber-500/10 border-amber-500/25 text-amber-300',
      dot: 'bg-amber-400',
    },
    REPARADO: {
      label: 'Reparado',
      classes: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300',
      dot: 'bg-emerald-400',
    },
    ENTREGADO: {
      label: 'Entregado',
      classes: 'bg-text-main/10 border-text-main/25 text-text-main/75',
      dot: 'bg-text-main/50',
    },
    CANCELADO: {
      label: 'Cancelado',
      classes: 'bg-red-500/10 border-red-500/25 text-red-300',
      dot: 'bg-red-400',
    },
  };

  ngOnInit(): void {
    // Deep link: /servicios?search=<texto> (búsqueda global del header)
    const searchInicial = this.route.snapshot.queryParamMap.get('search');
    if (searchInicial !== null) {
      this.searchTerm = searchInicial;
      this.searchParamAplicado = searchInicial;
    }

    this.cargarOrdenes();
    this.cargarTecnicos();
    // Deep link: /servicios?orden=<uuid>
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const search = params.get('search');
        if (search !== null && search !== this.searchParamAplicado) {
          this.searchParamAplicado = search;
          this.searchTerm = search;
          this.cargarOrdenes();
        } else if (search === null && this.searchParamAplicado !== null) {
          this.searchParamAplicado = null;
          this.searchTerm = '';
          this.cargarOrdenes();
        }

        const ordenId = params.get('orden');
        if (ordenId) {
          this.tab = 'taller';
          this.abrirDetallePorId(ordenId);
        } else if (this.ordenDetalle) {
          this.ordenDetalle = null;
          this.pagosOrden = [];
        }
      });
  }

  /** Abre el popup de detalle de una orden (clic en el ID). */
  abrirDetalle(orden: OrdenServicio): void {
    this.ordenDetalle = orden;
    this.pagosOrden = [];
    void this.navigation.navegar('/servicios', { orden: orden.id });
    this.cargarPagosOrden(orden.id);
  }

  private abrirDetallePorId(id: string): void {
    if (this.ordenDetalle?.id === id) return;
    const local = this.ordenes.find((o) => o.id === id);
    if (local) {
      this.ordenDetalle = local;
      this.cargarPagosOrden(id);
      return;
    }
    this.ordenDetalleCargando = true;
    this.api.getById(id).subscribe({
      next: (orden) => {
        this.ordenDetalle = orden;
        this.ordenDetalleCargando = false;
        this.cargarPagosOrden(id);
      },
      error: () => {
        this.ordenDetalleCargando = false;
        this.notification.error('No se pudo abrir la orden de servicio');
        void this.navigation.limpiarParam('orden');
      },
    });
  }

  private cargarPagosOrden(ordenId: string): void {
    this.cajaService.getMovimientosPorReferencia(ordenId).subscribe({
      next: (movimientos) => (this.pagosOrden = movimientos),
      error: () => (this.pagosOrden = []),
    });
  }

  cerrarDetalle(): void {
    this.ordenDetalle = null;
    this.pagosOrden = [];
    void this.navigation.limpiarParam('orden');
  }

  /** Cargar el listado de usuarios para el selector de técnico responsable. */
  private cargarTecnicos(): void {
    this.usuarios.getUsers().subscribe({
      next: (users) => {
        this.tecnicos = Array.isArray(users) ? users : [];
      },
      error: () => {
        this.tecnicos = [];
      },
    });
  }

  /** Generar PDF de una orden de servicio (solo Admin). */
  generarPdfOrden(o: OrdenServicio): void {
    this.pdfService.generarOrdenServicio(o);
    this.notification.success(`PDF de orden ${o.numeroOrden} descargado`);
  }

  /** ===== Modal de Abono ===== */
  abrirAbono(o: OrdenServicio): void {
    this.abonoOrden = o;
    const pend = this.pendiente(o);
    // Precarga el monto pendiente (valor válido para el validador min 0.01).
    this.abonoForm.reset({
      monto: pend > 0 ? pend : 0.01,
      moneda: this.monedaServicio(o),
      metodoPago: 'EFECTIVO',
    });
    this.abonoModalOpen = true;
  }

  cerrarAbono(): void {
    this.abonoModalOpen = false;
    this.abonoOrden = null;
  }

  onRegistrarAbono(): void {
    this.abonoForm.markAllAsTouched();
    if (this.abonoForm.invalid || !this.abonoOrden) {
      this.notification.error('Completa todos los campos del abono');
      return;
    }

    const v = this.abonoForm.value;
    if (v.moneda !== this.monedaServicio(this.abonoOrden)) {
      this.notification.error(
        `La orden requiere pagos en ${this.monedaServicio(this.abonoOrden)}`,
      );
      return;
    }
    const dto: RegistrarAbonoDto = {
      monto: Number(v.monto),
      moneda: v.moneda,
      metodoPago: v.metodoPago,
    };

    this.guardandoAbono = true;
    this.cajaService.registrarAbonoServicio(this.abonoOrden.id, dto).subscribe({
      next: () => {
        this.guardandoAbono = false;
        this.cerrarAbono();
        this.notification.success('Abono registrado correctamente');
        this.cargarOrdenes();
      },
      error: (err) => {
        this.guardandoAbono = false;
        this.notification.error(this.mensajeError(err, 'No se pudo registrar el abono'));
      },
    });
  }

  /** Configuración visual para un estado. */
  badge(estado: EstadoServicio): EstadoBadge {
    return this.badgeMap[estado] ?? this.badgeMap.RECIBIDO;
  }

  /** Colección de los campos del formulario (acceso corto en plantilla). */
  get f() {
    return this.recepcionForm.controls;
  }

  /** ===== Navegación de pestañas ===== */
  cambiarTab(tab: Tab): void {
    this.tab = tab;
    if (tab === 'taller') {
      this.cargarOrdenes();
    }
  }

  /** Pestañas de la barra superior (sección "Taller"). */
  get tabs(): TabItem[] {
    return [
      {
        id: 'taller',
        label: 'Equipos en Taller',
        icon: 'wrench',
        badge: this.ordenes.length,
      },
      { id: 'recepcion', label: 'Nueva Recepción', icon: 'plus' },
    ];
  }

  /** Cambio de pestaña emitido por `app-tabs-scroll`. */
  cambiarTabDesdeBarra(id: string): void {
    this.cambiarTab(id as Tab);
  }

  /** Chips de filtro por estado. */
  get chipsFiltro(): FilterChipItem[] {
    return [
      {
        id: '',
        label: 'Todos excepto entregados',
        classes:
          'border-border bg-bg-surface text-text-main/75 hover:border-text-main/40',
        activeClasses:
          'border-cyan-500/50 bg-cyan-500/20 text-cyan-800 ring-1 ring-cyan-500/40',
      },
      ...this.estados.map((e) => ({
        id: e,
        label: this.badge(e).label,
        classes: this.badge(e).classes,
        activeClasses: 'ring-1 ring-current',
        dot: this.badge(e).dot,
      })),
    ];
  }

  /** Cambio de chip de filtro emitido por `app-filter-chips`. */
  aplicarFiltroEstadoDesdeChips(id: string): void {
    this.aplicarFiltroEstado(id as EstadoServicio | '');
  }

  /** ===== Cargar y filtrar órdenes ===== */
  cargarOrdenes(): void {
    this.cargando = true;
    this.api
      .list({
        estado: this.estadoFiltro,
        search: this.searchTerm.trim() || undefined,
      })
      .subscribe({
        next: (ordenes) => {
          this.ordenes = ordenes;
          this.cargando = false;
        },
        error: (err) => {
          this.cargando = false;
          this.notification.error(
            this.mensajeError(err, 'No se pudieron cargar las órdenes de servicio'),
          );
        },
      });
  }

  aplicarFiltroEstado(estado: EstadoServicio | ''): void {
    this.estadoFiltro = estado;
    this.cargarOrdenes();
  }

  onSearch(): void {
    this.cargarOrdenes();
  }

  limpiarBusqueda(): void {
    this.searchTerm = '';
    this.cargarOrdenes();
  }

  /** Nombre legible del técnico asignado a una orden. */
  nombreTecnico(o: OrdenServicio): string {
    const t = o.tecnico;
    if (t?.nombreCompleto) return t.nombreCompleto;
    if (t?.username) return t.username;
    if (o.tecnicoId) return 'Técnico asignado';
    return 'Sin asignar';
  }

  /** Obtener tooltip/línea de equipo legible. */
  lineaEquipo(o: OrdenServicio): string {
    const partes = [o.tipoEquipo, o.marcaModelo].filter(Boolean);
    return partes.join(' · ') || 'Equipo sin especificar';
  }

  /* ===== Acciones sobre orden ===== */
  /** Cambia el estado de una orden (solo si no está entregada/cancelada). */
  cambiarEstado(o: OrdenServicio, estado: EstadoServicio | string): void {
    if (o.estado === 'ENTREGADO' || o.estado === 'CANCELADO') {
      this.notification.error('No se puede cambiar el estado de una orden entregada o cancelada');
      return;
    }
    const nuevo = estado as EstadoServicio;
    if (!nuevo || nuevo === o.estado) return;
    this.api.update(o.id, { estado: nuevo }).subscribe({
      next: () => this.afterAccion(`Orden ${o.numeroOrden} → Estado: ${this.badge(nuevo).label}`),
      error: (err) => this.notification.error(this.mensajeError(err, 'No se pudo cambiar el estado')),
    });
  }

  /** Etiqueta legible de cada acción disponible en el desplegable "Más…". */
  accionLabel(accion: string): string {
    const map: Record<string, string> = {
      'en-revision': 'Pasar a revisión',
      'esperando-repuesto': 'Esperando repuesto',
      entregar: 'Entregar y cobrar',
      abonar: 'Registrar abono',
    };
    return map[accion] ?? accion;
  }

  /** Acciones del menú "Más…" disponibles para una orden. */
  accionesDisponibles(o: OrdenServicio): string[] {
    const acciones: string[] = [];

    // Acciones fijas: siempre disponibles, sin importar el estado.
    acciones.push('en-revision', 'esperando-repuesto', 'abonar');

    // Entregar y cobrar: solo cuando la orden está reparada.
    if (o.estado === 'REPARADO') acciones.push('entregar');

    return acciones;
  }

  /** Ejecuta la acción elegida en el desplegable "Más…" de la fila. */
  ejecutarAccion(o: OrdenServicio, accion: string): void {
    switch (accion) {
      case 'en-revision':
        this.cambiarEstado(o, 'EN_REVISION');
        break;
      case 'esperando-repuesto':
        this.cambiarEstado(o, 'ESPERANDO_REPUESTO');
        break;
      case 'entregar':
        this.abrirEntrega(o);
        break;
      case 'abonar':
        this.abrirAbono(o);
        break;
    }
  }

  /** Abre el modal para completar la orden: opinión del técnico + costo de repuestos. */
  abrirCompletar(o: OrdenServicio): void {
    this.completarOrden = o;
    this.completarForm.reset({
      diagnosticoTecnico: o.diagnosticoTecnico ?? '',
      costoRepuestos: o.costoRepuestos || 0,
      // Precio final de cobro: por defecto el total actual de la orden.
      total: o.total || 0,
      // Moneda en la que se cobrará: prioriza la ya registrada, si no la del presupuesto.
      moneda: o.monedaCobro ?? o.montoEstimadoMoneda ?? 'USD',
    });
    this.completarModalOpen = true;
  }

  cerrarCompletar(): void {
    this.completarModalOpen = false;
    this.completarOrden = null;
  }

  /** Confirma la orden como reparada guardando la opinión del técnico y el costo de repuestos. */
  onCompletar(): void {
    this.completarForm.markAllAsTouched();
    if (this.completarForm.invalid || !this.completarOrden) {
      this.notification.error('La opinión del técnico es obligatoria');
      return;
    }

    const v = this.completarForm.value;
    const orden = this.completarOrden;
    if (
      Math.max(Number(orden.montoPagado ?? 0), Number(orden.abonoInicial ?? 0)) > 0 &&
      v.moneda !== this.monedaServicio(orden)
    ) {
      this.notification.error(
        `No se puede cambiar la moneda después de recibir pagos (${this.monedaServicio(orden)})`,
      );
      return;
    }

    this.guardandoCompletar = true;
    this.api
      .update(orden.id, {
        estado: 'REPARADO',
        diagnosticoTecnico: (v.diagnosticoTecnico as string).trim(),
        costoRepuestos: Number(v.costoRepuestos) || 0,
        // Precio final a cobrar (permite cambiar el monto inicialmente cotizado).
        total: Number(v.total) || 0,
        // Moneda en la que se cobrará la orden al entregarla.
        monedaCobro: (v.moneda as Moneda) || 'USD',
      })
      .subscribe({
        next: () => {
          this.guardandoCompletar = false;
          this.cerrarCompletar();
          this.afterAccion(`Orden ${orden.numeroOrden} marcada como reparada`);
        },
        error: (err) => {
          this.guardandoCompletar = false;
          this.notification.error(
            this.mensajeError(err, 'No se pudo actualizar la orden'),
          );
        },
      });
  }

  /** Abre el modal para entregar/cobrar una orden reparada. */
  abrirEntrega(o: OrdenServicio): void {
    this.entregaOrden = o;
    this.entregaForm.reset({
      monto: this.pendiente(o),
      // Usa la moneda fijada al completar la orden; por defecto la del presupuesto.
      moneda: this.monedaServicio(o),
      metodoPago: 'EFECTIVO',
    });
    this.entregaModalOpen = true;
  }

  cerrarEntrega(): void {
    this.entregaModalOpen = false;
    this.entregaOrden = null;
  }

  /** Confirma la entrega y envía el cobro final. */
  onEntregar(): void {
    this.entregaForm.markAllAsTouched();
    if (this.entregaForm.invalid || !this.entregaOrden) {
      this.notification.error('Completa el monto, moneda y método de pago');
      return;
    }

    const v = this.entregaForm.value;
    const orden = this.entregaOrden;
    const monto = Number(v.monto);
    if (v.moneda !== this.monedaServicio(orden)) {
      this.notification.error(
        `La orden requiere pagos en ${this.monedaServicio(orden)}`,
      );
      return;
    }

    if (monto < 0) {
      this.notification.error('El monto a cobrar no puede ser negativo');
      return;
    }

    this.guardandoEntrega = true;
    this.api
      .entregar(orden.id, {
        montoCobrado: monto,
        moneda: v.moneda,
        metodoPago: v.metodoPago,
      })
      .subscribe({
        next: () => {
          this.guardandoEntrega = false;
          this.cerrarEntrega();
          this.afterAccion(`Orden ${orden.numeroOrden} entregada y cobrada`);
        },
        error: (err) => {
          this.guardandoEntrega = false;
          this.notification.error(this.mensajeError(err, 'No se pudo entregar'));
        },
      });
  }

  cancelarOrden(o: OrdenServicio): void {
    if (!confirm(`¿Cancelar la orden ${o.numeroOrden}?`)) {
      return;
    }
    this.api.cancelar(o.id).subscribe({
      next: () => this.afterAccion(`Orden ${o.numeroOrden} cancelada`),
      error: (err) => this.notification.error(this.mensajeError(err, 'No se pudo cancelar')),
    });
  }

  private afterAccion(msg: string): void {
    this.notification.success(msg);
    this.cargarOrdenes();
  }

  /* ===== Alta de recepción ===== */
  onSubmit(): void {
    this.recepcionForm.markAllAsTouched();
    if (this.recepcionForm.invalid) {
      this.notification.error('Revisa los campos obligatorios del formulario');
      return;
    }

    const v = this.recepcionForm.value;
    const payload: CreateOrdenPayload = {
      clienteNombre: (v.clienteNombre as string).trim(),
      clienteCedula: (v.clienteCedula as string)?.trim() || undefined,
      clienteTelefono: (v.clienteTelefono as string).trim(),
      tipoEquipo: v.tipoEquipo as string,
      marcaModelo: (v.marcaModelo as string)?.trim() || undefined,
      numeroSerie: (v.numeroSerie as string)?.trim() || undefined,
      clavePatron: (v.clavePatron as string)?.trim() || undefined,
      accesorios: (v.accesorios as string)?.trim() || undefined,
      fallaReportada: (v.fallaReportada as string).trim(),
      montoEstimado: Number(v.montoEstimado),
      montoEstimadoMoneda: (v.montoEstimadoMoneda as Moneda) || 'USD',
      abonoInicial: Number(v.abonoInicial),
      tecnicoId: (v.tecnicoId as string) || undefined,
      notaInterna: (v.notaInterna as string)?.trim() || undefined,
    };

    this.guardando = true;
    this.api.create(payload).subscribe({
      next: (orden) => {
        this.guardando = false;
        this.notification.success(
          `Recepción guardada: ${orden.numeroOrden} (${orden.clienteNombre})`,
        );
        this.recepcionForm.reset({ tipoEquipo: 'Celular', montoEstimado: 0, montoEstimadoMoneda: 'USD', abonoInicial: 0 });
        this.tab = 'taller';
        this.cargarOrdenes();
      },
      error: (err) => {
        this.guardando = false;
        this.notification.error(this.mensajeError(err, 'No se pudo guardar la recepción'));
      },
    });
  }

  /** Extrae un mensaje legible desde la respuesta de error del backend. */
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
}

import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  FormArray,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { VentaService } from '../../core/services/venta.service';
import { CajaService } from '../../core/services/caja.service';
import { NavigationService } from '../../core/services/navigation.service';
import { NotificationService } from '../../core/services/notification.service';
import { PdfService } from '../../core/services/pdf.service';
import { ApiService } from '../../core/services/api.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatGridComponent } from '../../shared/components/stat-grid/stat-grid.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { EntityIdComponent } from '../../shared/components/entity-id/entity-id.component';
import {
  Caja,
  METODO_PAGO_LABEL,
  METODOS_PAGO,
  MetodoPago,
  Moneda,
  MONEDAS,
  MovimientoCaja,
  Producto,
  Venta,
} from '../../shared';

interface LineaVenta {
  productoId: string;
  cantidad: number;
  precioUnitario: number;
}

@Component({
  selector: 'app-ventas',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink, PageHeaderComponent, ModalComponent, StatGridComponent, EmptyStateComponent, EntityIdComponent],
  templateUrl: './ventas.component.html',
  styleUrls: ['./ventas.component.css'],
})
export class VentasComponent implements OnInit {
  private readonly ventaService = inject(VentaService);
  private readonly cajaService = inject(CajaService);
  private readonly notification = inject(NotificationService);
  private readonly pdfService = inject(PdfService);
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly navigation = inject(NavigationService);
  private readonly destroyRef = inject(DestroyRef);

  /** Estado */
  cargando = true;
  guardando = false;
  caja: Caja | null = null;
  ventas: Venta[] = [];

  /** Venta abierta en el popup de detalle (deep link o clic en el ID). */
  ventaDetalle: Venta | null = null;
  ventaDetalleCargando = false;
  movimientosCobro: MovimientoCaja[] = [];

  /** Constantes para plantilla */
  readonly MONEDAS = MONEDAS;
  readonly METODOS_PAGO = METODOS_PAGO;
  readonly metodoLabel = (m: MetodoPago) => METODO_PAGO_LABEL[m];

  /** Catálogo de productos para el formulario de venta. */
  productos: Producto[] = [];

  /** Filtros */
  filtroDesde = '';
  filtroHasta = '';
  filtroMetodo: MetodoPago | '' = '';

  /** Modal de nueva venta */
  ventaModalOpen = false;

  /** Formulario de nueva venta (datos + líneas) */
  ventaForm: FormGroup = this.fb.group({
    clienteNombre: ['', [Validators.maxLength(100)]],
    clienteCedula: ['', [Validators.maxLength(30)]],
    clienteTelefono: ['', [Validators.maxLength(30)]],
    moneda: ['USD', [Validators.required]],
    descuento: [0, [Validators.min(0)]],
    metodoPago: ['EFECTIVO', [Validators.required]],
    lineas: this.fb.array([]),
  });

  get lineas(): FormArray {
    return this.ventaForm.get('lineas') as FormArray;
  }

  /** ¿Hay caja abierta? (requisito para vender) */
  get hayCajaAbierta(): boolean {
    return !!this.caja;
  }

  ngOnInit(): void {
    this.cargarProductos();
    this.cargarCaja();
    this.cargarVentas();
    // Deep link: /ventas?venta=<uuid>
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const ventaId = params.get('venta');
        if (ventaId) {
          this.abrirDetallePorId(ventaId);
        } else if (this.ventaDetalle) {
          this.ventaDetalle = null;
          this.movimientosCobro = [];
        }
      });
  }

  /** Abre el popup de detalle de una venta (clic en el ID). */
  abrirDetalle(venta: Venta): void {
    this.ventaDetalle = venta;
    this.movimientosCobro = [];
    void this.navigation.navegar('/ventas', { venta: venta.id });
    this.cargarCobros(venta.id);
  }

  private abrirDetallePorId(id: string): void {
    if (this.ventaDetalle?.id === id) return;
    const local = this.ventas.find((v) => v.id === id);
    if (local) {
      this.ventaDetalle = local;
      this.cargarCobros(id);
      return;
    }
    this.ventaDetalleCargando = true;
    this.ventaService.getById(id).subscribe({
      next: (venta) => {
        this.ventaDetalle = venta;
        this.ventaDetalleCargando = false;
        this.cargarCobros(id);
      },
      error: () => {
        this.ventaDetalleCargando = false;
        this.notification.error('No se pudo abrir la venta');
        void this.navigation.limpiarParam('venta');
      },
    });
  }

  private cargarCobros(ventaId: string): void {
    this.cajaService.getMovimientosPorReferencia(ventaId).subscribe({
      next: (movimientos) => (this.movimientosCobro = movimientos),
      error: () => (this.movimientosCobro = []),
    });
  }

  cerrarDetalle(): void {
    this.ventaDetalle = null;
    this.movimientosCobro = [];
    void this.navigation.limpiarParam('venta');
  }

  private cargarProductos(): void {
    this.api.get<Producto[]>('productos').subscribe({
      next: (prods) => {
        this.productos = prods;
      },
      error: () => {
        this.productos = [];
      },
    });
  }

  private cargarCaja(): void {
    this.cajaService.getCajaActiva().subscribe({
      next: (caja) => {
        this.caja = caja;
      },
      error: () => {
        this.caja = null;
      },
    });
  }

  cargarVentas(): void {
    this.cargando = true;
    this.ventaService
      .list({
        from: this.filtroDesde || undefined,
        to: this.filtroHasta || undefined,
      })
      .subscribe({
        next: (ventas) => {
          this.ventas = ventas;
          this.cargando = false;
        },
        error: (err) => {
          this.cargando = false;
          this.notification.error(
            this.mensajeError(err, 'No se pudieron cargar las ventas'),
          );
        },
      });
  }

  aplicarFiltros(): void {
    if (this.filtroDesde && this.filtroHasta && this.filtroDesde > this.filtroHasta) {
      this.notification.error('La fecha inicial no puede ser posterior a la final');
      return;
    }
    this.cargarVentas();
  }

  limpiarFiltros(): void {
    this.filtroDesde = '';
    this.filtroHasta = '';
    this.filtroMetodo = '';
    this.cargarVentas();
  }

  /** Ventas filtradas también por método de pago (client-side). */
  get ventasFiltradas(): Venta[] {
    if (!this.filtroMetodo) return this.ventas;
    return this.ventas.filter((v) => v.metodoPago === this.filtroMetodo);
  }

  descargarHistorial(): void {
    const ventas = this.ventasFiltradas;
    if (ventas.length === 0) {
      this.notification.error('No hay ventas para exportar');
      return;
    }
    this.pdfService.generarHistorialVentas(ventas);
    this.notification.success('Historial de ventas descargado');
  }

  /** Total de ventas filtradas. */
  get totalFiltrado(): number {
    return this.ventasFiltradas.reduce((acc, v) => acc + Number(v.total), 0);
  }

  /** Cantidad total de productos vendidos en las ventas filtradas. */
  get productosVendidos(): number {
    return this.ventasFiltradas.reduce((acc, v) => acc + this.cantidadProductos(v), 0);
  }

  /* ===== Formulario de nueva venta ===== */

  abrirVenta(): void {
    if (!this.caja) {
      this.notification.error('No hay una caja abierta. Solicita la apertura antes de vender.');
      return;
    }
    if (this.productos.length === 0) {
      this.notification.error('No hay productos disponibles para vender.');
      return;
    }
    this.ventaForm.reset({
      clienteNombre: '',
      clienteCedula: '',
      clienteTelefono: '',
      moneda: 'USD',
      descuento: 0,
      metodoPago: 'EFECTIVO',
    });
    this.lineas.clear();
    this.agregarLinea();
    this.ventaModalOpen = true;
  }

  cerrarVenta(): void {
    this.ventaModalOpen = false;
  }

  agregarLinea(): void {
    const grupo = this.fb.group({
      productoId: ['', [Validators.required]],
      cantidad: [1, [Validators.required, Validators.min(1)]],
      precioUnitario: [0, [Validators.required, Validators.min(0)]],
    });
    // Al elegir producto, precargar el precio de venta y validar stock máximo.
    grupo.get('productoId')?.valueChanges.subscribe((id) => {
      const prod = this.productos.find((p) => p.id === id);
      if (prod) {
        grupo.patchValue({ precioUnitario: Number(prod.precioVenta) });
      }
    });
    this.lineas.push(grupo);
  }

  quitarLinea(index: number): void {
    this.lineas.removeAt(index);
  }

  /** Stock disponible del producto de una línea. */
  stockDeLinea(index: number): number {
    const grupo = this.lineas.at(index);
    const id = grupo.get('productoId')?.value as string | undefined;
    const prod = this.productos.find((p) => p.id === id);
    return prod ? Number(prod.stockActual) : 0;
  }

  /** Según el producto elegido para una línea, permite setear cantidad máxima. */
  maxCantidad(index: number): number {
    const stock = this.stockDeLinea(index);
    return Math.max(1, stock);
  }

  /** Subtotal de una línea. */
  subtotalLinea(index: number): number {
    const grupo = this.lineas.at(index);
    const cantidad = Number(grupo.get('cantidad')?.value ?? 0);
    const precio = Number(grupo.get('precioUnitario')?.value ?? 0);
    return cantidad * precio;
  }

  get subtotalVenta(): number {
    return this.lineas.controls.reduce((acc, _, i) => acc + this.subtotalLinea(i), 0);
  }

  get descuentoValor(): number {
    return Number(this.ventaForm.get('descuento')?.value ?? 0);
  }

  get totalVenta(): number {
    return Math.max(0, this.subtotalVenta - this.descuentoValor);
  }

  guardarVenta(): void {
    this.ventaForm.markAllAsTouched();
    if (this.lineas.length === 0 || this.ventaForm.invalid) {
      this.notification.error('Agrega al menos un producto con cantidad válida');
      return;
    }
    if (this.descuentoValor > this.subtotalVenta) {
      this.notification.error('El descuento no puede ser mayor al subtotal');
      return;
    }

    const v = this.ventaForm.value;
    const detalles: { productoId: string; cantidad: number; precioUnitario: number }[] =
      v.lineas.map((linea: LineaVenta) => ({
        productoId: linea.productoId,
        cantidad: Number(linea.cantidad),
        precioUnitario: Number(linea.precioUnitario),
      }));

    // Validar stock por línea antes de enviar
    for (let i = 0; i < detalles.length; i++) {
      const prod = this.productos.find((p) => p.id === detalles[i].productoId);
      if (prod && detalles[i].cantidad > Number(prod.stockActual)) {
        this.notification.error(
          `Stock insuficiente para "${prod.nombre}". Disponible: ${prod.stockActual}`,
        );
        return;
      }
    }

    this.guardando = true;
    this.ventaService
      .create({
        clienteNombre: (v.clienteNombre as string)?.trim() || undefined,
        clienteCedula: (v.clienteCedula as string)?.trim() || undefined,
        clienteTelefono: (v.clienteTelefono as string)?.trim() || undefined,
        moneda: v.moneda as Moneda,
        descuento: Number(v.descuento),
        metodoPago: v.metodoPago as MetodoPago,
        detalles,
      })
      .subscribe({
        next: (venta) => {
          this.guardando = false;
          this.cerrarVenta();
          this.notification.success(
            `Venta registrada: ${venta.numeroTicket} (${venta.clienteNombre})`,
          );
          this.cargarVentas();
        },
        error: (err) => {
          this.guardando = false;
          this.notification.error(
            this.mensajeError(err, 'No se pudo registrar la venta'),
          );
        },
      });
  }

  /** Boya de número de productos de una venta. */
  cantidadProductos(v: Venta): number {
    return (v.detalles ?? []).reduce((acc, d) => acc + Number(d.cantidad), 0);
  }

  /** Línea legible de cliente en la tabla. */
  lineaCliente(v: Venta): string {
    if (v.clienteNombre && v.clienteNombre !== 'Cliente General') {
      return v.clienteNombre;
    }
    return 'Público';
  }

  lineasVenta(v: Venta): string {
    return (v.detalles ?? [])
      .map((d) => `${d.producto?.nombre || 'Producto'} x${d.cantidad}`)
      .join(', ');
  }

  /** Descarga la factura PDF de una venta individual. */
  descargarFactura(venta: Venta): void {
    this.pdfService.generarFacturaVenta(venta);
    this.notification.success(`Factura ${venta.numeroTicket} descargada`);
  }

  /** Formato de fecha completa. */
  formatFecha(iso: string): string {
    return new Date(iso).toLocaleString('es-VE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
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

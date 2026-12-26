import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { PdfService } from '../../core/services/pdf.service';
import {
  Producto,
  Categoria,
  ROLES,
  ProductoPayload,
  CsvPreviewRow,
  BulkCreateResult,
  CSV_HEADERS,
  CSV_TEMPLATE_ROWS,
} from '../../shared';
import { NombreCategoriaPipe } from './nombre-categoria.pipe';
import { EsStockBajoPipe } from './es-stock-bajo.pipe';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatGridComponent } from '../../shared/components/stat-grid/stat-grid.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-inventario',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    NombreCategoriaPipe,
    EsStockBajoPipe,
    PageHeaderComponent,
    ModalComponent,
    StatGridComponent,
    EmptyStateComponent,
  ],
  templateUrl: './inventario.component.html',
  styleUrls: ['./inventario.component.css'],
})
export class InventarioComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly pdfService = inject(PdfService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  cargando = true;

  categorias: Categoria[] = [];
  productos: Producto[] = [];

  /** ===== UI state ===== */
  searchTerm = '';
  modalAbierto = false;
  csvError: string | null = null;
  csvPreviewAbierto = false;
  csvFilas: CsvPreviewRow[] = [];
  csvImportando = false;
  csvNombreArchivo = '';

  /** Formulario para el modal */
  form = {
    nombre: '',
    codigoBarras: '',
    descripcion: '',
    categoriaId: null as number | null,
    precioCosto: 0,
    precioVenta: 0,
    stockActual: 0,
    stockMinimo: 2,
    requiereSerie: false,
  };

  /** ===== Modal: nueva categoría ===== */
  modalCategoriaAbierto = false;
  nombreCategoria = '';
  creandoCategoria = false;

  /** ===== Ajuste de stock ===== */
  ajusteAbierto = false;
  productoStock: Producto | null = null;
  nuevoStock = 0;

  /** Parámetro de búsqueda aplicado desde el header (deep link). */
  private searchParamAplicado: string | null = null;

  ngOnInit(): void {
    // Deep link: /inventario?search=<texto> (búsqueda global del header)
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const search = params.get('search');
        if (search !== null) {
          this.searchParamAplicado = search;
          this.searchTerm = search;
        } else if (this.searchParamAplicado !== null) {
          this.searchParamAplicado = null;
          this.searchTerm = '';
        }
      });

    this.cargarDatos();
  }

  /** Generar PDF de inventario (solo Admin). */
  generarPdfInventario(): void {
    this.pdfService.generarReporteInventario(this.productos, this.categorias);
    this.notification.success('Reporte de inventario descargado');
  }

  get esAdmin(): boolean {
    return this.auth.isAdmin();
  }

  /** ¿Puede ajustar stock? (admin o cajero, según permisos del backend) */
  get puedeEditarStock(): boolean {
    return this.esAdmin || this.auth.hasRole([ROLES.CAJERO]);
  }

  /** Productos filtrados por búsqueda */
  get productosFiltrados(): Producto[] {
    const term = this.searchTerm.trim().toLowerCase();
    if (!term) return this.productos;
    return this.productos.filter(
      (p) =>
        p.nombre.toLowerCase().includes(term) ||
        (p.codigoBarras ?? '').toLowerCase().includes(term) ||
        (p.descripcion ?? '').toLowerCase().includes(term)
    );
  }

  /** Stats del inventario */
  get totalProductos(): number {
    return this.productos.length;
  }

  get stockBajoCount(): number {
    return this.productos.filter((p) => p.stockActual <= p.stockMinimo).length;
  }

  get unidadesTotales(): number {
    return this.productos.reduce((acc, p) => acc + p.stockActual, 0);
  }

  get valorInventario(): number {
    return this.productos.reduce((acc, p) => acc + Number(p.precioCosto) * p.stockActual, 0);
  }

  get csvFilasValidas(): number {
    return this.csvFilas.filter((f) => !f.error).length;
  }

  get csvFilasInvalidas(): number {
    return this.csvFilas.filter((f) => !!f.error).length;
  }

  get csvPuedeImportar(): boolean {
    return this.csvFilasValidas > 0 && !this.csvImportando;
  }

  /** ===== Carga de datos ===== */
  private cargarDatos(): void {
    this.cargando = true;
    this.api.get<Categoria[]>('categorias').subscribe({
      next: (cats) => {
        this.categorias = cats;
        this.cargarProductos();
      },
      error: (err) => {
        this.cargando = false;
        this.notification.error(this.mensajeError(err, 'No se pudieron cargar las categorías'));
      },
    });
  }

  private cargarProductos(): void {
    this.api.get<Producto[]>('productos').subscribe({
      next: (prods) => {
        this.productos = prods;
        this.cargando = false;
      },
      error: (err) => {
        this.cargando = false;
        this.notification.error(this.mensajeError(err, 'No se pudieron cargar los productos'));
      },
    });
  }

  /** ===== Modal: agregar producto ===== */
  abrirModal(): void {
    this.form = {
      nombre: '',
      codigoBarras: '',
      descripcion: '',
      categoriaId: this.categorias[0]?.id ?? null,
      precioCosto: 0,
      precioVenta: 0,
      stockActual: 0,
      stockMinimo: 2,
      requiereSerie: false,
    };
    this.modalAbierto = true;
  }

  cerrarModal(): void {
    this.modalAbierto = false;
  }

  /** ===== Modal: nueva categoría ===== */
  abrirModalCategoria(): void {
    if (!this.esAdmin) {
      this.notification.error('Solo los administradores pueden crear categorías');
      return;
    }
    this.nombreCategoria = '';
    this.modalCategoriaAbierto = true;
  }

  cerrarModalCategoria(): void {
    this.modalCategoriaAbierto = false;
    this.nombreCategoria = '';
    this.creandoCategoria = false;
  }

  crearCategoria(): void {
    const nombre = this.nombreCategoria.trim();
    if (!nombre) {
      this.notification.error('El nombre de la categoría es obligatorio');
      return;
    }

    this.creandoCategoria = true;
    this.api.post<Categoria>('categorias', { nombre }).subscribe({
      next: (nueva) => {
        this.creandoCategoria = false;
        this.modalCategoriaAbierto = false;
        this.nombreCategoria = '';
        this.categorias = [...this.categorias, nueva].sort((a, b) => a.nombre.localeCompare(b.nombre));
        this.notification.success(`Categoría "${nueva.nombre}" creada`);
        // Si el modal de producto estaba abierto, seleccionar la categoría nueva
        this.form.categoriaId = nueva.id;
      },
      error: (err) => {
        this.creandoCategoria = false;
        this.notification.error(this.mensajeError(err, 'No se pudo crear la categoría'));
      },
    });
  }

  /** ===== Ajuste de stock ===== */
  abrirAjusteStock(prod: Producto): void {
    if (!this.puedeEditarStock) {
      this.notification.error('Solo los administradores y cajeros pueden ajustar stock');
      return;
    }
    this.productoStock = prod;
    this.nuevoStock = prod.stockActual;
    this.ajusteAbierto = true;
  }

  cerrarAjusteStock(): void {
    this.ajusteAbierto = false;
    this.productoStock = null;
  }

  guardarAjusteStock(): void {
    const prod = this.productoStock;
    if (!prod) return;

    if (!this.puedeEditarStock) {
      this.notification.error('Solo los administradores y cajeros pueden ajustar stock');
      return;
    }

    const nuevo = Math.trunc(this.nuevoStock);
    if (!Number.isFinite(nuevo) || nuevo < 0) {
      this.notification.error('El stock debe ser un número entero mayor o igual a 0');
      return;
    }

    const delta = nuevo - prod.stockActual;

    this.api.patch<Producto>(`productos/${prod.id}/stock`, { delta }).subscribe({
      next: (actualizado) => {
        this.productos = this.productos.map((p) => (p.id === actualizado.id ? actualizado : p));
        this.cerrarAjusteStock();
        this.notification.success(`Stock de "${prod.nombre}" actualizado a ${actualizado.stockActual}`);
      },
      error: (err) => {
        this.notification.error(this.mensajeError(err, 'No se pudo ajustar el stock'));
      },
    });
  }

  guardarProducto(): void {
    if (!this.form.nombre.trim()) {
      this.notification.error('El nombre del producto es obligatorio');
      return;
    }
    if (this.form.precioVenta <= 0) {
      this.notification.error('El precio de venta debe ser mayor a 0');
      return;
    }
    if (!this.esAdmin) {
      this.notification.error('Solo los administradores pueden agregar productos');
      return;
    }

    const payload: ProductoPayload = {
      nombre: this.form.nombre.trim(),
      codigoBarras: this.form.codigoBarras.trim() || undefined,
      descripcion: this.form.descripcion.trim() || undefined,
      categoriaId: this.form.categoriaId ?? undefined,
      precioCosto: this.form.precioCosto,
      precioVenta: this.form.precioVenta,
      stockActual: this.form.stockActual,
      stockMinimo: this.form.stockMinimo,
      requiereSerie: this.form.requiereSerie,
    };

    this.api.post<Producto>('productos', payload).subscribe({
      next: (nuevo) => {
        this.productos.unshift(nuevo);
        this.cerrarModal();
        this.notification.success(`Producto "${nuevo.nombre}" agregado`);
      },
      error: (err) => {
        this.notification.error(this.mensajeError(err, 'No se pudo guardar el producto'));
      },
    });
  }

  /** ===== Excel / CSV: plantilla, preview editable e importación masiva ===== */
  descargarPlantillaExcel(): void {
    const ws = XLSX.utils.json_to_sheet([...CSV_TEMPLATE_ROWS], { header: [...CSV_HEADERS] });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Productos');
    XLSX.writeFile(wb, 'plantilla-productos.xlsx');
  }

  descargarPlantillaCsv(): void {
    const csv = Papa.unparse(
      {
        fields: [...CSV_HEADERS],
        data: CSV_TEMPLATE_ROWS,
      },
      { delimiter: ';' },
    );

    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'plantilla-productos.csv';
    enlace.click();
    URL.revokeObjectURL(url);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!this.esAdmin) {
      this.notification.error('Solo los administradores pueden importar productos');
      input.value = '';
      return;
    }

    this.csvError = null;
    this.csvNombreArchivo = file.name;

    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      const reader = new FileReader();
      reader.onload = (e: ProgressEvent<FileReader>) => {
        try {
          const buffer = e.target?.result as ArrayBuffer;
          const workbook = XLSX.read(buffer, { type: 'array' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const rawData = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });

          input.value = '';
          const filas = rawData.map((row) => {
            const normalizedRow: Record<string, string> = {};
            Object.keys(row).forEach((key) => {
              normalizedRow[this.normalizarHeader(key)] = String(row[key] ?? '').trim();
            });
            return this.filaDesdeCsv(normalizedRow);
          });

          if (filas.length === 0) {
            this.csvError =
              'No se encontraron filas. Descarga la plantilla para ver el formato esperado.';
            return;
          }
          this.csvFilas = filas;
          this.csvPreviewAbierto = true;
        } catch {
          input.value = '';
          this.csvError = 'No se pudo leer el archivo Excel';
        }
      };
      reader.readAsArrayBuffer(file);
      return;
    }

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (header) => this.normalizarHeader(header),
      complete: (resultado) => {
        input.value = '';
        const filas = (resultado.data ?? []).map((row) => this.filaDesdeCsv(row));
        if (filas.length === 0) {
          this.csvError =
            'No se encontraron filas. Descarga la plantilla para ver el formato esperado.';
          return;
        }
        this.csvFilas = filas;
        this.csvPreviewAbierto = true;
      },
      error: () => {
        input.value = '';
        this.csvError = 'No se pudo leer el archivo CSV';
      },
    });
  }

  cerrarCsvPreview(): void {
    if (this.csvImportando) return;
    this.csvPreviewAbierto = false;
    this.csvFilas = [];
    this.csvNombreArchivo = '';
  }

  revalidarFila(index: number): void {
    const fila = this.csvFilas[index];
    if (!fila) return;
    fila.error = this.validarFila(fila);
  }

  agregarFilaCsv(): void {
    const fila: CsvPreviewRow = {
      id: crypto.randomUUID(),
      nombre: '',
      codigoBarras: '',
      descripcion: '',
      categoria: '',
      precioCosto: null,
      precioVenta: null,
      stockActual: 0,
      stockMinimo: 2,
      requiereSerie: false,
      error: null,
    };
    fila.error = this.validarFila(fila);
    this.csvFilas = [...this.csvFilas, fila];
  }

  eliminarFilaCsv(index: number): void {
    this.csvFilas = this.csvFilas.filter((_, i) => i !== index);
    if (this.csvFilas.length === 0) {
      this.cerrarCsvPreview();
    }
  }

  confirmarImportacionCsv(): void {
    if (!this.esAdmin) {
      this.notification.error('Solo los administradores pueden importar productos por CSV');
      return;
    }

    this.csvFilas.forEach((fila) => {
      fila.error = this.validarFila(fila);
    });

    const validas = this.csvFilas.filter((fila) => !fila.error);
    if (validas.length === 0) {
      this.notification.error('No hay filas válidas para importar. Corrige los errores de la tabla.');
      return;
    }

    const productos = validas.map((fila) => this.filaAPayload(fila));
    this.csvImportando = true;

    this.api.post<BulkCreateResult>('productos/bulk', { productos }).subscribe({
      next: (resultado) => {
        this.csvImportando = false;
        this.cargarProductos();
        this.aplicarResultadoBulk(validas, resultado);

        if (resultado.creados > 0 && resultado.errores.length === 0) {
          this.notification.success(`${resultado.creados} producto(s) importados`);
          return;
        }
        if (resultado.creados > 0) {
          this.notification.success(
            `${resultado.creados} producto(s) importados. ${resultado.errores.length} con error`,
          );
          return;
        }
        this.notification.error('Ningún producto se pudo importar. Revisa los errores de la tabla.');
      },
      error: (err) => {
        this.csvImportando = false;
        this.notification.error(this.mensajeError(err, 'No se pudo importar el CSV'));
      },
    });
  }

  private aplicarResultadoBulk(enviadas: CsvPreviewRow[], resultado: BulkCreateResult): void {
    const fallidas = new Set<CsvPreviewRow>();
    resultado.errores.forEach((item) => {
      const fila = enviadas[item.indice];
      if (!fila) return;
      fila.error = item.error;
      fallidas.add(fila);
    });

    this.csvFilas = this.csvFilas.filter((fila) => {
      const enviada = enviadas.includes(fila);
      if (!enviada) return true;
      return fallidas.has(fila);
    });

    if (this.csvFilas.length === 0) {
      this.csvPreviewAbierto = false;
      this.csvNombreArchivo = '';
    }
  }

  private filaDesdeCsv(row: Record<string, string>): CsvPreviewRow {
    const fila: CsvPreviewRow = {
      id: crypto.randomUUID(),
      nombre: this.leerTexto(row['nombre']),
      codigoBarras: this.leerTexto(row['codigo_barras']),
      descripcion: this.leerTexto(row['descripcion']),
      categoria: this.leerTexto(row['categoria']),
      precioCosto: this.parseNumero(row['precio_costo']),
      precioVenta: this.parseNumero(row['precio_venta']),
      stockActual: this.parseEntero(row['stock']) ?? 0,
      stockMinimo: this.parseEntero(row['stock_minimo']) ?? 2,
      requiereSerie: this.parseBooleano(row['requiere_serie']),
      error: null,
    };
    fila.error = this.validarFila(fila);
    return fila;
  }

  private validarFila(fila: CsvPreviewRow): string | null {
    if (!fila.nombre.trim()) return 'El nombre es obligatorio';
    if (fila.nombre.trim().length > 150) return 'El nombre no puede superar 150 caracteres';
    if (fila.codigoBarras.trim().length > 100) {
      return 'El código de barras no puede superar 100 caracteres';
    }
    if (fila.precioCosto === null || Number.isNaN(fila.precioCosto)) {
      return 'El precio de costo es obligatorio';
    }
    if (fila.precioCosto < 0) return 'El precio de costo no puede ser negativo';
    if (fila.precioVenta === null || Number.isNaN(fila.precioVenta)) {
      return 'El precio de venta es obligatorio';
    }
    if (fila.precioVenta < 0) return 'El precio de venta no puede ser negativo';
    if (fila.stockActual !== null && (fila.stockActual < 0 || !Number.isInteger(Number(fila.stockActual)))) {
      return 'El stock debe ser un entero mayor o igual a 0';
    }
    if (fila.stockMinimo !== null && (fila.stockMinimo < 0 || !Number.isInteger(Number(fila.stockMinimo)))) {
      return 'El stock mínimo debe ser un entero mayor o igual a 0';
    }
    if (fila.categoria.trim() && this.resolverCategoriaId(fila.categoria) === undefined) {
      return `La categoría "${fila.categoria.trim()}" no existe`;
    }
    return null;
  }

  private filaAPayload(fila: CsvPreviewRow): ProductoPayload {
    const categoriaId = this.resolverCategoriaId(fila.categoria);
    return {
      nombre: fila.nombre.trim(),
      codigoBarras: fila.codigoBarras.trim() || undefined,
      descripcion: fila.descripcion.trim() || undefined,
      categoriaId,
      precioCosto: Number(fila.precioCosto),
      precioVenta: Number(fila.precioVenta),
      stockActual: fila.stockActual ?? 0,
      stockMinimo: fila.stockMinimo ?? 2,
      requiereSerie: fila.requiereSerie,
    };
  }

  private resolverCategoriaId(nombre: string): number | undefined {
    const term = nombre.trim().toLowerCase();
    if (!term) return undefined;
    return this.categorias.find((c) => c.nombre.toLowerCase() === term)?.id;
  }

  private normalizarHeader(header: string): string {
    const normalizado = header.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const aliases: Record<string, string> = {
      codigo: 'codigo_barras',
      codigo_de_barras: 'codigo_barras',
      sku: 'codigo_barras',
      category: 'categoria',
      costo: 'precio_costo',
      precio: 'precio_venta',
      stock_actual: 'stock',
      minimo: 'stock_minimo',
      serie: 'requiere_serie',
    };
    return aliases[normalizado] ?? normalizado;
  }

  private leerTexto(valor: unknown): string {
    return String(valor ?? '').trim();
  }

  private parseNumero(valor: unknown): number | null {
    const raw = String(valor ?? '').trim();
    if (!raw) return null;
    const n = Number(raw.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }

  private parseEntero(valor: unknown): number | null {
    const n = this.parseNumero(valor);
    return n === null ? null : Math.trunc(n);
  }

  private parseBooleano(valor: unknown): boolean {
    const raw = String(valor ?? '').trim().toLowerCase();
    return ['true', '1', 'si', 'sí', 'yes', 'y'].includes(raw);
  }

  /** Extrae un mensaje legible desde la respuesta de error del backend */
  private mensajeError(err: unknown, fallback: string): string {
    if (err && typeof err === 'object') {
      const e = err as { status?: number; error?: { message?: string | string[] } };
      if (e.status === 401 || e.status === 403) {
        return 'No tienes permisos para realizar esta acción';
      }
      const msg = e.error?.message;
      if (typeof msg === 'string' && msg.trim()) {
        return msg;
      }
      if (Array.isArray(msg) && msg.length > 0 && typeof msg[0] === 'string') {
        return msg[0];
      }
    }
    return fallback;
  }
}

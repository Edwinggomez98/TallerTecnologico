import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { Subject, catchError, debounceTime, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { LayoutService } from '../../../core/services/layout.service';
import { GlobalSearchService } from '../../../core/services/global-search.service';
import {
  BUSQUEDA_VACIA,
  BusquedaDeuda,
  BusquedaOrden,
  BusquedaProducto,
  BusquedaResultado,
} from '../../../shared';

type GrupoBusqueda = 'productos' | 'ordenes' | 'deudas';

interface ResultadoItem {
  indice: number;
  key: string;
  grupo: GrupoBusqueda;
  titulo: string;
  subtitulo: string;
  meta?: string;
  ruta: string;
  queryParams: Record<string, string>;
}

interface GrupoResultado {
  id: GrupoBusqueda;
  titulo: string;
  items: ResultadoItem[];
  verTodosLabel: string;
  ruta: string;
  queryParams: Record<string, string>;
}

type CrearItem = (
  grupo: GrupoBusqueda,
  key: string,
  titulo: string,
  subtitulo: string,
  meta: string | undefined,
  ruta: string,
  queryParams: Record<string, string>,
) => ResultadoItem;

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet],
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.css'],
})
export class HeaderComponent {
  private readonly layoutService = inject(LayoutService);
  private readonly authService = inject(AuthService);
  private readonly globalSearch = inject(GlobalSearchService);
  private readonly router = inject(Router);
  private readonly elementRef = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('searchInputDesktop')
  private desktopInput?: ElementRef<HTMLInputElement>;

  @ViewChild('searchInputMobile')
  private mobileInput?: ElementRef<HTMLInputElement>;

  readonly currentUser = this.authService.currentUser;

  /** ===== Estado de la búsqueda global ===== */
  readonly termino = signal('');
  readonly abierto = signal(false);
  readonly cargando = signal(false);
  readonly resultados = signal<BusquedaResultado>(BUSQUEDA_VACIA);
  readonly indiceActivo = signal(-1);
  readonly busquedaMovilAbierta = signal(false);
  readonly errorBusqueda = signal(false);

  private readonly termino$ = new Subject<string>();
  /** Evita que una respuesta en vuelo reabra el dropdown tras cerrarlo. */
  private busquedaDescartada = false;

  readonly grupos = computed<GrupoResultado[]>(() => {
    const data = this.resultados();
    const q = this.termino().trim();
    if (!q) return [];

    let indice = 0;
    const crearItem: CrearItem = (
      grupo,
      key,
      titulo,
      subtitulo,
      meta,
      ruta,
      queryParams,
    ) => ({
      indice: indice++,
      key,
      grupo,
      titulo,
      subtitulo,
      meta,
      ruta,
      queryParams,
    });

    const grupos: GrupoResultado[] = [];

    if (data.productos.length > 0) {
      grupos.push({
        id: 'productos',
        titulo: 'Productos',
        items: data.productos.map((p) => this.itemProducto(p, crearItem)),
        verTodosLabel: 'Ver todos los productos',
        ruta: '/inventario',
        queryParams: { search: q },
      });
    }

    if (data.ordenes.length > 0) {
      grupos.push({
        id: 'ordenes',
        titulo: 'Órdenes de servicio',
        items: data.ordenes.map((o) => this.itemOrden(o, crearItem)),
        verTodosLabel: 'Ver todas las órdenes',
        ruta: '/servicios',
        queryParams: { search: q },
      });
    }

    if (data.deudas.length > 0) {
      grupos.push({
        id: 'deudas',
        titulo: 'Deudas',
        items: data.deudas.map((d) => this.itemDeuda(d, crearItem)),
        verTodosLabel: 'Ver todas las deudas',
        ruta: '/caja',
        queryParams: { tab: 'deudas', buscar: q },
      });
    }

    return grupos;
  });

  readonly items = computed<ResultadoItem[]>(() =>
    this.grupos().flatMap((grupo) => grupo.items),
  );

  constructor() {
    this.termino$
      .pipe(
        debounceTime(300),
        tap(() => {
          if (this.termino().trim().length >= 2 && !this.busquedaDescartada) {
            this.errorBusqueda.set(false);
            this.cargando.set(true);
            this.abierto.set(true);
          }
        }),
        switchMap((term) => {
          const q = term.trim();
          if (q.length < 2) {
            return of(BUSQUEDA_VACIA);
          }
          return this.globalSearch.buscar(q).pipe(
            catchError(() => {
              this.errorBusqueda.set(true);
              return of(BUSQUEDA_VACIA);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((resultado) => {
        this.resultados.set(resultado);
        this.cargando.set(false);
        this.indiceActivo.set(-1);
        if (!this.busquedaDescartada) {
          this.abierto.set(this.termino().trim().length >= 2);
        }
      });
  }

  toggleSidebar(): void {
    this.layoutService.toggleSidebar();
  }

  logout(): void {
    this.layoutService.closeSidebar();
    // H-3: logout server-side — espera la revocación del refresh token
    this.authService.logout().subscribe({
      next: () => this.router.navigate(['/']),
      error: () => this.router.navigate(['/']), // incluso si el backend falla, se cierra local
    });
  }

  /** ===== Búsqueda global: eventos ===== */
  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.termino.set(value);
    this.busquedaDescartada = false;

    if (value.trim().length < 2) {
      this.resultados.set(BUSQUEDA_VACIA);
      this.abierto.set(false);
      this.cargando.set(false);
      this.indiceActivo.set(-1);
      this.errorBusqueda.set(false);
    } else {
      this.cargando.set(true);
      this.abierto.set(true);
    }

    this.termino$.next(value);
  }

  onFocus(): void {
    this.busquedaDescartada = false;
    if (this.termino().trim().length >= 2) {
      this.abierto.set(true);
    }
  }

  onKeydown(event: KeyboardEvent): void {
    const items = this.items();

    switch (event.key) {
      case 'ArrowDown': {
        if (items.length === 0) return;
        event.preventDefault();
        this.abierto.set(true);
        const siguiente = this.indiceActivo() + 1;
        this.indiceActivo.set(siguiente >= items.length ? 0 : siguiente);
        return;
      }
      case 'ArrowUp': {
        if (items.length === 0) return;
        event.preventDefault();
        this.abierto.set(true);
        const anterior = this.indiceActivo() - 1;
        this.indiceActivo.set(anterior < 0 ? items.length - 1 : anterior);
        return;
      }
      case 'Enter': {
        if (!this.abierto() || items.length === 0) return;
        event.preventDefault();
        const activo = this.indiceActivo();
        this.seleccionar(items[activo >= 0 ? activo : 0]);
        return;
      }
      case 'Escape': {
        if (!this.abierto() && !this.busquedaMovilAbierta()) return;
        event.preventDefault();
        this.cerrar();
        return;
      }
    }
  }

  seleccionar(item: ResultadoItem): void {
    this.cerrarResultados();
    void this.router.navigate([item.ruta], { queryParams: item.queryParams });
  }

  verTodos(grupo: GrupoResultado): void {
    this.cerrarResultados();
    void this.router.navigate([grupo.ruta], { queryParams: grupo.queryParams });
  }

  limpiar(event?: Event): void {
    event?.preventDefault();
    this.termino.set('');
    this.resultados.set(BUSQUEDA_VACIA);
    this.abierto.set(false);
    this.cargando.set(false);
    this.indiceActivo.set(-1);
    this.errorBusqueda.set(false);
    this.busquedaDescartada = false;
    this.termino$.next('');
    this.focoInput();
  }

  toggleBusquedaMovil(): void {
    const abrir = !this.busquedaMovilAbierta();
    this.busquedaMovilAbierta.set(abrir);

    if (abrir) {
      setTimeout(() => this.mobileInput?.nativeElement.focus());
    } else {
      this.cerrar();
    }
  }

  /** ===== Búsqueda global: helpers ===== */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Node | null;
    if (target && !this.elementRef.nativeElement.contains(target)) {
      this.cerrar();
    }
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && (this.abierto() || this.busquedaMovilAbierta())) {
      this.cerrar();
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (window.matchMedia('(min-width: 900px)').matches) {
        this.desktopInput?.nativeElement.focus();
        this.desktopInput?.nativeElement.select();
      } else {
        this.busquedaMovilAbierta.set(true);
        setTimeout(() => {
          this.mobileInput?.nativeElement.focus();
          this.mobileInput?.nativeElement.select();
        });
      }
    }
  }

  private cerrar(): void {
    this.abierto.set(false);
    this.indiceActivo.set(-1);
    this.busquedaMovilAbierta.set(false);
    this.busquedaDescartada = true;
  }

  private cerrarResultados(): void {
    this.abierto.set(false);
    this.indiceActivo.set(-1);
    this.busquedaMovilAbierta.set(false);
    this.busquedaDescartada = true;
    this.termino.set('');
    this.resultados.set(BUSQUEDA_VACIA);
    this.cargando.set(false);
    this.errorBusqueda.set(false);
  }

  private focoInput(): void {
    const input = this.busquedaMovilAbierta()
      ? this.mobileInput?.nativeElement
      : this.desktopInput?.nativeElement;
    input?.focus();
  }

  private itemProducto(p: BusquedaProducto, crear: CrearItem): ResultadoItem {
    const subtitulo = p.codigoBarras ? `Código: ${p.codigoBarras}` : 'Sin código de barras';
    return crear(
      'productos',
      `producto-${p.id}`,
      p.nombre,
      subtitulo,
      `${p.stockActual} en stock`,
      '/inventario',
      { search: p.nombre },
    );
  }

  private itemOrden(o: BusquedaOrden, crear: CrearItem): ResultadoItem {
    const equipo = [o.tipoEquipo, o.marcaModelo].filter(Boolean).join(' · ');
    return crear(
      'ordenes',
      `orden-${o.id}`,
      `${o.numeroOrden} · ${o.clienteNombre}`,
      equipo || 'Equipo sin especificar',
      this.etiquetaEstado(o.estado),
      '/servicios',
      { orden: o.id },
    );
  }

  private itemDeuda(d: BusquedaDeuda, crear: CrearItem): ResultadoItem {
    return crear(
      'deudas',
      `deuda-${d.id}`,
      d.contraparte,
      `${d.monto.toLocaleString('es-VE', { maximumFractionDigits: 2 })} ${d.moneda}`,
      d.saldada ? 'Saldada' : 'Pendiente',
      '/caja',
      { tab: 'deudas', deuda: d.id },
    );
  }

  private etiquetaEstado(estado: string): string {
    return estado
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase());
  }

  getRoleDisplayName(role: number | undefined): string {
    if (role === undefined) return 'Sin rol';
    switch (role) {
      case 5:
        return 'Administrador';
      case 3:
        return 'Admin Alt';
      case 2:
        return 'Técnico';
      case 1:
        return 'Vendedor';
      default:
        return 'Sin rol';
    }
  }

  getRoleAccessLevel(role: number | undefined): string {
    if (role === undefined) return 'Sin acceso';
    if (role >= 4) return 'Acceso total';
    if (role >= 2) return 'Acceso limitado';
    return 'Acceso básico';
  }

  getInitials(name: string | undefined): string {
    if (!name) return 'CT';
    const parts = name.split(' ').filter((p) => p.length > 0);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  }
}

import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

/** Nombres de icono disponibles en el registro interno del componente. */
export type TabIconName =
  | 'cash'
  | 'printer'
  | 'users'
  | 'zap'
  | 'wrench'
  | 'plus'
  | 'box'
  | 'cart'
  | 'chart';

/** Definición de una pestaña del componente `app-tabs-scroll`. */
export interface TabItem {
  /** Identificador de la pestaña (se emite en `tabChange`). */
  id: string;
  /** Etiqueta visible. */
  label: string;
  /** Icono del registro interno. */
  icon?: TabIconName;
  /** Contador opcional (texto o número). */
  badge?: string | number;
  /**
   * En móvil (< sm) muestra solo el icono y oculta la etiqueta.
   * La etiqueta sigue expuesta en `aria-label` y `title`.
   */
  iconOnlyOnMobile?: boolean;
}

/**
 * Barra de pestañas con desplazamiento horizontal.
 *
 * - Contenedor con scroll horizontal, snap y scrollbar oculto.
 * - Degradado en el borde derecho como pista de que hay más contenido.
 * - Fondo claro (`bg-bg-main`), nunca gris oscuro.
 * - La pestaña activa se resalta con el acento de marca.
 *
 * Uso:
 *   <app-tabs-scroll
 *     [tabs]="tabs"
 *     [activeId]="tab"
 *     ariaLabel="Secciones de servicios"
 *     (tabChange)="cambiarTab($event)"
 *   />
 */
@Component({
  selector: 'app-tabs-scroll',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="relative w-full min-w-0">
      <nav
        class="flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-bg-main p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        [attr.aria-label]="ariaLabel"
      >
        @for (tab of tabs; track tab.id) {
          <button
            type="button"
            (click)="select(tab.id)"
            [attr.aria-pressed]="tab.id === activeId"
            [attr.aria-label]="tab.iconOnlyOnMobile ? tab.label : null"
            [attr.title]="tab.label"
            [ngClass]="stateClass(tab)"
            class="inline-flex h-9 shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-all duration-150"
          >
            @if (tab.icon) {
              <svg
                class="h-4 w-4 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                @switch (tab.icon) {
                  @case ('cash') {
                    <path d="M3 6h18v12H3z" />
                    <circle cx="12" cy="12" r="2.5" />
                    <path d="M7 12h.01M17 12h.01" />
                  }
                  @case ('printer') {
                    <path d="M6 9V2h12v7" />
                    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                    <rect x="6" y="14" width="12" height="8" />
                  }
                  @case ('users') {
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  }
                  @case ('zap') {
                    <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
                  }
                  @case ('wrench') {
                    <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.1 2.1-2.9-.9-.9-2.9 2.1-2.1z" />
                  }
                  @case ('plus') {
                    <path d="M12 5v14M5 12h14" />
                  }
                  @case ('box') {
                    <path d="M4 8h16v11H4z" />
                    <path d="M4 8 12 3l8 5" />
                    <path d="M12 12v7" />
                  }
                  @case ('cart') {
                    <path d="M4 7h16v12H4z" />
                    <path d="M8 7V5a4 4 0 0 1 8 0v2" />
                    <path d="M9 12h6" />
                  }
                  @case ('chart') {
                    <path d="M4 19V5" />
                    <path d="M4 19h16" />
                    <path d="M8 15v-4M12 15V8M16 15v-6" />
                  }
                }
              </svg>
            }
            <span [ngClass]="labelClass(tab)">{{ tab.label }}</span>
            @if (tab.badge !== undefined && tab.badge !== null) {
              <span class="shrink-0 rounded-full px-1.5 py-0.5 text-xs" [ngClass]="badgeClass(tab)">
                {{ tab.badge }}
              </span>
            }
          </button>
        }
      </nav>

      <!-- Pista de scroll: degradado que insinúa contenido a la derecha -->
      <div
        class="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 rounded-r-xl bg-gradient-to-l from-bg-main to-transparent"
        aria-hidden="true"
      ></div>
    </div>
  `,
})
export class TabsScrollComponent {
  /** Pestañas a mostrar. */
  @Input({ required: true }) tabs: TabItem[] = [];
  /** Identificador de la pestaña activa. */
  @Input() activeId = '';
  /** Etiqueta accesible del contenedor de pestañas. */
  @Input() ariaLabel = 'Pestañas';

  /** Evento emitido al seleccionar una pestaña. */
  @Output() tabChange = new EventEmitter<string>();

  select(id: string): void {
    if (id === this.activeId) return;
    this.tabChange.emit(id);
  }

  /** Clases del botón según esté activo o no. */
  stateClass(tab: TabItem): string {
    return tab.id === this.activeId
      ? 'bg-brand-600 text-white shadow-sm'
      : 'text-text-main hover:bg-text-main/5';
  }

  /** Clases del contador según esté activo o no. */
  badgeClass(tab: TabItem): string {
    return tab.id === this.activeId ? 'bg-white/25' : 'bg-black/10';
  }

  /** Clase de la etiqueta: en móvil puede ocultarse y dejar solo el icono. */
  labelClass(tab: TabItem): string {
    return tab.iconOnlyOnMobile ? 'hidden sm:inline' : '';
  }
}

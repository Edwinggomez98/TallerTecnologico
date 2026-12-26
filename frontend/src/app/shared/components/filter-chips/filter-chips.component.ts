import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

/** Definición de un chip de filtro. */
export interface FilterChipItem {
  /** Identificador del chip (se emite en `chipChange`). */
  id: string;
  /** Etiqueta visible. */
  label: string;
  /** Clases base del chip (color propio del estado). */
  classes: string;
  /** Clases adicionales cuando el chip está seleccionado. */
  activeClasses?: string;
  /** Clase del punto de color (opcional). */
  dot?: string;
}

/**
 * Fila de chips de filtro con desplazamiento horizontal.
 *
 * - Una sola fila: `flex gap-2 overflow-x-auto whitespace-nowrap`.
 * - Scrollbar oculto y sin scroll de página.
 * - El chip seleccionado se resalta con `activeClasses` (contraste corregido).
 *
 * Uso:
 *   <app-filter-chips
 *     [chips]="chips"
 *     [activeId]="estadoFiltro"
 *     (chipChange)="aplicarFiltroEstado($event)"
 *   />
 */
@Component({
  selector: 'app-filter-chips',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div
      class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="group"
      [attr.aria-label]="ariaLabel"
    >
      @for (chip of chips; track chip.id) {
        <button
          type="button"
          (click)="select(chip.id)"
          [attr.aria-pressed]="chip.id === activeId"
          [ngClass]="chipClass(chip)"
          class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-150"
        >
          @if (chip.dot) {
            <span class="h-1.5 w-1.5 shrink-0 rounded-full" [ngClass]="chip.dot" aria-hidden="true"></span>
          }
          {{ chip.label }}
        </button>
      }
    </div>
  `,
})
export class FilterChipsComponent {
  /** Chips a mostrar. */
  @Input({ required: true }) chips: FilterChipItem[] = [];
  /** Identificador del chip seleccionado. */
  @Input() activeId = '';
  /** Etiqueta accesible del grupo. */
  @Input() ariaLabel = 'Filtros';

  /** Evento emitido al seleccionar un chip. */
  @Output() chipChange = new EventEmitter<string>();

  select(id: string): void {
    this.chipChange.emit(id);
  }

  /** Clases del chip: base + las de estado seleccionado si corresponde. */
  chipClass(chip: FilterChipItem): string {
    if (chip.id !== this.activeId) return chip.classes;
    return `${chip.classes} ${chip.activeClasses ?? ''}`.trim();
  }
}

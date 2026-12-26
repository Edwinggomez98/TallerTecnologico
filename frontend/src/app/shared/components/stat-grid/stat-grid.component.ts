import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * Rejilla reutilizable de tarjetas de estadística / saldos.
 *
 * Móvil: 2 columnas (ocupa media pantalla en lugar de una fila por tarjeta).
 * Escritorio (>= lg): 4 columnas por defecto.
 *
 * Uso:
 *   <app-stat-grid>
 *     <article class="kpi-compact">…</article>
 *   </app-stat-grid>
 */
@Component({
  selector: 'app-stat-grid',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="grid shrink-0 gap-3" [ngClass]="gridClass" [attr.aria-label]="ariaLabel || null">
      <ng-content />
    </div>
  `,
})
export class StatGridComponent {
  /** Etiqueta accesible del grupo (opcional). */
  @Input() ariaLabel = '';
  /** Número de columnas en móvil (base). */
  @Input() cols: 2 | 3 | 4 = 2;
  /** Número de columnas desde `sm` (opcional). */
  @Input() smCols: 2 | 3 | 4 | 5 | null = null;
  /** Número de columnas desde `lg`. */
  @Input() lgCols: 3 | 4 | 5 = 4;

  /** Clases de columnas (literales para que Tailwind las detecte). */
  private readonly colsMap: Record<number, string> = {
    2: 'grid-cols-2',
    3: 'grid-cols-3',
    4: 'grid-cols-4',
  };

  private readonly smColsMap: Record<number, string> = {
    2: 'sm:grid-cols-2',
    3: 'sm:grid-cols-3',
    4: 'sm:grid-cols-4',
    5: 'sm:grid-cols-5',
  };

  private readonly lgColsMap: Record<number, string> = {
    3: 'lg:grid-cols-3',
    4: 'lg:grid-cols-4',
    5: 'lg:grid-cols-5',
  };

  get gridClass(): string {
    const base = this.colsMap[this.cols] ?? this.colsMap[2];
    const sm = this.smCols ? this.smColsMap[this.smCols] : '';
    const lg = this.lgColsMap[this.lgCols] ?? this.lgColsMap[4];
    return `${base} ${sm} ${lg}`.trim();
  }
}

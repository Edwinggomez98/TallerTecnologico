import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Params, RouterLink } from '@angular/router';

/**
 * Muestra un identificador corto de forma consistente.
 * El UUID completo queda en el tooltip y se puede copiar.
 * Si recibe `routerLink`, el ID se convierte en un enlace.
 */
@Component({
  selector: 'app-entity-id',
  standalone: true,
  imports: [RouterLink],
  template: `
    <span class="inline-flex items-center gap-1 font-mono text-xs text-cyan-accent">
      @if (routerLink) {
        <a
          [routerLink]="routerLink"
          [queryParams]="queryParams"
          class="underline-offset-2 hover:underline"
          [title]="id"
        >{{ texto }}</a>
      } @else if (clickable) {
        <button
          type="button"
          (click)="idClick.emit()"
          class="underline-offset-2 hover:underline"
          [title]="id"
        >{{ texto }}</button>
      } @else {
        <span [title]="id">{{ texto }}</span>
      }
      <button
        type="button"
        (click)="copiar($event)"
        class="rounded p-0.5 text-text-main/40 transition-colors hover:text-text-main/80"
        [attr.aria-label]="'Copiar ID ' + id"
        [title]="copiado ? '¡Copiado!' : 'Copiar ID completo'"
      >
        @if (copiado) {
          <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        } @else {
          <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15V5a2 2 0 0 1 2-2h10" />
          </svg>
        }
      </button>
    </span>
  `,
})
export class EntityIdComponent {
  @Input({ required: true }) id: string = '';
  /** Ruta destino opcional (ej: '/ventas'). */
  @Input() routerLink: string | null = null;
  /** Query params para el enlace (ej: { venta: id }). */
  @Input() queryParams: Params | null = null;
  /** Permite abrir un popup al hacer clic en el ID. */
  @Input() clickable = false;
  @Output() idClick = new EventEmitter<void>();

  copiado = false;

  get texto(): string {
    if (!this.id) return '—';
    return `#${this.id.slice(0, 8)}`;
  }

  async copiar(event: MouseEvent): Promise<void> {
    event.stopPropagation();
    event.preventDefault();
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(this.id);
      }
      this.copiado = true;
      setTimeout(() => (this.copiado = false), 1500);
    } catch {
      // Sin permiso de portapapeles: el tooltip ya muestra el UUID completo.
    }
  }
}

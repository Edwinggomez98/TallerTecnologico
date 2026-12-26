import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

/** Iconos disponibles para el estado vacío. */
export type EmptyStateIcon = 'inbox' | 'search' | 'box' | 'clipboard';

/**
 * Estado vacío legible y centrado.
 *
 * Sustituye a los `<td colspan="…">` con texto a `text-text-main/40`,
 * que resultaba ilegible tanto en móvil como en escritorio.
 *
 * Uso:
 *   <app-empty-state title="No hay equipos en taller" hint="Usa «Nueva Recepción»…" />
 */
@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
      <span
        class="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-bg-main text-text-main/40"
        aria-hidden="true"
      >
        <svg
          class="h-6 w-6"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          @switch (icon) {
            @case ('search') {
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            }
            @case ('box') {
              <path d="M4 8h16v11H4z" />
              <path d="M4 8 12 3l8 5" />
              <path d="M12 12v7" />
            }
            @case ('clipboard') {
              <path d="M9 4h6v3H9z" />
              <path d="M15 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" />
              <path d="M9 12h6M9 16h4" />
            }
            @default {
              <path d="M3 12h4l2 4 4-9 2 5h6" />
            }
          }
        </svg>
      </span>

      <p class="text-sm font-semibold text-text-main/70">{{ title }}</p>
      @if (hint) {
        <p class="max-w-sm text-xs leading-relaxed text-text-main/50">{{ hint }}</p>
      }
    </div>
  `,
})
export class EmptyStateComponent {
  /** Mensaje principal. */
  @Input({ required: true }) title = '';
  /** Mensaje secundario opcional. */
  @Input() hint = '';
  /** Icono a mostrar. */
  @Input() icon: EmptyStateIcon = 'inbox';
}

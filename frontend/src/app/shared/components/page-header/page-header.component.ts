import { Component, Input } from '@angular/core';

/**
 * Encabezado de página reutilizable.
 * Renderiza eyebrow + título + descripción y proyecta acciones a la derecha.
 *
 * Uso:
 *   <app-page-header eyebrow="Módulo" title="Ventas" description="...">
 *     <button headerActions ...>Nueva venta</button>
 *   </app-page-header>
 */
@Component({
  selector: 'app-page-header',
  standalone: true,
  template: `
    <section class="flex min-h-[4.5rem] flex-col justify-center gap-2.5 sm:gap-3 xl:flex-row xl:items-center xl:justify-between">
      <div class="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-3">
        @if (eyebrow) {
          <p class="shrink-0 text-xs font-semibold uppercase tracking-widest text-cyan-accent">
            {{ eyebrow }}
          </p>
        }
        <h1 class="shrink-0 text-2xl font-extrabold tracking-tight text-text-main">
          {{ title }}
        </h1>
        @if (description) {
          <p class="min-w-0 text-sm leading-relaxed text-text-main/60 sm:truncate">
            {{ description }}
          </p>
        }
      </div>
      <div class="flex shrink-0 flex-wrap items-center gap-2">
        <ng-content select="[headerActions]" />
      </div>
    </section>
  `,
})
export class PageHeaderComponent {
  @Input({ required: true }) title!: string;
  @Input() eyebrow = '';
  @Input() description = '';
}
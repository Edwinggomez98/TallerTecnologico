import { Component, EventEmitter, Input, Output } from "@angular/core";

export type ModalSize = "sm" | "md" | "lg" | "xl" | "full";

/**
 * Modal genérico de presentación: backdrop + panel + encabezado + botón cerrar.
 *
 * Móvil (< md): ocupa la pantalla completa, con el cuerpo en scroll interno y
 * los botones del pie accesibles (alto mínimo táctil, ancho completo).
 * Escritorio (>= md): panel centrado con el tamaño solicitado, igual que antes.
 *
 * Uso:
 *   <app-modal
 *     title="Nueva Venta"
 *     subtitle="Detalle de la venta"
 *     size="xl"
 *     (closed)="cerrarModal()"
 *   >
 *     ...contenido (formulario)...
 *     <footer modalFooter>...botones del pie...</footer>
 *   </app-modal>
 */
@Component({
  selector: "app-modal",
  standalone: true,
  template: `
    <div
      class="fixed inset-0 z-modal flex items-stretch justify-stretch p-0 md:items-center md:justify-center md:p-4"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="ariaLabel || title || undefined"
    >
      <div
        class="absolute inset-0 bg-black/60 backdrop-blur-sm"
        (click)="onClose()"
      ></div>

      <div
        class="relative flex h-full max-h-none w-full max-w-none flex-col overflow-hidden rounded-none border border-border bg-card shadow-2xl md:h-auto md:max-h-modal md:rounded-2xl"
        [class]="sizeClass"
      >
        @if (title) {
          <header
            class="flex shrink-0 items-start justify-between gap-3 border-b border-border p-4 md:p-5"
          >
            <div class="min-w-0">
              <h2 class="text-lg font-bold text-text-main">{{ title }}</h2>
              @if (subtitle) {
                <p class="mt-0.5 text-sm text-text-main/50">{{ subtitle }}</p>
              }
            </div>
            <button
              type="button"
              class="-m-1 shrink-0 p-2 text-text-main/60 transition-colors hover:text-text-main/85"
              (click)="onClose()"
              aria-label="Cerrar"
            >
              <svg
                class="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </header>
        }

        <div class="flex-1 overflow-y-auto overscroll-contain p-4 md:p-5">
          <ng-content />
        </div>

        @if (footer) {
          <footer
            class="modal-footer flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-bg-main p-3 md:flex-row md:items-center md:justify-end md:gap-3 md:p-4"
          >
            <ng-content select="[modalFooter]" />
          </footer>
        }
      </div>
    </div>
  `,
  styleUrls: ["./modal.component.css"],
})
export class ModalComponent {
  @Input() title = "";
  @Input() subtitle = "";
  @Input() size: ModalSize = "md";
  @Input() ariaLabel = "";
  @Input() closable = true;
  @Input() footer = false;
  @Output() closed = new EventEmitter<void>();

  /**
   * Tamaño del panel. El prefijo `md:` es intencionado: en móvil el modal
   * ocupa la pantalla completa (sin límite de ancho) y desde `md` se aplica
   * el ancho original.
   */
  get sizeClass(): string {
    const sizes: Record<ModalSize, string> = {
      sm: "md:max-w-sm",
      md: "md:max-w-md",
      lg: "md:max-w-lg",
      xl: "md:max-w-2xl",
      full: "md:max-w-6xl",
    };
    return sizes[this.size];
  }

  onClose(): void {
    if (this.closable) {
      this.closed.emit();
    }
  }
}

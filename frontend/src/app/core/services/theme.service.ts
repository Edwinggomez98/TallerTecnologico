import { Injectable, signal } from '@angular/core';

export type Theme = 'dark' | 'light';

/**
 * Servicio de tema — la aplicación es de TEMA ÚNICO (oscuro).
 *
 * Se conserva la clase y su API pública para no romper imports existentes,
 * pero siempre aplica el tema oscuro:
 *  - `currentTheme` siempre vale 'dark'.
 *  - `toggleTheme()` ya no alterna: es un no-op.
 *  - `setTheme()` ignora cualquier valor que no sea 'dark'.
 *
 * La clase `dark-theme` se mantiene en <html> porque styles.css la usa como
 * prefijo de los ajustes globales del tema oscuro.
 */
@Injectable({
  providedIn: 'root'
})
export class ThemeService {
  private readonly THEME_KEY = 'app_theme';

  readonly currentTheme = signal<Theme>('dark');

  constructor() {
    this.applyTheme();
  }

  /** Aplica el tema oscuro de forma permanente. */
  private applyTheme(): void {
    const root = document.documentElement;

    root.classList.add('dark-theme');
    root.classList.remove('light-theme');
    root.setAttribute('data-theme', 'dark');

    try {
      localStorage.setItem(this.THEME_KEY, 'dark');
    } catch {
      /* almacenamiento no disponible (modo privado): se ignora */
    }
  }

  /** Ya no hay conmutador de tema: se mantiene por compatibilidad. */
  toggleTheme(): void {
    this.applyTheme();
  }

  /** Solo se acepta el tema oscuro. */
  setTheme(_theme: Theme): void {
    this.applyTheme();
  }

  isDark(): boolean {
    return true;
  }
}

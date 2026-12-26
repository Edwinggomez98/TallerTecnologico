import { Injectable, inject } from '@angular/core';
import { NavigationExtras, Router } from '@angular/router';

/** Helpers centralizados para deep links entre módulos. */
@Injectable({ providedIn: 'root' })
export class NavigationService {
  private readonly router = inject(Router);

  abrirVenta(id: string): Promise<boolean> {
    return this.router.navigate(['/ventas'], { queryParams: { venta: id } });
  }

  abrirOrdenServicio(id: string): Promise<boolean> {
    return this.router.navigate(['/servicios'], { queryParams: { orden: id } });
  }

  abrirDeuda(id: string): Promise<boolean> {
    return this.router.navigate(['/caja'], {
      queryParams: { tab: 'deudas', deuda: id },
    });
  }

  abrirSesionCaja(id: string): Promise<boolean> {
    return this.router.navigate(['/caja'], {
      queryParams: { tab: 'consulta', sesion: id },
    });
  }

  abrirMovimientoCaja(id: string, tab: 'caja' | 'consulta' = 'caja'): Promise<boolean> {
    return this.router.navigate(['/caja'], {
      queryParams: { tab, movimiento: id },
    });
  }

  /** Navega a una ruta con query params. */
  navegar(routerLink: string, queryParams: Record<string, string>): Promise<boolean> {
    return this.router.navigate([routerLink], { queryParams });
  }

  /**
   * Elimina un query param de la URL actual sin recargar ni perder el resto.
   * Se usa al cerrar popups abiertos por deep link.
   */
  limpiarParam(clave: string): Promise<boolean> {
    return this.router.navigate([], {
      queryParams: { [clave]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    } as NavigationExtras);
  }

  /** Limpia varios query params a la vez. */
  limpiarParams(claves: string[]): Promise<boolean> {
    const queryParams: Record<string, null> = {};
    for (const clave of claves) queryParams[clave] = null;
    return this.router.navigate([], {
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

import { Injectable, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiService } from './api.service';
import { Observable, of, tap, catchError, timeout, shareReplay } from 'rxjs';
import { CurrentUser } from '../../shared';

/** Estado de la verificación de sesión — alimenta el overlay global de carga/error. */
export type SessionState = 'checking' | 'authenticated' | 'anonymous' | 'error';

/** Tiempo máx. de espera por la respuesta de /auth/me antes de declarar timeout (ms). */
const AUTH_ME_TIMEOUT_MS = 120_000;

/**
 * C-1 + M-1: los tokens viven en cookies HttpOnly (invisibles para JS) y el
 * usuario SIEMPRE viene del servidor. Se eliminó TODO uso de localStorage:
 * - Ya no hay access_token/refresh_token en localStorage (XSS-safe).
 * - El rol ya no se lee de local storage manipulable por DevTools.
 *   `currentUser` solo se popula desde la respuesta de /auth/me o login.
 */
@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly api = inject(ApiService);

  // Signal para el usuario actual — SOLO se setea con datos del servidor
  readonly currentUser = signal<CurrentUser | null>(null);

  /** Estado de la verificación de sesión — el overlay global de AppComponent lo lee. */
  readonly sessionState = signal<SessionState>('checking');

  /**
   * Observable compartido de /auth/me (en vuelo o ya resuelto).
   * Todos los suscriptores (guards + AppComponent) comparten UNA sola petición
   * gracias a shareReplay; evita /me duplicados en cada guard.
   */
  private meRequest$: Observable<CurrentUser | null> | null = null;

  login(credentials: object): Observable<any> {
    return this.api.post('auth/login', credentials).pipe(
      tap((response: any) => {
        // Los tokens van en cookies HttpOnly (automáticas con withCredentials).
        if (response.user) {
          this.currentUser.set(response.user);
        }
      })
    );
  }

  /**
   * Acceso rápido de demostración: el backend usa las cuentas fijas definidas
   * en su entorno (AUTH_ADMIN_* / AUTH_VENDEDOR_*). El frontend solo indica el rol.
   */
  demoLogin(role: 'admin' | 'vendedor'): Observable<any> {
    return this.api.post('auth/demo-login', { role }).pipe(
      tap((response: any) => {
        if (response.user) {
          this.currentUser.set(response.user);
        }
      })
    );
  }

  /** H-3: logout del lado del servidor — revoca el refresh token y limpia cookies. */
  logout(): Observable<any> {
    return this.api.post('auth/logout', {}).pipe(
      tap(() => this.clearSession()),
      catchError(() => {
        // Aunque el backend no responda, la sesión local se limpia igual.
        this.clearSession();
        return of(null);
      })
    );
  }

  /** Limpieza local inmediata (se llama tras logout o sesión inválida). */
  clearSession(): void {
    this.currentUser.set(null);
    this.meRequest$ = null; // invalida la caché de /me para la próxima verificación
    this.sessionState.set('anonymous');
  }

  /** Estado en memoria: válido tras login o tras un /auth/me exitoso. */
  isAuthenticated(): boolean {
    return !!this.currentUser();
  }

  /**
   * Verifica la sesión contra el servidor (cookie HttpOnly) y popula currentUser.
   *
   * - Usuario en memoria → devuelve la caché sin llamar al servidor.
   * - Sin usuario → UNA sola petición /auth/me compartida entre todos los
   *   suscriptores (guards + AppComponent), con timeout de 10 s.
   * - 401/403 → sesión expirada: sessionState = 'anonymous' (flujo normal a /login).
   * - Timeout / red caída / 5xx → sessionState = 'error' y el overlay global
   *   de AppComponent muestra el botón "Reintentar conexión".
   */
  checkSession(): Observable<CurrentUser | null> {
    const cached = this.currentUser();
    if (cached) {
      this.sessionState.set('authenticated');
      return of(cached);
    }

    if (!this.meRequest$) {
      this.meRequest$ = this.api.get<CurrentUser>('auth/me').pipe(
        timeout({ first: AUTH_ME_TIMEOUT_MS }),
        tap((user) => {
          this.currentUser.set(user);
          this.sessionState.set('authenticated');
        }),
        catchError((error: unknown) => this.handleSessionError(error)),
        shareReplay({ bufferSize: 1, refCount: false })
      );
    }
    return this.meRequest$;
  }

  /**
   * Invalida la caché y vuelve a verificar la sesión desde cero.
   * Es el handler del botón "Reintentar conexión" del overlay global.
   */
  retrySessionCheck(): Observable<CurrentUser | null> {
    this.meRequest$ = null;
    this.sessionState.set('checking');
    return this.checkSession();
  }

  /**
   * Clasifica el fallo de /auth/me:
   * - 401/403 → cookie expirada/inexistente → sesión anónima (login normal).
   * - Timeout (TimeoutError), red caída (status 0), 5xx, etc. → servidor no
   *   accesible → sessionState 'error' para mostrar "Reintentar conexión".
   */
  private handleSessionError(error: unknown): Observable<null> {
    if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
      this.clearSession();
      return of(null);
    }

    this.currentUser.set(null);
    this.sessionState.set('error');
    console.warn('[auth] No se pudo verificar la sesión (timeout/red/servidor)', error);
    return of(null);
  }

  /**
   * Recarga fresca del usuario (lo usan app-shell y settings).
   * Tolerante a errores: si el servidor no responde conserva el último usuario
   * conocido en memoria en lugar de romper el renderizado.
   */
  getCurrentUser(): Observable<CurrentUser | null> {
    return this.api.get<CurrentUser>('auth/me').pipe(
      timeout({ first: AUTH_ME_TIMEOUT_MS }),
      tap((user) => {
        this.currentUser.set(user);
        this.sessionState.set('authenticated');
      }),
      catchError(() => of(null))
    );
  }

  isAdmin(): boolean {
    const rol = this.currentUser()?.rol;
    // H-6 (coherencia): ADMIN_ALT = 3 también es administrador
    return rol !== undefined && rol >= 3;
  }

  hasRole(roles: number[]): boolean {
    const userRole = this.currentUser()?.rol;
    return userRole ? roles.includes(userRole) : false;
  }
}

import { inject } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';

/**
 * Guard de rutas admin.
 * M-1: el rol NO se lee de localStorage (manipulable con DevTools).
 * Viene del servidor vía GET /auth/me (cookie HttpOnly).
 * Admin: rol >= 3 (ADMIN=5, ADMIN_ALT=3) — coherente con el backend (H-6).
 */
export const adminGuard: CanActivateFn = (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  return authService.checkSession().pipe(
    map((user) => {
      if (!user) {
        // Servidor no accesible (timeout/red/5xx): el overlay global
        // de AppComponent muestra "Reintentar conexión".
        if (authService.sessionState() === 'error') {
          return false;
        }
        router.navigate(['/']);
        return false;
      }

      if (authService.isAdmin()) {
        return true;
      }

      // Not admin - redirect to dashboard
      router.navigate(['/dashboard']);
      return false;
    })
  );
};

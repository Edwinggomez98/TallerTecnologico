import { inject } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = (_route, _state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  // C-1: la sesión se valida contra el servidor vía cookie HttpOnly
  return authService.checkSession().pipe(
    map((user) => {
      if (user) {
        return true;
      }
      // El servidor no respondió (timeout/red/5xx): NO redirigir a /login a ciegas;
      // el overlay global de AppComponent muestra el botón "Reintentar conexión".
      if (authService.sessionState() === 'error') {
        return false;
      }
      // Sesión expirada o inexistente (401/403): flujo normal hacia el login.
      router.navigate(['/']);
      return false;
    })
  );
};

import { inject } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const preventLoggedInGuard: CanActivateFn = (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  // C-1: si hay cookie HttpOnly válida, no mostrar el login
  return authService.checkSession().pipe(
    map((user) => {
      if (user) {
        router.navigate(['/dashboard']);
        return false;
      }
      // Servidor no accesible: no mostrar el login ni navegar a ciegas;
      // el overlay global de AppComponent ofrece "Reintentar conexión".
      if (authService.sessionState() === 'error') {
        return false;
      }
      return true;
    })
  );
};

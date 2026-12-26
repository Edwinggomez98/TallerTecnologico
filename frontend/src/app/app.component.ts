import { Component, OnInit, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { CommonModule } from '@angular/common';
import { NotificationComponent } from './shared/components/notification/notification.component';
import { NotificationService } from './core/services/notification.service';
import { AuthService } from './core/services/auth.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, CommonModule, NotificationComponent],
  templateUrl: './app.component.html'
})
export class AppComponent implements OnInit {
  notification$ = this.notificationService.notification$;

  // Los campos con inject() deben declararse ANTES que cualquier inicializador
  // que los use (los field initializers corren en orden de declaración).
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  /** Estado de sesión — el template muestra el overlay global de carga/error según este signal. */
  readonly sessionState = this.authService.sessionState;

  constructor(private notificationService: NotificationService) {}

  ngOnInit(): void {
    // Dispara la verificación de sesión YA (paralela al bootstrap), de modo que
    // el primer frame muestre "Verificando sesión…" en vez de pantalla negra.
    // El guard comparte la MISMA petición /auth/me vía AuthService (sin duplicados).
    this.authService.checkSession().subscribe();
  }

  /** Acción del overlay de error: reintenta la conexión y, si hay sesión, va al dashboard. */
  retryConnection(): void {
    this.authService.retrySessionCheck().subscribe((user) => {
      if (user) {
        this.router.navigate(['/dashboard'], { replaceUrl: true });
      }
    });
  }
}

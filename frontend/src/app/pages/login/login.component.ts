import { Component, OnDestroy } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { environment } from '../../../environments/environment';

/** Mensajes que rotan mientras el backend (Render) termina de despertar. */
const WAKE_UP_MESSAGES = [
  'Despertando el servidor… está estirando los cables. 🔌',
  'El backend se tomó un cafecito; ya casi vuelve. ☕',
  'Cargando el inventario… contando tornillos uno por uno. 🔩',
  'El servidor está haciendo su rutina de estiramiento. 🏋️',
  'Paciencia: hasta la impresora térmica tarda en calentar. 🧾',
  'Acomodando los datos en su cajita… 📦',
  'El backend bostezó, se frotó los ojos y ya viene. 🥱',
  'Encendiendo los motores del taller… 🛠️',
  'No es lentitud, es que el servidor vino en transporte público. 🚌',
  'Ya casi: el servidor está buscando las llaves del local. 🔑',
];

/** Espera antes de mostrar el primer mensaje (evita parpadeos en logins rápidos). */
const WAKE_UP_DELAY_MS = 2000;
/** Cada cuánto rota el mensaje mientras el backend no responde. */
const WAKE_UP_ROTATE_MS = 5000;

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent implements OnDestroy {
  username = '';
  password = '';
  showPassword = false;
  isLoading = false;

  /** Muestra los botones de acceso rápido (NG_APP_DEMO_LOGIN=true). */
  readonly demoLoginEnabled = environment.demoLogin;
  /** Rol que se está autenticando con el botón de demo (para el spinner). */
  demoLoadingRole: 'admin' | 'vendedor' | null = null;

  /** Mensaje actual mostrado mientras el backend despierta. */
  wakeUpMessage = '';
  /** true cuando la espera ya superó el umbral y hay que mostrar el mensaje. */
  showWakeUpMessage = false;

  private wakeUpDelayTimer: ReturnType<typeof setTimeout> | null = null;
  private wakeUpRotateTimer: ReturnType<typeof setInterval> | null = null;
  private wakeUpIndex = 0;

  constructor(
    private authService: AuthService,
    private router: Router,
    private notificationService: NotificationService
  ) {}

  ngOnDestroy(): void {
    this.clearWakeUpTimers();
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  login(): void {
    if (this.isLoading || !this.username || !this.password) {
      return;
    }

    this.isLoading = true;
    this.startWakeUpMessages();

    this.authService.login({
      username: this.username,
      password: this.password
    }).subscribe({
      next: () => {
        this.finishLoading();
        this.router.navigate(['/dashboard']);
      },
      error: (error: HttpErrorResponse) => {
        this.finishLoading();
        // status 0 = red caída / servidor aún arrancando; 5xx = backend despertando
        if (error.status === 0 || error.status >= 500) {
          this.notificationService.show(
            'El servidor aún está despertando o no responde. Inténtalo de nuevo en unos segundos.',
            'error'
          );
        } else {
          this.notificationService.show('Credenciales inválidas', 'error');
        }
      }
    });
  }

  /** Acceso rápido de demostración: el backend usa las credenciales de su env. */
  demoLogin(role: 'admin' | 'vendedor'): void {
    if (this.isLoading) {
      return;
    }

    this.isLoading = true;
    this.demoLoadingRole = role;
    this.startWakeUpMessages();

    this.authService.demoLogin(role).subscribe({
      next: () => {
        this.finishLoading();
        this.router.navigate(['/dashboard']);
      },
      error: (error: HttpErrorResponse) => {
        this.finishLoading();
        if (error.status === 404 || error.status === 403) {
          this.notificationService.show(
            'El acceso rápido de demostración está desactivado en el servidor.',
            'error'
          );
        } else if (error.status === 0 || error.status >= 500) {
          this.notificationService.show(
            'El servidor aún está despertando o no responde. Inténtalo de nuevo en unos segundos.',
            'error'
          );
        } else {
          this.notificationService.show('No se pudo iniciar sesión de demostración', 'error');
        }
      }
    });
  }

  private startWakeUpMessages(): void {
    this.clearWakeUpTimers();
    this.showWakeUpMessage = false;
    this.wakeUpMessage = '';
    // Empezar en un mensaje aleatorio para que no siempre salga el mismo primero
    this.wakeUpIndex = Math.floor(Math.random() * WAKE_UP_MESSAGES.length);

    this.wakeUpDelayTimer = setTimeout(() => {
      this.wakeUpDelayTimer = null;
      this.showWakeUpMessage = true;
      this.wakeUpMessage = WAKE_UP_MESSAGES[this.wakeUpIndex];
      this.wakeUpRotateTimer = setInterval(() => {
        this.wakeUpIndex = (this.wakeUpIndex + 1) % WAKE_UP_MESSAGES.length;
        this.wakeUpMessage = WAKE_UP_MESSAGES[this.wakeUpIndex];
      }, WAKE_UP_ROTATE_MS);
    }, WAKE_UP_DELAY_MS);
  }

  private finishLoading(): void {
    this.isLoading = false;
    this.demoLoadingRole = null;
    this.clearWakeUpTimers();
    this.showWakeUpMessage = false;
    this.wakeUpMessage = '';
  }

  private clearWakeUpTimers(): void {
    if (this.wakeUpDelayTimer !== null) {
      clearTimeout(this.wakeUpDelayTimer);
      this.wakeUpDelayTimer = null;
    }
    if (this.wakeUpRotateTimer !== null) {
      clearInterval(this.wakeUpRotateTimer);
      this.wakeUpRotateTimer = null;
    }
  }
}

import { Component, inject, signal, OnInit, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { UserService } from '../../core/services/user.service';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { RegisterUser } from '../../shared';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.css'
})
export class SettingsComponent implements OnInit {
  private readonly userService = inject(UserService);
  private readonly authService = inject(AuthService);
  private readonly notificationService = inject(NotificationService);

  // User signals
  readonly isAdmin = computed(() => this.authService.isAdmin());

  // Registration form — H-5: el rol ya NO se envía. Todo usuario nuevo
  // nace como CAJERO (backend). Un admin puede cambiarlo vía PATCH /users/:id.
  readonly newUser = signal<{
    username: string;
    nombreCompleto: string;
    password: string;
  }>({
    username: '',
    nombreCompleto: '',
    password: ''
  });

  readonly confirmPassword = signal('');
  readonly isSubmitting = signal(false);
  readonly showPassword = signal(false);

  // Change password form
  readonly passwordForm = signal({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  readonly isChangingPassword = signal(false);
  readonly showNewPassword = signal(false);

  ngOnInit(): void {
    if (this.authService.isAuthenticated()) {
      this.authService.getCurrentUser().subscribe();
    }
  }

  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  toggleNewPasswordVisibility(): void {
    this.showNewPassword.update(v => !v);
  }

  onChangePassword(): void {
    const form = this.passwordForm();

    // Validation
    if (!form.currentPassword || !form.newPassword || !form.confirmPassword) {
      this.notificationService.error('Completa todos los campos');
      return;
    }

    if (form.newPassword.length < 8) {
      this.notificationService.error('La nueva contraseña debe tener al menos 8 caracteres');
      return;
    }

    if (!/[A-Za-z]/.test(form.newPassword) || !/\d/.test(form.newPassword)) {
      this.notificationService.error('La nueva contraseña debe contener al menos una letra y un número');
      return;
    }

    if (form.newPassword !== form.confirmPassword) {
      this.notificationService.error('Las contraseñas nuevas no coinciden');
      return;
    }

    this.isChangingPassword.set(true);

    this.userService.changePassword(form).subscribe({
      next: () => {
        this.notificationService.success('Contraseña actualizada exitosamente');
        this.passwordForm.set({ currentPassword: '', newPassword: '', confirmPassword: '' });
        this.isChangingPassword.set(false);
      },
      error: (err) => {
        const message = err.error?.message || 'Error al cambiar la contraseña';
        this.notificationService.error(message);
        this.isChangingPassword.set(false);
      }
    });
  }

  onRegister(): void {
    const user = this.newUser();

    // Validation
    if (!user.username || !user.nombreCompleto || !user.password) {
      this.notificationService.error('Todos los campos son requeridos');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.username.trim())) {
      this.notificationService.error('Ingresa un correo electrónico válido');
      return;
    }

    if (user.password !== this.confirmPassword()) {
      this.notificationService.error('Las contraseñas no coinciden');
      return;
    }

    if (user.password.length < 8) {
      this.notificationService.error('La contraseña debe tener al menos 8 caracteres');
      return;
    }

    if (!/[A-Za-z]/.test(user.password) || !/\d/.test(user.password)) {
      this.notificationService.error('La contraseña debe contener al menos una letra y un número');
      return;
    }

    this.isSubmitting.set(true);

    // H-5: sin campo rol — el backend crea siempre CAJERO
    const payload = {
      username: user.username.trim().toLowerCase(),
      nombreCompleto: user.nombreCompleto,
      password: user.password,
    };

    this.userService.register(payload).subscribe({
      next: () => {
        this.notificationService.success('Usuario registrado exitosamente');
        this.newUser.set({
          username: '',
          nombreCompleto: '',
          password: ''
        });
        this.confirmPassword.set('');
        this.isSubmitting.set(false);
      },
      error: (err) => {
        const message = err.error?.message || 'Error al registrar usuario';
        this.notificationService.error(message);
        this.isSubmitting.set(false);
      }
    });
  }
}

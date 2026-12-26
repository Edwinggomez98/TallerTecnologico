import { Routes } from '@angular/router';
import { LoginComponent } from './pages/login/login.component';
import { DashboardComponent } from './pages/dashboard/dashboard.component';
import { SettingsComponent } from './pages/settings/settings.component';
import { AppShellComponent } from './shared/layout/app-shell/app-shell.component';
import { authGuard } from './core/guards/auth.guard';
import { adminGuard } from './core/guards/admin.guard';
import { preventLoggedInGuard } from './core/guards/prevent-logged-in.guard';

export const routes: Routes = [
  { path: '', component: LoginComponent, canActivate: [preventLoggedInGuard] },
  {
    path: '',
    component: AppShellComponent,
    canActivate: [authGuard],
    children: [
      { path: 'dashboard', component: DashboardComponent },
      {
        path: 'inventario',
        loadComponent: () =>
          import('./pages/inventario/inventario.component').then((m) => m.InventarioComponent),
      },
      {
        path: 'ventas',
        loadComponent: () =>
          import('./pages/ventas/ventas.component').then((m) => m.VentasComponent),
      },
      {
        path: 'servicios',
        loadComponent: () =>
          import('./pages/servicios/servicios.component').then((m) => m.ServiciosComponent),
      },
      {
        path: 'caja',
        loadComponent: () =>
          import('./pages/caja/caja.component').then((m) => m.CajaComponent),
      },
      { path: 'settings', component: SettingsComponent, canActivate: [adminGuard] }
    ]
  },
  { path: '**', redirectTo: '' }
];

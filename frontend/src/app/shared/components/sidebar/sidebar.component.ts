import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { LayoutService } from '../../../core/services/layout.service';
import { AuthService } from '../../../core/services/auth.service';

interface NavItem {
  label: string;
  path: string | null;
  icon: 'home' | 'sales' | 'inventory' | 'service' | 'cash' | 'reports' | 'settings';
  exact?: boolean;
  adminOnly?: boolean;
}

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, AsyncPipe],
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.css']
})
export class SidebarComponent {
  private readonly layoutService = inject(LayoutService);
  private readonly authService = inject(AuthService);

  readonly sidebarOpen$ = this.layoutService.sidebarOpen$;

  private readonly allNavItems: NavItem[] = [
    { label: 'Dashboard', path: '/dashboard', icon: 'home', exact: true },
    { label: 'Ventas', path: '/ventas', icon: 'sales' },
    { label: 'Inventario', path: '/inventario', icon: 'inventory' },
    { label: 'Servicios', path: '/servicios', icon: 'service' },
    { label: 'Caja', path: '/caja', icon: 'cash' },
    { label: 'Reportes', path: null, icon: 'reports' },
    { label: 'Configuración', path: '/settings', icon: 'settings', adminOnly: true }
  ];

  // Filter nav items based on user role
  get navItems(): NavItem[] {
    const isAdmin = this.authService.isAdmin();
    return this.allNavItems.filter(item => !item.adminOnly || isAdmin);
  }

  close(): void {
    this.layoutService.closeSidebar();
  }

  onNavigate(): void {
    this.layoutService.closeSidebar();
  }
}

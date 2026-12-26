import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DashboardService } from '../../core/services/dashboard.service';
import { DashboardSummaryDto, MovimientoCaja } from '../../shared';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { StatGridComponent } from '../../shared/components/stat-grid/stat-grid.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { EntityIdComponent } from '../../shared/components/entity-id/entity-id.component';
import {
  DestinoReferencia,
  resolverDestinoMovimiento,
} from '../../core/utils/entity-links.util';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeaderComponent, StatGridComponent, EmptyStateComponent, EntityIdComponent],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css'],
})
export class DashboardComponent implements OnInit {
  private readonly dashboardService = inject(DashboardService);

  summary: DashboardSummaryDto | null = null;
  loading = true;
  error: string | null = null;

  ngOnInit() {
    this.loadDashboard();
  }

  loadDashboard() {
    this.loading = true;
    this.error = null;
    this.dashboardService.getSummary().subscribe({
      next: (data) => {
        this.summary = data;
        this.loading = false;
      },
      error: (err) => {
        this.error = 'Error cargando dashboard';
        this.loading = false;
        console.error(err);
      }
    });
  }

  getEstadoClass(estado: string): string {
    const base = 'px-2 py-1 text-xs font-medium rounded-full ';
    switch (estado) {
      case 'RECIBIDO': return base + 'bg-blue-500/20 text-blue-400 border border-blue-500/30';
      case 'EN_REVISION': return base + 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30';
      case 'ESPERANDO_REPUESTO': return base + 'bg-orange-500/20 text-orange-400 border border-orange-500/30';
      case 'REPARADO': return base + 'bg-green-500/20 text-green-400 border border-green-500/30';
      case 'ENTREGADO': return base + 'bg-text-main/15 text-text-main/70 border border-text-main/25';
      case 'CANCELADO': return base + 'bg-red-500/20 text-red-400 border border-red-500/30';
      default: return base + 'bg-text-main/15 text-text-main/70 border border-text-main/25';
    }
  }

  formatCurrency(n: number): string {
    return new Intl.NumberFormat('es-VE', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(n);
  }

  /**
   * Formatea un monto mostrando la moneda real de la transacción.
   * Usa el código ISO cuando existe; para Bs/USDT usa su símbolo.
   */
  formatMoneda(monto: number, moneda: string): string {
    const m = Number(monto);
    const currencyMap: Record<string, { code?: string; symbol?: string }> = {
      USD: { code: 'USD' },
      COP: { code: 'COP' },
      Bs: { symbol: 'Bs' },
      USDT: { symbol: 'USDT' },
    };
    const cfg = currencyMap[moneda] ?? { symbol: moneda };
    if (cfg.code) {
      return new Intl.NumberFormat('es-VE', { style: 'currency', currency: cfg.code, minimumFractionDigits: 2 }).format(m);
    }
    return `${cfg.symbol} ${new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(m)}`;
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  /** Formatea un número sin símbolo de moneda (para saldos por moneda). */
  formatNumber(n: number): string {
    return new Intl.NumberFormat('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(n) ? n : 0);
  }

  /** Monedas ordenadas (default list). */
  readonly monedas = ['USD', 'Bs', 'COP', 'USDT'];

  /** Devuelve el mapa de saldos por moneda a mostrar (última sesión o activa). */
  get saldosPorMoneda(): Record<string, number> {
    const r = this.summary?.resumenCaja;
    if (!r) return {};
    // Si la caja está cerrada, mostrar el saldo final declarado de la última sesión.
    if (!r.sesionActiva && r.saldoFinalPorMoneda) {
      return r.saldoFinalPorMoneda;
    }
    return r.saldoEsperadoPorMoneda ?? {};
  }

  /** Lista ordenada de monedas presentes en el resumen. */
  get monedasActivas(): string[] {
    return this.monedas.filter((m) => (this.saldosPorMoneda[m] ?? 0) !== 0);
  }

  /** Destino del módulo que originó la última transacción de caja. */
  get destinoUltimaTransaccion(): DestinoReferencia | null {
    const t = this.summary?.resumenCaja.ultimaTransaccion;
    if (!t?.referenciaId) return null;
    return resolverDestinoMovimiento({
      tipo: t.tipo as MovimientoCaja['tipo'],
      referenciaId: t.referenciaId,
    });
  }

  /** Saldo de una moneda en el mapa (siempre number). */
  saldoMoneda(moneda: string): number {
    return this.saldosPorMoneda[moneda] ?? 0;
  }

  /** Saldo total en caja normalizado con las tasas publicadas por el backend. */
  get saldoTotalUsd(): number {
    const s = this.saldosPorMoneda;
    const tasas = this.summary?.resumenCaja.tasasPorUSD;
    if (!tasas) return 0;
    const usd =
      (s['USD'] ?? 0) / tasas.USD +
      (s['USDT'] ?? 0) / tasas.USDT +
      (s['COP'] ?? 0) / tasas.COP +
      (s['Bs'] ?? 0) / tasas.Bs;
    return usd;
  }
}

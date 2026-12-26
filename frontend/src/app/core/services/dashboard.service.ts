import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { ApiService } from "./api.service";
import { DashboardSummaryDto } from "../../shared";

/**
 * Servicio HTTP para el módulo de Dashboard.
 * Consume el endpoint GET /dashboard/summary del backend NestJS.
 */
@Injectable({ providedIn: "root" })
export class DashboardService {
  private readonly api = inject(ApiService);

  /** Obtiene el resumen completo del dashboard (caja + equipos pendientes). */
  getSummary(): Observable<DashboardSummaryDto> {
    return this.api.get<DashboardSummaryDto>("dashboard/summary");
  }
}

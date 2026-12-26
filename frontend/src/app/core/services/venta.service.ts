import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { ApiService } from "./api.service";
import { CrearVentaPayload, Venta, VentasQuery } from "../../shared";

/**
 * Servicio HTTP para el módulo de Ventas.
 * Consume los endpoints /ventas del backend NestJS.
 */
@Injectable({ providedIn: "root" })
export class VentaService {
  private readonly api = inject(ApiService);

  /** Lista ventas con filtros opcionales. */
  list(query?: VentasQuery): Observable<Venta[]> {
    return this.api.get<Venta[]>("ventas", {
      sesionCajaId: query?.sesionCajaId || undefined,
      from: query?.from || undefined,
      to: query?.to || undefined,
      limit: query?.limit,
    });
  }

  /** Obtiene una venta por id (con detalles y producto). */
  getById(id: string): Observable<Venta> {
    return this.api.get<Venta>(`ventas/${id}`);
  }

  /** Crea una nueva venta. */
  create(payload: CrearVentaPayload): Observable<Venta> {
    return this.api.post<Venta>("ventas", payload);
  }
}

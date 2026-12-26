import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { ApiService } from "./api.service";
import {
  CreateOrdenPayload,
  OrdenServicio,
  ServiciosQuery,
} from "../../shared";

/**
 * Servicio HTTP para el módulo de Servicios (taller).
 * Consume los endpoints CRUD de /servicios del backend NestJS.
 */
@Injectable({
  providedIn: "root",
})
export class ServiciosService {
  private readonly api = inject(ApiService);

  /** Lista órdenes de servicio con filtros opcionales por estado/búsqueda. */
  list(query?: ServiciosQuery): Observable<OrdenServicio[]> {
    return this.api.get<OrdenServicio[]>("servicios", {
      estado: query?.estado || undefined,
      search: query?.search || undefined,
      limit: query?.limit,
    });
  }

  /** Obtiene una orden de servicio por id. */
  getById(id: string): Observable<OrdenServicio> {
    return this.api.get<OrdenServicio>(`servicios/${id}`);
  }

  /** Crea una nueva recepción de servicio técnico. */
  create(payload: CreateOrdenPayload): Observable<OrdenServicio> {
    return this.api.post<OrdenServicio>("servicios", payload);
  }

  /** Actualiza una orden (diagnóstico, estado, montos, técnico). */
  update(
    id: string,
    payload: Partial<CreateOrdenPayload> & {
      diagnosticoTecnico?: string;
      estado?: string;
      costoManoObra?: number;
      costoRepuestos?: number;
      /** Total final a cobrar (permite ajustar el precio al completar). */
      total?: number;
      /** Moneda del cobro final. */
      monedaCobro?: string;
      tecnicoId?: string | null;
    },
  ): Observable<OrdenServicio> {
    return this.api.patch<OrdenServicio>(`servicios/${id}`, payload);
  }

  /** Marca la orden como entregada y cobra el saldo pendiente. */
  entregar(
    id: string,
    params?: { montoCobrado?: number; moneda?: string; metodoPago?: string },
  ): Observable<OrdenServicio> {
    return this.api.post<OrdenServicio>(`servicios/${id}/entregar`, {
      montoCobrado: params?.montoCobrado,
      moneda: params?.moneda,
      metodoPago: params?.metodoPago,
    });
  }

  /** Cancela la orden. */
  cancelar(id: string): Observable<OrdenServicio> {
    return this.api.post<OrdenServicio>(`servicios/${id}/cancelar`, {});
  }
}

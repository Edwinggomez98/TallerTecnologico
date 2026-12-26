import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { ApiService } from "./api.service";
import { ActualizarDeudaDto, CrearDeudaDto, Deuda, MetodoPago } from "../../shared";

/**
 * Servicio HTTP del vlog de deudas.
 * El pago puede registrarse opcionalmente en caja.
 */
@Injectable({ providedIn: "root" })
export class DeudaService {
  private readonly api = inject(ApiService);

  /** Lista el vlog de deudas con filtros opcionales. */
  listar(params?: {
    desde?: string;
    hasta?: string;
    tipo?: "ENTRANTE" | "SALIENTE";
    saldada?: boolean;
    /** Búsqueda parcial por deudor/acreedor. */
    contraparte?: string;
  }): Observable<Deuda[]> {
    return this.api.get<Deuda[]>("deudas", params);
  }

  crear(dto: CrearDeudaDto): Observable<Deuda> {
    return this.api.post<Deuda>("deudas", dto);
  }

  /** Obtiene una deuda por id (para deep links / popup de detalle). */
  obtener(id: string): Observable<Deuda> {
    return this.api.get<Deuda>(`deudas/${id}`);
  }

  actualizar(id: string, dto: ActualizarDeudaDto): Observable<Deuda> {
    return this.api.patch<Deuda>(`deudas/${id}`, dto);
  }

  marcarSaldada(
    id: string,
    saldada: boolean,
    opciones?: { registrarEnCaja: boolean; metodoPago?: MetodoPago },
  ): Observable<Deuda> {
    return this.api.patch<Deuda>(`deudas/${id}/saldada`, { saldada, ...opciones });
  }

  eliminar(id: string): Observable<void> {
    return this.api.delete<void>(`deudas/${id}`);
  }
}

import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import { BusquedaResultado } from '../../shared';

/** Máximo de resultados por grupo que devuelve el dropdown del header. */
export const BUSQUEDA_LIMITE_POR_GRUPO = 5;

/**
 * Búsqueda global del header.
 * Una sola petición por término; el backend filtra los grupos por rol.
 */
@Injectable({ providedIn: 'root' })
export class GlobalSearchService {
  private readonly api = inject(ApiService);

  buscar(term: string, limit: number = BUSQUEDA_LIMITE_POR_GRUPO): Observable<BusquedaResultado> {
    return this.api.get<BusquedaResultado>('buscar', {
      q: term.trim(),
      limit,
    });
  }
}

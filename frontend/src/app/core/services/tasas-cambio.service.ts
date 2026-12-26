import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { ApiService } from './api.service';
import { TasasCambioResponse } from '../../shared';

@Injectable({ providedIn: 'root' })
export class TasasCambioService {
  private readonly api = inject(ApiService);
  private tasas$?: Observable<TasasCambioResponse>;

  getTasasCambio(): Observable<TasasCambioResponse> {
    this.tasas$ ??= this.api
      .get<TasasCambioResponse>('caja/tasas')
      .pipe(shareReplay({ bufferSize: 1, refCount: false }));
    return this.tasas$;
  }
}

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export type ApiQuery = Record<
  string,
  string | number | boolean | ReadonlyArray<string | number | boolean> | null | undefined
>;

/**
 * Central HTTP client for the NestJS backend.
 * All paths are relative to environment.apiUrl (from frontend/.env via sync-env).
 *
 * Examples once routes exist:
 *   this.api.get<Producto[]>('productos')
 *   this.api.post<Venta>('ventas', payload)
 */
@Injectable({
  providedIn: 'root',
})
export class ApiService {
  private readonly http = inject(HttpClient);

  /** Public API base, e.g. "/api" or "http://localhost:3000/api" */
  readonly baseUrl = this.normalizeBase(environment.apiUrl);

  /** App display name from env */
  readonly appName = environment.appName;

  /** Whether the build is production */
  readonly production = environment.production;

  /** Resolved backend origin used by the dev proxy (not always equal to baseUrl) */
  readonly backendUrl = environment.backendUrl;

  getUrl(endpoint: string = ''): string {
    if (!endpoint) {
      return this.baseUrl;
    }
    if (/^https?:\/\//i.test(endpoint)) {
      return endpoint;
    }
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    return `${this.baseUrl}${cleanEndpoint}`;
  }

  get<T>(endpoint: string, query?: ApiQuery, options?: { headers?: HttpHeaders }): Observable<T> {
    return this.http.get<T>(this.getUrl(endpoint), {
      params: this.toParams(query),
      headers: options?.headers,
      withCredentials: true,
    });
  }

  post<T>(endpoint: string, body: unknown, options?: { headers?: HttpHeaders }): Observable<T> {
    return this.http.post<T>(this.getUrl(endpoint), body, {
      headers: options?.headers,
      withCredentials: true,
    });
  }

  put<T>(endpoint: string, body: unknown, options?: { headers?: HttpHeaders }): Observable<T> {
    return this.http.put<T>(this.getUrl(endpoint), body, {
      headers: options?.headers,
      withCredentials: true,
    });
  }

  patch<T>(endpoint: string, body: unknown, options?: { headers?: HttpHeaders }): Observable<T> {
    return this.http.patch<T>(this.getUrl(endpoint), body, {
      headers: options?.headers,
      withCredentials: true,
    });
  }

  delete<T>(endpoint: string, options?: { headers?: HttpHeaders }): Observable<T> {
    return this.http.delete<T>(this.getUrl(endpoint), {
      headers: options?.headers,
      withCredentials: true,
    });
  }

  /**
   * Lightweight connectivity check against the backend root (`GET /api`).
   * Safe to call before feature modules exist.
   */
  healthCheck(): Observable<string> {
    return this.http.get(this.getUrl(''), {
      responseType: 'text',
      withCredentials: true,
    });
  }

  private normalizeBase(url: string): string {
    return url.replace(/\/+$/, '');
  }

  private toParams(query?: ApiQuery): HttpParams | undefined {
    if (!query) {
      return undefined;
    }
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === null || value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          params = params.append(key, String(item));
        }
      } else {
        params = params.set(key, String(value));
      }
    }
    return params;
  }
}

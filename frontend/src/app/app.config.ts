import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withRouterConfig } from '@angular/router';
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
} from '@angular/common/http';
import { routes } from './app.routes';
import { credentialsInterceptor } from './core/interceptors/credentials.interceptor';
import { decimalInterceptor } from './core/interceptors/decimal.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    // 'reload': permite re-ejecutar guards al reintentar la conexión desde la misma URL.
    provideRouter(routes, withRouterConfig({ onSameUrlNavigation: 'reload' })),
    // C-1: los tokens viajan como cookies HttpOnly (credentials: true).
    // El interceptor de Authorization se ELIMINÓ: ya no hay tokens en JS.
    provideHttpClient(withFetch(), withInterceptors([decimalInterceptor, credentialsInterceptor])),
  ],
};

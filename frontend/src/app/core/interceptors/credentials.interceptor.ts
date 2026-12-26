import { HttpInterceptorFn } from '@angular/common/http';

/**
 * Ensures every API call can send credentials (cookies) once auth is added.
 * Pairs with backend CORS `credentials: true` + FRONTEND_URL allow-list.
 */
export const credentialsInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.withCredentials) {
    return next(req);
  }
  return next(req.clone({ withCredentials: true }));
};

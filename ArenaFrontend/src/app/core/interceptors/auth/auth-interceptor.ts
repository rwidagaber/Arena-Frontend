import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject, catchError, filter, switchMap, take, throwError } from 'rxjs';
import { AuthService } from '../../services/auth';

// Shared across every request so two 401s firing at once (e.g. a page that kicks off
// several calls together) share a single refresh instead of each racing to refresh
// the same session.
let isRefreshing = false;
const refreshDone$ = new BehaviorSubject<boolean | null>(null);

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  // The access/refresh JWTs ride in httpOnly cookies the browser attaches on its
  // own; this just needs to ask for that (cross-origin: frontend and API are on
  // different domains) and echo back the CSRF nonce the backend requires on every
  // state-changing request to prove the call came from this app's own JS, not a
  // forged cross-site one riding the same cookies.
  const csrf = auth.csrfToken;
  const withCsrf = csrf
    ? req.clone({ withCredentials: true, setHeaders: { 'X-CSRF-Token': csrf } })
    : req.clone({ withCredentials: true });

  const isAuthEndpoint = (url: string) =>
    url.includes('/auth/login') ||
    url.includes('/auth/register') ||
    url.includes('/auth/refresh') ||
    url.includes('/auth/logout');

  return next(withCsrf).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401 || isAuthEndpoint(req.url)) {
        return throwError(() => err);
      }

      if (!isRefreshing) {
        isRefreshing = true;
        refreshDone$.next(null);

        return auth.refresh().pipe(
          switchMap((res) => {
            isRefreshing = false;
            refreshDone$.next(true);
            const retryReq = req.clone({
              withCredentials: true,
              setHeaders: { 'X-CSRF-Token': res.csrfToken }
            });
            return next(retryReq);
          }),
          catchError((refreshErr) => {
            isRefreshing = false;
            refreshDone$.next(false);
            auth.clearSession();
            router.navigate(['/']);
            return throwError(() => refreshErr);
          })
        );
      }

      // Another request already kicked off a refresh - wait for it, then retry
      // with whatever CSRF token is current once it lands.
      return refreshDone$.pipe(
        filter(done => done !== null),
        take(1),
        switchMap(done => {
          if (!done) return throwError(() => err);
          const retryReq = req.clone({
            withCredentials: true,
            setHeaders: { 'X-CSRF-Token': auth.csrfToken ?? '' }
          });
          return next(retryReq);
        })
      );
    })
  );
};

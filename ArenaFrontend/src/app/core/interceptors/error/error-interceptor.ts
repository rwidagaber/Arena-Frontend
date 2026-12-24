import {
  HttpInterceptorFn, HttpErrorResponse
} from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { inject } from '@angular/core';

const STATUS_MESSAGE_KEYS: Record<number, string> = {
  400: 'auth.errors.invalidRequest',
  401: 'auth.errors.invalidCredentials',
  403: 'auth.errors.noPermission',
  404: 'auth.errors.notFound',
  409: 'auth.errors.emailExists',
  422: 'auth.errors.invalidData',
  429: 'auth.errors.tooManyAttempts',
  500: 'auth.errors.somethingWrong',
  502: 'auth.errors.serviceUnavailable',
  503: 'auth.errors.serviceUnavailable',
};

const DEFAULT_ERROR_KEY = 'auth.errors.somethingWrong';
const SESSION_EXPIRED_KEY = 'auth.errors.sessionExpired';

/** The shape every error thrown by this interceptor has: a translated message
 *  plus the i18n key it came from, so callers can re-translate on language switch. */
export interface AppHttpError extends Error {
  i18nKey: string;
  i18nParams?: Record<string, unknown>;
}

const isTechnical = (msg: string): boolean => {
  const technicalPatterns = [
    /at\s+\w+\s*\(/,
    /Exception/,
    /System\./,
    /Microsoft\./,
    /Object reference/,
    /Http failure response/,
    /\w+:\d+:\d+/,
    /localhost/,
  ];
  return technicalPatterns.some(p => p.test(msg));
};

export const errorInterceptor: HttpInterceptorFn = (req, next) => {

  if (req.url.includes('/i18n/')) {
    return next(req);
  }

  const translate = inject(TranslateService);

  const translatedError = (key: string, params?: Record<string, unknown>) =>
    throwError(() => Object.assign(new Error(translate.instant(key, params)), { i18nKey: key, i18nParams: params }));

  return next(req).pipe(
    catchError((err) => {

      // The refresh-and-retry dance for an expired access token lives in
      // authInterceptor, which runs closer to the actual request and sees this
      // same 401 first; by the time it reaches here, either that retry already
      // succeeded (no error at all) or the session is genuinely over.
      if (err instanceof HttpErrorResponse && err.status === 401 && !req.url.includes('/auth/login')) {
        return translatedError(SESSION_EXPIRED_KEY);
      }

      // ── Normal Error Handling ─────────────────────────────────────────────
      if (!(err instanceof HttpErrorResponse)) {
        if (err instanceof Error) {
          const msg = isTechnical(err.message)
            ? translate.instant(DEFAULT_ERROR_KEY)
            : err.message;
          const key = isTechnical(err.message) ? DEFAULT_ERROR_KEY : (err as Partial<AppHttpError>).i18nKey;
          return throwError(() => Object.assign(new Error(msg), { i18nKey: key }));
        }
        return translatedError(DEFAULT_ERROR_KEY);
      }

      const statusKey = STATUS_MESSAGE_KEYS[err.status] ?? DEFAULT_ERROR_KEY;
      let message = translate.instant(statusKey);

      if (err.error) {
        const errorBody = err.error;
        let bodyMsg = '';

        if (Array.isArray(errorBody)) {
          bodyMsg = errorBody.join(', ');
        } else if (typeof errorBody === 'string') {
          bodyMsg = errorBody;
        } else if (errorBody.message) {
          bodyMsg = Array.isArray(errorBody.message)
            ? errorBody.message.join(', ')
            : errorBody.message;
        } else if (errorBody.error && typeof errorBody.error === 'string') {
          bodyMsg = errorBody.error;
        } else if (Array.isArray(errorBody.errors)) {
          bodyMsg = errorBody.errors.join(', ');
        } else if (errorBody.errors && typeof errorBody.errors === 'object') {
          bodyMsg = Object.values(errorBody.errors).flat().join(', ');
        } else if (errorBody.title) {
          bodyMsg = errorBody.title;
        }

        // Server-coded errors (e.g. "this account only supports Google sign-in")
        // take priority over the generic body-message extraction above.
        const serverCode = (typeof errorBody === 'object' && errorBody !== null)
          ? (errorBody as { code?: string }).code
          : undefined;

        if (serverCode === 'GOOGLE_ACCOUNT_ONLY') {
          return translatedError('auth.errors.googleAccountOnly');
        }

        if (bodyMsg && !isTechnical(bodyMsg)) {
          message = bodyMsg;
        }
      }

      console.error('HTTP ERROR:', err);

      return throwError(() => Object.assign(new Error(message), { i18nKey: statusKey }));
    })
  );
};
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, tap, catchError, throwError, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AuthResponseDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  GetProfileDto,
  ResetPasswordDto,
  UserLoginDto,
  UserRegisterDto,
  CompleteProfileDto
} from '../models/auth';

const BASE = `${environment.apiUrl}/auth`;

// The access/refresh JWTs themselves never touch this storage (or any JS) anymore -
// they live in httpOnly cookies the backend sets on login/refresh and reads back
// automatically (see AuthController.SetAuthCookies on the backend). What's kept
// here is just the CSRF nonce the backend hands back in the response body (needed
// client-side specifically because it's useless to an attacker without also having
// the httpOnly cookie - see the backend's CSRF middleware) and cached profile info.
const KEYS = {
  csrf: 'arena_csrf',
  user: 'arena_user',
  subscribed: 'arena_subscribed',
} as const;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  private _user$ = new BehaviorSubject<any | null>(this._loadUser());
  readonly currentUser$ = this._user$.asObservable();

  /** Merge a partial update into the cached current user (e.g. a new profile image). */
  patchCurrentUser(patch: Record<string, unknown>): void {
    const current = this._user$.value;
    if (!current) return;
    const updated = { ...current, ...patch };
    this._user$.next(updated);
    const storage = localStorage.getItem(KEYS.csrf) ? localStorage : sessionStorage;
    storage.setItem(KEYS.user, JSON.stringify(updated));
  }

  get isLoggedIn(): boolean {
    return !!localStorage.getItem(KEYS.csrf) ||
      !!sessionStorage.getItem(KEYS.csrf);
  }

  get isSubscribed(): boolean {
    return localStorage.getItem(KEYS.subscribed) === 'true' ||
      sessionStorage.getItem(KEYS.subscribed) === 'true';
  }

  /** The double-submit CSRF value to echo back as the X-CSRF-Token header. */
  get csrfToken(): string | null {
    return localStorage.getItem(KEYS.csrf) ?? sessionStorage.getItem(KEYS.csrf);
  }

  get userRole(): string | null {
    try {
      const raw = localStorage.getItem(KEYS.user) ?? sessionStorage.getItem(KEYS.user);
      if (raw) {
        const user = JSON.parse(raw);
        return user.role || null;
      }
      return null;
    } catch {
      return null;
    }
  }

  get displayName(): string {
    const u = this._user$.value;
    return u?.firstName ? u.firstName : '';
  }

  // ───────────────────────── API ─────────────────────────

  register(dto: UserRegisterDto): Observable<{ userId: string }> {
    return this.http.post<{ userId: string }>(`${BASE}/register`, dto).pipe(
      catchError(this._handleError)
    );
  }

  login(dto: UserLoginDto, rememberMe = false): Observable<GetProfileDto> {
    return this.http.post<AuthResponseDto>(`${BASE}/login`, dto).pipe(
      tap(res => { this._persist(res, rememberMe); this._resetDashboardWelcome(); }),
      switchMap(() => this.getMe()),
      catchError(this._handleError)
    );
  }

  /** No body: the refresh/access tokens the backend needs are already in the
   *  httpOnly cookies it set on login, and it reads them back from there. */
  refresh(): Observable<AuthResponseDto> {
    return this.http.post<AuthResponseDto>(`${BASE}/refresh`, {}).pipe(
      tap(res => {
        const isUsingLocal = !!localStorage.getItem(KEYS.csrf);
        this._persist(res, isUsingLocal);
      }),
      catchError(err => {
        this._clear();
        return throwError(() => err);
      })
    );
  }

  googleLogin(idToken: string): Observable<AuthResponseDto> {
    return this.http.post<AuthResponseDto>(`${BASE}/google-login`, { idToken }).pipe(
      tap(res => { this._persist(res, true); this._resetDashboardWelcome(); }),
      catchError(this._handleError)
    );
  }

  /** Clear the "once per login" flag so the dashboard welcome pops again after a fresh sign-in. */
  private _resetDashboardWelcome(): void {
    try { sessionStorage.removeItem('arena_dash_welcome'); } catch { /* ignore */ }
  }

  logout(): Observable<void> {
    return this.http.post<void>(`${BASE}/logout`, {}).pipe(
      tap(() => this._clear()),
      catchError(err => {
        this._clear();
        return throwError(() => err);
      })
    );
  }

  getMe(): Observable<GetProfileDto> {
    return this.http.get<GetProfileDto>(`${BASE}/me`).pipe(
      tap(profile => {
        const isSubscribed = !!profile.activeSubscription;
        const frontendRole = isSubscribed ? 'Member' : 'User';

        // ✅ جيب الـ current user عشان تحتفظ بالـ flags
        const currentUser = this._user$.value;

        const updatedUser = {
          // ✅ merge بدل الاستبدال: أي حقل مش راجع في /me (زي الصورة)
          // يتحافظ عليه من اليوزر الحالي بدل ما يتمسح ويرمش في الـ UI.
          ...(currentUser ?? {}),
          ...profile,
          role: frontendRole,
          isSubscribed,
          firstName: profile.firstName ?? currentUser?.firstName ?? '',
          lastName: profile.lastName ?? currentUser?.lastName ?? '',
          profileImage: (profile as unknown as Record<string, unknown>)['profileImage'] ?? currentUser?.profileImage ?? null,
          // ✅ حافظ على الـ flags من الـ persist
          isGoogleUser: currentUser?.isGoogleUser ?? false,
        };

        this._user$.next(updatedUser);
        const storage = localStorage.getItem(KEYS.csrf) ? localStorage : sessionStorage;
        storage.setItem(KEYS.user, JSON.stringify(updatedUser));
        storage.setItem(KEYS.subscribed, String(isSubscribed));
      }),
      catchError(this._handleError)
    );
  }

  confirmEmail(userId: string, otp: string): Observable<AuthResponseDto> {
    return this.http.post<AuthResponseDto>(`${BASE}/confirm-email`, { userId, otp }).pipe(
      tap(res => this._persist(res, true)),
      catchError(this._handleError)
    );
  }

  forgotPassword(dto: ForgotPasswordDto): Observable<void> {
    return this.http.post<void>(`${BASE}/forgot-password`, dto).pipe(
      catchError(this._handleError)
    );
  }

  completeProfile(dto: CompleteProfileDto): Observable<void> {
    return this.http.post<void>(`${BASE}/complete-profile`, dto).pipe(
      catchError(this._handleError)
    );
  }

  resetPassword(dto: ResetPasswordDto): Observable<void> {
    return this.http.post<void>(`${BASE}/reset-password`, dto).pipe(
      catchError(this._handleError)
    );
  }

  resendConfirmation(userId: string): Observable<void> {
    return this.http.post<void>(`${BASE}/resend-confirmation`, { userId }).pipe(
      catchError(this._handleError)
    );
  }

  changePassword(dto: ChangePasswordDto): Observable<void> {
    return this.http.patch<void>(`${BASE}/change-password`, dto).pipe(
      catchError(this._handleError)
    );
  }

  deleteAccount(dto: { password: string }): Observable<void> {
    return this.http.post<void>(`${BASE}/delete-account`, dto).pipe(
      tap(() => this._clear()),
      catchError(this._handleError)
    );
  }

  // ───────────────────────── Helpers ─────────────────────────

  // ✅ Public - للـ interceptor يستخدمه بدل logout() عشان يتجنب الـ loop
  clearSession(): void {
    Object.values(KEYS).forEach(k => {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    });
    this._user$.next(null);
  }

  private _persist(res: AuthResponseDto, rememberMe = false): void {
    const storage = rememberMe ? localStorage : sessionStorage;

    // ✅ الـ refresh-token response بيرجّع tokens بس (من غير الاسم/الصورة)،
    // فلازم نعمل merge مع اليوزر الحالي بدل ما نستبدله — الاستبدال كان
    // بيمسح الاسم والصورة لحد ما getMe يرجّع تاني، فالـ avatar في الهيدر
    // والسايدبار كان بيرمش لـ "Member"/الحروف الأولى أثناء التنقل والسكرول.
    const current = (this._user$.value ?? {}) as Record<string, unknown>;
    const isSubscribed = res.isSubscribed ?? (current['isSubscribed'] as boolean | undefined) ?? false;

    storage.setItem(KEYS.csrf, res.csrfToken);
    storage.setItem(KEYS.subscribed, String(isSubscribed));

    const user = {
      ...current,
      ...res,
      role: isSubscribed ? 'Member' : 'User',
      isSubscribed,
      isGoogleUser: res.isGoogleUser ?? current['isGoogleUser'] ?? false,
      memberProfileId: res.memberProfileId ?? current['memberProfileId'],
      firstName: res.firstName ?? current['firstName'] ?? '',
      lastName: res.lastName ?? current['lastName'] ?? '',
      profileImage: (res as unknown as Record<string, unknown>)['profileImage'] ?? current['profileImage'] ?? null,
    };

    storage.setItem(KEYS.user, JSON.stringify(user));
    this._user$.next(user);
    // ✅ مفيش navigate هنا - الـ navigate في الـ component بس
  }

  private _clear(): void {
    this.clearSession();
    this.router.navigate(['/']);
  }

  private _loadUser(): any | null {
    try {
      const raw = localStorage.getItem(KEYS.user) ?? sessionStorage.getItem(KEYS.user);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  private _handleError = (err: any): Observable<never> => {
    let msg = 'Something went wrong';

    // لو جه من الـ interceptor كـ Error object
    if (err instanceof Error && !(err as any).error) {
      return throwError(() => err); // ابعته زي ما هو
    }

    const error = err?.error;

    if (Array.isArray(error)) {
      msg = error.join(', ');
    } else if (typeof error === 'string') {
      msg = error;
    } else if (error?.message) {
      msg = Array.isArray(error.message)
        ? error.message.join(', ')
        : error.message;
    } else if (Array.isArray(error?.errors)) {
      msg = error.errors.join(', ');
    } else if (error?.errors && typeof error.errors === 'object') {
      msg = Object.values(error.errors).flat().join(', ');
    } else if (error?.title) {
      msg = error.title;
    } else if (err?.message) {
      msg = err.message;
    }

    return throwError(() => new Error(msg));
  }
}
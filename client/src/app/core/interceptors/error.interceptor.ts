/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   Date         : 2026-07-31
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { TokenStorageService } from '../services/token-storage.service';
import { TrainingSessionService } from '../services/training-session.service';
import { TenantStatusService } from '../services/tenant-status.service';

/** Endpoints that must never trigger the silent-refresh retry. */
const AUTH_BYPASS = ['/auth/login', '/auth/refresh-token', '/auth/forgot-password', '/auth/reset-password', '/users/bootstrap-admin', '/training-auth/login'];

/**
 * Normalises API errors into a readable message and handles expired tokens:
 * on a 401 it attempts a single silent refresh and retries the original
 * request; if that fails it clears the session and redirects to /login.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  // Development Monitoring errors are handled by the monitoring interceptor/services; never
  // trigger the main-app refresh, logout or tenant-status handling for them.
  if (req.url.includes('/monitoring/')) {
    return next(req);
  }
  const auth = inject(AuthService);
  const storage = inject(TokenStorageService);
  const router = inject(Router);

  const isBypassed = AUTH_BYPASS.some((path) => req.url.includes(path));
  const trainingSession = inject(TrainingSessionService);
  const tenantStatus = inject(TenantStatusService);

  // A scanned ID card may belong to another agency: its maintenance mode is not ours.
  const isScan = req.url.includes('/public-profile/') && !window.location.pathname.startsWith('/public-profile/');

  // Maintenance mode / domain not linked to an agency: switch the whole app to
  // the matching full-screen page instead of showing a small error.
  const response$ = next(req).pipe(
    catchError((error: unknown) => {
      if (isScan) return throwError(() => error);
      if (TenantStatusService.isMaintenance(error)) tenantStatus.markMaintenance();
      else if (TenantStatusService.isTenantNotResolved(error)) tenantStatus.markNotConnected();
      return throwError(() => error);
    }),
  );

  // Training portal calls: a 401 ends only the training session (the main-app
  // session, if any, is left alone) and goes back to the training sign-in.
  if (req.url.includes('/training-portal/')) {
    return response$.pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401) {
          trainingSession.clear();
          router.navigate(['/training-login']);
        }
        return throwError(() => normalise(error));
      }),
    );
  }

  return response$.pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401 && !isBypassed && storage.refreshToken) {
        return auth.refreshToken().pipe(
          switchMap((refreshed) =>
            next(
              req.clone({
                setHeaders: { Authorization: `Bearer ${refreshed.accessToken}` },
              }),
            ),
          ),
          catchError((refreshError) => {
            auth.clearSession();
            router.navigate(['/login']);
            return throwError(() => normalise(refreshError));
          }),
        );
      }

      if (error.status === 401 && !isBypassed) {
        auth.clearSession();
        router.navigate(['/login']);
      }

      return throwError(() => normalise(error));
    }),
  );
};

/** Pull the friendliest message out of the API envelope or HTTP error. */
function normalise(error: unknown): Error {
  const result = normaliseMessage(error);
  // Keep the raw envelope parts too (status, message, errors[]) for screens that show both.
  if (error instanceof HttpErrorResponse) {
    const body = error.error && typeof error.error === 'object' ? error.error : null;
    const errors = (body as { errors?: unknown } | null)?.errors;
    Object.assign(result, {
      status: error.status,
      apiMessage: (body as { message?: string } | null)?.message ?? null,
      apiErrors: Array.isArray(errors) ? errors.filter((e): e is string => typeof e === 'string') : [],
      apiBlob: error.error instanceof Blob ? error.error : undefined,
    });
  }
  return result;
}

function normaliseMessage(error: unknown): Error {
  if (error instanceof HttpErrorResponse) {
    const body = error.error;
    if (body && typeof body === 'object') {
      const message = (body as { message?: string }).message;
      const errors = (body as { errors?: unknown }).errors;
      // Our ApiResponse envelope: errors is a string[].
      if (Array.isArray(errors) && errors.length) {
        return new Error(errors.join(' '));
      }
      if (message) {
        return new Error(message);
      }
      // ASP.NET ProblemDetails validation: errors is { field: string[] }.
      if (errors && typeof errors === 'object') {
        const parts = Object.values(errors as Record<string, unknown>)
          .flat()
          .filter((m): m is string => typeof m === 'string');
        if (parts.length) return new Error(parts.join(' '));
      }
      const title = (body as { title?: string }).title;
      if (title) return new Error(title);
    }
    if (error.status === 0) {
      return new Error('Cannot reach the server. Check your connection and try again.');
    }
    return new Error(error.message || 'An unexpected error occurred.');
  }
  return error instanceof Error ? error : new Error('An unexpected error occurred.');
}

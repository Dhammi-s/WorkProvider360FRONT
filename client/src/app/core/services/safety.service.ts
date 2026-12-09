/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import { PagedResult } from '../models/paged-result.model';
import {
  SafetyAccess,
  SafetyAccessUpdate,
  SafetyAlert,
  SafetyAlertDetail,
  SafetyAlertQuery,
  SafetyDashboard,
  SafetyDensityHistory,
  SafetyIncident,
  SafetyIncidentQuery,
  SafetySession,
  SafetySessionDetail,
  SafetySessionQuery,
  SafetySettings,
  SafetySettingsUpdate,
} from '../models/safety.model';
import { AuthService } from './auth.service';

/** Safety Intelligence (ADR-0011): dashboard, sessions, incidents, alerts and settings. */
@Injectable({ providedIn: 'root' })
export class SafetyService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = `${environment.apiBaseUrl}/safety`;

  /** The signed-in user's safety access; null until loaded (or when the call failed). */
  readonly access = signal<SafetyAccess | null>(null);
  private access$: Observable<SafetyAccess | null> | null = null;
  private accessUserId: number | null = null;

  /** Sidebar / home / pages: entitled, switched on and allowed to view. */
  readonly allowed = computed(() => {
    const a = this.access();
    return !!a && a.entitled && a.monitoringEnabled && a.canView;
  });

  /** Loads the access once per signed-in user and caches it; errors resolve to null. Pass force to re-read. */
  loadAccess(force = false): Observable<SafetyAccess | null> {
    const userId = this.auth.user()?.userId ?? null;
    if (force || !this.access$ || this.accessUserId !== userId) {
      this.accessUserId = userId;
      if (!force) this.access.set(null);
      this.access$ = this.http.get<ApiResponse<SafetyAccess>>(`${this.baseUrl}/access`).pipe(
        map((r) => this.unwrap(r)),
        tap((a) => this.access.set(a)),
        catchError(() => {
          this.access$ = null;
          this.access.set(null);
          return of(null);
        }),
        shareReplay(1),
      );
    }
    return this.access$;
  }

  // ------------------------------------------------------------------ settings

  getSettings(): Observable<SafetySettings> {
    return this.http.get<ApiResponse<SafetySettings>>(`${this.baseUrl}/settings`).pipe(map((r) => this.unwrap(r)));
  }

  updateSettings(body: SafetySettingsUpdate): Observable<SafetySettings> {
    return this.http.put<ApiResponse<SafetySettings>>(`${this.baseUrl}/settings`, body).pipe(map((r) => this.unwrap(r)));
  }

  updateAccess(body: SafetyAccessUpdate): Observable<SafetyAccess> {
    return this.http.put<ApiResponse<SafetyAccess>>(`${this.baseUrl}/settings/access`, body).pipe(map((r) => this.unwrap(r)));
  }

  setProvider(key: string, enabled: boolean): Observable<{ key: string; enabled: boolean }> {
    return this.http
      .put<ApiResponse<{ key: string; enabled: boolean }>>(`${this.baseUrl}/providers/${encodeURIComponent(key)}`, { enabled })
      .pipe(map((r) => this.unwrap(r)));
  }

  // ------------------------------------------------------------------ dashboard + sessions

  dashboard(): Observable<SafetyDashboard> {
    return this.http.get<ApiResponse<SafetyDashboard>>(`${this.baseUrl}/dashboard`).pipe(map((r) => this.unwrap(r)));
  }

  activeSessions(): Observable<SafetySession[]> {
    return this.http.get<ApiResponse<SafetySession[]>>(`${this.baseUrl}/sessions/active`).pipe(map((r) => r.data ?? []));
  }

  sessions(query: SafetySessionQuery = {}): Observable<PagedResult<SafetySession>> {
    const params = pageParams(query.page, query.pageSize);
    if (query.status) params['status'] = query.status;
    if (query.from) params['from'] = query.from;
    if (query.to) params['to'] = query.to;
    if (query.search) params['search'] = query.search;
    return this.http
      .get<ApiResponse<PagedResult<SafetySession>>>(`${this.baseUrl}/sessions`, { params })
      .pipe(map((r) => this.unwrap(r)));
  }

  session(id: number): Observable<SafetySessionDetail> {
    return this.http.get<ApiResponse<SafetySessionDetail>>(`${this.baseUrl}/sessions/${id}`).pipe(map((r) => this.unwrap(r)));
  }

  /** Manual start / resume for a visit with an open time entry (409 otherwise). */
  startSession(scheduleId: number): Observable<{ sessionId: number }> {
    return this.http
      .post<ApiResponse<{ sessionId: number }>>(`${this.baseUrl}/sessions/start`, { scheduleId })
      .pipe(map((r) => this.unwrap(r)));
  }

  stopSession(id: number): Observable<SafetySession> {
    return this.http.post<ApiResponse<SafetySession>>(`${this.baseUrl}/sessions/${id}/stop`, {}).pipe(map((r) => this.unwrap(r)));
  }

  // ------------------------------------------------------------------ incidents

  incidents(query: SafetyIncidentQuery = {}): Observable<PagedResult<SafetyIncident>> {
    const params = pageParams(query.page, query.pageSize);
    if (query.verification) params['verification'] = query.verification;
    if (query.category) params['category'] = query.category;
    if (query.from) params['from'] = query.from;
    if (query.to) params['to'] = query.to;
    return this.http
      .get<ApiResponse<PagedResult<SafetyIncident>>>(`${this.baseUrl}/incidents`, { params })
      .pipe(map((r) => this.unwrap(r)));
  }

  nearbyIncidents(sessionId: number): Observable<SafetyIncident[]> {
    return this.http
      .get<ApiResponse<SafetyIncident[]>>(`${this.baseUrl}/incidents/nearby`, { params: { sessionId: String(sessionId) } })
      .pipe(map((r) => r.data ?? []));
  }

  // ------------------------------------------------------------------ alerts

  alerts(query: SafetyAlertQuery = {}): Observable<PagedResult<SafetyAlert>> {
    const params = pageParams(query.page, query.pageSize);
    if (query.status) params['status'] = query.status;
    if (query.from) params['from'] = query.from;
    if (query.to) params['to'] = query.to;
    return this.http
      .get<ApiResponse<PagedResult<SafetyAlert>>>(`${this.baseUrl}/alerts`, { params })
      .pipe(map((r) => this.unwrap(r)));
  }

  alert(id: number): Observable<SafetyAlertDetail> {
    return this.http.get<ApiResponse<SafetyAlertDetail>>(`${this.baseUrl}/alerts/${id}`).pipe(map((r) => this.unwrap(r)));
  }

  acknowledge(id: number, note: string | null): Observable<SafetyAlert> {
    return this.http
      .post<ApiResponse<SafetyAlert>>(`${this.baseUrl}/alerts/${id}/acknowledge`, { note })
      .pipe(map((r) => this.unwrap(r)));
  }

  dismiss(id: number, note: string | null): Observable<SafetyAlert> {
    return this.http
      .post<ApiResponse<SafetyAlert>>(`${this.baseUrl}/alerts/${id}/dismiss`, { note })
      .pipe(map((r) => this.unwrap(r)));
  }

  // ------------------------------------------------------------------ density

  densityHistory(sessionId: number): Observable<SafetyDensityHistory> {
    return this.http
      .get<ApiResponse<SafetyDensityHistory>>(`${this.baseUrl}/density/history`, { params: { sessionId: String(sessionId) } })
      .pipe(map((r) => this.unwrap(r)));
  }

  private unwrap<T>(res: ApiResponse<T>): T {
    if (!res.success || res.data == null) {
      throw new Error(res.message ?? 'Request failed.');
    }
    return res.data;
  }
}

function pageParams(page?: number, pageSize?: number): Record<string, string> {
  return { page: String(page ?? 1), pageSize: String(pageSize ?? 25) };
}

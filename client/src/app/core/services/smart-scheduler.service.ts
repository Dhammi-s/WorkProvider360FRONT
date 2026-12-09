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
  CaregiverLimitsUpdate,
  CaregiverTimeOff,
  SaveCaregiverTimeOff,
  SmartAiParse,
  SmartApplyResult,
  SmartAssignOutcome,
  SmartCaregiver,
  SmartCaregiverPlan,
  SmartProposalQuery,
  SmartRescue,
  SmartRunQuery,
  SmartScheduleProposal,
  SmartScheduleRun,
  SmartSchedulerAccess,
  SmartSchedulerAccessUpdate,
  SmartSchedulerSettings,
  SmartSchedulerSettingsUpdate,
  SmartTimeOffQuery,
  StartSmartRunRequest,
} from '../models/smart-scheduler.model';
import { AuthService } from './auth.service';

/** AI Smart Scheduler (ADR-0012): runs, proposals, rescue, caregivers, time off and settings. */
@Injectable({ providedIn: 'root' })
export class SmartSchedulerService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = `${environment.apiBaseUrl}/smart-scheduler`;

  /** The signed-in user's Smart Scheduler access; null until loaded (or when the call failed). */
  readonly access = signal<SmartSchedulerAccess | null>(null);
  private access$: Observable<SmartSchedulerAccess | null> | null = null;
  private accessUserId: number | null = null;

  /** Sidebar / page / scheduler button: entitled, switched on and allowed to view. */
  readonly allowed = computed(() => {
    const a = this.access();
    return !!a && a.entitled && a.enabled && a.canView;
  });

  /** Loads the access once per signed-in user and caches it; errors resolve to null. Pass force to re-read. */
  loadAccess(force = false): Observable<SmartSchedulerAccess | null> {
    const userId = this.auth.user()?.userId ?? null;
    if (force || !this.access$ || this.accessUserId !== userId) {
      this.accessUserId = userId;
      if (!force) this.access.set(null);
      this.access$ = this.http.get<ApiResponse<SmartSchedulerAccess>>(`${this.baseUrl}/access`).pipe(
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

  getSettings(): Observable<SmartSchedulerSettings> {
    return this.http.get<ApiResponse<SmartSchedulerSettings>>(`${this.baseUrl}/settings`).pipe(map((r) => this.unwrap(r)));
  }

  updateSettings(body: SmartSchedulerSettingsUpdate): Observable<SmartSchedulerSettings> {
    return this.http.put<ApiResponse<SmartSchedulerSettings>>(`${this.baseUrl}/settings`, body).pipe(map((r) => this.unwrap(r)));
  }

  updateAccess(body: SmartSchedulerAccessUpdate): Observable<SmartSchedulerAccess> {
    return this.http
      .put<ApiResponse<SmartSchedulerAccess>>(`${this.baseUrl}/settings/access`, body)
      .pipe(map((r) => this.unwrap(r)));
  }

  // ------------------------------------------------------------------ Ask AI

  /** 503 when the AI is not available. */
  parse(prompt: string, officeId?: string | null): Observable<SmartAiParse> {
    return this.http
      .post<ApiResponse<SmartAiParse>>(`${this.baseUrl}/ai/parse`, { officeId: officeId ?? null, prompt })
      .pipe(map((r) => this.unwrap(r)));
  }

  // ------------------------------------------------------------------ runs

  startRun(body: StartSmartRunRequest): Observable<{ runId: number }> {
    return this.http.post<ApiResponse<{ runId: number }>>(`${this.baseUrl}/runs`, body).pipe(map((r) => this.unwrap(r)));
  }

  runs(query: SmartRunQuery = {}): Observable<PagedResult<SmartScheduleRun>> {
    const params = pageParams(query.page, query.pageSize);
    if (query.status) params['status'] = query.status;
    if (query.officeId) params['officeId'] = query.officeId;
    return this.http
      .get<ApiResponse<PagedResult<SmartScheduleRun>>>(`${this.baseUrl}/runs`, { params })
      .pipe(map((r) => this.unwrap(r)));
  }

  run(id: number): Observable<SmartScheduleRun> {
    return this.http.get<ApiResponse<SmartScheduleRun>>(`${this.baseUrl}/runs/${id}`).pipe(map((r) => this.unwrap(r)));
  }

  cancelRun(id: number): Observable<SmartScheduleRun> {
    return this.http.post<ApiResponse<SmartScheduleRun>>(`${this.baseUrl}/runs/${id}/cancel`, {}).pipe(map((r) => this.unwrap(r)));
  }

  proposals(runId: number, query: SmartProposalQuery = {}): Observable<PagedResult<SmartScheduleProposal>> {
    const params = pageParams(query.page, Math.min(query.pageSize ?? 50, 200));
    if (query.status) params['status'] = query.status;
    return this.http
      .get<ApiResponse<PagedResult<SmartScheduleProposal>>>(`${this.baseUrl}/runs/${runId}/proposals`, { params })
      .pipe(map((r) => this.unwrap(r)));
  }

  caregiverPlan(runId: number): Observable<SmartCaregiverPlan[]> {
    return this.http
      .get<ApiResponse<SmartCaregiverPlan[]>>(`${this.baseUrl}/runs/${runId}/caregivers`)
      .pipe(map((r) => r.data ?? []));
  }

  reject(runId: number, proposalId: number): Observable<SmartScheduleProposal> {
    return this.http
      .post<ApiResponse<SmartScheduleProposal>>(`${this.baseUrl}/runs/${runId}/proposals/${proposalId}/reject`, {})
      .pipe(map((r) => this.unwrap(r)));
  }

  choose(runId: number, proposalId: number, userId: number): Observable<SmartScheduleProposal> {
    return this.http
      .post<ApiResponse<SmartScheduleProposal>>(`${this.baseUrl}/runs/${runId}/proposals/${proposalId}/choose`, { userId })
      .pipe(map((r) => this.unwrap(r)));
  }

  apply(runId: number, proposalIds: number[]): Observable<SmartApplyResult> {
    return this.http
      .post<ApiResponse<SmartApplyResult>>(`${this.baseUrl}/runs/${runId}/apply`, { proposalIds })
      .pipe(map((r) => this.unwrap(r)));
  }

  // ------------------------------------------------------------------ rescue

  rescue(scheduleId: number): Observable<SmartRescue> {
    return this.http.post<ApiResponse<SmartRescue>>(`${this.baseUrl}/rescue`, { scheduleId }).pipe(map((r) => this.unwrap(r)));
  }

  rescueAssign(scheduleId: number, userId: number, expectedCurrentUserId: number | null): Observable<SmartAssignOutcome> {
    return this.http
      .post<ApiResponse<SmartAssignOutcome>>(`${this.baseUrl}/rescue/assign`, { scheduleId, userId, expectedCurrentUserId })
      .pipe(map((r) => this.unwrap(r)));
  }

  // ------------------------------------------------------------------ caregivers + time off

  caregivers(officeId?: string | null): Observable<SmartCaregiver[]> {
    const params: Record<string, string> = {};
    if (officeId) params['officeId'] = officeId;
    return this.http
      .get<ApiResponse<SmartCaregiver[]>>(`${this.baseUrl}/caregivers`, { params })
      .pipe(map((r) => r.data ?? []));
  }

  updateLimits(userId: number, body: CaregiverLimitsUpdate): Observable<SmartCaregiver> {
    return this.http
      .put<ApiResponse<SmartCaregiver>>(`${this.baseUrl}/caregivers/${userId}/limits`, body)
      .pipe(map((r) => this.unwrap(r)));
  }

  timeOff(query: SmartTimeOffQuery = {}): Observable<PagedResult<CaregiverTimeOff>> {
    const params = pageParams(query.page, query.pageSize);
    if (query.officeId) params['officeId'] = query.officeId;
    if (query.userId != null) params['userId'] = String(query.userId);
    if (query.from) params['from'] = query.from;
    if (query.to) params['to'] = query.to;
    if (query.includeCancelled) params['includeCancelled'] = 'true';
    return this.http
      .get<ApiResponse<PagedResult<CaregiverTimeOff>>>(`${this.baseUrl}/time-off`, { params })
      .pipe(map((r) => this.unwrap(r)));
  }

  addTimeOff(body: SaveCaregiverTimeOff): Observable<CaregiverTimeOff> {
    return this.http.post<ApiResponse<CaregiverTimeOff>>(`${this.baseUrl}/time-off`, body).pipe(map((r) => this.unwrap(r)));
  }

  updateTimeOff(id: number, body: SaveCaregiverTimeOff): Observable<CaregiverTimeOff> {
    return this.http.put<ApiResponse<CaregiverTimeOff>>(`${this.baseUrl}/time-off/${id}`, body).pipe(map((r) => this.unwrap(r)));
  }

  cancelTimeOff(id: number): Observable<CaregiverTimeOff> {
    return this.http
      .post<ApiResponse<CaregiverTimeOff>>(`${this.baseUrl}/time-off/${id}/cancel`, {})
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

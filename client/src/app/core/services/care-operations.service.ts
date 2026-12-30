/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import {
  CareAccess,
  CareFeature,
  CareLevel,
  CarePlan,
  CarePlanRow,
  CarePlanStatus,
  CareSettings,
  ClockCheck,
  ClockCheckFilter,
  Credential,
  CredentialStatus,
  CredentialSummary,
  CredentialType,
  MileageEntry,
  MileageStatus,
  MileageSuggestion,
  OfflineClockRequest,
  OfflineClockResult,
  PayrollExport,
  PayrollFormat,
  PayrollPeriod,
  PayrollPreview,
  SaveCarePlan,
  SaveCredential,
  SaveMileage,
  VisitTaskResult,
  VisitTasks,
} from '../models/care-operations.model';
import { PagedResult } from '../models/paged-result.model';
import { UserDto } from '../models/user.model';
import { AuthService } from './auth.service';
import { queryParams, unwrapData, unwrapOptional } from './billing-http';
import { UserService } from './user.service';

/** Care operations: access, settings, care plans, clock checks, licences, mileage and payroll. */
@Injectable({ providedIn: 'root' })
export class CareOperationsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly baseUrl = `${environment.apiBaseUrl}/care-operations`;
  private readonly plansUrl = `${environment.apiBaseUrl}/care-plans`;
  private readonly credentialsUrl = `${environment.apiBaseUrl}/credentials`;
  private readonly mileageUrl = `${environment.apiBaseUrl}/mileage`;
  private readonly payrollUrl = `${environment.apiBaseUrl}/payroll`;

  /** What the signed-in user may do; null until loaded, when the call failed or when the feature is not available. */
  readonly access = signal<CareAccess | null>(null);
  /** Feature available for the agency: every staff member has their own licences and trips. */
  readonly available = computed(() => !!this.access());
  readonly canManageSettings = computed(() => !!this.access()?.canManageSettings);
  private access$: Observable<CareAccess | null> | null = null;
  private accessUserId: number | null = null;

  level(feature: CareFeature): CareLevel {
    return this.access()?.[feature] ?? 'None';
  }

  /** Office view of a feature (a caregiver's Self is not enough). */
  canView(feature: CareFeature): boolean {
    const l = this.level(feature);
    return l === 'Read' || l === 'Write';
  }

  canWrite(feature: CareFeature): boolean {
    return this.level(feature) === 'Write';
  }

  /**
   * Loads the access once per signed-in user. Never fails: an API or database without the feature
   * (404, 500, available = false) answers null and everything stays hidden.
   */
  loadAccess(force = false): Observable<CareAccess | null> {
    const userId = this.auth.user()?.userId ?? null;
    if (force || !this.access$ || this.accessUserId !== userId) {
      this.accessUserId = userId;
      if (!force) this.access.set(null);
      this.access$ = this.http.get<ApiResponse<CareAccess>>(`${this.baseUrl}/access`).pipe(
        map((r) => (r?.success && r.data?.available === true ? r.data : null)),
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

  getSettings(): Observable<CareSettings> {
    return this.http.get<ApiResponse<CareSettings>>(`${this.baseUrl}/settings`).pipe(map(unwrapData));
  }

  updateSettings(body: CareSettings): Observable<CareSettings> {
    return this.http
      .put<ApiResponse<CareSettings>>(`${this.baseUrl}/settings`, body)
      .pipe(map((r) => unwrapOptional(r) ?? body));
  }

  /** People of the office lists (portal clients left out), for pickers and filters. */
  staff(): Observable<UserDto[]> {
    return this.users.getUsers().pipe(
      map((list) => {
        const officeId = this.auth.roleName() === 'SuperAdmin' ? null : this.access()?.officeId;
        return list
          .filter((u) => u.roleName !== 'Client' && (!officeId || u.officeId === officeId))
          .sort((a, b) => a.fullName.localeCompare(b.fullName));
      }),
    );
  }

  // ------------------------------------------------------------------ clock checks

  clockChecks(query: { status?: ClockCheckFilter; officeId?: string; page?: number; pageSize?: number }): Observable<PagedResult<ClockCheck>> {
    return this.page<ClockCheck>(`${this.baseUrl}/clock-checks`, query);
  }

  reviewClockCheck(id: number, note: string | null): Observable<unknown> {
    return this.http.post<ApiResponse<unknown>>(`${this.baseUrl}/clock-checks/${id}/review`, { note }).pipe(map(unwrapOptional));
  }

  /** Clock events recorded without a connection, oldest first (used by the mobile app). */
  offlineClock(body: OfflineClockRequest): Observable<OfflineClockResult[]> {
    return this.http.post<ApiResponse<OfflineClockResult[]>>(`${this.baseUrl}/offline-clock`, body).pipe(map(unwrapData));
  }

  // ------------------------------------------------------------------ care plans

  carePlans(query: {
    clientId?: number;
    status?: CarePlanStatus | '';
    search?: string;
    officeId?: string;
    page?: number;
    pageSize?: number;
  }): Observable<PagedResult<CarePlanRow>> {
    return this.page<CarePlanRow>(this.plansUrl, query);
  }

  carePlan(id: number): Observable<CarePlan> {
    return this.http.get<ApiResponse<CarePlan>>(`${this.plansUrl}/${id}`).pipe(map(unwrapData));
  }

  /** Creates a plan (id null) or replaces the plan's text and task list. */
  saveCarePlan(id: number | null, body: SaveCarePlan): Observable<CarePlan> {
    const call = id
      ? this.http.put<ApiResponse<CarePlan>>(`${this.plansUrl}/${id}`, body)
      : this.http.post<ApiResponse<CarePlan>>(this.plansUrl, body);
    return call.pipe(map(unwrapData));
  }

  setCarePlanStatus(id: number, status: CarePlanStatus): Observable<CarePlan> {
    return this.http.post<ApiResponse<CarePlan>>(`${this.plansUrl}/${id}/status`, { status }).pipe(map(unwrapData));
  }

  visitTasks(scheduleId: number): Observable<VisitTasks> {
    return this.http.get<ApiResponse<VisitTasks>>(`${this.plansUrl}/visits/${scheduleId}`).pipe(map(unwrapData));
  }

  recordVisitTasks(scheduleId: number, results: VisitTaskResult[]): Observable<VisitTasks> {
    return this.http
      .put<ApiResponse<VisitTasks>>(`${this.plansUrl}/visits/${scheduleId}`, { results })
      .pipe(map(unwrapData));
  }

  // ------------------------------------------------------------------ licences + certificates

  credentials(query: {
    status?: CredentialStatus | '';
    type?: CredentialType | '';
    userId?: number | null;
    search?: string;
    officeId?: string;
    page?: number;
    pageSize?: number;
  }): Observable<PagedResult<Credential>> {
    return this.page<Credential>(this.credentialsUrl, query);
  }

  credentialSummary(officeId?: string): Observable<CredentialSummary> {
    return this.http
      .get<ApiResponse<CredentialSummary>>(`${this.credentialsUrl}/summary`, { params: queryParams({ officeId }) })
      .pipe(map(unwrapData));
  }

  myCredentials(): Observable<Credential[]> {
    return this.http.get<ApiResponse<Credential[]>>(`${this.credentialsUrl}/mine`).pipe(map((r) => unwrapOptional(r) ?? []));
  }

  saveCredential(id: number | null, body: SaveCredential): Observable<Credential> {
    const call = id
      ? this.http.put<ApiResponse<Credential>>(`${this.credentialsUrl}/${id}`, body)
      : this.http.post<ApiResponse<Credential>>(this.credentialsUrl, body);
    return call.pipe(map(unwrapData));
  }

  deleteCredential(id: number): Observable<unknown> {
    return this.http.delete<ApiResponse<unknown>>(`${this.credentialsUrl}/${id}`).pipe(map(unwrapOptional));
  }

  uploadCredentialFile(id: number, fileName: string, contentBase64: string): Observable<unknown> {
    return this.http
      .put<ApiResponse<unknown>>(`${this.credentialsUrl}/${id}/file`, { fileName, contentBase64 })
      .pipe(map(unwrapOptional));
  }

  credentialFile(id: number): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.credentialsUrl}/${id}/file`, { observe: 'response', responseType: 'blob' });
  }

  deleteCredentialFile(id: number): Observable<unknown> {
    return this.http.delete<ApiResponse<unknown>>(`${this.credentialsUrl}/${id}/file`).pipe(map(unwrapOptional));
  }

  // ------------------------------------------------------------------ mileage

  mileage(query: {
    status?: MileageStatus | '';
    userId?: number | null;
    from?: string;
    to?: string;
    officeId?: string;
    page?: number;
    pageSize?: number;
  }): Observable<PagedResult<MileageEntry>> {
    return this.page<MileageEntry>(this.mileageUrl, query);
  }

  myMileage(from?: string, to?: string): Observable<MileageEntry[]> {
    return this.http
      .get<ApiResponse<MileageEntry[]>>(`${this.mileageUrl}/mine`, { params: queryParams({ from, to }) })
      .pipe(map((r) => unwrapOptional(r) ?? []));
  }

  mileageSuggestions(date: string): Observable<MileageSuggestion[]> {
    return this.http
      .get<ApiResponse<MileageSuggestion[]>>(`${this.mileageUrl}/suggestions`, { params: queryParams({ date }) })
      .pipe(map((r) => unwrapOptional(r) ?? []));
  }

  saveMileage(id: number | null, body: SaveMileage): Observable<MileageEntry> {
    const call = id
      ? this.http.put<ApiResponse<MileageEntry>>(`${this.mileageUrl}/${id}`, body)
      : this.http.post<ApiResponse<MileageEntry>>(this.mileageUrl, body);
    return call.pipe(map(unwrapData));
  }

  deleteMileage(id: number): Observable<unknown> {
    return this.http.delete<ApiResponse<unknown>>(`${this.mileageUrl}/${id}`).pipe(map(unwrapOptional));
  }

  decideMileage(id: number, approve: boolean, note: string | null): Observable<MileageEntry> {
    return this.http
      .post<ApiResponse<MileageEntry>>(`${this.mileageUrl}/${id}/decision`, { approve, note })
      .pipe(map(unwrapData));
  }

  // ------------------------------------------------------------------ payroll

  payrollPreview(period: PayrollPeriod): Observable<PayrollPreview> {
    return this.http
      .get<ApiResponse<PayrollPreview>>(`${this.payrollUrl}/preview`, { params: queryParams({ ...period }) })
      .pipe(map(unwrapData));
  }

  setPayrollId(userId: number, payrollId: string | null): Observable<unknown> {
    return this.http
      .put<ApiResponse<unknown>>(`${this.payrollUrl}/payroll-ids/${userId}`, { payrollId })
      .pipe(map(unwrapOptional));
  }

  exportPayroll(period: PayrollPeriod, format: PayrollFormat): Observable<HttpResponse<Blob>> {
    return this.http.post(
      `${this.payrollUrl}/export`,
      { ...period, officeId: period.officeId || null, format },
      { observe: 'response', responseType: 'blob' },
    );
  }

  payrollExports(): Observable<PayrollExport[]> {
    return this.http.get<ApiResponse<PayrollExport[]>>(`${this.payrollUrl}/exports`).pipe(map((r) => unwrapOptional(r) ?? []));
  }

  // ------------------------------------------------------------------

  private page<T>(url: string, query: object): Observable<PagedResult<T>> {
    return this.http
      .get<ApiResponse<PagedResult<T>>>(url, { params: queryParams({ ...query }) })
      .pipe(map(unwrapData));
  }
}

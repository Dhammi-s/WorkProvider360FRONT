/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import {
  BulkGenerateResult,
  DigitalIdAccess,
  DigitalIdCandidate,
  DigitalIdCard,
  DigitalIdCardListItem,
  DigitalIdEvent,
  DigitalIdHolderType,
  DigitalIdLayout,
  DigitalIdLevel,
  DigitalIdQuery,
  DigitalIdSettings,
  DigitalIdSettingsUpdate,
  DigitalIdSummary,
  GenerateDigitalId,
  PublicProfile,
  UpdateDigitalIdDetails,
} from '../models/digital-id.model';
import { PagedResult } from '../models/paged-result.model';
import { AuthService } from './auth.service';
import { queryParams, unwrapData, unwrapOptional } from './billing-http';

/** Digital ID cards: list, make, revoke, PDFs, settings, own card and the public QR check. */
@Injectable({ providedIn: 'root' })
export class DigitalIdService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = `${environment.apiBaseUrl}/digital-ids`;

  /** What the signed-in user may do; null until loaded (or when the call failed). */
  readonly access = signal<DigitalIdAccess | null>(null);
  readonly canView = computed(() => !!this.access()?.canView);
  readonly canManage = computed(() => !!this.access()?.canManage);
  private access$: Observable<DigitalIdAccess | null> | null = null;
  private accessUserId: number | null = null;

  /** Loads the access once per signed-in user; errors resolve to null. Pass force to re-read. */
  loadAccess(force = false): Observable<DigitalIdAccess | null> {
    const userId = this.auth.user()?.userId ?? null;
    if (force || !this.access$ || this.accessUserId !== userId) {
      this.accessUserId = userId;
      if (!force) this.access.set(null);
      this.access$ = this.http.get<ApiResponse<DigitalIdAccess>>(`${this.baseUrl}/mine/access`).pipe(
        map(unwrapData),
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

  getSettings(): Observable<DigitalIdSettings> {
    return this.http.get<ApiResponse<DigitalIdSettings>>(`${this.baseUrl}/settings`).pipe(map(unwrapData));
  }

  updateSettings(body: DigitalIdSettingsUpdate): Observable<DigitalIdSettings> {
    return this.http.put<ApiResponse<DigitalIdSettings>>(`${this.baseUrl}/settings`, body).pipe(map(unwrapData));
  }

  updateAccess(body: { adminAccess?: DigitalIdLevel; managerAccess?: DigitalIdLevel }): Observable<DigitalIdSettings> {
    return this.http.put<ApiResponse<DigitalIdSettings>>(`${this.baseUrl}/settings/access`, body).pipe(map(unwrapData));
  }

  // ------------------------------------------------------------------ cards

  summary(officeId?: string): Observable<DigitalIdSummary> {
    return this.http
      .get<ApiResponse<DigitalIdSummary>>(`${this.baseUrl}/summary`, { params: queryParams({ officeId }) })
      .pipe(map(unwrapData));
  }

  list(query: DigitalIdQuery): Observable<PagedResult<DigitalIdCardListItem>> {
    return this.http
      .get<ApiResponse<PagedResult<DigitalIdCardListItem>>>(this.baseUrl, { params: queryParams({ ...query }) })
      .pipe(map(unwrapData));
  }

  candidates(query: { holderType: DigitalIdHolderType; search?: string; officeId?: string; page?: number; pageSize?: number }): Observable<PagedResult<DigitalIdCandidate>> {
    return this.http
      .get<ApiResponse<PagedResult<DigitalIdCandidate>>>(`${this.baseUrl}/candidates`, { params: queryParams({ ...query }) })
      .pipe(map(unwrapData));
  }

  get(id: number): Observable<DigitalIdCard> {
    return this.http.get<ApiResponse<DigitalIdCard>>(`${this.baseUrl}/${id}`).pipe(map(unwrapData));
  }

  events(id: number): Observable<DigitalIdEvent[]> {
    return this.http.get<ApiResponse<DigitalIdEvent[]>>(`${this.baseUrl}/${id}/events`).pipe(map((r) => r.data ?? []));
  }

  generate(body: GenerateDigitalId): Observable<DigitalIdCard> {
    return this.http.post<ApiResponse<DigitalIdCard>>(`${this.baseUrl}/generate`, body).pipe(map(unwrapData));
  }

  bulkGenerate(holderType: DigitalIdHolderType, holderIds: number[]): Observable<BulkGenerateResult> {
    return this.http
      .post<ApiResponse<BulkGenerateResult>>(`${this.baseUrl}/bulk-generate`, { holderType, holderIds })
      .pipe(map(unwrapData));
  }

  regenerateQr(id: number): Observable<DigitalIdCard> {
    return this.http.post<ApiResponse<DigitalIdCard>>(`${this.baseUrl}/${id}/regenerate-qr`, {}).pipe(map(unwrapData));
  }

  revoke(id: number, reason: string | null): Observable<DigitalIdCard> {
    return this.http.post<ApiResponse<DigitalIdCard>>(`${this.baseUrl}/${id}/revoke`, { reason }).pipe(map(unwrapData));
  }

  reactivate(id: number): Observable<DigitalIdCard> {
    return this.http.post<ApiResponse<DigitalIdCard>>(`${this.baseUrl}/${id}/reactivate`, {}).pipe(map(unwrapData));
  }

  updateDetails(id: number, body: UpdateDigitalIdDetails): Observable<DigitalIdCard> {
    return this.http.put<ApiResponse<DigitalIdCard>>(`${this.baseUrl}/${id}/details`, body).pipe(map(unwrapData));
  }

  pdf(cardIds: number[], layout: DigitalIdLayout): Observable<HttpResponse<Blob>> {
    return cardIds.length === 1
      ? this.http.get(`${this.baseUrl}/${cardIds[0]}/download`, { params: { layout }, observe: 'response', responseType: 'blob' })
      : this.http.post(`${this.baseUrl}/bulk-download`, { cardIds, layout }, { observe: 'response', responseType: 'blob' });
  }

  // ------------------------------------------------------------------ own card

  /** null when no card was made yet. */
  mine(): Observable<DigitalIdCard | null> {
    return this.http.get<ApiResponse<DigitalIdCard | null>>(`${this.baseUrl}/mine`).pipe(map(unwrapOptional));
  }

  minePdf(): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.baseUrl}/mine/download`, { observe: 'response', responseType: 'blob' });
  }

  // ------------------------------------------------------------------ public QR check

  /**
   * Checks a scanned card. Always asks our own API (never the scanned address); `host` only tells it
   * which agency the card belongs to. Without host the agency of this web address is used.
   */
  verify(token: string, host?: string): Observable<PublicProfile> {
    return this.http
      .get<ApiResponse<PublicProfile>>(`${environment.apiBaseUrl}/public-profile/${encodeURIComponent(token)}`, {
        headers: host ? { 'X-Tenant-Domain': host } : {},
      })
      .pipe(map(unwrapData));
  }
}

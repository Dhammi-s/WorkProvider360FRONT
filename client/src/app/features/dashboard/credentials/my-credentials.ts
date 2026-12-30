/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { CREDENTIAL_STATUS_CLASS, Credential, credentialStatusLabel, credentialTypeLabel, daysLeftText } from '../../../core/models/care-operations.model';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { ToastService } from '../../../core/services/toast.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { fileErrorMessage, viewFileResponse } from '../../../shared/util/file.util';

/** The signed-in person's own licences and certificates (read only). */
@Component({
  selector: 'app-my-credentials',
  imports: [DatePipe, Alert],
  template: `
    <section class="mx-auto max-w-3xl">
      <h1 class="text-2xl font-extrabold tracking-tight text-slate-900">My licences</h1>
      <p class="mt-1 text-sm text-slate-500">Your licences and certificates as your office has them. Ask your office when something is missing or wrong.</p>
      <app-alert type="error" [message]="error()" />
      @if (loading()) {
        <p class="py-16 text-center text-sm text-slate-400" role="status">Loading…</p>
      } @else if (error()) {
        <div class="wp-card mt-6 py-14 text-center text-sm text-slate-500">Your licences could not be loaded. <button type="button" class="wp-link" (click)="load()">Try again</button></div>
      } @else {
        <ul class="mt-6 space-y-3">
          @for (c of items(); track c.credentialId) {
            <li class="wp-card !p-4">
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="font-semibold text-slate-800">{{ c.name }}</p>
                  <p class="text-xs text-slate-500">{{ typeLabel(c.credentialType) }}@if (c.number) { · No. {{ c.number }} }@if (c.issuer) { · {{ c.issuer }} }</p>
                </div>
                <span class="rounded-full px-2.5 py-1 text-xs font-semibold" [class]="statusClass[c.status]">{{ statusLabel(c.status) }}</span>
              </div>
              <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
                <span>@if (c.expiresOn) { {{ c.status === 'Expired' ? 'Expired' : 'Expires' }} {{ c.expiresOn | date: 'mediumDate' }} <span class="text-xs text-slate-400">({{ daysLeft(c.daysLeft) }})</span> } @else { No expiry date }</span>
                @if (c.fileName) { <button type="button" class="wp-btn-ghost !px-3 !py-1.5 text-xs" [disabled]="busy()" (click)="view(c)" [attr.aria-label]="'View file ' + c.fileName">View file</button> }
              </div>
            </li>
          } @empty {
            <li class="wp-card py-14 text-center text-sm text-slate-500">Your office has not added any licences or certificates for you yet.</li>
          }
        </ul>
      }
    </section>
  `,
})
export class MyCredentials {
  private readonly service = inject(CareOperationsService);
  private readonly toast = inject(ToastService);
  readonly items = signal<Credential[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly statusClass = CREDENTIAL_STATUS_CLASS;
  readonly statusLabel = credentialStatusLabel;
  readonly typeLabel = credentialTypeLabel;
  readonly daysLeft = daysLeftText;

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.service.myCredentials().subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.error.set(err.message || 'Could not load your licences.');
        this.loading.set(false);
      },
    });
  }

  view(row: Credential): void {
    this.busy.set(true);
    this.service.credentialFile(row.credentialId).subscribe({
      next: (res) => {
        this.busy.set(false);
        viewFileResponse(res, row.fileName || 'document');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        fileErrorMessage(err, 'The file could not be opened.').then((m) => this.toast.error(m));
      },
    });
  }
}

/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CarePlan, careCategoryLabel, careTimeLabel, daysText } from '../../../core/models/care-operations.model';
import { smartUtc } from '../../../core/models/smart-scheduler.model';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { ToastService } from '../../../core/services/toast.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';

/** One care plan to read, with archive / reactivate. */
@Component({
  selector: 'app-care-plan-detail',
  imports: [DatePipe, RouterLink, Alert, ConfirmDialog],
  template: `
    <section class="mx-auto max-w-4xl">
      <a routerLink="/dashboard/care-plans" class="wp-link text-sm">‹ Back to care plans</a>
      <app-alert type="error" [message]="error()" />

      @if (plan(); as p) {
        <div class="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div class="min-w-0">
            <h1 class="break-words text-2xl font-extrabold tracking-tight text-slate-900">{{ p.title }}</h1>
            <p class="mt-1 text-sm text-slate-500">
              <a [routerLink]="['/dashboard/clients', p.clientId]" class="wp-link">{{ p.clientName }}</a>
              @if (p.officeName) { · {{ p.officeName }} }
            </p>
          </div>
          @if (canWrite()) {
            <div class="flex flex-wrap gap-2">
              @if (p.status === 'Active') {
                <button type="button" class="wp-btn-ghost !px-4 !py-2.5" [disabled]="busy()" (click)="confirming.set(true)">Archive</button>
              } @else {
                <button type="button" class="wp-btn-ghost !px-4 !py-2.5" [disabled]="busy()" (click)="setStatus('Active')">Reactivate</button>
              }
              <a [routerLink]="['/dashboard/care-plans', p.carePlanId, 'edit']" class="wp-btn-primary !px-4 !py-2.5">Edit</a>
            </div>
          }
        </div>

        <div class="wp-card mt-6">
          <dl class="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt class="text-xs text-slate-400">Status</dt>
              <dd class="mt-0.5"><span class="rounded-full px-2.5 py-1 text-xs font-semibold" [class]="p.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'">{{ p.status }}</span></dd>
            </div>
            <div><dt class="text-xs text-slate-400">Start date</dt><dd class="font-semibold text-slate-700">{{ p.startDate | date: 'mediumDate' }}</dd></div>
            <div><dt class="text-xs text-slate-400">End date</dt><dd class="font-semibold text-slate-700">{{ p.endDate ? (p.endDate | date: 'mediumDate') : 'No end date' }}</dd></div>
            @if (p.goals) { <div class="sm:col-span-3"><dt class="text-xs text-slate-400">Goals</dt><dd class="whitespace-pre-line text-slate-700">{{ p.goals }}</dd></div> }
            @if (p.notes) { <div class="sm:col-span-3"><dt class="text-xs text-slate-400">Notes</dt><dd class="whitespace-pre-line text-slate-700">{{ p.notes }}</dd></div> }
          </dl>
          @if (p.updatedOn) { <p class="mt-4 text-xs text-slate-400">Last changed {{ utc(p.updatedOn) | date: 'medium' }}@if (p.updatedByName) { by {{ p.updatedByName }} }</p> }
        </div>

        <h2 class="mt-6 text-lg font-bold text-slate-900">Tasks ({{ p.tasks.length }})</h2>
        <ol class="mt-3 space-y-3">
          @for (t of p.tasks; track t.carePlanTaskId) {
            <li class="wp-card !p-4">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-semibold text-slate-800">{{ $index + 1 }}. {{ t.title }}</span>
                <span class="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">{{ category(t.category) }}</span>
                @if (t.isRequired) { <span class="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">Required</span> }
              </div>
              <p class="mt-1 text-xs text-slate-500">{{ days(t.days) }} · {{ time(t.timeOfDay) }}</p>
              @if (t.instructions) { <p class="mt-2 whitespace-pre-line text-sm text-slate-600">{{ t.instructions }}</p> }
            </li>
          }
        </ol>
        @if (hasMedication()) { <p class="mt-3 text-xs text-slate-500">Medication tasks are reminders for the caregiver only. They are not a medication administration record.</p> }
      } @else if (loading()) {
        <p class="py-16 text-center text-sm text-slate-400" role="status">Loading…</p>
      } @else {
        <div class="wp-card mt-4 py-14 text-center text-sm text-slate-500">This care plan could not be loaded. <button type="button" class="wp-link" (click)="load()">Try again</button></div>
      }
    </section>

    @if (confirming()) {
      <app-confirm-dialog title="Archive this care plan?" message="Its tasks no longer show in visits. Tasks already recorded stay in the visits, and you can reactivate the plan later."
        confirmLabel="Archive" (confirmed)="setStatus('Archived')" (cancelled)="confirming.set(false)" />
    }
  `,
})
export class CarePlanDetail {
  private readonly service = inject(CareOperationsService);
  private readonly toast = inject(ToastService);
  private readonly id = Number(inject(ActivatedRoute).snapshot.paramMap.get('id'));

  readonly canWrite = computed(() => this.service.canWrite('carePlans'));
  readonly plan = signal<CarePlan | null>(null);
  readonly hasMedication = computed(() => !!this.plan()?.tasks.some((t) => t.category === 'Medication'));
  readonly loading = signal(true);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly confirming = signal(false);
  readonly category = careCategoryLabel;
  readonly time = careTimeLabel;
  readonly days = daysText;
  readonly utc = smartUtc;

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.service.carePlan(this.id).subscribe({
      next: (p) => {
        this.plan.set(p);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.error.set(err.message || 'Could not load the care plan.');
        this.loading.set(false);
      },
    });
  }

  setStatus(status: 'Active' | 'Archived'): void {
    this.confirming.set(false);
    this.busy.set(true);
    this.error.set('');
    this.service.setCarePlanStatus(this.id, status).subscribe({
      next: (p) => {
        this.busy.set(false);
        this.plan.set(p);
        this.toast.success(status === 'Active' ? 'The care plan is active again.' : 'Care plan archived.');
      },
      error: (err: Error) => {
        this.busy.set(false);
        this.error.set(err.message || 'Could not change the care plan.');
      },
    });
  }
}

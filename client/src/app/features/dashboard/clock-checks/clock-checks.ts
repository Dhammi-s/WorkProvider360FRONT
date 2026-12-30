/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ClockCheck, ClockCheckFilter, clockCheckText, distanceText } from '../../../core/models/care-operations.model';
import { Office } from '../../../core/models/office.model';
import { smartUtc } from '../../../core/models/smart-scheduler.model';
import { AuthService } from '../../../core/services/auth.service';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { OfficeService } from '../../../core/services/office.service';
import { ToastService } from '../../../core/services/toast.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { Paginator } from '../../../shared/ui/paginator/paginator';

/** Scheduling ▸ Clock checks: clock times the office should look at (too far away, offline, refused). */
@Component({
  selector: 'app-clock-checks',
  imports: [DatePipe, FormsModule, RouterLink, Alert, Paginator],
  templateUrl: './clock-checks.html',
})
export class ClockChecks {
  private readonly service = inject(CareOperationsService);
  private readonly toast = inject(ToastService);

  readonly canWrite = computed(() => this.service.canWrite('clockChecks'));
  readonly locationCheckOff = computed(() => this.service.access()?.locationCheckEnabled === false);
  readonly offices = signal<Office[]>([]);
  readonly items = signal<ClockCheck[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly status = signal<ClockCheckFilter>('Open');
  readonly officeId = signal('');

  readonly reviewing = signal<ClockCheck | null>(null);
  readonly note = signal('');
  readonly dialogError = signal('');
  readonly busy = signal(false);

  readonly resultText = clockCheckText;
  readonly distance = distanceText;
  readonly utc = smartUtc;
  private request = 0;

  constructor() {
    const offices = inject(OfficeService);
    if (inject(AuthService).roleName() === 'SuperAdmin') offices.list().subscribe({ next: (o) => this.offices.set(o), error: () => {} });
    this.load();
  }

  load(): void {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    this.service
      .clockChecks({ status: this.status(), officeId: this.officeId(), page: this.page(), pageSize: this.pageSize() })
      .subscribe({
        next: (r) => {
          if (request !== this.request) return;
          this.items.set(r.items);
          this.total.set(r.total);
          this.loading.set(false);
        },
        error: (err: Error) => {
          if (request !== this.request) return;
          this.items.set([]);
          this.total.set(0);
          this.error.set(err.message || 'Could not load the clock checks.');
          this.loading.set(false);
        },
      });
  }

  applyFilters(): void {
    this.page.set(1);
    this.load();
  }

  open(c: ClockCheck): boolean {
    return c.needsReview && !c.reviewedOn;
  }

  resultClass(c: ClockCheck): string {
    switch (c.result) {
      case 'Inside':
        return 'bg-emerald-50 text-emerald-700';
      case 'Outside':
      case 'Refused':
        return 'bg-red-50 text-red-700';
      default:
        return 'bg-amber-50 text-amber-700';
    }
  }

  startReview(c: ClockCheck): void {
    this.note.set('');
    this.dialogError.set('');
    this.reviewing.set(c);
  }

  review(): void {
    const c = this.reviewing();
    if (!c || this.busy()) return;
    this.busy.set(true);
    this.dialogError.set('');
    this.service.reviewClockCheck(c.checkId, this.note().trim() || null).subscribe({
      next: () => {
        this.busy.set(false);
        this.reviewing.set(null);
        this.toast.success('Marked as reviewed.');
        // The last row of a later page is gone: go one page back.
        if (this.status() === 'Open' && this.items().length === 1 && this.page() > 1) this.page.update((p) => p - 1);
        this.load();
      },
      error: (err: Error) => {
        this.busy.set(false);
        this.dialogError.set(err.message || 'Could not save the review.');
      },
    });
  }
}

/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MILEAGE_STATUS_CLASS, MileageEntry, MileageStatus, unitShort } from '../../../core/models/care-operations.model';
import { Office } from '../../../core/models/office.model';
import { smartUtc } from '../../../core/models/smart-scheduler.model';
import { UserDto } from '../../../core/models/user.model';
import { AuthService } from '../../../core/services/auth.service';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { OfficeService } from '../../../core/services/office.service';
import { ToastService } from '../../../core/services/toast.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { Paginator } from '../../../shared/ui/paginator/paginator';

/** Billing & Finance ▸ Mileage: the office approves or rejects trips. */
@Component({
  selector: 'app-mileage',
  imports: [CurrencyPipe, DatePipe, DecimalPipe, FormsModule, Alert, Paginator],
  templateUrl: './mileage.html',
})
export class Mileage {
  private readonly service = inject(CareOperationsService);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);

  readonly canWrite = computed(() => this.service.canWrite('mileage'));
  readonly statusClass = MILEAGE_STATUS_CLASS;
  readonly unit = unitShort;
  readonly utc = smartUtc;

  readonly offices = signal<Office[]>([]);
  readonly people = signal<UserDto[]>([]);
  readonly items = signal<MileageEntry[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly loading = signal(true);
  readonly error = signal('');

  readonly status = signal<MileageStatus | ''>('Pending');
  readonly userId = signal<number | null>(null);
  readonly from = signal('');
  readonly to = signal('');
  readonly officeId = signal('');

  readonly deciding = signal<{ row: MileageEntry; approve: boolean } | null>(null);
  readonly note = signal('');
  readonly dialogError = signal('');
  readonly busy = signal(false);
  private request = 0;

  constructor() {
    const offices = inject(OfficeService);
    if (this.auth.roleName() === 'SuperAdmin') offices.list().subscribe({ next: (o) => this.offices.set(o), error: () => {} });
    this.service.staff().subscribe({ next: (u) => this.people.set(u), error: () => {} });
    this.load();
  }

  load(): void {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    this.service
      .mileage({
        status: this.status(),
        userId: this.userId(),
        from: this.from(),
        to: this.to(),
        officeId: this.officeId(),
        page: this.page(),
        pageSize: this.pageSize(),
      })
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
          this.error.set(err.message || 'Could not load the trips.');
          this.loading.set(false);
        },
      });
  }

  applyFilters(): void {
    this.page.set(1);
    this.load();
  }

  isOwn(m: MileageEntry): boolean {
    return m.userId === this.auth.user()?.userId;
  }

  decide(row: MileageEntry, approve: boolean): void {
    this.note.set('');
    this.dialogError.set('');
    this.deciding.set({ row, approve });
  }

  submit(): void {
    const d = this.deciding();
    if (!d || this.busy()) return;
    const note = this.note().trim() || null;
    this.dialogError.set('');
    if (!d.approve && !note) return this.dialogError.set('Write why the trip is rejected.');
    this.busy.set(true);
    this.service.decideMileage(d.row.mileageId, d.approve, note).subscribe({
      next: () => {
        this.busy.set(false);
        this.deciding.set(null);
        this.toast.success(d.approve ? 'Trip approved.' : 'Trip rejected.');
        if (this.status() === 'Pending' && this.items().length === 1 && this.page() > 1) this.page.update((p) => p - 1);
        this.load();
      },
      error: (err: Error) => {
        this.busy.set(false);
        this.dialogError.set(err.message || 'Could not save the decision.');
      },
    });
  }
}

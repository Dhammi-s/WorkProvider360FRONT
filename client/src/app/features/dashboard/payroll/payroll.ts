/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PayrollExport, PayrollFormat, PayrollPeriod, PayrollPreview, PayrollRow, periodProblem, unitShort } from '../../../core/models/care-operations.model';
import { Office } from '../../../core/models/office.model';
import { addDaysDateOnly, localDateOnly } from '../../../core/models/scheduler.model';
import { smartUtc } from '../../../core/models/smart-scheduler.model';
import { AuthService } from '../../../core/services/auth.service';
import { saveFileResponse } from '../../../core/services/billing-http';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { OfficeService } from '../../../core/services/office.service';
import { ToastService } from '../../../core/services/toast.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { fileErrorMessage } from '../../../shared/util/file.util';

type QuickPeriod = 'lastWeek' | 'lastTwoWeeks' | 'thisMonth' | 'lastMonth';

/** Billing & Finance ▸ Payroll: hours, pay and mileage of a period, and the CSV file for a payroll company. */
@Component({
  selector: 'app-payroll',
  imports: [CurrencyPipe, DatePipe, DecimalPipe, FormsModule, Alert],
  templateUrl: './payroll.html',
})
export class Payroll {
  private readonly service = inject(CareOperationsService);
  private readonly toast = inject(ToastService);

  readonly canWrite = computed(() => this.service.canWrite('payroll'));
  readonly unit = unitShort;
  readonly utc = smartUtc;
  readonly quick: { id: QuickPeriod; label: string }[] = [
    { id: 'lastWeek', label: 'Last week' },
    { id: 'lastTwoWeeks', label: 'Last 2 weeks' },
    { id: 'thisMonth', label: 'This month' },
    { id: 'lastMonth', label: 'Last month' },
  ];

  readonly offices = signal<Office[]>([]);
  readonly from = signal('');
  readonly to = signal('');
  readonly approvedOnly = signal(true);
  readonly officeId = signal('');
  readonly problem = computed(() => periodProblem(this.from(), this.to()));

  readonly preview = signal<PayrollPreview | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  readonly format = signal<PayrollFormat>('Summary');
  readonly exporting = signal(false);
  readonly exports = signal<PayrollExport[]>([]);
  readonly exportsError = signal('');

  // Inline edit of the payroll id.
  readonly editing = signal<number | null>(null);
  readonly payrollId = signal('');
  readonly savingId = signal(false);
  readonly idError = signal('');
  private request = 0;

  constructor() {
    const offices = inject(OfficeService);
    if (inject(AuthService).roleName() === 'SuperAdmin') offices.list().subscribe({ next: (o) => this.offices.set(o), error: () => {} });
    this.pick('lastWeek');
    this.loadExports();
  }

  pick(period: QuickPeriod): void {
    const today = localDateOnly();
    const monthStart = `${today.slice(0, 8)}01`;
    if (period === 'thisMonth') {
      this.from.set(monthStart);
      this.to.set(today);
    } else if (period === 'lastMonth') {
      const end = addDaysDateOnly(monthStart, -1);
      this.from.set(`${end.slice(0, 8)}01`);
      this.to.set(end);
    } else {
      // Weeks run from Monday to Sunday.
      const sinceMonday = (new Date().getDay() + 6) % 7;
      const end = addDaysDateOnly(today, -sinceMonday - 1);
      this.from.set(addDaysDateOnly(end, period === 'lastWeek' ? -6 : -13));
      this.to.set(end);
    }
    this.load();
  }

  private period(): PayrollPeriod {
    return { from: this.from(), to: this.to(), approvedOnly: this.approvedOnly(), officeId: this.officeId() || null };
  }

  load(): void {
    const request = ++this.request;
    this.editing.set(null);
    this.error.set('');
    if (this.problem()) {
      this.preview.set(null);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.service.payrollPreview(this.period()).subscribe({
      next: (p) => {
        if (request !== this.request) return;
        this.preview.set(p);
        this.loading.set(false);
      },
      error: (err: Error) => {
        if (request !== this.request) return;
        this.preview.set(null);
        this.error.set(err.message || 'Could not load the payroll.');
        this.loading.set(false);
      },
    });
  }

  loadExports(): void {
    this.exportsError.set('');
    this.service.payrollExports().subscribe({
      next: (list) => this.exports.set(list),
      error: (err: Error) => this.exportsError.set(err.message || 'Could not load the last exports.'),
    });
  }

  // ------------------------------------------------------------------ payroll id

  editId(row: PayrollRow): void {
    this.payrollId.set(row.payrollId ?? '');
    this.idError.set('');
    this.editing.set(row.userId);
  }

  saveId(row: PayrollRow): void {
    if (this.savingId()) return;
    this.savingId.set(true);
    this.idError.set('');
    this.service.setPayrollId(row.userId, this.payrollId().trim() || null).subscribe({
      next: () => {
        this.savingId.set(false);
        this.toast.success('Payroll ID saved.');
        this.load(); // the warnings may change too
      },
      error: (err: Error) => {
        this.savingId.set(false);
        this.idError.set(err.message || 'Could not save the payroll ID.');
      },
    });
  }

  // ------------------------------------------------------------------ export

  export(): void {
    if (this.exporting() || this.problem()) return;
    const period = this.period();
    this.exporting.set(true);
    this.service.exportPayroll(period, this.format()).subscribe({
      next: (res) => {
        this.exporting.set(false);
        saveFileResponse(res, `payroll-${this.format().toLowerCase()}-${period.from}-${period.to}.csv`);
        this.loadExports();
      },
      error: (err: unknown) => {
        this.exporting.set(false);
        fileErrorMessage(err, 'The file could not be made. Try again.').then((m) => this.toast.error(m));
      },
    });
  }
}

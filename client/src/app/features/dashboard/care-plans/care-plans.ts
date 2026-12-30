/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CarePlanRow, CarePlanStatus } from '../../../core/models/care-operations.model';
import { Office } from '../../../core/models/office.model';
import { smartUtc } from '../../../core/models/smart-scheduler.model';
import { AuthService } from '../../../core/services/auth.service';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { OfficeService } from '../../../core/services/office.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { Paginator } from '../../../shared/ui/paginator/paginator';

/** Clients & Care ▸ Care plans: every client's task list for visits. */
@Component({
  selector: 'app-care-plans',
  imports: [DatePipe, FormsModule, RouterLink, Alert, Paginator],
  templateUrl: './care-plans.html',
})
export class CarePlans implements OnDestroy {
  private readonly service = inject(CareOperationsService);

  readonly canWrite = computed(() => this.service.canWrite('carePlans'));
  readonly utc = smartUtc;
  readonly offices = signal<Office[]>([]);
  readonly items = signal<CarePlanRow[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly loading = signal(true);
  readonly error = signal('');

  readonly search = signal('');
  readonly status = signal<CarePlanStatus | ''>('Active');
  readonly officeId = signal('');

  private timer?: ReturnType<typeof setTimeout>;
  private request = 0;

  constructor() {
    const offices = inject(OfficeService);
    if (inject(AuthService).roleName() === 'SuperAdmin') offices.list().subscribe({ next: (o) => this.offices.set(o), error: () => {} });
    this.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  load(): void {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    this.service
      .carePlans({ search: this.search().trim(), status: this.status(), officeId: this.officeId(), page: this.page(), pageSize: this.pageSize() })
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
          this.error.set(err.message || 'Could not load the care plans.');
          this.loading.set(false);
        },
      });
  }

  applyFilters(): void {
    clearTimeout(this.timer);
    this.page.set(1);
    this.load();
  }

  onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.applyFilters(), 300);
  }
}

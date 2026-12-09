/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  SAFETY_CATEGORIES,
  SAFETY_VERIFICATIONS,
  SafetyCategory,
  SafetyIncident,
  SafetyVerification,
  categoryLabel,
  safetyUtc,
  verificationClass,
  verificationLabel,
} from '../../../../core/models/safety.model';
import { SafetyService } from '../../../../core/services/safety.service';
import { Alert } from '../../../../shared/ui/alert/alert';
import { Paginator } from '../../../../shared/ui/paginator/paginator';
import { SafetyBlocked, SafetyDisclaimer, safetyBlockedMessage } from '../safety-ui';

/** Local 'yyyy-MM-dd' (start or end of that day) → UTC ISO string for the API. */
function dayToUtc(day: string, endOfDay: boolean): string | undefined {
  if (!day) return undefined;
  const [y, m, d] = day.split('-').map(Number);
  const local = endOfDay ? new Date(y, m - 1, d, 23, 59, 59) : new Date(y, m - 1, d, 0, 0, 0);
  return local.toISOString();
}

/** Safety ▸ Incidents: every alert and report the sources returned near monitored visits. */
@Component({
  selector: 'app-safety-incidents',
  imports: [DatePipe, FormsModule, Alert, Paginator, SafetyDisclaimer, SafetyBlocked],
  templateUrl: './safety-incidents.html',
})
export class SafetyIncidents {
  private readonly safety = inject(SafetyService);

  readonly blocked = signal('');
  readonly showSettingsLink = signal(false);
  readonly items = signal<SafetyIncident[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(25);
  readonly loading = signal(true);
  readonly error = signal('');

  readonly verification = signal<SafetyVerification | ''>('');
  readonly category = signal<SafetyCategory | ''>('');
  readonly from = signal('');
  readonly to = signal('');
  readonly expanded = signal<number | null>(null);

  readonly verifications = SAFETY_VERIFICATIONS;
  readonly categories = SAFETY_CATEGORIES;
  readonly utc = safetyUtc;
  readonly verificationLabel = verificationLabel;
  readonly verificationClass = verificationClass;
  readonly categoryLabel = categoryLabel;

  constructor() {
    this.safety.loadAccess().subscribe((a) => {
      const msg = safetyBlockedMessage(a);
      if (msg) {
        this.blocked.set(msg);
        this.showSettingsLink.set(!!a?.entitled && a.canView && !a.monitoringEnabled);
        this.loading.set(false);
        return;
      }
      this.load();
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.safety
      .incidents({
        verification: this.verification(),
        category: this.category(),
        from: dayToUtc(this.from(), false),
        to: dayToUtc(this.to(), true),
        page: this.page(),
        pageSize: this.pageSize(),
      })
      .subscribe({
        next: (r) => {
          this.items.set(r.items);
          this.total.set(r.total);
          this.loading.set(false);
        },
        error: (err: Error) => {
          this.error.set(err.message || 'Could not load incidents.');
          this.loading.set(false);
        },
      });
  }

  applyFilters(): void {
    this.page.set(1);
    this.load();
  }

  onPage(p: number): void {
    this.page.set(p);
    this.load();
  }

  onPageSize(n: number): void {
    this.pageSize.set(n);
    this.applyFilters();
  }

  toggle(id: number): void {
    this.expanded.set(this.expanded() === id ? null : id);
  }
}

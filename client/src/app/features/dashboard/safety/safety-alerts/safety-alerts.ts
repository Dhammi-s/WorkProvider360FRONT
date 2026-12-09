/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  SafetyAlert,
  SafetyAlertStatus,
  alertStatusClass,
  categoryLabel,
  safetyUtc,
  verificationClass,
  verificationLabel,
} from '../../../../core/models/safety.model';
import { SafetyService } from '../../../../core/services/safety.service';
import { Alert } from '../../../../shared/ui/alert/alert';
import { Paginator } from '../../../../shared/ui/paginator/paginator';
import { SafetyAlertAction, SafetyAlertActionDialog } from '../safety-alert-action-dialog';
import { SafetyBlocked, SafetyDisclaimer, safetyBlockedMessage } from '../safety-ui';

/** Safety ▸ Alerts: Open / Acknowledged / Dismissed with acknowledge and dismiss. */
@Component({
  selector: 'app-safety-alerts',
  imports: [DatePipe, RouterLink, Alert, Paginator, SafetyDisclaimer, SafetyBlocked, SafetyAlertActionDialog],
  templateUrl: './safety-alerts.html',
})
export class SafetyAlerts {
  private readonly safety = inject(SafetyService);

  readonly blocked = signal('');
  readonly showSettingsLink = signal(false);
  readonly items = signal<SafetyAlert[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(25);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly status = signal<SafetyAlertStatus>('Open');
  readonly acting = signal<{ alert: SafetyAlert; action: SafetyAlertAction } | null>(null);

  readonly tabs: { value: SafetyAlertStatus; label: string }[] = [
    { value: 'Open', label: 'Open' },
    { value: 'Acknowledged', label: 'Acknowledged' },
    { value: 'Dismissed', label: 'Dismissed' },
  ];

  readonly canAct = computed(() => !!this.safety.access()?.canView);

  readonly utc = safetyUtc;
  readonly verificationLabel = verificationLabel;
  readonly verificationClass = verificationClass;
  readonly categoryLabel = categoryLabel;
  readonly statusClass = alertStatusClass;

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
    this.safety.alerts({ status: this.status(), page: this.page(), pageSize: this.pageSize() }).subscribe({
      next: (r) => {
        this.items.set(r.items);
        this.total.set(r.total);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.error.set(err.message || 'Could not load safety alerts.');
        this.loading.set(false);
      },
    });
  }

  setStatus(s: SafetyAlertStatus): void {
    if (this.status() === s) return;
    this.status.set(s);
    this.page.set(1);
    this.load();
  }

  onPage(p: number): void {
    this.page.set(p);
    this.load();
  }

  onPageSize(n: number): void {
    this.pageSize.set(n);
    this.page.set(1);
    this.load();
  }

  open(alert: SafetyAlert, action: SafetyAlertAction): void {
    this.acting.set({ alert, action });
  }

  onDone(): void {
    this.acting.set(null);
    this.load();
  }
}

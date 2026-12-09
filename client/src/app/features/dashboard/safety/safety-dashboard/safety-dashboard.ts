/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  SAFETY_DENSITY_UNAVAILABLE,
  SafetyAlert,
  SafetyDashboard,
  SafetySession,
  alertStatusClass,
  categoryLabel,
  locationSourceLabel,
  safetyUtc,
  sessionStatusClass,
  sessionStatusLabel,
  verificationClass,
  verificationLabel,
} from '../../../../core/models/safety.model';
import { SafetyService } from '../../../../core/services/safety.service';
import { Alert } from '../../../../shared/ui/alert/alert';
import { StatCard } from '../../../../shared/ui/stat-card/stat-card';
import { SafetyBlocked, SafetyDisclaimer, safetyBlockedMessage } from '../safety-ui';

/** Safety ▸ Dashboard: counts, monitored visits, latest open alerts, source status. Refreshes every 60 s. */
@Component({
  selector: 'app-safety-dashboard',
  imports: [DatePipe, RouterLink, Alert, StatCard, SafetyDisclaimer, SafetyBlocked],
  templateUrl: './safety-dashboard.html',
})
export class SafetyDashboardPage {
  private readonly safety = inject(SafetyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly blocked = signal('');
  readonly showSettingsLink = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly data = signal<SafetyDashboard | null>(null);
  readonly sessions = signal<SafetySession[]>([]);
  readonly alerts = signal<SafetyAlert[]>([]);
  readonly refreshedOn = signal<Date | null>(null);

  readonly densityUnavailable = SAFETY_DENSITY_UNAVAILABLE;
  readonly utc = safetyUtc;
  readonly verificationLabel = verificationLabel;
  readonly verificationClass = verificationClass;
  readonly categoryLabel = categoryLabel;
  readonly statusLabel = sessionStatusLabel;
  readonly statusClass = sessionStatusClass;
  readonly alertStatusClass = alertStatusClass;
  readonly sourceLabel = locationSourceLabel;

  readonly icons = {
    active: 'M12 3l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-3zM9 12l2 2 4-4',
    noLocation: 'M17.7 16.7L13.4 21a2 2 0 01-2.8 0l-4.3-4.3a8 8 0 1111.4 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z',
    open: 'M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0',
    day: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  };

  private timer: ReturnType<typeof setInterval> | null = null;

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
      this.timer = setInterval(() => this.load(true), 60_000);
    });
    this.destroyRef.onDestroy(() => {
      if (this.timer) clearInterval(this.timer);
    });
  }

  load(quiet = false): void {
    if (!quiet) this.loading.set(true);
    this.safety.dashboard().subscribe({
      next: (d) => {
        this.data.set(d);
        this.error.set('');
        this.loading.set(false);
        this.refreshedOn.set(new Date());
      },
      error: (err: Error) => {
        this.error.set(err.message || 'Could not load the safety dashboard.');
        this.loading.set(false);
      },
    });
    this.safety.activeSessions().subscribe({ next: (s) => this.sessions.set(s), error: () => {} });
    this.safety.alerts({ status: 'Open', page: 1, pageSize: 5 }).subscribe({ next: (r) => this.alerts.set(r.items), error: () => {} });
  }

  outcomeClass(outcome: string | null): string {
    switch (outcome) {
      case 'Ok':
      case 'Empty':
        return 'text-emerald-700';
      case 'Failed':
      case 'RateLimited':
        return 'text-red-700';
      case 'Unavailable':
      case 'NotCovered':
        return 'text-amber-700';
      default:
        return 'text-slate-500';
    }
  }
}

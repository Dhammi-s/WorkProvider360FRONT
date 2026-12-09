/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  SAFETY_DENSITY_UNAVAILABLE,
  SafetySessionDetail,
  alertStatusClass,
  categoryLabel,
  formatDistance,
  locationSourceLabel,
  safetyUtc,
  sessionStatusClass,
  sessionStatusLabel,
  verificationClass,
  verificationLabel,
} from '../../../../core/models/safety.model';
import { SafetyService } from '../../../../core/services/safety.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Alert } from '../../../../shared/ui/alert/alert';
import { SafetyBlocked, SafetyDisclaimer, safetyBlockedMessage } from '../safety-ui';

const END_REASONS: Record<string, string> = {
  ClockedOut: 'Caregiver clocked out',
  ManualStop: 'Stopped by the office',
  MaxDuration: 'Visit ran past the maximum monitoring time',
  EntryDeleted: 'Time entry was removed',
};

/** Safety ▸ Monitored visit: the session, nearby incidents, its alerts, Stop / Resume monitoring. */
@Component({
  selector: 'app-safety-session-detail',
  imports: [DatePipe, RouterLink, Alert, SafetyDisclaimer, SafetyBlocked],
  templateUrl: './safety-session-detail.html',
})
export class SafetySessionDetailPage {
  private readonly safety = inject(SafetyService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  sessionId = Number(this.route.snapshot.paramMap.get('id'));
  readonly blocked = signal('');
  readonly showSettingsLink = signal(false);
  readonly detail = signal<SafetySessionDetail | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly confirmStop = signal(false);

  readonly canStop = computed(() => {
    const s = this.detail()?.session.status;
    return s === 'Active' || s === 'NoLocation' || s === 'Paused';
  });
  readonly canResume = computed(() => this.detail()?.session.status === 'Stopped');

  readonly densityUnavailable = SAFETY_DENSITY_UNAVAILABLE;
  readonly utc = safetyUtc;
  readonly verificationLabel = verificationLabel;
  readonly verificationClass = verificationClass;
  readonly categoryLabel = categoryLabel;
  readonly alertStatusClass = alertStatusClass;
  readonly statusLabel = sessionStatusLabel;
  readonly statusClass = sessionStatusClass;
  readonly sourceLabel = locationSourceLabel;
  readonly distance = formatDistance;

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

  endReason(r: string | null): string {
    return r ? (END_REASONS[r] ?? r) : '';
  }

  load(): void {
    if (!Number.isFinite(this.sessionId) || this.sessionId <= 0) {
      this.error.set('Monitored visit not found.');
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.safety.session(this.sessionId).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.error.set(err.message || 'Could not load the monitored visit.');
        this.loading.set(false);
      },
    });
  }

  stop(): void {
    this.busy.set(true);
    this.safety.stopSession(this.sessionId).subscribe({
      next: () => {
        this.busy.set(false);
        this.confirmStop.set(false);
        this.toast.success('Monitoring stopped for this visit.');
        this.load();
      },
      error: (err: Error) => {
        this.busy.set(false);
        this.confirmStop.set(false);
        this.toast.error(err.message || 'Could not stop monitoring.');
      },
    });
  }

  resume(): void {
    const d = this.detail();
    if (!d) return;
    this.busy.set(true);
    this.safety.startSession(d.session.scheduleId).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.toast.success('Monitoring resumed. The first check runs within a minute or two.');
        if (r.sessionId && r.sessionId !== this.sessionId) {
          this.sessionId = r.sessionId;
          this.router.navigate(['/dashboard/safety/sessions', r.sessionId], { replaceUrl: true });
        }
        this.load();
      },
      error: (err: Error) => {
        this.busy.set(false);
        this.toast.error(err.message || 'Could not resume monitoring.');
      },
    });
  }
}

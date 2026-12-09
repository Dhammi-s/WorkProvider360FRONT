/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  SafetyAlertDetail,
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
import { Alert } from '../../../../shared/ui/alert/alert';
import { SafetyAlertAction, SafetyAlertActionDialog } from '../safety-alert-action-dialog';
import { SafetyBlocked, SafetyDisclaimer, safetyBlockedMessage } from '../safety-ui';

/** Safety ▸ Alert detail: the alert, the incident behind it, the visit and who was notified. */
@Component({
  selector: 'app-safety-alert-detail',
  imports: [DatePipe, RouterLink, Alert, SafetyDisclaimer, SafetyBlocked, SafetyAlertActionDialog],
  templateUrl: './safety-alert-detail.html',
})
export class SafetyAlertDetailPage {
  private readonly safety = inject(SafetyService);
  private readonly route = inject(ActivatedRoute);

  readonly alertId = Number(this.route.snapshot.paramMap.get('id'));
  readonly blocked = signal('');
  readonly showSettingsLink = signal(false);
  readonly detail = signal<SafetyAlertDetail | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly acting = signal<SafetyAlertAction | null>(null);

  readonly canAct = computed(() => !!this.safety.access()?.canView && this.detail()?.alert.status === 'Open');

  readonly utc = safetyUtc;
  readonly verificationLabel = verificationLabel;
  readonly verificationClass = verificationClass;
  readonly categoryLabel = categoryLabel;
  readonly alertStatusClass = alertStatusClass;
  readonly sessionStatusLabel = sessionStatusLabel;
  readonly sessionStatusClass = sessionStatusClass;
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

  load(): void {
    if (!Number.isFinite(this.alertId) || this.alertId <= 0) {
      this.error.set('Alert not found.');
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.safety.alert(this.alertId).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.error.set(err.message || 'Could not load the alert.');
        this.loading.set(false);
      },
    });
  }

  onDone(): void {
    this.acting.set(null);
    this.load();
  }
}

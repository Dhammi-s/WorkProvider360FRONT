/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SafetyService } from '../../../../core/services/safety.service';

/** Overview card: open safety alerts (ADR-0011). Home shows it only when Safety is allowed. */
@Component({
  selector: 'app-home-safety-alerts',
  imports: [RouterLink],
  template: `
    <div class="wp-card mt-4">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 class="text-base font-bold text-slate-900">Open safety alerts</h2>
          <p class="text-xs text-slate-500">
            Public alerts near visits in progress
            @if (active() != null) { · {{ active() }} visit{{ active() === 1 ? '' : 's' }} monitored now }
          </p>
        </div>
        <span class="text-3xl font-extrabold tracking-tight" [class]="open() ? 'text-red-600' : 'text-slate-300'">{{ open() ?? '—' }}</span>
      </div>
      <div class="mt-3 flex items-center justify-between gap-3">
        <a routerLink="/dashboard/safety/alerts" class="wp-link text-sm">Review safety alerts</a>
        <a routerLink="/dashboard/safety" class="text-xs font-semibold text-slate-500 hover:text-brand-700">Safety dashboard</a>
      </div>
    </div>
  `,
})
export class HomeSafetyAlerts {
  private readonly safety = inject(SafetyService);

  readonly open = signal<number | null>(null);
  readonly active = signal<number | null>(null);

  constructor() {
    this.safety.dashboard().subscribe({
      next: (d) => {
        this.open.set(d.openAlerts);
        this.active.set(d.activeSessions);
      },
      error: () => {},
    });
  }
}

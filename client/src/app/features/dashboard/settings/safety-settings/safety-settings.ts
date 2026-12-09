/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorLines } from '../../../../core/models/api-response.model';
import {
  SAFETY_DENSITY_UNAVAILABLE,
  SAFETY_DISCLAIMER,
  SAFETY_WEATHER_SEVERITIES,
  SafetyAccessLevel,
  SafetyProvider,
  SafetySettings,
  SafetySettingsUpdate,
  safetyUtc,
} from '../../../../core/models/safety.model';
import { SafetyService } from '../../../../core/services/safety.service';
import { ToastService } from '../../../../core/services/toast.service';

/** Numeric settings and their allowed ranges (LLD §1.2 CHECK constraints). */
const LIMITS = {
  radiusMeters: { min: 100, max: 5000, integer: true, label: 'Watch radius' },
  intervalMinutes: { min: 5, max: 120, integer: true, label: 'Check interval' },
  minEarthquakeMagnitude: { min: 2.5, max: 9.9, integer: false, label: 'Minimum earthquake magnitude' },
  earthquakeRadiusKm: { min: 1, max: 300, integer: true, label: 'Earthquake radius' },
  incidentRetentionDays: { min: 30, max: 3650, integer: true, label: 'Incident retention' },
  logRetentionDays: { min: 7, max: 365, integer: true, label: 'Check log retention' },
  densityRetentionDays: { min: 7, max: 3650, integer: true, label: 'Density retention' },
} as const;
type LimitKey = keyof typeof LIMITS;

/**
 * Settings ▸ Safety (ADR-0011): switches, radius / interval / thresholds, notifications,
 * retention, sources and role access. Editable with canManage; read-only otherwise.
 * Stays reachable when monitoring is switched off so it can be turned back on.
 */
@Component({
  selector: 'app-safety-settings',
  imports: [FormsModule, DatePipe],
  templateUrl: './safety-settings.html',
})
export class SafetySettingsCard {
  private readonly safety = inject(SafetyService);
  private readonly toast = inject(ToastService);

  readonly access = this.safety.access;
  readonly canEdit = computed(() => !!this.access()?.canManage);
  readonly canManageAccess = computed(() => !!this.access()?.canManageAccess);
  readonly isSuperAdmin = computed(() => !!this.access()?.isSuperAdmin);

  readonly levels: SafetyAccessLevel[] = ['None', 'Read', 'Write'];
  readonly severities = SAFETY_WEATHER_SEVERITIES;
  readonly limits = LIMITS;
  readonly disclaimer = SAFETY_DISCLAIMER;
  readonly densityUnavailable = SAFETY_DENSITY_UNAVAILABLE;
  readonly utc = safetyUtc;

  readonly settings = signal<SafetySettings | null>(null);
  readonly form = signal<SafetySettingsUpdate | null>(null);
  readonly adminAccess = signal<SafetyAccessLevel>('None');
  readonly managerAccess = signal<SafetyAccessLevel>('None');
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly saving = signal(false);
  readonly savingAccess = signal(false);
  readonly providerBusy = signal<string | null>(null);

  readonly incidentProviders = computed(() => (this.settings()?.providers ?? []).filter((p) => p.capability !== 'Density'));
  readonly densityProviders = computed(() => (this.settings()?.providers ?? []).filter((p) => p.capability === 'Density'));

  readonly dirty = computed(() => {
    const s = this.settings();
    const f = this.form();
    return !!s && !!f && JSON.stringify(pickScalars(s)) !== JSON.stringify(f);
  });

  readonly accessDirty = computed(() => {
    const s = this.settings();
    return !!s && (s.adminAccess !== this.adminAccess() || s.managerAccess !== this.managerAccess());
  });

  readonly errors = computed(() => {
    const f = this.form();
    if (!f) return [] as string[];
    const out: string[] = [];
    for (const key of Object.keys(LIMITS) as LimitKey[]) {
      const raw = f[key] as unknown;
      const v = Number(raw);
      const r = LIMITS[key];
      const bad = raw === '' || raw == null || !Number.isFinite(v) || v < r.min || v > r.max || (r.integer && !Number.isInteger(v));
      if (bad) out.push(`${r.label} must be ${r.integer ? 'a whole number' : 'a number'} from ${r.min} to ${r.max.toLocaleString()}.`);
    }
    return out;
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.safety.getSettings().subscribe({
      next: (s) => {
        this.apply(s);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(apiErrorLines(err, 'Could not load the safety settings.').message);
        this.loading.set(false);
      },
    });
  }

  private apply(s: SafetySettings): void {
    this.settings.set(s);
    this.form.set(pickScalars(s));
    this.adminAccess.set(s.adminAccess);
    this.managerAccess.set(s.managerAccess);
  }

  patch(change: Partial<SafetySettingsUpdate>): void {
    const f = this.form();
    if (f) this.form.set({ ...f, ...change });
  }

  reset(): void {
    const s = this.settings();
    if (s) this.form.set(pickScalars(s));
  }

  save(): void {
    const f = this.form();
    if (!f || !this.canEdit()) return;
    if (this.errors().length) {
      this.toast.error(this.errors()[0]);
      return;
    }
    const body: SafetySettingsUpdate = {
      ...f,
      radiusMeters: Number(f.radiusMeters),
      intervalMinutes: Number(f.intervalMinutes),
      minEarthquakeMagnitude: Math.round(Number(f.minEarthquakeMagnitude) * 10) / 10,
      earthquakeRadiusKm: Number(f.earthquakeRadiusKm),
      incidentRetentionDays: Number(f.incidentRetentionDays),
      logRetentionDays: Number(f.logRetentionDays),
      densityRetentionDays: Number(f.densityRetentionDays),
    };
    this.saving.set(true);
    this.safety.updateSettings(body).subscribe({
      next: (s) => {
        this.apply(s);
        this.saving.set(false);
        this.toast.success('Safety settings saved.');
        // Monitoring on/off changes the sidebar and home card.
        this.safety.loadAccess(true).subscribe();
      },
      error: (err) => {
        this.saving.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not save the safety settings.');
        this.toast.error([message, ...errors].filter(Boolean).join(' '));
      },
    });
  }

  saveAccess(): void {
    const s = this.settings();
    if (!s || !this.canManageAccess()) return;
    const body: { adminAccess?: SafetyAccessLevel; managerAccess?: SafetyAccessLevel } = {};
    if (this.isSuperAdmin() && this.adminAccess() !== s.adminAccess) body.adminAccess = this.adminAccess();
    if (this.managerAccess() !== s.managerAccess) body.managerAccess = this.managerAccess();
    if (!body.adminAccess && !body.managerAccess) return;
    this.savingAccess.set(true);
    this.safety.updateAccess(body).subscribe({
      next: () => {
        this.savingAccess.set(false);
        this.settings.set({ ...s, adminAccess: body.adminAccess ?? s.adminAccess, managerAccess: body.managerAccess ?? s.managerAccess });
        this.toast.success('Safety access saved.');
        this.safety.loadAccess(true).subscribe();
      },
      error: (err) => {
        this.savingAccess.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not save the safety access.');
        this.toast.error([message, ...errors].filter(Boolean).join(' '));
      },
    });
  }

  resetAccess(): void {
    const s = this.settings();
    if (!s) return;
    this.adminAccess.set(s.adminAccess);
    this.managerAccess.set(s.managerAccess);
  }

  toggleProvider(p: SafetyProvider, event: Event): void {
    const box = event.target as HTMLInputElement;
    const enabled = box.checked;
    if (!this.settings() || !this.canEdit()) {
      box.checked = !enabled;
      return;
    }
    this.providerBusy.set(p.key);
    this.safety.setProvider(p.key, enabled).subscribe({
      next: (r) => {
        this.providerBusy.set(null);
        const cur = this.settings();
        if (cur) {
          this.settings.set({ ...cur, providers: cur.providers.map((x) => (x.key === r.key ? { ...x, enabled: r.enabled } : x)) });
        }
        this.toast.success(`${p.name} ${r.enabled ? 'turned on' : 'turned off'}.`);
      },
      error: (err) => {
        this.providerBusy.set(null);
        box.checked = !enabled; // put the switch back
        this.toast.error(apiErrorLines(err, 'Could not change the source.').message);
      },
    });
  }
}

function pickScalars(s: SafetySettings): SafetySettingsUpdate {
  return {
    monitoringEnabled: s.monitoringEnabled,
    incidentMonitoringEnabled: s.incidentMonitoringEnabled,
    densityMonitoringEnabled: s.densityMonitoringEnabled,
    radiusMeters: s.radiusMeters,
    intervalMinutes: s.intervalMinutes,
    minWeatherSeverity: s.minWeatherSeverity,
    minEarthquakeMagnitude: s.minEarthquakeMagnitude,
    earthquakeRadiusKm: s.earthquakeRadiusKm,
    alertOnUnverified: s.alertOnUnverified,
    notifyCaregiver: s.notifyCaregiver,
    sendEmail: s.sendEmail,
    incidentRetentionDays: s.incidentRetentionDays,
    logRetentionDays: s.logRetentionDays,
    densityRetentionDays: s.densityRetentionDays,
  };
}

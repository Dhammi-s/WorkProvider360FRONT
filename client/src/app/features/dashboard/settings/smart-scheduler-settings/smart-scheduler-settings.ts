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
  SMART_GOALS,
  SMART_WEIGHT_KEYS,
  SmartAccessLevel,
  SmartCompliancePolicy,
  SmartOvertimePolicy,
  SmartSchedulerSettings,
  SmartSchedulerSettingsUpdate,
  SmartWeights,
  smartUtc,
} from '../../../../core/models/smart-scheduler.model';
import { SmartSchedulerService } from '../../../../core/services/smart-scheduler.service';
import { ToastService } from '../../../../core/services/toast.service';

/** Numeric settings and their allowed ranges (LLD §1.2 CHECK constraints). */
const LIMITS = {
  maxTravelKm: { min: 1, max: 200, integer: true, label: 'Maximum travel' },
  bufferMinutes: { min: 0, max: 120, integer: true, label: 'Buffer between visits' },
  maxHoursPerDay: { min: 1, max: 24, integer: false, label: 'Maximum hours per day' },
  maxHoursPerWeek: { min: 1, max: 100, integer: false, label: 'Maximum hours per week' },
  overtimeWeeklyHours: { min: 1, max: 100, integer: false, label: 'Overtime threshold' },
  maxNewVisitsPerCaregiver: { min: 1, max: 100, integer: true, label: 'New visits per caregiver' },
  defaultHorizonDays: { min: 1, max: 14, integer: true, label: 'Default plan length' },
  maxHorizonDays: { min: 1, max: 14, integer: true, label: 'Longest plan' },
  runRetentionDays: { min: 7, max: 365, integer: true, label: 'Run retention' },
} as const;
type LimitKey = keyof typeof LIMITS;

/**
 * Settings ▸ Smart Scheduler (ADR-0012): switch, default goal and weights, limits, policies,
 * Ask AI, retention and role access. Editable with canManage; read-only otherwise.
 * Stays reachable when the scheduler is switched off so it can be turned back on.
 */
@Component({
  selector: 'app-smart-scheduler-settings',
  imports: [FormsModule, DatePipe],
  templateUrl: './smart-scheduler-settings.html',
})
export class SmartSchedulerSettingsCard {
  private readonly smart = inject(SmartSchedulerService);
  private readonly toast = inject(ToastService);

  readonly access = this.smart.access;
  readonly canEdit = computed(() => !!this.access()?.canManage);
  readonly canManageAccess = computed(() => !!this.access()?.canManageAccess);
  readonly isSuperAdmin = computed(() => !!this.access()?.isSuperAdmin);

  readonly levels: SmartAccessLevel[] = ['None', 'Read', 'Write'];
  readonly goals = SMART_GOALS;
  readonly weightKeys = SMART_WEIGHT_KEYS;
  readonly overtimePolicies: { value: SmartOvertimePolicy; label: string }[] = [
    { value: 'Allow', label: 'Allow — overtime is fine (shown as a warning)' },
    { value: 'Avoid', label: 'Avoid — only when no one else can take the visit' },
    { value: 'Prohibit', label: 'Prohibit — never plan overtime' },
  ];
  readonly compliancePolicies: { value: SmartCompliancePolicy; label: string }[] = [
    { value: 'Ignore', label: 'Ignore' },
    { value: 'Warn', label: 'Warn — propose, with a warning' },
    { value: 'Block', label: 'Block — never propose' },
  ];
  readonly limits = LIMITS;
  readonly utc = smartUtc;

  readonly settings = signal<SmartSchedulerSettings | null>(null);
  readonly form = signal<SmartSchedulerSettingsUpdate | null>(null);
  readonly adminAccess = signal<SmartAccessLevel>('None');
  readonly managerAccess = signal<SmartAccessLevel>('None');
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly saving = signal(false);
  readonly savingAccess = signal(false);
  /** Server message + errors[] of the last refused save. */
  readonly serverErrors = signal<string[]>([]);

  readonly dirty = computed(() => {
    const s = this.settings();
    const f = this.form();
    return !!s && !!f && JSON.stringify(pickEditable(s)) !== JSON.stringify(f);
  });

  readonly accessDirty = computed(() => {
    const s = this.settings();
    return !!s && (s.adminAccess !== this.adminAccess() || s.managerAccess !== this.managerAccess());
  });

  readonly weightTotal = computed(() => {
    const w = this.form()?.weights;
    return w ? this.weightKeys.reduce((sum, k) => sum + (Number(w[k.key]) || 0), 0) : 0;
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
      if (bad) out.push(`${r.label} must be ${r.integer ? 'a whole number' : 'a number'} from ${r.min} to ${r.max}.`);
    }
    if (Number(f.defaultHorizonDays) > Number(f.maxHorizonDays)) out.push('The default plan length cannot be longer than the longest plan.');
    for (const k of this.weightKeys) {
      const v = Number(f.weights[k.key]);
      if (!Number.isInteger(v) || v < 0 || v > 100) out.push(`${k.label} weight must be a whole number from 0 to 100.`);
    }
    if (this.weightTotal() <= 0) out.push('At least one weight must be above 0.');
    return out;
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.smart.getSettings().subscribe({
      next: (s) => {
        this.apply(s);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(apiErrorLines(err, 'Could not load the Smart Scheduler settings.').message);
        this.loading.set(false);
      },
    });
  }

  private apply(s: SmartSchedulerSettings): void {
    this.settings.set(s);
    this.form.set(pickEditable(s));
    this.adminAccess.set(s.adminAccess);
    this.managerAccess.set(s.managerAccess);
  }

  patch(change: Partial<SmartSchedulerSettingsUpdate>): void {
    const f = this.form();
    if (f) this.form.set({ ...f, ...change });
  }

  patchWeight(key: keyof SmartWeights, value: unknown): void {
    const f = this.form();
    if (f) this.form.set({ ...f, weights: { ...f.weights, [key]: Number(value) } });
  }

  resetWeights(): void {
    const s = this.settings();
    const f = this.form();
    if (s && f) this.form.set({ ...f, weights: { ...s.recommendedWeights } });
  }

  reset(): void {
    const s = this.settings();
    if (s) this.form.set(pickEditable(s));
    this.serverErrors.set([]);
  }

  save(): void {
    const f = this.form();
    if (!f || !this.canEdit()) return;
    if (this.errors().length) {
      this.toast.error(this.errors()[0]);
      return;
    }
    const body: SmartSchedulerSettingsUpdate = {
      ...f,
      weights: {
        continuity: Number(f.weights.continuity),
        compatibility: Number(f.weights.compatibility),
        travel: Number(f.weights.travel),
        overtime: Number(f.weights.overtime),
        workload: Number(f.weights.workload),
        cost: Number(f.weights.cost),
      },
      maxTravelKm: Number(f.maxTravelKm),
      bufferMinutes: Number(f.bufferMinutes),
      maxHoursPerDay: Math.round(Number(f.maxHoursPerDay) * 10) / 10,
      maxHoursPerWeek: Math.round(Number(f.maxHoursPerWeek) * 10) / 10,
      overtimeWeeklyHours: Math.round(Number(f.overtimeWeeklyHours) * 10) / 10,
      maxNewVisitsPerCaregiver: Number(f.maxNewVisitsPerCaregiver),
      defaultHorizonDays: Number(f.defaultHorizonDays),
      maxHorizonDays: Number(f.maxHorizonDays),
      runRetentionDays: Number(f.runRetentionDays),
    };
    this.saving.set(true);
    this.serverErrors.set([]);
    this.smart.updateSettings(body).subscribe({
      next: (s) => {
        this.apply(s);
        this.saving.set(false);
        this.toast.success('Smart Scheduler settings saved.');
        // On / off and Ask AI change the sidebar, the page and the scheduler button.
        this.smart.loadAccess(true).subscribe();
      },
      error: (err) => {
        this.saving.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not save the Smart Scheduler settings.');
        this.serverErrors.set([message, ...errors].filter(Boolean));
        this.toast.error([message, ...errors].filter(Boolean).join(' '));
      },
    });
  }

  saveAccess(): void {
    const s = this.settings();
    if (!s || !this.canManageAccess()) return;
    const body: { adminAccess?: SmartAccessLevel; managerAccess?: SmartAccessLevel } = {};
    if (this.isSuperAdmin() && this.adminAccess() !== s.adminAccess) body.adminAccess = this.adminAccess();
    if (this.managerAccess() !== s.managerAccess) body.managerAccess = this.managerAccess();
    if (!body.adminAccess && !body.managerAccess) return;
    this.savingAccess.set(true);
    this.smart.updateAccess(body).subscribe({
      next: () => {
        this.savingAccess.set(false);
        this.settings.set({ ...s, adminAccess: body.adminAccess ?? s.adminAccess, managerAccess: body.managerAccess ?? s.managerAccess });
        this.toast.success('Smart Scheduler access saved.');
        this.smart.loadAccess(true).subscribe();
      },
      error: (err) => {
        this.savingAccess.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not save the Smart Scheduler access.');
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
}

function pickEditable(s: SmartSchedulerSettings): SmartSchedulerSettingsUpdate {
  return {
    enabled: s.enabled,
    defaultGoal: s.defaultGoal,
    weights: {
      continuity: s.weights.continuity,
      compatibility: s.weights.compatibility,
      travel: s.weights.travel,
      overtime: s.weights.overtime,
      workload: s.weights.workload,
      cost: s.weights.cost,
    },
    maxTravelKm: s.maxTravelKm,
    bufferMinutes: s.bufferMinutes,
    maxHoursPerDay: s.maxHoursPerDay,
    maxHoursPerWeek: s.maxHoursPerWeek,
    overtimeWeeklyHours: s.overtimeWeeklyHours,
    overtimePolicy: s.overtimePolicy,
    maxNewVisitsPerCaregiver: s.maxNewVisitsPerCaregiver,
    defaultHorizonDays: s.defaultHorizonDays,
    maxHorizonDays: s.maxHorizonDays,
    replanAssignedDefault: s.replanAssignedDefault,
    respectPreferred: s.respectPreferred,
    compliancePolicy: s.compliancePolicy,
    notifyCaregiversOnApply: s.notifyCaregiversOnApply,
    aiAssistEnabled: s.aiAssistEnabled,
    runRetentionDays: s.runRetentionDays,
  };
}

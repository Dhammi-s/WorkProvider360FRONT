/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorLines } from '../../../../core/models/api-response.model';
import { wallDate, wallTime } from '../../../../core/models/scheduler.model';
import {
  CaregiverTimeOff,
  SmartCaregiver,
  SmartSchedulerSettings,
  toLocalInput,
  toWallSeconds,
} from '../../../../core/models/smart-scheduler.model';
import { SmartSchedulerService } from '../../../../core/services/smart-scheduler.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ConfirmDialog } from '../../../../shared/ui/confirm-dialog/confirm-dialog';
import { Paginator } from '../../../../shared/ui/paginator/paginator';

interface LimitsForm {
  maxHoursPerDay: string;
  maxHoursPerWeek: string;
  maxTravelKm: string;
}

interface TimeOffForm {
  timeOffId: number | null;
  start: string;
  end: string;
  reason: string;
}

/**
 * Smart Scheduler ▸ Caregivers: data-quality badges (location, availability, skills), personal
 * hour / travel limits (blank = agency default) and time off. Edits need canManage.
 */
@Component({
  selector: 'app-smart-caregivers',
  imports: [FormsModule, ConfirmDialog, Paginator],
  templateUrl: './smart-caregivers.html',
})
export class SmartCaregiversTab {
  private readonly smart = inject(SmartSchedulerService);
  private readonly toast = inject(ToastService);

  readonly officeId = input<string | null>(null);
  readonly canManage = input(false);
  readonly settings = input<SmartSchedulerSettings | null>(null);
  /** SuperAdmin: an office must be picked first. */
  readonly needsOffice = input(false);

  readonly wallDate = wallDate;
  readonly wallTime = wallTime;

  readonly items = signal<SmartCaregiver[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly search = signal('');
  readonly onlyIssues = signal(false);

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.items().filter(
      (c) =>
        (!q || c.fullName.toLowerCase().includes(q)) &&
        (!this.onlyIssues() || !c.hasLocation || !c.hasAvailability || c.skillCount === 0),
    );
  });
  readonly issueCount = computed(
    () => this.items().filter((c) => !c.hasLocation || !c.hasAvailability || c.skillCount === 0).length,
  );

  // ---- limits dialog
  readonly limitsFor = signal<SmartCaregiver | null>(null);
  readonly limitsForm = signal<LimitsForm>({ maxHoursPerDay: '', maxHoursPerWeek: '', maxTravelKm: '' });
  readonly limitsError = signal('');
  readonly limitsBusy = signal(false);

  // ---- time off panel
  readonly timeOffFor = signal<SmartCaregiver | null>(null);
  readonly timeOff = signal<CaregiverTimeOff[]>([]);
  readonly timeOffTotal = signal(0);
  readonly timeOffPage = signal(1);
  readonly timeOffLoading = signal(false);
  readonly includeCancelled = signal(false);
  readonly timeOffForm = signal<TimeOffForm | null>(null);
  readonly timeOffError = signal('');
  readonly timeOffBusy = signal(false);
  readonly cancelTarget = signal<CaregiverTimeOff | null>(null);

  constructor() {
    effect(() => {
      const office = this.officeId();
      const needs = this.needsOffice();
      untracked(() => {
        this.timeOffFor.set(null);
        if (needs && !office) {
          this.items.set([]);
          return;
        }
        this.load();
      });
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.smart.caregivers(this.needsOffice() ? this.officeId() : null).subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(apiErrorLines(err, 'Could not load the caregivers.').message);
        this.loading.set(false);
      },
    });
  }

  limitText(value: number | null, fallback: number | undefined, unit: string): string {
    if (value != null) return `${value} ${unit}`;
    return fallback != null ? `Default (${fallback} ${unit})` : 'Default';
  }

  // ------------------------------------------------------------------ limits

  openLimits(c: SmartCaregiver): void {
    this.limitsFor.set(c);
    this.limitsError.set('');
    this.limitsForm.set({
      maxHoursPerDay: c.maxHoursPerDay != null ? String(c.maxHoursPerDay) : '',
      maxHoursPerWeek: c.maxHoursPerWeek != null ? String(c.maxHoursPerWeek) : '',
      maxTravelKm: c.maxTravelKm != null ? String(c.maxTravelKm) : '',
    });
  }

  patchLimits(change: Partial<LimitsForm>): void {
    this.limitsForm.update((f) => ({ ...f, ...change }));
  }

  saveLimits(): void {
    const c = this.limitsFor();
    if (!c || !this.canManage()) return;
    const f = this.limitsForm();
    const day = parseOptional(f.maxHoursPerDay);
    const week = parseOptional(f.maxHoursPerWeek);
    const km = parseOptional(f.maxTravelKm);
    const problems: string[] = [];
    if (day === undefined || (day != null && (day < 1 || day > 24))) problems.push('Hours per day must be blank or from 1 to 24.');
    if (week === undefined || (week != null && (week < 1 || week > 100))) problems.push('Hours per week must be blank or from 1 to 100.');
    if (km === undefined || (km != null && (km < 1 || km > 200 || !Number.isInteger(km)))) problems.push('Travel must be blank or a whole number from 1 to 200.');
    if (problems.length) {
      this.limitsError.set(problems.join(' '));
      return;
    }
    this.limitsBusy.set(true);
    this.limitsError.set('');
    this.smart
      .updateLimits(c.userId, {
        maxHoursPerDay: day == null ? null : Math.round(day * 10) / 10,
        maxHoursPerWeek: week == null ? null : Math.round(week * 10) / 10,
        maxTravelKm: km ?? null,
      })
      .subscribe({
        next: (row) => {
          this.limitsBusy.set(false);
          this.items.update((list) => list.map((x) => (x.userId === row.userId ? row : x)));
          this.limitsFor.set(null);
          this.toast.success(`Limits saved for ${c.fullName}.`);
        },
        error: (err) => {
          this.limitsBusy.set(false);
          const { message, errors } = apiErrorLines(err, 'Could not save the limits.');
          this.limitsError.set([message, ...errors].filter(Boolean).join(' '));
        },
      });
  }

  // ------------------------------------------------------------------ time off

  toggleTimeOff(c: SmartCaregiver): void {
    if (this.timeOffFor()?.userId === c.userId) {
      this.timeOffFor.set(null);
      return;
    }
    this.timeOffFor.set(c);
    this.timeOffPage.set(1);
    this.loadTimeOff();
  }

  loadTimeOff(): void {
    const c = this.timeOffFor();
    if (!c) return;
    this.timeOffLoading.set(true);
    this.smart
      .timeOff({
        officeId: this.needsOffice() ? this.officeId() : null,
        userId: c.userId,
        includeCancelled: this.includeCancelled(),
        page: this.timeOffPage(),
        pageSize: 10,
      })
      .subscribe({
        next: (res) => {
          this.timeOff.set(res.items);
          this.timeOffTotal.set(res.total);
          this.timeOffLoading.set(false);
        },
        error: (err) => {
          this.timeOffLoading.set(false);
          this.toast.error(apiErrorLines(err, 'Could not load the time off.').message);
        },
      });
  }

  setIncludeCancelled(v: boolean): void {
    this.includeCancelled.set(v);
    this.timeOffPage.set(1);
    this.loadTimeOff();
  }

  onTimeOffPage(p: number): void {
    this.timeOffPage.set(p);
    this.loadTimeOff();
  }

  newTimeOff(): void {
    const today = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const day = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;
    this.timeOffError.set('');
    this.timeOffForm.set({ timeOffId: null, start: `${day}T00:00`, end: `${day}T23:59`, reason: '' });
  }

  editTimeOff(t: CaregiverTimeOff): void {
    this.timeOffError.set('');
    this.timeOffForm.set({ timeOffId: t.timeOffId, start: toLocalInput(t.start), end: toLocalInput(t.end), reason: t.reason ?? '' });
  }

  patchTimeOff(change: Partial<TimeOffForm>): void {
    const f = this.timeOffForm();
    if (f) this.timeOffForm.set({ ...f, ...change });
  }

  saveTimeOff(): void {
    const c = this.timeOffFor();
    const f = this.timeOffForm();
    if (!c || !f || !this.canManage()) return;
    const start = toWallSeconds(f.start);
    const end = toWallSeconds(f.end);
    if (start.length !== 19 || end.length !== 19) {
      this.timeOffError.set('Enter a start and an end.');
      return;
    }
    if (end <= start) {
      this.timeOffError.set('The end must be after the start.');
      return;
    }
    const days = (Date.parse(end) - Date.parse(start)) / 86_400_000;
    if (days > 90) {
      this.timeOffError.set('Time off can be at most 90 days. Add another entry for longer absences.');
      return;
    }
    const reason = f.reason.trim();
    if (reason.length > 200) {
      this.timeOffError.set('The reason can be at most 200 characters.');
      return;
    }
    const body = { userId: c.userId, start, end, reason: reason || null };
    this.timeOffBusy.set(true);
    this.timeOffError.set('');
    const call = f.timeOffId ? this.smart.updateTimeOff(f.timeOffId, body) : this.smart.addTimeOff(body);
    call.subscribe({
      next: () => {
        this.timeOffBusy.set(false);
        this.timeOffForm.set(null);
        this.toast.success(f.timeOffId ? 'Time off updated.' : 'Time off added.');
        this.loadTimeOff();
        this.load();
      },
      error: (err) => {
        this.timeOffBusy.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not save the time off.');
        this.timeOffError.set([message, ...errors].filter(Boolean).join(' '));
      },
    });
  }

  confirmCancel(): void {
    const t = this.cancelTarget();
    this.cancelTarget.set(null);
    if (!t) return;
    this.smart.cancelTimeOff(t.timeOffId).subscribe({
      next: () => {
        this.toast.success('Time off cancelled.');
        this.loadTimeOff();
        this.load();
      },
      error: (err) => this.toast.error(apiErrorLines(err, 'Could not cancel the time off.').message),
    });
  }
}

/** '' → null, a number → the number, anything else → undefined (invalid). */
function parseOptional(raw: string | number | null | undefined): number | null | undefined {
  if (raw == null || String(raw).trim() === '') return null;
  const v = Number(raw);
  return Number.isFinite(v) ? v : undefined;
}

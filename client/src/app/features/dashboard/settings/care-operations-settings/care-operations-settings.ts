/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorLines } from '../../../../core/models/api-response.model';
import { CareRoleLevel, CareSettings, parseReminderDays } from '../../../../core/models/care-operations.model';
import { CareOperationsService } from '../../../../core/services/care-operations.service';
import { ToastService } from '../../../../core/services/toast.service';

type LevelKey = { [K in keyof CareSettings]: CareSettings[K] extends CareRoleLevel ? K : never }[keyof CareSettings];

/** Settings ▸ Care operations (Super Admin): access per role, location check, offline clock, reminders and mileage. */
@Component({
  selector: 'app-care-operations-settings',
  imports: [FormsModule],
  templateUrl: './care-operations-settings.html',
})
export class CareOperationsSettingsCard {
  private readonly service = inject(CareOperationsService);
  private readonly toast = inject(ToastService);

  readonly levels: { value: CareRoleLevel; label: string }[] = [
    { value: 'None', label: 'No access' },
    { value: 'Read', label: 'Only see' },
    { value: 'Write', label: 'See and change' },
  ];
  readonly features: { label: string; hint: string; admin: LevelKey; manager: LevelKey }[] = [
    { label: 'Care plans', hint: 'Task lists for visits', admin: 'adminCarePlanAccess', manager: 'managerCarePlanAccess' },
    { label: 'Licences & certificates', hint: 'Staff records and files', admin: 'adminCredentialAccess', manager: 'managerCredentialAccess' },
    { label: 'Mileage', hint: 'Approve or reject trips', admin: 'adminMileageAccess', manager: 'managerMileageAccess' },
    { label: 'Payroll', hint: 'Pay of all staff, CSV export', admin: 'adminPayrollAccess', manager: 'managerPayrollAccess' },
  ];

  readonly settings = signal<CareSettings | null>(null);
  readonly form = signal<CareSettings | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly saving = signal(false);
  readonly serverErrors = signal<string[]>([]);

  readonly dirty = computed(() => JSON.stringify(this.settings()) !== JSON.stringify(this.form()));
  readonly errors = computed(() => {
    const f = this.form();
    const out: string[] = [];
    if (!f) return out;
    const whole = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
    if (!whole(f.locationRadiusMeters, 50, 5000)) out.push('The allowed distance must be a whole number from 50 to 5000 meters.');
    if (!whole(f.offlineClockMaxHours, 1, 168)) out.push('The offline limit must be a whole number from 1 to 168 hours.');
    if (parseReminderDays(f.credentialReminderDays) === null) out.push('Reminder days must be whole numbers with commas, for example 30,7,0.');
    if (typeof f.mileageRate !== 'number' || !(f.mileageRate >= 0 && f.mileageRate <= 10)) out.push('The mileage rate must be from 0 to 10.');
    else if (Math.abs(f.mileageRate * 1000 - Math.round(f.mileageRate * 1000)) > 1e-6) out.push('The mileage rate can have at most 3 decimals.');
    return out;
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.service.getSettings().subscribe({
      next: (s) => {
        this.settings.set(s);
        this.form.set({ ...s });
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.loadError.set(err.message || 'Could not load the care operations settings.');
        this.loading.set(false);
      },
    });
  }

  patch(change: Partial<CareSettings>): void {
    const f = this.form();
    if (f) this.form.set({ ...f, ...change });
  }

  setLevel(key: LevelKey, value: CareRoleLevel): void {
    this.patch({ [key]: value });
  }

  reset(): void {
    const s = this.settings();
    if (s) this.form.set({ ...s });
    this.serverErrors.set([]);
  }

  save(): void {
    const f = this.form();
    if (!f || this.saving() || this.errors().length) return;
    this.saving.set(true);
    this.serverErrors.set([]);
    const body = { ...f, credentialReminderDays: parseReminderDays(f.credentialReminderDays) ?? f.credentialReminderDays };
    this.service.updateSettings(body).subscribe({
      next: (s) => {
        this.settings.set(s);
        this.form.set({ ...s });
        this.saving.set(false);
        this.toast.success('Care operations settings saved.');
        this.service.loadAccess(true).subscribe();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not save the settings.');
        this.serverErrors.set([message, ...errors].filter(Boolean));
      },
    });
  }
}

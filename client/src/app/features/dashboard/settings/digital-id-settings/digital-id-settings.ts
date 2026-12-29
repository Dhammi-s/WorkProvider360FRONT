/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorLines } from '../../../../core/models/api-response.model';
import { DigitalIdHolderType, DigitalIdLevel, DigitalIdSettings, DigitalIdSettingsUpdate, IdCardView } from '../../../../core/models/digital-id.model';
import { smartUtc } from '../../../../core/models/smart-scheduler.model';
import { AgencyService } from '../../../../core/services/agency.service';
import { BrandingService } from '../../../../core/services/branding.service';
import { DigitalIdService } from '../../../../core/services/digital-id.service';
import { ToastService } from '../../../../core/services/toast.service';
import { IdCard } from '../../../../shared/ui/id-card/id-card';

type BoolKey = { [K in keyof DigitalIdSettingsUpdate]: DigitalIdSettingsUpdate[K] extends boolean ? K : never }[keyof DigitalIdSettingsUpdate];

/** Settings ▸ ID Cards: who may see / make cards, design, validity, QR codes and what a scan shows. */
@Component({
  selector: 'app-digital-id-settings',
  imports: [DatePipe, FormsModule, IdCard],
  templateUrl: './digital-id-settings.html',
})
export class DigitalIdSettingsCard {
  private readonly service = inject(DigitalIdService);
  private readonly toast = inject(ToastService);
  private readonly branding = inject(BrandingService);
  private readonly agency = inject(AgencyService);

  readonly access = this.service.access;
  readonly canEdit = computed(() => !!this.access()?.canManageSettings);
  readonly isSuperAdmin = computed(() => !!this.access()?.isSuperAdmin);
  readonly utc = smartUtc;

  readonly levels: { value: DigitalIdLevel; label: string }[] = [
    { value: 'None', label: 'No access' },
    { value: 'Read', label: 'Only see cards (view, download, print)' },
    { value: 'Write', label: 'See and make cards' },
  ];
  readonly cardFields: { key: BoolKey; label: string }[] = [
    { key: 'showPhoto', label: 'Photo' },
    { key: 'showDesignation', label: 'Designation (staff)' },
    { key: 'showOffice', label: 'Office' },
    { key: 'showIssueDate', label: 'Issue date' },
    { key: 'showExpiryDate', label: 'Expiry date' },
    { key: 'printBack', label: 'Back side' },
  ];
  readonly staffPublic: { key: BoolKey; label: string }[] = [
    { key: 'publicStaffPhoto', label: 'Photo' },
    { key: 'publicStaffCode', label: 'Staff ID' },
    { key: 'publicStaffDesignation', label: 'Designation' },
  ];

  readonly settings = signal<DigitalIdSettings | null>(null);
  readonly form = signal<DigitalIdSettingsUpdate | null>(null);
  readonly adminAccess = signal<DigitalIdLevel>('None');
  readonly managerAccess = signal<DigitalIdLevel>('None');
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly saving = signal(false);
  readonly savingAccess = signal(false);
  readonly serverErrors = signal<string[]>([]);
  readonly previewType = signal<DigitalIdHolderType>('Staff');

  readonly dirty = computed(() => {
    const s = this.settings();
    const f = this.form();
    return !!s && !!f && JSON.stringify(editable(s)) !== JSON.stringify(f);
  });
  readonly accessDirty = computed(() => {
    const s = this.settings();
    return !!s && (s.adminAccess !== this.adminAccess() || s.managerAccess !== this.managerAccess());
  });

  readonly errors = computed(() => {
    const f = this.form();
    const out: string[] = [];
    if (!f) return out;
    if (![f.staffIdPrefix, f.clientIdPrefix].every((p) => /^[A-Za-z0-9]{1,6}$/.test(p))) out.push('ID prefixes must be 1 to 6 letters or digits.');
    if (!f.staffCardTitle.trim() || !f.clientCardTitle.trim()) out.push('Enter a title for both cards.');
    for (const m of [f.staffValidityMonths, f.clientValidityMonths])
      if (m !== null && (!Number.isInteger(m) || m < 1 || m > 120)) {
        out.push('Validity must be a whole number from 1 to 120 months.');
        break;
      }
    return out;
  });

  /** Live preview with a made-up person; the design comes from the form. */
  readonly preview = computed<IdCardView | null>(() => {
    const f = this.form();
    if (!f) return null;
    const staff = this.previewType() === 'Staff';
    const months = staff ? f.staffValidityMonths : f.clientValidityMonths;
    const today = new Date();
    const expiry = new Date(today);
    expiry.setMonth(expiry.getMonth() + (months ?? 0));
    const code = `${((staff ? f.staffIdPrefix : f.clientIdPrefix) || '?').toUpperCase()}-00000000`;
    return {
      holderName: 'Preview Person',
      holderCode: code,
      cardNumber: `${code}-01`,
      designation: staff ? 'Caregiver' : null,
      officeName: 'Office name',
      agencyName: this.agency.name() || 'Your agency',
      issueDate: today.toISOString(),
      expiryDate: months ? expiry.toISOString() : null,
      logoUrl: this.branding.logo(),
      design: { ...f, cardTitle: staff ? f.staffCardTitle : f.clientCardTitle },
    };
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.service.getSettings().subscribe({
      next: (s) => {
        this.apply(s);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.loadError.set(err.message || 'Could not load the ID card settings.');
        this.loading.set(false);
      },
    });
  }

  private apply(s: DigitalIdSettings): void {
    this.settings.set(s);
    this.form.set(editable(s));
    this.adminAccess.set(s.adminAccess);
    this.managerAccess.set(s.managerAccess);
  }

  patch(change: Partial<DigitalIdSettingsUpdate>): void {
    const f = this.form();
    if (f) this.form.set({ ...f, ...change });
  }

  setBool(key: BoolKey, value: boolean): void {
    this.patch({ [key]: value });
  }

  /** Empty = no expiry. */
  months(value: unknown): number | null {
    return value === null || value === '' ? null : Number(value);
  }

  reset(): void {
    const s = this.settings();
    if (s) this.form.set(editable(s));
    this.serverErrors.set([]);
  }

  save(): void {
    const f = this.form();
    if (!f || !this.canEdit() || this.errors().length) return;
    this.saving.set(true);
    this.serverErrors.set([]);
    this.service.updateSettings({ ...f, backText: f.backText?.trim() || null }).subscribe({
      next: (s) => {
        // Keep access choices that are not saved yet.
        const [admin, manager] = [this.adminAccess(), this.managerAccess()];
        this.apply(s);
        this.adminAccess.set(admin);
        this.managerAccess.set(manager);
        this.saving.set(false);
        this.toast.success('ID card settings saved.');
        this.service.loadAccess(true).subscribe();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not save the ID card settings.');
        this.serverErrors.set([message, ...errors].filter(Boolean));
      },
    });
  }

  saveAccess(): void {
    const s = this.settings();
    if (!s || !this.canEdit()) return;
    const body: { adminAccess?: DigitalIdLevel; managerAccess?: DigitalIdLevel } = {};
    if (this.isSuperAdmin() && this.adminAccess() !== s.adminAccess) body.adminAccess = this.adminAccess();
    if (this.managerAccess() !== s.managerAccess) body.managerAccess = this.managerAccess();
    if (!body.adminAccess && !body.managerAccess) return;
    this.savingAccess.set(true);
    this.service.updateAccess(body).subscribe({
      next: (r) => {
        this.savingAccess.set(false);
        this.settings.set({ ...s, adminAccess: r.adminAccess, managerAccess: r.managerAccess });
        this.toast.success('ID card access saved.');
        this.service.loadAccess(true).subscribe();
      },
      error: (err: unknown) => {
        this.savingAccess.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not save the access.');
        this.toast.error([message, ...errors].filter(Boolean).join(' '));
      },
    });
  }
}

function editable(s: DigitalIdSettings): DigitalIdSettingsUpdate {
  const { adminAccess: _a, managerAccess: _m, updatedOn: _u, ...rest } = s;
  return { ...rest, backText: rest.backText ?? '' };
}

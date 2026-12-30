/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { CREDENTIAL_TYPES, Credential, CredentialType, credentialFileProblem } from '../../../core/models/care-operations.model';
import { UserDto } from '../../../core/models/user.model';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { readFileBase64 } from '../../../shared/util/file.util';

/** Add / change a licence or certificate, with its file. */
@Component({
  selector: 'app-credential-dialog',
  imports: [FormsModule, Alert],
  template: `
    <div class="fixed inset-0 z-[90] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="cd-title">
      <div class="fixed inset-0 bg-slate-900/50" (click)="close()"></div>
      <form class="relative z-10 max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" (ngSubmit)="save()">
        <h2 id="cd-title" class="text-lg font-bold text-slate-900">{{ id() ? 'Edit record' : 'Add licence or certificate' }}</h2>
        <app-alert type="error" [message]="error()" />
        <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div class="sm:col-span-2">
            <label class="wp-label" for="cd-user">Person *</label>
            @if (id()) {
              <input id="cd-user" name="user" class="wp-input !py-2" [value]="record()?.userName ?? personName()" disabled />
            } @else {
              <select id="cd-user" name="user" class="wp-input !py-2" [ngModel]="userId()" (ngModelChange)="userId.set($event)">
                <option [ngValue]="null">Choose a person</option>
                @for (u of people(); track u.userId) { @if (u.isActive) { <option [ngValue]="u.userId">{{ u.fullName }}</option> } }
              </select>
            }
          </div>
          <div>
            <label class="wp-label" for="cd-type">Type *</label>
            <select id="cd-type" name="type" class="wp-input !py-2" [ngModel]="type()" (ngModelChange)="type.set($event)">
              @for (t of types; track t.value) { <option [value]="t.value">{{ t.label }}</option> }
            </select>
          </div>
          <div>
            <label class="wp-label" for="cd-name">Name *</label>
            <input id="cd-name" name="name" class="wp-input !py-2" maxlength="150" placeholder="e.g. Registered nurse" [ngModel]="name()" (ngModelChange)="name.set($event)" />
          </div>
          <div>
            <label class="wp-label" for="cd-no">Number</label>
            <input id="cd-no" name="number" class="wp-input !py-2" maxlength="100" autocomplete="off" [ngModel]="number()" (ngModelChange)="number.set($event)" />
          </div>
          <div>
            <label class="wp-label" for="cd-iss">Issued by</label>
            <input id="cd-iss" name="issuer" class="wp-input !py-2" maxlength="150" [ngModel]="issuer()" (ngModelChange)="issuer.set($event)" />
          </div>
          <div>
            <label class="wp-label" for="cd-from">Issue date</label>
            <input id="cd-from" name="issued" type="date" class="wp-input !py-2" [ngModel]="issuedOn()" (ngModelChange)="issuedOn.set($event ?? '')" />
          </div>
          <div>
            <label class="wp-label" for="cd-to">Expiry date</label>
            <input id="cd-to" name="expires" type="date" class="wp-input !py-2" [min]="issuedOn()" [ngModel]="expiresOn()" (ngModelChange)="expiresOn.set($event ?? '')" />
            <p class="mt-1 text-xs text-slate-400">Empty = no reminders.</p>
          </div>
          <div class="sm:col-span-2">
            <label class="wp-label" for="cd-notes">Notes</label>
            <textarea id="cd-notes" name="notes" rows="2" maxlength="1000" class="wp-input" [ngModel]="notes()" (ngModelChange)="notes.set($event)"></textarea>
          </div>
          <div class="sm:col-span-2">
            <label class="wp-label" for="cd-file">{{ record()?.fileName ? 'Replace the file' : 'File' }} (PDF, JPG or PNG, up to 5 MB)</label>
            <input id="cd-file" type="file" accept=".pdf,.jpg,.jpeg,.png" class="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-700" (change)="onFile($event)" />
            @if (record()?.fileName) { <p class="mt-1 break-all text-xs text-slate-400">Now: {{ record()?.fileName }}</p> }
          </div>
        </div>
        <div class="mt-6 flex justify-end gap-2">
          <button type="button" class="wp-btn-ghost" (click)="close()" [disabled]="saving()">Cancel</button>
          <button type="submit" class="wp-btn-primary" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save' }}</button>
        </div>
      </form>
    </div>
  `,
})
export class CredentialDialog implements OnInit {
  private readonly service = inject(CareOperationsService);

  /** null = add a new record. */
  readonly record = input<Credential | null>(null);
  readonly people = input<UserDto[]>([]);
  readonly saved = output<void>();
  /** The record was saved but its file was not: the list is out of date while the dialog stays open. */
  readonly changed = output<void>();
  readonly closed = output<void>();

  readonly types = CREDENTIAL_TYPES;
  readonly id = signal<number | null>(null);
  readonly userId = signal<number | null>(null);
  readonly type = signal<CredentialType>('License');
  readonly name = signal('');
  readonly number = signal('');
  readonly issuer = signal('');
  readonly issuedOn = signal('');
  readonly expiresOn = signal('');
  readonly notes = signal('');
  readonly error = signal('');
  readonly saving = signal(false);
  private file: File | null = null;

  ngOnInit(): void {
    const r = this.record();
    if (!r) return;
    this.id.set(r.credentialId);
    this.userId.set(r.userId);
    this.type.set(r.credentialType);
    this.name.set(r.name);
    this.number.set(r.number ?? '');
    this.issuer.set(r.issuer ?? '');
    this.issuedOn.set(r.issuedOn?.slice(0, 10) ?? '');
    this.expiresOn.set(r.expiresOn?.slice(0, 10) ?? '');
    this.notes.set(r.notes ?? '');
  }

  personName(): string {
    return this.people().find((u) => u.userId === this.userId())?.fullName ?? '';
  }

  close(): void {
    if (!this.saving()) this.closed.emit();
  }

  onFile(event: Event): void {
    const field = event.target as HTMLInputElement;
    const file = field.files?.[0] ?? null;
    this.error.set('');
    const problem = file ? credentialFileProblem(file) : '';
    this.file = problem ? null : file;
    if (problem) {
      field.value = '';
      this.error.set(problem);
    }
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.error.set('');
    const userId = this.userId();
    if (!userId) return this.error.set('Choose a person.');
    if (!this.name().trim()) return this.error.set('Enter a name.');
    if (this.issuedOn() && this.expiresOn() && this.expiresOn() < this.issuedOn()) return this.error.set('The expiry date must not be before the issue date.');

    this.saving.set(true);
    let recordSaved = false;
    try {
      const row = await firstValueFrom(
        this.service.saveCredential(this.id(), {
          userId,
          credentialType: this.type(),
          name: this.name().trim(),
          number: this.number().trim() || null,
          issuer: this.issuer().trim() || null,
          issuedOn: this.issuedOn() || null,
          expiresOn: this.expiresOn() || null,
          notes: this.notes().trim() || null,
        }),
      );
      recordSaved = true;
      this.id.set(row.credentialId); // a second try after a failed file must not add it again
      if (this.file) {
        const content = await readFileBase64(this.file);
        await firstValueFrom(this.service.uploadCredentialFile(row.credentialId, this.file.name, content));
      }
      this.saving.set(false);
      this.saved.emit();
    } catch (err) {
      this.saving.set(false);
      const message = (err as Error)?.message || 'Could not save.';
      this.error.set(recordSaved ? `The record is saved, but the file is not: ${message}` : message);
      if (recordSaved) this.changed.emit();
    }
  }
}

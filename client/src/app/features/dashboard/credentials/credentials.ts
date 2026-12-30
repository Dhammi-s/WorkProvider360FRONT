/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CREDENTIAL_STATUSES,
  CREDENTIAL_STATUS_CLASS,
  CREDENTIAL_TYPES,
  Credential,
  CredentialStatus,
  CredentialSummary,
  CredentialType,
  credentialStatusLabel,
  credentialTypeLabel,
  daysLeftText,
} from '../../../core/models/care-operations.model';
import { Office } from '../../../core/models/office.model';
import { UserDto } from '../../../core/models/user.model';
import { AuthService } from '../../../core/services/auth.service';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { OfficeService } from '../../../core/services/office.service';
import { ToastService } from '../../../core/services/toast.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { Paginator } from '../../../shared/ui/paginator/paginator';
import { StatCard } from '../../../shared/ui/stat-card/stat-card';
import { fileErrorMessage, viewFileResponse } from '../../../shared/util/file.util';
import { CredentialDialog } from './credential-dialog';

/** People ▸ Licences & certificates: every staff record with its expiry date and file. */
@Component({
  selector: 'app-credentials',
  imports: [DatePipe, FormsModule, Alert, ConfirmDialog, Paginator, StatCard, CredentialDialog],
  templateUrl: './credentials.html',
})
export class Credentials implements OnDestroy {
  private readonly service = inject(CareOperationsService);
  private readonly toast = inject(ToastService);

  readonly canWrite = computed(() => this.service.canWrite('credentials'));
  readonly types = CREDENTIAL_TYPES;
  readonly statuses = CREDENTIAL_STATUSES;
  readonly statusClass = CREDENTIAL_STATUS_CLASS;
  readonly typeLabel = credentialTypeLabel;
  readonly statusLabel = credentialStatusLabel;
  readonly daysLeft = daysLeftText;

  readonly offices = signal<Office[]>([]);
  readonly people = signal<UserDto[]>([]);
  readonly summary = signal<CredentialSummary | null>(null);
  readonly items = signal<Credential[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly busy = signal(false);

  readonly search = signal('');
  readonly status = signal<CredentialStatus | ''>('');
  readonly type = signal<CredentialType | ''>('');
  readonly userId = signal<number | null>(null);
  readonly officeId = signal('');
  readonly filtered = computed(() => !!(this.search().trim() || this.status() || this.type() || this.userId() || this.officeId()));

  /** 'new' = add; a record = change it. */
  readonly editing = signal<Credential | 'new' | null>(null);
  readonly editingRow = computed(() => {
    const e = this.editing();
    return e === 'new' ? null : e;
  });
  readonly deleting = signal<{ row: Credential; what: 'record' | 'file' } | null>(null);

  private timer?: ReturnType<typeof setTimeout>;
  private request = 0;

  constructor() {
    const offices = inject(OfficeService);
    if (inject(AuthService).roleName() === 'SuperAdmin') offices.list().subscribe({ next: (o) => this.offices.set(o), error: () => {} });
    this.service.staff().subscribe({ next: (u) => this.people.set(u), error: () => {} });
    this.refresh();
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  refresh(): void {
    this.loadSummary();
    this.load();
  }

  private loadSummary(): void {
    this.service.credentialSummary(this.officeId()).subscribe({ next: (s) => this.summary.set(s), error: () => this.summary.set(null) });
  }

  load(): void {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    this.service
      .credentials({
        status: this.status(),
        type: this.type(),
        userId: this.userId(),
        search: this.search().trim(),
        officeId: this.officeId(),
        page: this.page(),
        pageSize: this.pageSize(),
      })
      .subscribe({
        next: (r) => {
          if (request !== this.request) return;
          this.items.set(r.items);
          this.total.set(r.total);
          this.loading.set(false);
        },
        error: (err: Error) => {
          if (request !== this.request) return;
          this.items.set([]);
          this.total.set(0);
          this.error.set(err.message || 'Could not load the licences and certificates.');
          this.loading.set(false);
        },
      });
  }

  applyFilters(): void {
    clearTimeout(this.timer);
    this.page.set(1);
    this.load();
  }

  onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.applyFilters(), 300);
  }

  onOffice(id: string): void {
    this.officeId.set(id);
    this.loadSummary();
    this.applyFilters();
  }

  onSaved(): void {
    this.editing.set(null);
    this.toast.success('Saved.');
    this.refresh();
  }

  view(row: Credential): void {
    this.busy.set(true);
    this.error.set('');
    this.service.credentialFile(row.credentialId).subscribe({
      next: (res) => {
        this.busy.set(false);
        viewFileResponse(res, row.fileName || 'document');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        fileErrorMessage(err, 'The file could not be opened.').then((m) => this.toast.error(m));
      },
    });
  }

  remove(): void {
    const d = this.deleting();
    if (!d) return;
    this.deleting.set(null);
    this.busy.set(true);
    const id = d.row.credentialId;
    (d.what === 'file' ? this.service.deleteCredentialFile(id) : this.service.deleteCredential(id)).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success(d.what === 'file' ? 'File removed.' : 'Record deleted.');
        if (d.what === 'record' && this.items().length === 1 && this.page() > 1) this.page.update((p) => p - 1);
        this.refresh();
      },
      error: (err: Error) => {
        this.busy.set(false);
        this.toast.error(err.message || 'Could not delete.');
      },
    });
  }
}

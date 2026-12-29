/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { apiErrorLines } from '../../../core/models/api-response.model';
import {
  DIGITAL_ID_STATUS_CLASS,
  DigitalIdCardListItem,
  DigitalIdHolderType,
  DigitalIdLayout,
  DigitalIdSort,
  DigitalIdStatus,
  DigitalIdSummary,
  initialsOf,
} from '../../../core/models/digital-id.model';
import { Office } from '../../../core/models/office.model';
import { openPdfResponse, saveFileResponse } from '../../../core/services/billing-http';
import { DigitalIdService } from '../../../core/services/digital-id.service';
import { OfficeService } from '../../../core/services/office.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { Paginator } from '../../../shared/ui/paginator/paginator';
import { StatCard } from '../../../shared/ui/stat-card/stat-card';
import { GenerateCards } from './generate-cards';
import { CardAction, IdCardDetail } from './id-card-detail';

type Row = Pick<DigitalIdCardListItem, 'cardId' | 'holderName'>;

/** Digital ID Cards ▸ Staff / Client ID cards: counts, list with filters, and every card action. */
@Component({
  selector: 'app-digital-ids',
  imports: [DatePipe, FormsModule, RouterLink, ConfirmDialog, Paginator, StatCard, GenerateCards, IdCardDetail],
  templateUrl: './digital-ids.html',
})
export class DigitalIds implements OnDestroy {
  private readonly service = inject(DigitalIdService);
  private readonly offices$ = inject(OfficeService);
  private readonly toast = inject(ToastService);

  readonly access = this.service.access;
  readonly accessLoaded = signal(false);
  readonly holderType = signal<DigitalIdHolderType>('Staff');
  readonly isStaff = computed(() => this.holderType() === 'Staff');
  readonly statusClass = DIGITAL_ID_STATUS_CLASS;
  readonly initials = initialsOf;
  readonly statuses: DigitalIdStatus[] = ['Active', 'Expired', 'Revoked', 'Inactive'];

  readonly summary = signal<DigitalIdSummary | null>(null);
  readonly offices = signal<Office[]>([]);
  readonly items = signal<DigitalIdCardListItem[]>([]);
  readonly total = signal(0);
  readonly loading = signal(true);
  readonly error = signal('');

  // Filters
  readonly search = signal('');
  readonly status = signal<DigitalIdStatus | ''>('');
  readonly officeId = signal('');
  readonly dateField = signal<'issued' | 'expires'>('issued');
  readonly from = signal('');
  readonly to = signal('');
  readonly includeHistory = signal(false);
  readonly sortBy = signal<DigitalIdSort>('issued');
  readonly sortDesc = signal(true);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly filtered = computed(() => !!(this.search().trim() || this.status() || this.officeId() || this.from() || this.to()));

  /** Selected cards for one PDF (active cards only, kept across pages). */
  readonly selected = signal<ReadonlySet<number>>(new Set());
  readonly selectable = computed(() => this.items().filter((i) => this.usable(i)));
  readonly pageSelected = computed(() => this.selectable().length > 0 && this.selectable().every((i) => this.selected().has(i.cardId)));

  readonly empty: ReadonlySet<number> = new Set();

  readonly generating = signal(false);
  readonly openId = signal<number | null>(null);
  readonly version = signal(0);
  readonly busy = signal(false);
  readonly confirm = signal<{ action: 'regenerate' | 'reactivate'; card: Row } | null>(null);
  readonly revoking = signal<Row | null>(null);
  readonly reason = signal('');

  private timer?: ReturnType<typeof setTimeout>;
  private request = 0;

  constructor() {
    this.service.loadAccess().subscribe((a) => {
      this.accessLoaded.set(true);
      if (a?.canView && a.isSuperAdmin) this.offices$.list().subscribe({ next: (o) => this.offices.set(o), error: () => {} });
    });
    // Staff and Client pages share this component.
    inject(ActivatedRoute)
      .data.pipe(takeUntilDestroyed())
      .subscribe((d) => {
        this.holderType.set(d['holderType'] as DigitalIdHolderType);
        this.items.set([]);
        this.total.set(0);
        this.clearFilters();
        this.loadSummary();
      });
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  usable(i: DigitalIdCardListItem): boolean {
    return i.isCurrent && i.status === 'Active';
  }

  // ------------------------------------------------------------------ list

  loadSummary(): void {
    this.service.summary(this.officeId()).subscribe({ next: (s) => this.summary.set(s), error: () => {} });
  }

  load(): void {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    const issued = this.dateField() === 'issued';
    this.service
      .list({
        holderType: this.holderType(),
        status: this.status(),
        search: this.search().trim(),
        officeId: this.officeId(),
        issuedFrom: issued ? this.from() : '',
        issuedTo: issued ? this.to() : '',
        expiresFrom: issued ? '' : this.from(),
        expiresTo: issued ? '' : this.to(),
        includeHistory: this.includeHistory(),
        sortBy: this.sortBy(),
        sortDesc: this.sortDesc(),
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
          this.error.set(err.message || 'Could not load the ID cards.');
          this.loading.set(false);
        },
      });
  }

  applyFilters(): void {
    this.page.set(1);
    this.selected.set(new Set());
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

  clearFilters(): void {
    clearTimeout(this.timer);
    this.search.set('');
    this.status.set('');
    this.from.set('');
    this.to.set('');
    const office = this.officeId();
    this.officeId.set('');
    if (office) this.loadSummary();
    this.applyFilters();
  }

  sort(by: DigitalIdSort): void {
    if (this.sortBy() === by) this.sortDesc.update((d) => !d);
    else {
      this.sortBy.set(by);
      this.sortDesc.set(by === 'issued' || by === 'expires');
    }
    this.page.set(1);
    this.load();
  }

  arrow(by: DigitalIdSort): string {
    return this.sortBy() === by ? (this.sortDesc() ? '↓' : '↑') : '';
  }

  ariaSort(by: DigitalIdSort): 'ascending' | 'descending' | 'none' {
    return this.sortBy() === by ? (this.sortDesc() ? 'descending' : 'ascending') : 'none';
  }

  toggle(id: number): void {
    const next = new Set(this.selected());
    if (!next.delete(id)) {
      if (next.size >= 100) return this.toast.error('One PDF can hold up to 100 cards.');
      next.add(id);
    }
    this.selected.set(next);
  }

  togglePage(): void {
    const next = new Set(this.selected());
    const remove = this.pageSelected();
    for (const i of this.selectable()) {
      if (remove) next.delete(i.cardId);
      else if (next.size < 100) next.add(i.cardId);
    }
    this.selected.set(next);
  }

  // ------------------------------------------------------------------ actions

  onMade(ids: number[]): void {
    this.generating.set(false);
    this.refresh();
    if (ids.length === 1) this.openId.set(ids[0]);
    else this.selected.set(new Set(ids.slice(0, 100))); // ready to print
  }

  refresh(): void {
    this.version.update((v) => v + 1);
    this.load();
    this.loadSummary();
  }

  run(action: CardAction, card: Row): void {
    switch (action) {
      case 'download':
        return this.pdf([card.cardId], 'card', false);
      case 'sheet':
        return this.pdf([card.cardId], 'sheet', false);
      case 'print':
        return this.pdf([card.cardId], 'card', true);
      case 'revoke':
        this.reason.set('');
        return this.revoking.set(card);
      default:
        return this.confirm.set({ action, card });
    }
  }

  pdfSelected(layout: DigitalIdLayout, print: boolean): void {
    this.pdf([...this.selected()], layout, print);
  }

  private pdf(ids: number[], layout: DigitalIdLayout, print: boolean): void {
    if (!ids.length || this.busy()) return;
    this.busy.set(true);
    this.service.pdf(ids, layout).subscribe({
      next: (res) => {
        this.busy.set(false);
        if (print) openPdfResponse(res, 'id-cards.pdf');
        else saveFileResponse(res, 'id-cards.pdf');
        this.version.update((v) => v + 1); // the download shows in the card's history
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error(pdfError(err));
      },
    });
  }

  confirmed(): void {
    const c = this.confirm();
    if (!c) return;
    this.confirm.set(null);
    if (c.action === 'regenerate') this.change(this.service.regenerateQr(c.card.cardId), 'New QR code created. Print the card again.');
    else this.change(this.service.reactivate(c.card.cardId), 'The card is active again with a new QR code. Print it again.');
  }

  revoke(): void {
    const card = this.revoking();
    if (!card) return;
    this.revoking.set(null);
    this.change(this.service.revoke(card.cardId, this.reason().trim() || null), 'Card revoked. Its QR code no longer works.');
  }

  private change(call: Observable<unknown>, message: string): void {
    this.busy.set(true);
    call.subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success(message);
        this.selected.set(new Set());
        this.refresh();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        const { message: m, errors } = apiErrorLines(err, 'The card could not be changed.');
        this.toast.error([m, ...errors].filter(Boolean).join(' '));
        this.refresh(); // it may have been changed by someone else
      },
    });
  }
}

/** Failed file requests carry no readable API message (the body is a blob), so the status decides. */
export function pdfError(err: unknown): string {
  switch ((err as { status?: number } | null)?.status) {
    case 409:
      return 'Only active cards with a working QR code can be printed. Open the card to see what is wrong.';
    case 403:
    case 404:
      return 'This card is not available to you any more.';
    default:
      return 'The PDF could not be made. Try again.';
  }
}

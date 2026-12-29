/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { Component, OnDestroy, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorLines } from '../../../core/models/api-response.model';
import { DigitalIdCandidate, DigitalIdHolderType, initialsOf } from '../../../core/models/digital-id.model';
import { DigitalIdService } from '../../../core/services/digital-id.service';
import { ToastService } from '../../../core/services/toast.service';
import { Paginator } from '../../../shared/ui/paginator/paginator';
import { CardPhotoPicker } from './card-photo-picker';

const MAX_AT_ONCE = 100;

/** Dialog: pick people without a valid card and make one card (with options) or many at once. */
@Component({
  selector: 'app-generate-cards',
  imports: [FormsModule, Paginator, CardPhotoPicker],
  templateUrl: './generate-cards.html',
})
export class GenerateCards implements OnDestroy {
  private readonly service = inject(DigitalIdService);
  private readonly toast = inject(ToastService);

  readonly holderType = input.required<DigitalIdHolderType>();
  readonly officeId = input<string>('');
  readonly closed = output<void>();
  /** Ids of the new cards. */
  readonly made = output<number[]>();

  readonly initials = initialsOf;
  readonly search = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly total = signal(0);
  readonly people = signal<DigitalIdCandidate[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly saving = signal(false);
  readonly failures = signal<string[]>([]);

  /** Selected people, kept across pages and searches. */
  readonly selected = signal<ReadonlyMap<number, DigitalIdCandidate>>(new Map());
  readonly single = computed(() => (this.selected().size === 1 ? [...this.selected().values()][0] : null));
  readonly pageSelected = computed(() => this.people().length > 0 && this.people().every((p) => this.selected().has(p.holderId)));

  // Options for one card
  readonly designation = signal('');
  readonly expiry = signal('');
  readonly photo = signal<string | null>(null);

  private timer?: ReturnType<typeof setTimeout>;
  private request = 0;

  constructor() {
    queueMicrotask(() => this.load());
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.goTo(1), 300);
  }

  goTo(page: number): void {
    this.page.set(page);
    this.load();
  }

  load(): void {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    this.service
      .candidates({ holderType: this.holderType(), officeId: this.officeId(), search: this.search().trim(), page: this.page(), pageSize: this.pageSize() })
      .subscribe({
        next: (r) => {
          if (request !== this.request) return;
          this.people.set(r.items);
          this.total.set(r.total);
          this.loading.set(false);
        },
        error: (err: Error) => {
          if (request !== this.request) return;
          this.error.set(err.message || 'Could not load the list.');
          this.loading.set(false);
        },
      });
  }

  toggle(person: DigitalIdCandidate): void {
    const next = new Map(this.selected());
    if (!next.delete(person.holderId)) {
      if (next.size >= MAX_AT_ONCE) return this.toast.error(`You can make up to ${MAX_AT_ONCE} cards at once.`);
      next.set(person.holderId, person);
    }
    this.select(next);
  }

  togglePage(): void {
    const next = new Map(this.selected());
    const remove = this.pageSelected();
    for (const p of this.people()) {
      if (remove) next.delete(p.holderId);
      else if (next.size < MAX_AT_ONCE) next.set(p.holderId, p);
    }
    this.select(next);
  }

  private select(next: ReadonlyMap<number, DigitalIdCandidate>): void {
    this.selected.set(next);
    // The options belong to one person: never carry a photo over to somebody else.
    this.designation.set('');
    this.expiry.set('');
    this.photo.set(null);
  }

  make(): void {
    const ids = [...this.selected().keys()];
    if (!ids.length || this.saving()) return;
    this.saving.set(true);
    this.failures.set([]);
    if (ids.length === 1) {
      this.service
        .generate({
          holderType: this.holderType(),
          holderId: ids[0],
          designation: this.designation().trim() || null,
          expiryDate: this.expiry() || null,
          photoBase64: this.photo(),
        })
        .subscribe({
          next: (card) => {
            this.toast.success('ID card created.');
            this.made.emit([card.cardId]);
          },
          error: (err: unknown) => this.failed(err),
        });
      return;
    }
    this.service.bulkGenerate(this.holderType(), ids).subscribe({
      next: (r) => {
        if (!r.failed) {
          this.toast.success(`${r.created} ID cards created.`);
          this.made.emit(r.cardIds);
          return;
        }
        // Keep the dialog open so the reasons can be read.
        this.saving.set(false);
        this.failures.set(r.errors.map((e) => `${this.selected().get(e.holderId)?.holderName ?? 'Someone'}: ${e.message}`));
        this.toast.error(`${r.created} created, ${r.failed} not created.`);
        this.select(new Map([...this.selected()].filter(([id]) => r.errors.some((e) => e.holderId === id))));
        this.goTo(1);
      },
      error: (err: unknown) => this.failed(err),
    });
  }

  private failed(err: unknown): void {
    this.saving.set(false);
    const { message, errors } = apiErrorLines(err, 'The card could not be created.');
    this.failures.set([message, ...errors].filter(Boolean));
  }
}

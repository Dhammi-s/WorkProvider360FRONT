/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MILEAGE_STATUS_CLASS, MileageEntry, MileageSuggestion, unitShort, unitSingle } from '../../../core/models/care-operations.model';
import { localDateOnly } from '../../../core/models/scheduler.model';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { ToastService } from '../../../core/services/toast.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';

/** Trips can be entered up to this many days later. */
const MAX_DAYS_BACK = 60;

/** The signed-in person's own trips between clients. */
@Component({
  selector: 'app-my-mileage',
  imports: [CurrencyPipe, DatePipe, DecimalPipe, FormsModule, Alert, ConfirmDialog],
  templateUrl: './my-mileage.html',
})
export class MyMileage {
  private readonly service = inject(CareOperationsService);
  private readonly toast = inject(ToastService);

  readonly statusClass = MILEAGE_STATUS_CLASS;
  readonly unit = unitShort;
  readonly unitName = unitSingle;
  readonly access = this.service.access;
  readonly today = localDateOnly();
  readonly oldest = localDateOnly(-MAX_DAYS_BACK);

  readonly from = signal(this.oldest);
  readonly to = signal('');
  readonly items = signal<MileageEntry[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly deleting = signal<MileageEntry | null>(null);

  // Form (a dialog): id null = a new trip.
  readonly formOpen = signal(false);
  readonly id = signal<number | null>(null);
  readonly date = signal('');
  readonly fromText = signal('');
  readonly toText = signal('');
  readonly distance = signal<number | null>(null);
  readonly note = signal('');
  readonly formError = signal('');
  readonly suggestions = signal<MileageSuggestion[]>([]);
  /** The visits the trip is between; cleared when the person changes the date or the places. */
  readonly used = signal<Pick<MileageEntry, 'fromScheduleId' | 'toScheduleId'> | null>(null);
  readonly estimate = computed(() => {
    const d = this.distance();
    const rate = this.access()?.mileageRate;
    return d && rate ? d * rate : null;
  });

  private request = 0;

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.service.myMileage(this.from(), this.to()).subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.items.set([]);
        this.error.set(err.message || 'Could not load your trips.');
        this.loading.set(false);
      },
    });
  }

  // ------------------------------------------------------------------ form

  add(): void {
    this.fill(null);
  }

  edit(m: MileageEntry): void {
    this.fill(m);
  }

  private fill(m: MileageEntry | null): void {
    this.id.set(m?.mileageId ?? null);
    this.fromText.set(m?.fromText ?? '');
    this.toText.set(m?.toText ?? '');
    this.distance.set(m?.distance ?? null);
    this.note.set(m?.note ?? '');
    this.formError.set('');
    this.formOpen.set(true);
    this.setDate(m?.travelDate.slice(0, 10) ?? this.today);
    // Keep the link to the visits when only the distance or the note is changed.
    if (m?.fromScheduleId || m?.toScheduleId) this.used.set({ fromScheduleId: m.fromScheduleId, toScheduleId: m.toScheduleId });
  }

  setDate(date: string): void {
    this.date.set(date);
    this.used.set(null);
    this.suggestions.set([]);
    const request = ++this.request;
    if (!date) return;
    // Suggestions are only a help: without them the trip is typed in by hand.
    this.service.mileageSuggestions(date).subscribe({
      next: (list) => {
        if (request === this.request) this.suggestions.set(list);
      },
      error: () => {},
    });
  }

  /** Fills in the places only: the straight line is shorter than the road, so the person enters the distance. */
  use(s: MileageSuggestion): void {
    this.fromText.set(s.fromText);
    this.toText.set(s.toText);
    this.used.set(s);
  }

  isUsed(s: MileageSuggestion): boolean {
    const u = this.used();
    return u?.fromScheduleId === s.fromScheduleId && u?.toScheduleId === s.toScheduleId;
  }

  setPlace(which: 'from' | 'to', value: string): void {
    (which === 'from' ? this.fromText : this.toText).set(value);
    this.used.set(null);
  }

  save(): void {
    if (this.busy()) return;
    this.formError.set('');
    const distance = Number(this.distance());
    if (!this.date()) return this.formError.set('Choose the date.');
    if (this.date() > this.today) return this.formError.set('The date must not be in the future.');
    if (this.date() < this.oldest) return this.formError.set(`Trips can be entered up to ${MAX_DAYS_BACK} days back.`);
    if (!this.fromText().trim() || !this.toText().trim()) return this.formError.set('Enter where the trip started and ended.');
    if (!(distance >= 0.1 && distance <= 1000)) return this.formError.set('Enter a distance from 0.1 to 1000.');
    this.busy.set(true);
    const s = this.used();
    this.service
      .saveMileage(this.id(), {
        travelDate: this.date(),
        fromText: this.fromText().trim(),
        toText: this.toText().trim(),
        distance,
        note: this.note().trim() || null,
        ...(s ? { fromScheduleId: s.fromScheduleId, toScheduleId: s.toScheduleId } : {}),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.formOpen.set(false);
          this.toast.success('Trip saved. Your office will look at it.');
          this.load();
        },
        error: (err: Error) => {
          this.busy.set(false);
          this.formError.set(err.message || 'Could not save the trip.');
        },
      });
  }

  remove(): void {
    const m = this.deleting();
    if (!m) return;
    this.deleting.set(null);
    this.busy.set(true);
    this.service.deleteMileage(m.mileageId).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success('Trip deleted.');
        this.load();
      },
      error: (err: Error) => {
        this.busy.set(false);
        this.toast.error(err.message || 'Could not delete the trip.');
        this.load(); // it may have been decided in the meantime
      },
    });
  }
}

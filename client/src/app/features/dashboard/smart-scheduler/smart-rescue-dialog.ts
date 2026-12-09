/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { DecimalPipe } from '@angular/common';
import { Component, HostListener, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { apiErrorLines } from '../../../core/models/api-response.model';
import { wallRange } from '../../../core/models/scheduler.model';
import { SmartRescue, SmartRescueCandidate, scoreClass, topReasons } from '../../../core/models/smart-scheduler.model';
import { SchedulerService } from '../../../core/services/scheduler.service';
import { SmartSchedulerService } from '../../../core/services/smart-scheduler.service';
import { ToastService } from '../../../core/services/toast.service';

/**
 * Scheduler ▸ visit ▸ Find replacement (ADR-0012): caregivers ranked by the Smart Scheduler
 * against live data, with reasons, warnings and the excluded ones. Assign one directly
 * (Smart Scheduler Write + scheduling Write) or, for an open shift, offer it to the top 3
 * through the existing open-shift offers.
 */
@Component({
  selector: 'app-smart-rescue-dialog',
  imports: [DecimalPipe],
  template: `
    <div class="fixed inset-0 z-[70] flex justify-end" role="dialog" aria-modal="true">
      <div class="fixed inset-0 bg-slate-900/40" (click)="closed.emit()"></div>
      <div class="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div class="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div class="min-w-0">
            <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Find replacement</p>
            @if (data(); as d) {
              <h2 class="mt-0.5 truncate text-base font-bold text-slate-900">{{ d.shift.clientName || d.shift.title }}</h2>
              <p class="text-xs text-slate-500">{{ range() }}</p>
              <p class="text-xs text-slate-500">{{ d.shift.isOpen ? 'Open shift' : 'Now: ' + (d.shift.currentName || '—') }}</p>
            }
          </div>
          <button type="button" (click)="closed.emit()" class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <svg class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path d="M6.3 6.3a1 1 0 011.4 0L10 8.6l2.3-2.3a1 1 0 111.4 1.4L11.4 10l2.3 2.3a1 1 0 01-1.4 1.4L10 11.4l-2.3 2.3a1 1 0 01-1.4-1.4L8.6 10 6.3 7.7a1 1 0 010-1.4z" /></svg>
          </button>
        </div>

        <div class="flex-1 overflow-y-auto px-5 py-4">
          @if (loading()) {
            <p class="py-10 text-center text-sm text-slate-400">Ranking caregivers…</p>
          } @else if (error()) {
            <div class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{{ error() }}</div>
          } @else if (data(); as d) {
            @if (notice()) {
              <div class="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{{ notice() }}</div>
            }
            @if (d.shift.isOpen && canOffer() && d.candidates.length) {
              <button type="button" (click)="offerTop3()" [disabled]="busy()" class="wp-btn-ghost mb-3 w-full !text-brand-700 ring-1 ring-inset ring-brand-200">
                Offer to top {{ top3().length }} — the first to accept gets the shift
              </button>
            }
            @if (!d.candidates.length) {
              <p class="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">No caregiver can take this visit right now.</p>
            }
            <ul class="space-y-3">
              @for (c of d.candidates; track c.userId) {
                <li class="rounded-xl border border-slate-200 p-3 transition hover:border-brand-300 hover:shadow-sm">
                  <div class="flex items-center gap-3">
                    <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold" [class]="scoreClass(c.score)">{{ c.score | number: '1.0-0' }}</span>
                    <div class="min-w-0 flex-1">
                      <p class="truncate font-semibold text-slate-900">{{ c.fullName }}</p>
                      <div class="mt-0.5 flex flex-wrap gap-1">
                        @for (r of topReasons(c.factors); track $index) {
                          <span class="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{{ r }}</span>
                        }
                      </div>
                    </div>
                    @if (canApply()) {
                      <button type="button" (click)="assign(c)" [disabled]="busy()" class="wp-btn-primary !px-3 !py-1.5 text-xs">Assign</button>
                    }
                  </div>
                  <button type="button" (click)="toggle(c.userId)" class="mt-2 text-xs font-semibold text-brand-700">
                    {{ open().has(c.userId) ? 'Hide details' : 'Why this score?' }}
                  </button>
                  @if (open().has(c.userId)) {
                    <ul class="mt-2 space-y-1.5">
                      @for (f of c.factors; track f.name) {
                        <li>
                          <div class="flex items-baseline justify-between text-xs">
                            <span class="font-semibold text-slate-700">{{ f.name }}</span>
                            <span class="text-slate-500">{{ f.points | number: '1.0-1' }} / {{ f.max | number: '1.0-1' }}</span>
                          </div>
                          <div class="mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                            <div class="h-full rounded-full" [class]="barClass(f.points, f.max)" [style.width.%]="f.max ? (f.points * 100) / f.max : 0"></div>
                          </div>
                          @if (f.reason) { <p class="mt-0.5 text-[11px] text-slate-400">{{ f.reason }}</p> }
                        </li>
                      }
                    </ul>
                  }
                  @for (w of c.warnings; track $index) {
                    <p class="mt-1.5 flex gap-1.5 text-xs text-amber-700">
                      <svg class="mt-0.5 h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M8.26 3.1c.77-1.33 2.7-1.33 3.47 0l6.28 10.9c.77 1.33-.2 3-1.73 3H3.72c-1.54 0-2.5-1.67-1.74-3L8.26 3.1zM10 7a1 1 0 00-1 1v3a1 1 0 002 0V8a1 1 0 00-1-1zm0 8a1 1 0 100-2 1 1 0 000 2z" clip-rule="evenodd" /></svg>
                      <span>{{ w }}</span>
                    </p>
                  }
                </li>
              }
            </ul>

            @if (d.excluded.length) {
              <button type="button" (click)="showExcluded.set(!showExcluded())" class="mt-6 flex w-full items-center justify-between text-xs font-bold uppercase tracking-wide text-slate-400 hover:text-slate-600">
                <span>Excluded ({{ d.excluded.length }})</span>
                <span>{{ showExcluded() ? '▴' : '▾' }}</span>
              </button>
              @if (showExcluded()) {
                <ul class="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                  @for (x of d.excluded; track x.userId) {
                    <li class="px-3 py-2 text-sm">
                      <p class="font-semibold text-slate-600">{{ x.fullName }}</p>
                      @for (r of x.reasons; track $index) { <p class="text-xs text-slate-500">{{ r }}</p> }
                    </li>
                  }
                </ul>
              }
            }
          }
        </div>
      </div>
    </div>
  `,
})
export class SmartRescueDialog {
  private readonly smart = inject(SmartSchedulerService);
  private readonly scheduler = inject(SchedulerService);
  private readonly toast = inject(ToastService);

  readonly scheduleId = input.required<number>();
  /** Smart Scheduler Write + scheduling Write. */
  readonly canApply = input(false);
  /** May broadcast open-shift offers (scheduling Write). */
  readonly canOffer = input(false);
  /** Emitted after an assignment or an offer, so the calendar can reload. */
  readonly changed = output<void>();
  readonly closed = output<void>();

  readonly data = signal<SmartRescue | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly notice = signal('');
  readonly busy = signal(false);
  readonly open = signal<Set<number>>(new Set());
  readonly showExcluded = signal(false);

  readonly scoreClass = scoreClass;
  readonly topReasons = topReasons;
  readonly range = computed(() => {
    const s = this.data()?.shift;
    return s ? wallRange(s.start, s.end) : '';
  });
  readonly top3 = computed(() => (this.data()?.candidates ?? []).slice(0, 3));

  constructor() {
    effect(() => {
      const id = this.scheduleId();
      untracked(() => this.load(id));
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closed.emit();
  }

  private load(id: number): void {
    this.loading.set(true);
    this.error.set('');
    this.smart.rescue(id).subscribe({
      next: (d) => {
        this.data.set(d);
        const best = d.candidates[0];
        this.open.set(new Set(best ? [best.userId] : []));
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(apiErrorLines(err, 'Could not rank caregivers for this visit.').message);
        this.loading.set(false);
      },
    });
  }

  toggle(userId: number): void {
    this.open.update((set) => {
      const next = new Set(set);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  barClass(points: number, max: number): string {
    const p = max ? points / max : 0;
    if (p >= 0.75) return 'bg-emerald-500';
    if (p >= 0.4) return 'bg-amber-500';
    return 'bg-slate-400';
  }

  assign(c: SmartRescueCandidate): void {
    const d = this.data();
    if (!d || !this.canApply()) return;
    this.busy.set(true);
    this.notice.set('');
    // The caregiver the visit had when the list was shown (null = open shift): if it changed meanwhile the server answers Stale.
    this.smart.rescueAssign(d.shift.scheduleId, c.userId, d.shift.isOpen ? null : d.shift.currentUserId).subscribe({
      next: (res) => {
        this.busy.set(false);
        if (res.outcome === 'Applied') {
          this.toast.success(res.message || `${c.fullName} assigned.`);
          this.changed.emit();
          this.closed.emit();
          return;
        }
        // Stale: the visit or the caregiver changed since the list was shown.
        this.notice.set(res.message || 'This visit or caregiver changed since the list was shown. The list has been refreshed.');
        this.changed.emit();
        this.load(d.shift.scheduleId);
      },
      error: (err) => {
        this.busy.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not assign the caregiver.');
        this.notice.set([message, ...errors].filter(Boolean).join(' '));
      },
    });
  }

  offerTop3(): void {
    const d = this.data();
    const ids = this.top3().map((c) => c.userId);
    if (!d || !d.shift.isOpen || !ids.length) return;
    this.busy.set(true);
    this.notice.set('');
    this.scheduler.broadcast(d.shift.scheduleId, ids).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success(`Offered to ${this.top3().map((c) => c.fullName).join(', ')}.`);
        this.changed.emit();
        this.closed.emit();
      },
      error: (err) => {
        this.busy.set(false);
        this.notice.set(apiErrorLines(err, 'Could not send the offers.').message);
      },
    });
  }
}

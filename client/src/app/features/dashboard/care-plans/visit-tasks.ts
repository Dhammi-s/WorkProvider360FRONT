/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { VisitTask, VisitTaskStatus, VisitTasks as VisitTaskList, careCategoryLabel, careTimeLabel } from '../../../core/models/care-operations.model';
import { smartUtc } from '../../../core/models/smart-scheduler.model';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { Alert } from '../../../shared/ui/alert/alert';

/**
 * "Care tasks" of one visit, shown in the scheduler's visit detail. Hidden when the feature is not
 * available, the person may not see it, or the visit has no tasks.
 */
@Component({
  selector: 'app-visit-tasks',
  imports: [DatePipe, FormsModule, Alert],
  template: `
    @if (failed()) {
      <div class="mt-5">
        <p class="text-xs font-bold uppercase tracking-wide text-slate-400">Care tasks</p>
        <p class="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">The care tasks could not be loaded. <button type="button" class="wp-link" (click)="load(scheduleId())">Try again</button></p>
      </div>
    }
    @if (data(); as d) {
      @if (d.tasks.length) {
        <div class="mt-5">
          <div class="flex items-center justify-between">
            <p class="text-xs font-bold uppercase tracking-wide text-slate-400">Care tasks</p>
            <span class="text-xs font-semibold text-slate-500">{{ recorded(d) }} of {{ d.tasks.length }} recorded</span>
          </div>
          <app-alert type="error" [message]="error()" />
          @if (isMine() && !d.canEdit) { <p class="mt-1 text-xs text-slate-500">You can record the tasks once the visit has started.</p> }
          <ul class="mt-2 space-y-2">
            @for (t of d.tasks; track t.carePlanTaskId) {
              <li class="rounded-xl border border-slate-100 p-3">
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p class="text-sm font-semibold text-slate-800">{{ t.title }}@if (t.isRequired) { <span class="ml-1 text-xs font-semibold text-amber-700">(required)</span> }</p>
                    <p class="text-xs text-slate-400">{{ category(t.category) }} · {{ time(t.timeOfDay) }}</p>
                  </div>
                  <span class="rounded-full px-2.5 py-1 text-xs font-semibold"
                    [class]="t.status === 'Done' ? 'bg-emerald-50 text-emerald-700' : t.status === 'NotDone' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-500'">{{ t.status === 'Done' ? 'Done' : t.status === 'NotDone' ? 'Not done' : 'Not recorded' }}</span>
                </div>
                @if (t.instructions) { <p class="mt-1.5 whitespace-pre-line text-xs text-slate-600">{{ t.instructions }}</p> }
                @if (t.note) { <p class="mt-1.5 whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{{ t.note }}</p> }
                @if (t.recordedByName || t.recordedOn) { <p class="mt-1 text-[11px] text-slate-400">{{ t.recordedByName }} {{ utc(t.recordedOn) | date: 'MMM d, h:mm a' }}</p> }

                @if (d.canEdit) {
                  @if (editing()?.id === t.carePlanTaskId) {
                    <form class="mt-2" (ngSubmit)="saveNote(t)">
                      <label class="wp-label !text-xs" [for]="'vt-note-' + t.carePlanTaskId">{{ editing()?.status === 'NotDone' ? 'Why was it not done? *' : 'Note (optional)' }}</label>
                      <textarea [id]="'vt-note-' + t.carePlanTaskId" name="note" rows="2" maxlength="500" class="wp-input !py-2" [ngModel]="note()" (ngModelChange)="note.set($event)"></textarea>
                      <div class="mt-2 flex justify-end gap-2">
                        <button type="button" class="wp-btn-ghost !px-3 !py-1.5 text-xs" (click)="editing.set(null)">Cancel</button>
                        <button type="submit" class="wp-btn-primary !px-3 !py-1.5 text-xs" [disabled]="saving() || (editing()?.status === 'NotDone' && !note().trim())">Save as {{ editing()?.status === 'NotDone' ? 'not done' : 'done' }}</button>
                      </div>
                    </form>
                  } @else {
                    <div class="mt-2 flex flex-wrap gap-2">
                      @if (t.status !== 'Done') { <button type="button" class="wp-btn-ghost !px-3 !py-1.5 text-xs !text-emerald-700" [disabled]="saving()" (click)="save(t, 'Done', null)" [attr.aria-label]="'Done: ' + t.title">Done</button> }
                      @if (t.status !== 'NotDone') { <button type="button" class="wp-btn-ghost !px-3 !py-1.5 text-xs !text-red-600" [disabled]="saving()" (click)="edit(t, 'NotDone')" [attr.aria-label]="'Not done: ' + t.title">Not done</button> }
                      @if (t.status) { <button type="button" class="px-2 py-1.5 text-xs font-semibold text-brand-700 hover:underline" [disabled]="saving()" (click)="edit(t, t.status)" [attr.aria-label]="'Note for ' + t.title">{{ t.note ? 'Change note' : 'Add note' }}</button> }
                    </div>
                  }
                }
              </li>
            }
          </ul>
          @if (hasMedication(d)) { <p class="mt-2 text-[11px] text-slate-400">Medication tasks are reminders only, not a medication administration record.</p> }
        </div>
      }
    }
  `,
})
export class VisitTasks {
  private readonly service = inject(CareOperationsService);

  readonly scheduleId = input.required<number>();
  /** The visit is assigned to the signed-in person. */
  readonly isMine = input(false);

  readonly data = signal<VisitTaskList | null>(null);
  readonly failed = signal(false);
  readonly error = signal('');
  readonly saving = signal(false);
  readonly editing = signal<{ id: number; status: VisitTaskStatus } | null>(null);
  readonly note = signal('');
  readonly category = careCategoryLabel;
  readonly time = careTimeLabel;
  readonly utc = smartUtc;

  constructor() {
    this.service.loadAccess().subscribe();
    effect(() => {
      const id = this.scheduleId();
      const allowed = this.service.available() && (this.isMine() || this.service.canView('carePlans'));
      untracked(() => {
        this.data.set(null);
        this.failed.set(false);
        if (allowed) this.load(id);
      });
    });
  }

  load(id: number): void {
    this.failed.set(false);
    this.service.visitTasks(id).subscribe({
      next: (d) => {
        if (id === this.scheduleId()) this.data.set(d);
      },
      error: (err: { status?: number }) => {
        // No access or no task list for this visit: the visit simply shows without the block.
        if (id === this.scheduleId()) this.failed.set(err.status !== 403 && err.status !== 404);
      },
    });
  }

  recorded(d: VisitTaskList): number {
    return d.tasks.filter((t) => !!t.status).length;
  }

  hasMedication(d: VisitTaskList): boolean {
    return d.tasks.some((t) => t.category === 'Medication');
  }

  edit(t: VisitTask, status: VisitTaskStatus): void {
    this.note.set(t.status === status ? (t.note ?? '') : '');
    this.editing.set({ id: t.carePlanTaskId, status });
  }

  saveNote(t: VisitTask): void {
    const e = this.editing();
    if (e) this.save(t, e.status, this.note().trim() || null);
  }

  /** Saved at once, one task at a time, so nothing is lost when the visit is closed. */
  save(t: VisitTask, status: VisitTaskStatus, note: string | null): void {
    if (this.saving() || (status === 'NotDone' && !note)) return;
    const id = this.scheduleId();
    this.saving.set(true);
    this.error.set('');
    this.service.recordVisitTasks(id, [{ carePlanTaskId: t.carePlanTaskId, status, note }]).subscribe({
      next: (d) => {
        this.saving.set(false);
        this.editing.set(null);
        if (id === this.scheduleId()) this.data.set(d);
      },
      error: (err: Error) => {
        this.saving.set(false);
        this.error.set(err.message || 'Could not save the task.');
      },
    });
  }
}

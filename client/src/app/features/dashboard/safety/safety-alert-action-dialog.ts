/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SafetyAlert } from '../../../core/models/safety.model';
import { SafetyService } from '../../../core/services/safety.service';
import { ToastService } from '../../../core/services/toast.service';
import { Alert } from '../../../shared/ui/alert/alert';

export type SafetyAlertAction = 'acknowledge' | 'dismiss';

/** Inline modal: acknowledge or dismiss a safety alert with an optional note. */
@Component({
  selector: 'app-safety-alert-action-dialog',
  imports: [FormsModule, Alert],
  template: `
    <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="fixed inset-0 bg-slate-900/50" (click)="closed.emit()"></div>
      <div class="relative z-10 w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <h3 class="text-lg font-bold text-slate-900">{{ action() === 'acknowledge' ? 'Acknowledge alert' : 'Dismiss alert' }}</h3>
        <p class="mt-1 text-sm text-slate-500">{{ alert().title }}{{ alert().caregiverName ? ' · ' + alert().caregiverName : '' }}</p>
        <p class="mt-3 text-xs text-slate-500">
          @if (action() === 'acknowledge') {
            Acknowledge when someone in the office has seen the alert and followed up as needed.
          } @else {
            Dismiss when the alert does not need any follow-up (for example, it is not relevant to this visit).
          }
        </p>
        <app-alert type="error" [message]="error()" />

        <label class="wp-label mt-4">Note (optional)</label>
        <textarea rows="3" maxlength="500" class="wp-input" [ngModel]="note()" (ngModelChange)="note.set($event)"
          placeholder="e.g. Called the caregiver, all fine"></textarea>
        <p class="mt-1 text-right text-[11px] text-slate-400">{{ note().length }}/500</p>

        <div class="mt-4 flex justify-end gap-2">
          <button type="button" (click)="closed.emit()" class="wp-btn-ghost">Cancel</button>
          <button type="button" (click)="submit()" [disabled]="busy()" class="wp-btn-primary">
            {{ action() === 'acknowledge' ? 'Acknowledge' : 'Dismiss' }}
          </button>
        </div>
      </div>
    </div>
  `,
})
export class SafetyAlertActionDialog {
  private readonly safety = inject(SafetyService);
  private readonly toast = inject(ToastService);

  readonly alert = input.required<SafetyAlert>();
  readonly action = input.required<SafetyAlertAction>();
  readonly closed = output<void>();
  readonly done = output<SafetyAlert>();

  readonly note = signal('');
  readonly error = signal('');
  readonly busy = signal(false);

  submit(): void {
    const note = this.note().trim() || null;
    if (note && note.length > 500) {
      this.error.set('The note can be at most 500 characters.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    const id = this.alert().alertId;
    const call = this.action() === 'acknowledge' ? this.safety.acknowledge(id, note) : this.safety.dismiss(id, note);
    call.subscribe({
      next: (a) => {
        this.busy.set(false);
        this.toast.success(this.action() === 'acknowledge' ? 'Alert acknowledged.' : 'Alert dismissed.');
        this.done.emit(a);
      },
      error: (err: Error) => {
        this.busy.set(false);
        this.error.set(err.message || 'Could not update the alert.');
      },
    });
  }
}

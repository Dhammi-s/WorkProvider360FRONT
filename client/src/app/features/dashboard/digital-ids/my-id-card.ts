/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { DIGITAL_ID_STATUS_CLASS, DigitalIdCard } from '../../../core/models/digital-id.model';
import { saveFileResponse } from '../../../core/services/billing-http';
import { DigitalIdService } from '../../../core/services/digital-id.service';
import { ToastService } from '../../../core/services/toast.service';
import { IdCard } from '../../../shared/ui/id-card/id-card';
import { pdfError } from './digital-ids';

/** The signed-in staff member's own digital ID card. */
@Component({
  selector: 'app-my-id-card',
  imports: [DatePipe, IdCard],
  template: `
    <section class="mx-auto max-w-lg">
      <h1 class="text-2xl font-extrabold tracking-tight text-slate-900">My ID card</h1>
      <p class="mt-1 text-sm text-slate-500">Show this card at a client's home. They can scan the QR code to check who you are.</p>
      @if (loading()) {
        <p class="py-16 text-center text-sm text-slate-400" role="status">Loading…</p>
      } @else if (error()) {
        <div class="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{{ error() }} <button type="button" class="ml-2 font-semibold underline" (click)="load()">Try again</button></div>
      } @else if (card(); as c) {
        <div class="mt-6 space-y-4">
          <app-id-card [card]="c" side="front" />
          @if (c.design.printBack) { <app-id-card [card]="c" side="back" /> }
          <div class="flex flex-wrap items-center justify-between gap-3">
            <span class="rounded-full px-3 py-1 text-sm font-semibold" [class]="statusClass[c.status]">{{ c.status }}@if (c.expiryDate && c.status === 'Active') { until {{ c.expiryDate | date: 'mediumDate' }} }</span>
            @if (c.status === 'Active' && c.qrImage) { <button type="button" class="wp-btn-primary !px-4 !py-2" [disabled]="busy()" (click)="download()">Download PDF</button> }
          </div>
          @if (c.status !== 'Active' || c.qrMessage) { <p class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">This card cannot be verified at the moment. Ask your office for a new one.</p> }
        </div>
      } @else {
        <div class="wp-card mt-6 py-14 text-center">
          <p class="text-sm font-semibold text-slate-700">You do not have an ID card yet.</p>
          <p class="mt-1 text-sm text-slate-500">Ask your office to make one for you.</p>
        </div>
      }
    </section>
  `,
})
export class MyIdCard {
  private readonly service = inject(DigitalIdService);
  private readonly toast = inject(ToastService);
  readonly statusClass = DIGITAL_ID_STATUS_CLASS;
  readonly card = signal<DigitalIdCard | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly busy = signal(false);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.service.mine().subscribe({
      next: (c) => {
        this.card.set(c);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.error.set(err.message || 'Could not load your ID card.');
        this.loading.set(false);
      },
    });
  }

  download(): void {
    this.busy.set(true);
    this.service.minePdf().subscribe({
      next: (res) => {
        this.busy.set(false);
        saveFileResponse(res, 'my-id-card.pdf');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error(pdfError(err));
      },
    });
  }
}

/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CarePlanRow } from '../../../core/models/care-operations.model';
import { CareOperationsService } from '../../../core/services/care-operations.service';

/** Client page ▸ Main: the client's care plans. Shows nothing without care plan access. */
@Component({
  selector: 'app-client-care-plans',
  imports: [DatePipe, RouterLink],
  template: `
    @if (canView()) {
      <div class="wp-card mt-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-lg font-bold text-slate-900">Care plans</h2>
          @if (canWrite()) { <a routerLink="/dashboard/care-plans/new" [queryParams]="{ clientId: clientId() }" class="wp-btn-ghost !px-3 !py-1.5 text-xs">+ New care plan</a> }
        </div>
        @if (loading()) {
          <p class="mt-3 text-sm text-slate-400" role="status">Loading…</p>
        } @else if (failed()) {
          <p class="mt-3 text-sm text-slate-500">The care plans could not be loaded. <button type="button" class="wp-link" (click)="load(clientId())">Try again</button></p>
        } @else {
          <ul class="mt-3 divide-y divide-slate-100">
            @for (p of plans(); track p.carePlanId) {
              <li class="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div class="min-w-0">
                  <a [routerLink]="['/dashboard/care-plans', p.carePlanId]" class="wp-link">{{ p.title }}</a>
                  <p class="text-xs text-slate-500">{{ p.startDate | date: 'mediumDate' }} – {{ p.endDate ? (p.endDate | date: 'mediumDate') : 'no end date' }} · {{ p.taskCount }} {{ p.taskCount === 1 ? 'task' : 'tasks' }}</p>
                </div>
                <span class="rounded-full px-2.5 py-1 text-xs font-semibold" [class]="p.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'">{{ p.status }}</span>
              </li>
            } @empty {
              <li class="py-2 text-sm text-slate-500">No care plan yet. Without one, caregivers see no task list in the visits of this client.</li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class ClientCarePlans {
  private readonly service = inject(CareOperationsService);
  readonly clientId = input.required<number>();

  readonly canView = computed(() => this.service.canView('carePlans'));
  readonly canWrite = computed(() => this.service.canWrite('carePlans'));
  readonly plans = signal<CarePlanRow[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);

  constructor() {
    this.service.loadAccess().subscribe();
    effect(() => {
      const id = this.clientId();
      if (this.canView()) untracked(() => this.load(id));
    });
  }

  load(clientId: number): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service.carePlans({ clientId, page: 1, pageSize: 100 }).subscribe({
      next: (r) => {
        this.plans.set(r.items);
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }
}

/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  CARE_TASK_CATEGORIES,
  CARE_TIMES_OF_DAY,
  CARE_WEEKDAYS,
  CarePlanTask,
  EVERY_DAY,
} from '../../../core/models/care-operations.model';
import { localDateOnly } from '../../../core/models/scheduler.model';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { ClientService } from '../../../core/services/client.service';
import { ToastService } from '../../../core/services/toast.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { ClientPicker, PickedClient } from '../../../shared/ui/billing/billing-pickers';

interface TaskRow extends CarePlanTask {
  /** Only for the page: new tasks have no id yet. */
  key: number;
  instructions: string;
}

const MAX_TASKS = 100;

/** New / changed care plan with its ordered task list. */
@Component({
  selector: 'app-care-plan-editor',
  imports: [FormsModule, RouterLink, Alert, ClientPicker],
  templateUrl: './care-plan-editor.html',
})
export class CarePlanEditor {
  private readonly service = inject(CareOperationsService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  /** null = a new plan. */
  readonly id: number | null;
  readonly backLink: string;
  readonly categories = CARE_TASK_CATEGORIES;
  readonly times = CARE_TIMES_OF_DAY;
  readonly weekdays = CARE_WEEKDAYS;
  readonly everyDay = EVERY_DAY;
  readonly maxTasks = MAX_TASKS;

  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly error = signal('');
  readonly saving = signal(false);
  readonly submitted = signal(false);

  readonly client = signal<PickedClient | null>(null);
  readonly title = signal('');
  readonly goals = signal('');
  readonly notes = signal('');
  readonly startDate = signal(localDateOnly());
  readonly endDate = signal('');
  readonly tasks = signal<TaskRow[]>([]);
  private nextKey = 1;

  readonly problems = computed(() => {
    const out: string[] = [];
    if (!this.client()) out.push('Choose the client.');
    if (!this.title().trim()) out.push('Enter a title for the plan.');
    if (!this.startDate()) out.push('Enter the start date.');
    if (this.endDate() && this.endDate() < this.startDate()) out.push('The end date must not be before the start date.');
    if (!this.tasks().length) out.push('Add at least one task.');
    if (this.tasks().some((t) => !t.title.trim())) out.push('Every task needs a title.');
    if (this.tasks().some((t) => !t.days)) out.push('Choose at least one day for every task.');
    return out;
  });

  constructor() {
    const route = inject(ActivatedRoute).snapshot;
    const clients = inject(ClientService);
    const id = Number(route.paramMap.get('id'));
    this.id = id > 0 ? id : null;
    this.backLink = this.id ? `/dashboard/care-plans/${this.id}` : '/dashboard/care-plans';
    if (this.id) {
      this.load();
      return;
    }
    this.loaded.set(true);
    this.addTask();
    const clientId = Number(route.queryParamMap.get('clientId'));
    if (clientId > 0) {
      clients.get(clientId).subscribe({
        next: (c) => this.client.set({ clientId: c.clientId, fullName: c.fullName }),
        error: () => {}, // the client can still be chosen by hand
      });
    }
  }

  load(): void {
    if (!this.id) return;
    this.loading.set(true);
    this.error.set('');
    this.service.carePlan(this.id).subscribe({
      next: (p) => {
        this.client.set({ clientId: p.clientId, fullName: p.clientName });
        this.title.set(p.title);
        this.goals.set(p.goals ?? '');
        this.notes.set(p.notes ?? '');
        this.startDate.set(p.startDate.slice(0, 10));
        this.endDate.set(p.endDate?.slice(0, 10) ?? '');
        this.tasks.set(p.tasks.map((t) => ({ ...t, instructions: t.instructions ?? '', key: this.nextKey++ })));
        this.loaded.set(true);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.error.set(err.message || 'Could not load the care plan.');
        this.loading.set(false);
      },
    });
  }

  // ------------------------------------------------------------------ tasks

  addTask(): void {
    if (this.tasks().length >= MAX_TASKS) return;
    this.tasks.update((list) => [
      ...list,
      {
        key: this.nextKey++,
        carePlanTaskId: null,
        category: 'PersonalCare',
        title: '',
        instructions: '',
        days: EVERY_DAY,
        timeOfDay: 'Any',
        isRequired: false,
      },
    ]);
  }

  patchTask(key: number, change: Partial<TaskRow>): void {
    this.tasks.update((list) => list.map((t) => (t.key === key ? { ...t, ...change } : t)));
  }

  hasDay(task: TaskRow, bit: number): boolean {
    return (task.days & bit) !== 0;
  }

  toggleDay(task: TaskRow, bit: number): void {
    this.patchTask(task.key, { days: task.days ^ bit });
  }

  move(index: number, step: -1 | 1): void {
    const list = [...this.tasks()];
    const to = index + step;
    if (to < 0 || to >= list.length) return;
    [list[index], list[to]] = [list[to], list[index]];
    this.tasks.set(list);
  }

  removeTask(key: number): void {
    this.tasks.update((list) => list.filter((t) => t.key !== key));
  }

  // ------------------------------------------------------------------ save

  save(): void {
    this.submitted.set(true);
    this.error.set('');
    const client = this.client();
    if (this.saving() || this.problems().length || !client) return;
    this.saving.set(true);
    this.service
      .saveCarePlan(this.id, {
        clientId: client.clientId,
        title: this.title().trim(),
        goals: this.goals().trim() || null,
        notes: this.notes().trim() || null,
        startDate: this.startDate(),
        endDate: this.endDate() || null,
        tasks: this.tasks().map((t) => ({
          carePlanTaskId: t.carePlanTaskId,
          category: t.category,
          title: t.title.trim(),
          instructions: t.instructions.trim() || null,
          days: t.days,
          timeOfDay: t.timeOfDay,
          isRequired: t.isRequired,
        })),
      })
      .subscribe({
        next: (p) => {
          this.saving.set(false);
          this.toast.success('Care plan saved.');
          this.router.navigate(['/dashboard/care-plans', p.carePlanId]);
        },
        error: (err: Error) => {
          this.saving.set(false);
          this.error.set(err.message || 'Could not save the care plan.');
        },
      });
  }
}

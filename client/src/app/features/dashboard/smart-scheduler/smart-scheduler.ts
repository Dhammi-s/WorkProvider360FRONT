/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiError, apiErrorLines } from '../../../core/models/api-response.model';
import { Office } from '../../../core/models/office.model';
import { addDaysDateOnly, localDateOnly, wallDate, wallRange, wallTime } from '../../../core/models/scheduler.model';
import { ServiceType } from '../../../core/models/service-type.model';
import {
  SMART_GOALS,
  SMART_PROPOSAL_STATUSES,
  SMART_RUN_STATUSES,
  SMART_WEIGHT_KEYS,
  SmartAiRule,
  SmartAlternative,
  SmartApplyResult,
  SmartCaregiverPlan,
  SmartCaregiverShift,
  SmartGoal,
  SmartIdName,
  SmartProposalStatus,
  SmartRunStatus,
  SmartScheduleProposal,
  SmartScheduleRun,
  SmartSchedulerSettings,
  SmartWeights,
  StartSmartRunRequest,
  isRunFinished,
  proposalStatusClass,
  runStatusClass,
  scoreClass,
  smartBlockedMessage,
  smartGoalLabel,
  smartUtc,
  topReasons,
} from '../../../core/models/smart-scheduler.model';
import { ClientService } from '../../../core/services/client.service';
import { OfficeService } from '../../../core/services/office.service';
import { ServiceTypeService } from '../../../core/services/service-type.service';
import { SmartSchedulerService } from '../../../core/services/smart-scheduler.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { Paginator } from '../../../shared/ui/paginator/paginator';
import { SmartCaregiversTab } from './smart-caregivers/smart-caregivers';

type Tab = 'proposals' | 'unfilled' | 'by-caregiver' | 'caregivers' | 'history';

const POLL_MS = 2000;
const POLL_MAX_MS = 2 * 60 * 1000;
const AI_UNAVAILABLE = 'AI is not available right now. Set the options by hand.';

/**
 * Scheduling ▸ Smart Scheduler (ADR-0012): set up a run (office, dates, goal, filters, Ask AI),
 * follow its progress, review the proposals and apply them; caregivers' limits and time off;
 * past runs. Shift times are office wall-clock and are shown as-is.
 */
@Component({
  selector: 'app-smart-scheduler',
  imports: [FormsModule, DatePipe, DecimalPipe, CurrencyPipe, RouterLink, Paginator, ConfirmDialog, SmartCaregiversTab],
  templateUrl: './smart-scheduler.html',
})
export class SmartScheduler {
  private readonly smart = inject(SmartSchedulerService);
  private readonly officeService = inject(OfficeService);
  private readonly clientService = inject(ClientService);
  private readonly serviceTypeService = inject(ServiceTypeService);
  private readonly toast = inject(ToastService);

  readonly access = this.smart.access;
  readonly canManage = computed(() => !!this.access()?.canManage);
  readonly canApply = computed(() => !!this.access()?.canApply);
  readonly isSuperAdmin = computed(() => !!this.access()?.isSuperAdmin);
  readonly aiAvailable = computed(() => !!this.access()?.aiAvailable);

  readonly goals = SMART_GOALS;
  readonly weightKeys = SMART_WEIGHT_KEYS;
  readonly proposalStatuses = SMART_PROPOSAL_STATUSES;
  readonly runStatuses = SMART_RUN_STATUSES;
  readonly wallRange = wallRange;
  readonly wallDate = wallDate;
  readonly wallTime = wallTime;
  readonly utc = smartUtc;
  readonly goalLabel = smartGoalLabel;
  readonly scoreClass = scoreClass;
  readonly runStatusClass = runStatusClass;
  readonly proposalStatusClass = proposalStatusClass;
  readonly topReasons = topReasons;

  readonly blocked = signal('');
  readonly showSettingsLink = signal(false);
  readonly ready = signal(false);
  readonly settings = signal<SmartSchedulerSettings | null>(null);

  // ------------------------------------------------------------------ setup
  readonly offices = signal<Office[]>([]);
  readonly officeId = signal<string | null>(null);
  readonly from = signal(localDateOnly());
  readonly to = signal(localDateOnly(6));
  readonly goal = signal<SmartGoal>('Balanced');
  readonly weights = signal<SmartWeights>({ continuity: 25, compatibility: 20, travel: 20, overtime: 15, workload: 10, cost: 10 });
  readonly replan = signal(false);
  readonly serviceTypes = signal<ServiceType[]>([]);
  readonly serviceFilter = signal<Set<number>>(new Set());
  readonly clientFilter = signal<SmartIdName[]>([]);
  readonly clientQuery = signal('');
  readonly clientOptions = signal<SmartIdName[]>([]);
  readonly clientPickerOpen = signal(false);
  readonly setupError = signal('');
  readonly starting = signal(false);

  readonly maxDays = computed(() => this.settings()?.maxHorizonDays ?? 14);
  readonly maxTo = computed(() => addDaysDateOnly(this.from(), this.maxDays() - 1));
  readonly today = localDateOnly();

  // ------------------------------------------------------------------ Ask AI
  readonly prompt = signal('');
  readonly parsing = signal(false);
  readonly aiError = signal('');
  readonly aiGoal = signal<SmartGoal | null>(null);
  readonly aiWeights = signal<SmartWeights | null>(null);
  readonly aiClients = signal<SmartIdName[]>([]);
  readonly aiServices = signal<SmartIdName[]>([]);
  readonly aiRules = signal<SmartAiRule[]>([]);
  readonly notUnderstood = signal<string[]>([]);
  readonly hasAiChips = computed(
    () =>
      !!this.aiGoal() ||
      !!this.aiWeights() ||
      this.aiClients().length > 0 ||
      this.aiServices().length > 0 ||
      this.aiRules().length > 0,
  );

  // ------------------------------------------------------------------ run + polling
  readonly run = signal<SmartScheduleRun | null>(null);
  readonly polling = signal(false);
  readonly pollTimedOut = signal(false);
  readonly now = signal(Date.now());
  readonly cancelling = signal(false);
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private pollStartedAt = 0;

  readonly finished = computed(() => isRunFinished(this.run()?.status));
  readonly elapsed = computed(() => {
    const r = this.run();
    if (!r) return '';
    const start = Date.parse(smartUtc(r.startedOn ?? r.createdOn) ?? '');
    const end = r.completedOn ? Date.parse(smartUtc(r.completedOn) ?? '') : this.now();
    if (!Number.isFinite(start) || !Number.isFinite(end)) return '';
    const s = Math.max(0, Math.round((end - start) / 1000));
    return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
  });
  readonly filledPct = computed(() => {
    const r = this.run();
    return r && r.shiftCount > 0 ? Math.round((100 * r.proposedCount) / r.shiftCount) : 0;
  });

  // ------------------------------------------------------------------ results
  readonly tab = signal<Tab>('proposals');

  readonly proposals = signal<SmartScheduleProposal[]>([]);
  readonly proposalTotal = signal(0);
  readonly proposalPage = signal(1);
  readonly proposalPageSize = signal(100);
  readonly proposalStatus = signal<SmartProposalStatus | ''>('Proposed');
  readonly proposalsLoading = signal(false);
  readonly proposalsError = signal('');
  readonly selected = signal<Set<number>>(new Set());
  readonly rowBusy = signal<number | null>(null);
  readonly altOpen = signal<number | null>(null);

  readonly unfilled = signal<SmartScheduleProposal[]>([]);
  readonly unfilledTotal = signal(0);
  readonly unfilledPage = signal(1);
  readonly unfilledLoading = signal(false);

  readonly plan = signal<SmartCaregiverPlan[]>([]);
  readonly planLoading = signal(false);
  readonly planLoaded = signal(false);
  readonly planError = signal('');

  readonly confirmApply = signal(false);
  readonly applying = signal(false);
  readonly applyResult = signal<SmartApplyResult | null>(null);

  readonly selectable = computed(() =>
    this.canApply() && this.run()?.status === 'Completed'
      ? this.proposals().filter((p) => p.status === 'Proposed')
      : [],
  );
  readonly allSelected = computed(() => {
    const sel = this.selected();
    const rows = this.selectable();
    return rows.length > 0 && rows.every((p) => sel.has(p.proposalId));
  });
  readonly showCurrent = computed(() => !!this.run()?.options?.replanAssigned);

  /** Days of the run (for the By caregiver grid). */
  readonly runDays = computed(() => {
    const r = this.run();
    if (!r) return [] as string[];
    const out: string[] = [];
    let d = r.from.slice(0, 10);
    const end = r.to.slice(0, 10);
    for (let i = 0; i < 31 && d <= end; i++) {
      out.push(d);
      d = addDaysDateOnly(d, 1);
    }
    return out;
  });

  // ------------------------------------------------------------------ history
  readonly history = signal<SmartScheduleRun[]>([]);
  readonly historyTotal = signal(0);
  readonly historyPage = signal(1);
  readonly historyPageSize = signal(20);
  readonly historyStatus = signal<SmartRunStatus | ''>('');
  readonly historyLoading = signal(false);
  readonly historyError = signal('');
  readonly historyLoaded = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopPolling());
    this.smart.loadAccess(true).subscribe((a) => {
      const msg = smartBlockedMessage(a);
      if (msg) {
        this.blocked.set(msg);
        this.showSettingsLink.set(!!a?.entitled && a.canView && !a.enabled);
        return;
      }
      this.officeId.set(a!.officeId ?? null);
      if (a!.isSuperAdmin) this.loadOffices();
      this.serviceTypeService.active().subscribe({ next: (s) => this.serviceTypes.set(s), error: () => {} });
      this.smart.getSettings().subscribe({
        next: (s) => {
          this.settings.set(s);
          this.goal.set(s.defaultGoal);
          this.weights.set({ ...s.weights });
          this.replan.set(s.replanAssignedDefault);
          this.to.set(addDaysDateOnly(this.from(), Math.max(1, Math.min(s.defaultHorizonDays, s.maxHorizonDays)) - 1));
          this.ready.set(true);
        },
        error: () => this.ready.set(true),
      });
    });
  }

  private loadOffices(): void {
    this.officeService.list().subscribe({
      next: (list) => {
        const active = list.filter((o) => o.isActive);
        this.offices.set(active);
        if (!this.officeId() && active.length) this.officeId.set(active[0].officeId);
      },
      error: () => this.offices.set([]),
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.altOpen.set(null);
    this.clientPickerOpen.set(false);
  }

  // ------------------------------------------------------------------ setup actions

  setOffice(id: string | null): void {
    this.officeId.set(id || null);
    // Clients and AI chips belong to an office.
    this.clientFilter.set([]);
    this.clearAi();
    if (this.tab() === 'history') this.loadHistory();
  }

  setFrom(v: string): void {
    this.from.set(v || this.today);
    if (this.to() < this.from()) this.to.set(this.from());
    if (this.to() > this.maxTo()) this.to.set(this.maxTo());
  }

  setWeight(key: keyof SmartWeights, value: unknown): void {
    this.weights.update((w) => ({ ...w, [key]: Number(value) }));
  }

  recommendedWeights(): void {
    const s = this.settings();
    if (s) this.weights.set({ ...s.recommendedWeights });
  }

  toggleService(id: number): void {
    this.serviceFilter.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  searchClients(q: string): void {
    this.clientQuery.set(q);
    if (!q.trim()) {
      this.clientOptions.set([]);
      this.clientPickerOpen.set(false);
      return;
    }
    this.clientService.list(1, 8, { status: 'Active', search: q.trim(), officeId: this.officeId() ?? undefined }).subscribe({
      next: (res) => {
        const taken = new Set(this.clientFilter().map((c) => c.id));
        this.clientOptions.set(res.items.filter((c) => !taken.has(c.clientId)).map((c) => ({ id: c.clientId, name: c.fullName })));
        this.clientPickerOpen.set(true);
      },
      error: () => this.clientOptions.set([]),
    });
  }

  addClient(c: SmartIdName): void {
    if (!this.clientFilter().some((x) => x.id === c.id)) this.clientFilter.update((l) => [...l, c]);
    this.clientQuery.set('');
    this.clientOptions.set([]);
    this.clientPickerOpen.set(false);
  }

  removeClient(id: number): void {
    this.clientFilter.update((l) => l.filter((c) => c.id !== id));
  }

  // ------------------------------------------------------------------ Ask AI

  understand(): void {
    const text = this.prompt().trim();
    if (!text) return;
    if (this.isSuperAdmin() && !this.officeId()) {
      this.aiError.set('Pick an office first.');
      return;
    }
    this.parsing.set(true);
    this.aiError.set('');
    this.smart.parse(text, this.officeId()).subscribe({
      next: (r) => {
        this.parsing.set(false);
        this.aiGoal.set(r.goal && r.goal !== 'Custom' ? r.goal : null);
        this.aiWeights.set(r.weights ?? null);
        this.aiClients.set(r.onlyClients ?? []);
        this.aiServices.set(r.onlyServiceTypes ?? []);
        this.aiRules.set(r.rules ?? []);
        this.notUnderstood.set(r.notUnderstood ?? []);
        if (!this.hasAiChips() && !this.notUnderstood().length) this.aiError.set('Nothing was understood. Try rephrasing, or set the options by hand.');
      },
      error: (err: ApiError) => {
        this.parsing.set(false);
        this.aiError.set(err?.status === 503 ? AI_UNAVAILABLE : apiErrorLines(err, AI_UNAVAILABLE).message || AI_UNAVAILABLE);
      },
    });
  }

  clearAi(): void {
    this.aiGoal.set(null);
    this.aiWeights.set(null);
    this.aiClients.set([]);
    this.aiServices.set([]);
    this.aiRules.set([]);
    this.notUnderstood.set([]);
    this.aiError.set('');
  }

  removeAiClient(id: number): void {
    this.aiClients.update((l) => l.filter((c) => c.id !== id));
  }

  removeAiService(id: number): void {
    this.aiServices.update((l) => l.filter((c) => c.id !== id));
  }

  removeAiRule(index: number): void {
    this.aiRules.update((l) => l.filter((_, i) => i !== index));
  }

  weightsText(w: SmartWeights): string {
    return this.weightKeys
      .filter((k) => w[k.key] > 0)
      .map((k) => `${k.label} ${w[k.key]}`)
      .join(' · ');
  }

  ruleDays(r: SmartAiRule): string {
    return r.weekdays?.length ? r.weekdays.join(', ') : 'Every day';
  }

  names(list: SmartIdName[] | null | undefined): string {
    return (list ?? []).map((x) => x.name).join(', ');
  }

  // ------------------------------------------------------------------ start a run

  startRun(): void {
    this.setupError.set('');
    const officeId = this.officeId();
    if (this.isSuperAdmin() && !officeId) {
      this.setupError.set('Pick an office.');
      return;
    }
    const from = this.from();
    const to = this.to();
    if (!from || !to || to < from) {
      this.setupError.set('Pick a valid date range: "To" must be on or after "From".');
      return;
    }
    if (from < this.today) {
      this.setupError.set('The plan cannot start in the past.');
      return;
    }
    if (to > this.maxTo()) {
      this.setupError.set(`A plan can cover at most ${this.maxDays()} days.`);
      return;
    }

    // AI chips take precedence over the hand-set goal; kept AI weights mean a custom goal.
    const aiWeights = this.aiWeights();
    let goal: SmartGoal = this.aiGoal() ?? this.goal();
    let weights: SmartWeights | null = goal === 'Custom' ? this.weights() : null;
    if (aiWeights) {
      goal = 'Custom';
      weights = aiWeights;
    }
    if (weights && this.weightKeys.every((k) => !weights![k.key])) {
      this.setupError.set('At least one weight must be above 0.');
      return;
    }

    const clientIds = unique([...this.clientFilter().map((c) => c.id), ...this.aiClients().map((c) => c.id)]);
    const serviceTypeIds = unique([...this.serviceFilter(), ...this.aiServices().map((s) => s.id)]);
    const rules = this.aiRules().map((r) => ({
      clientId: r.clientId,
      weekdays: r.weekdays?.length ? r.weekdays : null,
      requireAttributeIds: r.requireAttributes?.length ? r.requireAttributes.map((a) => a.id) : null,
      requireUserId: r.requireCaregiver?.id ?? null,
      avoidUserIds: r.avoidCaregivers?.length ? r.avoidCaregivers.map((c) => c.id) : null,
    }));

    const body: StartSmartRunRequest = {
      officeId: officeId ?? null,
      from,
      to,
      goal,
      weights,
      replanAssigned: this.replan(),
      clientIds: clientIds.length ? clientIds : null,
      serviceTypeIds: serviceTypeIds.length ? serviceTypeIds : null,
      rules: rules.length ? rules : null,
      aiPrompted: this.hasAiChips(),
    };

    this.starting.set(true);
    this.smart.startRun(body).subscribe({
      next: ({ runId }) => {
        this.starting.set(false);
        this.resetResults();
        this.tab.set('proposals');
        this.openRun(runId);
      },
      error: (err) => {
        this.starting.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not start the run.');
        this.setupError.set([message, ...errors].filter(Boolean).join(' '));
      },
    });
  }

  // ------------------------------------------------------------------ run state

  /** Loads a run (new or from History) and polls it until it finishes. */
  openRun(runId: number): void {
    this.stopPolling();
    this.smart.run(runId).subscribe({
      next: (r) => this.onRun(r, true),
      error: (err) => this.toast.error(apiErrorLines(err, 'Could not load the run.').message),
    });
  }

  private onRun(r: SmartScheduleRun, fresh: boolean): void {
    const wasFinished = this.finished();
    this.run.set(r);
    if (isRunFinished(r.status)) {
      this.stopPolling();
      if (r.status === 'Completed' && (fresh || !wasFinished)) {
        this.loadResults();
        // The AI summary is written just after the results: read the run once more to pick it up.
        if (!fresh && !r.summary && this.aiAvailable()) {
          this.pollTimer = setTimeout(() => this.refreshRun(), 5000);
        }
      }
      return;
    }
    if (fresh) this.startPolling();
  }

  private startPolling(): void {
    this.stopPolling();
    this.polling.set(true);
    this.pollTimedOut.set(false);
    this.pollStartedAt = Date.now();
    this.now.set(Date.now());
    this.tickTimer = setInterval(() => this.now.set(Date.now()), 1000);
    this.schedulePoll();
  }

  private schedulePoll(): void {
    this.pollTimer = setTimeout(() => this.poll(), POLL_MS);
  }

  private poll(): void {
    const r = this.run();
    if (!r) return this.stopPolling();
    if (Date.now() - this.pollStartedAt > POLL_MAX_MS) {
      this.stopPolling();
      this.pollTimedOut.set(true);
      return;
    }
    this.smart.run(r.runId).subscribe({
      next: (fresh) => {
        if (this.run()?.runId !== fresh.runId) return;
        this.onRun(fresh, false);
        if (!isRunFinished(fresh.status) && this.polling()) this.schedulePoll();
      },
      error: () => {
        if (this.polling()) this.schedulePoll();
      },
    });
  }

  private stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.pollTimer = null;
    this.tickTimer = null;
    this.polling.set(false);
  }

  /** "Check again" after the 2-minute polling window ran out. */
  resumePolling(): void {
    const r = this.run();
    if (r) this.openRun(r.runId);
  }

  cancelRun(): void {
    const r = this.run();
    if (!r || this.finished()) return;
    this.cancelling.set(true);
    this.smart.cancelRun(r.runId).subscribe({
      next: (x) => {
        this.cancelling.set(false);
        this.run.set(x);
        this.stopPolling();
        this.toast.success('Run cancelled.');
      },
      error: (err) => {
        this.cancelling.set(false);
        this.toast.error(apiErrorLines(err, 'Could not cancel the run.').message);
      },
    });
  }

  closeRun(): void {
    this.stopPolling();
    this.run.set(null);
    this.resetResults();
  }

  private resetResults(): void {
    this.proposals.set([]);
    this.proposalTotal.set(0);
    this.proposalPage.set(1);
    this.proposalStatus.set('Proposed');
    this.selected.set(new Set());
    this.unfilled.set([]);
    this.unfilledTotal.set(0);
    this.unfilledPage.set(1);
    this.plan.set([]);
    this.planLoaded.set(false);
    this.planError.set('');
    this.pollTimedOut.set(false);
    this.applyResult.set(null);
  }

  private loadResults(): void {
    this.loadProposals();
    this.loadUnfilled();
    this.planLoaded.set(false);
    if (this.tab() === 'by-caregiver') this.loadPlan();
  }

  private refreshRun(): void {
    const r = this.run();
    if (!r) return;
    this.smart.run(r.runId).subscribe({ next: (x) => this.run.set(x), error: () => {} });
  }

  showTab(t: Tab): void {
    this.tab.set(t);
    this.altOpen.set(null);
    if (t === 'by-caregiver' && this.run()?.status === 'Completed' && !this.planLoaded()) this.loadPlan();
    if (t === 'history' && !this.historyLoaded()) this.loadHistory();
  }

  // ------------------------------------------------------------------ proposals

  loadProposals(): void {
    const r = this.run();
    if (!r) return;
    this.proposalsLoading.set(true);
    this.proposalsError.set('');
    this.selected.set(new Set());
    this.smart
      .proposals(r.runId, { status: this.proposalStatus(), page: this.proposalPage(), pageSize: this.proposalPageSize() })
      .subscribe({
        next: (res) => {
          this.proposals.set(res.items);
          this.proposalTotal.set(res.total);
          this.proposalsLoading.set(false);
        },
        error: (err) => {
          this.proposalsError.set(apiErrorLines(err, 'Could not load the proposals.').message);
          this.proposalsLoading.set(false);
        },
      });
  }

  setProposalStatus(s: SmartProposalStatus | ''): void {
    this.proposalStatus.set(s);
    this.proposalPage.set(1);
    this.loadProposals();
  }

  onProposalPage(p: number): void {
    this.proposalPage.set(p);
    this.loadProposals();
  }

  onProposalPageSize(n: number): void {
    this.proposalPageSize.set(Math.min(n, 200));
    this.proposalPage.set(1);
    this.loadProposals();
  }

  isSelectable(p: SmartScheduleProposal): boolean {
    return this.canApply() && this.run()?.status === 'Completed' && p.status === 'Proposed';
  }

  toggleRow(id: number): void {
    this.selected.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  toggleAll(): void {
    if (this.allSelected()) this.selected.set(new Set());
    else this.selected.set(new Set(this.selectable().slice(0, 200).map((p) => p.proposalId)));
  }

  toggleAlternatives(id: number, event: Event): void {
    event.stopPropagation();
    this.altOpen.set(this.altOpen() === id ? null : id);
  }

  choose(p: SmartScheduleProposal, alt: SmartAlternative): void {
    const r = this.run();
    if (!r || !this.canManage()) return;
    this.altOpen.set(null);
    this.rowBusy.set(p.proposalId);
    this.smart.choose(r.runId, p.proposalId, alt.userId).subscribe({
      next: (updated) => {
        this.rowBusy.set(null);
        this.replaceRow(updated);
        this.toast.success(`${alt.fullName} chosen.`);
        this.planLoaded.set(false);
      },
      error: (err) => {
        this.rowBusy.set(null);
        this.toast.error(apiErrorLines(err, 'Could not choose this caregiver.').message);
      },
    });
  }

  reject(p: SmartScheduleProposal): void {
    const r = this.run();
    if (!r || !this.canManage()) return;
    this.rowBusy.set(p.proposalId);
    this.smart.reject(r.runId, p.proposalId).subscribe({
      next: (updated) => {
        this.rowBusy.set(null);
        this.replaceRow(updated);
        this.selected.update((set) => {
          const next = new Set(set);
          next.delete(p.proposalId);
          return next;
        });
        this.toast.success('Proposal rejected.');
        this.planLoaded.set(false);
      },
      error: (err) => {
        this.rowBusy.set(null);
        this.toast.error(apiErrorLines(err, 'Could not reject the proposal.').message);
      },
    });
  }

  private replaceRow(updated: SmartScheduleProposal): void {
    this.proposals.update((list) => list.map((x) => (x.proposalId === updated.proposalId ? updated : x)));
  }

  askApply(): void {
    const n = this.selected().size;
    if (!n || !this.canApply()) return;
    if (n > 200) {
      this.toast.error('Apply at most 200 proposals at a time.');
      return;
    }
    this.confirmApply.set(true);
  }

  apply(): void {
    const r = this.run();
    const ids = [...this.selected()];
    this.confirmApply.set(false);
    if (!r || !ids.length) return;
    // Keep the rows as they were, so the result dialog can name each shift after the list reloads.
    this.applyRows = new Map(this.proposals().map((p) => [p.proposalId, p]));
    this.applying.set(true);
    this.smart.apply(r.runId, ids).subscribe({
      next: (res) => {
        this.applying.set(false);
        this.applyResult.set(res);
        this.selected.set(new Set());
        this.refreshRun();
        this.loadProposals();
        this.planLoaded.set(false);
      },
      error: (err) => {
        this.applying.set(false);
        const { message, errors } = apiErrorLines(err, 'Could not apply the proposals.');
        this.toast.error([message, ...errors].filter(Boolean).join(' '));
      },
    });
  }

  private applyRows = new Map<number, SmartScheduleProposal>();

  /** The shift / caregiver an apply-result row belongs to. */
  resultRow(proposalId: number): SmartScheduleProposal | undefined {
    return this.applyRows.get(proposalId);
  }

  // ------------------------------------------------------------------ could not fill

  loadUnfilled(): void {
    const r = this.run();
    if (!r) return;
    this.unfilledLoading.set(true);
    this.smart.proposals(r.runId, { status: 'Unfilled', page: this.unfilledPage(), pageSize: 100 }).subscribe({
      next: (res) => {
        this.unfilled.set(res.items);
        this.unfilledTotal.set(res.total);
        this.unfilledLoading.set(false);
      },
      error: () => this.unfilledLoading.set(false),
    });
  }

  onUnfilledPage(p: number): void {
    this.unfilledPage.set(p);
    this.loadUnfilled();
  }

  // ------------------------------------------------------------------ by caregiver

  loadPlan(): void {
    const r = this.run();
    if (!r) return;
    this.planLoading.set(true);
    this.planError.set('');
    this.smart.caregiverPlan(r.runId).subscribe({
      next: (list) => {
        this.plan.set(list);
        this.planLoading.set(false);
        this.planLoaded.set(true);
      },
      error: (err) => {
        this.planError.set(apiErrorLines(err, 'Could not load the caregiver view.').message);
        this.planLoading.set(false);
      },
    });
  }

  shiftsOn(c: SmartCaregiverPlan, day: string): SmartCaregiverShift[] {
    return c.shifts.filter((s) => s.start.slice(0, 10) === day);
  }

  // ------------------------------------------------------------------ history

  loadHistory(): void {
    this.historyLoading.set(true);
    this.historyError.set('');
    this.smart
      .runs({
        officeId: this.isSuperAdmin() ? this.officeId() : null,
        status: this.historyStatus(),
        page: this.historyPage(),
        pageSize: this.historyPageSize(),
      })
      .subscribe({
        next: (res) => {
          this.history.set(res.items);
          this.historyTotal.set(res.total);
          this.historyLoading.set(false);
          this.historyLoaded.set(true);
        },
        error: (err) => {
          this.historyError.set(apiErrorLines(err, 'Could not load past runs.').message);
          this.historyLoading.set(false);
        },
      });
  }

  setHistoryStatus(s: SmartRunStatus | ''): void {
    this.historyStatus.set(s);
    this.historyPage.set(1);
    this.loadHistory();
  }

  onHistoryPage(p: number): void {
    this.historyPage.set(p);
    this.loadHistory();
  }

  onHistoryPageSize(n: number): void {
    this.historyPageSize.set(n);
    this.historyPage.set(1);
    this.loadHistory();
  }

  openFromHistory(r: SmartScheduleRun): void {
    this.resetResults();
    this.tab.set('proposals');
    this.openRun(r.runId);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  hours(minutes: number | null | undefined): number {
    return Math.round(((minutes ?? 0) / 60) * 10) / 10;
  }
}

function unique(ids: number[]): number[] {
  return [...new Set(ids)];
}

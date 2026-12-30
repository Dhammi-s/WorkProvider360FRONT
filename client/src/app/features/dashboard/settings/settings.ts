/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   Date         : 2026-07-31
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BillingService } from '../../../core/services/billing.service';
import { BillingSettingsTab } from './billing-settings/billing-settings';
import { Question } from '../../../core/models/application.model';
import { DEFAULT_LOGIN_CONTENT, LoginContent } from '../../../core/models/login-content.model';
import { AccessLevel, SchedulingAccess } from '../../../core/models/scheduler.model';
import { AUTHORIZATION_POLICIES, AuthorizationLimitPolicy } from '../../../core/models/authorization.model';
import { MeetingAccessLevel, MeetingAccess, MeetingSettings } from '../../../core/models/meeting.model';
import { ApplicationService } from '../../../core/services/application.service';
import { ClientService } from '../../../core/services/client.service';
import { ClientAccess, ClientSettings } from '../../../core/models/client.model';
import { AuthService } from '../../../core/services/auth.service';
import { BrandingService } from '../../../core/services/branding.service';
import { AnnouncementService } from '../../../core/services/announcement.service';
import { LogService } from '../../../core/services/log.service';
import { SchedulerService } from '../../../core/services/scheduler.service';
import { MeetingService } from '../../../core/services/meeting.service';
import { AnalysisService } from '../../../core/services/analysis.service';
import { PushService } from '../../../core/services/push.service';
import { PushEvent } from '../../../core/models/push.model';
import { AnalysisAccessLevel, AnalysisModule } from '../../../core/models/analysis.model';
import { Alert } from '../../../shared/ui/alert/alert';
import { LogoUploader } from '../branding/logo-uploader';
import { EmailBannerUploader } from '../branding/email-banner-uploader';
import { AgencyTimeZoneCard } from './agency-time-zone/agency-time-zone';
import { SchedulingAutomationCard } from './scheduling-automation/scheduling-automation';
import { CareAttributesSettings } from './care-attributes/care-attributes';
import { MessageSettingsTab } from './message-settings/message-settings';
import { MessageService } from '../../../core/services/message.service';
import { SafetyService } from '../../../core/services/safety.service';
import { SafetySettingsCard } from './safety-settings/safety-settings';
import { SmartSchedulerService } from '../../../core/services/smart-scheduler.service';
import { SmartSchedulerSettingsCard } from './smart-scheduler-settings/smart-scheduler-settings';
import { DigitalIdService } from '../../../core/services/digital-id.service';
import { DigitalIdSettingsCard } from './digital-id-settings/digital-id-settings';
import { CareOperationsService } from '../../../core/services/care-operations.service';
import { CareOperationsSettingsCard } from './care-operations-settings/care-operations-settings';

/** Workspace settings: application form (SuperAdmin) + scheduling access & defaults. */
interface SettingsTab {
  id: string;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-settings',
  imports: [FormsModule, RouterLink, Alert, LogoUploader, AgencyTimeZoneCard, EmailBannerUploader, SchedulingAutomationCard, CareAttributesSettings, BillingSettingsTab, MessageSettingsTab, SafetySettingsCard, SmartSchedulerSettingsCard, DigitalIdSettingsCard, CareOperationsSettingsCard],
  templateUrl: './settings.html',
})
export class Settings {
  private readonly service = inject(ApplicationService);
  private readonly scheduler = inject(SchedulerService);
  private readonly meetingSvc = inject(MeetingService);
  private readonly logs = inject(LogService);
  private readonly announcements = inject(AnnouncementService);
  private readonly auth = inject(AuthService);
  private readonly branding = inject(BrandingService);
  private readonly clients = inject(ClientService);
  private readonly analysis = inject(AnalysisService);
  private readonly push = inject(PushService);

  readonly user = this.auth.user;
  readonly isSuperAdmin = computed(() => this.auth.roleName() === 'SuperAdmin');
  readonly isAdmin = computed(() => this.auth.roleName() === 'Admin');

  readonly activeTab = signal<string>('profile');

  // ---- Billing (Settings ▸ Billing): SuperAdmin edits; billing Read can view ----
  private readonly billingService = inject(BillingService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly showBilling = computed(() => this.isSuperAdmin() || this.billingService.canView());

  // ---- Messages (Settings ▸ Messages): SuperAdmin edits; Admin / Manager with message access view ----
  private readonly messageService = inject(MessageService);
  readonly canEditMessages = computed(() => this.isSuperAdmin() || this.messageService.canManageSettings());
  readonly showMessages = computed(
    () =>
      this.canEditMessages() ||
      ((this.auth.roleName() === 'Admin' || this.auth.roleName() === 'Manager') && this.messageService.canView()),
  );
  // ---- Safety (Settings ▸ Safety, ADR-0011): entitled agency + view access; stays visible when monitoring is off ----
  private readonly safetyService = inject(SafetyService);
  readonly showSafety = computed(() => {
    const a = this.safetyService.access();
    return !!a && a.entitled && a.canView;
  });
  // ---- Smart Scheduler (Settings ▸ Smart Scheduler, ADR-0012): entitled agency + view access; stays visible when switched off ----
  private readonly smartSchedulerService = inject(SmartSchedulerService);
  readonly showSmartScheduler = computed(() => {
    const a = this.smartSchedulerService.access();
    return !!a && a.entitled && a.canView;
  });
  // ---- ID Cards (Settings ▸ ID Cards, ADR-0013): everyone who can see cards; edited by Super Admin and Admins who make cards ----
  private readonly digitalIdService = inject(DigitalIdService);
  readonly showDigitalIds = this.digitalIdService.canView;
  // ---- Care operations (Settings ▸ Care Operations, ADR-0016): Super Admin, and only when the feature is available ----
  private readonly careService = inject(CareOperationsService);
  readonly showCareOperations = this.careService.canManageSettings;
  /** Stripe / QuickBooks OAuth return values (?stripe= / ?qbo=). */
  readonly stripeReturn = signal<string | null>(null);
  readonly qboReturn = signal<string | null>(null);
  /** ?tab= requested before its tab became visible (e.g. billing access still loading). */
  private readonly pendingTab = signal<string | null>(null);

  readonly tabs = computed<SettingsTab[]>(() => {
    const t: SettingsTab[] = [
      { id: 'profile', label: 'Company Profile', icon: 'M3 21h18M4 21V7l8-4 8 4v14M9 9h1m4 0h1M9 13h1m4 0h1M9 17h1m4 0h1' },
    ];
    if (this.isSuperAdmin() || this.isAdmin())
      t.push({ id: 'team', label: 'Team Members', icon: 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-1.13a4 4 0 10-4-4 4 4 0 004 4z' });
    if (this.schedAccess()?.canManageAccess)
      t.push({ id: 'roles', label: 'Roles & Permissions', icon: 'M12 2l7 4v6c0 5-3.5 8-7 10-3.5-2-7-5-7-10V6l7-4z' });
    if (this.showScheduling())
      t.push({ id: 'scheduling', label: 'Scheduling', icon: 'M8 7V3m8 4V3M3 11h18M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' });
    if (this.showMeetings())
      t.push({ id: 'meetings', label: 'Meetings', icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z' });
    if (this.showMessages())
      t.push({ id: 'messages', label: 'Messages', icon: 'M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zM3 7l9 6 9-6' });
    if (this.showSafety())
      t.push({ id: 'safety', label: 'Safety', icon: 'M12 3l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-3zM12 8v4m0 4h.01' });
    if (this.showSmartScheduler())
      t.push({ id: 'smart-scheduler', label: 'Smart Scheduler', icon: 'M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3z' });
    if (this.showDigitalIds())
      t.push({ id: 'digital-ids', label: 'ID Cards', icon: 'M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zM8 13a2 2 0 100-4 2 2 0 000 4zM5.5 16.5a2.5 2.5 0 015 0M14 10h4M14 14h4' });
    if (this.showCareOperations())
      t.push({ id: 'care-operations', label: 'Care Operations', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4' });
    if (this.showClients_())
      t.push({ id: 'clients', label: 'Clients & Visits', icon: 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-1.13a4 4 0 10-4-4 4 4 0 004 4z' });
    if (this.showClients_())
      t.push({ id: 'care-attributes', label: 'Care attributes', icon: 'M7 7h.01M7 3h5a2 2 0 011.4.6l7 7a2 2 0 010 2.8l-7 7a2 2 0 01-2.8 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z' });
    if (this.showBilling())
      t.push({ id: 'billing', label: 'Billing', icon: 'M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z' });
    if (this.isSuperAdmin())
      t.push({ id: 'application', label: 'Application Form', icon: 'M9 12h6m-6 4h6m2 4H7a2 2 0 01-2-2V6a2 2 0 012-2h5l5 5v9a2 2 0 01-2 2z' });
    if (this.isSuperAdmin())
      t.push({ id: 'logs', label: 'Log Access', icon: 'M4 6h16M4 6a2 2 0 00-2 2v8a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2M4 6l8 6 8-6' });
    if (this.isSuperAdmin())
      t.push({ id: 'announcements', label: 'Announcements', icon: 'M3 11l18-5v12L3 14v-3zM11.6 16.8a3 3 0 11-5.8-1.6' });
    if (this.isSuperAdmin())
      t.push({ id: 'analysis', label: 'AI Analysis', icon: 'M9.5 2a2.5 2.5 0 00-2.45 2A3 3 0 004 7a3 3 0 00.5 5.5A3 3 0 007 17a2.5 2.5 0 005 0V4.5A2.5 2.5 0 009.5 2zM14.5 2a2.5 2.5 0 012.45 2A3 3 0 0120 7a3 3 0 01-.5 5.5A3 3 0 0117 17a2.5 2.5 0 01-5 0' });
    if (this.isSuperAdmin())
      t.push({ id: 'sms', label: 'SMS & Push', icon: 'M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0' });
    if (this.isSuperAdmin())
      t.push({ id: 'login', label: 'Login Page', icon: 'M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3' });
    return t;
  });

  // ---- AI Analysis access + daily report (SuperAdmin) ----
  readonly aiLevels: AnalysisAccessLevel[] = ['None', 'Read', 'Write'];
  readonly aiModules = signal<AnalysisModule[]>([]);
  readonly aiAdminAccess = signal<AnalysisAccessLevel>('Write');
  readonly aiManagerAccess = signal<AnalysisAccessLevel>('None');
  readonly aiDailyEnabled = signal(true);
  readonly aiDailyModules = signal<Set<string>>(new Set());
  readonly aiCcAdmins = signal(false);
  readonly aiCcManagers = signal(false);
  readonly aiRunUtc = signal('00:00');
  readonly aiLastRun = signal<string | null>(null);
  readonly aiSaving = signal(false);
  readonly aiSending = signal(false);
  readonly aiNotice = signal('');
  readonly aiError = signal('');

  loadAnalysisSettings(): void {
    this.analysis.modules().subscribe({ next: (m) => this.aiModules.set(m), error: () => {} });
    this.analysis.getSettings().subscribe({
      next: (s) => {
        this.aiAdminAccess.set(s.adminAccess);
        this.aiManagerAccess.set(s.managerAccess);
        this.aiDailyEnabled.set(s.dailyReportEnabled);
        this.aiDailyModules.set(new Set(s.dailyReportModules));
        this.aiCcAdmins.set(s.dailyCcAdmins);
        this.aiCcManagers.set(s.dailyCcManagers);
        this.aiRunUtc.set(s.dailyRunUtc);
        this.aiLastRun.set(s.lastScheduledRunDate ? s.lastScheduledRunDate.slice(0, 10) : null);
      },
      error: (err: Error) => this.aiError.set(err.message || 'Could not load AI Analysis settings.'),
    });
  }

  toggleAiModule(key: string): void {
    this.aiDailyModules.update((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  saveAnalysisSettings(): void {
    this.aiSaving.set(true);
    this.aiNotice.set('');
    this.aiError.set('');
    this.analysis
      .updateSettings({
        adminAccess: this.aiAdminAccess(),
        managerAccess: this.aiManagerAccess(),
        dailyReportEnabled: this.aiDailyEnabled(),
        dailyReportModules: [...this.aiDailyModules()],
        dailyCcAdmins: this.aiCcAdmins(),
        dailyCcManagers: this.aiCcManagers(),
      })
      .subscribe({
        next: (s) => {
          this.aiSaving.set(false);
          this.aiDailyModules.set(new Set(s.dailyReportModules));
          this.aiNotice.set('AI Analysis settings saved.');
        },
        error: (err: Error) => {
          this.aiSaving.set(false);
          this.aiError.set(err.message || 'Could not save AI Analysis settings.');
        },
      });
  }

  sendDailyNow(): void {
    this.aiSending.set(true);
    this.aiNotice.set('');
    this.aiError.set('');
    this.analysis.runDailyNow().subscribe({
      next: (msg) => {
        this.aiSending.set(false);
        this.aiNotice.set(msg);
      },
      error: (err: Error) => {
        this.aiSending.set(false);
        this.aiError.set(err.message || 'Could not run the daily report.');
      },
    });
  }

  // ---- SMS & Push notifications (SuperAdmin) ----
  readonly pushEnabled = signal(true);
  readonly pushServerConfigured = signal(true);
  readonly pushEvents = signal<PushEvent[]>([]);
  readonly pushSaving = signal(false);
  readonly pushTesting = signal(false);
  readonly pushNotice = signal('');
  readonly pushError = signal('');

  /** Events grouped by category, in catalog order. */
  readonly pushGroups = computed(() => {
    const groups: { category: string; events: PushEvent[] }[] = [];
    for (const e of this.pushEvents()) {
      let g = groups.find((x) => x.category === e.category);
      if (!g) groups.push((g = { category: e.category, events: [] }));
      g.events.push(e);
    }
    return groups;
  });

  readonly pushEnabledCount = computed(() => this.pushEvents().filter((e) => e.enabled).length);

  loadPushSettings(): void {
    this.push.getSettings().subscribe({
      next: (s) => {
        this.pushEnabled.set(s.enabled);
        this.pushServerConfigured.set(s.serverConfigured);
        this.pushEvents.set(s.events);
      },
      error: (err: Error) => this.pushError.set(err.message || 'Could not load push settings.'),
    });
  }

  toggleCategory(category: string, on: boolean): void {
    this.pushEvents.update((list) => list.map((e) => (e.category === category ? { ...e, enabled: on } : e)));
  }

  setPushEvent(key: string, on: boolean): void {
    this.pushEvents.update((list) => list.map((e) => (e.key === key ? { ...e, enabled: on } : e)));
  }

  savePushSettings(): void {
    this.pushSaving.set(true);
    this.pushNotice.set('');
    this.pushError.set('');
    const events: Record<string, boolean> = {};
    for (const e of this.pushEvents()) events[e.key] = e.enabled;
    this.push.updateSettings({ enabled: this.pushEnabled(), events }).subscribe({
      next: (s) => {
        this.pushSaving.set(false);
        this.pushEnabled.set(s.enabled);
        this.pushServerConfigured.set(s.serverConfigured);
        this.pushEvents.set(s.events);
        this.pushNotice.set('Push notification settings saved.');
      },
      error: (err: Error) => {
        this.pushSaving.set(false);
        this.pushError.set(err.message || 'Could not save push settings.');
      },
    });
  }

  sendTestPush(): void {
    this.pushTesting.set(true);
    this.pushNotice.set('');
    this.pushError.set('');
    this.push.sendTest().subscribe({
      next: (msg) => {
        this.pushTesting.set(false);
        this.pushNotice.set(msg);
      },
      error: (err: Error) => {
        this.pushTesting.set(false);
        this.pushError.set(err.message || 'Could not send the test push.');
      },
    });
  }

  // ---- Login page content (SuperAdmin) ----
  readonly loginContent = signal<LoginContent>({ ...DEFAULT_LOGIN_CONTENT });
  readonly loginSaving = signal(false);
  readonly loginNotice = signal('');
  readonly loginError = signal('');

  loadLoginContent(): void {
    this.branding.getLoginContent().subscribe({
      next: (c) => { if (c) this.loginContent.set(c); },
      error: () => {},
    });
  }

  setLoginField<K extends keyof LoginContent>(key: K, value: LoginContent[K]): void {
    this.loginContent.update((c) => ({ ...c, [key]: value }));
  }

  saveLoginContent(): void {
    this.loginSaving.set(true);
    this.loginNotice.set('');
    this.loginError.set('');
    this.branding.updateLoginContent(this.loginContent()).subscribe({
      next: (c) => {
        this.loginSaving.set(false);
        if (c) this.loginContent.set(c);
        this.loginNotice.set('Login page updated.');
      },
      error: (err: Error) => {
        this.loginSaving.set(false);
        this.loginError.set(err.message || 'Could not save the login page.');
      },
    });
  }

  setTab(id: string): void {
    this.activeTab.set(id);
  }

  readonly loading = signal(true);
  readonly error = signal('');

  // Application settings (SuperAdmin only)
  readonly requirePhone = signal(true);
  readonly requireAddress = signal(true);
  readonly emailNotificationsEnabled = signal(true);
  readonly notificationEmail = signal('');
  readonly allowStaffUnlock = signal(false);
  readonly requireQualifications = signal(false);
  readonly requireSkills = signal(true);
  readonly requireAvailability = signal(false);
  readonly requireDateOfBirth = signal(false);
  readonly saving = signal(false);
  readonly saveNotice = signal('');

  // Questions
  readonly questions = signal<Question[]>([]);
  readonly newQuestionText = signal('');
  readonly newQuestionRequired = signal(true);
  readonly questionBusy = signal(false);
  readonly questionError = signal('');

  // Scheduling access + defaults
  readonly levels: AccessLevel[] = ['None', 'Read', 'Write'];
  readonly schedAccess = signal<SchedulingAccess | null>(null);
  readonly adminAccess = signal<AccessLevel>('Write');
  readonly managerAccess = signal<AccessLevel>('Read');
  readonly defRate = signal(0);
  readonly defBillRate = signal(0);
  readonly defOt = signal(1.5);
  readonly notifyAdmin = signal(false);
  readonly notifyManager = signal(false);
  readonly autoClock = signal(false);
  // Schedule approval + invoicing policy (SuperAdmin edits).
  readonly adminCanApprove = signal(true);
  readonly managerCanApprove = signal(false);
  readonly superAdminInvoiceUnapproved = signal(false);
  readonly adminInvoiceUnapproved = signal(false);
  readonly managerInvoiceUnapproved = signal(false);
  // Over-authorization policy (SuperAdmin edits).
  readonly authorizationPolicies = AUTHORIZATION_POLICIES;
  readonly authPolicy = signal<AuthorizationLimitPolicy>('Warn');
  readonly authPolicySaving = signal(false);
  readonly authPolicyNotice = signal('');
  readonly approvalSaving = signal(false);
  readonly approvalNotice = signal('');
  readonly schedError = signal('');
  readonly accessSaving = signal(false);
  readonly accessNotice = signal('');
  readonly defaultsSaving = signal(false);
  readonly defaultsNotice = signal('');

  // Log access (SuperAdmin only)
  readonly adminCanViewLogs = signal(false);
  readonly managerCanViewLogs = signal(false);
  readonly logSaving = signal(false);
  readonly logNotice = signal('');
  readonly logError = signal('');

  // Announcement visibility (SuperAdmin only)
  readonly annShowAdmin = signal(true);
  readonly annShowManager = signal(true);
  readonly annShowUser = signal(true);
  readonly annSaving = signal(false);
  readonly annNotice = signal('');
  readonly annError = signal('');

  // Meeting settings (levels already defined above as AccessLevel[] — values are identical)
  readonly meetingAccess   = signal<MeetingAccess | null>(null);
  readonly meetingSettings = signal<MeetingSettings | null>(null);
  readonly mtgAdminAccess  = signal<MeetingAccessLevel>('Write');
  readonly mtgManagerAccess = signal<MeetingAccessLevel>('Write');
  readonly mtgUserCreate   = signal(false);
  readonly mtgAllowClients = signal(true);
  readonly mtgAllowPaid    = signal(false);
  readonly mtgDefaultFee   = signal(0);
  readonly mtgRequireApproval = signal(false);
  readonly mtgNotifyCreate = signal(true);
  readonly mtgNotifyUpdate = signal(false);
  readonly mtgNotifyCancel = signal(true);
  readonly mtgMaxPart      = signal(50);
  readonly mtgSaving       = signal(false);
  readonly mtgNotice       = signal('');
  readonly mtgError        = signal('');
  readonly showMeetings    = computed(() => {
    const a = this.meetingAccess();
    return !!a && a.access !== 'None';
  });

  // Clients & Visits (ClientSettings)
  readonly clientAccess = signal<ClientAccess | null>(null);
  readonly clientSettings = signal<ClientSettings | null>(null);
  readonly clientSaving = signal(false);
  readonly clientNotice = signal('');
  readonly clientError = signal('');
  readonly canEditClients = computed(() => !!this.clientAccess()?.canManageSettings);
  /** Client-Write (SuperAdmin always): manage the care attribute list. */
  readonly canEditCareAttributes = computed(() => this.isSuperAdmin() || !!this.clientAccess()?.canManage);
  readonly showClients_ = computed(() => {
    const a = this.clientAccess();
    return this.isSuperAdmin() || (!!a && a.accessLevel !== 'None');
  });

  readonly canManageSched = computed(() => !!this.schedAccess()?.canManage);
  readonly showScheduling = computed(() => {
    const a = this.schedAccess();
    return !!a && a.accessLevel !== 'None';
  });

  constructor() {
    if (this.isSuperAdmin()) {
      this.loadSettings();
      this.loadQuestions();
      this.loadLogSettings();
      this.loadAnnouncementSettings();
      this.loadLoginContent();
      this.loadAnalysisSettings();
      this.loadPushSettings();
    } else {
      this.loading.set(false);
    }
    this.loadScheduling();
    this.loadClientData();
    this.loadMeetingData();

    // Billing access decides whether the Billing tab is shown.
    if (!this.isSuperAdmin()) this.billingService.loadAccess().pipe(takeUntilDestroyed()).subscribe();
    // Message access decides whether Admins / Managers see the (read-only) Messages tab.
    this.messageService.loadAccess().pipe(takeUntilDestroyed()).subscribe();
    // Safety access decides whether the Safety tab is shown (entitled agencies only).
    this.safetyService.loadAccess().pipe(takeUntilDestroyed()).subscribe();
    // Smart Scheduler access decides whether the Smart Scheduler tab is shown (entitled agencies only).
    this.smartSchedulerService.loadAccess().pipe(takeUntilDestroyed()).subscribe();
    // ID card access decides whether the ID Cards tab is shown.
    this.digitalIdService.loadAccess().pipe(takeUntilDestroyed()).subscribe();
    // Care operations access decides whether the Care Operations tab is shown.
    this.careService.loadAccess().pipe(takeUntilDestroyed()).subscribe();
    // ?tab=… opens that tab; ?stripe= / ?qbo= come back from the Stripe / QuickBooks connect flows.
    const q = this.route.snapshot.queryParamMap;
    this.pendingTab.set(q.get('tab'));
    this.stripeReturn.set(q.get('stripe'));
    this.qboReturn.set(q.get('qbo'));
    if (q.get('stripe') || q.get('qbo')) {
      this.router.navigate([], { relativeTo: this.route, queryParams: { tab: q.get('tab') ?? 'billing' }, replaceUrl: true });
    }
    effect(() => {
      const want = this.pendingTab();
      if (want && this.tabs().some((t) => t.id === want)) {
        this.activeTab.set(want);
        this.pendingTab.set(null);
      }
    });
  }

  // ---- Announcement visibility ----
  loadAnnouncementSettings(): void {
    this.announcements.getSettings().subscribe({
      next: (s) => {
        this.annShowAdmin.set(s.showToAdmin);
        this.annShowManager.set(s.showToManager);
        this.annShowUser.set(s.showToUser);
      },
      error: () => {},
    });
  }

  saveAnnouncementSettings(): void {
    this.annSaving.set(true);
    this.annNotice.set('');
    this.annError.set('');
    this.announcements
      .updateSettings({ showToAdmin: this.annShowAdmin(), showToManager: this.annShowManager(), showToUser: this.annShowUser() })
      .subscribe({
        next: () => {
          this.annSaving.set(false);
          this.annNotice.set('Announcement visibility updated.');
        },
        error: (err: Error) => {
          this.annSaving.set(false);
          this.annError.set(err.message || 'Could not save.');
        },
      });
  }

  // ---- Log access ----
  loadLogSettings(): void {
    this.logs.getSettings().subscribe({
      next: (s) => {
        this.adminCanViewLogs.set(s.adminCanViewLogs);
        this.managerCanViewLogs.set(s.managerCanViewLogs);
      },
      error: () => {},
    });
  }

  saveLogSettings(): void {
    this.logSaving.set(true);
    this.logNotice.set('');
    this.logError.set('');
    this.logs
      .updateSettings({ adminCanViewLogs: this.adminCanViewLogs(), managerCanViewLogs: this.managerCanViewLogs() })
      .subscribe({
        next: () => {
          this.logSaving.set(false);
          this.logNotice.set('Log access updated.');
        },
        error: (err: Error) => {
          this.logSaving.set(false);
          this.logError.set(err.message || 'Could not save log access.');
        },
      });
  }

  // ---- Application settings ----
  loadSettings(): void {
    this.loading.set(true);
    this.service.getSettings().subscribe({
      next: (s) => {
        this.requirePhone.set(s.requirePhone);
        this.requireAddress.set(s.requireAddress);
        this.emailNotificationsEnabled.set(s.emailNotificationsEnabled);
        this.notificationEmail.set(s.notificationEmail ?? '');
        this.allowStaffUnlock.set(s.allowStaffUnlock);
        this.requireQualifications.set(s.requireQualifications);
        this.requireSkills.set(s.requireSkills);
        this.requireAvailability.set(s.requireAvailability);
        this.requireDateOfBirth.set(s.requireDateOfBirth);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.error.set(err.message || 'Could not load settings.');
        this.loading.set(false);
      },
    });
  }

  loadQuestions(): void {
    this.service.getQuestions().subscribe({
      next: (q) => this.questions.set(q),
      error: () => this.questions.set([]),
    });
  }

  saveSettings(): void {
    this.saving.set(true);
    this.saveNotice.set('');
    this.error.set('');
    this.service
      .updateSettings({
        requirePhone: this.requirePhone(),
        requireAddress: this.requireAddress(),
        emailNotificationsEnabled: this.emailNotificationsEnabled(),
        notificationEmail: this.notificationEmail().trim() || null,
        allowStaffUnlock: this.allowStaffUnlock(),
        requireQualifications: this.requireQualifications(),
        requireSkills: this.requireSkills(),
        requireAvailability: this.requireAvailability(),
        requireDateOfBirth: this.requireDateOfBirth(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saveNotice.set('Settings saved.');
        },
        error: (err: Error) => {
          this.error.set(err.message || 'Could not save settings.');
          this.saving.set(false);
        },
      });
  }

  addQuestion(): void {
    const text = this.newQuestionText().trim();
    if (!text) return;
    this.questionBusy.set(true);
    this.questionError.set('');
    this.service
      .createQuestion({ questionText: text, isRequired: this.newQuestionRequired(), sortOrder: this.questions().length })
      .subscribe({
        next: () => {
          this.newQuestionText.set('');
          this.newQuestionRequired.set(true);
          this.questionBusy.set(false);
          this.loadQuestions();
        },
        error: (err: Error) => {
          this.questionError.set(err.message || 'Could not add question.');
          this.questionBusy.set(false);
        },
      });
  }

  toggleRequired(q: Question): void {
    this.service
      .updateQuestion(q.questionId, { questionText: q.questionText, isRequired: !q.isRequired, isActive: q.isActive, sortOrder: q.sortOrder })
      .subscribe({ next: () => this.loadQuestions(), error: (e: Error) => this.questionError.set(e.message) });
  }

  toggleActive(q: Question): void {
    this.service
      .updateQuestion(q.questionId, { questionText: q.questionText, isRequired: q.isRequired, isActive: !q.isActive, sortOrder: q.sortOrder })
      .subscribe({ next: () => this.loadQuestions(), error: (e: Error) => this.questionError.set(e.message) });
  }

  remove(q: Question): void {
    this.service.deleteQuestion(q.questionId).subscribe({
      next: () => this.loadQuestions(),
      error: (e: Error) => this.questionError.set(e.message),
    });
  }

  // ---- Scheduling ----
  loadScheduling(): void {
    this.scheduler.getAccess().subscribe({
      next: (a) => {
        this.schedAccess.set(a);
        if (a.accessLevel !== 'None') this.loadSchedSettings();
      },
      error: () => this.schedAccess.set(null),
    });
  }

  loadSchedSettings(): void {
    this.scheduler.getSettings().subscribe({
      next: (s) => {
        this.adminAccess.set(s.adminAccess === 'Self' ? 'Write' : s.adminAccess);
        this.managerAccess.set(s.managerAccess === 'Self' ? 'Read' : s.managerAccess);
        this.defRate.set(s.defaultPayRatePerHour);
        this.defBillRate.set(s.defaultBillRatePerHour ?? 0);
        this.defOt.set(s.defaultOvertimeMultiplier);
        this.notifyAdmin.set(s.notifyAdminOnCreate);
        this.notifyManager.set(s.notifyManagerOnCreate);
        this.autoClock.set(s.autoClockEnabled);
        this.adminCanApprove.set(s.adminCanApproveSchedules ?? true);
        this.managerCanApprove.set(s.managerCanApproveSchedules ?? false);
        this.superAdminInvoiceUnapproved.set(s.superAdminCanInvoiceUnapproved ?? false);
        this.adminInvoiceUnapproved.set(s.adminCanInvoiceUnapproved ?? false);
        this.managerInvoiceUnapproved.set(s.managerCanInvoiceUnapproved ?? false);
        if (s.authorizationLimitPolicy) this.authPolicy.set(s.authorizationLimitPolicy);
      },
      error: (err: Error) => this.schedError.set(err.message || 'Could not load scheduling settings.'),
    });
  }

  saveAccess(): void {
    this.accessSaving.set(true);
    this.accessNotice.set('');
    this.schedError.set('');
    this.scheduler.updateAccess({ adminAccess: this.adminAccess(), managerAccess: this.managerAccess() }).subscribe({
      next: () => {
        this.accessSaving.set(false);
        this.accessNotice.set('Access settings saved.');
      },
      error: (err: Error) => {
        this.schedError.set(err.message || 'Could not save access settings.');
        this.accessSaving.set(false);
      },
    });
  }

  saveApproval(): void {
    this.approvalSaving.set(true);
    this.approvalNotice.set('');
    this.schedError.set('');
    this.scheduler
      .updateApproval({
        adminCanApproveSchedules: this.adminCanApprove(),
        managerCanApproveSchedules: this.managerCanApprove(),
        superAdminCanInvoiceUnapproved: this.superAdminInvoiceUnapproved(),
        adminCanInvoiceUnapproved: this.adminInvoiceUnapproved(),
        managerCanInvoiceUnapproved: this.managerInvoiceUnapproved(),
      })
      .subscribe({
        next: () => {
          this.approvalSaving.set(false);
          this.approvalNotice.set('Approval settings saved.');
        },
        error: (err: Error) => {
          this.schedError.set(err.message || 'Could not save approval settings.');
          this.approvalSaving.set(false);
        },
      });
  }

  saveAuthorizationPolicy(): void {
    this.authPolicySaving.set(true);
    this.authPolicyNotice.set('');
    this.schedError.set('');
    this.scheduler.updateAuthorizationPolicy(this.authPolicy()).subscribe({
      next: (s) => {
        this.authPolicySaving.set(false);
        if (s?.authorizationLimitPolicy) this.authPolicy.set(s.authorizationLimitPolicy);
        this.authPolicyNotice.set('Authorization policy saved.');
      },
      error: (err: Error) => {
        this.schedError.set(err.message || 'Could not save the authorization policy.');
        this.authPolicySaving.set(false);
      },
    });
  }

  saveDefaults(): void {
    this.defaultsSaving.set(true);
    this.defaultsNotice.set('');
    this.schedError.set('');
    this.scheduler
      .updateDefaults({
        defaultPayRatePerHour: Number(this.defRate()) || 0,
        defaultBillRatePerHour: Number(this.defBillRate()) || 0,
        defaultOvertimeMultiplier: Number(this.defOt()) || 1.5,
        notifyAdminOnCreate: this.notifyAdmin(),
        notifyManagerOnCreate: this.notifyManager(),
        autoClockEnabled: this.autoClock(),
      })
      .subscribe({
        next: () => {
          this.defaultsSaving.set(false);
          this.defaultsNotice.set('Defaults saved.');
        },
        error: (err: Error) => {
          this.schedError.set(err.message || 'Could not save defaults.');
          this.defaultsSaving.set(false);
        },
      });
  }

  loadClientData(): void {
    this.clients.access().subscribe({ next: (a) => this.clientAccess.set(a), error: () => this.clientAccess.set(null) });
    this.clients.getSettings().subscribe({ next: (s) => this.clientSettings.set(s), error: () => {} });
  }

  setClientField<K extends keyof ClientSettings>(key: K, value: ClientSettings[K]): void {
    const s = this.clientSettings();
    if (s) this.clientSettings.set({ ...s, [key]: value });
  }

  saveClientSettings(): void {
    const s = this.clientSettings();
    if (!s) return;
    this.clientSaving.set(true);
    this.clientNotice.set("");
    this.clientError.set("");
    const { updatedOn, ...payload } = s;
    this.clients.updateSettings(payload).subscribe({
      next: (saved) => {
        this.clientSettings.set(saved);
        this.clientSaving.set(false);
        this.clientNotice.set("Client settings saved.");
      },
      error: (err: Error) => {
        this.clientSaving.set(false);
        this.clientError.set(err.message || "Could not save client settings.");
      },
    });
  }

  // ---- Meeting settings ----
  loadMeetingData(): void {
    this.meetingSvc.getAccess().subscribe({
      next: (a) => {
        this.meetingAccess.set(a);
        if (a.access !== 'None') this.loadMeetingSettings();
      },
      error: () => this.meetingAccess.set(null),
    });
  }

  loadMeetingSettings(): void {
    this.meetingSvc.getSettings().subscribe({
      next: (s) => {
        this.meetingSettings.set(s);
        this.mtgAdminAccess.set(s.adminAccess);
        this.mtgManagerAccess.set(s.managerAccess);
        this.mtgUserCreate.set(s.userCanCreate);
        this.mtgAllowClients.set(s.allowClientParticipants);
        this.mtgAllowPaid.set(s.allowPaidMeetings);
        this.mtgDefaultFee.set(s.defaultFeePerParticipant);
        this.mtgRequireApproval.set(s.requireApproval);
        this.mtgNotifyCreate.set(s.notifyOnCreate);
        this.mtgNotifyUpdate.set(s.notifyOnUpdate);
        this.mtgNotifyCancel.set(s.notifyOnCancel);
        this.mtgMaxPart.set(s.maxParticipantsDefault);
      },
      error: (err: Error) => this.mtgError.set(err.message || 'Could not load meeting settings.'),
    });
  }

  saveMeetingSettings(): void {
    this.mtgSaving.set(true);
    this.mtgNotice.set('');
    this.mtgError.set('');
    this.meetingSvc.updateSettings({
      adminAccess:              this.mtgAdminAccess(),
      managerAccess:            this.mtgManagerAccess(),
      userCanCreate:            this.mtgUserCreate(),
      allowClientParticipants:  this.mtgAllowClients(),
      allowPaidMeetings:        this.mtgAllowPaid(),
      defaultFeePerParticipant: Number(this.mtgDefaultFee()) || 0,
      requireApproval:          this.mtgRequireApproval(),
      notifyOnCreate:           this.mtgNotifyCreate(),
      notifyOnUpdate:           this.mtgNotifyUpdate(),
      notifyOnCancel:           this.mtgNotifyCancel(),
      maxParticipantsDefault:   Number(this.mtgMaxPart()) || 50,
    }).subscribe({
      next: (s) => {
        this.meetingSettings.set(s);
        this.mtgSaving.set(false);
        this.mtgNotice.set('Meeting settings saved.');
      },
      error: (err: Error) => {
        this.mtgError.set(err.message || 'Could not save meeting settings.');
        this.mtgSaving.set(false);
      },
    });
  }
}

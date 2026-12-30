/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   Date         : 2026-07-31
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { careGuard } from './core/guards/care.guard';
import { portalAuthGuard } from './core/guards/portal-auth.guard';
import { roleGuard } from './core/guards/role.guard';
import { trainingAuthGuard, trainingRoleGuard } from './core/guards/training-auth.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },

  // Public auth screens
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
    title: 'Sign in · WorkProvider360',
  },
  {
    path: 'portal-login',
    loadComponent: () =>
      import('./features/portal/portal-login/portal-login').then((m) => m.PortalLogin),
    title: 'Client sign in · WorkProvider360',
  },
  {
    path: 'training-login',
    loadComponent: () =>
      import('./features/training/training-login/training-login').then((m) => m.TrainingLogin),
    title: 'Training sign in · WorkProvider360',
  },
  {
    // Dashboard "Training" tab: swaps the main session for a training session.
    path: 'training-sso',
    canActivate: [authGuard],
    loadComponent: () => import('./features/training/training-sso/training-sso').then((m) => m.TrainingSso),
    title: 'Opening training portal · WorkProvider360',
  },
  {
    path: 'register',
    loadComponent: () => import('./features/auth/register/register').then((m) => m.Register),
    title: 'Create workspace · WorkProvider360',
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/auth/forgot-password/forgot-password').then((m) => m.ForgotPassword),
    title: 'Forgot password · WorkProvider360',
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./features/auth/reset-password/reset-password').then((m) => m.ResetPassword),
    title: 'Reset password · WorkProvider360',
  },
  {
    path: 'apply',
    loadComponent: () => import('./features/apply/apply').then((m) => m.Apply),
    title: 'Apply for access · WorkProvider360',
  },
  // Public info pages (also reachable from the login screen)
  {
    path: 'help',
    loadComponent: () => import('./features/dashboard/help/help').then((m) => m.Help),
    title: 'Help Center · WorkProvider360',
  },
  {
    path: 'about',
    loadComponent: () => import('./features/dashboard/about/about').then((m) => m.About),
    title: 'About · WorkProvider360',
  },
  {
    // Public: where Stripe Checkout (and the "Pay online" email link) returns:
    // /pay/result?status=success|cancelled|paid&invoice={number}
    path: 'pay/result',
    loadComponent: () => import('./features/pay-result/pay-result').then((m) => m.PayResult),
    title: 'Payment · WorkProvider360',
  },
  {
    // Public: the page behind the QR code of an ID card (ADR-0013); no sign-in needed.
    path: 'public-profile/:token',
    loadComponent: () => import('./features/public-profile/public-profile').then((m) => m.PublicProfilePage),
    title: 'ID card check · WorkProvider360',
  },
  {
    path: 'setup',
    loadComponent: () => import('./features/auth/setup/setup').then((m) => m.Setup),
    title: 'Workspace setup · WorkProvider360',
  },

  // Authenticated app shell
  {
    path: 'dashboard',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'] },
    loadComponent: () =>
      import('./features/dashboard/dashboard-layout/dashboard-layout').then(
        (m) => m.DashboardLayout,
      ),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./features/dashboard/home/home').then((m) => m.DashboardHome),
        title: 'Dashboard · WorkProvider360',
      },
      {
        path: 'users',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/dashboard/users/users').then((m) => m.Users),
        title: 'Team · WorkProvider360',
      },
      {
        path: 'users/:id',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/users/user-profile/user-profile').then((m) => m.UserProfile),
        title: 'Team member · WorkProvider360',
      },
      {
        path: 'applications',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin'] },
        loadComponent: () =>
          import('./features/dashboard/applications/applications').then((m) => m.Applications),
        title: 'Applications · WorkProvider360',
      },
      {
        path: 'offices',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin'] },
        loadComponent: () => import('./features/dashboard/offices/offices').then((m) => m.Offices),
        title: 'Offices · WorkProvider360',
      },
      {
        path: 'clients',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/dashboard/clients/clients').then((m) => m.Clients),
        title: 'Clients · WorkProvider360',
      },
      {
        path: 'payers',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/dashboard/payers/payers').then((m) => m.Payers),
        title: 'Payers · WorkProvider360',
      },
      {
        path: 'payers/:id',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/payers/payer-detail/payer-detail').then((m) => m.PayerDetailPage),
        title: 'Payer · WorkProvider360',
      },
      {
        path: 'authorizations',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/authorizations/authorizations').then((m) => m.Authorizations),
        title: 'Authorizations · WorkProvider360',
      },
      {
        path: 'clients/:id',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/clients/client-profile/client-profile').then((m) => m.ClientProfile),
        title: 'Client · WorkProvider360',
      },
      {
        path: 'service-types',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/service-types/service-types').then((m) => m.ServiceTypes),
        title: 'Skills & Services · WorkProvider360',
      },
      {
        path: 'logs',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/email-logs/email-logs').then((m) => m.EmailLogs),
        title: 'Email logs · WorkProvider360',
      },
      {
        path: 'announcements',
        loadComponent: () =>
          import('./features/dashboard/announcements/announcements').then((m) => m.Announcements),
        title: 'Announcements · WorkProvider360',
      },
      {
        path: 'accounting',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin'] },
        loadComponent: () =>
          import('./features/dashboard/accounting/accounting').then((m) => m.Accounting),
        title: 'Accounting · WorkProvider360',
      },
      {
        // Billing & revenue cycle; the page itself hides when the billing access is None.
        path: 'billing',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/dashboard/billing/billing').then((m) => m.Billing),
        title: 'Billing · WorkProvider360',
      },
      {
        path: 'security',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin'] },
        loadComponent: () => import('./features/dashboard/security/security').then((m) => m.Security),
        title: 'Security · WorkProvider360',
      },
      {
        path: 'pos',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin'] },
        loadComponent: () => import('./features/dashboard/pos/pos').then((m) => m.Pos),
        title: 'Point of Sale · WorkProvider360',
      },
      {
        path: 'compliance',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin'] },
        loadComponent: () => import('./features/dashboard/compliance/compliance').then((m) => m.Compliance),
        title: 'Compliance · WorkProvider360',
      },
      {
        path: 'scheduler',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'] },
        loadComponent: () => import('./features/dashboard/scheduler/scheduler').then((m) => m.Scheduler),
        title: 'Scheduler · WorkProvider360',
      },
      {
        path: 'master-schedules',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/master-schedules/master-schedules').then((m) => m.MasterSchedules),
        title: 'Master schedules · WorkProvider360',
      },
      {
        path: 'open-shifts',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'] },
        loadComponent: () => import('./features/dashboard/open-shifts/open-shifts').then((m) => m.OpenShifts),
        title: 'Open shifts · WorkProvider360',
      },
      {
        path: 'smart-scheduler',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/smart-scheduler/smart-scheduler').then((m) => m.SmartScheduler),
        title: 'Smart Scheduler · WorkProvider360',
      },
      // Digital ID cards (ADR-0013)
      { path: 'digital-ids', pathMatch: 'full', redirectTo: 'digital-ids/staff' },
      {
        path: 'digital-ids/staff',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], holderType: 'Staff' },
        loadComponent: () => import('./features/dashboard/digital-ids/digital-ids').then((m) => m.DigitalIds),
        title: 'Staff ID cards · WorkProvider360',
      },
      {
        path: 'digital-ids/clients',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], holderType: 'Client' },
        loadComponent: () => import('./features/dashboard/digital-ids/digital-ids').then((m) => m.DigitalIds),
        title: 'Client ID cards · WorkProvider360',
      },
      {
        path: 'digital-ids/scan',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'] },
        loadComponent: () => import('./features/dashboard/digital-ids/qr-scanner').then((m) => m.QrScanner),
        title: 'QR scanner · WorkProvider360',
      },
      {
        path: 'digital-ids/mine',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'] },
        loadComponent: () => import('./features/dashboard/digital-ids/my-id-card').then((m) => m.MyIdCard),
        title: 'My ID card · WorkProvider360',
      },
      { path: 'digital-ids/settings', pathMatch: 'full', redirectTo: '/dashboard/settings?tab=digital-ids' },
      // Care operations (ADR-0016); careGuard also checks GET care-operations/access
      {
        path: 'care-plans',
        canActivate: [roleGuard, careGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], care: 'carePlans' },
        loadComponent: () => import('./features/dashboard/care-plans/care-plans').then((m) => m.CarePlans),
        title: 'Care plans · WorkProvider360',
      },
      {
        path: 'care-plans/new',
        canActivate: [roleGuard, careGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], care: 'carePlans', careWrite: true },
        loadComponent: () => import('./features/dashboard/care-plans/care-plan-editor').then((m) => m.CarePlanEditor),
        title: 'New care plan · WorkProvider360',
      },
      {
        path: 'care-plans/:id',
        canActivate: [roleGuard, careGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], care: 'carePlans' },
        loadComponent: () => import('./features/dashboard/care-plans/care-plan-detail').then((m) => m.CarePlanDetail),
        title: 'Care plan · WorkProvider360',
      },
      {
        path: 'care-plans/:id/edit',
        canActivate: [roleGuard, careGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], care: 'carePlans', careWrite: true },
        loadComponent: () => import('./features/dashboard/care-plans/care-plan-editor').then((m) => m.CarePlanEditor),
        title: 'Edit care plan · WorkProvider360',
      },
      {
        path: 'clock-checks',
        canActivate: [roleGuard, careGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], care: 'clockChecks' },
        loadComponent: () => import('./features/dashboard/clock-checks/clock-checks').then((m) => m.ClockChecks),
        title: 'Clock checks · WorkProvider360',
      },
      {
        path: 'credentials',
        canActivate: [roleGuard, careGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], care: 'credentials' },
        loadComponent: () => import('./features/dashboard/credentials/credentials').then((m) => m.Credentials),
        title: 'Licences & certificates · WorkProvider360',
      },
      {
        path: 'my-credentials',
        canActivate: [roleGuard, careGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'], care: 'own' },
        loadComponent: () => import('./features/dashboard/credentials/my-credentials').then((m) => m.MyCredentials),
        title: 'My licences · WorkProvider360',
      },
      {
        path: 'mileage',
        canActivate: [roleGuard, careGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], care: 'mileage' },
        loadComponent: () => import('./features/dashboard/mileage/mileage').then((m) => m.Mileage),
        title: 'Mileage · WorkProvider360',
      },
      {
        path: 'my-mileage',
        canActivate: [roleGuard, careGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'], care: 'own' },
        loadComponent: () => import('./features/dashboard/mileage/my-mileage').then((m) => m.MyMileage),
        title: 'My mileage · WorkProvider360',
      },
      {
        path: 'payroll',
        canActivate: [roleGuard, careGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], care: 'payroll' },
        loadComponent: () => import('./features/dashboard/payroll/payroll').then((m) => m.Payroll),
        title: 'Payroll · WorkProvider360',
      },
      {
        path: 'visit-exceptions',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/visit-exceptions/visit-exceptions').then((m) => m.VisitExceptions),
        title: 'Missed clock-ins · WorkProvider360',
      },
      {
        path: 'meetings',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User', 'Client'] },
        loadComponent: () => import('./features/dashboard/meetings/meetings').then((m) => m.Meetings),
        title: 'Meetings · WorkProvider360',
      },
      {
        path: 'chat',
        loadComponent: () => import('./shared/ui/chat/chat').then((m) => m.Chat),
        title: 'Chat · WorkProvider360',
      },
      {
        // Send custom message (ADR-0006); the pages also check the message access (canView / canSend).
        path: 'messages',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'] },
        loadComponent: () => import('./features/dashboard/messages/messages').then((m) => m.Messages),
        title: 'Messages · WorkProvider360',
      },
      {
        path: 'messages/compose',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'] },
        loadComponent: () =>
          import('./features/dashboard/messages/compose/compose').then((m) => m.MessageCompose),
        title: 'Send message · WorkProvider360',
      },
      {
        path: 'messages/:id',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'] },
        loadComponent: () =>
          import('./features/dashboard/messages/message-detail/message-detail').then((m) => m.MessageDetail),
        title: 'Message · WorkProvider360',
      },
      {
        path: 'reports',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager', 'User'] },
        loadComponent: () => import('./features/dashboard/reports/reports').then((m) => m.Reports),
        title: 'Reports · WorkProvider360',
      },
      {
        path: 'analysis',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/dashboard/analysis/analysis').then((m) => m.Analysis),
        title: 'AI Analysis · WorkProvider360',
      },
      {
        path: 'live-map',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/dashboard/live-map/live-map').then((m) => m.LiveMap),
        title: 'Live map · WorkProvider360',
      },
      {
        path: 'safety',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/safety/safety-dashboard/safety-dashboard').then((m) => m.SafetyDashboardPage),
        title: 'Safety · WorkProvider360',
      },
      {
        path: 'safety/live',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/dashboard/safety/safety-live/safety-live').then((m) => m.SafetyLive),
        title: 'Live monitoring · WorkProvider360',
      },
      {
        path: 'safety/incidents',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/safety/safety-incidents/safety-incidents').then((m) => m.SafetyIncidents),
        title: 'Safety incidents · WorkProvider360',
      },
      {
        path: 'safety/alerts',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/dashboard/safety/safety-alerts/safety-alerts').then((m) => m.SafetyAlerts),
        title: 'Safety alerts · WorkProvider360',
      },
      {
        path: 'safety/alerts/:id',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/safety/safety-alert-detail/safety-alert-detail').then((m) => m.SafetyAlertDetailPage),
        title: 'Safety alert · WorkProvider360',
      },
      {
        path: 'safety/sessions/:id',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () =>
          import('./features/dashboard/safety/safety-session-detail/safety-session-detail').then((m) => m.SafetySessionDetailPage),
        title: 'Monitored visit · WorkProvider360',
      },
      {
        path: 'settings',
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/dashboard/settings/settings').then((m) => m.Settings),
        title: 'Settings · WorkProvider360',
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/dashboard/profile/profile').then((m) => m.Profile),
        title: 'Profile · WorkProvider360',
      },
      {
        path: 'help',
        loadComponent: () => import('./features/dashboard/help/help').then((m) => m.Help),
        title: 'Help Center · WorkProvider360',
      },
      {
        path: 'support',
        loadComponent: () => import('./features/dashboard/support/support').then((m) => m.Support),
        title: 'Support · WorkProvider360',
      },
      {
        path: 'about',
        loadComponent: () => import('./features/dashboard/about/about').then((m) => m.About),
        title: 'About · WorkProvider360',
      },
    ],
  },

  {
    path: 'portal',
    canActivate: [portalAuthGuard, roleGuard],
    data: { roles: ['Client'] },
    loadComponent: () =>
      import('./features/portal/portal-layout/portal-layout').then((m) => m.PortalLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./features/portal/portal-home/portal-home').then((m) => m.PortalHome),
        title: 'My care · WorkProvider360',
      },
      {
        path: 'calendar',
        loadComponent: () =>
          import('./features/portal/portal-calendar/portal-calendar').then((m) => m.PortalCalendar),
        title: 'Calendar · WorkProvider360',
      },
      {
        // Same page as /dashboard/chat, in the portal's colours.
        path: 'chat',
        loadComponent: () => import('./shared/ui/chat/chat').then((m) => m.Chat),
        title: 'Chat · WorkProvider360',
      },
      {
        path: 'visits',
        loadComponent: () => import('./features/portal/portal-visits/portal-visits').then((m) => m.PortalVisits),
        title: 'My visits · WorkProvider360',
      },
      {
        path: 'invoices',
        loadComponent: () =>
          import('./features/portal/portal-invoices/portal-invoices').then((m) => m.PortalInvoices),
        title: 'Invoices · WorkProvider360',
      },
      {
        path: 'services',
        loadComponent: () =>
          import('./features/portal/portal-services/portal-services').then((m) => m.PortalServices),
        title: 'Services · WorkProvider360',
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/portal/portal-profile/portal-profile').then((m) => m.PortalProfile),
        title: 'My profile · WorkProvider360',
      },
    ],
  },

  {
    // Training portal: its own session (training token), never the main one.
    path: 'training',
    canActivate: [trainingAuthGuard],
    loadComponent: () =>
      import('./features/training/training-layout/training-layout').then((m) => m.TrainingLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./features/training/training-home/training-home').then((m) => m.TrainingHome),
        title: 'Training · WorkProvider360',
      },
      {
        path: 'my',
        loadComponent: () => import('./features/training/training-my/training-my').then((m) => m.TrainingMy),
        title: 'My trainings · WorkProvider360',
      },
      {
        path: 'my/:id',
        loadComponent: () => import('./features/training/training-take/training-take').then((m) => m.TrainingTake),
        title: 'Training · WorkProvider360',
      },
      {
        path: 'assignments',
        canActivate: [trainingRoleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], mode: 'team' },
        loadComponent: () =>
          import('./features/training/training-assignments/training-assignments').then((m) => m.TrainingAssignments),
        title: 'Team trainings · WorkProvider360',
      },
      {
        path: 'approvals',
        canActivate: [trainingRoleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'], mode: 'approvals' },
        loadComponent: () =>
          import('./features/training/training-assignments/training-assignments').then((m) => m.TrainingAssignments),
        title: 'Training approvals · WorkProvider360',
      },
      {
        path: 'catalog',
        canActivate: [trainingRoleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/training/training-catalog/training-catalog').then((m) => m.TrainingCatalog),
        title: 'Training catalog · WorkProvider360',
      },
      {
        path: 'reports',
        canActivate: [trainingRoleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/training/training-reports/training-reports').then((m) => m.TrainingReports),
        title: 'Training reports · WorkProvider360',
      },
      {
        path: 'access',
        canActivate: [trainingRoleGuard],
        data: { roles: ['SuperAdmin', 'Admin', 'Manager'] },
        loadComponent: () => import('./features/training/training-access/training-access').then((m) => m.TrainingAccessPage),
        title: 'Training access · WorkProvider360',
      },
      {
        path: 'settings',
        canActivate: [trainingRoleGuard],
        data: { roles: ['SuperAdmin'] },
        loadComponent: () => import('./features/training/training-settings/training-settings').then((m) => m.TrainingSettingsPage),
        title: 'Training settings · WorkProvider360',
      },
    ],
  },

  {
    // Development Monitoring: its own session (in-memory token + HttpOnly cookie), never the main one.
    path: 'monitoring',
    loadChildren: () => import('./features/monitoring/monitoring.routes').then((m) => m.MONITORING_ROUTES),
  },

  { path: '**', redirectTo: 'login' },
];

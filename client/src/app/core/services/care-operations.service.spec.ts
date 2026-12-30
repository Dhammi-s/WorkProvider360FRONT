import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { Observable } from 'rxjs';
import { careGuard } from '../guards/care.guard';
import { errorInterceptor } from '../interceptors/error.interceptor';
import { CareAccess } from '../models/care-operations.model';
import { fileErrorMessage } from '../../shared/util/file.util';
import { AuthService } from './auth.service';
import { CareOperationsService } from './care-operations.service';

const access = (change: Partial<CareAccess> = {}): CareAccess => ({
  available: true,
  carePlans: 'Write',
  credentials: 'Read',
  mileage: 'None',
  payroll: 'None',
  clockChecks: 'Read',
  canManageSettings: false,
  officeId: null,
  locationCheckEnabled: true,
  locationRadiusMeters: 200,
  offlineClockEnabled: true,
  offlineClockMaxHours: 24,
  mileageUnit: 'Miles',
  mileageRate: 0.7,
  ...change,
});

describe('CareOperationsService', () => {
  let service: CareOperationsService;
  let http: HttpTestingController;
  const flushAccess = () => http.expectOne((r) => r.url.endsWith('/care-operations/access'));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user: signal({ userId: 7 }), roleName: signal('Admin') } },
      ],
    });
    service = TestBed.inject(CareOperationsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('gives the levels of the answer and asks only once', () => {
    service.loadAccess().subscribe();
    service.loadAccess().subscribe();
    flushAccess().flush({ success: true, data: access() });
    expect(service.available()).toBe(true);
    expect(service.canWrite('carePlans')).toBe(true);
    expect(service.canView('credentials')).toBe(true);
    expect(service.canWrite('credentials')).toBe(false);
    expect(service.canView('payroll')).toBe(false);
  });

  it('does not treat a caregiver (Self) as office access', () => {
    service.loadAccess().subscribe();
    flushAccess().flush({ success: true, data: access({ credentials: 'Self' }) });
    expect(service.canView('credentials')).toBe(false);
  });

  it('hides everything without an error when the feature is not there', () => {
    const failed = vi.fn();
    for (const status of [404, 500]) {
      let answer: CareAccess | null | undefined;
      service.loadAccess(true).subscribe({ next: (a) => (answer = a), error: failed });
      flushAccess().flush('no', { status, statusText: 'x' });
      expect(answer).toBeNull();
    }
    service.loadAccess(true).subscribe({ error: failed });
    flushAccess().flush({ success: true, data: access({ available: false }) });
    expect(service.available()).toBe(false);
    expect(service.canView('carePlans')).toBe(false);
    expect(failed).not.toHaveBeenCalled();
  });

  it('opens a page only with the needed level', () => {
    const run = (data: object) => {
      let result: unknown;
      const route = { data } as unknown as ActivatedRouteSnapshot;
      TestBed.runInInjectionContext(() => (careGuard(route, {} as RouterStateSnapshot) as Observable<unknown>).subscribe((r) => (result = r)));
      return result;
    };
    service.loadAccess().subscribe();
    flushAccess().flush({ success: true, data: access() });
    expect(run({ care: 'credentials' })).toBe(true);
    expect(run({ care: 'own' })).toBe(true);
    const denied = run({ care: 'credentials', careWrite: true });
    expect(denied).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(denied as UrlTree)).toBe('/dashboard');
    expect(run({ care: 'payroll' })).toBeInstanceOf(UrlTree);
  });

  it('shows the message of the API when a file request fails', async () => {
    const message = new Promise<string>((resolve) => {
      service.exportPayroll({ from: '2026-03-01', to: '2026-03-31', approvedOnly: true }, 'Summary').subscribe({
        error: (err) => resolve(fileErrorMessage(err, 'fallback')),
      });
    });
    http
      .expectOne((r) => r.url.endsWith('/payroll/export'))
      .flush(new Blob([JSON.stringify({ success: false, message: 'Nothing to export.' })]), { status: 400, statusText: 'x' });
    expect(await message).toBe('Nothing to export.');
  });
});

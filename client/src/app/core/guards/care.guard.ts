/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { CareFeature } from '../models/care-operations.model';
import { CareOperationsService } from '../services/care-operations.service';

/**
 * Opens a care operations page only when GET care-operations/access allows it; otherwise back to the dashboard.
 * `route.data.care` is the feature, or 'own' for a person's own pages; `route.data.careWrite` needs Write.
 */
export const careGuard: CanActivateFn = (route) => {
  const service = inject(CareOperationsService);
  const router = inject(Router);
  const feature = route.data['care'] as CareFeature | 'own';
  const write = !!route.data['careWrite'];
  return service.loadAccess().pipe(
    map((a) => {
      const ok = !!a && (feature === 'own' || (write ? service.canWrite(feature) : service.canView(feature)));
      return ok || router.createUrlTree(['/dashboard']);
    }),
  );
};

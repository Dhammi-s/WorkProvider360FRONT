/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import * as L from 'leaflet';
import { catchError, forkJoin, map, of } from 'rxjs';
import {
  SafetyIncident,
  SafetySession,
  SafetyVerification,
  categoryLabel,
  formatDistance,
  locationSourceLabel,
  safetyUtc,
  verificationClass,
  verificationLabel,
} from '../../../../core/models/safety.model';
import { SafetyService } from '../../../../core/services/safety.service';
import { Alert } from '../../../../shared/ui/alert/alert';
import { SafetyBlocked, SafetyDisclaimer, safetyBlockedMessage } from '../safety-ui';

/** Map colours per verification level (legend uses the same values). */
const VERIFICATION_COLORS: Record<SafetyVerification, string> = {
  Official: '#dc2626',
  Verified: '#e11d48',
  Automatic: '#f59e0b',
  Unverified: '#64748b',
};
const SESSION_COLOR = '#4f46e5';
const DEFAULT_RADIUS_M = 500;
/** Upper bound on incidents/nearby calls per refresh. */
const MAX_NEARBY_CALLS = 25;

/** A nearby incident plus the monitored visits it was found near. */
interface MapIncident extends SafetyIncident {
  sessionIds: number[];
}

const escapeHtml = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Safety ▸ Live monitoring: monitored visits with their watch radius and nearby reports. Refreshes every 60 s. */
@Component({
  selector: 'app-safety-live',
  imports: [DatePipe, RouterLink, Alert, SafetyDisclaimer, SafetyBlocked],
  templateUrl: './safety-live.html',
})
export class SafetyLive {
  private readonly safety = inject(SafetyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly blocked = signal('');
  readonly showSettingsLink = signal(false);
  readonly error = signal('');
  readonly sessions = signal<SafetySession[]>([]);
  readonly incidents = signal<MapIncident[]>([]);
  readonly selected = signal<number | null>(null);
  readonly refreshedOn = signal<Date | null>(null);

  /** Active visits with coordinates: drawn on the map. */
  readonly mapped = computed(() => this.sessions().filter((s) => s.status === 'Active' && hasCoords(s)));
  /** Visits being watched without a usable location. */
  readonly noLocation = computed(() => this.sessions().filter((s) => s.status === 'NoLocation' || (s.status === 'Active' && !hasCoords(s))));
  /** Paused / other states still returned by sessions/active. */
  readonly other = computed(() => this.sessions().filter((s) => s.status !== 'Active' && s.status !== 'NoLocation'));

  readonly legend = (Object.keys(VERIFICATION_COLORS) as SafetyVerification[]).map((v) => ({
    value: v,
    label: verificationLabel(v),
    color: VERIFICATION_COLORS[v],
    dashed: v === 'Unverified',
  }));
  readonly sessionColor = SESSION_COLOR;
  readonly utc = safetyUtc;
  readonly verificationLabel = verificationLabel;
  readonly verificationClass = verificationClass;
  readonly categoryLabel = categoryLabel;
  readonly distance = formatDistance;
  readonly sourceLabel = locationSourceLabel;

  private map: L.Map | null = null;
  private sessionLayer: L.LayerGroup | null = null;
  private incidentLayer: L.LayerGroup | null = null;
  private readonly sessionMarkers = new Map<number, L.Marker>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private fitted = false;
  private allowed = false;

  constructor() {
    afterNextRender(() => {
      this.safety.loadAccess().subscribe((a) => {
        const msg = safetyBlockedMessage(a);
        if (msg) {
          this.blocked.set(msg);
          this.showSettingsLink.set(!!a?.entitled && a.canView && !a.monitoringEnabled);
          return;
        }
        this.allowed = true;
        // Let the map container render (it's inside the @if for allowed pages).
        setTimeout(() => {
          this.initMap();
          this.refresh();
          this.timer = setInterval(() => this.refresh(), 60_000);
        });
      });
    });
    this.destroyRef.onDestroy(() => {
      if (this.timer) clearInterval(this.timer);
      this.map?.remove();
      this.map = null;
    });
  }

  private initMap(): void {
    if (this.map || !document.getElementById('safety-map')) return;
    this.map = L.map('safety-map', { zoomControl: true }).setView([39.5, -98.35], 4);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    }).addTo(this.map);
    this.sessionLayer = L.layerGroup().addTo(this.map);
    this.incidentLayer = L.layerGroup().addTo(this.map);
    setTimeout(() => this.map?.invalidateSize(), 250);
  }

  refresh(): void {
    if (!this.allowed) return;
    this.safety.activeSessions().subscribe({
      next: (rows) => {
        this.error.set('');
        this.sessions.set(rows);
        this.refreshedOn.set(new Date());
        this.drawSessions();
        this.loadIncidents();
      },
      error: (err: Error) => this.error.set(err.message || 'Could not load the monitored visits.'),
    });
  }

  /** Nearby incidents only for visits that have some (limits the calls). */
  private loadIncidents(): void {
    const withIncidents = this.mapped()
      .filter((s) => (s.officialIncidents ?? 0) + (s.unverifiedIncidents ?? 0) > 0)
      .slice(0, MAX_NEARBY_CALLS);
    if (!withIncidents.length) {
      this.incidents.set([]);
      this.drawIncidents();
      return;
    }
    forkJoin(
      withIncidents.map((s) =>
        this.safety.nearbyIncidents(s.sessionId).pipe(
          map((list) => ({ sessionId: s.sessionId, list })),
          catchError(() => of({ sessionId: s.sessionId, list: [] as SafetyIncident[] })),
        ),
      ),
    ).subscribe((results) => {
      const byId = new Map<number, MapIncident>();
      for (const r of results) {
        for (const i of r.list) {
          const existing = byId.get(i.incidentId);
          if (existing) {
            existing.sessionIds.push(r.sessionId);
            if (i.distanceMeters != null && (existing.distanceMeters == null || i.distanceMeters < existing.distanceMeters)) {
              existing.distanceMeters = i.distanceMeters;
            }
          } else {
            byId.set(i.incidentId, { ...i, sessionIds: [r.sessionId] });
          }
        }
      }
      const order: Record<string, number> = { Official: 0, Verified: 1, Automatic: 2, Unverified: 3 };
      this.incidents.set(
        [...byId.values()].sort(
          (a, b) => (order[a.verificationStatus] ?? 9) - (order[b.verificationStatus] ?? 9) || (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0),
        ),
      );
      this.drawIncidents();
    });
  }

  private drawSessions(): void {
    if (!this.map || !this.sessionLayer) return;
    this.map.invalidateSize();
    this.sessionLayer.clearLayers();
    this.sessionMarkers.clear();
    for (const s of this.mapped()) {
      const latlng: L.LatLngExpression = [Number(s.latitude), Number(s.longitude)];
      L.circle(latlng, {
        radius: s.radiusMeters || DEFAULT_RADIUS_M,
        color: SESSION_COLOR,
        weight: 1.5,
        fillColor: SESSION_COLOR,
        fillOpacity: 0.08,
      }).addTo(this.sessionLayer);
      const marker = L.marker(latlng, { icon: this.sessionIcon(), title: s.caregiverName ?? '' })
        .bindPopup(this.sessionPopup(s))
        .on('click', () => this.selected.set(s.sessionId))
        .addTo(this.sessionLayer);
      this.sessionMarkers.set(s.sessionId, marker);
    }
    if (!this.fitted && this.sessionMarkers.size) {
      this.fitted = true;
      if (this.sessionMarkers.size === 1) {
        this.map.setView([...this.sessionMarkers.values()][0].getLatLng(), 14);
      } else {
        const group = L.featureGroup([...this.sessionMarkers.values()]);
        this.map.fitBounds(group.getBounds().pad(0.2), { maxZoom: 14 });
      }
    }
  }

  private drawIncidents(): void {
    if (!this.map || !this.incidentLayer) return;
    this.incidentLayer.clearLayers();
    for (const i of this.incidents()) {
      if (i.latitude == null || i.longitude == null) continue; // area-only alerts have no point
      const color = VERIFICATION_COLORS[i.verificationStatus] ?? VERIFICATION_COLORS.Unverified;
      const unverified = i.verificationStatus === 'Unverified';
      L.circleMarker([Number(i.latitude), Number(i.longitude)], {
        radius: 8,
        color,
        weight: 2,
        dashArray: unverified ? '3 3' : undefined,
        fillColor: color,
        fillOpacity: unverified ? 0.15 : 0.45,
      })
        .bindPopup(this.incidentPopup(i))
        .addTo(this.incidentLayer);
    }
  }

  private sessionIcon(): L.DivIcon {
    return L.divIcon({
      className: '',
      html: `<span style="display:block;width:18px;height:18px;border-radius:9999px;background:${SESSION_COLOR};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></span>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
  }

  private sessionPopup(s: SafetySession): string {
    const visit = s.customerName || s.scheduleTitle || '';
    return (
      `<strong>${escapeHtml(s.caregiverName)}</strong>` +
      (visit ? `<br>${escapeHtml(visit)}` : '') +
      `<br><span style="color:#64748b">Watch radius ${escapeHtml(formatDistance(s.radiusMeters || DEFAULT_RADIUS_M))} · ${escapeHtml(locationSourceLabel(s.locationSource))}</span>`
    );
  }

  private incidentPopup(i: MapIncident): string {
    const when = safetyUtc(i.occurredUtc ?? i.effectiveUtc ?? i.firstSeenOn);
    return (
      `<strong>${escapeHtml(i.title)}</strong>` +
      `<br>${escapeHtml(verificationLabel(i.verificationStatus))} · ${escapeHtml(categoryLabel(i.category))}` +
      (i.distanceMeters != null ? ` · ${escapeHtml(formatDistance(i.distanceMeters))} away` : '') +
      (when ? `<br><span style="color:#64748b">${escapeHtml(new Date(when).toLocaleString())}</span>` : '') +
      (i.sourceName ? `<br><span style="color:#64748b">Source: ${escapeHtml(i.sourceName)}</span>` : '') +
      (i.isCancelled ? '<br><em>Cancelled by the source</em>' : '')
    );
  }

  select(s: SafetySession): void {
    this.selected.set(s.sessionId);
    const marker = this.sessionMarkers.get(s.sessionId);
    if (marker && this.map) {
      this.map.invalidateSize();
      this.map.setView(marker.getLatLng(), Math.max(this.map.getZoom(), 14));
      marker.openPopup();
    }
  }

  focusIncident(i: MapIncident): void {
    if (!this.map || i.latitude == null || i.longitude == null) return;
    this.map.setView([Number(i.latitude), Number(i.longitude)], Math.max(this.map.getZoom(), 13));
  }

  colorOf(v: SafetyVerification): string {
    return VERIFICATION_COLORS[v] ?? VERIFICATION_COLORS.Unverified;
  }
}

function hasCoords(s: SafetySession): boolean {
  return s.latitude != null && s.longitude != null;
}

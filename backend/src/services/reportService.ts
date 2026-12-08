import { randomUUID } from 'node:crypto';
import PDFDocument from 'pdfkit';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import type { UserRole } from '../types/index.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';
import {
  resolveDateWindow,
  type AnalyticsDatePreset,
  type AnalyticsService,
} from './analyticsService.js';
import { auditService } from './auditService.js';
import type { SecurityEventService } from './securityEventService.js';

export type ReportType =
  | 'network_overview'
  | 'device_activity'
  | 'security_events'
  | 'captive_portal';

export type ReportFormat = 'pdf' | 'csv';

export interface GeneratedReportRecord {
  id: string;
  generatedByUserId: string;
  generatedByEmail: string | null;
  generatedByRole: UserRole;
  reportType: ReportType;
  format: ReportFormat;
  title: string;
  dateFrom: string;
  dateTo: string;
  dataSource: string;
  fileName: string;
  createdAt: string;
  contentBuffer: Buffer;
}

const REPORT_TITLES: Record<ReportType, string> = {
  network_overview: 'WiFi Guard — Network Overview Report',
  device_activity: 'WiFi Guard — Device Activity Report',
  security_events: 'WiFi Guard — Security Events Report',
  captive_portal: 'WiFi Guard — Captive Portal Consent Report',
};

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? 'Not Available' : String(value);
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str; // Neutralize CSV formula injection
  return `"${safe.replace(/"/g, '""')}"`;
}

function buildCsvBuffer(headers: string[], rows: unknown[][], metaLines: string[]): Buffer {
  const lines = [
    ...metaLines.map((line) => `# ${line}`),
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8');
}

async function buildPdfBuffer(input: {
  title: string;
  generatedAt: string;
  dateFrom: string;
  dateTo: string;
  dataSource: string;
  reportingUser: string;
  sections: Array<{ heading: string; lines: string[] }>;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(18).fillColor('#0f172a').text(input.title);
    doc.moveDown(0.5);
    doc.fontSize(9).fillColor('#475569');
    doc.text(`Generated At: ${input.generatedAt}`);
    doc.text(`Selected Date Range: ${input.dateFrom} to ${input.dateTo}`);
    doc.text(`Data Source: ${input.dataSource}`);
    doc.text(`Reporting User: ${input.reportingUser}`);
    doc.moveDown(1);

    for (const section of input.sections) {
      doc.fontSize(12).fillColor('#0f172a').text(section.heading);
      doc.moveDown(0.3);
      doc.fontSize(9.5).fillColor('#1e293b');
      if (section.lines.length === 0) {
        doc.text('No records available for the selected range.');
      } else {
        for (const line of section.lines) {
          doc.text(`• ${line}`);
        }
      }
      doc.moveDown(0.8);
    }

    doc.end();
  });
}

export class ReportService {
  private reports: GeneratedReportRecord[] = [];
  private readonly analytics: AnalyticsService;
  private readonly securityEvents: SecurityEventService;

  constructor(
    analytics: AnalyticsService,
    securityEvents: SecurityEventService
  ) {
    this.analytics = analytics;
    this.securityEvents = securityEvents;
  }

  public clearForTests() {
    if (process.env.NODE_ENV === 'test') {
      this.reports = [];
    }
  }

  public async generate(input: {
    userId: string;
    userEmail: string | null;
    userRole: UserRole;
    reportType: ReportType;
    format: ReportFormat;
    range?: AnalyticsDatePreset;
    from?: string;
    to?: string;
  }) {
    if (
      (input.reportType === 'security_events' ||
        input.reportType === 'captive_portal') &&
      input.userRole !== 'admin'
    ) {
      throw new ForbiddenError(
        `Role '${input.userRole}' is not authorized to generate ${input.reportType} reports`
      );
    }

    const window = resolveDateWindow({
      range: input.range,
      from: input.from,
      to: input.to,
    });
    const generatedAt = new Date().toISOString();
    const reportingUser = input.userEmail
      ? `${input.userEmail} (${input.userId})`
      : input.userId;
    const title = REPORT_TITLES[input.reportType];

    let dataSource = 'Backend Store & Authorized Router Telemetry';
    let buffer: Buffer;

    if (input.reportType === 'network_overview') {
      const ov = this.analytics.getOverview(window);
      const traffic = await this.analytics.getTrafficAnalytics(window);
      const timeline = this.analytics.getConnectionTimeline({
        from: window.from,
        to: window.to,
        page: 1,
        limit: 50,
      });
      dataSource = `${ov.routerSyncHealth.integrationType} / ${ov.historicalDataStatus}`;

      if (input.format === 'csv') {
        buffer = buildCsvBuffer(
          ['Metric', 'Value'],
          [
            ['Total Discovered Devices', ov.metrics.totalDiscoveredDevices],
            ['Online Devices', ov.metrics.onlineDevices],
            ['Offline Devices', ov.metrics.offlineDevices],
            ['Unknown Status Devices', ov.metrics.unknownDevices],
            ['Total Observed Connections', ov.metrics.totalObservedConnections],
            ['New Devices Discovered', ov.metrics.newDevicesDiscovered],
            ['Router Sync Status', ov.routerSyncHealth.syncStatus],
            ['Last Successful Sync', ov.routerSyncHealth.lastSuccessfulSync ?? 'Not Available'],
            [
              'Network Traffic Bytes',
              traffic.trafficSupported ? traffic.totalTrafficBytes : 'Unavailable (Not Supported)',
            ],
            ['Security Events In Range', ov.metrics.securityEventsCount],
          ],
          [
            `Title: ${title}`,
            `Generated: ${generatedAt}`,
            `Range: ${window.from} to ${window.to}`,
            `Source: ${dataSource}`,
            `Reporting User: ${reportingUser}`,
          ]
        );
      } else {
        buffer = await buildPdfBuffer({
          title,
          generatedAt,
          dateFrom: window.from,
          dateTo: window.to,
          dataSource,
          reportingUser,
          sections: [
            {
              heading: 'Device & Connection Statistics',
              lines: [
                `Total Discovered Devices: ${ov.metrics.totalDiscoveredDevices}`,
                `Online: ${ov.metrics.onlineDevices} | Offline: ${ov.metrics.offlineDevices} | Unknown: ${ov.metrics.unknownDevices}`,
                `Total Observed Connections: ${ov.metrics.totalObservedConnections}`,
                `New Devices Discovered: ${ov.metrics.newDevicesDiscovered}`,
              ],
            },
            {
              heading: 'Network Availability & Synchronization History',
              lines: [
                `Router: ${ov.routerSyncHealth.routerName} (${ov.routerSyncHealth.connectionStatus})`,
                `Last Successful Sync: ${ov.routerSyncHealth.lastSuccessfulSync ?? 'Not Available'}`,
                `Successful Syncs in Range: ${ov.routerSyncHealth.successfulSyncsInRange} | Failed: ${ov.routerSyncHealth.failedSyncsInRange}`,
                `Traffic Data: ${traffic.trafficSupported ? `${traffic.totalTrafficBytes} bytes` : traffic.unavailableReason ?? 'Unavailable'}`,
              ],
            },
            {
              heading: 'Recent Connection Events',
              lines: timeline.items
                .slice(0, 10)
                .map((e) => `${e.timestamp} — ${e.summary}`),
            },
          ],
        });
      }
    } else if (input.reportType === 'device_activity') {
      const sessions = this.analytics.getDeviceSessionHistory({
        from: window.from,
        to: window.to,
        page: 1,
        limit: 100,
      });

      if (input.format === 'csv') {
        buffer = buildCsvBuffer(
          [
            'Device ID',
            'IP Address',
            'MAC Address',
            'Hostname',
            'Status',
            'First Observed',
            'Last Observed',
            'Online Observations',
            'Offline Observations',
            'Measurable Duration (s)',
            'Detection Source',
          ],
          sessions.items.map((d) => [
            d.deviceId,
            d.ipAddress,
            d.macAddress ?? 'Not Available',
            d.hostname ?? 'Not Available',
            d.connectionStatus,
            d.firstObserved,
            d.lastObserved,
            d.onlineObservations,
            d.offlineObservations,
            d.measurableSessionDurationSeconds ?? 'Unavailable (No closed online-offline pair)',
            d.detectionSource,
          ]),
          [
            `Title: ${title}`,
            `Generated: ${generatedAt}`,
            `Range: ${window.from} to ${window.to}`,
            `Source: ${dataSource}`,
            `Reporting User: ${reportingUser}`,
          ]
        );
      } else {
        buffer = await buildPdfBuffer({
          title,
          generatedAt,
          dateFrom: window.from,
          dateTo: window.to,
          dataSource,
          reportingUser,
          sections: [
            {
              heading: 'Observed Device Activity & Session Durations',
              lines: sessions.items.map(
                (d) =>
                  `${d.ipAddress} (${d.macAddress ?? 'MAC N/A'}) | ${d.hostname ?? 'Hostname N/A'} | Status: ${d.connectionStatus} | Online Obs: ${d.onlineObservations} | Duration: ${d.measurableSessionDurationSeconds !== null ? `${d.measurableSessionDurationSeconds}s` : 'Not Reliably Measurable'}`
              ),
            },
          ],
        });
      }
    } else if (input.reportType === 'security_events') {
      const events = this.securityEvents.list({
        from: window.from,
        to: window.to,
        page: 1,
        limit: 100,
      });
      const summary = this.securityEvents.getSummary(window.from, window.to);
      dataSource = 'Backend Security Event Engine';

      if (input.format === 'csv') {
        buffer = buildCsvBuffer(
          [
            'Event ID',
            'Category',
            'Severity',
            'Timestamp',
            'Source Component',
            'Detection Rule',
            'Investigation Status',
            'Description',
          ],
          events.items.map((e) => [
            e.id,
            e.category,
            e.severity,
            e.timestamp,
            e.sourceComponent,
            e.detectionRule,
            e.investigationStatus,
            e.description,
          ]),
          [
            `Title: ${title}`,
            `Generated: ${generatedAt}`,
            `Range: ${window.from} to ${window.to}`,
            `Source: ${dataSource}`,
            `Reporting User: ${reportingUser}`,
          ]
        );
      } else {
        buffer = await buildPdfBuffer({
          title,
          generatedAt,
          dateFrom: window.from,
          dateTo: window.to,
          dataSource,
          reportingUser,
          sections: [
            {
              heading: 'Severity & Investigation Summary',
              lines: [
                `Total Events: ${summary.total}`,
                `Severity: CRITICAL=${summary.bySeverity.CRITICAL}, HIGH=${summary.bySeverity.HIGH}, MEDIUM=${summary.bySeverity.MEDIUM}, LOW=${summary.bySeverity.LOW}, INFO=${summary.bySeverity.INFO}`,
                `Status: OPEN=${summary.byStatus.OPEN}, INVESTIGATING=${summary.byStatus.INVESTIGATING}, RESOLVED=${summary.byStatus.RESOLVED}, IGNORED=${summary.byStatus.IGNORED}`,
              ],
            },
            {
              heading: 'Security Events & Investigation History',
              lines: events.items.map(
                (e) =>
                  `[${e.severity}] ${e.category} (${e.investigationStatus}) — ${e.description} [Rule: ${e.detectionRule}]`
              ),
            },
          ],
        });
      }
    } else {
      const portalSlice = await this.analytics.getPortalConsentReportSlice(window);
      dataSource = `Captive Portal Consent Store (${portalSlice.source})`;

      if (input.format === 'csv') {
        buffer = buildCsvBuffer(
          [
            'Consent ID',
            'Portal Session ID',
            'Policy Version',
            'Acceptance Status',
            'Scope',
            'Consent Timestamp',
          ],
          portalSlice.items.map((c) => [
            c.consentId,
            c.portalSessionId,
            c.policyVersion,
            c.acceptanceStatus,
            c.scope,
            c.consentTimestamp,
          ]),
          [
            `Title: ${title}`,
            `Generated: ${generatedAt}`,
            `Range: ${window.from} to ${window.to}`,
            `Source: ${dataSource}`,
            `Reporting User: ${reportingUser}`,
          ]
        );
      } else {
        buffer = await buildPdfBuffer({
          title,
          generatedAt,
          dateFrom: window.from,
          dateTo: window.to,
          dataSource,
          reportingUser,
          sections: [
            {
              heading: 'Captive Portal Consent Records',
              lines: portalSlice.items.map(
                (c) =>
                  `${c.consentTimestamp} | Consent ${c.consentId} | Session ${c.portalSessionId} | Policy ${c.policyVersion} | ${c.acceptanceStatus} (${c.scope})`
              ),
            },
          ],
        });
      }
    }

    const id = randomUUID();
    const fileName = `wifi-guard-${input.reportType}-${id.slice(0, 8)}.${input.format}`;
    const record: GeneratedReportRecord = {
      id,
      generatedByUserId: input.userId,
      generatedByEmail: input.userEmail,
      generatedByRole: input.userRole,
      reportType: input.reportType,
      format: input.format,
      title,
      dateFrom: window.from,
      dateTo: window.to,
      dataSource,
      fileName,
      createdAt: generatedAt,
      contentBuffer: buffer,
    };

    this.reports.unshift(record);
    this.reports = this.reports.slice(0, 100);

    await auditService.record({
      userId: input.userId,
      eventType: 'REPORT_GENERATED',
      actionResult: 'success',
      resourceId: record.id,
      category: 'Security Alerts',
      severity: 'info',
      safeMetadata: {
        reportType: input.reportType,
        format: input.format,
      },
    });

    const supabase = tryGetSupabaseAdminClient();
    if (supabase) {
      try {
        await supabase.from('generated_reports').insert({
          id: record.id,
          generated_by_user_id: input.userId,
          report_type: record.reportType,
          format: record.format,
          title: record.title,
          date_from: record.dateFrom,
          date_to: record.dateTo,
          data_source: record.dataSource,
          file_name: record.fileName,
          created_at: record.createdAt,
        });
      } catch {
        // Non-blocking
      }
    }

    return this.toPublicMetadata(record);
  }

  private toPublicMetadata(r: GeneratedReportRecord) {
    return {
      id: r.id,
      reportType: r.reportType,
      format: r.format,
      title: r.title,
      dateFrom: r.dateFrom,
      dateTo: r.dateTo,
      dataSource: r.dataSource,
      fileName: r.fileName,
      createdAt: r.createdAt,
      sizeBytes: r.contentBuffer.length,
    };
  }

  public listForRole(role: UserRole, userId?: string) {
    return this.reports
      .filter((r) => {
        if (role === 'admin') return true;
        if (userId && r.generatedByUserId !== userId) return false;
        return (
          r.reportType === 'network_overview' ||
          r.reportType === 'device_activity'
        );
      })
      .map((r) => this.toPublicMetadata(r));
  }

  public getDownloadable(reportId: string, role: UserRole, userId?: string) {
    const found = this.reports.find((r) => r.id === reportId);
    if (!found) {
      throw new NotFoundError('Generated report not found');
    }
    if (
      (found.reportType === 'security_events' ||
        found.reportType === 'captive_portal') &&
      role !== 'admin'
    ) {
      throw new ForbiddenError('Not authorized to download this report');
    }
    if (role !== 'admin' && userId && found.generatedByUserId !== userId) {
      throw new ForbiddenError(
        'Not authorized to download another user’s generated report'
      );
    }
    return found;
  }
}

import type { ScheduledGameEntry } from './types.js';

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

/**
 * Generates an RFC-5545 .ics calendar file with projected game completion dates.
 */
export function generateScheduleIcs(entries: ScheduledGameEntry[]): string {
  const nowStamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Questa//Steam Completion Hub//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const entry of entries) {
    const dtStart = formatIcsDate(entry.projectedStartDate);
    const dtEnd = formatIcsDate(entry.projectedEndDate);
    const uid = `${entry.game.id}-${entry.rank}@khatma.local`;
    const summary = escapeIcsText(
      `#${entry.rank} ${entry.game.title} (${entry.remainingHours}h)`
    );
    const desc = escapeIcsText(
      `Expected completion: ${entry.projectedEndDate} | Remaining: ${entry.remainingHours}h`
    );

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${dtStart}`,
      `DTEND;VALUE=DATE:${dtEnd}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR', '');
  return lines.join('\r\n');
}

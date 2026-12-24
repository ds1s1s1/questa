import type { ScheduledGameEntry } from './types.js';

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsDate(isoDate: string, addDays = 0): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + addDays);
  return date.toISOString().slice(0, 10).replace(/-/g, '');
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
    // RFC 5545: DTEND of an all-day event is the day after its last day
    const dtEnd = formatIcsDate(entry.projectedEndDate, 1);
    const uid = `${entry.game.id}@khatma.local`;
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

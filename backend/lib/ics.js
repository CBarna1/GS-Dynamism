/** Minimal iCalendar (RFC 5545) invite for one interview and one attendee. */

const stamp = (date) => new Date(date).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** TEXT escaping: backslash, semicolon, comma, newline. */
const text = (value) => String(value ?? '')
  .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');

/** Parameter values (CN): no line breaks or quotes, then quoted. */
const param = (value) => `"${String(value ?? '').replace(/[\r\n"]/g, ' ').trim()}"`;
const address = (email) => String(email ?? '').replace(/[\r\n\s]/g, '');

function buildIcs({ method, uid, sequence, start, minutes, summary, location, description, organizerEmail, attendee }) {
  const cancel = method === 'CANCEL';
  const end = new Date(new Date(start).getTime() + minutes * 60 * 1000);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Guiding Stars//Round 2 interviews//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${cancel ? 'CANCEL' : 'REQUEST'}`,
    'BEGIN:VEVENT',
    `UID:${address(uid)}`,
    `SEQUENCE:${Number(sequence) || 0}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${text(summary)}`,
    `LOCATION:${text(location)}`,
    `DESCRIPTION:${text(description)}`,
    `ORGANIZER;CN="Guiding Stars":mailto:${address(organizerEmail)}`,
    `ATTENDEE;CN=${param(attendee.name)};ROLE=REQ-PARTICIPANT;RSVP=FALSE:mailto:${address(attendee.email)}`,
    `STATUS:${cancel ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n') + '\r\n';
}

module.exports = { buildIcs };

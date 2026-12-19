process.env.NODE_ENV = 'test'; // no SMTP connection check when emailService loads
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildIcs } = require('../lib/ics');
const { interviewMessage } = require('../lib/interviewEmails');

const START = new Date('2027-02-01T08:00:00Z'); // 10:00 Zambia time
const lines = (ics) => ics.split('\r\n');
const base = {
  method: 'REQUEST', uid: 'interview-7@guidingstarszm.com', sequence: 2, start: START, minutes: 45,
  summary: 'Guiding Stars interview — Ann', location: 'https://meet.google.com/abc', description: 'Join: https://meet.google.com/abc',
  organizerEmail: 'admissions@guidingstarszm.com', attendee: { name: 'Ann Banda', email: 'ann@x.com' },
};

test('ics: request with stable uid, sequence and UTC times', () => {
  const ics = buildIcs(base);
  const l = lines(ics);
  for (const want of ['BEGIN:VCALENDAR', 'METHOD:REQUEST', 'UID:interview-7@guidingstarszm.com', 'SEQUENCE:2',
    'DTSTART:20270201T080000Z', 'DTEND:20270201T084500Z', 'STATUS:CONFIRMED', 'END:VCALENDAR']) {
    assert.ok(l.includes(want), `missing line ${want}`);
  }
  assert.ok(ics.endsWith('\r\n'));
  assert.equal(ics.replace(/\r\n/g, '').includes('\n'), false, 'no bare newlines');
  assert.equal(ics.replace(/\r\n/g, '').includes('\r'), false, 'no bare carriage returns');
});

test('ics: cancel', () => {
  const l = lines(buildIcs({ ...base, method: 'CANCEL' }));
  assert.ok(l.includes('METHOD:CANCEL'));
  assert.ok(l.includes('STATUS:CANCELLED'));
});

test('ics: text is escaped; names cannot break lines', () => {
  const ics = buildIcs({ ...base, summary: 'Guiding Stars interview — Ann; B,C\nD', attendee: { name: 'Evil"\r\nMETHOD:CANCEL', email: 'e@x.com' } });
  assert.ok(lines(ics).includes('SUMMARY:Guiding Stars interview — Ann\\; B\\,C\\nD'));
  assert.equal(lines(ics).filter((x) => x.startsWith('METHOD:')).length, 1);
  assert.equal(ics.replace(/\r\n/g, '').includes('\n'), false);
});

const interview = { id: 7, starts_at: START, duration_minutes: 45, meeting_link: 'https://meet.google.com/abc', sequence: 0 };
const msg = (over) => interviewMessage({
  kind: 'invitation', role: 'applicant', recipientName: 'Ann', recipientEmail: 'ann@x.com', applicantFirstName: 'Ann', applicantLastName: 'Banda', interview, ...over,
});

test('applicant invitation: Zambia time, link, calendar request', () => {
  const m = msg();
  assert.match(m.subject, /interview/i);
  assert.ok(m.html.includes('Monday, 1 February 2027 at 10:00 (Zambia time)'));
  assert.ok(m.html.includes('https://meet.google.com/abc'));
  assert.equal(m.icalEvent.method, 'REQUEST');
  assert.ok(lines(m.icalEvent.content).includes('SUMMARY:Guiding Stars interview — Ann'));
  assert.ok(lines(m.icalEvent.content).includes('DTSTART:20270201T080000Z'));
  assert.ok(m.icalEvent.content.includes('mailto:ann@x.com'));
});

test('panelist message names the applicant, escaped', () => {
  const m = msg({ role: 'panelist', recipientName: 'Pat', applicantFirstName: '<b>X</b>', applicantLastName: 'Banda' });
  assert.ok(m.html.includes('&lt;b&gt;X&lt;/b&gt; Banda'));
  assert.equal(m.html.includes('<b>X</b>'), false);
  assert.ok(m.html.includes('https://meet.google.com/abc'));
});

test('cancellation uses CANCEL', () => {
  const m = msg({ kind: 'cancellation', role: 'panelist', recipientName: 'Pat' });
  assert.equal(m.icalEvent.method, 'CANCEL');
  assert.match(m.subject, /cancelled/i);
});

test('update and reminders have their own subjects', () => {
  assert.match(msg({ kind: 'update' }).subject, /changed/i);
  assert.match(msg({ kind: 'reminder24' }).subject, /tomorrow/i);
  assert.match(msg({ kind: 'reminder1' }).subject, /1 hour/i);
});

test('a quote in the meeting link is escaped in href', () => {
  const m = msg({ interview: { ...interview, meeting_link: 'https://x.com/"onmouseover="alert(1)' } });
  assert.equal(m.html.includes('"onmouseover="'), false);
});

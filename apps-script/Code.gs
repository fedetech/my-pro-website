/**
 * Intake form backend for fed.atuelai.com
 *
 * Receives "Tell me about your challenge" submissions from the website and:
 *   1. Logs the lead as a new row in this Google Sheet (system of record)
 *   2. Emails the details to CONFIG.notifyEmail (Reply goes straight to the lead)
 *   3. Saves the lead to Google Contacts, in the "Website Leads" label
 *
 * Setup steps are in apps-script/SETUP.md in the website repo.
 * Requires the "People API" advanced service (Services → + → People API).
 */

const CONFIG = {
  notifyEmail: 'fede@atuelai.com',
  sheetName: 'Leads',
  contactGroupName: 'Website Leads',
  bookingUrl: 'https://calendar.google.com/appointments/schedules/AcZssZ1bJ951A2bviuV3XQiePBWaA75ftMnLIRdTKoOlAv3yHwxgvOND5EDIcRG8xz7Pi9KloHpg1Gub',
  sendConfirmation: false,   // true = also email the lead a short "thanks, here's my calendar" note
  maxFieldLength: 5000,
};

// [key sent by the website, column header in the sheet]
const FIELDS = [
  ['submitted_at', 'Submitted at'],
  ['name', 'Name'],
  ['email', 'Email'],
  ['company', 'Company'],
  ['role', 'Role'],
  ['stage', 'Company stage'],
  ['cloud', 'Primary cloud'],
  ['areas', 'Help areas'],
  ['engagement', 'Engagement'],
  ['timeline', 'Timeline'],
  ['challenge', 'Challenge'],
  ['page', 'Submitted from'],
  ['status', 'Processing notes'],
];

/* ---------- One-time setup: run this once from the editor ---------- */

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Open this script from your leads Google Sheet (Extensions → Apps Script), then run setup.');
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', ss.getId());

  const sheet = ss.getSheetByName(CONFIG.sheetName) || ss.insertSheet(CONFIG.sheetName);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(FIELDS.map(f => f[1]));
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, FIELDS.length).setFontWeight('bold');
    sheet.setColumnWidth(FIELDS.findIndex(f => f[0] === 'challenge') + 1, 420);
  }

  props.setProperty('CONTACT_GROUP', getOrCreateContactGroup_());
  MailApp.getRemainingDailyQuota(); // makes the email permission part of the first authorization
  Logger.log('Setup complete. Leads sheet: %s', ss.getUrl());
}

/* ---------- Web app entry points ---------- */

function doGet() {
  return json_({ ok: true, service: 'intake' });
}

function doPost(e) {
  let data;
  try {
    data = parseBody_(e);
  } catch (err) {
    return json_({ ok: false, error: 'Invalid request.' });
  }

  // Honeypot: real visitors never see or fill this field; bots usually do.
  if (data.website) return json_({ ok: true });

  const lead = clean_(data);
  const problem = validate_(lead);
  if (problem) return json_({ ok: false, error: problem });

  // Ignore an identical email submitted again within 60 seconds (double clicks, refreshes).
  const cache = CacheService.getScriptCache();
  const dedupeKey = 'lead_' + Utilities.base64EncodeWebSafe(lead.email).slice(0, 200);
  if (cache.get(dedupeKey)) return json_({ ok: true, duplicate: true });
  cache.put(dedupeKey, '1', 60);

  lead.submitted_at = new Date();
  const notes = [];
  let row = null;

  // 1) Sheet first, so every lead is recorded even if a later step fails.
  try {
    row = appendLead_(lead);
  } catch (err) {
    notes.push('Sheet failed: ' + err.message);
  }

  // 2) Email notification
  let emailed = false;
  try {
    sendNotification_(lead, row);
    emailed = true;
  } catch (err) {
    notes.push('Email failed: ' + err.message);
  }

  // 3) Google Contacts
  try {
    notes.push(saveContact_(lead));
  } catch (err) {
    notes.push('Contact failed: ' + err.message);
  }

  // Optional confirmation to the lead
  if (CONFIG.sendConfirmation) {
    try {
      sendConfirmation_(lead);
      notes.push('Confirmation sent');
    } catch (err) {
      notes.push('Confirmation failed: ' + err.message);
    }
  }

  if (row) {
    try { writeStatus_(row, notes.join('; ')); } catch (err) { /* not critical */ }
  } else {
    console.error('Lead not written to sheet', JSON.stringify(lead), notes.join('; '));
  }

  return json_({ ok: Boolean(row || emailed) });
}

/* ---------- Steps ---------- */

function appendLead_(lead) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = getSheet_();
    sheet.appendRow(FIELDS.map(([key]) => sheetSafe_(lead[key] === undefined ? '' : lead[key])));
    return sheet.getLastRow();
  } finally {
    lock.releaseLock();
  }
}

function writeStatus_(row, text) {
  getSheet_().getRange(row, FIELDS.length).setValue(sheetSafe_(text));
}

function sendNotification_(lead, row) {
  const subject = 'New website lead: ' + lead.name + (lead.company ? ' · ' + lead.company : '');
  const rows = FIELDS
    .filter(([key]) => !['submitted_at', 'status', 'challenge'].includes(key) && lead[key])
    .map(([key, label]) =>
      '<tr><td style="padding:4px 16px 4px 0;color:#566475;vertical-align:top">' + esc_(label) +
      '</td><td style="padding:4px 0">' + esc_(lead[key]) + '</td></tr>')
    .join('');

  let sheetLink = '';
  try {
    const url = SpreadsheetApp.openById(getSheetId_()).getUrl();
    sheetLink = '<p style="margin-top:20px"><a href="' + url + '">Open the leads sheet</a>' + (row ? ' (row ' + row + ')' : '') + '</p>';
  } catch (err) { /* link is optional */ }

  const htmlBody =
    '<div style="font-family:Arial,sans-serif;font-size:14px;color:#0f1c2b;max-width:640px">' +
    '<h2 style="margin:0 0 12px">New intake form submission</h2>' +
    '<table style="border-collapse:collapse">' + rows + '</table>' +
    '<h3 style="margin:20px 0 6px">Their challenge</h3>' +
    '<p style="white-space:pre-wrap;margin:0;padding:12px;background:#f3f5f7;border-radius:6px">' + esc_(lead.challenge) + '</p>' +
    sheetLink +
    '<p style="color:#566475;font-size:12px">Reply to this email to answer ' + esc_(lead.name) + ' directly.</p>' +
    '</div>';

  const body = FIELDS
    .filter(([key]) => !['status'].includes(key) && lead[key])
    .map(([key, label]) => label + ': ' + lead[key])
    .join('\n');

  MailApp.sendEmail({
    to: CONFIG.notifyEmail,
    replyTo: lead.email,
    name: 'Website intake',
    subject: subject,
    body: body,
    htmlBody: htmlBody,
  });
}

function saveContact_(lead) {
  // The search index needs a warm-up call before it returns fresh results.
  People.People.searchContacts({ query: '', readMask: 'emailAddresses' });
  const found = People.People.searchContacts({ query: lead.email, readMask: 'emailAddresses' });
  const exists = (found.results || []).some(r =>
    (r.person.emailAddresses || []).some(a => (a.value || '').toLowerCase() === lead.email));
  if (exists) return 'Contact already existed';

  const parts = lead.name.split(/\s+/);
  const details = [
    lead.stage && 'Stage: ' + lead.stage,
    lead.cloud && 'Cloud: ' + lead.cloud,
    lead.areas && 'Help areas: ' + lead.areas,
    lead.engagement && 'Engagement: ' + lead.engagement,
    lead.timeline && 'Timeline: ' + lead.timeline,
    'Challenge: ' + lead.challenge,
  ].filter(Boolean).join('\n');

  const person = {
    names: [{ givenName: parts[0], familyName: parts.slice(1).join(' ') }],
    emailAddresses: [{ value: lead.email, type: 'work' }],
    biographies: [{
      value: 'Website lead, ' + Utilities.formatDate(lead.submitted_at, Session.getScriptTimeZone(), 'yyyy-MM-dd') + '\n' + details,
      contentType: 'TEXT_PLAIN',
    }],
  };
  if (lead.company || lead.role) {
    const org = {};
    if (lead.company) org.name = lead.company;
    if (lead.role) org.title = lead.role;
    person.organizations = [org];
  }

  const created = People.People.createContact(person);
  const group = PropertiesService.getScriptProperties().getProperty('CONTACT_GROUP');
  if (group) {
    People.ContactGroups.Members.modify({ resourceNamesToAdd: [created.resourceName] }, group);
  }
  return 'Contact created';
}

function sendConfirmation_(lead) {
  const first = lead.name.split(/\s+/)[0];
  MailApp.sendEmail({
    to: lead.email,
    replyTo: CONFIG.notifyEmail,
    name: 'Federico Rodriguez',
    subject: 'Thanks for reaching out',
    body:
      'Hi ' + first + ',\n\n' +
      'Thanks for sharing the details of your challenge. I\'ll review them and get back to you within one business day.\n\n' +
      'If you\'d like to lock in a time now, you can pick a slot on my calendar:\n' + CONFIG.bookingUrl + '\n\n' +
      'Federico Rodriguez\nCloud & AI Architecture Advisory',
  });
}

/* ---------- Helpers ---------- */

function parseBody_(e) {
  if (e && e.postData && e.postData.contents) {
    try {
      return JSON.parse(e.postData.contents);
    } catch (err) {
      if (e.parameter && Object.keys(e.parameter).length) return e.parameter;
      throw err;
    }
  }
  if (e && e.parameter) return e.parameter;
  throw new Error('Empty request');
}

function clean_(data) {
  const lead = {};
  FIELDS.forEach(([key]) => {
    let v = data[key];
    if (Array.isArray(v)) v = v.join(', ');
    if (v === undefined || v === null) return;
    lead[key] = String(v).trim().slice(0, CONFIG.maxFieldLength);
  });
  if (lead.email) lead.email = lead.email.toLowerCase();
  delete lead.status;
  delete lead.submitted_at;
  return lead;
}

function validate_(lead) {
  if (!lead.name) return 'Name is required.';
  if (!lead.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) return 'A valid email is required.';
  if (!lead.challenge) return 'Please describe your challenge.';
  return null;
}

// Stops spreadsheet formula injection from text that starts with = + - or @
function sheetSafe_(v) {
  return (typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : v;
}

function esc_(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function getSheetId_() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('Run setup() first.');
  return id;
}

function getSheet_() {
  const ss = SpreadsheetApp.openById(getSheetId_());
  return ss.getSheetByName(CONFIG.sheetName) || ss.insertSheet(CONFIG.sheetName);
}

function getOrCreateContactGroup_() {
  const res = People.ContactGroups.list({ pageSize: 1000 });
  const existing = (res.contactGroups || []).find(g => g.name === CONFIG.contactGroupName);
  if (existing) return existing.resourceName;
  return People.ContactGroups.create({ contactGroup: { name: CONFIG.contactGroupName } }).resourceName;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Test from the editor: runs the full flow with sample data ---------- */

function testSubmission() {
  const res = doPost({
    postData: {
      contents: JSON.stringify({
        name: 'Test Lead',
        email: 'test.lead@example.com',
        company: 'Example Co',
        role: 'CTO',
        stage: 'Series B–C',
        cloud: 'Google Cloud',
        areas: 'Cloud costs, AI / agents',
        engagement: 'Architecture Review',
        timeline: 'Within a month',
        challenge: 'This is a test submission from the Apps Script editor.',
        page: 'apps-script-test',
      }),
    },
  });
  Logger.log(res.getContent());
}

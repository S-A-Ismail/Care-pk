/**
 * CARE Student Body updater (Google Apps Script)
 * ------------------------------------------------------------
 * One script, three jobs:
 *   1. Upload form   - https://script.google.com/.../exec
 *        A branded page where someone with the upload passcode enters the
 *        year and the four student leaders, with a photo for each.
 *   2. Drive + Sheet - photos go to  CARE Website / Student Body / <year> /
 *        and every leader gets a row in the "CARE Student Body" Google Sheet,
 *        with a link to their photo.
 *   3. JSON feed     - https://script.google.com/.../exec?format=json
 *        The website reads this and shows the latest year's Student Body.
 *
 * First-time setup: see README.md in this folder (run setup(), then deploy).
 * The Sheet is the source of truth: fix a typo there, or set Status to
 * "Hidden" to take a row off the website. The website updates within minutes.
 */

const CONFIG = {
  PARENT_FOLDER_NAME: 'CARE Website',   // created in My Drive unless FOLDER_ID is set
  FOLDER_NAME: 'Student Body',
  SHEET_NAME: 'CARE Student Body',
  TAB: 'Student Body',
  // Order here = order on the website and in the form. Rename freely; the
  // website shows whatever is in the Sheet.
  ROLES: ['President', 'Treasurer', 'Vice President', 'General Secretary'],
  CACHE_SECONDS: 600,                   // feed cache; cleared on every submit / sheet edit
  MAX_PHOTO_BYTES: 8 * 1024 * 1024,     // after the browser has resized the photo
  NOTIFY_EMAIL: '',                     // extra address to notify; the script owner is always notified
};

// Seeded by setup() when the Sheet is empty. No photos: upload them through the form.
const SEED = {
  year: '2025-2026',
  names: ['Maryam Zaidi', 'Hamid Abrar', 'Ghansham', 'Nida Rizwan'], // same order as CONFIG.ROLES
};

const HEADERS = ['Year', 'Order', 'Role', 'Name', 'Photo Link', 'Status', 'Submitted At', 'Submitted By', 'Notes'];
const COL = { year: 1, order: 2, role: 3, name: 4, photo: 5, status: 6, at: 7, by: 8, notes: 9 };
const STATUS = { LIVE: 'Live', REPLACED: 'Replaced', HIDDEN: 'Hidden' };
const CACHE_KEY = 'feed-v1';


/* ============================================================
 *  SETUP  (run once from the editor: select "setup", click Run)
 * ============================================================ */
function setup() {
  const props = PropertiesService.getScriptProperties();

  // Folder: use FOLDER_ID if you set one (e.g. a Shared Drive folder), else create one.
  let folder;
  const folderId = props.getProperty('FOLDER_ID');
  if (folderId) {
    folder = DriveApp.getFolderById(folderId);
  } else {
    const parent = findOrCreateFolder_(DriveApp.getRootFolder(), CONFIG.PARENT_FOLDER_NAME);
    folder = findOrCreateFolder_(parent, CONFIG.FOLDER_NAME);
    props.setProperty('FOLDER_ID', folder.getId());
  }

  // Sheet
  let ss;
  const sheetId = props.getProperty('SHEET_ID');
  if (sheetId) {
    ss = SpreadsheetApp.openById(sheetId);
  } else {
    ss = SpreadsheetApp.create(CONFIG.SHEET_NAME);
    DriveApp.getFileById(ss.getId()).moveTo(folder);
    props.setProperty('SHEET_ID', ss.getId());
  }
  const sh = getTab_(ss);

  // Seed the current Student Body (names only) if the Sheet is empty.
  if (sh.getLastRow() < 2) {
    const now = new Date();
    const rows = SEED.names.map(function (name, i) {
      return [SEED.year, i + 1, CONFIG.ROLES[i], name, '', STATUS.LIVE, now, 'Initial setup', 'Photo not uploaded yet'];
    });
    sh.getRange(2, 1, rows.length, HEADERS.length).setValues(rows);
  }

  // Upload passcode (share it only with whoever updates the Student Body).
  if (!props.getProperty('UPLOAD_PASSCODE')) props.setProperty('UPLOAD_PASSCODE', randomCode_());

  // Clear the website cache whenever someone edits the Sheet by hand.
  const hasTrigger = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'onSheetEdit';
  });
  if (!hasTrigger) ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(ss).onEdit().create();

  clearCache_();
  Logger.log('Drive folder: %s', folder.getUrl());
  Logger.log('Sheet:        %s', ss.getUrl());
  Logger.log('Upload passcode: %s   (change it under Project Settings > Script Properties > UPLOAD_PASSCODE)',
             props.getProperty('UPLOAD_PASSCODE'));
  Logger.log('Next: Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).');
}

/** Installable trigger (created by setup): any manual edit refreshes the website feed. */
function onSheetEdit() {
  clearCache_();
}


/* ============================================================
 *  WEB APP
 * ============================================================ */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.format === 'json') {
    return ContentService.createTextOutput(feedJson_()).setMimeType(ContentService.MimeType.JSON);
  }
  const t = HtmlService.createTemplateFromFile('Form');
  t.roles = CONFIG.ROLES;
  t.suggestedYear = suggestedYear_();
  return t.evaluate()
    .setTitle('Update the Student Body | CARE')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** Called by the form to pre-fill names for a year that already exists. */
function getYear(year) {
  const y = normaliseYear_(year);
  if (!y) return null;
  const feed = buildFeed_();
  const all = [feed.current].concat(feed.past).filter(Boolean);
  return all.filter(function (g) { return g.year === y; })[0] || null;
}

/**
 * Called by the form. payload = {
 *   passcode, year, submittedBy, consent: true,
 *   members: [{ role, name, photo: { data: <base64>, mimeType } | null }]  (CONFIG.ROLES order)
 * }
 */
function submitStudentBody(payload) {
  checkPasscode_(payload && payload.passcode);

  const year = normaliseYear_(payload.year);
  if (!year) throw new Error('Year must look like 2025-2026 (the second year is the first year + 1).');
  const by = clean_(payload.submittedBy, 80);
  if (!by) throw new Error('Please enter your name.');
  if (payload.consent !== true) throw new Error('Please confirm that everyone pictured agreed to their photo being on the website.');
  const members = payload.members || [];
  if (members.length !== CONFIG.ROLES.length) throw new Error('Expected ' + CONFIG.ROLES.length + ' leaders.');

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    const ss = SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
    const sh = getTab_(ss);
    const yearFolder = findOrCreateFolder_(DriveApp.getFolderById(props.getProperty('FOLDER_ID')), year);

    // Current Live rows for this year, by role (to keep a photo when none is re-uploaded).
    const data = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.length).getValues() : [];
    const liveByRole = {};
    const liveRowNums = [];
    data.forEach(function (r, i) {
      if (String(r[COL.year - 1]) === year && r[COL.status - 1] === STATUS.LIVE) {
        liveByRole[r[COL.role - 1]] = r;
        liveRowNums.push(i + 2);
      }
    });

    const now = new Date();
    const warnings = [];
    const rows = CONFIG.ROLES.map(function (role, i) {
      const m = members[i] || {};
      const name = clean_(m.name, 80);
      if (!name) throw new Error('Please enter a name for ' + role + '.');
      let link = '';
      const notes = ['Photo consent confirmed by ' + by];
      if (m.photo && m.photo.data) {
        const file = savePhoto_(yearFolder, i + 1, role, name, m.photo);
        link = file.getUrl();
        try {
          file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        } catch (err) {
          warnings.push(role + ': photo saved but could not be shared publicly, so the website cannot show it. ' +
                        'Ask the Workspace admin to allow "Anyone with the link" sharing.');
          notes.push('NOT PUBLIC: ' + err.message);
        }
      } else if (liveByRole[role] && liveByRole[role][COL.photo - 1]) {
        link = liveByRole[role][COL.photo - 1];   // keep the existing photo
        notes.push('Kept previous photo');
      } else {
        notes.push('No photo');
      }
      return [year, i + 1, role, name, link, STATUS.LIVE, now, by, notes.join('; ')];
    });

    liveRowNums.forEach(function (n) { sh.getRange(n, COL.status).setValue(STATUS.REPLACED); });
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEADERS.length).setValues(rows);
    SpreadsheetApp.flush();
    clearCache_();
    notify_(year, by, rows, warnings, ss.getUrl());
    return { ok: true, year: year, warnings: warnings, sheetUrl: ss.getUrl(), folderUrl: yearFolder.getUrl() };
  } finally {
    lock.releaseLock();
  }
}


/* ============================================================
 *  FEED
 * ============================================================ */
function feedJson_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(CACHE_KEY);
  if (hit) return hit;
  const json = JSON.stringify(buildFeed_());
  cache.put(CACHE_KEY, json, CONFIG.CACHE_SECONDS);
  return json;
}

/** { updated, current: {year, members:[{role,name,photo}]}, past: [...] }  newest year first. */
function buildFeed_() {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  const sh = getTab_(ss);
  const data = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.length).getValues() : [];
  const byYear = {};
  data.forEach(function (r) {
    const year = normaliseYear_(r[COL.year - 1]);
    const name = String(r[COL.name - 1] || '').trim();
    if (!year || !name || String(r[COL.status - 1]).trim() !== STATUS.LIVE) return;
    const id = driveId_(r[COL.photo - 1]);
    (byYear[year] = byYear[year] || []).push({
      order: Number(r[COL.order - 1]) || 99,
      role: String(r[COL.role - 1] || '').trim(),
      name: name,
      photo: id ? 'https://lh3.googleusercontent.com/d/' + id + '=w800' : null,
      photoFallback: id ? 'https://drive.google.com/thumbnail?id=' + id + '&sz=w800' : null,
    });
  });
  const years = Object.keys(byYear).sort().reverse().map(function (y) {
    const members = byYear[y].sort(function (a, b) { return a.order - b.order; })
      .map(function (m) { return { role: m.role, name: m.name, photo: m.photo, photoFallback: m.photoFallback }; });
    return { year: y, members: members };
  });
  return { updated: new Date().toISOString(), current: years[0] || null, past: years.slice(1) };
}


/* ============================================================
 *  HELPERS
 * ============================================================ */
function getTab_(ss) {
  let sh = ss.getSheetByName(CONFIG.TAB);
  if (!sh) {
    const first = ss.getSheets()[0];
    if (first.getLastRow() === 0 && first.getName().indexOf('Sheet') === 0) { sh = first; sh.setName(CONFIG.TAB); }
    else sh = ss.insertSheet(CONFIG.TAB, 0);
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
      .setFontWeight('bold').setBackground('#111111').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');          // keep "2025-2026" as text
    sh.getRange('G:G').setNumberFormat('yyyy-mm-dd hh:mm');
    sh.setColumnWidths(1, HEADERS.length, 140);
    sh.setColumnWidth(COL.photo, 320);
    sh.setColumnWidth(COL.notes, 320);
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList([STATUS.LIVE, STATUS.REPLACED, STATUS.HIDDEN], true).build();
    sh.getRange(2, COL.status, 1000, 1).setDataValidation(rule);
  }
  return sh;
}

function savePhoto_(folder, order, role, name, photo) {
  const mime = /^image\/(jpeg|png|webp)$/.test(photo.mimeType) ? photo.mimeType : 'image/jpeg';
  const bytes = Utilities.base64Decode(photo.data);
  if (bytes.length > CONFIG.MAX_PHOTO_BYTES) throw new Error(role + ': photo is too large.');
  const ext = mime.split('/')[1].replace('jpeg', 'jpg');
  const stamp = Utilities.formatDate(new Date(), 'Asia/Karachi', 'yyyyMMdd-HHmm');
  const fileName = ('0' + order).slice(-2) + ' ' + role + ' - ' + name + ' (' + stamp + ').' + ext;
  return folder.createFile(Utilities.newBlob(bytes, mime, fileName));
}

function checkPasscode_(code) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('pass-fails') || 0);
  if (fails >= 10) throw new Error('Too many wrong passcodes. Try again in an hour.');
  const want = PropertiesService.getScriptProperties().getProperty('UPLOAD_PASSCODE');
  if (!want || String(code || '').trim() !== want) {
    cache.put('pass-fails', String(fails + 1), 3600);
    Utilities.sleep(1500);
    throw new Error('Wrong passcode.');
  }
}

/** "2025-2026", "2025-26", "2025/2026", "2025 to 2026" -> "2025-2026"; else null. */
function normaliseYear_(v) {
  const m = String(v || '').trim().match(/^(\d{4})\s*(?:-|\/|to|–|—)\s*(\d{2}|\d{4})$/i);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2].length === 2 ? Math.floor(a / 100) * 100 + Number(m[2]) : Number(m[2]);
  return b === a + 1 ? a + '-' + b : null;
}

/** The year on the website now (so updating photos is one step); else a guess from today's date. */
function suggestedYear_() {
  try {
    const cur = buildFeed_().current;
    if (cur) return cur.year;
  } catch (err) { Logger.log(err); }
  const d = new Date();
  const y = d.getFullYear();
  const start = d.getMonth() >= 6 ? y : y - 1;   // academic year starts mid-year
  return start + '-' + (start + 1);
}

function driveId_(v) {
  const m = String(v || '').match(/[-\w]{25,}/);
  return m ? m[0] : null;
}

function findOrCreateFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function clean_(s, max) {
  return String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function randomCode_() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}

function clearCache_() {
  CacheService.getScriptCache().remove(CACHE_KEY);
}

function notify_(year, by, rows, warnings, sheetUrl) {
  const to = [Session.getEffectiveUser().getEmail(), CONFIG.NOTIFY_EMAIL].filter(Boolean).join(',');
  if (!to) return;
  const lines = rows.map(function (r) { return '  ' + r[COL.role - 1] + ': ' + r[COL.name - 1] + (r[COL.photo - 1] ? '' : ' (no photo)'); });
  const body = 'The CARE Student Body for ' + year + ' was updated by ' + by + '.\n\n' + lines.join('\n') +
    (warnings.length ? '\n\nWarnings:\n  ' + warnings.join('\n  ') : '') +
    '\n\nSheet: ' + sheetUrl +
    '\nTo take a row off the website, set its Status to "Hidden" in the Sheet.';
  try { MailApp.sendEmail(to, 'CARE website: Student Body ' + year + ' updated', body); } catch (err) { Logger.log(err); }
}

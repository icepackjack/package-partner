// Reads shipping emails so packages can add themselves.
// Read-only: the mailbox is opened with EXAMINE (read-only), nothing is ever sent, moved, deleted or marked.

const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');

const HOSTS = {
  gmail: { host: 'imap.gmail.com', port: 993 },
  icloud: { host: 'imap.mail.me.com', port: 993 },
  yahoo: { host: 'imap.mail.yahoo.com', port: 993 },
  aol: { host: 'imap.aol.com', port: 993 }
};

// Senders whose emails are opened when reading your own inbox.
const SENDERS = ['amazon', 'ups.com', 'fedex.com', 'usps.com', 'dhl', 'ontrac', 'lasership', 'shipment-tracking'];
// Plus any store's delivery email (Nike, Target, Best Buy, Etsy, Shopify shops…), found by subject words.
const SUBJECT_WORDS = ['shipped', 'has shipped', 'on its way', 'on the way', 'out for delivery', 'delivered', 'tracking', 'shipment', 'arriving', 'delivery'];

function hostFor(cfg) {
  if (cfg.provider && HOSTS[cfg.provider]) return HOSTS[cfg.provider];
  const domain = String(cfg.address || '').split('@')[1] || '';
  if (/gmail|googlemail/i.test(domain)) return HOSTS.gmail;
  if (/icloud|me\.com|mac\.com/i.test(domain)) return HOSTS.icloud;
  if (/yahoo/i.test(domain)) return HOSTS.yahoo;
  if (/aol/i.test(domain)) return HOSTS.aol;
  if (/outlook|hotmail|live\.com|msn\.com/i.test(domain)) {
    throw new Error("Microsoft doesn't let apps read Outlook/Hotmail with a password anymore. Use a shipping-only Gmail inbox and have Outlook forward shipping emails to it.");
  }
  if (cfg.host) return { host: cfg.host, port: +cfg.port || 993 };
  throw new Error('Pick your email provider, or type its IMAP server.');
}

function connectErr(e) {
  const m = String((e && (e.responseText || e.message)) || e);
  if (/AUTHENTICATIONFAILED|Invalid credentials|LOGIN failed|authentication failed|Username and Password not accepted/i.test(m)) {
    return new Error('The email address or app password was not accepted. Use an app password (not your normal password), and check 2-Step Verification is on.');
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN/i.test(m)) return new Error("Couldn't reach the email server. Check your internet, or allow Package Partner through your firewall/antivirus.");
  return new Error('Email error: ' + m.slice(0, 200));
}

async function withMailbox(cfg, pass, fn) {
  const { host, port } = hostFor(cfg);
  const client = new ImapFlow({ host, port, secure: true, auth: { user: cfg.address, pass }, logger: false, emitLogs: false, disableAutoIdle: true });
  try { await client.connect(); } catch (e) { throw connectErr(e); }
  try {
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    try { return await fn(client); } finally { lock.release(); }
  } finally {
    try { await client.logout(); } catch { /* already closed */ }
  }
}

async function testConnection(cfg, pass) {
  return withMailbox(cfg, pass, async (client) => {
    const st = client.mailbox;
    return st && typeof st.exists === 'number' ? st.exists : 0;
  });
}

// Returns new shipping emails (newest last) as { id, date, from, subject, text }.
async function fetchShippingMail(cfg, pass, seen, days) {
  const since = new Date(Date.now() - (days || 30) * 864e5);
  return withMailbox(cfg, pass, async (client) => {
    const criteria = cfg.mode === 'shipping'
      ? { since }
      : { since, or: [...SENDERS.map((s) => ({ from: s })), ...SUBJECT_WORDS.map((w) => ({ subject: w }))] };
    let uids = (await client.search(criteria, { uid: true })) || [];
    uids = uids.slice(-150);
    if (!uids.length) return [];
    const out = [];
    for await (const m of client.fetch(uids, { uid: true, envelope: true, size: true }, { uid: true })) {
      const id = (m.envelope && m.envelope.messageId) || 'uid:' + m.uid;
      if (seen.has(id) || (m.size || 0) > 2e6) continue;
      out.push({ uid: m.uid, id });
    }
    const msgs = [];
    for (const it of out) {
      const r = await client.download(String(it.uid), undefined, { uid: true });
      if (!r || !r.content) continue;
      const parsed = await simpleParser(r.content, { skipImageLinks: true, skipTextToHtml: true });
      const text = (parsed.text || htmlToText(parsed.html || '')).slice(0, 60000);
      msgs.push({
        id: it.id,
        date: parsed.date ? parsed.date.toISOString() : new Date().toISOString(),
        from: (parsed.from && parsed.from.text) || '',
        subject: parsed.subject || '',
        text
      });
    }
    return msgs.sort((a, b) => a.date.localeCompare(b.date));
  });
}

function htmlToText(html) {
  return String(html || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n');
}

// ---------- understanding the emails ----------
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

// "today", "tomorrow", "Thursday", "December 10", "Thu, Dec 10" → YYYY-MM-DD, relative to when the email was sent.
function resolveDay(word, sentIso) {
  const base = new Date(sentIso || Date.now());
  const w = String(word || '').toLowerCase().trim();
  if (!w) return null;
  if (w.startsWith('today')) return ymd(base);
  if (w.startsWith('tomorrow')) return ymd(new Date(base.getTime() + 864e5));
  const md = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})/.exec(w);
  if (md) {
    const d = new Date(base.getFullYear(), MONTHS.indexOf(md[1]), +md[2]);
    if (d < new Date(base.getTime() - 60 * 864e5)) d.setFullYear(d.getFullYear() + 1);
    return ymd(d);
  }
  const wd = DAYS.findIndex((d) => w.startsWith(d.slice(0, 3)));
  if (wd >= 0) {
    let diff = (wd - base.getDay() + 7) % 7;
    if (diff === 0) diff = 0;
    return ymd(new Date(base.getTime() + diff * 864e5));
  }
  return null;
}

const DAYWORD = '(today|tomorrow|(?:mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur|sun)(?:day)?\\.?(?:,?\\s+[a-z]{3,9}\\.?\\s+\\d{1,2})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+\\d{1,2})';
const ARRIVE_RE = new RegExp('(?:now arriving|arriving|arrives|expected delivery(?: date)?|estimated delivery(?: date)?|delivery estimate|guaranteed delivery|delivers?)\\s*:?\\s*(?:by\\s+|on\\s+)?' + DAYWORD, 'i');

function isAmazon(msg) {
  return /amazon\./i.test(msg.from || '') || /\bamazon\b/i.test(msg.subject || '') || (/amazon\.com/i.test(msg.text || '') && /order\s*#?\s*\d{3}-\d{7}-\d{7}/i.test(msg.text || ''));
}

function parseAmazon(msg) {
  const subj = String(msg.subject || '').replace(/^\s*(fwd?|fw)\s*:\s*/i, '');
  const text = String(msg.text || '');
  const all = subj + '\n' + text;
  let status = null;
  if (/^\s*delivered\b|has been delivered|was delivered|your package was left/i.test(subj) || /^\s*delivered:/i.test(subj)) status = 'delivered';
  else if (/out for delivery/i.test(subj)) status = 'out_for_delivery';
  else if (/delivery attempt|couldn.?t deliver|unable to deliver/i.test(all)) status = 'failed_attempt';
  else if (/^\s*shipped\b|has shipped|have shipped|on its way|on the way/i.test(subj)) status = 'in_transit';
  else if (/^\s*arriving/i.test(subj)) status = 'in_transit';
  else if (/^\s*ordered\b|order confirmation|your amazon\.com order|thanks for your order|order placed/i.test(subj)) status = 'info_received';
  else if (/delayed|running late/i.test(all)) status = 'exception';
  if (!status) return null;

  const order = (/(\d{3}-\d{7}-\d{7})/.exec(all) || [])[1] || null;
  let item = (/["“”]([^"“”]{3,120})["“”]/.exec(subj) || [])[1] || null;
  if (!item) {
    const m = /^(?:ordered|shipped|out for delivery|delivered|arriving[^:]*):\s*(.+)$/i.exec(subj);
    if (m && !/order\s*#/i.test(m[1])) item = m[1];
  }
  if (item) item = item.replace(/\s+and \d+ more items?$/i, '').replace(/\.\.\.$|…$/, '').trim();
  let eta = null;
  const am = ARRIVE_RE.exec(subj) || ARRIVE_RE.exec(text);
  if (am) eta = resolveDay(am[1], msg.date);
  if (status === 'out_for_delivery' && !eta) eta = resolveDay('today', msg.date);
  const tba = (/\b(TBA\d{12})\b/.exec(all) || [])[1] || null;
  return { status, order, item: item ? item.slice(0, 60) : null, eta, tba, date: msg.date, subject: subj.slice(0, 160) };
}

// Carrier tracking numbers mentioned in an email. Conservative on purpose: FedEx-style numbers are
// only taken when the email is clearly about FedEx, so order numbers and phone numbers aren't grabbed.
function findTrackingNumbers(msg) {
  const text = String(msg.subject || '') + '\n' + String(msg.text || '');
  const found = new Map();
  const add = (n, carrier) => { if (!found.has(n)) found.set(n, carrier); };
  for (const m of text.matchAll(/\b(1Z[0-9A-Z]{16})\b/g)) add(m[1], 'ups');
  for (const m of text.matchAll(/(?<![\d-])(9[2-5]\d{18}(?:\d{2})?)(?![\d-])/g)) add(m[1], 'usps');
  for (const m of text.matchAll(/\b([A-Z]{2}\d{9}US)\b/g)) add(m[1], 'usps');
  const fedexy = /fedex/i.test(msg.from || '') || /fedex/i.test(text);
  if (fedexy) {
    for (const m of text.matchAll(/(?<![\d-])(\d{12}|\d{15}|96\d{20})(?![\d-])/g)) {
      const i = m.index || 0;
      const near = text.slice(Math.max(0, i - 160), i + 40);
      if (/fedex|tracking/i.test(near)) add(m[1], 'fedex');
    }
  }
  return [...found.entries()].map(([number, carrier]) => ({ number, carrier }));
}

module.exports = { HOSTS, hostFor, testConnection, fetchShippingMail, parseAmazon, isAmazon, findTrackingNumbers, resolveDay, htmlToText };

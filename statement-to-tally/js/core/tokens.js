/* Stage A (tokens) and Stage B (token typing, day/month order). See docs/READER-ALGORITHM.md §A–B.
   Every source (pdf.js text, OCR words, spreadsheet cells) becomes the same token:
     { page, x0, x1, y, h, text, src: 'pdf'|'ocr'|'cell', row?, col?, k, date?, num?, time? }
   y is the baseline in PDF units (grows upwards); h the text height. k is the token kind (Stage B).
   Browser (window.STT.tokens) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./normalise.js'));
  else (root.STT = root.STT || {}).tokens = factory(root.STT.normalise);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (N) {
  'use strict';
  const { norm, MONTHS, pad } = N;

  // ---------- Stage A: text clean-up for typing (the token keeps its text as printed) ----------
  // Unicode minus and dashes → "-", non-breaking and thin spaces → " ", full-width and Indic digits (Devanagari,
  // Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada, Malayalam: each script's ten digits in a row) →
  // ASCII, zero-width gone.
  const INDIC_ZERO = [0x0966, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6, 0x0D66];
  const INDIC_DIGIT = /[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/g;
  const indicDigit = c => { const n = c.charCodeAt(0); const z = INDIC_ZERO.find(b => n >= b && n <= b + 9); return String.fromCharCode(48 + n - z); };
  function typingText(s) {
    return norm(String(s == null ? '' : s)
      .replace(/[\u2212\u2012\u2013\u2014\u2015\uFE63\uFF0D]/g, '-')
      .replace(/[\u00A0\u2007\u202F\u2009\u200A\u2002\u2003]/g, ' ')
      .replace(/[\uFF10-\uFF19]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFF10 + 48))
      .replace(INDIC_DIGIT, indicDigit)
      .replace(/[\u200B-\u200D\uFEFF]/g, ''));
  }

  // ---------- Stage B: what a token's text is, without context ----------
  // Hindi transliterations of month names (as printed on some statements) next to the English ones.
  // And the Hindi names in Devanagari (whole words only: the nukta is dropped, so फ़रवरी and फरवरी are one).
  const MONTH_WORDS = Object.assign({}, MONTHS, { janvari: 1, farvari: 2, march: 3, maarch: 3, aprail: 4, mai: 5, june: 6, joon: 6, july: 7, julai: 7, agast: 8, sitambar: 9, aktubar: 10, navambar: 11, disambar: 12 });
  const HINDI_MONTHS = { 'जनवरी': 1, 'जन': 1, 'फरवरी': 2, 'फर': 2, 'मार्च': 3, 'अप्रैल': 4, 'अप्रेल': 4, 'मई': 5, 'जून': 6, 'जुलाई': 7, 'अगस्त': 8, 'सितंबर': 9, 'सितम्बर': 9, 'अक्टूबर': 10, 'अक्तूबर': 10, 'नवंबर': 11, 'नवम्बर': 11, 'दिसंबर': 12, 'दिसम्बर': 12 };
  const monthOf = w => {
    const s = String(w).toLowerCase();
    if (/[\u0900-\u097F]/.test(s)) return HINDI_MONTHS[s.replace(/\u093C/g, '')] || 0;
    return MONTH_WORDS[s] || MONTH_WORDS[s.slice(0, 4)] || MONTH_WORDS[s.slice(0, 3)] || 0;
  };
  // a month word: Latin letters, or Devanagari (with its vowel signs)
  const MW = '[A-Za-z]{3,9}|[\\u0900-\\u097F]{2,9}';
  const TIME = /(?:\s*[T ]\s*|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(am|pm)?$/i;
  const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  // A two-digit year is in the latest century that does not put it more than a year past today ("25" → 2025,
  // "98" → 1998): a statement is never dated in the future.
  const THIS_YEAR = new Date().getFullYear();
  const fullYear = y => (y < 100 ? (2000 + y <= THIS_YEAR + 1 ? 2000 + y : 1900 + y) : y);

  const DMY_NAMED = new RegExp('^(\\d{1,2})[-\\/. ]?(' + MW + ')\\.?[-\\/. ]*(\\d{2}|\\d{4})$');
  const MDY_NAMED = new RegExp('^(' + MW + ')\\.?[-\\/. ](\\d{1,2})[-\\/. ]+(\\d{2}|\\d{4})$');
  // Date parts, not yet ordered: { a, b, y, fixed } where fixed means the order is known (named month or ISO):
  // then a is the day and b the month. Otherwise a/b are the first and second numbers ("02/09/2026").
  function dateParts(s) {
    let t = typingText(s).replace(/,/g, ' ').replace(/\s+/g, ' ');
    let time = null;
    const tm = t.match(TIME);
    if (tm && tm.index > 0) { time = tm[0].trim(); t = t.slice(0, tm.index).trim(); }
    let m;
    if ((m = t.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) return { a: +m[3], b: +m[2], y: +m[1], fixed: true, time };
    if ((m = t.match(/^(\d{1,2})[-\/. ](\d{1,2})[-\/. ](\d{2}|\d{4})$/))) return { a: +m[1], b: +m[2], y: fullYear(+m[3]), fixed: false, time };
    if ((m = t.match(DMY_NAMED)) && monthOf(m[2])) return { a: +m[1], b: monthOf(m[2]), y: fullYear(+m[3]), fixed: true, time };
    if ((m = t.match(MDY_NAMED)) && monthOf(m[1])) return { a: +m[2], b: monthOf(m[1]), y: fullYear(+m[3]), fixed: true, time };
    return null;
  }
  // ISO date from parts in day/month order 'dmy' or 'mdy'; null when impossible.
  function resolveDate(p, order) {
    if (!p) return null;
    let d = p.a, mo = p.b;
    if (!p.fixed && order === 'mdy') { d = p.b; mo = p.a; }
    const y = p.y;
    if (!mo || mo > 12 || !d || y < 1990 || y > 2100) return null;
    if (d > DAYS[mo - 1] || (mo === 2 && d === 29 && !leap(y))) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }

  // A date cut by a wrap or a page break: "01-NOV-", "02/09/", "10 Sep", "12/04" (the year follows on the next line).
  const PARTIAL_DATE = /^\d{1,2}[-\/. ]?([A-Za-z]{3,9}|\d{1,2})[-\/. ]?$/;
  const TIME_ONLY = /^\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?$/i;
  const DRCR = /^\(?(dr|cr|d|c|db|debit|credit)\.?\)?$/i;

  // Amount: {value, sign, dec}. sign -1 for a minus, brackets or a Dr suffix; +1 for a Cr suffix; 0 unknown.
  // dec: digits after the decimal point (-1 for none). Indian (1,23,456.78) or western (123,456.78) grouping or none;
  // "₹", "Rs", "INR". Grouping must be consistent, so "12,34" (a cut number) is not an amount.
  // A foreign currency's code or symbol before or after the figure ("USD 1,234.00", "1,234.00 $") is set aside
  // too, and kept as cur: the amount is read as printed, never converted.
  const FX = 'USD|EUR|GBP|AED|SGD|AUD|CAD|JPY|CHF|HKD|SAR|QAR|KWD|OMR|BHD|NZD|US\\$|\\$|€|£|¥';
  const FX_BEFORE = new RegExp('^(' + FX + ')\\s*(?=[-(\\d])', 'i'), FX_AFTER = new RegExp('(?<=[\\d.)])\\s*(' + FX + ')$', 'i');
  const FX_CODE = { '$': 'USD', 'US$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY' };
  function amountOf(s) {
    let t = typingText(s);
    if (!t) return null;
    let sign = 0;
    const suf = t.match(/(?<![A-Za-z])\(?\s*(dr|cr|db|debit|credit)\.?\s*\)?$/i);
    if (suf && suf.index > 0) { sign = /^d/i.test(suf[1]) ? -1 : 1; t = t.slice(0, suf.index).trim(); }
    // (a sign or a bracket may come before the currency: "-Rs. 632.63", "(₹1,234.00)", "-USD 12.00")
    t = t.replace(/^([-(]?)\s*(?:INR|Rs\.?|₹)\s*/i, '$1').replace(/\s*(?:INR|Rs\.?|₹)$/i, '');
    let cur;
    const lead = (t.match(/^[-(]/) || [''])[0], body = t.slice(lead.length);
    const fx = body.match(FX_BEFORE) || t.match(FX_AFTER);
    if (fx) { cur = FX_CODE[fx[1].toUpperCase()] || fx[1].toUpperCase(); t = fx.index === 0 && body.match(FX_BEFORE) ? lead + body.slice(fx[0].length) : t.replace(fx[0], ''); }
    t = t.replace(/\s+/g, '');
    let neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    if (/^-/.test(t)) { neg = true; t = t.slice(1); }
    else if (/-$/.test(t)) { neg = true; t = t.slice(0, -1); }
    if (t.startsWith('+')) t = t.slice(1);
    const m = t.match(/^(\d{1,3}(?:,\d{2,3})*|\d+)(?:\.(\d+))?$/);
    if (!m) return null;
    const int = m[1];
    if (int.includes(',')) {
      // 1,234,567 (western) or 1,23,45,678 (Indian): the last group has 3 digits, the others 2 (Indian) or 3
      const g = int.split(',');
      if (g[g.length - 1].length !== 3) return null;
      if (!g.slice(1, -1).every(x => x.length === 2) && !g.slice(1, -1).every(x => x.length === 3)) return null;
    }
    if (neg) sign = -1;
    const out = { value: +(int.replace(/,/g, '') + (m[2] ? '.' + m[2] : '')), sign, dec: m[2] ? m[2].length : -1, grouped: int.includes(',') };
    if (cur) out.cur = cur;
    return out;
  }

  // The kind of a token, without context (Stage B):
  //   blank      "-", "—", "", "*"
  //   date       a whole date, with or without a time (d: parts)
  //   time       "09:51:03 AM"
  //   datePart   "01-NOV-", "02/09/" (a date cut short), or a lone year "2026" (also an int)
  //   amount     a number with grouping, decimals, a sign or a Dr/Cr suffix (num)
  //   amountPart "1,33,12," or "212." (a number cut short), or 1–2 digits (the wrapped end of a number; also int)
  //   int        digits only, up to 8 (a serial, a cheque number, an amount printed without decimals; num set)
  //   drcr       Dr / Cr / D / C / Debit / Credit / "+"
  //   id         no spaces, 6+ characters with digits: UTR, cheque, IFSC, transaction id; 9+ bare digits
  //   text       anything else
  function typeOf(text) {
    const t = typingText(text);
    if (!t || /^[-_.*=~]+$/.test(t)) return { k: 'blank', sep: t.length >= 3 || undefined };
    // a rule: eight or more characters, at least 80 % one repeated character ("-------+------", "=====")
    if (t.length >= 8 && !/\s/.test(t)) { const m = t.match(/[-_.*=~]/g); if (m) { const top = Math.max(...[...new Set(m)].map(c => m.filter(x => x === c).length)); if (top >= 0.8 * t.length) return { k: 'blank', sep: true }; } }
    const d = dateParts(t);
    if (d && (resolveDate(d, 'dmy') || resolveDate(d, 'mdy'))) return { k: 'date', d };
    if (TIME_ONLY.test(t)) return { k: 'time' };
    if (/^\d{1,2}[-\/. ]?[A-Za-z]{3,9}[-\/. ]?$/.test(t) && monthOf(t.replace(/[^A-Za-z]/g, ''))) return { k: 'datePart' };
    if (/^\d{1,2}[-\/.]\d{1,2}[-\/.]$/.test(t)) return { k: 'datePart' };
    if (DRCR.test(t) || t === '+') return { k: 'drcr', sign: /^\(?(c|cr|credit)/i.test(t) || t === '+' ? 1 : -1 };
    if (/^[-(]?\d{1,3}(,\d{2,3})*,$|^[-(]?\d[\d,]*\.$/.test(t)) return { k: 'amountPart' };
    const num = amountOf(t);
    if (num) {
      const digits = t.replace(/\D/g, '');
      if (/^\d+$/.test(t)) {
        if (digits.length >= 9) return { k: 'id' };
        if (digits.length <= 2) return { k: 'amountPart', num, int: true };
        if (/^(19|20)\d{2}$/.test(t)) return { k: 'int', num, year: true };
        return { k: 'int', num };
      }
      return { k: 'amount', num };
    }
    if (/^\S{6,}$/.test(t) && /\d/.test(t) && !/^[A-Za-z]+$/.test(t)) return { k: 'id' };
    return { k: 'text' };
  }
  // Kinds that can sit in a numeric or date column.
  const DATA_KINDS = new Set(['date', 'time', 'datePart', 'amount', 'amountPart', 'int', 'drcr']);
  const isNumberKind = k => k === 'amount' || k === 'int' || k === 'amountPart';

  // ---------- Stage A: sources → tokens ----------
  // pdf.js items {x0,x1,y,h,str}. An item holding a whole row ("01/04/2026   UPI/…   500.00") is split at runs of
  // 3+ spaces, each part placed in proportion to its characters.
  function pieces(items, page, src) {
    const out = [];
    for (const it of items) {
      const str = String(it.str == null ? '' : it.str);
      // (a whitespace item carries no text, and its width is often wrong: it never decides a gap)
      if (!str.trim()) continue;
      const w = (it.x1 - it.x0) / Math.max(1, str.length);
      const re = /\S+(?:\s{1,2}\S+)*/g;
      let m;
      while ((m = re.exec(str))) {
        out.push({ page, x0: it.x0 + m.index * w, x1: it.x0 + (m.index + m[0].length) * w, y: it.y, h: it.h || 8, text: norm(m[0]), src });
      }
    }
    return out;
  }
  // The character pitch of a page: the median width per character of its text pieces, and how much it varies
  // (a monospace "text report" printed from a web page or an accounting program varies by well under 3 %).
  function pitchOf(ps) {
    const ok = ps.filter(p => p.text.length >= 1 && p.x1 > p.x0);
    const w = ok.map(p => (p.x1 - p.x0) / p.text.length).sort((a, b) => a - b);
    if (!w.length) return { pitch: 0, mono: false };
    const pitch = w[w.length >> 1];
    // the middle 80 % of pieces within 3 % of the median width per character, measured against the text
    // height (a footer in a smaller size of the same monospace font is just as monospace)
    const r = ok.map(p => (p.x1 - p.x0) / p.text.length / (p.h > 0 ? p.h : 1)).sort((a, b) => a - b);
    const q = f => r[Math.min(r.length - 1, Math.floor(r.length * f))];
    const mono = r.length >= 20 && (q(0.9) - q(0.1)) / r[r.length >> 1] < 0.03;
    return { pitch, mono };
  }
  // Words from pdf.js items (Stage A.1). Some PDFs give fragments, not words: a date "01-04-25" as five touching
  // items "01" "-" "04" "-" "25". Per line, left to right, a piece that touches the one before it (gap ≤ 0.25 pitch)
  // continues its word. A gap of about a space (≤ SPACE pitch) may be between two words of a phrase or between two
  // columns of a text report (whose columns can be one space apart): Stage A cannot tell, so such words stay
  // separate tokens and the columns (Stage D) decide; inside one cell they are joined with a space (see wordGlue).
  // A piece drawn twice at (almost) the same place (bold by overprinting) counts once. On a monospace page every
  // token also gets its character column (cc) and the page's pitch.
  const TOUCH = 0.25, SPACE = 1.6;
  function fromItems(items, page, src = 'pdf') {
    let ps = pieces(items, page, src);
    if (src !== 'pdf' || ps.length < 2) return ps;
    const { pitch, mono } = pitchOf(ps);
    if (!pitch) return ps;
    // a monospace text report's columns may be one space apart, and pdf.js runs such neighbours into one item
    // ("02/05/26 03:41:09 AM UPI/…"): there an item is cut at a space next to a date, a time, an amount or a
    // Dr/Cr word (words of a narration stay together: which of them are columns only the rows can tell)
    const DATAISH = new Set(['date', 'time', 'amount', 'drcr']);
    if (mono) ps = ps.flatMap(p => {
      if (!/\s/.test(p.text)) return [p];
      const w = (p.x1 - p.x0) / p.text.length, words = [];
      const re = /\S+/g;
      let m;
      while ((m = re.exec(p.text))) words.push({ at: m.index, s: m[0], d: DATAISH.has(typeOf(m[0]).k) });
      const out = [];
      let cur = null;
      for (const x of words) {
        // (a time keeps its AM/PM)
        if (cur && cur.d && /^[ap]\.?m\.?$/i.test(x.s) && TIME_ONLY.test(cur.s + ' ' + x.s)) { cur.s = p.text.slice(cur.at, x.at + x.s.length); continue; }
        if (cur && !x.d && !cur.d) { cur.s = p.text.slice(cur.at, x.at + x.s.length); continue; }
        if (cur) out.push(cur);
        cur = { at: x.at, s: x.s, d: x.d };
      }
      if (cur) out.push(cur);
      return out.map(x => Object.assign({}, p, { x0: p.x0 + x.at * w, x1: p.x0 + (x.at + x.s.length) * w, text: x.s }));
    });
    // lines: baselines within max(1.5, 0.35·h), as Stage C groups them
    const byY = ps.slice().sort((a, b) => b.y - a.y || a.x0 - b.x0);
    const lines = [];
    for (const t of byY) {
      const l = lines[lines.length - 1];
      if (l && Math.abs(l.y - t.y) <= Math.max(1.5, 0.35 * Math.max(t.h, l.h))) l.items.push(t); else lines.push({ y: t.y, h: t.h, items: [t] });
    }
    const out = [];
    const x0 = Math.min(...ps.map(p => p.x0));
    for (const l of lines) {
      // overprint inside a longer piece: pdf.js may run the first drawing of a word on into the next words while
      // the second drawing stays apart ("TO" over "TO TRANSFER-…"): a piece whose text is what the longer piece
      // holds at that place is dropped
      // (or, the two drawings run on differently, the second starts inside the first with the first's tail: that
      // part of it is dropped)
      const wide = l.items.slice().sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0));
      const drop = new Set();
      for (const t of l.items) for (const u of wide) {
        if (u === t || drop.has(u) || t.x0 < u.x0 - 0.5 * pitch || t.x0 > u.x1 - 0.5 * pitch) continue;
        const longer = u.text.length > t.text.length || (u.text.length === t.text.length && u.x0 < t.x0);
        if (!longer) continue;
        // (where t falls in u is an estimate with a proportional font: the nearest match within two characters)
        const w = (u.x1 - u.x0) / u.text.length, at = Math.round((t.x0 - u.x0) / w);
        // (exact on a monospace page; and only a piece that ends inside u)
        // (or, ending where u ends, u's last characters: wide letters "XXXXXXXX9696" throw the estimate off)
        if (t.x0 >= u.x0 - 0.1 * w && Math.abs(t.x1 - u.x1) <= 0.25 * pitch && u.text.endsWith(t.text)) { drop.add(t); break; }
        if (t.x0 >= u.x0 - 0.1 * w && t.x1 <= u.x1 + 0.5 * pitch && (mono ? [0] : [0, -1, 1]).some(d => at + d >= 0 && u.text.startsWith(t.text, at + d))) { drop.add(t); break; }
      }
      // pieces drawn out of reading order: pdf.js may run two of them into one item with a space where a third,
      // drawn later, sits ("Y YE" with "/" inside it): the third goes in at that space ("Y/YE")
      for (const u of l.items) {
        if (drop.has(u) || !/\s/.test(u.text)) continue;
        const inside = l.items.filter(t => t !== u && !drop.has(t) && t.x0 >= u.x0 - 0.1 && t.x1 <= u.x1 + 0.1 && !/\s/.test(t.text)).sort((a, b) => a.x0 - b.x0);
        if (!inside.length) continue;
        const w = (u.x1 - u.x0) / u.text.length;
        const spaces = [...u.text].map((c, i) => (/\s/.test(c) ? i : -1)).filter(i => i >= 0);
        if (inside.length > spaces.length) continue;
        const chars = [...u.text];
        const used = new Set();
        for (const t of inside) {
          const at = spaces.filter(i => !used.has(i)).sort((a, b) => Math.abs(u.x0 + a * w - t.x0) - Math.abs(u.x0 + b * w - t.x0))[0];
          used.add(at); chars[at] = t.text; drop.add(t);
        }
        u.text = chars.join('');
      }
      const row = l.items.filter(t => !drop.has(t)).sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1);
      let cur = null;
      for (const t of row) {
        if (cur) {
          // overprint: the same text again at about the same place
          if (t.text === cur.lastText && Math.abs(t.x0 - cur.lastX0) < 0.5 * pitch) continue;
          const gap = t.x0 - cur.x1;
          // a piece starting inside the word so far with that word's last characters (each glyph drawn twice,
          // pdf.js running the second drawing on into the next glyphs: "UPI/L" "LA" "ATA VERMA/"): the rest of it
          // continues the word. How many characters overlap: exact on a monospace page; with a proportional font
          // an estimate (a narrow "I" overlaps by under half a pitch), so the nearest match within two
          // (the second drawing starts inside the first and runs on differently: "TO TRANSFER-" over "TO")
          const tw = (t.x1 - t.x0) / t.text.length;
          if (gap < 0 && t.x0 > cur.x0 - 0.5 * pitch && -gap >= (mono ? 0.5 : 0.3) * tw) {
            const est = Math.max(1, Math.round(-gap / (mono ? pitch : tw)));
            const near = mono ? [0] : [0, -1, 1, -2, 2];
            const n = near.map(d => est + d).find(k => k >= 1 && k < t.text.length && cur.text.endsWith(t.text.slice(0, k)));
            if (n) { cur.text += t.text.slice(n); cur.x1 = Math.max(cur.x1, t.x1); cur.lastText = t.text; cur.lastX0 = t.x0; continue; }
            // (a piece inside the word so far that repeats what the word has there)
            if (est >= t.text.length - 2 && near.some(d => { const at = cur.text.length - est + d; return at >= 0 && cur.text.startsWith(t.text, at); })) continue;
          }
          if (gap <= TOUCH * pitch && gap > -0.5 * pitch) { cur.text += t.text; cur.x1 = Math.max(cur.x1, t.x1); cur.lastText = t.text; cur.lastX0 = t.x0; continue; }
          out.push(cur);
        }
        cur = Object.assign({}, t, { lastText: t.text, lastX0: t.x0 });
      }
      if (cur) out.push(cur);
    }
    for (const t of out) { delete t.lastText; delete t.lastX0; t.text = norm(t.text); t.pitch = pitch; if (mono) t.cc = Math.round((t.x0 - x0) / pitch); }
    return out;
  }
  // tesseract.js words {text, bbox} in image pixels → items (see pdf-lines.itemsFromOcrWords), merged into phrases
  // by small gaps (a word gap is about a third of the height); numbers and dates stay their own tokens.
  function fromOcrItems(items, page) {
    // words of one line (baselines within a third of the height) left to right
    const byY = fromItems(items, page, 'ocr').sort((a, b) => b.y - a.y);
    const lines = [];
    for (const t of byY) {
      const l = lines[lines.length - 1];
      if (l && Math.abs(l[0].y - t.y) <= Math.max(1.5, 0.35 * t.h)) l.push(t); else lines.push([t]);
    }
    const toks = lines.flatMap(l => l.sort((a, b) => a.x0 - b.x0));
    const out = [];
    for (const t of toks) {
      const last = out[out.length - 1];
      const sameLine = last && Math.abs(last.y - t.y) <= Math.max(1.5, 0.35 * Math.max(t.h, last.h));
      const plain = x => typeOf(x.text).k === 'text';
      // (an AM/PM after a time is the time's: glueLine joins them, no narration word joins it)
      const ampm = x => /^[ap]\.?m\.?$/i.test(x.text);
      if (sameLine && t.x0 - last.x1 < 0.6 * t.h && plain(t) && plain(last) && !ampm(last) && !ampm(t)) { last.text += ' ' + t.text; last.x1 = t.x1; }
      else out.push({ ...t });
    }
    // a monospace page read by OCR: words of five or more letters keep the same width per character (within
    // 4 %, the boxes jitter): the page's pitch and each token's character column, as for a text layer
    const ws = toks.filter(t => t.text.length >= 5).map(t => (t.x1 - t.x0) / t.text.length).sort((a, b) => a - b);
    if (ws.length >= 20) {
      const med = ws[ws.length >> 1], q = f => ws[Math.min(ws.length - 1, Math.floor(ws.length * f))];
      if ((q(0.9) - q(0.1)) / med < 0.04) {
        const x0 = Math.min(...out.map(t => t.x0));
        for (const t of out) { t.pitch = med; t.cc = Math.round((t.x0 - x0) / med); }
      }
    }
    return out;
  }
  // Spreadsheet grid (rows of cells) → tokens: x = column index, y = row index, in PDF-like units so the same
  // geometry applies: a cell is 100 wide, a row 12 high. A cell with line breaks is one token per line, stacked
  // inside the row. Merged cells (SheetJS '!merges') span their columns.
  const CELL_W = 100, ROW_H = 12;
  function fromGrid(grid, page = 1, merges = []) {
    const span = {};
    for (const m of merges || []) span[m.s.r + ':' + m.s.c] = m.e.c - m.s.c + 1;
    const out = [];
    grid.forEach((row, r) => (row || []).forEach((cell, c) => {
      if (cell == null || cell === '') return;
      const w = (span[r + ':' + c] || 1) * CELL_W;
      if (cell instanceof Date || typeof cell === 'number') {
        out.push({ page, x0: c * CELL_W + 2, x1: c * CELL_W + w - 2, y: -r * ROW_H, h: 8, text: cell instanceof Date ? cell : String(cell), raw: cell, src: 'cell', row: r, col: c });
        return;
      }
      const parts = String(cell).split(/\r?\n/).map(norm).filter(Boolean);
      parts.forEach((p, i) => out.push({ page, x0: c * CELL_W + 2, x1: c * CELL_W + w - 2, y: -r * ROW_H - i * (ROW_H / Math.max(2, parts.length)) * 0.01, h: 8, text: p, src: 'cell', row: r, col: c, sub: i, merged: w > CELL_W || undefined }));
    }));
    serialDates(out);
    return out;
  }
  // Excel date serials (46113 = 2026-04-01): a whole column of whole numbers between 20000 and 80000 that run in
  // date order, a day or a few apart, is a date column. The column decides, never a single cell.
  const serialOf = t => { const v = typeof t.raw === 'number' ? t.raw : /^\d{5}$/.test(t.text) ? +t.text : NaN; return Number.isInteger(v) && v > 20000 && v < 80000 ? v : null; };
  function serialDates(toks) {
    const byCol = {};
    for (const t of toks) (byCol[t.col] = byCol[t.col] || []).push(t);
    for (const list of Object.values(byCol)) {
      const vals = list.map(serialOf);
      const ser = vals.filter(v => v != null);
      if (ser.length < 2 || ser.length < list.length * 0.6) continue;
      const steps = ser.slice(1).map((v, i) => v - ser[i]);
      const up = steps.filter(s => s >= 0 && s <= 40).length, down = steps.filter(s => s <= 0 && s >= -40).length;
      if (Math.max(up, down) < steps.length * 0.9) continue;
      list.forEach((t, i) => { if (vals[i] != null) { t.raw = new Date(1899, 11, 30 + vals[i]); t.text = t.raw; } });
    }
  }

  // Stage B for a token list (in place): kind and parsed values. Neighbouring pieces of one date ("01" "Nov"
  // "2026") or an amount and its Dr/Cr suffix ("1,234.00" "Cr") are joined first when they sit close on a line.
  function typeTokens(tokens) {
    for (const t of tokens) Object.assign(t, typeCell(t));
    return tokens;
  }
  function typeCell(t) {
    if (t.raw instanceof Date) return { k: 'date', d: { a: t.raw.getDate(), b: t.raw.getMonth() + 1, y: t.raw.getFullYear(), fixed: true }, text: `${pad(t.raw.getDate())}/${pad(t.raw.getMonth() + 1)}/${t.raw.getFullYear()}` };
    if (typeof t.raw === 'number') {
      // an Excel date serial in a date-looking place is decided later; here it is a number
      const v = t.raw;
      return Number.isInteger(v) && Math.abs(v) < 1e8 ? { k: 'int', num: { value: Math.abs(v), sign: v < 0 ? -1 : 0, dec: -1 }, serial: v > 20000 && v < 80000 } : { k: 'amount', num: { value: Math.abs(v), sign: v < 0 ? -1 : 0, dec: 2 } };
    }
    // (five digits in a CSV cell may be a date serial: serialDates decides by the column; "12000.00" is an amount)
    if (t.src === 'cell' && /^\d{5}$/.test(String(t.text).trim())) {
      const v = +t.text;
      return { k: 'int', num: { value: v, sign: 0, dec: -1 }, serial: v > 20000 && v < 80000 };
    }
    return typeOf(t.text);
  }
  // Joins on one line (tokens of one line, left to right). Returns the new list.
  function glueLine(toks) {
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      const last = out[out.length - 1];
      if (last && t.src !== 'cell') {
        // (near: under 0.6 of the text height, or a space of a monospace page)
        const gap = t.x0 - last.x1, near = gap < 0.6 * Math.max(t.h, last.h) || (t.pitch && last.cc != null && gap <= 1.2 * t.pitch);
        // amount + Dr/Cr suffix
        // (within a text height: OCR boxes jitter, and a short page gives no pitch to measure a space by)
        if ((near || gap < Math.max(t.h, last.h)) && (last.k === 'amount' || last.k === 'int') && t.k === 'drcr') {
          const k = typeOf(last.text + ' ' + t.text);
          // (numX1: where the figure itself ends, for digits wrapped under it)
          if (k.k === 'amount') { Object.assign(last, k, { text: last.text + ' ' + t.text, numX1: last.x1, x1: t.x1 }); continue; }
        }
        // a time, then "AM UPI/…" run into one piece: the AM/PM is the time's, the rest a token of its own
        const lead = /^([ap]\.?m\.?)\s+(\S.*)$/i.exec(t.text);
        if (lead && gap < 1.1 * Math.max(t.h, last.h) && (last.k === 'time' || (last.k === 'date' && /\d:\d\d$/.test(last.text)))) {
          const k = typeOf(last.text + ' ' + lead[1]);
          if (k.k === last.k) {
            const w = (t.x1 - t.x0) / t.text.length, cut = t.text.length - lead[2].length;
            Object.assign(last, k, { text: last.text + ' ' + lead[1], x1: t.x0 + lead[1].length * w });
            const rest = Object.assign({}, t, typeOf(lead[2]), { text: lead[2], x0: t.x0 + cut * w });
            if (rest.cc != null) rest.cc += cut;
            out.push(rest);
            continue;
          }
        }
        // a time and its AM/PM read as two words (OCR; a space of a monospace page is wider than 0.6 heights)
        if (gap < 1.1 * Math.max(t.h, last.h) && (last.k === 'time' || (last.k === 'date' && /\d:\d\d$/.test(last.text))) && /^[ap]\.?m\.?$/i.test(t.text)) {
          const k = typeOf(last.text + ' ' + t.text);
          if (k.k === last.k) { Object.assign(last, k, { text: last.text + ' ' + t.text, x1: t.x1 }); continue; }
        }
        // date pieces
        if (near && last.k !== 'date' && /\d|[A-Za-z]/.test(t.text)) {
          const joined = last.text + ' ' + t.text;
          const k = typeOf(joined);
          // (or a month name, then the rest: "Feb" + "05, 2026")
          if (k.k === 'date' && ((last.k !== 'text' && (t.k !== 'text' || monthOf(t.text))) || (monthOf(last.text) && /^\d/.test(t.text)))) { Object.assign(last, k, { text: joined, x1: t.x1 }); continue; }
          const g2 = toks[i + 1] ? toks[i + 1].x0 - t.x1 : Infinity;
          const three = g2 < 0.6 * t.h || (t.pitch && t.cc != null && g2 <= 1.2 * t.pitch) ? typeOf(joined + ' ' + toks[i + 1].text) : null;
          // "16 Mar 2026" or "Mar 16, 2026" read as three words
          if (three && three.k === 'date' && (((last.k === 'int' || last.k === 'amountPart') && monthOf(t.text)) || (monthOf(last.text) && (t.k === 'int' || t.k === 'amountPart')))) { Object.assign(last, three, { text: joined + ' ' + toks[i + 1].text, x1: toks[i + 1].x1 }); i++; continue; }
          // (the year run into the next column's text, one space on: "Apr" "20," "2026 IMPS/…")
          const nx = toks[i + 1], sp = nx && g2 <= 1.2 * (t.pitch || t.h) ? nx.text.indexOf(' ') : -1;
          if (sp > 0 && monthOf(last.text) && (t.k === 'int' || t.k === 'amountPart')) {
            const yr = nx.text.slice(0, sp), k3 = typeOf(joined + ' ' + yr);
            if (k3.k === 'date' && /^\d{2,4}$/.test(yr)) {
              const w = (nx.x1 - nx.x0) / nx.text.length;
              Object.assign(last, k3, { text: joined + ' ' + yr, x1: nx.x0 + sp * w });
              const rest = nx.text.slice(sp + 1);
              const { k: _k, num: _n, d: _d, ...bare } = nx;
              toks[i + 1] = Object.assign(bare, typeOf(rest), { text: rest, x0: nx.x0 + (sp + 1) * w });
              if (nx.cc != null) toks[i + 1].cc = nx.cc + sp + 1;
              i++;
              out.push(toks[i]);
              continue;
            }
          }
        }
      }
      out.push(t);
    }
    return out;
  }

  // ---------- day/month order, decided once per document ----------
  // Tries both orders on the date column's tokens (in reading order): the order under which every date is valid and
  // the dates run one way (oldest first or newest first) wins. Fixed dates (named month, ISO) count for both.
  // { order, ambiguous }: ambiguous when both orders fit (every day ≤ 12); then day first.
  function decideDateOrder(parts) {
    const ps = parts.filter(Boolean);
    const fit = order => {
      const ds = ps.map(p => resolveDate(p, order));
      const valid = ds.filter(Boolean).length;
      let up = 0, down = 0;
      for (let i = 1; i < ds.length; i++) { if (!ds[i] || !ds[i - 1]) continue; if (ds[i] > ds[i - 1]) up++; else if (ds[i] < ds[i - 1]) down++; }
      return { valid, monotonic: Math.min(up, down) === 0 ? 1 : 1 - Math.min(up, down) / Math.max(1, up + down), n: ds.length };
    };
    const a = fit('dmy'), b = fit('mdy');
    const score = f => f.valid / Math.max(1, f.n) * 2 + f.monotonic;
    if (!ps.some(p => !p.fixed)) return { order: 'dmy', ambiguous: false };
    if (score(b) > score(a) + 1e-9) return { order: 'mdy', ambiguous: false };
    if (score(a) > score(b) + 1e-9) return { order: 'dmy', ambiguous: false };
    // both fit: a statement covers days or weeks, so a reading whose dates span five times as long is unlikely
    const span = order => { const ds = ps.map(p => resolveDate(p, order)).filter(Boolean).map(d => Date.parse(d)); return ds.length ? (Math.max(...ds) - Math.min(...ds)) / 864e5 : 0; };
    const sa = span('dmy'), sb = span('mdy');
    if (sb * 5 <= sa && sa > 0) return { order: 'mdy', ambiguous: false };
    if (sa * 5 <= sb && sb > 0) return { order: 'dmy', ambiguous: false };
    return { order: 'dmy', ambiguous: true };
  }

  return { TOUCH, SPACE, pitchOf, typingText, dateParts, resolveDate, amountOf, typeOf, typeCell, typeTokens, glueLine, decideDateOrder, monthOf, fromItems, fromOcrItems, fromGrid, DATA_KINDS, isNumberKind, PARTIAL_DATE, TIME_ONLY, CELL_W, ROW_H };
});

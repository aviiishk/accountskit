"""Fuzz statements for the universal reader (tests/fuzz/run.js).

python tests/fuzz/gen.py OUT_DIR SEED_FROM SEED_TO

Writes fz-<seed>.pdf and fz-<seed>.json (the truth) per seed. Generator: Python + reportlab (already used by
tests/make-statements.py; the PDFs go through the same pdf.js extraction as the page). Every name is made up.

Each seed draws its own layout: 3-12 columns in any order (serial, transaction id, value date, ref, branch and junk
columns optional), header wording from data/header-words.json or unseen synonyms, 1-4 header lines with mid-word
cuts and a lone ")", the header on page 1, every page or missing; amount schemes (a) debit + credit columns,
(b) amount + Dr/Cr column, (c) signed amount ("-" or brackets), (d) amount with a Cr/Dr suffix, (e) unsigned
amount; Indian, western or no grouping; many date formats, some with a time (same line or below), some split over
two lines; single-line cells at the top, middle or bottom of the row; 1-4 narration lines cut at a width or
word-wrapped, left-aligned or centred; numbers that wrap 1-2 digits; rows split by page breaks; running headers,
footers, page numbers; oldest or newest first; opening, closing and total rows, summary boxes; 10% without a
balance column. (OCR is simulated by the runner on 5% of seeds: word items with jitter.)

Text-layer variants (drawn from a second random stream, so the layouts above stay what they were per seed):
items split per glyph, at punctuation, per word or at random points inside words, drawn out of reading order,
some drawn twice (overprint); monospace text reports (Courier, one-space column gaps, dashed rules, Page Total and
Grand Total lines); several printed pages per PDF page (the letterhead and header again mid-page, URL and print
date lines); a dated opening row with a balance and no amount; dd-mm-yy dates; label + detail narrations (a short
label on the dated line, the whole narration on the line below, running across the columns to its right).
"""
import json
import os
import random
import sys
from datetime import date, timedelta

from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

FONT = 'Helvetica'
MONO = 'Courier'
MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
FIRST = ['ASHA', 'RAVI', 'MEERA', 'KIRAN', 'ARJUN', 'NEHA', 'VIKRAM', 'POOJA', 'SURESH', 'LATA', 'ROHAN', 'ANIL', 'DIVYA', 'MANOJ', 'SIMA']
LAST = ['VERMA', 'NAIR', 'RAO', 'MEHTA', 'IYER', 'DAS', 'KAPOOR', 'SHARMA', 'JOSHI', 'PILLAI', 'BOSE', 'MENON']
SHOPS = ['ACME TRADERS', 'SUNRISE STORES', 'BLUE LOTUS CAFE', 'GREEN LEAF AGENCIES', 'NOVA ELECTRICALS', 'METRO MEDICALS']
BANKS = ['HDFC BANK', 'STATE BANK OF INDIA', 'AXIS BANK', 'ICICI BANK', 'YES BANK', 'CANARA BANK']
IFSC = ['HDFC0001234', 'SBIN0004567', 'UTIB0000123', 'ICIC0000456', 'YESB0000789', 'CNRB0001111']
NOTES = ['PAYMENT', 'RENT', 'INVOICE 2231', 'GROCERY', 'FEES', 'REFUND', 'SALARY', 'ADVANCE']

# Header words: listed ones (data/header-words.json) and synonyms the list does not have.
HEAD = {
    'date': (['Date', 'Txn Date', 'Transaction Date', 'Post Date', 'Tran Date'], ['When', 'Day', 'Entry On']),
    'valueDate': (['Value Date', 'Value Dt'], ['Val. On', 'Effective']),
    'narration': (['Narration', 'Description', 'Particulars', 'Transaction Remarks', 'Details'], ['What', 'Info', 'Purpose']),
    'ref': (['Chq/Ref No', 'Cheque No', 'Ref No', 'Reference'], ['Instr.', 'Voucher']),
    'txnId': (['Transaction ID', 'Tran Id'], ['Unique Key']),
    'serial': (['Sl No', 'S.No', 'Sr No', '#'], ['Row']),
    'branch': (['Branch', 'Branch Code'], ['Office']),
    'junk': (['Mode', 'Currency'], ['Channel Kind']),
    'debit': (['Withdrawal Amt', 'Debit', 'Withdrawals', 'Dr Amount'], ['Out', 'Spent', 'Paid']),
    'credit': (['Deposit Amt', 'Credit', 'Deposits', 'Cr Amount'], ['In', 'Got', 'Received']),
    'amount': (['Amount', 'Transaction Amount', 'Amount (INR)'], ['Sum', 'Value']),
    'drcr': (['Dr/Cr', 'Cr/Dr', 'Type'], ['Side']),
    'balance': (['Balance', 'Balance (INR)', 'Running Balance', 'Closing Balance'], ['Left', 'Remaining', 'Holding']),
}


def norm(s):
    return ' '.join(str(s).split())


def group(v, style):
    """Amount text: style 'in' (1,23,456.78), 'west' (123,456.78) or 'none' (123456.78)."""
    s = '%.2f' % abs(v)
    i, d = s.split('.')
    if style == 'none' or len(i) <= 3:
        return i + '.' + d
    if style == 'west':
        g = []
        while len(i) > 3:
            g.insert(0, i[-3:])
            i = i[:-3]
        return ','.join([i] + g) + '.' + d
    head, tail = i[:-3], i[-3:]
    g = []
    while len(head) > 2:
        g.insert(0, head[-2:])
        head = head[:-2]
    return ','.join(([head] if head else []) + g + [tail]) + '.' + d


def fmt_date(d, f, rng_time=None):
    yy = d.year % 100
    m = MONTHS[d.month - 1]
    return {
        'dd/mm/yyyy': '%02d/%02d/%d' % (d.day, d.month, d.year),
        'dd-mm-yyyy': '%02d-%02d-%d' % (d.day, d.month, d.year),
        'dd.mm.yy': '%02d.%02d.%02d' % (d.day, d.month, yy),
        'dd/mm/yy': '%02d/%02d/%02d' % (d.day, d.month, yy),
        'dd-mm-yy': '%02d-%02d-%02d' % (d.day, d.month, yy),
        'dd-Mon-yyyy': '%02d-%s-%d' % (d.day, m, d.year),
        'dd Mon yyyy': '%02d %s %d' % (d.day, m.title(), d.year),
        'dd-Mon-yy': '%02d-%s-%02d' % (d.day, m, yy),
        'yyyy-mm-dd': '%d-%02d-%02d' % (d.year, d.month, d.day),
        'Mon dd, yyyy': '%s %02d, %d' % (m.title(), d.day, d.year),
    }[f]


def split_date(s, f):
    """A date cut over two lines: "01-NOV-" / "2026", "02/09/" / "2026"."""
    if f in ('dd-Mon-yyyy', 'dd/mm/yyyy', 'dd-mm-yyyy'):
        return [s[:-4], s[-4:]]
    if f == 'dd Mon yyyy':
        return [s[:-5], s[-4:]]
    return [s]


def name(rng):
    return rng.choice(FIRST) + ' ' + rng.choice(LAST)


def digits(rng, n):
    return ''.join(rng.choice('0123456789') for _ in range(n))


def narration(rng, credit, pool):
    k = rng.random()
    who = rng.choice(pool)
    b = rng.randrange(len(BANKS))
    if k < 0.35:
        vpa = who.split()[0].lower() + '@ok' + rng.choice(['hdfcbank', 'sbi', 'axis', 'icici'])
        return 'UPI/%s/%s/%s/%s/%s' % (who, vpa, rng.choice(NOTES), BANKS[b], digits(rng, 12))
    if k < 0.55:
        return '%s/%s%s/%s/%s' % (rng.choice(['NEFT', 'RTGS']), IFSC[b][:4], digits(rng, 10), BANKS[b], who)
    if k < 0.7:
        return 'IMPS/P2A/%s/%s/%s' % (digits(rng, 12), who, rng.choice(NOTES))
    if k < 0.8:
        return 'BY TRANSFER-%s' % who if credit else 'TO TRANSFER-%s' % who
    if k < 0.88:
        return 'ATM WDL/%s/%s' % (digits(rng, 6), rng.choice(['MG ROAD', 'STATION ROAD', 'PARK STREET']))
    if k < 0.94:
        return rng.choice(['SMS CHARGES FOR QTR', 'INT.PD', 'DEBIT CARD ANNUAL FEE', 'GST ON CHARGES'])
    return 'POS/%s/%s' % (rng.choice(SHOPS), digits(rng, 8))


def wrap(text, width, mode):
    if mode == 'cut':
        return [text[i:i + width] for i in range(0, len(text), width)] or ['']
    out, cur = [], ''
    for w in text.split(' '):
        while len(w) > width:  # a word longer than the cell is cut
            if cur:
                out.append(cur)
                cur = ''
            out.append(w[:width])
            w = w[width:]
        if cur and len(cur) + 1 + len(w) > width:
            out.append(cur)
            cur = w
        else:
            cur = (cur + ' ' + w) if cur else w
    out.append(cur)
    return [x for x in out if x] or ['']


def joined(lines, mode):
    return norm(('' if mode == 'cut' else ' ').join(norm(x) for x in lines))


def params(rng):
    P = {}
    P['scheme'] = rng.choice('aabbcdde')
    P['noBalance'] = rng.random() < 0.10 and P['scheme'] != 'e'
    P['grouping'] = rng.choice(['in', 'in', 'west', 'none'])
    P['dateFmt'] = rng.choice(['dd/mm/yyyy', 'dd/mm/yyyy', 'dd-mm-yyyy', 'dd.mm.yy', 'dd/mm/yy', 'dd-Mon-yyyy', 'dd Mon yyyy', 'dd-Mon-yy', 'yyyy-mm-dd', 'Mon dd, yyyy'])
    P['time'] = rng.choice([None, None, None, 'same', 'below'])
    P['splitDate'] = rng.random() < 0.10 and P['time'] is None and P['dateFmt'] in ('dd-Mon-yyyy', 'dd/mm/yyyy', 'dd-mm-yyyy', 'dd Mon yyyy')
    P['align'] = rng.choice(['top', 'top', 'centre', 'bottom'])
    P['wrapMode'] = rng.choice(['cut', 'word'])
    P['narrAlign'] = 'centre' if rng.random() < 0.2 else 'left'
    P['narrWidth'] = rng.randint(16, 40)
    P['maxLines'] = rng.randint(1, 4)
    P['wrapDigits'] = rng.random() < 0.10
    P['newestFirst'] = rng.random() < 0.25
    P['header'] = rng.choice(['first', 'first', 'every', 'every', 'none'])
    P['unseen'] = rng.random() < 0.25
    P['headerLines'] = rng.choice([1, 1, 2, 3, 4])
    P['openingRow'] = rng.random() < 0.5
    P['closingRow'] = rng.random() < 0.3
    P['totalRow'] = rng.random() < 0.3
    P['summary'] = rng.random() < 0.3
    P['furniture'] = rng.random() < 0.7
    P['pageNo'] = rng.random() < 0.7
    P['splitRows'] = rng.random() < 0.15 and P['align'] == 'top'
    P['rowGap'] = rng.choice([0, 0, 1.5, 3, 6])
    P['font'] = rng.choice([6.5, 7, 7.5, 8])
    P['lineH'] = P['font'] * rng.choice([1.2, 1.3, 1.45])
    P['n'] = rng.randint(4, 70)
    P['overdraft'] = rng.random() < 0.08 and not P['noBalance']
    P['balSuffix'] = rng.random() < 0.15
    opt = []
    for k, p in (('serial', 0.3), ('valueDate', 0.3), ('ref', 0.35), ('txnId', 0.2), ('branch', 0.15), ('junk', 0.1)):
        if rng.random() < p:
            opt.append(k)
    money = {'a': ['debit', 'credit'], 'b': ['amount', 'drcr'], 'c': ['amount'], 'd': ['amount'], 'e': ['amount']}[P['scheme']]
    if P['scheme'] == 'a' and rng.random() < 0.3:
        money = ['credit', 'debit']
    if P['scheme'] == 'b' and rng.random() < 0.4:
        money = ['drcr', 'amount']
    cols = ['date', 'narration'] + opt + money + ([] if P['noBalance'] else ['balance'])
    if rng.random() < 0.4:
        rng.shuffle(cols)
    else:
        canon = ['serial', 'txnId', 'date', 'valueDate', 'narration', 'ref', 'branch', 'junk'] + money + ['balance']
        cols = [c for c in canon if c in cols]
        for _ in range(rng.randint(0, 2)):
            i = rng.randrange(len(cols) - 1)
            cols[i], cols[i + 1] = cols[i + 1], cols[i]
    P['cols'] = cols
    return P


def variants(rv, P):
    """Text-layer variants, from their own random stream (rv)."""
    V = {}
    V['frag'] = rv.choice([None] * 6 + ['glyph', 'punct', 'word1', 'random'])
    V['shuffle'] = V['frag'] is not None and rv.random() < 0.35
    V['overprint'] = rv.random() < 0.12
    V['mono'] = rv.random() < 0.18
    V['monoGap'] = rv.choice([1, 1, 2])
    V['rules'] = V['mono'] and rv.random() < 0.8
    V['pageTotals'] = V['mono'] and P['scheme'] == 'a' and rv.random() < 0.6
    V['multi'] = rv.random() < 0.12
    V['perLogical'] = rv.randint(5, 14)
    V['urlLine'] = rv.random() < 0.15
    V['openingDated'] = rv.random() < 0.12 and not P['newestFirst'] and not P['noBalance']
    V['yy'] = rv.random() < 0.12
    V['label'] = rv.random() < 0.12 and P['align'] == 'top' and not P['noBalance'] and not P['newestFirst']
    return V


def build_rows(rng, P):
    pool = [name(rng) for _ in range(rng.randint(3, 8))] + rng.sample(SHOPS, 2)
    bal = round(rng.uniform(500, 90000), 2) if not P['overdraft'] else round(rng.uniform(-5000, 2000), 2)
    opening = bal
    d = date(2026, rng.randint(1, 10), rng.randint(1, 20))
    rows = []
    texts = []
    for i in range(P['n']):
        d = d + timedelta(days=rng.choice([0, 0, 1, 1, 2, 3]))
        credit = rng.random() < 0.4
        amt = round(rng.uniform(1, 9000) if rng.random() < 0.8 else rng.uniform(9000, 4500000), 2)
        if rng.random() < 0.1:
            amt = float(rng.randint(1, 200) * 100)
        if not P['overdraft'] and not credit and amt > bal - 10:
            credit = True
        bal = round(bal + (amt if credit else -amt), 2)
        n = narration(rng, credit, pool)
        texts.append(n)
        rows.append({'date': d, 'debit': 0.0 if credit else amt, 'credit': amt if credit else 0.0, 'balance': bal, 'text': n,
                     'ref': rng.choice([digits(rng, 6), 'UPI-' + digits(rng, 12), '-']), 'txnId': 'S' + digits(rng, 8), 'branch': rng.choice(['MUMBAI', 'PUNE', 'DELHI', '0123']),
                     'junk': rng.choice(['INR', 'UPI', 'NEFT']), 'vd': d + timedelta(days=rng.choice([0, 0, 0, 1])),
                     'time': '%02d:%02d:%02d %s' % (rng.randint(1, 12), rng.randint(0, 59), rng.randint(0, 59), rng.choice(['AM', 'PM']))})
    # word wrap never has to cut a word: the cell is at least as wide as the longest word (a wrap that also cuts
    # long words mid-word cannot be rebuilt with one joiner per document; see docs/READER-ALGORITHM.md, limits)
    if P['wrapMode'] == 'word':
        P['narrWidth'] = max(P['narrWidth'], max(len(w) for t in texts for w in t.split(' ')))
    for r in rows:
        r['lines'] = wrap(r['text'], P['narrWidth'], P['wrapMode'])[:P['maxLines']]
        r['narration'] = joined(r['lines'], P['wrapMode'])
    return rows, opening


def money(v, P, sign=0, suffix=None):
    s = group(v, P['grouping'])
    if sign < 0:
        s = '(' + s + ')' if P.get('bracket') else '-' + s
    if suffix:
        s += ' ' + suffix
    return s


def bal_text(v, P):
    if P['balSuffix'] or v < 0:
        return group(v, P['grouping']) + (' Dr' if v < 0 else ' Cr')
    return group(v, P['grouping'])


def header_lines(rng, P):
    """Column header as lines of {col: text}; a label may be cut mid-word or end in a lone ")" below."""
    labels = {}
    for c in P['cols']:
        known, unseen = HEAD[c]
        labels[c] = rng.choice(unseen if P['unseen'] and rng.random() < 0.6 else known)
    n = P['headerLines']
    out = [dict() for _ in range(n)]
    for c, lab in labels.items():
        words = lab.split()
        if n == 1 or len(lab) < 6:
            out[n - 1 if rng.random() < 0.5 else 0][c] = lab
            continue
        parts = []
        if len(words) == 1 and len(lab) >= 8 and rng.random() < 0.5:
            k = len(lab) - rng.randint(1, 3)
            parts = [lab[:k], lab[k:]]  # mid-word cut: "Transactio" / "n"
        elif lab.endswith(')') and rng.random() < 0.6:
            parts = [lab[:-1], ')']
        else:
            k = max(1, len(words) // 2)
            parts = [' '.join(words[:k]), ' '.join(words[k:])] if len(words) > 1 else [lab]
        parts = [p for p in parts if p]
        start = rng.randint(0, max(0, n - len(parts)))
        for i, p in enumerate(parts[:n]):
            out[start + i][c] = p
    return [l for l in out if l], labels


class Doc:
    """Text drawn as the variants say: whole strings, or pieces of them (glyphs, punctuation, words, random cuts),
    in reading order or shuffled per page, some drawn twice in the same place."""

    def __init__(self, path, size, font=FONT, V=None, rv=None):
        V = V or {}
        # turned content (Part 7): the page drawn a quarter or a half turn round, as a sideways print leaves it
        self.turn = V.get('turn', 0)
        self.c = canvas.Canvas(path, pagesize=(size[1], size[0]) if self.turn in (90, 270) else size)
        self.w, self.h = size
        self.font = font
        self.V = V or {}
        self.rv = rv or random.Random(0)
        self.items = []

    def pieces(self, s):
        mode = self.V.get('frag')
        if not mode:
            return [(0, s)]
        import re
        if mode == 'glyph':
            parts = [(m.start(), m.group()) for m in re.finditer(r'\S', s)]
        elif mode == 'punct':
            parts = [(m.start(), m.group()) for m in re.finditer(r'[A-Za-z0-9]+|[^A-Za-z0-9\s]', s)]
        elif mode == 'word1':
            parts = [(m.start(), m.group()) for m in re.finditer(r'\S+', s)]
        else:
            parts = []
            for m in re.finditer(r'\S+', s):
                w, at = m.group(), m.start()
                while len(w) > 1 and self.rv.random() < 0.5:
                    k = self.rv.randint(1, len(w) - 1)
                    parts.append((at, w[:k]))
                    at, w = at + k, w[k:]
                parts.append((at, w))
        return parts

    def text(self, x, y, s, fs, align='left', width=None):
        if not s:
            return
        w = stringWidth(s, self.font, fs)
        if align == 'right':
            x = x - w
        elif align == 'centre' and width:
            x = x + (width - w) / 2
        for at, piece in self.pieces(s):
            px = x + stringWidth(s[:at], self.font, fs)
            self.items.append((fs, px, y, piece))
            if self.V.get('overprint') and self.rv.random() < 0.25:
                self.items.append((fs, px, y, piece))

    def flush(self):
        items = self.items
        if self.V.get('shuffle'):
            self.rv.shuffle(items)
        self.c.saveState()
        if self.turn == 90:
            self.c.translate(self.h, 0)
            self.c.rotate(90)
        elif self.turn == 180:
            self.c.translate(self.w, self.h)
            self.c.rotate(180)
        elif self.turn == 270:
            self.c.translate(0, self.w)
            self.c.rotate(270)
        for fs, x, y, s in items:
            self.c.setFont(self.font, fs)
            self.c.drawString(x, y, s)
        self.c.restoreState()
        self.items = []

    def page(self):
        self.flush()
        self.c.showPage()

    def save(self):
        self.flush()
        self.c.save()


def layout(rng, P, all_cells, hl):
    """Column x positions from the measured widths of every cell and header part (Helvetica metrics)."""
    fs = P['font']
    widths = {}
    for c in P['cols']:
        texts = [t for cl in all_cells for t in cl.get(c, [])] + [l[c] for l in hl if c in l]
        widths[c] = max([stringWidth(t, P['fontName'], fs) for t in texts] + [fs]) + (0 if P.get('mono') else 2)
    gap = rng.uniform(8, 18)
    if P.get('mono'):
        # a text report: columns one or two spaces apart
        gap = stringWidth(' ', MONO, fs) * P['monoGap']
    total = sum(widths[c] for c in P['cols']) + gap * (len(P['cols']) - 1) + 60
    size = A4 if total <= A4[0] else landscape(A4)
    if total > size[0]:
        f = (size[0] - 60) / (total - 60)
        P['font'] = fs = round(fs * f, 2) - 0.01
        P['lineH'] = round(P['lineH'] * f, 2)
        widths = {k: v * f for k, v in widths.items()}
        gap *= f
    x = 30
    X = {}
    for c in P['cols']:
        X[c] = (x, widths[c])
        x += widths[c] + gap
    return size, X


def draw(path, P, rows, opening, rng, rv):
    V = P['V']
    order = list(reversed(rows)) if P['newestFirst'] else rows
    hl, labels = header_lines(rng, P)
    right = {'debit', 'credit', 'amount', 'balance', 'serial'}
    P['bracket'] = rng.random() < 0.5
    X = {}

    def put(col, y, s):
        x, w = X[col]
        if col in right:
            doc.text(x + w, y, s, fs, 'right')
        elif col == 'narration' and P['narrAlign'] == 'centre':
            doc.text(x, y, s, fs, 'centre', w)
        else:
            doc.text(x, y, s, fs)

    def cells(r):
        c = {}
        ds = fmt_date(r['date'], P['dateFmt'])
        if P['time'] == 'same':
            c['date'] = [ds + ' ' + r['time']]
        elif P['time'] == 'below':
            c['date'] = [ds, r['time']]
        elif P['splitDate']:
            c['date'] = split_date(ds, P['dateFmt'])
        else:
            c['date'] = [ds]
        c['valueDate'] = [fmt_date(r['vd'], P['dateFmt'])]
        c['narration'] = r['lines']
        c['ref'] = [r['ref']]
        c['txnId'] = [r['txnId']]
        c['branch'] = [r['branch']]
        c['junk'] = [r['junk']]
        c['serial'] = [str(r['serial'])]
        a = r['debit'] or r['credit']
        dr = r['debit'] > 0
        sc = P['scheme']
        if sc == 'a':
            c['debit'] = [money(r['debit'], P)] if r['debit'] else []
            c['credit'] = [money(r['credit'], P)] if r['credit'] else []
        elif sc == 'b':
            c['amount'] = [money(a, P)]
            c['drcr'] = ['DR' if dr else 'CR']
        elif sc == 'c':
            c['amount'] = [money(a, P, -1 if dr else 0)]
        elif sc == 'd':
            c['amount'] = [money(a, P, 0, 'Dr' if dr else 'Cr')]
        else:
            c['amount'] = [money(a, P)]
        if P['wrapDigits']:
            for k in ('debit', 'credit', 'amount'):
                if c.get(k) and c[k][0] and len(c[k][0]) > 6 and not c[k][0].endswith(('Dr', 'Cr', ')')):
                    s = c[k][0]
                    c[k] = [s[:-1], s[-1:]] if rng.random() < 0.5 else ([s[:s.rfind(',') + 1], s[s.rfind(',') + 1:]] if ',' in s else [s])
        c['balance'] = [bal_text(r['balance'], P)]
        return {k: v for k, v in c.items() if k in P['cols']}

    for i, r in enumerate(rows):
        r['serial'] = i + 1
    for r in rows:
        r['cells'] = cells(r)
        if V.get('label'):
            # a short label on the dated line; the whole narration on the line below the next one
            r['cells']['narration'] = [r['label']]
    size, XX = layout(rng, P, [r['cells'] for r in rows], hl)
    X.update(XX)
    fs, lh = P['font'], P['lineH']
    doc = Doc(path, size, P['fontName'], V, rv)
    right_edge = max(x + w for x, w in X.values())

    top = size[1] - 36
    bottom = 50
    pages = 1
    y = top
    page = 1
    P['pagesDrawn'] = 1

    def furniture(page):
        if P['furniture']:
            doc.text(30, size[1] - 20, 'Statement of account  A/c XXXXXXXX%s' % P['acct'][-4:], fs)
            doc.text(30, 24, 'This is a computer generated statement and needs no signature.', fs - 1)
        if P['pageNo']:
            doc.text(size[0] - 90, 24, 'Page %d' % page, fs - 1)
        if V.get('urlLine'):
            doc.text(30, 12, 'https://ib.example.test/report/tran_rpt.jsp?sid=%s  %s' % (P['acct'][-6:], P['printed']), fs - 1)

    def rule(y):
        # a dashed rule across the table (a text report)
        n = int((right_edge - 30) / max(0.1, stringWidth('-', P['fontName'], fs)))
        doc.text(30, y, '-' * n, fs)
        return y - lh

    def header(y):
        for li, l in enumerate(hl):
            for c, s in l.items():
                put(c, y, s)
            y -= fs * 1.15 if li < len(hl) - 1 else lh + 3
        if V.get('rules'):
            y = rule(y + 2)
        return y

    def letterhead(y, logical):
        # a printed page's letterhead, the same words on every printed page but its number
        doc.text(30, y, P['bankName'].upper(), fs); y -= lh
        doc.text(30, y, 'BRANCH : %s' % P['branchName'], fs); y -= lh
        doc.text(30, y, 'Statement of account', fs); y -= lh
        doc.text(30, y, 'Page No: %d' % logical, fs); y -= lh
        if V.get('rules'):
            y = rule(y)
        return y

    totals = {'debit': 0.0, 'credit': 0.0, 'bal': None, 'n': 0}

    def page_total(y):
        if not V.get('pageTotals') or not totals['n']:
            return y
        if V.get('rules'):
            y = rule(y)
        put('narration', y, 'Page Total:')
        put('debit', y, money(totals['debit'], P))
        put('credit', y, money(totals['credit'], P))
        if 'balance' in X and totals['bal'] is not None:
            put('balance', y, bal_text(totals['bal'], P))
        y -= lh
        if V.get('rules'):
            y = rule(y)
        totals.update(debit=0.0, credit=0.0, n=0)
        return y

    reserve = (4 * lh if V.get('pageTotals') else 0)

    def new_page():
        nonlocal y, page
        doc.page()
        page += 1
        furniture(page)
        y = top

    # page 1: the bank, the holder, the account, the period, maybe a summary box
    furniture(1)
    logical = 1
    if V.get('multi'):
        y = letterhead(y, logical)
    doc.text(30, y, P['bankName'], fs + 3)
    y -= lh * 1.6
    doc.text(30, y, 'Account Name : %s' % P['holder'], fs)
    y -= lh
    doc.text(30, y, 'Account No : %s' % P['acct'], fs)
    y -= lh
    doc.text(30, y, 'IFSC : %s' % P['ifsc'], fs)
    y -= lh
    if P['summary']:
        doc.text(30, y, 'Opening Balance : %s' % bal_text(opening, P), fs)
        doc.text(220, y, 'Closing Balance : %s' % bal_text(rows[-1]['balance'], P), fs)
        y -= lh
    y -= lh
    if P['header'] != 'none':
        y = header(y)
    else:
        y -= lh
    first_row = order[0]
    if P['openingRow'] and 'balance' in X:
        if V.get('openingDated'):
            # the first line of the table: the first day's date and the balance brought forward, no amount
            put('date', y, fmt_date(first_row['date'], P['dateFmt']))
            if P['openingLabel']:
                put('narration', y, P['openingLabel'])
        else:
            put('narration', y, 'Opening Balance')
        put('balance', y, bal_text(opening, P))
        y -= lh + P['rowGap']
    for ri, r in enumerate(order):
        c = r['cells']
        H = max(len(v) for v in c.values())
        if V.get('label'):
            H = 3
        need = H * lh
        if V.get('multi') and ri and ri % V['perLogical'] == 0 and y - need - 8 * lh - reserve >= bottom:
            # the next printed page starts on the same PDF page: a total, the letterhead, the header again
            y = page_total(y)
            y -= lh
            logical += 1
            y = letterhead(y, logical)
            if P['header'] != 'none':
                y = header(y)
        if y - need - reserve < bottom:
            if P['splitRows'] and len(c['narration']) >= 2 and y - lh * 2 >= bottom and not V.get('pageTotals'):
                # the row starts here and its narration goes on at the top of the next page
                k = max(1, int((y - bottom) / lh))
                k = min(k, len(c['narration']) - 1)
                first = {kk: (v if kk != 'narration' else v[:k]) for kk, v in c.items()}
                for kk, v in first.items():
                    for j, s in enumerate(v):
                        put(kk, y - j * lh, s)
                new_page()
                if P['header'] == 'every':
                    y = header(y)
                for j, s in enumerate(c['narration'][k:]):
                    put('narration', y - j * lh, s)
                y -= (len(c['narration']) - k) * lh + P['rowGap'] + 2
                continue
            y = page_total(y)
            new_page()
            if V.get('multi'):
                logical += 1
                y = letterhead(y, logical)
            if P['header'] == 'every':
                y = header(y)
        for kk, v in c.items():
            m = len(v)
            off = 0 if P['align'] == 'top' else (H - m) / 2.0 if P['align'] == 'centre' else (H - m)
            for j, s in enumerate(v):
                put(kk, y - (off + j) * lh, s)
        if V.get('label'):
            # the whole narration two lines down, running on across the columns to the right of it
            doc.text(X['narration'][0], y - 2 * lh, r['text'], fs)
        totals['debit'] += r['debit']; totals['credit'] += r['credit']; totals['bal'] = r['balance']; totals['n'] += 1
        y -= H * lh + P['rowGap'] + 2
    if V.get('pageTotals'):
        y = page_total(y)
    if P['totalRow'] or V.get('pageTotals'):
        if y - lh < bottom:
            new_page()
        put('narration', y, 'Grand Total:' if V.get('pageTotals') else 'Total')
        if P['scheme'] == 'a':
            put('debit', y, money(sum(r['debit'] for r in rows), P))
            put('credit', y, money(sum(r['credit'] for r in rows), P))
        y -= lh
    if P['closingRow'] and 'balance' in X:
        if y - lh < bottom:
            new_page()
        put('narration', y, 'Closing Balance')
        put('balance', y, bal_text(rows[-1]['balance'], P))
    doc.save()
    P['pagesDrawn'] = page


def make(seed, out):
    rng = random.Random(seed)
    P = params(rng)
    rows, opening = build_rows(rng, P)
    P['bankName'] = rng.choice(['Sample Bank', 'Test Co-operative Bank', 'Demo Bank Ltd'])
    P['holder'] = name(rng)
    P['acct'] = digits(rng, rng.randint(10, 14))
    P['ifsc'] = 'TEST0' + digits(rng, 6)
    if P['newestFirst']:
        # newest first: no opening/closing rows inside the table (their place would be ambiguous)
        P['openingRow'] = P['closingRow'] = False
    rv = random.Random(seed * 7919 + 104729)
    V = P['V'] = variants(rv, P)
    # (a stream of its own, so every other choice of the seed stays the same)
    V['turn'] = random.Random(seed * 13 + 7).choice([0] * 17 + [90, 180, 270])
    P['mono'], P['monoGap'] = V['mono'], V['monoGap']
    P['fontName'] = MONO if V['mono'] else FONT
    P['branchName'] = rv.choice(['MG ROAD', 'CIVIL LINES', 'STATION ROAD'])
    P['printed'] = '%02d-%02d-%d %02d:%02d:%02d' % (rv.randint(1, 28), rv.randint(1, 12), 2026, rv.randint(0, 23), rv.randint(0, 59), rv.randint(0, 59))
    P['openingLabel'] = rv.choice(['', 'Opening Balance', 'B/F'])
    if V['openingDated']:
        P['openingRow'] = True
        # (the opening row prints the whole date in the date column: a bank sizes that column for it, so the
        # rows' dates are not split either)
        P['splitDate'] = False
    if V['yy'] and P['dateFmt'] in ('dd/mm/yyyy', 'dd-mm-yyyy'):
        P['dateFmt'] = 'dd-mm-yy'
        P['splitDate'] = False
    if V['label']:
        P['time'], P['splitDate'], P['wrapDigits'] = None, False, False
        import re
        for r in rows:
            m = re.match(r'[^/\- ]+[/\-]?', r['text'])
            r['label'] = m.group(0) if m else r['text'][:6]
            r['narration'] = norm(r['label'] + ' ' + r['text'])
    path = os.path.join(out, 'fz-%d.pdf' % seed)
    draw(path, P, rows, opening, rng, rv)
    has_bal = not P['noBalance']
    # Statements nothing in the document can decide: no balance and debit/credit columns told apart only by
    # wording the reader does not know (or no header at all), or an unsigned single amount.
    undecidable = P['noBalance'] and (P['scheme'] in 'ae') and (P['header'] == 'none' or P['unseen'])
    # one unsigned amount column and no opening balance anywhere: the first row's sign cannot be known
    first_sign_unknown = has_bal and P['scheme'] == 'e' and not P['openingRow'] and not P['summary']
    truth = {
        'seed': seed, 'params': {k: v for k, v in P.items() if k not in ('acct',)}, 'opening': opening if has_bal else None,
        'closing': rows[-1]['balance'] if has_bal else None, 'hasBalance': has_bal, 'undecidable': undecidable, 'firstSignUnknown': first_sign_unknown,
        'joiner': 'none' if P['wrapMode'] == 'cut' else 'space',
        'rows': [{'date': r['date'].isoformat(), 'narration': r['narration'], 'debit': r['debit'], 'credit': r['credit'], 'balance': r['balance'] if has_bal else None} for r in rows]
    }
    with open(os.path.join(out, 'fz-%d.json' % seed), 'w', encoding='utf-8') as f:
        json.dump(truth, f)


if __name__ == '__main__':
    out, a, b = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    os.makedirs(out, exist_ok=True)
    for s in range(a, b):
        make(s, out)

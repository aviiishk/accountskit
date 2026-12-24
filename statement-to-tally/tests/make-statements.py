"""Synthetic bank statements for the reader tests. Made-up names and numbers only.

python tests/make-statements.py [outdir]   (default: tests/synthetic)

Writes one PDF per layout (plus XLSX/CSV for four of them) and expected.json: for every statement the row
count, opening and closing balance, and every row (date, debit, credit, balance, narration as the reader should
join it, and the expected party: a name, '@Ledger' for a special ledger, or '' for Suspense).
"""
import json
import os
import random
import sys
from datetime import date, timedelta

from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'synthetic')
os.makedirs(OUT, exist_ok=True)

NAMES = ['RAMESH KUMAR', 'ANITA SHARMA', 'SURESH YADAV', 'PRIYA NAIR', 'VIKAS SINGH', 'NEHA GUPTA', 'ARJUN MEHTA',
         'KAVITA RAO', 'MOHIT VERMA', 'POOJA IYER', 'DEEPAK JOSHI', 'SUNITA DEVI', 'GUPTA KIRANA', 'SHARMA TRADERS',
         'KRISHNA STORES', 'MEHTA AGENCIES', 'LATA MISHRA', 'ROHIT BANSAL']
CITIES = ['LUCKNOW', 'KANPUR', 'NAGPUR', 'INDORE', 'PATNA', 'NASHIK']


def norm(s):
    return ' '.join(str(s).split())


def indian(v):
    """1,23,456.78"""
    neg = v < 0
    s = '%.2f' % abs(v)
    whole, frac = s.split('.')
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        whole = ','.join(parts) + ',' + tail
    return ('-' if neg else '') + whole + '.' + frac


def western(v):
    return ('-' if v < 0 else '') + '{:,.2f}'.format(abs(v))


def plain(v):
    return '%.2f' % v


# ---------------------------------------------------------------- transactions
def digits(rng, n):
    return ''.join(rng.choice('0123456789') for _ in range(n))


def hexs(rng, n):
    return ''.join(rng.choice('0123456789ABCDEF') for _ in range(n))


def narration(style, rng, credit):
    """(narration, expected party). Shapes follow tests/narration-fixtures.json."""
    name = rng.choice(NAMES)
    pick = rng.random()
    if style == 'canara':  # every row in a Canara passbook is a long UPI/NEFT narration
        pick = 1
    if pick < 0.12:
        if credit:
            return 'CREDIT INTEREST', '@Interest Received'
        return 'SMS CHARGES FOR QTR %s' % digits(rng, 4), '@Bank Charges'
    if pick < 0.2 and not credit:
        return 'ATM CASH %s %s' % (digits(rng, 5), rng.choice(CITIES)), '@Cash'
    if style == 'kotak':
        return 'UPI/%s/%s/%s/UPI' % (name, rng.choice(['SBIN', 'YESB', 'IOBA', 'UTIB']), digits(rng, 12)), name
    if style == 'sbi':
        if credit:
            return 'BY TRANSFER-UPI/CR/%s/%s/SBIN/%s@oksbi/UPI-' % (digits(rng, 12), name, name.split()[0].lower()), name
        return 'TO TRANSFER-UPI/DR/%s/%s/PYTM/paytmqr%s/UPI-' % (digits(rng, 12), name, digits(rng, 3)), name
    if style == 'sbibranch':
        if credit:
            return 'DEP TFR NEFT %s OF %s AT 05106 MAIN BRANCH' % (digits(rng, 12), name), name
        return 'WDL TFR SBILT%s %s OF %s AT 05106 MAIN BRANCH' % (digits(rng, 12), digits(rng, 11), name), name
    if style == 'hdfc':
        if credit and rng.random() < 0.4:
            return 'IMPS-%s-%s-SBIN-XXXXXXX%s-PAYMENT' % (digits(rng, 12), name, digits(rng, 4)), name
        return 'UPI-%s-%s@OKSBI-SBIN000%s-%s-UPI' % (name, name.split()[0].lower(), digits(rng, 4), digits(rng, 12)), name
    if style == 'icici':
        return 'UPI/%s/%s@okhdfcbank/Payment/HDFC BANK/%s/ICI%s' % (name, name.split()[0].lower(), digits(rng, 12), hexs(rng, 8).lower()), name
    if style == 'icicimix':  # the shapes of a detailed ICICI statement (tests/narration-fixtures.json), made-up names
        k = rng.randrange(7)
        if k == 0:
            return 'UPI/%s/%s@okicici/Payment/HDFC BANK/%s/ICI%s' % (name, name.split()[0].lower(), digits(rng, 12), hexs(rng, 8).lower()), name
        if k == 1:
            bank = rng.choice(['STATE BANK OF I', 'HDFC BANK LTD.', 'PUNJAB NATIONAL', 'Kotak Mahi'])
            return 'NEFT:IN%s/%s/%s' % (digits(rng, 14), bank, name), name
        if k == 2:
            return 'RTGS:ICICR%s/UCO BANK/%s' % (digits(rng, 18), name), name
        if k == 3:
            return 'INF/INFT/%s/%s /%s /SERVICE REMUNERATION' % (digits(rng, 12), digits(rng, 8), name.replace(' ', '')), name.replace(' ', '')
        if k == 4:
            return 'MMT/IMPS/%s/%s/HDFC0001234' % (digits(rng, 12), name), name
        if k == 5:
            return ('TRFR FROM:%s' if credit else 'TRFR TO:%s') % name, name
        return 'CLG/%s/KMB' % name, name
    if style == 'axis':
        return 'UPI/%s/%s/%s/State Ban/UPI' % ('P2A' if credit else 'P2M', digits(rng, 12), name), name
    if style == 'union':
        return 'UPI%s/%s/%s/%s/PYTM/paytm-%s' % ('AB' if credit else 'AR', digits(rng, 12), 'CR' if credit else 'DR', name, digits(rng, 8)), name
    if style == 'pnb':
        if credit:
            return 'IMPS-IN/%s/%s/%s' % (digits(rng, 12), '9' + digits(rng, 9), name), name
        return 'POS %s %s' % (digits(rng, 12), rng.choice(['VALUE PLUS', 'CITY MART', 'FRESH BASKET'])), None
    if style == 'canara':
        return 'UPI/%s/%s/%s/PUNB/**%s@AXL/UPI//%s/17/12/2026 19:05:54' % ('CR' if credit else 'DR', digits(rng, 12), name.replace(' ', ''), digits(rng, 5), hexs(rng, 32)), name.replace(' ', '')
    if style == 'federal':
        return 'FT IMPS/IFI/%s/%s/payment' % (digits(rng, 12), name), name
    return 'UPI/%s/SBIN/%s/UPI' % (name, digits(rng, 12)), name


def transactions(n, rng, style, start=date(2026, 4, 1), opening=25000.0, overdraft=False, big=False):
    rows = []
    bal = opening
    d = start
    for i in range(n):
        d = d + timedelta(days=rng.choice([0, 0, 1, 1, 2]))
        credit = rng.random() < 0.4
        amt = round(rng.uniform(10, 9000 if not big else 250000), 2)
        if rng.random() < 0.15:
            amt = round(rng.uniform(1, 99), 2)
        if not overdraft and not credit and amt > bal - 100:
            credit = True
        if overdraft and i < n // 2:
            credit = False
        narr, party = narration(style, rng, credit)
        if party is None:  # card spend: merchant is the party
            party = narr.split(' ', 2)[2]
        bal = round(bal + (amt if credit else -amt), 2)
        rows.append({'date': d.isoformat(), 'debit': 0 if credit else amt, 'credit': amt if credit else 0,
                     'balance': bal, 'narration': narr, 'party': party, 'ref': ''})
    return rows


# ---------------------------------------------------------------- PDF drawing
class Doc:
    def __init__(self, path, size=A4, password=None):
        enc = None
        if password:
            from reportlab.lib.pdfencrypt import StandardEncryption
            enc = StandardEncryption(password, canPrint=1)
        self.c = canvas.Canvas(path, pagesize=size, encrypt=enc)
        self.w, self.h = size
        self.page = 1

    def text(self, x, y, s, size=7.5, align='left', bold=False):
        self.c.setFont('Helvetica-Bold' if bold else 'Helvetica', size)
        if align == 'right':
            self.c.drawRightString(x, y, s)
        elif align == 'centre':
            self.c.drawCentredString(x, y, s)
        else:
            self.c.drawString(x, y, s)

    def new_page(self):
        self.c.showPage()
        self.page += 1

    def save(self):
        self.c.save()


def wrap_chars(s, width):
    return [s[i:i + width] for i in range(0, len(s), width)] or ['']


def wrap_words(s, width):
    out, cur = [], ''
    for w in s.split(' '):
        if cur and len(cur) + 1 + len(w) > width:
            out.append(cur)
            cur = w
        else:
            cur = (cur + ' ' + w) if cur else w
    out.append(cur)
    return out


def joined(lines, mode):
    """The narration as the reader should rebuild it."""
    if mode == 'chars':
        return norm(''.join(norm(x) for x in lines))
    return norm(' '.join(lines))


def render(spec, rows, path, password=None):
    """Generic table renderer. spec keys:
    size, cols: [(key, x, align, width)], header: [[(text, x, align)], ...] (lines top→bottom, main line index in
    header_main), wrap: (width, 'chars'|'words'), anchor: 'top'|'centre', date: fn(iso)->[line,...],
    amount: fn(v)->str, balance: fn(v)->str, single: fn(row)->(amount_str, drcr_str) for one-amount layouts,
    extra: fn(row, i)->{key: str}, newest_first, rows_per_page, row_h, top_block: fn(doc, page, pages),
    before_rows: fn(doc, y, page, ctx)->y, after_rows: fn(doc, y, page, ctx, last)->y, header_every_page,
    footer: fn(doc, page, pages)."""
    doc = Doc(path, spec.get('size', A4), password)
    row_h = spec.get('row_h', 10.5)
    fs = spec.get('font', 7.5)
    cols = {c[0]: c for c in spec['cols']}
    order = list(reversed(rows)) if spec.get('newest_first') else rows
    per = spec.get('rows_per_page', 12)
    pages = [order[i:i + per] for i in range(0, len(order), per)]
    width, mode = spec.get('wrap', (40, 'chars'))
    ctx = {'opening': spec.get('opening'), 'pages': len(pages), 'carry': spec.get('opening')}
    for pi, chunk in enumerate(pages):
        page = pi + 1
        y = doc.h - 40
        if spec.get('top_block') and (page == 1 or spec.get('top_every_page')):
            y = spec['top_block'](doc, y, page, len(pages))
        if page == 1 or spec.get('header_every_page', True):
            for li, line in enumerate(spec['header']):
                for (t, x, al) in line:
                    doc.text(x, y, t, fs, al, bold=True)
                y -= spec.get('header_gap', 4.5) if li < len(spec['header']) - 1 else row_h + 4
        if spec.get('before_rows'):
            y = spec['before_rows'](doc, y, page, ctx)
        for ri, r in enumerate(chunk):
            cells = {}
            cells['date'] = spec['date'](r['date'])
            nl = wrap_chars(r['narration'], width) if mode == 'chars' else wrap_words(r['narration'], width)
            r['_lines'] = nl
            if spec.get('single'):
                a, dc = spec['single'](r)
                cells['amount'] = [a]
                if dc is not None:
                    cells['drcr'] = [dc]
            else:
                cells['debit'] = [spec['amount'](r['debit'])] if r['debit'] else []
                cells['credit'] = [spec['amount'](r['credit'])] if r['credit'] else []
            cells['balance'] = [spec['balance'](r['balance'])]
            if spec.get('extra'):
                for k, v in spec['extra'](r, ri).items():
                    cells[k] = v if isinstance(v, list) else [v]
            n = max(len(nl), max(len(v) for v in cells.values()))
            # centred: the date sits at the vertical middle of the narration block (between lines when even), like Canara
            # (with a Chq line the cell is the narration, a blank line and the Chq line, and the date is centred on all of it)
            anchor = (len(nl) + (2 if spec.get('chq') else 0) - 1) / 2 if spec.get('anchor') == 'centre' else 0
            n = max(n, int(anchor) + 1)
            # narration lines around the anchor (centred) or from it (top)
            for i, s in enumerate(nl):
                c = cols['narration']
                doc.text(c[1], y - i * row_h, s, fs, c[2])
            for k, vals in cells.items():
                if k not in cols:
                    continue
                c = cols[k]
                base = anchor
                for i, s in enumerate(vals):
                    if s:
                        doc.text(c[1], y - (base + i) * row_h, s, fs, c[2])
            if spec.get('chq'):
                # Canara: a blank line, then "Chq: <UPI ref>" under the narration (the reader moves it to Ref)
                ref = (__import__('re').findall(r'\d{12}', r['narration']) or ['100000000001'])[0]
                doc.text(cols['narration'][1], y - (len(nl) + 1) * row_h, 'Chq: ' + ref, fs, cols['narration'][2])
                n = max(n, len(nl) + 2)
            y -= n * row_h + spec.get('row_gap', 3)
        if spec.get('after_rows'):
            y = spec['after_rows'](doc, y, page, ctx, chunk)
        if spec.get('footer'):
            spec['footer'](doc, page, len(pages))
        if page < len(pages):
            doc.new_page()
    doc.save()
    return mode


def top_block(bank, ifsc, extra=None):
    def f(doc, y, page, pages):
        doc.text(40, y, bank, 11, bold=True)
        y -= 16
        for s in ['Statement of Account', 'Name : TEST HOLDER', 'Account No : XXXXXXXX1234', 'IFSC Code : %s' % ifsc] + (extra or []):
            doc.text(40, y, s, 8)
            y -= 11
        return y - 8
    return f


def page_footer(doc, page, pages):
    doc.text(doc.w / 2, 24, 'Page %d of %d' % (page, pages), 7, 'centre')


# ---------------------------------------------------------------- layouts
STATEMENTS = []


def statement(name, rows, opening, mode, extra=None):
    exp = {'name': name, 'rows': [], 'opening': opening, 'closing': rows[-1]['balance'] if rows else None}
    for r in rows:
        lines = r.get('_lines') or [r['narration']]
        exp['rows'].append({'date': r['date'], 'debit': r['debit'], 'credit': r['credit'], 'balance': r['balance'],
                            'narration': joined(lines, mode), 'party': r['party']})
    if extra:
        exp.update(extra)
    STATEMENTS.append(exp)


def dmy(iso, sep='/', yy=False):
    d = date.fromisoformat(iso)
    return d.strftime('%d' + sep + '%m' + sep + ('%y' if yy else '%Y'))


def d_mon_y(iso):
    d = date.fromisoformat(iso)
    return '%d %s %d' % (d.day, d.strftime('%b'), d.year)


def make_kotak_like(name, seed, n=30, password=None, opening=25000.0, overdraft=False, rows=None, wrap=34, per=12, compact=False):
    rng = random.Random(seed)
    rows = rows or transactions(n, rng, 'kotak', opening=opening, overdraft=overdraft)
    bal_fmt = (lambda v: indian(abs(v)) + (' Dr' if v < 0 else '')) if overdraft else indian

    def before(doc, y, page, ctx):
        if page == 1:
            doc.text(120, y, 'Opening Balance', 7.5)
            doc.text(556, y, bal_fmt(opening), 7.5, 'right')
            return y - 14
        return y
    spec = dict(cols=[('#', 40, 'left'), ('date', 72, 'left'), ('narration', 120, 'left'), ('ref', 276, 'left'),
                      ('debit', 418, 'right'), ('credit', 487, 'right'), ('balance', 556, 'right')],
                header=[[('#', 40, 'left'), ('Date', 75, 'left'), ('Description', 124, 'left'), ('Chq/Ref. No.', 280, 'left'),
                         ('Withdrawal (Dr.)', 418, 'right'), ('Deposit (Cr.)', 487, 'right'), ('Balance', 556, 'right')]],
                wrap=(wrap, 'chars'), date=lambda iso: [d_mon_y(iso)], amount=indian, balance=bal_fmt,
                extra=lambda r, i: {'#': str(i + 1), 'ref': 'UPI-%s' % digits(rng, 12)},
                top_block=top_block('Kotak Mahindra Bank', 'KKBK0009999'), before_rows=before, footer=page_footer,
                header_every_page=True, rows_per_page=per)
    if compact:  # 50 one-line rows a page
        spec.update(font=6, row_h=7.5, row_gap=1.5)
    mode = render(spec, rows, os.path.join(OUT, name + '.pdf'), password)
    statement(name, rows, opening, mode, {'password': password} if password else None)
    return rows


def make_sbi_new(seed=11):
    rng = random.Random(seed)
    opening = 7669.92
    rows = transactions(32, rng, 'sbi', start=date(2023, 9, 1), opening=opening)

    def top(doc, y, page, pages):
        y = top_block('State Bank of India', 'SBIN0001234')(doc, y, page, pages)
        doc.text(40, y, 'Balance as on 1 Sep 2023 : %s' % indian(opening), 8)
        return y - 20
    spec = dict(size=landscape(A4),
                cols=[('date', 40, 'left'), ('vdate', 100, 'left'), ('narration', 160, 'left'), ('ref', 400, 'left'),
                      ('debit', 600, 'right'), ('credit', 680, 'right'), ('balance', 780, 'right')],
                header=[[('Txn Date', 40, 'left'), ('Value Date', 100, 'left'), ('Description', 160, 'left'), ('Ref No./Cheque No.', 400, 'left'),
                         ('Debit', 600, 'right'), ('Credit', 680, 'right'), ('Balance', 780, 'right')]],
                wrap=(38, 'chars'),
                # "1 Sep" on the row line, "2023" under it
                date=lambda iso: [d_mon_y(iso).rsplit(' ', 1)[0], d_mon_y(iso).rsplit(' ', 1)[1]],
                amount=indian, balance=indian,
                extra=lambda r, i: {'vdate': [d_mon_y(r['date']).rsplit(' ', 1)[0], d_mon_y(r['date']).rsplit(' ', 1)[1]], 'ref': 'TRANSFER' if i % 3 else ''},
                top_block=top, footer=page_footer, rows_per_page=11)
    mode = render(spec, rows, os.path.join(OUT, 'sbi-new.pdf'))
    statement('sbi-new', rows, opening, mode)


def make_sbi_branch(seed=12):
    rng = random.Random(seed)
    opening = 15230.50
    rows = transactions(30, rng, 'sbibranch', start=date(2026, 6, 1), opening=opening)
    cr = lambda v: indian(v) + 'Cr'

    def before(doc, y, page, ctx):
        doc.text(150, y, 'BROUGHT FORWARD', 7.5)
        doc.text(556, y, cr(ctx['carry']), 7.5, 'right')
        return y - 14

    def after(doc, y, page, ctx, chunk):
        ctx['carry'] = chunk[-1]['balance']
        if page < ctx['pages']:
            doc.text(150, y, 'CARRIED FORWARD', 7.5)
            doc.text(556, y, cr(ctx['carry']), 7.5, 'right')
        return y
    spec = dict(cols=[('date', 40, 'left'), ('vdate', 90, 'left'), ('narration', 150, 'left'), ('ref', 330, 'left'),
                      ('debit', 430, 'right'), ('credit', 490, 'right'), ('balance', 556, 'right')],
                header=[[('Post Date', 40, 'left'), ('Value Date', 90, 'left'), ('Details', 150, 'left'), ('Chq.No', 330, 'left'),
                         ('Debit', 430, 'right'), ('Credit', 490, 'right'), ('Balance', 556, 'right')]],
                wrap=(34, 'chars'), date=lambda iso: [dmy(iso, '-')], amount=indian, balance=cr,
                extra=lambda r, i: {'vdate': dmy(r['date'], '-')},
                top_block=top_block('State Bank of India', 'SBIN0005106'), before_rows=before, after_rows=after,
                footer=page_footer, opening=opening, rows_per_page=11)
    mode = render(spec, rows, os.path.join(OUT, 'sbi-branch.pdf'))
    statement('sbi-branch', rows, opening, mode)


def make_hdfc(seed=13):
    rng = random.Random(seed)
    opening = 41250.00
    rows = transactions(34, rng, 'hdfc', start=date(2026, 7, 1), opening=opening)

    def after(doc, y, page, ctx, chunk):
        if page == ctx['pages']:
            y -= 10
            doc.text(40, y, 'STATEMENT SUMMARY :-', 8, bold=True)
            y -= 12
            doc.text(40, y, 'Opening Balance    Dr Count    Cr Count    Debits    Credits    Closing Bal', 7.5)
            y -= 11
            drs = sum(r['debit'] for r in rows)
            crs = sum(r['credit'] for r in rows)
            doc.text(40, y, '%s    %d    %d    %s    %s    %s' % (indian(opening), sum(1 for r in rows if r['debit']), sum(1 for r in rows if r['credit']), indian(drs), indian(crs), indian(rows[-1]['balance'])), 7.5)
        return y
    spec = dict(size=landscape(A4),
                cols=[('date', 40, 'left'), ('narration', 90, 'left'), ('ref', 330, 'left'), ('vdate', 430, 'left'),
                      ('debit', 580, 'right'), ('credit', 670, 'right'), ('balance', 780, 'right')],
                header=[[('Date', 40, 'left'), ('Narration', 90, 'left'), ('Chq./Ref.No.', 330, 'left'), ('Value Dt', 430, 'left'),
                         ('Withdrawal Amt.', 580, 'right'), ('Deposit Amt.', 670, 'right'), ('Closing Balance', 780, 'right')]],
                wrap=(40, 'chars'), date=lambda iso: [dmy(iso, '/', yy=True)], amount=indian, balance=indian,
                extra=lambda r, i: {'vdate': dmy(r['date'], '/', yy=True), 'ref': '0000' + digits(rng, 12)},
                top_block=top_block('HDFC BANK Ltd.', 'HDFC0001234'), after_rows=after, footer=page_footer, rows_per_page=12)
    mode = render(spec, rows, os.path.join(OUT, 'hdfc.pdf'))
    statement('hdfc', rows, opening, mode)
    return rows, opening


def make_icici_old(seed=14):
    rng = random.Random(seed)
    opening = 18000.00
    rows = transactions(30, rng, 'icici', start=date(2026, 4, 2), opening=opening)

    def before(doc, y, page, ctx):
        if page == 1:
            doc.text(40, y, dmy('2026-04-01', '-'), 7.5)
            doc.text(150, y, 'B/F', 7.5)
            doc.text(556, y, indian(opening), 7.5, 'right')
            return y - 14
        return y

    def after(doc, y, page, ctx, chunk):
        doc.text(150, y, 'Total:', 7.5, bold=True)
        doc.text(410, y, indian(sum(r['credit'] for r in chunk)), 7.5, 'right')
        doc.text(480, y, indian(sum(r['debit'] for r in chunk)), 7.5, 'right')
        return y - 12
    spec = dict(cols=[('date', 40, 'left'), ('mode', 95, 'left'), ('narration', 150, 'left'),
                      ('credit', 410, 'right'), ('debit', 480, 'right'), ('balance', 556, 'right')],
                header=[[('DATE', 40, 'left'), ('MODE', 95, 'left'), ('PARTICULARS', 150, 'left'),
                         ('DEPOSITS', 410, 'right'), ('WITHDRAWALS', 480, 'right'), ('BALANCE', 556, 'right')]],
                wrap=(36, 'chars'), date=lambda iso: [dmy(iso, '-')], amount=indian, balance=indian,
                extra=lambda r, i: {'mode': 'UPI' if i % 4 else 'NEFT'},
                top_block=top_block('ICICI Bank Limited', 'ICIC0001234'), before_rows=before, after_rows=after,
                footer=page_footer, rows_per_page=11)
    mode = render(spec, rows, os.path.join(OUT, 'icici-old.pdf'))
    statement('icici-old', rows, opening, mode)


def make_icici_new(seed=15):
    rng = random.Random(seed)
    opening = 9050.75
    rows = transactions(33, rng, 'icici', start=date(2026, 5, 3), opening=opening)
    spec = dict(size=landscape(A4),
                cols=[('sno', 40, 'left'), ('vdate', 75, 'left'), ('date', 135, 'left'), ('ref', 200, 'left'), ('narration', 270, 'left'),
                      ('debit', 640, 'right'), ('credit', 715, 'right'), ('balance', 790, 'right')],
                header=[[('S No.', 40, 'left'), ('Value Date', 75, 'left'), ('Transaction Date', 135, 'left'), ('Cheque Number', 200, 'left'),
                         ('Transaction Remarks', 270, 'left'), ('Withdrawal Amount', 640, 'right'), ('Deposit Amount', 715, 'right'), ('Balance', 790, 'right')],
                        [('(INR )', 640, 'right'), ('(INR )', 715, 'right'), ('(INR )', 790, 'right')]],
                header_gap=9,
                wrap=(46, 'chars'), date=lambda iso: [dmy(iso, '/')], amount=indian, balance=indian,
                extra=lambda r, i: {'sno': str(i + 1), 'vdate': dmy(r['date'], '/')},
                top_block=top_block('ICICI Bank', 'ICIC0004321'), footer=page_footer, rows_per_page=12,
                header_every_page=False)
    mode = render(spec, rows, os.path.join(OUT, 'icici-new.pdf'))
    statement('icici-new', rows, opening, mode)


def make_icici_like(seed=28):
    """A detailed ICICI-style statement with its mix of NEFT/RTGS/INFT/IMPS/UPI/TRFR/CLG narrations: the input of the
    committed synthetic golden (tests/golden-synthetic/icici-like.*)."""
    rng = random.Random(seed)
    opening = 295615.36
    rows = transactions(40, rng, 'icicimix', start=date(2026, 6, 1), opening=opening, big=True)
    spec = dict(size=landscape(A4),
                cols=[('sno', 40, 'left'), ('vdate', 75, 'left'), ('date', 135, 'left'), ('ref', 200, 'left'), ('narration', 270, 'left'),
                      ('debit', 640, 'right'), ('credit', 715, 'right'), ('balance', 790, 'right')],
                header=[[('S No.', 40, 'left'), ('Value Date', 75, 'left'), ('Transaction Date', 135, 'left'), ('Cheque Number', 200, 'left'),
                         ('Transaction Remarks', 270, 'left'), ('Withdrawal Amount', 640, 'right'), ('Deposit Amount', 715, 'right'), ('Balance', 790, 'right')],
                        [('(INR )', 640, 'right'), ('(INR )', 715, 'right'), ('(INR )', 790, 'right')]],
                header_gap=9,
                wrap=(46, 'words'), date=lambda iso: [dmy(iso, '/')], amount=indian, balance=indian,
                extra=lambda r, i: {'sno': str(i + 1), 'vdate': dmy(r['date'], '/')},
                top_block=top_block('ICICI Bank', 'ICIC0004321'), footer=page_footer, rows_per_page=14,
                header_every_page=False)
    mode = render(spec, rows, os.path.join(OUT, 'icici-like.pdf'))
    statement('icici-like', rows, opening, mode)


def make_axis(seed=16):
    rng = random.Random(seed)
    opening = 30500.00
    rows = transactions(31, rng, 'axis', start=date(2026, 8, 1), opening=opening)

    def before(doc, y, page, ctx):
        if page == 1:
            doc.text(160, y, 'OPENING BALANCE', 7.5)
            doc.text(500, y, plain(opening), 7.5, 'right')
            return y - 14
        return y

    def after(doc, y, page, ctx, chunk):
        if page == ctx['pages']:
            doc.text(160, y, 'TRANSACTION TOTAL', 7.5, bold=True)
            doc.text(380, y, plain(sum(r['debit'] for r in rows)), 7.5, 'right')
            doc.text(440, y, plain(sum(r['credit'] for r in rows)), 7.5, 'right')
            y -= 12
            doc.text(160, y, 'CLOSING BALANCE', 7.5, bold=True)
            doc.text(500, y, plain(rows[-1]['balance']), 7.5, 'right')
        return y
    spec = dict(cols=[('date', 40, 'left'), ('ref', 100, 'left'), ('narration', 160, 'left'),
                      ('debit', 380, 'right'), ('credit', 440, 'right'), ('balance', 500, 'right'), ('br', 520, 'left')],
                header=[[('Tran Date', 40, 'left'), ('Chq No', 100, 'left'), ('Particulars', 160, 'left'),
                         ('Debit', 380, 'right'), ('Credit', 440, 'right'), ('Balance', 500, 'right'), ('Init. Br', 520, 'left')]],
                wrap=(32, 'chars'), date=lambda iso: [dmy(iso, '-')], amount=plain, balance=plain,
                extra=lambda r, i: {'br': str(100 + i % 7)},
                top_block=top_block('AXIS BANK', 'UTIB0000123'), before_rows=before, after_rows=after,
                footer=page_footer, rows_per_page=11)
    mode = render(spec, rows, os.path.join(OUT, 'axis.pdf'))
    statement('axis', rows, opening, mode)


def make_union(seed=17):
    rng = random.Random(seed)
    opening = 12000.00
    rows = transactions(30, rng, 'union', start=date(2026, 3, 1), opening=opening)
    spec = dict(cols=[('sno', 40, 'left'), ('date', 70, 'left'), ('ref', 125, 'left'), ('narration', 185, 'left'),
                      ('amount', 470, 'right'), ('balance', 556, 'right')],
                header=[[('S.No', 40, 'left'), ('Date', 70, 'left'), ('Transaction Id', 125, 'left'), ('Remarks', 185, 'left'),
                         ('Amount(Rs.)', 470, 'right'), ('Balance(Rs.)', 556, 'right')]],
                wrap=(40, 'chars'), date=lambda iso: [dmy(iso, '/')], newest_first=True,
                single=lambda r: (indian(r['debit'] or r['credit']) + (' (Dr)' if r['debit'] else ' (Cr)'), None),
                amount=indian, balance=lambda v: indian(v) + ' (Cr)',
                extra=lambda r, i: {'sno': str(i + 1), 'ref': 'S' + digits(rng, 8)},
                top_block=top_block('Union Bank of India', 'UBIN0531234'), footer=page_footer, rows_per_page=12)
    mode = render(spec, rows, os.path.join(OUT, 'union.pdf'))
    statement('union', rows, round(rows[0]['balance'] + rows[0]['debit'] - rows[0]['credit'], 2), mode)


def make_pnb(seed=18):
    rng = random.Random(seed)
    opening = 3000.00
    rows = transactions(30, rng, 'pnb', start=date(2026, 2, 1), opening=opening, overdraft=True)
    spec = dict(cols=[('date', 40, 'left'), ('narration', 95, 'left'), ('ref', 300, 'left'),
                      ('amount', 440, 'right'), ('drcr', 460, 'left'), ('balance', 556, 'right')],
                header=[[('Date', 40, 'left'), ('Remarks', 95, 'left'), ('Instrument ID', 300, 'left'),
                         ('Amount', 440, 'right'), ('Type', 460, 'left'), ('Balance', 556, 'right')]],
                wrap=(36, 'chars'), date=lambda iso: [dmy(iso, '/')], newest_first=True,
                single=lambda r: (indian(r['debit'] or r['credit']), 'DR' if r['debit'] else 'CR'),
                amount=indian, balance=indian,
                top_block=top_block('Punjab National Bank', 'PUNB0123400'), footer=page_footer, rows_per_page=12)
    mode = render(spec, rows, os.path.join(OUT, 'pnb.pdf'))
    statement('pnb', rows, round(rows[0]['balance'] + rows[0]['debit'] - rows[0]['credit'], 2), mode)


def make_idbi(seed=19):
    rng = random.Random(seed)
    opening = 52000.00
    rows = transactions(30, rng, 'kotak', start=date(2024, 6, 1), opening=opening)
    times = {}
    spec = dict(size=landscape(A4),
                cols=[('sno', 36, 'left'), ('date', 60, 'left'), ('vdate', 165, 'left'), ('ref', 215, 'left'), ('narration', 270, 'left'),
                      ('drcr', 500, 'left'), ('ccy', 535, 'left'), ('amount', 650, 'right'), ('balance', 780, 'right')],
                header=[[('Srl', 36, 'left'), ('Txn Date', 60, 'left'), ('Value Date', 165, 'left'), ('Cheque No', 215, 'left'), ('Description', 270, 'left'),
                         ('CR/DR', 500, 'left'), ('CCY', 535, 'left'), ('Amount (INR)', 650, 'right'), ('Balance (INR)', 780, 'right')]],
                wrap=(40, 'chars'), newest_first=True,
                date=lambda iso: [dmy(iso, '/') + ' %02d:%02d:%02d %s' % (rng.randint(1, 12), rng.randint(0, 59), rng.randint(0, 59), rng.choice(['AM', 'PM']))],
                single=lambda r: (indian(r['debit'] or r['credit']), 'Dr.' if r['debit'] else 'Cr.'),
                amount=indian, balance=indian,
                extra=lambda r, i: {'sno': str(i + 1), 'vdate': dmy(r['date'], '/'), 'ccy': 'INR'},
                top_block=top_block('IDBI BANK', 'IBKL0000123'), footer=page_footer, rows_per_page=12)
    mode = render(spec, rows, os.path.join(OUT, 'idbi.pdf'))
    statement('idbi', rows, round(rows[0]['balance'] + rows[0]['debit'] - rows[0]['credit'], 2), mode)


def make_bob(seed=20):
    rng = random.Random(seed)
    opening = 22000.00
    rows = transactions(32, rng, 'kotak', start=date(2026, 1, 5), opening=opening)

    def before(doc, y, page, ctx):
        if page == 1:
            doc.text(40, y, dmy('2026-01-05', '-'), 7.5)
            doc.text(95, y, 'B/F', 7.5)
            doc.text(556, y, indian(opening), 7.5, 'right')
            return y - 14
        return y

    def after(doc, y, page, ctx, chunk):
        doc.text(95, y, 'Page Total', 7.5, bold=True)
        doc.text(410, y, indian(sum(r['debit'] for r in chunk)), 7.5, 'right')
        doc.text(480, y, indian(sum(r['credit'] for r in chunk)), 7.5, 'right')
        if page == ctx['pages']:
            y -= 12
            doc.text(95, y, 'Grand Total', 7.5, bold=True)
            doc.text(410, y, indian(sum(r['debit'] for r in rows)), 7.5, 'right')
            doc.text(480, y, indian(sum(r['credit'] for r in rows)), 7.5, 'right')
        return y
    spec = dict(cols=[('date', 40, 'left'), ('narration', 95, 'left'), ('ref', 300, 'left'),
                      ('debit', 410, 'right'), ('credit', 480, 'right'), ('balance', 556, 'right')],
                header=[[('DATE', 40, 'left'), ('PARTICULARS', 95, 'left'), ('CHQ.NO.', 300, 'left'),
                         ('WITHDRAWALS', 410, 'right'), ('DEPOSITS', 480, 'right'), ('BALANCE', 556, 'right')]],
                wrap=(36, 'chars'), date=lambda iso: [dmy(iso, '-')], amount=indian, balance=indian,
                top_block=top_block('Bank of Baroda', 'BARB0BRANCH', ['Branch : MAIN ROAD']), top_every_page=True,
                before_rows=before, after_rows=after, footer=page_footer, rows_per_page=11)
    mode = render(spec, rows, os.path.join(OUT, 'bob.pdf'))
    statement('bob', rows, opening, mode)


def make_canara_like(seed=21):
    rng = random.Random(seed)
    opening = 14700.10
    rows = transactions(30, rng, 'canara', start=date(2026, 11, 2), opening=opening)

    def before(doc, y, page, ctx):
        if page == 1:
            doc.text(306, y, 'Opening Balance', 8)
            doc.text(583, y, indian(opening), 8, 'right')
            return y - 16
        return y
    spec = dict(cols=[('date', 27, 'left'), ('narration', 107, 'left'), ('credit', 390, 'right'), ('debit', 490, 'right'), ('balance', 583, 'right')],
                header=[[('Date', 44, 'left'), ('Particulars', 167, 'left'), ('Deposits', 390, 'right'), ('Withdrawals', 490, 'right'), ('Balance', 583, 'right')]],
                wrap=(30, 'chars'), anchor='centre', row_h=12, font=8, chq=True, row_gap=12,
                date=lambda iso: [dmy(iso, '-')], amount=indian, balance=indian,
                top_block=top_block('Canara Bank', 'CNRB0001234'), before_rows=before, footer=page_footer, rows_per_page=8)
    mode = render(spec, rows, os.path.join(OUT, 'canara-like.pdf'))
    statement('canara-like', rows, opening, mode)


def make_centred_mixed(name, seed, row_gap, chq=False):
    """Centred layout where long blocks (4-5 lines) sit next to one-line rows. With a small row_gap the gap between
    rows is barely larger than the line spacing; with row_gap=0 there is no visual gap at all, so only the centring
    tells which row a line belongs to. The nearest-date rule gives the lower lines of a long block to a short row."""
    rng = random.Random(seed)
    opening = 30000.0
    rows = transactions(30, rng, 'canara', start=date(2026, 10, 1), opening=opening)
    for i, r in enumerate(rows):
        if i % 3 == 1:  # a one-line row between long ones
            if r['credit']:
                r['narration'], r['party'] = 'CREDIT INTEREST', '@Interest Received'
            else:
                r['narration'], r['party'] = 'SMS CHARGES FOR QTR %s' % digits(rng, 4), '@Bank Charges'
    spec = dict(cols=[('date', 27, 'left'), ('narration', 107, 'left'), ('credit', 390, 'right'), ('debit', 490, 'right'), ('balance', 583, 'right')],
                header=[[('Date', 44, 'left'), ('Particulars', 167, 'left'), ('Deposits', 390, 'right'), ('Withdrawals', 490, 'right'), ('Balance', 583, 'right')]],
                wrap=(30, 'chars'), anchor='centre', row_h=10, font=8, chq=chq, row_gap=row_gap,
                date=lambda iso: [dmy(iso, '-')], amount=indian, balance=indian,
                top_block=top_block('Sample Bank', 'CNRB0004321'), footer=page_footer, rows_per_page=10,
                before_rows=lambda doc, y, page, ctx: (doc.text(306, y, 'Opening Balance', 8), doc.text(583, y, indian(opening), 8, 'right'), y - 16)[2] if page == 1 else y)
    mode = render(spec, rows, os.path.join(OUT, name + '.pdf'))
    statement(name, rows, opening, mode)


def make_federal_like(seed=22):
    """3-line header, dates split over two lines, value date with the time under it, right-aligned narration that wraps
    at spaces, and one row whose date is split across a page break."""
    rng = random.Random(seed)
    opening = 503692.75
    rows = transactions(30, rng, 'federal', start=date(2026, 11, 1), opening=opening, big=True)
    mon = lambda iso: date.fromisoformat(iso).strftime('%d-%b-').upper()
    path = os.path.join(OUT, 'federal-like.pdf')
    doc = Doc(path)
    fs = 7.5
    per = 11
    pages = [rows[i:i + per] for i in range(0, len(rows), per)]
    carry = None  # the year half of a date split over a page break
    for pi, chunk in enumerate(pages):
        page = pi + 1
        y = doc.h - 40
        if page == 1:
            y = top_block('Federal Bank', 'FDRL0001234')(doc, y, page, len(pages))
            doc.text(140, y, 'Statement of Account for the period', 12)
            y -= 30
        # header: "Tran" / "Cheque" above, main line, "Type" / "Details" below
        doc.text(323, y + 4.3, 'Tran', fs, bold=True)
        doc.text(357, y + 4.3, 'Cheque', fs, bold=True)
        for t, x, al in [('Date', 54, 'left'), ('Value Date', 95, 'left'), ('Particulars', 210, 'left'), ('Withdrawals', 441, 'right'), ('Deposits', 480, 'right'), ('Balance', 535, 'right')]:
            doc.text(x, y, t, fs, al, bold=True)
        doc.text(323, y - 4.3, 'Type', fs, bold=True)
        doc.text(358, y - 4.3, 'Details', fs, bold=True)
        y -= 21
        if carry:
            doc.text(68, y, carry[0], fs)
            doc.text(95, y, carry[1], fs)
            y -= 14
            carry = None
        for ri, r in enumerate(chunk):
            last_on_page = ri == len(chunk) - 1 and page < len(pages)
            nl = [r['narration']] if last_on_page else wrap_words(r['narration'], 30)
            r['_lines'] = nl
            doc.text(55, y, mon(r['date']), fs)
            d = date.fromisoformat(r['date'])
            doc.text(98, y, d.strftime('%d-%b-%y').upper(), fs)
            for i, s in enumerate(nl):
                doc.text(314, y - i * 8.6, s, fs, 'right')
            doc.text(334, y, 'TFR' if ri % 2 else 'CLG', fs)
            if r['debit']:
                doc.text(442, y, plain(r['debit']).rstrip('0').rstrip('.'), fs, 'right')
            if r['credit']:
                doc.text(480, y, plain(r['credit']).rstrip('0').rstrip('.'), fs, 'right')
            doc.text(555, y, plain(r['balance']), fs, 'right')
            tm = '%02d:%02d:%02d %s' % (rng.randint(1, 12), rng.randint(0, 59), rng.randint(0, 59), rng.choice(['AM', 'PM']))
            if last_on_page:
                carry = (str(d.year), tm)
                y -= 8.6
            else:
                doc.text(68, y - 8.6, str(d.year), fs)
                doc.text(94, y - 8.6, tm, fs)
                y -= max(2, len(nl)) * 8.6 + 8
        page_footer(doc, page, len(pages))
        if page < len(pages):
            doc.new_page()
    doc.save()
    # amounts without trailing zeros print as "1300", "8.5": the values are unchanged
    statement('federal-like', rows, opening, 'words', {'holder': 'TEST HOLDER', 'bank': 'Federal Bank'})


def make_one_txn():
    rng = random.Random(30)
    rows = transactions(1, rng, 'kotak', opening=5000.0)
    make_kotak_like('one-transaction', 30, rows=rows, opening=5000.0)


def make_wrap4():
    rng = random.Random(31)
    rows = transactions(28, rng, 'kotak', opening=8000.0)
    rows[5]['narration'] = 'UPI/%s/SBIN/%s/PAYMENT FOR INVOICE NUMBER 2026 11 0457 AND FREIGHT ADVANCE' % ('ANITA SHARMA', digits(rng, 12))
    rows[5]['party'] = 'ANITA SHARMA'
    make_kotak_like('wrap-4-lines', 31, rows=rows, opening=8000.0, wrap=26)
    assert len(rows[5]['_lines']) >= 4


def make_mapping_fixtures(seed=40):
    """For the mapping-screen UI test: a PDF and a CSV whose column names the synonym table does not know
    ("When", "Info", "Out", "In", "Left"), so nothing is read until the user maps the columns. Not part of
    expected.json; their own expected-mapping.json holds the rows."""
    import csv
    rng = random.Random(seed)
    opening = 12000.0
    rows = transactions(26, rng, 'kotak', start=date(2026, 6, 1), opening=opening)
    spec = dict(cols=[('date', 40, 'left'), ('narration', 110, 'left'), ('debit', 400, 'right'), ('credit', 470, 'right'), ('balance', 550, 'right')],
                header=[[('When', 40, 'left'), ('Info', 110, 'left'), ('Out', 400, 'right'), ('In', 470, 'right'), ('Left', 550, 'right')]],
                wrap=(60, 'chars'), date=lambda iso: [dmy(iso)], amount=indian, balance=indian,
                top_block=top_block('Sample Bank', 'UTIB0001234'), footer=page_footer, rows_per_page=13,
                before_rows=lambda doc, y, page, ctx: (doc.text(110, y, 'Opening Balance', 7.5), doc.text(550, y, indian(opening), 7.5, 'right'), y - 12)[2] if page == 1 else y)
    render(spec, rows, os.path.join(OUT, 'mapping-unknown.pdf'))
    with open(os.path.join(OUT, 'mapping-unknown.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['Sample Bank statement'])
        w.writerow([])
        w.writerow(['When', 'Info', 'Out', 'In', 'Left'])
        w.writerow(['', 'Opening Balance', '', '', plain(opening)])
        for r in rows:
            w.writerow([dmy(r['date']), r['narration'], plain(r['debit']) if r['debit'] else '', plain(r['credit']) if r['credit'] else '', plain(r['balance'])])
    # A statement the reader cannot decide alone: every day and month is 12 or less and both orders run forward
    # over about the same span (1 Feb, 2 Mar, 3 Apr... or 2 Jan, 3 Feb, 4 Mar...), so it must ask "day or month
    # first?" in Adjust reading. Printed day first.
    amb = transactions(22, random.Random(seed + 1), 'kotak', start=date(2026, 2, 1), opening=opening)
    days = [(d, d + 1) for d in range(1, 12)]
    for i, r in enumerate(amb):
        d, m = days[i * len(days) // len(amb)]
        r['date'] = date(2026, m, d).isoformat()
    bal = opening
    for r in amb:
        bal = round(bal - r['debit'] + r['credit'], 2)
        r['balance'] = bal
    render(spec, amb, os.path.join(OUT, 'mapping-ambiguous.pdf'))
    with open(os.path.join(OUT, 'expected-mapping.json'), 'w', encoding='utf-8') as f:
        json.dump({'opening': opening, 'closing': rows[-1]['balance'], 'rows': len(rows), 'csvHeaderRow': 2,
                   'columns': {'When': 'date', 'Info': 'narration', 'Out': 'debit', 'In': 'credit', 'Left': 'balance'},
                   'ambiguous': {'rows': len(amb), 'opening': opening, 'closing': amb[-1]['balance'], 'first': amb[0]['date']}}, f, indent=1)


# ---------------------------------------------------------------- spreadsheets
def write_tables(base, rows, opening, kind):
    """kind: stars (HDFC-like with a **** row), merged (2-row merged header), serial (Excel serial dates), drcr (Dr/Cr suffix amounts)."""
    import csv
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    ws.title = 'Statement'
    head_rows, data = [], []
    serial = lambda iso: (date.fromisoformat(iso) - date(1899, 12, 30)).days
    if kind == 'stars':
        head_rows = [['HDFC BANK Ltd.'], ['Account No : XXXXXXXX1234'], [],
                     ['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance'],
                     ['********', '**********', '**********', '********', '**********', '**********', '**********']]
        data = [[dmy(r['date'], '/', yy=True), r['narration'], '', dmy(r['date'], '/', yy=True), indian(r['debit']) if r['debit'] else '', indian(r['credit']) if r['credit'] else '', indian(r['balance'])] for r in rows]
    elif kind == 'merged':
        head_rows = [['Axis Bank'], [], ['Tran Date', 'Particulars', 'Chq No', 'Amount', '', 'Balance'], ['', '', '', 'Withdrawal', 'Deposit', '']]
        data = [[dmy(r['date'], '-'), r['narration'], '', r['debit'] or '', r['credit'] or '', r['balance']] for r in rows]
    elif kind == 'serial':
        head_rows = [['ICICI Bank'], ['Transaction Date', 'Transaction Remarks', 'Withdrawal Amount (INR )', 'Deposit Amount (INR )', 'Balance (INR )']]
        data = [[serial(r['date']), r['narration'], r['debit'] or '', r['credit'] or '', r['balance']] for r in rows]
    elif kind == 'drcr':
        head_rows = [['Union Bank of India'], ['Date', 'Remarks', 'Amount(Rs.)', 'Balance(Rs.)']]
        data = [[dmy(r['date'], '/'), r['narration'], indian(r['debit'] or r['credit']) + (' Dr' if r['debit'] else ' Cr'), indian(r['balance']) + ' Cr'] for r in rows]
    for row in head_rows + data:
        ws.append(row)
    if kind == 'merged':
        ws.merge_cells('D3:E3')
        for col in 'ABCF':
            ws.merge_cells('%s3:%s4' % (col, col))
    wb.save(os.path.join(OUT, base + '.xlsx'))
    with open(os.path.join(OUT, base + '.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        for row in head_rows + data:
            w.writerow(row)
    for ext in ('xlsx', 'csv'):
        exp = {'name': base + '.' + ext, 'file': base + '.' + ext, 'opening': opening, 'closing': rows[-1]['balance'], 'rows': []}
        for r in rows:
            exp['rows'].append({'date': r['date'], 'debit': r['debit'], 'credit': r['credit'], 'balance': r['balance'], 'narration': norm(r['narration']), 'party': r['party']})
        STATEMENTS.append(exp)


def make_tables():
    rng = random.Random(40)
    write_tables('table-stars', transactions(30, rng, 'hdfc', opening=41250.0), 41250.0, 'stars')
    rows = transactions(30, rng, 'axis', opening=30500.0)
    write_tables('table-merged', rows, round(rows[0]['balance'] + rows[0]['debit'] - rows[0]['credit'], 2), 'merged')
    rows = transactions(30, rng, 'icici', opening=9050.75)
    write_tables('table-serial', rows, round(rows[0]['balance'] + rows[0]['debit'] - rows[0]['credit'], 2), 'serial')
    rows = transactions(30, rng, 'union', opening=12000.0)
    write_tables('table-drcr', rows, round(rows[0]['balance'] + rows[0]['debit'] - rows[0]['credit'], 2), 'drcr')


def make_scanned(seed=50):
    """An image-only PDF (no text layer), like a scanned statement: for the OCR path. Written to scanned.pdf with its
    own expected-scanned.json (OCR output is checked loosely: it always needs a review)."""
    from PIL import Image, ImageDraw, ImageFont
    from reportlab.lib.utils import ImageReader
    rng = random.Random(seed)
    opening = 10000.0
    rows = transactions(8, rng, 'kotak', start=date(2026, 3, 2), opening=opening)
    font = None
    for f in ('arial.ttf', 'DejaVuSans.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf'):
        try:
            font = ImageFont.truetype(f, 26)
            break
        except OSError:
            pass
    scale = 3  # pixels per PDF point
    W, H = int(A4[0] * scale), int(A4[1] * scale)
    img = Image.new('L', (W, H), 255)
    dr = ImageDraw.Draw(img)
    X = {'date': 40, 'narration': 110, 'debit': 380, 'credit': 460, 'balance': 545}
    right = lambda k, y, s: dr.text((X[k] * scale - dr.textlength(s, font=font), y), s, fill=0, font=font)
    y = 60 * scale
    dr.text((40 * scale, y), 'Sample Bank  Statement of Account', fill=0, font=font)
    y += 30 * scale
    for k, lab in [('date', 'Date'), ('narration', 'Narration')]:
        dr.text((X[k] * scale, y), lab, fill=0, font=font)
    for k, lab in [('debit', 'Withdrawal'), ('credit', 'Deposit'), ('balance', 'Balance')]:
        right(k, y, lab)
    y += 18 * scale
    dr.text((X['narration'] * scale, y), 'Opening Balance', fill=0, font=font)
    right('balance', y, indian(opening))
    for r in rows:
        y += 16 * scale
        short = 'UPI/%s' % r['party'] if not r['party'].startswith('@') else r['narration'][:20]
        r['narration'] = short
        dr.text((X['date'] * scale, y), dmy(r['date'], '/'), fill=0, font=font)
        dr.text((X['narration'] * scale, y), short, fill=0, font=font)
        if r['debit']:
            right('debit', y, indian(r['debit']))
        if r['credit']:
            right('credit', y, indian(r['credit']))
        right('balance', y, indian(r['balance']))
    c = canvas.Canvas(os.path.join(OUT, 'scanned.pdf'), pagesize=A4)
    c.drawImage(ImageReader(img), 0, 0, width=A4[0], height=A4[1])
    c.showPage()
    c.save()
    # five scanned pages: OCR progress per page and Cancel (tests/test-ocr.js)
    c = canvas.Canvas(os.path.join(OUT, 'scanned-5.pdf'), pagesize=A4)
    for _ in range(5):
        c.drawImage(ImageReader(img), 0, 0, width=A4[0], height=A4[1])
        c.showPage()
    c.save()
    with open(os.path.join(OUT, 'expected-scanned.json'), 'w', encoding='utf-8') as f:
        json.dump({'file': 'scanned.pdf', 'opening': opening, 'closing': rows[-1]['balance'],
                   'rows': [{'date': r['date'], 'debit': r['debit'], 'credit': r['credit'], 'balance': r['balance']} for r in rows]}, f, indent=1)


if __name__ == '__main__':
    make_sbi_new()
    make_sbi_branch()
    make_hdfc()
    make_icici_old()
    make_icici_new()
    make_icici_like()
    make_axis()
    make_union()
    make_pnb()
    make_idbi()
    make_bob()
    make_canara_like()
    make_federal_like()
    make_centred_mixed('centred-mixed', 26, 3)
    make_centred_mixed('centred-tight', 27, 0)
    make_kotak_like('password-protected', 23, password='test123')
    make_wrap4()
    make_one_txn()
    make_kotak_like('overdraft', 24, opening=2000.0, overdraft=True)
    # 7.6 performance: 60 pages, 3,000 rows
    make_kotak_like('perf-60-pages', 25, n=3000, opening=500000.0, per=50, wrap=46, compact=True)
    # the 5-page budget (tests/test-perf-ui.js)
    make_kotak_like('perf-5-pages', 29, n=60)
    make_tables()
    make_mapping_fixtures()
    make_scanned()
    for s in STATEMENTS:
        s.setdefault('file', s['name'] + '.pdf')
    with open(os.path.join(OUT, 'expected.json'), 'w', encoding='utf-8') as f:
        json.dump({'statements': STATEMENTS}, f, indent=1)
    print('%d statements written to %s' % (len(STATEMENTS), OUT))

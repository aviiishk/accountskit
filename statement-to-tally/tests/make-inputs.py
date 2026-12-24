"""PDF fixtures for the input-format tests (tests/test-inputs.js): landscape pages, text drawn turned by a quarter
or a half turn, a page rotated by its /Rotate entry, a text PDF with a scanned page in the middle, a damaged file,
a 220-page statement and one file holding two accounts. Made-up names and numbers only.

    python tests/make-inputs.py tests/synthetic/inputs
"""
import io
import json
import os
import random
import sys
from datetime import date, timedelta

from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), 'synthetic', 'inputs')
os.makedirs(OUT, exist_ok=True)
PARTIES = ['ACME TRADERS', 'BLUE LOTUS CAFE', 'KIRAN MEHTA', 'NOVA ELECTRICALS', 'DEMO POWER LTD', 'GREEN LEAF AGENCIES', 'POOJA IYER', 'ARJUN BOSE']


def indian(v):
    s = '%.2f' % abs(v)
    i, d = s.split('.')
    if len(i) > 3:
        head, tail = i[:-3], i[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        i = ','.join(parts + [tail])
    return ('-' if v < 0 else '') + i + '.' + d


def rows_for(seed, n, opening, start=date(2026, 4, 1)):
    rng = random.Random(seed)
    bal, d, out = opening, start, []
    for i in range(n):
        d += timedelta(days=rng.choice([0, 0, 1, 1, 2]))
        credit = rng.random() < 0.4
        amt = round(rng.uniform(50, 9000), 2)
        if not credit and amt > bal + 50000:
            credit = True
        bal = round(bal + (amt if credit else -amt), 2)
        p = rng.choice(PARTIES)
        out.append({'date': d.isoformat(), 'narration': ('NEFT/%s/%06d' if credit else 'UPI/%s/%06d') % (p, rng.randint(0, 999999)),
                    'debit': 0 if credit else amt, 'credit': amt if credit else 0, 'balance': bal})
    return out


def dmy(iso):
    y, m, d = iso.split('-')
    return '%s/%s/%s' % (d, m, y)


X = {'date': 40, 'narration': 110, 'debit': 380, 'credit': 460, 'balance': 545}


def table_page(c, rows, top, title='Sample Bank  Statement of Account', account='1234567890123', opening=None, wide=0):
    """One page of the table, drawn from y=top down, in the canvas's current orientation."""
    c.setFont('Helvetica', 9)
    y = top
    c.drawString(40, y, title)
    y -= 14
    c.drawString(40, y, 'A/c No : %s   IFSC : TEST0001234' % account)
    y -= 20
    c.drawString(X['date'], y, 'Date')
    c.drawString(X['narration'], y, 'Narration')
    for k, lab in (('debit', 'Withdrawal'), ('credit', 'Deposit'), ('balance', 'Balance')):
        c.drawRightString(X[k] + wide, y, lab)
    y -= 14
    if opening is not None:
        c.drawString(X['narration'], y, 'Opening Balance')
        c.drawRightString(X['balance'] + wide, y, indian(opening))
        y -= 14
    for r in rows:
        c.drawString(X['date'], y, dmy(r['date']))
        c.drawString(X['narration'], y, r['narration'])
        if r['debit']:
            c.drawRightString(X['debit'] + wide, y, indian(r['debit']))
        if r['credit']:
            c.drawRightString(X['credit'] + wide, y, indian(r['credit']))
        c.drawRightString(X['balance'] + wide, y, indian(r['balance']))
        y -= 14


EXPECT = {}


def expect(name, rows, opening, **extra):
    EXPECT[name] = dict({'opening': opening, 'closing': rows[-1]['balance'], 'rows': rows}, **extra)


def landscape_pdf():
    rows = rows_for(31, 14, 25000.0)
    c = canvas.Canvas(os.path.join(OUT, 'landscape.pdf'), pagesize=landscape(A4))
    table_page(c, rows, landscape(A4)[1] - 50, opening=25000.0, wide=150)
    c.showPage()
    c.save()
    expect('landscape.pdf', rows, 25000.0)


def turned_pdf(name, angle, seed):
    """A landscape table drawn turned on a portrait page (as a scanner or a 'fit to page' print leaves it)."""
    rows = rows_for(seed, 14, 18000.0)
    c = canvas.Canvas(os.path.join(OUT, name), pagesize=A4)
    W, H = A4
    c.saveState()
    if angle == 90:
        c.translate(W, 0)
        c.rotate(90)
    elif angle == 180:
        c.translate(W, H)
        c.rotate(180)
    elif angle == 270:
        c.translate(0, H)
        c.rotate(270)
    top = (W if angle in (90, 270) else H) - 50
    table_page(c, rows, top, opening=18000.0)
    c.restoreState()
    c.showPage()
    c.save()
    expect(name, rows, 18000.0)


def page_rotate_pdf():
    rows = rows_for(34, 14, 9000.0)
    c = canvas.Canvas(os.path.join(OUT, 'page-rotate.pdf'), pagesize=A4)
    c.setPageRotation(90)
    # (reportlab gives the rotated page a landscape media box: draw inside its height)
    table_page(c, rows, A4[0] - 50, opening=9000.0)
    c.showPage()
    c.save()
    expect('page-rotate.pdf', rows, 9000.0)


def mixed_scanned_pdf():
    """Page 2 of 3 is a picture of its rows: those rows are missing from the text."""
    from PIL import Image, ImageDraw
    rows = rows_for(35, 18, 40000.0)
    c = canvas.Canvas(os.path.join(OUT, 'mixed-scanned.pdf'), pagesize=A4)
    table_page(c, rows[:6], A4[1] - 50, opening=40000.0)
    c.showPage()
    img = Image.new('L', (int(A4[0] * 2), int(A4[1] * 2)), 255)
    dr = ImageDraw.Draw(img)
    for i, r in enumerate(rows[6:12]):
        dr.text((80, 200 + i * 40), '%s  %s  %s' % (dmy(r['date']), r['narration'], indian(r['balance'])), fill=0)
    c.drawImage(ImageReader(img), 0, 0, width=A4[0], height=A4[1])
    c.showPage()
    table_page(c, rows[12:], A4[1] - 50)
    c.showPage()
    c.save()
    expect('mixed-scanned.pdf', rows, 40000.0, scannedPages=[2])


def damaged_pdf():
    rng = random.Random(36)
    with open(os.path.join(OUT, 'damaged.pdf'), 'wb') as f:
        f.write(b'%PDF-1.4\n' + bytes(rng.randrange(256) for _ in range(4000)))


def big_pdf():
    rows = rows_for(37, 220 * 20, 500000.0, start=date(2020, 1, 1))
    c = canvas.Canvas(os.path.join(OUT, 'big-220-pages.pdf'), pagesize=A4)
    for p in range(220):
        table_page(c, rows[p * 20:(p + 1) * 20], A4[1] - 50, opening=500000.0 if p == 0 else None)
        c.setFont('Helvetica', 8)
        c.drawString(260, 30, 'Page %d of 220' % (p + 1))
        c.showPage()
    c.save()
    expect('big-220-pages.pdf', rows, 500000.0, pages=220)


def two_accounts_pdf():
    a = rows_for(38, 24, 12000.0)
    b = rows_for(39, 20, 87000.0)
    c = canvas.Canvas(os.path.join(OUT, 'two-accounts.pdf'), pagesize=A4)
    table_page(c, a[:12], A4[1] - 50, account='1234567890123', opening=12000.0)
    c.showPage()
    table_page(c, a[12:], A4[1] - 50, account='1234567890123')
    c.showPage()
    table_page(c, b[:10], A4[1] - 50, account='9876543210456', opening=87000.0)
    c.showPage()
    table_page(c, b[10:], A4[1] - 50, account='9876543210456')
    c.showPage()
    c.save()
    EXPECT['two-accounts.pdf'] = {'accounts': [
        {'last4': '0123', 'opening': 12000.0, 'closing': a[-1]['balance'], 'rows': len(a)},
        {'last4': '0456', 'opening': 87000.0, 'closing': b[-1]['balance'], 'rows': len(b)}]}


if __name__ == '__main__':
    landscape_pdf()
    turned_pdf('turned-90.pdf', 90, 32)
    turned_pdf('turned-180.pdf', 180, 33)
    turned_pdf('turned-270.pdf', 270, 40)
    page_rotate_pdf()
    mixed_scanned_pdf()
    damaged_pdf()
    big_pdf()
    two_accounts_pdf()
    with open(os.path.join(OUT, 'expected.json'), 'w', encoding='utf-8') as f:
        json.dump(EXPECT, f, indent=1)
    print('%d input fixtures written to %s' % (len(EXPECT) + 1, OUT))

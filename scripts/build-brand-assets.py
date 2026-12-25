"""Crops and resizes the official logos in assets/ for the web. Colours and shapes are not changed.
Usage: python scripts/build-brand-assets.py   (needs Pillow)"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

def crop(name):
    im = Image.open(ROOT / 'assets' / f'{name}.png').convert('RGBA')
    # Ignore nearly transparent specks around the artwork.
    return im.crop(im.getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox())

def save(im, path, width=None, square=None):
    if square:
        side = max(im.size)
        box = Image.new('RGBA', (side, side))
        box.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
        im = box.resize((square, square), Image.LANCZOS)
    else:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, optimize=True)
    print(path.relative_to(ROOT), im.size, path.stat().st_size)

logo, icon, mark = crop('AccountsKit Two-Tone Blue Logo'), crop('Glossy Blue AccountsKit Icon'), crop('AccountsKit Blue Abstract A Mark')
for app in ('website', 'app', 'admin'):
    save(logo, ROOT / 'apps' / app / 'public' / 'brand' / 'logo.png', width=440)
    save(icon, ROOT / 'apps' / app / 'app' / 'icon.png', square=96)
    save(icon, ROOT / 'apps' / app / 'app' / 'apple-icon.png', square=180)
save(mark, ROOT / 'apps' / 'website' / 'public' / 'brand' / 'mark.png', width=400)
card = Image.new('RGB', (1200, 630), '#F8FAFC')
big = logo.resize((760, round(logo.height * 760 / logo.width)), Image.LANCZOS)
card.paste(big, ((1200 - 760) // 2, (630 - big.height) // 2), big)
card.save(ROOT / 'apps' / 'website' / 'app' / 'opengraph-image.png', optimize=True)

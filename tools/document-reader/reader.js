/* Reads and shows documents for AccountsKit's own tool pages. It runs on the tools' origin because a PDF or a photo
   comes from strangers: whatever happens in here, the app's page, its session and its API stay out of reach.
   It talks only to the page that contains it, through one message channel, and stores nothing. */
(function () {
  'use strict';
  const MAX_PAGES = 20;
  const MAX_SIDE = 3200; // pixels of the longer side that OCR gets
  const pdfjs = window.pdfjsLib;
  pdfjs.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
  const pagesEl = document.getElementById('pages');

  class ReadError extends Error {
    constructor(code) {
      super(code);
      this.code = code;
    }
  }
  const isPdf = (b) => String.fromCharCode(...b.subarray(0, 5)) === '%PDF-';

  async function openPdf(bytes) {
    try {
      // pdf.js takes the buffer away, so it gets a copy.
      return await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, stopAtErrors: false })
        .promise;
    } catch (e) {
      throw new ReadError(e && e.name === 'PasswordException' ? 'PASSWORD' : 'DAMAGED');
    }
  }
  async function openImage(bytes) {
    try {
      return await createImageBitmap(new Blob([bytes]));
    } catch {
      throw new ReadError('DAMAGED');
    }
  }
  function canvasOf(width, height) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width));
    c.height = Math.max(1, Math.round(height));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    return [c, g];
  }
  async function renderPage(page, scale) {
    const viewport = page.getViewport({ scale });
    const [canvas, canvasContext] = canvasOf(viewport.width, viewport.height);
    // 'print' draws without waiting for animation frames, which a hidden frame does not get.
    await page.render({ canvasContext, viewport, intent: 'print' }).promise;
    return canvas;
  }
  function drawImage(bitmap, scale) {
    const [canvas, g] = canvasOf(bitmap.width * scale, bitmap.height * scale);
    g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  /** Words from the text of a PDF, measured from the top left corner in points. */
  async function textOf(page) {
    const viewport = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    const words = [];
    let last = null;
    for (const item of items) {
      if (!item.str || !item.str.trim() || !item.width) {
        if (item.str) last = null;
        continue;
      }
      const m = pdfjs.Util.transform(viewport.transform, item.transform);
      const h = Math.hypot(m[2], m[3]);
      if (Math.abs(m[1]) > Math.abs(m[0]) * 0.05) continue; // turned text, such as a stamp on the edge
      const width = item.width * viewport.scale;
      const y = m[5] - h * 0.85;
      for (const part of item.str.matchAll(/\S+/g)) {
        const x = m[4] + (width * part.index) / item.str.length;
        const w = (width * part[0].length) / item.str.length;
        // Some programs write a word in pieces; pieces that touch belong together.
        if (
          last &&
          part.index === 0 &&
          Math.abs(last.y - y) < h * 0.2 &&
          Math.abs(x - last.x - last.w) < h * 0.12
        ) {
          last.t += part[0];
          last.w = x + w - last.x;
        } else words.push((last = { t: part[0], x, y, w, h, c: 1 }));
      }
      if (/\s$/.test(item.str)) last = null;
    }
    return { width: viewport.width, height: viewport.height, scanned: false, words };
  }

  /** 1 where the picture is clearly darker than its surroundings, so that shadows on a photo do not count as ink. */
  function inkOf(canvas) {
    const { width: w, height: h } = canvas;
    const { data } = canvas.getContext('2d').getImageData(0, 0, w, h);
    const grey = new Uint8Array(w * h);
    for (let i = 0; i < grey.length; i++)
      grey[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 151 + data[i * 4 + 2] * 28) >> 8;
    const size = Math.max(16, Math.round(w / 40));
    const [cw, ch] = [Math.ceil(w / size), Math.ceil(h / size)];
    const light = new Uint8Array(cw * ch); // the paper: the brightest tenth of each tile
    const seen = new Uint32Array(256);
    for (let ty = 0; ty < ch; ty++)
      for (let tx = 0; tx < cw; tx++) {
        seen.fill(0);
        let n = 0;
        for (let y = ty * size; y < Math.min(h, (ty + 1) * size); y += 2)
          for (let x = tx * size; x < Math.min(w, (tx + 1) * size); x += 2) {
            seen[grey[y * w + x]]++;
            n++;
          }
        let v = 255;
        for (let left = n * 0.1; v > 0 && (left -= seen[v]) > 0; v--);
        light[ty * cw + tx] = v;
      }
    const ink = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const paper = light[((y / size) | 0) * cw + ((x / size) | 0)];
        ink[y * w + x] = grey[y * w + x] < paper * 0.8 ? 1 : 0;
      }
    return ink;
  }
  /** How far the lines of text are turned, in degrees. Straight lines give the sharpest change from row to row. */
  function tiltOf(canvas) {
    const scale = Math.min(1, 900 / canvas.width);
    const [small, g] = canvasOf(canvas.width * scale, canvas.height * scale);
    g.drawImage(canvas, 0, 0, small.width, small.height);
    const { width: w, height: h } = small;
    const ink = inkOf(small);
    const points = [];
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) if (ink[y * w + x]) points.push(x, y);
    const score = (degrees) => {
      const t = Math.tan((degrees * Math.PI) / 180);
      const rows = new Float64Array(h + 200);
      for (let i = 0; i < points.length; i += 2) rows[Math.round(points[i + 1] - points[i] * t) + 100]++;
      let sum = 0;
      for (let i = 1; i < rows.length; i++) sum += (rows[i] - rows[i - 1]) ** 2;
      return sum;
    };
    const best = (from, to, step) => {
      let [top, at] = [-1, 0];
      for (let d = from; d <= to + 1e-9; d += step) {
        const s = score(d);
        if (s > top) [top, at] = [s, d];
      }
      return at;
    };
    const rough = best(-5, 5, 0.25);
    return best(rough - 0.2, rough + 0.2, 0.05);
  }
  /** The rules of a table confuse OCR more than anything else. Long straight strokes become paper; letters stay. */
  function removeRules(canvas) {
    const { width: w, height: h } = canvas;
    const ink = inkOf(canvas);
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    const wide = Math.round(w / 18);
    const high = Math.round(w / 30);
    const across = [];
    const down = [];
    for (let y = 0; y < h; y++)
      for (let x = 0, start = 0, gap = 0; x <= w; x++) {
        if (x < w && ink[y * w + x]) gap = 0;
        else if (x === w || ++gap > 2) {
          if (x - gap - start >= wide) across.push([start, y, x - gap - start]);
          start = x + 1;
          gap = 0;
        }
      }
    for (let x = 0; x < w; x++)
      for (let y = 0, start = 0, gap = 0; y <= h; y++) {
        if (y < h && ink[y * w + x]) gap = 0;
        else if (y === h || ++gap > 2) {
          if (y - gap - start >= high) down.push([x, start, y - gap - start]);
          start = y + 1;
          gap = 0;
        }
      }
    for (const [x, y, length] of across) g.fillRect(x - 2, y - 1, length + 4, 3);
    for (const [x, y, length] of down) g.fillRect(x - 1, y - 2, 3, length + 4);
  }
  /** A straight copy without rules, and the way back to the place on the original. */
  function prepare(original) {
    const tilt = tiltOf(original);
    const turn = (-tilt * Math.PI) / 180;
    const [cx, cy] = [original.width / 2, original.height / 2];
    const [canvas, g] = canvasOf(original.width, original.height);
    g.translate(cx, cy);
    g.rotate(turn);
    g.drawImage(original, -cx, -cy);
    g.resetTransform();
    removeRules(canvas);
    const back = (x, y) => [
      cx + (x - cx) * Math.cos(turn) + (y - cy) * Math.sin(turn),
      cy - (x - cx) * Math.sin(turn) + (y - cy) * Math.cos(turn),
    ];
    return { canvas, back };
  }

  let ocr = null;
  async function recognise(original) {
    ocr ??= window.Tesseract.createWorker('eng', 1, {
      workerPath: 'lib/tesseract/worker.min.js',
      corePath: 'lib/tesseract/',
      langPath: 'lib/tesseract/',
      workerBlobURL: false,
      gzip: true,
    });
    let worker;
    try {
      worker = await ocr;
    } catch {
      ocr = null;
      throw new ReadError('OCR_FAILED');
    }
    const { canvas, back } = prepare(original);
    await worker.setParameters({
      tessedit_pageseg_mode: '11', // text in no particular order: an invoice has no columns of prose
      user_defined_dpi: '300',
    });
    const { data } = await worker.recognize(canvas);
    return {
      width: canvas.width,
      height: canvas.height,
      scanned: true,
      words: data.words
        .filter((w) => w.text.trim() && w.confidence > 20)
        .map(({ text, confidence, bbox }) => {
          const [w, h] = [bbox.x1 - bbox.x0, bbox.y1 - bbox.y0];
          const [x, y] = back(bbox.x0 + w / 2, bbox.y0 + h / 2);
          // Rows are found on the straight copy; `at` is where the word stands on the original.
          return {
            t: text.trim(),
            x: bbox.x0,
            y: bbox.y0,
            w,
            h,
            c: confidence / 100,
            at: [x - w / 2, y - h / 2],
          };
        }),
    };
  }
  const scaleFor = (width, height, wanted) => Math.min(wanted, MAX_SIDE / Math.max(width, height));

  async function read(bytes, say) {
    if (!isPdf(bytes)) {
      const bitmap = await openImage(bytes);
      say('Reading the picture');
      // Small photos are enlarged: the OCR engine wants letters about 30 pixels high.
      const wanted = Math.max(1, 2200 / Math.max(bitmap.width, bitmap.height));
      return [await recognise(drawImage(bitmap, scaleFor(bitmap.width, bitmap.height, wanted)))];
    }
    const pdf = await openPdf(bytes);
    try {
      if (pdf.numPages > MAX_PAGES) throw new ReadError('TOO_MANY_PAGES');
      const pages = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        let text = await textOf(page);
        if (text.words.reduce((sum, w) => sum + w.t.length, 0) < 40) {
          say(
            pdf.numPages > 1 ? `Reading page ${n} of ${pdf.numPages} with OCR` : 'Reading the scan with OCR',
          );
          const v = page.getViewport({ scale: 1 });
          text = await recognise(await renderPage(page, scaleFor(v.width, v.height, 300 / 72)));
        }
        pages.push(text);
        page.cleanup();
      }
      return pages;
    } finally {
      void pdf.destroy();
    }
  }

  let shown = 0;
  async function show(bytes) {
    const turn = ++shown;
    const canvases = [];
    if (isPdf(bytes)) {
      const pdf = await openPdf(bytes);
      for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
        const page = await pdf.getPage(n);
        canvases.push(await renderPage(page, scaleFor(...page.view.slice(2), 2)));
      }
      void pdf.destroy();
    } else {
      const bitmap = await openImage(bytes);
      canvases.push(drawImage(bitmap, scaleFor(bitmap.width, bitmap.height, 1)));
    }
    if (turn !== shown) return;
    pagesEl.replaceChildren(
      ...canvases.map((canvas, n) => {
        const box = document.createElement('div');
        box.className = 'page';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Page ${n + 1}`);
        box.append(canvas);
        return box;
      }),
    );
    zoom(1);
  }
  const zoom = (factor) => {
    for (const p of pagesEl.children) p.style.width = `${factor * 100}%`;
    pagesEl.style.width = factor > 1 ? `calc(${factor * 100}% - 24px)` : '';
    if (factor > 1) for (const p of pagesEl.children) p.style.width = '100%';
  };
  function highlight(field) {
    document.querySelector('.mark')?.remove();
    const page = field && pagesEl.children[field.page];
    if (!page) return;
    const mark = document.createElement('div');
    mark.className = 'mark';
    const [x, y, w, h] = field.box;
    const pad = 0.006;
    mark.style.cssText = `left:${(x - pad) * 100}%;top:${(y - pad) * 100}%;width:${(w + 2 * pad) * 100}%;height:${(h + 2 * pad) * 100}%`;
    page.append(mark);
    mark.scrollIntoView({
      block: 'center',
      inline: 'center',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }

  // The page that contains this one opens the channel. The server lets only the app's own pages contain it.
  addEventListener('message', (e) => {
    if (e.source !== parent || e.data !== 'accountskit:reader' || !e.ports[0]) return;
    const port = e.ports[0];
    port.onmessage = async ({ data }) => {
      const { id, type, bytes } = data;
      try {
        let result = null;
        if (type === 'read') result = await read(bytes, (text) => port.postMessage({ id, progress: text }));
        else if (type === 'show') await show(bytes);
        else if (type === 'highlight') highlight(data.field);
        else if (type === 'zoom') zoom(data.factor);
        port.postMessage({ id, result });
      } catch (e) {
        port.postMessage({ id, error: e instanceof ReadError ? e.code : 'FAILED' });
      }
    };
    port.postMessage({ ready: true });
  });
})();

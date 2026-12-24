// Headless Chrome for the UI tests and the XML goldens. Uses an installed Chrome/Chromium
// (puppeteer-core downloads nothing). Set CHROME_PATH to override.
const fs = require('fs');
const path = require('path');
const os = require('os');

function findChrome() {
  const env = process.env.CHROME_PATH;
  if (env && fs.existsSync(env)) return env;
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const cands = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    path.join(local, 'Google/Chrome/Application/chrome.exe'),
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ];
  // Playwright's Chromium, if installed.
  const pw = path.join(local, 'ms-playwright');
  if (fs.existsSync(pw)) {
    for (const d of fs.readdirSync(pw).filter(d => /^chromium-\d+$/.test(d)).sort().reverse()) {
      cands.push(path.join(pw, d, 'chrome-win', 'chrome.exe'), path.join(pw, d, 'chrome-win64', 'chrome.exe'));
    }
  }
  return cands.find(p => fs.existsSync(p)) || null;
}

async function launch() {
  let puppeteer;
  try { puppeteer = require('puppeteer-core'); } catch (e) { return null; }
  const executablePath = findChrome();
  if (!executablePath) return null;
  return puppeteer.launch({ executablePath, headless: true, args: ['--allow-file-access-from-files', '--no-first-run', '--disable-gpu'] });
}

// Capture every download the page starts (anchor with a download attribute) as text.
const CAPTURE = () => {
  window.__dl = [];
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && this.href.startsWith('blob:')) {
      const name = this.download;
      window.__dl.push(fetch(this.href).then(r => r.text()).then(text => ({ name, text })));
      return;
    }
    return click.call(this);
  };
};

const fileUrl = p => 'file:///' + path.resolve(p).replace(/\\/g, '/').replace(/ /g, '%20');

module.exports = { findChrome, launch, CAPTURE, fileUrl };

/* Tally XML (two-step: ledgers file, vouchers file), voucher GUIDs and CSV. Browser (window.STT.tallyXml) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./normalise.js'), require('./tally-import.js'));
  else (root.STT = root.STT || {}).tallyXml = factory(root.STT.normalise, root.STT.tallyImport);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (N, T) {
  'use strict';
  const { norm } = N;
  const { nameKey } = T;

  // ---------- Tally XML ----------
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/[<]/g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const ymd = d => d.replace(/-/g, '');
  const money = n => (Math.round(n * 100) / 100).toFixed(2);

  // Groups whose ledgers make a Contra voucher with the bank.
  const CONTRA_GROUPS = /^(cash-in-hand|bank accounts|bank od a\/c|bank occ a\/c)$/i;

  function ledgerXml(name, parent, extra = '') {
    return `<TALLYMESSAGE xmlns:UDF="TallyUDF">
<LEDGER NAME="${esc(name)}" ACTION="Create">
<NAME.LIST><NAME>${esc(name)}<\/NAME><\/NAME.LIST>
<PARENT>${esc(parent)}<\/PARENT>
<ISBILLWISEON>No<\/ISBILLWISEON>
<ISCOSTCENTRESON>No<\/ISCOSTCENTRESON>
<AFFECTSSTOCK>No<\/AFFECTSSTOCK>
<ISDELETED>No<\/ISDELETED>${extra}
<\/LEDGER>
<\/TALLYMESSAGE>`;
  }

  // rows: [{date, narration, ref, debit, credit, ledger, vtype?}]
  // opts: {bankLedger, company, ledgers: {name: group}, createBankLedger, bankGroup, holder, from, to, vtypeNames, skipMasters,
  //        part: 'all' (one file) | 'masters' (Step 1: ledgers only, All Masters) | 'vouchers' (Step 2: vouchers only, Vouchers)}
  // buildTallyXml returns the XML; buildParts returns {xml, masters, vouchers} (how many of each it holds).
  function buildTallyXml(rows, opts) {
    return buildParts(rows, opts).xml;
  }
  function buildParts(rows, opts) {
    const bank = opts.bankLedger;
    const part = opts.part || 'all';
    const vt = Object.assign({ Payment: 'Payment', Receipt: 'Receipt', Contra: 'Contra' }, opts.vtypeNames || {});
    const list = rows.filter(r => r.vtype !== 'Skip' && (!opts.from || r.date >= opts.from) && (!opts.to || r.date <= opts.to) && (r.debit || r.credit));
    const used = {};
    for (const r of list) { const l = r.ledger || 'Suspense'; used[l] = (opts.ledgers && opts.ledgers[l]) || 'Suspense A/c'; }
    const masters = [];
    // Ledgers already in Tally are left out entirely, so an import never touches their group or settings.
    const skip = new Set((opts.skipMasters || []).map(nameKey));
    const isSkipped = name => skip.has(nameKey(name));
    if (opts.createBankLedger && !isSkipped(bank)) masters.push(ledgerXml(bank, opts.bankGroup || 'Bank Accounts', opts.holder ? `\n<BANKACCHOLDERNAME>${esc(opts.holder)}<\/BANKACCHOLDERNAME>` : ''));
    for (const [name, group] of Object.entries(used)) if (name !== bank && !isSkipped(name)) masters.push(ledgerXml(name, group));
    // (rows alike in every field the voucher id uses, with no balance to tell them apart: two same-day payments of
    // the same amount to the same party are two vouchers, so the second gets its own id)
    const seenKey = new Map();
    const vouchers = list.map(r => {
      const led = r.ledger || 'Suspense';
      const group = used[led] || '';
      const out = r.debit > 0; // money leaves the bank
      const amt = out ? r.debit : r.credit;
      const type = r.vtype || (CONTRA_GROUPS.test(group) ? 'Contra' : out ? 'Payment' : 'Receipt');
      const vname = vt[type] || type;
      // Tally signs: negative = debit. Payment: other side Dr, bank Cr. Receipt: bank Dr, other Cr.
      const other = out ? -amt : amt, bk = -other;
      const d = ymd(r.date);
      const gk = r.balance == null ? guidKey(opts.account || bank, r) : null;
      const nth = gk == null ? 0 : (seenKey.get(gk) || 0);
      if (gk != null) seenKey.set(gk, nth + 1);
      const guid = voucherGuid(opts.account || bank, r, nth);
      const inst = r.ref ? `\n<INSTRUMENTNUMBER>${esc(r.ref)}<\/INSTRUMENTNUMBER>` : '';
      return `<TALLYMESSAGE xmlns:UDF="TallyUDF">
<VOUCHER REMOTEID="${guid}" VCHTYPE="${esc(vname)}" ACTION="Create" OBJVIEW="Accounting Voucher View">
<GUID>${guid}<\/GUID>
<DATE>${d}<\/DATE>
<EFFECTIVEDATE>${d}<\/EFFECTIVEDATE>
<VOUCHERTYPENAME>${esc(vname)}<\/VOUCHERTYPENAME>
<NARRATION>${esc(r.narration)}<\/NARRATION>
<PARTYLEDGERNAME>${esc(bank)}<\/PARTYLEDGERNAME>
<PERSISTEDVIEW>Accounting Voucher View<\/PERSISTEDVIEW>
<ISINVOICE>No<\/ISINVOICE>
<HASCASHFLOW>Yes<\/HASCASHFLOW>
<ALLLEDGERENTRIES.LIST>
<LEDGERNAME>${esc(led)}<\/LEDGERNAME>
<ISDEEMEDPOSITIVE>${other < 0 ? 'Yes' : 'No'}<\/ISDEEMEDPOSITIVE>
<ISPARTYLEDGER>No<\/ISPARTYLEDGER>
<ISLASTDEEMEDPOSITIVE>${other < 0 ? 'Yes' : 'No'}<\/ISLASTDEEMEDPOSITIVE>
<AMOUNT>${money(other)}<\/AMOUNT>
<\/ALLLEDGERENTRIES.LIST>
<ALLLEDGERENTRIES.LIST>
<LEDGERNAME>${esc(bank)}<\/LEDGERNAME>
<ISDEEMEDPOSITIVE>${bk < 0 ? 'Yes' : 'No'}<\/ISDEEMEDPOSITIVE>
<ISPARTYLEDGER>Yes<\/ISPARTYLEDGER>
<ISLASTDEEMEDPOSITIVE>${bk < 0 ? 'Yes' : 'No'}<\/ISLASTDEEMEDPOSITIVE>
<AMOUNT>${money(bk)}<\/AMOUNT>
<BANKALLOCATIONS.LIST>
<DATE>${d}<\/DATE>
<INSTRUMENTDATE>${d}<\/INSTRUMENTDATE>
<TRANSACTIONTYPE>${esc(opts.txnType || 'Cheque')}<\/TRANSACTIONTYPE>
<PAYMENTFAVOURING>${esc(led)}<\/PAYMENTFAVOURING>${inst}
<STATUS>No<\/STATUS>
<PAYMENTMODE>Transacted<\/PAYMENTMODE>
<BANKPARTYNAME>${esc(led)}<\/BANKPARTYNAME>
<ISCONNECTEDPAYMENT>No<\/ISCONNECTEDPAYMENT>
<AMOUNT>${money(bk)}<\/AMOUNT>
<\/BANKALLOCATIONS.LIST>
<\/ALLLEDGERENTRIES.LIST>
<\/VOUCHER>
<\/TALLYMESSAGE>`;
    });
    const company = opts.company ? `\n<SVCURRENTCOMPANY>${esc(opts.company)}<\/SVCURRENTCOMPANY>` : '';
    const xml = `<ENVELOPE>
<HEADER>
<TALLYREQUEST>Import Data<\/TALLYREQUEST>
<\/HEADER>
<BODY>
<IMPORTDATA>
<REQUESTDESC>
<REPORTNAME>${part === 'vouchers' ? 'Vouchers' : 'All Masters'}<\/REPORTNAME>
<STATICVARIABLES>${company}
<SVOverwriteImpVch>Yes<\/SVOverwriteImpVch>
<\/STATICVARIABLES>
<\/REQUESTDESC>
<REQUESTDATA>
${(part === 'vouchers' ? [] : masters).concat(part === 'masters' ? [] : vouchers).join('\n')}
<\/REQUESTDATA>
<\/IMPORTDATA>
<\/BODY>
<\/ENVELOPE>
`;
    return { xml, masters: part === 'vouchers' ? 0 : masters.length, vouchers: part === 'masters' ? 0 : vouchers.length };
  }

  // Same bank row → same GUID every time, so Tally overwrites instead of duplicating on re-import.
  const guidKey = (account, r) => [String(account || '').toLowerCase(), r.date, norm(r.ref), money(r.debit || 0), money(r.credit || 0), r.balance == null ? '' : money(r.balance), r.ref ? '' : norm(r.narration)].join('|');
  // (nth: the how-manyth row with the same key, for rows without a balance; the first keeps the plain key)
  function voucherGuid(account, r, nth) {
    const key = guidKey(account, r) + (nth ? '#' + nth : '');
    let h1 = 0x811c9dc5, h2 = 0x9747b28c, h3 = 0x01000193, h4 = 0x2545f491;
    for (let i = 0; i < key.length; i++) {
      const c = key.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ c, 2246822507) >>> 0;
      h3 = Math.imul(h3 ^ c, 3266489909) >>> 0; h4 = Math.imul(h4 ^ c, 668265263) >>> 0;
    }
    const x = [h1, h2, h3, h4].map(n => n.toString(16).padStart(8, '0')).join('');
    return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
  }

  function toCsv(rows, extra) {
    const q = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const head = ['Date', 'Narration', 'Chq/Ref No', 'Debit', 'Credit', 'Balance', 'Ledger', 'Voucher type'];
    const lines = [head.join(',')];
    for (const r of rows) {
      const [y, m, d] = r.date.split('-');
      lines.push([`${d}/${m}/${y}`, r.narration, r.ref, r.debit ? money(r.debit) : '', r.credit ? money(r.credit) : '', r.balance == null ? '' : money(r.balance), r.ledger || 'Suspense', r.vtype || (r.debit ? 'Payment' : 'Receipt')].map(q).join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }
  return { esc, ymd, CONTRA_GROUPS, ledgerXml, buildTallyXml, buildParts, voucherGuid, toCsv };
});

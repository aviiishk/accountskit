import { minorToText, sumMinor } from './money.ts';

/** Positive is debit, negative is credit, in paise. */
export interface Entry {
  ledger: string;
  amount: number;
  party?: boolean;
  /** Bill-wise details of a party: what is owed under this bill number. */
  bill?: string;
}
export interface TallyVoucher {
  /** Always the same for the same record, so that a second import replaces the first one instead of adding to it. */
  id: string;
  type: string;
  date: string;
  reference?: string | null;
  narration: string;
  entries: Entry[];
}
export interface TallyLedger {
  name: string;
  group: string;
  billWise?: boolean;
  gstin?: string | null;
  state?: string | null;
}

/** XML 1.0 allows no control characters, not even escaped ones. */
const esc = (s: string) =>
  s

    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
    );
const day = (iso: string) => iso.replaceAll('-', '');
/** Tally writes a debit as a negative amount. */
const amount = (n: number) => minorToText(-n);

const envelope = (
  report: 'All Masters' | 'Vouchers',
  company: string | null,
  messages: string[],
) => `<ENVELOPE>
<HEADER>
<TALLYREQUEST>Import Data</TALLYREQUEST>
</HEADER>
<BODY>
<IMPORTDATA>
<REQUESTDESC>
<REPORTNAME>${report}</REPORTNAME>
<STATICVARIABLES>${company ? `\n<SVCURRENTCOMPANY>${esc(company)}</SVCURRENTCOMPANY>` : ''}
<SVOverwriteImpVch>Yes</SVOverwriteImpVch>
</STATICVARIABLES>
</REQUESTDESC>
<REQUESTDATA>
${messages.join('\n')}
</REQUESTDATA>
</IMPORTDATA>
</BODY>
</ENVELOPE>
`;

export const tallyLedgers = (list: TallyLedger[], company: string | null = null) =>
  envelope(
    'All Masters',
    company,
    list.map(
      (l) => `<TALLYMESSAGE xmlns:UDF="TallyUDF">
<LEDGER NAME="${esc(l.name)}" ACTION="Create">
<NAME.LIST><NAME>${esc(l.name)}</NAME></NAME.LIST>
<PARENT>${esc(l.group)}</PARENT>
<ISBILLWISEON>${l.billWise ? 'Yes' : 'No'}</ISBILLWISEON>
<ISCOSTCENTRESON>No</ISCOSTCENTRESON>
<AFFECTSSTOCK>No</AFFECTSSTOCK>${l.gstin ? `\n<PARTYGSTIN>${esc(l.gstin)}</PARTYGSTIN>` : ''}${l.state ? `\n<LEDSTATENAME>${esc(l.state)}</LEDSTATENAME>` : ''}
</LEDGER>
</TALLYMESSAGE>`,
    ),
  );

export function tallyVouchers(list: TallyVoucher[], company: string | null = null): string {
  return envelope(
    'Vouchers',
    company,
    list.map((v) => {
      if (sumMinor(v.entries.map((e) => e.amount)) !== 0) throw new Error('a voucher does not add up');
      const party = v.entries.find((e) => e.party);
      return `<TALLYMESSAGE xmlns:UDF="TallyUDF">
<VOUCHER REMOTEID="${esc(v.id)}" VCHTYPE="${esc(v.type)}" ACTION="Create" OBJVIEW="Accounting Voucher View">
<GUID>${esc(v.id)}</GUID>
<DATE>${day(v.date)}</DATE>
<EFFECTIVEDATE>${day(v.date)}</EFFECTIVEDATE>
<VOUCHERTYPENAME>${esc(v.type)}</VOUCHERTYPENAME>${v.reference ? `\n<REFERENCE>${esc(v.reference)}</REFERENCE>\n<REFERENCEDATE>${day(v.date)}</REFERENCEDATE>` : ''}
<NARRATION>${esc(v.narration)}</NARRATION>${party ? `\n<PARTYLEDGERNAME>${esc(party.ledger)}</PARTYLEDGERNAME>` : ''}
<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>
<ISINVOICE>No</ISINVOICE>
${v.entries
  .map(
    (e) => `<ALLLEDGERENTRIES.LIST>
<LEDGERNAME>${esc(e.ledger)}</LEDGERNAME>
<ISDEEMEDPOSITIVE>${e.amount > 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
<ISPARTYLEDGER>${e.party ? 'Yes' : 'No'}</ISPARTYLEDGER>
<ISLASTDEEMEDPOSITIVE>${e.amount > 0 ? 'Yes' : 'No'}</ISLASTDEEMEDPOSITIVE>
<AMOUNT>${amount(e.amount)}</AMOUNT>${
      e.bill
        ? `
<BILLALLOCATIONS.LIST>
<NAME>${esc(e.bill)}</NAME>
<BILLTYPE>New Ref</BILLTYPE>
<AMOUNT>${amount(e.amount)}</AMOUNT>
</BILLALLOCATIONS.LIST>`
        : ''
    }
</ALLLEDGERENTRIES.LIST>`,
  )
  .join('\n')}
</VOUCHER>
</TALLYMESSAGE>`;
    }),
  );
}

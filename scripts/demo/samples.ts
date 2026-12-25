/** Made-up documents. Nothing here comes from a real person, company or bank. */
const money = (n: number) =>
  n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A bank statement as CSV whose running balance is right on every row, so Statement to Tally accepts it. */
export function sampleStatement(opening: number, rows: [day: number, narration: string, amount: number][]) {
  let paise = Math.round(opening * 100);
  const lines = rows.map(([day, narration, amount]) => {
    paise += Math.round(amount * 100);
    const [debit, credit] = amount < 0 ? [`"${money(-amount)}"`, ''] : ['', `"${money(amount)}"`];
    return `${String(day).padStart(2, '0')}/11/2026,${narration},${debit},${credit},"${money(paise / 100)}"`;
  });
  return ['Demo Bank (fictional)', 'Date,Narration,Debit,Credit,Balance', ...lines, ''].join('\n');
}
export const TRADING_STATEMENT = sampleStatement(250_000, [
  [2, 'NEFT CR-DEMO000001-SAMPLE RETAIL MART-INV 1041', 84_250],
  [3, 'UPI-RAVI KUMAR-ravi.demo@upi-PACKING MATERIAL', -3_480.5],
  [5, 'NEFT DR-DEMO000002-EXAMPLE WHOLESALE LLP-PO 218', -112_600],
  [7, 'ATM CASH WITHDRAWAL', -10_000],
  [10, 'UPI-ANITA SEN-anita.demo@upi-INV 1044', 18_900],
  [12, 'BANK CHARGES', -118],
  [16, 'IMPS CR-SAMPLE HARDWARE STORES-INV 1046', 46_775.25],
  [20, 'NACH DR-EXAMPLE FINANCE-EMI', -21_340],
  [25, 'SALARY NOVEMBER-DEMO STAFF', -64_000],
  [30, 'INTEREST CREDIT', 612.4],
]);
export const MANUFACTURING_STATEMENT = sampleStatement(1_180_000, [
  [1, 'NEFT CR-DEMO000011-EXAMPLE AUTO PARTS-INV 772', 365_000],
  [4, 'NEFT DR-DEMO000012-SAMPLE STEEL TRADERS-PO 91', -418_250.75],
  [9, 'ELECTRICITY BILL-DEMO POWER BOARD', -58_310],
  [15, 'NEFT CR-DEMO000013-SAMPLE TRACTORS LTD-INV 775', 512_400],
  [28, 'WAGES NOVEMBER-DEMO PLANT', -236_900],
]);
export const SERVICES_LEDGERS = `Ledger,Group,Opening balance,Closing balance
Consulting income,Direct Incomes,0.00,"4,85,000.00 Cr"
Professional fees,Indirect Expenses,0.00,"62,500.00 Dr"
Office rent,Indirect Expenses,0.00,"90,000.00 Dr"
Demo Bank current account,Bank Accounts,"1,10,000.00 Dr","4,42,500.00 Dr"
`;
export const CHECKLIST = `Month-end checklist (sample)
1. Import the bank statement and check that every balance matches.
2. Clear the Suspense ledger.
3. Match vendor invoices with payments.
4. Send the trial balance for review.
`;

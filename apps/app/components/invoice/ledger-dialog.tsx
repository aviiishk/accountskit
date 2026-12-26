'use client';
import type { LedgerSettings } from '@accountskit/accounting';
import { api, useForm } from '@accountskit/auth/client';
import { Alert, Button, Dialog, Input, useToast } from '@accountskit/ui';
import { useInvoiceTool } from './tool';

const FIELDS: [keyof LedgerSettings, string, string?][] = [
  ['purchaseLedger', 'Purchases or expenses', 'Used unless an invoice or a line names another ledger.'],
  ['cgstLedger', 'CGST'],
  ['sgstLedger', 'SGST'],
  ['igstLedger', 'IGST'],
  ['cessLedger', 'Cess'],
  ['roundOffLedger', 'Round-off'],
  ['companyGstin', "Your company's GSTIN", 'Helps to tell you and the supplier apart on an invoice.'],
  ['tallyCompany', 'Company name in Tally', 'Leave it empty to import into the company that is open.'],
];
export function LedgerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { base, settings, reloadSettings, company } = useInvoiceTool();
  const toast = useToast();
  const form = useForm(async (data) => {
    await api('PUT', base.replace(/invoices$/, 'invoice-settings'), Object.fromEntries(data));
    await reloadSettings();
    toast('Ledger names saved');
    onClose();
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ledger names"
      description={`Write them exactly as they are in the books of ${company.name}.`}
    >
      <form method="post" onSubmit={form.onSubmit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map(([name, label, hint]) => (
            <div key={name} className={hint ? 'sm:col-span-2' : undefined}>
              <Input
                label={label}
                name={name}
                hint={hint}
                defaultValue={settings[name] ?? ''}
                required={name !== 'companyGstin' && name !== 'tallyCompany'}
                maxLength={name === 'companyGstin' ? 15 : 100}
                error={form.fields[name]}
              />
            </div>
          ))}
        </div>
        {form.message && <Alert tone="danger">{form.message}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="tertiary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={form.busy}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

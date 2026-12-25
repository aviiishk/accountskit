import { Card, PageHeader } from '@accountskit/ui';

const TOPICS: [string, string][] = [
  [
    'How do I turn a statement into Tally vouchers?',
    'Open My Tools, choose Statement to Tally and drop in the statement. Check the balance summary, set the ledgers, then download the ledgers file and the vouchers file. In Tally Prime, import the ledgers first and the vouchers second.',
  ],
  [
    'Are my bank statements uploaded?',
    'No. Statement to Tally reads them inside your browser. AccountsKit records that the tool was opened, by whom and for which company, but not what was in the statement.',
  ],
  [
    'Where are my mapping rules kept?',
    'In this browser, separately for each person and company. To use them on another computer, export them inside the tool and import them there. Clearing your browser data removes them.',
  ],
  [
    'Someone cannot see a company or tool',
    'An owner or admin can check their role and companies under Members, and whether the tool is on under My Tools.',
  ],
  [
    'Can AccountsKit staff see my documents?',
    'Not by default. Any support access needs a second staff member to approve it, ends on its own, notifies the owners, and appears in your Activity log.',
  ],
];
export default function Help() {
  return (
    <>
      <PageHeader title="Help" description="Answers to common questions." />
      <div className="max-w-3xl space-y-3">
        {TOPICS.map(([q, a]) => (
          <Card key={q}>
            <h2 className="text-base font-semibold">{q}</h2>
            <p className="mt-1.5 text-sm">{a}</p>
          </Card>
        ))}
      </div>
    </>
  );
}

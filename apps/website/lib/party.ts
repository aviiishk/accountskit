export interface Named {
  /** A ledger for a special kind of entry, such as bank charges. */
  ledger?: string;
  /** The other party's name. Empty when the narration does not give one. */
  party?: string;
}
/** Statement to Tally's own naming code, loaded when a visitor first uses it. The website only calls it. */
export async function loadNaming(): Promise<(narration: string) => Named> {
  const m = await import('../../../statement-to-tally/js/core/party.js');
  const party = m.default ?? m;
  return (narration) => party.extractParty(narration, {}) as Named;
}

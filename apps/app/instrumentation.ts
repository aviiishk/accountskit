/** Runs once when the server starts: a missing or unsafe setting stops it here, with the names of the settings. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { loadCustomerAppConfig, loadOrExit } = await import('@accountskit/config');
  loadOrExit(loadCustomerAppConfig);
}

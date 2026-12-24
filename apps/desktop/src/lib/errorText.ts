/** The message of a failed call, without Electron's "Error invoking remote method" wrapper. */
export function errorText(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return text.replace(/^Error invoking remote method '[^']*': /, '').replace(/^(Uncaught )?Error: /, '');
}

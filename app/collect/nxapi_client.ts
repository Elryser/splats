/** The nxapi-auth client id the login should use: SPLATS's own once it is set in config.ts, else the stored one. */
export function nxapiClientFor(stored: string | undefined, configured: string | null): string | undefined {
  return configured ?? stored;
}

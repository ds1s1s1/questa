/** An error the user can act on. The IPC layer shows `ar` or `en` to match the interface language. */
export class UserFacingError extends Error {
  constructor(
    readonly ar: string,
    readonly en: string,
    readonly status?: number
  ) {
    super(en);
  }
}

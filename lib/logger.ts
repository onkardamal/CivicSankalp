/**
 * Single place for error logging so you can swap in analytics/crash reporting later.
 */
export function logAppError(scope: string, error: unknown, detail?: string): void {
  if (!__DEV__) return;
  const msg = error instanceof Error ? error.message : String(error);
  console.error(`[${scope}]`, msg, detail ?? "", error);
}

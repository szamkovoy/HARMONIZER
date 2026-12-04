/** Bearer tokens may only go back to a first-party landing page. Strip redirect parameters. */
export function consultationLanding(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  try {
    const url = new URL(raw);
    if (!["https://zamkovoi.yoga", "https://www.zamkovoi.yoga"].includes(url.origin)
      || url.username || url.password) return null;
    return url.origin + url.pathname;
  } catch {
    return null;
  }
}

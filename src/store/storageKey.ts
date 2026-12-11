/**
 * localStorage key for `name`. Opening the app with `?profile=anything` (before the #) gives that tab
 * its own saved game, settings and online identity – handy for trying online play with two tabs on
 * one machine. Without it the keys are exactly the usual ones.
 */
const profile = (() => {
  try {
    const p = new URLSearchParams(window.location.search).get("profile");
    return p ? p.replace(/[^a-z0-9_-]/gi, "").slice(0, 24) : "";
  } catch {
    return "";
  }
})();

export const storageKey = (name: string): string => (profile ? `monopoly-deal:${profile}:${name}` : `monopoly-deal:${name}`);

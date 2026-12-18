export function isShareHost() {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host === 'share.zacktudor.com' || host.startsWith('share.');
}

import { createHmac } from 'node:crypto';
import { privacySaltCache } from '../../../infrastructure/redis/privacy-salt.cache';

function anonymizeIp(ip: string): string {
  if (!ip) return '0.0.0.0';

  if (ip.includes('.')) {
    return ip.split('.').slice(0, 3)
      .join('.') + '.0';
  }

  if (ip.includes(':')) {
    return expandIpv6Groups(ip).slice(0, 4)
      .join(':') + '::';
  }

  return ip;
}

// `::` stands for a run of zero groups, so `2a00:1028::1` has to be expanded to its eight groups
// before the first four of them are the /64 network prefix.
function expandIpv6Groups(ip: string): string[] {
  if (!ip.includes('::')) return ip.split(':');
  const [head, tail] = ip.split('::');
  const headGroups = head ? head.split(':') : [];
  const tailGroups = tail ? tail.split(':') : [];
  const zeroGroups = new Array<string>(8 - headGroups.length - tailGroups.length).fill('0');
  return [...headGroups, ...zeroGroups, ...tailGroups];
}

function computeVisitorId(ip: string, userAgent: string, siteId: string, salt: string): string {
  const anonymizedIp = anonymizeIp(ip);
  const hash = createHmac('sha256', salt)
    .update(`${anonymizedIp}|${userAgent}|${siteId}`)
    .digest();
  return hash.readBigUInt64BE(0).toString();
}

export const privacyService = {
  // The salt rotates daily, which is what keeps visitor_id non-personal: the same visitor is a
  // different id tomorrow. A salt outliving the day would turn it into a persistent identifier.
  async resolveVisitorId(ip: string, userAgent: string, siteId: string): Promise<string> {
    const salt = await privacySaltCache.getTodaysSalt();
    return computeVisitorId(ip, userAgent, siteId, salt);
  },
};

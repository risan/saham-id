function normalizeHostname(hostname) {
  return hostname.toLowerCase().replace(/\.$/, '');
}

export function findZoneOwnerForHostname(hostname, zones) {
  const normalizedHostname = normalizeHostname(hostname);
  const matches = zones.filter((zone) => {
    if (typeof zone.name !== 'string') {
      return false;
    }

    const zoneName = normalizeHostname(zone.name);
    return normalizedHostname === zoneName || normalizedHostname.endsWith(`.${zoneName}`);
  });

  if (matches.length === 0) {
    throw new Error('No Cloudflare zone matches the configured Worker domain.');
  }

  const longestNameLength = Math.max(...matches.map((zone) => normalizeHostname(zone.name).length));
  const mostSpecific = matches.filter((zone) => normalizeHostname(zone.name).length === longestNameLength);
  if (mostSpecific.length !== 1) {
    throw new Error('The configured Worker domain has an ambiguous zone owner.');
  }

  const [zone] = mostSpecific;
  if (zone.status !== 'active') {
    throw new Error('The Cloudflare zone matching the Worker domain is not active.');
  }

  if (typeof zone.account?.id !== 'string' || zone.account.id.length === 0) {
    throw new Error('The active Cloudflare zone has no owning account.');
  }

  return { zoneName: zone.name, accountId: zone.account.id };
}

export function parseJsonOutput(output) {
  try {
    const jsonStart = output.indexOf('[');
    return JSON.parse(jsonStart === -1 ? output : output.slice(jsonStart));
  } catch {
    throw new Error('cf zones list returned a non-JSON response.');
  }
}

export function listZones(readPage) {
  const zones = [];

  for (let page = 1; page <= 100; page += 1) {
    const result = parseJsonOutput(readPage(page));
    if (!Array.isArray(result)) {
      throw new Error('cf zones list returned an unexpected response shape.');
    }

    zones.push(...result);
    if (result.length < 100) {
      return zones;
    }
  }

  throw new Error('cf zones list exceeded the safety pagination limit.');
}

'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { isIP } = require('node:net');

// Reconcile existing records rather than treating conflicts as successful setup.
module.exports = async function provisionNamecomDns({ subdomain, port, username, token, domain, publicIp, backupDir }) {
  const user = username || process.env.NAMECOM_USERNAME;
  const secret = token || process.env.NAMECOM_API_TOKEN || process.env.NAMECOM_TOKEN;
  const root = domain || process.env.NAMECOM_DOMAIN || 'athergrid.dev';
  const host = String(subdomain || '').toLowerCase().trim();
  const fqdn = `${host}.${root}`;
  const failure = message => ({ success: false, dnsConfigured: false, fqdn, errors: [message], warning: message });
  if (!user || !secret) return failure('Name.com credentials are not configured.');
  const ip = publicIp || process.env.PUBLIC_SERVER_IP || '103.212.136.146';
  if (isIP(ip) !== 4) return failure('PUBLIC_SERVER_IP must be the VPS IPv4 address.');
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host) || !Number.isInteger(Number(port)) || Number(port) < 1 || Number(port) > 65535) return failure('Invalid server hostname or port.');
  const headers = { Authorization: 'Basic ' + Buffer.from(`${user}:${secret}`).toString('base64'), 'Content-Type': 'application/json' };
  const base = `https://api.name.com/core/v1/domains/${encodeURIComponent(root)}/records`;
  async function request(url, method = 'GET', body) {
    const response = await fetch(url, { method, headers, signal: AbortSignal.timeout(15000), ...(body ? { body: JSON.stringify(body) } : {}) });
    // Name.com returns an empty body for successful record deletions.
    const text = await response.text();
    const data = text ? JSON.parse(text) : {};
    if (!response.ok) throw new Error(data.message || `Name.com returned ${response.status}.`);
    return data;
  }
  try {
    const records = []; let page = 1;
    for (let count = 0; count < 100; count++) {
      const result = await request(`${base}?page=${page}&perPage=100`);
      records.push(...(result.records || []));
      if (!result.nextPage || Number(result.nextPage) === page) break;
      page = Number(result.nextPage);
      if (count === 99) throw new Error('Too many DNS records to reconcile safely.');
    }
    const canonical = value => String(value || '').replace(/\.$/, '').toLowerCase();
    const recordHost = record => canonical(record.host || canonical(record.fqdn).replace(new RegExp('\\.' + root.replace(/\./g, '\\.') + '$'), ''));
    const desired = [
      { host, type: 'A', answer: ip, ttl: 300 },
      { host: `_minecraft._tcp.${host}`, type: 'SRV', priority: 0, answer: `0 ${Number(port)} ${fqdn}.`, ttl: 300 }
    ];
    const affected = records.filter(r => desired.some(w => recordHost(r) === w.host));
    if (affected.length) {
      const directory = backupDir || path.join(__dirname, 'data', 'dns-backups');
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(directory, `${host}-${Date.now()}.json`), JSON.stringify({ domain: root, records: affected }, null, 2), { mode: 0o600 });
    }
    for (const wanted of desired) {
      // An SRV target must resolve directly to an address, not a CNAME alias.
      // Replace aliases only at this server's two exact record names.
      const aliases = records.filter(r => recordHost(r) === wanted.host && r.type === 'CNAME');
      const removed = [];
      try {
      for (const alias of aliases) { await request(`${base}/${encodeURIComponent(alias.id)}`, 'DELETE'); removed.push(alias); }
      const existing = records.filter(r => recordHost(r) === wanted.host && r.type === wanted.type);
      if (!existing.length) await request(base, 'POST', wanted);
      else for (const record of existing) {
        if (canonical(record.answer) !== canonical(wanted.answer) || (wanted.priority !== undefined && Number(record.priority) !== wanted.priority)) {
          await request(`${base}/${encodeURIComponent(record.id)}`, 'PUT', wanted);
        }
      }
      } catch (error) {
        // Reconcile uncertain API outcomes before trying to restore an alias.
        const current = await request(`${base}?perPage=100`).catch(() => null);
        if (current && !(current.records || []).some(r => recordHost(r) === wanted.host && r.type === wanted.type)) {
          for (const alias of removed) await request(base, 'POST', { host: wanted.host, type: 'CNAME', answer: alias.answer, ttl: alias.ttl || 300 }).catch(() => {});
        }
        throw error;
      }
    }
    return { success: true, dnsConfigured: true, fqdn, srvHost: `_minecraft._tcp.${host}`, port: Number(port), errors: [] };
  } catch (e) { return failure(e.message); }
};

// Release only the address and Minecraft SRV records owned by this hostname.
module.exports.removeNamecomDns = async function removeNamecomDns({ subdomain, username, token, domain, backupDir }) {
  const user = username || process.env.NAMECOM_USERNAME;
  const secret = token || process.env.NAMECOM_API_TOKEN || process.env.NAMECOM_TOKEN;
  const root = domain || process.env.NAMECOM_DOMAIN || 'athergrid.dev';
  const host = String(subdomain || '').toLowerCase().trim();
  const fqdn = `${host}.${root}`;
  const failure = message => ({ success: false, fqdn, errors: [message] });
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host)) return failure('Invalid server hostname.');
  if (!user || !secret) return failure('Name.com credentials are not configured.');
  const headers = { Authorization: 'Basic ' + Buffer.from(`${user}:${secret}`).toString('base64') };
  const base = `https://api.name.com/core/v1/domains/${encodeURIComponent(root)}/records`;
  const canonical = value => String(value || '').replace(/\.$/, '').toLowerCase();
  const recordHost = record => canonical(record.host || canonical(record.fqdn).replace(new RegExp('\\.' + root.replace(/\./g, '\\.') + '$'), ''));
  try {
    const records = []; let page = 1;
    for (let count = 0; count < 100; count++) {
      const response = await fetch(`${base}?page=${page}&perPage=100`, { headers, signal: AbortSignal.timeout(15000) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || `Name.com returned ${response.status}.`);
      records.push(...(result.records || []));
      if (!result.nextPage || Number(result.nextPage) === page) break;
      page = Number(result.nextPage);
      if (count === 99) throw new Error('Too many DNS records to remove safely.');
    }
    const owned = records.filter(record =>
      (recordHost(record) === host && record.type === 'A') ||
      (recordHost(record) === `_minecraft._tcp.${host}` && record.type === 'SRV'));
    if (!owned.length) return { success: true, fqdn, removed: 0 };
    const directory = backupDir || path.join(__dirname, 'data', 'dns-backups');
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(directory, `${host}-delete-${Date.now()}.json`), JSON.stringify({ domain: root, records: owned }, null, 2), { mode: 0o600 });
    for (const record of owned) {
      const response = await fetch(`${base}/${encodeURIComponent(record.id)}`, { method: 'DELETE', headers, signal: AbortSignal.timeout(15000) });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.message || `Name.com returned ${response.status}.`);
      }
    }
    return { success: true, fqdn, removed: owned.length };
  } catch (error) { return failure(error.message); }
};

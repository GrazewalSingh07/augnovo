const dns = require('dns').promises;
const { PortalLink, Project } = require('@augnovo/db');

// ── CloudFront SaaS Manager (multi-tenant distribution) integration ─────────
//
// Env:
//   PORTAL_CF_DISTRIBUTION_ID  — id of the multi-tenant portal distribution.
//                                When set, a distribution tenant is created per
//                                custom domain and CloudFront issues a managed
//                                cert once the customer's CNAME is in place.
//   PORTAL_CNAME_TARGET        — the connection group routing endpoint the
//                                customer must CNAME to (e.g. dxxxx.cloudfront.net).
//                                Also used alone in "manual mode" when no
//                                distribution id is configured (dev, or before
//                                the multi-tenant distribution exists).
const CF_DISTRIBUTION_ID = process.env.PORTAL_CF_DISTRIBUTION_ID || '';
const CNAME_TARGET = process.env.PORTAL_CNAME_TARGET || '';

let _cfClient = null;
const getCfClient = () => {
  if (!CF_DISTRIBUTION_ID) return null;
  if (!_cfClient) {
    const { CloudFrontClient } = require('@aws-sdk/client-cloudfront');
    // CloudFront is a global service — us-east-1 is its API home region
    _cfClient = new CloudFrontClient({ region: 'us-east-1' });
  }
  return _cfClient;
};

const badRequest = (message) => {
  const err = new Error(message);
  err.status = 400;
  return err;
};

// Hostname validation: dotted labels, no scheme/path/port, at least one dot.
const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

const normalizeDomain = (input) => {
  let raw = String(input || '').trim().toLowerCase();
  raw = raw.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
  if (!DOMAIN_RE.test(raw)) {
    throw badRequest('Enter a valid domain, e.g. portal.yourcompany.com');
  }
  if (raw.endsWith('.augnovo.com') || raw === 'augnovo.com') {
    throw badRequest('augnovo.com domains are managed automatically — enter your own domain');
  }
  return raw;
};

const ensureLinkOwned = async (linkId, userId) => {
  const link = await PortalLink.findById(linkId);
  if (link) {
    const project = await Project.findOne({ _id: link.project, owner: userId });
    if (project) return link;
  }
  const err = new Error('Portal link not found');
  err.status = 404;
  throw err;
};

// ── CloudFront tenant lifecycle (no-ops in manual mode) ──────────────────────
//
// Lifecycle of a customer domain (status field):
//   pending_dns  — saved; CloudFront refuses to create a tenant until the
//                  customer's CNAME already resolves to our routing endpoint,
//                  so we wait for DNS and retry creation on "Check status".
//   pending_cert — tenant exists; ACM is issuing the managed cert (HTTP
//                  validation via the CNAME). Once issued we attach it.
//   active       — CloudFront reports the domain active: cert attached, serving.
//   error        — an unexpected provisioning failure (message in lastError).

// CloudFront's "domain doesn't point at us yet" rejection — expected while the
// customer hasn't added the CNAME, not a real error.
const isDnsNotReadyError = (e) =>
  /not valid|could not verify domain name ownership|not be pointing to a valid cloudfront/i.test(e?.message || '');

const createTenant = async (link, domain) => {
  const client = getCfClient();
  if (!client) return { tenantId: '', cnameTarget: CNAME_TARGET };
  const { CreateDistributionTenantCommand } = require('@aws-sdk/client-cloudfront');
  const res = await client.send(new CreateDistributionTenantCommand({
    DistributionId: CF_DISTRIBUTION_ID,
    // Tenant names must be unique within the distribution — key on the link id
    Name: `portal-${link._id.toString()}`,
    Domains: [{ Domain: domain }],
    Enabled: true,
    // CloudFront-hosted validation: the cert issues automatically once the
    // customer's CNAME routes traffic to CloudFront — no ACM DNS records.
    ManagedCertificateRequest: { ValidationTokenHost: 'cloudfront' },
  }));
  const tenant = res.DistributionTenant || {};
  return {
    tenantId: tenant.Id || '',
    cnameTarget: CNAME_TARGET || tenant.Domains?.[0]?.Domain || '',
  };
};

const deleteTenant = async (tenantId) => {
  const client = getCfClient();
  if (!client || !tenantId) return;
  const { GetDistributionTenantCommand, DeleteDistributionTenantCommand } = require('@aws-sdk/client-cloudfront');
  // Delete requires the current ETag
  const current = await client.send(new GetDistributionTenantCommand({ Identifier: tenantId }));
  await client.send(new DeleteDistributionTenantCommand({ Id: tenantId, IfMatch: current.ETag }));
};

// Returns true only when CloudFront reports the tenant domain as "active" —
// the one signal that means viewers actually get a TLS handshake.
//
// A managed cert being "issued" is NOT enough on its own: CloudFront issues
// the cert but never attaches it to the tenant, so the domain stays
// "inactive" (TLS handshake failure / 403 "Bad request") indefinitely. The
// console's final "Submit" step attaches it; the API equivalent is an
// UpdateDistributionTenant with Customizations.Certificate.Arn set to the
// issued cert — which flips the domain to "active" immediately. We do that
// here so "Check status" completes the setup end-to-end.
const tenantIsServing = async (tenantId, domain) => {
  const client = getCfClient();
  if (!client || !tenantId) return null; // unknown — fall back to DNS check
  const {
    GetDistributionTenantCommand,
    GetManagedCertificateDetailsCommand,
    UpdateDistributionTenantCommand,
  } = require('@aws-sdk/client-cloudfront');
  try {
    const { DistributionTenant: tenant, ETag } = await client.send(new GetDistributionTenantCommand({ Identifier: tenantId }));
    const domainEntry = (tenant?.Domains || []).find((d) => d.Domain === domain) || tenant?.Domains?.[0];
    if (String(domainEntry?.Status || '').toLowerCase() === 'active') return true;

    const cert = await client.send(new GetManagedCertificateDetailsCommand({ Identifier: tenantId }));
    const details = cert.ManagedCertificateDetails || {};
    // The live API returns CertificateStatus 'issued' (lowercase), despite
    // docs suggesting upper case — compare case-insensitively.
    const issued = String(details.CertificateStatus || '').toLowerCase() === 'issued';
    const alreadyAttached = tenant?.Customizations?.Certificate?.Arn === details.CertificateArn;
    if (!issued || !details.CertificateArn || alreadyAttached) return false;
    // Skip while a previous update is still rolling out (IfMatch would fail anyway)
    if (tenant?.Status !== 'Deployed') return false;

    const res = await client.send(new UpdateDistributionTenantCommand({
      Id: tenantId,
      IfMatch: ETag,
      Domains: [{ Domain: domain }],
      Customizations: { ...(tenant.Customizations || {}), Certificate: { Arn: details.CertificateArn } },
    }));
    const after = (res.DistributionTenant?.Domains || []).find((d) => d.Domain === domain);
    console.log(`[portal-domain] attached cert to tenant ${tenantId} for ${domain}; domain status now ${after?.Status}`);
    return String(after?.Status || '').toLowerCase() === 'active';
  } catch (e) {
    console.error(`[portal-domain] tenant status check failed for ${domain}:`, e.message);
    return null;
  }
};

// ── Public API ───────────────────────────────────────────────────────────────

const setCustomDomain = async (linkId, userId, domainInput) => {
  const link = await ensureLinkOwned(linkId, userId);
  const domain = normalizeDomain(domainInput);

  const taken = await PortalLink.exists({ 'customDomain.domain': domain, _id: { $ne: link._id } });
  if (taken) throw badRequest('That domain is already connected to another portal');

  // Replacing an existing domain — clean up its tenant first (best effort)
  if (link.customDomain?.cfTenantId && link.customDomain.domain !== domain) {
    await deleteTenant(link.customDomain.cfTenantId).catch((e) =>
      console.error('[portal-domain] stale tenant cleanup failed:', e.message));
  }

  link.customDomain = { domain, status: 'pending_dns', cnameTarget: CNAME_TARGET, cfTenantId: '' };
  // Provision straight away if the customer already pointed DNS at us;
  // otherwise it happens on "Check status" once the CNAME resolves.
  await provisionTenant(link);
  await link.save();
  _originCache.clear();
  return link;
};

// ── Authoritative DNS diagnosis ──────────────────────────────────────────────
// "CNAME not detected" on its own sends customers in circles (editing the
// wrong provider's panel, a typo'd host, an A record instead of a CNAME…).
// Ask the domain's OWN nameservers what they serve so the message says
// precisely what's wrong. Never throws — falls back to a generic message.

const stripDot = (s) => String(s || '').replace(/\.$/, '').toLowerCase();

// Walk up the labels until we find the zone's NS records (test2.example.com →
// example.com). Starts at the PARENT: an NS query on the host itself would
// follow an existing CNAME into the target's zone (cloudfront.net's servers)
// and we'd inspect the wrong zone. Returns { zone, ns: [hostnames] } or null.
const findAuthoritativeNs = async (domain) => {
  const labels = domain.split('.');
  for (let i = 1; i < labels.length - 1; i += 1) {
    const zone = labels.slice(i).join('.');
    try {
      const ns = await dns.resolveNs(zone);
      if (ns?.length) return { zone, ns: ns.map(stripDot) };
    } catch { /* not a zone cut — keep walking */ }
  }
  return null;
};

const diagnoseDns = async (domain, target) => {
  const auth = await findAuthoritativeNs(domain);
  if (!auth) return `CNAME not detected yet — point ${domain} to ${target} and allow time for DNS to propagate`;

  // Query the authoritative servers directly (bypasses recursive caches)
  let servers = [];
  for (const host of auth.ns.slice(0, 2)) {
    try { servers.push(...(await dns.resolve4(host))); } catch { /* skip */ }
  }
  const nsLabel = auth.ns.slice(0, 2).join(', ');
  if (!servers.length) return `CNAME not detected yet — point ${domain} to ${target} and allow time for DNS to propagate`;

  const resolver = new dns.Resolver({ timeout: 3000, tries: 1 });
  resolver.setServers(servers);
  const want = stripDot(target);

  let cname = null;
  try { cname = (await resolver.resolveCname(domain)).map(stripDot)[0] || null; } catch { /* none */ }
  if (cname === want) {
    return 'CNAME is live at your nameservers — CloudFront hasn\'t picked it up yet, check again in a few minutes';
  }
  if (cname) return `${domain} currently points to ${cname} — change the CNAME value to ${target}`;

  let a = [];
  try { a = await resolver.resolve4(domain); } catch { /* none */ }
  if (a.length) return `${domain} has an A record (${a[0]}) instead of a CNAME — remove it and add a CNAME to ${target}`;

  return `No DNS record for ${domain} at its nameservers (${nsLabel}). Add the CNAME in the DNS panel of the provider that runs those nameservers — records added anywhere else won't take effect.`;
};

const dnsMessage = async (cd) => {
  if (!cd.cnameTarget) return 'Domain routing is not configured on the server yet — contact support';
  try {
    return await diagnoseDns(cd.domain, cd.cnameTarget);
  } catch (e) {
    console.error(`[portal-domain] dns diagnosis failed for ${cd.domain}:`, e.message);
    return `CNAME not detected yet — point ${cd.domain} to ${cd.cnameTarget} and allow time for DNS to propagate`;
  }
};

// Try to create the CloudFront tenant for link.customDomain. Mutates the
// customDomain subdoc (status / cfTenantId / lastError); caller saves.
const provisionTenant = async (link) => {
  const cd = link.customDomain;
  try {
    const { tenantId, cnameTarget } = await createTenant(link, cd.domain);
    if (cnameTarget) cd.cnameTarget = cnameTarget;
    cd.cfTenantId = tenantId;
    cd.status = getCfClient() ? 'pending_cert' : 'pending_dns';
    cd.lastError = getCfClient() ? 'DNS detected — the SSL certificate is being issued, check again in a minute' : undefined;
  } catch (e) {
    if (isDnsNotReadyError(e)) {
      cd.status = 'pending_dns';
      cd.lastError = await dnsMessage(cd);
    } else {
      console.error(`[portal-domain] tenant creation failed for ${cd.domain}:`, e.message);
      cd.status = 'error';
      cd.lastError = 'Provisioning failed — retry with Check status, or contact support';
    }
  }
};

const verifyCustomDomain = async (linkId, userId) => {
  const link = await ensureLinkOwned(linkId, userId);
  const cd = link.customDomain;
  if (!cd?.domain) throw badRequest('No custom domain configured for this portal');

  if (!getCfClient()) {
    // Manual mode (no multi-tenant distribution configured): a plain DNS
    // CNAME comparison is all we can do.
    let serving = false;
    try {
      const cnames = await dns.resolveCname(cd.domain);
      serving = !!cd.cnameTarget && cnames.some((c) => c.replace(/\.$/, '') === cd.cnameTarget.replace(/\.$/, ''));
    } catch { /* NXDOMAIN / no CNAME */ }
    cd.status = serving ? 'active' : 'pending_dns';
    cd.lastError = serving ? undefined : await dnsMessage(cd);
    if (serving) cd.verifiedAt = cd.verifiedAt || new Date();
  } else if (!cd.cfTenantId) {
    // No tenant yet — CloudFront only lets us create one once DNS points at
    // us, so this is effectively the DNS check.
    await provisionTenant(link);
  } else {
    const serving = await tenantIsServing(cd.cfTenantId, cd.domain);
    if (serving === true) {
      cd.status = 'active';
      cd.lastError = undefined;
      cd.verifiedAt = cd.verifiedAt || new Date();
    } else if (serving === false) {
      if (cd.status !== 'active') cd.status = 'pending_cert';
      cd.lastError = cd.status === 'active'
        ? undefined
        : 'The SSL certificate is still being issued — this usually takes a minute or two, check again shortly';
    } else {
      // CloudFront API error — keep whatever state we had, surface a retry hint
      cd.lastError = 'Status check failed — please try again in a moment';
    }
  }

  await link.save();
  _originCache.clear();
  return link;
};

const removeCustomDomain = async (linkId, userId) => {
  const link = await ensureLinkOwned(linkId, userId);
  if (link.customDomain?.cfTenantId) {
    await deleteTenant(link.customDomain.cfTenantId).catch((e) =>
      console.error('[portal-domain] tenant delete failed:', e.message));
  }
  link.customDomain = undefined;
  await link.save();
  _originCache.clear();
  return link;
};

const findLinkByCustomDomain = (host) =>
  PortalLink.findOne({ 'customDomain.domain': String(host || '').toLowerCase(), isActive: true });

// ── CORS origin check with a small TTL cache ─────────────────────────────────
// Called on every credentialed cross-origin request, so it must not hit Mongo
// each time. Both hits and misses are cached.
const _originCache = new Map();
const ORIGIN_CACHE_TTL_MS = 60_000;

const isPortalCustomOrigin = async (origin) => {
  let host;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:') return false;
    host = url.hostname.toLowerCase();
  } catch {
    return false;
  }
  const cached = _originCache.get(host);
  if (cached && Date.now() - cached.at < ORIGIN_CACHE_TTL_MS) return cached.ok;
  const ok = !!(await PortalLink.exists({ 'customDomain.domain': host, isActive: true }));
  _originCache.set(host, { ok, at: Date.now() });
  return ok;
};

module.exports = {
  normalizeDomain,
  diagnoseDns,
  setCustomDomain,
  verifyCustomDomain,
  removeCustomDomain,
  findLinkByCustomDomain,
  isPortalCustomOrigin,
};

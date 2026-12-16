'use strict';

const LdapStrategy = require('passport-ldapauth').Strategy;
const config = require('./config');
const { getNestedGroupDns } = require('./ldap');

function toArray(v) {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

// Union of DNs, de-duplicated case-insensitively (first spelling wins)
function mergeDns(...lists) {
  const seen = new Map();
  for (const list of lists) {
    for (const dn of list) {
      const k = String(dn).toLowerCase();
      if (!seen.has(k)) seen.set(k, dn);
    }
  }
  return [...seen.values()];
}

// Turns an authenticated LDAP profile into the session user.
// Resolves { user } on success or { reason } when login must be refused:
//   'groups' — nested group lookup failed (login is refused rather than
//              continuing with a partial group list)
//   'group'  — not a member of LDAP_ALLOWED_GROUP
async function buildUser(profile, lookupGroups = getNestedGroupDns) {
  let nested;
  try {
    nested = await lookupGroups(profile.dn);
  } catch (e) {
    console.error(`[auth] Nested group lookup failed for ${profile.dn}:`, e.message);
    return { reason: 'groups' };
  }

  const memberOf = mergeDns(toArray(profile.memberOf), toArray(nested));

  if (config.ldap.allowedGroup) {
    const allowed = config.ldap.allowedGroup.toLowerCase();
    if (!memberOf.some(g => g.toLowerCase() === allowed)) return { reason: 'group' };
  }

  return {
    user: {
      dn: profile.dn,
      username: profile.sAMAccountName || profile.uid || (profile.mail && profile.mail.split('@')[0]) || profile.dn,
      displayName: profile.displayName || profile.sAMAccountName || profile.uid || profile.dn,
      memberOf,
    },
  };
}

function configurePassport(passport) {
  passport.use(new LdapStrategy({
    server: {
      url: config.ldap.url,
      bindDN: config.ldap.bindDN,
      bindCredentials: config.ldap.bindCredentials,
      searchBase: config.ldap.searchBase,
      searchFilter: config.ldap.searchFilter,
      searchAttributes: ['dn', 'uid', 'sAMAccountName', 'displayName', 'mail', 'memberOf'],
      tlsOptions: { rejectUnauthorized: false },
    },
    passReqToCallback: true,
  }, (req, profile, done) => {
    buildUser(profile)
      .then(({ user, reason }) => user ? done(null, user) : done(null, false, { message: reason }))
      .catch(done);
  }));

  passport.serializeUser((user, done) => done(null, JSON.stringify(user)));
  passport.deserializeUser((data, done) => {
    try { done(null, JSON.parse(data)); }
    catch (e) { done(e); }
  });
}

module.exports = { configurePassport, buildUser, mergeDns };

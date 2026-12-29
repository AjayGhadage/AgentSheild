const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User, OrganizationMember, Organization, AgentCredential, Agent } = require('../database');
const { unauthorized, forbidden } = require('../utils/errors');
const { sha256 } = require('../utils/hashing');

async function authenticate(req, res, next) {
  try {
    let token = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (req.query && typeof req.query.token === 'string') {
      // EventSource SSE connections cannot send custom headers, so allow query token on SSE routes only.
      if (req.path.endsWith('/stream')) {
        token = req.query.token;
      }
    }

    if (!token) {
      return next(unauthorized('Missing authentication token'));
    }

    const decoded = jwt.verify(token, env.jwt.secret);
    const user = await User.findByPk(decoded.sub, {
      attributes: ['id', 'email', 'fullName', 'avatarUrl', 'globalRole', 'isActive', 'preferences'],
    });
    if (!user || !user.isActive) {
      return next(unauthorized('User account not found or inactive'));
    }

    const memberships = await OrganizationMember.findAll({
      where: { userId: user.id },
      include: [{ model: Organization, as: 'organization' }],
    });

    if (memberships.length === 0) {
      return next(forbidden('User does not belong to any organization'));
    }

    // Never trust an unvalidated client-supplied org ID; verify active membership first.
    const requestedOrgId = req.headers['x-organization-id'] || decoded.orgId;
    const activeMembership =
      memberships.find((m) => m.organizationId === requestedOrgId) ||
      (requestedOrgId ? null : memberships[0]);

    if (!activeMembership) {
      return next(forbidden('Not a member of the requested organization', 'ORG_ISOLATION_VIOLATION'));
    }

    req.user = user;
    req.organizationId = activeMembership.organizationId;
    req.organization = activeMembership.organization;
    req.memberRole = activeMembership.role;
    req.memberships = memberships;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError' || err.name === 'JsonWebTokenError') {
      return next(unauthorized('Invalid or expired token'));
    }
    return next(err);
  }
}

function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (req.user?.globalRole === 'super_admin') return next();
    if (!allowedRoles.includes(req.memberRole)) {
      return next(forbidden(`Requires one of roles: ${allowedRoles.join(', ')}`));
    }
    next();
  };
}

// Authenticates external agents connecting via SDK / REST gateway using agent API credentials.
async function authenticateAgent(req, res, next) {
  try {
    const rawKey = req.headers['x-agentshield-key'] || (req.headers.authorization?.startsWith('Bearer ask_') ? req.headers.authorization.slice(7).trim() : null);
    if (!rawKey) {
      return next(unauthorized('Missing external agent credential (x-agentshield-key)'));
    }
    const keyHash = sha256(rawKey);
    const cred = await AgentCredential.findOne({ where: { keyHash, isActive: true } });
    if (!cred) {
      return next(unauthorized('Invalid or revoked agent credential'));
    }
    if (cred.expiresAt && new Date(cred.expiresAt) < new Date()) {
      return next(unauthorized('Agent credential has expired'));
    }
    const agent = await Agent.findOne({ where: { id: cred.agentId, organizationId: cred.organizationId } });
    if (!agent || agent.status !== 'active') {
      return next(forbidden('Agent is paused or unavailable'));
    }
    await cred.update({ lastUsedAt: new Date() });

    req.agent = agent;
    req.agentCredential = cred;
    req.organizationId = cred.organizationId;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { authenticate, requireRoles, authenticateAgent };

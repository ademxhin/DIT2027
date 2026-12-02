import crypto from 'node:crypto';

const SESSION_COOKIE_NAME = 'eshop_session';
const SESSION_TOKEN_REGEX = /^[a-f0-9]{64}$/;

function parseCookies(cookieHeader) {
  const cookies = Object.create(null);
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return cookies;
  }
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function isHttpsRequest(req) {
  const forwardedProto = req.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return Boolean(req.secure);
}

function setSessionCookie(req, res, sessionId) {
  const maxAgeSeconds = 60 * 60 * 24 * 14; // 14 days
  const parts = [
    `${SESSION_COOKIE_NAME}=${sessionId}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
  ];

  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

export function verifySameOriginForMutations(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }

  const secFetchSite = req.get('sec-fetch-site');
  if (secFetchSite === 'cross-site') {
    return res.status(403).json({ error: 'Μη εξουσιοδοτημένο αίτημα.' });
  }

  const origin = req.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      const expectedHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
      if (!expectedHost || originHost !== expectedHost) {
        return res.status(403).json({ error: 'Μη έγκυρη προέλευση αιτήματος.' });
      }
    } catch {
      return res.status(403).json({ error: 'Μη έγκυρη προέλευση αιτήματος.' });
    }
  }

  return next();
}

export function createSessionCartMiddleware(db) {
  const findCartStmt = db.prepare('SELECT id, session_id FROM carts WHERE session_id = ?');
  const insertCartStmt = db.prepare('INSERT INTO carts (session_id) VALUES (?)');

  return function attachSessionCart(req, res, next) {
    try {
      const cookies = parseCookies(req.get('cookie'));
      const rawSession = cookies[SESSION_COOKIE_NAME];
      let sessionId =
        typeof rawSession === 'string' && SESSION_TOKEN_REGEX.test(rawSession)
          ? rawSession
          : null;

      let cart = sessionId ? findCartStmt.get(sessionId) : null;

      if (!cart) {
        sessionId = crypto.randomBytes(32).toString('hex');
        const info = insertCartStmt.run(sessionId);
        cart = { id: Number(info.lastInsertRowid), session_id: sessionId };
        setSessionCookie(req, res, sessionId);
      }

      req.cartId = cart.id;
      req.sessionId = cart.session_id;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

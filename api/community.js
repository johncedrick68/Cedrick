'use strict';

const { createHmac, randomUUID, timingSafeEqual } = require('node:crypto');

const ROOM = 'cedrick-portfolio:community:v1';
const PRESENCE_WINDOW_MS = 75_000;
const MESSAGE_LIMIT = 40;

const presenceScript = `
  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[2])
  redis.call('ZADD', KEYS[1], ARGV[1], ARGV[3])
  redis.call('EXPIRE', KEYS[1], 120)
  return redis.call('ZCARD', KEYS[1])
`;

const postScript = `
  local network = tonumber(redis.call('GET', KEYS[3]) or '0')
  local room = tonumber(redis.call('GET', KEYS[4]) or '0')
  if network >= 12 or room >= 45 or redis.call('EXISTS', KEYS[2]) == 1 then return 0 end
  redis.call('SET', KEYS[2], '1', 'EX', 4)
  if redis.call('INCR', KEYS[3]) == 1 then redis.call('EXPIRE', KEYS[3], 60) end
  if redis.call('INCR', KEYS[4]) == 1 then redis.call('EXPIRE', KEYS[4], 60) end
  redis.call('LPUSH', KEYS[1], ARGV[1])
  redis.call('LTRIM', KEYS[1], 0, tonumber(ARGV[2]) - 1)
  redis.call('EXPIRE', KEYS[1], 86400)
  return 1
`;

function sign(value, secret) {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

function visitorSession(req, res, secret) {
  const cookie = req.headers.cookie?.match(/(?:^|;\s*)portfolio_community=([^;]+)/)?.[1];
  const [id, signature] = cookie?.split('.') ?? [];
  if (/^[0-9a-f-]{36}$/.test(id ?? '') && /^[A-Za-z0-9_-]{43}$/.test(signature ?? '')) {
    if (timingSafeEqual(Buffer.from(signature), Buffer.from(sign(id, secret)))) return id;
  }

  const session = randomUUID();
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `portfolio_community=${session}.${sign(session, secret)}; Path=/api/community; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`);
  return session;
}

async function redisCommand(url, token, command) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(4500)
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error('Community store request failed');
  return data.result;
}

function sameOrigin(req) {
  try {
    const origin = new URL(req.headers.origin);
    return origin.host === req.headers.host &&
      (origin.protocol === 'https:' || process.env.NODE_ENV !== 'production');
  } catch {
    return false;
  }
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  return text.length <= max && !/[\p{Cc}\p{Cf}]/u.test(text) ? text : '';
}

module.exports = async function community(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Open the community from the portfolio.' });
  if (!req.headers['content-type']?.startsWith('application/json')) {
    return res.status(415).json({ error: 'Expected JSON.' });
  }
  if (Number(req.headers['content-length']) > 4096) return res.status(413).json({ error: 'Message is too long.' });

  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return res.status(503).json({ error: 'Community is currently offline.' });

  const { action, name, message } = req.body ?? {};
  if (!['presence', 'read', 'post'].includes(action)) return res.status(400).json({ error: 'Invalid request.' });

  try {
    const session = visitorSession(req, res, token);
    if (action === 'presence') {
      const now = Date.now();
      const count = await redisCommand(url, token, ['EVAL', presenceScript, 1, `${ROOM}:active`, now, now - PRESENCE_WINDOW_MS, session]);
      return res.status(200).json({ count });
    }
    if (action === 'read') {
      const items = await redisCommand(url, token, ['LRANGE', `${ROOM}:messages`, 0, MESSAGE_LIMIT - 1]);
      const cutoff = Date.now() - 86_400_000;
      return res.status(200).json({ messages: items.map(item => JSON.parse(item)).filter(item => new Date(item.at).getTime() >= cutoff).reverse() });
    }

    const author = cleanText(name, 28);
    const text = cleanText(message, 300);
    if (!author || !text) return res.status(400).json({ error: 'Enter a display name and a message of up to 300 characters.' });
    const entry = { id: randomUUID(), author, text, at: new Date().toISOString() };
    const address = req.headers['x-vercel-forwarded-for']?.split(',')[0] || req.socket.remoteAddress || 'unknown';
    const networkKey = sign(address, token);
    const posted = await redisCommand(url, token, [
      'EVAL', postScript, 4, `${ROOM}:messages`, `${ROOM}:post:${session}`, `${ROOM}:network:${networkKey}`, `${ROOM}:room-rate`,
      JSON.stringify(entry), MESSAGE_LIMIT
    ]);
    if (!posted) return res.status(429).json({ error: 'Please wait a moment before sending another message.' });
    return res.status(201).json({ message: entry });
  } catch {
    return res.status(503).json({ error: 'Community is currently offline.' });
  }
};

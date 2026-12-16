'use strict';

function redisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
}

async function redisCommand({ url, token }, command) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(4500)
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error('Redis request failed');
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

module.exports = { redisConfig, redisCommand, sameOrigin };

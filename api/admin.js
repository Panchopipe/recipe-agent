import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { Redis } from '@upstash/redis';
import { allowAttempt } from '../lib/redis.js';

const redis = new Redis({
  url: process.env.KV_REST_API_URL,
  token: process.env.KV_REST_API_TOKEN,
});

// No 0/O/1/I/L so codes are easy to read aloud and type on a phone.
const SUFFIX_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const MAX_USES = 100;

function json(data, status = 200) {
  return Response.json(data, { status });
}

function getIp(request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  return forwarded.split(',')[0].trim() || 'unknown';
}

function sha256(text) {
  return createHash('sha256').update(text).digest();
}

const MIN_SECRET_LENGTH = 10;

// Surrounding spaces or a pasted newline are removed, so they cannot break sign-in.
function getSecret() {
  return (process.env.ADMIN_SECRET || '').trim();
}

function isAdmin(request) {
  const secret = getSecret();
  if (secret.length < MIN_SECRET_LENGTH) return false;

  const header = request.headers.get('authorization') || '';
  const given = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  // Hashing makes both values the same length, so the comparison is constant-time.
  return timingSafeEqual(sha256(given), sha256(secret));
}

function cleanUses(value) {
  return Number.isInteger(value) && value >= 0 && value <= MAX_USES ? value : null;
}

function makeCode(name) {
  const prefix = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12) || 'FRIEND';

  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += SUFFIX_CHARS[randomInt(SUFFIX_CHARS.length)];
  }
  return `${prefix}-${suffix}`;
}

async function createCode(body) {
  const uses = cleanUses(body?.uses);
  if (uses === null || uses < 1) {
    return json({ error: `Uses must be a whole number from 1 to ${MAX_USES}.` }, 400);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeCode(body?.name);
    // nx: only set if the key does not exist yet, so an existing code is never overwritten.
    const created = await redis.set(`code:${code}`, uses, { nx: true });
    if (created) return json({ code, uses });
  }
  return json({ error: 'Could not create a unique code. Please try again.' }, 500);
}

async function listCodes() {
  const keys = [];
  let cursor = '0';
  do {
    const [next, batch] = await redis.scan(cursor, { match: 'code:*', count: 100 });
    cursor = String(next);
    keys.push(...batch);
  } while (cursor !== '0' && keys.length < 500);

  if (keys.length === 0) return json({ codes: [] });

  const values = await redis.mget(...keys);
  const codes = keys
    .map((key, i) => ({ code: key.slice('code:'.length), uses: Number(values[i]) }))
    .sort((a, b) => a.code.localeCompare(b.code));

  return json({ codes });
}

async function setUses(body) {
  const code = String(body?.code || '').trim().toUpperCase();
  const uses = cleanUses(body?.uses);
  if (!/^[A-Z0-9-]{4,32}$/.test(code)) {
    return json({ error: 'That code does not look right.' }, 400);
  }
  if (uses === null) {
    return json({ error: `Uses must be a whole number from 0 to ${MAX_USES}.` }, 400);
  }

  // xx: only update a code that already exists.
  const updated = await redis.set(`code:${code}`, uses, { xx: true });
  if (!updated) return json({ error: 'Code not found.' }, 404);
  return json({ code, uses });
}

export async function POST(request) {
  if (!(await allowAttempt(`admin-${getIp(request)}`, 30))) {
    return json({ error: 'Too many attempts. Please try again later.' }, 429);
  }

  if (getSecret().length < MIN_SECRET_LENGTH) {
    return json({ error: `The admin password is not set up on the server (it needs at least ${MIN_SECRET_LENGTH} characters).` }, 503);
  }

  if (!isAdmin(request)) {
    return json({ error: 'Wrong password.' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }

  try {
    if (body?.action === 'create') return await createCode(body);
    if (body?.action === 'list') return await listCodes();
    if (body?.action === 'set') return await setUses(body);
    return json({ error: 'Unknown action.' }, 400);
  } catch (error) {
    console.error('Admin request failed:', error.message);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
}

import { cleanCode, allowAttempt, getUsesLeft } from '../lib/redis.js';

function json(data, status = 200) {
  return Response.json(data, { status });
}

function getIp(request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  return forwarded.split(',')[0].trim() || 'unknown';
}
export async function POST(request) {
  const ip = getIp(request);

  if (!(await allowAttempt(ip))) {
    return json({ error: 'Too many attempts. Please try again in an hour.' }, 429);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  const code = cleanCode(body?.code);
  if (!code) {
    return json({ error: 'That code does not look right.' }, 400);
  }

  const usesLeft = await getUsesLeft(code);
  if (usesLeft === null) {
    return json({ error: 'Invalid code.' }, 404);
  }
  if (usesLeft <= 0) {
    return json({ error: 'This code has no uses left.' }, 403);
  }

  return json({ valid: true, usesLeft });
}

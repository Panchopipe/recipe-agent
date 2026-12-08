import { cleanCode, allowAttempt } from '../lib/redis.js';
import { createReservation, reserve, finish } from '../lib/reservations.js';
import { extractVideoId, fetchTranscript, limitLength } from '../lib/transcript.js';
import { getLanguageName } from '../lib/prompt.js';
import { generateRecipe } from '../lib/ai.js';

function json(data, status = 200) {
  return Response.json(data, { status });
}

function getIp(request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  return forwarded.split(',')[0].trim() || 'unknown';
}

function userError(message, status) {
  return Object.assign(new Error(message), { status });
}

async function refundQuietly(reservation) {
  try {
    const result = await finish(reservation, 'refund');
    if (result.status !== 'refunded' && result.status !== 'not_found') {
      console.error('Refund did not apply:', result.status);
    }
  } catch (error) {
    console.error('Refund failed:', error.message);
  }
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

  const languageName = getLanguageName(body?.language || 'english');
  if (!languageName) {
    return json({ error: 'That language is not supported.' }, 400);
  }

  const pasted = typeof body?.transcript === 'string' ? body.transcript.trim() : '';
  const videoId = pasted ? null : extractVideoId(body?.url);
  if (!pasted && !videoId) {
    return json({ error: 'Please enter a valid YouTube URL or paste a transcript.' }, 400);
  }

  const reservation = createReservation(code);

  let reserved;
  try {
    reserved = await reserve(reservation);
  } catch (error) {
    console.error('Reservation failed:', error.message);
    await refundQuietly(reservation);
    return json({ error: 'Something went wrong. Please try again.' }, 503);
  }

  if (reserved.status === 'invalid') {
    return json({ error: 'Invalid code.' }, 404);
  }
  if (reserved.status === 'empty') {
    return json({ error: 'This code has no uses left.' }, 403);
  }
  if (reserved.status === 'daily_limit') {
    return json({ error: 'The daily limit has been reached. Please try again tomorrow.' }, 503);
  }
  if (reserved.status !== 'reserved') {
    console.error('Unexpected reservation status:', reserved.status);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }

  try {
    let source = pasted;
    if (!source) {
      try {
        source = await fetchTranscript(videoId);
      } catch (error) {
        throw userError(`${error.message} You can paste the transcript instead.`, 422);
      }
    }

    const recipe = await generateRecipe(limitLength(source), languageName);

    if (recipe.trim().startsWith('NO_RECIPE')) {
      throw userError('No recipe was found in this video.', 422);
    }

    const done = await finish(reservation, 'complete');
    if (done.status !== 'completed') {
      throw new Error(`Could not complete reservation: ${done.status}`);
    }

    return json({ recipe, usesLeft: reserved.usesLeft });
  } catch (error) {
    await refundQuietly(reservation);
    console.error('Recipe request failed:', error.message);
    const message = error.status
      ? error.message
      : 'Something went wrong. Please try again.';
    return json({ error: message }, error.status || 500);
  }
}

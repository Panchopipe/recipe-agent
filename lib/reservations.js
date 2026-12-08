import { randomUUID } from 'node:crypto';
import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.KV_REST_API_URL,
  token: process.env.KV_REST_API_TOKEN,
});

const RESERVE_SCRIPT = `
local previous = redis.call('HGET', KEYS[3], 'state')

if previous then
  local sameCode = redis.call('HGET', KEYS[3], 'codeKey') == KEYS[1]
  local sameDay = redis.call('HGET', KEYS[3], 'dailyKey') == KEYS[2]

  if previous == 'pending' and sameCode and sameDay then
    return { 'reserved', tonumber(redis.call('HGET', KEYS[3], 'usesLeft')) }
  end

  return { 'duplicate', 0 }
end

local function validCounter(value)
  return type(value) == 'string'
    and #value <= 9
    and (value == '0' or string.match(value, '^[1-9]%d*$') ~= nil)
end

local rawUses = redis.call('GET', KEYS[1])
if not rawUses then return { 'invalid', 0 } end
if not validCounter(rawUses) then return { 'bad_counter', 0 } end

local uses = tonumber(rawUses)
if uses == 0 then return { 'empty', 0 } end

local rawDaily = redis.call('GET', KEYS[2]) or '0'
if not validCounter(rawDaily) then return { 'bad_counter', 0 } end

local usedToday = tonumber(rawDaily)
local cap = tonumber(ARGV[1])
if not cap or cap < 1 or cap > 999999999 or cap ~= math.floor(cap) then
  return { 'bad_counter', 0 }
end
if usedToday >= cap then return { 'daily_limit', 0 } end

local left = redis.call('DECR', KEYS[1])
redis.call('INCR', KEYS[2])
if usedToday == 0 then redis.call('EXPIRE', KEYS[2], 172800) end

redis.call('HSET', KEYS[3],
  'state', 'pending',
  'codeKey', KEYS[1],
  'dailyKey', KEYS[2],
  'usesLeft', left,
  'createdAt', ARGV[2])

return { 'reserved', left }
`;

const FINISH_SCRIPT = `
local state = redis.call('HGET', KEYS[1], 'state')
if not state then return { 'not_found', 0 } end

local sameCode = redis.call('HGET', KEYS[1], 'codeKey') == KEYS[2]
local sameDay = redis.call('HGET', KEYS[1], 'dailyKey') == KEYS[3]
if not sameCode or not sameDay then return { 'mismatch', 0 } end

if state ~= 'pending' then return { state, 0 } end

if ARGV[1] == 'complete' then
  redis.call('HSET', KEYS[1], 'state', 'completed')
  redis.call('EXPIRE', KEYS[1], 604800)
  return { 'completed', 0 }
end

if ARGV[1] ~= 'refund' then return { 'invalid_action', 0 } end

local function validCounter(value)
  return type(value) == 'string'
    and #value <= 9
    and (value == '0' or string.match(value, '^[1-9]%d*$') ~= nil)
end

local rawUses = redis.call('GET', KEYS[2])
local rawDaily = redis.call('GET', KEYS[3])
local uses = rawUses and tonumber(rawUses)
local daily = rawDaily and tonumber(rawDaily)

if rawUses and (not validCounter(rawUses) or uses >= 999999999) then
  return { 'bad_counter', 0 }
end
if rawDaily and not validCounter(rawDaily) then
  return { 'bad_counter', 0 }
end

local restored = 0
if rawUses then
  redis.call('INCR', KEYS[2])
  restored = 1
end
if daily and daily > 0 then redis.call('DECR', KEYS[3]) end

redis.call('HSET', KEYS[1], 'state', 'refunded')
redis.call('EXPIRE', KEYS[1], 604800)
return { 'refunded', restored }
`;

export function createReservation(code) {
  const createdAt = new Date().toISOString();

  return {
    codeKey: `code:${code}`,
    dailyKey: `daily:${createdAt.slice(0, 10)}`,
    reservationKey: `reservation:${randomUUID()}`,
    createdAt,
  };
}

export async function reserve(reservation) {
  const cap = Number(process.env.DAILY_CAP ?? 100);

  if (!Number.isSafeInteger(cap) || cap < 1 || cap > 999999999) {
    throw new Error('DAILY_CAP must be a whole number between 1 and 999999999.');
  }

  const [status, usesLeft] = await redis.eval(
    RESERVE_SCRIPT,
    [reservation.codeKey, reservation.dailyKey, reservation.reservationKey],
    [cap, reservation.createdAt]
  );

  return { status, usesLeft };
}

export async function finish(reservation, action) {
  if (action !== 'complete' && action !== 'refund') {
    throw new Error('Invalid reservation action.');
  }

  const [status, restored] = await redis.eval(
    FINISH_SCRIPT,
    [reservation.reservationKey, reservation.codeKey, reservation.dailyKey],
    [action]
  );

  return { status, restored };
}

import { Redis } from '@upstash/redis';

const redis = new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
});

export function cleanCode(input) {
    const code = String(input || '').trim().toUpperCase();
    return /^[A-Z0-9-]{4,32}$/.test(code) ? code : null;
}

export async function getUsesLeft(code) {
    const uses = await redis.get(`code:${code}`);
    return uses === null ? null : Number(uses);
}

export async function allowAttempt(ip, limit = 10, windowSeconds = 3600) {
    const key = `rate:${ip}`;
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, windowSeconds);
    return count <= limit;
}

import { createHash } from 'node:crypto'
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { NextResponse } from 'next/server'

const WINDOW_MS = 60_000
const UNAVAILABLE_MESSAGE = 'This feature is temporarily unavailable while its rate limit service is being configured.'

type RateLimitResult = { success: boolean; reset: number }

function createRedisClient() {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  return url && token ? new Redis({ url, token }) : null
}

const redis = createRedisClient()
const limiters = new Map<string, Ratelimit>()
const localWindows = new Map<string, number[]>()

export function jsonResponse(body: Record<string, unknown>, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin) return true
  try {
    const requestHost =
      request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
      request.headers.get('host') ||
      new URL(request.url).host
    return new URL(origin).host === requestHost
  } catch {
    return false
  }
}

function getClientIdentity(request: Request) {
  const forwardedAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const address = forwardedAddress || request.headers.get('x-real-ip') || 'unknown'
  return createHash('sha256').update(address).digest('hex')
}

function getRedisLimiter(client: Redis, bucket: string, limit: number) {
  const existing = limiters.get(bucket)
  if (existing) return existing
  const limiter = new Ratelimit({
    redis: client,
    limiter: Ratelimit.slidingWindow(limit, '1 m'),
    prefix: `rideword:${bucket}`,
  })
  limiters.set(bucket, limiter)
  return limiter
}

function checkLocalWindow(key: string, limit: number): RateLimitResult {
  const now = Date.now()
  const recentRequests = (localWindows.get(key) ?? []).filter((timestamp) => now - timestamp < WINDOW_MS)

  if (recentRequests.length >= limit) {
    localWindows.set(key, recentRequests)
    return { success: false, reset: recentRequests[0] + WINDOW_MS }
  }

  recentRequests.push(now)
  localWindows.set(key, recentRequests)

  if (localWindows.size > 500) {
    for (const [storedKey, timestamps] of localWindows) {
      const activeTimestamps = timestamps.filter((timestamp) => now - timestamp < WINDOW_MS)
      if (activeTimestamps.length === 0) localWindows.delete(storedKey)
      else localWindows.set(storedKey, activeTimestamps)
    }
  }

  return { success: true, reset: now + WINDOW_MS }
}

/** Returns a rejection response when the request must stop, or null when it may proceed. */
export async function rejectIfRateLimited(request: Request, bucket: string, limit: number): Promise<Response | null> {
  const identity = getClientIdentity(request)
  let result: RateLimitResult

  if (redis) {
    try {
      result = await getRedisLimiter(redis, bucket, limit).limit(identity)
    } catch {
      return jsonResponse({ error: UNAVAILABLE_MESSAGE }, 503)
    }
  } else if (process.env.NODE_ENV === 'development') {
    result = checkLocalWindow(`${bucket}:${identity}`, limit)
  } else {
    return jsonResponse({ error: UNAVAILABLE_MESSAGE }, 503)
  }

  if (result.success) return null

  const retryAfter = Math.max(1, Math.ceil((result.reset - Date.now()) / 1_000))
  return jsonResponse({ error: 'You have reached the short-term limit. Please try again in a moment.' }, 429, {
    'Retry-After': String(retryAfter),
  })
}

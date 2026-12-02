import { createHash } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { put } from '@vercel/blob'
import { z } from 'zod'
import {
  DOCUMENT_EXTENSIONS,
  MAX_DOCUMENT_BYTES,
  credentialDocumentPathname,
  getDocumentFileError,
} from '@/lib/credential-documents'
import { isSameOriginRequest, jsonResponse, rejectIfRateLimited } from '@/lib/rate-limit'
import type { CredentialDocument } from '@/lib/types'

export const runtime = 'nodejs'
export const maxDuration = 30

const FETCH_TIMEOUT_MS = 10_000
const LINK_ERROR = 'The link could not be imported. Check that it is a public https:// link to a photo or document.'

const linkSchema = z.object({ url: z.string().trim().max(2_000) })

function parsePublicHttpsUrl(raw: string) {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    if (url.port && url.port !== '443') return null
    return url
  } catch {
    return null
  }
}

function isPrivateAddress(address: string) {
  const version = isIP(address)
  if (version === 4) {
    const [first, second] = address.split('.').map(Number)
    return (
      first === 0 ||
      first === 10 ||
      first === 127 ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168) ||
      (first === 100 && second >= 64 && second <= 127) ||
      first >= 224
    )
  }
  if (version === 6) {
    const normalized = address.toLowerCase()
    return (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('::ffff:')
    )
  }
  return true
}

async function resolvesToPrivateAddress(hostname: string) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  const addresses: { address: string }[] = isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  return addresses.some(({ address }) => isPrivateAddress(address))
}

async function readWithinLimit(response: Response, maxBytes: number): Promise<Buffer | null> {
  if (!response.body) return Buffer.alloc(0)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) return Buffer.concat(chunks)
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
}

function fileNameFromUrl(url: URL, contentType: string) {
  const lastSegment = url.pathname.split('/').filter(Boolean).pop() ?? ''
  let decoded = lastSegment
  try {
    decoded = decodeURIComponent(lastSegment)
  } catch {
    /* keep the raw segment when it is not valid percent-encoding */
  }
  const baseName = decoded || 'linked-document'
  return /\.[a-z0-9]{2,5}$/i.test(baseName) ? baseName : `${baseName}${DOCUMENT_EXTENSIONS[contentType] ?? ''}`
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return jsonResponse({ error: 'This request is not allowed.' }, 403)

  const rejection = await rejectIfRateLimited(request, 'credential-links', 10)
  if (rejection) return rejection

  const parsed = linkSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return jsonResponse({ error: LINK_ERROR }, 400)

  const url = parsePublicHttpsUrl(parsed.data.url)
  if (!url) return jsonResponse({ error: LINK_ERROR }, 400)

  try {
    if (await resolvesToPrivateAddress(url.hostname)) return jsonResponse({ error: LINK_ERROR }, 400)

    const response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: 'image/*,application/pdf,text/plain' },
    })
    if (!response.ok) return jsonResponse({ error: LINK_ERROR }, 422)

    const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? ''
    const declaredSize = Number(response.headers.get('content-length') ?? 0)
    const fileError = getDocumentFileError({ type: contentType, size: declaredSize })
    if (fileError) return jsonResponse({ error: fileError }, 422)

    const bytes = await readWithinLimit(response, MAX_DOCUMENT_BYTES)
    if (!bytes) return jsonResponse({ error: 'Files must be 10 MB or smaller.' }, 413)

    const fileName = fileNameFromUrl(url, contentType)
    const blob = await put(credentialDocumentPathname(fileName), bytes, {
      access: 'private',
      contentType,
      addRandomSuffix: true,
    })

    const document: CredentialDocument = {
      pathname: blob.pathname,
      contentType,
      size: bytes.byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      fileName,
      source: 'link',
      sourceUrl: url.toString(),
    }
    return jsonResponse({ document }, 201)
  } catch {
    return jsonResponse({ error: LINK_ERROR }, 422)
  }
}

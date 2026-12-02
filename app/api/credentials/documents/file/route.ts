import { del, get } from '@vercel/blob'
import { NextResponse } from 'next/server'
import { isCredentialDocumentPathname } from '@/lib/credential-documents'
import { isSameOriginRequest, jsonResponse } from '@/lib/rate-limit'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const pathname = new URL(request.url).searchParams.get('pathname')
  if (!pathname || !isCredentialDocumentPathname(pathname)) return jsonResponse({ error: 'Document not found.' }, 404)

  try {
    const result = await get(pathname, {
      access: 'private',
      ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
    })
    if (!result) return jsonResponse({ error: 'Document not found.' }, 404)

    if (result.statusCode === 304) {
      return new NextResponse(null, {
        status: 304,
        headers: { ETag: result.blob.etag, 'Cache-Control': 'private, no-cache' },
      })
    }

    return new NextResponse(result.stream, {
      headers: {
        'Content-Type': result.blob.contentType,
        ETag: result.blob.etag,
        'Cache-Control': 'private, no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return jsonResponse({ error: 'The document could not be opened.' }, 500)
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) return jsonResponse({ error: 'This request is not allowed.' }, 403)

  const body = (await request.json().catch(() => null)) as { pathname?: unknown } | null
  const pathname = typeof body?.pathname === 'string' ? body.pathname : ''
  if (!isCredentialDocumentPathname(pathname)) return jsonResponse({ error: 'Document not found.' }, 404)

  try {
    await del(pathname)
    return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return jsonResponse({ error: 'The document could not be removed.' }, 500)
  }
}

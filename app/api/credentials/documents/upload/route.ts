import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { NextResponse } from 'next/server'
import {
  ALLOWED_DOCUMENT_TYPES,
  MAX_DOCUMENT_BYTES,
  isCredentialDocumentPathname,
} from '@/lib/credential-documents'
import { isSameOriginRequest, jsonResponse, rejectIfRateLimited } from '@/lib/rate-limit'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return jsonResponse({ error: 'This request is not allowed.' }, 403)

  const rejection = await rejectIfRateLimited(request, 'credential-uploads', 20)
  if (rejection) return rejection

  let body: HandleUploadBody
  try {
    body = (await request.json()) as HandleUploadBody
  } catch {
    return jsonResponse({ error: 'Invalid upload request.' }, 400)
  }

  try {
    const result = await handleUpload({
      request,
      body,
      onBeforeGenerateToken: async (pathname) => {
        if (!isCredentialDocumentPathname(pathname)) throw new Error('Invalid document path.')
        return {
          allowedContentTypes: [...ALLOWED_DOCUMENT_TYPES],
          maximumSizeInBytes: MAX_DOCUMENT_BYTES,
          addRandomSuffix: true,
        }
      },
    })
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return jsonResponse({ error: 'The document could not be uploaded.' }, 400)
  }
}

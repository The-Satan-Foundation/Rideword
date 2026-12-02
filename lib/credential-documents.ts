export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

export const ALLOWED_DOCUMENT_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]

/** Media types the AI assistant can read. Other allowed types are stored but must be entered manually. */
const AI_READABLE_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]

export const DOCUMENT_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'text/plain': '.txt',
}

export const PHOTO_ACCEPT = 'image/*'
export const DOCUMENT_ACCEPT = ALLOWED_DOCUMENT_TYPES.join(',')

export function getDocumentFileError(file: { type: string; size: number }): string | null {
  if (!ALLOWED_DOCUMENT_TYPES.includes(file.type)) return 'Use a photo, PDF, Word, or plain-text file.'
  if (file.size > MAX_DOCUMENT_BYTES) return 'Files must be 10 MB or smaller.'
  return null
}

export function isImageMediaType(mediaType: string) {
  return mediaType.startsWith('image/')
}

export function isAiReadableMediaType(mediaType: string) {
  return AI_READABLE_TYPES.includes(mediaType)
}

export function credentialDocumentPathname(fileName: string) {
  const safeName = fileName
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .slice(0, 96)
  return `credentials/${safeName || 'document'}`
}

export function isCredentialDocumentPathname(pathname: string) {
  return /^credentials\/[\w.-]+$/.test(pathname) && !pathname.includes('..')
}

export function credentialDocumentUrl(pathname: string) {
  return `/api/credentials/documents/file?pathname=${encodeURIComponent(pathname)}`
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export async function sha256FileHex(file: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

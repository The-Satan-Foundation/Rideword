import Image from 'next/image'
import { FileText, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { credentialDocumentUrl, formatFileSize, isImageMediaType } from '@/lib/credential-documents'
import type { CredentialDocument, CredentialDocumentSource } from '@/lib/types'

const SOURCE_LABELS: Record<CredentialDocumentSource, string> = {
  photo: 'Photo',
  camera: 'Camera capture',
  document: 'Document',
  link: 'Linked file',
}

type CredentialDocumentPreviewProps = {
  document: CredentialDocument
  onRemove?: () => void
}

export function CredentialDocumentPreview({ document, onRemove }: CredentialDocumentPreviewProps) {
  const href = credentialDocumentUrl(document.pathname)

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-secondary/20 p-3">
      {isImageMediaType(document.contentType) ? (
        <Image
          src={href}
          alt={`Preview of ${document.fileName}`}
          width={48}
          height={48}
          unoptimized
          className="size-12 shrink-0 rounded-md border border-border object-cover"
        />
      ) : (
        <span className="grid size-12 shrink-0 place-items-center rounded-md border border-border bg-secondary/40">
          <FileText className="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
      )}

      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="truncate text-sm font-medium">{document.fileName}</p>
        <p className="text-xs text-muted-foreground">
          {SOURCE_LABELS[document.source]} · {formatFileSize(document.size)}
        </p>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-primary underline-offset-4 hover:underline"
        >
          Open document
        </a>
      </div>

      {onRemove && (
        <Button type="button" variant="ghost" size="icon" onClick={onRemove} aria-label="Remove document">
          <X className="size-4" aria-hidden="true" />
        </Button>
      )}
    </div>
  )
}

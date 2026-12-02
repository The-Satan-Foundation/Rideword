'use client'

import { useId, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { Camera, FileText, Image as ImageIcon, Link2, Loader2, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DOCUMENT_ACCEPT, MAX_DOCUMENT_BYTES, PHOTO_ACCEPT } from '@/lib/credential-documents'

type FileSource = 'photo' | 'camera' | 'document'
type PickerMode = FileSource | 'link'

const MODE_OPTIONS: { value: PickerMode; label: string; Icon: LucideIcon }[] = [
  { value: 'photo', label: 'Photo', Icon: ImageIcon },
  { value: 'camera', label: 'Camera', Icon: Camera },
  { value: 'document', label: 'Document', Icon: FileText },
  { value: 'link', label: 'Link', Icon: Link2 },
]

const FILE_LABELS: Record<FileSource, string> = {
  photo: 'Choose a photo',
  camera: 'Take a photo of the document',
  document: 'Choose a PDF, Word, or text file',
}

type CredentialDocumentPickerProps = {
  busy: boolean
  onFile: (file: File, source: FileSource) => void
  onLink: (url: string) => void
}

export function CredentialDocumentPicker({ busy, onFile, onLink }: CredentialDocumentPickerProps) {
  const [mode, setMode] = useState<PickerMode>('photo')
  const [link, setLink] = useState('')
  const fileInputId = useId()
  const linkInputId = useId()
  const maxSizeLabel = `${MAX_DOCUMENT_BYTES / (1024 * 1024)} MB`

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file && mode !== 'link') onFile(file, mode)
  }

  function submitLink() {
    const url = link.trim()
    if (url && !busy) onLink(url)
  }

  function handleLinkKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter') {
      event.preventDefault()
      submitLink()
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-dashed border-border bg-secondary/20 p-4">
      <div role="group" aria-label="Document source" className="flex flex-wrap gap-2">
        {MODE_OPTIONS.map(({ value, label, Icon }) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={mode === value ? 'secondary' : 'ghost'}
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
            disabled={busy}
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </Button>
        ))}
      </div>

      {mode === 'link' ? (
        <div className="space-y-1.5">
          <Label htmlFor={linkInputId}>Link to a photo or document</Label>
          <div className="flex gap-2">
            <Input
              id={linkInputId}
              type="url"
              inputMode="url"
              placeholder="https://issuer.edu/records/diploma.pdf"
              value={link}
              maxLength={2_000}
              onChange={(event) => setLink(event.target.value)}
              onKeyDown={handleLinkKeyDown}
            />
            <Button type="button" variant="secondary" onClick={submitLink} disabled={busy || !link.trim()}>
              Import
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Public https:// links only. Aegis fetches the file once and keeps a private copy.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={fileInputId}>{FILE_LABELS[mode]}</Label>
          <Input
            key={mode}
            id={fileInputId}
            type="file"
            accept={mode === 'document' ? DOCUMENT_ACCEPT : PHOTO_ACCEPT}
            capture={mode === 'camera' ? 'environment' : undefined}
            disabled={busy}
            onChange={handleFileChange}
            className="cursor-pointer file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium"
          />
          <p className="text-xs text-muted-foreground">Up to {maxSizeLabel}. Stored privately; only a hash is recorded on the credential.</p>
        </div>
      )}

      {busy && (
        <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Storing the document privately…
        </p>
      )}
    </div>
  )
}

'use client'

import { useState, type FormEvent } from 'react'
import { Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { upload } from '@vercel/blob/client'
import { useAegis } from '@/lib/store'
import { CREDENTIAL_TYPE_OPTIONS } from '@/lib/issuers'
import {
  credentialDocumentPathname,
  getDocumentFileError,
  isAiReadableMediaType,
  sha256FileHex,
} from '@/lib/credential-documents'
import type { CredentialDocument, CredentialDocumentSource, CredentialType } from '@/lib/types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CredentialAssistant } from '@/components/dashboard/credential-assistant'
import { CredentialDocumentPicker } from '@/components/dashboard/credential-document-picker'
import { CredentialDocumentPreview } from '@/components/dashboard/credential-document-preview'

const UPLOAD_ENDPOINT = '/api/credentials/documents/upload'
const LINK_ENDPOINT = '/api/credentials/documents/link'
const ASSIST_ENDPOINT = '/api/credentials/assist'

const initial = {
  type: 'academic_degree' as CredentialType,
  title: '',
  issuer: '',
  issuerDomain: '',
  subject: '',
  identifier: '',
  issuedDate: '',
  expiryDate: '',
  verificationUrl: '',
}

type FormState = typeof initial

type AssistantFields = {
  type: CredentialType
  title: string
  issuer: string
  issuerDomain: string
  identifier: string
  issuedDate: string
  expiryDate: string
}

const SUGGESTED_TEXT_FIELDS = ['title', 'issuer', 'issuerDomain', 'identifier', 'issuedDate', 'expiryDate'] as const

async function readErrorMessage(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as { error?: string } | null
  return body?.error ?? fallback
}

export function UploadCredential() {
  const { addCredential, identity } = useAegis()
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [form, setForm] = useState<FormState>(initial)
  const [attachment, setAttachment] = useState<CredentialDocument | null>(null)
  const [attaching, setAttaching] = useState(false)
  const [assistBusy, setAssistBusy] = useState<'fill' | 'ask' | null>(null)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<string | null>(null)

  const set = (k: keyof FormState, v: string) => setForm((f) => ({ ...f, [k]: v }))

  function resetDialog() {
    setForm(initial)
    setAttachment(null)
    setQuestion('')
    setAnswer(null)
  }

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next) resetDialog()
  }

  async function attachFile(file: File, source: Exclude<CredentialDocumentSource, 'link'>) {
    const fileError = getDocumentFileError(file)
    if (fileError) {
      toast.error(fileError)
      return
    }
    setAttaching(true)
    try {
      const [blob, sha256] = await Promise.all([
        upload(credentialDocumentPathname(file.name), file, {
          access: 'private',
          handleUploadUrl: UPLOAD_ENDPOINT,
          contentType: file.type,
        }),
        sha256FileHex(file),
      ])
      setAttachment({
        pathname: blob.pathname,
        contentType: blob.contentType || file.type,
        size: file.size,
        sha256,
        fileName: file.name,
        source,
      })
      setAnswer(null)
    } catch {
      toast.error('The document could not be uploaded. Please try again.')
    } finally {
      setAttaching(false)
    }
  }

  async function attachLink(url: string) {
    setAttaching(true)
    try {
      const response = await fetch(LINK_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      if (!response.ok) {
        toast.error(await readErrorMessage(response, 'The link could not be imported.'))
        return
      }
      const { document } = (await response.json()) as { document: CredentialDocument }
      setAttachment(document)
      setAnswer(null)
    } catch {
      toast.error('The link could not be imported. Check your connection and try again.')
    } finally {
      setAttaching(false)
    }
  }

  async function fillFromAttachment() {
    if (!attachment) return
    setAssistBusy('fill')
    try {
      const response = await fetch(ASSIST_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pathname: attachment.pathname }),
      })
      if (!response.ok) {
        toast.error(await readErrorMessage(response, 'The assistant could not read this document.'))
        return
      }
      const { fields } = (await response.json()) as { fields: AssistantFields }

      const updates: Partial<FormState> = {}
      for (const key of SUGGESTED_TEXT_FIELDS) {
        if (fields[key] && !form[key]) updates[key] = fields[key]
      }
      if (fields.type && form.type === initial.type) updates.type = fields.type

      const filledCount = Object.keys(updates).length
      setForm((current) => ({ ...current, ...updates }))
      toast.success(
        filledCount
          ? `Filled ${filledCount} field${filledCount === 1 ? '' : 's'}. Check them before verifying.`
          : 'Nothing new to fill in. Check the details by hand.',
      )
    } catch {
      toast.error('The assistant could not be reached. Please try again.')
    } finally {
      setAssistBusy(null)
    }
  }

  async function askAboutAttachment() {
    const trimmed = question.trim()
    if (!attachment || !trimmed) return
    setAssistBusy('ask')
    try {
      const response = await fetch(ASSIST_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pathname: attachment.pathname, question: trimmed }),
      })
      if (!response.ok) {
        toast.error(await readErrorMessage(response, 'The assistant could not answer.'))
        return
      }
      const { answer: reply } = (await response.json()) as { answer: string }
      setAnswer(reply)
    } catch {
      toast.error('The assistant could not be reached. Please try again.')
    } finally {
      setAssistBusy(null)
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!form.title || !form.issuer) {
      toast.error('Add at least a title and issuing institution.')
      return
    }
    if (attaching) {
      toast.info('Wait for the document to finish storing.')
      return
    }
    setSubmitting(true)
    try {
      const subject = form.subject || identity?.displayName || ''
      const result = await addCredential({
        ...form,
        subject,
        fileName: attachment?.fileName,
        document: attachment ?? undefined,
      })
      resetDialog()
      setOpen(false)
      if (result.status === 'verified') {
        toast.success('Credential verified and anchored to the ledger.')
      } else if (result.status === 'pending_issuer') {
        toast.info('Held privately — will verify once the issuer joins the consortium.')
      } else if (result.status === 'rejected') {
        toast.error('Verification failed. Check the credential details.')
      } else {
        toast.warning('Credential added — needs review.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const assistantAvailable = attachment !== null && isAiReadableMediaType(attachment.contentType)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button size="sm" />}>
        <Plus className="mr-1 size-4" /> Add credential
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a credential</DialogTitle>
          <DialogDescription>
            Aegis verifies against opted-in issuers only — it never scrapes your data. Unlisted issuers are held privately
            until they join the network.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <section aria-labelledby="credential-document-heading" className="space-y-3">
            <h3 id="credential-document-heading" className="text-sm font-medium">
              Supporting document (optional)
            </h3>
            {attachment ? (
              <div className="space-y-3">
                <CredentialDocumentPreview document={attachment} onRemove={() => setAttachment(null)} />
                {assistantAvailable && (
                  <CredentialAssistant
                    busy={assistBusy}
                    question={question}
                    answer={answer}
                    onQuestionChange={setQuestion}
                    onFill={fillFromAttachment}
                    onAsk={askAboutAttachment}
                  />
                )}
              </div>
            ) : (
              <CredentialDocumentPicker
                busy={attaching}
                onFile={attachFile}
                onLink={attachLink}
              />
            )}
          </section>

          <div className="space-y-1.5">
            <Label htmlFor="type">Credential type</Label>
            <select
              id="type"
              value={form.type}
              onChange={(e) => set('type', e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              {CREDENTIAL_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value} className="bg-popover">
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              placeholder="e.g. B.Sc. Computer Science"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="issuer">Issuing institution</Label>
              <Input
                id="issuer"
                placeholder="e.g. MIT"
                value={form.issuer}
                onChange={(e) => set('issuer', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="issuerDomain">Issuer domain</Label>
              <Input
                id="issuerDomain"
                placeholder="e.g. mit.edu"
                value={form.issuerDomain}
                onChange={(e) => set('issuerDomain', e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="identifier">Identifier / number</Label>
            <Input
              id="identifier"
              placeholder="optional"
              value={form.identifier}
              onChange={(e) => set('identifier', e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="issuedDate">Issued date</Label>
              <Input
                id="issuedDate"
                type="date"
                value={form.issuedDate}
                onChange={(e) => set('issuedDate', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="expiryDate">Expiry date</Label>
              <Input
                id="expiryDate"
                type="date"
                value={form.expiryDate}
                onChange={(e) => set('expiryDate', e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="verificationUrl">Verification link (optional)</Label>
            <Input
              id="verificationUrl"
              placeholder="https://issuer.edu/verify/..."
              value={form.verificationUrl}
              onChange={(e) => set('verificationUrl', e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              A public link the issuer provides to confirm this record — the strongest signal.
            </p>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={submitting || attaching} className="w-full sm:w-auto">
              {submitting ? (
                <>
                  <Loader2 className="mr-1 size-4 animate-spin" /> Verifying…
                </>
              ) : (
                'Verify & add'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

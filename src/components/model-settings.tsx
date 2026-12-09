import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { api, ApiError } from '@/api/client'
import type { LlmSettings, LlmSettingsIn } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAsync } from '@/hooks/use-async'
import { useHealth } from '@/hooks/use-health'

const NONE = 'none'

function Form({ s, onChanged }: { s: LlmSettings; onChanged: (s: LlmSettings, reset: boolean) => void }) {
  const { refresh } = useHealth()
  const [provider, setProvider] = useState(s.current.preset)
  const [model, setModel] = useState(s.current.model)
  const [intentModel, setIntentModel] = useState(s.current.intent_model ?? '')
  const [answerModel, setAnswerModel] = useState(s.current.answer_model ?? '')
  const [key, setKey] = useState('')
  const [extras, setExtras] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(s.keys).filter(([, v]) => v.value !== undefined).map(([k, v]) => [k, v.value ?? ''])),
  )
  const [answerMode, setAnswerMode] = useState(s.current.answer_mode)
  const [reasoning, setReasoning] = useState(s.current.reasoning)
  const [busy, setBusy] = useState<'test' | 'save' | 'revert' | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string; warnings?: string[] } | null>(null)

  const spec = s.providers.find((p) => p.id === provider)
  const keyInfo = spec?.key_env ? s.keys[spec.key_env] : undefined
  const body = (): LlmSettingsIn => ({
    provider,
    model: provider === NONE ? '' : model,
    key: key || null,
    extras: Object.fromEntries((spec?.extras ?? []).map((e) => [e.name, extras[e.name] ?? e.default])),
    answer_mode: answerMode,
    reasoning,
    intent_model: provider === NONE ? '' : intentModel.trim(),
    answer_model: provider === NONE ? '' : answerModel.trim(),
  })

  function pick(id: string) {
    setProvider(id)
    setModel(s.providers.find((p) => p.id === id)?.default_model ?? '')
    setMsg(null)
  }

  async function run(kind: 'test' | 'save' | 'revert') {
    setBusy(kind)
    setMsg(null)
    try {
      if (kind === 'test') {
        const r = await api.testLlm(body())
        setMsg({ ok: r.ok, text: r.ok ? `Works: ${r.message}.` : `Did not work: ${r.message}.` })
      } else {
        const next = kind === 'save' ? await api.saveLlm(body()) : await api.revertLlm()
        setKey('')
        onChanged(next, kind === 'revert')
        refresh()
        setMsg({ ok: true, text: kind === 'save' ? 'Saved. New chats use this model now.' : 'Back to the server’s .env settings.', warnings: next.warnings })
      }
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Something went wrong.' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run('save') }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="llm-provider" className="text-sm font-medium">Provider</label>
          <select id="llm-provider" value={provider} onChange={(e) => pick(e.target.value)} className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground">
            <option value={NONE}>No model (deterministic)</option>
            {s.providers.map((p) => <option key={p.id} value={p.id}>{p.id === 'litellm' ? 'Other LiteLLM model' : p.label}</option>)}
          </select>
        </div>
        {provider !== NONE && (
          <div>
            <label htmlFor="llm-model" className="text-sm font-medium">Model</label>
            <Input id="llm-model" value={model} onChange={(e) => setModel(e.target.value)} placeholder={spec?.model_hint || 'provider/model-name…'} autoComplete="off" spellCheck={false} />
          </div>
        )}
      </div>

      {spec?.key_env && (
        <div>
          <label htmlFor="llm-key" className="text-sm font-medium">API key</label>
          <Input id="llm-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="new-password" spellCheck={false} placeholder={keyInfo?.set ? 'Leave empty to keep the saved key…' : 'Paste the key…'} aria-describedby="llm-key-h" />
          <p id="llm-key-h" className="mt-1 text-xs text-muted-foreground" data-testid="key-status">
            {keyInfo?.set ? `A key is set (${spec.key_env}, from ${keyInfo.source}).` : `No key set (${spec.key_env}).`} The key is sent once and never shown again.
          </p>
        </div>
      )}

      {(spec?.extras ?? []).map((e) => (
        <div key={e.name}>
          <label htmlFor={`llm-${e.name}`} className="text-sm font-medium">{e.name}</label>
          <Input id={`llm-${e.name}`} value={extras[e.name] ?? e.default} onChange={(ev) => setExtras({ ...extras, [e.name]: ev.target.value })} autoComplete="off" spellCheck={false} placeholder={e.default || 'https://…'} />
        </div>
      ))}

      {provider !== NONE && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="llm-answer" className="text-sm font-medium">Answer mode</label>
              <select id="llm-answer" value={answerMode} onChange={(e) => setAnswerMode(e.target.value)} className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground" aria-describedby="llm-answer-h">
                <option value="structured">Structured: facts first, no extra call</option>
                <option value="natural">Natural: the model drafts the answer</option>
              </select>
              <p id="llm-answer-h" className="mt-1 text-xs text-muted-foreground">Used by the older query route. Chat always labels who wrote its text.</p>
            </div>
            <label className="flex items-start gap-2 self-end pb-1 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={reasoning} onChange={(e) => setReasoning(e.target.checked)} />
              <span>Reasoning<span className="block text-xs text-muted-foreground">For models that think first. Costs more.</span></span>
            </label>
          </div>
          <details className="rounded-md border px-3 py-2" open={Boolean(intentModel || answerModel)}>
            <summary className="cursor-pointer text-sm font-medium">Advanced</summary>
            <p className="mt-1 text-xs text-muted-foreground">Optional faster models for understanding or phrasing. Leave blank to use the main model.</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="llm-intent-model" className="text-xs font-medium">Intent model</label>
                <Input id="llm-intent-model" value={intentModel} onChange={(e) => setIntentModel(e.target.value)} placeholder="Same as Model" autoComplete="off" spellCheck={false} />
              </div>
              <div>
                <label htmlFor="llm-answer-model" className="text-xs font-medium">Answer model</label>
                <Input id="llm-answer-model" value={answerModel} onChange={(e) => setAnswerModel(e.target.value)} placeholder="Same as Model" autoComplete="off" spellCheck={false} />
              </div>
            </div>
          </details>
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy !== null || provider === NONE} onClick={() => void run('test')}>
          {busy === 'test' && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />} Test
        </Button>
        <Button type="submit" disabled={busy !== null}>{busy === 'save' && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />} Save</Button>
        <Button type="button" variant="outline" disabled={busy !== null || !s.saved_file} onClick={() => void run('revert')}>Revert to .env</Button>
      </div>
      <div aria-live="polite">
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? '' : 'text-destructive'}`}>{msg.text}</p>}
        {msg?.warnings?.map((w) => <p key={w} className="text-sm text-muted-foreground">{w}</p>)}
        {s.llm_error && <p className="text-sm text-destructive">The server could not start this model: {s.llm_error}</p>}
      </div>
    </form>
  )
}

/** The model section: provider, model, write-only key. Read-only when the server has settings off. */
export function ModelSettings() {
  const { health } = useHealth()
  const res = useAsync((): Promise<LlmSettings> => api.llmSettings(), 'llm')
  const [override, setOverride] = useState<LlmSettings | null>(null)
  const [version, setVersion] = useState(0)
  const current = override ?? res.data

  if (res.loading) return <p role="status" className="text-sm text-muted-foreground">Loading{'…'}</p>
  if (!current) {
    return (
      <div className="space-y-2 text-sm">
        <p>{health && health.llm_provider !== 'none' ? `This server uses ${health.llm_provider} ${health.llm_model}.` : 'This server runs without a model.'}</p>
        <p className="text-muted-foreground" role="note">{res.error ?? 'Model settings are not available.'} They are set in the server&rsquo;s environment, and this screen is read-only.</p>
      </div>
    )
  }
  // The form restarts from the server's values only after a revert; a save keeps what you typed.
  return <Form s={current} key={version} onChanged={(next, reset) => { setOverride(next); if (reset) setVersion((v) => v + 1) }} />
}

export function ModelDialog({ open, onOpenChange, title }: { open: boolean; onOpenChange: (o: boolean) => void; title: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Your key goes straight to the server&rsquo;s settings, never through the chat.</DialogDescription>
        </DialogHeader>
        {open && <ModelSettings />}
      </DialogContent>
    </Dialog>
  )
}

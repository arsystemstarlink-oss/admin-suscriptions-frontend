import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Bold,
  CheckCircle2,
  Code2,
  ClipboardCopy,
  Clock3,
  Italic,
  LoaderCircle,
  Save,
  Send,
  ShieldCheck,
  Strikethrough,
  XCircle,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageHeader } from '@/components/design-system'
import { ConfirmDialog } from '@/components/design-system/ConfirmDialog'
import {
  useActivateWhatsAppTemplateSid,
  useOrganizationWhatsAppConfig,
  usePrepareWhatsAppTemplate,
  useReviewWhatsAppTemplate,
  useSendWhatsAppTestMessage,
  useWhatsAppTemplates,
} from '@/hooks/useOrganizations'
import {
  buildTemplatePreview,
  getTemplateDisplayStatus,
  PLATFORM_WHATSAPP_ID,
  validateTemplateBody,
} from '@/lib/whatsapp-setup'
import { cn } from '@/lib/utils'
import type { WhatsAppTemplateState } from '@/types/api'

interface TriggerTemplate {
  key: 'reminderV2NoButton' | 'dueDateWarningV2NoButton' | 'suspensionNoticeV2NoButton'
  title: string
  trigger: string
  timing: string
}

const TRIGGER_TEMPLATES: TriggerTemplate[] = [
  {
    key: 'reminderV2NoButton',
    title: 'Recordatorio de pago',
    trigger: 'Suscripción activa con un período pendiente.',
    timing: '3, 5 o 7 días antes del vencimiento.',
  },
  {
    key: 'dueDateWarningV2NoButton',
    title: 'Aviso de vencimiento',
    trigger: 'Suscripción activa con un período pendiente.',
    timing: 'El día exacto de vencimiento.',
  },
  {
    key: 'suspensionNoticeV2NoButton',
    title: 'Aviso de suspensión',
    trigger: 'La suscripción pasa de activa a suspendida.',
    timing: 'Inmediatamente después del cambio.',
  },
]

function StatusBadge({ template }: { template: WhatsAppTemplateState }) {
  const status = getTemplateDisplayStatus(template)
  const data = {
    active: { label: 'Activa', Icon: CheckCircle2, className: 'border-success/20 bg-success/10 text-success' },
    pending: { label: 'Pendiente de Meta', Icon: Clock3, className: 'border-warning/20 bg-warning/10 text-warning' },
    rejected: { label: 'Rechazada', Icon: XCircle, className: 'border-destructive/20 bg-destructive/10 text-destructive' },
    blocked: { label: 'Bloqueada', Icon: AlertTriangle, className: 'border-destructive/20 bg-destructive/10 text-destructive' },
    none: { label: 'Sin configurar', Icon: AlertTriangle, className: 'border-border bg-surface-muted text-muted-foreground' },
  }[status]

  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs', data.className)}>
      <data.Icon className="h-3 w-3" />
      {data.label}
    </span>
  )
}

function TemplateFlow({ template }: { template: WhatsAppTemplateState }) {
  const pending = template.request?.status === 'pending'
  const rejected = template.request?.status === 'rejected'
  const active = Boolean(template.activeContentSid)
  const steps = [
    { label: 'Preparar', done: Boolean(template.request) || active },
    { label: 'Meta', done: pending || rejected || active, current: pending },
    { label: 'SID', done: active, current: Boolean(pending && template.request?.contentSid) },
    { label: 'Activa', done: active },
  ]
  return (
    <ol className="grid grid-cols-4 gap-1" aria-label="Estado del flujo de plantilla">
      {steps.map((step, index) => (
        <li key={step.label} className="min-w-0 text-center">
          <div className={cn(
            'mx-auto flex h-7 w-7 items-center justify-center rounded-full border text-xs',
            step.done
              ? 'border-success/30 bg-success/10 text-success'
              : step.current
                ? 'border-warning/30 bg-warning/10 text-warning'
                : 'border-border bg-surface text-muted-foreground',
          )}>
            {step.done ? <CheckCircle2 className="h-3.5 w-3.5" /> : index + 1}
          </div>
          <p className={cn('mt-1 truncate text-[11px]', step.done ? 'text-foreground' : 'text-muted-foreground')}>
            {step.label}
          </p>
        </li>
      ))}
    </ol>
  )
}

function TemplatePreview({ body, template }: { body: string; template: WhatsAppTemplateState }) {
  const variables =
    template.request?.variables.map((key, index) => {
      const variable = template.availableVariables?.find((item) => item.key === key)
      return {
        key,
        placeholder: `{{${index + 1}}}`,
        description: variable?.description ?? key,
        sample: variable?.sample,
      }
    }) ?? template.variables ?? []

  return (
    <div className="rounded-xl border border-border-subtle bg-surface-muted p-3">
      <p className="mb-2 text-xs text-muted-foreground">Vista previa en WhatsApp</p>
      <div className="mx-auto max-w-md">
        <div className="w-fit max-w-[88%] rounded-lg rounded-tl-none border border-border-subtle bg-surface px-3 py-2 shadow-sm">
          <p className="whitespace-pre-wrap text-sm text-foreground">
            {buildTemplatePreview(body, variables).map((part, index) =>
              part.isVariable ? (
                <span key={index} className="rounded bg-primary/10 px-1 font-medium text-primary-text">
                  {part.text}
                </span>
              ) : (
                <span
                  key={index}
                  className={cn(
                    part.bold && 'font-bold',
                    part.italic && 'italic',
                    part.strikethrough && 'line-through',
                    part.monospace && 'font-mono',
                  )}
                >
                  {part.text}
                </span>
              ),
            )}
          </p>
          <p className="mt-1 text-right text-[10px] text-muted-foreground">Ahora ✓✓</p>
        </div>
      </div>
    </div>
  )
}

function TemplateRuleCard({
  trigger,
  template,
}: {
  trigger: TriggerTemplate
  template: WhatsAppTemplateState
}) {
  const prepare = usePrepareWhatsAppTemplate()
  const activateSid = useActivateWhatsAppTemplateSid()
  const reject = useReviewWhatsAppTemplate()
  const sendTest = useSendWhatsAppTestMessage()
  const request = template.request
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(request?.name ?? template.defaultName)
  const [body, setBody] = useState(request?.body ?? template.activeBody ?? template.defaultBody)
  const [contentSid, setContentSid] = useState('')
  const [rejectionOpen, setRejectionOpen] = useState(false)
  const [rejectionReason, setRejectionReason] = useState('')
  const [testPhone, setTestPhone] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    setName(request?.name ?? template.defaultName)
    setBody(request?.body ?? template.activeBody ?? template.defaultBody)
  }, [request?.name, request?.body, template.activeBody, template.defaultBody, template.defaultName])

  const variables =
    request?.variables ?? template.variables?.map((variable) => variable.key) ?? []
  const positionedVariables = variables.map((key, index) => {
    const variable = template.availableVariables?.find((item) => item.key === key)
    return {
      key,
      placeholder: `{{${index + 1}}}`,
      description: variable?.description ?? key,
      sample: variable?.sample,
      scope: variable?.scope,
    }
  })
  const draftVariables = variables.map((key, index) => {
    const variable = template.availableVariables?.find((item) => item.key === key)
    return {
      key,
      placeholder: `{{${index + 1}}}`,
      description: variable?.description ?? key,
      sample: variable?.sample,
      scope: variable?.scope,
    }
  })
  const validationError = validateTemplateBody(body, draftVariables, template.maxBodyLength)
  const validName = /^[a-z0-9_]{1,512}$/.test(name)
  const normalizedContentSid = contentSid.trim().replace(/\s+/g, '')
  const sidValid = /^HX[0-9a-fA-F]{32}$/.test(normalizedContentSid)

  const applyFormatting = (marker: '*' | '_' | '~' | '```') => {
    const textarea = textareaRef.current
    if (!textarea) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = body.slice(start, end)
    const nextBody = `${body.slice(0, start)}${marker}${selected || 'texto'}${marker}${body.slice(end)}`
    setBody(nextBody)
    requestAnimationFrame(() => {
      textarea.focus()
      const selectedStart = start + marker.length
      textarea.setSelectionRange(selectedStart, selectedStart + (selected || 'texto').length)
    })
  }

  const prepareDraft = () => {
    prepare.mutate({
      id: PLATFORM_WHATSAPP_ID,
      key: template.key,
      name,
      body,
      variables,
    }, {
      onSuccess: () => setEditing(false),
    })
  }

  const copyDraft = async () => {
    if (!request) return
    const text = [
      `Nombre: ${request.name}`,
      'Idioma: es',
      'Categoría: UTILITY',
      'Contenido:',
      request.body,
      'Variables:',
      ...draftVariables.map((variable) => `${variable.placeholder}: ${variable.description} (ejemplo: ${variable.sample ?? ''})`),
    ].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Datos copiados para Meta Business Manager')
    } catch {
      toast.error('No se pudo copiar. Selecciona el borrador manualmente.')
    }
  }

  const activate = () => {
    activateSid.mutate({
      id: PLATFORM_WHATSAPP_ID,
      key: template.key,
      contentSid: normalizedContentSid,
    })
  }

  const pending = request?.status === 'pending'

  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-surface text-surface-foreground">
      <header className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted">
            <Zap className="h-4 w-4 text-primary-text" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-foreground">{trigger.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{trigger.trigger}</p>
            <p className="text-xs text-muted-foreground">{trigger.timing}</p>
          </div>
        </div>
        <StatusBadge template={template} />
      </header>

      <div className="space-y-4 p-4">
        <TemplateFlow template={template} />

        {template.activeContentSid ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success/20 bg-success/10 p-3">
            <div>
              <p className="text-xs text-success">Content SID activo</p>
              <p className="break-all font-mono text-sm text-foreground">{template.activeContentSid}</p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>
              Crear nueva versión
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-warning/20 bg-warning/10 p-3">
            <p className="text-sm text-warning">Esta regla todavía no tiene una plantilla activa.</p>
            <Button type="button" size="sm" onClick={() => setEditing(true)}>
              Preparar plantilla
            </Button>
          </div>
        )}

        {template.activeBody && !editing && (
          <TemplatePreview body={template.activeBody} template={template} />
        )}

        {pending && (
          <div className="space-y-3 rounded-xl border border-border-subtle bg-surface-muted p-3">
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">Versión preparada: {request.name}</p>
              <p className="text-xs text-muted-foreground">
                Crea esta plantilla en Meta Business Manager. Cuando Meta la apruebe, pega aquí el Content SID.
              </p>
            </div>
            <TemplatePreview body={request.body} template={template} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={copyDraft}>
                <ClipboardCopy />
                Copiar datos para Meta
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={reject.isPending}
                onClick={() => setRejectionOpen(true)}
              >
                Registrar rechazo
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <div className="space-y-1">
                <Label htmlFor={`sid-${template.key}`}>Content SID aprobado</Label>
                <Input
                  id={`sid-${template.key}`}
                  value={contentSid}
                  onChange={(event) => setContentSid(event.target.value)}
                  placeholder="HX..."
                  maxLength={34}
                  autoComplete="off"
                />
              </div>
              <Button
                type="button"
                disabled={!sidValid || activateSid.isPending}
                onClick={activate}
              >
                {activateSid.isPending ? <LoaderCircle className="animate-spin" /> : <Save />}
                Activar SID
              </Button>
            </div>
          </div>
        )}

        {template.activeBody && pending && (
          <details className="rounded-xl border border-border-subtle bg-surface p-3">
            <summary className="cursor-pointer text-sm font-medium text-foreground">
              Comparar versión activa y versión pendiente
            </summary>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-medium text-success">Versión activa</p>
                <TemplatePreview body={template.activeBody} template={template} />
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-warning">Versión pendiente</p>
                {request && <TemplatePreview body={request.body} template={template} />}
              </div>
            </div>
          </details>
        )}

        {template.activeContentSid && !editing && (
          <div className="rounded-xl border border-border-subtle bg-surface p-3">
            <p className="text-sm font-medium text-foreground">Enviar una prueba</p>
            <p className="mt-1 text-xs text-muted-foreground">
              La prueba utiliza esta plantilla activa y sus datos de ejemplo.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <div className="space-y-1">
                <Label htmlFor={`test-${template.key}`}>Número de WhatsApp</Label>
                <Input
                  id={`test-${template.key}`}
                  value={testPhone}
                  onChange={(event) => setTestPhone(event.target.value)}
                  placeholder="+584..."
                  inputMode="tel"
                  autoComplete="tel"
                />
              </div>
              <Button
                type="button"
                disabled={!/^\+[1-9]\d{7,14}$/.test(testPhone) || sendTest.isPending}
                onClick={() => sendTest.mutate({
                  id: PLATFORM_WHATSAPP_ID,
                  to: testPhone,
                  templateKey: template.key,
                })}
              >
                {sendTest.isPending ? <LoaderCircle className="animate-spin" /> : <Send />}
                Enviar prueba
              </Button>
            </div>
          </div>
        )}

        {editing && (
          <div className="space-y-4 rounded-xl border border-border bg-surface p-4">
            <div className="space-y-2">
              <Label htmlFor={`name-${template.key}`}>Nombre en Meta</Label>
              <Input
                id={`name-${template.key}`}
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={512}
                placeholder={template.defaultName}
              />
              {!validName && (
                <p className="text-xs text-destructive">Usa solo letras minúsculas, números y guion bajo.</p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor={`body-${template.key}`}>Texto de la plantilla</Label>
                <div className="flex items-center gap-1" aria-label="Formato del texto">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Negrita"
                    title="Negrita"
                    onClick={() => applyFormatting('*')}
                  >
                    <Bold />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Cursiva"
                    title="Cursiva"
                    onClick={() => applyFormatting('_')}
                  >
                    <Italic />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Tachado"
                    title="Tachado"
                    onClick={() => applyFormatting('~')}
                  >
                    <Strikethrough />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Monoespaciado"
                    title="Monoespaciado"
                    onClick={() => applyFormatting('```')}
                  >
                    <Code2 />
                  </Button>
                </div>
              </div>
              <textarea
                ref={textareaRef}
                id={`body-${template.key}`}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                rows={8}
                maxLength={template.maxBodyLength}
                className="w-full resize-y rounded-md border border-input bg-surface-muted px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {validationError && <p className="text-xs text-destructive">{validationError}</p>}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">Variables enviadas por el backend</p>
              <div className="flex flex-wrap gap-2">
                {positionedVariables.map((variable) => (
                  <span
                    key={variable.key}
                    className="rounded-md border border-border-subtle bg-surface-muted px-2 py-1 text-xs text-foreground"
                  >
                    <strong>{variable.placeholder}</strong> {variable.description}
                  </span>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                El disparador no cambia. Twilio recibe estos datos en el mismo orden ya configurado por el backend.
              </p>
            </div>

            <TemplatePreview body={body} template={{ ...template, request: null }} />

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={!validName || Boolean(validationError) || prepare.isPending}
                onClick={prepareDraft}
              >
                {prepare.isPending ? <LoaderCircle className="animate-spin" /> : <ClipboardCopy />}
                {prepare.isPending ? 'Preparando...' : 'Preparar para Meta'}
              </Button>
            </div>
          </div>
        )}

        {request?.status === 'rejected' && (
          <div className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Meta rechazó la versión: {request.rejectionReason ?? 'sin motivo indicado'}.
              Puedes preparar una nueva versión.
            </p>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={rejectionOpen}
        onOpenChange={setRejectionOpen}
        title="¿Meta rechazó esta plantilla?"
        description="Registra el motivo para conservar el historial y preparar una versión corregida."
        confirmLabel="Registrar rechazo"
        pendingLabel="Registrando..."
        isPending={reject.isPending}
        destructive
        confirmDisabled={rejectionReason.trim().length === 0}
        onConfirm={() => {
          reject.mutate({
            id: PLATFORM_WHATSAPP_ID,
            key: template.key,
            status: 'rejected',
            rejectionReason: rejectionReason.trim(),
          }, {
            onSuccess: () => {
              setRejectionOpen(false)
              setRejectionReason('')
            },
          })
        }}
      >
        <div className="space-y-2">
          <Label htmlFor={`rejection-${template.key}`}>Motivo indicado por Meta</Label>
          <textarea
            id={`rejection-${template.key}`}
            value={rejectionReason}
            onChange={(event) => setRejectionReason(event.target.value)}
            rows={4}
            maxLength={500}
            placeholder="Describe qué parte debe corregirse..."
            className="w-full resize-y rounded-md border border-input bg-surface-muted px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </ConfirmDialog>
    </article>
  )
}

export function PlatformWhatsAppTemplateManager() {
  const config = useOrganizationWhatsAppConfig(PLATFORM_WHATSAPP_ID)
  const templates = useWhatsAppTemplates(PLATFORM_WHATSAPP_ID)

  if (templates.isLoading || config.isLoading) {
    return (
      <div className="flex min-h-40 items-center justify-center rounded-2xl border border-border bg-surface">
        <LoaderCircle className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (templates.isError || config.isError || !templates.data) {
    return (
      <div className="rounded-2xl border border-destructive/20 bg-destructive/10 p-4 text-sm text-destructive">
        No se pudo cargar la configuración de WhatsApp.
      </div>
    )
  }

  const byKey = new Map(templates.data.templates.map((template) => [template.key, template]))
  const activeCount = TRIGGER_TEMPLATES.filter(({ key }) => byKey.get(key)?.activeContentSid).length

  return (
    <div className="space-y-5">
      <PageHeader
        title="Plantillas de WhatsApp"
        description="Administra el texto que Meta aprueba y el SID que Twilio usa. Las reglas del backend no cambian."
        actions={
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted-foreground">
            <ShieldCheck className="h-3 w-3" />
            {activeCount} de 3 activas
          </span>
        }
      />

      <div className="rounded-2xl border border-border-subtle bg-surface-muted p-4">
        <p className="text-sm font-medium text-foreground">Cómo funciona</p>
        <ol className="mt-2 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
          <li><strong className="text-foreground">1.</strong> Prepara el texto y el nombre para Meta.</li>
          <li><strong className="text-foreground">2.</strong> Copia y envía la plantilla a Meta Business Manager.</li>
          <li><strong className="text-foreground">3.</strong> Cuando Meta apruebe, carga el Content SID en Twilio.</li>
        </ol>
      </div>

      <div className="space-y-4">
        {TRIGGER_TEMPLATES.map((trigger) => {
          const template = byKey.get(trigger.key)
          return template ? (
            <TemplateRuleCard key={trigger.key} trigger={trigger} template={template} />
          ) : null
        })}
      </div>
    </div>
  )
}

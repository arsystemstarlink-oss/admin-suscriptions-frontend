import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ClipboardCopy,
  Link2,
  LoaderCircle,
  Plus,
  RefreshCw,
  Send,
  Smartphone,
  XCircle,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { formatLocalDate, PLAN_USAGE_WARNING_PERCENT } from '@/lib/constants'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { qk } from '@/lib/query-keys'
import { cn } from '@/lib/utils'
import {
  buildTemplatePreview,
  describeTemplateUsage,
  getTemplateDisplayStatus,
  MAX_TEMPLATE_BODY_LENGTH,
  PLATFORM_WHATSAPP_ID,
  getPositionedTemplateVariables,
  remapTemplateBodyByVariableKey,
  validateTemplateBody,
} from '@/lib/whatsapp-setup'
import { ConfirmDialog } from '@/components/design-system'
import {
  useActivateWhatsAppTemplateSid,
  useConnectWhatsAppInboundWebhook,
  usePrepareMissingWhatsAppTemplates,
  usePrepareWhatsAppTemplate,
  useReviewWhatsAppTemplate,
  useSendWhatsAppTestMessage,
  useWhatsAppConnectionCheck,
  useWhatsAppFailures,
  useWhatsAppTemplates,
} from '@/hooks/useOrganizations'
import type {
  OrganizationWhatsAppConfig,
  OrganizationWhatsAppRules,
  PlatformWhatsAppSummary,
  WhatsAppMode,
  WhatsAppTemplateKey,
  WhatsAppTemplateState,
  WhatsAppTemplateVariableKey,
} from '@/types/api'

type Tone = 'success' | 'warning' | 'destructive' | 'muted'

const TONE_CLASSES: Record<Tone, string> = {
  success: 'border-success/20 bg-success/10 text-success',
  warning: 'border-warning/20 bg-warning/10 text-warning',
  destructive: 'border-destructive/20 bg-destructive/10 text-destructive',
  muted: 'border-border bg-surface-muted text-muted-foreground',
}

const TEMPLATE_GROUPS: {
  label: string
  buttonKey: WhatsAppTemplateKey
  noButtonKey: WhatsAppTemplateKey
  platformEvent: string
}[] = [
  {
    label: 'Recordatorio de pago',
    buttonKey: 'reminderV2',
    noButtonKey: 'reminderV2NoButton',
    platformEvent: 'Antes del vencimiento, según los días elegidos por cada organización.',
  },
  {
    label: 'Aviso de vencimiento',
    buttonKey: 'dueDateWarningV2',
    noButtonKey: 'dueDateWarningV2NoButton',
    platformEvent: 'El día de vencimiento, si la organización activa este aviso.',
  },
  {
    label: 'Aviso de suspensión',
    buttonKey: 'suspensionNoticeV2',
    noButtonKey: 'suspensionNoticeV2NoButton',
    platformEvent: 'Cuando el servicio pasa a suspendido, si la organización activa este aviso.',
  },
]

function createTemplateVersionName(baseName: string): string {
  return `${baseName}_${Date.now().toString(36)}`
}

export function Notice({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'destructive' ? XCircle : AlertTriangle
  return (
    <div className={cn('flex items-start gap-2 rounded-md border p-3 text-sm', TONE_CLASSES[tone])}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export function StepHeading({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h4 className="text-sm font-medium text-foreground">{title}</h4>
      <p className="text-xs text-muted-foreground">{description}</p>
    </div>
  )
}

export function WhatsAppProtectedTriggersSection() {
  const triggers = [
    {
      title: 'Recordatorio de pago',
      trigger: 'Suscripción activa con un período pendiente.',
      timing: 'Se evalúa 3, 5 o 7 días antes del vencimiento.',
      scope: 'Cada organización puede elegir qué días de anticipación activar.',
    },
    {
      title: 'Aviso de vencimiento',
      trigger: 'Suscripción activa con un período pendiente.',
      timing: 'Se evalúa el día exacto de vencimiento.',
      scope: 'Cada organización puede activar o desactivar este aviso.',
    },
    {
      title: 'Aviso de suspensión',
      trigger: 'La suscripción cambia de ACTIVA a SUSPENDIDA.',
      timing: 'Se evalúa inmediatamente después del cambio de estado.',
      scope: 'Cada organización puede activar o desactivar este aviso.',
    },
  ]

  return (
    <div className="space-y-3">
      <Notice tone="muted">
        <strong>Disparadores protegidos.</strong> Editar el texto de una plantilla no cambia cuándo se envía.
        Las reglas se administran por organización y siguen usando estas categorías fijas.
      </Notice>
      <div className="grid gap-3 lg:grid-cols-3">
        {triggers.map((item) => (
          <article key={item.title} className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 shrink-0 text-primary-text" />
              <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
            </div>
            <dl className="space-y-2 text-xs">
              <div>
                <dt className="font-medium text-foreground">Disparador</dt>
                <dd className="text-muted-foreground">{item.trigger}</dd>
              </div>
              <div>
                <dt className="font-medium text-foreground">Momento</dt>
                <dd className="text-muted-foreground">{item.timing}</dd>
              </div>
              <div>
                <dt className="font-medium text-foreground">Configuración</dt>
                <dd className="text-muted-foreground">{item.scope}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </div>
  )
}

/** `loading` no muestra etiqueta: evita anunciar "Pendiente" antes de saberlo. */
export type SetupStepState = 'done' | 'todo' | 'attention' | 'waiting' | 'optional' | 'loading'

const STEP_STATE_BADGES: Record<Exclude<SetupStepState, 'loading'>, { label: string; tone: Tone }> = {
  done: { label: 'Listo', tone: 'success' },
  todo: { label: 'Pendiente', tone: 'warning' },
  attention: { label: 'Revisar', tone: 'destructive' },
  waiting: { label: 'Por activar', tone: 'warning' },
  optional: { label: 'Opcional', tone: 'muted' },
}

export function SetupStep({
  id,
  number,
  title,
  summary,
  state,
  open,
  onToggle,
  children,
}: {
  id: string
  number: number
  title: string
  summary: string
  state: SetupStepState
  open: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  const badge = state === 'loading' ? null : STEP_STATE_BADGES[state]
  return (
    <div className="rounded-xl border border-border bg-surface text-surface-foreground">
      <h4>
        <button
          type="button"
          id={`${id}-header`}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={onToggle}
          className="flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            aria-hidden="true"
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold',
              state === 'done' ? TONE_CLASSES.success : TONE_CLASSES.muted,
            )}
          >
            {state === 'done' ? <Check className="h-4 w-4" /> : number}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-foreground">{title}</span>
            <span className="block text-xs text-muted-foreground">{summary}</span>
          </span>
          {badge && (
            <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-xs', TONE_CLASSES[badge.tone])}>
              {badge.label}
            </span>
          )}
          <ChevronDown
            aria-hidden="true"
            className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
          />
        </button>
      </h4>
      {/* Oculto en vez de desmontado: conserva lo que se estaba escribiendo al cambiar de paso. */}
      <div
        id={`${id}-panel`}
        role="region"
        aria-labelledby={`${id}-header`}
        hidden={!open}
        className="space-y-4 border-t border-border p-3 sm:p-4"
      >
        {children}
      </div>
    </div>
  )
}

export function WhatsAppConnectionStatus({ organizationId }: { organizationId: string }) {
  const check = useWhatsAppConnectionCheck(organizationId)

  if (check.isLoading) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="h-4 w-4 animate-spin" />
        Comprobando la conexión con Twilio...
      </p>
    )
  }
  if (check.isError || !check.data) {
    return <Notice tone="warning">No se pudo comprobar la conexión.</Notice>
  }
  if (check.data.status === 'not_configured') return null

  const tone: Tone =
    check.data.status === 'ok' ? 'success' : check.data.status === 'invalid_credentials' ? 'destructive' : 'warning'
  return (
    <Notice tone={tone}>
      <p>{check.data.message}</p>
      <button
        type="button"
        className="mt-1 inline-flex items-center gap-1 text-xs font-medium underline-offset-2 hover:underline"
        disabled={check.isFetching}
        onClick={() => check.refetch()}
      >
        <RefreshCw className={cn('h-3 w-3', check.isFetching && 'animate-spin')} />
        Comprobar de nuevo
      </button>
    </Notice>
  )
}

const REQUEST_BADGES = {
  active: { label: 'Activa en Twilio', tone: 'success', Icon: CheckCircle2 },
  pending: { label: 'Borrador preparado', tone: 'warning', Icon: Clock },
  rejected: { label: 'Rechazada en Meta', tone: 'destructive', Icon: XCircle },
  blocked: { label: 'Bloqueada', tone: 'destructive', Icon: AlertTriangle },
  none: { label: 'Sin preparar', tone: 'muted', Icon: Clock },
} as const

/** El mensaje como lo recibirá el cliente, con cada dato variable resaltado. */
function MessagePreview({
  body,
  variables,
  caption,
}: {
  body: string
  variables: WhatsAppTemplateState['variables']
  caption: string
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{caption}</p>
      <div className="rounded-xl border border-border-subtle bg-surface-muted p-3">
        <p className="w-fit max-w-full whitespace-pre-wrap wrap-break-word rounded-2xl bg-primary px-3 py-2 text-sm text-primary-foreground shadow-sm">
          {buildTemplatePreview(body, variables).map((part, index) => (
            <span
              key={index}
              className={cn(
                part.isVariable && 'rounded bg-primary-foreground/20 px-1 font-medium',
                part.bold && 'font-bold',
                part.italic && 'italic',
              )}
            >
              {part.text}
            </span>
          ))}
        </p>
      </div>
    </div>
  )
}

function TemplateButtonPreview({ button }: { button?: { title: string; sampleUrl: string } }) {
  if (!button) return null
  return (
    <div className="rounded-lg border border-border-subtle bg-surface p-2">
      <span className="block text-sm font-medium text-primary-text">{button.title}</span>
      <span className="block truncate text-xs text-muted-foreground">{button.sampleUrl}</span>
    </div>
  )
}

function TemplateCard({
  template,
  organizationId,
  twilioReady,
}: {
  template: WhatsAppTemplateState
  organizationId: string
  twilioReady: boolean
}) {
  const prepare = usePrepareWhatsAppTemplate()
  const review = useReviewWhatsAppTemplate()
  const activateSid = useActivateWhatsAppTemplateSid()
  const displayStatus = getTemplateDisplayStatus(template)
  const badge = REQUEST_BADGES[displayStatus]
  const [body, setBody] = useState(template.request?.body ?? template.defaultBody)
  const [variableKeys, setVariableKeys] = useState<WhatsAppTemplateVariableKey[]>(
    () => template.request?.variables ?? template.variables.map((variable) => variable.key),
  )
  const [variableToAdd, setVariableToAdd] = useState<WhatsAppTemplateVariableKey | ''>('')
  const [name, setName] = useState(() => createTemplateVersionName(template.defaultName))
  const [editing, setEditing] = useState(false)
  const [editorStage, setEditorStage] = useState<'content' | 'variables' | 'review'>('content')
  const [reviewingStatus, setReviewingStatus] = useState<'approved' | 'rejected' | null>(null)
  const [showSidActivation, setShowSidActivation] = useState(false)
  const [contentSid, setContentSid] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const textareaId = `whatsapp-template-${organizationId}-${template.key}`
  const errorId = `${textareaId}-error`

  const pending = displayStatus === 'pending'
  const showEditor = !pending && editing
  const draftVariables = getPositionedTemplateVariables(variableKeys, template.availableVariables)
  const bodyVariables = draftVariables.filter((variable) => variable.scope !== 'button')
  const unavailableVariable = variableKeys.find(
    (key) => !template.availableVariables.some((variable) => variable.key === key),
  )
  const validationError = unavailableVariable
    ? `El dato ${unavailableVariable} no está disponible para esta plantilla. Quítalo del contrato.`
    : validateTemplateBody(body, draftVariables, template.maxBodyLength ?? MAX_TEMPLATE_BODY_LENGTH)
  const validName = /^[a-z0-9_]{1,512}$/.test(name)
  const canContinue = validName && !validationError
  const activeBody = template.activeBody ?? null
  const pendingVariables = getPositionedTemplateVariables(
    template.request?.variables ?? template.variables.map((variable) => variable.key),
    template.availableVariables,
  )
  const buttonIndex = template.button ? variableKeys.indexOf(template.button.variable) + 1 : 0
  const draftButton = template.button
    ? {
        title: template.button.title,
        sampleUrl:
          template.button.urlTemplate && buttonIndex > 0
            ? template.button.urlTemplate
                .replace(/\{\{\d+\}\}/g, `{{${buttonIndex}}}`)
                .replace(
                  `{{${buttonIndex}}}`,
                  template.availableVariables.find((variable) => variable.key === template.button?.variable)
                    ?.sample ?? '',
                )
            : template.button.sampleUrl,
      }
    : undefined

  const prepareDraft = () => {
    prepare.mutate(
      { id: organizationId, key: template.key, name, body, variables: variableKeys },
      { onSuccess: () => setEditing(false) },
    )
  }

  const copyDraftForMeta = async () => {
    const request = template.request
    if (!request) return
    const requestVariables = getPositionedTemplateVariables(request.variables, template.availableVariables)
    const variableLines = requestVariables
      .map((variable) => `${variable.placeholder}: ${variable.description} (ejemplo: ${variable.sample ?? ''})`)
      .join('\n')
    const text = [
      `Nombre: ${request.name}`,
      'Idioma: es',
      'Categoría: UTILITY',
      'Contenido:',
      request.body,
      'Variables:',
      variableLines,
      ...(template.button
        ? [
            `Botón: ${template.button.title}`,
            `URL del botón: ${template.button.urlTemplate ?? 'Falta configurar la URL pública del portal.'}`,
          ]
        : []),
    ].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Datos copiados para Meta Business Manager')
    } catch {
      toast.error('No se pudo copiar. Selecciona y copia los datos manualmente.')
    }
  }

  const confirmReview = () => {
    if (!reviewingStatus) return
    review.mutate(
      { id: organizationId, key: template.key, status: reviewingStatus },
      { onSuccess: () => setReviewingStatus(null) },
    )
  }

  const activateWithSid = () => {
    activateSid.mutate(
      { id: organizationId, key: template.key, contentSid },
      { onSuccess: () => {
        setContentSid('')
        setShowSidActivation(false)
      } },
    )
  }

  const startNewVersion = () => {
    setName(createTemplateVersionName(template.defaultName))
    const keys =
      template.request?.status === 'rejected'
        ? template.request.variables
        : template.variables.map((variable) => variable.key)
    setVariableKeys(keys)
    setBody(
      template.request?.status === 'rejected'
        ? template.request.body
        : template.activeBody ?? template.defaultBody,
    )
    setEditorStage('content')
    setEditing(true)
  }

  const updateVariableKeys = (nextKeys: WhatsAppTemplateVariableKey[]) => {
    setBody((currentBody) => remapTemplateBodyByVariableKey(currentBody, variableKeys, nextKeys))
    setVariableKeys(nextKeys)
  }

  const addVariable = () => {
    if (!variableToAdd || variableKeys.includes(variableToAdd)) return
    const buttonKey = template.button?.variable
    const bodyKeys = variableKeys.filter((key) => key !== buttonKey)
    const buttonKeys = buttonKey && variableKeys.includes(buttonKey) ? [buttonKey] : []
    updateVariableKeys([...bodyKeys, variableToAdd, ...buttonKeys])
    setVariableToAdd('')
  }

  const moveVariable = (key: WhatsAppTemplateVariableKey, direction: -1 | 1) => {
    const bodyKeys = variableKeys.filter((item) => item !== template.button?.variable)
    const index = bodyKeys.indexOf(key)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= bodyKeys.length) return
    const [movingKey] = bodyKeys.splice(index, 1)
    bodyKeys.splice(nextIndex, 0, movingKey)
    const buttonKeys =
      template.button && variableKeys.includes(template.button.variable) ? [template.button.variable] : []
    updateVariableKeys([...bodyKeys, ...buttonKeys])
  }

  const removeVariable = (key: WhatsAppTemplateVariableKey) => {
    const variable = draftVariables.find((item) => item.key === key)
    if (!variable || variable.scope === 'button' || body.includes(variable.placeholder)) return
    updateVariableKeys(variableKeys.filter((item) => item !== key))
  }

  const insertVariable = (placeholder: string) => {
    const textarea = textareaRef.current
    const start = textarea?.selectionStart ?? body.length
    const end = textarea?.selectionEnd ?? body.length
    setBody(body.slice(0, start) + placeholder + body.slice(end))
    requestAnimationFrame(() => {
      textarea?.focus()
      textarea?.setSelectionRange(start + placeholder.length, start + placeholder.length)
    })
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface p-3">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-foreground">{template.label}</span>
          <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs', TONE_CLASSES[badge.tone])}>
            <badge.Icon className="h-3 w-3" />
            {badge.label}
          </span>
        </div>
      </div>

      {pending && (
        <>
          <div className="space-y-2 rounded-lg border border-border-subtle bg-surface-muted p-3">
            <p className="text-sm font-medium text-foreground">Nombre en Meta: {template.request?.name}</p>
            <p className="text-xs text-muted-foreground">
              Crea esta plantilla en Meta Business Manager. La app no la envía a aprobación.
            </p>
            <Button type="button" size="sm" variant="outline" onClick={copyDraftForMeta}>
              <ClipboardCopy />
              Copiar nombre, contenido y variables
            </Button>
          </div>
          <MessagePreview
            body={template.request?.body ?? ''}
            variables={pendingVariables}
            caption="Borrador para registrar en Meta"
          />
          <TemplateButtonPreview button={template.button} />
          <p className="text-xs text-muted-foreground">
            Cuando Meta indique que está aprobada, confírmalo aquí. Entonces se registrará en Twilio y se activará.
            {template.activeContentSid && ' Mientras tanto se sigue usando la plantilla actual.'}
          </p>
          {template.activeContentSid && (
            <details className="rounded-lg border border-border-subtle bg-surface-muted p-3 text-xs">
              <summary className="cursor-pointer font-medium text-foreground">
                Contrato activo · {template.activeContentSid}
              </summary>
              <ol className="mt-2 list-inside list-decimal space-y-1 text-muted-foreground">
                {template.variables.map((variable) => (
                  <li key={variable.key}>
                    {variable.placeholder} — {variable.description}
                  </li>
                ))}
              </ol>
              {template.activeContractStored === false && (
                <p className="mt-2 text-warning">
                  Contrato heredado del catálogo de la app; el orden real no se ha registrado desde Twilio.
                </p>
              )}
            </details>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={!twilioReady || review.isPending}
              onClick={() => setReviewingStatus('approved')}
            >
              Meta la aprobó; activar
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!twilioReady || activateSid.isPending}
              onClick={() => setShowSidActivation((open) => !open)}
            >
              Ya tengo el SID aprobado
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={review.isPending}
              onClick={() => setReviewingStatus('rejected')}
            >
              Registrar rechazo
            </Button>
          </div>
          {showSidActivation && (
            <div className="space-y-2 rounded-lg border border-border-subtle bg-surface p-3">
              <Label htmlFor={`${textareaId}-sid`}>Content SID aprobado en Twilio</Label>
              <Input
                id={`${textareaId}-sid`}
                value={contentSid}
                onChange={(event) => setContentSid(event.target.value)}
                placeholder="HX..."
                maxLength={34}
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                Copia el SID de la plantilla aprobada desde Twilio. Debe empezar por <strong>HX</strong>.
              </p>
              <Button
                type="button"
                size="sm"
                disabled={!/^HX[0-9a-fA-F]{32}$/.test(contentSid) || activateSid.isPending}
                onClick={activateWithSid}
              >
                {activateSid.isPending ? <LoaderCircle className="animate-spin" /> : <CheckCircle2 />}
                Activar SID
              </Button>
            </div>
          )}
          {!twilioReady && (
            <p className="text-xs text-muted-foreground">
              Conecta Twilio antes de activar una plantilla aprobada.
            </p>
          )}
        </>
      )}

      {displayStatus === 'rejected' && (
        <p className="text-xs text-destructive">
          {template.request?.rejectionReason
                ? `Motivo del rechazo en Meta: ${template.request.rejectionReason}`
                : 'Meta no indicó el motivo del rechazo.'}{' '}
          Ajusta el texto y prepara otra versión para Meta.
          {template.activeContentSid && ' Mientras tanto se sigue usando la plantilla anterior.'}
        </p>
      )}

      {displayStatus === 'blocked' && (
        <p className="text-xs text-destructive">
          Esta plantilla ya no está disponible para enviar. Prepara una versión de reemplazo.
        </p>
      )}

      {displayStatus === 'active' && !editing && (
        <>
          {activeBody ? (
            <>
              <MessagePreview body={activeBody} variables={template.variables} caption="Así lo recibe tu cliente" />
              <TemplateButtonPreview button={template.button} />
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              Usa una plantilla creada directamente en Twilio, por eso no mostramos su texto aquí.
            </p>
          )}
          {template.activeContractStored === false && (
            <Notice tone="warning">
              Este Content SID usa un contrato heredado del catálogo y no se puede verificar desde Twilio. Revisa el
              orden sugerido al preparar una nueva versión.
            </Notice>
          )}
          <button
            type="button"
            className="text-xs font-medium text-primary-text underline-offset-2 hover:underline"
            onClick={startNewVersion}
          >
            Preparar nueva versión
          </button>
        </>
      )}

      {!pending && !editing && displayStatus !== 'active' && (
        <Button type="button" size="sm" variant="outline" onClick={startNewVersion}>
          {displayStatus === 'none' ? 'Preparar versión para Meta' : 'Preparar nueva versión'}
        </Button>
      )}

      {showEditor && (
        <div className="space-y-4 rounded-xl border border-border-subtle bg-surface-muted p-4">
          <ol aria-label="Pasos para preparar la plantilla" className="grid grid-cols-3 gap-2">
            {[
              { key: 'content', number: '1', label: 'Contenido' },
              { key: 'variables', number: '2', label: 'Variables' },
              { key: 'review', number: '3', label: 'Revisión' },
            ].map((step) => (
              <li
                key={step.key}
                aria-current={editorStage === step.key ? 'step' : undefined}
                className={cn(
                  'rounded-md border px-2 py-2 text-center text-xs',
                  editorStage === step.key
                    ? 'border-primary bg-surface text-foreground'
                    : 'border-border bg-surface-muted text-muted-foreground',
                )}
              >
                <span className="mr-1 font-semibold">{step.number}.</span>
                {step.label}
              </li>
            ))}
          </ol>

          {editorStage === 'content' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor={`${textareaId}-name`}>Nombre de la plantilla en Meta</Label>
                <Input
                  id={`${textareaId}-name`}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={512}
                  pattern="[a-z0-9_]+"
                  aria-describedby={`${textareaId}-name-help`}
                />
                <p id={`${textareaId}-name-help`} className="text-xs text-muted-foreground">
                  Letras minúsculas, números y guion bajo; debe ser único en Meta.
                </p>
                {!validName && (
                  <p role="alert" className="text-xs text-destructive">
                    El nombre solo puede incluir letras minúsculas, números y guion bajo.
                  </p>
                )}
                {displayStatus === 'rejected' && (
                  <button
                    type="button"
                    className="text-xs font-medium text-primary-text underline-offset-2 hover:underline"
                    onClick={() => setName(`${template.defaultName}_${Date.now().toString(36)}`)}
                  >
                    Generar un nombre nuevo
                  </button>
                )}
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={textareaId}>Texto del mensaje</Label>
                  {body !== template.defaultBody && (
                    <button
                      type="button"
                      className="text-xs font-medium text-primary-text underline-offset-2 hover:underline"
                      onClick={() =>
                        setBody(
                          remapTemplateBodyByVariableKey(
                            template.defaultBody,
                            template.variables.map((variable) => variable.key),
                            variableKeys,
                          ),
                        )
                      }
                    >
                      Restaurar texto sugerido
                    </button>
                  )}
                </div>
                <textarea
                  ref={textareaRef}
                  id={textareaId}
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  rows={6}
                  maxLength={template.maxBodyLength ?? MAX_TEMPLATE_BODY_LENGTH}
                  aria-invalid={validationError ? true : undefined}
                  aria-describedby={validationError ? errorId : undefined}
                  className="w-full resize-y rounded-md border border-input bg-surface px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
                />
                <details className="rounded-lg border border-border bg-surface p-3">
                  <summary className="cursor-pointer text-sm font-medium text-foreground">
                    Insertar un dato en el texto
                  </summary>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {bodyVariables.map((variable) => (
                      <button
                        key={variable.key}
                        type="button"
                        title={`Insertar ${variable.placeholder} en el cursor`}
                        onClick={() => insertVariable(variable.placeholder)}
                        className="inline-flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="font-semibold">{variable.placeholder}</span>
                        <span>{variable.description}</span>
                      </button>
                    ))}
                  </div>
                </details>
                <p className="text-xs text-muted-foreground">
                  Los asteriscos del texto se muestran como negrita en WhatsApp.
                </p>
                {validationError && (
                  <p id={errorId} role="alert" className="text-xs text-destructive">
                    {validationError}
                  </p>
                )}
              </div>
            </div>
          )}

          {editorStage === 'variables' && (
            <div className="space-y-3">
              <div>
                <h4 className="text-sm font-semibold text-foreground">Datos y orden para Twilio</h4>
                <p className="text-xs text-muted-foreground">
                  El número de cada dato se actualiza también en el texto si cambias el orden.
                </p>
              </div>
              <div className="space-y-2">
                {draftVariables.map((variable) => {
                  const bodyIndex = bodyVariables.findIndex((item) => item.key === variable.key)
                  const isButtonVariable = variable.scope === 'button'
                  return (
                    <div
                      key={variable.key}
                      className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2"
                    >
                      <span className="min-w-0 text-sm text-foreground">
                        <span className="mr-2 inline-flex min-w-9 justify-center rounded bg-surface-muted px-1.5 py-0.5 font-semibold">
                          {variable.placeholder}
                        </span>
                        <span>{variable.description}</span>
                        {variable.sample && (
                          <span className="mt-0.5 block pl-11 text-xs text-muted-foreground">
                            Ejemplo: {variable.sample}
                          </span>
                        )}
                        {isButtonVariable && (
                          <span className="mt-0.5 block pl-11 text-xs text-muted-foreground">
                            Se usa en la dirección del botón, no en el cuerpo.
                          </span>
                        )}
                      </span>
                      {!isButtonVariable && (
                        <span className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Subir ${variable.description}`}
                            disabled={bodyIndex <= 0}
                            onClick={() => moveVariable(variable.key, -1)}
                          >
                            <ArrowUp />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Bajar ${variable.description}`}
                            disabled={bodyIndex === bodyVariables.length - 1}
                            onClick={() => moveVariable(variable.key, 1)}
                          >
                            <ArrowDown />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Quitar ${variable.description}`}
                            disabled={body.includes(variable.placeholder)}
                            onClick={() => removeVariable(variable.key)}
                          >
                            <XCircle />
                          </Button>
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  value={variableToAdd}
                  onChange={(event) => setVariableToAdd(event.target.value as WhatsAppTemplateVariableKey | '')}
                  aria-label="Seleccionar dato compatible para añadir"
                  className="min-h-10 flex-1 rounded-md border border-input bg-surface px-3 text-sm text-foreground"
                >
                  <option value="">Selecciona un dato compatible</option>
                  {template.availableVariables
                    .filter(
                      (variable) => variable.scope !== 'button' && !variableKeys.includes(variable.key),
                    )
                    .map((variable) => (
                      <option key={variable.key} value={variable.key}>
                        {variable.description}
                      </option>
                    ))}
                </select>
                <Button type="button" size="sm" variant="outline" disabled={!variableToAdd} onClick={addVariable}>
                  <Plus />
                  Añadir
                </Button>
              </div>
              {validationError && (
                <p role="alert" className="text-xs text-destructive">
                  {validationError} Corrige el contrato o vuelve a Contenido para ajustar el texto.
                </p>
              )}
            </div>
          )}

          {editorStage === 'review' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-surface p-3">
                <p className="text-xs text-muted-foreground">Nombre en Meta</p>
                <p className="text-sm font-medium text-foreground">{name}</p>
                <p className="mt-3 text-xs text-muted-foreground">Contrato de esta versión</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {draftVariables.map((variable) => (
                    <span
                      key={variable.key}
                      className="rounded-md border border-border-subtle bg-surface-muted px-2 py-1 text-xs text-foreground"
                    >
                      <strong>{variable.placeholder}</strong> {variable.description}
                    </span>
                  ))}
                </div>
              </div>
              <MessagePreview
                body={body}
                variables={draftVariables}
                caption="Vista previa del mensaje para el cliente"
              />
              <TemplateButtonPreview button={draftButton} />
              {template.activeContentSid && (
                <p className="text-xs text-muted-foreground">
                  La versión activa seguirá enviándose hasta que Meta apruebe esta plantilla y se registre en Twilio.
                </p>
              )}
              {validationError && (
                <p role="alert" className="text-xs text-destructive">
                  {validationError}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancelar
              </Button>
              {editorStage !== 'content' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setEditorStage(editorStage === 'review' ? 'variables' : 'content')}
                >
                  Atrás
                </Button>
              )}
            </div>
            {editorStage === 'content' && (
              <Button type="button" size="sm" onClick={() => setEditorStage('variables')}>
                Siguiente: variables
              </Button>
            )}
            {editorStage === 'variables' && (
              <Button type="button" size="sm" disabled={!canContinue} onClick={() => setEditorStage('review')}>
                Siguiente: revisar
              </Button>
            )}
            {editorStage === 'review' && (
              <Button type="button" size="sm" onClick={prepareDraft} disabled={prepare.isPending || !canContinue}>
                {prepare.isPending && <LoaderCircle className="animate-spin" />}
                {prepare.isPending ? 'Guardando...' : 'Preparar borrador para Meta'}
              </Button>
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={reviewingStatus !== null}
        onOpenChange={(open) => {
          if (!open) setReviewingStatus(null)
        }}
        title={reviewingStatus === 'approved' ? '¿Meta aprobó esta plantilla?' : '¿Registrar rechazo de Meta?'}
        description={
          reviewingStatus === 'approved'
            ? 'Confirma solo después de ver la aprobación en Meta Business Manager. La app registrará el contenido en Twilio y lo activará; la versión anterior dejará de usarse.'
            : 'La versión anterior seguirá activa. Podrás corregir el borrador y preparar otra versión.'
        }
        confirmLabel={reviewingStatus === 'approved' ? 'Registrar en Twilio y activar' : 'Registrar rechazo'}
        pendingLabel="Guardando..."
        destructive={reviewingStatus === 'rejected'}
        isPending={review.isPending}
        onConfirm={confirmReview}
      />
    </div>
  )
}

export function WhatsAppTemplatesStep({
  organizationId,
  twilioReady,
  rules,
}: {
  organizationId: string
  twilioReady: boolean
  rules: OrganizationWhatsAppRules
}) {
  const queryClient = useQueryClient()
  const templates = useWhatsAppTemplates(organizationId)
  const prepareMissing = usePrepareMissingWhatsAppTemplates()
  const isPlatformAccount = organizationId === PLATFORM_WHATSAPP_ID
  const missingCount =
    templates.data?.templates.filter((template) => getTemplateDisplayStatus(template) === 'none').length ?? 0
  const [selectedGroupKey, setSelectedGroupKey] = useState<WhatsAppTemplateKey | null>(null)
  const [selectedTemplateKey, setSelectedTemplateKey] = useState<WhatsAppTemplateKey | null>(null)
  const selectedGroup = TEMPLATE_GROUPS.find((group) => group.buttonKey === selectedGroupKey)
  const selectedTemplate = templates.data?.templates.find((template) => template.key === selectedTemplateKey)

  // Una plantilla aprobada cambia los requisitos que muestra el resumen de arriba.
  const activeSignature = templates.data?.templates.map((template) => template.activeContentSid).join('|')
  const previousSignature = useRef(activeSignature)
  useEffect(() => {
    if (previousSignature.current !== undefined && previousSignature.current !== activeSignature) {
      queryClient.invalidateQueries({ queryKey: qk.organizations.whatsappConfig(organizationId) })
    }
    previousSignature.current = activeSignature
  }, [activeSignature, organizationId, queryClient])

  return (
    <div className="space-y-3">
      {templates.isLoading && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Cargando plantillas...
        </p>
      )}
      {templates.isError && !templates.data && (
        <div className="space-y-2">
          <Notice tone="destructive">No se pudieron cargar las plantillas.</Notice>
          <Button type="button" variant="outline" size="sm" onClick={() => templates.refetch()}>
            Reintentar
          </Button>
        </div>
      )}
      {templates.data?.templates && selectedTemplate && selectedGroup ? (
        <div className="space-y-3">
          <Button type="button" variant="ghost" className="px-0" onClick={() => setSelectedTemplateKey(null)}>
            <ArrowLeft className="h-4 w-4" />
            Volver a las variantes
          </Button>
          <TemplateCard
            template={selectedTemplate}
            organizationId={organizationId}
            twilioReady={twilioReady}
          />
        </div>
      ) : templates.data?.templates && selectedGroup ? (
        <div className="space-y-3">
          <Button type="button" variant="ghost" className="px-0" onClick={() => setSelectedGroupKey(null)}>
            <ArrowLeft className="h-4 w-4" />
            Todos los avisos
          </Button>
          <div>
            <h3 className="text-base font-semibold text-foreground">{selectedGroup.label}</h3>
            <p className="text-sm text-muted-foreground">
              {isPlatformAccount
                ? `${selectedGroup.platformEvent} Cada organización configura cuándo activar este aviso.`
                : `Regla de esta organización: ${describeTemplateUsage(selectedGroup.buttonKey, rules)?.when ?? selectedGroup.platformEvent}`}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">Elige qué versión quieres administrar.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {templates.data.templates
              .filter(
                (template) =>
                  template.key === selectedGroup.buttonKey || template.key === selectedGroup.noButtonKey,
              )
              .map((template) => {
                const status = getTemplateDisplayStatus(template)
                const badge = REQUEST_BADGES[status]
                const hasOlderActive = Boolean(template.activeContentSid && status !== 'active')
                return (
                  <div key={template.key} className="space-y-3 rounded-xl border border-border bg-surface p-4">
                    <div className="space-y-1">
                      <h4 className="text-sm font-semibold text-foreground">{template.label}</h4>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs',
                          TONE_CLASSES[badge.tone],
                        )}
                      >
                        <badge.Icon className="h-3 w-3" />
                        {badge.label}
                      </span>
                    </div>
                    {hasOlderActive && (
                      <p className="text-xs text-muted-foreground">La versión activa anterior sigue en uso.</p>
                    )}
                    <Button type="button" size="sm" onClick={() => setSelectedTemplateKey(template.key)}>
                      {status === 'none' ? 'Crear plantilla' : 'Abrir plantilla'}
                    </Button>
                  </div>
                )
              })}
          </div>
        </div>
      ) : templates.data?.templates ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                {isPlatformAccount ? 'Plantillas predeterminadas' : 'Plantillas de esta organización'}
              </h3>
              <p className="text-sm text-muted-foreground">
                Las reglas deciden cuándo enviar; aquí solo administras el contenido.
              </p>
            </div>
            {!twilioReady && (
              <span className="text-xs text-warning">Twilio debe estar conectado para activar una plantilla.</span>
            )}
          </div>
          <details className="rounded-lg border border-border-subtle bg-surface-muted p-3">
            <summary className="cursor-pointer text-sm font-medium text-foreground">
              Cómo preparar y activar una versión
            </summary>
            <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-muted-foreground">
              <li>Elige un aviso y una variante; edita el texto sin quitar sus variables requeridas.</li>
              <li>
                Prepara y copia los datos. Después, crea la plantilla y envíala a revisión en Meta Business Manager.{' '}
                <a
                  href="https://business.facebook.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary-text underline-offset-2 hover:underline"
                >
                  Abrir Meta Business Manager
                </a>
              </li>
              <li>Cuando Meta la apruebe, confirma aquí para activarla en Twilio. La versión anterior sigue vigente hasta entonces.</li>
            </ol>
          </details>
          {missingCount > 1 && (
            <details className="rounded-lg border border-border-subtle bg-surface-muted p-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground">
                Preparar varias plantillas de una vez
              </summary>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  Guarda {missingCount} borradores con el texto sugerido. Después debes crear cada plantilla en Meta.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={prepareMissing.isPending}
                  onClick={() => prepareMissing.mutate(organizationId)}
                >
                  {prepareMissing.isPending ? 'Preparando...' : `Preparar ${missingCount} borradores`}
                </Button>
              </div>
            </details>
          )}
          {TEMPLATE_GROUPS.map((group) => {
            const groupTemplates = templates.data.templates.filter(
              (template) => template.key === group.buttonKey || template.key === group.noButtonKey,
            )
            const activeCount = groupTemplates.filter((template) => template.activeContentSid).length
            const pendingCount = groupTemplates.filter(
              (template) => getTemplateDisplayStatus(template) === 'pending',
            ).length
            const usage = describeTemplateUsage(group.buttonKey, rules)
            const groupDescription = isPlatformAccount
              ? `${group.platformEvent} El calendario se configura por organización.`
              : usage?.when ?? group.platformEvent

            return (
              <div key={group.buttonKey} className="rounded-xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-foreground">{group.label}</h4>
                    <p className="mt-1 text-xs text-muted-foreground">{groupDescription}</p>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <span>{activeCount}/{groupTemplates.length} activas</span>
                    {pendingCount > 0 && <span className="block text-warning">{pendingCount} borradores</span>}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  onClick={() => setSelectedGroupKey(group.buttonKey)}
                >
                  Elegir variante
                </Button>
              </div>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export function WhatsAppWebhooksStep({
  organizationId,
  webhooks,
  twilioReady,
}: {
  organizationId: string
  webhooks: OrganizationWhatsAppConfig['webhooks']
  twilioReady: boolean
}) {
  const check = useWhatsAppConnectionCheck(organizationId)
  const connect = useConnectWhatsAppInboundWebhook()
  const [confirmingReplace, setConfirmingReplace] = useState(false)
  const connected = check.data?.inboundWebhookConnected
  // Otra dirección ya recibe las respuestas: conectarla aquí la deja sin ellas.
  const currentUrl = connected === false ? check.data?.inboundWebhookUrl : null

  const connectNow = () =>
    connect.mutate(organizationId, { onSettled: () => setConfirmingReplace(false) })

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('URL copiada.')
    } catch {
      toast.error('No se pudo copiar la URL. Revisa los permisos del portapapeles.')
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Cuando un cliente responde a un aviso, Twilio necesita saber a dónde entregar ese mensaje. Con esta
        dirección, las respuestas aparecen en{' '}
        <Link to="/chats" className="font-medium text-primary-text underline-offset-2 hover:underline">
          Chats
        </Link>
        . Sin ella los avisos se envían igual, pero no verás lo que te contestan.
      </p>
      {webhooks ? (
        <>
          {connected === true ? (
            <Notice tone="success">Conectado: tu número ya entrega las respuestas a esta app.</Notice>
          ) : (
            <div className="space-y-2">
              <Button
                type="button"
                disabled={!twilioReady || connect.isPending}
                onClick={() => (currentUrl ? setConfirmingReplace(true) : connectNow())}
              >
                {connect.isPending ? <LoaderCircle className="animate-spin" /> : <Link2 />}
                {connect.isPending ? 'Conectando...' : 'Conectar automáticamente'}
              </Button>
              <p className="text-xs text-muted-foreground">
                {twilioReady
                  ? 'La app lo configura en tu cuenta de Twilio por ti. No tienes que copiar nada.'
                  : 'Completa primero el paso 1.'}
              </p>
            </div>
          )}
          <details className="rounded-md border border-border-subtle bg-surface-muted p-3">
            <summary className="cursor-pointer text-sm font-medium text-foreground">
              Hacerlo a mano en Twilio
            </summary>
            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-2">
                <Input readOnly aria-label="URL para mensajes entrantes" value={webhooks.inbound} />
                <Button type="button" variant="outline" className="shrink-0" onClick={() => copyUrl(webhooks.inbound)}>
                  <ClipboardCopy />
                  Copiar
                </Button>
              </div>
              <ol className="list-inside list-decimal space-y-1 text-sm text-muted-foreground">
                <li>Copia la dirección de arriba.</li>
                <li>En Twilio, entra en Messaging › Senders › WhatsApp senders y abre tu número.</li>
                <li>Pégala en el campo del webhook para mensajes entrantes, con método POST, y guarda.</li>
              </ol>
              <p className="text-xs text-muted-foreground">
                Si recibes los mensajes a través de un Messaging Service, pégala allí. En ese caso este paso seguirá
                sin marcarse como listo: compruébalo respondiendo al mensaje de prueba.
              </p>
            </div>
          </details>
          <ConfirmDialog
            open={confirmingReplace}
            onOpenChange={setConfirmingReplace}
            title="¿Reemplazar la dirección actual?"
            description={`Tu número entrega hoy las respuestas a ${currentUrl}. Si otro sistema las usa, dejará de recibirlas.`}
            confirmLabel="Reemplazar"
            pendingLabel="Conectando..."
            isPending={connect.isPending}
            onConfirm={connectNow}
          />
        </>
      ) : (
        <Notice tone="muted">
          Este servidor no tiene una dirección pública https. La URL aparecerá aquí cuando se configure.
        </Notice>
      )}
    </div>
  )
}

export function WhatsAppTestStep({
  organizationId,
  disabled,
  disabledReason = 'Disponible cuando haya al menos una plantilla aprobada en Meta y activa en Twilio.',
}: {
  organizationId: string
  disabled: boolean
  disabledReason?: string
}) {
  const send = useSendWhatsAppTestMessage()
  const [phone, setPhone] = useState('')
  const inputId = `whatsapp-test-phone-${organizationId}`

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Te enviamos uno de tus mensajes aprobados con datos de ejemplo, para que veas lo mismo que verá tu cliente.
        Twilio lo cobra como un mensaje normal.
      </p>
      <div className="space-y-2">
        <Label htmlFor={inputId}>Tu número de WhatsApp</Label>
        <div className="flex items-center gap-2">
          <Input
            id={inputId}
            inputMode="tel"
            autoComplete="tel"
            placeholder="+584123456789"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            className="shrink-0"
            disabled={disabled || send.isPending || !phone.trim()}
            onClick={() => send.mutate({ id: organizationId, to: phone.trim() })}
          >
            {send.isPending ? <LoaderCircle className="animate-spin" /> : <Send />}
            {send.isPending ? 'Enviando...' : 'Enviar'}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {disabled
            ? disabledReason
            : 'Con código de país, por ejemplo +58. Si respondes a la prueba, compruebas también que las respuestas llegan a Chats.'}
        </p>
      </div>
    </div>
  )
}

const MODE_OPTIONS: { mode: WhatsAppMode; Icon: typeof Zap; title: string; points: string[] }[] = [
  {
    mode: 'platform',
    Icon: Zap,
    title: 'WhatsApp de la plataforma',
    points: ['Listo al instante, sin configurar nada', 'Mensajes incluidos en tu plan, con un tope mensual'],
  },
  {
    mode: 'own',
    Icon: Smartphone,
    title: 'Tu propio número',
    points: [
      'Requiere una cuenta Twilio y un número exclusivo, distinto al de la plataforma',
      'Tus clientes ven tu número; pagas los mensajes a Twilio',
    ],
  },
]

export function WhatsAppModePicker({
  mode,
  pending,
  ownReady,
  onChange,
}: {
  mode: WhatsAppMode
  pending: boolean
  ownReady: boolean
  onChange: (mode: WhatsAppMode) => void
}) {
  const [confirmOwnChange, setConfirmOwnChange] = useState(false)

  return (
    <>
      <div role="radiogroup" aria-label="Desde dónde se envían los avisos" className="grid gap-2 sm:grid-cols-2">
        {MODE_OPTIONS.map(({ mode: option, Icon, title, points }) => {
          const selected = option === mode
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={pending}
              onClick={() => {
                if (selected) return
                if (option === 'own' && !ownReady) {
                  setConfirmOwnChange(true)
                  return
                }
                onChange(option)
              }}
              className={cn(
                'rounded-xl border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
                selected
                  ? 'border-border-strong bg-surface-active text-surface-foreground'
                  : 'border-border bg-surface text-surface-foreground hover:bg-surface-hover',
              )}
            >
              <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                <Icon className="h-4 w-4 shrink-0 text-primary-text" aria-hidden="true" />
                {title}
                {selected && (
                  <span className="ml-auto rounded-full border border-border bg-surface-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                    Seleccionado
                  </span>
                )}
              </span>
              {option === 'own' && !ownReady && (
                <span className="mt-1 block text-xs font-medium text-warning">Pendiente de configurar</span>
              )}
              <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                {points.map((point) => <li key={point}>{point}</li>)}
              </ul>
            </button>
          )
        })}
      </div>
      <ConfirmDialog
        open={confirmOwnChange}
        onOpenChange={setConfirmOwnChange}
        title="Cambiar al número propio"
        description="Si todavía falta configurar Twilio o alguna plantilla requerida, los avisos por WhatsApp de esta organización quedarán en pausa. Al cambiar, dejará de usar el WhatsApp de la plataforma."
        confirmLabel="Cambiar igualmente"
        onConfirm={() => {
          setConfirmOwnChange(false)
          onChange('own')
        }}
      />
    </>
  )
}

function UsageMeter({ usage }: { usage: PlatformWhatsAppSummary['usage'] }) {
  const percent = usage.limit > 0 ? Math.min(100, Math.round((usage.used / usage.limit) * 100)) : 100
  const exhausted = usage.used >= usage.limit
  const tone: Tone = exhausted ? 'destructive' : percent >= PLAN_USAGE_WARNING_PERCENT ? 'warning' : 'success'
  const barClass = { success: 'bg-success', warning: 'bg-warning', destructive: 'bg-destructive', muted: 'bg-muted' }[tone]
  return (
    <div className="space-y-2 rounded-xl border border-border bg-surface p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-foreground">Mensajes de este mes</span>
        <span className="text-sm text-foreground">
          <span className="font-semibold">{usage.used}</span> de {usage.limit}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Mensajes usados este mes"
        aria-valuemin={0}
        aria-valuemax={usage.limit}
        aria-valuenow={Math.min(usage.used, usage.limit)}
        className="h-2 overflow-hidden rounded-full bg-surface-muted"
      >
        <div className={cn('h-full rounded-full', barClass)} style={{ width: `${percent}%` }} />
      </div>
      <p className={cn('text-xs', exhausted ? 'text-destructive' : 'text-muted-foreground')}>
        {exhausted
          ? 'Llegaste al tope: los avisos están en pausa hasta el día 1. Para seguir enviando, sube de plan o usa tu propio número.'
          : 'Cuenta cada aviso, cada respuesta que envías desde Chats y cada prueba. Se renueva el día 1 de cada mes.'}
      </p>
    </div>
  )
}

/** Lo que ve una organización que envía con la cuenta de la plataforma: nada que configurar. */
export function WhatsAppPlatformPanel({
  organizationId,
  platform,
}: {
  organizationId: string
  platform: PlatformWhatsAppSummary
}) {
  const exhausted = platform.usage.used >= platform.usage.limit
  const hasTemplate = platform.templates.some((template) => template.contentSid)
  const testDisabledReason = !platform.available || !hasTemplate
    ? 'Disponible cuando la plataforma termine de activar el servicio.'
    : 'Llegaste al tope de mensajes de este mes.'

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Tus clientes reciben los avisos desde el número de la plataforma
        {platform.phoneNumber ? ` (${platform.phoneNumber})` : ''}, con el nombre de tu negocio dentro del mensaje.
        Si te responden, lo ves en{' '}
        <Link to="/chats" className="font-medium text-primary-text underline-offset-2 hover:underline">
          Chats
        </Link>
        .
      </p>

      <UsageMeter usage={platform.usage} />

      <div className="space-y-3">
        <StepHeading title="Envía una prueba" description="Comprueba en tu teléfono cómo llega el aviso." />
        <WhatsAppTestStep
          organizationId={organizationId}
          disabled={!platform.available || !hasTemplate || exhausted}
          disabledReason={testDisabledReason}
        />
      </div>
    </div>
  )
}

export function WhatsAppPlatformTemplates({
  platform,
  rules,
}: {
  platform: PlatformWhatsAppSummary
  rules: OrganizationWhatsAppRules
}) {
  return (
    <div className="space-y-3">
      <StepHeading
        title="Plantillas de la plataforma"
        description="Consulta los mensajes disponibles para las organizaciones que usan el número de la plataforma. La aprobación ocurre en Meta; la app usa las plantillas con SID activo en Twilio."
      />
      {TEMPLATE_GROUPS.map((group) => {
        const groupTemplates = platform.templates.filter(
          (template) => template.key === group.buttonKey || template.key === group.noButtonKey,
        )
        const activeCount = groupTemplates.filter((template) => template.contentSid).length
        const usage = describeTemplateUsage(group.buttonKey, rules)

        return (
          <details key={group.buttonKey} className="rounded-xl border border-border bg-surface">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">{group.label}</span>
                <span className="block text-xs text-muted-foreground">{usage?.when ?? group.platformEvent}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {activeCount}/{groupTemplates.length} activas
              </span>
            </summary>
            <div className="space-y-3 border-t border-border p-3">
              {groupTemplates.map((template) => (
                <div key={template.key} className="space-y-2 rounded-lg border border-border-subtle p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">{template.label}</span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs',
                        TONE_CLASSES[template.contentSid ? 'success' : 'muted'],
                      )}
                    >
                      {template.contentSid ? 'Activa en Twilio' : 'Sin SID activo en Twilio'}
                    </span>
                  </div>
                  {template.body ? (
                    <MessagePreview
                      body={template.body}
                      variables={template.variables}
                      caption="Vista previa del mensaje"
                    />
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      El texto de este Content SID no se registró en la app; la vista previa no está disponible.
                    </p>
                  )}
                  {template.contentSid && template.activeContractStored === false && (
                    <Notice tone="warning">
                      El orden mostrado es una compatibilidad heredada y no está confirmado contra el Content SID.
                    </Notice>
                  )}
                  <TemplateButtonPreview button={template.button} />
                </div>
              ))}
              <p className="text-xs text-muted-foreground">
                Esta vista es informativa. La regla y su horario se configuran por organización.
              </p>
            </div>
          </details>
        )
      })}
    </div>
  )
}

export function WhatsAppFailuresSection({ organizationId }: { organizationId: string }) {
  const failures = useWhatsAppFailures(organizationId)

  return (
    <div className="space-y-3">
      <StepHeading
        title="Avisos que no salieron"
        description="Últimos 7 días, agrupados por causa. Revísalo si un cliente dice que no recibió su aviso."
      />
      {failures.isLoading && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Revisando envíos...
        </p>
      )}
      {failures.isError && <Notice tone="warning">No se pudieron cargar los fallos de envío.</Notice>}
      {failures.data?.failures.length === 0 && (
        <p className="text-sm text-muted-foreground">Ningún fallo en los últimos 7 días.</p>
      )}
      {failures.data?.failures.map((failure) => (
        <Notice key={failure.message} tone="destructive">
          <p className="font-medium">
            {failure.count === 1 ? '1 aviso no salió' : `${failure.count} avisos no salieron`}: {failure.message}
          </p>
          <p className="mt-1 text-xs">
            Último el {formatLocalDate(failure.lastAt)} · {failure.recipients.join(', ')}
            {failure.count > failure.recipients.length && ' y otros'}
            {failure.errorCode ? ` · Código Twilio ${failure.errorCode}` : ''}
          </p>
        </Notice>
      ))}
    </div>
  )
}

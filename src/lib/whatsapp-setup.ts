import type {
  OrganizationWhatsAppRules,
  WhatsAppTemplateKey,
  WhatsAppTemplateState,
  WhatsAppTemplateVariableKey,
} from '@/types/api'

/** Identificador con el que el super-admin administra la cuenta de WhatsApp de la plataforma. */
export const PLATFORM_WHATSAPP_ID = '__platform__'

/** Bandeja del super-admin: chats al número de la plataforma que no pertenecen a ninguna organización. */
export const UNASSIGNED_WHATSAPP_ID = '__unassigned__'

export const MAX_TEMPLATE_BODY_LENGTH = 1024
/** Días de antelación posibles para el recordatorio. El día del vencimiento tiene su propio aviso. */
export const REMINDER_DAY_OPTIONS = [3, 5, 7]

export type TemplateDisplayStatus = 'active' | 'pending' | 'rejected' | 'blocked' | 'none'

export function getTemplateDisplayStatus(template: WhatsAppTemplateState): TemplateDisplayStatus {
  const status = template.request?.status
  if (status === 'pending' || status === 'rejected' || status === 'blocked') return status
  return template.activeContentSid ? 'active' : 'none'
}

/** "5 y 3 días", "1 día". */
export function formatReminderDays(days: number[]): string {
  const sorted = [...days].sort((a, b) => b - a)
  const unit = sorted.length === 1 && sorted[0] === 1 ? 'día' : 'días'
  const list =
    sorted.length <= 1 ? sorted.join('') : `${sorted.slice(0, -1).join(', ')} y ${sorted[sorted.length - 1]}`
  return `${list} ${unit}`
}

interface TemplateUsage {
  /** Si alguna regla activa envía esta plantilla de forma automática. */
  enabled: boolean
  when: string
}

const TEMPLATE_USAGE: Record<WhatsAppTemplateKey, (rules: OrganizationWhatsAppRules) => TemplateUsage> = {
  reminderV2: (rules) => reminderUsage(rules),
  reminderV2NoButton: (rules) => reminderUsage(rules),
  reminder: (rules) => reminderUsage(rules),
  dueDateWarningV2: (rules) => dueDateUsage(rules),
  dueDateWarningV2NoButton: (rules) => dueDateUsage(rules),
  dueDateWarning: (rules) => dueDateUsage(rules),
  suspensionNoticeV2: (rules) => suspensionUsage(rules),
  suspensionNoticeV2NoButton: (rules) => suspensionUsage(rules),
  suspensionNotice: (rules) => suspensionUsage(rules),
}

function reminderUsage(rules: OrganizationWhatsAppRules): TemplateUsage {
  return rules.reminderDaysBefore.length > 0
    ? { enabled: true, when: `Se envía ${formatReminderDays(rules.reminderDaysBefore)} antes del vencimiento.` }
    : { enabled: false, when: 'Desactivado: no elegiste días de recordatorio en «Cuándo avisar».' }
}

function dueDateUsage(rules: OrganizationWhatsAppRules): TemplateUsage {
  return rules.dueDateWarningEnabled
    ? { enabled: true, when: 'Se envía el día en que vence el período sin pagar.' }
    : { enabled: false, when: 'Desactivado en «Cuándo avisar».' }
}

function suspensionUsage(rules: OrganizationWhatsAppRules): TemplateUsage {
  return rules.suspensionNoticeEnabled
    ? { enabled: true, when: 'Se envía cuando el servicio pasa a suspendido.' }
    : { enabled: false, when: 'Desactivado en «Cuándo avisar».' }
}

/** `null` para plantillas que el servidor añada y esta versión aún no conozca. */
export function describeTemplateUsage(key: string, rules: OrganizationWhatsAppRules): TemplateUsage | null {
  return Object.hasOwn(TEMPLATE_USAGE, key) ? TEMPLATE_USAGE[key as WhatsAppTemplateKey](rules) : null
}

/** El servidor decide; las reglas locales solo cubren a uno que aún no envíe `required`. */
export function isTemplateRequired(template: WhatsAppTemplateState, rules: OrganizationWhatsAppRules): boolean {
  return template.required ?? describeTemplateUsage(template.key, rules)?.enabled ?? false
}

const PLACEHOLDER_PATTERN = /\{\{[^{}]*\}\}/g

/** Mismas reglas que aplica el servidor, para avisar antes de enviar a revisión. */
export function validateTemplateBody(
  rawBody: string,
  variables: WhatsAppTemplateState['variables'],
  maxBodyLength = MAX_TEMPLATE_BODY_LENGTH,
): string | null {
  const body = rawBody.trim()
  if (!body) return 'Escribe el texto del mensaje.'
  if (body.length > maxBodyLength) {
    return `El texto no puede superar ${maxBodyLength} caracteres.`
  }
  // La variable del botón no se escribe en el cuerpo: Twilio la resuelve en la URL.
  const bodyVariables = variables.filter((variable) => variable.scope !== 'button')
  const found = new Set(body.match(PLACEHOLDER_PATTERN) ?? [])
  const missing = bodyVariables.filter((variable) => !found.has(variable.placeholder))
  if (missing.length > 0) {
    return `Falta incluir ${missing.map((variable) => `${variable.placeholder} (${variable.description})`).join(', ')}.`
  }
  const expected = new Set(bodyVariables.map((variable) => variable.placeholder))
  const unknown = [...found].filter((placeholder) => !expected.has(placeholder))
  if (unknown.length > 0) {
    return `Quita ${unknown.join(', ')}: este mensaje solo admite ${[...expected].join(', ')}.`
  }
  if (body.startsWith('{{') || body.endsWith('}}')) {
    return 'WhatsApp no acepta mensajes que empiecen o terminen con un dato variable. Añade texto antes o después.'
  }
  return null
}

export function getPositionedTemplateVariables(
  keys: WhatsAppTemplateVariableKey[],
  available: WhatsAppTemplateState['availableVariables'],
): WhatsAppTemplateState['variables'] {
  return keys.map((key, index) => {
    const variable = available.find((item) => item.key === key)
    return variable
      ? { ...variable, placeholder: `{{${index + 1}}}` }
      : {
          key,
          placeholder: `{{${index + 1}}}`,
          description: `Dato no disponible (${key})`,
          scope: 'body' as const,
        }
  })
}

export function remapTemplateBodyByVariableKey(
  body: string,
  fromKeys: WhatsAppTemplateVariableKey[],
  toKeys: WhatsAppTemplateVariableKey[],
): string {
  const oldKeys = new Map(fromKeys.map((key, index) => [String(index + 1), key]))
  const newIndexes = new Map(toKeys.map((key, index) => [key, String(index + 1)]))
  return body.replace(/\{\{(\d+)\}\}/g, (placeholder, position: string) => {
    const key = oldKeys.get(position)
    const nextPosition = key ? newIndexes.get(key) : undefined
    return nextPosition ? `{{${nextPosition}}}` : placeholder
  })
}

export interface TemplatePreviewPart {
  text: string
  isVariable: boolean
  bold: boolean
  italic: boolean
  strikethrough: boolean
  monospace: boolean
}

/** Sustituye cada `{{n}}` por un dato de ejemplo o, si el servidor no lo envía, por su descripción. */
export function buildTemplatePreview(
  body: string,
  variables: WhatsAppTemplateState['variables'],
): TemplatePreviewPart[] {
  const descriptions = new Map(
    variables.map((variable) => [variable.placeholder, variable.sample ?? variable.description]),
  )
  const parts: { text: string; isVariable: boolean }[] = []
  let cursor = 0
  for (const match of body.matchAll(PLACEHOLDER_PATTERN)) {
    if (match.index > cursor) parts.push({ text: body.slice(cursor, match.index), isVariable: false })
    const description = descriptions.get(match[0])
    parts.push(description ? { text: description, isVariable: true } : { text: match[0], isVariable: false })
    cursor = match.index + match[0].length
  }
  if (cursor < body.length) parts.push({ text: body.slice(cursor), isVariable: false })

  // Formato de WhatsApp: *negrita*, _cursiva_, ~tachado~ y ```monoespaciado```.
  const tokens = parts.flatMap((part) =>
    part.isVariable
      ? [part]
      : part.text
          .split(/(```|[*_~])/)
          .filter(Boolean)
          .map((text) => ({ text, isVariable: false })),
  )
  const isMarker = (token: { text: string; isVariable: boolean }, marker: string) =>
    !token.isVariable && token.text === marker
  const open = new Set<string>()
  const preview: TemplatePreviewPart[] = []
  tokens.forEach((token, index) => {
    for (const marker of ['*', '_', '~', '```']) {
      if (!isMarker(token, marker)) continue
      if (open.has(marker)) {
        open.delete(marker)
        return
      }
      if (tokens.slice(index + 1).some((next) => isMarker(next, marker))) {
        open.add(marker)
        return
      }
    }
    preview.push({
      ...token,
      bold: open.has('*'),
      italic: open.has('_'),
      strikethrough: open.has('~'),
      monospace: open.has('```'),
    })
  })
  return preview
}

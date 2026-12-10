import { useParams, Link, useLocation, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useClientDetail } from '@/hooks/useClients'
import { useOpenOldestUnpaidPeriod } from '@/hooks/useOpenOldestUnpaidPeriod'
import { useOrganizationDetail } from '@/hooks/useOrganizations'
import { useUIStore } from '@/stores/ui.store'
import { useOrganizationStore } from '@/stores/organization.store'
import { useAuthStore, useIsSuperAdmin } from '@/stores/auth.store'
import { billingApi } from '@/api/billing.api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Edit, Trash2, DollarSign, Phone, Mail, Box, Calendar, AlertTriangle, CheckCircle, SearchX, MessageSquare, MapPin, AlignLeft, ShieldAlert, CreditCard, Plus, Link2, Check, LoaderCircle, Copy } from 'lucide-react'
import { formatCurrency, formatDate, SUBSCRIPTION_STATUS_LABELS, SUBSCRIPTION_STATUS_COLORS, isExpiringSoon, getExpiringLabel } from '@/lib/constants'
import { getClientFullName, getInitial, canPayCurrentPeriod, canPayAdvance } from '@/lib/utils'
import { getErrorMessage, isNotFoundError } from '@/lib/error-handler'
import { toast } from 'sonner'
import { DeleteClientSheet } from '@/components/modals/DeleteClientSheet'
import { ClientDebtSummary } from '@/components/clients/ClientDebtSummary'
import { PayAdvanceSheet } from '@/components/payment/PayAdvanceSheet'
import { DetailNav } from '@/components/design-system/DetailNav'
import { EmptyState } from '@/components/design-system/EmptyState'
import { ErrorState } from '@/components/design-system/ErrorState'
import { DetailSkeleton } from '@/components/design-system/Skeleton'
import { OrganizationSelectionEmptyState } from '@/components/organizations/OrganizationSelectionEmptyState'
import type { BillingPeriodWithDetails, SubscriptionWithDetails } from '@/types/api'
import { getNavigationPreview, getNavigationStatePath } from '@/lib/navigation'

function abbreviatePeriodLabel(periodLabel: string) {
  return periodLabel
    .split(/\s*-\s*/)
    .map((month) => month.trim().slice(0, 3))
    .join(' - ')
}

function buildSubscriptionStatusMessage(
  clientName: string,
  subscriptions: SubscriptionWithDetails[],
  periods: BillingPeriodWithDetails[],
) {
  const sortedSubscriptions = [...subscriptions].sort((a, b) => a.billingDay - b.billingDay)
  const subscriptionSummaries = sortedSubscriptions.map((subscription, index) => {
    const subscriptionPeriods = periods.filter((period) => period.subscriptionId === subscription.id)
    const paidPeriods = subscriptionPeriods.filter((period) => period.status === 'PAID')
    const paidPeriodsWithDate = paidPeriods.filter((period) => period.paidAt)
    const lastPayment = paidPeriodsWithDate
      .sort((a, b) => Date.parse(b.paidAt ?? '') - Date.parse(a.paidAt ?? ''))[0]
      ?? paidPeriods.sort((a, b) => Date.parse(b.endDate) - Date.parse(a.endDate))[0]
    const unpaidPeriods = subscriptionPeriods
      .filter((period) => period.status === 'OVERDUE' || period.status === 'PENDING')
      .sort((a, b) => Date.parse(b.endDate) - Date.parse(a.endDate))
    const mostRecentUnpaidPeriod = unpaidPeriods[0]
    const accountNumber = subscription.accountNumber || subscription.kitNumber
    const lines = [
      `*Número: ${String(index + 1).padStart(2, '0')}*`,
      ...(sortedSubscriptions.length > 1 && sortedSubscriptions.some((item) => item.nickname?.trim())
        ? [`*Nombre:* ${subscription.nickname?.trim() || clientName}`]
        : []),
      `*Cuenta:* (${accountNumber})`,
      `*Plan:* ${subscription.plan.name}`,
      `*Suscripción:* ${SUBSCRIPTION_STATUS_LABELS[subscription.status]}`,
      `*Corte:* ${subscription.billingDay} DCM`,
    ]

    if (lastPayment) {
      const periodLabel = lastPayment.periodLabel
        ? ` · ${abbreviatePeriodLabel(lastPayment.periodLabel)}`
        : ''
      lines.push(`*Últ. pago:* ${formatCurrency(lastPayment.amount)}${periodLabel}`)
    } else {
      lines.push('*Últ. pago:* Sin registros')
    }

    if (mostRecentUnpaidPeriod) {
      const status = mostRecentUnpaidPeriod.status === 'OVERDUE' ? 'Venc.' : 'Pend.'
      lines.push(`*${status}* ${abbreviatePeriodLabel(mostRecentUnpaidPeriod.periodLabel)} · *${formatCurrency(mostRecentUnpaidPeriod.amount)}*`)
    } else {
      lines.push('*Pend.:* Sin saldo pendiente')
    }

    return lines.join('\n')
  })

  return [
    '*Estado de Cuenta*',
    `Nombre: *${sortedSubscriptions.length === 1 ? sortedSubscriptions[0].nickname?.trim() || clientName : clientName}*`,
    '',
    subscriptionSummaries.length > 0
      ? subscriptionSummaries.join('\n\n')
      : 'Este cliente no tiene suscripciones registradas.',
  ].join('\n')
}

export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const isSuperAdmin = useIsSuperAdmin()
  const userOrganizationSlug = useAuthStore((state) => state.user?.organization?.slug)
  const organizationId = useOrganizationStore((state) => state.selectedOrganizationId)
  const { data, isLoading, error, refetch, isFetching } = useClientDetail(id!, organizationId || undefined, {
    enabled: !isSuperAdmin || !!organizationId,
  })
  const {
    data: organizationData,
    isLoading: isLoadingOrganization,
    isError: organizationError,
  } = useOrganizationDetail(isSuperAdmin ? data?.client.organizationId ?? '' : '')
  const { openQuickPay } = useUIStore()
  const { openOldestUnpaidPeriod, loadingSubscriptionId } = useOpenOldestUnpaidPeriod(organizationId || undefined)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [advanceSub, setAdvanceSub] = useState<SubscriptionWithDetails | null>(null)
  const [consultaLinkCopied, setConsultaLinkCopied] = useState(false)
  const [isCopyingStatus, setIsCopyingStatus] = useState(false)

  if (isSuperAdmin && !organizationId) {
    return (
      <OrganizationSelectionEmptyState description="Elige una organización para consultar este cliente." />
    )
  }

  if (isLoading) {
    return <DetailSkeleton label="Cargando cliente" stats={2} sections={2} preview={getNavigationPreview(location.state)} />
  }

  // Con datos en caché se sigue mostrando el detalle aunque falle la actualización.
  if (!data) {
    const backButton = (
      <Button asChild variant="outline">
        <Link to="/subscriptions/clients">Volver a clientes</Link>
      </Button>
    )

    if (isNotFoundError(error)) {
      return (
        <EmptyState
          icon={<SearchX className="h-12 w-12 text-muted-foreground" />}
          title="Cliente no encontrado"
          description="Puede que se haya eliminado o que el enlace ya no sea válido."
          action={backButton}
        />
      )
    }

    return (
      <div className="flex flex-col items-center py-8">
        <ErrorState
          title="No se pudo cargar el cliente"
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
        {backButton}
      </div>
    )
  }

  const { client, subscriptions, summary } = data
  const initial = getInitial(client.firstName)
  const returnTo = getNavigationStatePath(location.state, 'from') ?? '/subscriptions/clients'
  const organizationSlug = isSuperAdmin ? organizationData?.organization.slug : userOrganizationSlug
  const consultationUrl = organizationSlug
    ? `${window.location.origin}${import.meta.env.BASE_URL}consulta/${encodeURIComponent(organizationSlug)}`
    : null

  const handlePaySubscription = (sub: SubscriptionWithDetails) => {
    if (sub.currentPeriod && sub.currentPeriod.status !== 'PAID') {
      openQuickPay({
        period: {
          ...sub.currentPeriod,
          subscription: { id: sub.id, kitNumber: sub.kitNumber, nickname: sub.nickname, status: sub.status },
          client: { id: client.id, firstName: client.firstName, lastName: client.lastName, phone: client.phone, dni: client.dni, email: client.email },
          plan: sub.plan,
        },
      })
    }
  }

  const handleOpenChat = () => {
    if (client.phone) {
      navigate(`/chats?phone=${encodeURIComponent(client.phone)}`)
    }
  }

  const handleCopyConsultationLink = async () => {
    if (!consultationUrl) return

    try {
      await navigator.clipboard.writeText(consultationUrl)
      setConsultaLinkCopied(true)
      window.setTimeout(() => setConsultaLinkCopied(false), 2000)
    } catch {
      window.prompt('Copia el enlace de consulta:', consultationUrl)
    }
  }

  const handleCopySubscriptionStatus = async () => {
    setIsCopyingStatus(true)

    try {
      const periods: BillingPeriodWithDetails[] = []
      let offset = 0

      while (true) {
        const page = await billingApi.list({
          clientId: client.id,
          organizationId: client.organizationId,
          limit: 100,
          offset,
        })
        periods.push(...page.periods)
        if (!page.pagination.hasMore) break

        const nextOffset = page.pagination.offset + page.pagination.limit
        if (nextOffset <= offset) {
          throw new Error('La paginación de períodos de facturación no avanzó.')
        }
        offset = nextOffset
      }

      const message = buildSubscriptionStatusMessage(getClientFullName(client), subscriptions, periods)
      await navigator.clipboard.writeText(message)
      toast.success('Estado de suscripciones copiado')
    } catch (error) {
      toast.error(getErrorMessage(error, 'No se pudo copiar el estado de las suscripciones. Inténtalo de nuevo.'))
    } finally {
      setIsCopyingStatus(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      
      <DetailNav
        className="mb-2"
        backLabel="Volver a clientes"
        backTo="/subscriptions/clients"
        breadcrumbs={[
          { label: 'Suscripciones', to: '/subscriptions' },
          { label: 'Clientes', to: '/subscriptions/clients' },
          { label: getClientFullName(client), to: location.pathname },
        ]}
        actions={
          <>
            <Button
              asChild
              className="h-10 w-10 rounded-full! p-0 shadow-sm sm:w-auto sm:rounded-md sm:px-4 sm:py-2"
              aria-label="Nueva suscripción"
              title="Nueva suscripción"
            >
              <Link
                to={`/subscriptions/new?clientId=${id}`}
                state={{ returnTo: `${location.pathname}${location.search}` }}
              >
                <Plus className="h-5 w-5 shrink-0 sm:mr-1.5 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">Nueva suscripción</span>
              </Link>
            </Button>
            <Button variant="outline" size="icon" asChild className="rounded-full bg-surface text-surface-foreground border-border shadow-sm" aria-label="Editar cliente" title="Editar cliente">
              <Link to={`/subscriptions/clients/${id}/edit`} state={{ returnTo }} aria-label="Editar cliente">
                <Edit className="h-4 w-4 shrink-0" />
              </Link>
            </Button>
            <Button variant="outline" size="icon" onClick={() => setShowDeleteModal(true)} className="rounded-full shadow-sm" aria-label="Eliminar cliente" title="Eliminar cliente">
              <Trash2 className="h-4 w-4 shrink-0" />
            </Button>
          </>
        }
      />

      <section aria-labelledby="client-profile-heading" className="rounded-2xl border border-border bg-surface p-4 text-surface-foreground shadow-sm sm:rounded-3xl sm:p-5">
        <div className="flex items-start gap-3">
          <div aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-base font-bold text-primary-text">
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <h1 id="client-profile-heading" className="wrap-break-word text-xl font-bold leading-tight text-foreground">
              {getClientFullName(client)}
            </h1>
            <div className="mt-1 flex flex-col gap-1 text-sm text-muted-foreground">
              <span className="flex min-w-0 items-start gap-1.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-all">{client.phone}</span>
              </span>
              {client.dni && (
                <span className="flex min-w-0 items-start gap-1.5">
                  <CreditCard className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 wrap-break-word">C.I. {client.dni}</span>
                </span>
              )}
              {client.email && (
                <span className="flex min-w-0 items-start gap-1.5">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-all">{client.email}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 border-t border-border-subtle pt-4 sm:mt-5 sm:pt-5">
          <h2 className="text-sm font-bold text-foreground">Resumen de cobros</h2>
          <ClientDebtSummary
            clientId={client.id}
            organizationId={organizationId || undefined}
            enabled={!isSuperAdmin || !!organizationId}
          />
        </div>

        <div className="mt-4 border-t border-border-subtle pt-4 sm:mt-5 sm:pt-5">
          <h2 className="text-sm font-bold text-foreground">Acciones</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleOpenChat}
              disabled={!client.phone}
              aria-label="Abrir chat de WhatsApp"
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface-muted px-2 py-2 text-center text-xs font-semibold text-surface-muted-foreground transition-colors hover:bg-surface-hover active:bg-surface-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 touch-manipulation disabled:opacity-50 sm:px-3 sm:text-sm"
            >
              <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" /> Abrir WhatsApp
            </button>
            <Button
              type="button"
              variant="outline"
              onClick={handleCopyConsultationLink}
              disabled={!consultationUrl || isLoadingOrganization}
              aria-label={consultaLinkCopied ? 'Enlace de consulta copiado' : 'Copiar enlace de consulta'}
              title={
                organizationError
                  ? 'No se pudo cargar el enlace de consulta'
                  : !organizationSlug && !isLoadingOrganization
                    ? 'La organización no tiene un enlace de consulta'
                    : 'Copiar enlace de consulta'
              }
              className="min-h-11 h-auto gap-2 whitespace-normal rounded-xl px-2 text-center text-xs sm:px-3 sm:text-sm"
            >
              {consultaLinkCopied ? <Check className="h-4 w-4 shrink-0" /> : <Link2 className="h-4 w-4 shrink-0" />}
              {consultaLinkCopied ? 'Copiado' : 'Copiar enlace'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleCopySubscriptionStatus()}
              disabled={isCopyingStatus}
              className="col-span-2 min-h-11 h-auto gap-2 whitespace-normal rounded-xl px-2 text-center text-xs sm:px-3 sm:text-sm"
            >
              {isCopyingStatus
                ? <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" />
                : <Copy className="h-4 w-4 shrink-0" />}
              {isCopyingStatus ? 'Preparando estado...' : 'Copiar estado para WhatsApp'}
            </Button>
          </div>
          {organizationError && (
            <p role="status" className="mt-2 text-xs text-destructive">
              No se pudo cargar el enlace de consulta de la organización.
            </p>
          )}
        </div>
      </section>

      <dl className="grid gap-2 sm:grid-cols-3 sm:gap-3">
        <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 text-surface-foreground sm:flex-col sm:items-stretch sm:gap-1 sm:rounded-2xl sm:p-4">
          <dt className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-success">
            <CheckCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Activas</span>
          </dt>
          <dd className="min-w-0 break-all text-right text-base font-bold text-success">{summary.activeSubscriptions}</dd>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 text-surface-foreground sm:flex-col sm:items-stretch sm:gap-1 sm:rounded-2xl sm:p-4">
          <dt className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Vencidos</span>
          </dt>
          <dd className="min-w-0 break-all text-right text-base font-bold text-destructive">{summary.totalOverdue}</dd>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 text-surface-foreground sm:flex-col sm:items-stretch sm:gap-1 sm:rounded-2xl sm:p-4">
          <dt className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            <Box className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Total</span>
          </dt>
          <dd className="min-w-0 break-all text-right text-base font-bold text-foreground">{summary.totalSubscriptions}</dd>
        </div>
      </dl>

      <Tabs defaultValue="subscriptions" className="mt-1 sm:mt-2">
        <TabsList className="grid h-11 w-full grid-cols-2 rounded-xl border border-border-subtle bg-surface-muted p-1 sm:h-12">
          <TabsTrigger value="subscriptions" className="rounded-lg font-semibold data-[state=active]:bg-surface data-[state=active]:text-surface-foreground data-[state=active]:shadow-sm">Suscripciones</TabsTrigger>
          <TabsTrigger value="info" className="rounded-lg font-semibold data-[state=active]:bg-surface data-[state=active]:text-surface-foreground data-[state=active]:shadow-sm">Información</TabsTrigger>
        </TabsList>

        <TabsContent value="subscriptions" className="mt-3 space-y-3 sm:mt-4 sm:space-y-4">
          {subscriptions.length === 0 ? (
            <EmptyState
              icon={<Box className="h-12 w-12 text-subtle-foreground" />}
              title="Este cliente no tiene suscripciones"
            />
          ) : (
            <div className="space-y-2 sm:space-y-3">
              {subscriptions.map((sub) => {
                const hasUnpaidPeriods = sub.hasDebt || sub.pendingPeriods > 0 || (!!sub.currentPeriod && sub.currentPeriod.status !== 'PAID')
                const isBlockedByOlderPeriod = hasUnpaidPeriods && !canPayCurrentPeriod(sub)

                return (
                <div key={sub.id} className="relative overflow-hidden rounded-xl border border-border bg-surface p-3 text-surface-foreground shadow-sm sm:rounded-2xl sm:p-4">

                  <div className="mb-2 flex items-center gap-2.5 sm:mb-3 sm:gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary-text sm:h-10 sm:w-10 sm:rounded-xl">
                      <Box className="h-4 w-4 sm:h-5 sm:w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold leading-tight text-foreground">
                        {sub.accountNumber ? sub.accountNumber : sub.kitNumber}
                      </p>
                      <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground">
                        {sub.accountNumber ? `${sub.kitNumber} • ` : ''}{sub.plan?.name || 'N/D'} • {formatCurrency(sub.plan?.price || 0)}/mes
                      </p>
                      {sub.nickname && <p className="mt-0.5 truncate text-xs text-muted-foreground">Apodo: {sub.nickname}</p>}
                    </div>
                    {sub.hasDebt && (
                      <Badge variant="destructive" className="shrink-0 gap-1 px-2 py-0.5 text-xs">
                        <ShieldAlert className="h-3 w-3" /> Vencidos
                      </Badge>
                    )}
                  </div>

                  <div className="mb-2 flex flex-wrap gap-1.5 sm:mb-3 sm:gap-2">
                    <Badge className={`px-2 py-0.5 text-xs ${SUBSCRIPTION_STATUS_COLORS[sub.status]}`}>
                      {SUBSCRIPTION_STATUS_LABELS[sub.status]}
                    </Badge>
                    <Badge variant="outline" className="border-border bg-surface-muted px-2 py-0.5 text-xs text-muted-foreground sm:text-xs">
                      Corte: día {sub.billingDay}
                    </Badge>
                    {sub.currentPeriod && sub.currentPeriod.status === 'PENDING' && isExpiringSoon(sub.currentPeriod.endDate) && (
                      <Badge className="border-warning/20 bg-warning/10 px-2 py-0.5 text-xs text-warning sm:text-xs">
                        {getExpiringLabel(sub.currentPeriod.endDate)}
                      </Badge>
                    )}
                  </div>

                  <div className="mb-2 grid grid-cols-2 gap-1.5 rounded-lg border border-border-subtle bg-surface-muted p-1.5 sm:mb-3 sm:gap-2 sm:rounded-xl sm:p-2.5">
                    <div className="border-r border-border text-center">
                      <p className="text-xs font-bold uppercase text-subtle-foreground">Vencidos</p>
                      <p className={`mt-0.5 text-base font-bold leading-none sm:mt-1 sm:text-lg ${sub.overduePeriods > 0 ? 'text-destructive' : 'text-foreground'}`}>
                        {sub.overduePeriods}
                      </p>
                    </div>
                    <div className="text-center">
                      <p className="text-xs font-bold uppercase text-subtle-foreground">Totales</p>
                      <p className="mt-0.5 text-base font-bold leading-none text-foreground sm:mt-1 sm:text-lg">
                        {sub.totalPeriods}
                      </p>
                    </div>
                  </div>

                  {isBlockedByOlderPeriod && (
                    <p className="mb-2 flex items-start gap-1.5 rounded-lg border border-warning/20 bg-warning/10 p-2 text-xs font-medium text-warning sm:mb-3">
                      <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Hay períodos anteriores sin pagar. Cobra primero el más antiguo.
                    </p>
                  )}

                  <div className="flex items-center gap-1.5 sm:gap-2">
                    {hasUnpaidPeriods && (
                      <Button
                        className="h-9 min-w-0 flex-1 gap-1 px-2 text-xs font-semibold sm:h-11 sm:gap-2 sm:px-4 sm:text-sm"
                        onClick={() => isBlockedByOlderPeriod ? void openOldestUnpaidPeriod(sub.id) : handlePaySubscription(sub)}
                        disabled={loadingSubscriptionId === sub.id}
                      >
                        {loadingSubscriptionId === sub.id
                          ? <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin sm:h-4 sm:w-4" />
                          : <DollarSign className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />}
                        {isBlockedByOlderPeriod ? 'Cobrar el más antiguo' : 'Cobrar'}
                      </Button>
                    )}
                    {canPayAdvance(sub) && (
                      <Button
                        variant="outline"
                        className="h-9 min-w-0 flex-1 gap-1 px-2 text-xs font-semibold sm:h-11 sm:gap-2 sm:px-4 sm:text-sm"
                        onClick={() => setAdvanceSub(sub)}
                        title="Pagar por adelantado"
                      >
                        <DollarSign className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                        Adelanto
                      </Button>
                    )}
                    <Button variant="outline" className="h-9 min-w-0 flex-1 px-2 text-xs font-semibold transition-colors active:bg-surface-active sm:h-11 sm:px-4 sm:text-sm" asChild>
                      <Link to={`/subscriptions/${sub.id}`} state={{ from: `${location.pathname}${location.search}` }}>Ver servicio</Link>
                    </Button>
                  </div>
                </div>
                )
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="info">
          <div className="space-y-3 rounded-2xl border border-border bg-surface p-3 text-surface-foreground shadow-sm sm:space-y-4 sm:p-5">

            <div className="flex items-start gap-2.5 sm:gap-3">
              <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground sm:h-5 sm:w-5" />
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Cédula de Identidad</p>
                <p className="text-sm text-foreground font-medium mt-0.5 leading-snug">
                  {client.dni || <span className="text-subtle-foreground italic font-normal">Sin especificar</span>}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 sm:gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground sm:h-5 sm:w-5" />
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Dirección</p>
                <p className="text-sm text-foreground font-medium mt-0.5 leading-snug">
                  {client.address || <span className="text-subtle-foreground italic font-normal">Sin especificar</span>}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 sm:gap-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground sm:h-5 sm:w-5" />
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Registro</p>
                <p className="text-sm text-foreground font-medium mt-0.5">
                  {formatDate(client.createdAt)}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 sm:gap-3">
              <AlignLeft className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground sm:h-5 sm:w-5" />
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Notas</p>
                <p className="text-sm text-foreground font-medium mt-0.5 leading-snug">
                  {client.notes || <span className="text-subtle-foreground italic font-normal">Sin notas adicionales</span>}
                </p>
              </div>
            </div>

          </div>
        </TabsContent>
      </Tabs>

      <DeleteClientSheet
        clientId={id!}
        clientName={getClientFullName(client)}
        open={showDeleteModal}
        onOpenChange={setShowDeleteModal}
      />
      <PayAdvanceSheet
        subscription={advanceSub}
        open={!!advanceSub}
        onOpenChange={(open) => !open && setAdvanceSub(null)}
      />
    </div>
  )
}

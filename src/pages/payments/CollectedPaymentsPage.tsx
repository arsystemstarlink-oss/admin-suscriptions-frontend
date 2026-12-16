import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Inbox } from 'lucide-react'
import { useBillingPeriods } from '@/hooks/useBilling'
import { useOrganizationStore } from '@/stores/organization.store'
import { useIsSuperAdmin } from '@/stores/auth.store'
import { ListCard, ListPageLayout } from '@/components/design-system'
import { OrganizationSelectionEmptyState } from '@/components/organizations/OrganizationSelectionEmptyState'
import { BsReference } from '@/components/exchange/BsReference'
import { useDolarRates } from '@/hooks/useExchange'
import { useExchangeStore } from '@/stores/exchange.store'
import { getRateForSource } from '@/lib/exchange'
import { getClientFullName, describeServiceCode } from '@/lib/utils'
import {
  PAYMENT_METHOD_LABELS,
  formatCurrency,
  formatDate,
} from '@/lib/constants'

export function CollectedPaymentsPage() {
  const isSuperAdmin = useIsSuperAdmin()
  const organizationId = useOrganizationStore((state) => state.selectedOrganizationId)
  const [search, setSearch] = useState('')
  const exchangeSource = useExchangeStore((state) => state.source)
  const { data: exchangeRates } = useDolarRates()
  const activeRate = getRateForSource(exchangeRates, exchangeSource)
  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const monthEnd = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1))
  const monthLabel = new Intl.DateTimeFormat('es-VE', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(monthStart)

  const { data, isLoading, isError, isFetching, refetch } = useBillingPeriods(
    {
      organizationId: organizationId || undefined,
      status: 'PAID',
      limit: 500,
      offset: 0,
    },
    { enabled: !isSuperAdmin || !!organizationId },
  )

  if (isSuperAdmin && !organizationId) {
    return (
      <OrganizationSelectionEmptyState description="Elige una organización para consultar los cobros de este mes." />
    )
  }

  const periods = (data?.periods ?? []).filter((period) => {
    if (!period.paidAt) return false
    const paidAt = new Date(period.paidAt)
    return paidAt >= monthStart && paidAt < monthEnd
  })

  const searchLower = search.trim().toLowerCase()
  const filteredPeriods = searchLower
    ? periods.filter((period) => {
        const clientName = getClientFullName(period.client).toLowerCase()
        return (
          clientName.includes(searchLower) ||
          (period.client?.dni || '').toLowerCase().includes(searchLower) ||
          period.periodLabel.toLowerCase().includes(searchLower) ||
          period.subscription.kitNumber.toLowerCase().includes(searchLower)
        )
      })
    : periods

  filteredPeriods.sort((a, b) => {
    const aTime = a.paidAt ? new Date(a.paidAt).getTime() : 0
    const bTime = b.paidAt ? new Date(b.paidAt).getTime() : 0
    return bTime - aTime
  })

  const collectedTotal = periods.reduce((total, period) => total + period.amount, 0)
  const isEmpty = !isLoading && filteredPeriods.length === 0

  return (
    <ListPageLayout
      title="Cobrado este mes"
      description={`${monthLabel.charAt(0).toUpperCase()}${monthLabel.slice(1)} · ${formatCurrency(collectedTotal)} registrado`}
      searchProps={{
        value: search,
        onChange: setSearch,
        placeholder: 'Buscar por cliente, cédula, kit o período...',
        loading: isFetching,
      }}
      isLoading={isLoading}
      isError={isError && !data}
      onRetry={() => void refetch()}
      isRetrying={isFetching}
      isEmpty={isEmpty}
      emptyIcon={<Inbox className="h-16 w-16 text-subtle-foreground" />}
      emptyTitle="Sin pagos registrados"
      emptyDescription="No hay pagos registrados en este mes con los filtros actuales."
    >
      <div className="space-y-3">
        {filteredPeriods.map((period) => (
          <ListCard key={period.id} asChild>
            <Link
              to={`/subscriptions/${period.subscription.id}`}
              className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={`Ver pago de ${getClientFullName(period.client)} por ${period.periodLabel}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">
                    {getClientFullName(period.client)}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                    {describeServiceCode(period.subscription.kitNumber)}
                    {period.client?.dni ? ` · C.I. ${period.client.dni}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="block text-base font-bold text-foreground">
                    {formatCurrency(period.amount)}
                  </span>
                  <BsReference usdAmount={period.amount} rate={activeRate} className="block text-right" />
                </div>
              </div>

              <div className="mt-3 flex items-end justify-between gap-3">
                <div>
                  <p className="text-sm text-muted-foreground">Período</p>
                  <p className="font-medium text-foreground">{period.periodLabel}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">
                    {period.paymentMethod ? PAYMENT_METHOD_LABELS[period.paymentMethod] : 'Pago registrado'}
                  </p>
                  <p className="mt-1 text-sm font-medium text-foreground">
                    {period.paidAt ? formatDate(period.paidAt) : ''}
                  </p>
                </div>
              </div>
            </Link>
          </ListCard>
        ))}
      </div>
    </ListPageLayout>
  )
}

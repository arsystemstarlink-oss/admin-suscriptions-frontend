import { useInfiniteQuery, useQueries, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { subscriptionsApi } from '@/api/subscriptions.api'
import { qk } from '@/lib/query-keys'
import type {
  CreateSubscriptionRequest,
  Pagination,
  PayAdvanceRequest,
  SubscriptionWithDetails,
  UpdateSubscriptionRequest,
} from '@/types/api'
import { useOrganizationStore } from '@/stores/organization.store'
import { toast } from 'sonner'

interface UseSubscriptionsParams {
  clientId?: string
  status?: 'ACTIVE' | 'SUSPENDED'
  search?: string
  hasOverduePeriods?: boolean
  expiring?: boolean
  pending?: boolean
  organizationId?: string
  limit?: number
  offset?: number
}

type SubscriptionPageParam = Pick<Pagination, 'offset'> & { cursor?: string }

interface SubscriptionListPage {
  subscriptions: SubscriptionWithDetails[]
  pagination: Pagination
}

type SubscriptionCacheData =
  | SubscriptionListPage
  | { pages: SubscriptionListPage[]; pageParams: unknown[] }
  | number

export function useSubscriptions(params?: UseSubscriptionsParams, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: [...qk.subscriptions.lists, params],
    queryFn: () => subscriptionsApi.list(params),
    ...options,
  })
}

/**
 * Cuántas suscripciones devuelve cada filtro de cobranza en toda la organización.
 * Pide una sola fila: basta `pagination.total`, que el servidor calcula con el mismo
 * filtro de la lista, así el número coincide con lo que se ve al aplicarlo.
 */
export function useSubscriptionFilterTotals(organizationId?: string, options?: { enabled?: boolean }) {
  const filters = [
    { status: 'ACTIVE' as const, hasOverduePeriods: true },
    { status: 'ACTIVE' as const, expiring: true, hasOverduePeriods: false },
    { status: 'ACTIVE' as const, pending: true, hasOverduePeriods: false },
  ]
  const [overdue, expiring, pending] = useQueries({
    queries: filters.map((filter) => ({
      queryKey: [...qk.subscriptions.lists, 'filter-total', { organizationId, ...filter }],
      queryFn: async () =>
        (await subscriptionsApi.list({ organizationId, ...filter, limit: 1 })).pagination.total,
      enabled: options?.enabled,
    })),
  })

  return { overdue: overdue.data, expiring: expiring.data, pending: pending.data }
}

export function useInfiniteSubscriptions(
  params: UseSubscriptionsParams,
  options?: { enabled?: boolean }
) {
  const limit = params.limit ?? 50

  return useInfiniteQuery({
    queryKey: [...qk.subscriptions.lists, params, 'infinite'],
    initialPageParam: { offset: 0 } as SubscriptionPageParam,
    queryFn: ({ pageParam }) =>
      subscriptionsApi.list({
        ...params,
        offset: pageParam.cursor ? undefined : pageParam.offset,
        cursor: pageParam.cursor,
      }),
    getNextPageParam: (lastPage, pages): SubscriptionPageParam | undefined => {
      if (!lastPage.pagination.hasMore) return undefined

      if (params.search) {
        return { offset: pages.length * limit }
      }

      return lastPage.pagination.nextCursor
        ? { offset: 0, cursor: lastPage.pagination.nextCursor }
        : undefined
    },
    // Al buscar dentro de la misma cola se conserva la lista mientras llegan resultados.
    // No se muestran filas de otra cola ni de otra organización.
    placeholderData: (previous, previousQuery) => {
      const previousParams = previousQuery?.queryKey[qk.subscriptions.lists.length] as
        | UseSubscriptionsParams
        | undefined
      const sameQueue =
        previousParams?.status === params.status &&
        previousParams?.hasOverduePeriods === params.hasOverduePeriods &&
        previousParams?.expiring === params.expiring &&
        previousParams?.pending === params.pending

      return previousParams?.organizationId === params.organizationId && sameQueue
        ? previous
        : undefined
    },
    ...options,
  })
}

export function useSubscriptionDetail(id: string, organizationId?: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: [...qk.subscriptions.detail(id), organizationId],
    queryFn: () => subscriptionsApi.getById(id, organizationId),
    enabled: !!id && (options?.enabled ?? true),
  })
}

/** Adelanta la carga del detalle cuando el usuario toca o enfoca una fila de la lista. */
export function usePrefetchSubscriptionDetail(organizationId?: string) {
  const qc = useQueryClient()

  return (id: string) => {
    void qc.prefetchQuery({
      queryKey: [...qk.subscriptions.detail(id), organizationId],
      queryFn: () => subscriptionsApi.getById(id, organizationId),
    })
  }
}

export function useCreateSubscription() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (data: CreateSubscriptionRequest) => subscriptionsApi.create(data),
    onSuccess: (response) => {
      qc.invalidateQueries({ queryKey: qk.subscriptions.lists })
      qc.invalidateQueries({ queryKey: qk.clients.lists })
      qc.invalidateQueries({ queryKey: qk.clients.detail(response.subscription.clientId) })
      qc.invalidateQueries({ queryKey: qk.dashboard.summary })
      qc.invalidateQueries({ queryKey: qk.dashboard.alerts })
    },
  })
}

export function useUpdateSubscription() {
  const qc = useQueryClient()
  const selectedOrganizationId = useOrganizationStore((state) => state.selectedOrganizationId)

  return useMutation({
    mutationFn: ({
      id,
      data,
      organizationId,
    }: {
      id: string
      data: UpdateSubscriptionRequest
      organizationId?: string
    }) => subscriptionsApi.update(id, data, organizationId ?? selectedOrganizationId ?? undefined),
    onSuccess: (data, variables) => {
      qc.invalidateQueries({ queryKey: qk.subscriptions.lists })
      qc.invalidateQueries({ queryKey: qk.subscriptions.detail(variables.id) })
      qc.invalidateQueries({ queryKey: qk.clients.lists })
      qc.invalidateQueries({ queryKey: qk.clients.detail(data.clientId) })
      qc.invalidateQueries({ queryKey: qk.billing.all })
    },
  })
}

export function useDeleteSubscription() {
  const qc = useQueryClient()
  const selectedOrganizationId = useOrganizationStore((state) => state.selectedOrganizationId)

  return useMutation({
    mutationFn: ({
      id,
      organizationId,
    }: {
      id: string
      organizationId?: string
      clientId: string
    }) => subscriptionsApi.remove(id, organizationId ?? selectedOrganizationId ?? undefined),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ queryKey: qk.subscriptions.lists })
      const previous = qc.getQueriesData<SubscriptionCacheData>({ queryKey: qk.subscriptions.lists })
      previous.forEach(([queryKey, data]) => {
        if (typeof data !== 'object' || data === null) return
        if ('pages' in data) {
          qc.setQueryData(queryKey, {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              subscriptions: page.subscriptions.filter((subscription) => subscription.id !== id),
            })),
          } as SubscriptionCacheData)
        } else if ('subscriptions' in data) {
          qc.setQueryData(queryKey, {
            ...data,
            subscriptions: data.subscriptions.filter((subscription) => subscription.id !== id),
          } as SubscriptionCacheData)
        }
      })
      return { previous }
    },
    onError: (_error, _id, context) => {
      context?.previous.forEach(([queryKey, data]) => qc.setQueryData(queryKey, data))
    },
    onSettled: (_data, _error, variables) => {
      qc.invalidateQueries({ queryKey: qk.subscriptions.lists })
      qc.invalidateQueries({ queryKey: qk.clients.lists })
      qc.invalidateQueries({ queryKey: qk.clients.detail(variables.clientId) })
      qc.invalidateQueries({ queryKey: qk.dashboard.summary })
      qc.invalidateQueries({ queryKey: qk.dashboard.alerts })
    },
  })
}

export function usePayAdvance(subscriptionId: string) {
  const qc = useQueryClient()
  const organizationId = useOrganizationStore((state) => state.selectedOrganizationId)

  return useMutation({
    mutationFn: (data: PayAdvanceRequest) =>
      subscriptionsApi.payAdvance(subscriptionId, data, organizationId ?? undefined),
    onSuccess: (response) => {
      qc.invalidateQueries({ queryKey: qk.billing.lists })
      qc.invalidateQueries({ queryKey: qk.subscriptions.detail(response.subscription.id) })
      qc.invalidateQueries({ queryKey: qk.subscriptions.lists })
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: qk.dashboard.summary })
      qc.invalidateQueries({ queryKey: qk.dashboard.alerts })
      toast.success('Adelanto registrado — próximo ciclo pagado')
    },
    onError: (error: unknown) => {
      const apiError = error as { code?: string; message?: string }
      if (apiError.code === 'HAS_UNPAID_PERIODS') {
        toast.error('Tienes períodos pendientes: cóbralos primero')
      } else if (apiError.code === 'PERIOD_ALREADY_EXISTS') {
        toast.warning('El siguiente ciclo ya existe')
        qc.invalidateQueries({ queryKey: qk.billing.lists })
        qc.invalidateQueries({ queryKey: qk.subscriptions.detail(subscriptionId) })
      } else if (apiError.code === 'SUBSCRIPTION_SUSPENDED') {
        toast.error('Suscripción suspendida: cobra los vencidos primero')
      } else if (apiError.code === 'INVALID_PERIOD_STATE') {
        toast.error('La suscripción no está en un estado que permita registrar el adelanto')
      } else if (apiError.code === 'INVALID_DATE_FORMAT') {
        toast.error('El formato de fecha de pago no es válido')
      } else {
        toast.error(apiError.message || 'No se pudo registrar el adelanto')
      }
    },
  })
}

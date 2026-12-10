import { useState, useMemo, useEffect, type ChangeEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Controller, useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useCreateSubscription } from '@/hooks/useSubscriptions'
import { useFormDraft } from '@/hooks/useFormDraft'
import { useClients } from '@/hooks/useClients'
import { usePlans } from '@/hooks/usePlans'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AlertTriangle, Plus, Minus, Trash2, Box, CalendarDays, DollarSign, Clock, Users } from 'lucide-react'
import { toast } from 'sonner'
import { handleApiError } from '@/lib/error-handler'
import { DetailNav } from '@/components/design-system/DetailNav'
import { FormActionBar } from '@/components/design-system/FormActionBar'
import { UnsavedChangesGuard } from '@/components/design-system/UnsavedChangesGuard'
import { PAYMENT_METHOD_OPTIONS } from '@/lib/constants'
import { getClientFullName, normalizeAccountNumber } from '@/lib/utils'
import { PaymentMethod } from '@/types/api'
import { useAuthStore, useIsSuperAdmin } from '@/stores/auth.store'
import { useOrganizationStore } from '@/stores/organization.store'
import { OrganizationSelectionEmptyState } from '@/components/organizations/OrganizationSelectionEmptyState'
import { findAlignedBillingPeriod } from '@/lib/billing-cycle'
import { getNavigationStatePath } from '@/lib/navigation'

const subscriptionSchema = z.object({
  clientId: z.string().min(1, 'Selecciona un cliente'),
  planId: z.string().min(1, 'Selecciona un plan'),
  kitNumber: z.string().min(1, 'Ingresa el código del servicio'),
  accountNumber: z.string().optional(),
  nickname: z.string().max(100, 'Máximo 100 caracteres').optional(),
  billingDay: z.coerce.number().min(1, 'Debe ser entre 1 y 30').max(30, 'Debe ser entre 1 y 30'),
  maxOverduePeriods: z.coerce.number().min(1).max(3).optional(),
  activationDate: z.string().optional(),
  historicalPayments: z.array(z.object({
    periodLabel: z.string().optional(),
    startDate: z.string().min(1, 'Fecha de inicio requerida'),
    endDate: z.string().min(1, 'Fecha de fin requerida'),
    amount: z.coerce.number().min(0.01, 'Monto requerido'),
    paidAt: z.string().min(1, 'Fecha de pago requerida'),
    paymentMethod: z.string().min(1, 'Método de pago requerido'),
  })).optional(),
})

type SubscriptionForm = z.infer<typeof subscriptionSchema>

function getFirstErrorPath(errors: object, prefix = ''): string | undefined {
  for (const [key, value] of Object.entries(errors)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (!value || typeof value !== 'object') continue

    if ('message' in value && typeof value.message === 'string') return path

    const nestedPath = getFirstErrorPath(value, path)
    if (nestedPath) return nestedPath
  }
}

export function SubscriptionFormPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const returnTo = getNavigationStatePath(location.state, 'returnTo') ?? '/subscriptions'
  const preselectedClientId = searchParams.get('clientId')
  const isSuperAdmin = useIsSuperAdmin()
  const userId = useAuthStore((state) => state.user?.id)
  const selectedOrganizationId = useOrganizationStore((state) => state.selectedOrganizationId)
  const createMutation = useCreateSubscription()
  const [error, setError] = useState<string | null>(null)
  const [isBillingDayPickerOpen, setIsBillingDayPickerOpen] = useState(false)

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    control,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<SubscriptionForm>({
    resolver: zodResolver(subscriptionSchema),
    defaultValues: {
      maxOverduePeriods: 2,
      historicalPayments: [],
    },
  })
  const draft = useFormDraft({
    key: `ar-form-draft:${userId ?? 'unknown'}:subscription:new`,
    watch,
    reset,
    enabled: !!userId,
  })

  useEffect(() => {
    if (draft.restored) toast.info('Recuperamos el borrador de la suscripción')
  }, [draft.restored])

  const orgEnabled = !isSuperAdmin || !!selectedOrganizationId
  const { data: clientsData } = useClients(
    { limit: 100, organizationId: selectedOrganizationId || undefined },
    { enabled: orgEnabled },
  )
  const { data: plansData } = usePlans(
    { active: true, limit: 100, organizationId: selectedOrganizationId || undefined },
    { enabled: orgEnabled },
  )

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'historicalPayments',
  })

  const planId = watch('planId')
  const activationDate = watch('activationDate')
  const billingDayValue = watch('billingDay')
  const selectedPlan = plansData?.plans.find(p => p.id === planId)
  const selectedPlanPrice = selectedPlan?.price
  const historicalPaymentCount = fields.length

  useEffect(() => {
    if (selectedPlanPrice === undefined) return
    for (let index = 0; index < historicalPaymentCount; index++) {
      setValue(`historicalPayments.${index}.amount`, selectedPlanPrice, { shouldValidate: true })
    }
  }, [selectedPlanPrice, historicalPaymentCount, setValue])

  const kitNumberValue = watch('kitNumber')
  const accountNumberValue = watch('accountNumber')

  const normalizeServiceCode = (raw: string) =>
    raw
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .replace(/^-+/, '')

  const handleKitNumberChange = (e: ChangeEvent<HTMLInputElement>) => {
    setValue('kitNumber', normalizeServiceCode(e.target.value), { shouldValidate: true, shouldDirty: true })
  }

  const handleAccountNumberChange = (e: ChangeEvent<HTMLInputElement>) => {
    setValue('accountNumber', normalizeAccountNumber(normalizeServiceCode(e.target.value)), {
      shouldValidate: true,
      shouldDirty: true,
    })
  }

  const isRetroactive = useMemo(() => {
    if (!activationDate) return false
    const today = new Date()
    const todayUTC = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
    const activation = new Date(activationDate)
    const activationUTC = Date.UTC(activation.getUTCFullYear(), activation.getUTCMonth(), activation.getUTCDate())
    const diffTime = todayUTC - activationUTC
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24))
    return diffDays > 1
  }, [activationDate])

  const handleInvalidSubmit = (formErrors: typeof errors) => {
    const firstErrorPath = getFirstErrorPath(formErrors)
    if (!firstErrorPath) return

    const field = [...document.querySelectorAll<HTMLElement>('[data-validation-field]')]
      .find((element) => element.dataset.validationField === firstErrorPath)
    if (!field) return

    field.scrollIntoView({ behavior: 'smooth', block: 'center' })
    field.focus({ preventScroll: true })
  }

  const onSubmit = async (formData: SubscriptionForm) => {
    setError(null)

    if (!selectedOrganizationId) {
      setError('Selecciona una organización para continuar.')
      return
    }

    try {
      let historicalPayments = formData.historicalPayments
      if (isRetroactive && formData.activationDate && historicalPayments?.length) {
        historicalPayments = historicalPayments.map((payment, index) => {
          const aligned = findAlignedBillingPeriod(
            payment.startDate,
            payment.endDate,
            formData.activationDate!,
            formData.billingDay,
          )
          if (!aligned) {
            throw new Error(
              `El pago #${index + 1} no coincide con un período del ciclo de facturación (día de corte ${formData.billingDay}).`,
            )
          }
          return {
            ...payment,
            periodLabel: aligned.label,
            amount: selectedPlan?.price ?? payment.amount,
          }
        })
      }

      const request = {
        organizationId: selectedOrganizationId,
        clientId: formData.clientId,
        planId: formData.planId,
        kitNumber: formData.kitNumber,
        accountNumber: formData.accountNumber || undefined,
        nickname: formData.nickname?.trim() || undefined,
        billingDay: formData.billingDay,
        maxOverduePeriods: formData.maxOverduePeriods || 2,
        ...(isRetroactive && formData.activationDate ? {
          activationDate: formData.activationDate,
          historicalPayments: historicalPayments?.map(p => ({
            periodLabel: p.periodLabel || '',
            startDate: p.startDate,
            endDate: p.endDate,
            amount: p.amount,
            paidAt: p.paidAt,
            paymentMethod: p.paymentMethod as PaymentMethod,
          })),
        } : {}),
      }

      await createMutation.mutateAsync(request)
      draft.clearDraft()
      toast.success('Suscripción creada correctamente')
      navigate(returnTo, { replace: true })
    } catch (err: unknown) {
      if (err instanceof Error && !('code' in err)) {
        setError(err.message)
        return
      }
      handleApiError(err, { setFieldError: setError })
    }
  }

  const handleAddHistoricalPayment = () => {
    append({
      periodLabel: '',
      startDate: '',
      endDate: '',
      amount: selectedPlan?.price || 0,
      paidAt: '',
      paymentMethod: '',
    })
  }

  const clients = useMemo(
    () => [...(clientsData?.clients || [])].sort((a, b) =>
      getClientFullName(a).localeCompare(getClientFullName(b), 'es', { sensitivity: 'base' }),
    ),
    [clientsData?.clients],
  )
  const plans = plansData?.plans || []

  useEffect(() => {
    if (preselectedClientId && clientsData?.clients?.length) {
      const exists = clientsData.clients.some((c) => c.id === preselectedClientId)
      if (exists) {
        setValue('clientId', preselectedClientId)
      }
    }
  }, [preselectedClientId, clientsData, setValue])

  if (isSuperAdmin && !selectedOrganizationId) {
    return (
      <OrganizationSelectionEmptyState description="Elige una organización para crear la suscripción." />
    )
  }

  return (
    <div className="flex flex-col min-h-full -mx-4 px-4 pt-2 pb-[calc(100px+env(safe-area-inset-bottom))] bg-background md:mx-0 md:px-0">
      <UnsavedChangesGuard isDirty={isDirty} isSubmitting={isSubmitting} />
      <DetailNav
        backLabel="Volver a suscripciones"
        backTo={returnTo}
        className="mb-4"
        breadcrumbs={[
          { label: 'Suscripciones', to: '/subscriptions' },
          { label: 'Nueva suscripción', to: location.pathname },
        ]}
        title={
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Nueva suscripción</h1>
            <p className="text-sm text-muted-foreground">Asociar cliente a plan</p>
          </div>
        }
      />

      <form id="subscription-form" onSubmit={handleSubmit(onSubmit, handleInvalidSubmit)} className="space-y-6">
        {error && (
          <div className="p-4 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-xl flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Bloque 1: Cliente y Plan */}
        <div className="bg-surface text-surface-foreground rounded-2xl border border-border p-4 space-y-5 shadow-sm">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Users className="h-5 w-5 text-muted-foreground" />
            Datos Principales
          </h2>

          <div className="space-y-2.5">
            <Label className="text-foreground">Cliente *</Label>
            <Select value={watch('clientId') || ''} onValueChange={(value) => setValue('clientId', value, { shouldDirty: true })}>
              <SelectTrigger
                data-validation-field="clientId"
                aria-invalid={!!errors.clientId}
                className="h-12"
                disabled={!selectedOrganizationId}
              >
                <SelectValue placeholder={!selectedOrganizationId ? 'Selecciona primero la organización' : 'Selecciona un cliente'} />
              </SelectTrigger>
              <SelectContent>
                {clients.map((client) => (
                  <SelectItem key={client.id} value={client.id} className="py-3">
                    {getClientFullName(client)} — {client.phone}{client.dni ? ` — C.I. ${client.dni}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.clientId && (
              <p className="text-sm text-destructive font-medium">{errors.clientId.message}</p>
            )}
          </div>

          <div className="space-y-2.5">
            <Label className="text-foreground">Plan *</Label>
            <Select onValueChange={(value) => setValue('planId', value, { shouldDirty: true })}>
              <SelectTrigger
                data-validation-field="planId"
                aria-invalid={!!errors.planId}
                className="h-12"
                disabled={!selectedOrganizationId}
              >
                <SelectValue placeholder={!selectedOrganizationId ? 'Selecciona primero la organización' : 'Selecciona un plan'} />
              </SelectTrigger>
              <SelectContent>
                {plans.map((plan) => (
                  <SelectItem key={plan.id} value={plan.id} className="py-3">
                    {plan.name} — ${plan.price}/mes
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.planId && (
              <p className="text-sm text-destructive font-medium">{errors.planId.message}</p>
            )}
          </div>
        </div>

        {/* Bloque 2: Servicio y Cuenta */}
        <div className="bg-surface text-surface-foreground rounded-2xl border border-border p-4 space-y-5 shadow-sm">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Box className="h-5 w-5 text-muted-foreground" />
            Datos del Servicio
          </h2>

          <div className="space-y-2.5">
            <Label htmlFor="kitNumber" className="text-foreground">Código del Servicio *</Label>
            <Input
              id="kitNumber"
              data-validation-field="kitNumber"
              aria-invalid={!!errors.kitNumber}
              value={kitNumberValue || ''}
              onChange={handleKitNumberChange}
              placeholder="Ej: KIT-001 o FIBRA-001"
              className="h-12 uppercase font-semibold tracking-wide"
              inputMode="text"
              autoCapitalize="characters"
            />
            <p className="text-xs text-muted-foreground">
              Con el que identificas este servicio: kit de Starlink, serial de la ONT o contrato. No se puede cambiar después.
            </p>
            {errors.kitNumber && (
              <p className="text-sm text-destructive font-medium">{errors.kitNumber.message}</p>
            )}
          </div>

          <div className="space-y-2.5">
            <Label htmlFor="nickname">Apodo <span className="text-muted-foreground font-normal">(Opcional)</span></Label>
            <Input id="nickname" maxLength={100} {...register('nickname')} placeholder="Ej: Antena de la casa" className="h-12" />
            <p className="text-xs text-muted-foreground">Se usa en los mensajes de esta suscripción en lugar del nombre del cliente.</p>
            {errors.nickname && <p className="text-sm text-destructive font-medium">{errors.nickname.message}</p>}
          </div>

          <div className="space-y-2.5">
            <Label htmlFor="accountNumber" className="text-foreground">Número de Cuenta <span className="text-muted-foreground font-normal">(Opcional)</span></Label>
            <Input
              id="accountNumber"
              value={accountNumberValue || ''}
              onChange={handleAccountNumberChange}
              placeholder="Ej: ACC-8381534-78084-24"
              className="h-12 uppercase font-semibold tracking-wide"
              inputMode="text"
              autoCapitalize="characters"
            />
            <p className="text-xs text-muted-foreground">Cuenta del servicio en tu proveedor, si aplica.</p>
          </div>
        </div>

        {/* Bloque 3: Facturación */}
        <div className="bg-surface text-surface-foreground rounded-2xl border border-border p-4 space-y-5 shadow-sm">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-muted-foreground" />
            Reglas de Facturación
          </h2>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <Controller
                name="billingDay"
                control={control}
                render={({ field }) => (
                  <Dialog open={isBillingDayPickerOpen} onOpenChange={setIsBillingDayPickerOpen}>
                    <div className="space-y-2.5">
                      <Label htmlFor="billingDay" className="text-foreground">Día de Corte *</Label>
                      <Button
                        id="billingDay"
                        data-validation-field="billingDay"
                        aria-invalid={!!errors.billingDay}
                        type="button"
                        variant="outline"
                        aria-haspopup="dialog"
                        aria-expanded={isBillingDayPickerOpen}
                        onClick={() => setIsBillingDayPickerOpen(true)}
                        className="w-full h-12 justify-between px-3 font-bold text-lg"
                      >
                        <span>{field.value != null ? `Día ${field.value}` : 'Selecciona'}</span>
                        <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                      </Button>
                      {errors.billingDay && (
                        <p className="text-sm text-destructive font-medium">{errors.billingDay.message}</p>
                      )}
                      <DialogContent className="max-w-sm">
                        <DialogHeader>
                          <DialogTitle>Selecciona el día de corte</DialogTitle>
                          <DialogDescription>Elige un número del 1 al 30.</DialogDescription>
                        </DialogHeader>
                        <div className="grid grid-cols-7 gap-2" role="group" aria-label="Días disponibles">
                          {Array.from({ length: 30 }, (_, index) => index + 1).map((day) => {
                            const isSelected = field.value === day
                            return (
                              <Button
                                key={day}
                                type="button"
                                variant={isSelected ? 'default' : 'outline'}
                                aria-pressed={isSelected}
                                onClick={() => {
                                  field.onChange(day)
                                  setIsBillingDayPickerOpen(false)
                                }}
                                className="h-10 w-full px-0"
                              >
                                {day}
                              </Button>
                            )
                          })}
                        </div>
                      </DialogContent>
                    </div>
                  </Dialog>
                )}
              />
            </div>

            <div className="space-y-2.5">
              <Controller
                name="maxOverduePeriods"
                control={control}
                render={({ field }) => {
                  const value = field.value ?? 2
                  return (
                    <div className="space-y-2.5">
                      <Label htmlFor="maxOverduePeriods" className="text-foreground">Máx. Períodos Vencidos</Label>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label="Disminuir períodos vencidos"
                          disabled={value <= 1}
                          onClick={() => field.onChange(Math.max(1, value - 1))}
                          className="h-12 w-12 shrink-0"
                        >
                          <Minus aria-hidden="true" />
                        </Button>
                        <Input
                          id="maxOverduePeriods"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={3}
                          value={value}
                          readOnly
                          aria-live="polite"
                          className="h-12 text-center text-lg font-bold"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label="Aumentar períodos vencidos"
                          disabled={value >= 3}
                          onClick={() => field.onChange(Math.min(3, value + 1))}
                          className="h-12 w-12 shrink-0"
                        >
                          <Plus aria-hidden="true" />
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">Elige entre 1 y 3 períodos.</p>
                    </div>
                  )
                }}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground text-center mt-1">Si se excede el límite de vencidos, la suscripción se suspende automáticamente.</p>

          <div className="pt-2">
            <Label htmlFor="activationDate" className="text-foreground">Fecha de Activación</Label>
            <Input
              id="activationDate"
              type="date"
              {...register('activationDate')}
              max={new Date().toISOString().split('T')[0]}
              defaultValue={new Date().toISOString().split('T')[0]}
              className="mt-2.5 h-12"
            />
            <p className="text-xs text-muted-foreground mt-2">
              Si la fecha es anterior a hoy, podrás agregar pagos históricos.
            </p>
          </div>
        </div>

        {/* Bloque 4: Retroactivo */}
        {isRetroactive && (
          <div className="bg-surface text-surface-foreground rounded-2xl border border-border p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                <Clock className="h-5 w-5 text-muted-foreground" />
                Pagos Históricos
              </h2>
              <button
                type="button"
                onClick={handleAddHistoricalPayment}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-secondary text-secondary-foreground rounded-lg text-sm font-semibold active:scale-95 transition-transform"
              >
                <Plus className="h-4 w-4 shrink-0" />
                Añadir
              </button>
            </div>

            {fields.length === 0 ? (
              <p className="text-sm text-muted-foreground bg-surface-muted p-3 rounded-lg border border-border-subtle italic text-center">
                Sin pagos históricos. Los períodos anteriores se generarán como pendientes.
              </p>
            ) : (
              <div className="space-y-4">
                {fields.map((field, index) => (
                  <div key={field.id} className="p-4 bg-surface text-surface-foreground border border-border rounded-xl space-y-4 shadow-sm relative">

                    <div className="flex justify-between items-center border-b border-border pb-2">
                      <span className="font-semibold text-foreground">
                        Pago #{index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        className="p-1.5 text-destructive bg-destructive/10 rounded-md active:bg-destructive/20 touch-manipulation"
                      >
                        <Trash2 className="h-4 w-4 shrink-0" />
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-muted-foreground">PERÍODO</Label>
                      <Input
                        value={findAlignedBillingPeriod(
                          watch(`historicalPayments.${index}.startDate`) ?? '',
                          watch(`historicalPayments.${index}.endDate`) ?? '',
                          activationDate || '',
                          billingDayValue,
                        )?.label ?? ''}
                        readOnly
                        placeholder="Se calcula según el ciclo"
                        className="h-10 text-sm bg-surface-muted"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground">DESDE</Label>
                        <Input
                          type="date"
                          data-validation-field={`historicalPayments.${index}.startDate`}
                          aria-invalid={!!errors.historicalPayments?.[index]?.startDate}
                          {...register(`historicalPayments.${index}.startDate`)}
                          className="h-10"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground">HASTA</Label>
                        <Input
                          type="date"
                          data-validation-field={`historicalPayments.${index}.endDate`}
                          aria-invalid={!!errors.historicalPayments?.[index]?.endDate}
                          {...register(`historicalPayments.${index}.endDate`)}
                          className="h-10"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground">MONTO</Label>
                        <div className="relative">
                          <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground shrink-0" />
                          <Input
                            type="number"
                            step="0.01"
                            inputMode="decimal"
                            readOnly
                            data-validation-field={`historicalPayments.${index}.amount`}
                            aria-invalid={!!errors.historicalPayments?.[index]?.amount}
                            {...register(`historicalPayments.${index}.amount`)}
                            className="pl-8 h-10 text-sm font-semibold bg-surface-muted"
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground">PAGADO EL</Label>
                        <Input
                          type="date"
                          data-validation-field={`historicalPayments.${index}.paidAt`}
                          aria-invalid={!!errors.historicalPayments?.[index]?.paidAt}
                          {...register(`historicalPayments.${index}.paidAt`)}
                          className="h-10"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-muted-foreground">MÉTODO</Label>
                      <Select onValueChange={(value) => setValue(
                        `historicalPayments.${index}.paymentMethod`,
                        value,
                        { shouldDirty: true },
                      )}>
                        <SelectTrigger
                          data-validation-field={`historicalPayments.${index}.paymentMethod`}
                          aria-invalid={!!errors.historicalPayments?.[index]?.paymentMethod}
                          className="h-10 text-sm"
                        >
                          <SelectValue placeholder="Selecciona..." />
                        </SelectTrigger>
                        <SelectContent>
                          {PAYMENT_METHOD_OPTIONS
                            .map(([key, label]) => (
                              <SelectItem key={key} value={key}>{label}</SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </form>

      <FormActionBar
        formId="subscription-form"
        cancelTo={returnTo}
        submitLabel="Crear suscripción"
        submittingLabel="Creando Suscripción..."
        isSubmitting={isSubmitting}
      />
    </div>
  )
}

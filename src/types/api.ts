export enum PaymentMethod {
  CASH = 'CASH',
  TRANSFER = 'TRANSFER',
  USDT = 'USDT',
  CARD = 'CARD',
  INITIAL_PAYMENT = 'INITIAL_PAYMENT',
  OTHER = 'OTHER',
}

export enum SubscriptionStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export enum BillingPeriodStatus {
  PENDING = 'PENDING',
  PAID = 'PAID',
  OVERDUE = 'OVERDUE',
}

export type UserRole = 'super-admin' | 'admin'

export interface PlanPageViewsResponse {
  days: 7 | 30 | 90
  totalVisits: number
  daily: { date: string; visits: number }[]
  sources: { label: string; visits: number }[]
  campaigns: { label: string; visits: number }[]
  devices: { label: string; visits: number }[]
  browsers: { label: string; visits: number }[]
  truncated: boolean
}

export type BusinessPlanKey = 'basico' | 'pro' | 'negocio' | 'a-medida'
export type OrganizationPlanStatus = 'prueba' | 'activo' | 'vencido' | 'suspendido'

export interface OrganizationTwilioConfigRequest {
  accountSid?: string | null
  authToken?: string | null
  phoneNumber?: string | null
  enabled?: boolean
}

export interface OrganizationTwilioInfo {
  accountSid?: string
  phoneNumber?: string
  enabled?: boolean
  authTokenSet?: boolean
  authTokenConfigured?: boolean
}

export interface OrganizationWhatsAppRules {
  reminderDaysBefore: number[]
  dueDateWarningEnabled: boolean
  suspensionNoticeEnabled: boolean
}

export type WhatsAppTemplateKey =
  | 'reminderV2'
  | 'reminderV2NoButton'
  | 'dueDateWarningV2'
  | 'dueDateWarningV2NoButton'
  | 'suspensionNoticeV2'
  | 'suspensionNoticeV2NoButton'
  | 'reminder'
  | 'dueDateWarning'
  | 'suspensionNotice'

/** Las seis plantillas que se preparan para crear manualmente en Meta (tres avisos con y sin botón). */
export type WhatsAppCurrentTemplateKey =
  | 'reminderV2'
  | 'reminderV2NoButton'
  | 'dueDateWarningV2'
  | 'dueDateWarningV2NoButton'
  | 'suspensionNoticeV2'
  | 'suspensionNoticeV2NoButton'

export type OrganizationWhatsAppTemplates = Partial<Record<WhatsAppTemplateKey, string>>

/** Con qué cuenta envía la organización: la de la plataforma o su propia cuenta de Twilio. */
export type WhatsAppMode = 'platform' | 'own'

export interface PlatformWhatsAppSummary {
  /** La plataforma tiene su cuenta lista para enviar. */
  available: boolean
  phoneNumber: string | null
  /** Cupo del mes en curso (YYYY-MM, UTC). */
  usage: { month: string; used: number; limit: number }
  templates: {
    key: WhatsAppTemplateKey
    label: string
    body?: string
    variables: WhatsAppTemplateState['variables']
    contentSid: string | null
    activeContractStored?: boolean
    maxBodyLength?: number
    button?: { title: string; sampleUrl: string; urlTemplate?: string | null }
  }[]
}

export interface OrganizationWhatsAppConfig {
  organizationId: string
  /** Ausente en servidores anteriores, que solo conocían la cuenta propia. */
  mode?: WhatsAppMode
  /** `null` al consultar la propia cuenta de la plataforma. */
  platform?: PlatformWhatsAppSummary | null
  twilio: OrganizationTwilioInfo
  rules: OrganizationWhatsAppRules
  templates: OrganizationWhatsAppTemplates
  readiness: {
    ready: boolean
    missing: string[]
    usingLegacyTemplates: boolean
  }
  /** `null` si el servidor no tiene una dirección pública https. */
  webhooks: { inbound: string; status: string } | null
  /** Datos del portal que abre el botón de las plantillas. */
  portal?: { slug: string | null; url: string | null }
  /** Último mensaje de prueba enviado desde la configuración. */
  lastTestAt?: string | null
}

export interface WhatsAppTemplateState {
  key: WhatsAppTemplateKey
  label: string
  defaultName: string
  defaultBody: string
  activeBody?: string
  activeContractStored?: boolean
  variables: {
    key: WhatsAppTemplateVariableKey
    placeholder: string
    description: string
    sample?: string
    scope?: 'body' | 'button'
  }[]
  availableVariables: {
    key: WhatsAppTemplateVariableKey
    description: string
    sample?: string
    scope?: 'body' | 'button'
  }[]
  /** Si una regla activa la envía sola. Ausente en servidores anteriores. */
  required?: boolean
  activeContentSid: string | null
  /** Límite de Twilio para el cuerpo de esta plantilla. */
  maxBodyLength?: number
  /** Presente en las variantes con botón al portal. */
  button?: {
    title: string
    variable: WhatsAppTemplateVariableKey
    urlTemplate: string | null
    sampleUrl: string
  }
  request: {
    contentSid?: string
    name: string
    body: string
    variables: WhatsAppTemplateVariableKey[]
    mode: WhatsAppMode
    status: 'pending' | 'approved' | 'rejected' | 'blocked'
    rejectionReason?: string
    preparedAt?: string
    reviewedAt?: string
    submittedAt?: string
  } | null
}

export type WhatsAppTemplateVariableKey =
  | 'clientName'
  | 'organizationName'
  | 'serviceCode'
  | 'planName'
  | 'amount'
  | 'dueDate'
  | 'daysBefore'
  | 'portalSlug'

export interface WhatsAppTemplatesResponse {
  templates: WhatsAppTemplateState[]
}

export interface PrepareMissingWhatsAppTemplatesResponse extends WhatsAppTemplatesResponse {
  prepared: WhatsAppTemplateKey[]
}

export interface WhatsAppConnectionCheck {
  status:
    | 'not_configured'
    | 'invalid_credentials'
    | 'sender_not_found'
    | 'sender_offline'
    | 'unverified'
    | 'ok'
  message: string
  inboundWebhookConnected: boolean | null
  /** URL a la que el número entrega hoy las respuestas. */
  inboundWebhookUrl?: string | null
}

export interface WhatsAppFailureGroup {
  message: string
  errorCode?: number
  count: number
  lastAt: string
  recipients: string[]
}

export interface UpdateOrganizationWhatsAppConfigRequest {
  mode?: WhatsAppMode
  twilio?: OrganizationTwilioConfigRequest
  rules?: Partial<OrganizationWhatsAppRules>
  templates?: Partial<Record<WhatsAppTemplateKey, string | null>>
}

export interface Organization {
  id: string
  name: string
  slug?: string
  active: boolean
  plan?: BusinessPlanKey
  clientLimit?: number
  planStatus?: OrganizationPlanStatus
  billingDay?: number
  trialEndsAt?: string | null
  planExpiresAt?: string | null
  clientCount?: number
  twilio?: OrganizationTwilioInfo
  twilioConfigured?: boolean
  whatsappMode?: WhatsAppMode
  createdAt: string
  createdBy?: string
}

export type OrganizationListFilter = 'trial-expiring' | 'expired' | 'near-limit'
export type OrganizationPlanPaymentMethod = 'transferencia' | 'usdt' | 'efectivo'

export interface OrganizationPlanPayment {
  id: string
  organizationId: string
  paidAt: string
  amount: number
  method: OrganizationPlanPaymentMethod
  plan: BusinessPlanKey
  months?: number
  newPlanExpiresAt: string
  notes?: string
  createdBy: string
  createdAt: string
}

export interface OrganizationUserSummary {
  id: string
  name: string
  email: string
  role: UserRole
  createdAt: string
}

export interface OrganizationsListResponse {
  organizations: Organization[]
  pagination: Pagination
}

export interface OrganizationDetailResponse {
  organization: Organization
  users: OrganizationUserSummary[]
}

export interface CreateOrganizationRequest {
  name: string
  slug?: string
  active?: boolean
  twilio?: OrganizationTwilioConfigRequest
}

export interface OnboardOrganizationRequest {
  organization: Pick<CreateOrganizationRequest, 'name' | 'slug' | 'twilio'>
  admin: {
    name: string
    email: string
    invite?: boolean
    password?: string
  }
}

export interface OnboardOrganizationResponse {
  organization: Organization
  admin: User
  invite?: {
    token: string
    expiresAt: string
  }
}

export interface SlugAvailabilityResponse {
  slug: string | null
  available: boolean
  suggestion: string | null
  message?: string
}

export interface InvitePreviewResponse {
  invite: {
    email: string
    organizationName: string
    expiresAt: string
  }
}

export interface AcceptInviteRequest {
  token: string
  password: string
  name?: string
}

export interface AcceptInviteResponse {
  message: string
  accessToken: string
  refreshToken: string
  user: User
}

export interface UpdateOrganizationRequest {
  name?: string
  slug?: string
  active?: boolean
  plan?: BusinessPlanKey
  clientLimit?: number
  planStatus?: OrganizationPlanStatus
  trialEndsAt?: string | null
  planExpiresAt?: string | null
  twilio?: OrganizationTwilioConfigRequest | null
}

export interface RegisterOrganizationPlanPaymentRequest {
  paidAt: string
  amount: number
  method: OrganizationPlanPaymentMethod
  plan: BusinessPlanKey
  clientLimit?: number
  months: number
  notes?: string
}

export interface RegisterOrganizationPlanPaymentResponse {
  payment: OrganizationPlanPayment
  organization: Organization
}

export interface BusinessPlanCatalogItem {
  key: BusinessPlanKey
  label: string
  priceUsdMonthly: number | null
  clientLimit: number | null
  adminLimit: number
  trialDays: number
  /** Mensajes de WhatsApp al mes incluidos con el número de la plataforma; `null` en A medida. */
  whatsappMonthlyLimit?: number | null
}

export interface BusinessPlansResponse {
  plans: BusinessPlanCatalogItem[]
}

export interface OrganizationPlanQuoteExpiration {
  months: number
  newPlanExpiresAt: string
  exceedsPrepaidLimit: boolean
  amount: number | null
}

export interface OrganizationPlanQuote {
  organizationId: string
  plan: BusinessPlanKey
  billingDay: number
  planLocked: boolean
  planChanged: boolean
  /** Tope de clientes efectivo del plan cotizado; `null` para A medida sin tope asignado. */
  clientLimit?: number | null
  /** Clientes actuales de la organización, o `null` si el uso no está disponible. */
  clientCount?: number | null
  /** Límite de administradores que concede el plan cotizado. */
  adminLimit?: number
  /** Días del plan nuevo por el saldo convertido al cambiar de plan; 0 si no aplica. */
  planChangeCreditDays: number
  extendsCurrent: boolean
  currentExpiry: string | null
  paidAt: string
  maxPlanExpiresAt: string
  expirations: OrganizationPlanQuoteExpiration[]
}

export interface OrganizationPlanQuoteResponse {
  quote: OrganizationPlanQuote
}

export type OrganizationPlanPaymentReportStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface OrganizationPlanPaymentReport {
  id: string
  organizationId: string
  organizationName?: string
  plan: BusinessPlanKey
  amount: number
  method: OrganizationPlanPaymentMethod
  paidAt: string
  months: number
  clientLimit?: number
  reference?: string
  notes?: string
  status: OrganizationPlanPaymentReportStatus
  createdAt: string
  createdByUserId: string
  reviewedAt?: string
  reviewedByUserId?: string
  reviewNotes?: string
  appliedPaymentId?: string
}

export interface CreateOrganizationPlanPaymentReportRequest {
  plan: BusinessPlanKey
  months: number
  method: OrganizationPlanPaymentMethod
  paidAt: string
  amount?: number
  clientLimit?: number
  reference?: string
  notes?: string
  organizationId?: string
}

export interface OrganizationPlanPaymentReportsResponse {
  reports: OrganizationPlanPaymentReport[]
  pagination?: Pagination
}

export interface ReviewOrganizationPlanPaymentReportRequest {
  action: 'approve' | 'reject'
  notes?: string
  clientLimit?: number
}

export interface ReviewOrganizationPlanPaymentReportResponse {
  report: OrganizationPlanPaymentReport
  organization?: Organization
  payment?: OrganizationPlanPayment
}

export type PlanQuoteRequestStatus = 'NEW' | 'CONTACTED' | 'CLOSED'

export interface PlanQuoteRequest {
  id: string
  name: string
  email: string
  phone?: string
  organizationName?: string
  estimatedClients: number
  message?: string
  status: PlanQuoteRequestStatus
  reviewNotes?: string
  createdAt: string
  updatedAt: string
  handledBy?: string
  handledAt?: string
}

export interface PlanQuoteRequestsResponse {
  requests: PlanQuoteRequest[]
  pagination: Pagination
}

export interface CreatePlanQuoteRequest {
  name: string
  email: string
  phone?: string
  organizationName?: string
  estimatedClients: number
  message?: string
  turnstileToken?: string
}

export interface CreatePlanQuoteRequestResponse {
  request: { id: string; createdAt: string }
}

export interface UpdatePlanQuoteRequestRequest {
  status: 'CONTACTED' | 'CLOSED'
  reviewNotes?: string
}

export interface UpdatePlanQuoteRequestResponse {
  request: PlanQuoteRequest
}

export interface PublicBankTransferInstructions {
  bankName: string
  accountHolder: string
  accountNumber: string
  accountType: string
  rif: string
  notes?: string
}

export interface PublicUsdtInstructions {
  network: string
  address: string
  notes?: string
}

export interface PublicPaymentInstructions {
  bankTransfer: PublicBankTransferInstructions | null
  usdt: PublicUsdtInstructions | null
}

export type PublicSignupPlan = 'basico' | 'pro' | 'negocio'
export type PublicSignupPaymentMethod = 'transferencia' | 'usdt'

export interface PublicSignupRequest {
  plan: PublicSignupPlan
  organization: { name: string }
  admin: {
    name: string
    email: string
    password: string
    phone?: string
  }
  payment?: {
    method: PublicSignupPaymentMethod
    reference: string
    notes?: string
  }
  turnstileToken?: string
}

export interface PublicSignupResponse {
  accessToken: string
  refreshToken: string
  user: User
  organization: Organization
  paymentReport?: OrganizationPlanPaymentReport
}

export interface User {
  id: string
  name: string
  email: string
  role: UserRole
  organizationId: string | null
  organization?: Organization
  phone?: string
  mustChangePassword?: boolean
  createdAt: string
  lastLoginAt?: string
}

export interface Admin {
  id: string
  name: string
  email: string
  phone?: string
  role: UserRole
  organizationId: string | null
  createdAt: string
  lastLoginAt?: string
}

export interface AdminsListResponse {
  admins: User[]
  pagination: Pagination
}

export interface AdminDetailResponse {
  admin: User
}

export interface CreateAdminRequest {
  name: string
  email: string
  password: string
  phone?: string
  role?: UserRole
  organizationId?: string
}

export interface CreateAdminResponse {
  message: string
  user: User
}

export interface UpdateAdminRequest {
  name?: string
  email?: string
  phone?: string
  newPassword?: string
}

export interface UpdateAdminResponse {
  admin: User
  accessToken?: string
  refreshToken?: string
}

export interface Client {
  id: string
  organizationId: string
  firstName: string
  lastName: string
  phone: string
  dni?: string
  email?: string
  address?: string
  notes?: string
  createdAt: string
  createdByUserId?: string
  createdByRole?: UserRole
}

export interface ClientWithStats extends Client {
  subscriptionStatus: 'ACTIVE' | 'SUSPENDED' | 'MIXED' | 'NONE'
  hasDebt: boolean
  overdueCount: number
  totalSubscriptions: number
}

export interface ClientWithSubscriptions extends ClientWithStats {
  subscriptions: Subscription[]
}

export interface Plan {
  id: string
  organizationId: string
  name: string
  price: number
  description?: string
  active: boolean
  createdAt: string
  createdByUserId?: string
  createdByRole?: UserRole
}

export interface Subscription {
  id: string
  organizationId: string
  clientId: string
  planId: string
  kitNumber: string
  accountNumber?: string
  nickname?: string
  billingDay: number
  status: SubscriptionStatus
  maxOverduePeriods: number
  activationDate?: string
  createdAt: string
  createdByUserId?: string
  createdByRole?: UserRole
  lastNotification?: SubscriptionNotificationState
}

/** Conserva los tipos retirados para representar mensajes e informes históricos. */
export type NotificationType =
  | WhatsAppTemplateKey
  | 'overdueReminder'
  | 'overdueReminderNoButton'
  | 'paymentConfirmation'
  | 'paymentConfirmationNoButton'
export type NotificationDeliveryStatus = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED'

export interface SubscriptionNotificationState {
  type: NotificationType
  status: NotificationDeliveryStatus
  attemptedAt: string
  updatedAt?: string
  errorMessage?: string
}

export interface SchedulerConfig {
  id: string
  enabled: boolean
  cronSchedule: string
  lastRun?: string
  updatedAt: string
}

export interface UpdateSchedulerConfigRequest {
  enabled?: boolean
  cronSchedule?: string
}

export interface SubscriptionWithDetails extends Subscription {
  client?: Pick<Client, 'id' | 'firstName' | 'lastName' | 'phone' | 'dni' | 'email'> | null
  plan: Pick<Plan, 'id' | 'name' | 'price'>
  currentPeriod?: BillingPeriod
  totalPeriods: number
  overduePeriods: number
  pendingPeriods: number
  hasDebt: boolean
  nearestPendingDate?: string
  closestOverdueDate?: string
}

export interface SubscriptionWithPeriods extends SubscriptionWithDetails {
  plan: Plan
  billingPeriods: BillingPeriod[]
  summary: {
    totalPeriods: number
    paidPeriods: number
    pendingPeriods: number
    overduePeriods: number
    totalPaid: number
    totalPending: number
    hasDebt: boolean
  }
}

export interface BillingPeriod {
  id: string
  organizationId: string
  subscriptionId: string
  periodLabel: string
  startDate: string
  endDate: string
  amount: number
  status: BillingPeriodStatus
  paidAt?: string
  paymentMethod?: PaymentMethod
  notes?: string
  createdAt: string
}

export interface BillingPeriodWithDetails extends BillingPeriod {
  subscription: Pick<Subscription, 'id' | 'kitNumber' | 'nickname' | 'status'>
  client?: Pick<Client, 'id' | 'firstName' | 'lastName' | 'phone' | 'dni' | 'email'> | null
  plan: Pick<Plan, 'id' | 'name' | 'price'>
}

export interface DashboardSummary {
  clients: { total: number }
  plans: { total: number; active: number }
  subscriptions: { total: number; active: number; suspended: number }
  billingPeriods: { total: number; paid: number; pending: number; overdue: number }
  financial: {
    monthlyIncome: number
    totalIncome: number
    totalPending: number
    totalOverdue: number
    totalDebt: number
  }
  generatedAt: string
}

export interface AlertItem {
  periodId: string
  periodLabel: string
  status: BillingPeriodStatus
  amount: number
  endDate: string
  subscriptionId: string
  kitNumber: string
  clientName: string
  clientPhone: string
  clientDni?: string
}

export interface DebtorItem {
  clientId: string
  clientName: string
  clientPhone: string
  clientDni?: string
  totalDebt: number
  overdueCount: number
}

export interface DashboardAlerts {
  generatedAt: string
  expiringSoon: {
    count: number
    description: string
    hasMore: boolean
    items: AlertItem[]
  }
  overdueDebt: {
    count: number
    description: string
    totalAmount: number
    hasMore: boolean
    items: AlertItem[]
  }
  overdue: {
    totalOverduePeriods: number
    totalOverdueAmount: number
    suspendedSubscriptions: number
  }
  suspended: {
    count: number
    description: string
  }
  topDebtors: {
    count: number
    description: string
    items: DebtorItem[]
  }
}

export interface Pagination {
  total?: number
  limit: number
  offset: number
  hasMore: boolean
  nextCursor?: string
}

export interface PaginatedResponse<T> {
  pagination: Pagination
  [key: string]: T[] | Pagination
}

export interface LoginRequest {
  email: string
  password: string
  rememberMe?: boolean
}

export interface LoginResponse {
  accessToken: string
  refreshToken: string
  user: User
}

export interface MeResponse {
  user: User
  accessToken?: string
  refreshToken?: string
}

export interface UpdateMeRequest {
  name?: string
  email?: string
  phone?: string
  currentPassword?: string
}

export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
}

export interface ChangePasswordResponse {
  message: string
  accessToken: string
  refreshToken: string
  user: User
}

export interface CreateAdminResponse {
  message: string
  user: User
}

export interface RefreshRequest {
  refreshToken: string
}

export interface RefreshResponse {
  accessToken: string
  refreshToken: string
}

export interface CreateClientRequest {
  organizationId?: string
  firstName: string
  lastName: string
  phone: string
  dni?: string
  email?: string
  address?: string
  notes?: string
}

export interface UpdateClientRequest {
  firstName?: string
  lastName?: string
  phone?: string
  dni?: string | null
  email?: string
  address?: string
  notes?: string
}

export interface CreatePlanRequest {
  organizationId?: string
  name: string
  price: number
  description?: string
  active?: boolean
}

export interface UpdatePlanRequest {
  name?: string
  price?: number
  description?: string
  active?: boolean
}

export interface HistoricalPayment {
  periodLabel: string
  startDate: string
  endDate: string
  amount: number
  paidAt: string
  paymentMethod: PaymentMethod
  notes?: string
}

export interface CreateSubscriptionRequest {
  organizationId?: string
  clientId: string
  planId: string
  kitNumber: string
  accountNumber?: string
  nickname?: string | null
  billingDay: number
  maxOverduePeriods?: number
  activationDate?: string
  historicalPayments?: HistoricalPayment[]
}

export interface UpdateSubscriptionRequest {
  planId?: string
  kitNumber?: string
  accountNumber?: string
  nickname?: string | null
  billingDay?: number
  status?: SubscriptionStatus
  maxOverduePeriods?: number
}

export interface PayRequest {
  paymentMethod: PaymentMethod
  amount: number
  paidAt: string
  notes?: string
}

export interface UpdateBillingPeriodRequest {
  paymentMethod?: PaymentMethod
  amount?: number
  paidAt?: string
  notes?: string
}

export interface PayResponse {
  billingPeriod: BillingPeriod
  subscription: {
    id: string
    status: SubscriptionStatus
    previousStatus: SubscriptionStatus
    reactivated: boolean
  }
}

export interface PayAdvanceRequest {
  paymentMethod: PaymentMethod
  paidAt: string
  notes?: string
  anchorPeriodId?: string
}

export interface PayAdvanceResponse {
  billingPeriod: BillingPeriod
  subscription: {
    id: string
    status: SubscriptionStatus
    previousStatus: SubscriptionStatus
    reactivated: false
  }
}

export type PaymentReportStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface PaymentReport {
  id: string
  organizationId: string
  clientId: string
  subscriptionId: string
  billingPeriodId: string
  amount: number
  paymentMethod: PaymentMethod
  paidAt: string
  notes?: string
  status: PaymentReportStatus
  createdAt: string
  reviewedAt?: string
  reviewedByUserId?: string
  reviewNotes?: string
}

export interface PaymentReportWithDetails extends PaymentReport {
  client?: Pick<Client, 'id' | 'firstName' | 'lastName' | 'dni' | 'phone'> | null
  subscription?: Pick<Subscription, 'id' | 'kitNumber' | 'status'> | null
  billingPeriod?: Pick<BillingPeriod, 'id' | 'periodLabel' | 'startDate' | 'endDate' | 'amount' | 'status'> | null
}

export interface PaymentReportsListResponse {
  reports: PaymentReportWithDetails[]
  pagination: Pagination
}

export interface ReviewPaymentReportRequest {
  action: 'approve' | 'reject'
  notes?: string
}

export interface ReviewPaymentReportResponse {
  report: PaymentReportWithDetails
  billingPeriod?: BillingPeriod
  currentPeriod?: BillingPeriod
  subscription?: {
    id: string
    status: SubscriptionStatus
    previousStatus: SubscriptionStatus
    reactivated: boolean
  } | null
}

export interface PublicOrganization {
  id: string
  name: string
  slug?: string
}

export interface PublicLookupRequest {
  dni: string
  phone: string
  turnstileToken?: string
}

export interface PublicLookupResponse {
  organization: PublicOrganization
  client: {
    id: string
    firstName: string
    lastName: string
    dni?: string
    phoneMasked: string
    emailMasked?: string
  }
  subscriptions: {
    id: string
    kitNumber: string
    accountNumber?: string
    billingDay: number
    status: SubscriptionStatus
    plan: { id: string; name: string; price: number } | null
  }[]
  periods: {
    id: string
    subscriptionId: string
    periodLabel: string
    startDate: string
    endDate: string
    amount: number
    status: BillingPeriodStatus
    hasPendingReport: boolean
    paymentMethod?: PaymentMethod
    paidAt?: string
    reference?: string
  }[]
  pendingReports: {
    id: string
    billingPeriodId: string
    amount: number
    status: PaymentReportStatus
    createdAt: string
  }[]
  totals: {
    totalDebt: number
    pendingCount: number
    overdueCount: number
    pendingVerificationCount: number
    pendingVerificationAmount: number
  }
}

export interface CreatePublicReportRequest extends PublicLookupRequest {
  billingPeriodId: string
  paymentMethod: PaymentMethod
  paidAt: string
  notes?: string
}

export interface CreatePublicReportResponse {
  report: {
    id: string
    billingPeriodId: string
    amount: number
    paymentMethod: PaymentMethod
    paidAt: string
    status: PaymentReportStatus
    createdAt: string
  }
}

export interface ClientDetailResponse {
  client: Client
  subscriptions: SubscriptionWithDetails[]
  summary: {
    totalSubscriptions: number
    activeSubscriptions: number
    suspendedSubscriptions: number
    totalOverdue: number
    hasDebt: boolean
  }
}

export interface SubscriptionDetailResponse {
  subscription: SubscriptionWithDetails & { plan: Plan }
  billingPeriods: BillingPeriod[]
  summary: {
    totalPeriods: number
    paidPeriods: number
    pendingPeriods: number
    overduePeriods: number
    totalPaid: number
    totalPending: number
    hasDebt: boolean
  }
}

export interface CreateSubscriptionResponse {
  subscription: Subscription
  billingPeriods: BillingPeriod[]
  summary: {
    totalPeriods: number
    paidPeriods: number
    pendingPeriods: number
    overduePeriods: number
    totalPaid: number
    totalPending: number
    hasDebt: boolean
  }
}

export interface EvaluateOverdueResponse {
  message: string
  evaluatedAt: string
}

export interface NotificationFailure {
  type: NotificationType
  subscriptionId: string
  kitNumber: string
  clientName: string
  phone: string
  errorCode?: number
  errorMessage: string
}

export interface DailyJobResult {
  overdue: number
  generated: number
  suspended: number
  notifications: number
  errors: NotificationFailure[]
}

export interface RunSchedulerResponse {
  success: boolean
  message: string
  result: DailyJobResult
}

export interface SchedulerLog {
  id: string
  organizationId: string
  triggeredBy: 'scheduled' | 'manual'
  startedAt: string
  finishedAt: string
  durationMs: number
  status: 'success' | 'error' | 'skipped'
  overdue: number
  generated: number
  suspended: number
  notifications: number
  notificationErrors: number
  error?: string
}

export interface GetSchedulerLogsResponse {
  logs: SchedulerLog[]
  total: number
  limit: number
}

export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'INVALID_CREDENTIALS'
  | 'USER_NOT_FOUND'
  | 'EMAIL_TAKEN'
  | 'SLUG_TAKEN'
  | 'ADMIN_LIMIT_REACHED'
  | 'ADMIN_LIMIT_BELOW_USAGE'
  | 'INVALID_EMAIL'
  | 'INVALID_PHONE'
  | 'INVALID_DNI'
  | 'DNI_TAKEN'
  | 'WEAK_PASSWORD'
  | 'INVALID_PASSWORD'
  | 'REFRESH_TOKEN_REVOKED'
  | 'SETUP_DISABLED'
  | 'INVALID_SETUP_KEY'
  | 'INVALID_BILLING_DAY'
  | 'CLIENT_NOT_FOUND'
  | 'PLAN_NOT_FOUND'
  | 'INVALID_CLIENT'
  | 'INVALID_PLAN'
  | 'CLIENT_HAS_ACTIVE_SUBSCRIPTIONS'
  | 'CLIENT_HAS_SUBSCRIPTIONS'
  | 'PLAN_HAS_SUBSCRIPTIONS'
  | 'PERIOD_ALREADY_PAID'
  | 'INVALID_PAYMENT_AMOUNT'
  | 'INVALID_PERIOD_STATE'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR'
  | 'INVALID_ACTIVATION_DATE'
  | 'INVALID_HISTORICAL_PAYMENTS'
  | 'INVALID_PAYMENT_DATE'
  | 'INVALID_PERIOD_START'
  | 'INVALID_PERIOD_RANGE'
  | 'INVALID_AMOUNT'
  | 'OVERLAPPING_PERIODS'
  | 'VAPID_NOT_CONFIGURED'
  | 'PUSH_SUBSCRIPTION_NOT_FOUND'
  | 'FORBIDDEN'
  | 'INVALID_DATA'
  | 'TENANT_REQUIRED'
  | 'ORGANIZATION_NOT_FOUND'
  | 'ORGANIZATION_INACTIVE'
  | 'FORBIDDEN_CROSS_TENANT'
  | 'CROSS_TENANT_REFERENCE'
  | 'LAST_ADMIN'
  | 'CANNOT_DELETE_SELF'
  | 'WHATSAPP_NOT_CONFIGURED'
  | 'JOB_ALREADY_RUNNING'
  | 'RATE_LIMITED'
  | 'INVALID_CRON'
  | 'INVALID_DATE_FORMAT'
  | 'INVALID_PRICE'
  | 'INVALID_PAYMENT_METHOD'
  | 'PLAN_INACTIVE'
  | 'SUBSCRIPTION_SUSPENDED'
  | 'PERIOD_NOT_COMPLETE'
  | 'INVALID_SUBSCRIPTION'
  | 'INVALID_BILLING_PERIOD'
  | 'PAYMENT_REPORT_NOT_FOUND'
  | 'PAYMENT_REPORT_ALREADY_EXISTS'
  | 'PAYMENT_REPORT_ALREADY_REVIEWED'
  | 'PAYMENT_REPORT_INVALID_STATE'
  | 'PLAN_READ_ONLY'
  | 'PLAN_DOWNGRADE_NOT_ALLOWED'
  | 'INVALID_PLAN_MONTHS'
  | 'INVALID_CLIENT_LIMIT'
  | 'INVALID_PLAN_STATUS'
  | 'INVALID_PLAN_DATE'
  | 'PLAN_NOT_CONFIGURED'
  | 'CLIENT_LIMIT_BELOW_USAGE'
  | 'SUBSCRIPTION_HAS_OVERDUE_PERIODS'
  | 'SUBSCRIPTION_HAS_OPEN_PERIODS'
  | 'INVALID_HISTORICAL_PAYMENT_PERIOD'
  | 'INVALID_MAX_OVERDUE_PERIODS'
  | 'INVALID_WEBHOOK'
  | 'PLAN_CONCURRENT_UPDATE'
  | 'PREPAID_LIMIT_REACHED'
  | 'INVALID_FILTER'
  | 'TWILIO_NUMBER_IN_USE'
  | 'TWILIO_NUMBER_AMBIGUOUS'
  | 'INVALID_TWILIO_CONFIG'
  | 'INVALID_TWILIO_CREDENTIALS'
  | 'INVALID_WHATSAPP_TEMPLATE'
  | 'WHATSAPP_TEMPLATE_PENDING'
  | 'WHATSAPP_TEMPLATE_NOT_PENDING'
  | 'WHATSAPP_PLATFORM_CONFLICT'
  | 'WHATSAPP_TEMPLATE_REQUIRED'
  | 'WHATSAPP_PORTAL_NOT_CONFIGURED'
  | 'WHATSAPP_LIMIT_REACHED'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'INVITE_NOT_FOUND'
  | 'INVITE_EXPIRED'
  | 'INVITE_ALREADY_USED'
  | 'INVALID_PAYLOAD'
  | 'INVALID_SUBSCRIPTION_CLIENT'
  | 'INVALID_SUBSCRIPTION_PLAN'
  | 'INVALID_SUBSCRIPTION_BILLING_DAY'
  | 'INVALID_SUBSCRIPTION_STATUS'
  | 'INVALID_BILLING_PERIOD_SUBSCRIPTION'
  | 'INVALID_BILLING_PERIOD_STATUS'
  | 'INVALID_BILLING_PERIOD_AMOUNT'
  | 'INVALID_QUERY'
  | 'PLAN_PAYMENT_REPORT_ALREADY_EXISTS'
  | 'PLAN_PAYMENT_REPORT_NOT_FOUND'
  | 'PLAN_PAYMENT_REPORT_ALREADY_REVIEWED'
  | 'CLIENT_LIMIT_REACHED'
  | 'TWILIO_ERROR'
  | 'HAS_UNPAID_PERIODS'
  | 'PERIOD_ALREADY_EXISTS'
  | 'NO_PERIODS'
  | 'CAPTCHA_REQUIRED'
  | 'CAPTCHA_FAILED'
  | 'CAPTCHA_UNAVAILABLE'

export interface ApiError {
  code: ErrorCode
  message: string
  twilioCode?: number
  moreInfo?: string
}

export type MessageDirection = 'INBOUND' | 'OUTBOUND'
export type MessageStatus = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED'

export interface WhatsAppMessage {
  id: string
  organizationId?: string
  clientId?: string
  phone: string
  direction: MessageDirection
  messageSid: string
  body: string
  templateName?: string
  status: MessageStatus
  errorMessage?: string
  profileName?: string
  createdAt: string
}

export interface SendMessageRequest {
  to: string
  body?: string
  templateName?: string
  variables?: Record<string, string>
  /** Alternativa a `templateName` + `variables`: el servidor resuelve el SID y el orden. */
  templateKey?: WhatsAppTemplateKey
  context?: {
    clientName?: string
    serviceCode?: string
    dueDate?: string
    planName?: string
    amount?: string | number
    periodLabel?: string
    serviceStatus?: string
    coveredUntil?: string
    daysBefore?: string | number
  }
}

export interface SendMessageResponse {
  success: boolean
  messageSid: string
  message: string
}

export interface MessagesByPhoneResponse {
  messages: WhatsAppMessage[]
  total: number
}

export interface DeleteMessagesResponse {
  success: boolean
  deleted: number
  message: string
}

export interface DeleteChatsResponse extends DeleteMessagesResponse {
  chatsDeleted: number
}

export interface WhatsAppConversation {
  phone: string
  clientId?: string
  profileName?: string
  lastMessage: WhatsAppMessage
  messageCount: number
  hasUnread: boolean
}

export interface ConversationsResponse {
  conversations: WhatsAppConversation[]
  total: number
}

export interface BadgesResponse {
  unreadChats: number
  pendingReports: number
  generatedAt: string
}

export interface PushSubscriptionInfo {
  id: string
  endpoint: string
  userAgent: string
  createdAt: string
}

export interface PushSubscriptionsListResponse {
  subscriptions: PushSubscriptionInfo[]
}

export interface RegisterPushSubscriptionResponse {
  subscription: PushSubscriptionInfo
}

export interface VapidPublicKeyResponse {
  vapidPublicKey: string
}

export interface SendTestPushResponse {
  message: string
  sent: number
}

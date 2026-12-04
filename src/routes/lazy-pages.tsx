import { lazy } from 'react'
import { PageSkeleton } from '@/components/design-system/Skeleton'

export const LoginPage = lazy(() => import('@/pages/LoginPage').then(m => ({ default: m.LoginPage })))
export const InvitePage = lazy(() => import('@/pages/InvitePage').then(m => ({ default: m.InvitePage })))
export const DashboardPage = lazy(() => import('@/pages/DashboardPage').then(m => ({ default: m.DashboardPage })))
export const ClientsListPage = lazy(() => import('@/pages/clients/ClientsListPage').then(m => ({ default: m.ClientsListPage })))
export const ClientDetailPage = lazy(() => import('@/pages/clients/ClientDetailPage').then(m => ({ default: m.ClientDetailPage })))
export const ClientFormPage = lazy(() => import('@/pages/clients/ClientFormPage').then(m => ({ default: m.ClientFormPage })))
export const PlansListPage = lazy(() => import('@/pages/plans/PlansListPage').then(m => ({ default: m.PlansListPage })))
export const PlanFormPage = lazy(() => import('@/pages/plans/PlanFormPage').then(m => ({ default: m.PlanFormPage })))
export const SubscriptionsListPage = lazy(() => import('@/pages/subscriptions/SubscriptionsListPage').then(m => ({ default: m.SubscriptionsListPage })))
export const SubscriptionDetailPage = lazy(() => import('@/pages/subscriptions/SubscriptionDetailPage').then(m => ({ default: m.SubscriptionDetailPage })))
export const SubscriptionFormPage = lazy(() => import('@/pages/subscriptions/SubscriptionFormPage').then(m => ({ default: m.SubscriptionFormPage })))
export const SubscriptionEditPage = lazy(() => import('@/pages/subscriptions/SubscriptionEditPage').then(m => ({ default: m.SubscriptionEditPage })))
export const AdminToolsPage = lazy(() => import('@/pages/admin/AdminToolsPage').then(m => ({ default: m.AdminToolsPage })))
export const SubscriptionsLayout = lazy(() => import('@/components/layout/SubscriptionsLayout').then(m => ({ default: m.SubscriptionsLayout })))
export const PaymentsLayout = lazy(() => import('@/components/layout/PaymentsLayout').then(m => ({ default: m.PaymentsLayout })))
export const ProfilePage = lazy(() => import('@/pages/admin/ProfilePage').then(m => ({ default: m.ProfilePage })))
export const AdminsPage = lazy(() => import('@/pages/admin/AdminsPage').then(m => ({ default: m.AdminsPage })))
export const WhatsAppSettingsPage = lazy(() => import('@/pages/admin/WhatsAppSettingsPage').then(m => ({ default: m.WhatsAppSettingsPage })))
export const PlatformWhatsAppPage = lazy(() => import('@/pages/admin/PlatformWhatsAppPage').then(m => ({ default: m.PlatformWhatsAppPage })))
export const OrganizationsPage = lazy(() => import('@/pages/admin/OrganizationsPage').then(m => ({ default: m.OrganizationsPage })))
export const OrganizationDetailPage = lazy(() => import('@/pages/admin/OrganizationDetailPage').then(m => ({ default: m.OrganizationDetailPage })))
export const SetupPage = lazy(() => import('@/pages/admin/SetupPage').then(m => ({ default: m.SetupPage })))
export const ChatsPage = lazy(() => import('@/pages/chats/ChatsPage').then(m => ({ default: m.ChatsPage })))
export const ConsultaPage = lazy(() => import('@/pages/public/ConsultaPage').then(m => ({ default: m.ConsultaPage })))
export const PlansPage = lazy(() => import('@/pages/public/PlansPage').then(m => ({ default: m.PlansPage })))
export const PlansSignupPage = lazy(() => import('@/pages/public/PlansSignupPage').then(m => ({ default: m.PlansSignupPage })))
export const PaymentReportsPage = lazy(() => import('@/pages/admin/PaymentReportsPage').then(m => ({ default: m.PaymentReportsPage })))
export const CollectedPaymentsPage = lazy(() => import('@/pages/payments/CollectedPaymentsPage').then(m => ({ default: m.CollectedPaymentsPage })))
export const OrganizationPlanReportsPage = lazy(() => import('@/pages/admin/OrganizationPlanReportsPage').then(m => ({ default: m.OrganizationPlanReportsPage })))
export const PlanQuoteRequestsPage = lazy(() => import('@/pages/admin/PlanQuoteRequestsPage').then(m => ({ default: m.PlanQuoteRequestsPage })))
export const PlanPageViewsPage = lazy(() => import('@/pages/admin/PlanPageViewsPage').then(m => ({ default: m.PlanPageViewsPage })))

/** Rutas dentro del layout autenticado: el mismo pulso que usa la página al cargar sus datos. */
export function PageLoader() {
  return <PageSkeleton />
}

/** Rutas públicas a pantalla completa, sin layout alrededor. */
export function FullPageLoader() {
  return (
    <div role="status" aria-label="Cargando" className="flex min-h-dvh items-center justify-center bg-background">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
    </div>
  )
}

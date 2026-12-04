import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useIsSuperAdmin } from '@/stores/auth.store'
import { cn } from '@/lib/utils'
import { OrganizationsPage } from '@/routes/lazy-pages'

const BASE_PATH = '/config/organization'

interface Section {
  to: string
  label: string
  end?: boolean
}

const ORGANIZATION_SECTIONS: Section[] = [
  { to: `${BASE_PATH}/whatsapp`, label: 'WhatsApp' },
  { to: `${BASE_PATH}/tasks`, label: 'Tareas' },
]

/** Todo lo que se configura por organización, en un solo lugar de Ajustes. */
export function OrganizationSettingsLayout() {
  const isSuperAdmin = useIsSuperAdmin()
  const location = useLocation()
  const sections = isSuperAdmin
    ? [{ to: BASE_PATH, label: 'Todas', end: true }, ...ORGANIZATION_SECTIONS]
    : [
        ...ORGANIZATION_SECTIONS,
        { to: `${BASE_PATH}/admins`, label: 'Administradores' },
      ]
  const organizationDetailSegment = location.pathname.replace(`${BASE_PATH}/`, '').split('/')[0]
  const isOrganizationDetail =
    location.pathname !== BASE_PATH &&
    isSuperAdmin &&
    organizationDetailSegment &&
    !['whatsapp', 'tasks', 'admins'].includes(organizationDetailSegment)
  if (isSuperAdmin && isOrganizationDetail) {
    return <Outlet />
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <nav
        aria-label="Secciones de la organización"
        className="flex w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1 no-scrollbar touch-pan-x"
      >
        {sections.map((section) => (
          <NavLink
            key={section.to}
            to={section.to}
            end={section.end}
            viewTransition
            className={({ isActive }) =>
              cn(
                'inline-flex min-h-10 flex-1 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-4 text-sm font-medium transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'border border-border-strong bg-surface-active text-foreground shadow-sm'
                  : 'border border-transparent bg-transparent text-muted-foreground hover:bg-surface-hover',
              )
            }
          >
            {section.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  )
}

/** El super-admin empieza por la lista; un administrador solo tiene su organización. */
export function OrganizationSettingsIndex() {
  const isSuperAdmin = useIsSuperAdmin()
  return isSuperAdmin ? <OrganizationsPage /> : <Navigate to={`${BASE_PATH}/whatsapp`} replace />
}

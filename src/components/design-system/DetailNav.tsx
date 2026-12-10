import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { getNavigationBackLabel, getNavigationStatePath } from '@/lib/navigation'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'

export interface DetailBreadcrumb {
  label: string
  to: string
}

interface DetailNavProps {
  backTo?: string
  backState?: unknown
  backLabel?: string
  title?: ReactNode
  actions?: ReactNode
  className?: string
  breadcrumbs?: DetailBreadcrumb[]
}

export function DetailNav({
  backTo,
  backState,
  backLabel = 'Volver',
  title,
  actions,
  className,
  breadcrumbs,
}: DetailNavProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    setPortalTarget(document.getElementById('detail-nav-slot'))
  }, [location.pathname])

  const from = getNavigationStatePath(location.state, 'from')
  const backTarget = from ?? backTo ?? '/dashboard'
  const resolvedBackLabel = getNavigationBackLabel(backTarget, backLabel)

  const handleBack = () => {
    if (location.key !== 'default') {
      if (typeof document.startViewTransition === 'function') {
        document.startViewTransition(() => new Promise<void>((resolve) => {
          navigate(-1)
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        }))
      } else {
        navigate(-1)
      }
      return
    }
    navigate(backTarget, { replace: true, state: backState })
  }

  if (!portalTarget) return null

  return createPortal(
    <div className={cn(
      'flex items-center justify-between px-4 py-3 md:px-6',
      className,
    )}>
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex h-10 max-w-48 min-w-0 items-center justify-center gap-2 rounded-full border border-border bg-surface px-3 text-sm font-medium text-surface-foreground shadow-sm transition-transform active:scale-95 touch-manipulation"
          aria-label={resolvedBackLabel}
          title={resolvedBackLabel}
        >
          <ArrowLeft className="h-5 w-5 shrink-0" />
          <span className="min-w-0 truncate">{resolvedBackLabel}</span>
        </button>
        <div className="min-w-0">
          {breadcrumbs && breadcrumbs.length > 0 && (
            <nav aria-label="Ruta de navegación" className="mb-1 hidden sm:block">
              <ol className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                {breadcrumbs.map((breadcrumb, index) => (
                  <li key={breadcrumb.to} className="flex min-w-0 items-center gap-1">
                    {index > 0 && <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />}
                    {index === breadcrumbs.length - 1 ? (
                      <span className="truncate text-foreground font-medium" aria-current="page">
                        {breadcrumb.label}
                      </span>
                    ) : (
                      <Link
                        to={breadcrumb.to}
                        viewTransition
                        className="truncate hover:text-foreground hover:underline underline-offset-4"
                      >
                        {breadcrumb.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
          )}
          {title && <div className="min-w-0">{title}</div>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
    </div>,
    portalTarget,
  )
}

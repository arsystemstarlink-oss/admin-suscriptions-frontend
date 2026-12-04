import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { RefreshButton } from '@/components/layout/RefreshButton'
import { GlobalSearch } from '@/components/search/GlobalSearch'
import { useEffect, useRef, useState } from 'react'
import { useQueryClient, useIsFetching } from '@tanstack/react-query'
import { useTheme } from 'next-themes'
import { Moon, MoreHorizontal, RefreshCw, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

export function HeaderActions() {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const queryClient = useQueryClient()
  const isFetching = useIsFetching() > 0
  const { theme, setTheme } = useTheme()

  useEffect(() => {
    if (!open) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <GlobalSearch />
      <div className="hidden sm:flex items-center gap-1.5">
        <RefreshButton className="h-10 w-10" />
        <ThemeToggle className="h-10 w-10" />
      </div>
      <div ref={menuRef} className="relative sm:hidden">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setOpen((current) => !current)}
          aria-label="Más acciones"
          aria-expanded={open}
          aria-haspopup="menu"
          className="h-11 w-11 text-header-foreground hover:bg-header-hover hover:text-header-foreground"
        >
          <MoreHorizontal className="h-5 w-5" />
        </Button>
        {open && (
          <div
            role="menu"
            className="absolute right-0 top-full z-50 mt-2 w-52 rounded-xl border border-border bg-surface-elevated p-1.5 text-surface-elevated-foreground shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              disabled={isFetching}
              onClick={() => {
                void queryClient.invalidateQueries()
                setOpen(false)
              }}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-foreground hover:bg-surface-hover disabled:text-disabled-foreground"
            >
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} />
              Actualizar datos
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setTheme(theme === 'dark' ? 'light' : 'dark')
                setOpen(false)
              }}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-foreground hover:bg-surface-hover"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              Cambiar tema
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

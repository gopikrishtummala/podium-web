import { useEffect, useState } from 'preact/hooks'

const subs = new Set<() => void>()
export function navigate(path: string, replace = false) {
  if (path === location.pathname + location.search) return
  replace ? history.replaceState(null, '', path) : history.pushState(null, '', path)
  subs.forEach(f => f())
  window.scrollTo({ top: 0 })
}
addEventListener('popstate', () => subs.forEach(f => f()))

export function usePath(): string {
  const [p, set] = useState(location.pathname)
  useEffect(() => { const f = () => set(location.pathname); subs.add(f); return () => { subs.delete(f) } }, [])
  return p
}

/** Intercept same-origin <a href="/..."> clicks for client-side navigation. */
export function installLinkHandler() {
  document.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest('a')
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return
    const href = a.getAttribute('href')
    if (!href || !href.startsWith('/') || href.startsWith('/api/')) return
    e.preventDefault()
    navigate(href)
  })
}

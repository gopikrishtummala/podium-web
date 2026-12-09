import { render } from 'preact'
import './styles.css'
import { App } from './App'
import { applyTheme } from './lib/settings'
import { installLinkHandler } from './lib/router'

applyTheme()
installLinkHandler()
render(<App />, document.getElementById('app')!)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}

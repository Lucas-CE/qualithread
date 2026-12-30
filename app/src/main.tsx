// First of all: record errors (without project content) for "Report a problem".
import './diagnostics/start.ts'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist/wght-italic.css'
import '@fontsource-variable/geist-mono'
import './index.css'
import App from './App.tsx'
import { rootErrorOptions } from './diagnostics/capture.ts'
import { lang } from './i18n.ts'
import { applyTheme, readTheme } from './ui/theme.ts'
import { ErrorBoundary } from './ui/ErrorScreen.tsx'
import { ReportHost } from './ui/ReportProblem.tsx'
// Listens from the start for Chrome's prompt to install the app (it arrives before the home screen is visible).
import './ui/install.ts'

// Before the first render, so the light theme does not flash when opening in dark.
applyTheme(readTheme())
document.documentElement.lang = lang

// The report dialog goes outside the error screen, so it can be opened even if the app has failed.
createRoot(document.getElementById('root')!, rootErrorOptions).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
    <ReportHost />
  </StrictMode>,
)

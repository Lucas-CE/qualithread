// Imported first in main.tsx: this way error capture is in place before the rest of the app is evaluated.
import { installErrorCapture } from './capture.ts'

installErrorCapture()

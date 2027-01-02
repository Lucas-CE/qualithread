// On a touch screen dragging scrolls: this button makes the next drag mark a part of the page or the image.

import { tr } from '../../i18n.ts'

export function TouchMark({ armed, onChange }: { armed: boolean; onChange: (armed: boolean) => void }) {
  return (
    <div className="touch-mark">
      <button className={armed ? 'ghost' : 'primary'} aria-pressed={armed} onClick={() => onChange(!armed)}>
        {armed ? tr('Cancel', 'Cancelar') : tr('Mark a part', 'Marcar una parte')}
      </button>
      {armed && <span>{tr('Drag your finger over what you want to mark.', 'Pasa el dedo sobre lo que quieres marcar.')}</span>}
    </div>
  )
}

// The small "i" beside Collect data (approved canvas): opens a sentence or two
// about what the setting does. One component for Compose, General and the panel.
import { t } from '../i18n/core';

// Functions, not constants: the text is read in the page's language when shown.
export const collectInfoAutomation = (): string => t('data.info.automation');

export const collectInfoGeneral = (): string => t('data.info.general');

export function InfoButton({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={label}
      onClick={onClick}
      style={{
        width: 18, height: 18, boxSizing: 'border-box', borderRadius: '50%', padding: 0, cursor: 'pointer', flex: 'none',
        border: '1px solid var(--ink-60)', background: open ? 'var(--wash)' : 'none',
        color: open ? 'var(--ink)' : 'var(--ink-60)',
        fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: 11, lineHeight: 1,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      }}
    >i</button>
  );
}

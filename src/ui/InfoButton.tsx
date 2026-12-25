// The small "i" beside Collect data (approved canvas): opens a sentence or two
// about what the setting does. One component for Compose, General and the panel.

export const COLLECT_INFO_AUTOMATION = 'Turn this on if the automation should save what it finds into a table, such as posts, listings or prices. The first run learns the page and asks you to confirm the columns. Later runs reuse what it learned instead of asking the model each time. The data stays on this device and can be exported to CSV or Excel.';

export const COLLECT_INFO_GENERAL = 'While this is on, what you ask for is saved into a table, such as posts, listings or prices. The agent finds the repeating items on the page and asks you to confirm the columns. The data stays on this device and can be exported to CSV or Excel.';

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

// Beside the key field when the provider trains on what free keys send it
// (ProviderSpec.billingConfirm, Google): the key is accepted only once the
// user says billing is on for its project. Onboarding and Settings › Keys.
import { t } from '../i18n/core';

export function BillingCheck({ checked, onChange, style }: {
  checked: boolean;
  onChange(checked: boolean): void;
  style?: React.CSSProperties;
}) {
  return (
    <div style={{ background: 'var(--wash)', borderRadius: 'var(--r-ctrl)', padding: '12px 13px', maxWidth: '62ch', ...style }}>
      <div className="lead" style={{ fontSize: 13, marginBottom: 6 }}>{t('keys.billingTitle')}</div>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 10px', fontSize: 13 }}>{t('keys.billingBody')}</p>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {t('keys.billingConfirm')}
      </label>
    </div>
  );
}

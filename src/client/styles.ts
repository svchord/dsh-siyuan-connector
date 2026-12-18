/**
 * Settings card stylesheet, injected once per client lifetime. Every rule is scoped under `.syd-root` and colors,
 * radii, and surfaces ride DSH design tokens so the card follows light and dark themes.
 */
export const STYLES = `
.syd-root {
  --syd-border: var(--dsw-alias-border-l2);
  --syd-border-strong: var(--dsw-alias-border-l3);
  --syd-surface: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2));
  --syd-field: var(--dsw-alias-bg-layer-1);
  --syd-text: var(--dsw-alias-label-primary);
  --syd-muted: var(--dsw-alias-label-secondary);
  --syd-faint: var(--dsw-alias-label-tertiary);
  --syd-accent: var(--dsw-alias-state-business-primary);
  --syd-success: var(--dsw-alias-state-success-primary);
  --syd-danger: var(--dsw-alias-state-error-primary);
  --syd-warn: var(--dsw-alias-state-warn-primary);
  color: var(--syd-text);
  font-size: 13px;
  line-height: 1.5;
}

.syd-root *, .syd-root *::before, .syd-root *::after { box-sizing: border-box; }

.syd-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: 100%;
  max-width: 640px;
  padding: 22px 24px 22px;
  border: 1px solid var(--syd-border);
  border-radius: var(--dsw-radius-lg);
  background: var(--syd-surface);
}

.syd-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: -22px -24px 0;
  padding: 0 24px;
  border-bottom: 1px solid var(--syd-border);
}

.syd-tab {
  position: relative;
  margin-bottom: -1px;
  padding: 11px 12px 10px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--syd-muted);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  cursor: pointer;
  transition: color 120ms ease, background 120ms ease;
}

.syd-tab:first-child { padding-left: 0; }

.syd-tab:hover {
  color: var(--syd-text);
  background: color-mix(in srgb, var(--syd-text) 4%, transparent);
}

.syd-tab[aria-selected='true'] {
  color: var(--syd-text);
  border-bottom-color: var(--syd-accent);
}

.syd-tab:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--syd-accent) 45%, transparent);
  outline-offset: -2px;
  border-radius: 6px 6px 0 0;
}

.syd-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.syd-mark {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 11px;
  color: var(--syd-accent);
  background: color-mix(in srgb, var(--syd-accent) 11%, transparent);
  border: 1px solid color-mix(in srgb, var(--syd-accent) 20%, transparent);
}

.syd-heading {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1 1 auto;
}

.syd-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 22px;
  letter-spacing: 0.1px;
  color: var(--syd-text);
}

.syd-subtitle {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--syd-muted);
}

.syd-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.syd-tab-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.syd-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.syd-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  border: 1px solid var(--syd-border);
  border-radius: var(--dsw-radius-md);
  background: var(--syd-field);
}

.syd-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 2px 8px;
  min-height: 20px;
}

.syd-label {
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  color: var(--syd-text);
}

.syd-hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--syd-muted);
}

.syd-root .syd-checkbox {
  font-size: 13px;
  line-height: 20px;
}

.syd-root .syd-input {
  display: flex;
  width: 100%;
  height: 36px;
  gap: 6px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: var(--syd-field);
  transition: border-color 120ms ease, box-shadow 120ms ease;
}

.syd-root .syd-input:hover:not(:focus-within) {
  border-color: color-mix(in srgb, var(--syd-text) 22%, var(--dsw-alias-border-l4));
}

.syd-root .syd-input:focus-within {
  border-color: var(--syd-accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--syd-accent) 14%, transparent);
}

.syd-root .syd-input input {
  font-size: 14px;
  line-height: 22px;
  color: var(--syd-text);
}

.syd-root .syd-input input::placeholder { color: var(--syd-faint); }

.syd-root .syd-input.syd-mono input {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 12.5px;
  letter-spacing: -0.1px;
}

.syd-root .syd-input.syd-invalid {
  border-color: var(--syd-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--syd-danger) 12%, transparent);
}

.syd-root .syd-input .syd-input-icon {
  display: inline-flex;
  align-items: center;
  color: var(--syd-faint);
}

.syd-segment-row { display: flex; align-items: center; }

.syd-feedback {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 11px;
  border-radius: var(--dsw-radius-md);
  border: 1px solid transparent;
  font-size: 12.5px;
  line-height: 1.5;
  animation: syd-rise 160ms ease-out;
}

.syd-feedback-icon { flex: 0 0 auto; display: inline-flex; margin-top: 1px; }

.syd-feedback-body {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  flex-direction: column;
  gap: 8px;
}

.syd-feedback-text { min-width: 0; }

.syd-diagnostic {
  padding-top: 8px;
  border-top: 1px solid color-mix(in srgb, var(--syd-danger) 20%, transparent);
}

.syd-diagnostic-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.syd-diagnostic-title {
  color: var(--syd-muted);
  font-size: 11.5px;
  font-weight: 500;
}

.syd-copy-button {
  flex: 0 0 auto;
  padding: 2px 8px;
  border: 1px solid var(--syd-border);
  border-radius: var(--dsw-radius-sm);
  background: var(--syd-field);
  color: var(--syd-text);
  font-size: 11.5px;
  line-height: 1.5;
  cursor: pointer;
}

.syd-copy-button:hover { border-color: color-mix(in srgb, var(--syd-text) 28%, var(--syd-border)); }

.syd-diagnostic-log {
  margin: 6px 0 0;
  padding: 8px 10px;
  max-height: 180px;
  overflow: auto;
  border: 1px solid var(--syd-border);
  border-radius: var(--dsw-radius-sm);
  background: var(--syd-field);
  color: var(--syd-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
}

.syd-feedback[data-tone='success'] {
  color: var(--syd-success);
  background: color-mix(in srgb, var(--syd-success) 9%, transparent);
  border-color: color-mix(in srgb, var(--syd-success) 22%, transparent);
}

.syd-feedback[data-tone='error'] {
  color: var(--syd-danger);
  background: color-mix(in srgb, var(--syd-danger) 8%, transparent);
  border-color: color-mix(in srgb, var(--syd-danger) 22%, transparent);
}

.syd-note {
  margin: 0;
  padding: 8px 11px;
  border-radius: var(--dsw-radius-md);
  font-size: 12px;
  line-height: 1.5;
  color: var(--syd-warn);
  background: color-mix(in srgb, var(--syd-warn) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--syd-warn) 22%, transparent);
}

.syd-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--syd-border);
}

.syd-actions .syd-spacer { flex: 1 1 auto; }

.syd-root .syd-action-button {
  border-radius: var(--dsw-radius-md);
  font-size: 13px;
}

.syd-root .syd-save-button { min-width: 80px; }

.syd-state-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  max-width: 640px;
  padding: 14px 16px;
  border: 1px solid var(--syd-border);
  border-radius: var(--dsw-radius-lg);
  background: var(--syd-surface);
}

.syd-state-card[role='status'] { align-items: center; }

.syd-state-card[role='alert'] .syd-mark {
  color: var(--syd-warn);
  background: color-mix(in srgb, var(--syd-warn) 10%, transparent);
  border-color: transparent;
}

.syd-state-card .syd-state-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1 1 auto;
  min-width: 0;
}

.syd-state-title { margin: 0; font-size: 13px; font-weight: 500; line-height: 20px; color: var(--syd-text); }

.syd-spin { animation: syd-spin 900ms linear infinite; flex: none; color: var(--syd-faint); }

@keyframes syd-spin { to { transform: rotate(360deg); } }

@keyframes syd-rise {
  from { opacity: 0; transform: translateY(-3px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  .syd-spin, .syd-feedback { animation: none; }
  .syd-root .syd-input { transition: none; }
}

@media (max-width: 520px) {
  .syd-card { padding: 18px; }
  .syd-tabs { margin: -18px -18px 0; padding: 0 18px; }
  .syd-actions .syd-spacer { display: none; }
  .syd-actions .syd-save-button { margin-left: auto; }
  .syd-state-card { padding: 12px 14px; }
}
`
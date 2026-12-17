/**
 * SiYuan connection settings card: rendered on the plugin bundle page (`plugins.bundle.config`). MCP URL and tool
 * loading edits persist to the volatile config namespace; the API token is write-only and stored in DSH's credential
 * store. "Test connection" probes SiYuan through the Host plugin's fetch route.
 */
import { useId, useSyncExternalStore } from 'react'
import {
  Button,
  Checkbox,
  IconApiOutlineRegular,
  IconCheckCircleFillRegular,
  IconCordisPluginOutlineRegular,
  IconLinkOutlineRegular,
  IconLoadingOutlineRegular,
  IconRefreshOutlineRegular,
  IconWarningTriangleOutlineRegular,
  Input,
  SegmentedControl,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { Translate } from '@deepseek-ai/dsh-client-locale/client'
import { DEFAULT_URL, MAX_TOKEN_LENGTH, type ToolLoading } from '../shared.ts'
import { isDirty, type SettingsController } from './controller.ts'

/** Props the plugin page passes to the registered settings card. */
export interface SettingsCardProps {
  /** Locale reader bound to the `siyuanConnection` dictionary namespace. */
  t: Translate
  /** Injected controller shared by every render of the card. */
  controller: SettingsController
  /** Slot view; `plugins.bundle.config` renders only `page`. */
  view?: string
}

/**
 * Render the SiYuan connection settings card.
 * @param props - locale reader and injected controller.
 * @returns the settings card, or its loading/unavailable state.
 */
export function SettingsCard({ t, controller }: SettingsCardProps) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const titleId = useId()
  const urlId = useId()
  const urlHintId = useId()
  const tokenId = useId()
  const tokenHintId = useId()
  const loadingId = useId()
  const loadingHintId = useId()

  if (state.phase === 'loading') {
    return (
      <div className="syd-root">
        <div className="syd-state-card" role="status" aria-live="polite">
          <IconLoadingOutlineRegular size={18} className="syd-spin" />
          <div className="syd-state-body">
            <p className="syd-state-title">{t('loading')}</p>
          </div>
        </div>
      </div>
    )
  }

  if (state.phase === 'unavailable') {
    return (
      <div className="syd-root">
        <div className="syd-state-card" role="alert">
          <span className="syd-mark" aria-hidden="true"><IconWarningTriangleOutlineRegular size={18} /></span>
          <div className="syd-state-body">
            <p className="syd-state-title">{t('unavailable')}</p>
            <p className="syd-hint">{t('unavailableHint')}</p>
          </div>
          <Button variant="outline" size="sm" icon={<IconRefreshOutlineRegular size={13} />} onClick={controller.retry}>
            {t('retry')}
          </Button>
        </div>
      </div>
    )
  }

  const dirty = isDirty(state)
  const busy = state.busy !== null
  const editable = state.writable && !busy
  const feedback = state.feedback
  const urlInvalid = feedback?.tone === 'error' && feedback.key === 'invalidURL'
  const tokenInvalid = feedback?.tone === 'error'
    && (feedback.key === 'invalidToken' || feedback.key === 'changedURL')
  const readOnly = !state.writable || !state.tokenWritable

  return (
    <div className="syd-root">
      <section className="syd-card" aria-labelledby={titleId}>
        <header className="syd-header">
          <span className="syd-mark" aria-hidden="true"><IconCordisPluginOutlineRegular size={19} /></span>
          <div className="syd-heading">
            <div className="syd-title-row">
              <h3 id={titleId} className="syd-title">{t('title')}</h3>
            </div>
            <p className="syd-subtitle">{t('subtitle')}</p>
          </div>
          <span className="syd-status">
            {state.tokenConfigured
              ? <Tag tone="success">{t('tokenConfigured')}</Tag>
              : <Tag tone="neutral">{t('tokenNotSet')}</Tag>}
          </span>
        </header>

        <form
          className="syd-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (dirty && editable) void controller.save()
          }}
        >
          <div className="syd-field">
            <div className="syd-label-row">
              <label className="syd-label" htmlFor={urlId}>{t('url')}</label>
            </div>
            <Input
              id={urlId}
              className={`syd-input syd-mono${urlInvalid ? ' syd-invalid' : ''}`}
              type="url"
              inputMode="url"
              spellCheck={false}
              autoComplete="off"
              placeholder={DEFAULT_URL}
              value={state.draftUrl}
              disabled={!editable}
              aria-invalid={urlInvalid ? true : undefined}
              aria-describedby={urlHintId}
              icon={<span className="syd-input-icon"><IconLinkOutlineRegular size={15} /></span>}
              onChange={(event) => { controller.setUrl(event.target.value) }}
            />
            <p className="syd-hint" id={urlHintId}>{t('urlHint')}</p>
          </div>

          <div className="syd-field">
            <div className="syd-label-row">
              <label className="syd-label" htmlFor={tokenId}>{t('token')}</label>
            </div>
            <Input
              id={tokenId}
              className={`syd-input syd-mono${tokenInvalid ? ' syd-invalid' : ''}`}
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              maxLength={MAX_TOKEN_LENGTH}
              placeholder={state.tokenConfigured ? t('savedToken') : t('tokenPlaceholder')}
              value={state.tokenInput}
              disabled={!editable || state.removeToken}
              aria-invalid={tokenInvalid ? true : undefined}
              aria-describedby={tokenHintId}
              icon={<span className="syd-input-icon"><IconApiOutlineRegular size={15} /></span>}
              onChange={(event) => { controller.setToken(event.target.value) }}
            />
            <p className="syd-hint" id={tokenHintId}>{t('tokenHint')}</p>
            {state.tokenConfigured
              ? (
                <Checkbox
                  className="syd-checkbox"
                  checked={state.removeToken}
                  disabled={!editable}
                  label={t('remove')}
                  onChange={(next) => { controller.setRemoveToken(next) }}
                />
              )
              : null}
          </div>

          <div className="syd-field">
            <span className="syd-label">{t('toolLoading')}</span>
            <div className="syd-segment-row">
              <SegmentedControl<ToolLoading>
                id={loadingId}
                value={state.draftToolLoading}
                label={t('toolLoading')}
                disabled={!editable}
                options={[
                  { value: 'on-demand', label: t('onDemand') },
                  { value: 'eager', label: t('eager') },
                ]}
                onChange={(next) => { controller.setToolLoading(next) }}
              />
            </div>
            <p className="syd-hint syd-segment-hint" id={loadingHintId}>
              {state.draftToolLoading === 'eager' ? t('eagerHint') : t('onDemandHint')}
            </p>
          </div>

          {feedback !== null
            ? (
              <div
                className="syd-feedback"
                data-tone={feedback.tone}
                role={feedback.tone === 'error' ? 'alert' : 'status'}
                aria-live={feedback.tone === 'error' ? 'assertive' : 'polite'}
              >
                <span className="syd-feedback-icon" aria-hidden="true">
                  {feedback.tone === 'success'
                    ? <IconCheckCircleFillRegular size={16} />
                    : <IconWarningTriangleOutlineRegular size={16} />}
                </span>
                <span>{t(feedback.key, feedback.params)}</span>
              </div>
            )
            : null}

          {readOnly ? <p className="syd-note" role="note">{t('readOnly')}</p> : null}

          <div className="syd-actions">
            <Button
              className="syd-action-button"
              variant="outline"
              size="md"
              disabled={!state.writable || busy}
              onClick={() => { void controller.test() }}
            >
              {state.busy === 'testing' ? t('testing') : t('test')}
            </Button>
            <Button
              className="syd-action-button"
              variant="ghost"
              size="md"
              disabled={!editable || !dirty}
              onClick={controller.discard}
            >
              {t('discard')}
            </Button>
            <span className="syd-spacer" />
            <Button
              className="syd-action-button syd-save-button"
              variant="primary"
              size="md"
              type="submit"
              disabled={!editable || !dirty}
            >
              {state.busy === 'saving' ? t('saving') : t('save')}
            </Button>
          </div>
        </form>
      </section>
    </div>
  )
}
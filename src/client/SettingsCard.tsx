/**
 * Settings card for SiYuan: two independent tabs rendered on the plugin bundle page (`plugins.bundle.config`).
 * The connection tab owns the MCP URL, flow-control mode, API token, and its own test/save/feedback state. The
 * developer tools tab owns `siyuan-devtools` stdio registration settings, test connection, and its own
 * test/save/feedback state. The tabs share only the namespace snapshot and do not validate or surface each
 * other's errors.
 */
import { useEffect, useId, useState, useSyncExternalStore } from 'react'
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
import {
  isConnectionDirty,
  isDevtoolsDirty,
  type Feedback,
  type SettingsController,
} from './controller.ts'

/** Props the plugin page passes to the registered settings card. */
export interface SettingsCardProps {
  /** Locale reader bound to the `siyuanConnection` dictionary namespace. */
  t: Translate
  /** Injected controller shared by every render of the card. */
  controller: SettingsController
  /** Slot view; `plugins.bundle.config` renders only `page`. */
  view?: string
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText !== undefined) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to the selection-based copy path used when clipboard permission is unavailable.
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    textarea.remove()
    return copied
  } catch {
    return false
  }
}

function FeedbackNote({ feedback, t }: { feedback: Feedback | null; t: Translate }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    setCopyState('idle')
  }, [feedback])
  if (feedback === null) return null
  const detail = feedback.tone === 'error' ? feedback.detail?.trim() ?? '' : ''
  const handleCopy = async (): Promise<void> => {
    if (detail === '') return
    setCopyState((await copyText(detail)) ? 'copied' : 'failed')
  }
  const copyLabel = copyState === 'copied'
    ? t('copied')
    : copyState === 'failed'
      ? t('copyFailed')
      : t('copyDiagnostic')
  return (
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
      <div className="syd-feedback-body">
        <span className="syd-feedback-text">{t(feedback.key, feedback.params)}</span>
        {detail !== '' ? (
          <div className="syd-diagnostic">
            <div className="syd-diagnostic-header">
              <span className="syd-diagnostic-title">{t('diagnostic')}</span>
              <button
                type="button"
                className="syd-copy-button"
                onClick={() => { void handleCopy() }}
              >
                {copyLabel}
              </button>
            </div>
            <pre className="syd-diagnostic-log" tabIndex={0}>{detail}</pre>
          </div>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Render the two-tab SiYuan settings card.
 * @param props - locale reader and injected controller.
 * @returns the settings card, or its loading/unavailable state.
 */
export function SettingsCard({ t, controller }: SettingsCardProps) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const [tab, setTab] = useState<'connection' | 'devtools'>('connection')
  const titleId = useId()
  const urlId = useId()
  const urlHintId = useId()
  const tokenId = useId()
  const tokenHintId = useId()
  const loadingId = useId()
  const loadingHintId = useId()
  const devtoolsLoadingId = useId()
  const devtoolsLoadingHintId = useId()
  const devtoolsEntryId = useId()
  const devtoolsEntryHintId = useId()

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

  const { connection, devtools } = state
  const showingDevtools = tab === 'devtools'
  const connectionDirty = isConnectionDirty(state)
  const devtoolsDirty = isDevtoolsDirty(state)
  const connectionEditable = state.writable && connection.busy === null
  const devtoolsEditable = state.writable && devtools.busy === null
  const connectionFeedback = connection.feedback
  const devtoolsFeedback = devtools.feedback
  const urlInvalid = connectionFeedback?.tone === 'error' && connectionFeedback.key === 'invalidURL'
  const tokenInvalid = connectionFeedback?.tone === 'error'
    && (connectionFeedback.key === 'invalidToken' || connectionFeedback.key === 'changedURL')
  const entryInvalid = devtoolsFeedback?.tone === 'error' && devtoolsFeedback.key === 'invalidEntry'
  const connectionReadOnly = !state.writable || !connection.tokenWritable
  const devtoolsReadOnly = !state.writable

  return (
    <div className="syd-root">
      <section className="syd-card" aria-labelledby={titleId}>
        <div className="syd-tabs" role="tablist" aria-label={t('title')}>
          <button
            type="button"
            id={`${titleId}-tab-connection`}
            role="tab"
            className="syd-tab"
            aria-selected={tab === 'connection'}
            aria-controls={`${titleId}-panel-connection`}
            onClick={() => { setTab('connection') }}
          >
            {t('tabConnection')}
          </button>
          <button
            type="button"
            id={`${titleId}-tab-devtools`}
            role="tab"
            className="syd-tab"
            aria-selected={tab === 'devtools'}
            aria-controls={`${titleId}-panel-devtools`}
            onClick={() => { setTab('devtools') }}
          >
            {t('tabDevtools')}
          </button>
        </div>

        <header className="syd-header">
          <span className="syd-mark" aria-hidden="true"><IconCordisPluginOutlineRegular size={19} /></span>
          <div className="syd-heading">
            <div className="syd-title-row">
              <h3 id={titleId} className="syd-title">
                {showingDevtools ? t('devtoolsTitle') : t('title')}
              </h3>
            </div>
            <p className="syd-subtitle">
              {showingDevtools ? t('devtoolsSubtitle') : t('subtitle')}
            </p>
          </div>
          {!showingDevtools
            ? (
              <span className="syd-status">
                {connection.tokenConfigured
                  ? <Tag tone="success">{t('tokenConfigured')}</Tag>
                  : <Tag tone="neutral">{t('tokenNotSet')}</Tag>}
              </span>
            )
            : null}
        </header>

        <form
          className="syd-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (showingDevtools) {
              if (devtoolsDirty && devtoolsEditable) void controller.saveDevtools()
            } else if (connectionDirty && connectionEditable) {
              void controller.saveConnection()
            }
          }}
        >
          {showingDevtools
            ? (
              <div
                id={`${titleId}-panel-devtools`}
                className="syd-tab-panel"
                role="tabpanel"
                aria-labelledby={`${titleId}-tab-devtools`}
              >
                <div className="syd-field">
                  <Checkbox
                    className="syd-checkbox"
                    checked={devtools.draftEnabled}
                    disabled={!devtoolsEditable}
                    label={t('devtoolsEnabled')}
                    onChange={(next) => { controller.setDevtoolsEnabled(next) }}
                  />
                  <p className="syd-hint">{t('devtoolsHint')}</p>
                </div>

                <div className="syd-field">
                  <span className="syd-label">{t('toolLoading')}</span>
                  <div className="syd-segment-row">
                    <SegmentedControl<ToolLoading>
                      id={devtoolsLoadingId}
                      value={devtools.draftToolLoading}
                      label={t('toolLoading')}
                      disabled={!devtoolsEditable}
                      options={[
                        { value: 'on-demand', label: t('onDemand') },
                        { value: 'eager', label: t('eager') },
                      ]}
                      onChange={(next) => { controller.setDevtoolsToolLoading(next) }}
                    />
                  </div>
                  <p className="syd-hint syd-segment-hint" id={devtoolsLoadingHintId}>
                    {devtools.draftToolLoading === 'eager' ? t('eagerHint') : t('onDemandHint')}
                  </p>
                </div>

                <div className="syd-field">
                  <div className="syd-label-row">
                    <label className="syd-label" htmlFor={devtoolsEntryId}>{t('devtoolsEntry')}</label>
                  </div>
                  <Input
                    id={devtoolsEntryId}
                    className={`syd-input syd-mono${entryInvalid ? ' syd-invalid' : ''}`}
                    type="text"
                    spellCheck={false}
                    autoComplete="off"
                    placeholder=".../dist/bin/siyuan-devtools-mcp.js"
                    value={devtools.draftEntry}
                    disabled={!devtoolsEditable}
                    aria-invalid={entryInvalid ? true : undefined}
                    aria-describedby={devtoolsEntryHintId}
                    onChange={(event) => { controller.setDevtoolsEntry(event.target.value) }}
                  />
                  <p className="syd-hint" id={devtoolsEntryHintId}>{t('devtoolsEntryHint')}</p>
                </div>

                <FeedbackNote feedback={devtoolsFeedback} t={t} />

                {devtoolsReadOnly ? <p className="syd-note" role="note">{t('readOnly')}</p> : null}

                <div className="syd-actions">
                  <Button
                    className="syd-action-button"
                    variant="outline"
                    size="md"
                    disabled={devtools.busy !== null}
                    onClick={() => { void controller.testDevtools() }}
                  >
                    {devtools.busy === 'testing' ? t('testing') : t('test')}
                  </Button>
                  <Button
                    className="syd-action-button"
                    variant="ghost"
                    size="md"
                    disabled={!devtoolsEditable || !devtoolsDirty}
                    onClick={controller.discardDevtools}
                  >
                    {t('discard')}
                  </Button>
                  <span className="syd-spacer" />
                  <Button
                    className="syd-action-button syd-save-button"
                    variant="primary"
                    size="md"
                    type="submit"
                    disabled={!devtoolsEditable || !devtoolsDirty}
                  >
                    {devtools.busy === 'saving' ? t('saving') : t('save')}
                  </Button>
                </div>
              </div>
            )
            : (
              <div
                id={`${titleId}-panel-connection`}
                className="syd-tab-panel"
                role="tabpanel"
                aria-labelledby={`${titleId}-tab-connection`}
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
                    value={connection.draftUrl}
                    disabled={!connectionEditable}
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
                    placeholder={connection.tokenConfigured ? t('savedToken') : t('tokenPlaceholder')}
                    value={connection.tokenInput}
                    disabled={!connectionEditable || connection.removeToken}
                    aria-invalid={tokenInvalid ? true : undefined}
                    aria-describedby={tokenHintId}
                    icon={<span className="syd-input-icon"><IconApiOutlineRegular size={15} /></span>}
                    onChange={(event) => { controller.setToken(event.target.value) }}
                  />
                  <p className="syd-hint" id={tokenHintId}>{t('tokenHint')}</p>
                  {connection.tokenConfigured
                    ? (
                      <Checkbox
                        className="syd-checkbox"
                        checked={connection.removeToken}
                        disabled={!connectionEditable}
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
                      value={connection.draftToolLoading}
                      label={t('toolLoading')}
                      disabled={!connectionEditable}
                      options={[
                        { value: 'on-demand', label: t('onDemand') },
                        { value: 'eager', label: t('eager') },
                      ]}
                      onChange={(next) => { controller.setToolLoading(next) }}
                    />
                  </div>
                  <p className="syd-hint syd-segment-hint" id={loadingHintId}>
                    {connection.draftToolLoading === 'eager' ? t('eagerHint') : t('onDemandHint')}
                  </p>
                </div>

                <FeedbackNote feedback={connectionFeedback} t={t} />

                {connectionReadOnly ? <p className="syd-note" role="note">{t('readOnly')}</p> : null}

                <div className="syd-actions">
                  <Button
                    className="syd-action-button"
                    variant="outline"
                    size="md"
                    disabled={!state.writable || connection.busy !== null}
                    onClick={() => { void controller.testConnection() }}
                  >
                    {connection.busy === 'testing' ? t('testing') : t('test')}
                  </Button>
                  <Button
                    className="syd-action-button"
                    variant="ghost"
                    size="md"
                    disabled={!connectionEditable || !connectionDirty}
                    onClick={controller.discardConnection}
                  >
                    {t('discard')}
                  </Button>
                  <span className="syd-spacer" />
                  <Button
                    className="syd-action-button syd-save-button"
                    variant="primary"
                    size="md"
                    type="submit"
                    disabled={!connectionEditable || !connectionDirty}
                  >
                    {connection.busy === 'saving' ? t('saving') : t('save')}
                  </Button>
                </div>
              </div>
            )}
        </form>
      </section>
    </div>
  )
}
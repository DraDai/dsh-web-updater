window.__ModuleLoader__.load({
  id: '@dradai/dsh-web-updater',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

    const NS = 'dsh-web-updater'
    const STATUS_PATH = '/api/dsh-web-updater/status'
    const CHECK_PATH = '/api/dsh-web-updater/check'
    const UPDATE_PATH = '/api/dsh-web-updater/update'
    const POLL_MS = 1000
    const POLL_TIMEOUT_MS = 180_000

    const dictionaries = {
      zh: {
        checkUpdate: '检查更新',
        updateNow: '去更新',
        checking: '正在检查…',
        upToDate: '已是最新 RC',
        checkFailed: '检查更新失败，请稍后重试',
        confirmTitle: '更新 DSH Web',
        confirmDescription: '将 {from} 更新到 {to}：先停用全部已安装插件，升级完成后逐个重新启用（不兼容的插件保持停用），并重启 DSH Web，当前会话会中断。',
        confirmCancel: '取消',
        confirmOk: '确认更新',
        updating: '正在更新…',
        updateStarted: '已开始更新，完成后页面将自动刷新',
        updateFailed: '更新失败：{reason}',
        updateDone: '已更新到 {to}',
        updateSkipped: '以下插件因版本不兼容已保持停用：{names}',
        statusRunning: '正在更新（{step}）…',
        statusFailed: '上次更新失败：{reason}',
        checkError: '无法获取版本信息',
        updateError: '无法发起更新',
      },
      en: {
        checkUpdate: 'Check for updates',
        updateNow: 'Update now',
        checking: 'Checking…',
        upToDate: 'Already on the latest RC',
        checkFailed: 'Check failed. Please try again.',
        confirmTitle: 'Update DSH Web',
        confirmDescription: 'Update {from} to {to}: all installed plugins will be disabled first, re-enabled one by one after installation (incompatible ones stay disabled), and DSH Web will restart. Active sessions will be interrupted.',
        confirmCancel: 'Cancel',
        confirmOk: 'Update',
        updating: 'Updating…',
        updateStarted: 'Update started. This page will refresh when finished.',
        updateFailed: 'Update failed: {reason}',
        updateDone: 'Updated to {to}',
        updateSkipped: 'Kept disabled (incompatible): {names}',
        statusRunning: 'Updating ({step})…',
        statusFailed: 'Last update failed: {reason}',
        checkError: 'Could not fetch version information',
        updateError: 'Could not start the update',
      },
    }

    const CSS = [
      '.dsh-web-updater-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 0; font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); }',
      '.dsh-web-updater-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }',
      '.dsh-web-updater-version { font-size: 13px; color: var(--dsw-alias-label-secondary); }',
      '.dsh-web-updater-message { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }',
      '.dsh-web-updater-message[data-tone="error"] { color: var(--dsw-alias-state-error-primary, #d33); }',
      '.dsh-web-updater-button { flex: none; height: 32px; padding: 0 14px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }',
      '.dsh-web-updater-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dsh-web-updater-button:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }',
      '.dsh-web-updater-button:disabled { opacity: 0.5; cursor: not-allowed; }',
      '.dsh-web-updater-overlay { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0, 0, 0, 0.45); }',
      '.dsh-web-updater-dialog { width: min(440px, 100%); box-sizing: border-box; padding: 20px 22px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary); box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25); }',
      '.dsh-web-updater-dialogTitle { margin: 0 0 10px; font-size: 16px; line-height: 24px; font-weight: 500; }',
      '.dsh-web-updater-dialogBody { margin: 0 0 18px; font-size: 13px; line-height: 22px; color: var(--dsw-alias-label-secondary); }',
      '.dsh-web-updater-dialogActions { display: flex; justify-content: flex-end; gap: 8px; }',
      '.dsh-web-updater-primary { border: 0.5px solid transparent; background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }',
      '.dsh-web-updater-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }',
    ].join('\n')

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
    const fmt = (text, vars) => String(text ?? '').replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? ''))

    function UpdaterRow({ t }) {
      const [version, setVersion] = useState(null)
      const [available, setAvailable] = useState(null)
      const [checking, setChecking] = useState(false)
      const [updating, setUpdating] = useState(false)
      const [confirming, setConfirming] = useState(false)
      const [message, setMessage] = useState(null)
      const [error, setError] = useState(false)
      const disposed = useRef(false)

      useEffect(() => {
        disposed.current = false
        return () => { disposed.current = true }
      }, [])

      async function fetchStatus() {
        const response = await fetch(STATUS_PATH, { credentials: 'same-origin', cache: 'no-store' })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      }

      async function pollUntilDone() {
        const deadline = Date.now() + POLL_TIMEOUT_MS
        while (!disposed.current && Date.now() < deadline) {
          await sleep(POLL_MS)
          if (disposed.current) return
          try {
            const data = await fetchStatus()
            const state = data.state
            if (state?.status === 'done') {
              window.location.reload()
              return
            }
            if (state?.status === 'failed') {
              setMessage(fmt(t('updateFailed'), { reason: state.reason ?? 'unknown' }))
              setError(true)
              setUpdating(false)
              return
            }
            if (state?.status === 'running') {
              setMessage(fmt(t('statusRunning'), { step: state.step ?? 'updating' }))
              setError(false)
            }
          } catch {}
        }
        if (!disposed.current) {
          setMessage(fmt(t('updateFailed'), { reason: 'timeout' }))
          setError(true)
          setUpdating(false)
        }
      }

      useEffect(() => {
        let active = true
        void (async () => {
          try {
            const data = await fetchStatus()
            if (!active) return
            setVersion(data.version ?? null)
            setAvailable(data.lastCheck?.hasUpdate ? data.lastCheck.latest : null)
            const state = data.state
            if (state?.status === 'running' || data.updateInProgress) {
              setUpdating(true)
              setMessage(fmt(t('statusRunning'), { step: state?.step ?? 'updating' }))
              void pollUntilDone()
            } else if (state?.status === 'failed') {
              setMessage(fmt(t('statusFailed'), { reason: state.reason ?? 'unknown' }))
              setError(true)
            } else if (state?.status === 'done') {
              setMessage(fmt(t('updateDone'), { to: state.to ?? '' }))
              const names = (state.skipped ?? []).map(row => row.name).join(', ')
              if (names) setMessage(prev => `${prev} · ${fmt(t('updateSkipped'), { names })}`)
            }
          } catch {}
        })()
        return () => { active = false }
      }, [])

      async function handleClick() {
        if (checking || updating) return
        if (available) {
          setConfirming(true)
          return
        }
        setChecking(true)
        setError(false)
        setMessage(null)
        try {
          const response = await fetch(CHECK_PATH, { method: 'POST', credentials: 'same-origin', cache: 'no-store' })
          const data = await response.json().catch(() => null)
          if (!response.ok) throw new Error(data?.message ?? `HTTP ${response.status}`)
          setVersion(data.current ?? version)
          setAvailable(data.hasUpdate ? data.latest : null)
          if (!data.hasUpdate) setMessage(t('upToDate'))
        } catch (error) {
          setMessage(t('checkFailed'))
          setError(true)
        } finally {
          setChecking(false)
        }
      }

      async function confirmUpdate() {
        if (updating) return
        setConfirming(false)
        setUpdating(true)
        setError(false)
        setMessage(t('updateStarted'))
        try {
          const response = await fetch(UPDATE_PATH, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ version: available }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok) throw new Error(data?.message ?? `HTTP ${response.status}`)
          void pollUntilDone()
        } catch (error) {
          setMessage(fmt(t('updateFailed'), { reason: error?.message ?? 'unknown' }))
          setError(true)
          setUpdating(false)
        }
      }

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('div', { className: 'dsh-web-updater-row', 'data-dsh-web-updater': '' },
          h('div', { className: 'dsh-web-updater-info' },
            available ? h('span', { className: 'dsh-web-updater-version' }, available) : null,
            message ? h('span', { className: 'dsh-web-updater-message', 'data-tone': error ? 'error' : 'info', role: 'status' }, message) : null,
          ),
          h('button', {
            type: 'button',
            className: 'dsh-web-updater-button',
            disabled: checking || updating,
            onClick: () => { void handleClick() },
          }, checking ? t('checking') : updating ? t('updating') : available ? t('updateNow') : t('checkUpdate')),
        ),
        confirming ? h('div', { className: 'dsh-web-updater-overlay', role: 'presentation', onClick: () => setConfirming(false) },
          h('div', {
            className: 'dsh-web-updater-dialog',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': t('confirmTitle'),
            onClick: (event) => event.stopPropagation(),
          },
            h('h3', { className: 'dsh-web-updater-dialogTitle' }, t('confirmTitle')),
            h('p', { className: 'dsh-web-updater-dialogBody' }, fmt(t('confirmDescription'), { from: version ?? '', to: available ?? '' })),
            h('div', { className: 'dsh-web-updater-dialogActions' },
              h('button', { type: 'button', className: 'dsh-web-updater-button', onClick: () => setConfirming(false) }, t('confirmCancel')),
              h('button', { type: 'button', className: 'dsh-web-updater-button dsh-web-updater-primary', onClick: () => { void confirmUpdate() } }, t('confirmOk')),
            ),
          ),
        ) : null,
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dictionaries), 'dsh-web-updater: dictionaries')
        ctx.slots.inject('settings.general.group.updates.item', () => ctx.slots.register({
          name: 'settings.general.group.updates.item',
          id: 'dsh-web-updater',
          order: 102,
          locale: NS,
        }, UpdaterRow))
      },
    }
  },
})

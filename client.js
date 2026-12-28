window.__ModuleLoader__.load({
  id: '@dradai/dsh-web-updater',
  factory() {

    const NS = 'dsh-web-updater'
    const STATUS_PATH = '/api/dsh-web-updater/status'
    const CHECK_PATH = '/api/dsh-web-updater/check'
    const UPDATE_PATH = '/api/dsh-web-updater/update'
    const POLL_MS = 1000
    const POLL_TIMEOUT_MS = 180_000
    const STYLE_ID = 'dsh-web-updater-style'
    const ACTIONS_ATTR = 'data-dsh-web-updater-actions'
    const OVERLAY_ID = 'dsh-web-updater-confirm'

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
      },
    }

    const CSS = [
      '.dsh-web-updater-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; min-width: 0; flex: 0 1 auto; }',
      '.dsh-web-updater-message { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); max-width: 420px; text-align: right; overflow-wrap: anywhere; }',
      '.dsh-web-updater-message[data-tone="error"] { color: var(--dsw-alias-state-error-primary, #d33); }',
      '.dsh-web-updater-button { flex: none; height: 32px; padding: 0 14px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }',
      '.dsh-web-updater-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dsh-web-updater-button:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }',
      '.dsh-web-updater-button:disabled { opacity: 0.5; cursor: not-allowed; }',
      '.dsh-web-updater-primary { border-color: transparent; background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }',
      '.dsh-web-updater-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }',
      '.dsh-web-updater-overlay { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0, 0, 0, 0.45); }',
      '.dsh-web-updater-dialog { width: min(440px, 100%); box-sizing: border-box; padding: 20px 22px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary); box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25); }',
      '.dsh-web-updater-dialogTitle { margin: 0 0 10px; font-size: 16px; line-height: 24px; font-weight: 500; }',
      '.dsh-web-updater-dialogBody { margin: 0 0 18px; font-size: 13px; line-height: 22px; color: var(--dsw-alias-label-secondary); }',
      '.dsh-web-updater-dialogActions { display: flex; justify-content: flex-end; gap: 8px; }',
    ].join('\n')

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
    const fmt = (text, vars) => String(text ?? '').replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? ''))
    const VERSION_ROW = /^(?:当前版本|Current version)[：:]\s*\d/

    function ensureStyle() {
      if (document.getElementById(STYLE_ID)) return
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.appendChild(style)
    }

    return {
      inject: ['locale'],
      apply(ctx) {
        if (typeof window === 'undefined' || typeof document === 'undefined') return
        ctx.effect(() => ctx.locale.register(NS, dictionaries), 'dsh-web-updater: dictionaries')
        const t = ctx.locale.bind(NS)
        const label = (key) => {
          const value = t(key)
          return value === key ? dictionaries.zh[key] : value
        }

        ctx.effect(() => {
          ensureStyle()
          let disposed = false
          let scanTimer = null
          let row = null
          let ui = null
          let loaded = false
          const state = {
            version: null,
            available: null,
            checking: false,
            updating: false,
            message: null,
            error: false,
          }

          function render() {
            if (!ui) return
            ui.button.textContent = state.checking ? label('checking')
              : state.updating ? label('updating')
              : state.available ? label('updateNow') : label('checkUpdate')
            ui.button.disabled = state.checking || state.updating
            ui.info.textContent = state.message ?? (state.available ? state.available : '')
            ui.info.dataset.tone = state.error ? 'error' : 'info'
          }

          function detach() {
            if (ui?.holder) ui.holder.remove()
            if (row) {
              row.style.removeProperty('display')
              row.style.removeProperty('align-items')
              row.style.removeProperty('justify-content')
              row.style.removeProperty('gap')
            }
            row = null
            ui = null
          }

          function attach(target) {
            const holder = document.createElement('span')
            holder.className = 'dsh-web-updater-actions'
            holder.setAttribute(ACTIONS_ATTR, '')
            const info = document.createElement('span')
            info.className = 'dsh-web-updater-message'
            info.setAttribute('role', 'status')
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'dsh-web-updater-button'
            button.addEventListener('click', (event) => {
              event.preventDefault()
              event.stopPropagation()
              void handleClick()
            })
            holder.append(info, button)
            target.appendChild(holder)
            target.style.display = 'flex'
            target.style.alignItems = 'center'
            target.style.justifyContent = 'space-between'
            target.style.gap = '12px'
            row = target
            ui = { holder, info, button }
            render()
          }

          function removeConfirm() {
            document.getElementById(OVERLAY_ID)?.remove()
          }

          function showConfirm() {
            removeConfirm()
            const overlay = document.createElement('div')
            overlay.id = OVERLAY_ID
            overlay.className = 'dsh-web-updater-overlay'
            overlay.setAttribute('role', 'presentation')
            overlay.addEventListener('click', (event) => {
              if (event.target === overlay) removeConfirm()
            })
            const dialog = document.createElement('div')
            dialog.className = 'dsh-web-updater-dialog'
            dialog.setAttribute('role', 'dialog')
            dialog.setAttribute('aria-modal', 'true')
            dialog.setAttribute('aria-label', label('confirmTitle'))
            const title = document.createElement('h3')
            title.className = 'dsh-web-updater-dialogTitle'
            title.textContent = label('confirmTitle')
            const body = document.createElement('p')
            body.className = 'dsh-web-updater-dialogBody'
            body.textContent = fmt(label('confirmDescription'), { from: state.version ?? '', to: state.available ?? '' })
            const actions = document.createElement('div')
            actions.className = 'dsh-web-updater-dialogActions'
            const cancel = document.createElement('button')
            cancel.type = 'button'
            cancel.className = 'dsh-web-updater-button'
            cancel.textContent = label('confirmCancel')
            cancel.addEventListener('click', removeConfirm)
            const ok = document.createElement('button')
            ok.type = 'button'
            ok.className = 'dsh-web-updater-button dsh-web-updater-primary'
            ok.textContent = label('confirmOk')
            ok.addEventListener('click', () => { removeConfirm(); void confirmUpdate() })
            actions.append(cancel, ok)
            dialog.append(title, body, actions)
            overlay.appendChild(dialog)
            document.body.appendChild(overlay)
          }

          async function fetchStatus() {
            const response = await fetch(STATUS_PATH, { credentials: 'same-origin', cache: 'no-store' })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.json()
          }

          function loadResult(result) {
            if (result?.status !== 'done') return
            state.message = fmt(label('updateDone'), { to: result.to ?? '' })
            const names = (result.skipped ?? []).map(row => row.name).join(', ')
            if (names) state.message = `${state.message} · ${fmt(label('updateSkipped'), { names })}`
            state.error = false
            render()
          }

          async function pollUntilDone() {
            const deadline = Date.now() + POLL_TIMEOUT_MS
            while (!disposed && Date.now() < deadline) {
              await sleep(POLL_MS)
              if (disposed) return
              try {
                const data = await fetchStatus()
                const current = data.state
                if (current?.status === 'done') {
                  window.location.reload()
                  return
                }
                if (current?.status === 'failed') {
                  state.message = fmt(label('updateFailed'), { reason: current.reason ?? 'unknown' })
                  state.error = true
                  state.updating = false
                  render()
                  return
                }
                if (current?.status === 'running') {
                  state.message = fmt(label('statusRunning'), { step: current.step ?? 'updating' })
                  state.error = false
                  render()
                }
              } catch {}
            }
            if (!disposed) {
              state.message = fmt(label('updateFailed'), { reason: 'timeout' })
              state.error = true
              state.updating = false
              render()
            }
          }

          async function loadInitialStatus() {
            if (loaded) return
            loaded = true
            try {
              const data = await fetchStatus()
              if (disposed) return
              state.version = data.version ?? null
              state.available = data.lastCheck?.hasUpdate ? data.lastCheck.latest : null
              if (data.updateInProgress || data.state?.status === 'running') {
                state.updating = true
                state.message = fmt(label('statusRunning'), { step: data.state?.step ?? 'updating' })
                render()
                void pollUntilDone()
              } else if (data.state?.status === 'failed') {
                state.message = fmt(label('statusFailed'), { reason: data.state.reason ?? 'unknown' })
                state.error = true
                render()
              } else {
                loadResult(data.state)
              }
            } catch { loaded = false }
          }

          async function handleClick() {
            if (state.checking || state.updating) return
            if (state.available) {
              showConfirm()
              return
            }
            state.checking = true
            state.error = false
            state.message = null
            render()
            try {
              const response = await fetch(CHECK_PATH, { method: 'POST', credentials: 'same-origin', cache: 'no-store' })
              const data = await response.json().catch(() => null)
              if (!response.ok) throw new Error(data?.message ?? `HTTP ${response.status}`)
              state.version = data.current ?? state.version
              state.available = data.hasUpdate ? data.latest : null
              if (!data.hasUpdate) state.message = label('upToDate')
            } catch {
              state.message = label('checkFailed')
              state.error = true
            } finally {
              state.checking = false
              render()
            }
          }

          async function confirmUpdate() {
            if (state.updating) return
            state.updating = true
            state.error = false
            state.message = label('updateStarted')
            render()
            try {
              const response = await fetch(UPDATE_PATH, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                credentials: 'same-origin',
                cache: 'no-store',
                body: JSON.stringify({ version: state.available }),
              })
              const data = await response.json().catch(() => null)
              if (!response.ok) throw new Error(data?.message ?? `HTTP ${response.status}`)
              void pollUntilDone()
            } catch (error) {
              state.message = fmt(label('updateFailed'), { reason: error?.message ?? 'unknown' })
              state.error = true
              state.updating = false
              render()
            }
          }

          function scan() {
            if (disposed) return
            if (ui && ui.holder.isConnected) return
            if (ui) detach()
            const target = Array.from(document.querySelectorAll('div')).find(el =>
              el.childElementCount === 0 && VERSION_ROW.test(String(el.textContent ?? '').trim()) && el.getClientRects().length > 0
            )
            if (target) {
              attach(target)
              void loadInitialStatus()
            }
          }

          function scheduleScan() {
            if (disposed || scanTimer !== null) return
            scanTimer = setTimeout(() => {
              scanTimer = null
              scan()
            }, 0)
          }

          const observer = new MutationObserver(scheduleScan)
          observer.observe(document.documentElement, { childList: true, subtree: true })
          if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scheduleScan, { once: true })
          scheduleScan()

          return () => {
            disposed = true
            observer.disconnect()
            if (scanTimer !== null) clearTimeout(scanTimer)
            detach()
            removeConfirm()
            document.getElementById(STYLE_ID)?.remove()
          }
        }, 'dsh-web-updater: version row button')
      },
    }
  },
})
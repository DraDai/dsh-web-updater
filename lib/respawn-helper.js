/** Node script executed with -e to respawn a DSH Web process after its parent exits. */
const fs = require('node:fs')
const { spawn } = require('node:child_process')
const pid = Number(process.argv[1])
const [command, ...args] = process.argv.slice(2)
const hasProc = fs.existsSync('/proc')
function exited() {
  if (!hasProc) {
    try { process.kill(pid, 0); return false } catch { return true }
  }
  try {
    const stat = fs.readFileSync('/proc/' + pid + '/stat', 'utf8')
    const end = stat.lastIndexOf(')')
    return end >= 0 && stat.slice(end + 2, end + 3) === 'Z'
  } catch { return true }
}
function wait() {
  if (!exited()) { setTimeout(wait, 200); return }
  const child = spawn(command, args, { env: process.env, stdio: 'inherit' })
  child.on('error', (error) => { console.error('[dsh-web-updater] respawn failed', error); process.exit(1) })
  child.on('exit', (code) => process.exit(code ?? 0))
}
wait()

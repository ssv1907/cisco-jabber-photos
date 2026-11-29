/**
 * @file src/cron.js
 * @copyright 2026 Sergey Sergeev
 * @license Apache-2.0
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { SYNC_INTERVAL_MIN } from './config.js'
import { getUserPhotos, isSyncInProgress } from './ldapSync.js'

const INTERVAL_MS = SYNC_INTERVAL_MIN * 60 * 1000

async function runScheduledSync() {
  const timestamp = new Date().toISOString()

  if (isSyncInProgress()) {
    console.log(`[${timestamp}] ⏳ Scheduled sync skipped: previous sync is still running.`)
    return
  }

  console.log(`[${timestamp}] ⏰ Starting scheduled LDAP photo sync...`)
  const result = await getUserPhotos()

  if (result.ok) {
    console.log(`[${new Date().toISOString()}] ✅ Scheduled sync completed via ${result.server}.`)
  } else {
    console.error(`[${new Date().toISOString()}] ❌ Scheduled sync failed: ${result.error}`)
  }
}

console.log(`🕒 LDAP photo sync scheduler started (interval: every ${SYNC_INTERVAL_MIN} min).`)

// Run initial sync on scheduler startup
await runScheduledSync()

const timer = setInterval(runScheduledSync, INTERVAL_MS)

function shutdown(signal) {
  console.log(`\n🛑 Received ${signal}, stopping scheduler...`)
  clearInterval(timer)
  process.exit(0)
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

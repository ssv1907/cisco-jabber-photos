/**
 * @file src/cron.js
 * @copyright 2026 Sergey Sergeev
 * @license Apache-2.0
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { ENABLE_CRON, SYNC_INTERVAL_MIN } from './config.js'
import { getUserPhotos, isSyncInProgress } from './ldapSync.js'

const INTERVAL_MS = SYNC_INTERVAL_MIN * 60 * 1000
let timer = null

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

export function startScheduler() {
  if (!ENABLE_CRON) {
    console.log('⏸️ LDAP photo sync scheduler is disabled (ENABLE_CRON=false).')
    return
  }

  if (timer) return

  console.log(`🕒 LDAP photo sync scheduler started (interval: every ${SYNC_INTERVAL_MIN} min).`)

  // Trigger initial sync asynchronously without blocking HTTP server startup
  void runScheduledSync()

  timer = setInterval(runScheduledSync, INTERVAL_MS)
}

export function stopScheduler() {
  if (!timer) return
  clearInterval(timer)
  timer = null
  console.log('🛑 LDAP photo sync scheduler stopped.')
}

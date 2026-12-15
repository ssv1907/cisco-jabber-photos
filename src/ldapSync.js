/**
 * @file src/ldapSync.js
 * @copyright 2026 Sergey Sergeev
 * @license Apache-2.0
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import ActiveDirectory from 'activedirectory2'
import fsp from 'fs/promises'
import path from 'path'
import tls from 'tls'
import { fileURLToPath } from 'url'
import PQueue from 'p-queue'
import { performance } from 'perf_hooks'
import { CONNECT_TIMEOUT_MS, LDAP_CERTS, LDAP_CREDENTIALS, LDAP_FILTER, LDAP_SERVERS, MAX_CONCURRENT_WRITES, PHOTO_DIR, PHOTO_ID_ATTR, QUERY_TIMEOUT_MS } from './config.js'

const queue = new PQueue({ concurrency: MAX_CONCURRENT_WRITES })
let isSyncRunning = false

export function isSyncInProgress() {
  return isSyncRunning
}

function pingLdapsServer(host, timeoutMs = CONNECT_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const start = performance.now()
    const socket = tls.connect(
      {
        host,
        port: 636,
        ca: LDAP_CERTS,
        servername: host,
      },
      () => {
        const latency = (performance.now() - start).toFixed(1)
        socket.destroy()
        resolve({ host, latency })
      },
    )

    socket.setTimeout(timeoutMs)

    socket.on('timeout', () => {
      socket.destroy()
      reject(new Error(`${host}: connection timeout exceeded (${timeoutMs} ms)`))
    })

    socket.on('error', (err) => {
      socket.destroy()
      reject(new Error(`${host}: ${err.message}`))
    })
  })
}

async function findFastestServer(servers) {
  if (!servers || servers.length === 0) {
    throw new Error('No environment variables starting with LDP_SERVER were found')
  }

  console.log(`🔎 Checking LDAP servers (${servers.length}): ${servers.join(', ')}...`)

  try {
    const fastest = await Promise.any(servers.map((host) => pingLdapsServer(host)))
    console.log(`⚡ Selected fastest server: ${fastest.host} (latency ${fastest.latency} ms)`)
    return fastest
  } catch (aggErr) {
    const details = aggErr.errors.map((e) => e.message).join('; ')
    throw new Error(`None of the LDAP servers responded. Details: ${details}`)
  }
}

// Extracts the configured identifier attribute ('mail' or 'sAMAccountName') from user object
function getUserIdentifier(user) {
  const rawValue = user?.[PHOTO_ID_ATTR]
  if (Array.isArray(rawValue)) {
    return rawValue.at(0)?.trim() || ''
  }
  return typeof rawValue === 'string' ? rawValue.trim() : ''
}

async function saveUserPhoto(user, totalCount, counters, activeFilenames) {
  const identifier = getUserIdentifier(user)

  if (!identifier) {
    counters.skipped++
    console.log(`✗ Skipped: missing ${PHOTO_ID_ATTR} (DN: ${user.dn})`)
    return
  }

  if (!user.thumbnailPhoto || user.thumbnailPhoto.length < 10) {
    counters.skipped++
    console.log(`✗ Skipped: ${identifier} (missing or corrupted photo)`)
    return
  }

  const fileName = `${identifier.toLowerCase()}.jpeg`
  activeFilenames.add(fileName)

  const filePath = path.join(PHOTO_DIR, fileName)
  const newBuffer = Buffer.isBuffer(user.thumbnailPhoto) ? user.thumbnailPhoto : Buffer.from(user.thumbnailPhoto, 'binary')

  try {
    try {
      const existingBuffer = await fsp.readFile(filePath)
      if (existingBuffer.equals(newBuffer)) {
        counters.unchanged++
        return
      }
    } catch (readErr) {
      if (readErr.code !== 'ENOENT') throw readErr
    }

    await fsp.writeFile(filePath, newBuffer)
    counters.saved++
    const processed = counters.saved + counters.unchanged + counters.errors + counters.skipped
    console.log(`✓ Saved/Updated: ${identifier} (${processed}/${totalCount})`)
  } catch (err) {
    counters.errors++
    console.error(`✗ Failed for ${identifier}: ${err.message}`)
  }
}

async function cleanupStalePhotos(activeFilenames) {
  let deletedCount = 0

  try {
    const files = await fsp.readdir(PHOTO_DIR)
    for (const file of files) {
      if (file.endsWith('.jpeg') && !activeFilenames.has(file)) {
        await fsp.unlink(path.join(PHOTO_DIR, file))
        deletedCount++
        console.log(`🗑️ Removed stale photo: ${file}`)
      }
    }
  } catch (err) {
    console.error('❌ Failed during stale photo cleanup:', err.message)
  }

  return deletedCount
}

export async function getUserPhotos() {
  if (isSyncRunning) {
    return { ok: false, inProgress: true, error: 'Sync is already in progress' }
  }

  isSyncRunning = true
  const counters = { saved: 0, unchanged: 0, errors: 0, skipped: 0, removed: 0, total: 0 }
  const activeFilenames = new Set()

  try {
    const fastest = await findFastestServer(LDAP_SERVERS)

    const config = {
      url: `ldaps://${fastest.host}:636`,
      tlsOptions: { ca: LDAP_CERTS },
      baseDN: LDAP_CREDENTIALS.baseDN,
      bindDN: LDAP_CREDENTIALS.bindDN,
      password: LDAP_CREDENTIALS.password,
      paged: 500,
      // Request the configured identifier attribute alongside thumbnailPhoto
      attributes: { user: [PHOTO_ID_ATTR, 'thumbnailPhoto'] },
      entryParser: (entry, raw, callback) => {
        if (raw.buffers?.thumbnailPhoto) {
          entry.thumbnailPhoto = raw.buffers.thumbnailPhoto
        } else if (raw.thumbnailPhoto) {
          entry.thumbnailPhoto = Buffer.isBuffer(raw.thumbnailPhoto) ? raw.thumbnailPhoto : Buffer.from(raw.thumbnailPhoto, 'binary')
        }
        callback(entry)
      },
    }

    const ad = new ActiveDirectory(config)
    const startTime = performance.now()

    const users = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`LDAP query timeout exceeded (${QUERY_TIMEOUT_MS / 1000} sec)`))
      }, QUERY_TIMEOUT_MS)

      ad.findUsers({ filter: LDAP_FILTER, paged: true }, (err, results) => {
        clearTimeout(timeout)
        if (err) reject(err)
        else resolve(results)
      })
    })

    const durationSec = Number(((performance.now() - startTime) / 1000).toFixed(2))

    if (!users || users.length === 0) {
      const msg = 'No users returned from LDAP — sync and cleanup skipped to preserve existing cache.'
      console.log(`⚠️ ${msg}`)
      return { ok: false, error: msg, server: fastest.host, durationSec, stats: counters }
    }

    counters.total = users.length
    await fsp.mkdir(PHOTO_DIR, { recursive: true })

    await Promise.all(users.map((user) => queue.add(() => saveUserPhoto(user, users.length, counters, activeFilenames))))

    counters.removed = activeFilenames.size > 0 ? await cleanupStalePhotos(activeFilenames) : 0

    console.log(`✅ Done: saved/updated ${counters.saved}, unchanged ${counters.unchanged}, removed ${counters.removed}, skipped ${counters.skipped}, failed ${counters.errors} (total ${counters.total}).`)
    console.log(`✅ Query completed in ${durationSec} sec.`)

    return {
      ok: true,
      server: fastest.host,
      latencyMs: Number(fastest.latency),
      durationSec,
      stats: counters,
    }
  } catch (err) {
    console.error('❌ LDAP Error (existing photos preserved):', err.message)
    return {
      ok: false,
      error: err.message,
      stats: counters,
    }
  } finally {
    isSyncRunning = false
  }
}

if (process.argv.at(1) === fileURLToPath(import.meta.url)) {
  console.log('🚀 Starting LDAP photo sync...')
  const result = await getUserPhotos()
  if (!result.ok) {
    console.error('⛔ Sync aborted due to LDAP unavailability.')
    process.exit(1)
  }
  console.log('✅ Sync finished.')
}

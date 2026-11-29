/**
 * @file src/routes.js
 * @copyright 2026 Sergey Sergeev
 * @license Apache-2.0
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { Router } from 'express'
import { SYNC_TOKEN } from './config.js'
import { getUserPhotos, isSyncInProgress } from './ldapSync.js'
import { deletePhotoFile, listPhotos } from './photoService.js'

const router = Router()

function checkAuth(req, res, next) {
  if (SYNC_TOKEN && req.headers['authorization'] !== `Bearer ${SYNC_TOKEN}`) {
    return res.status(401).json({ error: 'Invalid or missing authorization token' })
  }
  next()
}

router.get('/health', (req, res) => {
  res.json({ status: 'ok', syncing: isSyncInProgress() })
})

router.get('/api/photos', async (req, res) => {
  try {
    const result = await listPhotos({
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search,
    })
    res.json(result)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.delete('/api/photos', checkAuth, async (req, res) => {
  try {
    const deleted = await deletePhotoFile(req.query.filename || '')
    res.json({ deleted })
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message })
  }
})

router.post('/sync', checkAuth, async (req, res) => {
  if (isSyncInProgress()) {
    return res.status(409).json({ ok: false, error: 'Sync is already in progress' })
  }

  const result = await getUserPhotos()
  const statusCode = result.inProgress ? 409 : result.ok ? 200 : 502
  res.status(statusCode).json(result)
})

export default router

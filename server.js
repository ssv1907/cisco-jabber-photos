/**
 * @file server.js
 * @copyright 2026 Sergey Sergeev
 * @license Apache-2.0
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express'
import rateLimit from 'express-rate-limit'
import fs from 'fs'
import { DEFAULT_AVATAR, PHOTO_DIR, PORT, PUBLIC_DIR } from './src/config.js'
import { startScheduler, stopScheduler } from './src/cron.js'
import { ensurePhotoDir } from './src/photoService.js'
import routes from './src/routes.js'

ensurePhotoDir()

const app = express()

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
})

app.use(limiter)

// Normalize photo URLs to lowercase
app.use('/photos', (req, res, next) => {
  req.url = req.url.toLowerCase()
  next()
})

// Serve user photos
app.use(
  '/photos',
  express.static(PHOTO_DIR, {
    maxAge: '1h',
    etag: true,
    fallthrough: true,
  }),
)

// Fallback placeholder when a user photo is missing
app.use('/photos', (req, res) => {
  if (fs.existsSync(DEFAULT_AVATAR)) {
    res.set('Cache-Control', 'public, max-age=300')
    return res.sendFile(DEFAULT_AVATAR)
  }
  res.status(404).json({ error: 'Photo not found and fallback avatar is missing' })
})

// Serve frontend UI assets (index.html, style.css, app.js)
app.use(express.static(PUBLIC_DIR))

// Mount API and sync routes
app.use(routes)

const server = app.listen(PORT, () => {
  console.log(`🌐 Photo server is running at http://localhost:${PORT}/`)
  startScheduler()
})

function shutdown(signal) {
  console.log(`\n🛑 Received ${signal}, shutting down...`)
  stopScheduler()
  server.close(() => {
    console.log('👋 HTTP server closed.')
    process.exit(0)
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

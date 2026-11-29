/**
 * @file src/photoService.js
 * @copyright 2026 Sergey Sergeev
 * @license Apache-2.0
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs'
import fsp from 'fs/promises'
import path from 'path'
import { ALLOWED_EXTENSIONS, PHOTO_DIR } from './config.js'

/**
 * Ensures the photos directory exists on startup
 */
export function ensurePhotoDir() {
  if (!fs.existsSync(PHOTO_DIR)) {
    fs.mkdirSync(PHOTO_DIR, { recursive: true })
  }
}

/**
 * Returns paginated, filtered, and predictive-ranked photo filenames
 */
export async function listPhotos({ page = 1, limit = 50, search = '' }) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50))
  const normalizedSearch = String(search).toLowerCase().trim()

  const entries = await fsp.readdir(PHOTO_DIR, { withFileTypes: true })
  let files = entries.filter((entry) => entry.isFile() && ALLOWED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())).map((entry) => entry.name)

  if (normalizedSearch) {
    const startsWithMatches = []
    const containsMatches = []

    for (const file of files) {
      const lower = file.toLowerCase()
      if (lower.startsWith(normalizedSearch)) {
        startsWithMatches.push(file)
      } else if (lower.includes(normalizedSearch)) {
        containsMatches.push(file)
      }
    }

    startsWithMatches.sort((a, b) => a.localeCompare(b))
    containsMatches.sort((a, b) => a.localeCompare(b))
    files = [...startsWithMatches, ...containsMatches]
  } else {
    files.sort((a, b) => a.localeCompare(b))
  }

  const total = files.length
  const totalPages = Math.max(1, Math.ceil(total / safeLimit))
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages)
  const offset = (safePage - 1) * safeLimit

  return {
    items: files.slice(offset, offset + safeLimit),
    suggestions: normalizedSearch ? files.slice(0, 10) : [],
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages,
    },
  }
}

/**
 * Safely deletes a single photo file by exact filename
 */
export async function deletePhotoFile(rawFilename) {
  const normalized = String(rawFilename).toLowerCase().trim()
  const filename = path.basename(normalized)

  if (!filename || filename !== normalized) {
    const err = new Error('Invalid filename parameter')
    err.statusCode = 400
    throw err
  }

  if (!ALLOWED_EXTENSIONS.has(path.extname(filename))) {
    const err = new Error('Unsupported file extension')
    err.statusCode = 400
    throw err
  }

  const filePath = path.join(PHOTO_DIR, filename)

  try {
    await fsp.unlink(filePath)
    return filename
  } catch (err) {
    if (err.code === 'ENOENT') {
      const notFoundErr = new Error('Photo file not found')
      notFoundErr.statusCode = 404
      throw notFoundErr
    }
    throw err
  }
}

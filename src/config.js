/**
 * @file src/config.js
 * @copyright 2026 Sergey Sergeev
 * @license Apache-2.0
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs'
import path from 'path'

// Native .env loading (Node.js v20.12+)
try {
  process.loadEnvFile()
} catch {
  // Ignore if .env file is absent and variables are provided via OS environment
}

export const PORT = process.env.PORT || 3000
export const SYNC_TOKEN = process.env.SYNC_TOKEN || ''
export const SYNC_INTERVAL_MIN = Math.max(1, Number(process.env.SYNC_INTERVAL_MIN) || 60)

export const ROOT_DIR = process.cwd()
export const PHOTO_DIR = path.join(ROOT_DIR, 'photos')
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public')
export const DEFAULT_AVATAR = path.join(PUBLIC_DIR, 'noPhotoUser.jpeg')
export const CERT_DIR = process.env.CERT_DIR || path.join(ROOT_DIR, 'certs')

export const ALLOWED_EXTENSIONS = new Set(['.jpeg', '.jpg', '.png', '.webp'])

export const MAX_CONCURRENT_WRITES = 10
export const CONNECT_TIMEOUT_MS = 5000
export const QUERY_TIMEOUT_MS = 30000

export const LDAP_FILTER = '(&(!(userAccountControl:1.2.840.113556.1.4.803:=2))(telephoneNumber=*)(mail=*)(thumbnailPhoto=*))'

export const LDAP_SERVERS = Object.entries(process.env)
  .filter(([key, value]) => key.startsWith('LDP_SERVER') && value?.trim())
  .map(([, value]) => value.trim())

export const LDAP_CERTS = fs.existsSync(CERT_DIR)
  ? fs
      .readdirSync(CERT_DIR)
      .filter((file) => file.endsWith('.pem'))
      .map((file) => fs.readFileSync(path.join(CERT_DIR, file)))
  : []

export const LDAP_CREDENTIALS = {
  baseDN: process.env.LDP_BASE_DN,
  bindDN: process.env.LDP_BIND,
  password: process.env.LDP_PASSWORD,
}

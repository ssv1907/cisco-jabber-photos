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
export const ENABLE_CRON = !['false', '0'].includes((process.env.ENABLE_CRON || 'true').trim().toLowerCase())
export const SYNC_INTERVAL_MIN = Math.max(1, Number(process.env.SYNC_INTERVAL_MIN) || 60)

// Attribute used for photo filenames: 'mail' or 'sAMAccountName'
const ALLOWED_ID_ATTRS = ['mail', 'sAMAccountName']
const rawIdAttr = (process.env.PHOTO_ID_ATTR || 'mail').trim()

if (!ALLOWED_ID_ATTRS.includes(rawIdAttr)) {
  throw new Error(`Invalid PHOTO_ID_ATTR="${rawIdAttr}". Allowed values: ${ALLOWED_ID_ATTRS.join(', ')}`)
}

export const PHOTO_ID_ATTR = rawIdAttr

// Attribute used for user phone number: 'telephoneNumber' or 'ipPhone'
const ALLOWED_PHONE_ATTRS = ['telephoneNumber', 'ipPhone']
const rawPhoneAttr = (process.env.PHONE_ATTR || 'telephoneNumber').trim()

if (!ALLOWED_PHONE_ATTRS.includes(rawPhoneAttr)) {
  throw new Error(`Invalid PHONE_ATTR="${rawPhoneAttr}". Allowed values: ${ALLOWED_PHONE_ATTRS.join(', ')}`)
}

export const PHONE_ATTR = rawPhoneAttr

export const ROOT_DIR = process.cwd()
export const PHOTO_DIR = path.join(ROOT_DIR, 'photos')
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public')
export const DEFAULT_AVATAR = path.join(PUBLIC_DIR, 'noPhotoUser.jpeg')
export const SYSTEM_CA_PATH = (process.env.SYSTEM_CA_PATH || '/etc/ssl/certs/ca-certificates.crt').trim()

export const ALLOWED_EXTENSIONS = new Set(['.jpeg', '.jpg', '.png', '.webp'])

export const MAX_CONCURRENT_WRITES = 10
export const CONNECT_TIMEOUT_MS = 5000
export const QUERY_TIMEOUT_MS = 30000

// Dynamically require configured phone and identifier attributes in LDAP filter
export const LDAP_FILTER = `(&(!(userAccountControl:1.2.840.113556.1.4.803:=2))(${PHONE_ATTR}=*)(${PHOTO_ID_ATTR}=*)(thumbnailPhoto=*))`

export const LDAP_SERVERS = Object.entries(process.env)
  .filter(([key, value]) => key.startsWith('LDP_SERVER') && value?.trim())
  .map(([, value]) => value.trim())

// Load CA certificates from system CA bundle
export const LDAP_CERTS = SYSTEM_CA_PATH && fs.existsSync(SYSTEM_CA_PATH) ? [fs.readFileSync(SYSTEM_CA_PATH)] : []

export const LDAP_CREDENTIALS = {
  baseDN: process.env.LDP_BASE_DN,
  bindDN: process.env.LDP_BIND,
  password: process.env.LDP_PASSWORD,
}

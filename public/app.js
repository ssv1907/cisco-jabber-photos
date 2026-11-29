/**
 * @file public/app.js
 * @copyright 2026 Sergey Sergeev
 * @license Apache-2.0
 *
 * SPDX-License-Identifier: Apache-2.0
 */

let currentPage = 1
let totalPages = 1
let lastEffectiveLimit = 0
let debounceTimer = null
let resizeTimer = null

const CARD_MIN_WIDTH = 175
const CARD_ESTIMATED_HEIGHT = 198
const GRID_GAP = 14

function calculateAutoLimit() {
  const grid = document.getElementById('grid')
  const pagination = document.getElementById('pagination')
  const footer = document.querySelector('.footer')

  const gridWidth = grid.clientWidth || Math.min(window.innerWidth - 48, 1752)
  const columns = Math.max(1, Math.floor((gridWidth + GRID_GAP) / (CARD_MIN_WIDTH + GRID_GAP)))

  const gridTop = grid.getBoundingClientRect().top
  const paginationHeight = (pagination?.offsetHeight || 36) + 48
  const footerHeight = footer?.offsetHeight || 52
  const availableHeight = window.innerHeight - gridTop - paginationHeight - footerHeight

  const rows = Math.max(1, Math.floor((availableHeight + GRID_GAP) / (CARD_ESTIMATED_HEIGHT + GRID_GAP)))
  return Math.max(columns, columns * rows)
}

function getEffectiveLimit() {
  const mode = document.getElementById('limitSelect').value
  if (mode === 'auto') {
    return calculateAutoLimit()
  }
  return Number(mode) || 50
}

function getAuthHeaders() {
  const token = localStorage.getItem('syncToken')
  return token ? { Authorization: 'Bearer ' + token } : {}
}

function showBanner(type, text) {
  const banner = document.getElementById('syncBanner')
  const bannerText = document.getElementById('syncBannerText')
  banner.className = 'banner ' + type
  bannerText.textContent = text
}

function hideBanner() {
  document.getElementById('syncBanner').className = 'banner hidden'
}

function highlightMatch(text, query) {
  if (!query) return document.createTextNode(text)
  const lowerText = text.toLowerCase()
  const idx = lowerText.indexOf(query.toLowerCase())
  if (idx === -1) return document.createTextNode(text)

  const frag = document.createDocumentFragment()
  frag.appendChild(document.createTextNode(text.slice(0, idx)))
  const mark = document.createElement('mark')
  mark.textContent = text.slice(idx, idx + query.length)
  frag.appendChild(mark)
  frag.appendChild(document.createTextNode(text.slice(idx + query.length)))
  return frag
}

async function fetchWithAuth(url, options = {}, promptText = 'Enter SYNC_TOKEN:') {
  let res = await fetch(url, { ...options, headers: getAuthHeaders() })
  if (res.status === 401) {
    const token = prompt(promptText)
    if (!token) return null
    localStorage.setItem('syncToken', token)
    res = await fetch(url, { ...options, headers: getAuthHeaders() })
  }
  return res
}

async function loadPhotos() {
  const search = document.getElementById('search').value.trim()
  const limit = getEffectiveLimit()
  lastEffectiveLimit = limit

  const params = new URLSearchParams({
    page: String(currentPage),
    limit: String(limit),
    search,
  })

  const res = await fetch('/api/photos?' + params.toString())
  const data = await res.json()

  currentPage = data.pagination.page
  totalPages = data.pagination.totalPages

  const datalist = document.getElementById('suggestions')
  datalist.innerHTML = ''
  for (const suggestion of data.suggestions) {
    const opt = document.createElement('option')
    opt.value = suggestion
    datalist.appendChild(opt)
  }

  document.getElementById('counter').textContent = `Files found: ${data.pagination.total} (${limit} per page)`
  document.getElementById('pageInfo').textContent = `Page ${currentPage} of ${totalPages}`
  document.getElementById('prevBtn').disabled = currentPage <= 1
  document.getElementById('nextBtn').disabled = currentPage >= totalPages

  const grid = document.getElementById('grid')
  grid.innerHTML = ''

  for (const filename of data.items) {
    const card = document.createElement('div')
    card.className = 'card'

    const img = document.createElement('img')
    img.src = '/photos/' + encodeURIComponent(filename) + '?t=' + Date.now()
    img.alt = filename
    img.loading = 'lazy'

    const nameEl = document.createElement('div')
    nameEl.className = 'filename'
    nameEl.appendChild(highlightMatch(filename, search))

    const btn = document.createElement('button')
    btn.className = 'btn-del'
    btn.textContent = 'Delete'
    btn.onclick = () => deletePhoto(filename)

    card.append(img, nameEl, btn)
    grid.appendChild(card)
  }
}

async function deletePhoto(filename) {
  if (!confirm('Delete file ' + filename + '?')) return

  const params = new URLSearchParams({ filename })
  const res = await fetchWithAuth('/api/photos?' + params.toString(), { method: 'DELETE' }, 'Enter SYNC_TOKEN to delete:')
  if (!res) return

  if (res.ok) {
    await loadPhotos()
  } else {
    const err = await res.json()
    showBanner('error', 'Delete failed: ' + (err.error || res.statusText))
  }
}

document.getElementById('closeBannerBtn').addEventListener('click', hideBanner)

document.getElementById('search').addEventListener('input', () => {
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    currentPage = 1
    loadPhotos()
  }, 250)
})

document.getElementById('limitSelect').addEventListener('change', () => {
  currentPage = 1
  loadPhotos()
})

window.addEventListener('resize', () => {
  if (document.getElementById('limitSelect').value !== 'auto') return
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => {
    const nextLimit = calculateAutoLimit()
    if (nextLimit !== lastEffectiveLimit) {
      currentPage = 1
      loadPhotos()
    }
  }, 250)
})

document.getElementById('prevBtn').addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage--
    loadPhotos()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
})

document.getElementById('nextBtn').addEventListener('click', () => {
  if (currentPage < totalPages) {
    currentPage++
    loadPhotos()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
})

document.getElementById('syncBtn').addEventListener('click', async () => {
  const syncBtn = document.getElementById('syncBtn')
  const originalLabel = syncBtn.textContent
  syncBtn.disabled = true
  syncBtn.textContent = 'Syncing...'
  hideBanner()

  try {
    const res = await fetchWithAuth('/sync', { method: 'POST' }, 'Enter SYNC_TOKEN to trigger sync:')
    if (!res) return

    const data = await res.json()

    if (res.ok && data.ok) {
      const s = data.stats
      showBanner('success', `Sync completed via ${data.server} in ${data.durationSec}s — ` + `Saved/Updated: ${s.saved}, Unchanged: ${s.unchanged}, Removed: ${s.removed}, Skipped: ${s.skipped}, Errors: ${s.errors} (Total AD users: ${s.total})`)
      await loadPhotos()
    } else {
      showBanner('error', 'Sync failed: ' + (data.error || res.statusText))
    }
  } catch (err) {
    showBanner('error', 'Network error during sync: ' + err.message)
  } finally {
    syncBtn.disabled = false
    syncBtn.textContent = originalLabel
  }
})

loadPhotos()

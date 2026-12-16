/**
 * @file public/app.js
 * @copyright 2026 Sergey Sergeev
 * @license Apache-2.0
 *
 * SPDX-License-Identifier: Apache-2.0
 */

const TOKEN_STORAGE_KEY = 'jb_photos_sync_token'
const THEME_STORAGE_KEY = 'theme'

const state = {
  page: 1,
  totalPages: 1,
  total: 0,
  query: '',
  isSyncing: false,
}

const el = {
  photoCounter: document.getElementById('photoCounter'),
  searchInput: document.getElementById('searchInput'),
  clearSearchBtn: document.getElementById('clearSearchBtn'),
  suggestionsList: document.getElementById('suggestionsList'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  themeIcon: document.getElementById('themeIcon'),
  tokenBtn: document.getElementById('tokenBtn'),
  syncBtn: document.getElementById('syncBtn'),
  syncIcon: document.getElementById('syncIcon'),
  syncBtnText: document.getElementById('syncBtnText'),
  statusBanner: document.getElementById('statusBanner'),
  statusBannerBox: document.getElementById('statusBannerBox'),
  statusBannerIcon: document.getElementById('statusBannerIcon'),
  statusBannerText: document.getElementById('statusBannerText'),
  closeBannerBtn: document.getElementById('closeBannerBtn'),
  mainContainer: document.getElementById('mainContainer'),
  galleryGrid: document.getElementById('galleryGrid'),
  emptyState: document.getElementById('emptyState'),
  emptyStateText: document.getElementById('emptyStateText'),
  paginationNav: document.querySelector('[data-pagination]'),
}

function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || ''
}

function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token.trim())
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
  }
}

function updateThemeIcon() {
  const isDark = document.documentElement.classList.contains('dark')
  el.themeIcon.className = isDark ? 'fa-solid fa-sun text-xs' : 'fa-solid fa-moon text-xs'
}

function toggleTheme() {
  const isDark = document.documentElement.classList.contains('dark')
  if (isDark) {
    document.documentElement.classList.remove('dark')
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
  } else {
    document.documentElement.classList.add('dark')
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
  }
  updateThemeIcon()
}

function showBanner(message, type = 'info') {
  const styles = {
    info: 'bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300',
    success: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300',
    error: 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300',
  }
  const icons = {
    info: 'fa-solid fa-circle-info',
    success: 'fa-solid fa-circle-check',
    error: 'fa-solid fa-triangle-exclamation',
  }

  el.statusBannerBox.className = `px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${styles[type] || styles.info}`
  el.statusBannerIcon.className = icons[type] || icons.info
  el.statusBannerText.textContent = message
  el.statusBanner.classList.remove('hidden')
}

function hideBanner() {
  el.statusBanner.classList.add('hidden')
}

function escapeHtml(str) {
  return String(str).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function highlightMatch(text, query) {
  if (!query) return escapeHtml(text)
  const lowerText = text.toLowerCase()
  const lowerQuery = query.toLowerCase()
  const idx = lowerText.indexOf(lowerQuery)
  if (idx === -1) return escapeHtml(text)

  const before = escapeHtml(text.slice(0, idx))
  const match = escapeHtml(text.slice(idx, idx + query.length))
  const after = escapeHtml(text.slice(idx + query.length))
  return `${before}<mark class="bg-blue-500/20 text-blue-600 dark:text-blue-300 rounded px-0.5 font-semibold">${match}</mark>${after}`
}

function getGridColumns() {
  const w = window.innerWidth
  if (w >= 1280) return 8
  if (w >= 1024) return 6
  if (w >= 768) return 4
  if (w >= 640) return 3
  return 2
}

function calculatePageLimit() {
  const container = el.mainContainer || el.galleryGrid?.parentElement
  if (!container) return 24

  const cols = getGridColumns()
  const gap = window.innerWidth >= 640 ? 12 : 10
  const style = window.getComputedStyle(container)
  const innerWidth = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const innerHeight = container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)

  const cardWidth = (innerWidth - gap * (cols - 1)) / cols
  const cardHeight = cardWidth + 34
  const rows = Math.max(1, Math.floor((innerHeight + gap) / (cardHeight + gap)))

  return Math.max(cols, cols * rows)
}
async function fetchPhotosPage(page = 1, query = '') {
  const limit = calculatePageLimit()
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  })
  if (query.trim()) {
    params.set('search', query.trim())
  }

  const res = await fetch(`/api/photos?${params.toString()}`)
  if (!res.ok) {
    throw new Error(`Failed to fetch photos (${res.status})`)
  }
  return await res.json()
}

function renderCards(items) {
  el.galleryGrid.innerHTML = ''

  if (!items || items.length === 0) {
    el.emptyState.classList.remove('hidden')
    el.emptyStateText.textContent = state.query ? `No photos matching "${state.query}"` : 'No photos available yet'
    return
  }

  el.emptyState.classList.add('hidden')
  const fragment = document.createDocumentFragment()

  for (const filename of items) {
    const label = filename.replace(/\.[^.]+$/, '')
    const photoUrl = `/photos/${encodeURIComponent(filename)}`

    const card = document.createElement('div')
    card.dataset.copyName = label
    card.title = 'Click to copy name'
    card.className = 'group relative flex flex-col rounded-xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 hover:border-blue-500/50 dark:hover:border-blue-500/50 shadow-2xs hover:shadow-md transition-all cursor-pointer'

    card.innerHTML = `
      <div class="relative aspect-square bg-slate-100 dark:bg-slate-800/60 overflow-hidden">
        <img
          src="${photoUrl}"
          alt="${escapeHtml(label)}"
          loading="lazy"
          class="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
        />
        <button
          type="button"
          data-delete-file="${escapeHtml(filename)}"
          title="Delete photo"
          class="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-slate-900/75 hover:bg-rose-600 text-white backdrop-blur-xs opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all cursor-pointer"
        >
          <i class="fa-regular fa-trash-can text-[11px]"></i>
        </button>
      </div>
      <div class="px-2.5 py-2 border-t border-slate-100 dark:border-slate-800/80">
        <p class="text-[11px] font-mono text-slate-700 dark:text-slate-300 group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate transition-colors">
          ${highlightMatch(label, state.query)}
        </p>
      </div>
    `

    fragment.appendChild(card)
  }

  el.galleryGrid.appendChild(fragment)
}

function renderPagination() {
  if (!el.paginationNav) return
  el.paginationNav.innerHTML = ''

  if (state.totalPages <= 1) return

  const createBtn = (labelHtml, targetPage, disabled = false, active = false, isArrow = false) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.innerHTML = labelHtml
    btn.disabled = disabled

    const sizeClass = isArrow ? 'h-8 px-3.5 text-xs' : 'min-w-[34px] h-8 px-2 text-xs'

    if (active) {
      btn.className = `${sizeClass} rounded-lg font-mono font-semibold bg-blue-600 text-white border border-blue-600 shadow-2xs`
    } else {
      btn.className = `${sizeClass} rounded-lg font-mono border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer`
    }

    if (!disabled && !active) {
      btn.addEventListener('click', () => loadGallery(targetPage))
    }
    return btn
  }

  // Left (Previous) button fixed on the left edge
  el.paginationNav.appendChild(createBtn('<i class="fa-solid fa-chevron-left"></i>', state.page - 1, state.page <= 1, false, true))

  // Fixed-width container for page numbers so prev/next buttons never shift
  const pagesBox = document.createElement('div')
  pagesBox.className = 'flex items-center justify-center gap-1 w-[260px]'

  const pages = new Set([1, state.totalPages, state.page - 1, state.page, state.page + 1])
  const sortedPages = [...pages].filter((p) => p >= 1 && p <= state.totalPages).sort((a, b) => a - b)

  let prev = 0
  for (const p of sortedPages) {
    if (prev && p - prev > 1) {
      const dots = document.createElement('span')
      dots.className = 'px-1 text-slate-400 font-mono text-xs select-none'
      dots.textContent = '…'
      pagesBox.appendChild(dots)
    }
    pagesBox.appendChild(createBtn(String(p), p, false, p === state.page, false))
    prev = p
  }

  el.paginationNav.appendChild(pagesBox)

  // Right (Next) button fixed on the right edge
  el.paginationNav.appendChild(createBtn('<i class="fa-solid fa-chevron-right"></i>', state.page + 1, state.page >= state.totalPages, false, true))
}

function renderSuggestions(suggestions, trimmedQuery) {
  if (!trimmedQuery || !Array.isArray(suggestions) || suggestions.length === 0) {
    el.suggestionsList.classList.add('hidden')
    el.suggestionsList.innerHTML = ''
    return
  }

  el.suggestionsList.innerHTML = suggestions
    .map((filename) => {
      const label = filename.replace(/\.[^.]+$/, '')
      return `
        <li>
          <button
            type="button"
            data-suggest-value="${escapeHtml(label)}"
            class="w-full px-3 py-2 text-left font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors cursor-pointer"
          >
            <i class="fa-regular fa-user text-[11px] text-slate-400"></i>
            <span class="truncate">${highlightMatch(label, trimmedQuery)}</span>
          </button>
        </li>
      `
    })
    .join('')

  el.suggestionsList.classList.remove('hidden')
}

async function loadGallery(page = 1, showSuggestions = false) {
  try {
    const data = await fetchPhotosPage(page, state.query)
    const pagination = data.pagination || {}

    state.page = pagination.page || 1
    state.totalPages = pagination.totalPages || 1
    state.total = pagination.total || 0

    el.photoCounter.textContent = `${state.total.toLocaleString()} photo${state.total === 1 ? '' : 's'}`
    renderCards(data.items || [])
    renderPagination()

    if (showSuggestions) {
      renderSuggestions(data.suggestions || [], state.query)
    }
  } catch (err) {
    showBanner(`Error loading gallery: ${err.message}`, 'error')
  }
}
async function authorizedFetch(url, options = {}) {
  let token = getStoredToken()

  if (!token) {
    const entered = window.prompt('Enter SYNC_TOKEN to authorize this action:')
    if (entered === null) return null
    token = entered.trim()
    setStoredToken(token)
  }

  const headers = new Headers(options.headers || {})
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  let res = await fetch(url, { ...options, headers })

  if (res.status === 401 || res.status === 403) {
    const entered = window.prompt('Invalid or missing SYNC_TOKEN. Enter valid token:')
    if (entered === null) return null
    token = entered.trim()
    setStoredToken(token)

    headers.set('Authorization', `Bearer ${token}`)
    res = await fetch(url, { ...options, headers })

    if (res.status === 401 || res.status === 403) {
      setStoredToken('')
      showBanner('Invalid SYNC_TOKEN. Authorization failed.', 'error')
      return null
    }
  }

  return res
}

async function handleSync() {
  if (state.isSyncing) return
  state.isSyncing = true
  el.syncBtn.disabled = true
  el.syncIcon.classList.add('fa-spin')
  el.syncBtnText.textContent = 'Syncing...'

  try {
    const res = await authorizedFetch('/sync', { method: 'POST' })
    if (!res) return

    const data = await res.json()
    if (res.status === 409) {
      showBanner('Synchronization is already in progress.', 'info')
      return
    }

    if (!res.ok || !data.ok) {
      showBanner(`Sync failed: ${data.error || res.statusText}`, 'error')
      return
    }

    const s = data.stats || {}
    showBanner(`Sync completed in ${data.durationSec}s via ${data.server}: saved ${s.saved ?? 0}, unchanged ${s.unchanged ?? 0}, removed ${s.removed ?? 0}, skipped ${s.skipped ?? 0}, failed ${s.errors ?? 0}.`, 'success')
    await loadGallery(1)
  } catch (err) {
    showBanner(`Sync request error: ${err.message}`, 'error')
  } finally {
    state.isSyncing = false
    el.syncBtn.disabled = false
    el.syncIcon.classList.remove('fa-spin')
    el.syncBtnText.textContent = 'Sync'
  }
}

async function handleDelete(filename) {
  if (!window.confirm(`Delete photo "${filename}"?`)) return

  try {
    const params = new URLSearchParams({ filename })
    const res = await authorizedFetch(`/api/photos?${params.toString()}`, {
      method: 'DELETE',
    })
    if (!res) return

    const data = await res.json()
    if (!res.ok || !data.deleted) {
      showBanner(`Delete failed: ${data.error || res.statusText}`, 'error')
      return
    }

    showBanner(`Deleted ${data.deleted}.`, 'success')
    await loadGallery(state.page)
  } catch (err) {
    showBanner(`Delete request error: ${err.message}`, 'error')
  }
}

// Event Listeners
let searchDebounce = null
el.searchInput.addEventListener('input', (e) => {
  const val = e.target.value
  el.clearSearchBtn.classList.toggle('hidden', !val)

  if (!val.trim()) {
    el.suggestionsList.classList.add('hidden')
    el.suggestionsList.innerHTML = ''
  }

  clearTimeout(searchDebounce)
  searchDebounce = setTimeout(() => {
    state.query = val.trim()
    loadGallery(1, Boolean(state.query))
  }, 220)
})

el.searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    el.suggestionsList.classList.add('hidden')
  }
})

el.clearSearchBtn.addEventListener('click', () => {
  el.searchInput.value = ''
  el.clearSearchBtn.classList.add('hidden')
  el.suggestionsList.classList.add('hidden')
  el.suggestionsList.innerHTML = ''
  state.query = ''
  loadGallery(1)
  el.searchInput.focus()
})

el.suggestionsList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-suggest-value]')
  if (!btn) return
  const value = btn.getAttribute('data-suggest-value') || ''
  el.searchInput.value = value
  el.clearSearchBtn.classList.toggle('hidden', !value)
  el.suggestionsList.classList.add('hidden')
  state.query = value
  loadGallery(1)
})

document.addEventListener('click', (e) => {
  if (!el.searchInput.contains(e.target) && !el.suggestionsList.contains(e.target)) {
    el.suggestionsList.classList.add('hidden')
  }
})

el.galleryGrid.addEventListener('click', async (e) => {
  const delBtn = e.target.closest('[data-delete-file]')
  if (delBtn) {
    e.stopPropagation()
    const filename = delBtn.getAttribute('data-delete-file')
    if (filename) await handleDelete(filename)
    return
  }

  const card = e.target.closest('[data-copy-name]')
  if (card) {
    const name = card.getAttribute('data-copy-name') || ''
    try {
      await navigator.clipboard.writeText(name)
      showBanner(`Copied: ${name}`, 'info')
    } catch {
      showBanner(`Name: ${name}`, 'info')
    }
  }
})

el.themeToggleBtn.addEventListener('click', toggleTheme)

el.tokenBtn.addEventListener('click', () => {
  const current = getStoredToken()
  const next = window.prompt('Enter SYNC_TOKEN (leave empty and click OK to clear saved token):', current)
  if (next === null) return
  setStoredToken(next)
  showBanner(next.trim() ? 'SYNC_TOKEN saved in browser storage.' : 'SYNC_TOKEN cleared.', 'info')
})

el.syncBtn.addEventListener('click', handleSync)
el.closeBannerBtn.addEventListener('click', hideBanner)

let resizeDebounce = null
window.addEventListener('resize', () => {
  clearTimeout(resizeDebounce)
  resizeDebounce = setTimeout(() => {
    loadGallery(state.page)
  }, 200)
})

// Initial load
updateThemeIcon()
loadGallery(1)

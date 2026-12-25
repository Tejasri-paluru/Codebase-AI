function resolveApiBase() {
  const raw = (import.meta.env.VITE_API_BASE_URL || '').trim()
  if (!raw) return '/api'
  const cleaned = raw.replace(/\/+$/, '')
  return cleaned.endsWith('/api') ? cleaned : `${cleaned}/api`
}

const API_BASE = resolveApiBase()

class ApiError extends Error {
  constructor(message, status, detail) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`
  const isFormData = options.body instanceof FormData
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) }

  let response
  try {
    response = await fetch(url, {
      ...options,
      headers,
    })
  } catch (networkErr) {
    throw new ApiError(
      'Unable to reach the backend server. If the backend is hosted on a free tier, wait a moment for it to wake up and try again.',
      0,
      networkErr.message,
    )
  }

  let data = null
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    try {
      data = await response.json()
    } catch {
      data = null
    }
  } else {
    const text = await response.text()
    data = text ? { detail: text } : null
  }

  if (!response.ok) {
    const message =
      (data && (data.detail || data.message || data.error)) ||
      `Request failed with status ${response.status}.`
    throw new ApiError(String(message), response.status, data)
  }

  return data
}

export const api = {
  getHealth() {
    return request('/health')
  },

  listRepositories() {
    return request('/repositories')
  },

  getRepository(repoId) {
    return request(`/repositories/${encodeURIComponent(repoId)}`)
  },

  getRepositoryStatus(repoId) {
    return request(`/repositories/${encodeURIComponent(repoId)}/status`)
  },

  uploadZip(file) {
    const formData = new FormData()
    formData.append('file', file)
    return request('/repositories/upload', {
      method: 'POST',
      body: formData,
    })
  },

  ingestGitHub(url, branch = '') {
    const payload = { url: url.trim() }
    if (branch && branch.trim()) {
      payload.branch = branch.trim()
    }
    return request('/repositories/github', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  deleteRepository(repoId) {
    return request(`/repositories/${encodeURIComponent(repoId)}`, {
      method: 'DELETE',
    })
  },

  clearAllRepositories() {
    return request('/repositories', {
      method: 'DELETE',
    })
  },

  getRepositoryFiles(repoId) {
    return request(`/repositories/${encodeURIComponent(repoId)}/files`)
  },

  getFileContent(repoId, filePath) {
    const encoded = encodeURIComponent(filePath)
    return request(`/repositories/${encodeURIComponent(repoId)}/file?path=${encoded}`)
  },

  getInsights(repoId, refresh = false) {
    const query = refresh ? '?refresh=true' : ''
    return request(`/repositories/${encodeURIComponent(repoId)}/insights${query}`)
  },

  askQuestion(repoId, question, history = [], topK = null) {
    const payload = {
      repository_id: repoId,
      question: question.trim(),
      history: history.slice(-6).map((item) => ({
        role: item.role,
        content: item.content,
      })),
    }
    if (topK) {
      payload.top_k = topK
    }
    return request('/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
}

export { ApiError }

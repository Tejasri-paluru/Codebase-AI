import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './services/api'
import { LandingPage } from './pages/LandingPage'
import { WorkspaceLayout } from './layouts/WorkspaceLayout'
import { DashboardPage } from './pages/DashboardPage'
import { AnalyzerPage } from './pages/AnalyzerPage'
import { FileExplorerPage } from './pages/FileExplorerPage'
import { ChatWorkspacePage } from './pages/ChatWorkspacePage'
import { InsightsPage } from './pages/InsightsPage'
import { NotFoundPage } from './pages/NotFoundPage'

const VALID_VIEWS = new Set([
  'landing',
  'dashboard',
  'analyzer',
  'explorer',
  'chat',
  'insights',
])

const ACTIVE_JOB_STATUSES = new Set([
  'queued',
  'extracting',
  'cloning',
  'filtering',
  'chunking',
  'embedding',
  'indexing',
])

const MAX_POLL_FAILURES = 8

function readInitialView() {
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '')
  if (!path) return 'landing'
  if (VALID_VIEWS.has(path)) return path
  return 'notfound'
}

export default function App() {
  const [view, setView] = useState(readInitialView)
  const [health, setHealth] = useState(null)
  const [repositories, setRepositories] = useState([])
  const [activeRepoId, setActiveRepoId] = useState('')
  const [loadingRepos, setLoadingRepos] = useState(false)
  const [repoError, setRepoError] = useState('')
  const [activeJob, setActiveJob] = useState(null)
  const [pollNotice, setPollNotice] = useState('')
  const [lastSubmission, setLastSubmission] = useState(null)
  const [chatHistories, setChatHistories] = useState({})
  const [fileTarget, setFileTarget] = useState(null)

  const pollTimerRef = useRef(null)
  const pollFailuresRef = useRef(0)

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }, [])

  const navigate = useCallback((nextView) => {
    setView(nextView)
    const targetPath = nextView === 'landing' ? '/' : `/${nextView}`
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath)
    }
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  useEffect(() => {
    const onPopState = () => setView(readInitialView())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const fetchHealth = useCallback(async () => {
    try {
      const data = await api.getHealth()
      setHealth(data)
    } catch {
      setHealth({ status: 'offline', gemini_configured: false })
    }
  }, [])

  const fetchRepositories = useCallback(async (silent = false) => {
    if (!silent) setLoadingRepos(true)
    setRepoError('')
    try {
      const res = await api.listRepositories()
      const list = res.repositories || []
      setRepositories(list)
      setActiveRepoId((prev) => {
        if (prev && list.some((r) => r.id === prev)) return prev
        return list.length > 0 ? list[0].id : ''
      })
    } catch (err) {
      setRepoError(err.message || 'Unable to load repositories from backend.')
    } finally {
      if (!silent) setLoadingRepos(false)
    }
  }, [])

  useEffect(() => {
    fetchHealth()
    fetchRepositories()
  }, [fetchHealth, fetchRepositories])

  useEffect(() => {
    if (view !== 'landing') {
      fetchHealth()
    }
  }, [view, fetchHealth])

  // Resilient status polling with progressive backoff for brief wake-ups or restarts
  useEffect(() => {
    stopPolling()
    if (!activeJob || !ACTIVE_JOB_STATUSES.has(activeJob.status)) {
      pollFailuresRef.current = 0
      return
    }

    let cancelled = false
    const jobId = activeJob.id

    const scheduleNext = (delayMs) => {
      if (cancelled) return
      pollTimerRef.current = window.setTimeout(pollOnce, delayMs)
    }

    const pollOnce = async () => {
      if (cancelled) return
      try {
        const status = await api.getRepositoryStatus(jobId)
        if (cancelled) return
        pollFailuresRef.current = 0
        setPollNotice('')
        setActiveJob(status)

        if (status.status === 'ready' || status.status === 'failed') {
          stopPolling()
          await fetchRepositories(true)
          if (status.status === 'ready') {
            setActiveRepoId(status.id)
          }
          return
        }
        scheduleNext(1500)
      } catch (err) {
        if (cancelled) return

        // 404 means the backend restarted and wiped temporary in-progress state
        if (err && err.status === 404) {
          stopPolling()
          setPollNotice('')
          setActiveJob((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'failed',
                  stage: 'Backend restarted during indexing.',
                  error:
                    'The backend restarted and cleared this in-progress indexing job. Click Retry to index the repository again.',
                }
              : null,
          )
          await fetchRepositories(true)
          return
        }

        pollFailuresRef.current += 1
        const attempts = pollFailuresRef.current

        if (attempts < MAX_POLL_FAILURES) {
          const backoffMs = Math.min(5000, 1500 + attempts * 600)
          setPollNotice(
            `Temporarily unable to reach the backend while it wakes up or restarts. Retrying status check (${attempts} of ${MAX_POLL_FAILURES})...`,
          )
          scheduleNext(backoffMs)
          return
        }

        stopPolling()
        setPollNotice('')
        setActiveJob((prev) =>
          prev
            ? {
                ...prev,
                status: 'failed',
                stage: 'Connection lost during indexing.',
                error:
                  'Lost connection to the backend during indexing. The service may have restarted or timed out. Click Retry to try again.',
              }
            : null,
        )
      }
    }

    scheduleNext(1200)

    return () => {
      cancelled = true
      stopPolling()
    }
  }, [activeJob?.id, activeJob?.status, fetchRepositories, stopPolling])

  const handleUploadZip = async (file) => {
    setPollNotice('')
    pollFailuresRef.current = 0
    setLastSubmission({ type: 'zip', file })
    const job = await api.uploadZip(file)
    setActiveJob(job)
    setActiveRepoId(job.id)
    await fetchRepositories(true)
  }

  const handleIngestGitHub = async (url, branch) => {
    setPollNotice('')
    pollFailuresRef.current = 0
    setLastSubmission({ type: 'github', url: url.trim(), branch: (branch || '').trim() })
    const job = await api.ingestGitHub(url, branch)
    setActiveJob(job)
    setActiveRepoId(job.id)
    await fetchRepositories(true)
  }

  const handleRetryLastJob = async () => {
    if (!lastSubmission) return
    if (lastSubmission.type === 'github') {
      await handleIngestGitHub(lastSubmission.url, lastSubmission.branch)
    } else if (lastSubmission.type === 'zip' && lastSubmission.file) {
      await handleUploadZip(lastSubmission.file)
    }
  }

  const handleDeleteRepo = async (repoId) => {
    try {
      await api.deleteRepository(repoId)
      setChatHistories((prev) => {
        const next = { ...prev }
        delete next[repoId]
        return next
      })
      if (activeJob && activeJob.id === repoId) {
        setActiveJob(null)
        setPollNotice('')
      }
      await fetchRepositories(true)
    } catch (err) {
      setRepoError(err.message || 'Could not remove repository.')
    }
  }

  const handleUpdateMessages = useCallback((repoId, nextMessages) => {
    setChatHistories((prev) => ({
      ...prev,
      [repoId]: nextMessages,
    }))
  }, [])

  const handleOpenFileCitation = useCallback(
    (target) => {
      setFileTarget(target)
      navigate('explorer')
    },
    [navigate],
  )

  const activeRepo = repositories.find((r) => r.id === activeRepoId) || null

  if (view === 'notfound') {
    return (
      <NotFoundPage
        onGoHome={() => navigate('landing')}
        onOpenWorkspace={() => navigate('dashboard')}
      />
    )
  }

  if (view === 'landing') {
    return (
      <LandingPage
        onNavigate={navigate}
        onOpenWorkspace={(targetView = 'dashboard') => navigate(targetView)}
      />
    )
  }

  return (
    <WorkspaceLayout
      activeView={view}
      onSelectView={navigate}
      onBackToLanding={() => navigate('landing')}
      repositories={repositories}
      activeRepo={activeRepo}
      onSelectRepo={(id) => setActiveRepoId(id)}
      onDeleteRepo={handleDeleteRepo}
      health={health}
    >
      {view === 'dashboard' && (
        <DashboardPage
          repositories={repositories}
          loading={loadingRepos}
          error={repoError}
          onDismissError={() => setRepoError('')}
          onSelectRepo={(id) => setActiveRepoId(id)}
          onDeleteRepo={handleDeleteRepo}
          onNavigateView={navigate}
        />
      )}

      {view === 'analyzer' && (
        <AnalyzerPage
          onUploadZip={handleUploadZip}
          onIngestGitHub={handleIngestGitHub}
          onRetryJob={lastSubmission ? handleRetryLastJob : null}
          activeJob={activeJob}
          pollNotice={pollNotice}
          onClearJob={() => {
            setActiveJob(null)
            setPollNotice('')
          }}
          onOpenChat={(id) => {
            setActiveRepoId(id)
            navigate('chat')
          }}
          onOpenInsights={(id) => {
            setActiveRepoId(id)
            navigate('insights')
          }}
        />
      )}

      {view === 'explorer' && (
        <FileExplorerPage
          activeRepo={activeRepo}
          initialFileTarget={fileTarget}
          onClearFileTarget={() => setFileTarget(null)}
          onNavigateView={navigate}
        />
      )}

      {view === 'chat' && (
        <ChatWorkspacePage
          activeRepo={activeRepo}
          messages={activeRepo ? chatHistories[activeRepo.id] || [] : []}
          onUpdateMessages={handleUpdateMessages}
          onOpenFileCitation={handleOpenFileCitation}
          onNavigateView={navigate}
          health={health}
        />
      )}

      {view === 'insights' && (
        <InsightsPage
          activeRepo={activeRepo}
          onNavigateView={navigate}
          onOpenFile={handleOpenFileCitation}
        />
      )}
    </WorkspaceLayout>
  )
}

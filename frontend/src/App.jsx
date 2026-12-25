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
  const [chatHistories, setChatHistories] = useState({})
  const [fileTarget, setFileTarget] = useState(null)
  const pollRef = useRef(null)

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

  // Poll active indexing job until ready or failed
  useEffect(() => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current)
      pollRef.current = null
    }
    if (!activeJob || ['ready', 'failed'].includes(activeJob.status)) {
      return
    }

    pollRef.current = window.setInterval(async () => {
      try {
        const status = await api.getRepositoryStatus(activeJob.id)
        setActiveJob(status)
        if (status.status === 'ready' || status.status === 'failed') {
          window.clearInterval(pollRef.current)
          pollRef.current = null
          await fetchRepositories(true)
          if (status.status === 'ready') {
            setActiveRepoId(status.id)
          }
        }
      } catch (err) {
        setActiveJob((prev) =>
          prev ? { ...prev, status: 'failed', error: err.message } : null,
        )
        window.clearInterval(pollRef.current)
        pollRef.current = null
      }
    }, 1000)

    return () => {
      if (pollRef.current) {
        window.clearInterval(pollRef.current)
        pollRef.current = null
      }
    }
  }, [activeJob?.id, activeJob?.status, fetchRepositories])

  const handleUploadZip = async (file) => {
    const job = await api.uploadZip(file)
    setActiveJob(job)
    setActiveRepoId(job.id)
    await fetchRepositories(true)
  }

  const handleIngestGitHub = async (url, branch) => {
    const job = await api.ingestGitHub(url, branch)
    setActiveJob(job)
    setActiveRepoId(job.id)
    await fetchRepositories(true)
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
          activeJob={activeJob}
          onClearJob={() => setActiveJob(null)}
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

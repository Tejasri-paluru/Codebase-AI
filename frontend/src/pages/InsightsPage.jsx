import { useEffect, useState } from 'react'
import {
  ChartBar,
  ArrowsClockwise,
  FolderOpen,
  FileCode,
  Stack,
} from '@phosphor-icons/react'
import { api } from '../services/api'
import { EmptyState } from '../components/EmptyState'
import { ErrorBanner } from '../components/ErrorBanner'
import { InsightsSkeleton } from '../components/Skeletons'
import { MarkdownAnswer } from '../components/MarkdownAnswer'

export function InsightsPage({ activeRepo, onNavigateView, onOpenFile }) {
  const [insights, setInsights] = useState(null)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  const loadInsights = async (refresh = false) => {
    if (!activeRepo || activeRepo.status !== 'ready') return
    if (refresh) setRefreshing(true)
    else setLoading(true)
    setError('')
    try {
      const data = await api.getInsights(activeRepo.id, refresh)
      setInsights(data)
    } catch (err) {
      setError(err.message || 'Could not compute repository insights.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    setInsights(null)
    if (activeRepo && activeRepo.status === 'ready') {
      loadInsights(false)
    }
  }, [activeRepo?.id, activeRepo?.status])

  if (!activeRepo) {
    return (
      <EmptyState
        icon={ChartBar}
        title="No repository selected"
        description="Index a repository to view language breakdowns, file structure stats, and an architecture summary."
        actionLabel="Analyze Your Repository"
        onAction={() => onNavigateView('analyzer')}
      />
    )
  }

  if (activeRepo.status !== 'ready') {
    return (
      <EmptyState
        icon={Stack}
        title="Repository indexing in progress"
        description="Insights are computed from indexed source files once the pipeline finishes."
        actionLabel="View indexing status"
        onAction={() => onNavigateView('analyzer')}
      />
    )
  }

  if (loading) return <InsightsSkeleton />

  const languages = insights?.languages || []
  const maxLangFiles = Math.max(1, ...languages.map((l) => l.file_count))

  return (
    <div className="flex flex-col gap-[24px]">
      <div className="flex flex-wrap items-center justify-between gap-[12px]">
        <div>
          <h1 className="heading-4 hero-title-gradient">Project insights</h1>
          <p className="body-6 text-[#DEC0B7]">
            Statistics measured directly from indexed source files inside {activeRepo.name}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadInsights(true)}
          disabled={refreshing}
          className="btn-secondary button-sm"
        >
          <ArrowsClockwise size={16} weight="regular" />
          <span>{refreshing ? 'Refreshing...' : 'Refresh summary'}</span>
        </button>
      </div>

      <ErrorBanner
        title="Insights error"
        message={error}
        onDismiss={() => setError('')}
      />

      {insights && (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[16px]">
            <article className="glass-card-wine rounded-2xl p-[18px] flex flex-col gap-[4px]">
              <span className="caption-4 text-[#E0C3B9]">Files indexed</span>
              <span className="heading-4 font-mono hero-title-gradient">{insights.file_count}</span>
              <span className="caption-5 text-[#C69C92]">Filtered source files</span>
            </article>
            <article className="glass-card-wine rounded-2xl p-[18px] flex flex-col gap-[4px]">
              <span className="caption-4 text-[#E0C3B9]">Vector chunks</span>
              <span className="heading-4 font-mono hero-title-gradient">{insights.chunk_count}</span>
              <span className="caption-5 text-[#C69C92]">{insights.embedding_model}</span>
            </article>
            <article className="glass-card-wine rounded-2xl p-[18px] flex flex-col gap-[4px]">
              <span className="caption-4 text-[#E0C3B9]">Total lines</span>
              <span className="heading-4 font-mono hero-title-gradient">{insights.total_lines}</span>
              <span className="caption-5 text-[#C69C92]">Non binary text</span>
            </article>
            <article className="glass-card-wine rounded-2xl p-[18px] flex flex-col gap-[4px]">
              <span className="caption-4 text-[#E0C3B9]">Languages detected</span>
              <span className="heading-4 font-mono hero-title-gradient">{languages.length}</span>
              <span className="caption-5 text-[#C69C92]">
                Skipped {insights.skipped_files || 0} excluded files
              </span>
            </article>
          </section>

          <section className="glass-panel rounded-2xl p-[24px] flex flex-col gap-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <h2 className="heading-6 text-[#FFF5EE]">Architecture summary</h2>
              {insights.summary_source && (
                <span className="font-mono caption-5 px-[10px] py-[3px] rounded-md bg-[#FF7A59]/18 border border-[#FFB08E]/32 text-[#FFE4D4]">
                  {insights.summary_source}
                </span>
              )}
            </div>
            <MarkdownAnswer content={insights.architecture_summary || 'No summary available yet.'} />
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
            <section className="glass-card-wine rounded-2xl p-[24px] flex flex-col gap-[16px]">
              <h2 className="title-2 text-[#FFF5EE]">Language breakdown</h2>
              {languages.length === 0 ? (
                <p className="caption-2 text-[#C69C92]">No languages detected.</p>
              ) : (
                <div className="flex flex-col gap-[12px]">
                  {languages.map((lang) => {
                    const pct = Math.max(5, (lang.file_count / maxLangFiles) * 100)
                    return (
                      <div key={lang.language} className="flex flex-col gap-[6px]">
                        <div className="flex items-center justify-between gap-[8px]">
                          <span className="font-mono caption-4 text-[#FFF5EE]">
                            {lang.language}
                          </span>
                          <span className="font-mono caption-5 text-[#DEC0B7]">
                            {lang.file_count} files, {lang.line_count} lines ({lang.percentage}%)
                          </span>
                        </div>
                        <div className="w-full h-[8px] rounded-full bg-[#1A070D] border border-[#FFC4A8]/18 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#FF7A59] via-[#F5AD6B] to-[#FFE4D4] origin-left"
                            style={{ transform: `scaleX(${pct / 100})` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            <section className="glass-card-wine rounded-2xl p-[24px] flex flex-col gap-[16px]">
              <h2 className="title-2 text-[#FFF5EE]">Largest indexed files</h2>
              <div className="flex flex-col gap-[8px]">
                {(insights.largest_files || []).map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() =>
                      onOpenFile({ path: file.path, startLine: 1, endLine: 1 })
                    }
                    className="w-full rounded-xl bg-[#2A0D16]/75 hover:bg-[#FF7A59]/16 border border-[#FFC4A8]/18 hover:border-[#FFB08E]/38 p-[12px] flex items-center justify-between gap-[12px] text-left transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                  >
                    <div className="flex items-center gap-[8px] min-w-0">
                      <FileCode size={16} weight="regular" className="text-[#FFAB88] shrink-0" />
                      <span className="font-mono caption-4 text-[#FFF5EE] truncate">
                        {file.path}
                      </span>
                    </div>
                    <span className="font-mono caption-5 text-[#DEC0B7] shrink-0">
                      {file.line_count} lines
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          {insights.top_directories && insights.top_directories.length > 0 && (
            <section className="glass-panel rounded-2xl p-[24px] flex flex-col gap-[12px]">
              <h2 className="title-2 text-[#FFF5EE]">Top level structure</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-[12px]">
                {insights.top_directories.map((dir) => (
                  <div
                    key={dir.name}
                    className="rounded-xl bg-[#2A0D16]/75 border border-[#FFC4A8]/18 p-[12px] flex items-center justify-between gap-[8px]"
                  >
                    <div className="flex items-center gap-[8px] min-w-0">
                      <FolderOpen size={16} weight="regular" className="text-[#FFAB88] shrink-0" />
                      <span className="font-mono caption-4 text-[#FFF5EE] truncate">
                        {dir.name}
                      </span>
                    </div>
                    <span className="font-mono caption-5 text-[#DEC0B7] shrink-0">
                      {dir.file_count} files
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

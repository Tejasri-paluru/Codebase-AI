import {
  FolderOpen,
  Stack,
  FileCode,
  ChatCircleText,
  UploadSimple,
  ChartBar,
  Trash,
  ArrowRight,
  GitBranch,
  Archive,
} from '@phosphor-icons/react'
import { EmptyState } from '../components/EmptyState'
import { DashboardSkeleton } from '../components/Skeletons'
import { ErrorBanner } from '../components/ErrorBanner'

export function DashboardPage({
  repositories,
  loading,
  error,
  onDismissError,
  onSelectRepo,
  onDeleteRepo,
  onNavigateView,
}) {
  if (loading) return <DashboardSkeleton />

  const totalRepos = repositories.length
  const totalFiles = repositories.reduce((acc, r) => acc + (r.file_count || 0), 0)
  const totalChunks = repositories.reduce((acc, r) => acc + (r.chunk_count || 0), 0)
  const totalLines = repositories.reduce((acc, r) => acc + (r.total_lines || 0), 0)

  const metrics = [
    { label: 'Repositories', value: totalRepos, detail: 'Persisted locally', icon: FolderOpen },
    { label: 'Indexed files', value: totalFiles, detail: 'Filtered source text', icon: FileCode },
    { label: 'Code chunks', value: totalChunks, detail: 'Line accurate windows', icon: Stack },
    { label: 'Source lines', value: totalLines, detail: 'Measured from disk', icon: ChartBar },
  ]

  return (
    <div className="flex flex-col gap-[24px]">
      <ErrorBanner
        title="Could not load repositories"
        message={error}
        onDismiss={onDismissError}
      />

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-[16px]" aria-label="Workspace metrics">
        {metrics.map((metric) => {
          const Icon = metric.icon
          return (
            <article
              key={metric.label}
              className="glass-card-wine rounded-2xl p-[18px] flex flex-col gap-[12px] hover:border-[#FFB08E]/40"
            >
              <div className="flex items-center justify-between gap-[8px]">
                <span className="caption-4 text-[#E0C3B9]">{metric.label}</span>
                <span className="w-[30px] h-[30px] rounded-lg bg-[#FF7A59]/16 border border-[#FF9E7A]/28 flex items-center justify-center">
                  <Icon size={16} weight="regular" className="text-[#FFAB88]" />
                </span>
              </div>
              <p className="heading-4 font-mono hero-title-gradient">{metric.value}</p>
              <p className="caption-5 text-[#C69C92]">{metric.detail}</p>
            </article>
          )
        })}
      </section>

      {repositories.length === 0 ? (
        <EmptyState
          icon={UploadSimple}
          title="No repositories indexed yet"
          description="Upload a source code ZIP archive or connect a public HTTPS GitHub link to build your first local semantic index."
          actionLabel="Analyze Your Repository"
          onAction={() => onNavigateView('analyzer')}
        />
      ) : (
        <section className="glass-panel rounded-2xl p-[16px] sm:p-[24px] flex flex-col gap-[16px]">
          <div className="flex flex-wrap items-center justify-between gap-[12px]">
            <div>
              <h2 className="heading-6 text-[#FFF5EE]">Indexed repositories</h2>
              <p className="caption-2 text-[#DEC0B7]">
                Open any repository to browse files, inspect architecture, or ask grounded questions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateView('analyzer')}
              className="btn-secondary button-sm"
            >
              <UploadSimple size={14} weight="bold" />
              <span>Add repository</span>
            </button>
          </div>

          <div className="flex flex-col gap-[12px]">
            {repositories.map((repo) => (
              <article
                key={repo.id}
                className="rounded-xl bg-[#2A0D16]/75 border border-[#FFC4A8]/18 p-[16px] flex flex-col lg:flex-row lg:items-center justify-between gap-[16px] hover:bg-[#3A1420]/85 hover:border-[#FFB08E]/38 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              >
                <div className="flex items-start gap-[12px] min-w-0">
                  <div className="w-[42px] h-[42px] rounded-xl bg-gradient-to-br from-[#FF7A59]/25 to-[#6B1D2F]/50 border border-[#FFB08E]/30 flex items-center justify-center shrink-0">
                    {repo.source_type === 'github' ? (
                      <GitBranch size={18} weight="regular" className="text-[#FFE4D4]" />
                    ) : (
                      <Archive size={18} weight="regular" className="text-[#FFE4D4]" />
                    )}
                  </div>
                  <div className="min-w-0 flex flex-col gap-[4px]">
                    <div className="flex flex-wrap items-center gap-[8px]">
                      <h3 className="title-3 text-[#FFF5EE] truncate">{repo.name}</h3>
                      <span className="font-mono caption-5 px-[8px] py-[2px] rounded-md bg-[#FF7A59]/18 border border-[#FFB08E]/30 text-[#FFE4D4]">
                        {repo.status}
                      </span>
                    </div>
                    <p className="font-mono caption-5 text-[#DEC0B7] truncate">
                      {repo.file_count || 0} files, {repo.chunk_count || 0} chunks, {repo.total_lines || 0} lines
                    </p>
                    {repo.top_languages && repo.top_languages.length > 0 && (
                      <div className="flex flex-wrap gap-[4px] pt-[2px]">
                        {repo.top_languages.slice(0, 4).map((lang) => (
                          <span
                            key={lang}
                            className="font-mono caption-5 px-[8px] py-[2px] rounded-md bg-[#120509] border border-[#FFC4A8]/20 text-[#F2CFC3]"
                          >
                            {lang}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-[8px] shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRepo(repo.id)
                      onNavigateView('chat')
                    }}
                    className="btn-primary button-sm py-[8px] px-[12px]"
                  >
                    <ChatCircleText size={14} weight="bold" />
                    <span>Ask questions</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRepo(repo.id)
                      onNavigateView('explorer')
                    }}
                    className="btn-secondary button-sm py-[8px] px-[12px]"
                  >
                    <FolderOpen size={14} weight="regular" />
                    <span>Files</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRepo(repo.id)
                      onNavigateView('insights')
                    }}
                    className="btn-secondary button-sm py-[8px] px-[12px]"
                  >
                    <span>Insights</span>
                    <ArrowRight size={14} weight="regular" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRepo(repo.id)}
                    className="p-[8px] rounded-lg bg-[#FFF5EE]/8 hover:bg-[#B83B3B]/35 border border-[#FFC4A8]/20 text-[#FFA894] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                    aria-label={`Delete ${repo.name}`}
                  >
                    <Trash size={16} weight="regular" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

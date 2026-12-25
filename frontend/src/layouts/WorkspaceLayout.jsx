import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  House,
  UploadSimple,
  FolderOpen,
  ChatCircleText,
  ChartBar,
  Code,
  ArrowLeft,
  Trash,
  List,
  X,
  CheckCircle,
  WarningCircle,
} from '@phosphor-icons/react'

const EASE = [0.22, 1, 0.36, 1]

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: House },
  { id: 'analyzer', label: 'Analyzer', icon: UploadSimple },
  { id: 'explorer', label: 'File explorer', icon: FolderOpen },
  { id: 'chat', label: 'AI chat', icon: ChatCircleText },
  { id: 'insights', label: 'Project insights', icon: ChartBar },
]

export function WorkspaceLayout({
  activeView,
  onSelectView,
  onBackToLanding,
  repositories,
  activeRepo,
  onSelectRepo,
  onDeleteRepo,
  health,
  children,
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  const handleNav = (id) => {
    setSidebarOpen(false)
    onSelectView(id)
  }

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between gap-[16px]">
      <div className="flex flex-col gap-[24px]">
        <div className="flex items-center justify-between gap-[8px]">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-[8px] px-[8px] py-[4px] rounded-xl hover:bg-[#FFF5EE]/10 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
          >
            <span className="w-[28px] h-[28px] rounded-lg bg-gradient-to-br from-[#FF7A59] via-[#D95D39] to-[#6B1D2F] border border-[#FFD6C2]/40 flex items-center justify-center shadow-[0_6px_16px_-6px_rgba(255,122,89,0.5)]">
              <Code size={14} weight="bold" className="text-[#FFF9F4]" />
            </span>
            <span className="title-4 text-[#FFF5EE] font-semibold">Codebase AI</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-[8px] rounded-lg bg-[#FFF5EE]/10 border border-[#FFC4A8]/25 text-[#FFF5EE] cursor-pointer"
            aria-label="Close sidebar"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <nav aria-label="Workspace navigation" className="flex flex-col gap-[4px]">
          <span className="caption-4 text-[#C69C92] px-[12px] mb-[4px] uppercase tracking-[0.06em] font-mono">
            Workspace
          </span>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = activeView === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-[12px] px-[12px] py-[9px] rounded-xl title-4 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#FF7A59]/22 to-[#6B1D2F]/35 text-[#FFF9F4] border border-[#FFB08E]/38 shadow-[0_8px_20px_-12px_rgba(255,122,89,0.45)]'
                    : 'text-[#DEC0B7] border border-transparent hover:bg-[#FFF5EE]/8 hover:text-[#FFF5EE]'
                }`}
              >
                <Icon
                  size={18}
                  weight={active ? 'fill' : 'regular'}
                  className={active ? 'text-[#FF9E7A]' : 'text-[#CFA89D]'}
                />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="flex flex-col gap-[8px]">
          <span className="caption-4 text-[#C69C92] px-[12px] uppercase tracking-[0.06em] font-mono">
            Active repository
          </span>
          {repositories.length > 0 ? (
            <div className="flex flex-col gap-[8px]">
              <label htmlFor="repo-switcher" className="sr-only">
                Select indexed repository
              </label>
              <select
                id="repo-switcher"
                value={activeRepo ? activeRepo.id : ''}
                onChange={(e) => onSelectRepo(e.target.value)}
                className="w-full rounded-xl bg-[#2A0D16]/85 border border-[#FFC4A8]/22 px-[12px] py-[9px] body-6 text-[#FFF5EE] focus:outline-none focus:ring-2 focus:ring-[#FF9E7A] cursor-pointer"
              >
                {repositories.map((repo) => (
                  <option key={repo.id} value={repo.id} className="bg-[#240B13] text-[#FFF5EE]">
                    {repo.name}
                  </option>
                ))}
              </select>
              {activeRepo && (
                <div className="rounded-xl bg-[#2A0D16]/75 border border-[#FFC4A8]/18 p-[12px] flex flex-col gap-[8px]">
                  <div className="flex items-center justify-between gap-[8px]">
                    <span className="font-mono caption-5 text-[#DEC0B7] truncate">
                      {activeRepo.source_type === 'github' ? 'GitHub' : 'ZIP upload'}
                    </span>
                    <span className="font-mono caption-5 px-[8px] py-[2px] rounded-md bg-[#FF7A59]/18 border border-[#FFB08E]/30 text-[#FFE4D4]">
                      {activeRepo.status}
                    </span>
                  </div>
                  <p className="font-mono caption-5 text-[#E5C7BD]">
                    {activeRepo.file_count || 0} files, {activeRepo.chunk_count || 0} chunks
                  </p>
                  {!confirmClear ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="inline-flex items-center justify-center gap-[6px] w-full py-[5px] px-[8px] rounded-lg bg-[#FFF5EE]/6 hover:bg-[#FF7A59]/20 border border-[#FFC4A8]/20 caption-4 text-[#FFA894] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                    >
                      <Trash size={14} weight="regular" />
                      <span>Clear repository</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-[8px]">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmClear(false)
                          onDeleteRepo(activeRepo.id)
                        }}
                        className="flex-1 py-[5px] px-[8px] rounded-lg bg-[#B83B3B] border border-[#FF9E88]/40 caption-4 text-[#FFF5EE] cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="flex-1 py-[5px] px-[8px] rounded-lg bg-[#FFF5EE]/10 border border-[#FFC4A8]/25 caption-4 text-[#E5C7BD] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl bg-[#2A0D16]/65 border border-[#FFC4A8]/16 p-[12px]">
              <p className="caption-4 text-[#C69C92]">
                No repositories indexed yet.
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-[8px]">
        <div className="rounded-xl bg-[#2A0D16]/80 border border-[#FFC4A8]/18 p-[12px] flex flex-col gap-[6px]">
          <div className="flex items-center gap-[8px]">
            {health && health.status === 'ok' ? (
              <CheckCircle size={16} weight="fill" className="text-[#C9DFAF] shrink-0" />
            ) : (
              <WarningCircle size={16} weight="fill" className="text-[#F7B977] shrink-0" />
            )}
            <span className="caption-3 text-[#FFF5EE]">
              {health && health.status === 'ok' ? 'Backend connected' : 'Backend offline'}
            </span>
          </div>
          {health && (
            <p className="font-mono caption-5 text-[#DEC0B7] truncate">
              {health.gemini_configured
                ? `Model: ${health.gemini_model}`
                : 'Gemini key missing'}
            </p>
          )}
          {health && health.vector_backend && (
            <p className="font-mono caption-5 text-[#B99188] truncate">
              Index: {health.vector_backend}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onBackToLanding}
          className="btn-ghost button-sm justify-start"
        >
          <ArrowLeft size={16} weight="regular" />
          <span>Back to overview</span>
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen workspace-canvas text-[#FFF5EE] flex relative">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[272px] shrink-0 p-[16px]">
        <div className="sticky top-[16px] h-[calc(100vh-32px)] glass-panel rounded-2xl p-[16px] overflow-y-auto">
          {sidebarContent}
        </div>
      </aside>

      {/* Mobile sidebar drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            className="fixed inset-0 z-50 lg:hidden bg-[#120509]/80 backdrop-blur-md flex"
            onClick={() => setSidebarOpen(false)}
          >
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.4, ease: EASE }}
              className="w-[280px] max-w-[85vw] h-full glass-mobile-drawer border-r border-[#FFC4A8]/20 p-[16px] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {sidebarContent}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main content area */}
      <div className="flex-1 min-w-0 flex flex-col p-[16px] lg:pl-0 gap-[16px]">
        <header className="glass-panel rounded-2xl px-[16px] py-[12px] flex items-center justify-between gap-[12px]">
          <div className="flex items-center gap-[12px] min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-[8px] rounded-xl bg-[#FFF5EE]/10 border border-[#FFC4A8]/25 text-[#FFF5EE] cursor-pointer shrink-0"
              aria-label="Open navigation sidebar"
            >
              <List size={18} weight="bold" />
            </button>
            <div className="min-w-0">
              <p className="title-3 text-[#FFF5EE] truncate">
                {NAV_ITEMS.find((n) => n.id === activeView)?.label || 'Workspace'}
              </p>
              <p className="font-mono caption-5 text-[#DEC0B7] truncate">
                {activeRepo ? activeRepo.name : 'No active repository selected'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-[8px] shrink-0">
            {activeView !== 'analyzer' && (
              <button
                type="button"
                onClick={() => onSelectView('analyzer')}
                className="btn-primary button-sm whitespace-nowrap py-[8px] px-[12px]"
              >
                <UploadSimple size={14} weight="bold" />
                <span className="hidden sm:inline">Analyze Repository</span>
                <span className="sm:hidden">Index</span>
              </button>
            )}
          </div>
        </header>

        <motion.main
          key={activeView}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE }}
          className="flex-1 min-w-0"
        >
          {children}
        </motion.main>
      </div>
    </div>
  )
}

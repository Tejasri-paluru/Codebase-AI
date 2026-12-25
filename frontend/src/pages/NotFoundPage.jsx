import { ArrowLeft, Warning } from '@phosphor-icons/react'

export function NotFoundPage({ onGoHome, onOpenWorkspace }) {
  return (
    <main className="min-h-screen workspace-canvas text-[#FFF5EE] flex items-center justify-center p-[24px]">
      <div className="max-w-[520px] w-full glass-panel rounded-3xl p-[32px] sm:p-[48px] flex flex-col items-start gap-[16px]">
        <div className="w-[48px] h-[48px] rounded-xl bg-gradient-to-br from-[#FF7A59]/30 to-[#6B1D2F]/55 border border-[#FFB08E]/35 flex items-center justify-center">
          <Warning size={24} weight="regular" className="text-[#FFE4D4]" />
        </div>
        <span className="font-mono caption-3 text-[#FF9E7A]">Error 404</span>
        <h1 className="heading-3 hero-title-gradient">Page not found</h1>
        <p className="body-6 text-[#E0C3B9]">
          The route you requested does not exist in Codebase AI. Return to the overview or jump directly into the workspace.
        </p>
        <div className="flex flex-wrap gap-[12px] pt-[8px]">
          <button type="button" onClick={onGoHome} className="btn-primary button-sm">
            <ArrowLeft size={14} weight="bold" />
            <span>Back to overview</span>
          </button>
          <button type="button" onClick={onOpenWorkspace} className="btn-secondary button-sm">
            Open workspace
          </button>
        </div>
      </div>
    </main>
  )
}

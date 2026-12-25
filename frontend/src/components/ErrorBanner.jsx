import { WarningCircle, X } from '@phosphor-icons/react'

export function ErrorBanner({ title = 'Action failed', message, onDismiss }) {
  if (!message) return null
  return (
    <div
      role="alert"
      className="rounded-xl bg-[#42121D]/85 backdrop-blur-md border border-[#FF7A59]/45 p-[12px] flex items-start gap-[12px] shadow-[0_10px_28px_-14px_rgba(255,92,64,0.35)]"
    >
      <WarningCircle
        size={20}
        weight="fill"
        className="text-[#FF8C6B] shrink-0 mt-[2px]"
      />
      <div className="flex-1 min-w-0 flex flex-col gap-[2px]">
        <p className="body-4 text-[#FFF5EE]">{title}</p>
        <p className="body-6 text-[#F5C7BA] break-words">{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="p-[4px] rounded-md text-[#DFC2B8] hover:text-[#FFF5EE] hover:bg-[#FFF5EE]/10 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer shrink-0"
          aria-label="Dismiss error"
        >
          <X size={16} weight="bold" />
        </button>
      )}
    </div>
  )
}

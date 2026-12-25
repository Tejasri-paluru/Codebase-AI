export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
}) {
  return (
    <div className="glass-card-wine rounded-2xl p-[32px] sm:p-[48px] flex flex-col items-center justify-center text-center gap-[16px]">
      {Icon && (
        <div className="w-[52px] h-[52px] rounded-2xl bg-gradient-to-br from-[#FF7A59]/25 to-[#6B1D2F]/50 border border-[#FFB08E]/30 flex items-center justify-center shadow-[0_10px_24px_-10px_rgba(255,122,89,0.4)]">
          <Icon size={24} weight="regular" className="text-[#FFE4D4]" />
        </div>
      )}
      <div className="max-w-[440px] flex flex-col gap-[8px]">
        <h3 className="heading-6 text-[#FFF5EE]">{title}</h3>
        <p className="body-6 text-[#DFC2B8]">{description}</p>
      </div>
      {(actionLabel || secondaryLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-[12px] pt-[8px]">
          {actionLabel && onAction && (
            <button type="button" onClick={onAction} className="btn-primary button-sm">
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondary && (
            <button type="button" onClick={onSecondary} className="btn-secondary button-sm">
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

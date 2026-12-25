export function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-[24px]" aria-label="Loading dashboard">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[16px]">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="glass-card-wine rounded-2xl p-[16px] flex flex-col gap-[12px]"
          >
            <div className="skeleton-block h-[16px] w-[96px] rounded" />
            <div className="skeleton-block h-[32px] w-[64px] rounded" />
            <div className="skeleton-block h-[12px] w-[140px] rounded" />
          </div>
        ))}
      </div>
      <div className="glass-card-wine rounded-2xl p-[24px] flex flex-col gap-[16px]">
        <div className="skeleton-block h-[24px] w-[180px] rounded" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton-block h-[56px] w-full rounded-xl" />
        ))}
      </div>
    </div>
  )
}

export function FileExplorerSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-[16px]" aria-label="Loading files">
      <div className="lg:col-span-4 glass-card-wine rounded-2xl p-[16px] flex flex-col gap-[8px]">
        <div className="skeleton-block h-[36px] w-full rounded-lg mb-[8px]" />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="skeleton-block h-[24px] w-full rounded" />
        ))}
      </div>
      <div className="lg:col-span-8 glass-card-wine rounded-2xl p-[16px] flex flex-col gap-[12px]">
        <div className="skeleton-block h-[24px] w-[240px] rounded" />
        <div className="skeleton-block h-[320px] w-full rounded-xl" />
      </div>
    </div>
  )
}

export function ChatMessageSkeleton() {
  return (
    <div className="glass-card-wine rounded-2xl p-[16px] flex flex-col gap-[12px]" aria-label="Generating grounded answer">
      <div className="flex items-center gap-[8px]">
        <div className="skeleton-block h-[20px] w-[20px] rounded-md" />
        <div className="skeleton-block h-[16px] w-[160px] rounded" />
      </div>
      <div className="skeleton-block h-[16px] w-full rounded" />
      <div className="skeleton-block h-[16px] w-[88%] rounded" />
      <div className="skeleton-block h-[16px] w-[62%] rounded" />
      <div className="flex flex-wrap gap-[8px] pt-[4px]">
        <div className="skeleton-block h-[28px] w-[148px] rounded-lg" />
        <div className="skeleton-block h-[28px] w-[132px] rounded-lg" />
      </div>
    </div>
  )
}

export function InsightsSkeleton() {
  return (
    <div className="flex flex-col gap-[24px]" aria-label="Loading project insights">
      <div className="glass-card-wine rounded-2xl p-[24px] flex flex-col gap-[12px]">
        <div className="skeleton-block h-[24px] w-[220px] rounded" />
        <div className="skeleton-block h-[16px] w-full rounded" />
        <div className="skeleton-block h-[16px] w-[92%] rounded" />
        <div className="skeleton-block h-[16px] w-[76%] rounded" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
        <div className="glass-card-wine rounded-2xl p-[24px] h-[240px] skeleton-block" />
        <div className="glass-card-wine rounded-2xl p-[24px] h-[240px] skeleton-block" />
      </div>
    </div>
  )
}

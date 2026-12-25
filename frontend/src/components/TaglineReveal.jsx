import { useEffect, useMemo, useRef, useState } from 'react'

export function TaglineReveal({ lines, className = '' }) {
  const containerRef = useRef(null)
  const [progress, setProgress] = useState(0)
  const [reducedMotion, setReducedMotion] = useState(false)

  const words = useMemo(() => {
    const list = []
    lines.forEach((line, lineIdx) => {
      line.split(' ').forEach((word) => {
        list.push({ word, lineIdx })
      })
    })
    return list
  }, [lines])

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReducedMotion(media.matches)
    if (media.matches) setProgress(1)
    const onChange = (e) => {
      setReducedMotion(e.matches)
      if (e.matches) setProgress(1)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (reducedMotion) return
    let rafId = null

    const updateProgress = () => {
      rafId = null
      const el = containerRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const viewportHeight = window.innerHeight || 800
      const start = viewportHeight * 0.85
      const end = viewportHeight * 0.3
      const raw = (start - rect.top) / (start - end + rect.height * 0.35)
      setProgress(Math.max(0, Math.min(1, raw)))
    }

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateProgress)
      }
    }

    updateProgress()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (rafId !== null) window.cancelAnimationFrame(rafId)
    }
  }, [reducedMotion])

  let wordCursor = 0
  const total = words.length

  return (
    <div ref={containerRef} className={className}>
      <h2 className="heading-2 hero-heading-responsive max-w-[720px] text-[#FFF7F0]">
        {lines.map((line, lineIdx) => {
          const lineWords = line.split(' ')
          return (
            <span key={lineIdx} className="block">
              {lineWords.map((word, wIdx) => {
                const index = wordCursor++
                const threshold = total > 1 ? index / (total - 1) : 0
                const localProgress = reducedMotion
                  ? 1
                  : Math.max(0, Math.min(1, (progress - threshold * 0.78) / 0.22))
                const opacity = 0.28 + localProgress * 0.72
                return (
                  <span
                    key={`${lineIdx}-${wIdx}`}
                    style={{
                      opacity,
                      transition: 'opacity 320ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    className="inline-block mr-[0.26em] last:mr-0"
                  >
                    {word}
                  </span>
                )
              })}
            </span>
          )
        })}
      </h2>
    </div>
  )
}

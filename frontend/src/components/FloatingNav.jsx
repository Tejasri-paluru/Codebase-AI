import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Code, ArrowRight } from '@phosphor-icons/react'

const EASE = [0.22, 1, 0.36, 1]

export function FloatingNav({
  activeView,
  onNavigate,
  onOpenWorkspace,
  onJumpSection,
}) {
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [menuOpen])

  const navItems = [
    { label: 'Overview', action: () => onJumpSection('overview') },
    { label: 'Features', action: () => onJumpSection('features') },
    { label: 'How it works', action: () => onJumpSection('how-it-works') },
    { label: 'FAQ', action: () => onJumpSection('faq') },
    { label: 'Workspace', action: () => onOpenWorkspace('dashboard') },
  ]

  return (
    <>
      <header className="fixed top-[16px] left-0 right-0 z-50 flex justify-center px-[16px] pointer-events-none">
        <nav
          aria-label="Primary navigation"
          className="pointer-events-auto glass-nav rounded-2xl p-[8px] flex items-center gap-[8px] sm:gap-[12px] max-w-full"
        >
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center gap-[8px] px-[8px] py-[4px] rounded-xl hover:bg-[#FFF5EE]/10 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer shrink-0"
            aria-label="Codebase AI home"
          >
            <span className="w-[28px] h-[28px] rounded-lg bg-gradient-to-br from-[#FF7A59] via-[#D95D39] to-[#6B1D2F] border border-[#FFD6C2]/40 flex items-center justify-center shadow-[0_6px_16px_-6px_rgba(255,122,89,0.55)]">
              <Code size={14} weight="bold" className="text-[#FFF9F4]" />
            </span>
            <span className="title-4 text-[#FFF5EE] whitespace-nowrap font-semibold">
              Codebase AI
            </span>
          </button>

          <div className="hidden md:flex items-center gap-[4px]">
            {navItems.map((item) => {
              const isWorkspace = item.label === 'Workspace' && activeView !== 'landing'
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.action}
                  className={`px-[12px] py-[6px] rounded-xl title-4 whitespace-nowrap transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                    isWorkspace
                      ? 'bg-[#FF7A59]/20 text-[#FFF5EE] border border-[#FFB08E]/35'
                      : 'text-[#E3C6BC] hover:text-[#FFF9F4] hover:bg-[#FFF5EE]/10 border border-transparent'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          <div className="hidden md:flex items-center pl-[4px]">
            <button
              type="button"
              onClick={() => onOpenWorkspace('analyzer')}
              className="btn-primary button-sm whitespace-nowrap py-[8px] px-[14px]"
            >
              <span>Analyze Repository</span>
              <ArrowRight size={14} weight="bold" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="md:hidden w-[36px] h-[36px] rounded-xl bg-[#FFF5EE]/10 border border-[#FFC4A8]/30 flex flex-col items-center justify-center gap-[4px] cursor-pointer relative shrink-0"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation-drawer"
          >
            <span
              className="block w-[16px] h-[2px] bg-[#FFF5EE] rounded-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform: menuOpen
                  ? 'translateY(3px) rotate(45deg)'
                  : 'translateY(0px) rotate(0deg)',
              }}
            />
            <span
              className="block w-[16px] h-[2px] bg-[#FFF5EE] rounded-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform: menuOpen
                  ? 'translateY(-3px) rotate(-45deg)'
                  : 'translateY(0px) rotate(0deg)',
              }}
            />
          </button>
        </nav>
      </header>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            id="mobile-navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: EASE }}
            className="fixed inset-0 z-40 md:hidden glass-mobile-drawer flex flex-col justify-between pt-[96px] px-[24px] pb-[32px]"
          >
            <nav className="flex flex-col gap-[8px]" aria-label="Mobile navigation">
              {navItems.map((item, idx) => (
                <motion.button
                  key={item.label}
                  type="button"
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  transition={{
                    duration: 0.5,
                    delay: Math.min(idx * 0.06, 0.3),
                    ease: EASE,
                  }}
                  onClick={() => {
                    setMenuOpen(false)
                    item.action()
                  }}
                  className="w-full text-left px-[18px] py-[16px] rounded-2xl bg-[#38121E]/80 border border-[#FFC4A8]/20 heading-5 text-[#FFF5EE] hover:bg-[#4A1828] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                >
                  {item.label}
                </motion.button>
              ))}
            </nav>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.5, delay: 0.24, ease: EASE }}
              className="flex flex-col gap-[12px]"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenWorkspace('analyzer')
                }}
                className="btn-primary button-md w-full py-[12px]"
              >
                <span>Analyze Your Repository</span>
                <ArrowRight size={16} weight="bold" />
              </button>
              <p className="caption-4 text-[#DFC2B8] text-center">
                Vector indexes stay local inside your workspace directory.
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

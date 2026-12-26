import { useEffect, useRef, useState } from 'react'
import {
  UploadSimple,
  GitBranch,
  CheckCircle,
  WarningCircle,
  ArrowRight,
  ArrowsClockwise,
  ShieldCheck,
  FileZip,
} from '@phosphor-icons/react'
import { ErrorBanner } from '../components/ErrorBanner'

const MAX_ZIP_MB = 50

export function AnalyzerPage({
  onUploadZip,
  onIngestGitHub,
  onRetryJob,
  activeJob,
  pollNotice = '',
  onClearJob,
  onOpenChat,
  onOpenInsights,
}) {
  const [mode, setMode] = useState('zip')
  const [dragActive, setDragActive] = useState(false)
  const [selectedFile, setSelectedFile] = useState(null)
  const [githubUrl, setGithubUrl] = useState('')
  const [branch, setBranch] = useState('')
  const [localError, setLocalError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const inputRef = useRef(null)

  const jobIsActive =
    activeJob &&
    activeJob.status &&
    !['ready', 'failed'].includes(activeJob.status)

  // Clear the GitHub form only once indexing succeeds; keep URL on failure for easy retry
  useEffect(() => {
    if (activeJob && activeJob.status === 'ready' && activeJob.source_type === 'github') {
      setGithubUrl('')
      setBranch('')
    }
  }, [activeJob?.id, activeJob?.status, activeJob?.source_type])

  const validateZipFile = (file) => {
    if (!file) return 'Select a ZIP archive to continue.'
    if (!file.name.toLowerCase().endsWith('.zip')) {
      return 'Only ZIP source archives are accepted.'
    }
    const sizeMb = file.size / (1024 * 1024)
    if (sizeMb > MAX_ZIP_MB) {
      return `Archive exceeds the ${MAX_ZIP_MB} MB upload limit.`
    }
    if (file.size === 0) {
      return 'The selected archive is empty.'
    }
    return ''
  }

  const handleFilePick = (file) => {
    const err = validateZipFile(file)
    if (err) {
      setLocalError(err)
      setSelectedFile(null)
      return
    }
    setLocalError('')
    setSelectedFile(file)
  }

  const handleSubmitZip = async (e) => {
    e.preventDefault()
    if (submitting || jobIsActive) return
    const err = validateZipFile(selectedFile)
    if (err) {
      setLocalError(err)
      return
    }
    setLocalError('')
    setSubmitting(true)
    try {
      await onUploadZip(selectedFile)
      setSelectedFile(null)
      if (inputRef.current) inputRef.current.value = ''
    } catch (apiErr) {
      setLocalError(apiErr.message || 'Upload failed. Check the backend server and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const validateGithub = (value) => {
    const trimmed = value.trim()
    if (!trimmed) return 'Enter a public GitHub repository URL.'
    let parsed
    try {
      parsed = new URL(trimmed)
    } catch {
      return 'Enter a valid HTTPS URL such as https://github.com/owner/repository.'
    }
    if (parsed.protocol !== 'https:') {
      return 'Only HTTPS GitHub URLs are permitted.'
    }
    if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
      return 'Only public repositories hosted on github.com are supported.'
    }
    if (parsed.username || parsed.password) {
      return 'Credentials in repository URLs are not permitted.'
    }
    const segments = parsed.pathname.split('/').filter(Boolean)
    if (segments.length < 2) {
      return 'URL must include both owner and repository name.'
    }
    return ''
  }

  const handleSubmitGitHub = async (e) => {
    e.preventDefault()
    if (submitting || jobIsActive) return
    const err = validateGithub(githubUrl)
    if (err) {
      setLocalError(err)
      return
    }
    setLocalError('')
    setSubmitting(true)
    try {
      await onIngestGitHub(githubUrl, branch)
    } catch (apiErr) {
      setLocalError(apiErr.message || 'Could not clone repository. Check the URL and backend logs.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRetry = async () => {
    if (!onRetryJob || retrying || submitting || jobIsActive) return
    setLocalError('')
    setRetrying(true)
    try {
      await onRetryJob()
    } catch (apiErr) {
      setLocalError(apiErr.message || 'Retry failed. Wait a moment and try again.')
    } finally {
      setRetrying(false)
    }
  }

  return (
    <div className="flex flex-col gap-[24px] max-w-[920px]">
      <div className="flex flex-col gap-[8px]">
        <h1 className="heading-4 hero-title-gradient">Repository analyzer</h1>
        <p className="body-6 text-[#DEC0B7]">
          Upload a source code archive or connect a public GitHub link. Codebase AI filters out dependencies, binaries, and secrets before generating semantic embeddings.
        </p>
      </div>

      <ErrorBanner
        title="Ingestion validation"
        message={localError}
        onDismiss={() => setLocalError('')}
      />

      {/* Mode switcher */}
      <div
        className="inline-flex p-[4px] rounded-xl bg-[#2A0D16]/85 border border-[#FFC4A8]/20 self-start gap-[4px]"
        role="tablist"
        aria-label="Repository source type"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'zip'}
          onClick={() => {
            setMode('zip')
            setLocalError('')
          }}
          className={`inline-flex items-center gap-[8px] px-[14px] py-[8px] rounded-lg button-sm transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
            mode === 'zip'
              ? 'bg-gradient-to-r from-[#FF7A59]/25 to-[#6B1D2F]/50 text-[#FFF5EE] border border-[#FFB08E]/38'
              : 'text-[#DEC0B7] border border-transparent hover:text-[#FFF5EE]'
          }`}
        >
          <UploadSimple size={16} weight="regular" />
          <span>ZIP upload</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'github'}
          onClick={() => {
            setMode('github')
            setLocalError('')
          }}
          className={`inline-flex items-center gap-[8px] px-[14px] py-[8px] rounded-lg button-sm transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
            mode === 'github'
              ? 'bg-gradient-to-r from-[#FF7A59]/25 to-[#6B1D2F]/50 text-[#FFF5EE] border border-[#FFB08E]/38'
              : 'text-[#DEC0B7] border border-transparent hover:text-[#FFF5EE]'
          }`}
        >
          <GitBranch size={16} weight="regular" />
          <span>Public GitHub URL</span>
        </button>
      </div>

      {mode === 'zip' ? (
        <form
          onSubmit={handleSubmitZip}
          className="glass-card-wine rounded-2xl p-[16px] sm:p-[24px] flex flex-col gap-[16px]"
        >
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragActive(false)
              const dropped = e.dataTransfer.files && e.dataTransfer.files[0]
              handleFilePick(dropped)
            }}
            onClick={() => inputRef.current && inputRef.current.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                inputRef.current && inputRef.current.click()
              }
            }}
            className={`rounded-2xl border border-dashed p-[36px] flex flex-col items-center justify-center text-center gap-[12px] cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              dragActive
                ? 'bg-[#FF7A59]/18 border-[#FF9E7A] shadow-[0_0_32px_rgba(255,122,89,0.25)]'
                : 'bg-[#220911]/75 border-[#FFC4A8]/28 hover:bg-[#32101B]/80 hover:border-[#FFB08E]/50'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => handleFilePick(e.target.files && e.target.files[0])}
            />
            <div className="w-[52px] h-[52px] rounded-2xl bg-gradient-to-br from-[#FF7A59]/30 to-[#6B1D2F]/55 border border-[#FFB08E]/35 flex items-center justify-center shadow-[0_10px_22px_-10px_rgba(255,122,89,0.45)]">
              <FileZip size={26} weight="regular" className="text-[#FFE4D4]" />
            </div>
            {selectedFile ? (
              <div className="flex flex-col gap-[4px]">
                <p className="title-3 text-[#FFF5EE] font-mono break-all">
                  {selectedFile.name}
                </p>
                <p className="caption-4 text-[#FFAB88] font-mono">
                  {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB selected
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-[4px]">
                <p className="title-3 text-[#FFF5EE]">
                  Drop a source code ZIP archive here
                </p>
                <p className="caption-2 text-[#DEC0B7]">
                  Or click to browse from your computer. Maximum size is {MAX_ZIP_MB} MB.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-[12px]">
            <div className="inline-flex items-center gap-[8px] caption-4 text-[#DEC0B7]">
              <ShieldCheck size={16} weight="regular" className="text-[#FF9E7A]" />
              <span>Environment files, secrets, and dependency folders are skipped automatically.</span>
            </div>
            <button
              type="submit"
              disabled={!selectedFile || submitting || jobIsActive}
              className="btn-primary button-md"
            >
              <span>{submitting ? 'Uploading...' : jobIsActive ? 'Indexing...' : 'Start indexing'}</span>
              <ArrowRight size={16} weight="bold" />
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={handleSubmitGitHub}
          className="glass-card-wine rounded-2xl p-[16px] sm:p-[24px] flex flex-col gap-[16px]"
        >
          <div className="flex flex-col gap-[8px]">
            <label htmlFor="github-url" className="title-4 text-[#FFF5EE]">
              Public GitHub repository URL
            </label>
            <input
              id="github-url"
              type="url"
              required
              placeholder="https://github.com/owner/repository"
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              disabled={submitting || jobIsActive}
              className="w-full rounded-xl bg-[#1A070D]/90 border border-[#FFC4A8]/24 px-[14px] py-[12px] font-mono body-6 text-[#FFF5EE] placeholder:text-[#A47972] focus:outline-none focus:ring-2 focus:ring-[#FF9E7A] disabled:opacity-60"
            />
          </div>

          <div className="flex flex-col gap-[8px]">
            <label htmlFor="github-branch" className="title-4 text-[#FFF5EE]">
              Branch name (optional)
            </label>
            <input
              id="github-branch"
              type="text"
              placeholder="Leave blank to use default branch"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              disabled={submitting || jobIsActive}
              className="w-full rounded-xl bg-[#1A070D]/90 border border-[#FFC4A8]/24 px-[14px] py-[12px] font-mono body-6 text-[#FFF5EE] placeholder:text-[#A47972] focus:outline-none focus:ring-2 focus:ring-[#FF9E7A] disabled:opacity-60"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-[12px] pt-[4px]">
            <div className="inline-flex items-center gap-[8px] caption-4 text-[#DEC0B7]">
              <ShieldCheck size={16} weight="regular" className="text-[#FF9E7A]" />
              <span>Uses shallow clone with timeout protection and no credentials.</span>
            </div>
            <button
              type="submit"
              disabled={!githubUrl.trim() || submitting || jobIsActive}
              className="btn-primary button-md"
            >
              <span>{submitting ? 'Cloning...' : jobIsActive ? 'Indexing...' : 'Clone and index'}</span>
              <ArrowRight size={16} weight="bold" />
            </button>
          </div>
        </form>
      )}

      {/* Live indexing status panel */}
      {activeJob && (
        <section
          aria-live="polite"
          className="glass-panel rounded-2xl p-[24px] flex flex-col gap-[16px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-[12px]">
            <div className="flex items-center gap-[12px]">
              {activeJob.status === 'ready' ? (
                <CheckCircle size={24} weight="fill" className="text-[#C9DFAF]" />
              ) : activeJob.status === 'failed' ? (
                <WarningCircle size={24} weight="fill" className="text-[#FF8A65]" />
              ) : (
                <div className="w-[24px] h-[24px] rounded-md skeleton-block" />
              )}
              <div>
                <h2 className="title-2 text-[#FFF5EE]">{activeJob.name}</h2>
                <p className="caption-4 text-[#FFAB88] font-mono">
                  Status: {activeJob.status}
                </p>
              </div>
            </div>
            <span className="font-mono title-3 hero-title-gradient">
              {Math.round(activeJob.progress || 0)}%
            </span>
          </div>

          <div className="w-full h-[10px] rounded-full bg-[#1A070D] border border-[#FFC4A8]/20 overflow-hidden p-[1px]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#FF7A59] via-[#F5AD6B] to-[#FFE4D4] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] origin-left shadow-[0_0_16px_rgba(255,122,89,0.55)]"
              style={{
                transform: `scaleX(${Math.max(0.03, Math.min(1, (activeJob.progress || 0) / 100))})`,
              }}
            />
          </div>

          <p className="body-6 text-[#F5E0D7]">
            {activeJob.stage || 'Preparing repository files...'}
          </p>

          {pollNotice && (
            <div className="rounded-xl bg-[#401815]/85 border border-[#F5AD6B]/40 px-[12px] py-[10px] flex items-start gap-[8px]">
              <WarningCircle size={16} weight="fill" className="text-[#F5AD6B] shrink-0 mt-[2px]" />
              <p className="caption-4 text-[#F3D1B0]">{pollNotice}</p>
            </div>
          )}

          {activeJob.status === 'failed' && activeJob.error && (
            <div className="flex flex-col gap-[12px]">
              <ErrorBanner
                title="Indexing failed"
                message={activeJob.error}
                onDismiss={onClearJob}
              />
              {onRetryJob && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleRetry}
                    disabled={retrying || submitting}
                    className="btn-secondary button-sm"
                  >
                    <ArrowsClockwise size={14} weight="bold" />
                    <span>{retrying ? 'Retrying...' : 'Retry indexing'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {activeJob.status === 'ready' && (
            <div className="flex flex-wrap items-center justify-between gap-[12px] pt-[8px]">
              <p className="font-mono caption-4 text-[#DEC0B7]">
                Indexed {activeJob.file_count || 0} files into {activeJob.chunk_count || 0} searchable chunks.
              </p>
              <div className="flex flex-wrap gap-[8px]">
                <button
                  type="button"
                  onClick={() => onOpenInsights(activeJob.id)}
                  className="btn-secondary button-sm"
                >
                  View insights
                </button>
                <button
                  type="button"
                  onClick={() => onOpenChat(activeJob.id)}
                  className="btn-primary button-sm"
                >
                  <span>Ask questions</span>
                  <ArrowRight size={14} weight="bold" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

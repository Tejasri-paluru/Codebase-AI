import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  PaperPlaneTilt,
  FileCode,
  ArrowSquareOut,
  ChatCircleText,
  Trash,
  WarningCircle,
  Stack,
  Code,
} from '@phosphor-icons/react'
import { api } from '../services/api'
import { MarkdownAnswer } from '../components/MarkdownAnswer'
import { CodeBlock } from '../components/CodeBlock'
import { EmptyState } from '../components/EmptyState'
import { ErrorBanner } from '../components/ErrorBanner'
import { ChatMessageSkeleton } from '../components/Skeletons'

const EASE = [0.22, 1, 0.36, 1]

const SUGGESTED_QUESTIONS = [
  'Summarize the architecture and main entry points of this repository.',
  'How are API routes and request validation structured?',
  'Where is authentication or security logic implemented?',
  'How is configuration or database access handled?',
]

function getFilename(filePath = '') {
  const parts = String(filePath).split('/')
  return parts[parts.length - 1] || filePath
}

function formatLineLabel(startLine, endLine) {
  if (startLine === endLine) {
    return `Line ${startLine}`
  }
  return `Lines ${startLine}–${endLine}`
}

function formatCitationBadge(citation) {
  const filename = getFilename(citation.path)
  const lineLabel = formatLineLabel(citation.start_line, citation.end_line)
  return `${filename} · ${lineLabel}`
}

function snippetKey(item) {
  if (!item) return ''
  return `${item.path}::${item.start_line}::${item.end_line}`
}

export function ChatWorkspacePage({
  activeRepo,
  messages,
  onUpdateMessages,
  onOpenFileCitation,
  onNavigateView,
  health,
}) {
  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingSnippet, setLoadingSnippet] = useState(false)
  const [error, setError] = useState('')
  const [activeSnippet, setActiveSnippet] = useState(null)
  const endRef = useRef(null)

  useEffect(() => {
    setActiveSnippet(null)
    setError('')
  }, [activeRepo?.id])

  useEffect(() => {
    endRef.current && endRef.current.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, loading])

  if (!activeRepo) {
    return (
      <EmptyState
        icon={ChatCircleText}
        title="No repository selected"
        description="Index a ZIP archive or public GitHub repository to start asking grounded questions."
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
        description="Once embeddings and the local index are ready, you can ask questions here."
        actionLabel="View indexing status"
        onAction={() => onNavigateView('analyzer')}
      />
    )
  }

  const handleSelectCitation = async (citation, messageChunks = []) => {
    const exactMatch = messageChunks.find(
      (c) =>
        c.path === citation.path &&
        Number(c.start_line) === Number(citation.start_line) &&
        Number(c.end_line) === Number(citation.end_line),
    )

    if (exactMatch) {
      setActiveSnippet(exactMatch)
      return
    }

    // Fallback: fetch the exact file lines from the backend so citations always work
    setLoadingSnippet(true)
    setError('')
    try {
      const fileRes = await api.getFileContent(activeRepo.id, citation.path)
      const allLines = (fileRes.content || '').split(/\r?\n/)
      const start = Math.max(1, Number(citation.start_line) || 1)
      const end = Math.min(allLines.length, Number(citation.end_line) || allLines.length)
      const slice = allLines.slice(start - 1, end).join('\n')
      setActiveSnippet({
        path: fileRes.path,
        language: fileRes.language || citation.language || 'text',
        start_line: start,
        end_line: end,
        content: slice,
      })
    } catch (apiErr) {
      setError(apiErr.message || 'Could not load source snippet for that citation.')
    } finally {
      setLoadingSnippet(false)
    }
  }

  const handleSubmit = async (rawQuestion) => {
    const prompt = (rawQuestion ?? question).trim()
    if (!prompt || loading) return
    setError('')
    setQuestion('')

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: prompt,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }
    const nextHistory = [...messages, userMsg]
    onUpdateMessages(activeRepo.id, nextHistory)
    setLoading(true)

    try {
      const response = await api.askQuestion(activeRepo.id, prompt, messages)
      const citations = response.citations || []
      const retrievedChunks = response.retrieved_chunks || []
      const assistantMsg = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: response.answer,
        citations,
        retrieved_chunks: retrievedChunks,
        insufficient_context: Boolean(response.insufficient_context),
        model: response.model,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }
      onUpdateMessages(activeRepo.id, [...nextHistory, assistantMsg])

      if (citations.length > 0) {
        await handleSelectCitation(citations[0], retrievedChunks)
      } else if (retrievedChunks.length > 0) {
        setActiveSnippet(retrievedChunks[0])
      }
    } catch (apiErr) {
      setError(apiErr.message || 'Could not generate an answer. Check backend status and Gemini API key.')
    } finally {
      setLoading(false)
    }
  }

  const selectedKey = snippetKey(activeSnippet)

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-[16px]">
      {/* Main Conversation Column */}
      <div className="xl:col-span-8 flex flex-col gap-[16px] min-w-0">
        {health && !health.gemini_configured && (
          <div className="rounded-xl bg-[#401815]/85 border border-[#F5AD6B]/45 p-[12px] flex items-start gap-[12px]">
            <WarningCircle size={18} weight="fill" className="text-[#F5AD6B] shrink-0 mt-[2px]" />
            <div className="min-w-0">
              <p className="body-4 text-[#FFF5EE]">Gemini API key not configured</p>
              <p className="caption-4 text-[#F3D1B0]">
                Configure GEMINI_API_KEY in your backend environment (backend/.env locally or your hosting dashboard) and restart the server to enable generated answers.
              </p>
            </div>
          </div>
        )}

        <ErrorBanner
          title="Question failed"
          message={error}
          onDismiss={() => setError('')}
        />

        <div className="glass-panel rounded-2xl p-[16px] flex flex-col gap-[16px] min-h-[420px] max-h-[62vh] overflow-y-auto">
          <div className="flex items-center justify-between gap-[12px] pb-[12px] border-b border-[#FFC4A8]/15">
            <div className="min-w-0">
              <p className="title-4 text-[#FFF5EE] truncate">
                Session conversation for {activeRepo.name}
              </p>
              <p className="font-mono caption-5 text-[#DEC0B7]">
                {activeRepo.file_count || 0} indexed files · {activeRepo.chunk_count || 0} vector chunks
              </p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onUpdateMessages(activeRepo.id, [])
                  setActiveSnippet(null)
                }}
                className="btn-ghost button-xsm text-[#DEC0B7]"
              >
                <Trash size={14} weight="regular" />
                <span>Clear chat</span>
              </button>
            )}
          </div>

          {messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-[16px] py-[24px]">
              <div className="w-[48px] h-[48px] rounded-2xl bg-gradient-to-br from-[#FF7A59]/25 to-[#6B1D2F]/50 border border-[#FFB08E]/32 flex items-center justify-center">
                <ChatCircleText size={24} weight="regular" className="text-[#FFE4D4]" />
              </div>
              <div className="max-w-[460px] flex flex-col gap-[4px]">
                <h2 className="heading-6 text-[#FFF5EE]">Ask about this repository</h2>
                <p className="body-6 text-[#DEC0B7]">
                  Questions search the local index and return grounded answers with clickable file and line citations.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px] w-full max-w-[640px] pt-[8px]">
                {SUGGESTED_QUESTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handleSubmit(item)}
                    className="text-left rounded-xl bg-[#2A0D16]/75 hover:bg-[#FF7A59]/16 border border-[#FFC4A8]/18 hover:border-[#FFB08E]/40 p-[12px] caption-2 text-[#F5E0D7] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-[16px]">
              {messages.map((msg) => (
                <motion.article
                  key={msg.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: EASE }}
                  className={`rounded-2xl p-[16px] border ${
                    msg.role === 'user'
                      ? 'bg-gradient-to-br from-[#521A2B]/90 to-[#3A111D]/90 border-[#FFB08E]/32 ml-[24px] sm:ml-[48px]'
                      : 'bg-[#250B13]/82 border-[#FFC4A8]/18 mr-[8px] sm:mr-[24px]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-[8px] mb-[10px]">
                    <span className={`caption-3 ${msg.role === 'user' ? 'text-[#FFE4D4]' : 'text-[#FF9E7A]'}`}>
                      {msg.role === 'user' ? 'You' : 'Codebase AI'}
                    </span>
                    <span className="font-mono caption-5 text-[#C69C92]">
                      {msg.role === 'assistant' && msg.model ? `${msg.model} · ` : ''}
                      {msg.timestamp}
                    </span>
                  </div>

                  {msg.role === 'user' ? (
                    <p className="body-6 text-[#FFF9F4] whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <div className="flex flex-col gap-[14px]">
                      {msg.insufficient_context && (
                        <div className="rounded-xl bg-[#401815]/85 border border-[#F5AD6B]/45 px-[12px] py-[9px] flex items-start gap-[8px]">
                          <WarningCircle size={16} weight="fill" className="text-[#F5AD6B] shrink-0 mt-[2px]" />
                          <p className="caption-4 text-[#F5C792]">
                            The retrieved snippets do not contain enough evidence to answer this completely.
                          </p>
                        </div>
                      )}

                      <MarkdownAnswer content={msg.content} />

                      {msg.citations && msg.citations.length > 0 && (
                        <div className="pt-[10px] border-t border-[#FFC4A8]/12 flex flex-col gap-[8px]">
                          <span className="caption-4 text-[#C69C92]">Sources</span>
                          <div className="flex flex-wrap gap-[8px]">
                            {msg.citations.map((cit, idx) => {
                              const isSelected = selectedKey === snippetKey(cit)
                              return (
                                <button
                                  key={`${cit.path}-${cit.start_line}-${cit.end_line}-${idx}`}
                                  type="button"
                                  title={cit.path}
                                  aria-pressed={isSelected}
                                  onClick={() => handleSelectCitation(cit, msg.retrieved_chunks || [])}
                                  className={`inline-flex items-center gap-[8px] px-[10px] py-[6px] rounded-lg font-mono caption-5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer border max-w-full ${
                                    isSelected
                                      ? 'bg-[#FF7A59]/24 border-[#FFB08E] text-[#FFF9F4] shadow-[0_6px_16px_-8px_rgba(255,122,89,0.55)]'
                                      : 'bg-[#1A070D]/90 hover:bg-[#FF7A59]/16 border-[#FFC4A8]/24 hover:border-[#FFB08E]/50 text-[#FFF5EE]'
                                  }`}
                                >
                                  <FileCode
                                    size={14}
                                    weight="regular"
                                    aria-hidden="true"
                                    className="text-[#FFAB88] shrink-0"
                                  />
                                  <span className="truncate">{formatCitationBadge(cit)}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </motion.article>
              ))}
              {loading && <ChatMessageSkeleton />}
              <div ref={endRef} />
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleSubmit()
          }}
          className="glass-card-wine rounded-2xl p-[12px] flex flex-col sm:flex-row gap-[8px]"
        >
          <label htmlFor="chat-question-input" className="sr-only">
            Ask a question about the repository
          </label>
          <input
            id="chat-question-input"
            type="text"
            placeholder="Ask about architecture, authentication, APIs, or execution flow..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={loading}
            className="flex-1 rounded-xl bg-[#1A070D]/90 border border-[#FFC4A8]/22 px-[14px] py-[9px] body-6 text-[#FFF5EE] placeholder:text-[#A47972] focus:outline-none focus:ring-2 focus:ring-[#FF9E7A]"
          />
          <button
            type="submit"
            disabled={!question.trim() || loading}
            className="btn-primary button-sm shrink-0 py-[9px] px-[14px]"
          >
            <span>{loading ? 'Searching...' : 'Send question'}</span>
            <PaperPlaneTilt size={16} weight="bold" />
          </button>
        </form>
      </div>

      {/* Source Context & Code Preview Column */}
      <aside className="xl:col-span-4 glass-panel rounded-2xl p-[16px] flex flex-col gap-[12px] h-fit">
        <div className="flex items-center justify-between gap-[8px]">
          <h2 className="title-3 text-[#FFF5EE]">Retrieved source preview</h2>
          {activeSnippet && (
            <button
              type="button"
              onClick={() =>
                onOpenFileCitation({
                  path: activeSnippet.path,
                  startLine: activeSnippet.start_line,
                  endLine: activeSnippet.end_line,
                })
              }
              className="inline-flex items-center gap-[4px] caption-4 text-[#FFAB88] hover:text-[#FFE4D4] cursor-pointer shrink-0"
            >
              <span>Open file</span>
              <ArrowSquareOut size={14} weight="regular" />
            </button>
          )}
        </div>

        {loadingSnippet ? (
          <div className="rounded-xl bg-[#2A0D16]/70 border border-[#FFC4A8]/18 p-[16px] flex flex-col gap-[10px]">
            <div className="skeleton-block h-[16px] w-[160px] rounded" />
            <div className="skeleton-block h-[180px] w-full rounded-lg" />
          </div>
        ) : activeSnippet ? (
          <div className="flex flex-col gap-[12px]">
            <div className="rounded-xl bg-[#2A0D16]/75 border border-[#FFC4A8]/18 p-[12px] flex flex-col gap-[4px]">
              <p className="font-mono caption-4 text-[#FFF5EE] break-all">
                {getFilename(activeSnippet.path)} · {formatLineLabel(activeSnippet.start_line, activeSnippet.end_line)}
              </p>
              <p className="font-mono caption-5 text-[#DEC0B7] break-all">
                {activeSnippet.path}
              </p>
            </div>
            <CodeBlock
              code={activeSnippet.content || ''}
              language={activeSnippet.language || 'text'}
              startLine={activeSnippet.start_line || 1}
              title={formatLineLabel(activeSnippet.start_line, activeSnippet.end_line)}
              highlightRange={{
                start: activeSnippet.start_line,
                end: activeSnippet.end_line,
              }}
              maxHeight="48vh"
            />
          </div>
        ) : (
          <div className="rounded-xl bg-[#2A0D16]/60 border border-[#FFC4A8]/16 p-[28px] text-center flex flex-col items-center gap-[10px]">
            <div className="w-[42px] h-[42px] rounded-xl bg-[#FF7A59]/16 border border-[#FFB08E]/28 flex items-center justify-center">
              <Code size={20} weight="regular" className="text-[#FFAB88]" />
            </div>
            <p className="title-4 text-[#FFF5EE]">No source selected</p>
            <p className="caption-2 text-[#C69C92] max-w-[260px]">
              Ask a question or click any citation badge to inspect the exact lines from the repository here.
            </p>
          </div>
        )}
      </aside>
    </div>
  )
}

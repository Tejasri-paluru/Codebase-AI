import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  CaretDown,
  FileCode,
  GitBranch,
  MagnifyingGlass,
  ShieldCheck,
  TerminalWindow,
  FolderOpen,
  Stack,
  CheckCircle,
  Lock,
  Database,
  X,
  Sparkle,
} from '@phosphor-icons/react'
import { FloatingNav } from '../components/FloatingNav'
import { Reveal } from '../components/Reveal'
import { TaglineReveal } from '../components/TaglineReveal'
import { CodeBlock } from '../components/CodeBlock'

const EASE = [0.22, 1, 0.36, 1]

const PREVIEW_CITATIONS = [
  {
    id: 'cit-1',
    path: 'app/services/vector_store.py',
    lines: 'Lines 95 to 112',
    startLine: 95,
    endLine: 112,
    score: '0.89',
    language: 'python',
    explanation:
      'Normalizes the incoming query embedding with L2 norm before executing cosine inner product search against the persisted local index.',
    code: `def search(self, repo_id: str, query_vector: np.ndarray, top_k: int = 8):
    index, chunks = self.load_index(repo_id)
    if index.ntotal == 0 or not chunks:
        return []
    norm_query = _l2_normalize(query_vector)
    k = max(1, min(top_k, index.ntotal))
    scores, indices = index.search(norm_query, k)
    results = []
    for score, idx in zip(scores[0], indices[0]):
        if idx < 0 or idx >= len(chunks):
            continue
        results.append({**chunks[int(idx)], "score": round(float(score), 4)})
    return results`,
  },
  {
    id: 'cit-2',
    path: 'app/services/security.py',
    lines: 'Lines 104 to 132',
    startLine: 104,
    endLine: 132,
    score: '0.84',
    language: 'python',
    explanation:
      'Enforces HTTPS public GitHub URLs and rejects private IP addresses, embedded credentials, and non-standard ports before cloning.',
    code: `def validate_github_url(raw_url: str) -> tuple[str, str]:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme != "https":
        raise SecurityError("Only HTTPS GitHub repository URLs are permitted.")
    if parsed.username or parsed.password:
        raise SecurityError("Credentials in repository URLs are not allowed.")
    hostname = (parsed.hostname or "").lower()
    if hostname not in {"github.com", "www.github.com"}:
        raise SecurityError("Only public github.com repositories are supported.")
    parts = [p for p in parsed.path.split("/") if p]
    if len(parts) < 2:
        raise ValidationError("URL must match https://github.com/owner/repository.")
    owner, repo = parts[0], parts[1].removesuffix(".git")
    return f"https://github.com/{owner}/{repo}.git", f"{owner}/{repo}"`,
  },
  {
    id: 'cit-3',
    path: 'app/services/chunker.py',
    lines: 'Lines 4 to 33',
    startLine: 4,
    endLine: 33,
    score: '0.81',
    language: 'python',
    explanation:
      'Splits each source file into overlapping windows while preserving exact 1 indexed start and end line numbers for reliable citations.',
    code: `def chunk_source_text(rel_path: str, language: str, content: str,
                      chunk_lines: int = 80, overlap_lines: int = 20):
    lines = content.splitlines()
    if not lines:
        return []
    step = max(1, chunk_lines - overlap_lines)
    chunks = []
    for start_idx in range(0, len(lines), step):
        end_idx = min(len(lines), start_idx + chunk_lines)
        text = "\\n".join(lines[start_idx:end_idx])
        if text.strip():
            chunks.append({"path": rel_path, "start_line": start_idx + 1,
                           "end_line": end_idx, "content": text})
        if end_idx >= len(lines):
            break
    return chunks`,
  },
]

const BENEFITS = [
  {
    icon: FileCode,
    title: 'Exact file and line citations',
    description:
      'Every answer points back to the retrieved files and exact line ranges so you can verify logic directly inside source code.',
  },
  {
    icon: Database,
    title: 'Local vector persistence',
    description:
      'Embeddings and index metadata are stored on your disk so reloading a repository never forces a full rebuild.',
  },
  {
    icon: ShieldCheck,
    title: 'Safe ingestion without execution',
    description:
      'Uploaded ZIP archives and cloned repositories are parsed strictly as text with secret files, binaries, and dependency folders excluded.',
  },
  {
    icon: MagnifyingGlass,
    title: 'Honest retrieval boundaries',
    description:
      'Only relevant chunks are sent to Gemini. When retrieved context does not answer a question, the assistant says so clearly.',
  },
]

const STEPS = [
  {
    step: '01',
    icon: FolderOpen,
    title: 'Upload a ZIP or connect GitHub',
    description:
      'Provide a source code archive or a public HTTPS GitHub link. Security checks validate paths, file sizes, and excluded folders automatically.',
  },
  {
    step: '02',
    icon: Stack,
    title: 'Chunk, embed, and index locally',
    description:
      'Source files are split into overlapping line accurate chunks, embedded with Sentence Transformers, and saved in a normalized local index.',
  },
  {
    step: '03',
    icon: TerminalWindow,
    title: 'Ask questions with cited evidence',
    description:
      'Semantic search retrieves matching code chunks and sends them to Gemini Flash to produce structured answers with clickable references.',
  },
]

const FAQS = [
  {
    q: 'How does Codebase AI prevent invented answers?',
    a: 'Every prompt is grounded exclusively in the top retrieved chunks from your local index. The system prompt instructs Gemini Flash to cite file paths and line numbers for every claim and to state clearly when the retrieved context is insufficient.',
  },
  {
    q: 'Is the entire repository uploaded to Gemini?',
    a: 'No. Your source files are read, chunked, and embedded locally on your machine using Sentence Transformers. Only the small set of retrieved chunks matching your question is sent to the Gemini API.',
  },
  {
    q: 'Which programming languages and config formats are supported?',
    a: 'Supported extensions include Python, Java, JavaScript, JSX, TypeScript, TSX, HTML, CSS, JSON, XML, SQL, Markdown, YAML, properties, C, C++, C#, Go, and PHP.',
  },
  {
    q: 'What files and directories are excluded during indexing?',
    a: 'The filter skips git internals, dependency folders such as node_modules and venv, build output, pycache, binary files, oversized files, and sensitive files including environment configs, private keys, and credential files.',
  },
  {
    q: 'Can Codebase AI execute code from an uploaded repository?',
    a: 'Never. Uploaded ZIP files and shallow cloned repositories are opened strictly as plain text for chunking and static inspection. No build scripts, tests, or binaries are ever run.',
  },
  {
    q: 'Do I need to reindex a repository after restarting the server?',
    a: 'No. Each indexed repository saves its vector index and JSON chunk metadata inside the local backend data directory so it reloads cleanly on startup.',
  },
  {
    q: 'Does the MVP support private GitHub repositories?',
    a: 'No. For safety and simplicity, the MVP accepts only public HTTPS GitHub URLs and local source code ZIP uploads. Private GitHub tokens are intentionally omitted.',
  },
]

function AbstractGlassVisual() {
  return (
    <div
      className="relative w-full h-[320px] sm:h-[380px] flex items-center justify-center select-none"
      aria-hidden="true"
    >
      {/* Glowing coral & amber core spheres */}
      <div className="orb-animate absolute w-[220px] h-[220px] sm:w-[270px] sm:h-[270px] rounded-full bg-gradient-to-br from-[#FF8460]/55 via-[#D95536]/35 to-[#6E1A2D]/10 blur-[48px]" />
      <div className="absolute top-[18%] right-[14%] w-[96px] h-[96px] rounded-full bg-gradient-to-br from-[#F7B977]/65 to-[#E06642]/20 blur-[26px]" />

      {/* Concentric copper orbital rings */}
      <div className="relative w-[240px] h-[240px] sm:w-[290px] sm:h-[290px] flex items-center justify-center [perspective:900px]">
        <div
          className="copper-ring-animate absolute inset-0 rounded-full border border-[#FFB894]/40"
          style={{
            boxShadow: 'inset 0 0 28px rgba(255, 132, 92, 0.22), 0 0 36px rgba(255, 114, 76, 0.18)',
          }}
        />
        <div
          className="absolute inset-[24px] rounded-full border border-[#F5AD6B]/30"
          style={{ transform: 'rotateX(62deg) rotateY(24deg)' }}
        />

        {/* Central sculpted copper-glass orb */}
        <div
          className="relative w-[124px] h-[124px] sm:w-[144px] sm:h-[144px] rounded-full"
          style={{
            background:
              'radial-gradient(circle at 30% 28%, rgba(255, 240, 224, 0.92) 0%, rgba(255, 152, 112, 0.72) 32%, rgba(196, 78, 52, 0.78) 68%, rgba(44, 11, 20, 0.95) 100%)',
            boxShadow:
              '0 24px 60px -12px rgba(255, 114, 76, 0.55), inset 0 -18px 34px rgba(34, 7, 15, 0.72), inset 0 8px 20px rgba(255, 248, 240, 0.45)',
            border: '1px solid rgba(255, 228, 210, 0.42)',
          }}
        />

        {/* Floating frosted glass citation shard */}
        <div
          className="float-card-animate absolute -bottom-[10px] -left-[22px] sm:-left-[36px] rounded-2xl px-[14px] py-[10px] backdrop-blur-xl"
          style={{
            background: 'linear-gradient(145deg, rgba(255, 242, 232, 0.16) 0%, rgba(56, 16, 28, 0.65) 100%)',
            border: '1px solid rgba(255, 208, 186, 0.32)',
            boxShadow: '0 20px 44px -18px rgba(10, 2, 5, 0.75)',
          }}
        >
          <div className="flex items-center gap-[8px] mb-[4px]">
            <span className="w-[7px] h-[7px] rounded-full bg-[#FF8A65] shadow-[0_0_10px_#FF8A65]" />
            <span className="font-mono caption-5 text-[#FFE4D4]">app/services/rag.py</span>
          </div>
          <p className="font-mono caption-5 text-[#E0C3B9]">lines 64 to 98 grounded</p>
        </div>

        {/* Secondary floating glass chip */}
        <div
          className="absolute -top-[4px] -right-[16px] sm:-right-[28px] rounded-xl px-[12px] py-[8px] backdrop-blur-xl"
          style={{
            background: 'linear-gradient(145deg, rgba(255, 164, 126, 0.22) 0%, rgba(44, 13, 23, 0.72) 100%)',
            border: '1px solid rgba(255, 200, 174, 0.35)',
            boxShadow: '0 16px 32px -16px rgba(10, 2, 5, 0.72)',
          }}
        >
          <div className="flex items-center gap-[6px]">
            <Sparkle size={12} weight="fill" className="text-[#F7B977]" />
            <span className="font-mono caption-5 text-[#FFF5EE]">cosine score 0.89</span>
          </div>
        </div>
      </div>
    </div>
  )
}

export function LandingPage({ onNavigate, onOpenWorkspace }) {
  const [selectedCitation, setSelectedCitation] = useState(PREVIEW_CITATIONS[0])
  const [openFaq, setOpenFaq] = useState(0)
  const [legalModal, setLegalModal] = useState(null)

  const handleJumpSection = (id) => {
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="min-h-screen landing-canvas overflow-x-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-[16px] focus:left-[16px] focus:z-[60] btn-primary button-sm"
      >
        Skip to content
      </a>

      <FloatingNav
        activeView="landing"
        onNavigate={onNavigate}
        onOpenWorkspace={onOpenWorkspace}
        onJumpSection={handleJumpSection}
      />

      <main id="main-content">
        {/* HERO COMPOSITION: Deep burgundy glass centerpiece floating on blush pink canvas */}
        <section
          id="overview"
          className="pt-[88px] sm:pt-[104px] pb-[48px] sm:pb-[64px] px-[12px] sm:px-[24px] max-w-[1240px] mx-auto"
        >
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EASE }}
            className="hero-burgundy-frame relative rounded-[28px] sm:rounded-[36px] p-[24px] sm:p-[48px] lg:p-[64px] overflow-hidden"
          >
            {/* Atmospheric interior coral/amber light orbs */}
            <div
              aria-hidden="true"
              className="orb-animate pointer-events-none absolute -top-[120px] -right-[100px] w-[420px] h-[420px] rounded-full bg-[#FF6E4A]/25 blur-[90px]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-[140px] left-[8%] w-[360px] h-[360px] rounded-full bg-[#F29F58]/18 blur-[85px]"
            />

            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-[32px] lg:gap-[40px] items-center">
              <div className="lg:col-span-7 flex flex-col items-start gap-[24px]">
                <div className="inline-flex items-center gap-[8px] px-[12px] py-[6px] rounded-full bg-[#FFF5EE]/10 border border-[#FFC4A8]/28 backdrop-blur-md">
                  <Lock size={14} weight="regular" className="text-[#FFAB88]" />
                  <span className="caption-4 text-[#FFE6D6]">
                    Local semantic indexing with Gemini Flash citations
                  </span>
                </div>

                <h1 className="heading-1 hero-heading-responsive hero-title-gradient max-w-[680px]">
                  Understand Every Line.
                  <br />
                  Master Every Codebase.
                </h1>

                <p className="body-3 text-[#E7C9BF] max-w-[580px]">
                  Upload a source code archive or connect a public GitHub repository. Ask natural language questions about architecture, APIs, and execution flow, backed by exact file paths and line numbers.
                </p>

                <div className="flex flex-wrap items-center gap-[12px] pt-[4px]">
                  <button
                    type="button"
                    onClick={() => onOpenWorkspace('analyzer')}
                    className="btn-primary button-md"
                  >
                    <span>Analyze Your Repository</span>
                    <ArrowRight size={16} weight="bold" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpSection('features')}
                    className="btn-secondary button-md"
                  >
                    <span>Explore Features</span>
                  </button>
                </div>

                <div className="flex items-center gap-[8px] pt-[4px]">
                  <CheckCircle size={16} weight="fill" className="text-[#FF9670] shrink-0" />
                  <p className="caption-2 text-[#DFC2B8]">
                    Supports 19 source languages with persistent local storage and zero code execution.
                  </p>
                </div>
              </div>

              <div className="lg:col-span-5">
                <AbstractGlassVisual />
              </div>
            </div>
          </motion.div>
        </section>

        {/* INTERACTIVE PREVIEW */}
        <section className="py-[24px] sm:py-[40px] px-[12px] sm:px-[24px] max-w-[1160px] mx-auto">
          <Reveal delay={80} distance={28}>
            <div className="hero-burgundy-frame rounded-3xl p-[16px] sm:p-[24px]">
              <div className="flex flex-wrap items-center justify-between gap-[12px] pb-[16px] border-b border-[#FFC4A8]/15">
                <div className="flex items-center gap-[8px] min-w-0">
                  <span className="w-[8px] h-[8px] rounded-full bg-[#FF7A59] shadow-[0_0_12px_#FF7A59] shrink-0" />
                  <span className="font-mono caption-4 text-[#FFF5EE] truncate">
                    Interactive citation preview
                  </span>
                  <span className="font-mono caption-5 text-[#F6C8B5] px-[8px] py-[2px] rounded-md bg-[#FF7A59]/15 border border-[#FF9E7A]/30">
                    sample trace
                  </span>
                </div>
                <div className="flex items-center gap-[8px] caption-5 font-mono text-[#DEC0B7]">
                  <GitBranch size={14} weight="regular" className="text-[#FF9670]" />
                  <span>Select a reference to inspect exact lines</span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-[16px] pt-[16px]">
                <div className="lg:col-span-5 flex flex-col gap-[12px]">
                  <div className="rounded-xl bg-[#34111C]/75 border border-[#FFC4A8]/18 p-[14px]">
                    <p className="caption-4 text-[#FFAB88] mb-[4px]">Question</p>
                    <p className="body-5 text-[#FFF5EE]">
                      How does retrieval score chunks and reject unsafe repository links?
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#34111C]/65 border border-[#FFC4A8]/15 p-[14px]">
                    <p className="caption-4 text-[#DEC0B7] mb-[4px]">Grounded explanation</p>
                    <p className="body-6 text-[#F5E0D7]">{selectedCitation.explanation}</p>
                  </div>

                  <div className="flex flex-col gap-[8px]" role="tablist" aria-label="Sample citations">
                    {PREVIEW_CITATIONS.map((cit) => {
                      const active = cit.id === selectedCitation.id
                      return (
                        <button
                          key={cit.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedCitation(cit)}
                          className={`w-full text-left rounded-xl p-[12px] border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer flex items-center justify-between gap-[8px] ${
                            active
                              ? 'bg-[#FF7A59]/18 border-[#FFB08E]/60 shadow-[0_8px_20px_-10px_rgba(255,122,89,0.45)]'
                              : 'bg-[#2A0D16]/70 border-[#FFC4A8]/15 hover:bg-[#3A1420]/85 hover:border-[#FFC4A8]/35'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-mono caption-4 text-[#FFF5EE] truncate">
                              {cit.path}
                            </p>
                            <p className="font-mono caption-5 text-[#D6B4A9] mt-[2px]">
                              {cit.lines}
                            </p>
                          </div>
                          <span className="font-mono caption-5 px-[8px] py-[2px] rounded-md bg-[#120509] border border-[#FFC4A8]/25 text-[#FFD4BC] shrink-0">
                            {cit.score}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="lg:col-span-7 min-w-0">
                  <CodeBlock
                    code={selectedCitation.code}
                    language={selectedCitation.language}
                    title={`${selectedCitation.path} (${selectedCitation.lines})`}
                    startLine={selectedCitation.startLine}
                    highlightRange={{
                      start: selectedCitation.startLine,
                      end: selectedCitation.startLine + 3,
                    }}
                  />
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* FEATURES SECTION: Frosted blush glass cards on soft pink background */}
        <section
          id="features"
          className="py-[56px] sm:py-[80px] px-[16px] sm:px-[24px] max-w-[1160px] mx-auto"
        >
          <Reveal>
            <div className="max-w-[680px] mb-[32px] flex flex-col gap-[12px]">
              <span className="caption-3 text-[#B6482E] font-mono uppercase tracking-[0.06em]">
                Core capabilities
              </span>
              <h2 className="heading-3 text-[#2B0B14]">
                Built for developers who verify every claim in source
              </h2>
              <p className="body-3 text-[#6B3B45]">
                Tracing auth guards, endpoints, and database wiring across unfamiliar repositories should never rely on vague guesses.
              </p>
            </div>
          </Reveal>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-[16px]">
            {BENEFITS.map((benefit, idx) => {
              const Icon = benefit.icon
              return (
                <Reveal key={benefit.title} delay={idx * 60}>
                  <article className="h-full glass-card-blush rounded-2xl p-[24px] sm:p-[28px] flex flex-col gap-[14px]">
                    <div className="w-[44px] h-[44px] rounded-xl bg-gradient-to-br from-[#431221] to-[#260811] border border-[#FF9E7A]/35 flex items-center justify-center shadow-[0_10px_20px_-10px_rgba(67,18,33,0.55)]">
                      <Icon size={22} weight="regular" className="text-[#FFD6C2]" />
                    </div>
                    <h3 className="title-1 text-[#2B0B14]">{benefit.title}</h3>
                    <p className="body-6 text-[#683A44]">{benefit.description}</p>
                  </article>
                </Reveal>
              )
            })}
          </div>
        </section>

        {/* SCROLL TRIGGERED TAGLINE REVEAL INSIDE BURGUNDY GLASS BAND */}
        <section
          aria-label="Core philosophy"
          className="px-[12px] sm:px-[24px] max-w-[1160px] mx-auto"
        >
          <div className="hero-burgundy-frame rounded-3xl px-[24px] sm:px-[56px] py-[64px] sm:py-[88px] relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-[60px] -bottom-[80px] w-[320px] h-[320px] rounded-full bg-[#FF7A59]/22 blur-[75px]"
            />
            <TaglineReveal
              lines={[
                'Answers mean nothing',
                'without the exact file path',
                'and line range behind them.',
              ]}
            />
          </div>
        </section>

        {/* THREE-STEP WORKFLOW */}
        <section
          id="how-it-works"
          className="py-[56px] sm:py-[80px] px-[16px] sm:px-[24px] max-w-[1160px] mx-auto"
        >
          <Reveal>
            <div className="max-w-[680px] mb-[32px] flex flex-col gap-[12px]">
              <span className="caption-3 text-[#B6482E] font-mono uppercase tracking-[0.06em]">
                How it works
              </span>
              <h2 className="heading-3 text-[#2B0B14]">
                Three steps from source archive to cited answer
              </h2>
            </div>
          </Reveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-[16px]">
            {STEPS.map((item, idx) => {
              const Icon = item.icon
              return (
                <Reveal key={item.step} delay={idx * 80}>
                  <article className="h-full glass-card-blush rounded-2xl p-[24px] flex flex-col gap-[16px]">
                    <div className="flex items-center justify-between">
                      <div className="w-[44px] h-[44px] rounded-xl bg-gradient-to-br from-[#FF7A59] to-[#B84A32] border border-[#FFF5EE]/40 flex items-center justify-center shadow-[0_10px_22px_-10px_rgba(217,93,57,0.55)]">
                        <Icon size={20} weight="bold" className="text-[#FFF9F4]" />
                      </div>
                      <span className="font-mono title-3 text-[#9F3D29]">
                        {item.step}
                      </span>
                    </div>
                    <h3 className="title-2 text-[#2B0B14]">{item.title}</h3>
                    <p className="body-6 text-[#683A44]">{item.description}</p>
                  </article>
                </Reveal>
              )
            })}
          </div>
        </section>

        {/* FAQ */}
        <section
          id="faq"
          className="py-[48px] sm:py-[72px] px-[16px] sm:px-[24px] max-w-[840px] mx-auto"
        >
          <Reveal>
            <div className="mb-[32px] flex flex-col gap-[12px]">
              <span className="caption-3 text-[#B6482E] font-mono uppercase tracking-[0.06em]">
                Technical FAQ
              </span>
              <h2 className="heading-3 text-[#2B0B14]">
                Common questions about indexing and privacy
              </h2>
            </div>
          </Reveal>

          <div className="flex flex-col gap-[10px]">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx
              return (
                <div
                  key={item.q}
                  className="glass-card-blush rounded-2xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    aria-expanded={isOpen}
                    className="w-full p-[18px] flex items-center justify-between gap-[16px] text-left cursor-pointer"
                  >
                    <span className="title-3 text-[#2B0B14]">{item.q}</span>
                    <CaretDown
                      size={18}
                      weight="bold"
                      className="text-[#B6482E] shrink-0 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      }}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-[18px] pb-[18px] pt-[2px]">
                      <p className="body-6 text-[#683A44]">{item.a}</p>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="py-[48px] sm:py-[80px] px-[12px] sm:px-[24px] max-w-[1160px] mx-auto">
          <Reveal>
            <div className="hero-burgundy-frame relative rounded-3xl p-[32px] sm:p-[56px] flex flex-col items-start gap-[20px] overflow-hidden">
              <div
                aria-hidden="true"
                className="orb-animate pointer-events-none absolute -right-[80px] -top-[80px] w-[300px] h-[300px] rounded-full bg-[#FF7A59]/25 blur-[75px]"
              />
              <div className="relative z-10 inline-flex items-center gap-[8px] px-[12px] py-[6px] rounded-full bg-[#FFF5EE]/10 border border-[#FFC4A8]/28">
                <ShieldCheck size={14} weight="regular" className="text-[#FFAB88]" />
                <span className="caption-4 text-[#FFE6D6]">
                  API keys remain inside backend environment variables
                </span>
              </div>

              <h2 className="relative z-10 heading-2 hero-heading-responsive max-w-[680px]">
                Start exploring your codebase with verifiable citations.
              </h2>

              <p className="relative z-10 body-3 text-[#E4C6BC] max-w-[580px]">
                No database setup and no external vector cloud required. Remove any indexed repository from local disk whenever you want.
              </p>

              <div className="relative z-10 flex flex-wrap gap-[12px] pt-[4px]">
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('analyzer')}
                  className="btn-primary button-md"
                >
                  <span>Analyze Your Repository</span>
                  <ArrowRight size={16} weight="bold" />
                </button>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="py-[32px] px-[16px] sm:px-[24px] max-w-[1160px] mx-auto border-t border-[#702234]/15">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-[16px]">
          <div className="flex flex-col gap-[4px]">
            <p className="title-4 text-[#2B0B14] font-semibold">Codebase AI</p>
            <p className="caption-4 text-[#6B3B45]">
              Local semantic code search paired with grounded Gemini Flash answers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-[16px]">
            <button
              type="button"
              onClick={() => onOpenWorkspace('dashboard')}
              className="caption-4 text-[#5A2935] hover:text-[#B6482E] transition-colors duration-300 cursor-pointer"
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="caption-4 text-[#5A2935] hover:text-[#B6482E] transition-colors duration-300 cursor-pointer"
            >
              Privacy policy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="caption-4 text-[#5A2935] hover:text-[#B6482E] transition-colors duration-300 cursor-pointer"
            >
              Terms
            </button>
          </div>
        </div>
      </footer>

      {legalModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={legalModal === 'privacy' ? 'Privacy policy' : 'Terms of use'}
          className="fixed inset-0 z-50 bg-[#1A060C]/75 backdrop-blur-md flex items-center justify-center p-[16px]"
          onClick={() => setLegalModal(null)}
        >
          <div
            className="glass-panel rounded-2xl p-[24px] max-w-[560px] w-full flex flex-col gap-[16px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-[12px]">
              <h3 className="heading-6 text-[#FFF5EE]">
                {legalModal === 'privacy' ? 'Privacy policy' : 'Terms of use'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="p-[8px] rounded-lg bg-[#FFF5EE]/10 border border-[#FFC4A8]/25 text-[#FFF5EE] hover:bg-[#FF7A59]/20 cursor-pointer"
                aria-label="Close dialog"
              >
                <X size={16} weight="bold" />
              </button>
            </div>
            {legalModal === 'privacy' ? (
              <p className="body-6 text-[#E4C6BC]">
                Uploaded archives and shallow cloned repositories are parsed locally on the machine running the backend. Secret files, environment files, and private keys are excluded from indexing. Only retrieved code chunks for your current question are sent to the Gemini API using the backend environment key.
              </p>
            ) : (
              <p className="body-6 text-[#E4C6BC]">
                Use Codebase AI only with source code you own or have permission to inspect. Public GitHub ingestion accepts HTTPS links without credentials. The assistant never executes repository code and provides informational citations you should review before making production changes.
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="btn-secondary button-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

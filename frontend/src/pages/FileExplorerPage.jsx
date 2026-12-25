import { useEffect, useMemo, useState } from 'react'
import {
  FileCode,
  Folder,
  FolderOpen,
  MagnifyingGlass,
  ChatCircleText,
} from '@phosphor-icons/react'
import { api } from '../services/api'
import { CodeBlock } from '../components/CodeBlock'
import { EmptyState } from '../components/EmptyState'
import { ErrorBanner } from '../components/ErrorBanner'
import { FileExplorerSkeleton } from '../components/Skeletons'

function buildTree(files) {
  const root = { name: '', path: '', type: 'dir', children: {} }
  for (const file of files) {
    const parts = file.path.split('/')
    let current = root
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      const isFile = i === parts.length - 1
      const currentPath = parts.slice(0, i + 1).join('/')
      if (!current.children[part]) {
        current.children[part] = isFile
          ? { ...file, name: part, type: 'file' }
          : { name: part, path: currentPath, type: 'dir', children: {} }
      }
      current = current.children[part]
    }
  }
  return root
}

function sortNodes(nodesObj) {
  return Object.values(nodesObj).sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
    return a.name.localeCompare(b.name)
  })
}

export function FileExplorerPage({
  activeRepo,
  initialFileTarget,
  onClearFileTarget,
  onNavigateView,
}) {
  const [files, setFiles] = useState([])
  const [loadingList, setLoadingList] = useState(false)
  const [listError, setListError] = useState('')
  const [search, setSearch] = useState('')
  const [expandedDirs, setExpandedDirs] = useState({})
  const [selectedPath, setSelectedPath] = useState('')
  const [fileData, setFileData] = useState(null)
  const [loadingFile, setLoadingFile] = useState(false)
  const [fileError, setFileError] = useState('')
  const [highlightRange, setHighlightRange] = useState(null)

  useEffect(() => {
    if (!activeRepo || activeRepo.status !== 'ready') {
      setFiles([])
      setSelectedPath('')
      setFileData(null)
      return
    }
    let cancelled = false
    setLoadingList(true)
    setListError('')
    api
      .getRepositoryFiles(activeRepo.id)
      .then((res) => {
        if (cancelled) return
        const items = res.files || []
        setFiles(items)
        const expanded = {}
        items.forEach((f) => {
          const top = f.path.split('/')[0]
          if (f.path.includes('/')) expanded[top] = true
        })
        setExpandedDirs(expanded)
        if (!initialFileTarget && items.length > 0 && !selectedPath) {
          setSelectedPath(items[0].path)
        }
      })
      .catch((err) => {
        if (!cancelled) setListError(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeRepo?.id, activeRepo?.status])

  useEffect(() => {
    if (!initialFileTarget || !activeRepo) return
    setSelectedPath(initialFileTarget.path)
    if (initialFileTarget.startLine && initialFileTarget.endLine) {
      setHighlightRange({
        start: initialFileTarget.startLine,
        end: initialFileTarget.endLine,
      })
    } else {
      setHighlightRange(null)
    }
    const parts = initialFileTarget.path.split('/')
    setExpandedDirs((prev) => {
      const next = { ...prev }
      for (let i = 1; i < parts.length; i++) {
        next[parts.slice(0, i).join('/')] = true
      }
      return next
    })
    onClearFileTarget && onClearFileTarget()
  }, [initialFileTarget, activeRepo?.id])

  useEffect(() => {
    if (!activeRepo || !selectedPath) return
    let cancelled = false
    setLoadingFile(true)
    setFileError('')
    api
      .getFileContent(activeRepo.id, selectedPath)
      .then((res) => {
        if (!cancelled) setFileData(res)
      })
      .catch((err) => {
        if (!cancelled) {
          setFileError(err.message)
          setFileData(null)
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeRepo?.id, selectedPath])

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return files
    return files.filter((f) => f.path.toLowerCase().includes(q))
  }, [files, search])

  const tree = useMemo(() => buildTree(filteredFiles), [filteredFiles])

  if (!activeRepo) {
    return (
      <EmptyState
        icon={FolderOpen}
        title="No repository selected"
        description="Index a repository first to browse its filtered source tree and inspect line numbers."
        actionLabel="Analyze Your Repository"
        onAction={() => onNavigateView('analyzer')}
      />
    )
  }

  if (activeRepo.status !== 'ready') {
    return (
      <EmptyState
        icon={FolderOpen}
        title="Repository is still indexing"
        description="Wait until indexing finishes to browse the complete file tree."
        actionLabel="View indexing progress"
        onAction={() => onNavigateView('analyzer')}
      />
    )
  }

  if (loadingList) return <FileExplorerSkeleton />

  const toggleDir = (dirPath) => {
    setExpandedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }))
  }

  const renderNode = (node, depth = 0) => {
    if (node.type === 'dir') {
      const isOpen = Boolean(search.trim()) || Boolean(expandedDirs[node.path])
      return (
        <div key={node.path}>
          <button
            type="button"
            onClick={() => toggleDir(node.path)}
            className="w-full flex items-center gap-[8px] px-[8px] py-[5px] rounded-lg text-left hover:bg-[#FFF5EE]/8 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
            style={{ paddingLeft: `${8 + depth * 12}px` }}
          >
            {isOpen ? (
              <FolderOpen size={16} weight="regular" className="text-[#FFAB88] shrink-0" />
            ) : (
              <Folder size={16} weight="regular" className="text-[#D6B0A5] shrink-0" />
            )}
            <span className="font-mono caption-4 text-[#F5E0D7] truncate">
              {node.name}
            </span>
          </button>
          {isOpen && (
            <div className="flex flex-col gap-[2px]">
              {sortNodes(node.children).map((child) => renderNode(child, depth + 1))}
            </div>
          )}
        </div>
      )
    }

    const active = selectedPath === node.path
    return (
      <button
        key={node.path}
        type="button"
        onClick={() => {
          setSelectedPath(node.path)
          setHighlightRange(null)
        }}
        className={`w-full flex items-center justify-between gap-[8px] px-[8px] py-[5px] rounded-lg text-left transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
          active
            ? 'bg-[#FF7A59]/20 text-[#FFF9F4] border border-[#FFB08E]/38'
            : 'text-[#DEC0B7] border border-transparent hover:bg-[#FFF5EE]/8 hover:text-[#FFF5EE]'
        }`}
        style={{ paddingLeft: `${8 + depth * 12}px` }}
      >
        <div className="flex items-center gap-[8px] min-w-0">
          <FileCode size={14} weight="regular" className={active ? 'shrink-0 text-[#FFAB88]' : 'shrink-0 text-[#B99188]'} />
          <span className="font-mono caption-4 truncate">{node.name}</span>
        </div>
        <span className="font-mono caption-5 text-[#A98279] shrink-0">
          {node.line_count}
        </span>
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-[16px]">
      <ErrorBanner
        title="Could not load repository files"
        message={listError}
        onDismiss={() => setListError('')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-[16px]">
        <aside className="lg:col-span-4 glass-panel rounded-2xl p-[16px] flex flex-col gap-[12px] max-h-[72vh] overflow-hidden">
          <div className="relative">
            <MagnifyingGlass
              size={16}
              weight="regular"
              className="text-[#C69C92] absolute left-[12px] top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <label htmlFor="file-filter-input" className="sr-only">
              Filter repository files
            </label>
            <input
              id="file-filter-input"
              type="text"
              placeholder="Filter file paths..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl bg-[#1A070D]/90 border border-[#FFC4A8]/22 pl-[36px] pr-[12px] py-[8px] font-mono caption-4 text-[#FFF5EE] placeholder:text-[#A47972] focus:outline-none focus:ring-2 focus:ring-[#FF9E7A]"
            />
          </div>

          <div className="flex items-center justify-between caption-5 font-mono text-[#C69C92] px-[4px]">
            <span>{filteredFiles.length} files</span>
            <span>Lines</span>
          </div>

          <div className="flex-1 overflow-y-auto flex flex-col gap-[2px] pr-[4px]">
            {filteredFiles.length === 0 ? (
              <p className="caption-4 text-[#C69C92] p-[12px] text-center">
                No files match that filter.
              </p>
            ) : (
              sortNodes(tree.children).map((node) => renderNode(node, 0))
            )}
          </div>
        </aside>

        <section className="lg:col-span-8 flex flex-col gap-[12px] min-w-0">
          <ErrorBanner
            title="Could not open file"
            message={fileError}
            onDismiss={() => setFileError('')}
          />

          {loadingFile ? (
            <div className="glass-card-wine rounded-2xl p-[24px] flex flex-col gap-[12px]">
              <div className="skeleton-block h-[24px] w-[240px] rounded" />
              <div className="skeleton-block h-[360px] w-full rounded-xl" />
            </div>
          ) : fileData ? (
            <>
              <div className="glass-panel rounded-2xl p-[14px] flex flex-wrap items-center justify-between gap-[12px]">
                <div className="min-w-0">
                  <p className="font-mono title-4 text-[#FFF5EE] truncate">
                    {fileData.path}
                  </p>
                  <p className="font-mono caption-5 text-[#DEC0B7]">
                    {fileData.language}, {fileData.line_count} lines, {fileData.size_bytes} bytes
                    {highlightRange
                      ? ` (highlighting lines ${highlightRange.start} to ${highlightRange.end})`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateView('chat')}
                  className="btn-secondary button-sm shrink-0 py-[8px] px-[12px]"
                >
                  <ChatCircleText size={14} weight="regular" />
                  <span>Ask in chat</span>
                </button>
              </div>
              <CodeBlock
                code={fileData.content || ''}
                language={fileData.language}
                title={fileData.path}
                startLine={1}
                highlightRange={highlightRange}
                maxHeight="62vh"
              />
            </>
          ) : (
            <EmptyState
              icon={FileCode}
              title="Select a file to inspect"
              description="Choose any source file from the left tree to view syntax highlighted code and line numbers."
            />
          )}
        </section>
      </div>
    </div>
  )
}

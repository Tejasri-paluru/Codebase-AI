import { useState } from 'react'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { Check, Copy } from '@phosphor-icons/react'

const wineSyntaxTheme = {
  'code[class*="language-"]': {
    color: '#F5E4DC',
    fontFamily: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '0.75rem',
    lineHeight: '1.35rem',
    textShadow: 'none',
    background: 'transparent',
  },
  'pre[class*="language-"]': {
    color: '#F5E4DC',
    fontFamily: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '0.75rem',
    lineHeight: '1.35rem',
    textShadow: 'none',
    background: 'transparent',
    margin: 0,
    padding: 0,
  },
  comment: { color: '#9D736B' },
  prolog: { color: '#9D736B' },
  doctype: { color: '#9D736B' },
  cdata: { color: '#9D736B' },
  punctuation: { color: '#CFA99E' },
  property: { color: '#FFD4BC' },
  tag: { color: '#FF9170' },
  boolean: { color: '#F7B977' },
  number: { color: '#F7B977' },
  constant: { color: '#F7B977' },
  symbol: { color: '#F7B977' },
  deleted: { color: '#FF8A80' },
  selector: { color: '#C5DFB3' },
  'attr-name': { color: '#FFD4BC' },
  string: { color: '#C9DFAF' },
  char: { color: '#C9DFAF' },
  builtin: { color: '#FFB894' },
  inserted: { color: '#C9DFAF' },
  operator: { color: '#E8A58F' },
  entity: { color: '#F7B977' },
  url: { color: '#C9DFAF' },
  variable: { color: '#F5E4DC' },
  atrule: { color: '#FF9E7D' },
  'attr-value': { color: '#C9DFAF' },
  function: { color: '#FFF5EE' },
  'class-name': { color: '#F9C482' },
  keyword: { color: '#FF9370', fontWeight: '500' },
  regex: { color: '#C9DFAF' },
  important: { color: '#FFF5EE', fontWeight: '600' },
}

const LANGUAGE_MAP = {
  py: 'python',
  python: 'python',
  js: 'javascript',
  javascript: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  typescript: 'typescript',
  tsx: 'tsx',
  java: 'java',
  html: 'markup',
  xml: 'markup',
  css: 'css',
  json: 'json',
  sql: 'sql',
  md: 'markdown',
  markdown: 'markdown',
  yaml: 'yaml',
  yml: 'yaml',
  properties: 'properties',
  c: 'c',
  cpp: 'cpp',
  cs: 'csharp',
  csharp: 'csharp',
  go: 'go',
  php: 'php',
  sh: 'bash',
  bash: 'bash',
}

export function normalizeLanguage(lang = '') {
  const key = String(lang).toLowerCase().trim()
  return LANGUAGE_MAP[key] || 'text'
}

export function CodeBlock({
  code = '',
  language = 'text',
  title = '',
  startLine = 1,
  showLineNumbers = true,
  highlightRange = null,
  maxHeight = null,
}) {
  const [copied, setCopied] = useState(false)
  const prismLang = normalizeLanguage(language)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="rounded-xl bg-[#120509] border border-[#FFC4A8]/20 overflow-hidden shadow-[0_14px_30px_-18px_rgba(8,2,4,0.85)]">
      {(title || language) && (
        <div className="flex items-center justify-between gap-[8px] px-[12px] py-[8px] bg-[#210910] border-b border-[#FFC4A8]/15">
          <div className="flex items-center gap-[8px] min-w-0">
            <span className="font-mono caption-4 text-[#FFF5EE] truncate">
              {title || prismLang}
            </span>
            {title && language && (
              <span className="font-mono caption-5 text-[#F6C8B5] px-[8px] py-[2px] rounded-md bg-[#FF7A59]/15 border border-[#FF9E7A]/30 shrink-0">
                {prismLang}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-[4px] px-[8px] py-[4px] rounded-md bg-[#FFF5EE]/10 hover:bg-[#FF7A59]/25 border border-[#FFC4A8]/25 caption-4 text-[#FFF5EE] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0 cursor-pointer"
            aria-label={copied ? 'Code copied' : 'Copy code'}
          >
            {copied ? (
              <>
                <Check size={14} weight="bold" className="text-[#C9DFAF]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy size={14} weight="regular" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      )}
      <div
        className="overflow-auto p-[12px]"
        style={maxHeight ? { maxHeight } : undefined}
      >
        <SyntaxHighlighter
          language={prismLang}
          style={wineSyntaxTheme}
          showLineNumbers={showLineNumbers}
          startingLineNumber={startLine}
          wrapLines={Boolean(highlightRange)}
          lineNumberStyle={{
            minWidth: '2.5rem',
            paddingRight: '12px',
            color: '#8D5F5A',
            userSelect: 'none',
            fontFamily: '"Geist Mono", ui-monospace, monospace',
          }}
          lineProps={(lineNumber) => {
            if (
              highlightRange &&
              lineNumber >= highlightRange.start &&
              lineNumber <= highlightRange.end
            ) {
              return {
                style: {
                  display: 'block',
                  backgroundColor: 'rgba(255, 122, 89, 0.16)',
                  borderRadius: '4px',
                  marginLeft: '-4px',
                  paddingLeft: '4px',
                },
              }
            }
            return { style: { display: 'block' } }
          }}
          customStyle={{
            margin: 0,
            padding: 0,
            background: 'transparent',
            fontSize: '0.75rem',
            lineHeight: '1.35rem',
          }}
        >
          {code}
        </SyntaxHighlighter>
      </div>
    </div>
  )
}

import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeBlock } from './CodeBlock'

export function MarkdownAnswer({ content = '' }) {
  return (
    <div className="markdown-answer">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ node, className, children, ...props }) {
            const match = /language-([a-zA-Z0-9_-]+)/.exec(className || '')
            const raw = String(children).replace(/\n$/, '')
            const isMultiLine =
              raw.includes('\n') ||
              (node &&
                node.position &&
                node.position.start &&
                node.position.end &&
                node.position.start.line !== node.position.end.line)

            if (match || isMultiLine) {
              return (
                <CodeBlock
                  code={raw}
                  language={match ? match[1] : 'text'}
                  showLineNumbers={raw.split('\n').length > 2}
                />
              )
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            )
          },
          pre({ children }) {
            return <div className="my-[12px]">{children}</div>
          },
          h1({ children }) {
            return <h3 className="title-3 text-[#FFF9F4] mt-[16px] mb-[8px]">{children}</h3>
          },
          h2({ children }) {
            return <h3 className="title-3 text-[#FFF9F4] mt-[16px] mb-[8px]">{children}</h3>
          },
          h3({ children }) {
            return <h4 className="body-4 text-[#FFE4D4] mt-[14px] mb-[6px]">{children}</h4>
          },
          p({ children }) {
            return <p className="body-6 text-[#F4E2D9] mb-[10px] last:mb-0">{children}</p>
          },
          ul({ children }) {
            return <ul className="list-disc pl-[18px] space-y-[4px] mb-[10px]">{children}</ul>
          },
          ol({ children }) {
            return <ol className="list-decimal pl-[18px] space-y-[4px] mb-[10px]">{children}</ol>
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}

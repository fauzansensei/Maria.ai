import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface LiveFormatPreviewProps {
  content: string;
}

export const LiveFormatPreview: React.FC<LiveFormatPreviewProps> = ({ content }) => {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p: ({ children }) => <span>{children}</span>,
        strong: ({ children }) => <strong className="font-bold text-white">{children}</strong>,
        em: ({ children }) => <em className="italic text-white">{children}</em>,
        del: ({ children }) => <del className="line-through text-white/80">{children}</del>,
        code: ({ children }) => (
          <code className="px-1 py-0.5 rounded bg-white/20 font-mono text-[11px] text-emerald-300">
            {children}
          </code>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  );
};

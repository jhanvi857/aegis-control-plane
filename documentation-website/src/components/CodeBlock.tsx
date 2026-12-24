import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';

interface CodeBlockProps {
  code: string;
  language?: string;
  filename?: string;
}

export const CodeBlock: React.FC<CodeBlockProps> = ({
  code,
  language = 'bash',
  filename,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be restricted in non-HTTPS contexts
    }
  };

  return (
    <div className="my-5 rounded-xl border border-[#26262C] bg-[#0B0B0D] overflow-hidden shadow-sm">
      <div className="flex items-center justify-between px-4 py-2.5 bg-[#121215] border-b border-[#26262C]">
        <div className="flex items-center gap-2 text-xs text-[#A1A1AA] font-mono">
          <Terminal className="w-3.5 h-3.5 text-zinc-200" />
          <span>{filename || language}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium text-[#A1A1AA] hover:text-white hover:bg-[#23202B] transition-colors cursor-pointer"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[14px] leading-6 text-zinc-200 font-mono">
        <code>{code.trim()}</code>
      </pre>
    </div>
  );
};

import React, { useMemo, useRef, useState } from 'react';
import {
  Bold,
  Check,
  CheckSquare,
  Clock,
  Heading1,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatDurationSeconds } from '../lib/api';
import type { NoteBlock, NoteBlockType } from '../types/session';

export type NotesSaveStatus = 'saved' | 'saving' | 'offline' | 'error';

interface SessionNotesEditorProps {
  blocks: NoteBlock[];
  canEdit: boolean;
  saveStatus: NotesSaveStatus;
  partnerTypingName?: string | null;
  currentSessionSeconds?: number;
  isLive?: boolean;
  hasRecording?: boolean;
  onChangeBlocks: (nextBlocks: NoteBlock[]) => void;
  onTyping?: () => void;
  onSeekTimestamp?: (sec: number) => void;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

// Safely render **bold**, *italic*, and [label](https://...) or bare https:// URLs without innerHTML
function renderFormattedInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const pattern = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s]+|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('[') && token.includes('](')) {
      const splitIdx = token.indexOf('](');
      const label = token.slice(1, splitIdx);
      const url = token.slice(splitIdx + 2, -1);
      if (isSafeHttpUrl(url)) {
        tokens.push(
          <a
            key={`lnk-${keyIdx++}`}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 underline hover:text-blue-800"
            onClick={(e) => e.stopPropagation()}
          >
            {label}
          </a>
        );
      } else {
        tokens.push(token);
      }
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      if (isSafeHttpUrl(token)) {
        tokens.push(
          <a
            key={`url-${keyIdx++}`}
            href={token}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 underline hover:text-blue-800 break-all"
            onClick={(e) => e.stopPropagation()}
          >
            {token}
          </a>
        );
      } else {
        tokens.push(token);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      tokens.push(token);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export const SessionNotesEditor: React.FC<SessionNotesEditorProps> = ({
  blocks,
  canEdit,
  saveStatus,
  partnerTypingName,
  currentSessionSeconds = 0,
  isLive = true,
  hasRecording = false,
  onChangeBlocks,
  onTyping,
  onSeekTimestamp,
}) => {
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [quickText, setQuickText] = useState('');
  const [quickTimestamp, setQuickTimestamp] = useState(true);
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  const inputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());

  const numberedIndices = useMemo(() => {
    const map = new Map<string, number>();
    let counter = 0;
    for (const b of blocks) {
      if (b.type === 'numbered') {
        counter += 1;
        map.set(b.id, counter);
      } else {
        counter = 0;
      }
    }
    return map;
  }, [blocks]);

  const activeBlock = blocks.find((b) => b.id === focusedBlockId) || blocks[blocks.length - 1];

  const updateBlock = (id: string, patch: Partial<NoteBlock>) => {
    if (!canEdit) return;
    onTyping?.();
    onChangeBlocks(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const insertBlockAfter = (afterId: string | null, type: NoteBlockType, text = '', timestampSec: number | null = null) => {
    if (!canEdit) return;
    const newBlock: NoteBlock = {
      id: crypto.randomUUID(),
      type,
      text,
      checked: type === 'checklist' ? false : undefined,
      timestampSec,
    };

    const next = [...blocks];
    if (!afterId) {
      next.push(newBlock);
    } else {
      const idx = next.findIndex((b) => b.id === afterId);
      if (idx === -1) next.push(newBlock);
      else next.splice(idx + 1, 0, newBlock);
    }
    onChangeBlocks(next);
    setFocusedBlockId(newBlock.id);
    window.setTimeout(() => {
      const el = inputRefs.current.get(newBlock.id);
      if (el) {
        el.focus();
      }
    }, 10);
  };

  const removeBlock = (id: string) => {
    if (!canEdit) return;
    if (blocks.length <= 1) {
      onChangeBlocks([{ id: blocks[0].id, type: 'paragraph', text: '' }]);
      return;
    }
    const idx = blocks.findIndex((b) => b.id === id);
    const next = blocks.filter((b) => b.id !== id);
    onChangeBlocks(next);
    const prev = next[Math.max(0, idx - 1)];
    if (prev) {
      setFocusedBlockId(prev.id);
      window.setTimeout(() => {
        inputRefs.current.get(prev.id)?.focus();
      }, 10);
    }
  };

  const wrapSelectionOrAppend = (marker: '**' | '*') => {
    if (!canEdit || !activeBlock) return;
    const el = inputRefs.current.get(activeBlock.id);
    if (!el) {
      updateBlock(activeBlock.id, { text: `${activeBlock.text}${marker}text${marker}` });
      return;
    }
    const start = el.selectionStart ?? activeBlock.text.length;
    const end = el.selectionEnd ?? activeBlock.text.length;
    const selected = activeBlock.text.slice(start, end) || 'text';
    const nextText =
      activeBlock.text.slice(0, start) + marker + selected + marker + activeBlock.text.slice(end);
    updateBlock(activeBlock.id, { text: nextText });
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + marker.length, start + marker.length + selected.length);
    }, 10);
  };

  const handleInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const trimmedUrl = linkUrl.trim();
    if (!isSafeHttpUrl(trimmedUrl)) return;
    const label = linkLabel.trim() || trimmedUrl;
    const md = `[${label}](${trimmedUrl})`;
    if (activeBlock) {
      const prefix = activeBlock.text && !activeBlock.text.endsWith(' ') ? ' ' : '';
      updateBlock(activeBlock.id, { text: `${activeBlock.text}${prefix}${md}` });
    } else {
      insertBlockAfter(null, 'paragraph', md);
    }
    setLinkLabel('');
    setLinkUrl('');
    setLinkPromptOpen(false);
  };

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !quickText.trim()) return;
    insertBlockAfter(
      blocks[blocks.length - 1]?.id || null,
      'paragraph',
      quickText.trim(),
      isLive && quickTimestamp ? Math.floor(currentSessionSeconds) : null
    );
    setQuickText('');
  };

  const setActiveType = (type: NoteBlockType) => {
    if (!canEdit) return;
    if (!activeBlock) {
      insertBlockAfter(null, type);
      return;
    }
    const toggledType = activeBlock.type === type ? 'paragraph' : type;
    updateBlock(activeBlock.id, {
      type: toggledType,
      checked: toggledType === 'checklist' ? Boolean(activeBlock.checked) : undefined,
    });
  };

  const statusLabel =
    saveStatus === 'saving'
      ? 'Saving...'
      : saveStatus === 'offline'
      ? 'Offline — changes queued'
      : saveStatus === 'error'
      ? 'Failed to save'
      : 'Saved';

  const statusColor =
    saveStatus === 'saving'
      ? 'text-blue-600'
      : saveStatus === 'offline'
      ? 'text-amber-600'
      : saveStatus === 'error'
      ? 'text-red-600'
      : 'text-slate-500';

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Formatting toolbar + save status */}
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
        {canEdit ? (
          <div className="flex items-center flex-wrap gap-0.5">
            <button
              type="button"
              title="Heading 1"
              onClick={() => setActiveType('h1')}
              className={`p-1.5 rounded hover:bg-slate-200 transition-colors cursor-pointer ${
                activeBlock?.type === 'h1' ? 'bg-slate-200 text-blue-700' : 'text-slate-600'
              }`}
            >
              <Heading1 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Heading 2"
              onClick={() => setActiveType('h2')}
              className={`p-1.5 rounded hover:bg-slate-200 transition-colors cursor-pointer ${
                activeBlock?.type === 'h2' ? 'bg-slate-200 text-blue-700' : 'text-slate-600'
              }`}
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-4 bg-slate-200 mx-1" />
            <button
              type="button"
              title="Bold (**text**)"
              onClick={() => wrapSelectionOrAppend('**')}
              className="p-1.5 rounded text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Italic (*text*)"
              onClick={() => wrapSelectionOrAppend('*')}
              className="p-1.5 rounded text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-4 bg-slate-200 mx-1" />
            <button
              type="button"
              title="Bulleted list"
              onClick={() => setActiveType('bullet')}
              className={`p-1.5 rounded hover:bg-slate-200 transition-colors cursor-pointer ${
                activeBlock?.type === 'bullet' ? 'bg-slate-200 text-blue-700' : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Numbered list"
              onClick={() => setActiveType('numbered')}
              className={`p-1.5 rounded hover:bg-slate-200 transition-colors cursor-pointer ${
                activeBlock?.type === 'numbered' ? 'bg-slate-200 text-blue-700' : 'text-slate-600'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Checklist / Action item"
              onClick={() => setActiveType('checklist')}
              className={`p-1.5 rounded hover:bg-slate-200 transition-colors cursor-pointer ${
                activeBlock?.type === 'checklist' ? 'bg-slate-200 text-blue-700' : 'text-slate-600'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Insert link"
              onClick={() => setLinkPromptOpen((v) => !v)}
              className="p-1.5 rounded text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
            {isLive && (
              <button
                type="button"
                title="Add timestamped note"
                onClick={() =>
                  insertBlockAfter(
                    activeBlock?.id || null,
                    'paragraph',
                    '',
                    Math.floor(currentSessionSeconds)
                  )
                }
                className="ml-1 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors cursor-pointer"
              >
                <Clock className="w-3 h-3" />
                <span className="font-mono">{formatDurationSeconds(currentSessionSeconds)}</span>
              </button>
            )}
          </div>
        ) : (
          <span className="text-xs font-medium text-slate-500">Read-only notes</span>
        )}

        <span className={`text-[11px] font-medium whitespace-nowrap ${statusColor}`}>
          {statusLabel}
        </span>
      </div>

      {/* Inline link builder */}
      {linkPromptOpen && canEdit && (
        <form
          onSubmit={handleInsertLink}
          className="px-3 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Link text"
              className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-600"
            />
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://..."
              required
              className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-600"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setLinkPromptOpen(false)}
              className="px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer"
            >
              Insert Link
            </button>
          </div>
        </form>
      )}

      {/* Partner typing indicator */}
      {partnerTypingName && (
        <div className="px-3 py-1 bg-blue-50/70 border-b border-blue-100 text-[11px] text-blue-700">
          {partnerTypingName} is editing notes...
        </div>
      )}

      {/* Structured Blocks Canvas */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-1.5">
        {blocks.map((block) => {
          const isEditing = canEdit && focusedBlockId === block.id;
          const numIndex = numberedIndices.get(block.id);

          const textClass =
            block.type === 'h1'
              ? 'text-lg font-bold text-slate-900 leading-snug'
              : block.type === 'h2'
              ? 'text-sm font-semibold text-slate-900 leading-snug pt-1'
              : block.type === 'checklist' && block.checked
              ? 'text-sm text-slate-400 line-through leading-relaxed'
              : 'text-sm text-slate-700 leading-relaxed';

          return (
            <div key={block.id} className="group flex items-start gap-2 rounded-md hover:bg-slate-50/80 px-1.5 py-0.5">
              {/* List / Checklist Prefix */}
              {block.type === 'bullet' && (
                <span className="mt-2 w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
              )}
              {block.type === 'numbered' && (
                <span className="mt-0.5 text-xs font-mono text-slate-500 w-4 shrink-0 text-right">
                  {numIndex}.
                </span>
              )}
              {block.type === 'checklist' && (
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => updateBlock(block.id, { checked: !block.checked })}
                  aria-label={block.checked ? 'Mark action item incomplete' : 'Mark action item complete'}
                  className={`mt-1 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    block.checked
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white border-slate-300 hover:border-blue-500'
                  }`}
                >
                  {block.checked && <Check className="w-3 h-3" />}
                </button>
              )}

              {/* Timestamp chip */}
              {typeof block.timestampSec === 'number' && (
                <button
                  type="button"
                  onClick={() => onSeekTimestamp?.(block.timestampSec!)}
                  disabled={!onSeekTimestamp || !hasRecording}
                  title={
                    hasRecording
                      ? `Jump recording to ${formatDurationSeconds(block.timestampSec)}`
                      : `Logged at ${formatDurationSeconds(block.timestampSec)}`
                  }
                  className={`mt-0.5 px-1.5 py-0.5 font-mono text-[11px] rounded shrink-0 transition-colors ${
                    hasRecording && onSeekTimestamp
                      ? 'bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {formatDurationSeconds(block.timestampSec)}
                </button>
              )}

              {/* Block content: textarea when focused, rich inline text when blurred */}
              <div className="flex-1 min-w-0">
                {isEditing ? (
                  <textarea
                    ref={(el) => {
                      if (el) inputRefs.current.set(block.id, el);
                      else inputRefs.current.delete(block.id);
                    }}
                    value={block.text}
                    autoFocus
                    rows={Math.max(1, Math.min(8, block.text.split('\n').length))}
                    onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                    onBlur={() => setFocusedBlockId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        const nextType: NoteBlockType =
                          block.type === 'bullet' ||
                          block.type === 'numbered' ||
                          block.type === 'checklist'
                            ? block.type
                            : 'paragraph';
                        insertBlockAfter(block.id, nextType);
                      } else if (e.key === 'Backspace' && block.text === '' && blocks.length > 1) {
                        e.preventDefault();
                        removeBlock(block.id);
                      }
                    }}
                    placeholder={
                      block.type === 'h1'
                        ? 'Heading 1'
                        : block.type === 'h2'
                        ? 'Heading 2'
                        : block.type === 'checklist'
                        ? 'Action item...'
                        : 'Write a note...'
                    }
                    className={`w-full bg-transparent focus:outline-none resize-none ${textClass}`}
                  />
                ) : (
                  <div
                    onClick={() => {
                      if (canEdit) setFocusedBlockId(block.id);
                    }}
                    className={`min-h-[24px] whitespace-pre-wrap break-words ${
                      canEdit ? 'cursor-text' : ''
                    } ${textClass}`}
                  >
                    {block.text ? (
                      renderFormattedInline(block.text)
                    ) : (
                      <span className="text-slate-400 font-normal">
                        {canEdit ? 'Click to write...' : ''}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {canEdit && blocks.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeBlock(block.id)}
                  title="Remove line"
                  aria-label="Remove note block"
                  className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        {canEdit && (
          <button
            type="button"
            onClick={() => insertBlockAfter(blocks[blocks.length - 1]?.id || null, 'paragraph')}
            className="mt-2 inline-flex items-center gap-1.5 px-2 py-1 text-xs text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add note line</span>
          </button>
        )}
      </div>

      {/* Quick note bar */}
      {canEdit && (
        <form
          onSubmit={handleQuickSubmit}
          className="p-2.5 border-t border-slate-200 bg-slate-50 flex items-center gap-2"
        >
          {isLive && (
            <button
              type="button"
              onClick={() => setQuickTimestamp((v) => !v)}
              title="Toggle automatic session timestamp on quick note"
              className={`px-2 py-1.5 text-[11px] font-mono rounded-md border transition-colors cursor-pointer shrink-0 ${
                quickTimestamp
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-white text-slate-500 border-slate-200'
              }`}
            >
              {quickTimestamp ? formatDurationSeconds(currentSessionSeconds) : 'No time'}
            </button>
          )}
          <input
            type="text"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            placeholder="Quick note (Enter to add)..."
            className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={!quickText.trim()}
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            Add
          </button>
        </form>
      )}
    </div>
  );
};

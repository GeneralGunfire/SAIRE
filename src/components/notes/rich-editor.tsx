import { useEffect, useRef, useState } from 'react'

import { mergeAttributes, Node, type Editor } from '@tiptap/core'
import Highlight from '@tiptap/extension-highlight'
import Placeholder from '@tiptap/extension-placeholder'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Bold, Heading2, Heading3, Highlighter, Italic, Link2, List, ListOrdered, Minus, Paperclip, Quote, Redo2, Underline as UnderlineIcon, Undo2 } from 'lucide-react'

import { docToText, type DocNode, type Ref } from '@/lib/notes/doc'
import { cn } from '@/lib/utils'

import './rte.css'

/** An inline chip that points at a source, dataset, analysis, finding, question or another note. */
export const Reference = Node.create({
  name: 'reference',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      kind: { default: 'source', parseHTML: el => el.getAttribute('data-kind'), renderHTML: a => ({ 'data-kind': a.kind }) },
      id: { default: '', parseHTML: el => el.getAttribute('data-id'), renderHTML: a => ({ 'data-id': a.id }) },
      label: { default: '', parseHTML: el => el.textContent, renderHTML: () => ({}) },
    }
  },
  parseHTML() {
    return [{ tag: 'span[data-ref]' }]
  },
  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-ref': '', class: 'rte-ref', title: `Open: ${node.attrs.label}` }), node.attrs.label as string]
  },
  renderText({ node }) {
    return `[${node.attrs.label}]`
  },
})

export const editorExtensions = (placeholder?: string) => [
  StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } } }),
  Highlight,
  Reference,
  Placeholder.configure({ placeholder: placeholder ?? 'Start writing…' }),
]

function Tool({ label, active, onClick, children, disabled }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button type='button' aria-label={label} title={label} aria-pressed={active} disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={onClick} className={cn('grid size-8 place-items-center rounded-md transition-colors disabled:opacity-40', active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}>
      {children}
    </button>
  )
}

/**
 * The rich-text editor shared by notes and articles. It reports every change as a document (JSON) and as plain text.
 * References are inserted from a picker the page provides (`onPickReference`), so this component knows nothing about
 * where sources or datasets live.
 */
export function RichEditor({ value, onChange, placeholder, onPickReference, onOpenReference, onEditor, readOnly, minHeight }: {
  value: DocNode
  onChange?: (doc: DocNode, text: string) => void
  placeholder?: string
  onPickReference?: () => void
  onOpenReference?: (r: Ref) => void
  onEditor?: (e: Editor) => void
  readOnly?: boolean
  minHeight?: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const editor = useEditor({
    extensions: editorExtensions(placeholder),
    content: value,
    editable: !readOnly,
    immediatelyRender: true,
    onUpdate: ({ editor: e }) => {
      const json = e.getJSON() as DocNode
      onChange?.(json, docToText(json))
    },
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Note text' } },
  })
  useEffect(() => {
    if (editor) onEditor?.(editor)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])
  useEffect(() => {
    editor?.setEditable(!readOnly)
  }, [editor, readOnly])

  const s = useEditorState({
    editor,
    selector: ctx => {
      const e = ctx.editor
      if (!e) return null
      return { bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), highlight: e.isActive('highlight'), h2: e.isActive('heading', { level: 2 }), h3: e.isActive('heading', { level: 3 }), bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), quote: e.isActive('blockquote'), link: e.isActive('link'), canUndo: e.can().undo(), canRedo: e.can().redo() }
    },
  })

  const [linkOpen, setLinkOpen] = useState(false)
  const [href, setHref] = useState('')
  const applyLink = () => {
    if (!editor) return
    const url = href.trim()
    if (!url) editor.chain().focus().extendMarkRange('link').unsetLink().run()
    else if (/^https?:\/\//i.test(url)) editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
    setLinkOpen(false)
    setHref('')
  }

  if (!editor) return null
  const c = editor.chain().focus()
  return (
    <div className='rounded-xl border bg-white'>
      {!readOnly && (
        <div className='flex flex-wrap items-center gap-0.5 border-b px-2 py-1.5' role='toolbar' aria-label='Formatting'>
          <Tool label='Bold' active={s?.bold} onClick={() => c.toggleBold().run()}><Bold className='size-4' /></Tool>
          <Tool label='Italic' active={s?.italic} onClick={() => c.toggleItalic().run()}><Italic className='size-4' /></Tool>
          <Tool label='Underline' active={s?.underline} onClick={() => c.toggleUnderline().run()}><UnderlineIcon className='size-4' /></Tool>
          <Tool label='Highlight' active={s?.highlight} onClick={() => c.toggleHighlight().run()}><Highlighter className='size-4' /></Tool>
          <span className='bg-border mx-1 h-5 w-px' aria-hidden='true' />
          <Tool label='Heading' active={s?.h2} onClick={() => c.toggleHeading({ level: 2 }).run()}><Heading2 className='size-4' /></Tool>
          <Tool label='Subheading' active={s?.h3} onClick={() => c.toggleHeading({ level: 3 }).run()}><Heading3 className='size-4' /></Tool>
          <Tool label='Bulleted list' active={s?.bullet} onClick={() => c.toggleBulletList().run()}><List className='size-4' /></Tool>
          <Tool label='Numbered list' active={s?.ordered} onClick={() => c.toggleOrderedList().run()}><ListOrdered className='size-4' /></Tool>
          <Tool label='Quote' active={s?.quote} onClick={() => c.toggleBlockquote().run()}><Quote className='size-4' /></Tool>
          <Tool label='Divider' onClick={() => c.setHorizontalRule().run()}><Minus className='size-4' /></Tool>
          <Tool label='Link' active={s?.link} onClick={() => { setHref((editor.getAttributes('link').href as string) ?? ''); setLinkOpen(o => !o) }}><Link2 className='size-4' /></Tool>
          {onPickReference && <Tool label='Insert a reference' onClick={onPickReference}><Paperclip className='size-4' /></Tool>}
          <span className='bg-border mx-1 h-5 w-px' aria-hidden='true' />
          <Tool label='Undo' disabled={!s?.canUndo} onClick={() => c.undo().run()}><Undo2 className='size-4' /></Tool>
          <Tool label='Redo' disabled={!s?.canRedo} onClick={() => c.redo().run()}><Redo2 className='size-4' /></Tool>
        </div>
      )}
      {linkOpen && !readOnly && (
        <form className='flex flex-wrap items-center gap-2 border-b px-3 py-2' onSubmit={e => { e.preventDefault(); applyLink() }}>
          <input aria-label='Web address' autoFocus className='border-input h-8 min-w-0 flex-1 rounded-md border px-2 text-sm' placeholder='https://… (leave empty to remove the link)' value={href} onChange={e => setHref(e.target.value)} />
          <button type='submit' className='hover:bg-muted h-8 rounded-md border px-3 text-xs font-medium'>Apply</button>
          <button type='button' className='hover:bg-muted h-8 rounded-md border px-3 text-xs' onClick={() => setLinkOpen(false)}>Cancel</button>
        </form>
      )}
      <div
        ref={wrap}
        className='rte'
        data-readonly={readOnly ? 'true' : 'false'}
        style={minHeight ? ({ ['--rte-min' as string]: minHeight } as React.CSSProperties) : undefined}
        onClick={e => {
          const el = (e.target as HTMLElement).closest('[data-ref]') as HTMLElement | null
          if (el && onOpenReference) onOpenReference({ kind: el.getAttribute('data-kind') as Ref['kind'], id: el.getAttribute('data-id') ?? '', label: el.textContent ?? '' })
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}

export function insertReference(editor: Editor, r: Ref) {
  editor.chain().focus().insertContent([{ type: 'reference', attrs: { kind: r.kind, id: r.id, label: r.label } }, { type: 'text', text: ' ' }]).run()
}

/** Adds a paragraph at the end, marked as coming from Claude, for the researcher to edit or delete. */
export function appendFromClaude(editor: Editor, text: string) {
  const paras = text.split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
  editor
    .chain()
    .focus('end')
    .insertContent([
      { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'From Claude (not yet reviewed)' }] },
      ...paras.map(p => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })),
    ])
    .run()
}

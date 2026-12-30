import GalleryBlock, { GalleryDialog } from './GalleryBlock'
import { MediaPicker } from './MediaPicker'
import { useFileDrop, uploadBatch } from './mediaUpload'
import { Select } from '@/components/ui/select'
import { startTransition } from 'react'
import { AnimatePresence } from 'motion/react'
import { useAsk } from './dialogs'
import { useEffect, useState } from 'react'
import MediaNode from './MediaNode'
import { ReactNodeViewRenderer, EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { Node } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import TextAlign from '@tiptap/extension-text-align'
import CharacterCount from '@tiptap/extension-character-count'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Highlighter,
  Link,
  Quote,
  List,
  ListOrdered,
  Undo,
  Redo,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Table,
  Images,
  Paperclip,
  Minus,
} from 'lucide-react'
import { can, language, t } from './core'
import { ErrorText } from './ui'
function mediaAttributes(display) {
  return {
    mediaId: { default: null },
    mimeType: { default: null },
    name: { default: null },
    display: { default: display },
    widthPercent: { default: 100 },
    readerHeight: { default: 500 },
  }
}
const picture = Image.extend({
  addAttributes() {
    return { ...mediaAttributes('embed'), alt: { default: '' }, title: { default: null } }
  },
  addNodeView() {
    return ReactNodeViewRenderer(MediaNode)
  },
  parseHTML() {
    return []
  },
  renderHTML({ node }) {
    const { mediaId, alt, title } = node.attrs
    return ['img', { src: '/api/media/' + Number(mediaId) + '/preview', alt, title }]
  },
})
const file = Node.create({
  name: 'file',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return mediaAttributes('preview')
  },
  addNodeView() {
    return ReactNodeViewRenderer(MediaNode)
  },
  renderHTML({ node }) {
    return ['span', { class: 'attachment' }, '↳ ' + (node.attrs.name || 'PDF')]
  },
})
const gallery = Node.create({
  name: 'gallery',
  group: 'block',
  content: 'image{2,}',
  atom: true,
  isolating: true,
  draggable: true,
  addNodeView() {
    return ReactNodeViewRenderer(GalleryBlock)
  },
  renderHTML() {
    return ['section', { 'data-gallery': '' }, 0]
  },
})
const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3, 4] },
    link: { openOnClick: false, defaultProtocol: 'https' },
  }),
  Highlight,
  picture,
  file,
  file.extend({ name: 'attachment' }),
  TableKit,
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  CharacterCount,
  Placeholder.configure({ placeholder: () => t('Text schreiben …', 'Start writing …') }),
]
async function insertMedia(editor, items, ask, pos) {
  const nodes = []
  for (const item of items) {
    const image = item.mime_type.startsWith('image/')
    const attrs = { mediaId: item.id, name: item.original_filename, mimeType: item.mime_type }
    if (item.mime_type === 'video/mp4') attrs.display = 'embed'
    if (image) {
      attrs.alt = await ask(t('Alternativtext', 'Alternative text'), {
        title: t('Bild einfügen', 'Insert image'),
        input: item.alt_text || '',
      })
      if (attrs.alt === null) continue
    }
    nodes.push({ type: image ? 'image' : 'file', attrs })
  }
  if (!nodes.length || editor.isDestroyed) return false
  const chain = editor.chain().focus()
  return (
    pos == null
      ? chain.insertContent(nodes)
      : chain.insertContentAt(Math.min(pos, editor.state.doc.content.size), nodes)
  ).run()
}

function Tools({ editor, user }) {
  const [media, show] = useState(false)
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      block: [2, 3, 4].find((level) => e.isActive('heading', { level })) || 0,
      table: e.isActive('table'),
      selection: e.state.selection.from,
      marks: e.state.storedMarks,
      transaction: e.state.doc,
    }),
  })
  const ask = useAsk()
  async function link() {
    const href = await ask(t('Link (leer zum Entfernen)', 'Link (leave empty to remove)'), {
      title: 'Link',
      input: editor.getAttributes('link').href || 'https://',
      pattern: '(https?://|mailto:|tel:).+',
    })
    if (href === null) return
    const c = editor.chain().focus().extendMarkRange('link')
    if (!href) c.unsetLink().run()
    else if (/^(https?:\/\/|mailto:|tel:)/i.test(href)) c.setLink({ href }).run()
  }
  const tools = [
    [Undo, t('Rückgängig', 'Undo'), 'undo'],
    [Redo, t('Wiederholen', 'Redo'), 'redo'],
    [Bold, t('Fett', 'Bold'), 'toggleBold', 'bold'],
    [Italic, t('Kursiv', 'Italic'), 'toggleItalic', 'italic'],
    [Underline, t('Unterstreichen', 'Underline'), 'toggleUnderline', 'underline'],
    [Strikethrough, t('Durchstreichen', 'Strike'), 'toggleStrike', 'strike'],
    [Highlighter, t('Markieren', 'Highlight'), 'toggleHighlight', 'highlight'],
    [Link, 'Link', link, 'link'],
    [List, t('Liste', 'List'), 'toggleBulletList', 'bulletList'],
    [ListOrdered, t('Nummerierung', 'Ordered list'), 'toggleOrderedList', 'orderedList'],
    [Quote, t('Zitat', 'Quote'), 'toggleBlockquote', 'blockquote'],
    ...[AlignLeft, AlignCenter, AlignRight].map((Icon, i) => {
      const a = ['left', 'center', 'right'][i]
      return [
        Icon,
        t(['Links', 'Zentriert', 'Rechts'][i], a),
        () => editor.chain().focus().setTextAlign(a).run(),
        { textAlign: a },
      ]
    }),
    [Minus, t('Trennlinie', 'Divider'), 'setHorizontalRule'],
    [Table, t('Tabelle', 'Table'), 'insertTable'],
    ...(can(user, 'media.read')
      ? [
          [Images, t('Bildergalerie', 'Image gallery'), () => show('gallery')],
          [
            Paperclip,
            t('Medien einfügen', 'Insert media'),
            () => startTransition(() => show(true)),
          ],
        ]
      : []),
  ]
  return (
    <div className="toolbar">
      <Select
        editor
        label={t('Textstil', 'Text style')}
        value={state.block}
        onChange={(value) => {
          const level = +value
          const c = editor.chain().focus()
          ;(level ? c.setHeading({ level }) : c.setParagraph()).run()
        }}
        options={[
          [0, t('Absatz', 'Paragraph')],
          ...[2, 3, 4].map((i) => [i, t('Überschrift', 'Heading') + ' ' + i]),
        ]}
      />
      {tools.map(([Icon, label, cmd, mark]) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-pressed={mark ? editor.isActive(mark) : undefined}
          onClick={() => (typeof cmd === 'function' ? cmd() : editor.chain().focus()[cmd]().run())}
        >
          <Icon />
        </button>
      ))}
      {state.table &&
        Object.entries({
          addRowAfter: t('+ Zeile', '+ Row'),
          addColumnAfter: t('+ Spalte', '+ Column'),
          deleteRow: t('− Zeile', '− Row'),
          deleteColumn: t('− Spalte', '− Column'),
          deleteTable: t('Tabelle löschen', 'Delete table'),
        }).map(([cmd, label]) => (
          <button key={cmd} type="button" onClick={() => editor.chain().focus()[cmd]().run()}>
            {label}
          </button>
        ))}
      <AnimatePresence>
        {media === 'gallery' ? (
          <GalleryDialog
            user={user}
            close={() => show(false)}
            save={(node) => editor.chain().focus().insertContent(node).run()}
          />
        ) : (
          media && (
            <MediaPicker
              user={user}
              close={() => show(false)}
              pick={async (m, items = [m]) => {
                if (await insertMedia(editor, items, ask)) show(false)
              }}
            />
          )
        )}
      </AnimatePresence>
    </div>
  )
}
export default function RichText({ user, content, change, editable = false }) {
  const locale = language
  const [count, set] = useState(null)
  const editor = useEditor({
    extensions: [...extensions, gallery.configure({ user })],
    editable,
    content,
    enableContentCheck: true,
    onContentError: () => change?.(null),
    onUpdate: ({ editor }) => {
      set(editor.storage.characterCount.words())
      change?.(editor.getJSON())
    },
  })
  useEffect(() => {
    if (editor && !editor.isDestroyed && editor.isEmpty)
      editor.view.dispatch(editor.state.tr.setMeta('addToHistory', false))
  }, [editor, locale])
  const ask = useAsk()
  const drop = useFileDrop(
    editable && can(user, 'media.create') && can(user, 'media.read'),
    async (files, event) => {
      const pos =
        editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ??
        editor.state.selection.from
      const items = await uploadBatch(files)
      if (!editor.isDestroyed) await insertMedia(editor, items, ask, pos)
    },
  )
  useEffect(() => {
    if (!editor || !editable) return
    // Keep an accidental drop beside the text from navigating away from a draft.
    function preventNavigation(event) {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    window.addEventListener('dragover', preventNavigation)
    window.addEventListener('drop', preventNavigation)
    return () => {
      window.removeEventListener('dragover', preventNavigation)
      window.removeEventListener('drop', preventNavigation)
    }
  }, [editor, editable])
  if (!editor) return null
  return (
    <section className="rich" {...drop.props}>
      <ErrorText error={drop.error} />
      {drop.busy && (
        <small role="status">{t('Dateien werden eingefügt …', 'Inserting files…')}</small>
      )}
      {editable && <Tools editor={editor} user={user} />}
      <EditorContent editor={editor} />
      {editable && (
        <small>
          {count ?? editor.storage.characterCount.words()} {t('Wörter', 'words')}
        </small>
      )}
    </section>
  )
}

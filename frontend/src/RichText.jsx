import { Select } from '@/components/ui/select'
import { startTransition } from 'react'
import { AnimatePresence } from 'motion/react'
import { useAsk } from './dialogs'
import { useEffect, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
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
  Paperclip,
  Minus,
  Upload,
} from 'lucide-react'
import { api, can, language, t, useData, useTask } from './core'
import { Dialog, ErrorText, Load } from './ui'
const picture = Image.extend({
  addAttributes() {
    return { mediaId: { default: null }, alt: { default: '' }, title: { default: null } }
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
    return { mediaId: { default: null }, name: { default: null } }
  },
  renderHTML({ node }) {
    return [
      'a',
      { href: '/media/' + Number(node.attrs.mediaId) + '/download', class: 'attachment' },
      '↳ ' + (node.attrs.name || 'PDF'),
    ]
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
export function MediaPicker({ user, close, pick, images = false }) {
  const [offset, set] = useState(0),
    { busy, run, error } = useTask()
  const source = useData('media?limit=18&offset=' + offset)
  const items = source.data?.items.filter((m) => !images || m.mime_type.startsWith('image/'))
  return (
    <Dialog title={t('Medien auswählen', 'Choose media')} close={close}>
      {can(user, 'media.create') && (
        <label className="upload">
          <Upload />
          {t('Hochladen', 'Upload')}
          <input
            disabled={busy}
            type="file"
            accept={'.png,.jpg,.jpeg,.webp' + (images ? '' : ',.pdf')}
            onChange={(e) => {
              const f = e.target.files[0]
              if (!f) return
              const data = new FormData()
              data.append('file', f)
              run(async () => {
                const uploaded = await api('media', 'POST', data)
                source.refresh()
                await pick(uploaded)
              })
            }}
          />
        </label>
      )}
      <ErrorText error={error} />
      <Load source={source}>
        <div className="gallery">
          {items?.map((m) => (
            <button type="button" disabled={busy} key={m.id} onClick={() => pick(m)}>
              {m.mime_type.startsWith('image/') ? (
                <img src={m.urls.preview} alt={m.alt_text || ''} />
              ) : (
                <Paperclip />
              )}
              <small>{m.original_filename}</small>
            </button>
          ))}
        </div>
        {!items?.length && (
          <p>{t('Keine passenden Dateien auf dieser Seite.', 'No matching files on this page.')}</p>
        )}
        <div className="row">
          <button disabled={!offset} onClick={() => startTransition(() => set(offset - 18))}>
            {t('Zurück', 'Previous')}
          </button>
          <button
            disabled={source.data?.items.length !== 18}
            onClick={() => startTransition(() => set(offset + 18))}
          >
            {t('Weiter', 'Next')}
          </button>
        </div>
      </Load>
    </Dialog>
  )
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
      ? [[Paperclip, t('Medien einfügen', 'Insert media'), () => startTransition(() => show(true))]]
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
        {media && (
          <MediaPicker
            user={user}
            close={() => show(false)}
            pick={async (m) => {
              const isImage = m.mime_type.startsWith('image/')
              const alt = isImage
                ? await ask(t('Alternativtext', 'Alternative text'), {
                    title: t('Bild einfügen', 'Insert image'),
                    input: m.alt_text || '',
                  })
                : null
              if (isImage && alt === null) return
              editor
                .chain()
                .focus()
                .insertContent({
                  type: isImage ? 'image' : 'file',
                  attrs: { mediaId: m.id, alt, name: m.original_filename },
                })
                .run()
              show(false)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
export default function RichText({ user, content, change, editable = false }) {
  const locale = language
  const [count, set] = useState(null)
  const editor = useEditor({
    extensions,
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
  if (!editor) return null
  return (
    <section className="rich">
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

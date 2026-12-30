import { useState } from 'react'
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensors,
  useSensor,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { api, t, useTask } from './core'
import { ErrorText } from './ui'

function Row({ row, disabled, children }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: row.code, disabled })
  const label = t('Verschieben', 'Move') + ' · ' + row.name
  return (
    <div
      ref={setNodeRef}
      className={'language-row' + (isDragging ? ' dragging' : '')}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button
        type="button"
        className="icon grip"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        disabled={disabled}
        aria-label={label}
        title={label}
      >
        <GripVertical />
      </button>
      {children}
    </div>
  )
}

export default function LanguageOrder({ items, refresh, render }) {
  const [pending, setPending] = useState(null)
  const { run, error, busy } = useTask()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const rows = pending || items
  const codes = rows.map((row) => row.code)
  function drop({ active, over }) {
    if (!over || active.id === over.id || busy) return
    const from = codes.indexOf(active.id),
      to = codes.indexOf(over.id)
    if (from < 0 || to < 0) return
    const next = arrayMove(rows, from, to)
    run(async () => {
      setPending(next)
      try {
        await api('languages/order', 'PUT', { codes: next.map((row) => row.code) })
      } finally {
        await refresh()
        setPending(null)
      }
    })
  }
  return (
    <>
      <small>
        {t(
          'Am Griff ziehen oder mit Leertaste und Pfeiltasten sortieren. Änderungen werden sofort gespeichert.',
          'Drag a handle or use Space and the arrow keys to reorder. Changes are saved immediately.',
        )}
      </small>
      <ErrorText error={error} />
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drop}>
        <SortableContext items={codes} strategy={verticalListSortingStrategy}>
          {rows.map((row, index) => (
            <Row key={row.code} row={row} disabled={busy}>
              {render({ ...row, sort_order: index + 1 })}
            </Row>
          ))}
        </SortableContext>
      </DndContext>
    </>
  )
}

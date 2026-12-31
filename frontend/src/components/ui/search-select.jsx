import { useEffect, useId, useRef, useState } from 'react'
import { Popover } from 'radix-ui'
import { Check, ChevronDown, Search } from 'lucide-react'
import { Input } from './input'

function normalize(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

export function SearchSelect({
  label,
  value,
  options,
  onChange,
  placeholder,
  searchLabel,
  empty,
  required,
  container,
  showPath = false,
}) {
  const [open, setOpen] = useState(false)
  const [query, search] = useState('')
  const [index, focus] = useState(0)
  const list = useId()
  const selected = options.find(([id]) => id === value)
  const words = normalize(query).split(/\s+/)
  const matches = options.filter(([id, name]) => {
    const text = normalize(showPath ? name + ' ' + id : name)
    return words.every((word) => text.includes(word))
  })
  const active = matches[index]
  function toggle(next) {
    setOpen(next)
    if (next) {
      search('')
      focus(Math.max(0, options.indexOf(selected)))
    }
  }
  function choose(id) {
    onChange(id)
    setOpen(false)
  }
  const target = useRef(null)
  useEffect(() => {
    if (open) target.current?.scrollIntoView({ block: 'nearest' })
  }, [open, index, query])
  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger
        type="button"
        className="choice-trigger"
        data-slot="select-trigger"
        aria-label={label}
      >
        <span>{selected?.[1] || placeholder}</span>
        <ChevronDown />
      </Popover.Trigger>
      {required && (
        <input
          className="sr-only"
          aria-label={label}
          tabIndex={-1}
          required
          value={value || ''}
          onChange={() => {}}
          onInvalid={(event) => {
            event.preventDefault()
            toggle(true)
          }}
        />
      )}
      <Popover.Portal container={container}>
        <Popover.Content
          className="choice-menu searchable-menu"
          sideOffset={6}
          collisionPadding={10}
          aria-label={label}
        >
          <div className="relative p-1">
            <Search className="absolute left-4 top-4" />
            <Input
              className="pl-9"
              role="combobox"
              aria-label={searchLabel}
              placeholder={searchLabel}
              autoComplete="off"
              aria-expanded="true"
              aria-controls={list}
              aria-autocomplete="list"
              aria-activedescendant={active ? list + '-' + active[0] : undefined}
              value={query}
              onChange={(e) => {
                search(e.target.value)
                focus(0)
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (active) choose(active[0])
                }
                if (['ArrowDown', 'ArrowUp'].includes(e.key) && matches.length) {
                  e.preventDefault()
                  focus(
                    (index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length,
                  )
                }
              }}
            />
          </div>
          <div
            role="listbox"
            id={list}
            aria-label={label}
            className="overflow-y-auto overscroll-contain"
          >
            {matches.map(([id, text], i) => (
              <div
                ref={i === index ? target : null}
                key={id}
                id={list + '-' + id}
                role="option"
                aria-selected={value === id}
                data-highlighted={index === i ? '' : undefined}
                data-state={id === value ? 'checked' : 'unchecked'}
                className="choice-item"
                onMouseMove={() => focus(i)}
                onClick={() => choose(id)}
              >
                <span>
                  {text}
                  {showPath && <small className="block break-all">{id}</small>}
                </span>
                {id === value && <Check />}
              </div>
            ))}
            {!matches.length && (
              <small role="status" className="p-3">
                {empty}
              </small>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

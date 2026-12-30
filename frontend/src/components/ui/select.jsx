import { useRef } from 'react'
import { Select as S } from 'radix-ui'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'

// Radix removes Select.Content immediately. Fade a non-interactive snapshot
// so focus and keyboard control return to the trigger without delay.
function animateExit(menu) {
  if (!menu || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { left, top, width, height } = menu.getBoundingClientRect()
  const ghost = menu.cloneNode(true)
  ghost.inert = true
  ghost.setAttribute('aria-hidden', 'true')
  ghost.removeAttribute('id')
  ghost.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'))
  Object.assign(ghost.style, {
    position: 'fixed',
    left: left + 'px',
    top: top + 'px',
    width: width + 'px',
    height: height + 'px',
    maxHeight: 'none',
    minWidth: '0',
    pointerEvents: 'none',
    animation: 'none',
    overflow: 'hidden',
  })
  ;(menu.closest('dialog') || document.body).append(ghost)
  ghost.querySelector('[data-radix-select-viewport]').scrollTop = menu.querySelector(
    '[data-radix-select-viewport]',
  ).scrollTop
  const animation = ghost.animate(
    [
      { opacity: 1, transform: 'scale(1)' },
      { opacity: 0, transform: 'scale(.96)' },
    ],
    { duration: 155, easing: 'ease-in', fill: 'forwards' },
  )
  animation.finished.then(
    () => ghost.remove(),
    () => ghost.remove(),
  )
}

export function Select({
  label,
  value,
  options,
  onChange,
  placeholder,
  required = false,
  editor = false,
  container,
}) {
  const menu = useRef(null)
  const reset = '__all__'
  return (
    <S.Root
      onOpenChange={(open) => {
        if (!open) animateExit(menu.current)
      }}
      required={required}
      value={String(value || (value === 0 ? 0 : required ? '' : reset))}
      onValueChange={(v) => onChange(v === reset ? '' : v)}
    >
      <S.Trigger data-slot="select-trigger" className="choice-trigger" aria-label={label}>
        <S.Value placeholder={placeholder} />
        <S.Icon asChild>
          <ChevronDown />
        </S.Icon>
      </S.Trigger>
      <S.Portal container={container}>
        <S.Content
          ref={menu}
          position="popper"
          sideOffset={6}
          collisionPadding={10}
          className="choice-menu"
          onCloseAutoFocus={editor ? (e) => e.preventDefault() : undefined}
        >
          <S.ScrollUpButton>
            <ChevronUp />
          </S.ScrollUpButton>
          <S.Viewport>
            {options.map(([id, text]) => (
              <S.Item className="choice-item" key={id} value={String(id || (id === 0 ? 0 : reset))}>
                <S.ItemText>{text}</S.ItemText>
                <S.ItemIndicator>
                  <Check />
                </S.ItemIndicator>
              </S.Item>
            ))}
          </S.Viewport>
          <S.ScrollDownButton>
            <ChevronDown />
          </S.ScrollDownButton>
        </S.Content>
      </S.Portal>
    </S.Root>
  )
}

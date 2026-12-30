import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { DialogContext } from './dialogs'
import { Dialog } from './ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from './core'

export default function DialogProvider({ children }) {
  const [request, set] = useState(null)
  function ask(message, options = {}) {
    return new Promise((resolve) => set({ message, resolve, ...options }))
  }
  function finish(value) {
    set(null)
    request.resolve(value)
  }
  return (
    <DialogContext.Provider value={ask}>
      {children}
      <AnimatePresence>
        {request && (
          <Dialog close={() => finish(null)} title={request.title || t('Bestätigung', 'Confirmation')}>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                finish(request.input !== undefined ? e.currentTarget.elements.valueField.value : true)
              }}
            >
              {request.input !== undefined ? (
                <label>
                  {request.message}
                  <Input
                    name="valueField"
                    defaultValue={request.input}
                    autoFocus
                    pattern={request.pattern}
                  />
                </label>
              ) : (
                <p>{request.message}</p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => finish(null)}>
                  {t('Abbrechen', 'Cancel')}
                </Button>
                {!request.blocked && (
                  <Button
                    variant={
                      request.variant || (request.input !== undefined ? 'default' : 'destructive')
                    }
                  >
                    {request.ok || t('Bestätigen', 'Confirm')}
                  </Button>
                )}
              </div>
            </form>
          </Dialog>
        )}
      </AnimatePresence>
    </DialogContext.Provider>
  )
}

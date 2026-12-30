import { useState } from 'react'
import { api, t, useTask } from './core'
async function upload(file, images = false) {
  if (!(images ? /\.(png|jpe?g|webp)$/i : /\.(png|jpe?g|webp|pdf|mp4)$/i).test(file.name))
    throw new Error(t('Dateiformat nicht unterstützt.', 'Unsupported file type.'))
  const body = new FormData()
  body.append('file', file)
  return api('media', 'POST', body)
}

export function useFileDrop(enabled, receive) {
  const [over, setOver] = useState(false)
  const { run, busy, error } = useTask()
  function handle(e) {
    if (!e.currentTarget.contains(e.target) || !e.dataTransfer.types.includes('Files')) return
    if (e.currentTarget.closest('fieldset:disabled')) {
      e.preventDefault()
      return
    }
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = enabled && !busy ? 'copy' : 'none'
    if (e.type === 'dragover') {
      setOver(enabled && !busy)
      return
    }
    setOver(false)
    if (e.type === 'drop' && enabled && !busy) {
      const files = Array.from(e.dataTransfer.files)
      if (files.length) run(() => receive(files, e))
    }
  }
  return {
    busy,
    error,
    props: {
      'data-file-over': over,
      onDragOverCapture: handle,
      onDropCapture: handle,
      onDragLeaveCapture: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOver(false)
      },
    },
  }
}

export async function uploadCover(files) {
  if (files.length !== 1)
    throw new Error(t('Bitte ein einzelnes Bild ablegen.', 'Drop one image at a time.'))
  return upload(files[0], true)
}

export async function uploadBatch(files, images = false) {
  const uploaded = []
  for (const file of files) uploaded.push(await upload(file, images))
  return uploaded
}

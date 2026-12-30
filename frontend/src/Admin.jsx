import App from './App'
import DialogProvider from './DialogProvider'

export default function Admin() {
  return (
    <DialogProvider>
      <App />
    </DialogProvider>
  )
}

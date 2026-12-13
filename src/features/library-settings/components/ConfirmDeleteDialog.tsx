import { useEffect, useRef, useState } from "react"
import { Alert, Button } from "../../../design-system"
import SettingsDialog from "./SettingsDialog"

export default function ConfirmDeleteDialog({
  title,
  description,
  onConfirm,
  onClose,
}: {
  title: string
  description: string
  onConfirm: (signal: AbortSignal) => Promise<void>
  onClose: () => void
}) {
  const [deleting, setDeleting] = useState(false)
  const [message, setMessage] = useState("")
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const confirm = async () => {
    if (deleting) return
    controller.current = new AbortController()
    setDeleting(true)
    setMessage("")
    try {
      await onConfirm(controller.current.signal)
      onClose()
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return
      setMessage(error instanceof Error ? error.message : "Không xóa được.")
      setDeleting(false)
    }
  }
  return (
    <SettingsDialog title={title} saving={deleting} onClose={onClose}>
      <p>{description}</p>
      {message && (
        <Alert tone="error" className="configuration-form-error">{message}</Alert>
      )}
      <div className="modal-actions">
        <Button type="button" variant="ghost" disabled={deleting} onClick={onClose}>
          Hủy
        </Button>
        <Button type="button" variant="danger" loading={deleting} onClick={confirm}>
          Xóa
        </Button>
      </div>
    </SettingsDialog>
  )
}

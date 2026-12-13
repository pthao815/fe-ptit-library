import { useEffect, useState } from "react"
import { Button, Toast } from "../../../design-system"
import { settingsApi } from "../api"
import type { Policy } from "../model/settings.types.ts"
import { docTypeLabels, userTypeLabels } from "../model/settings.constants.ts"
import useSettingsCollection from "../hooks/useSettingsCollection"
import SettingsPanel from "../components/SettingsPanel"
import PolicyForm from "../components/PolicyForm"
import ConfirmDeleteDialog from "../components/ConfirmDeleteDialog"

const POLICY_NOTE =
  "Mượn, gia hạn và đặt trước đều áp dụng chính sách khớp loại bạn đọc và loại tài liệu. Nếu chưa có chính sách khớp, hệ thống sẽ từ chối giao dịch."

export default function LoanPoliciesPage({ canWrite }: { canWrite: boolean }) {
  const collection = useSettingsCollection(settingsApi.listPolicies)
  const [editor, setEditor] = useState<{ policy?: Policy } | null>(null)
  const [deleting, setDeleting] = useState<Policy | null>(null)
  const [notice, setNotice] = useState("")
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(""), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])
  const describe = (policy: Policy) =>
    `${userTypeLabels[policy.userType]} · ${docTypeLabels[policy.docType] ?? policy.docType}`
  return (
    <>
      <SettingsPanel
        title="Danh sách chính sách mượn trả"
        count={collection.data.length}
        status={collection.status}
        error={collection.error}
        reload={collection.reload}
        emptyDescription={`Chưa có chính sách nào. ${POLICY_NOTE}`}
        actions={
          canWrite && (
            <Button icon="plus" onClick={() => setEditor({})}>
              Thêm chính sách
            </Button>
          )
        }
      >
        <table className="configuration-table">
          <thead>
            <tr>
              {[
                "Loại bạn đọc",
                "Loại tài liệu",
                "Ngày mượn",
                "Số lượng tối đa",
                "Lần gia hạn",
                "Giữ chờ (ngày)",
                ...(canWrite ? ["Thao tác"] : []),
              ].map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {collection.data.map((policy) => (
              <tr key={policy.id}>
                <th scope="row">
                  {userTypeLabels[policy.userType]}
                  <small>{policy.userType}</small>
                </th>
                <td>
                  {docTypeLabels[policy.docType] ?? policy.docType}
                  <small className="configuration-code">{policy.docType}</small>
                </td>
                <td>{policy.loanDays} ngày</td>
                <td>{policy.maxLoans} tài liệu</td>
                <td>{policy.maxRenewals} lần</td>
                <td>{policy.holdExpiryDays} ngày</td>
                {canWrite && (
                  <td>
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Sửa chính sách ${describe(policy)}`}
                      onClick={() => setEditor({ policy })}
                    >
                      Chỉnh sửa
                    </Button>{" "}
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Xóa chính sách ${describe(policy)}`}
                      onClick={() => setDeleting(policy)}
                    >
                      Xóa
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </SettingsPanel>
      {collection.status === "ready" && collection.data.length > 0 && (
        <p className="configuration-footnote">{POLICY_NOTE}</p>
      )}
      {notice && (
        <div className="toast-position">
          <Toast title="Cập nhật thành công" onClose={() => setNotice("")}>
            {notice}
          </Toast>
        </div>
      )}
      {editor && (
        <PolicyForm
          key={editor.policy?.id ?? "new"}
          policy={editor.policy}
          onClose={() => setEditor(null)}
          onSave={async ({ id, ...value }, signal) => {
            if (id === undefined) {
              const created = await settingsApi.createPolicy(value, signal)
              collection.setData((items) => [...items, created])
              setNotice("Đã thêm chính sách mượn trả.")
            } else {
              const saved = await settingsApi.updatePolicy({ ...value, id }, signal)
              collection.setData((items) =>
                items.map((item) => (item.id === saved.id ? saved : item)),
              )
              setNotice("Đã lưu thay đổi chính sách.")
            }
          }}
        />
      )}
      {deleting && (
        <ConfirmDeleteDialog
          title="Xóa chính sách mượn trả"
          description={`Xóa chính sách "${describe(deleting)}"? Sau khi xóa, bạn đọc thuộc nhóm này sẽ không mượn, gia hạn hay đặt trước được loại tài liệu này cho tới khi có chính sách mới.`}
          onClose={() => setDeleting(null)}
          onConfirm={async (signal) => {
            await settingsApi.deletePolicy(deleting.id, signal)
            collection.setData((items) => items.filter((item) => item.id !== deleting.id))
            setNotice("Đã xóa chính sách mượn trả.")
          }}
        />
      )}
    </>
  )
}
